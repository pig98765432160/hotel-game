import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { playError, playPick, playPunch } from '../../sound'
import { MG_H, MG_W, type MinigameProps } from './types'
import { gag } from '../../gags'

/**
 * 通馬桶：按住滑鼠往下壓，力道條往上漲；在綠色區域放開就是一次好的抽吸。
 * 太早放開或壓過頭（力道條爆表彈回）都算失手。
 */

const NEED = { 1: 3, 2: 4, 3: 5 } as const
const ZONE_W = { 1: 0.24, 2: 0.17, 3: 0.12 } as const
const FILL_SPEED = { 1: 0.85, 2: 1.0, 3: 1.15 } as const // 每秒漲多少（0–1）

// 力道條位置
const GX = 520
const GY = 70
const GH = 250
const GW = 34

type Phase = 'idle' | 'hold' | 'cool' | 'win'

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  life: number
  max: number
  kind: 'bubble' | 'drop'
}

interface Popup {
  text: string
  color: string
  t: number
}

interface State {
  phase: Phase
  gauge: number
  coolT: number
  coolFrom: number
  zone: number // 綠區中心
  good: number
  parts: Particle[]
  popup: Popup | null
  winT: number
  wobble: number
  time: number
  won: boolean
}

const randZone = (w: number) => w / 2 + 0.28 + Math.random() * (1 - w - 0.32)

export default function PlungerGame({ onWin, difficulty }: MinigameProps) {
  const need = NEED[difficulty]
  const zoneW = ZONE_W[difficulty]
  const speed = FILL_SPEED[difficulty]
  const st = useRef<State>({
    phase: 'idle',
    gauge: 0,
    coolT: 0,
    coolFrom: 0,
    zone: randZone(zoneW),
    good: 0,
    parts: [],
    popup: null,
    winT: 0,
    wobble: 0,
    time: 0,
    won: false,
  })
  const [, setTick] = useState(0)
  const winRef = useRef(onWin)
  winRef.current = onWin

  const addParts = (kind: Particle['kind'], n: number) => {
    const s = st.current
    for (let i = 0; i < n; i++) {
      if (kind === 'bubble') {
        s.parts.push({
          x: 270 + Math.random() * 70,
          y: 290 - Math.random() * 10,
          vx: (Math.random() - 0.5) * 20,
          vy: -40 - Math.random() * 50,
          r: 3 + Math.random() * 6,
          life: 0,
          max: 0.7 + Math.random() * 0.5,
          kind,
        })
      } else {
        const left = Math.random() < 0.5
        s.parts.push({
          x: left ? 200 + Math.random() * 30 : 345 + Math.random() * 30,
          y: 232,
          vx: (left ? -1 : 1) * (40 + Math.random() * 90),
          vy: -120 - Math.random() * 120,
          r: 3 + Math.random() * 4,
          life: 0,
          max: 0.9,
          kind,
        })
      }
    }
  }

  const miss = (text: string) => {
    const s = st.current
    playError()
    addParts('drop', 9)
    s.popup = { text: text === '太用力！' ? '太用力！噴到臉了！' : text, color: '#ff8a7a', t: 0 }
    // 太用力：馬桶水噴滿螢幕
    if (text === '太用力！') gag({ kind: 'splash', color: '#8a6a2e' })
    s.coolFrom = s.gauge
    s.coolT = 0
    s.phase = 'cool'
    s.wobble = 1
  }

  const release = () => {
    const s = st.current
    if (s.phase !== 'hold') return
    const g = s.gauge
    if (Math.abs(g - s.zone) <= zoneW / 2) {
      playPunch()
      s.good++
      addParts('bubble', 14)
      s.wobble = 1
      s.coolFrom = g
      s.coolT = 0
      if (s.good >= need) {
        s.phase = 'win'
        s.winT = 0
        s.popup = { text: '通了！', color: '#7dffb0', t: 0 }
      } else {
        s.phase = 'cool'
        s.popup = { text: ['噗嚕！', '咕嚕嚕！', '啵！'][s.good % 3], color: '#7dffb0', t: 0 }
        s.zone = randZone(zoneW)
      }
    } else {
      miss(g < s.zone ? '太輕了' : '太用力！')
    }
  }

  // 主迴圈
  useEffect(() => {
    let raf = 0
    let last = performance.now()
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const s = st.current
      s.time += dt
      if (s.phase === 'hold') {
        s.gauge += speed * dt
        if (s.gauge >= 1) {
          s.gauge = 1
          miss('壓過頭了！')
        }
      } else if (s.phase === 'cool' || s.phase === 'win') {
        s.coolT += dt
        s.gauge = s.coolFrom * Math.max(0, 1 - s.coolT / 0.3)
        if (s.phase === 'cool' && s.coolT > 0.35) s.phase = 'idle'
      }
      if (s.phase === 'win') {
        s.winT += dt
        if (s.winT > 1.5 && !s.won) {
          s.won = true
          winRef.current()
        }
      }
      s.wobble = Math.max(0, s.wobble - dt * 2.5)
      if (s.popup) {
        s.popup.t += dt
        if (s.popup.t > 0.9) s.popup = null
      }
      for (const p of s.parts) {
        p.life += dt
        p.x += p.vx * dt
        p.y += p.vy * dt
        if (p.kind === 'drop') p.vy += 500 * dt
        else p.vx += Math.sin(p.life * 12 + p.r) * 30 * dt
      }
      s.parts = s.parts.filter((p) => p.life < p.max)
      setTick((t) => (t + 1) % 1e6)
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    const up = () => release()
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const onDown = (e: PointerEvent) => {
    if (e.button !== 0) return
    const s = st.current
    if (s.phase !== 'idle') return
    e.preventDefault()
    playPick()
    s.phase = 'hold'
    s.gauge = 0
  }

  const s = st.current
  const g = s.gauge
  const progress = s.good / need
  const winK = s.phase === 'win' ? Math.min(1, s.winT / 1.1) : 0
  // 水位：一開始快滿出來，越通越低，過關時整個流下去
  const waterTop = 238 + progress * 30 + winK * 40
  const clogR = 16 * (1 - progress) + 3 * (1 - progress > 0 ? 1 : 0)
  const wob = Math.sin(s.time * 40) * 3 * s.wobble
  // 馬桶塞
  const push = g * 30
  const squash = 1 - 0.45 * g
  const widen = 1 + 0.25 * g
  const plungerY = 262 + push
  const plungerOut = s.phase === 'win' ? Math.min(1, s.winT / 0.5) : 0
  const zoneTop = GY + GH * (1 - (s.zone + zoneW / 2))
  const zoneH = GH * zoneW
  const inZone = Math.abs(g - s.zone) <= zoneW / 2
  const fillColor = s.phase === 'hold' ? (inZone ? '#5ef09a' : g > s.zone ? '#ff8a6a' : '#ffd166') : '#9fb3c4'
  const solved = s.phase === 'win' && s.winT > 0.9

  return (
    <div
      onPointerDown={onDown}
      onContextMenu={(e) => e.preventDefault()}
      style={{ position: 'absolute', inset: 0, cursor: s.phase === 'hold' ? 'grabbing' : 'grab', touchAction: 'none' }}
    >
      <svg width={MG_W} height={MG_H} viewBox={`0 0 ${MG_W} ${MG_H}`} style={{ display: 'block' }}>
        <defs>
          <clipPath id="mg-plunger-basin">
            <path d="M196 233 L372 233 Q366 286 306 296 Q236 290 196 233 Z" />
          </clipPath>
          <linearGradient id="mg-plunger-water" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#8fdcff" />
            <stop offset="1" stopColor="#3a9fd6" />
          </linearGradient>
          <pattern id="mg-plunger-tile" width="40" height="40" patternUnits="userSpaceOnUse">
            <rect width="40" height="40" fill="#14303f" />
            <path d="M0 0 H40 M0 0 V40" stroke="#1d4256" strokeWidth="2" />
          </pattern>
        </defs>

        {/* 牆和地板 */}
        <rect width={MG_W} height={340} fill="url(#mg-plunger-tile)" />
        <rect y={338} width={MG_W} height={62} fill="#2a3d4c" />
        <rect y={336} width={MG_W} height={5} fill="#3c566a" />

        {/* 水箱 */}
        <rect x={112} y={112} width={78} height={128} rx={12} fill="#eef4f9" stroke="#a8bccb" strokeWidth={3} />
        <rect x={106} y={104} width={90} height={16} rx={6} fill="#ffffff" stroke="#a8bccb" strokeWidth={3} />
        <rect x={168} y={128} width={18} height={7} rx={3} fill="#c4d3de" />

        {/* 馬桶本體 */}
        <path
          d="M176 228 L390 228 Q396 230 392 242 Q378 300 318 314 L306 338 L232 338 L238 306 Q186 282 176 240 Z"
          fill="#f7fbff"
          stroke="#a8bccb"
          strokeWidth={3}
          strokeLinejoin="round"
        />
        {/* 剖面：內部便池 */}
        <path d="M196 233 L372 233 Q366 286 306 296 Q236 290 196 233 Z" fill="#d6e2ea" />
        {/* 排水管與堵塞物 */}
        <path d="M292 292 L292 330 Q292 336 298 336 L330 336" stroke="#9fb3c4" strokeWidth={16} fill="none" strokeLinecap="round" />
        <path d="M292 292 L292 330 Q292 336 298 336 L330 336" stroke="#c9d8e3" strokeWidth={10} fill="none" strokeLinecap="round" />
        {progress < 1 && (
          <g transform={`translate(${292 + wob * 0.4} 316)`}>
            <ellipse rx={clogR * 0.75} ry={clogR} fill="#8a5a3c" />
            <ellipse rx={clogR * 0.35} ry={clogR * 0.45} cx={-clogR * 0.2} cy={-clogR * 0.3} fill="#a87452" />
          </g>
        )}
        {/* 水 */}
        <g clipPath="url(#mg-plunger-basin)">
          <rect x={190} y={waterTop + wob * 0.5} width={190} height={80} fill="url(#mg-plunger-water)" opacity={0.92} />
          <path
            d={`M190 ${waterTop + wob * 0.5} q 15 -4 30 0 t 30 0 t 30 0 t 30 0 t 30 0 t 30 0 t 30 0`}
            fill="none"
            stroke="#d4f3ff"
            strokeWidth={3}
            transform={`translate(${-((s.time * 20) % 60)} 0)`}
          />
          {/* 過關漩渦 */}
          {s.phase === 'win' &&
            [0, 1, 2].map((i) => (
              <ellipse
                key={i}
                cx={292}
                cy={waterTop + 14 + i * 7}
                rx={(46 - i * 14) * (1 - winK * 0.6)}
                ry={(9 - i * 2) * (1 - winK * 0.5)}
                fill="none"
                stroke="#e8faff"
                strokeWidth={3}
                strokeDasharray="18 10"
                strokeDashoffset={-s.winT * (240 + i * 80)}
                opacity={1 - winK * 0.7}
              />
            ))}
        </g>
        {/* 馬桶座 */}
        <rect x={168} y={220} width={230} height={12} rx={6} fill="#ffffff" stroke="#a8bccb" strokeWidth={3} />

        {/* 馬桶塞 */}
        <g transform={`translate(${284 + wob} ${plungerY - plungerOut * 160})`} opacity={1 - plungerOut * 0.8}>
          <rect x={-6} y={-205} width={12} height={185} rx={5} fill="#d79a5b" stroke="#a96d36" strokeWidth={2} />
          <rect x={-9} y={-214} width={18} height={18} rx={8} fill="#b9773c" />
          <g transform={`scale(${widen} ${squash})`}>
            <path d="M-36 0 Q-38 -34 0 -36 Q38 -34 36 0 Z" fill="#ef5b5b" stroke="#b83a3a" strokeWidth={3} strokeLinejoin="round" />
            <path d="M-22 -14 Q-20 -28 -4 -30" stroke="#ff9d9d" strokeWidth={4} fill="none" strokeLinecap="round" />
          </g>
          <rect x={-10} y={-40 * squash - 4} width={20} height={10} rx={3} fill="#b83a3a" />
        </g>

        {/* 粒子 */}
        {s.parts.map((p, i) =>
          p.kind === 'bubble' ? (
            <circle key={i} cx={p.x} cy={p.y} r={p.r} fill="none" stroke="#dff6ff" strokeWidth={2} opacity={1 - p.life / p.max} />
          ) : (
            <circle key={i} cx={p.x} cy={p.y} r={p.r} fill="#7fd3ff" opacity={1 - p.life / p.max} />
          ),
        )}

        {/* 力道條 */}
        <text x={GX + GW / 2} y={GY - 16} textAnchor="middle" fill="#cfe6f5" fontSize={15} fontWeight={700}>
          力道
        </text>
        <rect x={GX - 6} y={GY - 6} width={GW + 12} height={GH + 12} rx={14} fill="#18293a" stroke="#2f4a60" strokeWidth={3} />
        <rect x={GX} y={GY} width={GW} height={GH} rx={9} fill="#0d1a25" />
        <rect x={GX} y={zoneTop} width={GW} height={zoneH} rx={4} fill="#2fbf71" opacity={0.85} />
        <rect x={GX} y={zoneTop} width={GW} height={zoneH} rx={4} fill="none" stroke="#9dffc6" strokeWidth={2} />
        <rect x={GX + 6} y={GY + GH * (1 - g)} width={GW - 12} height={GH * g} rx={5} fill={fillColor} opacity={0.95} />
        <polygon
          points={`${GX - 14},${GY + GH * (1 - g)} ${GX - 4},${GY + GH * (1 - g) - 7} ${GX - 4},${GY + GH * (1 - g) + 7}`}
          fill="#ffffff"
        />
        <text x={GX + GW + 12} y={zoneTop + zoneH / 2 + 5} fill="#7dffb0" fontSize={13} fontWeight={700}>
          放！
        </text>

        {/* 進度 */}
        <text x={40} y={44} fill="#cfe6f5" fontSize={15} fontWeight={700}>
          疏通進度
        </text>
        {Array.from({ length: need }, (_, i) => (
          <g key={i} transform={`translate(${130 + i * 28} 39)`}>
            <circle r={10} fill={i < s.good ? '#4fd88a' : '#1c3040'} stroke={i < s.good ? '#a6ffcb' : '#35546c'} strokeWidth={2} />
            {i < s.good && <path d="M-5 0 L-1 4 L5 -4" stroke="#0b2a18" strokeWidth={2.5} fill="none" strokeLinecap="round" />}
          </g>
        ))}

        {/* 提示 */}
        {s.phase === 'idle' && s.good === 0 && (
          <text x={290} y={380} textAnchor="middle" fill="#8fb1c8" fontSize={14}>
            按住滑鼠往下壓，力道到綠色區就放開
          </text>
        )}

        {/* 彈出文字 */}
        {s.popup && (
          <text
            x={300}
            y={170 - s.popup.t * 30}
            textAnchor="middle"
            fill={s.popup.color}
            fontSize={30}
            fontWeight={900}
            stroke="#0b141c"
            strokeWidth={5}
            paintOrder="stroke"
            opacity={Math.min(1, (0.9 - s.popup.t) * 4)}
          >
            {s.popup.text}
          </text>
        )}
      </svg>
      {solved && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'grid',
            placeItems: 'center',
            background: 'rgba(30, 160, 100, 0.18)',
            pointerEvents: 'none',
          }}
        >
          <div
            style={{
              padding: '10px 26px',
              borderRadius: 14,
              background: '#1f8f5a',
              color: '#eafff2',
              fontSize: 26,
              fontWeight: 900,
              boxShadow: '0 6px 24px rgba(0,0,0,0.4)',
            }}
          >
            馬桶通了！
          </div>
        </div>
      )}
    </div>
  )
}
