import { useEffect, useMemo, useRef, useState } from 'react'
import { playPick } from '../../sound'
import { MG_H, MG_W, type MinigameProps } from './types'
import './PipeGame.css'

/** 方向位元：北 1、東 2、南 4、西 8 */
const N = 1
const E = 2
const S = 4
const W = 8
const DIRS = [
  { bit: N, dx: 0, dy: -1, opp: S },
  { bit: E, dx: 1, dy: 0, opp: W },
  { bit: S, dx: 0, dy: 1, opp: N },
  { bit: W, dx: -1, dy: 0, opp: E },
]

type Kind = 'straight' | 'corner' | 'tee'
const BASE: Record<Kind, number> = { straight: N | S, corner: N | E, tee: N | E | S }

/** 順時針轉 r 次 */
function rotMask(m: number, r: number) {
  let out = m
  for (let i = 0; i < ((r % 4) + 4) % 4; i++) out = ((out << 1) | (out >> 3)) & 15
  return out
}

interface Tile {
  kind: Kind
  /** 累計轉了幾次（不取餘數，讓動畫永遠順時針） */
  rot: number
}

interface Puzzle {
  cols: number
  rows: number
  inRow: number
  outRow: number
  tiles: Tile[]
}

const SIZES: Record<1 | 2 | 3, [number, number]> = { 1: [4, 3], 2: [5, 4], 3: [6, 4] }
const randInt = (n: number) => Math.floor(Math.random() * n)
function shuffle<T>(a: T[]) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = randInt(i + 1)
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** 從左邊某格隨機走到最右一欄（不重複經過） */
function randomPath(cols: number, rows: number, maxLen: number): [number, number][] | null {
  const start: [number, number] = [0, randInt(rows)]
  const seen = new Set<number>([start[1] * cols])
  const path: [number, number][] = [start]
  const dfs = (): boolean => {
    const [x, y] = path[path.length - 1]
    if (x === cols - 1) return path.length >= Math.min(maxLen, cols + 1) || rows === 1
    if (path.length >= maxLen) return false
    // 稍微偏向往右走，路不會太長
    const order = shuffle(DIRS.slice())
    if (Math.random() < 0.45) order.sort((a, b) => b.dx - a.dx)
    for (const d of order) {
      const nx = x + d.dx
      const ny = y + d.dy
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue
      const k = ny * cols + nx
      if (seen.has(k)) continue
      seen.add(k)
      path.push([nx, ny])
      if (dfs()) return true
      path.pop()
      seen.delete(k)
    }
    return false
  }
  return dfs() ? path : null
}

function makePuzzle(difficulty: 1 | 2 | 3): Puzzle {
  const [cols, rows] = SIZES[difficulty]
  const maxLen = cols + rows + difficulty
  let path: [number, number][] | null = null
  for (let i = 0; i < 50 && !path; i++) path = randomPath(cols, rows, maxLen)
  if (!path) path = Array.from({ length: cols }, (_, x) => [x, 0] as [number, number])

  const tiles: Tile[] = []
  const decoyKinds: Kind[] = difficulty === 1 ? ['straight', 'corner', 'corner'] : ['straight', 'corner', 'tee']
  for (let i = 0; i < cols * rows; i++) tiles.push({ kind: decoyKinds[randInt(decoyKinds.length)], rot: 0 })

  path.forEach(([x, y], i) => {
    const dirTo = (p: [number, number]) => DIRS.find((d) => d.dx === p[0] - x && d.dy === p[1] - y)!.bit
    const a = i === 0 ? W : dirTo(path![i - 1])
    const b = i === path!.length - 1 ? E : dirTo(path![i + 1])
    let kind: Kind = (a | b) === (N | S) || (a | b) === (E | W) ? 'straight' : 'corner'
    if (difficulty >= 2 && Math.random() < 0.2) kind = 'tee'
    tiles[y * cols + x] = { kind, rot: 0 }
  })

  const p: Puzzle = { cols, rows, inRow: path[0][1], outRow: path[path.length - 1][1], tiles }
  // 隨機轉，但不要一開始就接好
  for (let tries = 0; tries < 30; tries++) {
    for (const t of tiles) t.rot = randInt(4)
    if (!flow(p).done) break
  }
  return p
}

/** 從入水口灌水，回傳有水的格子 */
function flow(p: Puzzle) {
  const { cols, rows, tiles } = p
  const wet = new Set<number>()
  const mask = (i: number) => rotMask(BASE[tiles[i].kind], tiles[i].rot)
  const start = p.inRow * cols
  if (mask(start) & W) {
    wet.add(start)
    const q = [start]
    while (q.length) {
      const i = q.shift()!
      const x = i % cols
      const y = Math.floor(i / cols)
      const m = mask(i)
      for (const d of DIRS) {
        if (!(m & d.bit)) continue
        const nx = x + d.dx
        const ny = y + d.dy
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue
        const j = ny * cols + nx
        if (wet.has(j) || !(mask(j) & d.opp)) continue
        wet.add(j)
        q.push(j)
      }
    }
  }
  const end = p.outRow * cols + cols - 1
  return { wet, done: wet.has(end) && !!(mask(end) & E) }
}

const PIPE = '#6d7f8d'
const PIPE_EDGE = '#3a4955'
const WATER = '#3fb4ff'
const WATER_EDGE = '#1f6fb0'

function PipeShape({ kind, size, wet }: { kind: Kind; size: number; wet: boolean }) {
  const c = size / 2
  const m = BASE[kind]
  const ends: [number, number][] = []
  if (m & N) ends.push([c, 0])
  if (m & E) ends.push([size, c])
  if (m & S) ends.push([c, size])
  if (m & W) ends.push([0, c])
  const d =
    kind === 'corner'
      ? `M ${c} 0 Q ${c} ${c} ${size} ${c}`
      : ends.map(([x, y]) => `M ${c} ${c} L ${x} ${y}`).join(' ')
  const w = size * 0.26
  return (
    <g>
      <path d={d} stroke={wet ? WATER_EDGE : PIPE_EDGE} strokeWidth={w + 6} fill="none" strokeLinecap="butt" className="mg-pipe-water" />
      <path d={d} stroke={wet ? WATER : PIPE} strokeWidth={w} fill="none" strokeLinecap="butt" className="mg-pipe-water" />
      {kind !== 'corner' && <circle cx={c} cy={c} r={w * 0.62} fill={wet ? WATER : PIPE} className="mg-pipe-water" />}
      {/* 接頭的小環 */}
      {ends.map(([x, y], i) => {
        const horiz = y === c
        return (
          <rect
            key={i}
            x={horiz ? (x === 0 ? 0 : size - 6) : c - w / 2 - 4}
            y={horiz ? c - w / 2 - 4 : y === 0 ? 0 : size - 6}
            width={horiz ? 6 : w + 8}
            height={horiz ? w + 8 : 6}
            rx={2}
            fill={wet ? WATER_EDGE : '#4b5b68'}
            className="mg-pipe-water"
          />
        )
      })}
      {wet && kind !== 'corner' && <circle cx={c - w * 0.15} cy={c - w * 0.15} r={w * 0.18} fill="#bfe8ff" opacity={0.8} />}
    </g>
  )
}

export default function PipeGame({ onWin, difficulty }: MinigameProps) {
  const [puzzle, setPuzzle] = useState<Puzzle>(() => makePuzzle(difficulty))
  const [solved, setSolved] = useState(false)
  const [moves, setMoves] = useState(0)
  const won = useRef(false)
  const winRef = useRef(onWin)
  winRef.current = onWin
  const { wet, done } = useMemo(() => flow(puzzle), [puzzle])

  useEffect(() => {
    if (!done || won.current) return
    won.current = true
    setSolved(true)
    const t = setTimeout(() => winRef.current(), 700)
    return () => {
      clearTimeout(t)
      won.current = false
    }
  }, [done])

  const { cols, rows } = puzzle
  const size = Math.min(80, Math.floor(310 / rows), Math.floor(450 / cols))
  const gw = cols * size
  const gh = rows * size
  const ox = Math.round((MG_W - gw) / 2)
  const oy = Math.round((MG_H - gh) / 2) + 6
  const inY = oy + puzzle.inRow * size + size / 2
  const outY = oy + puzzle.outRow * size + size / 2
  const pw = size * 0.26

  const rotate = (i: number) => {
    if (won.current) return
    playPick()
    setMoves((m) => m + 1)
    setPuzzle((p) => ({ ...p, tiles: p.tiles.map((t, j) => (j === i ? { ...t, rot: t.rot + 1 } : t)) }))
  }

  return (
    <div className={`mg-pipe-root${solved ? ' mg-pipe-solved' : ''}`}>
      <svg className="mg-pipe-svg" viewBox={`0 0 ${MG_W} ${MG_H}`}>
        {/* 背景磁磚牆 */}
        <defs>
          <pattern id="mg-pipe-wall" width="32" height="32" patternUnits="userSpaceOnUse">
            <rect width="32" height="32" fill="#0e1a24" />
            <path d="M 32 0 L 0 0 0 32" fill="none" stroke="#132331" strokeWidth="2" />
          </pattern>
        </defs>
        <rect width={MG_W} height={MG_H} fill="url(#mg-pipe-wall)" />

        {/* 盤面底板 */}
        <rect x={ox - 10} y={oy - 10} width={gw + 20} height={gh + 20} rx={14} fill="#0a121a" stroke="#243746" strokeWidth={2} />

        {/* 水龍頭（入水口） */}
        <g>
          <rect x={ox - 54} y={inY - pw / 2 - 3} width={50} height={pw + 6} fill={WATER_EDGE} />
          <rect x={ox - 54} y={inY - pw / 2} width={50} height={pw} fill={WATER} />
          <rect x={ox - 78} y={inY - 30} width={30} height={60} rx={8} fill="#c9d6e0" stroke="#8a9aa7" strokeWidth={2} />
          <rect x={ox - 88} y={inY - 40} width={50} height={12} rx={6} fill="#e85d75" />
          <rect x={ox - 66} y={inY - 48} width={6} height={10} rx={2} fill="#8a9aa7" />
          <rect x={ox - 70} y={inY + 30} width={14} height={10} rx={3} fill="#8a9aa7" />
          <path className="mg-pipe-drop" d={`M ${ox - 63} ${inY + 42} q -5 8 0 11 q 5 -3 0 -11 z`} fill={WATER} />
          <text x={ox - 63} y={inY - 54} textAnchor="middle" fontSize={13} fill="#9fc7e6" fontWeight={700}>
            進水
          </text>
        </g>

        {/* 排水口 */}
        <g>
          <rect x={ox + gw + 4} y={outY - pw / 2 - 3} width={46} height={pw + 6} fill={done ? WATER_EDGE : PIPE_EDGE} />
          <rect x={ox + gw + 4} y={outY - pw / 2} width={46} height={pw} fill={done ? WATER : PIPE} />
          <circle cx={ox + gw + 66} cy={outY} r={24} fill="#22313d" stroke="#8a9aa7" strokeWidth={3} />
          {done && <circle className="mg-pipe-drain-glow" cx={ox + gw + 66} cy={outY} r={20} fill={WATER} />}
          {[-10, 0, 10].map((d) => (
            <line key={d} x1={ox + gw + 66 + d} y1={outY - 15} x2={ox + gw + 66 + d} y2={outY + 15} stroke="#8a9aa7" strokeWidth={3} strokeLinecap="round" />
          ))}
          <text x={ox + gw + 66} y={outY - 32} textAnchor="middle" fontSize={13} fill="#9fc7e6" fontWeight={700}>
            排水
          </text>
        </g>

        {/* 水管格子 */}
        {puzzle.tiles.map((t, i) => {
          const x = ox + (i % cols) * size
          const y = oy + Math.floor(i / cols) * size
          const isWet = wet.has(i)
          return (
            <g key={i} className="mg-pipe-tile" onPointerDown={() => rotate(i)}>
              <rect className="mg-pipe-bg" x={x + 2} y={y + 2} width={size - 4} height={size - 4} rx={10} fill={isWet ? '#14303f' : '#172734'} />
              <g transform={`translate(${x} ${y})`}>
                <g className="mg-pipe-rot" style={{ transform: `rotate(${t.rot * 90}deg)` }}>
                  <rect width={size} height={size} fill="transparent" />
                  <PipeShape kind={t.kind} size={size} wet={isWet} />
                </g>
              </g>
            </g>
          )
        })}

        {/* 狀態列 */}
        <text x={MG_W / 2} y={MG_H - 12} textAnchor="middle" fontSize={13} fill="#6f8aa0">
          轉了 {moves} 次・藍色是有水的水管
        </text>

        {solved && (
          <g className="mg-pipe-flash" style={{ transformOrigin: `${MG_W / 2}px 34px`, transformBox: 'view-box' }}>
            <rect x={MG_W / 2 - 90} y={14} width={180} height={40} rx={20} fill="#2fbf71" />
            <text x={MG_W / 2} y={40} textAnchor="middle" fontSize={20} fontWeight={800} fill="#fff">
              水通了！
            </text>
          </g>
        )}
      </svg>
    </div>
  )
}
