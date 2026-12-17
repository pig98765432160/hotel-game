/**
 * 遊覽車團（第 11 天起），照現實的團體入住來：
 * 1. 旅行社打來預告「XX 秒後到」，同時傳真團員名單（rooming list）：名單直接進訂房系統，可以先排房。
 * 2. 遊覽車到了：導遊站在櫃台旁，團員在大廳站成一團等。團員不用填單、不用付錢（團費旅行社月結）。
 * 3. 把排好的房卡一張一張交給導遊，導遊叫那組團員上樓。全團拿到房卡導遊就走了。
 * 4. 拖太久導遊會拿大聲公催（客訴）；動作快旅行社會給獎金。隔天早上 07:30 遊覽車在門口按喇叭，全團一起退房。
 */
import { create } from 'zustand'
import { DOUBLE_BEDS, ROOMS, clockAt, useGame, type Booking, type Item } from './store'
import { guestRuntime, makeTourBooking, spawnTourPerson, useGuests } from './guests'
import { weekOf } from './personality'

export const TOUR_DAY = 11
/** 預告到抵達幾秒 */
const NOTICE = 40
/** 團員一組一組下車的間隔 */
const STEP = 1.5
/** 遊覽車到了之後，基本可以等幾秒（每組再加幾秒） */
const WAIT_BASE = 30
const WAIT_PER = 8
/** 導遊拿大聲公催了之後，再等幾秒又催 */
const NAG_EVERY = 30
/** 最多催幾次：之後還沒排到房的團員，導遊自己帶去別間住 */
const NAG_MAX = 3
/** 到了之後幾秒內全團發完房卡：旅行社給獎金 */
const FAST_BONUS_SECS = 40
const AGENCIES = ['快樂出遊旅行社', '阿嬤進香團', '好想去日本（但先來這裡）旅行社', '公司員工旅遊', '銀髮族環島團']
export const GUIDE_NAME = '杜導遊'
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)]

const MEMBER_LINES = [
  '導遊說這間有附早餐！',
  '團體照要在哪裡拍？',
  '我要跟阿珠住同一間啦',
  '有沒有卡拉 OK？',
  '我的行李呢？在車上嗎？',
  '廁所在哪？憋一路了',
  '這裡可以刷國旅卡嗎？',
  '導遊～我們要等多久？',
  '飯店有沒有賣伴手禮？',
  '我腳好痠，可以先坐嗎',
]
const NAG_LINES = [
  '櫃台的！我們團員在大廳站成一排了——',
  '各位團員，飯店說「馬上好」，我們再等一下下——',
  '房卡房卡房卡！阿伯要去尿尿了！',
  '我們明天七點半要開車喔！今天可以先睡嗎？',
]
const SEND_LINES = (room: string, name: string) => [
  `${room}！${name}，上樓囉——`,
  `${name}，${room}，房卡收好，不要弄丟喔`,
  `${room} 的，電梯在左邊，不要走錯樓喔——`,
]

interface Tour {
  agency: string
  /** 團員名單（訂房 id） */
  bookingIds: string[]
  arriveAt: number
  /** 已下車幾組 */
  spawned: number
  nextAt: number
  /** 導遊（Guest id），遊覽車到了才有 */
  guideId?: string
  /** 超過這個時間導遊就拿大聲公催 */
  nagAt: number
  /** 已發房卡的組數 */
  sent: number
  /** 已經拿大聲公催了幾次 */
  nags: number
}
export const useTour = create<{ tour: Tour | null; hornDay: number }>(() => ({ tour: null, hornDay: 0 }))

/** 團員住得下的空房：至少 2 人房、已開放、沒人住、不是待打掃；再扣掉還在排隊等分房的散客 */
const freeRooms = () => {
  const g = useGame.getState()
  const waiting = g.bookings.filter((b) => !b.room).length + useGuests.getState().guests.filter((x) => x.state === 'enter' || x.state === 'queue' || (x.state === 'desk' && !g.bookings.some((b) => b.id === x.bookingId))).length
  const rooms = ROOMS.filter((r) => r.max >= 2 && (!r.week || weekOf(g.day) >= r.week) && !g.bookings.some((b) => b.room === r.id) && !g.housekeeping[r.id]).length
  return rooms - waiting
}

/** 晚上 11 點前、住得下的空房至少 3 間 */
export function canTour() {
  const g = useGame.getState()
  return !useTour.getState().tour && g.clockMin < clockAt(23) && freeRooms() >= 3
}

export function startTour() {
  const g = useGame.getState()
  // 組數不超過住得下的空房（雙人房不夠就要升等到三人、四人房）
  const n = Math.max(1, Math.min(freeRooms(), 3 + Math.floor(Math.random() * (g.day >= 14 ? 3 : 2))))
  const agency = pick(AGENCIES)
  // 名單傳真過來：直接進訂房系統，可以先排房
  const list: Booking[] = []
  for (let i = 0; i < n; i++) list.push(makeTourBooking({ people: 2, beds: DOUBLE_BEDS, nights: 1, payment: '信用卡', note: `${agency}・團費旅行社月結`, tour: true }))
  useGame.setState({ bookings: [...useGame.getState().bookings, ...list] })
  useTour.setState({ tour: { agency, bookingIds: list.map((b) => b.id), arriveAt: g.simTime + NOTICE, spawned: 0, nextAt: g.simTime + NOTICE, nagAt: Infinity, sent: 0, nags: 0 } })
  g.showToast(`📠 ${agency}傳真團員名單來了：「${NOTICE} 秒後到，一團 ${n} 組，都訂雙人房，團費月結」→ 先上電腦排房！`)
}

/** GuestDirector 每幀呼叫 */
export function tickTour(now: number) {
  hornCheck()
  const t = useTour.getState().tour
  if (!t) return
  const game = useGame.getState()
  // 下車：先導遊，再一組一組團員
  if (t.spawned < t.bookingIds.length && now >= t.nextAt) {
    let guideId = t.guideId
    if (!guideId) {
      guideId = spawnTourPerson(null)
      game.showToast(`🚌 遊覽車到了！${GUIDE_NAME}舉著小旗子：「${t.agency}的團員跟緊喔——！」→ 把房卡交給導遊`)
    }
    const b = game.bookings.find((x) => x.id === t.bookingIds[t.spawned])
    if (b) {
      const id = spawnTourPerson(b)
      if (Math.random() < 0.6) useGuests.getState().say(id, pick(MEMBER_LINES), 3)
    }
    const spawned = t.spawned + 1
    const nagAt = spawned === 1 ? now + WAIT_BASE + WAIT_PER * t.bookingIds.length : t.nagAt
    useTour.setState({ tour: { ...t, guideId, spawned, nextAt: now + STEP, nagAt } })
    return
  }
  // 團員在大廳等：偶爾有人喊一句
  if (t.guideId && Math.random() < 1 / 60 / 7) {
    const waiting = useGuests.getState().guests.filter((x) => x.state === 'tourWait')
    if (waiting.length) useGuests.getState().say(pick(waiting).id, pick(MEMBER_LINES), 3)
  }
  // 拖太久：導遊拿大聲公催（最多 NAG_MAX 次）
  if (t.guideId && now >= t.nagAt) {
    const nags = t.nags + 1
    useGuests.getState().say(t.guideId, `📢 ${pick(NAG_LINES)}`, 4)
    game.addComplaint(1, `${GUIDE_NAME}拿大聲公在大廳催房卡（${t.agency}）`)
    useTour.setState({ tour: { ...t, nags, nagAt: nags >= NAG_MAX ? Infinity : now + NAG_EVERY } })
    // 催到第 3 次還有人沒排到房：導遊把他們帶去別間住，不再等了
    if (nags >= NAG_MAX) giveUpUnroomed()
  }
}

/** 導遊放棄還沒排到房的團員：帶他們去別間住 */
function giveUpUnroomed() {
  const t = useTour.getState().tour
  if (!t?.guideId) return
  const g = useGame.getState()
  const left = t.bookingIds.filter((id) => !g.bookings.find((b) => b.id === id)?.room)
  if (!left.length) return
  useGuests.getState().say(t.guideId, `📢 沒房的${left.length}組跟我走！我們去隔壁住！（${t.agency}下次不來了）`, 4)
  g.showToast(`${GUIDE_NAME}把還沒排到房的 ${left.length} 組團員帶去別間住了`)
  for (const id of left) dropFromTour(id, true)
}

/** 這組團員不住了（送去汽車旅館、或導遊帶走）：從名單拿掉，人走出大門 */
export function dropFromTour(bookingId: string, removeBooking = false) {
  const t = useTour.getState().tour
  if (!t) return
  const i = t.bookingIds.indexOf(bookingId)
  if (i < 0) return
  if (removeBooking) useGame.setState({ bookings: useGame.getState().bookings.filter((b) => b.id !== bookingId) })
  const member = useGuests.getState().guests.find((x) => x.bookingId === bookingId && x.state === 'tourWait')
  if (member) {
    useGuests.getState().setState(member.id, 'leaving')
    const rt = guestRuntime.get(member.id)
    if (rt) Object.assign(rt, { path: [[0, 7.4]] as [number, number][], stairs: false })
  }
  const bookingIds = t.bookingIds.filter((id) => id !== bookingId)
  const next = { ...t, bookingIds, spawned: i < t.spawned ? t.spawned - 1 : t.spawned }
  if (!bookingIds.length && !t.guideId) {
    useTour.setState({ tour: null })
    return
  }
  useTour.setState({ tour: next })
  if (t.guideId && next.sent >= bookingIds.length && next.spawned >= bookingIds.length) finishTour(next)
}

/** 拿著房卡點導遊 */
export function giveKeyToGuide(key: Item): boolean {
  const t = useTour.getState().tour
  const guests = useGuests.getState()
  if (!t?.guideId) return false
  const game = useGame.getState()
  const b = game.bookings.find((x) => x.room === key.room)
  if (!b || !t.bookingIds.includes(b.id)) {
    guests.say(t.guideId, `${key.room}？這間不是我們團的喔！我們還差${pendingList(t)}`, 3.5)
    return false
  }
  const member = guests.guests.find((x) => x.bookingId === b.id)
  if (!member || member.state !== 'tourWait') {
    guests.say(t.guideId, member ? `${b.guest}已經上去了啦` : `${b.guest}還在車上拿行李，等一下`, 2.5)
    return false
  }
  game.updateItem(key.id, { held: false, withGuest: true })
  guests.say(t.guideId, pick(SEND_LINES(b.room!, b.guest)), 2.5)
  guests.depart(member.id)
  const sent = t.sent + 1
  if (sent < t.bookingIds.length) {
    useTour.setState({ tour: { ...t, sent } })
    return true
  }
  finishTour({ ...t, sent })
  return true
}

/** 全團發完：獎金、導遊離開 */
function finishTour(t: Tour) {
  const game = useGame.getState()
  const guests = useGuests.getState()
  if (!t.guideId) return
  if (!t.bookingIds.length) {
    guests.say(t.guideId, '……那我也先走了', 3)
  } else {
    const fast = t.nags === 0 && useGame.getState().simTime - t.arriveAt <= FAST_BONUS_SECS + STEP * t.bookingIds.length
    if (fast) {
      const bonus = 100 * t.bookingIds.length
      game.addMoney(bonus, `${t.agency}團體入住獎金`)
      game.showToast(`🚩 全團入住完成！${t.agency}：「你們最快！下次還來」+$${bonus} 獎金`)
    } else game.showToast(`🚩 ${t.agency}全團入住完成。明天 07:30 遊覽車會在門口等他們退房`)
    guests.say(t.guideId, '全員到齊！明天早上七點半開車，早餐六點半喔～各位晚安！', 3.5)
  }
  guests.setState(t.guideId, 'leaving')
  const rt = guestRuntime.get(t.guideId)
  if (rt) rt.path = [[1.6, 2], [0, 7.4]]
  useTour.setState({ tour: null })
}

/** 空手點導遊：還差哪幾組 */
export function guideStatus(): string {
  const t = useTour.getState().tour
  if (!t) return '我們團都好了，謝謝喔'
  return `還差${pendingList(t)}。房卡排好就交給我！`
}

function pendingList(t: Tour) {
  const g = useGame.getState()
  const left = t.bookingIds
    .map((id) => g.bookings.find((b) => b.id === id))
    .filter((b): b is Booking => !!b && !useGuests.getState().guests.some((x) => x.bookingId === b.id && x.state !== 'tourWait'))
  if (!left.length) return '……沒有了'
  return left.map((b) => (b.room ? `${b.guest}（${b.room}）` : `${b.guest}（還沒排房）`)).join('、')
}

/** 隔天 07:30：遊覽車在門口按喇叭，全團一起退房 */
function hornCheck() {
  const g = useGame.getState()
  if (useTour.getState().hornDay === g.day || g.clockMin < clockAt(7, 30) || g.clockMin > clockAt(9)) return
  if (!g.bookings.some((b) => b.tour && b.room && b.checkoutAt !== undefined)) return
  useTour.setState({ hornDay: g.day })
  g.showToast('🚌 叭叭——！遊覽車在門口按喇叭，團客會把房卡丟櫃台衝上車（記得把房卡掛回去）')
}

/** 團客隔天一起退房的時間 */
export const tourCheckoutAt = () => clockAt(7, 15) + Math.floor(Math.random() * 30)

export function resetTour() {
  useTour.setState({ tour: null })
}

/** 待辦清單：預告中 / 導遊在等房卡 */
export function tourRow(now: number) {
  const t = useTour.getState().tour
  if (!t) return null
  const g = useGame.getState()
  const ready = t.bookingIds.filter((id) => g.bookings.find((b) => b.id === id)?.room).length
  const n = t.bookingIds.length
  if (!t.guideId) return { here: false, agency: t.agency, n, ready, sent: t.sent, secs: Math.max(0, Math.ceil(t.arriveAt - now)) }
  return { here: true, agency: t.agency, n, ready, sent: t.sent, secs: Number.isFinite(t.nagAt) ? Math.max(0, Math.ceil(t.nagAt - now)) : undefined }
}
