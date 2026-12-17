// 原型期先用 WebAudio 合成音效，之後再換成正式音檔。
let ctx: AudioContext | null = null
function audio() {
  ctx ??= new AudioContext()
  if (ctx.state === 'suspended') void ctx.resume()
  return ctx
}

function tone(freq: number, duration: number, type: OscillatorType = 'sine', volume = 0.2, delay = 0) {
  const a = audio()
  const t0 = a.currentTime + delay
  const osc = a.createOscillator()
  const gain = a.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(freq, t0)
  gain.gain.setValueAtTime(volume, t0)
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration)
  osc.connect(gain).connect(a.destination)
  osc.start(t0)
  osc.stop(t0 + duration)
}

/** 櫃台服務鈴 */
export function playBell() {
  tone(2093, 1.2, 'sine', 0.25)
  tone(4186, 0.6, 'sine', 0.08)
  tone(2637, 0.9, 'triangle', 0.05)
}

/** 電梯到站 */
export function playDing() {
  tone(880, 0.5, 'sine', 0.2)
  tone(660, 0.7, 'sine', 0.2, 0.25)
}

/** 拿起／放下物品 */
export function playPick() {
  tone(520, 0.08, 'triangle', 0.12)
}

/** 電梯門開關 */
export function playDoor() {
  tone(180, 0.35, 'triangle', 0.08)
}

/** 收銀機收錢 */
export function playRegister() {
  tone(1568, 0.15, 'square', 0.06)
  tone(2093, 0.5, 'sine', 0.18, 0.1)
}

/** 丟東西 */
export function playThrow() {
  tone(300, 0.15, 'sawtooth', 0.05)
  tone(200, 0.2, 'sawtooth', 0.04, 0.05)
}

/** 客人被打到 */
export function playOuch() {
  tone(440, 0.12, 'square', 0.08)
  tone(330, 0.25, 'square', 0.08, 0.1)
}

/** 電話鈴聲（響一聲） */
export function playRing() {
  for (let i = 0; i < 4; i++) tone(i % 2 ? 1320 : 1100, 0.07, 'square', 0.05, i * 0.08)
}

/** 火災警報（叫一聲） */
export function playAlarm() {
  tone(960, 0.3, 'sawtooth', 0.05)
  tone(720, 0.3, 'sawtooth', 0.05, 0.3)
}

/** 揍人 */
export function playPunch() {
  tone(120, 0.12, 'square', 0.15)
  tone(80, 0.18, 'sine', 0.2, 0.02)
}

/** 醉客敲門：叩叩叩 */
export function playKnock() {
  for (let i = 0; i < 3; i++) tone(170, 0.07, 'square', 0.12, i * 0.16)
}

/** 滅火器噴一下 */
export function playSpray() {
  tone(3000 + Math.random() * 2000, 0.12, 'sawtooth', 0.015)
}

/** 錯誤嗶聲 */
export function playError() {
  tone(220, 0.18, 'square', 0.06)
}

/** 成功 */
export function playOk() {
  tone(660, 0.1, 'sine', 0.12)
  tone(990, 0.15, 'sine', 0.12, 0.08)
}
