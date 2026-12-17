import { Gags3D } from './Gags3D'
import { useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import { Billboard } from '@react-three/drei'
import { FLOORS, ROOMS, ROOM_FLOORS, useGame, type RoomTask } from '../store'
import { runEvents } from '../events'
import { tickHousekeeping } from '../housekeeping'
import { tickWake } from '../wakeup'
import '../chain'
import { labelTexture } from './labelTexture'
import { fixSpot, type FixTarget } from '../roomLayout'
import { playAlarm, playDing, playRing } from '../sound'

const schedule = { lastBeep: 0 }

/** 隨機事件交給事件執行器（events.ts）；這裡只管響鈴與警報聲 */
export function EventDirector() {
  useFrame(() => {
    const game = useGame.getState()
    if (!game.simRunning() || game.panel === 'dayEnd') return
    const now = game.simTime
    runEvents(game)
    tickHousekeeping()
    tickWake()

    // 聲音
    if (now - schedule.lastBeep > (game.fire ? 0.7 : 1.3)) {
      if (game.fire) {
        playAlarm()
        schedule.lastBeep = now
      } else if (game.phone.ringing) {
        playRing()
        schedule.lastBeep = now
      } else if (game.tasks.some((t) => t.target === 'grill') && now - schedule.lastBeep > 3) {
        // 有人烤肉：房卡牆警示燈閃、每 3 秒嗶一聲
        playDing()
        schedule.lastBeep = now
      }
    }
  })
  return null
}

function Flame({ seed, x, z, h }: { seed: number; x: number; z: number; h: number }) {
  const ref = useRef<THREE.Mesh>(null)
  useFrame(({ clock }) => {
    const m = ref.current
    if (!m) return
    const t = clock.elapsedTime * 9 + seed * 3
    m.scale.set(1 + Math.sin(t) * 0.12, 1 + Math.sin(t * 1.3) * 0.25, 1 + Math.cos(t) * 0.12)
  })
  return (
    <mesh ref={ref} position={[x, h / 2, z]}>
      <coneGeometry args={[h * 0.35, h, 7]} />
      <meshBasicMaterial color={seed % 2 ? '#ff7b00' : '#ffcc33'} transparent opacity={0.85} toneMapped={false} />
    </mesh>
  )
}

const FLAMES = [
  [0, 0, 1],
  [0.3, 0.15, 0.7],
  [-0.3, 0.1, 0.8],
  [0.1, -0.3, 0.6],
  [-0.15, 0.35, 0.55],
] as const

function FireFx() {
  const fire = useGame((s) => s.fire)
  const light = useRef<THREE.PointLight>(null)
  useFrame(({ clock }) => {
    if (light.current) light.current.intensity = 12 + Math.sin(clock.elapsedTime * 20) * 4
  })
  if (!fire) return null
  const k = THREE.MathUtils.clamp(fire.hp / 100, 0.4, 2.4)
  return (
    <group position={fire.pos}>
      <group scale={[k, k, k]}>
        {FLAMES.map(([x, z, h], i) => (
          <Flame key={i} seed={i} x={x} z={z} h={h} />
        ))}
      </group>
      <pointLight ref={light} position={[0, 1, 0]} color="#ff7a1a" distance={8} />
      {/* 黑煙 */}
      <mesh position={[0, 1.6 * k + 0.6, 0]}>
        <sphereGeometry args={[0.5 * k, 10, 8]} />
        <meshBasicMaterial color="#333" transparent opacity={0.35} depthWrite={false} />
      </mesh>
    </group>
  )
}

/** 房間裡壞掉的東西上方跳一個驚嘆號（只是提示，要點的是底下那個東西） */
function TaskMarker({ room, target, floorY }: { room: string; target: FixTarget; floorY: number }) {
  const ref = useRef<THREE.Group>(null)
  const [x, h, z] = fixSpot(room, target)
  useFrame(({ clock }) => {
    if (ref.current) ref.current.position.y = floorY + h + 0.35 + Math.sin(clock.elapsedTime * 4) * 0.06
  })
  return (
    <group ref={ref} position={[x, floorY + h + 0.35, z]}>
      <Billboard>
        <mesh raycast={() => null}>
          <circleGeometry args={[0.17, 24]} />
          <meshBasicMaterial color="#e53935" toneMapped={false} depthTest={false} transparent />
        </mesh>
        <mesh position={[0, 0, 0.001]} raycast={() => null}>
          <planeGeometry args={[0.3, 0.3]} />
          <meshBasicMaterial map={labelTexture('!', { bg: 'rgba(0,0,0,0)', fg: '#fff', width: 128, height: 128, font: 110 })} toneMapped={false} transparent depthTest={false} />
        </mesh>
      </Billboard>
    </group>
  )
}

/** 一團往上飄、慢慢變大變淡的煙 */
function Smoke({ x, y, z, count = 6, spread = 0.25, height = 1.6, color = '#9a9a9a' }: { x: number; y: number; z: number; count?: number; spread?: number; height?: number; color?: string }) {
  const group = useRef<THREE.Group>(null)
  const seeds = useRef(Array.from({ length: count }, (_, i) => ({ off: i / count, dx: (Math.random() - 0.5) * spread, dz: (Math.random() - 0.5) * spread })))
  useFrame(({ clock }) => {
    group.current?.children.forEach((c, i) => {
      const s = seeds.current[i]
      const t = (clock.elapsedTime * 0.35 + s.off) % 1
      c.position.set(s.dx * (1 + t * 2), t * height, s.dz * (1 + t * 2))
      c.scale.setScalar(0.12 + t * 0.35)
      ;((c as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 0.55 * (1 - t)
    })
  })
  return (
    <group ref={group} position={[x, y, z]}>
      {seeds.current.map((_, i) => (
        <mesh key={i} raycast={() => null}>
          <sphereGeometry args={[1, 10, 8]} />
          <meshBasicMaterial color={color} transparent depthWrite={false} />
        </mesh>
      ))}
    </group>
  )
}

/** 房內烤肉：地上的小烤肉爐（點它沒收），房內冒煙，門口也飄出煙 */
function Grill({ task, floorY }: { task: RoomTask; floorY: number }) {
  const [x, , z] = fixSpot(task.room, 'grill')
  const room = ROOMS.find((r) => r.id === task.room)!
  const ember = useRef<THREE.MeshStandardMaterial>(null)
  useFrame(({ clock }) => {
    if (ember.current) ember.current.emissiveIntensity = 1.4 + Math.sin(clock.elapsedTime * 11) * 0.5
  })
  const userData = { action: 'fix', room: task.room, obj: 'grill' }
  return (
    <>
      <group position={[x, floorY, z]} userData={userData}>
        {/* 三隻腳 */}
        {[0, 2.1, 4.2].map((a) => (
          <mesh key={a} position={[Math.cos(a) * 0.17, 0.17, Math.sin(a) * 0.17]} rotation={[Math.sin(a) * 0.25, 0, -Math.cos(a) * 0.25]} userData={userData}>
            <cylinderGeometry args={[0.015, 0.015, 0.36, 6]} />
            <meshStandardMaterial color="#2b2b2b" />
          </mesh>
        ))}
        {/* 爐身 */}
        <mesh position={[0, 0.4, 0]} userData={userData} castShadow>
          <cylinderGeometry args={[0.24, 0.17, 0.16, 18]} />
          <meshStandardMaterial color="#1f1f1f" metalness={0.4} roughness={0.5} />
        </mesh>
        {/* 炭火 */}
        <mesh position={[0, 0.47, 0]} rotation={[-Math.PI / 2, 0, 0]} userData={userData}>
          <circleGeometry args={[0.21, 18]} />
          <meshStandardMaterial ref={ember} color="#ff5a1f" emissive="#ff3d00" emissiveIntensity={1.4} />
        </mesh>
        {/* 烤網和肉串 */}
        <mesh position={[0, 0.5, 0]} rotation={[-Math.PI / 2, 0, 0]} userData={userData}>
          <ringGeometry args={[0.2, 0.235, 18]} />
          <meshStandardMaterial color="#9e9e9e" metalness={0.8} side={THREE.DoubleSide} />
        </mesh>
        {[-0.08, 0, 0.08].map((dz) => (
          <mesh key={dz} position={[0, 0.52, dz]} rotation={[0, 0, Math.PI / 2]} userData={userData}>
            <capsuleGeometry args={[0.025, 0.2, 4, 8]} />
            <meshStandardMaterial color="#8d3b1f" />
          </mesh>
        ))}
        {/* 看不見的大一點點擊範圍 */}
        <mesh position={[0, 0.35, 0]} userData={userData}>
          <boxGeometry args={[0.6, 0.7, 0.6]} />
          <meshBasicMaterial transparent opacity={0} colorWrite={false} depthWrite={false} />
        </mesh>
        <pointLight position={[0, 0.7, 0]} color="#ff7a30" intensity={2.5} distance={3} />
      </group>
      <Smoke x={x} y={floorY + 0.55} z={z} count={8} height={2.6} spread={0.35} color="#8f8f8f" />
      {/* 門口飄出的煙：在走廊上就看得到 */}
      <Smoke x={room.door[0]} y={floorY + 2.1} z={-3.75} count={5} height={1.4} spread={0.6} color="#b0a9a0" />
    </>
  )
}

function TaskMarkers() {
  const tasks = useGame((s) => s.tasks)
  return (
    <>
      {tasks.map((t) => {
        const room = ROOMS.find((r) => r.id === t.room)
        if (!room) return null
        const floorY = FLOORS[room.floorIndex].y
        if (t.target === 'grill')
          return (
            <group key={t.id}>
              <Grill task={t} floorY={floorY} />
              <TaskMarker room={t.room} target={t.target} floorY={floorY} />
            </group>
          )
        return <TaskMarker key={t.id} room={t.room} target={t.target} floorY={floorY} />
      })}
    </>
  )
}

/** 響鈴圖示：黃色圓底＋閃電＋兩側震動弧線（用 canvas 畫，不用 emoji） */
let ringTex: THREE.CanvasTexture | null = null
function ringTexture() {
  if (ringTex) return ringTex
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const x = c.getContext('2d')!
  x.fillStyle = '#ffcc33'
  x.beginPath()
  x.arc(128, 128, 78, 0, Math.PI * 2)
  x.fill()
  x.fillStyle = '#2b2520'
  x.beginPath()
  ;[[140, 72], [96, 136], [124, 136], [112, 188], [160, 118], [132, 118], [146, 72]].forEach(([px, py], i) => (i ? x.lineTo(px, py) : x.moveTo(px, py)))
  x.closePath()
  x.fill()
  x.strokeStyle = '#ffcc33'
  x.lineWidth = 12
  x.lineCap = 'round'
  for (const [r, side] of [[96, 1], [118, 1], [96, -1], [118, -1]]) {
    x.beginPath()
    const a0 = side > 0 ? -0.5 : Math.PI - 0.5
    x.arc(128, 128, r, a0, a0 + 1)
    x.stroke()
  }
  ringTex = new THREE.CanvasTexture(c)
  ringTex.colorSpace = THREE.SRGBColorSpace
  return ringTex
}

/** 櫃台電話響：電話上方跳閃電圖示，一閃一閃 */
function PhoneRing() {
  const ringing = useGame((s) => s.phone.ringing)
  const ref = useRef<THREE.Group>(null)
  useFrame(({ clock }) => {
    const g = ref.current
    if (!g) return
    const t = clock.elapsedTime
    const k = 1 + Math.abs(Math.sin(t * 8)) * 0.25
    g.scale.set(k, k, k)
    g.rotation.z = Math.sin(t * 30) * 0.12
  })
  if (!ringing) return null
  return (
    <Billboard position={[1.35, 1.55, -3.3]}>
      <group ref={ref}>
        <mesh raycast={() => null}>
          <planeGeometry args={[0.42, 0.42]} />
          <meshBasicMaterial map={ringTexture()} transparent toneMapped={false} depthTest={false} />
        </mesh>
      </group>
    </Billboard>
  )
}

/** 館內電話的位置：每層電梯旁、01 號房前的走廊牆上（1F 用櫃台電話） */
export const HOUSE_PHONES = ROOM_FLOORS.map((f) => [-6.0, f.y + 1.35, -3.8] as [number, number, number])

/** 館內電話：人在樓上也能接 */
function HousePhones() {
  const ringing = useGame((s) => s.phone.ringing)
  const lamp = useRef<THREE.MeshBasicMaterial[]>([])
  useFrame(({ clock }) => {
    const on = ringing && Math.sin(clock.elapsedTime * 12) > 0
    lamp.current.forEach((m) => m && m.color.set(on ? '#ff3b3b' : '#552222'))
  })
  return (
    <>
      {HOUSE_PHONES.map((p, i) => (
        <group key={i} position={p}>
          <mesh userData={{ action: 'housePhone' }}>
            <boxGeometry args={[0.22, 0.3, 0.06]} />
            <meshStandardMaterial color="#e9e4d8" />
          </mesh>
          <mesh position={[0, 0.02, 0.045]} userData={{ action: 'housePhone' }}>
            <boxGeometry args={[0.07, 0.24, 0.05]} />
            <meshStandardMaterial color="#2b2b2b" />
          </mesh>
          <mesh position={[0.08, 0.12, 0.035]}>
            <sphereGeometry args={[0.022, 10, 8]} />
            <meshBasicMaterial ref={(m) => void (lamp.current[i] = m!)} color="#552222" />
          </mesh>
          <mesh position={[0, 0.27, 0.01]} raycast={() => null}>
            <planeGeometry args={[0.36, 0.1]} />
            <meshBasicMaterial map={labelTexture('館內電話', { bg: '#3a3a3a', fg: '#fff', width: 256, height: 72, font: 44 })} toneMapped={false} />
          </mesh>
          {ringing && (
            <Billboard position={[0, 0.5, 0.1]}>
              <mesh raycast={() => null}>
                <planeGeometry args={[0.36, 0.36]} />
                <meshBasicMaterial map={ringTexture()} transparent toneMapped={false} />
              </mesh>
            </Billboard>
          )}
        </group>
      ))}
    </>
  )
}

/** 待打掃的房間：門邊掛「待打掃」牌，點了自己快速打掃 */
function CleanSigns() {
  const hk = useGame((s) => s.housekeeping)
  return (
    <>
      {Object.keys(hk).map((id) => {
        const r = ROOMS.find((x) => x.id === id)!
        const cleaning = hk[id].doneAt !== undefined
        const userData = { action: 'rushClean', room: id }
        return (
          <mesh key={id} position={[r.door[0] + 0.75, FLOORS[r.floorIndex].y + 1.25, -3.87]} userData={userData}>
            <planeGeometry args={[0.42, 0.2]} />
            <meshBasicMaterial
              map={labelTexture(cleaning ? '🧹 打掃中' : '🧹 待打掃', { bg: cleaning ? '#4a7a5a' : '#e0a91b', fg: '#fff', width: 256, height: 120, font: 54 })}
              toneMapped={false}
            />
          </mesh>
        )
      })}
    </>
  )
}

export function Events() {
  return (
    <>
      <EventDirector />
      <FireFx />
      <TaskMarkers />
      <PhoneRing />
      <HousePhones />
      <CleanSigns />
      <Gags3D />
    </>
  )
}
