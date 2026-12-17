import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { RigidBody, type RapierRigidBody } from '@react-three/rapier'
import { create } from 'zustand'
import { FLOORS, useGame } from '../store'
import { B, Sign } from './Hotel'
import { playerMotion } from './Player'
import { playDing, playDoor } from '../sound'

/**
 * 一台電梯，車廂在西牆外。
 * 車廂其實每層都有一個一模一樣的；門關上後把玩家「搬」到目標樓層的車廂，看起來就像真的坐電梯。
 */
type Phase = 'closed' | 'opening' | 'open' | 'closing' | 'moving'

interface ElevatorState {
  floor: number
  /** 要停的樓層（依按下的順序） */
  stops: number[]
  /** 正在前往的樓層（移動中才有） */
  target: number | null
  phase: Phase
  call: (floor: number) => void
  open: () => void
}

/** 每幀會變的數值放這裡，不觸發 React 重繪 */
const motion = { door: 0, openTime: 0, moveTime: 0, moveDuration: 0, riding: false, holdUntil: 0 }

const SECONDS_PER_FLOOR = 1.2
const DOOR_SPEED = 1.4
const AUTO_CLOSE = 6
/** 還有別層要去時，門至少開這麼久才關 */
const MIN_OPEN = 1.5

/** 客人進出車廂時呼叫，門就先不要關 */
export function holdDoors(seconds = 0.5) {
  motion.holdUntil = Math.max(motion.holdUntil, performance.now() / 1000 + seconds)
}

export const useElevator = create<ElevatorState>((set, get) => ({
  floor: 0,
  stops: [],
  target: null,
  phase: 'closed',
  call: (floor) => {
    const { phase, floor: at, stops } = get()
    if (floor === at && phase !== 'moving') {
      motion.openTime = 0
      if (phase === 'closed' || phase === 'closing') set({ phase: 'opening' })
      return
    }
    if (!stops.includes(floor)) set({ stops: [...stops, floor] })
  },
  open: () => get().call(get().floor),
}))

export const CAR = { x0: -10.4, x1: -7.9, z0: -4.4, z1: -1.6 }
/** 電梯門洞（在西牆上） */
export const DOORWAY = { z0: -3.8, z1: -2.2 }
const PANEL = (DOORWAY.z1 - DOORWAY.z0) / 2

export function insideCarXZ(x: number, z: number) {
  return x < -8.0 && x > CAR.x0 && z > CAR.z0 && z < CAR.z1
}

function insideCar(floor: number) {
  const [x, y, z] = playerMotion.pos
  const base = FLOORS[floor].y
  return insideCarXZ(x, z) && y > base && y < base + 2.6
}

function ElevatorLogic() {
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1)
    const s = useElevator.getState()
    const held = performance.now() / 1000 < motion.holdUntil
    switch (s.phase) {
      case 'closed':
        if (s.stops.length) {
          if (s.stops.includes(s.floor)) useElevator.setState({ phase: 'opening', stops: s.stops.filter((f) => f !== s.floor) })
          else startMove(s.floor, s.stops[0])
        }
        break
      case 'opening':
        motion.door = Math.min(1, motion.door + dt * DOOR_SPEED)
        if (motion.door >= 1) {
          motion.openTime = 0
          useElevator.setState({ phase: 'open' })
        }
        break
      case 'open': {
        motion.openTime += dt
        const others = s.stops.some((f) => f !== s.floor)
        if (!held && ((others && motion.openTime > MIN_OPEN) || motion.openTime > AUTO_CLOSE)) {
          playDoor()
          useElevator.setState({ phase: 'closing' })
        }
        break
      }
      case 'closing':
        if (held) {
          useElevator.setState({ phase: 'opening' })
          break
        }
        motion.door = Math.max(0, motion.door - dt * DOOR_SPEED)
        if (motion.door <= 0) useElevator.setState({ phase: 'closed', stops: s.stops.filter((f) => f !== s.floor) })
        break
      case 'moving':
        motion.moveTime += dt
        if (motion.moveTime >= motion.moveDuration && s.target !== null) {
          const dy = FLOORS[s.target].y - FLOORS[s.floor].y
          if (motion.riding) {
            const [x, y, z] = playerMotion.pos
            useGame.getState().requestTeleport([x, y + dy, z])
          }
          playDing()
          useElevator.setState({ floor: s.target, target: null, phase: 'opening', stops: s.stops.filter((f) => f !== s.target) })
        }
        break
    }
  })
  return null
}

function startMove(from: number, to: number) {
  motion.riding = insideCar(from)
  motion.moveTime = 0
  motion.moveDuration = 0.6 + Math.abs(to - from) * SECONDS_PER_FLOOR
  useElevator.setState({ phase: 'moving', target: to })
}

function Door({ floor, side }: { floor: number; side: -1 | 1 }) {
  const body = useRef<RapierRigidBody>(null)
  const y = FLOORS[floor].y + 1.15
  const closedZ = -3 + side * (PANEL / 2)
  useFrame(() => {
    const open = useElevator.getState().floor === floor ? motion.door : 0
    body.current?.setNextKinematicTranslation({ x: -8.0, y, z: closedZ + side * open * PANEL })
  })
  return (
    <RigidBody ref={body} type="kinematicPosition" colliders="cuboid" position={[-8.0, y, closedZ]}>
      <mesh castShadow>
        <boxGeometry args={[0.06, 2.3, PANEL]} />
        <meshStandardMaterial color="#9aa5b1" metalness={0.6} roughness={0.35} />
      </mesh>
    </RigidBody>
  )
}

function Indicator({ position, rotY }: { position: [number, number, number]; rotY: number }) {
  const { floor, target, phase } = useElevator()
  const arrow = phase === 'moving' && target !== null ? (target > floor ? '▲' : '▼') : ''
  const text = `${arrow}${FLOORS[floor].label}`
  return <Sign text={text} position={position} rotY={rotY} w={0.36} h={0.16} bg="#111" fg="#ff9f43" font={150} />
}

function Car({ floor }: { floor: number }) {
  const y = FLOORS[floor].y
  const label = FLOORS[floor].label
  const wall = '#b9c2cc'
  return (
    <group>
      {/* 車廂 */}
      <B min={[CAR.x0, y - 0.2, CAR.z0]} max={[CAR.x1 - 0.1, y, CAR.z1]} color="#6b7480" surface />
      <B min={[CAR.x0, y + 2.6, CAR.z0 - 0.2]} max={[-8.1, y + 2.8, CAR.z1 + 0.2]} color={wall} />
      <B min={[CAR.x0 - 0.2, y - 0.2, CAR.z0 - 0.2]} max={[CAR.x0, y + 2.8, CAR.z1 + 0.2]} color={wall} />
      <B min={[CAR.x0, y, CAR.z0 - 0.2]} max={[-8.1, y + 2.6, CAR.z0]} color={wall} />
      <B min={[CAR.x0, y, CAR.z1]} max={[-8.1, y + 2.6, CAR.z1 + 0.2]} color={wall} />
      <mesh position={[(CAR.x0 - 8.1) / 2, y + 2.59, -3]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[1.8, 2.2]} />
        <meshBasicMaterial color="#fff6dc" />
      </mesh>
      {/* 車廂內按鈕：側牆上，面向車廂內 */}
      <mesh position={[-8.5, y + 1.24, CAR.z1 - 0.005]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[0.26, 0.92]} />
        <meshStandardMaterial color="#2f3640" />
      </mesh>
      {[...FLOORS.keys()].reverse().map((fi, row) => (
        <group key={fi} position={[-8.5, y + 1.62 - row * 0.1, CAR.z1 - 0.015]}>
          <mesh userData={{ action: 'elev-go', floor: fi, hover: `按 ${FLOORS[fi].label} 樓` }}>
            <boxGeometry args={[0.09, 0.09, 0.02]} />
            <meshStandardMaterial color="#ffd166" emissive="#a07400" emissiveIntensity={0.3} />
          </mesh>
          <Sign text={FLOORS[fi].label} position={[0, 0, -0.011]} rotY={Math.PI} w={0.07} h={0.07} bg="#ffd166" fg="#3b2f2f" font={200} userData={{ action: 'elev-go', floor: fi, hover: `按 ${FLOORS[fi].label} 樓` }} />
        </group>
      ))}
      <group position={[-8.5, y + 0.86, CAR.z1 - 0.015]}>
        <mesh userData={{ action: 'elev-open', hover: '按開門' }}>
          <boxGeometry args={[0.09, 0.09, 0.02]} />
          <meshStandardMaterial color="#8fd3a8" />
        </mesh>
        <Sign text="開" position={[0, 0, -0.011]} rotY={Math.PI} w={0.07} h={0.07} bg="#8fd3a8" fg="#1f3d2a" font={170} userData={{ action: 'elev-open', hover: '按開門' }} />
      </group>
      {/* 樓層顯示：車廂內、走廊各一個 */}
      <Indicator position={[-8.115, y + 2.45, -3]} rotY={-Math.PI / 2} />
      <Indicator position={[-7.885, y + 2.45, -3]} rotY={Math.PI / 2} />
      {/* 走廊的呼叫按鈕 */}
      <mesh position={[-7.87, y + 1.3, -2.0]} userData={{ action: 'elev-call', floor, hover: `呼叫電梯（${label} 樓）` }}>
        <boxGeometry args={[0.05, 0.16, 0.1]} />
        <meshStandardMaterial color="#ffd166" emissive="#a07400" emissiveIntensity={0.4} />
      </mesh>
      <Door floor={floor} side={-1} />
      <Door floor={floor} side={1} />
    </group>
  )
}

export function Elevator() {
  return (
    <>
      <ElevatorLogic />
      {FLOORS.map((_, i) => (
        <Car key={i} floor={i} />
      ))}
    </>
  )
}
