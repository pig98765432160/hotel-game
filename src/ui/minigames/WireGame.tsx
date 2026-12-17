import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import { playError, playPick } from '../../sound'
import { MG_H, MG_W, type MinigameProps } from './types'
import './WireGame.css'

/** 顏色＋符號＋字，色弱也分得出來 */
const WIRES = [
  { color: '#ff5d5d', dark: '#a8302f', sym: '▲', name: '紅' },
  { color: '#ffd23f', dark: '#a8861a', sym: '●', name: '黃' },
  { color: '#3fa9ff', dark: '#1f63a3', sym: '■', name: '藍' },
  { color: '#4fd37a', dark: '#23854a', sym: '★', name: '綠' },
  { color: '#c084ff', dark: '#6f3fb0', sym: '◆', name: '紫' },
]

const COUNT: Record<1 | 2 | 3, number> = { 1: 3, 2: 4, 3: 5 }
const LEFT_X = 92
const RIGHT_X = 420
const BULB_X = 545
const SNAP = 34

function shuffle<T>(a: T[]) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

function makePuzzle(n: number) {
  const colors = shuffle(WIRES.map((_, i) => i)).slice(0, n)
  let right = shuffle(colors.slice())
  // 右邊順序至少要跟左邊不一樣
  for (let i = 0; i < 10 && n > 1 && right.every((c, k) => c === colors[k]); i++) right = shuffle(colors.slice())
  return { left: colors, right }
}

const rowY = (i: number, n: number) => {
  const top = 70
  const bottom = MG_H - 50
  return n === 1 ? (top + bottom) / 2 : top + ((bottom - top) * i) / (n - 1)
}

const wirePath = (x1: number, y1: number, x2: number, y2: number) => {
  const dx = Math.max(60, Math.abs(x2 - x1) * 0.45)
  return `M ${x1} ${y1} C ${x1 + dx} ${y1 + 18}, ${x2 - dx} ${y2 + 18}, ${x2} ${y2}`
}

export default function WireGame({ onWin, difficulty }: MinigameProps) {
  const n = COUNT[difficulty]
  const [puzzle] = useState(() => makePuzzle(n))
  /** 左邊第 i 條接到右邊第幾個接頭 */
  const [links, setLinks] = useState<(number | null)[]>(() => Array(n).fill(null))
  const [drag, setDrag] = useState<{ from: number; x: number; y: number } | null>(null)
  const [bad, setBad] = useState<{ term: number; from: number; key: number } | null>(null)
  const [solved, setSolved] = useState(false)
  const svgRef = useRef<SVGSVGElement>(null)
  const dragRef = useRef<{ from: number; x: number; y: number } | null>(null)
  const won = useRef(false)
  const winRef = useRef(onWin)
  winRef.current = onWin

  const done = links.every((l) => l !== null)

  useEffect(() => {
    if (!done || won.current) return
    won.current = true
    setSolved(true)
    const t = setTimeout(() => winRef.current(), 800)
    return () => {
      clearTimeout(t)
      won.current = false
    }
  }, [done])

  const toLocal = (e: { clientX: number; clientY: number }) => {
    const r = svgRef.current!.getBoundingClientRect()
    return { x: ((e.clientX - r.left) / r.width) * MG_W, y: ((e.clientY - r.top) / r.height) * MG_H }
  }

  const nearTerm = (x: number, y: number) => {
    let best = -1
    let bestD = SNAP
    puzzle.right.forEach((_, j) => {
      const d = Math.hypot(x - (RIGHT_X - 18), y - rowY(j, n))
      if (d < bestD) {
        bestD = d
        best = j
      }
    })
    return best
  }

  // 拖曳中：滑鼠移動、放開
  const dragging = drag !== null
  useEffect(() => {
    if (!dragging) return
    const move = (e: PointerEvent) => {
      const p = toLocal(e)
      const d = dragRef.current
      if (!d) return
      dragRef.current = { ...d, ...p }
      setDrag(dragRef.current)
    }
    const up = (e: PointerEvent) => {
      const d = dragRef.current
      dragRef.current = null
      setDrag(null)
      if (!d) return
      const p = toLocal(e)
      const j = nearTerm(p.x, p.y)
      if (j < 0 || links.includes(j)) return
      if (puzzle.right[j] === puzzle.left[d.from]) {
        playPick()
        setLinks((ls) => ls.map((l, k) => (k === d.from ? j : l)))
      } else {
        playError()
        setBad({ term: j, from: d.from, key: Date.now() })
      }
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dragging, links])

  useEffect(() => {
    if (!bad) return
    const t = setTimeout(() => setBad(null), 450)
    return () => clearTimeout(t)
  }, [bad])

  const startDrag = (i: number, e: RPointerEvent) => {
    if (won.current || links[i] !== null) return
    e.preventDefault()
    const p = toLocal(e)
    dragRef.current = { from: i, ...p }
    setDrag(dragRef.current)
  }

  const hot = drag ? nearTerm(drag.x, drag.y) : -1
  const connected = links.filter((l) => l !== null).length

  return (
    <div className={`mg-wire-root${drag ? ' mg-wire-dragging' : ''}`}>
      <svg ref={svgRef} className="mg-wire-svg" viewBox={`0 0 ${MG_W} ${MG_H}`}>
        <defs>
          <radialGradient id="mg-wire-glow">
            <stop offset="0%" stopColor="#fff3b0" stopOpacity={0.9} />
            <stop offset="100%" stopColor="#ffd23f" stopOpacity={0} />
          </radialGradient>
        </defs>

        {/* 左右兩塊面板 */}
        <rect x={20} y={30} width={118} height={MG_H - 50} rx={14} fill="#13212c" stroke="#243746" strokeWidth={2} />
        <rect x={RIGHT_X - 56} y={30} width={100} height={MG_H - 50} rx={14} fill="#13212c" stroke="#243746" strokeWidth={2} />
        <text x={79} y={22} textAnchor="middle" fontSize={13} fill="#8fb0c8" fontWeight={700}>
          電線
        </text>
        <text x={RIGHT_X - 6} y={22} textAnchor="middle" fontSize={13} fill="#8fb0c8" fontWeight={700}>
          接頭
        </text>

        {/* 右邊到燈泡的線 */}
        {puzzle.right.map((_, j) => (
          <path
            key={j}
            d={`M ${RIGHT_X + 10} ${rowY(j, n)} C ${RIGHT_X + 60} ${rowY(j, n)}, ${BULB_X - 50} ${MG_H / 2 + 60}, ${BULB_X - 8} ${MG_H / 2 + 62}`}
            stroke={links.includes(j) ? '#ffe680' : '#2c3d4a'}
            strokeWidth={4}
            fill="none"
            style={{ transition: 'stroke 0.3s' }}
          />
        ))}

        {/* 已接好的電線 */}
        {links.map((j, i) => {
          if (j === null) return null
          const w = WIRES[puzzle.left[i]]
          const d = wirePath(LEFT_X + 22, rowY(i, n), RIGHT_X - 18, rowY(j, n))
          return (
            <g key={i}>
              <path d={d} stroke={w.dark} strokeWidth={12} fill="none" strokeLinecap="round" />
              <path d={d} stroke={w.color} strokeWidth={7} fill="none" strokeLinecap="round" />
            </g>
          )
        })}

        {/* 拖曳中的電線 */}
        {drag && (
          <g pointerEvents="none">
            <path
              d={wirePath(LEFT_X + 22, rowY(drag.from, n), drag.x, drag.y)}
              stroke={WIRES[puzzle.left[drag.from]].dark}
              strokeWidth={12}
              fill="none"
              strokeLinecap="round"
            />
            <path
              d={wirePath(LEFT_X + 22, rowY(drag.from, n), drag.x, drag.y)}
              stroke={WIRES[puzzle.left[drag.from]].color}
              strokeWidth={7}
              fill="none"
              strokeLinecap="round"
            />
            <circle cx={drag.x} cy={drag.y} r={9} fill="#d8e2ea" stroke={WIRES[puzzle.left[drag.from]].dark} strokeWidth={3} />
          </g>
        )}

        {/* 錯誤的紅閃 */}
        {bad && (
          <g key={bad.key} className="mg-wire-bad">
            <path
              d={wirePath(LEFT_X + 22, rowY(bad.from, n), RIGHT_X - 18, rowY(bad.term, n))}
              stroke="#ff3b3b"
              strokeWidth={6}
              strokeDasharray="10 8"
              fill="none"
              strokeLinecap="round"
            />
            <circle cx={RIGHT_X - 6} cy={rowY(bad.term, n)} r={30} fill="#ff3b3b" opacity={0.45} />
          </g>
        )}

        {/* 右邊接頭 */}
        {puzzle.right.map((c, j) => {
          const w = WIRES[c]
          const y = rowY(j, n)
          const taken = links.includes(j)
          return (
            <g key={j} className={bad?.term === j ? 'mg-wire-shake' : undefined}>
              {hot === j && !taken && <circle className="mg-wire-term-hot" cx={RIGHT_X - 18} cy={y} r={20} fill={w.color} />}
              <rect x={RIGHT_X - 30} y={y - 22} width={60} height={44} rx={10} fill="#22323f" stroke={w.color} strokeWidth={3} />
              <circle cx={RIGHT_X - 18} cy={y} r={9} fill={taken ? w.color : '#0b141c'} stroke={w.dark} strokeWidth={3} />
              <text x={RIGHT_X + 12} y={y + 6} textAnchor="middle" fontSize={16} fill={w.color} fontWeight={800}>
                {w.sym}
              </text>
              <text x={RIGHT_X + 12} y={y - 26} textAnchor="middle" fontSize={11} fill="#8fb0c8">
                {w.name}
              </text>
            </g>
          )
        })}

        {/* 左邊電線頭 */}
        {puzzle.left.map((c, i) => {
          const w = WIRES[c]
          const y = rowY(i, n)
          const isDone = links[i] !== null
          return (
            <g key={i} className={`mg-wire-plug${isDone ? ' mg-wire-done' : ''}`} onPointerDown={(e) => startDrag(i, e)}>
              <rect x={14} y={y - 30} width={130} height={60} fill="transparent" />
              <rect x={20} y={y - 6} width={LEFT_X - 20} height={12} fill={w.dark} />
              <rect x={20} y={y - 3.5} width={LEFT_X - 20} height={7} fill={w.color} />
              <rect className="mg-wire-plug-body" x={LEFT_X - 22} y={y - 20} width={44} height={40} rx={10} fill={w.color} stroke={w.dark} strokeWidth={3} />
              <text x={LEFT_X} y={y + 6} textAnchor="middle" fontSize={17} fill="#1a2630" fontWeight={800}>
                {w.sym}
              </text>
              <text x={44} y={y - 12} textAnchor="middle" fontSize={11} fill="#8fb0c8">
                {w.name}
              </text>
              {!isDone && <circle cx={LEFT_X + 24} cy={y} r={6} fill="#d8e2ea" stroke={w.dark} strokeWidth={2} />}
            </g>
          )
        })}

        {/* 燈泡 */}
        <g className={solved ? 'mg-wire-lit' : undefined}>
          <circle className="mg-wire-rays" cx={BULB_X} cy={MG_H / 2 - 20} r={80} fill="url(#mg-wire-glow)" />
          <g className="mg-wire-rays" stroke="#ffe680" strokeWidth={4} strokeLinecap="round">
            {[0, 1, 2, 3, 4, 5, 6, 7].map((k) => {
              const a = (k / 8) * Math.PI * 2
              const cx = BULB_X
              const cy = MG_H / 2 - 20
              return <line key={k} x1={cx + Math.cos(a) * 52} y1={cy + Math.sin(a) * 52} x2={cx + Math.cos(a) * 66} y2={cy + Math.sin(a) * 66} />
            })}
          </g>
          <path
            className="mg-wire-glass"
            d={`M ${BULB_X - 18} ${MG_H / 2 + 22} C ${BULB_X - 20} ${MG_H / 2 + 6}, ${BULB_X - 38} ${MG_H / 2 - 4}, ${BULB_X - 38} ${MG_H / 2 - 24}
               A 38 38 0 1 1 ${BULB_X + 38} ${MG_H / 2 - 24}
               C ${BULB_X + 38} ${MG_H / 2 - 4}, ${BULB_X + 20} ${MG_H / 2 + 6}, ${BULB_X + 18} ${MG_H / 2 + 22} Z`}
            fill={solved ? '#ffe680' : '#2a3a46'}
            stroke={solved ? '#ffb000' : '#4b5f6e'}
            strokeWidth={3}
          />
          <path
            d={`M ${BULB_X - 10} ${MG_H / 2 + 18} L ${BULB_X - 10} ${MG_H / 2 - 18} L ${BULB_X} ${MG_H / 2 - 8} L ${BULB_X + 10} ${MG_H / 2 - 18} L ${BULB_X + 10} ${MG_H / 2 + 18}`}
            stroke={solved ? '#ff8a00' : '#5d7180'}
            strokeWidth={3}
            fill="none"
            strokeLinejoin="round"
          />
          <rect x={BULB_X - 19} y={MG_H / 2 + 22} width={38} height={10} rx={3} fill="#9aa9b5" />
          <rect x={BULB_X - 17} y={MG_H / 2 + 34} width={34} height={10} rx={3} fill="#7f8f9b" />
          <rect x={BULB_X - 11} y={MG_H / 2 + 46} width={22} height={10} rx={5} fill="#5d6c77" />
        </g>
        <text x={BULB_X} y={MG_H / 2 + 92} textAnchor="middle" fontSize={15} fill={solved ? '#ffe680' : '#8fb0c8'} fontWeight={700}>
          {solved ? '燈亮了！' : `${connected} / ${n} 條`}
        </text>
      </svg>
    </div>
  )
}
