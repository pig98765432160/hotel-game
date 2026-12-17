import { useEffect } from 'react'
import { useGame } from '../store'
import { dueTip, tipById, useTips } from '../firstTips'
import { playOk } from '../sound'
import { K, closePanelAndResume } from './HUD'

/** 每隔一下看有沒有第一次發生的狀況：有就暫停、跳小卡 */
export function FirstTipWatcher() {
  useEffect(() => {
    const t = setInterval(() => {
      const tip = dueTip()
      if (!tip) return
      useTips.getState().show(tip.id)
      useGame.getState().setPanel('tip')
      useGame.getState().setLocked(false)
      document.exitPointerLock()
    }, 250)
    return () => clearInterval(t)
  }, [])
  // 面板被別的方式關掉（Esc、Tab）：小卡也收起來
  const panel = useGame((s) => s.panel)
  useEffect(() => {
    if (panel !== 'tip' && useTips.getState().current) useTips.getState().close()
  }, [panel])
  return null
}

function done() {
  playOk()
  useTips.getState().close()
  closePanelAndResume()
}

export function FirstTipCard() {
  const id = useTips((s) => s.current)
  const off = useTips((s) => s.off)
  const tip = tipById(id)
  if (!tip) return null
  return (
    <div className="overlay tip-overlay">
      <div className="panel tip-card">
        <div className="tip-badge">第一次遇到！</div>
        <h2>
          <span className="tip-icon">{tip.icon}</span> {tip.title}
        </h2>
        <p className="tip-what">{tip.what}</p>
        <ol className="tip-steps">
          {tip.steps.map((s, i) => (
            <li key={i}>
              {s.key && <K>{s.key}</K>} {s.text}
            </li>
          ))}
        </ol>
        {tip.ifNot && <p className="tip-ifnot">⚠️ 沒處理：{tip.ifNot}</p>}
        <div className="tip-foot">
          <span className="dim small">遊戲暫停中，看完再繼續</span>
          <button className="primary" onClick={done} autoFocus>
            知道了，繼續 <K>Enter</K>
          </button>
        </div>
        <label className="dim small tip-off">
          <input type="checkbox" checked={off} onChange={(e) => useTips.getState().setOff(e.target.checked)} /> 我都會了，以後不要再跳小卡
        </label>
      </div>
    </div>
  )
}

/** 開始畫面：小卡開關、重看 */
export function TipSettings() {
  const off = useTips((s) => s.off)
  const seen = useTips((s) => s.seen.length)
  return (
    <div className="tip-settings dim small">
      <label>
        <input type="checkbox" checked={!off} onChange={(e) => useTips.getState().setOff(!e.target.checked)} /> 新狀況第一次發生時跳教學小卡
      </label>
      {seen > 0 && (
        <button className="ghost" onClick={() => useTips.getState().reset()}>
          重看小卡（已看 {seen} 張）
        </button>
      )}
    </div>
  )
}

/** Enter 關小卡（App 的按鍵處理呼叫） */
export const closeTip = done
