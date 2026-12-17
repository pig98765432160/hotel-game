/**
 * 連擊：收下訂房單後 40 秒內辦完入住（找零、房卡都沒出錯）就算一連。
 * 連越多，客人塞的小費越多；辦太慢、找錯錢、給錯房卡就中斷（樓上的事不算）。
 */
import { useGame, type Booking } from './store'
import { useFx } from './fx'
import { useGuests, isActive } from './guests'
import { playError } from './sound'

export const COMBO_TIME = 40
const COMBO_FROM_DAY = 2
const LINES = ['手腳超快！', '櫃台之神！', '這速度是開外掛嗎', '客人看傻了', '入住流水線！']

/** 客人拿到房卡、錢也找完，出發去房間時呼叫 */
export function scoreCheckIn(b: Booking) {
  const g = useGame.getState()
  if (g.day < COMBO_FROM_DAY || b.formAt === undefined) return
  const fast = g.simTime - b.formAt <= COMBO_TIME && !b.slip
  if (!fast) {
    if (g.combo >= 1) g.showToast(`連擊中斷（停在 ${g.combo} 連）：${b.slip ? '找錢或房卡出錯了' : `超過 ${COMBO_TIME} 秒`}`)
    // 3 連以上斷掉：大門上的霓虹燈炸掉，大廳的人一起「喔——」
    if (g.combo >= 3) {
      useFx.setState({ comboBreak: { at: performance.now(), n: g.combo } })
      playError()
      const lobby = useGuests.getState().guests.filter((x) => isActive(x) || x.state === 'tourWait')
      lobby.slice(0, 3).forEach((x, i) => useGuests.getState().say(x.id, ['喔——～', '啊……斷了', '（拍手）……喔不是喔'][i], 2.5))
    }
    useGame.setState({ combo: 0 })
    return
  }
  const combo = g.combo + 1
  useGame.setState({ combo, stats: { ...g.stats, maxCombo: Math.max(g.stats.maxCombo ?? 0, combo) } })
  if (combo < 2) return
  const tip = 50 * Math.min(combo, 6)
  g.addMoney(tip, `連擊 ×${combo} 小費`)
  g.showToast(`⚡ 連擊 ×${combo}！${LINES[Math.min(combo - 2, LINES.length - 1)]} ${b.guest}塞了 $${tip} 小費`)
}
