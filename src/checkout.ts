/**
 * 退房（照真的櫃台流程，誇張化）：
 * 客人下樓排隊 → 房卡放櫃台 → 點客人交回的房卡開帳單 → minibar（客人可能賴帳）、房卡弄丟、要求延後退房 → 結帳
 */
export interface MinibarLine {
  name: string
  price: number
  /** 客人說他沒用過 */
  denied?: string
  /** 實際上有沒有用（房務一查就知道） */
  used: boolean
  /** 玩家的處理：charge 照收、waive 不收、check 叫房務查 */
  decision?: 'charge' | 'waive' | 'check'
  /** 房務查完的回報 */
  report?: string
  /** 房務查的時間（performance.now 毫秒），查完才有 report */
  checkAt?: number
}

export interface Folio {
  minibar: MinibarLine[]
  /** 房卡弄丟（補卡費） */
  lostKey?: string
  /** 要求延後退房 */
  lateAsk?: string
  /** 延後退房的處理 */
  late?: 'paid' | 'free' | 'no'
  /** 延後退房收多少（這間房價的一半） */
  lateFee?: number
}

export const KEY_FEE = 200
export const LATE_FEE = 500
export const lateFeeOf = (f: Folio) => f.lateFee ?? LATE_FEE
export const HOUSEKEEPING_MS = 3500

const MINIBAR = [
  { name: '可樂', price: 60 },
  { name: '洋芋片', price: 80 },
  { name: '泡麵', price: 90 },
  { name: '啤酒', price: 120 },
  { name: '巧克力', price: 150 },
  { name: '高山冰河礦泉水', price: 380 },
  { name: '迷你香檳', price: 880 },
]
const DENY = ['那瓶本來就是空的！', '我只是拿起來看看', '是我老婆吃的，不關我的事', '那不是送的嗎？', '我睡著了，是夢遊的我吃的']
const FOUND_LIAR = ['垃圾桶裡有 3 個空罐', '枕頭底下藏著空袋子', '浴缸裡泡著空瓶', '連包裝都被折成紙鶴了', '冰箱裡塞了一張「對不起」']
const FOUND_HONEST = ['冰箱裡原封不動，是我們點錯了', '在床底下找到，沒開過', '是上一組客人吃的，抱歉抱歉']
const LOST_KEY = ['房卡……我好像丟進馬桶沖掉了', '房卡被我家狗吃了', '我拿房卡去刮冰箱的霜，斷掉了', '房卡借給隔壁房的人，他走了']
const LATE_ASK = ['可以延到下午三點嗎？我昨天喝太多了', '我的班機晚上才飛，可以下午再退嗎？', '我還沒睡飽……讓我睡到下午好不好']

const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)]

/** 退房時才產生的帳單內容 */
export function rollFolio(overnight: boolean, price = 1200): Folio {
  const n = Math.random() < 0.35 ? 0 : Math.random() < 0.6 ? 1 : Math.random() < 0.7 ? 2 : 3
  const items = [...MINIBAR].sort(() => Math.random() - 0.5).slice(0, n)
  const minibar: MinibarLine[] = items.map((it) => {
    const dispute = Math.random() < 0.35
    // 賴帳的人大多真的有吃（七成），三成是房務點錯
    return dispute ? { ...it, denied: pick(DENY), used: Math.random() < 0.7 } : { ...it, used: true }
  })
  return {
    minibar,
    lostKey: Math.random() < 0.12 ? pick(LOST_KEY) : undefined,
    lateAsk: overnight && Math.random() < 0.15 ? pick(LATE_ASK) : undefined,
    lateFee: Math.round(price / 2 / 100) * 100,
  }
}

export const housekeepingReport = (used: boolean) => (used ? `房務阿姨：「${pick(FOUND_LIAR)}」` : `房務阿姨：「${pick(FOUND_HONEST)}」`)

/** 每一行現在要收多少（還沒決定的賴帳項目算 0） */
export function lineCharge(l: MinibarLine) {
  if (!l.denied) return l.price
  if (l.decision === 'charge') return l.price
  if (l.decision === 'check' && l.report) return l.used ? l.price : 0
  return 0
}

export function folioTotal(f: Folio) {
  return f.minibar.reduce((s, l) => s + lineCharge(l), 0) + (f.lostKey ? KEY_FEE : 0) + (f.late === 'paid' ? lateFeeOf(f) : 0)
}

/** 還有沒處理的賴帳項目或延後退房請求，就不能結帳 */
export function folioPending(f: Folio) {
  return f.minibar.some((l) => l.denied && (!l.decision || (l.decision === 'check' && !l.report))) || (!!f.lateAsk && !f.late)
}
