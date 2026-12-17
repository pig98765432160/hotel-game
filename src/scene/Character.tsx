import { Component, Suspense, useMemo, useRef, type ReactNode, type RefObject } from 'react'
import { FEMALE_MODELS, GUEST_MODELS, KenneyCharacter, MALE_MODELS } from './KenneyCharacter'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'

/**
 * 灰盒人物（還沒有正式 3D 模型前用）：大頭小身體的卡通比例，
 * 有五官、頭髮、手腳，走路時手腳會擺動。腳底在 y = 0，面向 +z。
 */
export interface Look {
  outfit: string
  pants: string
  skin: string
  hair: string
  /** 0 短髮 1 鮑伯頭 2 馬尾 3 包頭 4 平頭 */
  hairStyle: number
  hat: string | null
  glasses: boolean
  /** 制服：白襯衫領子＋背心＋名牌＋領結 */
  uniform?: { vest: string; tie: string; cap: string; name: string }
  sleepy?: boolean
  /** 換成 Kenney 角色模型（沒有就用程式畫的） */
  model?: string
  /** 模型的特別動作（例如 'sit'） */
  pose?: string
}

const SKINS = ['#f6d2b5', '#eec29d', '#d9a77f', '#b97f57', '#8d5a3b']
const HAIRS = ['#2b1d16', '#4a3020', '#6b4423', '#1c1c1c', '#a0a0a0', '#c98b3c']
const PANTS = ['#2f3a4a', '#3c3c3c', '#4b3a2e', '#26364d', '#5a5148']

function hash(s: string) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}

/** 由名字決定長相，同一個人每次看起來都一樣 */
/** gender：名字看得出男女時，只從那一邊的模型挑 */
export function lookFor(seed: string, outfit: string, hatColor: string, gender?: 'm' | 'f'): Look {
  const models = gender === 'm' ? MALE_MODELS : gender === 'f' ? FEMALE_MODELS : GUEST_MODELS
  const h = hash(seed)
  return {
    outfit,
    pants: PANTS[h % PANTS.length],
    skin: SKINS[(h >>> 3) % SKINS.length],
    hair: HAIRS[(h >>> 6) % HAIRS.length],
    hairStyle: (h >>> 9) % 5,
    hat: (h >>> 12) % 3 === 0 ? hatColor : null,
    glasses: (h >>> 14) % 4 === 0,
    model: models[(h >>> 16) % models.length],
  }
}

const v = new THREE.Vector3()

function Mat({ color, rough = 0.7, emissive }: { color: string; rough?: number; emissive?: string }) {
  return <meshStandardMaterial color={color} roughness={rough} emissive={emissive ?? '#000'} emissiveIntensity={emissive ? 0.3 : 0} />
}

function Hair({ look }: { look: Look }) {
  const c = look.hair
  const cap = (
    <group>
      <mesh position={[0, 0.02, -0.01]} rotation={[-0.45, 0, 0]} castShadow>
        <sphereGeometry args={[0.252, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.5]} />
        <Mat color={c} rough={0.85} />
      </mesh>
      {/* 瀏海：幾撮往前的頭髮 */}
      {[-0.11, -0.03, 0.06, 0.13].map((x, i) => (
        <mesh key={x} position={[x, 0.15 - Math.abs(x) * 0.25, 0.17]} rotation={[-0.9, 0, (i - 1.5) * 0.25]} scale={[1, 1.6, 0.7]} castShadow>
          <sphereGeometry args={[0.055, 10, 8]} />
          <Mat color={c} rough={0.85} />
        </mesh>
      ))}
      {/* 鬢角 */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 0.222, 0.03, 0.04]} scale={[0.35, 1, 0.8]}>
          <sphereGeometry args={[0.07, 10, 8]} />
          <Mat color={c} rough={0.85} />
        </mesh>
      ))}
    </group>
  )
  switch (look.hairStyle) {
    case 1: // 鮑伯頭：蓋到耳下，前面有瀏海
      return (
        <group>
          <mesh position={[0, -0.02, -0.02]} castShadow>
            <sphereGeometry args={[0.255, 20, 14, Math.PI * 0.2, Math.PI * 1.6, 0, Math.PI * 0.62]} />
            <Mat color={c} rough={0.9} />
          </mesh>
          <mesh position={[0, 0.1, 0.05]} rotation={[-0.2, 0, 0]}>
            <sphereGeometry args={[0.245, 20, 8, 0, Math.PI * 2, 0, Math.PI * 0.33]} />
            <Mat color={c} rough={0.9} />
          </mesh>
        </group>
      )
    case 2: // 馬尾
      return (
        <group>
          {cap}
          <mesh position={[0, 0.02, -0.25]} castShadow>
            <sphereGeometry args={[0.06, 10, 8]} />
            <Mat color="#c0392b" />
          </mesh>
          <mesh position={[0, -0.12, -0.29]} rotation={[0.25, 0, 0]} castShadow>
            <capsuleGeometry args={[0.07, 0.18, 4, 10]} />
            <Mat color={c} rough={0.9} />
          </mesh>
        </group>
      )
    case 3: // 包頭
      return (
        <group>
          {cap}
          <mesh position={[0, 0.24, -0.08]} castShadow>
            <sphereGeometry args={[0.1, 12, 10]} />
            <Mat color={c} rough={0.9} />
          </mesh>
        </group>
      )
    case 4: // 平頭：薄薄一層
      return (
        <mesh position={[0, 0.0, -0.005]} rotation={[-0.3, 0, 0]} castShadow>
          <sphereGeometry args={[0.236, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.45]} />
          <Mat color={c} rough={1} />
        </mesh>
      )
    default:
      return cap
  }
}

/** 顏色變亮／變暗一點（領子、袖口、鞋底用） */
function shade(hex: string, k: number) {
  const c = new THREE.Color(hex)
  return '#' + (k > 0 ? c.lerp(new THREE.Color('#ffffff'), k) : c.lerp(new THREE.Color('#000000'), -k)).getHexString()
}

function Face({ look, lids }: { look: Look; lids: RefObject<(THREE.Mesh | null)[]> }) {
  const eyeY = look.sleepy ? 0.3 : 1
  return (
    <group>
      {[-1, 1].map((s, i) => (
        <group key={s}>
          {/* 眼白、虹膜、瞳孔、反光 */}
          <mesh position={[s * 0.085, 0.01, 0.203]} scale={[1, 1.1 * eyeY, 0.55]}>
            <sphereGeometry args={[0.046, 16, 12]} />
            <Mat color="#ffffff" rough={0.25} />
          </mesh>
          <mesh position={[s * 0.085, 0.004, 0.226]} scale={[1, 1.1 * eyeY, 0.5]}>
            <sphereGeometry args={[0.029, 14, 10]} />
            <Mat color="#5a3d2b" rough={0.3} />
          </mesh>
          <mesh position={[s * 0.085, 0.004, 0.236]} scale={[1, 1.1 * eyeY, 0.5]}>
            <sphereGeometry args={[0.017, 10, 8]} />
            <Mat color="#121218" rough={0.2} />
          </mesh>
          <mesh position={[s * 0.077 + 0.004, 0.018, 0.243]} scale={[1, eyeY, 1]}>
            <sphereGeometry args={[0.007, 6, 6]} />
            <meshBasicMaterial color="#ffffff" />
          </mesh>
          {/* 上眼皮（會眨眼） */}
          <mesh
            ref={(m) => {
              if (lids.current) lids.current[i] = m
            }}
            position={[s * 0.085, 0.012 + (look.sleepy ? 0.0 : 0.03), 0.205]}
            scale={[1.08, look.sleepy ? 0.75 : 0.25, 0.62]}
          >
            <sphereGeometry args={[0.05, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5]} />
            <Mat color={look.skin} />
          </mesh>
          {/* 眉毛：圓頭的小膠囊 */}
          <mesh position={[s * 0.088, 0.082 - (look.sleepy ? 0.018 : 0), 0.212]} rotation={[0.2, 0, s * (look.sleepy ? -0.18 : 0.1) + Math.PI / 2]}>
            <capsuleGeometry args={[0.009, 0.05, 3, 8]} />
            <Mat color={shade(look.hair, -0.1)} />
          </mesh>
          {/* 腮紅 */}
          <mesh position={[s * 0.14, -0.06, 0.182]} rotation={[0, s * 0.62, 0]}>
            <circleGeometry args={[0.032, 16]} />
            <meshBasicMaterial color="#f28b82" transparent opacity={0.4} depthWrite={false} />
          </mesh>
          {/* 耳朵＋耳窩 */}
          <group position={[s * 0.232, -0.01, -0.005]} rotation={[0, s * 0.35, 0]}>
            <mesh scale={[0.45, 1, 0.75]}>
              <sphereGeometry args={[0.055, 12, 10]} />
              <Mat color={look.skin} />
            </mesh>
            <mesh position={[s * 0.012, 0, 0.01]} scale={[0.25, 0.6, 0.45]}>
              <sphereGeometry args={[0.05, 10, 8]} />
              <Mat color={shade(look.skin, -0.12)} />
            </mesh>
          </group>
        </group>
      ))}
      {/* 鼻子 */}
      <mesh position={[0, -0.03, 0.232]} scale={[0.9, 0.85, 1]}>
        <sphereGeometry args={[0.024, 12, 10]} />
        <Mat color={shade(look.skin, -0.04)} />
      </mesh>
      {/* 嘴巴：上揚的微笑＋下唇 */}
      <mesh position={[0, -0.088, 0.212]} rotation={[0.25, 0, Math.PI]}>
        <torusGeometry args={[0.036, 0.008, 8, 16, Math.PI]} />
        <Mat color="#7a3030" rough={0.5} />
      </mesh>
      <mesh position={[0, -0.112, 0.206]} scale={[1.4, 0.5, 0.6]}>
        <sphereGeometry args={[0.014, 10, 8]} />
        <Mat color="#d98a7e" />
      </mesh>
      {look.glasses && (
        <group position={[0, 0.01, 0.24]}>
          {[-1, 1].map((s) => (
            <group key={s}>
              <mesh position={[s * 0.085, 0, 0]}>
                <torusGeometry args={[0.052, 0.007, 8, 20]} />
                <Mat color="#222" rough={0.3} />
              </mesh>
              <mesh position={[s * 0.085, 0, -0.002]}>
                <circleGeometry args={[0.05, 20]} />
                <meshStandardMaterial color="#cfe8ff" transparent opacity={0.18} roughness={0.05} depthWrite={false} />
              </mesh>
              {/* 鏡腳 */}
              <mesh position={[s * 0.19, 0, -0.1]} rotation={[0, s * 0.25, 0]}>
                <boxGeometry args={[0.006, 0.008, 0.2]} />
                <Mat color="#222" />
              </mesh>
            </group>
          ))}
          <mesh position={[0, 0.005, 0]} rotation={[0, 0, Math.PI]}>
            <torusGeometry args={[0.018, 0.005, 6, 10, Math.PI]} />
            <Mat color="#222" />
          </mesh>
        </group>
      )}
    </group>
  )
}

function Hat({ look }: { look: Look }) {
  if (look.uniform)
    return (
      <group position={[0, 0.17, 0.02]} rotation={[-0.15, 0, 0]}>
        <mesh castShadow>
          <cylinderGeometry args={[0.235, 0.25, 0.13, 18]} />
          <Mat color={look.uniform.cap} />
        </mesh>
        <mesh position={[0, -0.05, 0.22]} rotation={[0.15, 0, 0]}>
          <boxGeometry args={[0.3, 0.02, 0.16]} />
          <Mat color={look.uniform.cap} />
        </mesh>
        <mesh position={[0, 0.0, 0.236]}>
          <boxGeometry args={[0.08, 0.05, 0.01]} />
          <Mat color="#d4af37" rough={0.3} />
        </mesh>
      </group>
    )
  if (!look.hat) return null
  return (
    <group position={[0, 0.18, -0.01]} rotation={[-0.1, 0, 0]}>
      <mesh castShadow>
        <cylinderGeometry args={[0.34, 0.34, 0.02, 20]} />
        <Mat color={look.hat} />
      </mesh>
      <mesh position={[0, 0.08, 0]} castShadow>
        <cylinderGeometry args={[0.18, 0.21, 0.16, 18]} />
        <Mat color={look.hat} />
      </mesh>
      <mesh position={[0, 0.03, 0]}>
        <cylinderGeometry args={[0.212, 0.212, 0.04, 18]} />
        <Mat color="#222" />
      </mesh>
    </group>
  )
}

/**
 * 人物本體。phone = 低頭滑手機的姿勢（右手舉到胸前）。
 */
/** 角色：有模型就用模型（載入中或失敗時用程式畫的） */
export function Character({ look, phone = false }: { look: Look; phone?: boolean }) {
  const drawn = <DrawnCharacter look={look} phone={phone} />
  if (!look.model) return drawn
  return (
    <ModelFallback fallback={drawn}>
      <Suspense fallback={drawn}>
        <KenneyCharacter url={look.model} pose={look.pose} />
      </Suspense>
    </ModelFallback>
  )
}

class ModelFallback extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

function DrawnCharacter({ look, phone = false }: { look: Look; phone?: boolean }) {
  const root = useRef<THREE.Group>(null)
  const legL = useRef<THREE.Group>(null)
  const legR = useRef<THREE.Group>(null)
  const kneeL = useRef<THREE.Group>(null)
  const kneeR = useRef<THREE.Group>(null)
  const armL = useRef<THREE.Group>(null)
  const armR = useRef<THREE.Group>(null)
  const elbowL = useRef<THREE.Group>(null)
  const elbowR = useRef<THREE.Group>(null)
  const torso = useRef<THREE.Group>(null)
  const head = useRef<THREE.Group>(null)
  const lids = useRef<(THREE.Mesh | null)[]>([])
  const st = useMemo(() => ({ last: new THREE.Vector3(NaN, 0, 0), phase: 0, amp: 0, blinkAt: Math.random() * 4, seed: Math.random() * 10 }), [])

  useFrame(({ clock }, dt) => {
    const g = root.current
    if (!g || dt <= 0) return
    g.getWorldPosition(v)
    const speed = Number.isNaN(st.last.x) ? 0 : Math.hypot(v.x - st.last.x, v.z - st.last.z) / Math.min(dt, 0.1)
    st.last.copy(v)
    const target = Math.min(1, speed / 1.4)
    st.amp += (target - st.amp) * Math.min(1, dt * 8)
    st.phase += dt * (4 + speed * 4)
    const sin = Math.sin(st.phase)
    const sw = sin * st.amp * 0.6
    if (legL.current) legL.current.rotation.x = sw
    if (legR.current) legR.current.rotation.x = -sw
    // 膝蓋只往後彎：腳往後擺的那一段彎比較多
    if (kneeL.current) kneeL.current.rotation.x = Math.max(0, -Math.sin(st.phase - 0.6)) * st.amp * 0.9
    if (kneeR.current) kneeR.current.rotation.x = Math.max(0, Math.sin(st.phase - 0.6)) * st.amp * 0.9
    if (armL.current) armL.current.rotation.x = -sw * 0.8
    if (armR.current) {
      armR.current.rotation.x = phone ? -0.55 : sw * 0.8
      armR.current.rotation.z = phone ? 0.25 : 0
    }
    if (elbowL.current) elbowL.current.rotation.x = -0.15 - Math.max(0, sw) * 0.5
    if (elbowR.current) elbowR.current.rotation.x = phone ? -1.35 : -0.15 - Math.max(0, -sw) * 0.5
    // 走路時身體上下、左右微晃；站著時呼吸
    g.position.y = Math.abs(sin) * 0.03 * st.amp
    if (torso.current) {
      torso.current.rotation.y = sin * 0.06 * st.amp
      torso.current.scale.y = 1 + Math.sin(clock.elapsedTime * 2.2 + st.seed) * 0.01 * (1 - st.amp)
    }
    if (head.current) {
      head.current.rotation.x = phone ? 0.35 : Math.sin(clock.elapsedTime * 0.7 + st.seed) * 0.03
      head.current.rotation.y = -sin * 0.05 * st.amp + Math.sin(clock.elapsedTime * 0.4 + st.seed) * 0.08 * (1 - st.amp)
    }
    // 眨眼：每 2–5 秒眨一下，0.14 秒
    const t = clock.elapsedTime
    if (t > st.blinkAt + 0.14) st.blinkAt = t + 2 + Math.random() * 3
    const closing = t > st.blinkAt && t < st.blinkAt + 0.14
    const open = look.sleepy ? 0.75 : 0.25
    for (const lid of lids.current) {
      if (!lid) continue
      lid.scale.y = closing ? 1.15 : open
      lid.position.y = closing ? 0.0 : 0.012 + (look.sleepy ? 0 : 0.03)
    }
  })

  const u = look.uniform
  const shirt = u ? '#fbfbf8' : look.outfit
  const sleeve = u ? '#fbfbf8' : look.outfit
  return (
    <group ref={root}>
      {/* ── 腳：大腿＋膝蓋＋小腿＋鞋 ── */}
      {[
        [-1, legL, kneeL],
        [1, legR, kneeR],
      ].map(([s, ref, knee]) => (
        <group key={s as number} ref={ref as RefObject<THREE.Group>} position={[(s as number) * 0.1, 0.77, 0]}>
          <mesh position={[0, -0.18, 0]} castShadow>
            <capsuleGeometry args={[0.083, 0.2, 6, 14]} />
            <Mat color={look.pants} />
          </mesh>
          <group ref={knee as RefObject<THREE.Group>} position={[0, -0.37, 0]}>
            <mesh position={[0, -0.14, 0]} castShadow>
              <capsuleGeometry args={[0.072, 0.2, 6, 14]} />
              <Mat color={look.pants} />
            </mesh>
            {/* 褲管 */}
            <mesh position={[0, -0.3, 0]}>
              <cylinderGeometry args={[0.078, 0.082, 0.04, 16]} />
              <Mat color={shade(look.pants, -0.15)} />
            </mesh>
            {/* 鞋：圓頭鞋面＋鞋底 */}
            <group position={[0, -0.395, 0.03]}>
              <mesh position={[0, 0.02, 0.02]} scale={[0.068, 0.052, 0.13]} castShadow>
                <sphereGeometry args={[1, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55]} />
                <Mat color="#2a211c" rough={0.35} />
              </mesh>
              <mesh position={[0, 0.006, 0.02]}>
                <boxGeometry args={[0.135, 0.022, 0.26]} />
                <Mat color="#e8e1d6" rough={0.8} />
              </mesh>
            </group>
          </group>
        </group>
      ))}

      <group ref={torso}>
        {/* ── 身體：胸口＋屁股 ── */}
        <mesh position={[0, 1.05, 0]} scale={[1.1, 0.95, 0.76]} castShadow>
          <capsuleGeometry args={[0.2, 0.3, 8, 20]} />
          <Mat color={shirt} />
        </mesh>
        <mesh position={[0, 0.8, 0]} scale={[1.08, 0.62, 0.78]} castShadow>
          <sphereGeometry args={[0.205, 20, 14]} />
          <Mat color={look.pants} />
        </mesh>
        {/* 皮帶＋扣環 */}
        <mesh position={[0, 0.84, 0]} scale={[1.1, 1, 0.8]}>
          <cylinderGeometry args={[0.206, 0.206, 0.045, 20]} />
          <Mat color="#3b2a20" rough={0.4} />
        </mesh>
        <mesh position={[0, 0.84, 0.166]}>
          <boxGeometry args={[0.055, 0.04, 0.012]} />
          <meshStandardMaterial color="#d4af37" metalness={0.7} roughness={0.3} />
        </mesh>
        {u ? (
          <>
            {/* 背心：比身體大一圈的外殼，前面一條白襯衫露出來（不重疊，才不會閃） */}
            <mesh position={[0, 1.03, 0]} scale={[1.18, 0.9, 0.84]} castShadow>
              <capsuleGeometry args={[0.2, 0.3, 8, 20]} />
              <Mat color={u.vest} />
            </mesh>
            <mesh position={[0, 1.1, 0.172]} rotation={[-0.12, 0, 0]}>
              <planeGeometry args={[0.07, 0.38]} />
              <Mat color="#fbfbf8" />
            </mesh>
            {[1.02, 0.92].map((by) => (
              <mesh key={by} position={[0.055, by, 0.174]}>
                <circleGeometry args={[0.012, 12]} />
                <meshStandardMaterial color="#d4af37" metalness={0.7} roughness={0.3} />
              </mesh>
            ))}
            {/* 領結 */}
            {[-1, 1].map((s) => (
              <mesh key={s} position={[s * 0.035, 1.33, 0.155]} rotation={[0, 0, (s * Math.PI) / 2]}>
                <coneGeometry args={[0.035, 0.06, 4]} />
                <Mat color={u.tie} />
              </mesh>
            ))}
            <mesh position={[0, 1.33, 0.16]}>
              <sphereGeometry args={[0.014, 8, 6]} />
              <Mat color={shade(u.tie, -0.2)} />
            </mesh>
            <mesh position={[-0.1, 1.12, 0.187]}>
              <planeGeometry args={[0.17, 0.07]} />
              <meshStandardMaterial color="#d4af37" metalness={0.6} roughness={0.3} />
            </mesh>
          </>
        ) : (
          <>
            {/* 便服：POLO 領＋兩顆扣子＋胸前口袋 */}
            {[-1, 1].map((s) => (
              <mesh key={s} position={[s * 0.06, 1.32, 0.13]} rotation={[0.5, s * 0.5, s * 0.5]}>
                <boxGeometry args={[0.1, 0.012, 0.07]} />
                <Mat color={shade(look.outfit, 0.25)} />
              </mesh>
            ))}
            <mesh position={[0, 1.24, 0.163]} rotation={[-0.25, 0, 0]}>
              <planeGeometry args={[0.035, 0.12]} />
              <Mat color={shade(look.outfit, -0.12)} />
            </mesh>
            {[1.26, 1.21].map((by) => (
              <mesh key={by} position={[0, by, 0.172]}>
                <circleGeometry args={[0.008, 10]} />
                <Mat color="#f4f1ea" />
              </mesh>
            ))}
            <mesh position={[0.1, 1.12, 0.166]} rotation={[-0.15, 0, 0]}>
              <planeGeometry args={[0.075, 0.08]} />
              <Mat color={shade(look.outfit, -0.1)} />
            </mesh>
          </>
        )}

        {/* ── 手臂：肩膀＋上臂＋手肘＋前臂＋手 ── */}
        {[
          [-1, armL, elbowL],
          [1, armR, elbowR],
        ].map(([s, ref, elbow]) => (
          <group key={s as number} ref={ref as RefObject<THREE.Group>} position={[(s as number) * 0.3, 1.3, 0]}>
            <mesh castShadow>
              <sphereGeometry args={[0.078, 14, 10]} />
              <Mat color={u ? u.vest : sleeve} />
            </mesh>
            <group rotation={[0, 0, (s as number) * 0.14]}>
              <mesh position={[0, -0.12, 0]} castShadow>
                <capsuleGeometry args={[0.062, 0.14, 6, 12]} />
                <Mat color={sleeve} />
              </mesh>
              {/* 袖口 */}
              <mesh position={[0, -0.215, 0]}>
                <cylinderGeometry args={[0.066, 0.066, 0.035, 14]} />
                <Mat color={u ? '#ffffff' : shade(look.outfit, 0.2)} />
              </mesh>
              <group ref={elbow as RefObject<THREE.Group>} position={[0, -0.25, 0]}>
                <mesh position={[0, -0.1, 0]} castShadow>
                  <capsuleGeometry args={[0.052, 0.13, 6, 12]} />
                  <Mat color={u ? '#fbfbf8' : look.skin} />
                </mesh>
                {/* 手掌＋大拇指 */}
                <group position={[0, -0.235, 0.005]}>
                  <mesh scale={[0.95, 1.15, 0.62]} castShadow>
                    <sphereGeometry args={[0.055, 14, 10]} />
                    <Mat color={look.skin} />
                  </mesh>
                  <mesh position={[(s as number) * -0.035, 0.015, 0.03]} rotation={[0.4, 0, (s as number) * 0.6]}>
                    <capsuleGeometry args={[0.016, 0.035, 4, 8]} />
                    <Mat color={look.skin} />
                  </mesh>
                </group>
              </group>
            </group>
          </group>
        ))}

        {/* ── 脖子、頭 ── */}
        <mesh position={[0, 1.41, 0]}>
          <cylinderGeometry args={[0.062, 0.072, 0.12, 14]} />
          <Mat color={look.skin} />
        </mesh>
        <group ref={head} position={[0, 1.66, 0]}>
          <mesh castShadow scale={[1, 0.98, 0.96]}>
            <sphereGeometry args={[0.24, 32, 24]} />
            <Mat color={look.skin} rough={0.6} />
          </mesh>
          {/* 下巴稍微收一點 */}
          <mesh position={[0, -0.12, 0.06]} scale={[0.78, 0.55, 0.72]}>
            <sphereGeometry args={[0.2, 20, 14]} />
            <Mat color={look.skin} rough={0.6} />
          </mesh>
          <Face look={look} lids={lids} />
          <Hair look={look} />
          <Hat look={look} />
        </group>
      </group>
    </group>
  )
}
