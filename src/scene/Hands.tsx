import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import { useKeyboardControls } from '@react-three/drei'
import { useGame, type Item } from '../store'
import { ItemMesh } from './Items'
import { Swappable } from './Swappable'

export type Hand = 'left' | 'right'
/** 滅火器正在噴（Interaction 設定，手部畫噴霧） */
export const spray = { active: false }
import { playerMotion } from './Player'

/** 雙手放在圖層 1：射線不會打到自己的手。 */
export const HANDS_LAYER = 1

/** 每隻手最後一次動作的時間，用來播「伸手」動畫。 */
export const handPulse: Record<Hand, number> = { left: -10, right: -10 }

const SKIN = '#f1c7a3'
const SLEEVE = '#2f3e66'
const CUFF = '#ffffff'

function HandModel() {
  return (
    <Swappable id="hand">
    <group>
      <mesh position={[0, -0.01, 0.2]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.055, 0.06, 0.3, 12]} />
        <meshStandardMaterial color={SLEEVE} />
      </mesh>
      <mesh position={[0, -0.008, 0.065]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.058, 0.058, 0.03, 12]} />
        <meshStandardMaterial color={CUFF} />
      </mesh>
      <mesh position={[0, -0.005, 0.03]}>
        <boxGeometry args={[0.07, 0.035, 0.05]} />
        <meshStandardMaterial color={SKIN} />
      </mesh>
      <mesh>
        <boxGeometry args={[0.09, 0.03, 0.1]} />
        <meshStandardMaterial color={SKIN} />
      </mesh>
      {[-0.033, -0.011, 0.011, 0.033].map((x, i) => (
        <mesh key={x} position={[x, 0.004, -0.083]} rotation={[0.25, 0, 0]}>
          <boxGeometry args={[0.019, 0.02, i === 0 ? 0.055 : 0.068]} />
          <meshStandardMaterial color={SKIN} />
        </mesh>
      ))}
      <mesh position={[0.056, 0.004, -0.015]} rotation={[0, -0.6, 0]}>
        <boxGeometry args={[0.022, 0.022, 0.06]} />
        <meshStandardMaterial color={SKIN} />
      </mesh>
    </group>
    </Swappable>
  )
}

function OneHand({ hand }: { hand: Hand }) {
  const group = useRef<THREE.Group>(null)
  // 右手拿最上面那件（左右鍵都作用在它），其他的疊在左手上
  const items = useGame((s) => s.items)
  const stack = useMemo(() => items.filter((i) => i.held).sort((a, b) => (a.heldOrder ?? 0) - (b.heldOrder ?? 0)), [items])
  const held = hand === 'right' ? stack.at(-1) : undefined
  const others: Item[] = hand === 'left' ? stack.slice(0, -1) : []
  const mist = useRef<THREE.Mesh>(null)
  const [, getKeys] = useKeyboardControls()
  const side = hand === 'left' ? -1 : 1

  useFrame(({ clock }) => {
    const g = group.current
    if (!g) return
    const t = clock.elapsedTime
    const walk = Math.min(playerMotion.speed / 3.2, 1.6)
    const { inspect } = getKeys() as Record<string, boolean>
    // E 鍵：把右手的東西拿到眼前細看
    const inspecting = inspect && !!held

    const pulse = Math.max(0, 1 - (t - handPulse[hand]) / 0.25)
    const reach = Math.sin(pulse * Math.PI) * 0.1

    const target = inspecting
      ? new THREE.Vector3(0.02, -0.06, -0.24)
      : new THREE.Vector3(
          side * 0.27 + Math.cos(t * 4.5) * 0.004 * walk,
          -0.3 + Math.sin(t * 9) * 0.005 * walk + Math.sin(t * 1.5) * 0.003,
          -0.5 - reach,
        )
    g.position.lerp(target, 0.25)
    const rx = inspecting ? 1.25 : 0.15
    g.rotation.x += (rx - g.rotation.x) * 0.25
    g.rotation.y = -side * 0.12
    if (mist.current) {
      mist.current.visible = spray.active && held?.kind === 'extinguisher'
      mist.current.scale.setScalar(0.9 + Math.random() * 0.25)
    }
  })

  return (
    <group ref={group} position={[side * 0.27, -0.3, -0.5]}>
      <group scale={[side, 1, 1]}>
        <HandModel />
      </group>
      {held && <HeldItem item={held} side={side} />}
      {held?.kind === 'extinguisher' && (
        <mesh ref={mist} position={[0, 0.2, -0.95]} rotation={[Math.PI / 2, 0, 0]} visible={false}>
          <coneGeometry args={[0.35, 1.3, 14, 1, true]} />
          <meshBasicMaterial color="#ffffff" transparent opacity={0.45} side={THREE.DoubleSide} depthWrite={false} />
        </mesh>
      )}
      {others.map((item, i) => (
        <group key={item.id} position={[0, 0.03 + i * 0.03, -0.03]} rotation={[0, 0.25, 0]} scale={item.kind === 'broom' || item.kind === 'extinguisher' ? 0.5 : 1}>
          <ItemMesh item={item} />
        </group>
      ))}
    </group>
  )
}

function HeldItem({ item, side }: { item: Item; side: number }) {
  // 長的東西轉個方向，不要擋住整個畫面
  if (item.kind === 'broom')
    return (
      <group position={[0.02, 0.05, -0.25]} rotation={[0.9, 0.2, 0]}>
        <ItemMesh item={item} />
      </group>
    )
  if (item.kind === 'extinguisher')
    return (
      <group position={[0.06, -0.02, -0.12]} rotation={[-0.5, Math.PI, 0]} scale={0.5}>
        <ItemMesh item={item} />
      </group>
    )
  return (
    <group position={[0, 0.03, -0.03]} rotation={[0, item.kind === 'receiver' ? 0 : -side * 0.2, 0]}>
      <ItemMesh item={item} />
    </group>
  )
}

/** 掛在相機底下的雙手；先清掉深度，所以手永遠畫在最上層、不會穿進牆裡。 */
export function Hands() {
  const root = useRef<THREE.Group>(null)
  const camera = useThree((s) => s.camera)

  useEffect(() => {
    camera.layers.enable(HANDS_LAYER)
  }, [camera])

  useFrame(() => {
    root.current?.traverse((o) => {
      o.layers.set(HANDS_LAYER)
      if (o.userData.depthClear) return
      o.renderOrder = 999
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = false
        o.frustumCulled = false
      }
    })
  })

  return (
    <group ref={root}>
      <mesh
        renderOrder={998}
        userData={{ depthClear: true }}
        frustumCulled={false}
        position={[0, 0, -0.2]}
        onBeforeRender={(renderer) => renderer.clearDepth()}
      >
        <planeGeometry args={[0.001, 0.001]} />
        <meshBasicMaterial colorWrite={false} depthWrite={false} />
      </mesh>
      <OneHand hand="right" />
    </group>
  )
}

/** 把相機放進場景，雙手才能跟著相機走。 */
export function CameraRig() {
  const camera = useThree((s) => s.camera)
  return (
    <primitive object={camera}>
      <Hands />
    </primitive>
  )
}
