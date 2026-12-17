import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import { useKeyboardControls } from '@react-three/drei'
import { CapsuleCollider, RigidBody, useRapier, type RapierCollider, type RapierRigidBody } from '@react-three/rapier'
import { useGame } from '../store'
import { playOuch } from '../sound'

const WALK = 3.2
const RUN = 5.5
const GRAVITY = 20
const JUMP = 6.5
const SLIP_TIME = 1.7
const EYE = 0.75 // 膠囊中心到眼睛的高度（站立時眼睛約 1.6 公尺）
const SPAWN = { x: 0, y: 1, z: -4.3 } // 櫃台後方
const SETTLE_FRAMES = 20 // 剛載入時場景碰撞體可能還沒好，先把玩家固定在出生點
const BASE_SENSITIVITY = 0.0018 // 每移動 1 像素轉幾弧度（乘上設定的靈敏度）
const MAX_PITCH = 1.45
const SPIKE = 300 // 部分瀏覽器鎖定滑鼠時偶爾會丟出一大筆位移，直接忽略

/** 給雙手用的移動資訊（走路時手會晃）。 */
export const playerMotion = { speed: 0, pos: [0, 1, -4.3] as [number, number, number] }

const front = new THREE.Vector3()
const side = new THREE.Vector3()
const dir = new THREE.Vector3()
const yaw = new THREE.Euler(0, 0, 0, 'YXZ')

/** 鎖定滑鼠：盡量要求「原始輸入」，避開作業系統的滑鼠加速度 */
export function lockPointer() {
  const canvas = document.querySelector('canvas')
  if (!canvas) return
  const request = canvas.requestPointerLock as (opts?: { unadjustedMovement?: boolean }) => Promise<void> | void
  try {
    const p = request.call(canvas, { unadjustedMovement: true })
    if (p && typeof p.catch === 'function') p.catch(() => canvas.requestPointerLock())
  } catch {
    canvas.requestPointerLock()
  }
}

/** 自己處理滑鼠轉視角：可調靈敏度、過濾暴衝、限制抬頭低頭角度 */
function useMouseLook(camera: THREE.Camera) {
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const game = useGame.getState()
      if (!game.locked) return
      if (Math.abs(e.movementX) > SPIKE || Math.abs(e.movementY) > SPIKE) return
      const k = BASE_SENSITIVITY * game.sensitivity * ((camera as THREE.PerspectiveCamera).fov / 75)
      camera.rotation.y -= e.movementX * k
      camera.rotation.x = THREE.MathUtils.clamp(camera.rotation.x - e.movementY * k, -MAX_PITCH, MAX_PITCH)
    }
    const onLockChange = () => useGame.getState().setLocked(document.pointerLockElement !== null)
    document.addEventListener('mousemove', onMove)
    document.addEventListener('pointerlockchange', onLockChange)
    return () => {
      document.removeEventListener('mousemove', onMove)
      document.removeEventListener('pointerlockchange', onLockChange)
    }
  }, [camera])
}

export function Player() {
  const body = useRef<RapierRigidBody>(null)
  const collider = useRef<RapierCollider>(null)
  const [, getKeys] = useKeyboardControls()
  const camera = useThree((s) => s.camera)
  const { world } = useRapier()
  const frames = useRef(0)
  const vy = useRef(0)
  const grounded = useRef(false)
  const camY = useRef<number | null>(null)
  /** 踩到香蕉皮：滑一段、看天花板、慢慢爬起來 */
  const slip = useRef<{ at: number; vx: number; vz: number; pitch: number } | null>(null)
  useMouseLook(camera)

  // 角色控制器：自動爬上小台階、貼地走斜坡（樓梯）、不會被斜坡卡住
  // 在 effect 裡建立，React 開發模式重跑 effect 時才不會用到已釋放的控制器
  const controllerRef = useRef<ReturnType<typeof world.createCharacterController> | null>(null)
  useEffect(() => {
    const c = world.createCharacterController(0.02)
    c.enableAutostep(0.35, 0.15, true)
    c.enableSnapToGround(0.3)
    c.setMaxSlopeClimbAngle((55 * Math.PI) / 180)
    c.setMinSlopeSlideAngle((65 * Math.PI) / 180)
    c.setApplyImpulsesToDynamicBodies(true)
    controllerRef.current = c
    return () => {
      controllerRef.current = null
      world.removeCharacterController(c)
    }
  }, [world])

  useEffect(() => {
    // 一開始站在櫃台後面，面向大門
    camera.rotation.order = 'YXZ'
    camera.rotation.set(0, Math.PI, 0)
    if (import.meta.env.DEV) Object.assign(window, { __camera: camera, __world: world })
  }, [camera, world])

  useFrame((_, rawDt) => {
    const b = body.current
    const col = collider.current
    const controller = controllerRef.current
    if (!b || !col || !controller) return
    const dt = Math.min(rawDt, 0.05)
    const game = useGame.getState()
    const place = (p: { x: number; y: number; z: number }) => {
      b.setTranslation(p, true)
      b.setNextKinematicTranslation(p)
      vy.current = 0
      camY.current = null
    }

    frames.current++
    if (frames.current <= SETTLE_FRAMES) place(SPAWN)
    else if (b.translation().y < -5) {
      place(SPAWN)
      game.showToast('你掉出飯店了，已經回到櫃台')
    }
    if (game.teleportTo) {
      const [x, y, z] = game.teleportTo
      place({ x, y, z })
      game.clearTeleport()
    }

    const { forward, backward, left, right, run, jump } = getKeys() as Record<string, boolean>
    const boost = 1 + game.upgrades.speed * 0.15
    const speed = game.locked ? (run ? RUN : WALK) * boost : 0
    front.set(0, 0, Number(backward) - Number(forward))
    side.set(Number(left) - Number(right), 0, 0)
    yaw.set(0, camera.rotation.y, 0)
    dir.subVectors(front, side).normalize().multiplyScalar(speed).applyEuler(yaw)

    // 香蕉皮
    const now = performance.now() / 1000
    let slipT = slip.current ? now - slip.current.at : 99
    if (slip.current && slipT >= SLIP_TIME) {
      camera.rotation.x = slip.current.pitch
      camera.rotation.z = 0
      slip.current = null
      slipT = 99
    }
    if (!slip.current && grounded.current && playerMotion.speed > 1.5) {
      const t0 = body.current!.translation()
      const feet = t0.y - 0.85
      const peel = game.items.find(
        (i) => i.kind === 'trash' && i.variant === 'banana' && !i.held && !i.physics && Math.abs(i.position[1] - feet) < 0.3 && Math.hypot(i.position[0] - t0.x, i.position[2] - t0.z) < 0.4,
      )
      if (peel) {
        const len = Math.hypot(dir.x, dir.z) || 1
        slip.current = { at: now, vx: (dir.x / len) * 5, vz: (dir.z / len) * 5, pitch: camera.rotation.x }
        slipT = 0
        const a = Math.atan2(dir.x, dir.z)
        useGame.setState({ items: game.items.map((i) => (i.id === peel.id ? { ...i, position: [peel.position[0] + Math.sin(a) * 2, peel.position[1], peel.position[2] + Math.cos(a) * 2] as [number, number, number] } : i)) })
        playOuch()
        game.showToast(['你踩到香蕉皮了！', '咻——碰！香蕉皮 1：你 0', '誰把香蕉皮丟在這裡的……喔，是客人'][Math.floor(Math.random() * 3)])
      }
    }
    if (slip.current) {
      // 滑行（越來越慢）、不能控制
      const k = Math.max(0, 1 - slipT / 0.9)
      dir.set(slip.current.vx * k, 0, slip.current.vz * k)
      // 視角：往上翻到看天花板，躺一下，再回來
      const up = slipT < 0.25 ? slipT / 0.25 : slipT < 1.1 ? 1 : Math.max(0, 1 - (slipT - 1.1) / (SLIP_TIME - 1.1))
      camera.rotation.x = slip.current.pitch + (1.35 - slip.current.pitch) * up
      camera.rotation.z = Math.sin(slipT * 18) * 0.12 * (1 - up * 0.5) * k
    }

    // 重力與跳躍
    if (grounded.current && vy.current <= 0) vy.current = -1
    if (game.locked && jump && grounded.current) vy.current = JUMP
    vy.current -= GRAVITY * dt

    const desired = { x: dir.x * dt, y: vy.current * dt, z: dir.z * dt }
    // 客人可以穿過去（不然會被卡在電梯裡），但丟東西還是打得到他們
    controller.computeColliderMovement(col, desired, undefined, undefined, (c) => {
      const data = c.parent()?.userData as Record<string, unknown> | undefined
      return !data?.guestId
    })
    const m = controller.computedMovement()
    grounded.current = controller.computedGrounded()
    if (vy.current > 0 && m.y < desired.y * 0.5) vy.current = 0 // 撞到天花板

    const t = b.translation()
    const next = { x: t.x + m.x, y: t.y + m.y, z: t.z + m.z }
    b.setNextKinematicTranslation(next)
    playerMotion.speed = grounded.current ? Math.hypot(m.x, m.z) / dt : 0
    playerMotion.pos = [next.x, next.y, next.z]

    // 相機高度稍微平滑：爬台階、上樓梯時不會一頓一頓
    // 滑倒時眼睛貼近地面
    const lying = slip.current ? Math.min(1, slipT / 0.25) * (slipT < 1.1 ? 1 : Math.max(0, 1 - (slipT - 1.1) / (SLIP_TIME - 1.1))) : 0
    const eyeY = next.y + EYE - lying * 1.15
    if (camY.current === null || Math.abs(eyeY - camY.current) > 1) camY.current = eyeY
    else camY.current += (eyeY - camY.current) * Math.min(1, dt * 18)
    camera.position.set(next.x, camY.current, next.z)

    if (game.simRunning() && game.panel !== 'dayEnd') game.tick(dt)
  })

  return (
    <RigidBody ref={body} colliders={false} type="kinematicPosition" position={[SPAWN.x, SPAWN.y, SPAWN.z]} enabledRotations={[false, false, false]} userData={{ player: true }}>
      <CapsuleCollider ref={collider} args={[0.55, 0.3]} />
    </RigidBody>
  )
}
