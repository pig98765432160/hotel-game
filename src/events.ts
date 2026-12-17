/**
 * 事件執行器的資料：每種隨機事件一筆。
 * EventDirector 每天依 perDay 決定今天發生幾次、first / gap 決定什麼時候發生，
 * 時間到時呼叫 start；canStart 不成立就晚一點再試。
 * 新增事件 = 在 EVENT_DEFS 加一筆，不用改排程程式。
 */
import { addRide } from './fx'
import { FLOORS, ROOMS, ROOM_WORK_DAY, clockAt, newId, useGame, type Booking, type Item, type RoomTask } from './store'
import { useGuests } from './guests'
import { canOverbook, startOverbook } from './overbook'
import { canDrunk, startDrunk } from './drunk'
import { canFlood, startFlood } from './chain'
import { TOUR_DAY, canTour, startTour } from './tour'

type Game = ReturnType<typeof useGame.getState>

export interface EventDef {
  id: string
  /** 第幾天開始會出現 */
  minDay: number
  /** 這一天最多發生幾次（Infinity = 不限） */
  perDay: (day: number) => number
  /** 其中幾次排到半夜 01:15–05:15（夜班）；沒寫就全在白天 */
  night?: (day: number) => number
  /** 開店後第一次發生的時間（遊戲秒數，範圍內隨機） */
  first: [number, number]
  /** 之後每次間隔 */
  gap: [number, number]
  /** 現在能不能發生；不行就 10 秒後再試 */
  canStart: (game: Game) => boolean
  /** 發生！ */
  start: (game: Game) => void
}

const rand = ([a, b]: [number, number]) => a + Math.random() * (b - a)
const pickOne = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)]
const floorLabel = (room: string) => FLOORS[ROOMS.find((r) => r.id === room)!.floorIndex].label

/** 客人已經走進房間的房間（還在路上、搭電梯的不算） */
export function occupiedRooms(): Booking[] {
  const guests = useGuests.getState().guests
  return useGame.getState().bookings.filter((b) => b.room && guests.some((g) => g.bookingId === b.id && g.state === 'inRoom'))
}
const freeOccupied = (game: Game) => occupiedRooms().filter((b) => !game.tasks.some((t) => t.room === b.room) && game.fire?.room !== b.room)

export const BBQ_TIME = 90
/** 第 9 天起有夜班：部分事件排到半夜 */
export const NIGHT_SHIFT_DAY = 9
/** 夜班時段：01:15–04:30（不要壓到清晨的 Morning Call） */
const NIGHT_FROM_CLOCK = clockAt(1, 15)
const NIGHT_TO_CLOCK = clockAt(4, 30)
/** 一個晚上最多幾件（第 14 天起排 7 件太累） */
const NIGHT_MAX = 4
/** 開不起來時最多拖到幾點，過了就取消（宵夜不會早上 9 點才到） */
const NIGHT_GIVE_UP = clockAt(5, 30)
export const DELIVERY_TIME = 80
const FOODS = ['鹹酥雞', '滷味', '珍奶十杯', '麻辣鍋（整鍋）', '雞排加辣', '一整箱泡麵']

/** 宵夜外送：外送員把袋子丟在櫃台就走，要拿上樓給客人 */
function startDelivery(g: Game) {
  const b = pickOne(freeOccupied(g))
  const food = pickOne(FOODS)
  // 兩袋不要疊在一起：往旁邊排
  const bags = g.items.filter((i) => i.kind === 'food' && !i.held).length
  addRide({ id: newId('ride'), at: g.simTime, room: b.room!, food })
  const item: Item = { id: newId('food'), kind: 'food', room: b.room!, label: `${b.room} 的${food}`, color: '#c9a36a', position: [-0.55 + bags * 0.3, 1.195, -3.05], rotation: [0, Math.random(), 0], held: false, physics: false }
  const task: RoomTask = { id: newId('task'), room: b.room!, text: `叫的${food}外送到了（放在櫃台）`, target: 'door', need: 'food', deadline: g.simTime + DELIVERY_TIME }
  useGame.setState({ items: [...g.items, item], tasks: [...g.tasks, task] })
  g.showToast(`🛵 外送員把一袋${food}丟在櫃台：「${b.room} 的！」就騎走了。拿上樓給他`)
}

/** 到時間、而且兩間都還住著人的噪音抱怨 */
function dueNoise(g: Game) {
  const live = new Set(occupiedRooms().map((b) => b.room))
  // 有一方已經退房的就丟掉
  const stale = g.noiseQueue.filter((c) => !live.has(c.victim) || !live.has(c.noisy))
  if (stale.length && stale.every((c) => g.clockMin > c.at)) useGame.setState({ noiseQueue: g.noiseQueue.filter((c) => !stale.includes(c)) })
  return g.noiseQueue.find((c) => g.clockMin >= c.at && live.has(c.victim) && live.has(c.noisy) && !g.tasks.some((t) => t.room === c.noisy && t.target === 'door' && !t.need))
}

export const EVENT_DEFS: EventDef[] = [
  {
    // 骨牌：浴缸放水放到睡著（不處理 → 淹到樓下 → 短路 → 走火）
    id: 'flood',
    minDay: 5,
    perDay: (day) => (day >= 10 ? 2 : 1),
    night: (day) => (day >= 12 ? 1 : 0),
    first: [120, 260],
    gap: [120, 200],
    canStart: (g) => !g.fire && g.tasks.length < 5 && canFlood(),
    start: () => void startFlood(),
  },
  {
    // 喝醉找不到房間：晚上 21:00–02:00，住客喝完酒回來跑錯樓層狂敲別人的門
    id: 'drunk',
    minDay: 3,
    perDay: (day) => (day >= 8 ? 2 : 1),
    first: [165, 220],
    gap: [45, 80],
    canStart: () => canDrunk(),
    start: () => startDrunk(),
  },
  {
    // 超賣：傍晚入住尖峰，某種房型只剩 0–1 間時，兩組人拿同一張訂單進門
    id: 'overbook',
    minDay: 4,
    perDay: () => 1,
    first: [80, 190],
    gap: [999, 999],
    canStart: () => canOverbook(),
    start: () => startOverbook(),
  },
  {
    id: 'roomCall',
    minDay: ROOM_WORK_DAY,
    // 第 3 天 3 通，之後每 2 天多 1 通，最多 7 通（原本不限，一天 8–10 通跑不完）
    perDay: (day) => Math.min(7, 3 + Math.floor((day - ROOM_WORK_DAY) / 2)),
    // 第 9 天起有夜班電話（第 13 天起 2 通）
    night: (day) => (day >= 13 ? 2 : day >= NIGHT_SHIFT_DAY ? 1 : 0),
    first: [50, 90],
    gap: [45, 80],
    canStart: (g) => !g.phone.ringing && freeOccupied(g).length > 0,
    start: (g) => g.ring(pickOne(freeOccupied(g)).room!),
  },
  {
    // 房內烤肉：帶電鍋的客人優先。沒在時限內沒收就會失火
    id: 'bbq',
    minDay: ROOM_WORK_DAY + 1,
    // 開放第一天 1 次，兩天後 2 次
    perDay: (day) => (day >= ROOM_WORK_DAY + 3 ? 2 : 1),
    // 宵夜烤肉
    night: (day) => (day >= NIGHT_SHIFT_DAY ? 1 : 0),
    first: [60, 150],
    gap: [120, 200],
    canStart: (g) => !g.fire && freeOccupied(g).length > 0,
    start: (g) => {
      const rooms = freeOccupied(g)
      const b = rooms.find((x) => x.note.includes('電鍋')) ?? pickOne(rooms)
      const task: RoomTask = { id: newId('task'), room: b.room!, text: '有人在房間烤肉', target: 'grill', deadline: g.simTime + BBQ_TIME, onExpire: 'fire' }
      // 不跳文字：房卡牆上那間的紅燈會閃、走廊會飄煙
      useGame.setState({ tasks: [...g.tasks, task] })
    },
  },
  {
    // 個性衝突的噪音抱怨：分房時排進 noiseQueue，時間到被吵的那間打電話來
    id: 'noise',
    minDay: ROOM_WORK_DAY,
    perDay: () => Infinity,
    first: [0, 0],
    gap: [6, 12],
    canStart: (g) => !g.phone.ringing && !!dueNoise(g),
    start: (g) => {
      const call = dueNoise(g)!
      useGame.setState({ noiseQueue: g.noiseQueue.filter((c) => c !== call) })
      g.ring(call.victim, call.noisy)
    },
  },
  {
    // 夜班：宵夜外送丟在櫃台，要送上樓（全部在半夜）
    id: 'delivery',
    minDay: NIGHT_SHIFT_DAY,
    perDay: (day) => (day >= 12 ? 2 : 1),
    night: (day) => (day >= 12 ? 2 : 1),
    first: [0, 0],
    gap: [0, 0],
    canStart: (g) => freeOccupied(g).length > 0,
    start: (g) => startDelivery(g),
  },
  {
    // 遊覽車團：旅行社先預告，時間到一次來 3–5 組
    id: 'tour',
    minDay: TOUR_DAY,
    perDay: (day) => (day >= 16 ? 2 : 1),
    first: [50, 100],
    gap: [80, 110],
    canStart: () => canTour(),
    start: () => startTour(),
  },
  {
    // 一般失火（吹風機、鬧鬼）：客房工作開始後兩天
    id: 'fire',
    minDay: ROOM_WORK_DAY + 2,
    perDay: (day) => (day >= ROOM_WORK_DAY + 4 ? 2 : 1),
    night: (day) => (day >= 10 ? 1 : 0),
    first: [100, 240],
    gap: [150, 250],
    canStart: (g) => !g.fire,
    start: (g) => {
      const occupied = occupiedRooms().filter((b) => !g.tasks.some((t) => t.room === b.room))
      const b = occupied.length ? pickOne(occupied) : null
      // 沒人住的房間也可能自己著火，但不挑已經分出去、客人還在路上的房間
      const empty = ROOMS.filter((r) => !g.bookings.some((x) => x.room === r.id))
      const room = b?.room ?? (empty.length ? pickOne(empty).id : null)
      if (!room) return
      g.startFire(room)
      const why = b ? `${b.guest}的吹風機冒煙了` : '沒有人住的房間自己著火了……？'
      g.showToast(`${floorLabel(room)}F ${room} 失火！${why}。去 ${floorLabel(room)}F 電梯旁拿滅火器！`)
    },
  },
]

/** 每個事件今天的排程 */
const plan = new Map<string, { nextAt: number; left: number; nights: number[] }>()

/** 半夜的場次：各事件想排幾次 → 洗牌後最多 NIGHT_MAX 件 → 平均分在夜班時段（每段一件、段內隨機） */
export function planNights(day: number) {
  const want: string[] = []
  for (const def of EVENT_DEFS) {
    if (day < def.minDay || !def.night) continue
    for (let i = 0; i < Math.min(def.perDay(day), def.night(day)); i++) want.push(def.id)
  }
  // 外送、電話各 1 件，烤肉／失火／淹水每天輪 1 種，剩下的名額再隨機補
  const pool = want.sort(() => Math.random() - 0.5)
  const keep: string[] = []
  const take = (ok: (id: string) => boolean) => {
    const i = pool.findIndex(ok)
    if (i >= 0 && keep.length < NIGHT_MAX) keep.push(...pool.splice(i, 1))
  }
  take((id) => id === 'delivery')
  take((id) => id === 'roomCall')
  take((id) => id !== 'delivery' && id !== 'roomCall')
  while (pool.length && keep.length < NIGHT_MAX) take(() => true)
  keep.sort(() => Math.random() - 0.5)
  const span = (NIGHT_TO_CLOCK - NIGHT_FROM_CLOCK) / Math.max(1, keep.length)
  const slots = new Map<string, number[]>()
  keep.forEach((id, i) => slots.set(id, [...(slots.get(id) ?? []), NIGHT_FROM_CLOCK + span * (i + 0.15 + Math.random() * 0.7)]))
  return { slots, wanted: want }
}
let planDay = -1

/** EventDirector 每幀呼叫 */
export function runEvents(game: Game) {
  const now = game.simTime
  if (planDay !== game.day) {
    planDay = game.day
    plan.clear()
    const { slots } = planNights(game.day)
    for (const def of EVENT_DEFS) {
      const total = game.day >= def.minDay ? def.perDay(game.day) : 0
      // 想排到半夜的那幾次：沒被選上的就取消（不搬回白天）
      const nightN = Math.min(total, game.day >= def.minDay ? (def.night?.(game.day) ?? 0) : 0)
      const nights = (slots.get(def.id) ?? []).sort((a, b) => a - b)
      plan.set(def.id, { nextAt: now + rand(def.first), left: total - nightN, nights })
    }
  }
  // 一幀最多開一件：每件都用最新的遊戲狀態（不然同一幀的兩件會互相蓋掉任務、電話）
  for (const def of EVENT_DEFS) {
    const g = useGame.getState()
    const p = plan.get(def.id)!
    // 夜班場次：照時鐘（半夜快轉時也會準時發生，快轉就停下來）
    const due = p.nights.findIndex((t) => g.clockMin >= t)
    if (due >= 0) {
      if (def.canStart(g)) {
        p.nights.splice(due, 1)
        def.start(g)
        return
      }
      // 開不起來：晚一點再試，太晚就取消
      p.nights[due] = g.clockMin + 15
      p.nights = p.nights.filter((t) => t < NIGHT_GIVE_UP).sort((a, b) => a - b)
    }
    if (p.left <= 0 || now < p.nextAt) continue
    if (!def.canStart(g)) {
      p.nextAt = now + 10 + Math.random() * 4
      continue
    }
    p.left--
    p.nextAt = now + rand(def.gap)
    def.start(g)
    return
  }
}
