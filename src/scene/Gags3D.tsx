/**
 * 畫面上看得到的爆點（第 36 輪）：
 * - 外送員騎機車停在大門口喊一聲就騎走
 * - 浴缸淹水：房間地上的水慢慢變高，小黃鴨漂出來，水夠高還漂到走廊
 * - 樓下天花板滴水：水滴一直掉、地上一灘水、接水的水桶
 * - 大門上方的「入住之神」霓虹燈：連擊越多亮越多字，斷掉時燈炸掉、大廳的人一起「喔——」
 * - 沒打掃的房間：垃圾、披薩盒、地上的毛巾；有時前一位客人還在床上睡
 */
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import { Billboard } from '@react-three/drei'
import { FLOORS, ROOMS, useGame } from '../store'
import { RIDE_TIME, useFx, type Ride } from '../fx'
import { FLOOD_TIME } from '../chain'
import { D, fixSpot, roomOx } from '../roomLayout'
import { Character, lookFor } from './Character'
import { Sign } from './Hotel'
import { labelTexture } from './labelTexture'
import { useDialogue } from '../dialogue'
import { sleeperIn } from '../housekeeping'

const ease = (t: number) => 1 - (1 - t) * (1 - t)

// ───────────────────────── 外送員 ─────────────────────────

function Rider({ ride }: { ride: Ride }) {
  const g = useRef<THREE.Group>(null)
  const wheels = useRef<THREE.Group>(null)
  const said = useRef(false)
  const look = useMemo(() => lookFor('rider' + ride.id, '#1aa260', '#1aa260', 'm'), [ride.id])
  useFrame(() => {
    const t = useGame.getState().simTime - ride.at
    if (!g.current) return
    g.current.visible = t >= 0 && t < RIDE_TIME
    let x: number
    let moving = true
    if (t < 3) x = 14 - 13.4 * ease(t / 3)
    else if (t < 6) {
      x = 0.6
      moving = false
      if (!said.current && t > 3.3) {
        said.current = true
        useDialogue.getState().speak('外送員', `${ride.room} 的${ride.food}！放櫃台喔～（叭叭）`, 0, 3)
      }
    } else x = 0.6 - 15 * ((t - 6) / 3) ** 1.6
    g.current.position.set(x, 0, 9.6)
    // 進來面向西（-x），停下時轉頭看大廳
    g.current.rotation.y = moving ? -Math.PI / 2 : -Math.PI / 2 - 0.5
    if (wheels.current && moving) wheels.current.children.forEach((w) => (w.rotation.x += 0.4))
  })
  return (
    <group ref={g} visible={false}>
      {/* 機車 */}
      <mesh position={[0, 0.45, 0]}>
        <boxGeometry args={[0.35, 0.35, 1.2]} />
        <meshStandardMaterial color="#d23c3c" />
      </mesh>
      <mesh position={[0, 0.85, 0.5]}>
        <boxGeometry args={[0.5, 0.06, 0.06]} />
        <meshStandardMaterial color="#333" />
      </mesh>
      {/* 後面的外送箱 */}
      <mesh position={[0, 0.95, -0.45]}>
        <boxGeometry args={[0.5, 0.45, 0.45]} />
        <meshStandardMaterial color="#1aa260" />
      </mesh>
      <group ref={wheels}>
        {[0.5, -0.5].map((z) => (
          <mesh key={z} position={[0, 0.22, z]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.22, 0.22, 0.12, 14]} />
            <meshStandardMaterial color="#1a1a1a" />
          </mesh>
        ))}
      </group>
      {/* 騎士（坐著：整個人往下沉一點） */}
      <group position={[0, 0.15, -0.05]} scale={0.9}>
        <Character look={look} />
      </group>
    </group>
  )
}

function Riders() {
  const rides = useFx((s) => s.rides)
  return (
    <>
      {rides.map((r) => (
        <Rider key={r.id} ride={r} />
      ))}
    </>
  )
}

// ───────────────────────── 淹水、小黃鴨 ─────────────────────────

function Duck({ seed, x, z, y, scale = 1 }: { seed: number; x: number; z: number; y: () => number; scale?: number }) {
  const g = useRef<THREE.Group>(null)
  useFrame(({ clock }) => {
    if (!g.current) return
    const t = clock.elapsedTime + seed * 3
    g.current.position.set(x + Math.sin(t * 0.4 + seed) * 0.35, y() + 0.05 + Math.sin(t * 2.2) * 0.02, z + Math.cos(t * 0.33 + seed) * 0.35)
    g.current.rotation.y = t * 0.3 + seed
    g.current.rotation.z = Math.sin(t * 1.7) * 0.15
  })
  return (
    <group ref={g} scale={scale}>
      <mesh position={[0, 0.06, 0]}>
        <sphereGeometry args={[0.1, 12, 8]} />
        <meshStandardMaterial color="#ffd400" emissive="#5a4300" />
      </mesh>
      <mesh position={[0, 0.17, 0.06]}>
        <sphereGeometry args={[0.065, 12, 8]} />
        <meshStandardMaterial color="#ffd400" emissive="#5a4300" />
      </mesh>
      <mesh position={[0, 0.16, 0.13]} rotation={[Math.PI / 2, 0, 0]}>
        <coneGeometry args={[0.03, 0.06, 8]} />
        <meshStandardMaterial color="#ff8a00" />
      </mesh>
    </group>
  )
}

function FloodRoom({ room, deadline }: { room: string; deadline: number }) {
  const info = ROOMS.find((r) => r.id === room)!
  const y = FLOORS[info.floorIndex].y
  const ox = roomOx(room)
  const water = useRef<THREE.Mesh>(null)
  const hall = useRef<THREE.Group>(null)
  const level = () => {
    const p = Math.min(1, Math.max(0, 1 - (deadline - useGame.getState().simTime) / FLOOD_TIME))
    return y + 0.03 + p * 0.22
  }
  useFrame(() => {
    if (water.current) water.current.position.y = level()
    // 水淹到一半：小鴨漂出房門到走廊
    if (hall.current) hall.current.visible = level() - y > 0.12
  })
  const ducks = useMemo(() => Array.from({ length: 6 }, (_, i) => ({ seed: i + room.charCodeAt(0), x: ox + 0.8 + Math.random() * 4.4, z: -5 - Math.random() * 7 })), [ox, room])
  return (
    <group>
      <mesh ref={water} position={[ox + 3, y + 0.05, (-4.1 + D - 7.9) / 2]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[5.9, -4.1 - (D - 7.9) - 0.1]} />
        <meshStandardMaterial color="#4fa3d9" transparent opacity={0.55} roughness={0.1} metalness={0.2} />
      </mesh>
      {ducks.map((d) => (
        <Duck key={d.seed} seed={d.seed} x={d.x} z={d.z} y={level} />
      ))}
      <group ref={hall}>
        <mesh position={[info.door[0], y + 0.02, -3.1]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.9, 24]} />
          <meshStandardMaterial color="#4fa3d9" transparent opacity={0.5} />
        </mesh>
        <Duck seed={91} x={info.door[0] - 0.3} z={-3.0} y={() => y + 0.02} />
        <Duck seed={92} x={info.door[0] + 0.4} z={-3.3} y={() => y + 0.02} scale={1.6} />
      </group>
    </group>
  )
}

function Drips({ room }: { room: string }) {
  const info = ROOMS.find((r) => r.id === room)!
  const y = FLOORS[info.floorIndex].y
  const [x, , z] = fixSpot(room, 'light')
  const drops = useRef<THREE.Group>(null)
  useFrame(({ clock }) => {
    drops.current?.children.forEach((d, i) => {
      const t = (clock.elapsedTime * 0.9 + i / 3) % 1
      d.position.y = 3.4 - t * t * 3.2
      d.position.x = (i - 1) * 0.25
    })
  })
  return (
    <group position={[x, y, z]}>
      <group ref={drops}>
        {[0, 1, 2].map((i) => (
          <mesh key={i}>
            <sphereGeometry args={[0.035, 8, 6]} />
            <meshStandardMaterial color="#6fc3ff" transparent opacity={0.8} />
          </mesh>
        ))}
      </group>
      <mesh position={[0, 0.015, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.7, 20]} />
        <meshStandardMaterial color="#4fa3d9" transparent opacity={0.5} />
      </mesh>
      {/* 接水的紅色水桶 */}
      <mesh position={[0.45, 0.17, 0.2]}>
        <cylinderGeometry args={[0.17, 0.13, 0.34, 14, 1, true]} />
        <meshStandardMaterial color="#d23c3c" side={THREE.DoubleSide} />
      </mesh>
    </group>
  )
}

function Floods() {
  const tasks = useGame((s) => s.tasks)
  return (
    <>
      {tasks.map((t) =>
        t.text.includes('浴缸') ? <FloodRoom key={t.id} room={t.room} deadline={t.deadline} /> : t.text.includes('天花板在滴水') ? <Drips key={t.id} room={t.room} /> : null,
      )}
    </>
  )
}

// ───────────────────────── 入住之神 霓虹燈 ─────────────────────────

const NEON = ['入', '住', '之', '神']
const NEON_COLORS = ['#ff4fd8', '#4ff0ff', '#ffe14f', '#7dff4f']
const NEON_Z = 7.86
const NEON_Y = 3.55
const neonX = (i: number) => 1.35 - i * 0.9

function ComboNeon() {
  const combo = useGame((s) => s.combo)
  const day = useGame((s) => s.day)
  const pop = useFx((s) => s.comboBreak)
  const rainbow = useRef(0)
  const group = useRef<THREE.Group>(null)
  useFrame(({ clock }) => {
    rainbow.current = Math.floor(clock.elapsedTime * 4)
    // 6 連以上整排閃
    if (group.current) group.current.visible = combo < 6 || Math.floor(clock.elapsedTime * 6) % 5 !== 0
  })
  if (day < 2) return null
  const lit = Math.max(0, Math.min(4, combo - 1))
  return (
    <group>
      <Sign text="連擊" position={[0, 3.02, NEON_Z]} rotY={Math.PI} w={0.7} h={0.24} bg="#1a1024" fg={combo >= 2 ? '#ffffff' : '#4a3d55'} font={110} />
      <group ref={group}>
        {NEON.map((ch, i) => (
          <Sign key={ch} text={ch} position={[neonX(i), NEON_Y, NEON_Z]} rotY={Math.PI} w={0.82} h={0.82} bg="#1a1024" fg={i < lit ? NEON_COLORS[i] : '#3a3040'} font={200} />
        ))}
      </group>
      {pop && <NeonPop key={pop.at} at={pop.at} n={pop.n} />}
    </group>
  )
}

/** 連擊斷掉：亮著的字各炸出一團火花 */
function NeonPop({ at, n }: { at: number; n: number }) {
  const g = useRef<THREE.Group>(null)
  const sparks = useMemo(
    () =>
      Array.from({ length: Math.min(4, Math.max(1, n - 1)) * 8 }, (_, k) => ({
        x0: neonX(Math.floor(k / 8)),
        vx: (Math.random() - 0.5) * 2.4,
        vy: Math.random() * 1.8,
        vz: -Math.random() * 1.6,
      })),
    [n],
  )
  useFrame(() => {
    const t = (performance.now() - at) / 1000
    if (!g.current) return
    g.current.visible = t < 1.4
    g.current.children.forEach((m, i) => {
      const s = sparks[i]
      m.position.set(s.x0 + s.vx * t, NEON_Y + s.vy * t - 4.9 * t * t, NEON_Z + s.vz * t)
    })
  })
  return (
    <group ref={g}>
      {sparks.map((_, i) => (
        <mesh key={i}>
          <sphereGeometry args={[0.03, 6, 4]} />
          <meshBasicMaterial color={i % 2 ? '#fff6a0' : '#ff9a3c'} toneMapped={false} />
        </mesh>
      ))}
    </group>
  )
}

// ───────────────────────── 沒打掃的房間 ─────────────────────────

function Mess({ room, sleeper }: { room: string; sleeper: boolean }) {
  const info = ROOMS.find((r) => r.id === room)!
  const y = FLOORS[info.floorIndex].y
  const ox = roomOx(room)
  const bedX = room.endsWith('01') ? ox + 0.9 : ox + 0.75
  const zzz = useMemo(() => labelTexture('Z z z', { bg: 'rgba(0,0,0,0)', fg: '#2f4fd0', font: 120 }), [])
  const z = useRef<THREE.Group>(null)
  useFrame(({ clock }) => {
    if (z.current) z.current.position.y = y + 1.35 + Math.sin(clock.elapsedTime * 1.5) * 0.08
  })
  return (
    <group>
      {/* 披薩盒（在床上） */}
      <mesh position={[bedX + 0.15, y + 0.72, D - 5.95]} rotation={[0, 0.4, 0]}>
        <boxGeometry args={[0.45, 0.05, 0.45]} />
        <meshStandardMaterial color="#c8a06a" />
      </mesh>
      {/* 地上的毛巾 */}
      <mesh position={[ox + 2.6, y + 0.02, D - 3.6]} rotation={[-Math.PI / 2, 0, 0.7]}>
        <planeGeometry args={[0.7, 0.4]} />
        <meshStandardMaterial color="#f4f4f4" side={THREE.DoubleSide} />
      </mesh>
      {/* 啤酒罐 */}
      {[0, 1, 2].map((i) => (
        <mesh key={i} position={[ox + 3.2 + i * 0.22, y + (i === 2 ? 0.05 : 0.09), D - 2.8 + i * 0.15]} rotation={[i === 2 ? Math.PI / 2 : 0, 0, 0]}>
          <cylinderGeometry args={[0.04, 0.04, 0.17, 10]} />
          <meshStandardMaterial color={i % 2 ? '#2b8a3e' : '#c9b037'} metalness={0.6} roughness={0.3} />
        </mesh>
      ))}
      {/* 前一位客人還在睡：棉被鼓一包＋Zzz */}
      {sleeper && (
        <>
          <mesh position={[bedX, y + 0.72, D - 6.9]} scale={[0.45, 0.2, 0.85]}>
            <sphereGeometry args={[1, 16, 10]} />
            <meshStandardMaterial color="#7da0d0" />
          </mesh>
          <mesh position={[bedX, y + 0.8, D - 7.55]}>
            <sphereGeometry args={[0.13, 12, 8]} />
            <meshStandardMaterial color="#f1c27d" />
          </mesh>
          <group ref={z} position={[bedX, y + 1.35, D - 7.4]}>
            <Billboard>
              <mesh>
                <planeGeometry args={[0.9, 0.45]} />
                <meshBasicMaterial map={zzz} transparent toneMapped={false} />
              </mesh>
            </Billboard>
          </group>
        </>
      )}
    </group>
  )
}

function Messes() {
  const hk = useGame((s) => s.housekeeping)
  // 用字串選，避免每幀產生新陣列造成重繪
  const dirtyStays = useGame((s) =>
    s.bookings
      .filter((b) => b.dirty === 'dirty' && b.room)
      .map((b) => `${b.room}:${b.sleeper ? 1 : 0}`)
      .join(','),
  )
  const rooms = new Map<string, boolean>()
  for (const r of Object.keys(hk)) rooms.set(r, sleeperIn(r))
  // 硬給客人的髒房：客人進門發現之前都還在
  for (const s of dirtyStays ? dirtyStays.split(',') : []) {
    const [room, z] = s.split(':')
    rooms.set(room, z === '1')
  }
  return (
    <>
      {[...rooms].map(([r, s]) => (
        <Mess key={r} room={r} sleeper={s} />
      ))}
    </>
  )
}

export function Gags3D() {
  return (
    <>
      <Riders />
      <Floods />
      <ComboNeon />
      <Messes />
    </>
  )
}
