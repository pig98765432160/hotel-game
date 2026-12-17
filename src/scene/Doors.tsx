import { useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import { CuboidCollider, RigidBody, type RapierCollider, type RapierRigidBody } from '@react-three/rapier'
import { FLOORS, ROOMS, type RoomInfo } from '../store'
import { guestRuntime } from '../guests'
import { playerMotion } from './Player'
import { playDoor } from '../sound'
import { Swappable } from './Swappable'

const OPEN_ANGLE = Math.PI * 0.48
const WIDTH = 1
const HEIGHT = 2.35

/** 玩家按左鍵開關的門；客人走近時也會自己開 */
const playerOpen: Record<string, boolean> = {}
/** 門被打開的時間（真實秒）：開著太久會自己關 */
const openedAt: Record<string, number> = {}
const AUTO_CLOSE = 10
export function toggleDoor(room: string) {
  playerOpen[room] = !playerOpen[room]
  openedAt[room] = performance.now() / 1000
  playDoor()
}
export const isDoorOpen = (room: string) => !!playerOpen[room]

function guestNear(room: RoomInfo) {
  for (const rt of guestRuntime.values()) {
    if (rt.floor !== room.floorIndex) continue
    if (Math.hypot(rt.x - room.door[0], rt.z - room.door[2]) < 1.3) return true
  }
  return false
}

const q = new THREE.Quaternion()
const up = new THREE.Vector3(0, 1, 0)

function Door({ room }: { room: RoomInfo }) {
  const body = useRef<RapierRigidBody>(null)
  const collider = useRef<RapierCollider>(null)
  const angle = useRef(0)
  const hinge = room.door[0] - WIDTH / 2
  const y = FLOORS[room.floorIndex].y + HEIGHT / 2
  useFrame((_, dt) => {
    // 玩家站在門板會掃過的地方（門檻＋房內那一塊）才不關門，免得被門夾住；
    // 站在走廊上就可以正常關門
    const [px, py, pz] = playerMotion.pos
    const playerInDoorway =
      Math.abs(py - (y - HEIGHT / 2) - 0.87) < 1.5 && px > hinge - 0.35 && px < hinge + WIDTH + 0.35 && pz < -3.7 && pz > -4.0 - WIDTH - 0.35
    // 開著超過 10 秒、沒人站在門口就自己關上
    if (playerOpen[room.id] && !playerInDoorway && performance.now() / 1000 - (openedAt[room.id] ?? 0) > AUTO_CLOSE) {
      playerOpen[room.id] = false
      playDoor()
    }
    if (playerInDoorway) openedAt[room.id] = performance.now() / 1000
    const open = playerOpen[room.id] || guestNear(room) || (angle.current > 0.05 && playerInDoorway)
    const want = open ? OPEN_ANGLE : 0
    const prev = angle.current
    angle.current += (want - angle.current) * Math.min(1, dt * 6)
    if (Math.abs(prev - angle.current) > 1e-4) body.current?.setNextKinematicRotation(q.setFromAxisAngle(up, angle.current))
    // 門只有關好的時候才擋人；打開或轉動中都穿得過去
    collider.current?.setEnabled(angle.current < 0.03)
  })
  const userData = { action: 'door', room: room.id }
  return (
    <RigidBody ref={body} type="kinematicPosition" colliders={false} position={[hinge, y, -4.0]}>
      {/* 關著時碰撞箱跟走廊牆面切齊（z -4.1～-3.9），沿著牆走不會卡進門洞的凹槽 */}
      <CuboidCollider ref={collider} args={[WIDTH / 2, HEIGHT / 2, 0.1]} position={[WIDTH / 2, 0, 0]} />
      <Swappable id="room-door" userData={userData}>
      <mesh position={[WIDTH / 2, 0, 0]} castShadow userData={userData}>
        <boxGeometry args={[WIDTH - 0.02, HEIGHT, 0.05]} />
        <meshStandardMaterial color="#8b5a3c" />
      </mesh>
      {[0.035, -0.035].map((z) => (
        <mesh key={z} position={[WIDTH - 0.12, -0.15, z]} userData={userData}>
          <sphereGeometry args={[0.035, 10, 8]} />
          <meshStandardMaterial color="#d4af37" metalness={0.8} roughness={0.3} />
        </mesh>
      ))}
      </Swappable>
    </RigidBody>
  )
}

export function Doors() {
  return (
    <>
      {ROOMS.map((r) => (
        <Door key={r.id} room={r} />
      ))}
    </>
  )
}
