import * as THREE from 'three'

const cache = new Map<string, THREE.CanvasTexture>()

/** 用 canvas 畫文字貼圖，系統字型就能顯示中文，不需要額外下載字型。 */
export function labelTexture(text: string, opts: { bg?: string; fg?: string; width?: number; height?: number; font?: number } = {}) {
  const { bg = '#2d3a4a', fg = '#ffffff', width = 256, height = 128, font = 72 } = opts
  const key = [text, bg, fg, width, height, font].join('|')
  const hit = cache.get(key)
  if (hit) return hit
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, width, height)
  ctx.fillStyle = fg
  ctx.font = `bold ${font}px "Noto Sans TC", "Microsoft JhengHei", "PingFang TC", sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, width / 2, height / 2 + 4)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  cache.set(key, tex)
  return tex
}
