import { sleeperIn } from './housekeeping'
import { D, FIX_DEFS, type FixTarget } from './roomLayout'
import { NOISE_THRESHOLD, conflictsFor, offenseOf, weekOf, type Tag, noiseClock, inNoiseHours } from './personality'
import { clearMembers } from './members'
import { create } from 'zustand'
import { gag } from './gags'
import type { Folio } from './checkout'

export type ItemKind = 'keycard' | 'form' | 'receiver' | 'cash' | 'trash' | 'broom' | 'extinguisher' | 'towel' | 'pillow' | 'food'
/** 送物電話會要的備品 */
export type SupplyKind = 'towel' | 'pillow' | 'food'
export const SUPPLY_LABEL: Record<SupplyKind, string> = { towel: '毛巾', pillow: '枕頭', food: '宵夜外送' }
export type Vec3 = [number, number, number]

export interface Booking {
  id: string
  guestId: string
  guest: string
  /** 英文名字：分房時要在電腦上打出來 */
  en: string
  people: number
  beds: string
  nights: number
  /** 休息（不過夜）：住幾小時；有值的話時間到就當天退房 */
  restHours?: number
  /** 休息的客人哪個時間（遊戲內分鐘）要退房，拿到房卡才開始算 */
  checkoutAt?: number
  payment: '現金' | '信用卡'
  /** 個性標籤（看備註和客人說的話猜） */
  tag?: Tag
  note: string
  room: string | null
  /**
   * 要在電腦上多做一步的情況（一般客人選完房間就好）：
   * name = 訂房時名字拼錯，要照證件重打；invoice = 要開公司發票，要打統一編號
   */
  check?: { kind: 'name'; wrong: string } | { kind: 'invoice'; company: string; taxId: string }
  /** 退房帳單（客人下樓退房時才產生） */
  folio?: Folio
  /** 叫醒服務：明早幾點叫、叫到沒 */
  wake?: import('./wakeup').Wake
  /** 房間沒打掃好就給客人：dirty 完全沒掃、sloppy 玩家自己掃得很隨便 */
  dirty?: 'dirty' | 'sloppy'
  /** 硬給的髒房裡，前一位客人還在床上睡 */
  sleeper?: boolean
  /** 超賣：訂房網站把同一間賣給兩組人，這是那張訂單的編號 */
  overbook?: string
  /** 訂房網站的訂單編號（超賣的兩組各有一張） */
  orderNo?: string
  /** 答應延後退房：今天不下來，隔天下午才退房（房間隔天下午前都不能賣） */
  lateStay?: 'paid' | 'free'
  /** 延後退房的隔天：帳已經結過了，下樓只要交房卡 */
  lateDone?: boolean
  /** 收下訂房單的時間（連擊用） */
  formAt?: number
  /** 入住時出過錯（找錯錢、給錯房卡）：不算連擊 */
  slip?: boolean
  /** 遊覽車團的團員 */
  tour?: boolean
  /** 升等：free 免費升等、paid 加價升等 */
  upgraded?: 'free' | 'paid'
  /** 回頭客：之前住過幾次、上次紀錄的個性（第 2 週起訂房單才看得到） */
  member?: { visits: number; tag?: Tag }
}

/** 房型：訂房單和電腦都用這個對（跟真的飯店一樣看房型代碼） */
/** 房型：幾個人就住幾人房（key 是床位，訂房單上寫的） */
export const SINGLE_BEDS = '1 張單人床'
export const DOUBLE_BEDS = '1 張雙人床'
export const TRIPLE_BEDS = '1 張雙人床＋1 張單人床'
export const FAMILY_BEDS = '1 張雙人床＋上下舖'
export const ROOM_TYPES: Record<string, { name: string; code: string; color: string; max: number; price: number }> = {
  [SINGLE_BEDS]: { name: '單人房', code: 'SGL', color: '#6fb7ff', max: 1, price: 1200 },
  [DOUBLE_BEDS]: { name: '雙人房', code: 'DBL', color: '#ff8fb8', max: 2, price: 1800 },
  [TRIPLE_BEDS]: { name: '三人房', code: 'TPL', color: '#ffb347', max: 3, price: 2400 },
  [FAMILY_BEDS]: { name: '四人房', code: 'QUAD', color: '#7ee0a1', max: 4, price: 3200 },
}
/** 幾個人 → 床位（房型） */
export const BEDS_FOR_PEOPLE = [SINGLE_BEDS, SINGLE_BEDS, DOUBLE_BEDS, TRIPLE_BEDS, FAMILY_BEDS]
export function roomTypeOf(beds: string) {
  return ROOM_TYPES[beds] ?? ROOM_TYPES[SINGLE_BEDS]
}

/** 免費升等沒有客訴可抵時的小費 */
export const UPGRADE_TIP = 200
/** 客人原本訂的房型一晚多少 */
export function bookedPrice(b: Pick<Booking, 'beds'>) {
  return ROOMS.find((r) => r.beds === b.beds)?.price ?? 1200
}
/** 升等：房型不同、比較貴、住得下 */
export function isUpgrade(b: Pick<Booking, 'beds' | 'people'>, room: RoomInfo) {
  return !(room.beds === b.beds || room.max < b.people || room.price <= bookedPrice(b))
}
/** 加價升等：差價的一半（取整到百） */
export function upsellFee(b: Pick<Booking, 'beds'>, room: RoomInfo) {
  return Math.max(100, Math.round((room.price - bookedPrice(b)) / 2 / 100) * 100)
}

/** 訂房單上顯示的住宿時間 */
export function stayLabel(b: Booking) {
  return b.restHours ? `休息 ${b.restHours} 小時` : `${b.nights} 晚`
}

export interface Item {
  id: string
  kind: ItemKind
  label: string
  color: string
  position: Vec3
  rotation: Vec3
  held: boolean
  /** 拿在手上的順序；數字最大的在最上面 */
  heldOrder?: number
  /** 被丟出去後交給物理引擎；放回桌上就恢復靜止 */
  physics: boolean
  velocity?: Vec3
  throwId?: number
  value?: number
  /** 現金：應收多少（value 是客人實際給的錢，要找零） */
  due?: number
  /** 現金：哪位客人付的 */
  payer?: string
  /** 假鈔（第 2 週起）：收進收銀機的話，日結時整疊扣掉 */
  fake?: boolean
  booking?: Booking
  /** 房卡在鑰匙牆上的固定位置 */
  hook?: Vec3
  room?: string
  /** 房卡已經交給客人 */
  withGuest?: boolean
  /** 滅火器剩餘量 0–100 */
  charge?: number
  variant?: string
}

// ── 樓層：1F 大廳，客房在 2、3、5、6、7、8 樓（不吉利的 4 樓跳過），每層 2 間共 12 間
export const FLOORS = [
  { label: '1', y: 0 },
  { label: '2', y: 4 },
  { label: '3', y: 8 },
  { label: '5', y: 12 },
  { label: '6', y: 16 },
  { label: '7', y: 20 },
  { label: '8', y: 24 },
]
export const ROOF_Y = 28
export const ROOM_FLOORS = FLOORS.slice(1)

export function floorIndexAt(y: number) {
  let idx = 0
  FLOORS.forEach((f, i) => {
    if (y >= f.y - 0.5) idx = i
  })
  return idx
}

export interface RoomInfo {
  id: string
  floorIndex: number
  type: string
  beds: string
  max: number
  price: number
  /** 房門口（走廊這一側） */
  door: Vec3
  /** 失火時火的位置 */
  firePos: Vec3
  /** 第幾週才開放（之前是裝修中） */
  week?: number
}

/** 房內失火的位置（臥室中間） */
const FIRE_Z = D - 3.6
/**
 * 樓層越高房間越大：2F、3F 單人房；5F、6F、701 雙人房；702、801 三人房；802 四人房（第 2 週開放）。
 * 單人 4、雙人 5、三人 2、四人 1（模擬過：尖峰偶爾要升等，很少連升等都沒房）。
 */
const ROOM_PLAN: Record<string, string> = {
  '201': SINGLE_BEDS, '202': SINGLE_BEDS, '301': SINGLE_BEDS, '302': SINGLE_BEDS,
  '501': DOUBLE_BEDS, '502': DOUBLE_BEDS, '601': DOUBLE_BEDS, '602': DOUBLE_BEDS, '701': DOUBLE_BEDS,
  '702': TRIPLE_BEDS, '801': TRIPLE_BEDS,
  '802': FAMILY_BEDS,
}
export const ROOMS: RoomInfo[] = ROOM_FLOORS.flatMap((f, i) =>
  (['01', '02'] as const).map((n) => {
    const id = `${f.label}${n}`
    const beds = ROOM_PLAN[id]
    const t = ROOM_TYPES[beds]
    const left = n === '01'
    return {
      id,
      floorIndex: i + 1,
      type: t.name,
      beds,
      max: t.max,
      price: t.price,
      door: (left ? [-4.5, f.y, -3.85] : [1.5, f.y, -3.85]) as Vec3,
      firePos: (left ? [-6.9, f.y, FIRE_Z] : [0.6, f.y, FIRE_Z]) as Vec3,
      ...(beds === FAMILY_BEDS ? { week: 2 } : {}),
    }
  }),
)

// ── 時間：一天 = 遊戲內 14:00 到隔天 11:00（21 小時），真實時間 8 分鐘
export const DAY_START_MIN = 14 * 60
const DAY_LENGTH_MIN = 21 * 60
export const DAY_END_MIN = DAY_START_MIN + DAY_LENGTH_MIN
const DAY_REAL_SECONDS = 8 * 60
export const GAME_MIN_PER_SECOND = DAY_LENGTH_MIN / DAY_REAL_SECONDS
/** 遊戲時鐘（分鐘，從當天 0 點算）：某個鐘點；h < 14 算隔天 */
export const clockAt = (h: number, m = 0) => (h < 14 ? h + 24 : h) * 60 + m
/** 半夜（01:00–06:45）大廳沒事時快轉幾倍 */
export const NIGHT_FF = 5
export const NIGHT_FROM = clockAt(1)
export const NIGHT_TO = clockAt(6, 45)
/** 住過夜的客人隔天早上 07:00–10:45 之間下樓退房 */
/** 被叫醒後要趕著出門的時間（晨跑的人跑完還會回來睡，不算） */
export const wakeLeave = (b: { wake?: { at: number }; note: string }) => (b.wake && !/晨跑/.test(b.note) ? b.wake.at : undefined)
/** 早上退房時間；有 Morning Call 的人叫醒後 20–60 分鐘下樓（趕車的人不會睡到 10 點） */
export const morningCheckout = (wakeAt?: number) =>
  wakeAt !== undefined ? wakeAt + 20 + Math.floor(Math.random() * 40) : clockAt(7) + Math.floor(Math.random() * 225)

// ── 升級
export interface Upgrades {
  speed: number
  capacity: number
  extinguisher: number
  sprinkler: number
  coffee: number
  training: number
  mei: number
}
export type UpgradeKey = keyof Upgrades

export const UPGRADE_DEFS: { key: UpgradeKey; name: string; desc: string; costs: number[]; group: '自己' | '設備' | '員工' }[] = [
  { key: 'speed', name: '好穿的跑鞋', desc: '移動速度每級 +15%', costs: [800, 1500, 2500], group: '自己' },
  { key: 'capacity', name: '托盤', desc: '一次可以多拿一樣東西', costs: [1000, 2000], group: '自己' },
  { key: 'extinguisher', name: '高壓滅火器', desc: '噴得更遠、滅火速度 +60%', costs: [1200], group: '設備' },
  { key: 'sprinkler', name: '自動灑水器', desc: '失火時火不會變大，還會慢慢變小', costs: [3000], group: '設備' },
  { key: 'coffee', name: '大廳咖啡機', desc: '排隊客人的耐心 +30%', costs: [1500], group: '設備' },
  { key: 'training', name: '阿雷職前訓練', desc: '阿雷偷懶的機率減半', costs: [1000], group: '員工' },
  { key: 'mei', name: '雇用工讀生小美', desc: '手腳很快、從不偷懶，但只會接電話和收錢', costs: [4000], group: '員工' },
]

export interface DayStats {
  /** 今天最長的連環出包 */
  maxChain?: number
  maxCombo?: number
  income: number
  served: number
  angry: number
  complaints: number
  firesOut: number
  firesFailed: number
  /** 個性衝突次數 */
  conflicts: number
  /** 收進收銀機的假鈔總額，日結時扣掉 */
  fake: number
  log: string[]
}
const emptyStats = (): DayStats => ({ income: 0, served: 0, angry: 0, complaints: 0, firesOut: 0, firesFailed: 0, conflicts: 0, fake: 0, log: [], maxChain: 0, maxCombo: 0 })

/** 連環出包的掛勾（chain.ts 會填）：任務逾時、消防隊噴完水 */
export const taskHooks: { expired?: (t: RoomTask) => void; firemen?: (room: string, chain?: number) => void } = {}

export interface RoomTask {
  id: string
  room: string
  text: string
  /** 要點房間裡哪個東西才算處理好 */
  target: FixTarget
  deadline: number
  /** 逾時會怎樣：fire = 那間房失火（烤肉） */
  onExpire?: 'fire'
  /** target 是 door 時：送物要拿什麼；沒有就是去敲門警告 */
  need?: SupplyKind
  /** 電話裡說了「馬上到」：多 45 秒，但遲到的話客訴加倍 */
  promised?: boolean
  /** 從電話來的任務（可以說馬上到、派阿雷） */
  fromCall?: boolean
  /** 連環出包的第幾環（第一個出包不寫） */
  chain?: number
  /** 噪音任務：被吵的是哪間 */
  victim?: string
}

/** 衝突夠大，晚點被吵的那間會打電話來抱怨 */
export interface NoiseCall {
  /** 遊戲時鐘幾分打來 */
  at: number
  victim: string
  noisy: string
}

export interface Fire {
  /** 連環出包的第幾環 */
  chain?: number
  id: string
  room: string
  floorIndex: number
  pos: Vec3
  hp: number
  deadline: number
}

// ── 房卡牆：櫃台後方牆上，上排 6F、下排 2F，每排 x01、x02
const KEY_COLORS = ['#e4572e', '#2e86ab']
/** 房卡架在櫃台正後方（轉身就拿得到），掛鉤所在的 z */
/** 前兩天只做櫃台：從這天開始才有客房電話、噪音、烤肉、失火 */
export const ROOM_WORK_DAY = 3
export const KEY_Z = -5.0
export function keyHook(floorIndex: number, roomIndex: number): Vec3 {
  // floorIndex：0 = 2F … 5 = 8F
  return [-0.14 + roomIndex * 0.34, 0.86 + floorIndex * 0.155, KEY_Z]
}
export const HUNG: Vec3 = [Math.PI / 2, 0, 0]

const keyItems: Item[] = ROOM_FLOORS.flatMap((f, fi) =>
  [0, 1].map((ri) => {
    const room = `${f.label}0${ri + 1}`
    const hook = keyHook(fi, ri)
    return { id: `key-${room}`, kind: 'keycard' as const, label: `${room} 房卡`, color: KEY_COLORS[ri], position: hook, rotation: HUNG, held: false, physics: false, hook, room }
  }),
)

const extinguishers: Item[] = FLOORS.map((f) => ({
  id: `ext-${f.label}`,
  kind: 'extinguisher' as const,
  label: '滅火器',
  color: '#d62828',
  position: [-6.9, f.y + 0.29, -3.73] as Vec3,
  rotation: [0, 0, 0] as Vec3,
  held: false,
  physics: false,
  charge: 100,
}))

const TRASH_KINDS = [
  { variant: 'paper', label: '紙團', color: '#f1f1f1' },
  { variant: 'can', label: '空鋁罐', color: '#d63b3b' },
  { variant: 'banana', label: '香蕉皮', color: '#f2d64b' },
] as const
/** 一開始大廳只有一團紙，其他垃圾是客人走過去時亂丟的 */
const trash: Item[] = [{ id: 'trash-1', kind: 'trash', variant: 'paper', label: '紙團', color: '#f1f1f1', position: [2.4, 0.1, 1.2], rotation: [0, 0, 0], held: false, physics: false }]

export const CRADLE: { position: Vec3; rotation: Vec3 } = { position: [1.35, 1.165, -3.3], rotation: [0, 0, 0] }

const startItems: Item[] = [
  ...keyItems,
  ...extinguishers,
  ...trash,
  { id: 'receiver', kind: 'receiver', label: '電話聽筒', color: '#2b2b2b', position: CRADLE.position, rotation: CRADLE.rotation, held: false, physics: false },
]

export const isOnCounter = (i: Item) =>
  !i.held && !i.physics && !i.withGuest && i.position[1] > 1.05 && i.position[1] < 1.3 && Math.abs(i.position[0]) < 3.1 && i.position[2] > -3.66 && i.position[2] < -2.94

export type Panel = 'bookings' | 'computer' | 'register' | 'minigame' | 'checkout' | 'dayEnd' | 'tip' | null

interface GameState {
  locked: boolean
  /** 滑鼠靈敏度倍率，存在瀏覽器裡 */
  sensitivity: number
  setSensitivity: (v: number) => void
  panel: Panel
  /** 正在辦退房的客人 */
  checkoutGuest: string | null
  /** 連環出包跳字 */
  chainFlash: { n: number; text: string; headline: string; at: number } | null
  /** 連擊：連續幾組入住又快又沒出錯 */
  combo: number
  /** 待打掃的房間：since 退房時間，doneAt 阿珠掃完的時間（還沒開始掃就沒有） */
  housekeeping: Record<string, { since: number; doneAt?: number; flooded?: boolean }>
  /** 玩家自己快速打掃、漏了東西的房間 */
  sloppy: string[]
  day: number
  clockMin: number
  simTime: number
  /** 半夜沒事做時時鐘快轉（GuestDirector 每幀判斷） */
  fastForward: boolean
  money: number
  items: Item[]
  bookings: Booking[]
  latestBookingId: string | null
  upgrades: Upgrades
  stats: DayStats
  phone: { ringing: boolean; caller: string | null; until: number; lastRing: number; noisy?: string }
  /** 剛接起來的電話：畫面上的來電卡（按 1 馬上到、按 2 派阿雷），到 until 消失 */
  callCard: { taskId: string; by: string; until: number } | null
  /** 正在玩的修理小遊戲 */
  minigame: { taskId: string; target: FixTarget } | null
  noiseQueue: NoiseCall[]
  tasks: RoomTask[]
  fire: Fire | null
  hoverText: string | null
  hoverId: string | null
  teleportTo: Vec3 | null
  toast: string | null
  registerPulse: number
  /** 最近一次客訴（畫面中間跳出提示用） */
  complaintFlash: { reason: string; n: number; at: number } | null
  setLocked: (v: boolean) => void
  setPanel: (p: Panel) => void
  simRunning: () => boolean
  tick: (dt: number) => void
  setHover: (id: string | null, text: string | null) => void
  capacity: () => number
  heldItems: () => Item[]
  held: () => Item | undefined
  pickUp: (id: string) => boolean
  place: (position: Vec3, rotation: Vec3) => void
  throwHeld: (position: Vec3, velocity: Vec3) => void
  /** 客人走過去亂丟垃圾（地上太多就不丟） */
  litter: (x: number, z: number) => void
  /** 丟出去的東西打到人：垃圾直接不見 */
  itemHitPerson: (itemId: string) => void
  removeItem: (id: string) => void
  addItems: (items: Item[]) => void
  updateItem: (id: string, patch: Partial<Item>) => void
  collectForm: (id: string) => Booking | undefined
  /** 這間房能不能給這位客人（不能的話回傳原因） */
  /** upgrade：玩家選了升等，房型不同但比較好也可以 */
  roomProblem: (bookingId: string, roomId: string, upgrade?: boolean) => string | null
  /** mode：升等方式（免費只收原房型的錢；加價多收一點） */
  assignRoom: (bookingId: string, roomId: string, mode?: 'free' | 'paid') => string | null
  checkOut: (bookingId: string) => void
  deposit: (itemId?: string) => number
  /** 在收銀機找零：given = 找給客人的錢。找錯會客訴或賠錢 */
  settleCash: (itemId: string, given: number) => ChangeResult
  addMoney: (amount: number, reason?: string) => void
  addComplaint: (n: number, reason: string) => void
  /** noisy：這通是噪音抱怨，吵的是哪間 */
  ring: (caller: string, noisy?: string) => void
  /** 從備品櫃拿一個備品到手上 */
  takeSupply: (kind: SupplyKind) => boolean
  answerCall: (by: string) => void
  /** 跟客人說「馬上到」：任務多 45 秒（每件一次） */
  promiseTask: (id: string) => void
  resolveTask: (id: string) => void
  startFire: (roomId: string) => void
  damageFire: (amount: number) => void
  buy: (key: UpgradeKey) => boolean
  endDay: () => void
  /** 收到假鈔（日結時扣） */
  noteFake: (amount: number, payer?: string) => void
  startNextDay: () => void
  /** 讀存檔（只在開始遊戲前用）：天數、資金、升級 */
  loadSave: () => void
  requestTeleport: (to: Vec3) => void
  clearTeleport: () => void
  showToast: (text: string) => void
}

let toastTimer: ReturnType<typeof setTimeout> | undefined
let throwCounter = 0
let heldCounter = 0
let idCounter = 0
export const newId = (p: string) => `${p}-${++idCounter}`

const TASK_TIME = 120
/** 送物 90 秒、噪音 60 秒（企劃書電話任務表） */
const DELIVER_TIME = 90
const NOISE_TIME = 60
const FIRE_TIME = 75
const RING_TIME = 25
/** 說「馬上到」多給的秒數 */
export const PROMISE_EXTRA = 45
const CALL_CARD_TIME = 9

/** 假鈔機率：第 2 週 5%、第 3 週 8%、第 4 週起 12% */
export function fakeRate(day: number) {
  const w = weekOf(day)
  return w < 2 ? 0 : w === 2 ? 0.05 : w === 3 ? 0.08 : 0.12
}

/** 客人付現金：整疊放在櫃台上，通常給整數大鈔，要找零 */
export function cashPile(total: number, payer: string, fake = false): Item {
  const r = Math.random()
  let paid = r < 0.15 ? total : Math.ceil(total / 1000) * 1000
  if (paid === total && r >= 0.15) paid += r < 0.6 ? 1000 : 500
  return {
    id: newId('cash'),
    kind: 'cash',
    label: `${payer}的現金 $${paid.toLocaleString()}`,
    // 假鈔顏色稍微偏黃、沒有金色防偽條（按 E 拿近看比較看得出來）
    color: fake ? '#b7c79a' : '#9cc7a4',
    position: [0.15, 1.11, -3.12],
    rotation: [0, Math.random() - 0.5, 0],
    held: false,
    physics: false,
    value: paid,
    due: total,
    payer,
    fake,
  }
}

/** 找零結果 */
export type ChangeResult = { ok: true } | { ok: false; diff: number }

export const useGame = create<GameState>((set, get) => ({
  locked: false,
  sensitivity: Number(localStorage.getItem('sensitivity')) || 0.8,
  setSensitivity: (v) => {
    localStorage.setItem('sensitivity', String(v))
    set({ sensitivity: v })
  },
  panel: null,
  // 測試用：網址加 ?day=8 可以直接從第 8 天開始
  day: Math.max(1, Number(new URLSearchParams(location.search).get('day')) || 1),
  clockMin: DAY_START_MIN,
  simTime: 0,
  checkoutGuest: null,
  chainFlash: null,
  combo: 0,
  housekeeping: {},
  sloppy: [],
  fastForward: false,
  money: 0,
  items: startItems,
  bookings: [],
  latestBookingId: null,
  upgrades: { speed: 0, capacity: 0, extinguisher: 0, sprinkler: 0, coffee: 0, training: 0, mei: 0 },
  stats: emptyStats(),
  phone: { ringing: false, caller: null, until: 0, lastRing: 0 },
  callCard: null,
  minigame: null,
  noiseQueue: [],
  tasks: [],
  fire: null,
  hoverText: null,
  hoverId: null,
  teleportTo: null,
  toast: null,
  registerPulse: 0,
  complaintFlash: null,

  setLocked: (v) => set({ locked: v }),
  setPanel: (p) => set({ panel: p }),
  /** 訂房電腦、小遊戲、帳單開著時間照走（壓力！）；收銀機、暫停畫面、每日結算會停 */
  simRunning: () => get().locked || get().panel === 'computer' || get().panel === 'minigame' || get().panel === 'checkout',
  tick: (dt) => {
    const s = get()
    const simTime = s.simTime + dt
    const clockMin = Math.min(s.clockMin + dt * GAME_MIN_PER_SECOND * (s.fastForward ? NIGHT_FF : 1), DAY_END_MIN)
    set({ simTime, clockMin })

    // 電話沒人接
    if (s.phone.ringing && simTime > s.phone.until) {
      set({ phone: { ...s.phone, ringing: false } })
      get().addComplaint(1, `${s.phone.caller} 打電話沒人接`)
      get().showToast(`電話沒人接，${s.phone.caller} 客訴！`)
    }
    // 客房任務逾時
    const expired = s.tasks.filter((t) => simTime > t.deadline)
    if (expired.length) {
      const hadFire = !!s.fire
      set({ tasks: get().tasks.filter((t) => simTime <= t.deadline) })
      // 外送涼掉了：袋子收掉
      const cold = expired.filter((t) => t.need === 'food').map((t) => t.room)
      if (cold.length) set({ items: get().items.filter((i) => !(i.kind === 'food' && cold.includes(i.room ?? ''))) })
      expired.forEach((t) => {
        if (t.promised) get().addComplaint(2, `${t.room}：說「馬上到」結果根本沒來（${t.text}）`)
        else get().addComplaint(1, `${t.room}「${t.text}」沒人處理`)
        if (t.onExpire === 'fire' && !get().fire) {
          get().startFire(t.room)
          get().showToast(`${t.room} 烤肉烤到失火了！快拿滅火器！`)
        }
        taskHooks.expired?.(t)
      })
      if (!expired.some((t) => t.onExpire === 'fire') && (hadFire || !get().fire)) get().showToast(expired[0].promised ? `${expired[0].room}：「你不是說馬上到嗎？！」客訴 ×2` : `${expired[0].room} 等太久，客訴！`)
    }
    // 火災：變大或被灑水器壓小；時間到消防隊出動
    if (s.fire) {
      const grow = s.upgrades.sprinkler ? -4 : 3
      const hp = Math.min(300, s.fire.hp + grow * dt)
      if (hp <= 0) {
        set({ fire: null, stats: { ...get().stats, firesOut: get().stats.firesOut + 1 } })
        get().showToast('灑水器把火滅了')
      } else if (simTime > s.fire.deadline) {
        const st = get().stats
        set({ fire: null, money: get().money - 3000, stats: { ...st, firesFailed: st.firesFailed + 1, log: [...st.log, `${s.fire.room} 火災由消防隊撲滅，罰款 $3,000`] } })
        get().addComplaint(2, `${s.fire.room} 失火太久，消防隊把大廳噴成游泳池`)
        get().showToast(`消防隊到場！火在 ${s.fire.room}，他們先把大廳噴了一輪……罰款 $3,000`)
        gag({ kind: 'firemen', room: s.fire.room })
        taskHooks.firemen?.(s.fire.room, s.fire.chain)
      } else set({ fire: { ...s.fire, hp } })
    }
    if (clockMin >= DAY_END_MIN && get().panel !== 'dayEnd') get().endDay()
  },
  setHover: (id, text) => {
    if (get().hoverId !== id || get().hoverText !== text) set({ hoverId: id, hoverText: text })
  },

  capacity: () => 1 + get().upgrades.capacity,
  heldItems: () =>
    get()
      .items.filter((i) => i.held)
      .sort((a, b) => (a.heldOrder ?? 0) - (b.heldOrder ?? 0)),
  held: () => get().heldItems().at(-1),
  pickUp: (id) => {
    if (get().heldItems().length >= get().capacity()) return false
    set({ items: get().items.map((i) => (i.id === id ? { ...i, held: true, physics: false, heldOrder: ++heldCounter } : i)) })
    if (id === 'receiver' && get().phone.ringing) get().answerCall('你')
    return true
  },
  place: (position, rotation) => {
    const top = get().held()
    if (!top) return
    set({ items: get().items.map((i) => (i === top ? { ...i, held: false, physics: false, position, rotation } : i)) })
  },
  throwHeld: (position, velocity) => {
    const top = get().held()
    if (!top) return
    throwCounter++
    set({ items: get().items.map((i) => (i === top ? { ...i, held: false, physics: true, position, rotation: [0, 0, 0], velocity, throwId: throwCounter } : i)) })
  },
  litter: (x, z) => {
    const loose = get().items.filter((i) => i.kind === 'trash' && !i.held)
    if (loose.length >= 6) return
    const t = TRASH_KINDS[Math.floor(Math.random() * TRASH_KINDS.length)]
    const item: Item = { id: newId('trash'), kind: 'trash', variant: t.variant, label: t.label, color: t.color, position: [x, t.variant === 'banana' ? 0.04 : 0.1, z], rotation: [0, Math.random() * 6, 0], held: false, physics: false }
    set({ items: [...get().items, item] })
  },
  itemHitPerson: (itemId) => {
    if (get().items.find((i) => i.id === itemId)?.kind === 'trash') setTimeout(() => get().removeItem(itemId), 0)
  },
  removeItem: (id) => set({ items: get().items.filter((i) => i.id !== id) }),
  addItems: (items) => set({ items: [...get().items, ...items] }),
  updateItem: (id, patch) => set({ items: get().items.map((i) => (i.id === id ? { ...i, ...patch } : i)) }),

  collectForm: (id) => {
    const item = get().items.find((i) => i.id === id)
    if (!item?.booking) return undefined
    const booking = { ...item.booking, formAt: get().simTime }
    set({ items: get().items.filter((i) => i.id !== id), bookings: [...get().bookings, booking], latestBookingId: booking.id })
    return booking
  },
  roomProblem: (bookingId, roomId, upgrade) => {
    const s = get()
    const booking = s.bookings.find((b) => b.id === bookingId)
    if (!booking) return '找不到這張訂房單'
    if (booking.room) return `這位客人已經分配到 ${booking.room} 了`
    if (roomId === '404') return '404 Not Found：這個房間不存在……吧？'
    if (s.fire?.room === roomId) return '這間正在失火！先滅火再說'
    const room = ROOMS.find((r) => r.id === roomId)
    if (!room) return `沒有 ${roomId} 這個房號`
    if (room.week && weekOf(s.day) < room.week) return `${roomId} 還在裝修，第 ${room.week} 週開放`
    const occupant = s.bookings.find((b) => b.room === roomId)
    if (occupant) return `${roomId} 已經有人住了（${occupant.guest}）`
    if (booking.people > room.max) return `人數超過：${roomId} 最多住 ${room.max} 人`
    if (booking.beds !== room.beds && !(upgrade && isUpgrade(booking, room))) return `床位不符：客人要「${booking.beds}」，${roomId} 是「${room.beds}」`
    return null
  },
  assignRoom: (bookingId, roomId, mode) => {
    const problem = get().roomProblem(bookingId, roomId, !!mode)
    if (problem) return problem
    const s = get()
    const booking = s.bookings.find((b) => b.id === bookingId)!
    const room = ROOMS.find((r) => r.id === roomId)!
    // 升等：照原本訂的房型收錢（加價升等再多收差價的一半）
    const nightly = !mode ? room.price : bookedPrice(booking) + (mode === 'paid' ? upsellFee(booking, room) : 0)
    const total = booking.restHours ? Math.round((nightly * 0.5) / 100) * 100 : nightly * booking.nights
    const dirty = s.housekeeping[roomId] ? 'dirty' : s.sloppy.includes(roomId) ? 'sloppy' : undefined
    const housekeeping = { ...s.housekeeping }
    delete housekeeping[roomId]
    const sleeper = dirty === 'dirty' && sleeperIn(roomId)
    set({ bookings: s.bookings.map((b) => (b.id === bookingId ? { ...b, room: roomId, upgraded: mode, dirty, sleeper } : b)), housekeeping, sloppy: s.sloppy.filter((r) => r !== roomId) })
    if (mode === 'free' && booking.tour) {
      get().showToast(`${booking.guest}（團員）升等到 ${roomId}：團費照合約價月結`)
    } else if (mode === 'free') {
      // 免費升等的客人很開心：幫你寫好評抵一件客訴；沒有客訴可抵就給小費
      const st = get().stats
      if (st.complaints > 0) {
        set({ stats: { ...st, complaints: st.complaints - 1, log: [...st.log, `${booking.guest} 免費升等到 ${roomId}，寫了好評（客訴 -1）`] } })
        get().showToast(`${booking.guest} 升等超開心，上網寫了好評：客訴 -1`)
      } else {
        get().addMoney(UPGRADE_TIP, `${booking.guest} 升等小費`)
        get().showToast(`${booking.guest} 升等超開心，塞了 $${UPGRADE_TIP} 小費給你`)
      }
    }
    // 個性衝突：住隔壁或上下樓會吵，晚點被吵的那間打電話來
    const hits = conflictsFor(booking, roomId, s.bookings, ROOMS)
    if (hits.length && s.day >= ROOM_WORK_DAY) {
      const st = get().stats
      const log = hits.map((h) => `個性衝突：${roomId} ${booking.tag} ↔ ${h.other.room} ${h.other.tag}（衝突值 ${h.value}）`)
      // 兩邊客人什麼時候會走：休息的看幾小時，過夜的最早早上 7 點退房，住兩晚的撐到今天結束
      const stayEnd = (b: Booking) => (b.restHours ? (b.checkoutAt ?? s.clockMin + b.restHours * 60) : b.nights <= 1 ? clockAt(7) : DAY_END_MIN)
      const me = { ...booking, room: roomId }
      const calls = hits
        .filter((h) => h.value >= NOISE_THRESHOLD)
        .map((h) => {
          const noisy = h.noisyRoom === roomId ? me : h.other
          const victim = h.victimRoom === roomId ? me : h.other
          return { at: noiseClock(noisy.tag, s.clockMin, Math.min(stayEnd(noisy), stayEnd(victim))), victim: h.victimRoom, noisy: h.noisyRoom }
        })
      set({ stats: { ...st, conflicts: st.conflicts + hits.length, log: [...st.log, ...log] }, noiseQueue: [...get().noiseQueue, ...calls] })
    }
    if (booking.payment === '現金') {
      const pile = cashPile(total, booking.guest, Math.random() < fakeRate(s.day))
      get().addItems([pile])
    } else if (booking.tour) {
      // 團費旅行社月結：櫃台不收錢，帳記在旅行社
      get().addMoney(total, `${booking.guest} 團費（旅行社月結）`)
      get().showToast(`${booking.guest} 團費旅行社月結，記帳 +$${total.toLocaleString()}`)
    } else {
      get().addMoney(total, `${booking.guest} 刷卡`)
      get().showToast(`${booking.guest} 刷卡 +$${total.toLocaleString()}`)
    }
    return null
  },
  checkOut: (bookingId) => {
    const s = get()
    const b = s.bookings.find((x) => x.id === bookingId)
    if (!b) return
    const bookings = s.bookings.filter((x) => x.id !== bookingId)
    // 房卡還回來，放在櫃台上等你掛回去
    const items = s.items.map((i) =>
      i.kind === 'keycard' && i.room === b.room && i.withGuest
        ? { ...i, withGuest: false, held: false, physics: false, position: [-0.9 + Math.random() * 0.4, 1.104, -3.45] as Vec3, rotation: [0, Math.random(), 0] as Vec3 }
        : i,
    )
    const housekeeping = b.room ? { ...s.housekeeping, [b.room]: { since: s.simTime } } : s.housekeeping
    // 人走了：那間的待辦（外送、送物、噪音……）一起清掉，外送袋也收掉，不會留給下一位客人
    const tasks = s.tasks.filter((t) => t.room !== b.room)
    const left = items.filter((i) => !(i.kind === 'food' && !i.held && i.room === b.room))
    set({ bookings, items: left, tasks, housekeeping, latestBookingId: s.latestBookingId === bookingId ? (bookings.at(-1)?.id ?? null) : s.latestBookingId })
  },
  settleCash: (itemId, given) => {
    const item = get().items.find((i) => i.id === itemId)
    if (!item || item.kind !== 'cash') return { ok: true }
    const paid = item.value ?? 0
    const due = item.due ?? paid
    const change = paid - due
    set({ items: get().items.filter((i) => i !== item), registerPulse: performance.now() })
    // 收進來的錢 = 客人給的 − 找出去的；假鈔日結時才發現
    get().addMoney(paid - given)
    if (item.fake) get().noteFake(paid, item.payer)
    if (given === change) return { ok: true }
    // 找錯錢：這位客人的入住不算連擊
    set({ bookings: get().bookings.map((b) => (b.guest === item.payer && !b.checkoutAt ? { ...b, slip: true } : b)) })
    if (given < change) get().addComplaint(1, `${item.payer ?? '客人'}：錢找錯了，少找我 $${change - given}！`)
    return { ok: false, diff: given - change }
  },
  deposit: (itemId) => {
    const item = itemId ? get().items.find((i) => i.id === itemId) : get().items.find((i) => i.held && i.kind === 'cash' && i === get().held())
    if (!item || item.kind !== 'cash') return 0
    const value = item.due ?? item.value ?? 0
    set({ items: get().items.filter((i) => i !== item), registerPulse: performance.now() })
    get().addMoney(value)
    if (item.fake) get().noteFake(value, item.payer)
    return value
  },
  addMoney: (amount) => set({ money: get().money + amount, stats: { ...get().stats, income: get().stats.income + amount } }),
  addComplaint: (n, reason) => {
    const st = get().stats
    set({ stats: { ...st, complaints: st.complaints + n, log: [...st.log, reason] }, complaintFlash: { reason, n, at: performance.now() } })
  },

  ring: (caller, noisy) => set({ phone: { ringing: true, caller, until: get().simTime + RING_TIME, lastRing: get().simTime, noisy } }),
  takeSupply: (kind) => {
    if (get().heldItems().length >= get().capacity()) return false
    const item: Item = { id: newId(kind), kind, label: SUPPLY_LABEL[kind], color: kind === 'towel' ? '#f4f1ea' : '#ffffff', position: [3.9, 1.2, KEY_Z + 0.2], rotation: [0, 0, 0], held: false, physics: false }
    get().addItems([item])
    return get().pickUp(item.id)
  },
  answerCall: (by) => {
    const s = get()
    const card = (taskId: string) => set({ callCard: { taskId, by, until: get().simTime + CALL_CARD_TIME } })
    if (!s.phone.ringing || !s.phone.caller) return
    const caller = s.phone.caller
    const hangUp = { ...s.phone, ringing: false, noisy: undefined }
    // 抱怨電話（吵、菸味）：去那間開門勸他
    if (s.phone.noisy) {
      const noisyTag = s.bookings.find((b) => b.room === s.phone.noisy)?.tag
      const offense = offenseOf(noisyTag)
      // 不在這種人平常吵的時段：換一句講得通的
      const call = inNoiseHours(noisyTag, s.clockMin) ? offense.call : (offense.offCall ?? offense.call)
      const task: RoomTask = { id: newId('task'), room: s.phone.noisy, text: offense.task, target: 'door', deadline: s.simTime + NOISE_TIME, fromCall: true, victim: caller }
      set({ phone: hangUp, tasks: [...s.tasks, task] })
      card(task.id)
      get().showToast(`${caller}：「${s.phone.noisy} ${call}」`)
      return
    }
    // 送物（毛巾、枕頭）：去 1F 備品櫃拿
    if (Math.random() < 0.4) {
      const need: SupplyKind = Math.random() < 0.55 ? 'towel' : 'pillow'
      const task: RoomTask = { id: newId('task'), room: caller, text: `要一個${SUPPLY_LABEL[need]}`, target: 'door', need, deadline: s.simTime + DELIVER_TIME, fromCall: true }
      set({ phone: hangUp, tasks: [...s.tasks, task] })
      card(task.id)
      get().showToast(`${caller}：「可以給我一個${SUPPLY_LABEL[need]}嗎？」`)
      return
    }
    const pool = FIX_DEFS.filter((d) => d.phone !== false)
    const def = pool[Math.floor(Math.random() * pool.length)]
    const task: RoomTask = { id: newId('task'), room: caller, text: def.text, target: def.target, deadline: s.simTime + TASK_TIME, fromCall: true }
    set({ phone: hangUp, tasks: [...s.tasks, task] })
    card(task.id)
    get().showToast(`${task.room}：「${def.text}」`)
  },
  promiseTask: (id) => {
    const t = get().tasks.find((x) => x.id === id)
    if (!t || t.promised) return
    set({ tasks: get().tasks.map((x) => (x.id === id ? { ...x, promised: true, deadline: x.deadline + PROMISE_EXTRA } : x)), callCard: null })
    get().showToast(`你：「${t.room} 您好，馬上到！」（多 ${PROMISE_EXTRA} 秒，遲到的話客訴加倍）`)
  },
  resolveTask: (id) => {
    const t = get().tasks.find((x) => x.id === id)
    if (!t) return
    set({ tasks: get().tasks.filter((x) => x.id !== id) })
    if (t.target === 'door' && !t.need) return
    if (t.target === 'grill') {
      get().addMoney(500)
      get().showToast(`沒收 ${t.room} 的烤肉爐，加收清潔費 $500`)
      return
    }
    const tip = 100 + Math.floor(Math.random() * 4) * 100
    get().addMoney(tip)
    get().showToast(`小費 +$${tip}`)
  },

  startFire: (roomId) => {
    const room = ROOMS.find((r) => r.id === roomId)
    if (!room || get().fire) return
    set({ fire: { id: newId('fire'), room: roomId, floorIndex: room.floorIndex, pos: room.firePos, hp: 60, deadline: get().simTime + FIRE_TIME } })
    get().showToast(`火災警報！${FLOORS[room.floorIndex].label}F ${roomId} 失火了，快拿滅火器！`)
  },
  damageFire: (amount) => {
    const f = get().fire
    if (!f) return
    const hp = f.hp - amount
    if (hp <= 0) {
      set({ fire: null, stats: { ...get().stats, firesOut: get().stats.firesOut + 1 } })
      get().addMoney(500)
      get().showToast(`火滅了！${f.room} 的客人感謝你，獎金 $500`)
    } else set({ fire: { ...f, hp } })
  },

  buy: (key) => {
    const def = UPGRADE_DEFS.find((d) => d.key === key)
    const level = get().upgrades[key]
    const cost = def?.costs[level]
    if (cost === undefined || get().money < cost) return false
    set({ money: get().money - cost, upgrades: { ...get().upgrades, [key]: level + 1 } })
    return true
  },

  noteFake: (amount, payer) => {
    const st = get().stats
    set({ stats: { ...st, fake: st.fake + amount, log: [...st.log, `收到 ${payer ?? '客人'} 的假鈔 $${amount.toLocaleString()}`] } })
  },
  endDay: () => {
    // 日結對帳：假鈔整疊作廢
    const st = get().stats
    if (st.fake) set({ money: get().money - st.fake, stats: { ...st, income: st.income - st.fake } })
    set({ panel: 'dayEnd', fire: null, tasks: [], callCard: null, phone: { ...get().phone, ringing: false } })
    if (document.pointerLockElement) document.exitPointerLock()
  },
  startNextDay: () => {
    // 住滿天數的客人退房，房卡回到櫃台
    const s = get()
    const staying = s.bookings.filter((b) => b.room)
    // 延後退房的人：還在睡，隔天下午 3–4 點才下樓（房間到那時候才空出來）
    staying.forEach((b) => {
      if (b.nights <= 1 && !(b.lateStay && !b.lateDone)) get().checkOut(b.id)
    })
    set({
      day: s.day + 1,
      clockMin: DAY_START_MIN,
      stats: emptyStats(),
      bookings: get()
        .bookings.map((b) =>
          !b.room
            ? b
            : b.lateStay && !b.lateDone
              ? { ...b, nights: 1, lateDone: true, wake: undefined, checkoutAt: clockAt(15) + Math.floor(Math.random() * 60) }
              : { ...b, nights: b.nights - 1, checkoutAt: b.nights - 1 <= 1 && !b.restHours ? morningCheckout(wakeLeave(b)) : b.checkoutAt },
        )
        .filter((b) => b.room),
      fastForward: false,
      items: get().items.filter((i) => i.kind !== 'form' && i.kind !== 'food'),
      combo: 0,
      panel: null,
      noiseQueue: [],
      housekeeping: {},
      sloppy: [],
    })
    saveGame()
  },
  loadSave: () => {
    const save = readSave()
    if (save) set({ day: save.day, money: save.money, upgrades: { ...get().upgrades, ...save.upgrades } })
  },

  requestTeleport: (to) => set({ teleportTo: to }),
  clearTeleport: () => set({ teleportTo: null }),
  showToast: (text) => {
    clearTimeout(toastTimer)
    set({ toast: text })
    toastTimer = setTimeout(() => set({ toast: null }), 3000)
  },
}))

const SAVE_KEY = 'hotel-save-v1'
export interface SaveData {
  day: number
  money: number
  upgrades: Upgrades
  savedAt: number
}
/** 每天開始時自動存：天數、資金、升級。還住著的客人不存（讀檔後房間是空的） */
function saveGame() {
  const s = useGame.getState()
  const data: SaveData = { day: s.day, money: s.money, upgrades: s.upgrades, savedAt: Date.now() }
  localStorage.setItem(SAVE_KEY, JSON.stringify(data))
}
export function readSave(): SaveData | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY)
    return raw ? (JSON.parse(raw) as SaveData) : null
  } catch {
    return null
  }
}
export function clearSave() {
  localStorage.removeItem(SAVE_KEY)
  clearMembers()
}

export function formatClock(min: number) {
  const m = Math.floor(min) % (24 * 60)
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}
