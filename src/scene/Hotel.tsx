import { CuboidCollider, RigidBody } from '@react-three/rapier'
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { labelTexture } from './labelTexture'
import { Swappable } from './Swappable'
import { MODELS } from '../assets/manifest'
import { FLOORS, ROOF_Y, ROOMS, ROOM_FLOORS, KEY_Z, keyHook, useGame, type Vec3 } from '../store'
import { D, HALL_END, HALL_WEST, ROOM_BACK, roomOx, type FixTarget } from '../roomLayout'

/** 灰盒積木：用最小角與最大角描述一個方塊，比較好排版面。 */
export function B({
  min,
  max,
  color,
  surface = false,
  collide = true,
  opacity,
  userData,
  hidden = false,
}: {
  min: Vec3
  max: Vec3
  color: string
  surface?: boolean
  collide?: boolean
  opacity?: number
  userData?: Record<string, unknown>
  /** 只留碰撞箱、不畫出來（外觀換成模型時用） */
  hidden?: boolean
}) {
  const size: Vec3 = [max[0] - min[0], max[1] - min[1], max[2] - min[2]]
  const pos: Vec3 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2]
  const mesh = (
    <mesh position={collide ? undefined : pos} userData={{ surface, ...userData }} receiveShadow castShadow={!opacity} visible={!hidden}>
      <boxGeometry args={size} />
      <meshStandardMaterial color={color} transparent={opacity !== undefined} opacity={opacity ?? 1} roughness={0.85} />
    </mesh>
  )
  if (!collide) return mesh
  return (
    <RigidBody type="fixed" colliders="cuboid" position={pos}>
      {mesh}
    </RigidBody>
  )
}

/** 貼在牆上的文字牌子。rotY 決定面向，0 = 面向 +z。 */
export function Sign({ text, position, rotY = 0, w = 0.5, h = 0.25, bg, fg, font, userData }: { text: string; position: Vec3; rotY?: number; w?: number; h?: number; bg?: string; fg?: string; font?: number; userData?: Record<string, unknown> }) {
  const tex = labelTexture(text, { bg, fg, width: Math.round((512 * (w / h)) / 2), height: 256, font })
  return (
    <mesh position={position} rotation={[0, rotY, 0]} userData={userData}>
      <planeGeometry args={[w, h]} />
      <meshBasicMaterial map={tex} toneMapped={false} />
    </mesh>
  )
}

/** 這個東西有沒有換成模型（有的話灰盒只留碰撞箱） */
const HAS = {
  nightstand: !!MODELS.nightstand.url,
  desk: !!MODELS.desk.url,
  chair: !!MODELS.chair.url,
  wardrobe: !!MODELS.wardrobe.url,
  tvCabinet: !!MODELS['tv-cabinet'].url,
  sink: !!MODELS.sink.url,
  counter: !!MODELS.counter.url,
  coffeeTable: !!MODELS['coffee-table'].url,
}

/** 電視畫面、電腦螢幕（另外畫的平面）的高度與大小，對齊模型的螢幕 */
const TV_SCREEN_Y = 0.98
const TV_SCREEN: [number, number] = [1.0, 0.55]

const WOOD = '#c9a27a'
const WALL = '#f3e6d0'
const COUNTER = '#8b5a3c'
const COUNTER_TOP = '#d9b48a'
const WHITE = '#fafafa'
/** 每層樓不同顏色的地毯，方便玩家記樓層 */
const FLOOR_STYLE: Record<string, { carpet: string; wall: string; sign: string }> = {
  '2': { carpet: '#b5524a', wall: '#efe3f2', sign: '#b5524a' },
  '3': { carpet: '#3f7d6e', wall: '#e4f0ea', sign: '#3f7d6e' },
  '5': { carpet: '#4a5fa8', wall: '#e5e9f5', sign: '#4a5fa8' },
  '6': { carpet: '#a8794a', wall: '#f5ede1', sign: '#a8794a' },
  '7': { carpet: '#7a5a9a', wall: '#efe9f5', sign: '#7a5a9a' },
  '8': { carpet: '#4f8a3c', wall: '#eaf3e4', sign: '#4f8a3c' },
}

/** 床：碰撞箱固定，外觀可以換成模型（原點在床的地面中心） */
function Bed({ x0, x1, y, z0 = -7.9, z1 = -5.9, blanket }: { x0: number; x1: number; y: number; z0?: number; z1?: number; blanket: string }) {
  const cx = (x0 + x1) / 2
  const cz = (z0 + z1) / 2
  const hx = (x1 - x0) / 2
  const hz = (z1 - z0) / 2
  return (
    <>
      <RigidBody type="fixed" colliders={false} position={[cx, y + 0.25, cz]}>
        <CuboidCollider args={[hx, 0.25, hz]} />
      </RigidBody>
      <group position={[cx, y, cz]}>
        <Swappable id={hx > 0.75 ? 'bed-double' : 'bed'} fit={[hx * 2, hz * 2]}>
          <B min={[-hx, 0, -hz]} max={[hx, 0.35, hz]} color="#7a5a43" collide={false} />
          <B min={[-hx + 0.03, 0.35, -hz + 0.03]} max={[hx - 0.03, 0.5, hz - 0.03]} color={WHITE} surface collide={false} />
          <B min={[-hx + 0.03, 0.5, -hz + 0.6]} max={[hx - 0.03, 0.53, hz - 0.03]} color={blanket} collide={false} />
          <B min={[-hx + 0.15, 0.5, -hz + 0.08]} max={[hx - 0.15, 0.62, -hz + 0.45]} color={WHITE} collide={false} />
          <B min={[-hx, 0, -hz]} max={[hx, 1.0, -hz + 0.06]} color="#5c4033" collide={false} />
        </Swappable>
      </group>
    </>
  )
}

/** 1F 櫃台後面的備品櫃：上層毛巾、下層枕頭，拿不完 */
function SupplyCabinet() {
  const x0 = 3.0
  const x1 = 4.6
  const z0 = BACK_WALL
  const z1 = BACK_WALL + 0.58
  const towel = { action: 'supply', obj: 'towel' }
  const pillow = { action: 'supply', obj: 'pillow' }
  return (
    <group>
      {/* 櫃體：背板、側板、頂板 */}
      <B min={[x0, 0, z0]} max={[x1, 1.9, z0 + 0.03]} color="#8b6346" />
      <B min={[x0, 0, z0]} max={[x0 + 0.04, 1.9, z1]} color="#7a5a43" />
      <B min={[x1 - 0.04, 0, z0]} max={[x1, 1.9, z1]} color="#7a5a43" />
      <B min={[x0, 1.86, z0]} max={[x1, 1.9, z1]} color="#7a5a43" collide={false} />
      {[0.08, 0.7, 1.3].map((h) => (
        <B key={h} min={[x0 + 0.04, h - 0.03, z0 + 0.03]} max={[x1 - 0.04, h, z1]} color="#9c7352" collide={false} />
      ))}
      {/* 上層：一疊疊毛巾 */}
      <group userData={towel}>
        {[0, 1, 2, 3].map((i) =>
          [0, 1, 2].map((j) => (
            <B key={`${i}-${j}`} min={[x0 + 0.1 + i * 0.36, 1.3 + j * 0.07, z0 + 0.1]} max={[x0 + 0.4 + i * 0.36, 1.365 + j * 0.07, z0 + 0.42]} color={j % 2 ? '#e9e3d6' : '#f6f3ec'} collide={false} userData={towel} />
          )),
        )}
        <B min={[x0 + 0.05, 1.3, z0 + 0.03]} max={[x1 - 0.05, 1.82, z1]} color="#000" collide={false} userData={towel} opacity={0.001} />
      </group>
      {/* 中層：枕頭 */}
      <group userData={pillow}>
        {[0, 1, 2].map((i) => (
          <mesh key={i} position={[x0 + 0.32 + i * 0.48, 0.79, z0 + 0.3]} scale={[0.22, 0.08, 0.16]} userData={pillow} castShadow>
            <sphereGeometry args={[1, 16, 10]} />
            <meshStandardMaterial color="#ffffff" />
          </mesh>
        ))}
        <B min={[x0 + 0.05, 0.7, z0 + 0.03]} max={[x1 - 0.05, 1.27, z1]} color="#000" collide={false} userData={pillow} opacity={0.001} />
      </group>
      <Sign text="備品櫃" position={[(x0 + x1) / 2, 2.05, z0 + 0.04]} w={0.7} h={0.24} bg="#3b6e8f" font={100} />
      <Sign text="毛巾" position={[x0 + 0.25, 1.55, z1 + 0.005]} rotY={0} w={0.3} h={0.12} bg="#5b8fc7" font={80} userData={towel} />
      <Sign text="枕頭" position={[x0 + 0.25, 1.02, z1 + 0.005]} rotY={0} w={0.3} h={0.12} bg="#8e7cc3" font={80} userData={pillow} />
    </group>
  )
}

/** 樓梯兩條並排的通道（x 範圍） */
const LANE_A: [number, number] = [5.6, 7.9]
const LANE_B: [number, number] = [3.4, 5.5]
/** 折返平台的 z 範圍（大廳南側） */
const LANDING_Z: [number, number] = [6, 7.6]

/**
 * 一段樓梯：從 (z0, y0) 走到 (z1, y1)。
 * 看得到的是一階一階，踩的是一塊斜板（角色控制器走斜坡比走台階順）；兩側可加扶手。
 */
function Flight({ x, z0, z1, y0, y1, solid = false, rails }: { x: [number, number]; z0: number; z1: number; y0: number; y1: number; solid?: boolean; rails: ('w' | 'e')[] }) {
  const n = 16
  const run = z1 - z0
  const rise = (y1 - y0) / n
  const len = Math.hypot(y1 - y0, run)
  const angle = Math.atan((y1 - y0) / -run)
  const [x0, x1] = x
  const hw = (x1 - x0) / 2
  return (
    <group>
      {Array.from({ length: n }, (_, i) => {
        const top = y0 + rise * (i + 1)
        const za = z0 + (run * i) / n
        const zb = z0 + (run * (i + 1)) / n
        return (
          <group key={i}>
            {/* 踏面＋踢面一路補到下面的斜板，從側面看是實心的 */}
            <B min={[x0, solid ? y0 : top - rise - 0.12, Math.min(za, zb)]} max={[x1, top - 0.03, Math.max(za, zb)]} color="#d6c2a4" collide={false} />
            <B min={[x0, top - 0.03, Math.min(za, zb)]} max={[x1, top, Math.max(za, zb)]} color="#8b5a3c" collide={false} />
          </group>
        )
      })}
      <RigidBody type="fixed" colliders={false} position={[(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2]} rotation={[angle, 0, 0]}>
        <CuboidCollider args={[hw, 0.05, len / 2]} position={[0, -0.05, 0]} />
        {!solid && (
          <mesh position={[0, -0.22, 0]} receiveShadow castShadow>
            <boxGeometry args={[hw * 2 - 0.01, 0.3, len]} />
            <meshStandardMaterial color="#e9e1d3" />
          </mesh>
        )}
        {rails.map((side) => {
          const rx = side === 'w' ? -hw : hw
          return (
            <group key={side}>
              <CuboidCollider args={[0.04, 0.5, len / 2]} position={[rx, 0.5, 0]} />
              {/* 不透明的實心欄板，從斜板底一路到扶手 */}
              <mesh position={[rx, 0.3, 0]} castShadow receiveShadow>
                <boxGeometry args={[0.1, 1.3, len]} />
                <meshStandardMaterial color="#efe7da" />
              </mesh>
              <mesh position={[rx, 0.97, 0]}>
                <boxGeometry args={[0.14, 0.06, len]} />
                <meshStandardMaterial color="#8b5a3c" />
              </mesh>
            </group>
          )
        })}
      </RigidBody>
    </group>
  )
}

/** 每層樓都走得到的樓梯：1F→2F 一段直上，2F 以上是折返梯（B 道上半層到平台，再從 A 道上到下一層） */
function Stairs() {
  return (
    <group>
      <Flight x={LANE_A} z0={6} z1={-2} y0={0} y1={4} solid rails={['w']} />
      <Sign text="樓梯 ↑" position={[6.75, 1.0, 6.05]} w={0.8} h={0.28} bg="#2d3a4a" fg="#fff" font={120} />
      {ROOM_FLOORS.slice(0, -1).map((f) => {
        const y = f.y
        return (
          <group key={f.label}>
            <Flight x={LANE_B} z0={-2} z1={LANDING_Z[0]} y0={y} y1={y + 2} rails={['w', 'e']} />
            <B min={[LANE_B[0], y + 1.75, LANDING_Z[0]]} max={[LANE_A[1], y + 2, LANDING_Z[1]]} color="#d6c2a4" surface />
            <B min={[LANE_B[0], y + 1.97, LANDING_Z[0]]} max={[LANE_A[1], y + 2, LANDING_Z[1]]} color="#8b5a3c" collide={false} />
            <B min={[LANE_B[0], y + 2, LANDING_Z[1] - 0.05]} max={[LANE_A[1], y + 3, LANDING_Z[1]]} color={WHITE} />
            <B min={[LANE_B[0] - 0.1, y + 1.75, LANDING_Z[0]]} max={[LANE_B[0], y + 3, LANDING_Z[1]]} color="#efe7da" />
            <Flight x={LANE_A} z0={LANDING_Z[0]} z1={-2} y0={y + 2} y1={y + 4} rails={['w']} />
          </group>
        )
      })}
    </group>
  )
}

/** 一層客房樓：走廊（z -4…-2）＋兩間房（房型看 ROOMS）。 */
function RoomFloor({ label, y }: { label: string; y: number }) {
  const s = FLOOR_STYLE[label]
  const top = y + 3.8
  // 樓梯口：A 道（x 5.6–7.9）從樓下上來；不是頂樓的話，B 道（x 3.4–5.5）往樓上
  const isTop = label === ROOM_FLOORS.at(-1)!.label
  const gapFrom = isTop ? LANE_A[0] : LANE_B[0]
  return (
    <group>
      <B min={[-8, y - 0.2, ROOM_BACK - 0.1]} max={[8, y, -2]} color={s.carpet} surface />
      {/* 客房層的外牆（客房比大廳深，後牆在 ROOM_BACK） */}
      <B min={[-8, y, ROOM_BACK - 0.2]} max={[8, top + 0.2, ROOM_BACK]} color={WALL} />
      <B min={[-8.1, y, ROOM_BACK - 0.2]} max={[-7.9, top + 0.2, -8]} color={WALL} />
      <B min={[7.9, y, ROOM_BACK - 0.2]} max={[8.1, top + 0.2, -8]} color={WALL} />
      {/* 天井欄杆，樓梯口留缺口 */}
      <B min={[-8, y, -2.05]} max={[gapFrom, y + 1, -1.95]} color={WHITE} />
      <Sign text={isTop ? '↓ 樓梯' : '↕ 樓梯'} position={[gapFrom - 0.45, y + 1.25, -2.0]} w={0.7} h={0.26} bg="#2d3a4a" fg="#fff" font={110} />
      {/* 走廊與客房之間的牆（留門洞） */}
      <B min={[-7.9, y, -4.1]} max={[-5, top, -3.9]} color={s.wall} />
      <B min={[-4, y, -4.1]} max={[1, top, -3.9]} color={s.wall} />
      <B min={[2, y, -4.1]} max={[4, top, -3.9]} color={s.wall} />
      <B min={[-5, y + 2.4, -4.1]} max={[-4, top, -3.9]} color={s.wall} />
      <B min={[1, y + 2.4, -4.1]} max={[2, top, -3.9]} color={s.wall} />
      <B min={[-2.1, y, ROOM_BACK]} max={[-1.9, top, -4.1]} color={s.wall} />
      <B min={[3.9, y, ROOM_BACK]} max={[4.1, top, -4.1]} color={s.wall} />
      <Sign text={`${label}01`} position={[-5.5, y + 1.6, -3.88]} w={0.4} h={0.2} bg={s.sign} font={150} />
      <Sign text={`${label}02`} position={[0.5, y + 1.6, -3.88]} w={0.4} h={0.2} bg={s.sign} font={150} />
      <Sign text={`${label}F`} position={[-6.3, y + 2.6, -3.88]} w={0.7} h={0.5} bg={s.sign} font={170} />

      {/* 樓下看上來的天花板（不然會看到上一層的地毯底） */}
      <B min={[-8, y - 0.23, ROOM_BACK - 0.1]} max={[8, y - 0.21, -2]} color="#f6f1e8" collide={false} />
      <RoomInterior roomId={`${label}01`} y={y} beds={bedsOf(`${label}01`)} s={s} />
      <RoomInterior roomId={`${label}02`} y={y} beds={bedsOf(`${label}02`)} s={s} />
      <pointLight position={[-2, y + 3.2, D - 3.6]} intensity={14} distance={15} color="#ffe7c4" />
    </group>
  )
}

/** 小圓柱（家具腳、燈座之類） */
function Cyl({ p, r, h, color, r2, seg = 14, emissive }: { p: Vec3; r: number; h: number; color: string; r2?: number; seg?: number; emissive?: string }) {
  return (
    <mesh position={p} castShadow receiveShadow>
      <cylinderGeometry args={[r, r2 ?? r, h, seg]} />
      <meshStandardMaterial color={color} emissive={emissive ?? '#000'} emissiveIntensity={emissive ? 0.8 : 0} roughness={0.6} />
    </mesh>
  )
}

/** 床頭櫃＋檯燈 */
function Nightstand({ x0, y, z0 = -7.9 }: { x0: number; y: number; z0?: number }) {
  return (
    <>
      <B min={[x0, y, z0]} max={[x0 + 0.48, y + 0.5, z0 + 0.45]} color="#7a5a43" surface hidden={HAS.nightstand} />
      <group position={[x0 + 0.24, y, z0 + 0.225]}>
        <Swappable id="nightstand" fit={[0.48, 0.45, 0.5]} userData={{ surface: true }}>
          <B min={[-0.24, 0, -0.225]} max={[0.24, 0.5, 0.225]} color="#7a5a43" surface collide={false} />
          <B min={[-0.2, 0.28, 0.215]} max={[0.2, 0.3, 0.235]} color="#d4af37" collide={false} />
        </Swappable>
      </group>
      <Cyl p={[x0 + 0.24, y + 0.53, z0 + 0.22]} r={0.07} h={0.06} color="#d4af37" />
      <Cyl p={[x0 + 0.24, y + 0.66, z0 + 0.22]} r={0.015} h={0.22} color="#d4af37" />
      <Cyl p={[x0 + 0.24, y + 0.82, z0 + 0.22]} r={0.09} r2={0.14} h={0.18} color="#fff4d6" emissive="#ffd98a" />
    </>
  )
}

type BedLayout = 1 | 'double' | 'triple' | 'family'
function bedsOf(roomId: string): BedLayout {
  const r = ROOMS.find((x) => x.id === roomId)
  return r?.max === 4 ? 'family' : r?.max === 3 ? 'triple' : r?.max === 2 ? 'double' : 1
}

/** 上下舖：下舖一張單人床，上舖架在 1.25 公尺高，旁邊一把梯子 */
function BunkBed({ x0, x1, y, z0, z1, blanket }: { x0: number; x1: number; y: number; z0: number; z1: number; blanket: string }) {
  const wood = '#8b6346'
  const cx = (x0 + x1) / 2
  const cz = (z0 + z1) / 2
  // 外觀以床的地面中心為原點，碰撞箱另外放（換成模型也照樣擋人）
  const L = (v: number, c: number) => v - c
  const X0 = L(x0, cx)
  const X1 = L(x1, cx)
  const Z0 = L(z0, cz)
  const Z1 = L(z1, cz)
  return (
    <group>
      <RigidBody type="fixed" colliders={false} position={[cx, y, cz]}>
        <CuboidCollider args={[(x1 - x0) / 2, 0.25, (z1 - z0) / 2]} position={[0, 0.25, 0]} />
        <CuboidCollider args={[(x1 - x0) / 2, 0.03, (z1 - z0) / 2]} position={[0, 1.25, 0]} />
      </RigidBody>
      <group position={[cx, y, cz]}>
        <Swappable id="bed-bunk" fit={[x1 - x0, z1 - z0]}>
          {/* 下舖 */}
          <B min={[X0, 0, Z0]} max={[X1, 0.35, Z1]} color="#7a5a43" collide={false} />
          <B min={[X0 + 0.03, 0.35, Z0 + 0.03]} max={[X1 - 0.03, 0.5, Z1 - 0.03]} color={WHITE} collide={false} />
          <B min={[X0 + 0.03, 0.5, Z0 + 0.6]} max={[X1 - 0.03, 0.53, Z1 - 0.03]} color={blanket} collide={false} />
          <B min={[X0 + 0.15, 0.5, Z0 + 0.08]} max={[X1 - 0.15, 0.62, Z0 + 0.45]} color={WHITE} collide={false} />
          {/* 四根柱子 */}
          {[X0, X1 - 0.06].flatMap((x) =>
            [Z0, Z1 - 0.06].map((z) => <B key={`${x}${z}`} min={[x, 0, z]} max={[x + 0.06, 1.75, z + 0.06]} color={wood} collide={false} />),
          )}
          {/* 上舖床板、床墊、棉被、枕頭、護欄 */}
          <B min={[X0, 1.22, Z0]} max={[X1, 1.28, Z1]} color={wood} collide={false} />
          <B min={[X0 + 0.05, 1.28, Z0 + 0.05]} max={[X1 - 0.05, 1.42, Z1 - 0.05]} color="#f6f3ec" collide={false} />
          <B min={[X0 + 0.04, 1.42, Z0 + 0.6]} max={[X1 - 0.04, 1.47, Z1 - 0.04]} color={blanket} collide={false} />
          <B min={[X0 + 0.15, 1.42, Z0 + 0.12]} max={[X1 - 0.15, 1.52, Z0 + 0.45]} color="#ffffff" collide={false} />
          <B min={[X0 + 0.06, 1.5, Z1 - 0.05]} max={[X1 - 0.5, 1.58, Z1 - 0.01]} color={wood} collide={false} />
          {/* 梯子 */}
          {[0, 1, 2, 3].map((i) => (
            <B key={i} min={[X1 - 0.42, 0.3 + i * 0.3, Z1 - 0.04]} max={[X1 - 0.08, 0.33 + i * 0.3, Z1 - 0.01]} color={wood} collide={false} />
          ))}
        </Swappable>
      </group>
    </group>
  )
}

function RoomInterior({ roomId, y, beds, s }: { roomId: string; y: number; beds: BedLayout; s: { carpet: string; wall: string; sign: string } }) {
  const ox = roomOx(roomId)
  const bx = ox + 4.3 // 浴室西牆
  const tile = '#eef2f3'
  const broken = useGame((st) => st.tasks.find((t) => t.room === roomId)?.target)
  /** 可以點來處理客房事件的東西 */
  const fix = (obj: FixTarget) => ({ action: 'fix', room: roomId, obj })
  const bz0 = D - 7.9 // 床頭（後牆）
  const bz1 = D - 5.8
  return (
    <group>
      {/* ── 床（翻床底找遙控器） ── */}
      <group userData={fix('remote')}>
        {beds === 1 ? (
          <>
            <Bed x0={ox + 0.3} x1={ox + 1.5} y={y} z0={bz0} z1={bz1} blanket={s.sign} />
            <Nightstand x0={ox + 1.6} y={y} z0={bz0} />
          </>
        ) : beds === 'family' ? (
          <>
            <Bed x0={ox + 0.2} x1={ox + 1.9} y={y} z0={bz0} z1={bz1} blanket={s.sign} />
            <BunkBed x0={ox + 2.0} x1={ox + 3.0} y={y} z0={bz0} z1={bz1} blanket="#f2b134" />
          </>
        ) : beds === 'double' ? (
          <>
            <Bed x0={ox + 0.3} x1={ox + 2.1} y={y} z0={bz0} z1={bz1} blanket={s.sign} />
            <Nightstand x0={ox + 2.2} y={y} z0={bz0} />
          </>
        ) : (
          // 三人房：一張雙人床＋一張單人床
          <>
            <Bed x0={ox + 0.2} x1={ox + 1.9} y={y} z0={bz0} z1={bz1} blanket={s.sign} />
            <Bed x0={ox + 2.05} x1={ox + 2.95} y={y} z0={bz0} z1={bz1} blanket="#f2b134" />
          </>
        )}
      </group>
      {/* 地毯（床尾到電視之間） */}
      <B min={[ox + 0.9, y, D - 5.6]} max={[ox + 3.9, y + 0.012, D - 2.2]} color="#e8dcc4" collide={false} surface />
      <B min={[ox + 1.0, y + 0.012, D - 5.5]} max={[ox + 3.8, y + 0.014, D - 2.3]} color="#c9b48f" collide={false} />

      {/* ── 玄關走道：左邊隔間牆、右邊浴室，走到底才是臥室 ── */}
      <B min={[ox + HALL_WEST, y, HALL_END]} max={[ox + HALL_WEST + 0.1, y + 3.8, -4.1]} color={s.wall} />
      <B min={[ox + HALL_WEST + 0.1, y, HALL_END]} max={[ox + 4.3, y + 0.013, -4.1]} color="#cdbb9a" collide={false} />
      <Cyl p={[ox + 3.5, y + 3.77, -5.6]} r={0.16} h={0.04} color="#fff8e6" emissive="#ffe7b0" />

      {/* ── 冷氣（床頭上方） ── */}
      <group userData={fix('ac')}>
        <B min={[ox + 0.9, y + 2.65, D - 7.9]} max={[ox + 2.1, y + 3.0, D - 7.65]} color="#f5f5f2" collide={false} />
        <B min={[ox + 0.95, y + 2.68, D - 7.64]} max={[ox + 2.05, y + 2.72, D - 7.62]} color="#b9c2c8" collide={false} />
        <mesh position={[ox + 1.95, y + 2.9, D - 7.64]}>
          <circleGeometry args={[0.015, 8]} />
          <meshBasicMaterial color={broken === 'ac' ? '#ff3b30' : '#35d07f'} />
        </mesh>
      </group>

      {/* ── 書桌、椅子、窗戶 ── */}
      <B min={[ox + 3.1, y + 0.72, D - 7.9]} max={[ox + 4.2, y + 0.77, D - 7.35]} color="#a77b56" surface hidden={HAS.desk} />
      {[ox + 3.15, ox + 4.15].map((lx) => (
        <B key={lx} min={[lx - 0.03, y, D - 7.88]} max={[lx + 0.03, y + 0.72, D - 7.4]} color="#7a5a43" hidden={HAS.desk} />
      ))}
      {HAS.desk && (
        <group position={[ox + 3.65, y, D - 7.625]}>
          <Swappable id="desk" fit={[1.1, 0.55, 0.77]} userData={{ surface: true }}>
            {null}
          </Swappable>
        </group>
      )}
      <B min={[ox + 3.45, y + 0.42, D - 7.15]} max={[ox + 3.85, y + 0.47, D - 6.75]} color="#5c4033" hidden={HAS.chair} />
      <group position={[ox + 3.65, y, D - 6.95]}>
        <Swappable id="chair" fit={[0.45, 0.45, 0.95]}>
          <B min={[-0.2, 0.47, 0.16]} max={[0.2, 0.95, 0.2]} color="#5c4033" collide={false} />
          {[[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]].map(([lx, lz]) => (
            <B key={`${lx}${lz}`} min={[lx - 0.02, 0, lz - 0.02]} max={[lx + 0.02, 0.42, lz + 0.02]} color="#3e2c22" collide={false} />
          ))}
        </Swappable>
      </group>
      {/* 窗戶（外面是天空），兩側窗簾：窗簾拉不起來時一邊掉下來 */}
      <B min={[ox + 3.0, y + 1.05, D - 7.9]} max={[ox + 4.3, y + 2.45, D - 7.86]} color="#5c4033" collide={false} />
      <mesh position={[ox + 3.65, y + 1.75, D - 7.855]}>
        <planeGeometry args={[1.2, 1.3]} />
        <meshBasicMaterial color="#cfe8ff" toneMapped={false} />
      </mesh>
      <B min={[ox + 3.64, y + 1.1, D - 7.85]} max={[ox + 3.66, y + 2.4, D - 7.84]} color="#5c4033" collide={false} />
      <B min={[ox + 3.05, y + 1.74, D - 7.85]} max={[ox + 4.25, y + 1.76, D - 7.84]} color="#5c4033" collide={false} />
      <group userData={fix('curtain')}>
        <B min={[ox + 2.75, y + 0.9, D - 7.84]} max={[ox + 3.05, y + 2.6, D - 7.74]} color={s.sign} collide={false} />
        {broken === 'curtain' ? (
          <B min={[ox + 3.3, y + 0.9, D - 7.84]} max={[ox + 4.3, y + 2.4, D - 7.74]} color={s.sign} collide={false} />
        ) : (
          <B min={[ox + 4.25, y + 0.9, D - 7.84]} max={[ox + 4.3, y + 2.6, D - 7.74]} color={s.sign} collide={false} />
        )}
        <B min={[ox + 2.7, y + 2.6, D - 7.86]} max={[ox + 4.35, y + 2.65, D - 7.72]} color="#5c4033" collide={false} />
      </group>

      {/* ── 衣櫃（西牆前段） ── */}
      <B min={[ox, y, -5.3]} max={[ox + 0.6, y + 2.1, -4.15]} color="#8b6346" hidden={HAS.wardrobe} />
      <group position={[ox + 0.3, y, -4.725]}>
        <Swappable id="wardrobe" fit={[0.6, 1.15, 2.1]}>
          <B min={[0.3, 0.05, -0.525]} max={[0.31, 2.05, -0.015]} color="#9c7352" collide={false} />
          <B min={[0.3, 0.05, 0.015]} max={[0.31, 2.05, 0.525]} color="#9c7352" collide={false} />
          <B min={[0.31, 0.95, -0.075]} max={[0.33, 1.25, -0.045]} color="#d4af37" collide={false} />
          <B min={[0.31, 0.95, 0.045]} max={[0.33, 1.25, 0.075]} color="#d4af37" collide={false} />
        </Swappable>
      </group>

      {/* ── 電視櫃＋電視（前牆，對著床） ── */}
      <B min={[ox + 0.9, y, -4.55]} max={[ox + 2.1, y + 0.5, -4.1]} color="#6b4a36" surface hidden={HAS.tvCabinet} />
      <group position={[ox + 1.5, y, -4.325]}>
        <Swappable id="tv-cabinet" fit={[1.2, 0.45, 0.5]} userData={{ surface: true }}>
          <B min={[-0.55, 0.1, -0.235]} max={[-0.02, 0.42, -0.225]} color="#7f5a42" collide={false} />
          <B min={[0.02, 0.1, -0.235]} max={[0.55, 0.42, -0.225]} color="#7f5a42" collide={false} />
        </Swappable>
      </group>
      <group userData={fix('tv')}>
        <group position={[ox + 1.5, y + 0.5, -4.25]}>
          <Swappable id="tv" fit={[1.1, 0.12, 0.88]} userData={fix('tv')}>
            <B min={[-0.08, 0, -0.05]} max={[0.08, 0.03, 0.05]} color="#222" collide={false} />
            <B min={[-0.02, 0.03, -0.02]} max={[0.02, 0.25, 0.02]} color="#222" collide={false} />
            <B min={[-0.55, 0.25, -0.03]} max={[0.55, 0.88, 0.03]} color="#1b1b1f" collide={false} />
          </Swappable>
        </group>
        {/* 畫面另外畫：壞掉時黑屏（換成模型也看得到） */}
        <mesh position={[ox + 1.5, y + TV_SCREEN_Y, -4.32]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={TV_SCREEN} />
          {broken === 'tv' ? (
            <meshStandardMaterial color="#0c0c0e" roughness={0.2} />
          ) : (
            <meshStandardMaterial color="#1d3550" emissive="#2a5d8a" emissiveIntensity={0.35} roughness={0.2} metalness={0.3} />
          )}
        </mesh>
      </group>

      {/* ── 浴室（前右角，門朝西） ── */}
      <B min={[bx, y, -7.0]} max={[bx + 0.1, y + 3.8, -5.5]} color={s.wall} />
      <B min={[bx, y, -4.7]} max={[bx + 0.1, y + 3.8, -4.1]} color={s.wall} />
      <B min={[bx, y + 2.2, -5.5]} max={[bx + 0.1, y + 3.8, -4.7]} color={s.wall} />
      <B min={[bx, y, -7.1]} max={[ox + 5.8, y + 3.8, -7.0]} color={s.wall} />
      <Sign text="浴室" position={[bx - 0.005, y + 2.0, -5.1]} rotY={-Math.PI / 2} w={0.34} h={0.14} bg="#3b6e8f" font={90} />
      <B min={[bx + 0.1, y, -7.0]} max={[ox + 5.8, y + 0.015, -4.1]} color={tile} collide={false} />
      <B min={[ox + 5.78, y, -7.0]} max={[ox + 5.8, y + 1.2, -4.1]} color="#cfe0e6" collide={false} />
      {/* 馬桶 */}
      <group position={[ox + 5.4, y, -6.4]} userData={fix('toilet')}>
        <group position={[0.1, 0, 0]}>
          <Swappable id="toilet" fit={[0.62, 0.44]} userData={fix('toilet')}>
            <group position={[-0.1, 0, 0]}>
              <B min={[0.15, 0.35, -0.2]} max={[0.38, 0.8, 0.2]} color="#fbfbfb" collide={false} />
              <B min={[0.13, 0.78, -0.22]} max={[0.4, 0.82, 0.22]} color="#f0f0f0" collide={false} />
              <Cyl p={[0, 0.18, 0]} r={0.14} r2={0.12} h={0.36} color="#fbfbfb" />
              <Cyl p={[-0.04, 0.38, 0]} r={0.2} h={0.06} color="#f4f4f4" />
              <Cyl p={[-0.04, 0.415, 0]} r={0.16} h={0.01} color="#9fc9d9" seg={18} />
            </group>
          </Swappable>
        </group>
        {/* 塞住時馬桶冒出一灘髒水（換成模型也看得到） */}
        {broken === 'toilet' && (
          <mesh position={[-0.25, 0.012, 0]} rotation={[-Math.PI / 2, 0, 0]} userData={fix('toilet')}>
            <circleGeometry args={[0.32, 20]} />
            <meshStandardMaterial color="#7a6a3a" roughness={0.2} />
          </mesh>
        )}
      </group>
      <RigidBody type="fixed" colliders={false} position={[ox + 5.45, y + 0.4, -6.4]}>
        <CuboidCollider args={[0.3, 0.4, 0.22]} />
      </RigidBody>
      {/* 洗手台＋鏡子 */}
      <B min={[ox + 5.3, y, -5.0]} max={[ox + 5.8, y + 0.86, -4.3]} color="#6b4a36" hidden={HAS.sink} />
      <group position={[ox + 5.54, y, -4.65]}>
        <Swappable id="sink" fit={[0.5, 0.7, 0.86]} userData={fix('sink')}>
          <B min={[-0.24, 0.82, -0.37]} max={[0.26, 0.86, 0.37]} color="#e9e4dc" collide={false} />
          <group userData={fix('sink')}>
            <Cyl p={[-0.02, 0.87, 0]} r={0.17} h={0.02} color="#fbfbfb" />
            <Cyl p={[0.18, 0.95, 0]} r={0.015} h={0.18} color="#c8ccd0" />
            <B min={[0.06, 1.02, -0.02]} max={[0.19, 1.04, 0.02]} color="#c8ccd0" collide={false} />
          </group>
        </Swappable>
      </group>
      {/* 漏水：水龍頭一直滴、地上一灘水（換成模型也看得到） */}
      {broken === 'sink' && (
        <group userData={fix('sink')}>
          <Cyl p={[ox + 5.45, y + 0.95, -4.65]} r={0.01} h={0.2} color="#7fc8ff" emissive="#7fc8ff" />
          <mesh position={[ox + 5.1, y + 0.012, -4.65]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.28, 20]} />
            <meshStandardMaterial color="#9fd3ff" roughness={0.05} transparent opacity={0.7} />
          </mesh>
        </group>
      )}
      <B min={[ox + 5.76, y + 1.15, -4.95]} max={[ox + 5.78, y + 1.95, -4.35]} color="#5c4033" collide={false} />
      <mesh position={[ox + 5.755, y + 1.55, -4.65]} rotation={[0, -Math.PI / 2, 0]}>
        <planeGeometry args={[0.52, 0.72]} />
        <meshStandardMaterial color="#cfe3ea" metalness={0.9} roughness={0.05} emissive="#9fb8c2" emissiveIntensity={0.25} />
      </mesh>
      {/* 毛巾架 */}
      <B min={[ox + 4.6, y + 1.25, -6.99]} max={[ox + 5.1, y + 1.27, -6.96]} color="#c8ccd0" collide={false} />
      <B min={[ox + 4.65, y + 0.85, -6.97]} max={[ox + 4.85, y + 1.27, -6.94]} color="#ffffff" collide={false} />
      <B min={[ox + 4.87, y + 0.9, -6.97]} max={[ox + 5.05, y + 1.27, -6.94]} color={s.sign} collide={false} />

      {/* 掛畫（西牆） */}
      <B min={[ox + 0.02, y + 1.3, D - 7.2]} max={[ox + 0.05, y + 2.1, D - 6.0]} color="#5c4033" collide={false} />
      <B min={[ox + 0.05, y + 1.36, D - 7.14]} max={[ox + 0.06, y + 2.04, D - 6.06]} color={s.wall === '#e4f0ea' ? '#7fb3a3' : '#d9a066'} collide={false} />
      {/* 吸頂燈：壞掉時不亮 */}
      <group userData={fix('light')}>
        <Cyl p={[ox + 2.6, y + 3.75, D - 4.2]} r={0.32} h={0.06} color={broken === 'light' ? '#8a8a84' : '#fff8e6'} emissive={broken === 'light' ? undefined : '#ffe7b0'} />
      </group>
    </group>
  )
}

/** 收銀機：拿著鈔票點它就收進去，抽屜會彈一下。 */
function Register() {
  const drawer = useRef<THREE.Group>(null)
  useFrame(() => {
    const since = (performance.now() - useGame.getState().registerPulse) / 1000
    const open = since < 0.9 ? Math.sin(Math.min(since / 0.9, 1) * Math.PI) : 0
    if (drawer.current) drawer.current.position.z = -open * 0.18
  })
  const action = { action: 'register' }
  return (
    <group position={[0.75, 1.1, -3.38]}>
      <Swappable id="register" fit={[0.46, 0.4]} userData={action}>
      <mesh position={[0, 0.09, 0]} userData={action} castShadow>
        <boxGeometry args={[0.42, 0.18, 0.36]} />
        <meshStandardMaterial color="#3d4b5c" />
      </mesh>
      <mesh position={[0, 0.24, 0.1]} rotation={[0.5, 0, 0]} userData={action}>
        <boxGeometry args={[0.36, 0.14, 0.03]} />
        <meshStandardMaterial color="#2a3440" />
      </mesh>
      {/* 鍵盤區 */}
      {[-0.09, -0.03, 0.03, 0.09].map((x) =>
        [-0.1, -0.04].map((z) => (
          <mesh key={`${x}${z}`} position={[x, 0.185, z]} userData={action}>
            <boxGeometry args={[0.045, 0.012, 0.045]} />
            <meshStandardMaterial color="#e8e2d0" />
          </mesh>
        )),
      )}
      </Swappable>
      <group ref={drawer}>
        <mesh position={[0, 0.035, -0.12]} userData={action}>
          <boxGeometry args={[0.4, 0.06, 0.16]} />
          <meshStandardMaterial color="#56677a" />
        </mesh>
      </group>
      <RegisterDisplay />
    </group>
  )
}

function RegisterDisplay() {
  const money = useGame((s) => s.money)
  return (
    <mesh position={[0, 0.248, 0.084]} rotation={[0.5, Math.PI, 0]} userData={{ action: 'register' }}>
      <planeGeometry args={[0.32, 0.1]} />
      <meshBasicMaterial map={labelTexture(`$ ${money.toLocaleString()}`, { bg: '#0f2a1a', fg: '#6dff9e', width: 320, height: 100, font: 64 })} toneMapped={false} />
    </mesh>
  )
}

/** 1F 櫃台後面的牆（房卡牆）：牆面在 z = BACK_WALL */
export const BACK_WALL = KEY_Z - 0.08

/** 房卡牆上每間房的警示燈：烤肉閃紅燈、失火快閃大紅燈、有其他待辦亮黃燈 */
function RoomLamp({ room, position }: { room: string; position: Vec3 }) {
  const mat = useRef<THREE.MeshStandardMaterial>(null)
  const glow = useRef<THREE.Mesh>(null)
  useFrame(({ clock }) => {
    const g = useGame.getState()
    const fire = g.fire?.room === room
    const bbq = g.tasks.some((t) => t.room === room && t.target === 'grill')
    const other = !fire && !bbq && g.tasks.some((t) => t.room === room)
    const t = clock.elapsedTime
    const on = fire ? Math.sin(t * 16) > 0 : bbq ? Math.sin(t * 7) > 0 : other
    const color = fire || bbq ? '#ff2a1a' : '#ffb300'
    if (mat.current) {
      mat.current.color.set(on ? color : '#4a2a26')
      mat.current.emissive.set(on ? color : '#000000')
      mat.current.emissiveIntensity = on ? 2.2 : 0
    }
    if (glow.current) {
      glow.current.visible = on && (fire || bbq)
      glow.current.scale.setScalar(fire ? 2.6 : 1.8)
    }
  })
  return (
    <group position={position}>
      <mesh userData={{ action: 'keyboard' }}>
        <sphereGeometry args={[0.028, 14, 10]} />
        <meshStandardMaterial ref={mat} color="#4a2a26" toneMapped={false} />
      </mesh>
      <mesh ref={glow} visible={false}>
        <circleGeometry args={[0.03, 16]} />
        <meshBasicMaterial color="#ff5a3a" transparent opacity={0.35} toneMapped={false} />
      </mesh>
    </group>
  )
}

/** 房卡牆上方的總警示燈：任何一間烤肉或失火就轉 */
function Beacon() {
  const light = useRef<THREE.PointLight>(null)
  const mat = useRef<THREE.MeshStandardMaterial>(null)
  useFrame(({ clock }) => {
    const g = useGame.getState()
    const alarm = !!g.fire || g.tasks.some((t) => t.target === 'grill')
    const on = alarm && Math.sin(clock.elapsedTime * (g.fire ? 14 : 7)) > 0
    if (light.current) light.current.intensity = on ? 3 : 0
    if (mat.current) mat.current.emissiveIntensity = on ? 2.5 : 0.05
  })
  return (
    <group position={[0.02, 2.1, BACK_WALL + 0.09]}>
      <mesh>
        <boxGeometry args={[0.16, 0.04, 0.16]} />
        <meshStandardMaterial color="#333" />
      </mesh>
      <mesh position={[0, 0.08, 0]}>
        <sphereGeometry args={[0.08, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial ref={mat} color="#ff2a1a" emissive="#ff2a1a" emissiveIntensity={0.05} toneMapped={false} />
      </mesh>
      <pointLight ref={light} position={[0, 0.1, 0.2]} color="#ff3020" intensity={0} distance={4} />
    </group>
  )
}

/** 房卡牆：釘在櫃台後面的牆上，每張房卡有固定掛鉤，拿著房卡點牆就會掛回原位；旁邊是各房的警示燈。 */
function KeyBoard() {
  const action = { action: 'keyboard' }
  return (
    <group>
      <mesh position={[0.02, 1.27, KEY_Z - 0.05]} userData={action} receiveShadow>
        <boxGeometry args={[1.05, 1.05, 0.04]} />
        <meshStandardMaterial color="#5c4033" />
      </mesh>
      <Sign text="房卡" position={[0.02, 1.9, KEY_Z - 0.025]} w={0.5} h={0.18} bg="#5c4033" fg="#ffe8c2" font={130} userData={action} />
      <Sign text="燈：紅＝烤肉／失火　黃＝待處理" position={[0.02, 0.68, KEY_Z - 0.025]} w={1.0} h={0.09} bg="#3b2b22" fg="#ffe8c2" font={70} userData={action} />
      <Beacon />
      {ROOM_FLOORS.map((f, fi) => {
        const [, y] = keyHook(fi, 0)
        return (
          <group key={f.label}>
            <Sign text={`${f.label}F`} position={[-0.38, y, KEY_Z - 0.025]} w={0.16} h={0.13} bg={FLOOR_STYLE[f.label].sign} font={130} userData={action} />
            {[0, 1].map((ri) => {
              const [x, hy] = keyHook(fi, ri)
              const room = `${f.label}0${ri + 1}`
              return (
                <group key={ri}>
                  <mesh position={[x, hy + 0.08, KEY_Z - 0.01]} rotation={[Math.PI / 2, 0, 0]} userData={action}>
                    <cylinderGeometry args={[0.008, 0.008, 0.05, 6]} />
                    <meshStandardMaterial color="#d4af37" metalness={0.7} roughness={0.3} />
                  </mesh>
                  <Sign text={room} position={[x + 0.13, hy, KEY_Z - 0.025]} w={0.13} h={0.07} bg="#3b2b22" fg="#ffe8c2" font={120} userData={action} />
                  <RoomLamp room={room} position={[x + 0.24, hy, KEY_Z - 0.01]} />
                </group>
              )
            })}
          </group>
        )
      })}
    </group>
  )
}

export function Hotel() {
  const H = ROOF_Y
  return (
    <group>
      {/* 戶外地面（看得到門外） */}
      <mesh position={[0, -0.25, 20]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[80, 30]} />
        <meshStandardMaterial color="#9cc58a" />
      </mesh>

      {/* ── 外牆（西牆在電梯那邊另外處理） ── */}
      <B min={[-8, -0.2, -8]} max={[8, 0, 8]} color={WOOD} surface />
      <B min={[-8, 0, -8.1]} max={[8, 3.8, -7.9]} color={WALL} />
      <B min={[7.9, 0, -8]} max={[8.1, H, 8]} color={WALL} />
      <B min={[-8, 0, 7.9]} max={[-1.4, H, 8.1]} color={WALL} />
      <B min={[1.4, 0, 7.9]} max={[8, H, 8.1]} color={WALL} />
      <B min={[-1.4, 2.8, 7.9]} max={[1.4, H, 8.1]} color={WALL} />
      <B min={[-8.1, 0, -8]} max={[-7.9, H, -3.8]} color={WALL} />
      <B min={[-8.1, 0, -2.2]} max={[-7.9, H, 8]} color={WALL} />
      {FLOORS.map((f, i) => (
        <B key={f.label} min={[-8.1, f.y + 2.3, -3.8]} max={[-7.9, FLOORS[i + 1] ? FLOORS[i + 1].y - 0.01 : H, -2.2]} color={WALL} />
      ))}
      {/* 玻璃大門（擋住玩家走出去） */}
      <B min={[-1.4, 0, 7.95]} max={[1.4, 2.8, 8.05]} color="#bfe3ff" opacity={0.25} />
      <B min={[-8, H, ROOM_BACK - 0.2]} max={[8, H + 0.2, 8]} color={WALL} />

      {/* ── 1F 大廳 ── */}
      <B min={[-2, 0, 0]} max={[2, 0.02, 7.5]} color="#a23b3b" surface collide={false} />
      <Sign text="手忙腳亂大飯店" position={[0, 3.35, -1.77]} w={3.2} h={0.6} bg="#3b2f2f" fg="#ffd166" font={110} />
      <Sign text="1F 大廳" position={[-6.3, 2.6, -1.77]} w={0.9} h={0.4} bg="#3b2f2f" fg="#ffd166" font={120} />

      {/* 櫃台 */}
      <B min={[-3, 0, -3.6]} max={[3, 1.08, -3.0]} color={COUNTER} hidden={HAS.counter} />
      {HAS.counter &&
        [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5].map((x) => (
          <group key={x} position={[x, 0, -3.3]}>
            <Swappable id="counter" fit={[1, 0.6, 1.08]}>
              {null}
            </Swappable>
          </group>
        ))}
      <B min={[-3.1, 1.08, -3.65]} max={[3.1, 1.1, -2.95]} color={COUNTER_TOP} surface />
      <Sign text="接待櫃台 RECEPTION" position={[0, 0.7, -2.86]} w={2.2} h={0.3} bg={COUNTER} fg="#ffe8c2" font={90} />
      {/* 電話座：聽筒只能放回這裡 */}
      <mesh position={[1.35, 1.12, -3.3]} userData={{ action: 'cradle' }} castShadow>
        <boxGeometry args={[0.3, 0.04, 0.3]} />
        <meshStandardMaterial color="#3a3a3a" />
      </mesh>
      <mesh position={[1.35, 1.15, -3.42]} userData={{ action: 'cradle' }}>
        <boxGeometry args={[0.24, 0.04, 0.06]} />
        <meshStandardMaterial color="#2a2a2a" />
      </mesh>
      {/* 訂房電腦 */}
      <group position={[-1.6, 1.1, -3.3]}>
        <Swappable id="monitor" fit={[0.82, 0.22, 0.7]} userData={{ action: 'computer' }}>
          <B min={[-0.3, 0, -0.1]} max={[0.3, 0.03, 0.1]} color="#333" collide={false} />
          <B min={[-0.03, 0.03, -0.02]} max={[0.03, 0.2, 0.02]} color="#333" collide={false} />
          <B min={[-0.4, 0.2, -0.03]} max={[0.4, 0.68, 0.02]} color="#222" collide={false} userData={{ action: 'computer' }} />
        </Swappable>
      </group>
      <ComputerScreen />
      <group position={[-1.6, 1.1, -3.52]}>
        <Swappable id="keyboard" fit={[0.5, 0.15]} userData={{ action: 'computer' }}>
          <B min={[-0.25, 0, -0.07]} max={[0.25, 0.02, 0.07]} color="#ddd" collide={false} userData={{ action: 'computer' }} />
        </Swappable>
      </group>
      <Register />
      {/* 服務鈴 */}
      <mesh position={[0, 1.13, -3.1]} userData={{ action: 'bell' }}>
        <sphereGeometry args={[0.06, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial color="#d4af37" metalness={0.8} roughness={0.25} />
      </mesh>

      {/* 櫃台後面的牆（房卡牆），讓櫃台到牆只有一步多 */}
      <B min={[-7.9, 0, BACK_WALL - 0.2]} max={[7.9, 3.8, BACK_WALL]} color={WALL} />
      <KeyBoard />
      <SupplyCabinet />

      {/* 垃圾桶 */}
      <group position={[3.6, 0, -3.3]}>
        <Swappable id="bin" fit={[0.44, 0.44, 0.6]} userData={{ action: 'bin' }}>
        <mesh position={[0, 0.3, 0]} castShadow userData={{ action: 'bin' }}>
          <cylinderGeometry args={[0.22, 0.18, 0.6, 14, 1, true]} />
          <meshStandardMaterial color="#5f6b73" side={2} />
        </mesh>
        <mesh position={[0, 0.02, 0]} userData={{ action: 'bin' }}>
          <cylinderGeometry args={[0.18, 0.18, 0.03, 14]} />
          <meshStandardMaterial color="#4b555c" />
        </mesh>
        </Swappable>
      </group>
      <Sign text="垃圾桶" position={[3.6, 0.85, -3.05]} rotY={0} w={0.4} h={0.16} bg="#5f6b73" font={80} userData={{ action: 'bin' }} />

      {/* 每層電梯旁的滅火器位置 */}
      {FLOORS.map((f) => (
        <group key={f.label}>
          {/* 凸出牆面的開放式滅火器箱（面跟牆不重疊，才不會閃） */}
          <B min={[-7.25, f.y, -3.885]} max={[-6.55, f.y + 1.1, -3.87]} color="#8f1b1b" collide={false} />
          <B min={[-7.27, f.y, -3.893]} max={[-7.23, f.y + 1.12, -3.58]} color="#c62828" collide={false} />
          <B min={[-6.57, f.y, -3.893]} max={[-6.53, f.y + 1.12, -3.58]} color="#c62828" collide={false} />
          <B min={[-7.27, f.y + 1.08, -3.893]} max={[-6.53, f.y + 1.12, -3.58]} color="#c62828" collide={false} />
          <B min={[-7.23, f.y + 0.001, -3.893]} max={[-6.57, f.y + 0.04, -3.58]} color="#c62828" collide={false} />
          <Sign text="滅火器" position={[-6.9, f.y + 0.88, -3.865]} w={0.5} h={0.2} bg="#d62828" font={80} />
        </group>
      ))}

      {/* 大廳沙發與盆栽 */}
      <RigidBody type="fixed" colliders={false} position={[-5.8, 0.225, 3.95]}>
        <CuboidCollider args={[1, 0.225, 0.45]} />
      </RigidBody>
      <group position={[-5.8, 0, 3.95]}>
        <Swappable id="sofa" fit={[2, 0.9]}>
          <B min={[-1, 0, -0.45]} max={[1, 0.45, 0.45]} color="#5b8e7d" surface collide={false} />
          <B min={[-1, 0.45, 0.25]} max={[1, 0.95, 0.45]} color="#4a7a6a" collide={false} />
        </Swappable>
      </group>
      <B min={[-4.4, 0, 3.6]} max={[-3.6, 0.4, 4.3]} color={WOOD} surface hidden={HAS.coffeeTable} />
      <group position={[-4.0, 0, 3.95]}>
        <Swappable id="coffee-table" fit={[0.8, 0.7, 0.4]} userData={{ surface: true }}>
          {null}
        </Swappable>
      </group>
      {[
        [-7.3, 7.3],
        [7.3, 7.3],
        [-3.8, -2.6],
      ].map(([x, z]) => (
        <group key={`${x}${z}`} position={[x, 0, z]}>
          <Swappable id="plant" fit={[0.9, 0.9]}>
          <mesh position={[0, 0.25, 0]} castShadow>
            <cylinderGeometry args={[0.25, 0.2, 0.5, 12]} />
            <meshStandardMaterial color="#b0704a" />
          </mesh>
          <mesh position={[0, 0.9, 0]} castShadow>
            <icosahedronGeometry args={[0.45, 0]} />
            <meshStandardMaterial color="#4f9d5d" flatShading />
          </mesh>
          </Swappable>
        </group>
      ))}

      <Stairs />

      {/* ── 客房樓層 ── */}
      {ROOM_FLOORS.map((f) => (
        <RoomFloor key={f.label} label={f.label} y={f.y} />
      ))}
    </group>
  )
}

/**
 * 訂房電腦的螢幕畫面：貼在螢幕模型真正的面板上（面板前緣 z≈-3.28）。
 * 平常是待機畫面；有收下但還沒分房的訂房，就閃「點我分房」提醒玩家來按電腦。
 */
function ComputerScreen() {
  const waiting = useGame((s) => s.bookings.filter((b) => !b.room).length)
  const mat = useRef<THREE.MeshBasicMaterial>(null)
  const { canvas, tex } = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = 358
    const tex = new THREE.CanvasTexture(canvas)
    tex.colorSpace = THREE.SRGBColorSpace
    return { canvas, tex }
  }, [])
  useEffect(() => {
    const g = canvas.getContext('2d')!
    const W = canvas.width
    const H = canvas.height
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    if (waiting) {
      g.fillStyle = '#7a3b00'
      g.fillRect(0, 0, W, H)
      g.fillStyle = '#ffb347'
      g.fillRect(14, 14, W - 28, H - 28)
      g.fillStyle = '#3a1d00'
      g.font = 'bold 54px sans-serif'
      g.fillText(`📋 ${waiting} 張訂房待分房`, W / 2, H * 0.38)
      g.font = 'bold 44px sans-serif'
      g.fillText('點我分房', W / 2, H * 0.7)
    } else {
      g.fillStyle = '#0d1b26'
      g.fillRect(0, 0, W, H)
      g.fillStyle = '#3f6680'
      g.font = '40px sans-serif'
      g.fillText('沒有待分房的訂房', W / 2, H * 0.42)
      g.font = '30px sans-serif'
      g.fillText('收下訂房單後來這裡分房', W / 2, H * 0.66)
    }
    tex.needsUpdate = true
  }, [waiting, canvas, tex])
  useFrame(({ clock }) => {
    if (!mat.current) return
    // 有待分房時一明一暗地閃，吸引注意
    const k = waiting ? 0.75 + 0.25 * Math.sin(clock.elapsedTime * 6) : 1
    mat.current.color.setScalar(k)
  })
  return (
    // 貼在螢幕模型的螢幕面上：那一面往後仰約 7°（底邊 y1.233 z-3.334、頂邊 y1.783 z-3.266，寬 0.79），
    // 用垂直的平面會一半插進外殼裡破圖，所以跟著仰、再往前浮 4mm
    <group position={[-1.6, 1.508, -3.3]} rotation={[0, Math.PI, 0]}>
      <mesh position={[0, 0, 0.004]} rotation={[-0.123, 0, 0]} userData={{ action: 'computer' }} renderOrder={1}>
        <planeGeometry args={[0.76, 0.53]} />
        <meshBasicMaterial ref={mat} map={tex} toneMapped={false} polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-2} />
      </mesh>
    </group>
  )
}
