import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { playError, playPunch } from '../../sound'
import type { MinigameProps } from './types'

/**
 * 拍電視：訊號條上的指標來回跑，跑到中間亮區時拍下去就算成功，
 * 畫面一格一格變清楚；拍歪了會掉一格。
 */

const NEED = { 1: 3, 2: 4, 3: 4 } as const
const SPEED = { 1: 0.8, 2: 1.1, 3: 1.3 } as const // 每秒跑過幾個條長
const SPOT = { 1: 0.2, 2: 0.17, 3: 0.12 } as const // 甜蜜點寬度（條長比例）

const SW = 280 // 螢幕畫布
const SH = 190
const NW = 140 // 雜訊解析度
const NH = 95

const BAR_X = 50
const BAR_W = 400

interface State {
  pos: number
  dir: number
  hits: number
  shake: number
  cool: number
  time: number
  popup: { text: string; color: string; t: number; x: number; y: number } | null
  win: boolean
  winT: number
  won: boolean
  flash: number
}

function drawShow(ctx: CanvasRenderingContext2D, t: number) {
  // 天空
  const sky = ctx.createLinearGradient(0, 0, 0, SH)
  sky.addColorStop(0, '#6fd0ff')
  sky.addColorStop(1, '#c8f0ff')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, SW, SH)
  // 彩虹
  const rb = ['#ff6b6b', '#ffb347', '#ffe066', '#7ddf7d', '#6ab8ff', '#b28dff']
  ctx.lineWidth = 7
  rb.forEach((c, i) => {
    ctx.strokeStyle = c
    ctx.beginPath()
    ctx.arc(110, 170, 100 - i * 7, Math.PI, Math.PI * 2)
    ctx.stroke()
  })
  // 雲
  const cloud = (x: number, y: number, s: number) => {
    ctx.fillStyle = '#ffffff'
    ctx.beginPath()
    ctx.arc(x, y, 12 * s, 0, Math.PI * 2)
    ctx.arc(x + 14 * s, y - 6 * s, 14 * s, 0, Math.PI * 2)
    ctx.arc(x + 30 * s, y, 11 * s, 0, Math.PI * 2)
    ctx.fill()
  }
  cloud(((t * 12) % (SW + 80)) - 50, 40, 1)
  cloud(((t * 8 + 160) % (SW + 80)) - 50, 70, 0.7)
  // 太陽（有臉）
  const sx = 225
  const sy = 48 + Math.sin(t * 2.2) * 4
  ctx.save()
  ctx.translate(sx, sy)
  ctx.rotate(t * 0.6)
  ctx.fillStyle = '#ffcf3f'
  for (let i = 0; i < 10; i++) {
    ctx.rotate((Math.PI * 2) / 10)
    ctx.beginPath()
    ctx.moveTo(-5, -30)
    ctx.lineTo(0, -40)
    ctx.lineTo(5, -30)
    ctx.fill()
  }
  ctx.restore()
  ctx.fillStyle = '#ffd84d'
  ctx.beginPath()
  ctx.arc(sx, sy, 26, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#5a3a10'
  const blink = Math.sin(t * 3) > 0.95 ? 1 : 4
  ctx.beginPath()
  ctx.ellipse(sx - 9, sy - 4, 3, blink, 0, 0, Math.PI * 2)
  ctx.ellipse(sx + 9, sy - 4, 3, blink, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = '#5a3a10'
  ctx.lineWidth = 3
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.arc(sx, sy + 4, 9, 0.15 * Math.PI, 0.85 * Math.PI)
  ctx.stroke()
  ctx.fillStyle = '#ff9a7a'
  ctx.beginPath()
  ctx.arc(sx - 16, sy + 5, 4, 0, Math.PI * 2)
  ctx.arc(sx + 16, sy + 5, 4, 0, Math.PI * 2)
  ctx.fill()
  // 山丘
  ctx.fillStyle = '#5ccf6a'
  ctx.beginPath()
  ctx.moveTo(0, SH)
  ctx.quadraticCurveTo(70, 120, 150, SH)
  ctx.fill()
  ctx.fillStyle = '#44b85a'
  ctx.beginPath()
  ctx.moveTo(100, SH)
  ctx.quadraticCurveTo(200, 110, SW, 160)
  ctx.lineTo(SW, SH)
  ctx.fill()
  // 跳跳小雞
  const cx = 150 + Math.sin(t * 1.3) * 30
  const cy = 150 - Math.abs(Math.sin(t * 6)) * 12
  ctx.fillStyle = '#ffe14d'
  ctx.beginPath()
  ctx.arc(cx, cy, 15, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#ff9f1c'
  ctx.beginPath()
  ctx.moveTo(cx + 13, cy - 2)
  ctx.lineTo(cx + 22, cy + 1)
  ctx.lineTo(cx + 13, cy + 4)
  ctx.fill()
  ctx.fillStyle = '#3a2a10'
  ctx.beginPath()
  ctx.arc(cx + 6, cy - 5, 2.5, 0, Math.PI * 2)
  ctx.fill()
  // 台標
  ctx.fillStyle = 'rgba(0,0,0,0.35)'
  ctx.beginPath()
  ctx.roundRect(8, 8, 64, 20, 6)
  ctx.fill()
  ctx.fillStyle = '#ffffff'
  ctx.font = 'bold 13px sans-serif'
  ctx.fillText('歡樂台 8', 14, 23)
}

export default function TvSlapGame({ onWin, difficulty }: MinigameProps) {
  const need = NEED[difficulty]
  const speed = SPEED[difficulty]
  const spot = SPOT[difficulty]
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const st = useRef<State>({
    pos: Math.random(),
    dir: Math.random() < 0.5 ? 1 : -1,
    hits: 0,
    shake: 0,
    cool: 0,
    time: 0,
    popup: null,
    win: false,
    winT: 0,
    won: false,
    flash: 0,
  })
  const [, setTick] = useState(0)
  const winRef = useRef(onWin)
  winRef.current = onWin

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const noise = document.createElement('canvas')
    noise.width = NW
    noise.height = NH
    const nctx = noise.getContext('2d')!
    const img = nctx.createImageData(NW, NH)
    const buf = new Uint32Array(img.data.buffer)

    let raf = 0
    let last = performance.now()
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const s = st.current
      s.time += dt
      if (!s.win) {
        s.pos += s.dir * speed * dt
        if (s.pos > 1) {
          s.pos = 2 - s.pos
          s.dir = -1
        } else if (s.pos < 0) {
          s.pos = -s.pos
          s.dir = 1
        }
      } else {
        s.winT += dt
        if (s.winT > 1.2 && !s.won) {
          s.won = true
          winRef.current()
        }
      }
      s.shake = Math.max(0, s.shake - dt * 3)
      s.cool = Math.max(0, s.cool - dt)
      s.flash = Math.max(0, s.flash - dt * 4)
      if (s.popup) {
        s.popup.t += dt
        if (s.popup.t > 0.8) s.popup = null
      }

      // 畫面：清楚程度 0–1
      const clarity = s.win ? 1 : s.hits / need
      drawShow(ctx, s.time)
      if (clarity < 1) {
        // 畫面撕裂
        const tear = (1 - clarity) * 26
        for (let y = 0; y < SH; y += 10) {
          const off = (Math.random() - 0.5) * tear * (Math.random() < 0.4 ? 1 : 0.3)
          if (Math.abs(off) > 0.5) ctx.drawImage(canvas, 0, y, SW, 10, off, y, SW, 10)
        }
        // 褪色
        ctx.fillStyle = `rgba(90,100,110,${(1 - clarity) * 0.55})`
        ctx.fillRect(0, 0, SW, SH)
        // 雜訊
        for (let i = 0; i < buf.length; i++) {
          const v = (Math.random() * 255) | 0
          buf[i] = 0xff000000 | (v << 16) | (v << 8) | v
        }
        nctx.putImageData(img, 0, 0)
        ctx.imageSmoothingEnabled = false
        ctx.globalAlpha = clarity === 0 ? 1 : 0.15 + (1 - clarity) * 0.7
        ctx.drawImage(noise, 0, 0, SW, SH)
        ctx.globalAlpha = 1
        // 捲動的黑條
        const roll = ((s.time * 90) % (SH + 40)) - 20
        ctx.fillStyle = `rgba(0,0,0,${0.25 * (1 - clarity)})`
        ctx.fillRect(0, roll, SW, 18)
      }
      // 掃描線
      ctx.fillStyle = 'rgba(0,0,0,0.08)'
      for (let y = 0; y < SH; y += 3) ctx.fillRect(0, y, SW, 1)
      if (s.flash > 0) {
        ctx.fillStyle = `rgba(255,255,255,${s.flash * 0.5})`
        ctx.fillRect(0, 0, SW, SH)
      }

      setTick((t) => (t + 1) % 1e6)
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [need, speed])

  const slap = (x: number, y: number) => {
    const s = st.current
    if (s.win || s.cool > 0) return
    s.cool = 0.28
    s.shake = 1
    if (Math.abs(s.pos - 0.5) <= spot / 2) {
      playPunch()
      s.hits++
      s.flash = 1
      if (s.hits >= need) {
        s.win = true
        s.popup = { text: '有畫面了！', color: '#7dffb0', t: 0, x, y }
      } else {
        s.popup = { text: '啪！', color: '#ffe066', t: 0, x, y }
      }
    } else {
      playError()
      if (s.hits > 0) s.hits--
      s.popup = { text: '歪了…', color: '#ff8a7a', t: 0, x, y }
    }
  }

  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    const r = e.currentTarget.getBoundingClientRect()
    slap(e.clientX - r.left, e.clientY - r.top)
  }

  const s = st.current
  const sh = s.shake
  const tvX = Math.sin(s.time * 70) * 10 * sh
  const tvR = Math.sin(s.time * 55) * 3 * sh
  const inSpot = Math.abs(s.pos - 0.5) <= spot / 2
  const solved = s.win && s.winT > 0.5

  return (
    <div
      onPointerDown={onDown}
      onContextMenu={(e) => e.preventDefault()}
      style={{ position: 'absolute', inset: 0, cursor: 'pointer', touchAction: 'none', overflow: 'hidden' }}
    >
      {/* 背景：牆和電視櫃 */}
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(#1a2c3b, #13222e)' }} />
      <div
        style={{
          position: 'absolute',
          left: 150,
          top: 262,
          width: 340,
          height: 18,
          borderRadius: 6,
          background: '#8a5a3c',
          boxShadow: '0 4px 0 #5e3b26',
        }}
      />

      {/* 電視 */}
      <div
        style={{
          position: 'absolute',
          left: 170,
          top: 14,
          width: 300,
          height: 250,
          transform: `translateX(${tvX}px) rotate(${tvR}deg)`,
          transformOrigin: '50% 100%',
        }}
      >
        {/* 天線 */}
        <svg width={300} height={50} style={{ position: 'absolute', left: 0, top: 0 }}>
          <line x1={150} y1={46} x2={105} y2={6} stroke="#9fb3c4" strokeWidth={4} strokeLinecap="round" />
          <line x1={150} y1={46} x2={200} y2={4} stroke="#9fb3c4" strokeWidth={4} strokeLinecap="round" />
          <circle cx={105} cy={6} r={5} fill="#ff6b6b" />
          <circle cx={200} cy={4} r={5} fill="#ff6b6b" />
          <ellipse cx={150} cy={48} rx={22} ry={8} fill="#4a5f70" />
        </svg>
        <div
          style={{
            position: 'absolute',
            left: 0,
            top: 46,
            width: 300,
            height: 196,
            borderRadius: 22,
            background: '#e07a4f',
            boxShadow: 'inset 0 -8px 0 #b85a36, 0 6px 0 rgba(0,0,0,0.25)',
          }}
        >
          <div
            style={{
              position: 'absolute',
              left: 14,
              top: 12,
              width: 212,
              height: 162,
              borderRadius: 18,
              background: '#2b2b33',
              padding: 8,
              boxSizing: 'border-box',
            }}
          >
            <canvas
              ref={canvasRef}
              width={SW}
              height={SH}
              style={{ width: 196, height: 146, borderRadius: 14, display: 'block' }}
            />
          </div>
          {/* 旋鈕 */}
          <div style={{ position: 'absolute', left: 238, top: 22, width: 46, height: 150 }}>
            {[0, 1].map((i) => (
              <div
                key={i}
                style={{
                  width: 34,
                  height: 34,
                  margin: '0 auto 12px',
                  borderRadius: '50%',
                  background: '#f5d6a8',
                  border: '3px solid #b85a36',
                  position: 'relative',
                  transform: `rotate(${i * 70 + sh * 40}deg)`,
                }}
              >
                <div style={{ position: 'absolute', left: 14, top: 2, width: 4, height: 12, borderRadius: 2, background: '#b85a36' }} />
              </div>
            ))}
            {[0, 1, 2].map((i) => (
              <div key={i} style={{ height: 4, margin: '6px 4px', borderRadius: 2, background: '#b85a36' }} />
            ))}
          </div>
        </div>
        {/* 腳 */}
        <div style={{ position: 'absolute', left: 50, top: 240, width: 16, height: 10, background: '#5e3b26', borderRadius: 3 }} />
        <div style={{ position: 'absolute', left: 234, top: 240, width: 16, height: 10, background: '#5e3b26', borderRadius: 3 }} />
      </div>

      {/* 訊號條 */}
      <div style={{ position: 'absolute', left: BAR_X, top: 300, width: BAR_W }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, color: '#cfe6f5', fontSize: 15, fontWeight: 700 }}>
          訊號
          {Array.from({ length: need }, (_, i) => (
            <div
              key={i}
              style={{
                width: 10,
                height: 8 + i * 5,
                alignSelf: 'flex-end',
                borderRadius: 2,
                background: i < s.hits || s.win ? '#4fd88a' : '#2a4256',
                transition: 'background 0.15s',
              }}
            />
          ))}
        </div>
        <div
          style={{
            position: 'relative',
            height: 34,
            borderRadius: 17,
            background: '#0d1a25',
            border: '3px solid #2f4a60',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              position: 'absolute',
              left: `${(0.5 - spot / 2) * 100}%`,
              width: `${spot * 100}%`,
              top: 0,
              bottom: 0,
              background: inSpot ? '#5ef09a' : '#2fbf71',
              boxShadow: '0 0 0 2px #9dffc6 inset',
            }}
          />
          <div
            style={{
              position: 'absolute',
              left: `calc(${s.pos * 100}% - 4px)`,
              top: -2,
              width: 8,
              bottom: -2,
              borderRadius: 4,
              background: '#ffffff',
              boxShadow: '0 0 8px rgba(255,255,255,0.8)',
            }}
          />
        </div>
      </div>

      {/* 拍！按鈕（整個畫面都可以點，這只是明顯的目標） */}
      <div
        style={{
          position: 'absolute',
          left: 478,
          top: 300,
          width: 120,
          height: 64,
          borderRadius: 18,
          background: s.cool > 0.15 ? '#c94a4a' : '#ef5b5b',
          boxShadow: s.cool > 0.15 ? '0 2px 0 #8f2e2e' : '0 6px 0 #8f2e2e',
          transform: s.cool > 0.15 ? 'translateY(4px)' : 'none',
          color: '#fff',
          fontSize: 28,
          fontWeight: 900,
          display: 'grid',
          placeItems: 'center',
          letterSpacing: 2,
        }}
      >
        拍！
      </div>

      {/* 彈出字 */}
      {s.popup && (
        <div
          style={{
            position: 'absolute',
            left: s.popup.x,
            top: s.popup.y - 30 - s.popup.t * 40,
            transform: `translateX(-50%) scale(${1 + Math.max(0, 0.2 - s.popup.t) * 2})`,
            color: s.popup.color,
            fontSize: 28,
            fontWeight: 900,
            WebkitTextStroke: '5px #0b141c',
            paintOrder: 'stroke fill',
            opacity: Math.min(1, (0.8 - s.popup.t) * 4),
            pointerEvents: 'none',
            whiteSpace: 'nowrap',
          }}
        >
          {s.popup.text}
        </div>
      )}

      {solved && (
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: 226,
            display: 'grid',
            placeItems: 'center',
            pointerEvents: 'none',
          }}
        >
          <div
            style={{
              padding: '8px 24px',
              borderRadius: 14,
              background: '#1f8f5a',
              color: '#eafff2',
              fontSize: 24,
              fontWeight: 900,
              boxShadow: '0 6px 24px rgba(0,0,0,0.4)',
            }}
          >
            電視修好了！
          </div>
        </div>
      )}
    </div>
  )
}
