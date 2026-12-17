import { useEffect, useRef } from 'react'
import { playPick } from '../../sound'
import { MG_H, MG_W, type MinigameProps } from './types'

/** 清冷氣濾網：按住滑鼠拖動，把濾網上的灰塵擦掉，乾淨度 ≥ 90% 過關 */

const FONT = '"Noto Sans TC", "Microsoft JhengHei", "PingFang TC", sans-serif'

// 濾網區域
const FX = 72
const FY = 44
const FW = 496
const FH = 272
// 格子（取樣、頑垢厚度）
const C = 8
const GW = FW / C // 62
const GH = FH / C // 34

const WIN_PCT = 0.9

const rand = (a: number, b: number) => a + Math.random() * (b - a)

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

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  max: number
  s: number
  c: string
}

function drawHousing(ctx: CanvasRenderingContext2D) {
  // 牆
  const wall = ctx.createLinearGradient(0, 0, 0, MG_H)
  wall.addColorStop(0, '#16263a')
  wall.addColorStop(1, '#0e1824')
  ctx.fillStyle = wall
  ctx.fillRect(0, 0, MG_W, MG_H)
  // 冷氣外殼
  ctx.fillStyle = 'rgba(0,0,0,0.35)'
  rr(ctx, 44, 22, 556, 316, 22)
  ctx.fill()
  ctx.fillStyle = '#eef3f7'
  rr(ctx, 40, 16, 560, 316, 22)
  ctx.fill()
  ctx.fillStyle = '#d7e1ea'
  rr(ctx, 40, 300, 560, 32, 14)
  ctx.fill()
  // 出風口
  ctx.fillStyle = '#9fb0bf'
  rr(ctx, 90, 318, 460, 8, 4)
  ctx.fill()
  // 指示燈
  ctx.fillStyle = '#7cc8ff'
  ctx.beginPath()
  ctx.arc(570, 30, 3.5, 0, Math.PI * 2)
  ctx.fill()
  // 濾網框
  ctx.fillStyle = '#c3d0dc'
  rr(ctx, FX - 8, FY - 8, FW + 16, FH + 16, 10)
  ctx.fill()
  // 濾網本體
  ctx.fillStyle = '#f7fbff'
  ctx.fillRect(FX, FY, FW, FH)
  ctx.save()
  ctx.beginPath()
  ctx.rect(FX, FY, FW, FH)
  ctx.clip()
  ctx.strokeStyle = 'rgba(110,160,205,0.55)'
  ctx.lineWidth = 1
  for (let x = FX + 3; x < FX + FW; x += 6) {
    ctx.beginPath()
    ctx.moveTo(x + 0.5, FY)
    ctx.lineTo(x + 0.5, FY + FH)
    ctx.stroke()
  }
  for (let y = FY + 3; y < FY + FH; y += 6) {
    ctx.beginPath()
    ctx.moveTo(FX, y + 0.5)
    ctx.lineTo(FX + FW, y + 0.5)
    ctx.stroke()
  }
  // 加強筋
  ctx.fillStyle = '#c3d0dc'
  for (let i = 1; i < 4; i++) ctx.fillRect(FX + (FW / 4) * i - 3, FY, 6, FH)
  ctx.fillRect(FX, FY + FH / 2 - 3, FW, 6)
  ctx.restore()
}

export default function FilterScrubGame({ onWin, difficulty }: MinigameProps) {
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

    const BR = [34, 28, 23][difficulty - 1] // 刷子半徑
    const nSpots = [0, 3, 5][difficulty - 1]
    const extraPasses = [0, 2, 3][difficulty - 1] // 頑垢要刷幾次
    const PASS = BR * 1.8 // 一次「刷過」大約的移動距離

    // ---- 背景 ----
    const bg = document.createElement('canvas')
    bg.width = MG_W * dpr
    bg.height = MG_H * dpr
    const bctx = bg.getContext('2d')!
    bctx.scale(dpr, dpr)
    drawHousing(bctx)

    // ---- 灰塵層（濾網區域，1x 解析度）----
    const dust = document.createElement('canvas')
    dust.width = FW
    dust.height = FH
    const dctx = dust.getContext('2d', { willReadFrequently: true })!
    dctx.fillStyle = 'rgba(150,132,108,0.94)'
    dctx.fillRect(0, 0, FW, FH)
    const dustCols = ['#8f7c66', '#a39079', '#7d6d5c', '#b3a690', '#958a80']
    for (let i = 0; i < 260; i++) {
      dctx.globalAlpha = rand(0.15, 0.5)
      dctx.fillStyle = dustCols[i % dustCols.length]
      dctx.beginPath()
      dctx.arc(rand(0, FW), rand(0, FH), rand(4, 22), 0, Math.PI * 2)
      dctx.fill()
    }
    dctx.globalAlpha = 0.4
    dctx.strokeStyle = '#c9bca8'
    dctx.lineWidth = 1
    for (let i = 0; i < 90; i++) {
      const x = rand(0, FW)
      const y = rand(0, FH)
      dctx.beginPath()
      dctx.moveTo(x, y)
      dctx.quadraticCurveTo(x + rand(-10, 10), y + rand(-10, 10), x + rand(-16, 16), y + rand(-16, 16))
      dctx.stroke()
    }
    dctx.globalAlpha = 1

    // ---- 頑垢層 ----
    const crust = document.createElement('canvas')
    crust.width = FW
    crust.height = FH
    const cctx = crust.getContext('2d')!
    const thick = new Uint8Array(GW * GH) // 還要刷幾次（0 = 只剩一般灰塵）
    const work = new Float32Array(GW * GH)
    for (let s = 0; s < nSpots; s++) {
      let sx = 0
      let sy = 0
      const r = rand(24, 34)
      for (let t = 0; t < 40; t++) {
        sx = rand(r + 10, FW - r - 10)
        sy = rand(r + 10, FH - r - 10)
        let ok = true
        for (let gy = 0; gy < GH && ok; gy += 2)
          for (let gx = 0; gx < GW; gx += 2)
            if (thick[gy * GW + gx] && Math.hypot(gx * C + 4 - sx, gy * C + 4 - sy) < r + 30) {
              ok = false
              break
            }
        if (ok) break
      }
      // 不規則的深色污漬
      for (let i = 0; i < 9; i++) {
        const a = rand(0, Math.PI * 2)
        const d = rand(0, r * 0.5)
        const br = rand(r * 0.45, r * 0.7)
        cctx.fillStyle = i % 2 ? '#4a3626' : '#5a4330'
        cctx.beginPath()
        cctx.arc(sx + Math.cos(a) * d, sy + Math.sin(a) * d, br, 0, Math.PI * 2)
        cctx.fill()
      }
      cctx.fillStyle = 'rgba(30,20,12,0.35)'
      for (let i = 0; i < 12; i++) {
        cctx.beginPath()
        cctx.arc(sx + rand(-r * 0.6, r * 0.6), sy + rand(-r * 0.6, r * 0.6), rand(1.5, 4), 0, Math.PI * 2)
        cctx.fill()
      }
      for (let gy = 0; gy < GH; gy++)
        for (let gx = 0; gx < GW; gx++)
          if (Math.hypot(gx * C + 4 - sx, gy * C + 4 - sy) < r * 1.05) thick[gy * GW + gx] = extraPasses
    }
    // 頑垢格子以外的污漬邊緣先清掉，讓畫面和資料對得上
    if (nSpots) {
      cctx.globalCompositeOperation = 'destination-out'
      for (let i = 0; i < GW * GH; i++)
        if (!thick[i]) cctx.fillRect((i % GW) * C, Math.floor(i / GW) * C, C, C)
      cctx.globalCompositeOperation = 'source-over'
    }

    // ---- 狀態 ----
    const mouse = { x: -100, y: -100, inside: false }
    let down = false
    let lastP: { x: number; y: number } | null = null
    let clean = 0
    let shownClean = 0
    let frameNo = 0
    let wonAt = 0
    let winTimer = 0
    let raf = 0
    let last = performance.now()
    let lastSfx = 0
    let lastCrustSfx = 0
    const particles: Particle[] = []

    const sampled = new Uint8Array(GW * GH).fill(1)
    const dirtyAt = (lx: number, ly: number) => {
      const gx = Math.floor(lx / C)
      const gy = Math.floor(ly / C)
      if (gx < 0 || gy < 0 || gx >= GW || gy >= GH) return false
      return sampled[gy * GW + gx] === 1 || thick[gy * GW + gx] > 0
    }

    const measure = () => {
      const data = dctx.getImageData(0, 0, FW, FH).data
      let ok = 0
      for (let gy = 0; gy < GH; gy++)
        for (let gx = 0; gx < GW; gx++) {
          const i = gy * GW + gx
          const a = data[((gy * C + 4) * FW + gx * C + 4) * 4 + 3]
          const dirty = a > 50
          sampled[i] = dirty ? 1 : 0
          if (!dirty && !thick[i]) ok++
        }
      clean = ok / (GW * GH)
    }

    const spawn = (x: number, y: number, n: number, dark: boolean) => {
      for (let i = 0; i < n && particles.length < 220; i++) {
        const a = rand(0, Math.PI * 2)
        const sp = rand(40, 160)
        particles.push({
          x: x + rand(-BR * 0.6, BR * 0.6),
          y: y + rand(-BR * 0.6, BR * 0.6),
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp - 40,
          life: 0,
          max: rand(0.4, 0.9),
          s: rand(1.2, 3.2),
          c: dark ? (Math.random() < 0.5 ? '#4a3626' : '#6b5440') : Math.random() < 0.5 ? '#a39079' : '#c2b49c',
        })
      }
    }

    const scrub = (x0: number, y0: number, x1: number, y1: number) => {
      // 一般灰塵：直接擦掉
      dctx.globalCompositeOperation = 'destination-out'
      dctx.strokeStyle = '#000'
      dctx.fillStyle = '#000'
      dctx.lineCap = 'round'
      dctx.lineWidth = BR * 2
      dctx.beginPath()
      dctx.moveTo(x0 - FX, y0 - FY)
      dctx.lineTo(x1 - FX + 0.01, y1 - FY)
      dctx.stroke()
      dctx.globalCompositeOperation = 'source-over'

      // 頑垢：要刷過幾次
      const len = Math.hypot(x1 - x0, y1 - y0)
      const steps = Math.max(1, Math.ceil(len / (BR * 0.5)))
      const segLen = len / steps
      let crustHit = false
      let crustCleared = false
      for (let s = 1; s <= steps; s++) {
        const px = x0 + ((x1 - x0) * s) / steps - FX
        const py = y0 + ((y1 - y0) * s) / steps - FY
        const gx0 = Math.max(0, Math.floor((px - BR) / C))
        const gx1 = Math.min(GW - 1, Math.floor((px + BR) / C))
        const gy0 = Math.max(0, Math.floor((py - BR) / C))
        const gy1 = Math.min(GH - 1, Math.floor((py + BR) / C))
        for (let gy = gy0; gy <= gy1; gy++)
          for (let gx = gx0; gx <= gx1; gx++) {
            const i = gy * GW + gx
            if (!thick[i]) continue
            const cx = gx * C + 4
            const cy = gy * C + 4
            if ((cx - px) ** 2 + (cy - py) ** 2 > BR * BR) continue
            crustHit = true
            work[i] += Math.max(segLen, 1.5)
            if (work[i] >= PASS) {
              work[i] -= PASS
              const e = thick[i]
              cctx.globalCompositeOperation = 'destination-out'
              cctx.globalAlpha = 1 / e
              cctx.beginPath()
              cctx.arc(cx, cy, C * 0.8, 0, Math.PI * 2)
              cctx.fill()
              if (e === 1) {
                cctx.globalAlpha = 1
                cctx.fillRect(gx * C, gy * C, C, C)
                crustCleared = true
              }
              cctx.globalAlpha = 1
              cctx.globalCompositeOperation = 'source-over'
              thick[i] = e - 1
            }
          }
      }
      const now = performance.now()
      if (crustHit) {
        if (Math.random() < 0.5) spawn(x1, y1, 2, true)
        if (crustCleared && now - lastCrustSfx > 140) {
          lastCrustSfx = now
          playPick()
        }
      }
      if (dirtyAt(x1 - FX, y1 - FY)) {
        spawn(x1, y1, Math.min(6, 1 + Math.floor(len / 8)), false)
        if (now - lastSfx > 260 && len > 3) {
          lastSfx = now
          playPick()
        }
      }
    }

    const toLocal = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect()
      return {
        x: ((e.clientX - rect.left) / rect.width) * MG_W,
        y: ((e.clientY - rect.top) / rect.height) * MG_H,
      }
    }
    const onDown = (e: PointerEvent) => {
      if (wonAt || e.button !== 0) return
      const p = toLocal(e)
      down = true
      lastP = p
      mouse.x = p.x
      mouse.y = p.y
      try {
        canvas.setPointerCapture(e.pointerId)
      } catch {
        /* ignore */
      }
      scrub(p.x, p.y, p.x, p.y)
    }
    const onMove = (e: PointerEvent) => {
      const p = toLocal(e)
      mouse.x = p.x
      mouse.y = p.y
      mouse.inside = true
      if (down && !wonAt && lastP) {
        scrub(lastP.x, lastP.y, p.x, p.y)
        lastP = p
      }
    }
    const onUp = () => {
      down = false
      lastP = null
    }
    const onLeave = () => {
      mouse.inside = false
    }
    canvas.addEventListener('pointerdown', onDown)
    canvas.addEventListener('pointermove', onMove)
    canvas.addEventListener('pointerleave', onLeave)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)

    measure()

    const drawSnowflake = (x: number, y: number, r: number, rot: number) => {
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(rot)
      ctx.strokeStyle = '#ffffff'
      ctx.lineCap = 'round'
      ctx.lineWidth = r * 0.12
      for (let i = 0; i < 6; i++) {
        ctx.rotate(Math.PI / 3)
        ctx.beginPath()
        ctx.moveTo(0, 0)
        ctx.lineTo(0, -r)
        ctx.moveTo(0, -r * 0.55)
        ctx.lineTo(-r * 0.25, -r * 0.78)
        ctx.moveTo(0, -r * 0.55)
        ctx.lineTo(r * 0.25, -r * 0.78)
        ctx.stroke()
      }
      ctx.restore()
    }

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      frameNo++
      if (!wonAt && frameNo % 5 === 0) {
        measure()
        if (clean >= WIN_PCT) {
          wonAt = now
          down = false
          winTimer = window.setTimeout(() => onWinRef.current(), 950)
        }
      }
      shownClean += (clean - shownClean) * Math.min(1, dt * 10)

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.drawImage(bg, 0, 0, MG_W, MG_H)

      const winK = wonAt ? Math.min(1, (now - wonAt) / 400) : 0
      ctx.globalAlpha = 1 - winK
      ctx.drawImage(dust, FX, FY)
      ctx.drawImage(crust, FX, FY)
      ctx.globalAlpha = 1

      // 粒子
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i]
        p.life += dt
        if (p.life >= p.max) {
          particles.splice(i, 1)
          continue
        }
        p.vy += 260 * dt
        p.vx *= 1 - dt * 1.5
        p.x += p.vx * dt
        p.y += p.vy * dt
        ctx.globalAlpha = 1 - p.life / p.max
        ctx.fillStyle = p.c
        ctx.beginPath()
        ctx.arc(p.x, p.y, p.s, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.globalAlpha = 1

      // 乾淨度表
      const mx = 120
      const my = 352
      const mw = 400
      const mh = 18
      ctx.font = `bold 15px ${FONT}`
      ctx.textBaseline = 'middle'
      ctx.textAlign = 'right'
      ctx.fillStyle = '#cfe6f7'
      ctx.fillText('乾淨度', mx - 10, my + mh / 2 + 1)
      ctx.fillStyle = '#1b2b3a'
      rr(ctx, mx, my, mw, mh, mh / 2)
      ctx.fill()
      const k = Math.max(0, Math.min(1, shownClean))
      if (k > 0.01) {
        const hue = 30 + (190 - 30) * Math.min(1, k / WIN_PCT)
        ctx.fillStyle = `hsl(${hue}, 80%, 58%)`
        rr(ctx, mx, my, Math.max(mh, mw * k), mh, mh / 2)
        ctx.fill()
      }
      // 目標線
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(mx + mw * WIN_PCT - 1, my - 3, 2, mh + 6)
      ctx.textAlign = 'left'
      ctx.fillStyle = k >= WIN_PCT ? '#8fe3ff' : '#e6f4ff'
      ctx.fillText(`${Math.floor(k * 100)}%`, mx + mw + 10, my + mh / 2 + 1)
      ctx.font = `12px ${FONT}`
      ctx.fillStyle = 'rgba(207,230,247,0.6)'
      ctx.fillText('90% 就好', mx + mw * WIN_PCT - 22, my + mh + 12)

      // 過關：冷風＋雪花
      if (wonAt) {
        const t = (now - wonAt) / 1000
        ctx.strokeStyle = 'rgba(160,225,255,0.85)'
        ctx.lineWidth = 3
        ctx.lineCap = 'round'
        for (let i = 0; i < 7; i++) {
          const bx = 110 + i * 70
          const prog = ((t * 1.6 + i * 0.13) % 1)
          const y0 = 330 + prog * 60
          ctx.globalAlpha = Math.min(1, t * 4) * (1 - prog)
          ctx.beginPath()
          for (let j = 0; j <= 10; j++) {
            const yy = y0 + j * 3
            const xx = bx + Math.sin(j * 0.8 + t * 8 + i) * 6
            if (j === 0) ctx.moveTo(xx, yy)
            else ctx.lineTo(xx, yy)
          }
          ctx.stroke()
        }
        ctx.globalAlpha = 1
        const pop = Math.min(1, t * 4)
        const sc = pop < 1 ? pop * 1.15 : 1 + Math.sin(t * 6) * 0.03
        ctx.fillStyle = `rgba(11,20,28,${0.35 * pop})`
        ctx.fillRect(FX, FY, FW, FH)
        ctx.save()
        ctx.translate(MG_W / 2, FY + FH / 2 - 14)
        ctx.scale(sc, sc)
        ctx.fillStyle = 'rgba(120,200,255,0.35)'
        ctx.beginPath()
        ctx.arc(0, 0, 62, 0, Math.PI * 2)
        ctx.fill()
        drawSnowflake(0, 0, 44, t * 1.5)
        ctx.restore()
        ctx.font = `bold 26px ${FONT}`
        ctx.textAlign = 'center'
        ctx.lineWidth = 6
        ctx.strokeStyle = '#0b141c'
        ctx.globalAlpha = pop
        ctx.strokeText('好涼～', MG_W / 2, FY + FH / 2 + 80)
        ctx.fillStyle = '#9fe4ff'
        ctx.fillText('好涼～', MG_W / 2, FY + FH / 2 + 80)
        ctx.globalAlpha = 1
      } else if (mouse.inside) {
        // 海綿游標
        ctx.strokeStyle = down ? 'rgba(255,255,255,0.75)' : 'rgba(255,255,255,0.45)'
        ctx.lineWidth = 2
        ctx.setLineDash([5, 5])
        ctx.beginPath()
        ctx.arc(mouse.x, mouse.y, BR, 0, Math.PI * 2)
        ctx.stroke()
        ctx.setLineDash([])
        ctx.save()
        ctx.translate(mouse.x, mouse.y)
        ctx.rotate(down ? Math.sin(now / 50) * 0.12 : -0.15)
        ctx.fillStyle = '#ffd84d'
        rr(ctx, -16, -9, 32, 18, 5)
        ctx.fill()
        ctx.fillStyle = '#5cc96b'
        rr(ctx, -16, -12, 32, 7, 3)
        ctx.fill()
        ctx.fillStyle = 'rgba(200,150,30,0.55)'
        for (const [hx, hy] of [[-9, 2], [-2, 5], [6, 1], [11, 5], [2, -1]]) {
          ctx.beginPath()
          ctx.arc(hx, hy, 1.6, 0, Math.PI * 2)
          ctx.fill()
        }
        ctx.restore()
      }

      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)

    return () => {
      cancelAnimationFrame(raf)
      clearTimeout(winTimer)
      canvas.removeEventListener('pointerdown', onDown)
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerleave', onLeave)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
    }
  }, [difficulty])

  return (
    <canvas
      ref={canvasRef}
      style={{
        width: MG_W,
        height: MG_H,
        display: 'block',
        cursor: 'none',
        borderRadius: 8,
        touchAction: 'none',
      }}
    />
  )
}
