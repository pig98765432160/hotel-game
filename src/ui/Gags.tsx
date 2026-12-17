import { useEffect, useMemo, useState } from 'react'
import { useGame } from '../store'
import { useGags } from '../gags'

/** 螢幕被噴到：幾坨水漬從上面滑下來 */
export function SplashOverlay() {
  const list = useGags((s) => s.list)
  const splashes = list.filter((g) => g.kind === 'splash')
  return (
    <>
      {splashes.map((g) => (
        <Splash key={g.id} color={g.kind === 'splash' ? g.color : '#7fc4ff'} />
      ))}
    </>
  )
}

function Splash({ color }: { color: string }) {
  const blobs = useMemo(
    () =>
      Array.from({ length: 9 }, () => ({
        left: Math.random() * 90,
        top: Math.random() * 70,
        size: 90 + Math.random() * 220,
        delay: Math.random() * 0.25,
        drip: 40 + Math.random() * 120,
      })),
    [],
  )
  return (
    <div className="splash">
      {blobs.map((b, i) => (
        <span
          key={i}
          style={{
            left: `${b.left}%`,
            top: `${b.top}%`,
            width: b.size,
            height: b.size,
            background: `radial-gradient(circle, ${color}dd 0%, ${color}aa 45%, transparent 70%)`,
            animationDelay: `${b.delay}s`,
            ['--drip' as string]: `${b.drip}px`,
          }}
        />
      ))}
    </div>
  )
}

let noteSeq = 0
/** 客訴單：每次客訴都有一張皺巴巴的單子「啪」地貼到螢幕右邊，一天下來越貼越多 */
export function ComplaintWall() {
  const log = useGame((s) => s.complaintFlash)
  const day = useGame((s) => s.day)
  const [notes, setNotes] = useState<{ id: number; text: string; rot: number; x: number; y: number }[]>([])
  useEffect(() => setNotes([]), [day])
  // 直接訂閱 store：同一幀連續好幾件客訴，React 會把更新合併，只看 log 會漏貼
  useEffect(
    () =>
      useGame.subscribe((s, prev) => {
        const f = s.complaintFlash
        if (!f || f === prev.complaintFlash) return
        const id = ++noteSeq
        setNotes((n) => [...n, { id, text: f.reason, rot: -14 + Math.random() * 28, x: Math.random() * 40, y: 90 + Math.random() * 420 }].slice(-10))
      }),
    [],
  )
  void log
  return (
    <div className="complaint-wall">
      {notes.map((n) => (
        <div key={n.id} className="cnote" style={{ right: 12 + n.x, top: n.y, ['--rot' as string]: `${n.rot}deg` }}>
          <b>客訴單</b>
          <span>{n.text}</span>
          <i>😡</i>
        </div>
      ))}
    </div>
  )
}
