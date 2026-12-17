import { useEffect, useId, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import { playError, playPick } from '../../sound'
import { MG_H, MG_W, type MinigameProps } from './types'
import './CurtainHookGame.css'

/** 掛窗簾：把地上的掛勾拖回軌道上同號碼的位置 */

const COLORS = ['#ff6b6b', '#ffa94d', '#ffd43b', '#51cf66', '#4dabf7', '#b197fc']
const PLAIN = '#c9a227'
const RAIL_Y = 46
const HUNG_TOP = 58
const FALLEN_TOP = 334
const HUNG_BOTTOM = 346
const FALLEN_BOTTOM = 382

interface Hook {
  id: number
  homeX: number
  homeY: number
  rot: number
}
interface Drag {
  id: number
  x: number
  y: number
  offX: number
  offY: number
}

const rand = (a: number, b: number) => a + Math.random() * (b - a)
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2)

function shuffle<T>(a: T[]): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

function setup(n: number) {
  const left = 140
  const right = 500
  const slotX = Array.from({ length: n }, (_, i) => left + ((right - left) * i) / (n - 1))
  let order: number[]
  do {
    order = shuffle(Array.from({ length: n }, (_, i) => i))
  } while (order.some((v, i) => v === i) && Math.random() < 0.85)
  const hooks: Hook[] = []
  order.forEach((id, k) => {
    hooks[id] = {
      id,
      homeX: 150 + (340 * k) / (n - 1) + rand(-10, 10),
      homeY: 364 + rand(-7, 7),
      rot: rand(-35, 35),
    }
  })
  return { slotX, hooks }
}

/** Catmull-Rom 曲線轉成 SVG 的 C 指令（不含起點的 M） */
function smooth(pts: [number, number][]): string {
  let d = ''
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)]
    const p1 = pts[i]
    const p2 = pts[i + 1]
    const p3 = pts[Math.min(pts.length - 1, i + 2)]
    const c1x = p1[0] + (p2[0] - p0[0]) / 6
    const c1y = p1[1] + (p2[1] - p0[1]) / 6
    const c2x = p2[0] - (p3[0] - p1[0]) / 6
    const c2y = p2[1] - (p3[1] - p1[1]) / 6
    d += ` C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`
  }
  return d
}

export default function CurtainHookGame({ onWin, difficulty }: MinigameProps) {
  const n = difficulty === 1 ? 4 : difficulty === 2 ? 5 : 6
  const tol = difficulty === 1 ? 32 : difficulty === 2 ? 28 : 24
  const colorCoded = difficulty < 3
  const uid = useId().replace(/:/g, '')

  const [{ slotX, hooks }] = useState(() => setup(n))
  const [hung, setHung] = useState<boolean[]>(() => Array(n).fill(false))
  const [drag, setDrag] = useState<Drag | null>(null)
  const [bad, setBad] = useState<{ slot: number; key: number } | null>(null)
  const [phase, setPhase] = useState<'play' | 'hung' | 'open' | 'done'>('play')
  const [, setTick] = useState(0)

  const svgRef = useRef<SVGSVGElement>(null)
  const hungRef = useRef(hung)
  hungRef.current = hung
  const onWinRef = useRef(onWin)
  onWinRef.current = onWin
  const anim = useRef({
    lift: Array(n).fill(0) as number[],
    vel: Array(n).fill(0) as number[],
    open: 0,
    opening: false,
  })

  // 布料彈簧動畫 + 拉開窗簾
  useEffect(() => {
    let raf = 0
    let last = performance.now()
    const step = (t: number) => {
      const dt = Math.min(0.05, (t - last) / 1000)
      last = t
      const a = anim.current
      let changed = false
      for (let i = 0; i < a.lift.length; i++) {
        const target = hungRef.current[i] ? 1 : 0
        const diff = target - a.lift[i]
        if (Math.abs(diff) > 0.0005 || Math.abs(a.vel[i]) > 0.0005) {
          a.vel[i] += (diff * 110 - a.vel[i] * 11) * dt
          a.lift[i] += a.vel[i] * dt
          changed = true
        } else if (a.lift[i] !== target) {
          a.lift[i] = target
          a.vel[i] = 0
          changed = true
        }
      }
      if (a.opening && a.open < 1) {
        a.open = Math.min(1, a.open + dt / 0.9)
        changed = true
      }
      if (changed) setTick((k) => (k + 1) % 1000000)
      raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [])

  // 放錯的紅框過一下就消失
  useEffect(() => {
    if (!bad) return
    const id = window.setTimeout(() => setBad(null), 500)
    return () => window.clearTimeout(id)
  }, [bad])

  // 全部掛好 → 拉開窗簾 → 過關
  useEffect(() => {
    if (phase !== 'hung') return
    const timers = [
      window.setTimeout(() => {
        anim.current.opening = true
        setPhase('open')
      }, 450),
      window.setTimeout(() => setPhase('done'), 1400),
      window.setTimeout(() => onWinRef.current(), 2000),
    ]
    return () => timers.forEach((id) => window.clearTimeout(id))
  }, [phase])

  const toLocal = (e: { clientX: number; clientY: number }) => {
    const r = svgRef.current!.getBoundingClientRect()
    return { x: ((e.clientX - r.left) * MG_W) / r.width, y: ((e.clientY - r.top) * MG_H) / r.height }
  }

  const a = anim.current
  const openT = easeInOut(a.open)
  const xs = slotX.map((x, i) => lerp(x, 112 + i * 10, openT))

  const nearestSlot = (x: number, y: number) => {
    let best = -1
    let bestD = tol
    xs.forEach((sx, i) => {
      const d = Math.hypot(sx - x, RAIL_Y + 4 - y)
      if (d < bestD) {
        bestD = d
        best = i
      }
    })
    return best
  }

  const onHookDown = (e: RPointerEvent, id: number) => {
    if (phase !== 'play' || hung[id]) return
    e.stopPropagation()
    e.preventDefault()
    svgRef.current?.setPointerCapture(e.pointerId)
    const p = toLocal(e)
    const h = hooks[id]
    setDrag({ id, x: h.homeX, y: h.homeY, offX: h.homeX - p.x, offY: h.homeY - p.y })
    playPick()
  }
  const onMove = (e: RPointerEvent) => {
    if (!drag) return
    const p = toLocal(e)
    setDrag({ ...drag, x: Math.max(10, Math.min(MG_W - 10, p.x + drag.offX)), y: Math.max(10, Math.min(MG_H - 10, p.y + drag.offY)) })
  }
  const onUp = () => {
    if (!drag) return
    const slot = nearestSlot(drag.x, drag.y)
    setDrag(null)
    if (slot < 0) return
    if (slot === drag.id && !hung[slot]) {
      playPick()
      const next = hung.slice()
      next[slot] = true
      setHung(next)
      if (next.every(Boolean)) setPhase('hung')
    } else {
      playError()
      setBad({ slot, key: Math.random() })
    }
  }

  // ---- 窗簾布的形狀 ----
  const tops = a.lift.map((l) => Math.max(RAIL_Y + 8, lerp(FALLEN_TOP, HUNG_TOP, l)))
  const bots = a.lift.map((l) => lerp(FALLEN_BOTTOM, HUNG_BOTTOM, clamp01(l)))
  const topPts: [number, number][] = []
  const botPts: [number, number][] = []
  const edgeL = xs[0] - 8
  const edgeR = xs[n - 1] + 8
  topPts.push([edgeL, tops[0] + 2])
  for (let i = 0; i < n; i++) {
    topPts.push([xs[i], tops[i]])
    if (i < n - 1) {
      const sag = 9 * Math.min(clamp01(a.lift[i]), clamp01(a.lift[i + 1])) * (1 - openT * 0.7)
      topPts.push([(xs[i] + xs[i + 1]) / 2, (tops[i] + tops[i + 1]) / 2 + sag])
    }
  }
  topPts.push([edgeR, tops[n - 1] + 2])
  botPts.push([edgeR, bots[n - 1]])
  for (let i = n - 1; i >= 0; i--) {
    botPts.push([xs[i], bots[i] + 3])
    if (i > 0) botPts.push([(xs[i] + xs[i - 1]) / 2, (bots[i] + bots[i - 1]) / 2 - 3])
  }
  botPts.push([edgeL, bots[0]])
  const curtainD =
    `M${topPts[0][0].toFixed(1)},${topPts[0][1].toFixed(1)}` +
    smooth(topPts) +
    ` L${botPts[0][0].toFixed(1)},${botPts[0][1].toFixed(1)}` +
    smooth(botPts) +
    ' Z'

  const pleats: { x: number; y1: number; y2: number; dark: boolean }[] = []
  for (let i = 0; i < n; i++) {
    pleats.push({ x: xs[i], y1: tops[i] + 6, y2: bots[i] - 2, dark: true })
    if (i < n - 1) {
      const mx = (xs[i] + xs[i + 1]) / 2
      pleats.push({ x: mx, y1: (tops[i] + tops[i + 1]) / 2 + 10, y2: (bots[i] + bots[i + 1]) / 2 - 4, dark: false })
    }
  }

  const hoverSlot = drag ? nearestSlot(drag.x, drag.y) : -1
  const hungCount = hung.filter(Boolean).length
  const hookColor = (id: number) => (colorCoded ? COLORS[id] : PLAIN)
  const animating = phase === 'open' || phase === 'done' || phase === 'hung'

  return (
    <div className="mg-curtain-root">
      <svg
        ref={svgRef}
        className="mg-curtain-svg"
        viewBox={`0 0 ${MG_W} ${MG_H}`}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      >
        <defs>
          <linearGradient id={`${uid}sky`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#7cc8ff" />
            <stop offset="1" stopColor="#d6f0ff" />
          </linearGradient>
          <pattern id={`${uid}dots`} width="22" height="22" patternUnits="userSpaceOnUse">
            <circle cx="5" cy="5" r="2.6" fill="#fff" opacity="0.45" />
            <circle cx="16" cy="16" r="2.6" fill="#fff" opacity="0.45" />
          </pattern>
          <pattern id={`${uid}wall`} width="36" height="36" patternUnits="userSpaceOnUse">
            <rect width="36" height="36" fill="#f5e6cc" />
            <rect width="14" height="36" fill="#efdcbc" />
          </pattern>
        </defs>

        {/* 牆和地板 */}
        <rect width={MG_W} height={MG_H} fill={`url(#${uid}wall)`} />
        <rect y="340" width={MG_W} height="60" fill="#c8945f" />
        {[0, 1, 2, 3, 4, 5, 6].map((i) => (
          <line key={i} x1={i * 100 + 40} y1="340" x2={i * 100 + 20} y2="400" stroke="#b07f4d" strokeWidth="2" />
        ))}
        <rect y="336" width={MG_W} height="6" fill="#a8744a" />

        {/* 窗戶 */}
        <rect x="150" y="66" width="340" height="248" rx="8" fill="#ffffff" />
        <rect x="162" y="78" width="316" height="224" rx="3" fill={`url(#${uid}sky)`} />
        <circle cx="410" cy="128" r="26" fill="#ffe066" />
        <circle cx="410" cy="128" r="36" fill="#ffe066" opacity="0.25" />
        <g fill="#ffffff" opacity="0.95">
          <ellipse cx="230" cy="130" rx="30" ry="12" />
          <ellipse cx="252" cy="122" rx="20" ry="13" />
          <ellipse cx="330" cy="200" rx="34" ry="11" />
          <ellipse cx="352" cy="193" rx="18" ry="11" />
        </g>
        <path d="M162,302 L230,240 L280,270 L350,215 L420,262 L478,232 L478,302 Z" fill="#7bd389" />
        <rect x="316" y="78" width="8" height="224" fill="#ffffff" />
        <rect x="162" y="186" width="316" height="8" fill="#ffffff" />
        <rect x="140" y="308" width="360" height="12" rx="4" fill="#ffffff" />
        <rect x="140" y="318" width="360" height="4" fill="#e6d6bd" />

        {/* 軌道 */}
        <rect x="118" y="28" width="6" height="18" rx="2" fill="#7a4e2f" />
        <rect x="516" y="28" width="6" height="18" rx="2" fill="#7a4e2f" />
        <line x1="104" y1={RAIL_Y} x2="536" y2={RAIL_Y} stroke="#8a5a3b" strokeWidth="7" strokeLinecap="round" />
        <line x1="106" y1={RAIL_Y - 2} x2="534" y2={RAIL_Y - 2} stroke="#b07b55" strokeWidth="2" strokeLinecap="round" />
        <circle cx="100" cy={RAIL_Y} r="9" fill="#7a4e2f" />
        <circle cx="540" cy={RAIL_Y} r="9" fill="#7a4e2f" />

        {/* 軌道上的號碼位置 */}
        {!animating &&
          xs.map((x, i) => {
            const isBad = bad?.slot === i
            const hover = hoverSlot === i
            return (
              <g
                key={isBad ? `b${bad!.key}` : `s${i}`}
                className={isBad ? 'mg-curtain-slot-bad' : undefined}
                style={{ transformBox: 'fill-box' }}
              >
                {!hung[i] && (
                  <circle
                    cx={x}
                    cy={RAIL_Y + 4}
                    r={hover ? 16 : 13}
                    fill={hover ? 'rgba(255,255,255,0.7)' : 'rgba(255,255,255,0.35)'}
                    stroke={isBad ? '#e03131' : colorCoded ? COLORS[i] : '#8a5a3b'}
                    strokeWidth="3"
                    strokeDasharray="5 4"
                  />
                )}
                <rect x={x - 12} y="6" width="24" height="18" rx="9" fill={hung[i] ? hookColor(i) : '#fffaf0'} stroke={isBad ? '#e03131' : hookColor(i)} strokeWidth="2.5" />
                <text x={x} y="19.5" textAnchor="middle" fontSize="13" fontWeight="800" fill="#3b2a1a">
                  {i + 1}
                </text>
              </g>
            )
          })}

        {/* 窗簾布 */}
        <path d={curtainD} fill="#e8738a" stroke="#c9566e" strokeWidth="2" strokeLinejoin="round" />
        <path d={curtainD} fill={`url(#${uid}dots)`} pointerEvents="none" />
        {pleats.map((p, i) =>
          p.y2 - p.y1 > 8 ? (
            <line
              key={i}
              x1={p.x}
              y1={p.y1}
              x2={p.x}
              y2={p.y2}
              stroke={p.dark ? '#b84a63' : '#f59bb0'}
              strokeWidth={p.dark ? 3 : 2}
              strokeLinecap="round"
              opacity={0.7}
              pointerEvents="none"
            />
          ) : null,
        )}

        {/* 掛勾 */}
        {hooks.map((h) => {
          const isDrag = drag?.id === h.id
          const isHung = hung[h.id]
          const x = isHung ? xs[h.id] : isDrag ? drag!.x : h.homeX
          const y = isHung ? RAIL_Y : isDrag ? drag!.y : h.homeY
          const rot = isHung || isDrag ? 0 : h.rot
          const scale = isDrag ? 1.15 : 1
          const col = hookColor(h.id)
          return (
            <g
              key={h.id}
              className={`mg-curtain-hook${isDrag ? ' mg-curtain-dragging' : ''}${isHung ? ' mg-curtain-hung' : ''}`}
              style={{
                transform: `translate(${x}px, ${y}px) rotate(${rot}deg) scale(${scale})`,
                transition: isDrag || animating ? 'none' : 'transform 0.38s cubic-bezier(.34,1.56,.64,1)',
              }}
              onPointerDown={(e) => onHookDown(e, h.id)}
            >
              <circle r="22" fill="transparent" />
              {!isHung && <ellipse cx="2" cy="14" rx="13" ry="4" fill="#000" opacity="0.15" />}
              <path d="M-4,-12 C-4,-22 8,-24 8,-15" fill="none" stroke="#8d96a0" strokeWidth="3" strokeLinecap="round" />
              <circle r="13" fill="#fffaf0" stroke={col} strokeWidth="5" />
              <text y="4.5" textAnchor="middle" fontSize="13" fontWeight="800" fill="#3b2a1a" pointerEvents="none">
                {h.id + 1}
              </text>
            </g>
          )
        })}
      </svg>
      {!animating && (
        <div className="mg-curtain-count">
          已掛 {hungCount} / {n}
        </div>
      )}
      {phase === 'done' && <div className="mg-curtain-banner">窗簾掛好了！</div>}
    </div>
  )
}
