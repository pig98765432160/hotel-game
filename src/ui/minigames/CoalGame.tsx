import { useEffect, useId, useRef, useState } from 'react'
import { playError, playSpray } from '../../sound'
import { MG_H, MG_W, type MinigameProps } from './types'
import './CoalGame.css'

/** 熄滅炭火：點燒起來的木炭把火澆熄，熄滅夠多次就把烤肉爐沒收 */

interface Coal {
  x: number
  y: number
  r: number
  d: string
  state: 'idle' | 'burn' | 'wet'
  t0: number
  wetUntil: number
  flared: boolean
  seed: number
}
interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  grow: number
  life: number
  max: number
  kind: 'smoke' | 'steam' | 'spark' | 'ring'
}

const CFG = {
  1: { goal: 8, limit: 2.5, every: 1.15, maxBurn: 2, cols: 4, rows: 3, rate: 0.42, wet: 1.2 },
  2: { goal: 11, limit: 2.0, every: 0.9, maxBurn: 3, cols: 4, rows: 4, rate: 0.5, wet: 1.0 },
  3: { goal: 14, limit: 1.6, every: 0.72, maxBurn: 3, cols: 5, rows: 4, rate: 0.55, wet: 0.9 },
} as const

const IN_X = 184
const IN_Y = 94
const IN_W = 272
const IN_H = 212

const rand = (a: number, b: number) => a + Math.random() * (b - a)

function hexRgb(h: string): [number, number, number] {
  const n = parseInt(h.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
function mix(a: string, b: string, t: number) {
  const A = hexRgb(a)
  const B = hexRgb(b)
  const k = Math.max(0, Math.min(1, t))
  return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * k)).join(',')})`
}

/** 不規則的木炭形狀（以 0,0 為中心） */
function blob(r: number): string {
  const k = 8
  const pts: [number, number][] = []
  const a0 = rand(0, Math.PI * 2)
  for (let i = 0; i < k; i++) {
    const a = a0 + (i / k) * Math.PI * 2 + rand(-0.2, 0.2)
    const rr = r * rand(0.78, 1.08)
    pts.push([Math.cos(a) * rr, Math.sin(a) * rr * 0.86])
  }
  const mid = (i: number) => {
    const p = pts[i % k]
    const q = pts[(i + 1) % k]
    return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]
  }
  const m0 = mid(0)
  let d = `M${m0[0].toFixed(1)},${m0[1].toFixed(1)}`
  for (let i = 1; i <= k; i++) {
    const p = pts[i % k]
    const m = mid(i)
    d += ` Q${p[0].toFixed(1)},${p[1].toFixed(1)} ${m[0].toFixed(1)},${m[1].toFixed(1)}`
  }
  return d + ' Z'
}

function makeCoals(cols: number, rows: number): Coal[] {
  const cw = IN_W / cols
  const ch = IN_H / rows
  const r = Math.min(cw, ch) * 0.36
  const out: Coal[] = []
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      out.push({
        x: IN_X + cw * (i + 0.5) + rand(-4, 4),
        y: IN_Y + ch * (j + 0.5) + rand(-4, 4),
        r,
        d: blob(r),
        state: 'idle',
        t0: 0,
        wetUntil: 0,
        flared: false,
        seed: rand(0, 100),
      })
    }
  }
  return out
}

const FLAME = 'M0,0 C-11,-2 -12,-14 -6,-22 C-4,-14 -1,-16 0,-34 C4,-22 13,-18 10,-6 C9,-2 5,0 0,0 Z'
const FLAME_IN = 'M0,0 C-6,-1 -7,-9 -3,-14 C-1,-10 1,-12 1,-20 C4,-12 7,-9 5,-3 C4,-1 3,0 0,0 Z'

export default function CoalGame({ onWin, difficulty }: MinigameProps) {
  const cfg = CFG[difficulty]
  const uid = useId().replace(/:/g, '')
  const onWinRef = useRef(onWin)
  onWinRef.current = onWin
  const [, setTick] = useState(0)

  const game = useRef({
    coals: makeCoals(cfg.cols, cfg.rows),
    parts: [] as Particle[],
    t: 0,
    nextIgnite: 0.5,
    meter: 0,
    progress: 0,
    phase: 'play' as 'play' | 'win',
    msgUntil: -1,
    winAt: 0,
    won: false,
    shakeKey: 0,
  })

  const burst = (x: number, y: number, kind: Particle['kind'], count: number) => {
    const g = game.current
    for (let i = 0; i < count; i++) {
      const a = rand(0, Math.PI * 2)
      const sp = kind === 'spark' ? rand(60, 140) : rand(20, 55)
      g.parts.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - (kind === 'steam' ? 25 : 30),
        r: kind === 'spark' ? rand(1.5, 3) : rand(6, 10),
        grow: kind === 'spark' ? -1 : rand(14, 24),
        life: 0,
        max: kind === 'spark' ? rand(0.4, 0.7) : rand(0.6, 0.9),
        kind,
      })
    }
  }

  useEffect(() => {
    let raf = 0
    let last = performance.now()
    const step = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const g = game.current
      g.t += dt
      const t = g.t
      const paused = t < g.msgUntil

      // 濕掉的木炭慢慢乾
      for (const c of g.coals) if (c.state === 'wet' && t >= c.wetUntil) c.state = 'idle'

      if (g.phase === 'play') {
        // 點火
        if (!paused && t >= g.nextIgnite) {
          const burning = g.coals.filter((c) => c.state === 'burn').length
          const idle = g.coals.filter((c) => c.state === 'idle')
          if (burning < cfg.maxBurn && idle.length) {
            const c = idle[Math.floor(Math.random() * idle.length)]
            c.state = 'burn'
            c.t0 = t
            c.flared = false
          }
          g.nextIgnite = t + cfg.every * rand(0.7, 1.3)
        }
        // 燒太久 → 火勢上升
        let flaring = 0
        for (const c of g.coals) {
          if (c.state !== 'burn') continue
          if (!c.flared && t - c.t0 > cfg.limit) {
            c.flared = true
            burst(c.x, c.y, 'spark', 12)
            playError()
          }
          if (c.flared) flaring++
          if (Math.random() < dt * (c.flared ? 10 : 3.5)) {
            g.parts.push({
              x: c.x + rand(-6, 6),
              y: c.y - c.r * 0.6,
              vx: rand(-10, 10),
              vy: rand(-48, -30),
              r: rand(4, 7),
              grow: rand(8, 14),
              life: 0,
              max: rand(1.1, 1.6),
              kind: 'smoke',
            })
          }
        }
        if (flaring) g.meter += dt * cfg.rate * (1 + (flaring - 1) * 0.6)
        else g.meter = Math.max(0, g.meter - dt * 0.07)
        if (g.meter >= 1) {
          g.meter = 0
          g.progress = Math.max(0, g.progress - 2)
          g.msgUntil = t + 1.3
          g.nextIgnite = t + 1.5
          g.shakeKey++
          for (const c of g.coals) {
            if (c.state === 'burn') {
              burst(c.x, c.y, 'smoke', 4)
              c.state = 'idle'
            }
          }
          playError()
        }
      } else if (!g.won && t - g.winAt > 1.6) {
        g.won = true
        onWinRef.current()
      }

      // 粒子
      g.parts = g.parts.filter((p) => {
        p.life += dt
        p.x += p.vx * dt
        p.y += p.vy * dt
        p.r = Math.max(0.5, p.r + p.grow * dt)
        if (p.kind === 'spark') p.vy += 120 * dt
        else {
          p.vx *= 1 - dt * 2
          if (p.kind === 'steam') p.vy -= 20 * dt
        }
        return p.life < p.max
      })

      setTick((k) => (k + 1) % 1000000)
      raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [cfg])

  const douse = (i: number) => {
    const g = game.current
    const c = g.coals[i]
    if (g.phase !== 'play' || c.state !== 'burn') return
    playSpray()
    c.state = 'wet'
    c.wetUntil = g.t + cfg.wet
    c.flared = false
    burst(c.x, c.y - 4, 'steam', 9)
    g.parts.push({ x: c.x, y: c.y, vx: 0, vy: 0, r: c.r * 0.8, grow: 70, life: 0, max: 0.35, kind: 'ring' })
    g.progress++
    if (g.progress >= cfg.goal) {
      g.phase = 'win'
      g.winAt = g.t
      g.meter = 0
      for (const o of g.coals) {
        if (o.state === 'burn') {
          o.state = 'wet'
          o.wetUntil = g.t + 99
          burst(o.x, o.y - 4, 'steam', 5)
        }
      }
    }
  }

  const g = game.current
  const t = g.t
  const showBad = t < g.msgUntil
  const showWin = g.phase === 'win' && t - g.winAt > 0.2
  const meterHot = g.meter > 0.65
  const dotCols = 7
  const dotRows = Math.ceil(cfg.goal / dotCols)

  return (
    <div className="mg-coal-root">
      <svg className="mg-coal-svg" viewBox={`0 0 ${MG_W} ${MG_H}`}>
        <defs>
          <pattern id={`${uid}floor`} width="40" height="40" patternUnits="userSpaceOnUse">
            <rect width="40" height="40" fill="#24323e" />
            <rect width="20" height="20" fill="#27384560" />
            <rect x="20" y="20" width="20" height="20" fill="#27384560" />
            <circle cx="20" cy="20" r="2" fill="#30434f" />
          </pattern>
          <filter id={`${uid}blur`} x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="7" />
          </filter>
          <linearGradient id={`${uid}heat`} x1="0" y1="1" x2="0" y2="0">
            <stop offset="0" stopColor="#ffd43b" />
            <stop offset="0.55" stopColor="#ff922b" />
            <stop offset="1" stopColor="#f03e3e" />
          </linearGradient>
          <clipPath id={`${uid}meterclip`}>
            <rect x="556" y="92" width="30" height="210" rx="15" />
          </clipPath>
        </defs>

        <rect width={MG_W} height={MG_H} fill={`url(#${uid}floor)`} />

        {/* 左邊：進度 */}
        <g>
          <text x="80" y="104" textAnchor="middle" fontSize="15" fontWeight="700" fill="#9fc3dd">
            已熄滅
          </text>
          <text x="80" y="142" textAnchor="middle" fontSize="32" fontWeight="900" fill="#e6f4ff">
            {g.progress}
            <tspan fontSize="18" fill="#9fc3dd">
              {' '}
              / {cfg.goal}
            </tspan>
          </text>
          {Array.from({ length: cfg.goal }, (_, i) => {
            const cx = 80 + ((i % dotCols) - (dotCols - 1) / 2) * 17
            const cy = 172 + Math.floor(i / dotCols) * 22
            const on = i < g.progress
            return (
              <path
                key={i}
                d={`M${cx},${cy - 8} C${cx + 6},${cy - 1} ${cx + 6},${cy + 6} ${cx},${cy + 6} C${cx - 6},${cy + 6} ${cx - 6},${cy - 1} ${cx},${cy - 8} Z`}
                fill={on ? '#4dabf7' : 'none'}
                stroke={on ? '#a5d8ff' : '#3d5568'}
                strokeWidth="2"
              />
            )
          })}
          <text x="80" y={172 + dotRows * 22 + 18} textAnchor="middle" fontSize="12" fill="#6f8ea6">
            點燒起來的木炭
          </text>
        </g>

        {/* 右邊：火勢 */}
        <g>
          <text x="571" y="80" textAnchor="middle" fontSize="15" fontWeight="700" fill={meterHot ? '#ff8787' : '#9fc3dd'}>
            火勢
          </text>
          <rect x="553" y="89" width="36" height="216" rx="18" fill="#14202a" stroke="#3d5568" strokeWidth="3" />
          <rect
            x="556"
            y={92 + 210 * (1 - g.meter)}
            width="30"
            height={210 * g.meter}
            fill={`url(#${uid}heat)`}
            clipPath={`url(#${uid}meterclip)`}
            opacity={meterHot ? 0.75 + 0.25 * Math.sin(t * 18) : 1}
          />
          {[0.25, 0.5, 0.75].map((v) => (
            <line key={v} x1="560" x2="568" y1={92 + 210 * v} y2={92 + 210 * v} stroke="#3d5568" strokeWidth="2" />
          ))}
          <g transform="translate(571 336) scale(0.7)">
            <path d={FLAME} fill={meterHot ? '#ff6b6b' : '#ff922b'} />
            <path d={FLAME_IN} fill="#ffe066" />
          </g>
        </g>

        {/* 烤肉爐 */}
        <g key={g.shakeKey} className={g.shakeKey ? 'mg-coal-shake' : undefined}>
          <g className={`mg-coal-grill${g.phase === 'win' ? ' mg-coal-lift' : ''}`}>
            <ellipse cx="324" cy="332" rx="160" ry="14" fill="#000" opacity="0.25" />
            <rect x="144" y="178" width="30" height="44" rx="9" fill="#a26c45" stroke="#6f4a2f" strokeWidth="3" />
            <rect x="466" y="178" width="30" height="44" rx="9" fill="#a26c45" stroke="#6f4a2f" strokeWidth="3" />
            <rect x="168" y="78" width="304" height="244" rx="26" fill="#3a4048" stroke="#22262c" strokeWidth="4" />
            <rect x="174" y="84" width="292" height="232" rx="22" fill="none" stroke="#535b66" strokeWidth="2" />
            <rect x={IN_X} y={IN_Y} width={IN_W} height={IN_H} rx="14" fill="#1a1c21" />
            {[
              [210, 120],
              [300, 280],
              [420, 140],
              [380, 250],
              [240, 230],
            ].map(([x, y], i) => (
              <circle key={i} cx={x} cy={y} r="10" fill="#24272d" />
            ))}

            {/* 木炭的光 */}
            {g.coals.map((c, i) => {
              if (c.state !== 'burn') return null
              const h = Math.min(1, (t - c.t0) / cfg.limit)
              const col = c.flared ? '#ff2d1a' : mix('#ffa94d', '#ff3b2f', h)
              return (
                <circle
                  key={i}
                  cx={c.x}
                  cy={c.y}
                  r={c.r * (c.flared ? 2.1 : 1.6 + h * 0.3)}
                  fill={col}
                  opacity={0.35 + 0.2 * Math.sin(t * 13 + c.seed)}
                  filter={`url(#${uid}blur)`}
                  pointerEvents="none"
                />
              )
            })}

            {/* 木炭 */}
            {g.coals.map((c, i) => {
              const burning = c.state === 'burn'
              const h = burning ? Math.min(1, (t - c.t0) / cfg.limit) : 0
              const flick = 0.5 + 0.5 * Math.sin(t * 17 + c.seed)
              let fill = '#30343b'
              if (burning) fill = c.flared ? mix('#e8342a', '#ff6b3a', flick) : mix('#c2410c', '#b3261e', h)
              else if (c.state === 'wet') fill = '#46525f'
              return (
                <g
                  key={i}
                  className="mg-coal-piece"
                  transform={`translate(${c.x} ${c.y})`}
                  onPointerDown={(e) => {
                    e.preventDefault()
                    douse(i)
                  }}
                >
                  <circle r={c.r * 1.2} fill="transparent" />
                  <path d={c.d} fill={fill} stroke={burning ? '#7a1d0e' : '#1f2227'} strokeWidth="2" />
                  {burning && (
                    <path
                      d={c.d}
                      transform="scale(0.55)"
                      fill={mix('#ffd43b', '#ff8a3d', h)}
                      opacity={0.55 + 0.4 * flick}
                      pointerEvents="none"
                    />
                  )}
                  {c.state === 'idle' && (
                    <ellipse cx={-c.r * 0.3} cy={-c.r * 0.3} rx={c.r * 0.35} ry={c.r * 0.18} fill="#454b55" pointerEvents="none" />
                  )}
                  {c.state === 'wet' && (
                    <g pointerEvents="none">
                      <ellipse cx={-c.r * 0.3} cy={-c.r * 0.3} rx={c.r * 0.32} ry={c.r * 0.16} fill="#a5d8ff" opacity="0.7" />
                      <circle cx={c.r * 0.35} cy={c.r * 0.2} r="2.5" fill="#a5d8ff" opacity="0.8" />
                    </g>
                  )}
                </g>
              )
            })}

            {/* 烤網 */}
            <g pointerEvents="none" stroke="#a7b0ba" strokeWidth="3" opacity="0.3" strokeLinecap="round">
              {Array.from({ length: 13 }, (_, i) => (
                <line key={i} x1={IN_X + 4} x2={IN_X + IN_W - 4} y1={IN_Y + 10 + i * 16} y2={IN_Y + 10 + i * 16} />
              ))}
            </g>

            {/* 火焰 */}
            {g.coals.map((c, i) => {
              if (c.state !== 'burn') return null
              const h = Math.min(1, (t - c.t0) / cfg.limit)
              const fl = 1 + 0.13 * Math.sin(t * 21 + c.seed) + 0.07 * Math.sin(t * 37 + c.seed * 2)
              const s = (c.r / 22) * (0.5 + 0.55 * h + (c.flared ? 0.55 : 0)) * fl
              const sx = 1 + 0.08 * Math.sin(t * 15 + c.seed)
              return (
                <g key={i} pointerEvents="none" transform={`translate(${c.x} ${c.y + c.r * 0.2}) scale(${(s * sx).toFixed(3)} ${s.toFixed(3)})`}>
                  <path d={FLAME} fill={c.flared ? '#f03e3e' : mix('#ff922b', '#f03e3e', h)} opacity="0.92" />
                  <path d={FLAME_IN} fill="#ffe066" />
                </g>
              )
            })}
          </g>
        </g>

        {/* 粒子：煙、蒸氣、火星 */}
        <g pointerEvents="none">
          {g.parts.map((p, i) => {
            const k = p.life / p.max
            if (p.kind === 'ring')
              return <circle key={i} cx={p.x} cy={p.y} r={p.r} fill="none" stroke="#a5d8ff" strokeWidth={3 * (1 - k)} opacity={1 - k} />
            if (p.kind === 'spark') return <circle key={i} cx={p.x} cy={p.y} r={p.r} fill="#ffd43b" opacity={1 - k} />
            const fill = p.kind === 'smoke' ? '#8d949e' : '#f1f7fb'
            const op = p.kind === 'smoke' ? 0.45 * (1 - k) * Math.min(1, k * 5) : 0.85 * (1 - k)
            return <circle key={i} cx={p.x} cy={p.y} r={p.r} fill={fill} opacity={op} />
          })}
        </g>
      </svg>
      {showBad && <div className="mg-coal-msg mg-coal-msg-bad">火太大了！</div>}
      {showWin && <div className="mg-coal-msg mg-coal-msg-win">沒收！</div>}
    </div>
  )
}
