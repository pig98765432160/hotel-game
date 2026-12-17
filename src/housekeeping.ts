/**
 * 房務：客人退房後房間是「待打掃」，房務阿珠一次掃一間。
 * 電腦上看得到哪幾間還沒掃好；硬把沒掃的房間給客人，客人進門會發現前一位的東西 → 客訴。
 * 急的話自己衝上樓按門口的「待打掃」牌子快速打掃，但掃得很隨便（有機會漏東西）。
 */
import { ROOMS, useGame, type Booking } from './store'

/** 阿珠掃一間要幾秒（遊戲秒，約遊戲內 1 小時） */
export const CLEAN_TIME = 28
/** 阿珠偷懶一下多花的時間 */
const SLACK_TIME = 22

const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)]

/** 沒打掃就住進去：客人發現的東西 */
const DIRTY_FINDS = [
  '床上有一隻不是我的襪子！',
  '浴缸裡有一隻黃色小鴨……還在漂',
  '枕頭底下有半包洋芋片！',
  '鏡子上用口紅寫著「我還會回來」',
  '電視停在購物台，購物車裡有三台按摩椅',
  '垃圾桶裡的便當還是溫的……',
]
/** 自己快速打掃、漏掉的東西 */
const SLOPPY_FINDS = ['床底下有一隻拖鞋……只有一隻', '毛巾摺成天鵝……但是是濕的', '枕頭套反了，算了', '浴室地上有一根很長的頭髮']
const SLACK = ['在房間裡偷看電視', '在試躺新床墊', '在跟隔壁房的阿姨聊天', '在陽台講電話']

export const hkLabel = (roomId: string) => {
  const s = useGame.getState()
  const h = s.housekeeping[roomId]
  if (!h) return null
  return h.doneAt === undefined ? '🧹 待打掃' : `🧹 阿珠打掃中・剩 ${Math.max(0, Math.ceil(h.doneAt - s.simTime))} 秒`
}

/** EventDirector 每幀呼叫：阿珠掃完一間就換下一間 */
export function tickHousekeeping() {
  const s = useGame.getState()
  const now = s.simTime
  const hk = s.housekeeping
  const rooms = Object.keys(hk)
  if (!rooms.length) return
  const cleaning = rooms.find((r) => hk[r].doneAt !== undefined)
  if (cleaning && now >= hk[cleaning].doneAt!) {
    const next = { ...hk }
    delete next[cleaning]
    useGame.setState({ housekeeping: next })
    return
  }
  if (cleaning) return
  // 先來先掃
  const first = rooms.sort((a, b) => hk[a].since - hk[b].since)[0]
  const slack = Math.random() < 0.12
  if (slack) s.showToast(`房務阿珠${pick(SLACK)}，${first} 會晚一點掃好`)
  useGame.setState({ housekeeping: { ...hk, [first]: { ...hk[first], doneAt: now + CLEAN_TIME + (slack ? SLACK_TIME : 0) } } })
}

/** 自己衝進去快速打掃：馬上好，但 40% 會漏東西 */
export function rushClean(roomId: string) {
  const s = useGame.getState()
  if (!s.housekeeping[roomId]) return
  const next = { ...s.housekeeping }
  delete next[roomId]
  const sloppy = Math.random() < 0.4
  const sleeper = sleeperIn(roomId)
  useGame.setState({ housekeeping: next, sloppy: sloppy ? [...s.sloppy, roomId] : s.sloppy.filter((r) => r !== roomId) })
  if (sleeper) s.showToast(`你把還在 ${roomId} 打呼的前一位客人連人帶棉被推到走廊，再用三分鐘鋪好床`)
  else s.showToast(sloppy ? `你用三分鐘把 ${roomId} 鋪好了……床底下那個是什麼？算了` : `你用三分鐘把 ${roomId} 鋪好了，跟新的一樣！`)
}

/** 客人進房：沒掃的、掃得隨便的會被發現 */
/** 這間待打掃的房裡，前一位客人是不是還在床上睡（照退房時間決定，畫面和客人發現的一致） */
export function sleeperIn(roomId: string) {
  const h = useGame.getState().housekeeping[roomId]
  if (!h || h.flooded) return false
  return (Math.floor(h.since * 7) + roomId.charCodeAt(0) + roomId.charCodeAt(2)) % 4 === 0
}

export function dirtyFind(b: Booking): { line: string; complaint: number } | null {
  if (b.dirty === 'dirty' && b.sleeper) return { line: pick(['床上有人！！前一個客人還在睡！？', '我掀開棉被……裡面有一個阿伯在打呼', '他醒來問我：「早餐幾點？」我才想問你是誰']), complaint: 2 }
  if (b.dirty === 'dirty') return { line: pick(DIRTY_FINDS), complaint: 1 }
  if (b.dirty === 'sloppy') return { line: pick(SLOPPY_FINDS), complaint: Math.random() < 0.5 ? 1 : 0 }
  return null
}

/** 待打掃的房間有幾間、在哪層（給待辦清單） */
export function hkSummary() {
  const s = useGame.getState()
  const rooms = Object.keys(s.housekeeping)
  if (!rooms.length) return null
  const cleaning = rooms.find((r) => s.housekeeping[r].doneAt !== undefined)
  const waiting = rooms.filter((r) => r !== cleaning)
  const floor = ROOMS.find((r) => r.id === (waiting[0] ?? cleaning))!.floorIndex
  return { rooms, cleaning, waiting, floor, left: cleaning ? Math.max(0, Math.ceil(s.housekeeping[cleaning].doneAt! - s.simTime)) : 0 }
}
