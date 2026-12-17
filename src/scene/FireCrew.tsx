import { Suspense, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import { KenneyCharacter } from './KenneyCharacter'
import { gag, useGags } from '../gags'
import { floorIndexAt } from '../store'
import { useGuests, isActive } from '../guests'
import { playerMotion } from './Player'

/**
 * 消防隊（火燒太久沒滅才出動）：三個消防員從大門衝進來，
 * 不管火在幾樓，先對著大廳開水柱亂噴一通，再跑出去。地上留下一灘灘水。
 */
const CREW = [
  { model: '/models/mini-characters/character-male-a.glb', from: [-0.7, 8.6], to: [-2.2, 2.4] },
  { model: '/models/mini-characters/character-male-c.glb', from: [0, 9.0], to: [0, 3.2] },
  { model: '/models/mini-characters/character-male-g.glb', from: [0.7, 8.6], to: [2.2, 2.4] },
] as const
const RUN_IN = 2.2
const SPRAY_END = 10
const DROPS = 420
const PUDDLES = [
  [-2.4, 0.6, 1.1],
  [0.3, -0.4, 1.5],
  [2.1, 1.2, 0.9],
  [-0.9, 3.4, 1.3],
  [1.4, 4.6, 0.8],
  [-3.2, -1.6, 0.9],
] as const
const PUDDLE_MS = 90000

export function FireCrew() {
  const crew = useGags((s) => s.list.find((g) => g.kind === 'firemen'))
  const [lastAt, setLastAt] = useState(-Infinity)
  if (crew && crew.at !== lastAt) setLastAt(crew.at)
  return (
    <>
      {crew && <Crew key={crew.id} at={crew.at} />}
      <Puddles since={lastAt} />
    </>
  )
}

function Crew({ at }: { at: number }) {
  const groups = useRef<(THREE.Group | null)[]>([])
  const drops = useRef<THREE.InstancedMesh>(null)
  const [phase, setPhase] = useState<'run' | 'spray' | 'leave'>('run')
  const sim = useMemo(
    () => ({
      p: Array.from({ length: DROPS }, () => new THREE.Vector3(0, -10, 0)),
      v: Array.from({ length: DROPS }, () => new THREE.Vector3()),
      next: 0,
      splashed: [false, false],
      yelled: false,
    }),
    [],
  )
  const m = useMemo(() => new THREE.Matrix4(), [])

  useFrame((_, dt) => {
    const t = (performance.now() - at) / 1000
    const want = t < RUN_IN ? 'run' : t < SPRAY_END ? 'spray' : 'leave'
    if (want !== phase) setPhase(want)
    CREW.forEach((c, i) => {
      const g = groups.current[i]
      if (!g) return
      let x: number, z: number, face: number
      if (t < RUN_IN) {
        const k = t / RUN_IN
        x = c.from[0] + (c.to[0] - c.from[0]) * k
        z = c.from[1] + (c.to[1] - c.from[1]) * k
        face = Math.atan2(c.to[0] - c.from[0], c.to[1] - c.from[1])
      } else if (t < SPRAY_END) {
        x = c.to[0]
        z = c.to[1]
        // 對著櫃台左右甩水柱
        face = Math.PI + Math.sin(t * 2.2 + i * 1.7) * 0.9
      } else {
        const k = Math.min(1, (t - SPRAY_END) / 2.6)
        x = c.to[0] + (c.from[0] - c.to[0]) * k
        z = c.to[1] + (c.from[1] + 3 - c.to[1]) * k
        face = Math.atan2(c.from[0] - c.to[0], c.from[1] + 3 - c.to[1])
      }
      g.position.set(x, 0, z)
      g.rotation.y = face
      // 噴水：每幀從水管口噴出幾顆水珠
      if (t >= RUN_IN && t < SPRAY_END) {
        for (let n = 0; n < 4; n++) {
          const j = sim.next++ % DROPS
          const spread = (Math.random() - 0.5) * 0.25
          const dir = face + spread
          sim.p[j].set(x + Math.sin(face) * 0.5, 1.15, z + Math.cos(face) * 0.5)
          sim.v[j].set(Math.sin(dir) * (6 + Math.random() * 2), 2 + Math.random() * 1.5, Math.cos(dir) * (6 + Math.random() * 2))
        }
      }
    })
    // 水珠飛、落地就消失
    const d = Math.min(dt, 0.05)
    const mesh = drops.current
    if (mesh) {
      for (let j = 0; j < DROPS; j++) {
        const p = sim.p[j]
        if (p.y > -5) {
          sim.v[j].y -= 9.8 * d
          p.addScaledVector(sim.v[j], d)
          if (p.y < 0) p.y = -10
        }
        m.makeTranslation(p.x, p.y, p.z)
        mesh.setMatrixAt(j, m)
      }
      mesh.instanceMatrix.needsUpdate = true
    }
    // 玩家在 1F 就被噴到臉；大廳的客人哀嚎
    const onLobby = floorIndexAt(playerMotion.pos[1]) === 0
    ;[2.8, 6.5].forEach((s, k) => {
      if (t > s && !sim.splashed[k]) {
        sim.splashed[k] = true
        if (onLobby) gag({ kind: 'splash', color: '#7fc4ff' })
      }
    })
    if (t > 3.2 && !sim.yelled) {
      sim.yelled = true
      const lines = ['我全身濕透了啦！', '我的行李！！', '火不是在樓上嗎？？', '這是什麼迎賓水舞秀？']
      const lobby = useGuests.getState().guests.filter(isActive)
      lobby.slice(0, 3).forEach((g, i) => useGuests.getState().say(g.id, lines[i % lines.length], 3))
    }
  })

  return (
    <group>
      {CREW.map((c, i) => (
        <group key={i} ref={(el) => (groups.current[i] = el)} position={[c.from[0], 0, c.from[1]]}>
          <Suspense fallback={null}>
            <KenneyCharacter url={c.model} pose={phase === 'spray' ? 'holding-both' : undefined} />
          </Suspense>
          {/* 消防帽 */}
          <mesh position={[0, 1.74, 0]} castShadow>
            <sphereGeometry args={[0.3, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
            <meshStandardMaterial color="#d62f1f" roughness={0.4} />
          </mesh>
          <mesh position={[0, 1.74, 0.05]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.28, 0.4, 20]} />
            <meshStandardMaterial color="#b02418" side={THREE.DoubleSide} />
          </mesh>
          {/* 水管口 */}
          {phase === 'spray' && (
            <mesh position={[0, 1.1, 0.42]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.05, 0.07, 0.35, 10]} />
              <meshStandardMaterial color="#c9a23a" metalness={0.6} roughness={0.3} />
            </mesh>
          )}
        </group>
      ))}
      <instancedMesh ref={drops} args={[undefined, undefined, DROPS]} frustumCulled={false}>
        <sphereGeometry args={[0.05, 6, 4]} />
        <meshStandardMaterial color="#8fd3ff" transparent opacity={0.8} />
      </instancedMesh>
    </group>
  )
}

/** 消防隊走後大廳地上一灘一灘的水，90 秒後慢慢乾掉 */
function Puddles({ since }: { since: number }) {
  const mat = useRef<THREE.MeshStandardMaterial>(null)
  const group = useRef<THREE.Group>(null)
  useFrame(() => {
    const age = performance.now() - since - 3000
    const show = age > 0 && age < PUDDLE_MS
    if (group.current) group.current.visible = show
    if (mat.current && show) mat.current.opacity = 0.55 * Math.min(1, (PUDDLE_MS - age) / 15000) * Math.min(1, age / 2000)
  })
  return (
    <group ref={group} visible={false}>
      {PUDDLES.map(([x, z, r], i) => (
        <mesh key={i} position={[x, 0.012, z]} rotation={[-Math.PI / 2, 0, i]} scale={[1, 0.7, 1]}>
          <circleGeometry args={[r, 24]} />
          <meshStandardMaterial ref={i === 0 ? mat : undefined} color="#6fb8e8" transparent opacity={0.5} roughness={0.05} metalness={0.2} />
        </mesh>
      ))}
    </group>
  )
}
