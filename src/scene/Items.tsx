import { useEffect, useMemo, useRef, type ReactNode } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { CuboidCollider, RigidBody, type RapierRigidBody } from '@react-three/rapier'
import { stayLabel, useGame, type Booking, type Item, type ItemKind } from '../store'
import { labelTexture } from './labelTexture'
import { Swappable } from './Swappable'
import type { ModelId } from '../assets/manifest'

/** 各物品的厚度一半：放到桌面上時用來算高度。 */
export const HALF_THICKNESS: Record<ItemKind, number> = {
  keycard: 0.003,
  form: 0.0015,
  receiver: 0.025,
  cash: 0.012,
  trash: 0.1,
  broom: 0.04,
  extinguisher: 0.25,
  towel: 0.04,
  pillow: 0.07,
  food: 0.09,
}

/** 被丟出去時的碰撞箱（半尺寸）：薄片給厚一點，物理才穩 */
const THROW_COLLIDER: Record<ItemKind, [number, number, number]> = {
  keycard: [0.04, 0.012, 0.06],
  form: [0.1, 0.012, 0.15],
  receiver: [0.035, 0.025, 0.12],
  cash: [0.09, 0.015, 0.045],
  trash: [0.1, 0.1, 0.1],
  broom: [0.05, 0.05, 0.6],
  extinguisher: [0.09, 0.25, 0.09],
  towel: [0.15, 0.04, 0.1],
  pillow: [0.24, 0.07, 0.15],
  food: [0.11, 0.09, 0.07],
}

const FONT = '"Noto Sans TC", "Microsoft JhengHei", sans-serif'
const formCache = new Map<string, THREE.CanvasTexture>()

function formTexture(b: Booking) {
  const hit = formCache.get(b.id)
  if (hit) return hit
  const canvas = document.createElement('canvas')
  canvas.width = 420
  canvas.height = 594
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fbf8ef'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = '#7a1f1f'
  ctx.fillRect(0, 0, canvas.width, 70)
  ctx.fillStyle = '#fff'
  ctx.font = `bold 40px ${FONT}`
  ctx.textAlign = 'center'
  ctx.fillText('訂 房 單', canvas.width / 2, 50)
  ctx.textAlign = 'left'
  ctx.fillStyle = '#222'
  ctx.font = `30px ${FONT}`
  const lines = [`姓名：${b.guest}`, `人數：${b.people} 人`, `床位：${b.beds}`, `住宿：${stayLabel(b)}`, `付款：${b.payment}`, `備註：${b.note}`]
  lines.forEach((line, i) => {
    ctx.fillText(line, 28, 140 + i * 66, 364)
    ctx.strokeStyle = '#ccc'
    ctx.beginPath()
    ctx.moveTo(28, 154 + i * 66)
    ctx.lineTo(392, 154 + i * 66)
    ctx.stroke()
  })
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  formCache.set(b.id, tex)
  return tex
}

function modelId(item: Item): ModelId {
  if (item.kind === 'trash') return `item-trash-${item.variant ?? 'paper'}` as ModelId
  return `item-${item.kind}` as ModelId
}

/** 物品外觀。在場景中或拿在手上都用這個；manifest 有填模型就換成模型。 */
export function ItemMesh({ item, highlight = false }: { item: Item; highlight?: boolean }) {
  return (
    <Swappable id={modelId(item)} userData={{ itemId: item.id }}>
      <ItemShape item={item} highlight={highlight} />
    </Swappable>
  )
}

function ItemShape({ item, highlight }: { item: Item; highlight: boolean }) {
  const emissive = highlight ? '#ffcc44' : '#000000'
  const emissiveIntensity = highlight ? 0.45 : 0
  const top = useMemo(() => {
    if (item.kind === 'keycard') return labelTexture(item.room ?? '', { bg: item.color, width: 128, height: 192, font: 56 })
    if (item.kind === 'cash') return labelTexture(`$${(item.value ?? 0).toLocaleString()}`, { bg: item.color, fg: '#1f2d3d', width: 256, height: 120, font: 60 })
    if (item.kind === 'form' && item.booking) return formTexture(item.booking)
    return null
  }, [item.kind, item.room, item.value, item.color, item.booking])

  const mat = (color: string) => <meshStandardMaterial color={color} emissive={emissive} emissiveIntensity={emissiveIntensity} />

  if (item.kind === 'trash') {
    // 看不見的大一點的球：比較好瞄準
    const hitbox = (
      <mesh>
        <sphereGeometry args={[0.2, 8, 6]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </mesh>
    )
    if (item.variant === 'can')
      return (
        <group>
          {hitbox}
          <mesh castShadow>
            <cylinderGeometry args={[0.06, 0.06, 0.18, 16]} />
            {mat(item.color)}
          </mesh>
          <mesh position={[0, 0.092, 0]}>
            <cylinderGeometry args={[0.052, 0.06, 0.012, 16]} />
            <meshStandardMaterial color="#c8ccd0" metalness={0.8} roughness={0.3} />
          </mesh>
          <mesh position={[0, 0.02, 0.061]}>
            <planeGeometry args={[0.07, 0.06]} />
            <meshStandardMaterial color="#ffffff" />
          </mesh>
        </group>
      )
    if (item.variant === 'banana')
      return (
        <group>
          {hitbox}
          <mesh castShadow rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.15, 0.04, 8, 16, Math.PI * 0.9]} />
            {mat(item.color)}
          </mesh>
          <mesh position={[0.15, 0, 0]}>
            <sphereGeometry args={[0.03, 8, 6]} />
            <meshStandardMaterial color="#6b4a20" />
          </mesh>
        </group>
      )
    return (
      <group>
        {hitbox}
        <mesh castShadow>
          <icosahedronGeometry args={[0.1, 1]} />
          <meshStandardMaterial color={item.color} flatShading emissive={emissive} emissiveIntensity={emissiveIntensity} />
        </mesh>
      </group>
    )
  }

  if (item.kind === 'cash') {
    // 一疊鈔票：幾張疊起來稍微錯開，最上面印金額
    return (
      <group>
        {[0, 1, 2, 3].map((i) => (
          <mesh key={i} position={[(i % 2) * 0.006 - 0.003, -0.009 + i * 0.005, (i % 3) * 0.004 - 0.004]} rotation={[0, (i - 1.5) * 0.06, 0]} castShadow>
            <boxGeometry args={[0.18, 0.004, 0.085]} />
            {mat(i % 2 ? '#86b893' : item.color)}
          </mesh>
        ))}
        <mesh position={[0, 0.0125, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.18, 0.085]} />
          <meshStandardMaterial map={top} emissive={emissive} emissiveIntensity={emissiveIntensity} />
        </mesh>
        {/* 金色防偽條：假鈔沒有 */}
        {!item.fake && (
          <mesh position={[0, 0.002, 0]}>
            <boxGeometry args={[0.03, 0.026, 0.088]} />
            <meshStandardMaterial color="#c9a227" />
          </mesh>
        )}
      </group>
    )
  }

  if (item.kind === 'towel') {
    // 摺好的毛巾：三層加一條藍邊
    return (
      <group>
        {[0, 1, 2].map((i) => (
          <mesh key={i} position={[0, -0.03 + i * 0.027, 0]} castShadow>
            <boxGeometry args={[0.3, 0.025, 0.2]} />
            {mat(i === 1 ? '#ece7dc' : item.color)}
          </mesh>
        ))}
        <mesh position={[0, 0.0, 0.101]}>
          <boxGeometry args={[0.3, 0.07, 0.004]} />
          {mat('#5b8fc7')}
        </mesh>
      </group>
    )
  }

  if (item.kind === 'pillow') {
    // 蓬蓬的枕頭：壓扁的球
    return (
      <mesh scale={[0.25, 0.07, 0.16]} castShadow>
        <sphereGeometry args={[1, 18, 12]} />
        {mat(item.color)}
      </mesh>
    )
  }

  if (item.kind === 'food') {
    // 外送紙袋：牛皮紙袋、上面摺起來、貼一張單子
    return (
      <group>
        <mesh castShadow>
          <boxGeometry args={[0.22, 0.18, 0.14]} />
          {mat(item.color)}
        </mesh>
        <mesh position={[0, 0.1, 0]} castShadow>
          <boxGeometry args={[0.22, 0.03, 0.06]} />
          {mat('#b8925a')}
        </mesh>
        <mesh position={[0, 0.01, 0.071]}>
          <planeGeometry args={[0.1, 0.07]} />
          {mat('#ffffff')}
        </mesh>
      </group>
    )
  }

  if (item.kind === 'broom') {
    return (
      <group>
        <mesh castShadow rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.018, 0.018, 1.0, 8]} />
          {mat(item.color)}
        </mesh>
        <mesh castShadow position={[0, 0, 0.55]}>
          <boxGeometry args={[0.26, 0.06, 0.16]} />
          {mat('#d9b44a')}
        </mesh>
      </group>
    )
  }

  if (item.kind === 'extinguisher') {
    return (
      <group>
        <mesh castShadow>
          <cylinderGeometry args={[0.085, 0.085, 0.42, 14]} />
          {mat(item.color)}
        </mesh>
        <mesh position={[0, 0.24, 0]}>
          <cylinderGeometry args={[0.03, 0.05, 0.08, 10]} />
          {mat('#222')}
        </mesh>
        <mesh position={[0, 0.27, 0.06]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.012, 0.018, 0.14, 8]} />
          {mat('#222')}
        </mesh>
      </group>
    )
  }

  if (item.kind === 'receiver') {
    return (
      <group>
        <mesh castShadow>
          <boxGeometry args={[0.05, 0.035, 0.2]} />
          <meshStandardMaterial color={item.color} emissive={emissive} emissiveIntensity={emissiveIntensity} />
        </mesh>
        <mesh position={[0, 0.01, 0.09]}>
          <boxGeometry args={[0.07, 0.05, 0.06]} />
          <meshStandardMaterial color={item.color} emissive={emissive} emissiveIntensity={emissiveIntensity} />
        </mesh>
        <mesh position={[0, 0.01, -0.09]}>
          <boxGeometry args={[0.07, 0.05, 0.06]} />
          <meshStandardMaterial color={item.color} emissive={emissive} emissiveIntensity={emissiveIntensity} />
        </mesh>
      </group>
    )
  }

  const size: [number, number, number] =
    item.kind === 'keycard' ? [0.08, 0.006, 0.12] : item.kind === 'form' ? [0.21, 0.003, 0.297] : [0.16, 0.002, 0.075]

  return (
    <group>
      <mesh castShadow>
        <boxGeometry args={size} />
        <meshStandardMaterial color={item.color} emissive={emissive} emissiveIntensity={emissiveIntensity} />
      </mesh>
      {top && (
        <mesh position={[0, size[1] / 2 + 0.0005, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[size[0], size[2]]} />
          <meshStandardMaterial map={top} emissive={emissive} emissiveIntensity={emissiveIntensity} />
        </mesh>
      )}
    </group>
  )
}

/** 電話響時聽筒在電話座上一直震 */
function Ringing({ children }: { children: ReactNode }) {
  const ref = useRef<THREE.Group>(null)
  useFrame(({ clock }) => {
    const g = ref.current
    if (!g) return
    const on = useGame.getState().phone.ringing && Math.sin(clock.elapsedTime * 7) > -0.2
    const t = clock.elapsedTime * 60
    g.position.y = on ? Math.abs(Math.sin(t)) * 0.025 : 0
    g.rotation.z = on ? Math.sin(t * 1.3) * 0.12 : 0
  })
  return <group ref={ref}>{children}</group>
}

/** 丟出去的物品：只在剛生成時給一次速度，之後完全交給物理引擎 */
function ThrownItem({ item, highlight }: { item: Item; highlight: boolean }) {
  const body = useRef<RapierRigidBody>(null)
  useEffect(() => {
    const b = body.current
    if (!b || !item.velocity) return
    const [x, y, z] = item.velocity
    b.setLinvel({ x, y, z }, true)
    b.setAngvel({ x: Math.random() * 8 - 4, y: Math.random() * 8 - 4, z: Math.random() * 8 - 4 }, true)
    // 只在生成時執行一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <RigidBody ref={body} colliders={false} position={item.position} ccd userData={{ itemId: item.id }}>
      <CuboidCollider args={THROW_COLLIDER[item.kind]} restitution={0.2} friction={0.8} />
      <group userData={{ itemId: item.id }}>
        <ItemMesh item={item} highlight={highlight} />
      </group>
    </RigidBody>
  )
}

/** 擺在場景裡（沒拿在手上）的物品。被丟出去的物品交給物理引擎。必須放在 <Physics> 裡。 */
export function Items() {
  const items = useGame((s) => s.items)
  const hoverId = useGame((s) => s.hoverId)
  return (
    <>
      {items
        .filter((i) => !i.held && !i.withGuest)
        .map((item) =>
          item.physics ? (
            <ThrownItem key={`${item.id}-${item.throwId}`} item={item} highlight={hoverId === item.id} />
          ) : (
            <group key={item.id} position={item.position} rotation={item.rotation} userData={{ itemId: item.id }}>
              {item.kind === 'receiver' ? (
                <Ringing>
                  <ItemMesh item={item} highlight={hoverId === item.id} />
                </Ringing>
              ) : (
                <ItemMesh item={item} highlight={hoverId === item.id} />
              )}
            </group>
          ),
        )}
    </>
  )
}
