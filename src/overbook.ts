/**
 * 超賣（Overbooking）：訂房網站把最後一間賣給兩組人。
 * 兩組客人一前一後進門，各拿一張確認信，訂到的卻是同一間最後的房間，在隊伍裡吵架，旁邊排隊的人下注。
 * 玩家：給其中一組最後一間、幫另一組升等，或花錢送去隔壁汽車旅館（walk）。
 */
import { dropFromTour, useTour } from './tour'
import { FAMILY_BEDS, ROOMS, ROOM_TYPES, clockAt, useGame } from './store'
import { guestRuntime, isActive, pendingBookings, useGuests } from './guests'
import { weekOf } from './personality'

/** 送去隔壁汽車旅館：飯店出住宿費＋計程車 */
export const WALK_COST = 800
export const MOTEL = '隔壁的「月光汽車旅館」'

const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)]

const ARGUE_A = ['這間是我先訂的！', '我有截圖！你看！', '我是金卡會員耶！', '我十分鐘前就到門口了！', '櫃台你評評理！']
const ARGUE_B = ['訂房網站說我訂到了！', '我也有確認信啊！你看！', '我從高雄開車上來的！', '先來後到懂不懂？', '我小孩明天要考試！']
const BETS = ['我賭戴帽子那個贏', '要不要猜拳決定？', '誰有爆米花？', '我押左邊那個 100 塊', '這比電視還好看', '櫃台加油！']
const WIN = ['耶！我贏了！', '哼，早就說了', '謝謝櫃台！你人真好']
const LOSE = ['什麼？！那我呢？', '我要找你們經理！', '那我今晚睡哪？']
const WALKED = ['汽車旅館？！……有按摩浴缸嗎？那好吧', '我要寫三千字負評……附早餐的話就算了', '旋轉床耶！我去拍照打卡', '你們出錢喔？那還不錯']

/** 每間房型現在還有幾間空的（已開放的） */
function freeByType() {
  const s = useGame.getState()
  const week = weekOf(s.day)
  const map = new Map<string, number>()
  for (const r of ROOMS) {
    if (r.week && week < r.week) continue
    const free = !s.bookings.some((b) => b.room === r.id)
    map.set(r.beds, (map.get(r.beds) ?? 0) + (free ? 1 : 0))
  }
  return map
}

/** 有某種房型只剩 0–1 間，才會出現超賣 */
export function canOverbook() {
  const s = useGame.getState()
  if (s.clockMin > clockAt(23)) return false
  // 遊覽車團要用房：不開超賣
  if (useTour.getState().tour) return false
  if (s.phone.ringing || useGuests.getState().guests.filter(isActive).length > 2) return false
  return [...freeByType()].some(([beds, n]) => beds !== FAMILY_BEDS && n === 1)
}

let code = 4800
export function startOverbook() {
  const tight = [...freeByType()].filter(([beds, n]) => beds !== FAMILY_BEDS && n === 1)
  if (!tight.length) return
  const [beds] = pick(tight)
  const max = ROOMS.find((r) => r.beds === beds)!.max
  const order = `OB-${++code}`
  const nos = [`OTA-${code}1`, `OTA-${code}7`]
  const store = useGuests.getState()
  const before = store.spawnedToday
  for (let i = 0; i < 2; i++) {
    store.spawn({ beds, people: max, nights: 1, restHours: undefined, check: undefined, overbook: order, orderNo: nos[i] })
  }
  // 超賣是額外的客人，不佔今天的名額
  useGuests.setState({ spawnedToday: before })
  useGame.getState().showToast(`兩組客人各拿一張確認信（${nos[0]}、${nos[1]}），訂到的是同一間最後的房間……訂房網站超賣了！`)
}

/** 吵架的節奏 */
const next = new Map<string, number>()
let nextBet = 0
/** 已經分出勝負的訂單 */
const settled = new Set<string>()

/** Guests 每幀呼叫：吵架、旁邊的人下注、分出勝負時的反應 */
export function tickOverbook(now: number) {
  const guests = useGuests.getState().guests
  const bookings = useGame.getState().bookings
  const orderOf = (bookingId: string) => (bookings.find((b) => b.id === bookingId) ?? pendingOf(bookingId))?.overbook
  const byOrder = new Map<string, typeof guests>()
  for (const g of guests) {
    const o = orderOf(g.bookingId)
    if (o) byOrder.set(o, [...(byOrder.get(o) ?? []), g])
  }
  for (const [order, pair] of byOrder) {
    if (pair.length < 2 || settled.has(order)) continue
    const [a, b] = pair
    const roomOf = (id: string) => bookings.find((x) => x.id === id)?.room
    // 有一組拿到房間了：勝負揭曉
    const winner = pair.find((g) => roomOf(g.bookingId))
    if (winner) {
      settled.add(order)
      const loser = pair.find((g) => g !== winner)!
      useGuests.getState().say(winner.id, pick(WIN), 3)
      if (!roomOf(loser.bookingId)) setTimeout(() => useGuests.getState().say(loser.id, pick(LOSE), 3), 1200)
      continue
    }
    if (!isActive(a) || !isActive(b) || a.state === 'enter' || b.state === 'enter') continue
    if (now < (next.get(order) ?? 0)) continue
    const turn = Math.floor(now / 3) % 2
    useGuests.getState().say(turn ? a.id : b.id, pick(turn ? ARGUE_A : ARGUE_B), 2.6)
    next.set(order, now + 3)
    // 旁邊排隊的人下注
    if (now > nextBet) {
      const crowd = guests.filter((g) => isActive(g) && !pair.includes(g))
      if (crowd.length) useGuests.getState().say(pick(crowd).id, pick(BETS), 2.6)
      nextBet = now + 6 + Math.random() * 4
    }
  }
}

/** 還沒收下的訂房單 */
const pendingOf = (id: string) => pendingBookings.get(id)

/** 送去隔壁汽車旅館：飯店出錢，客人走出大門 */
export function walkGuest(bookingId: string) {
  const game = useGame.getState()
  const b = game.bookings.find((x) => x.id === bookingId)
  if (!b || b.room) return
  const g = useGuests.getState().guests.find((x) => x.bookingId === bookingId)
  useGame.setState({ bookings: game.bookings.filter((x) => x.id !== bookingId), latestBookingId: game.latestBookingId === bookingId ? null : game.latestBookingId })
  game.addMoney(-WALK_COST, `${b.guest} 轉介${MOTEL}`)
  if (b.tour) dropFromTour(bookingId)
  game.showToast(`你幫 ${b.guest} 叫了計程車去${MOTEL}，飯店出 $${WALK_COST}`)
  if (Math.random() < 0.3) game.addComplaint(1, `${b.guest} 被送去汽車旅館`)
  if (g) {
    useGuests.getState().say(g.id, pick(WALKED), 3.5)
    useGuests.getState().setState(g.id, 'leaving')
    const rt = guestRuntime.get(g.id)
    if (rt) Object.assign(rt, { path: [[0, 7.4]] as [number, number][], stairs: false })
    // 同一張單的另一組：贏了
    if (b.overbook) {
      settled.add(b.overbook)
      const other = useGuests.getState().guests.find((x) => x.id !== g.id && (game.bookings.find((y) => y.id === x.bookingId) ?? pendingOf(x.bookingId))?.overbook === b.overbook)
      if (other) {
        // 贏了，但他那種房間還有沒有？沒有的話高興不起來
        const ob = useGame.getState().bookings.find((y) => y.id === other.bookingId) ?? pendingOf(other.bookingId)
        const s = useGame.getState()
        const roomLeft = ob && ROOMS.some((r) => ROOM_TYPES[r.beds].max >= ob.people && !s.bookings.some((x) => x.room === r.id))
        setTimeout(() => useGuests.getState().say(other.id, roomLeft ? pick(WIN) : '耶！我贏了！……欸等等，那我的房間咧？', 3), 1000)
      }
    }
  }
}

/** 新的一天：清掉吵架紀錄 */
export function resetOverbook() {
  next.clear()
  settled.clear()
}
