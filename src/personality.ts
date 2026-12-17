/**
 * 個性標籤與相鄰衝突（企劃書「個性衝突與相鄰規則」）。
 * 第 1 週開 4 個標籤，第 2 週再加 3 個；衝突值 = 基礎值 30 × 距離係數，達 24 以上當晚會接到抱怨電話。
 */
import type { Booking, RoomInfo } from './store'

export type Tag = '派對咖' | '淺眠' | '商務客' | '晨跑狂' | '帶嬰兒' | '潔癖' | '老菸槍'

/** 會吵到別人（或讓別人受不了）的一方：抱怨電話和到門口時講的話 */
export interface Offense {
  /** 被吵的人打電話來說的話 */
  call: string
  /** 待辦事項上的文字 */
  task: string
  /** 開門時講的話 */
  open: string
  /** 被勸完講的話 */
  reply: string
  /** 在「正常會吵的時段」以外打來時，抱怨的人講這句（避免晨跑狂下午被說一大早很吵） */
  offCall?: string
}

/** 遊戲時鐘的分鐘數（14:00 開始，過午夜接著算），跟 store 的 clockAt 一樣 */
const ck = (h: number, m = 0) => (h < 14 ? h + 24 : h) * 60 + m

export interface TagDef {
  /** 第幾週開始出現 */
  week: number
  notes: string[]
  greet: string[]
  conflicts: Tag[]
  /** 有的話就是會吵到別人的一方 */
  offense?: Offense
  /** 這種人通常在幾點吵（遊戲時鐘分鐘）；沒有的話隨時 */
  noiseHours?: [number, number]
  /** 出現機率權重 */
  weight: number
}

export const TAG_DEFS: Record<Tag, TagDef> = {
  派對咖: {
    week: 1,
    weight: 25,
    notes: ['朋友晚點會來找我喝一杯', '今晚想熱鬧一下', '會很晚睡'],
    greet: ['嘿！附近哪裡有夜店？', '今晚不醉不歸啦～', '房間可以放音樂吧？'],
    conflicts: ['淺眠', '商務客', '晨跑狂', '帶嬰兒'],
    offense: { call: '吵死了！', task: '太吵被投訴', open: '幹嘛啦……', reply: '好啦好啦，會小聲一點……', offCall: '大白天就在開趴！' },
    noiseHours: [ck(20), ck(0, 30)],
  },
  淺眠: {
    week: 1,
    weight: 25,
    notes: ['怕吵', '想要安靜一點的房間', '睡覺很淺'],
    greet: ['請問……房間會不會很吵？', '我一點聲音就睡不著', '有沒有安靜一點的房間？'],
    conflicts: ['派對咖', '晨跑狂'],
  },
  商務客: {
    week: 1,
    weight: 20,
    notes: ['明早 6 點要開會', '要開統編', '需要收據'],
    greet: ['這可以開統編嗎？', '明天一早要開會，麻煩快一點', '收據要寫公司抬頭'],
    conflicts: ['派對咖'],
  },
  晨跑狂: {
    week: 1,
    weight: 15,
    notes: ['早上 5 點要去晨跑', '想要爬樓梯的高樓層', '會很早起'],
    greet: ['兄弟！附近有跑步路線嗎？', '我明天 5 點就出門跑步！', '早睡早起身體好啦！'],
    conflicts: ['淺眠', '派對咖'],
    offense: { call: '一大早就在那邊砰砰砰！', task: '太吵被投訴', open: '我在暖身耶！', reply: '好啦，我出去外面跑', offCall: '隔壁在房間裡跳繩，砰砰砰！' },
    noiseHours: [ck(5), ck(6, 30)],
  },
  帶嬰兒: {
    week: 2,
    weight: 15,
    notes: ['需要嬰兒床', '寶寶 8 個月大', '不要有菸味的房間'],
    greet: ['噓……寶寶剛睡著', '請問有嬰兒床嗎？', '不好意思，推車比較佔位子'],
    conflicts: ['派對咖', '老菸槍'],
  },
  潔癖: {
    week: 2,
    weight: 15,
    notes: ['床單要換新的', '對菸味很敏感', '請多給一包濕紙巾'],
    greet: ['這個櫃台……有消毒過嗎？', '房間有人抽過菸嗎？', '我自己有帶床單'],
    conflicts: ['老菸槍'],
  },
  老菸槍: {
    week: 2,
    weight: 15,
    notes: ['要可以抽菸的房間', '會在房間抽菸', '打火機借一下'],
    greet: ['咳咳……附近哪裡可以抽菸？', '房間可以抽菸吧？', '先讓我抽一根再辦'],
    conflicts: ['潔癖', '帶嬰兒'],
    offense: { call: '整條走廊都是菸味！', task: '抽菸被投訴', open: '咳……幹嘛？', reply: '好啦好啦，我去外面抽' },
  },
}
export const TAGS = Object.keys(TAG_DEFS) as Tag[]

/** 沒有個性標籤的客人的備註 */
export const PLAIN_NOTES = ['帶了電鍋（？）', '對灰塵過敏', '在度蜜月', '沒有特別需求', '第一次來台北']

export const weekOf = (day: number) => Math.ceil(day / 7)

/** 依週數開放的標籤抽一個；約 15% 的客人沒有標籤 */
export function rollTag(day = 1): Tag | undefined {
  if (Math.random() < 0.15) return undefined
  const open = TAGS.filter((t) => TAG_DEFS[t].week <= weekOf(day))
  let r = Math.random() * open.reduce((n, t) => n + TAG_DEFS[t].weight, 0)
  for (const t of open) {
    r -= TAG_DEFS[t].weight
    if (r <= 0) return t
  }
  return open[0]
}

/**
 * 噪音電話排在什麼時候（遊戲時鐘分鐘）：照吵的那個人的習慣時段，
 * 但要落在兩邊都還住著的時間內；排不進去就在接下來一小時內隨便挑（台詞會換成 offCall）
 */
export function noiseClock(tag: Tag | undefined, now: number, stayEnd: number) {
  const lo = now + 15
  const hi = stayEnd - 20
  const win = tag ? TAG_DEFS[tag].noiseHours : undefined
  if (win) {
    const a = Math.max(lo, win[0])
    const b = Math.min(hi, win[1])
    if (a <= b) return a + Math.random() * (b - a)
  }
  return lo + Math.random() * Math.max(5, Math.min(60, hi - lo))
}
/** 現在是不是這種人平常會吵的時段 */
export function inNoiseHours(tag: Tag | undefined, clock: number) {
  const win = tag ? TAG_DEFS[tag].noiseHours : undefined
  return !win || (clock >= win[0] - 30 && clock <= win[1] + 30)
}

/** 吵人的那間的客人被抱怨時的台詞 */
export function offenseOf(tag: Tag | undefined): Offense {
  return (tag && TAG_DEFS[tag].offense) || TAG_DEFS.派對咖.offense!
}

export const BASE_CONFLICT = 30
export const NOISE_THRESHOLD = 24

/**
 * 兩間房的距離係數：左右隔壁 ×1.0、正上下方 ×0.8、同層相隔 2 間以內 ×0.4、其他 0。
 * 現在每層只有 01、02 兩間，所以同層一定是隔壁；上下要是相鄰樓層、同一個房號尾數。
 */
export function distanceFactor(a: RoomInfo, b: RoomInfo): number {
  if (a.id === b.id) return 0
  const ia = Number(a.id.slice(-2))
  const ib = Number(b.id.slice(-2))
  if (a.floorIndex === b.floorIndex) return Math.abs(ia - ib) === 1 ? 1 : Math.abs(ia - ib) <= 3 ? 0.4 : 0
  if (Math.abs(a.floorIndex - b.floorIndex) === 1 && ia === ib) return 0.8
  return 0
}

export interface Conflict {
  /** 新住進來的那組 */
  booking: Booking
  other: Booking
  value: number
  /** 吵人的那間、被吵的那間 */
  noisyRoom: string
  victimRoom: string
}

/** 把 booking 分到 roomId 時，會跟哪些已入住的客人起衝突 */
export function conflictsFor(booking: Booking, roomId: string, bookings: Booking[], rooms: RoomInfo[]): Conflict[] {
  const tag = booking.tag
  const room = rooms.find((r) => r.id === roomId)
  if (!tag || !room) return []
  const out: Conflict[] = []
  for (const other of bookings) {
    if (other.id === booking.id || !other.room || !other.tag) continue
    if (!TAG_DEFS[tag].conflicts.includes(other.tag)) continue
    const otherRoom = rooms.find((r) => r.id === other.room)
    if (!otherRoom) continue
    const value = BASE_CONFLICT * distanceFactor(room, otherRoom)
    if (value <= 0) continue
    // 吵的一方：有 offense 的那個；兩邊都會吵（派對 vs 晨跑）就算新來的
    const newIsNoisy = !!TAG_DEFS[tag].offense || !TAG_DEFS[other.tag].offense
    out.push({ booking, other, value, noisyRoom: newIsNoisy ? roomId : other.room, victimRoom: newIsNoisy ? other.room : roomId })
  }
  return out
}
