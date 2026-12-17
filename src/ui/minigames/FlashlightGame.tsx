import { useEffect, useRef } from 'react'
import { playError, playPick } from '../../sound'
import { MG_H, MG_W, type MinigameProps } from './types'

/** 找遙控器：用手電筒照床底，點到遙控器就過關 */

type Kind = 'remote' | 'sock' | 'dust' | 'coin' | 'slipper' | 'charger' | 'candy' | 'tissue' | 'book' | 'calc'
type Decoy = Exclude<Kind, 'remote'>

interface Item {
  kind: Kind
  x: number
  y: number
  rot: number
  /** 碰撞／點擊半徑（已含縮放） */
  r: number
  color: string
  color2: string
  /** 形狀用的亂數（灰塵球、衛生紙） */
  pts: number[]
}

interface Label {
  x: number
  y: number
  text: string
  t0: number
}

const S = 1.15 // 物件縮放
const FONT = '"Noto Sans TC", "Microsoft JhengHei", "PingFang TC", sans-serif'

const HIT_R: Record<Kind, number> = {
  remote: 42,
  sock: 21,
  dust: 18,
  coin: 12,
  slipper: 24,
  charger: 20,
  candy: 16,
  tissue: 15,
  book: 26,
  calc: 28,
}

const LABELS: Record<Decoy, string[]> = {
  sock: ['是襪子……', '一隻襪子，另一隻呢？', '襪子，還有點味道'],
  dust: ['灰塵精靈對你眨眼', '一團灰塵球', '哈啾！是灰塵'],
  coin: ['一塊錢！但不是遙控器', '撿到錢了（不是重點）'],
  slipper: ['是拖鞋……', '拖鞋一隻，左腳的'],
  charger: ['充電器，誰忘的', '充電線纏成一團'],
  candy: ['糖果紙……誰偷吃', '空的糖果紙'],
  tissue: ['用過的衛生紙……噁', '衛生紙團，別碰'],
  book: ['一本被遺忘的小說', '是書，不是遙控器'],
  calc: ['是計算機！差一點', '計算機……按了也不會轉台'],
}

const SOCK_COLORS = [
  ['#ff8fab', '#ffffff'],
  ['#7ec8ff', '#1f5d8c'],
  ['#ffd166', '#e07a2f'],
  ['#b4e07a', '#ffffff'],
]
const CANDY_COLORS = [
  ['#ff6b8b', '#ffe066'],
  ['#5ad1c9', '#ffffff'],
  ['#a78bfa', '#ffd6f0'],
  ['#ffa94d', '#fff3bf'],
]
const SLIPPER_COLORS = [
  ['#f7a8c4', '#fde2ec'],
  ['#8fd3ff', '#e3f4ff'],
  ['#f6d36b', '#fff4cc'],
]
const BOOK_COLORS = [
  ['#e05a5a', '#ffd166'],
  ['#4f8fd9', '#ffffff'],
  ['#5bbf87', '#fff3bf'],
]

const rand = (a: number, b: number) => a + Math.random() * (b - a)
const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)]

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + w - r, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + r)
  ctx.lineTo(x + w, y + h - r)
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  ctx.lineTo(x + r, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - r)
  ctx.lineTo(x, y + r)
  ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
}

function makeItem(kind: Kind, x: number, y: number): Item {
  let color = '#ccc'
  let color2 = '#fff'
  const pts: number[] = []
  if (kind === 'sock') [color, color2] = pick(SOCK_COLORS)
  else if (kind === 'candy') [color, color2] = pick(CANDY_COLORS)
  else if (kind === 'slipper') [color, color2] = pick(SLIPPER_COLORS)
  else if (kind === 'book') [color, color2] = pick(BOOK_COLORS)
  if (kind === 'dust') {
    for (let i = 0; i < 8; i++) pts.push(rand(-9, 9), rand(-6, 6), rand(5, 9))
  } else if (kind === 'tissue') {
    for (let i = 0; i < 10; i++) pts.push(rand(9, 14))
  }
  const rot = kind === 'dust' || kind === 'coin' ? rand(-0.3, 0.3) : rand(-Math.PI, Math.PI)
  return { kind, x, y, rot, r: HIT_R[kind], color, color2, pts }
}

function drawItem(ctx: CanvasRenderingContext2D, it: Item) {
  ctx.save()
  ctx.translate(it.x, it.y)
  ctx.rotate(it.rot)
  ctx.scale(S, S)
  // 小陰影
  ctx.fillStyle = 'rgba(0,0,0,0.28)'
  ctx.beginPath()
  ctx.ellipse(3, 4, it.r / S, it.r / S * 0.8, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  switch (it.kind) {
    case 'remote': {
      rr(ctx, -13, -36, 26, 72, 8)
      ctx.fillStyle = '#2b3038'
      ctx.fill()
      ctx.strokeStyle = '#59616e'
      ctx.lineWidth = 2
      ctx.stroke()
      ctx.fillStyle = '#ff5a5a'
      ctx.beginPath()
      ctx.arc(0, -27, 4, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#5b6370'
      ctx.beginPath()
      ctx.arc(0, -12, 7, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#9aa4b2'
      ctx.beginPath()
      ctx.arc(0, -12, 2.8, 0, Math.PI * 2)
      ctx.fill()
      const cols = ['#ff6b6b', '#51cf66', '#ffd43b', '#4dabf7']
      cols.forEach((c, i) => {
        ctx.fillStyle = c
        ctx.beginPath()
        ctx.arc(-7.5 + i * 5, 0, 1.8, 0, Math.PI * 2)
        ctx.fill()
      })
      ctx.fillStyle = '#a9b3c1'
      for (let r = 0; r < 4; r++)
        for (let c = 0; c < 3; c++) rr(ctx, -9 + c * 7, 6 + r * 6.5, 4.5, 3.6, 1.2), ctx.fill()
      break
    }
    case 'sock': {
      ctx.strokeStyle = it.color
      ctx.lineWidth = 13
      ctx.beginPath()
      ctx.moveTo(-4, -16)
      ctx.lineTo(-4, 5)
      ctx.quadraticCurveTo(-4, 13, 7, 13)
      ctx.lineTo(12, 13)
      ctx.stroke()
      ctx.strokeStyle = it.color2
      ctx.beginPath()
      ctx.moveTo(-4, -18)
      ctx.lineTo(-4, -14)
      ctx.stroke()
      ctx.fillStyle = it.color2
      ctx.fillRect(-10.5, -5, 13, 3)
      ctx.fillRect(-10.5, 1, 13, 2)
      break
    }
    case 'dust': {
      ctx.fillStyle = '#8e8a86'
      for (let i = 0; i < it.pts.length; i += 3) {
        ctx.beginPath()
        ctx.arc(it.pts[i], it.pts[i + 1], it.pts[i + 2], 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.strokeStyle = '#a7a29d'
      ctx.lineWidth = 1.2
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2
        ctx.beginPath()
        ctx.moveTo(Math.cos(a) * 9, Math.sin(a) * 7)
        ctx.lineTo(Math.cos(a + 0.2) * 15, Math.sin(a + 0.2) * 12)
        ctx.stroke()
      }
      for (const ex of [-4, 4]) {
        ctx.fillStyle = '#fff'
        ctx.beginPath()
        ctx.arc(ex, -1, 2.6, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = '#222'
        ctx.beginPath()
        ctx.arc(ex + 0.6, -0.6, 1.3, 0, Math.PI * 2)
        ctx.fill()
      }
      break
    }
    case 'coin': {
      ctx.fillStyle = '#f0c24f'
      ctx.beginPath()
      ctx.arc(0, 0, 9, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = '#b8862a'
      ctx.lineWidth = 2
      ctx.stroke()
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.arc(0, 0, 6, 0, Math.PI * 2)
      ctx.stroke()
      ctx.fillStyle = '#b8862a'
      ctx.font = `bold 8px ${FONT}`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('1', 0, 0.5)
      break
    }
    case 'slipper': {
      ctx.fillStyle = it.color
      ctx.beginPath()
      ctx.ellipse(0, 0, 12, 22, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = it.color2
      ctx.beginPath()
      ctx.ellipse(0, 1, 9, 18, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = it.color
      rr(ctx, -13, -13, 26, 11, 5)
      ctx.fill()
      ctx.fillStyle = '#ffffff'
      ctx.beginPath()
      ctx.arc(0, -8, 4, 0, Math.PI * 2)
      ctx.fill()
      break
    }
    case 'charger': {
      ctx.strokeStyle = '#e9e9e9'
      ctx.lineWidth = 2.6
      ctx.beginPath()
      ctx.moveTo(0, 9)
      ctx.bezierCurveTo(4, 26, -22, 24, -16, 10)
      ctx.bezierCurveTo(-11, -2, 10, 22, 16, 6)
      ctx.stroke()
      ctx.fillStyle = '#c9c9c9'
      ctx.fillRect(-4.5, -15, 2.5, 6)
      ctx.fillRect(2, -15, 2.5, 6)
      rr(ctx, -7, -10, 14, 19, 3)
      ctx.fillStyle = '#f4f4f4'
      ctx.fill()
      ctx.strokeStyle = '#b5b5b5'
      ctx.lineWidth = 1.2
      ctx.stroke()
      break
    }
    case 'candy': {
      ctx.fillStyle = it.color
      for (const s of [-1, 1]) {
        ctx.beginPath()
        ctx.moveTo(s * 7, 0)
        ctx.lineTo(s * 15, -7)
        ctx.lineTo(s * 13, 0)
        ctx.lineTo(s * 15, 7)
        ctx.closePath()
        ctx.fill()
      }
      rr(ctx, -8, -6, 16, 12, 4)
      ctx.fill()
      ctx.strokeStyle = it.color2
      ctx.lineWidth = 2
      for (const x of [-4, 1, 6]) {
        ctx.beginPath()
        ctx.moveTo(x - 2, -5)
        ctx.lineTo(x + 1, 5)
        ctx.stroke()
      }
      ctx.fillStyle = 'rgba(255,255,255,0.55)'
      rr(ctx, -6, -4.5, 9, 2, 1)
      ctx.fill()
      break
    }
    case 'tissue': {
      ctx.fillStyle = '#f4f1ea'
      ctx.strokeStyle = '#cfc8bb'
      ctx.lineWidth = 1.2
      ctx.beginPath()
      const n = it.pts.length
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2
        const x = Math.cos(a) * it.pts[i]
        const y = Math.sin(a) * it.pts[i]
        if (i === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(-6, -3)
      ctx.lineTo(0, 1)
      ctx.lineTo(5, -4)
      ctx.moveTo(-3, 5)
      ctx.lineTo(3, 3)
      ctx.stroke()
      break
    }
    case 'book': {
      rr(ctx, -20, -14, 40, 28, 3)
      ctx.fillStyle = it.color
      ctx.fill()
      ctx.fillStyle = '#f5ecd8'
      ctx.fillRect(14, -12, 5, 24)
      ctx.fillStyle = it.color2
      ctx.fillRect(-14, -6, 20, 4)
      ctx.fillRect(-14, 0, 12, 2.5)
      break
    }
    case 'calc': {
      rr(ctx, -17, -24, 34, 48, 5)
      ctx.fillStyle = '#d9d0b9'
      ctx.fill()
      ctx.strokeStyle = '#a99f86'
      ctx.lineWidth = 1.5
      ctx.stroke()
      ctx.fillStyle = '#9fb39a'
      rr(ctx, -13, -20, 26, 10, 2)
      ctx.fill()
      for (let r = 0; r < 4; r++)
        for (let c = 0; c < 4; c++) {
          ctx.fillStyle = c === 3 ? '#f08c4a' : '#6b6658'
          rr(ctx, -13 + c * 7, -5 + r * 7, 5, 5, 1.2)
          ctx.fill()
        }
      break
    }
  }
  ctx.restore()
}

function hitTest(it: Item, px: number, py: number): boolean {
  const dx = px - it.x
  const dy = py - it.y
  if (it.kind === 'remote') {
    const c = Math.cos(-it.rot)
    const s = Math.sin(-it.rot)
    const lx = (dx * c - dy * s) / S
    const ly = (dx * s + dy * c) / S
    return Math.abs(lx) <= 13 + 7 && Math.abs(ly) <= 36 + 7
  }
  return dx * dx + dy * dy <= it.r * it.r
}

function drawFloor(ctx: CanvasRenderingContext2D) {
  const plankH = 46
  const tones = ['#6b4a33', '#634430', '#71503a', '#5e402c']
  for (let row = 0, y = 0; y < MG_H; row++, y += plankH) {
    ctx.fillStyle = tones[row % tones.length]
    ctx.fillRect(0, y, MG_W, plankH)
    ctx.strokeStyle = 'rgba(255,220,180,0.05)'
    ctx.lineWidth = 1
    for (let g = 0; g < 4; g++) {
      const gy = y + rand(6, plankH - 6)
      ctx.beginPath()
      ctx.moveTo(0, gy)
      ctx.bezierCurveTo(MG_W * 0.3, gy + rand(-4, 4), MG_W * 0.6, gy + rand(-4, 4), MG_W, gy)
      ctx.stroke()
    }
    ctx.fillStyle = '#3d2919'
    ctx.fillRect(0, y + plankH - 2, MG_W, 2)
    const off = (row % 2) * 120 + rand(0, 60)
    for (let x = off; x < MG_W; x += 240) ctx.fillRect(x, y, 2, plankH)
  }
  for (let i = 0; i < 260; i++) {
    ctx.fillStyle = `rgba(200,190,180,${rand(0.08, 0.25)})`
    ctx.beginPath()
    ctx.arc(rand(0, MG_W), rand(0, MG_H), rand(0.5, 1.8), 0, Math.PI * 2)
    ctx.fill()
  }
  // 床板的陰影
  const g = ctx.createLinearGradient(0, 0, 0, 90)
  g.addColorStop(0, 'rgba(0,0,0,0.55)')
  g.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, MG_W, 90)
}

export default function FlashlightGame({ onWin, difficulty }: MinigameProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const onWinRef = useRef(onWin)
  onWinRef.current = onWin

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    canvas.width = MG_W * dpr
    canvas.height = MG_H * dpr

    const nDecoys = [8, 14, 20][difficulty - 1]
    const R = [110, 90, 75][difficulty - 1]

    // ---- 擺放物件 ----
    const remote = makeItem('remote', rand(90, MG_W - 90), rand(80, MG_H - 80))
    const items: Item[] = [remote]
    const pool: Decoy[] = ['sock', 'sock', 'dust', 'dust', 'coin', 'slipper', 'charger', 'candy', 'candy', 'tissue', 'book']
    let calcLeft = difficulty === 1 ? 0 : difficulty - 1
    for (let i = 0; i < nDecoys; i++) {
      let kind: Decoy = pick(pool)
      if (calcLeft > 0 && i % 6 === 2) {
        kind = 'calc'
        calcLeft--
      }
      const r = HIT_R[kind]
      let placed: Item | null = null
      let fallback: Item | null = null
      for (let t = 0; t < 300 && !placed; t++) {
        const x = rand(r + 6, MG_W - r - 6)
        const y = rand(r + 6, MG_H - r - 6)
        if (Math.hypot(x - remote.x, y - remote.y) < remote.r + r * 0.8) continue
        if (!fallback) fallback = makeItem(kind, x, y)
        const ok = items.every((o) => o === remote || Math.hypot(x - o.x, y - o.y) >= (o.r + r) * 0.75)
        if (ok) placed = makeItem(kind, x, y)
      }
      const it = placed ?? fallback
      if (it) items.push(it)
    }
    // 打亂繪製順序（遙控器不一定在最上面）
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[items[i], items[j]] = [items[j], items[i]]
    }

    // ---- 預先畫好亮的場景 ----
    const mk = () => {
      const c = document.createElement('canvas')
      c.width = MG_W * dpr
      c.height = MG_H * dpr
      const x = c.getContext('2d')!
      x.scale(dpr, dpr)
      return [c, x] as const
    }
    const [scene, sctx] = mk()
    drawFloor(sctx)
    for (const it of items) drawItem(sctx, it)
    const [dark, dctx] = mk()

    const motes = Array.from({ length: 36 }, () => ({
      x: rand(0, MG_W),
      y: rand(0, MG_H),
      vx: rand(-6, 6),
      vy: rand(-4, 4),
      s: rand(0.6, 1.6),
    }))

    const mouse = { x: MG_W / 2, y: MG_H / 2 }
    const labels: Label[] = []
    let wonAt = 0
    let winTimer = 0
    let raf = 0
    let last = performance.now()

    const toLocal = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect()
      return {
        x: ((e.clientX - rect.left) / rect.width) * MG_W,
        y: ((e.clientY - rect.top) / rect.height) * MG_H,
      }
    }
    const onMove = (e: PointerEvent) => {
      const p = toLocal(e)
      mouse.x = p.x
      mouse.y = p.y
    }
    const onDown = (e: PointerEvent) => {
      if (wonAt || e.button !== 0) return
      const p = toLocal(e)
      mouse.x = p.x
      mouse.y = p.y
      if (hitTest(remote, p.x, p.y)) {
        wonAt = performance.now()
        playPick()
        winTimer = window.setTimeout(() => onWinRef.current(), 700)
        return
      }
      for (let i = items.length - 1; i >= 0; i--) {
        const it = items[i]
        if (it.kind !== 'remote' && hitTest(it, p.x, p.y)) {
          playError()
          labels.push({ x: it.x, y: it.y - it.r - 8, text: pick(LABELS[it.kind as Decoy]), t0: performance.now() })
          if (labels.length > 4) labels.shift()
          return
        }
      }
    }
    canvas.addEventListener('pointermove', onMove)
    canvas.addEventListener('pointerdown', onDown)

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.globalCompositeOperation = 'source-over'
      ctx.drawImage(scene, 0, 0, MG_W, MG_H)

      const winK = wonAt ? Math.min(1, (now - wonAt) / 350) : 0
      // 黑暗層
      dctx.globalCompositeOperation = 'source-over'
      dctx.clearRect(0, 0, MG_W, MG_H)
      const dg = dctx.createLinearGradient(0, 0, 0, MG_H)
      dg.addColorStop(0, `rgba(4,7,11,${0.985 * (1 - winK)})`)
      dg.addColorStop(1, `rgba(4,7,11,${0.93 * (1 - winK)})`)
      dctx.fillStyle = dg
      dctx.fillRect(0, 0, MG_W, MG_H)
      dctx.globalCompositeOperation = 'destination-out'
      const lg = dctx.createRadialGradient(mouse.x, mouse.y, 0, mouse.x, mouse.y, R)
      lg.addColorStop(0, 'rgba(0,0,0,1)')
      lg.addColorStop(0.55, 'rgba(0,0,0,0.94)')
      lg.addColorStop(0.8, 'rgba(0,0,0,0.5)')
      lg.addColorStop(1, 'rgba(0,0,0,0)')
      dctx.fillStyle = lg
      dctx.beginPath()
      dctx.arc(mouse.x, mouse.y, R, 0, Math.PI * 2)
      dctx.fill()
      ctx.drawImage(dark, 0, 0, MG_W, MG_H)

      // 暖色光
      const wg = ctx.createRadialGradient(mouse.x, mouse.y, 0, mouse.x, mouse.y, R)
      wg.addColorStop(0, 'rgba(255,226,160,0.13)')
      wg.addColorStop(1, 'rgba(255,226,160,0)')
      ctx.fillStyle = wg
      ctx.fillRect(mouse.x - R, mouse.y - R, R * 2, R * 2)

      // 光裡飄的灰塵
      for (const m of motes) {
        m.x += m.vx * dt
        m.y += m.vy * dt
        if (m.x < 0) m.x += MG_W
        if (m.x > MG_W) m.x -= MG_W
        if (m.y < 0) m.y += MG_H
        if (m.y > MG_H) m.y -= MG_H
        const d = Math.hypot(m.x - mouse.x, m.y - mouse.y)
        const a = Math.max(0, 1 - d / R) * 0.7
        if (a <= 0.01) continue
        ctx.fillStyle = `rgba(255,244,210,${a})`
        ctx.beginPath()
        ctx.arc(m.x, m.y, m.s, 0, Math.PI * 2)
        ctx.fill()
      }

      // 光圈邊緣
      if (!wonAt) {
        ctx.strokeStyle = 'rgba(255,236,190,0.12)'
        ctx.lineWidth = 1.5
        ctx.beginPath()
        ctx.arc(mouse.x, mouse.y, R * 0.92, 0, Math.PI * 2)
        ctx.stroke()
      }

      // 錯誤標籤
      ctx.font = `bold 15px ${FONT}`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      for (let i = labels.length - 1; i >= 0; i--) {
        const L = labels[i]
        const t = (now - L.t0) / 1300
        if (t >= 1) {
          labels.splice(i, 1)
          continue
        }
        const a = t < 0.75 ? 1 : 1 - (t - 0.75) / 0.25
        const pop = t < 0.08 ? 0.8 + (t / 0.08) * 0.2 : 1
        const w = ctx.measureText(L.text).width + 22
        const x = Math.max(w / 2 + 4, Math.min(MG_W - w / 2 - 4, L.x))
        const y = Math.max(18, L.y - t * 16)
        ctx.save()
        ctx.globalAlpha = a
        ctx.translate(x, y)
        ctx.scale(pop, pop)
        ctx.fillStyle = '#fff7e6'
        rr(ctx, -w / 2, -14, w, 28, 14)
        ctx.fill()
        ctx.strokeStyle = '#ff8a5c'
        ctx.lineWidth = 2
        ctx.stroke()
        ctx.fillStyle = '#5a3420'
        ctx.fillText(L.text, 0, 1)
        ctx.restore()
      }

      // 過關
      if (wonAt) {
        const t = (now - wonAt) / 1000
        const pulse = 1 + Math.sin(t * 14) * 0.06
        ctx.strokeStyle = '#7dffb0'
        ctx.lineWidth = 4
        ctx.beginPath()
        ctx.arc(remote.x, remote.y, 50 * pulse, 0, Math.PI * 2)
        ctx.stroke()
        ctx.font = `bold 26px ${FONT}`
        const ty = remote.y - 64 < 24 ? remote.y + 70 : remote.y - 64
        ctx.lineWidth = 6
        ctx.strokeStyle = '#0b141c'
        ctx.strokeText('找到了！', remote.x, ty)
        ctx.fillStyle = '#7dffb0'
        ctx.fillText('找到了！', remote.x, ty)
      }

      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)

    return () => {
      cancelAnimationFrame(raf)
      clearTimeout(winTimer)
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerdown', onDown)
    }
  }, [difficulty])

  return (
    <canvas
      ref={canvasRef}
      style={{
        width: MG_W,
        height: MG_H,
        display: 'block',
        cursor: 'crosshair',
        borderRadius: 8,
        touchAction: 'none',
      }}
    />
  )
}
