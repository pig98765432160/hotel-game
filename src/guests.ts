import { rollWake } from './wakeup'
import { PLAIN_NOTES, TAG_DEFS, rollTag, weekOf } from './personality'
import { memberOf, recordStay, returningNames } from './members'
import { create } from 'zustand'
import { BEDS_FOR_PEOPLE, FLOORS, ROOMS, ROOM_FLOORS, bookedPrice, cashPile, morningCheckout, wakeLeave, newId, useGame, type Booking, type Item } from './store'
import { useDialogue } from './dialogue'
import { HALL_END } from './roomLayout'
import { folioTotal, rollFolio } from './checkout'
import { scoreCheckIn } from './combo'
import { tourCheckoutAt } from './tour'

export type GuestState =
  | 'enter'
  | 'queue'
  | 'desk'
  | 'waitRoom'
  | 'waitKey'
  /** 房卡拿到了，還在等找錢 */
  | 'waitChange'
  /** 拿到房卡，走去電梯 */
  | 'toElevator'
  | 'waitElevator'
  | 'boarding'
  | 'riding'
  | 'toRoom'
  | 'inRoom'
  /** 休息完退房，走樓梯下樓離開 */
  | 'leaving'
  /** 退房：下樓走到大廳 */
  | 'toCheckout'
  /** 退房：在櫃台排隊 */
  | 'checkoutQueue'
  /** 退房：在櫃台前，房卡放桌上，等玩家點他開帳單 */
  | 'checkoutDesk'
  /** 退房：付現金，等找錢 */
  | 'checkoutPay'
  /** 喝醉了：在別層樓敲別人的門 */
  | 'drunk'
  /** 喝醉了：跟著玩家走回房間 */
  | 'drunkFollow'
  | 'angry'
  /** 遊覽車團員：在大廳等導遊發房卡 */
  | 'tourWait'
  /** 導遊：站在櫃台旁等房卡 */
  | 'guide'

export interface Guest {
  id: string
  name: string
  color: string
  hat: string
  bookingId: string
  formId: string | null
  state: GuestState
  patience: number
  maxPatience: number
  line: string | null
  lineUntil: number
  punched: boolean
  /** 開始排隊的時間：隊伍依這個排，退房的人不會插到前面 */
  queuedAt: number
  /** 拿到房卡後要去的房間 */
  room: string | null
  /** 訂雙人房時一起來的同伴 */
  companion: { name: string; color: string; hat: string } | null
  /** 家庭客的小孩（0–2 個，跟在同伴旁邊） */
  kids: number
  /** 遊覽車團：導遊或團員 */
  tour?: 'guide' | 'member'
}

/** 每幀會變的位置放這裡，不觸發 React 重繪 */
export interface GuestRuntime {
  x: number
  z: number
  rot: number
  /** 所在樓層（FLOORS 的索引） */
  floor: number
  path: [number, number][]
  /** 在房間裡下次換位置的時間 */
  nextIdle: number
  /** 同伴的位置與面向 */
  cx: number
  cz: number
  crot: number
  /** 走樓梯中：高度跟著樓梯走（不走樓梯時用樓層高度） */
  stairs?: boolean
  /** 為了送物／噪音走到門口 */
  atDoor?: boolean
  /** 踩到香蕉皮滑倒的時間（simTime）；倒地這段時間不會動 */
  slipAt?: number
  y?: number
  cy?: number
}
export const guestRuntime = new Map<string, GuestRuntime>()

const NAMES = [
  '王小明', '陳阿嬤', '林課長', '張大偉', '李小美', '黃老師', '吳先生', '蔡阿姨', '周同學', '鄭董', '許網紅', '謝阿伯', '洪小姐', '郭教練',
  '劉阿北', '楊少爺', '曾大哥', '賴阿公', '江小胖', '彭先生', '高阿嬤', '葉小姐', '方太太', '魏美玲', '何小妹', '潘媽媽',
  '簡工程師', '蘇主任', '姚醫師', '宋議員',
]
/** 名字看得出性別的：外型模型照這個挑（課長、老師、教練男女都可以） */
export const GENDER: Record<string, 'm' | 'f'> = {
  王小明: 'm', 張大偉: 'm', 吳先生: 'm', 周同學: 'm', 鄭董: 'm', 謝阿伯: 'm',
  陳阿嬤: 'f', 李小美: 'f', 蔡阿姨: 'f', 許網紅: 'f', 洪小姐: 'f',
  劉阿北: 'm', 楊少爺: 'm', 曾大哥: 'm', 賴阿公: 'm', 江小胖: 'm', 彭先生: 'm',
  高阿嬤: 'f', 葉小姐: 'f', 方太太: 'f', 魏美玲: 'f', 何小妹: 'f', 潘媽媽: 'f',
}
/** 登記用的英文名字（訂房電腦要打這個） */
export const EN_NAMES: Record<string, string> = {
  王小明: 'Ming Wang', 陳阿嬤: 'Grandma Chen', 林課長: 'Manager Lin', 張大偉: 'David Chang', 李小美: 'Amy Lee', 黃老師: 'Teacher Huang',
  吳先生: 'Mr Wu', 蔡阿姨: 'Auntie Tsai', 周同學: 'Kevin Chou', 鄭董: 'Boss Cheng', 許網紅: 'Ivy Hsu', 謝阿伯: 'Uncle Hsieh',
  洪小姐: 'Miss Hung', 郭教練: 'Coach Kuo',
  劉阿北: 'Uncle Liu', 楊少爺: 'Young Master Yang', 曾大哥: 'Big Bro Tseng', 賴阿公: 'Grandpa Lai', 江小胖: 'Chubby Chiang', 彭先生: 'Mr Peng',
  高阿嬤: 'Grandma Kao', 葉小姐: 'Miss Yeh', 方太太: 'Mrs Fang', 魏美玲: 'Meiling Wei', 何小妹: 'Little Ho', 潘媽媽: 'Mama Pan',
  簡工程師: 'Engineer Chien', 蘇主任: 'Director Su', 姚醫師: 'Dr Yao', 宋議員: 'Councilor Sung',
}
/** 現在館內（住著、排隊、等房）已經有的名字：同名會等錯找零、查不到房 */
function namesInUse() {
  const used = new Set(useGame.getState().bookings.map((b) => b.guest))
  for (const g of useGuests.getState().guests) used.add(g.name)
  for (const b of pendingBookings.values()) used.add(b.guest)
  return used
}
const COMPANIES = ['大發科技股份有限公司', '好棒棒行銷有限公司', '阿福貿易有限公司', '星光文創工作室', '旺旺建設股份有限公司', '小島旅行社']

/** 第 2 天起偶爾要多做一步：名字拼錯（照證件重打）或要開公司發票（打統編） */
function rollCheck(day: number, en: string): Booking['check'] {
  if (day < 2) return undefined
  const r = Math.random()
  if (r < 0.15) return { kind: 'name', wrong: misspell(en) }
  if (r < 0.3) return { kind: 'invoice', company: pick(COMPANIES), taxId: String(10000000 + Math.floor(Math.random() * 89999999)) }
  return undefined
}

const INVOICE_NOTES = ['要開統編', '需要收據']
const INVOICE_GREETS = ['這可以開統編嗎？', '收據要寫公司抬頭']
/** 講到「隔天早上」的話：休息（當天就走）的客人不能講 */
const OVERNIGHT_LINES = ['早上 5 點要去晨跑', '明早 6 點要開會', '會很早起', '我明天 5 點就出門跑步！', '明天一早要開會，麻煩快一點']

/** 挑一句跟這張訂房對得起來的話（休息的不講明天早上、不用開統編的不問統編） */
function fitting(b: Booking, lines: string[]) {
  const ok = lines.filter((l) => !(b.restHours && OVERNIGHT_LINES.includes(l)) && !(b.check?.kind !== 'invoice' && (INVOICE_NOTES.includes(l) || INVOICE_GREETS.includes(l))))
  // 要開統編的商務客，開口就先問統編
  const invoice = b.check?.kind === 'invoice' ? ok.filter((l) => INVOICE_GREETS.includes(l)) : []
  return invoice.length ? pick(invoice) : ok.length ? pick(ok) : undefined
}
/** 客人到櫃台的第一句話 */
export function greetFor(b: Booking | undefined) {
  return (b?.tag && fitting(b, TAG_DEFS[b.tag].greet)) || '你好，我有訂房'
}
/**
 * 備註和要不要打字要對得起來：
 * 商務客第 2 天起大多要開統編；要開統編的人備註一定寫；備註寫要統編卻不用打的情況拿掉
 */
function fitNoteToCheck(b: Booking, day: number) {
  if (day >= 2 && b.tag === '商務客' && b.check?.kind !== 'name' && Math.random() < 0.75 && !b.check)
    b.check = { kind: 'invoice', company: pick(COMPANIES), taxId: String(10000000 + Math.floor(Math.random() * 89999999)) }
  if (b.check?.kind === 'invoice') {
    if (!INVOICE_NOTES.includes(b.note)) b.note = b.tag === '商務客' ? '要開統編' : `要開統編（${b.check.company}）`
    return
  }
  if (INVOICE_NOTES.includes(b.note) || (b.restHours && OVERNIGHT_LINES.includes(b.note))) b.note = (b.tag && fitting(b, TAG_DEFS[b.tag].notes)) || pick(PLAIN_NOTES)
}

/** 訂房網站打錯字：對調兩個字母或少一個字母 */
function misspell(en: string) {
  const letters = [...en].map((c, i) => (/[a-z]/i.test(c) ? i : -1)).filter((i) => i > 0)
  const i = pick(letters)
  const a = [...en]
  if (Math.random() < 0.5 && /[a-z]/i.test(a[i + 1] ?? '')) [a[i], a[i + 1]] = [a[i + 1], a[i]]
  else a.splice(i, 1)
  const out = a.join('')
  return out === en ? en.slice(0, -1) : out
}

const COLORS = ['#e8a33d', '#5b8e7d', '#c0504d', '#4a6fa5', '#8e6bb8', '#d9822b', '#3f9b7f']
const HATS = ['#5b3a8c', '#2d2d2d', '#b33939', '#227093', '#f7f1e3']

const DOOR: [number, number] = [0, 7.4]
const TO_ELEVATOR: [number, number][] = [
  [-1.2, -1.3],
  [-7.0, -1.3],
  [-7.1, -3.0],
]
/** 電梯門口（走廊這一側） */
export const ELEVATOR_FRONT: [number, number] = [-7.1, -3.0]
const ELEVATOR_DOORWAY: [number, number] = [-8.4, -3.0]
/** 車廂裡站的位置，避開按鈕那面牆 */
export function carSpot(i: number): [number, number] {
  return [-9.9 + Math.floor(i / 3) * 0.9, -3.8 + (i % 3) * 0.8]
}
/** 房間裡可以待的位置 */
export function roomSpots(roomId: string): [number, number][] {
  // 兩間房格局一樣，x02 = x01 往東 6 公尺；避開床、書桌、衣櫃和浴室
  const ox = roomId.endsWith('01') ? 0 : 6
  return [
    [-5.6 + ox, -8.7],
    [-4.25 + ox, -10.3],
    [-6.4 + ox, -7.8],
  ]
}
/** 玄關走道進到臥室的那一點（房門正後方） */
export const hallPoint = (roomId: string): [number, number] => [ROOMS.find((r) => r.id === roomId)!.door[0], HALL_END - 0.4]

// ── 樓梯（和 Hotel.tsx 的樓梯同一組座標）
const LANE_A_X = 6.75
const LANE_B_X = 4.45
/** 1F 大廳走到樓梯口，一路爬到房間那層，再走到房門口 */
export function pathByStairs(roomId: string): [number, number][] {
  const room = ROOMS.find((r) => r.id === roomId)!
  const path: [number, number][] = [
    [2.6, -1.3],
    [4.4, 6.8],
    [LANE_A_X, 6.8],
    [LANE_A_X, 6.0],
    [LANE_A_X, -2.0],
    [LANE_A_X, -3.0],
  ]
  // 2F 以上：B 道上到平台，再從 A 道上到下一層
  for (let f = 1; f < room.floorIndex; f++) {
    path.push([LANE_B_X, -3.0], [LANE_B_X, -2.0], [LANE_B_X, 6.0], [LANE_B_X, 6.8], [LANE_A_X, 6.8], [LANE_A_X, 6.0], [LANE_A_X, -2.0], [LANE_A_X, -3.0])
  }
  const x = room.door[0]
  path.push([x, -3.0], [x, -4.8], hallPoint(roomId), roomSpots(roomId)[0])
  return path
}

/** 某個位置的地面高度：樓梯、平台、各層地板裡，挑最接近目前高度的那個 */
export function surfaceY(x: number, z: number, ref: number) {
  const c: number[] = []
  // 1F 地板：A 道底下是實心樓梯，不算地板
  if (!(x >= 5.55 && z > -2 && z < 6)) c.push(0)
  const notTop = ROOM_FLOORS.slice(0, -1)
  for (const f of ROOM_FLOORS) if (z <= -1.95) c.push(f.y)
  if (z >= -2 && z <= 6) {
    if (x >= 5.55) {
      c.push((6 - z) * 0.5)
      for (const f of notTop) c.push(f.y + 2 + (6 - z) * 0.25)
    } else if (x >= 3.2) for (const f of notTop) c.push(f.y + (z + 2) * 0.25)
  }
  if (z > 6 && z <= 7.7 && x >= 3.2) for (const f of notTop) c.push(f.y + 2)
  let best = ref
  let d = Infinity
  for (const y of c) {
    if (Math.abs(y - ref) < d) {
      d = Math.abs(y - ref)
      best = y
    }
  }
  return d < 0.8 ? best : ref
}
/** 從房間走樓梯下樓、走出大門 */
export function pathLeaving(roomId: string): [number, number][] {
  const p = pathByStairs(roomId).reverse().slice(1, -1)
  p.push(DOOR)
  return p
}
export const groundY = (rt: GuestRuntime) => (rt.stairs ? rt.y ?? 0 : FLOORS[rt.floor].y)
export const companionY = (rt: GuestRuntime) => (rt.stairs ? rt.cy ?? rt.y ?? 0 : FLOORS[rt.floor].y)
export function pathToRoom(roomId: string): [number, number][] {
  const room = ROOMS.find((r) => r.id === roomId)!
  const x = room.door[0]
  return [ELEVATOR_DOORWAY, ELEVATOR_FRONT, [x, -3.0], [x, -4.8], hallPoint(roomId), roomSpots(roomId)[0]]
}
export const pathIntoCar = (i: number): [number, number][] => [ELEVATOR_DOORWAY, carSpot(i)]
export const SPEED = 1.6
/** 客人排隊的耐心（遊戲秒）。原本 100 太趕，拉長到 170 */
const BASE_PATIENCE = 170

const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)]

export function slotPosition(index: number): [number, number] {
  return [0.4, -2.4 + index * 0.95]
}

interface GuestStore {
  guests: Guest[]
  spawnedToday: number
  nextSpawn: number
  /** override：指定訂房內容（超賣事件用） */
  spawn: (override?: Partial<Booking>) => void
  setState: (id: string, state: GuestState, patch?: Partial<Guest>) => void
  say: (id: string, line: string, seconds?: number) => void
  /** 記下客人想說的話，但不說出來（玩家點他時才講） */
  remark: (id: string, line: string) => void
  /** 玩家點客人：跟他聊一句（看他現在的狀況） */
  talk: (id: string) => void
  giveKey: (id: string, key: Item) => boolean
  /** 房卡和找零都拿到了：出發去房間 */
  depart: (id: string) => void
  hit: (id: string, how: 'punch' | 'throw') => void
  leaveAngry: (id: string) => void
  /** 退房時間到：要嘛直接把房卡丟櫃台走人，要嘛下樓排隊辦退房 */
  startCheckout: (id: string) => void
  /** 帳單結完：刷卡直接走；付現金就先等找錢 */
  finishCheckout: (id: string) => void
  resetForNewDay: () => void
}

export const useGuests = create<GuestStore>((set, get) => ({
  guests: [],
  spawnedToday: 0,
  nextSpawn: 6,

  spawn: (override) => {
    const id = newId('guest')
    const day = useGame.getState().day
    const week = weekOf(day)
    // 幾個人住幾人房：三人組 12%；第 2 週起四人家庭 6%（四人房開放）；其他一半一人、一半兩人
    const r = Math.random()
    const people = week >= 2 && r < 0.06 ? 4 : r < 0.18 ? 3 : Math.random() < 0.5 ? 1 : 2
    const family = people >= 3
    // 第 2 週起：三分之一是回頭客，大多還是上次那個個性
    const regulars = week >= 2 ? returningNames(day) : []
    const used = namesInUse()
    const freeRegulars = regulars.filter((n) => !used.has(n))
    const freeNames = NAMES.filter((n) => !used.has(n))
    const name = freeRegulars.length && Math.random() < 0.35 ? pick(freeRegulars) : pick(freeNames.length ? freeNames : NAMES)
    const member = week >= 2 ? memberOf(name) : undefined
    const tag = member && Math.random() < 0.85 ? member.tag : family && Math.random() < 0.5 ? '帶嬰兒' : rollTag(day)
    const stay = Math.random()
    const booking: Booking = {
      id: newId('booking'),
      guestId: id,
      guest: name,
      en: EN_NAMES[name] ?? name,
      people,
      beds: BEDS_FOR_PEOPLE[people],
      // 房間只有 8 間：快一半是「休息」（當天退房），其餘多半住 1 晚
      ...(stay < 0.45 ? { nights: 1, restHours: 3 + Math.floor(Math.random() * 2) } : { nights: stay < 0.9 ? 1 : 2 }),
      payment: Math.random() < 0.6 ? '現金' : '信用卡',
      tag,
      note: tag ? pick(TAG_DEFS[tag].notes) : pick(PLAIN_NOTES),
      room: null,
      member: member ? { visits: member.visits, tag: member.tag } : undefined,
      check: rollCheck(day, EN_NAMES[name] ?? name),
    }
    if (override) Object.assign(booking, override)
    fitNoteToCheck(booking, day)
    rollWake(booking, day)
    const coffee = useGame.getState().upgrades.coffee ? 1.3 : 1
    const guest: Guest = {
      id,
      name,
      color: pick(COLORS),
      hat: pick(HATS),
      bookingId: booking.id,
      formId: null,
      state: 'enter',
      queuedAt: useGame.getState().simTime,
      patience: BASE_PATIENCE * coffee,
      maxPatience: BASE_PATIENCE * coffee,
      line: null,
      lineUntil: 0,
      punched: false,
      room: null,
      companion: booking.people >= 2 ? { name: pick(NAMES.filter((n) => n !== name)), color: pick(COLORS), hat: pick(HATS) } : null,
      kids: Math.max(0, booking.people - 2),
    }
    guestRuntime.set(id, { x: DOOR[0], z: DOOR[1], rot: Math.PI, floor: 0, path: [], nextIdle: 0, cx: DOOR[0] + 0.6, cz: DOOR[1] + 0.6, crot: Math.PI })
    pendingBookings.set(booking.id, booking)
    set({ guests: [...get().guests, guest], spawnedToday: get().spawnedToday + 1 })
  },

  setState: (id, state, patch) => {
    set({ guests: get().guests.map((g) => (g.id === id ? { ...g, ...patch, state } : g)) })
    const rt = guestRuntime.get(id)
    if (rt && state === 'toElevator') rt.path = [...TO_ELEVATOR]
    if (rt && state === 'angry') rt.path = [DOOR]
  },

  say: (id, line, seconds = 3) => {
    const simTime = useGame.getState().simTime
    const g = get().guests.find((x) => x.id === id)
    if (g) useDialogue.getState().speak(g.name, line, guestRuntime.get(id)?.floor ?? 0, seconds + 0.5)
    set({ guests: get().guests.map((g) => (g.id === id ? { ...g, line, lineUntil: simTime + seconds } : g)) })
  },

  remark: (id, line) => {
    const simTime = useGame.getState().simTime
    set({ guests: get().guests.map((g) => (g.id === id ? { ...g, line, lineUntil: simTime + 25 } : g)) })
  },
  talk: (id) => {
    const g = get().guests.find((x) => x.id === id)
    if (!g) return
    const game = useGame.getState()
    const booking = game.bookings.find((b) => b.id === g.bookingId) ?? pendingBookings.get(g.bookingId)
    const task = g.room ? game.tasks.find((t) => t.room === g.room) : undefined
    let line: string
    if (g.state === 'inRoom' && game.fire?.room === g.room) line = '失火啦！！快來人啊！'
    else if (g.state === 'inRoom' && task) line = task.target === 'door' && !task.need ? '幹嘛？我又沒怎樣' : task.need === 'food' ? '我的宵夜咧？外送說放在櫃台了耶' : `${task.text}，快幫我處理！`
    else if (g.line && g.lineUntil > game.simTime) line = g.line
    else if (g.state === 'tourWait') line = pick(['導遊說房卡會給他，我等他叫我', '我們團的人都在這裡等喔', '你是飯店的？可以先給我房卡嗎？……喔要給導遊喔'])
    else if (g.state === 'enter' || g.state === 'queue') line = '我在排隊，快一點喔'
    else if (g.state === 'desk') line = greetFor(booking)
    else if (g.state === 'waitRoom') line = '房間分好了嗎？'
    else if (g.state === 'waitKey') line = booking?.room ? `我是 ${booking.room}，房卡給我一下` : '房卡呢？'
    else if (g.state === 'waitChange' || g.state === 'checkoutPay') line = '還沒找錢喔'
    else if (g.state === 'checkoutQueue' || g.state === 'toCheckout') line = '我要退房，等一下喔'
    else if (g.state === 'checkoutDesk') line = '退房～帳單好了嗎？'
    else if (g.state === 'inRoom') line = pick(['房間很舒服，謝謝', '有事我會打電話', '可以幫我推薦附近好吃的嗎？'])
    else line = pick(['你好！', '嗨～', '辛苦了'])
    get().say(id, line, 3)
  },
  giveKey: (id, key) => {
    const g = get().guests.find((x) => x.id === id)
    const game = useGame.getState()
    const booking = game.bookings.find((b) => b.id === g?.bookingId)
    if (!g || !booking) return false
    if (g.state !== 'waitKey' || !booking.room) {
      get().say(id, booking.room ? '我已經拿到房卡了' : '我還沒辦好入住耶', 2.5)
      return false
    }
    if (key.room !== booking.room) {
      get().say(id, `這是 ${key.room}，我是 ${booking.room} 耶！`, 3)
      useGame.setState({ bookings: game.bookings.map((b) => (b.id === booking.id ? { ...b, slip: true } : b)) })
      get().setState(id, g.state, { patience: g.patience - 10 })
      return false
    }
    game.updateItem(key.id, { held: false, withGuest: true })
    // 現金還沒收（還沒找錢）就先等著，找完錢才走
    if (unpaid(booking.guest)) {
      get().setState(id, 'waitChange')
      get().say(id, '好，房卡拿到了，那找錢呢？', 3)
      return true
    }
    get().depart(id)
    return true
  },

  depart: (id) => {
    const g = get().guests.find((x) => x.id === id)
    const game = useGame.getState()
    const booking = game.bookings.find((b) => b.id === g?.bookingId)
    if (!g || !booking?.room) return
    recordStay(g.name, booking.tag, game.day)
    scoreCheckIn(booking)
    // 休息：幾小時後退房；只住一晚：隔天早上退房潮下樓
    const checkoutAt = booking.restHours ? game.clockMin + booking.restHours * 60 : booking.tour ? tourCheckoutAt() : booking.nights <= 1 ? morningCheckout(wakeLeave(booking)) : undefined
    if (checkoutAt !== undefined) {
      useGame.setState({ bookings: useGame.getState().bookings.map((b) => (b.id === booking.id ? { ...b, checkoutAt } : b)) })
    }
    const st = game.stats
    useGame.setState({ stats: { ...st, served: st.served + 1 } })
    const room = ROOMS.find((r) => r.id === booking.room)!
    // 住 2F 的人大多走樓梯，高樓層偶爾也有人想運動一下
    const walk = Math.random() < (room.floorIndex === 1 ? 0.6 : 0.25)
    if (walk) {
      get().setState(id, 'toRoom', { room: booking.room })
      const rt = guestRuntime.get(id)
      if (rt) Object.assign(rt, { path: pathByStairs(room.id), stairs: true, y: 0, cy: 0 })
      get().say(id, room.floorIndex === 1 ? `謝謝！${booking.room}，才二樓，我走樓梯就好` : `謝謝！我走樓梯上去，順便運動`, 3)
    } else {
      get().setState(id, 'toElevator', { room: booking.room })
      get().say(id, `謝謝！${booking.room} 是吧，我搭電梯上去`, 3)
    }
  },

  hit: (id, how) => {
    const g = get().guests.find((x) => x.id === id)
    if (!g || g.state === 'angry') return
    const lines =
      how === 'punch'
        ? ['你打我？！', '這間飯店是怎樣啦！', '我要找你們經理！', '好痛……我只是來住宿的']
        : ['哎唷！你丟我幹嘛！', '這就是你們的迎賓服務？', '我要給一星！', '……我只是想問廁所在哪']
    get().say(id, pick(lines), 2.5)
    const patience = g.patience - (how === 'punch' ? 30 : 15)
    get().setState(id, g.state, { patience, punched: g.punched || how === 'punch' })
    if (how === 'punch' && !g.punched) useGame.getState().addComplaint(1, `${g.name} 被櫃台人員揍了`)
  },

  leaveAngry: (id) => {
    const g = get().guests.find((x) => x.id === id)
    if (!g) return
    // 團員、導遊沒地方去：不會走，只會抱怨
    if (g.tour) {
      get().setState(id, g.state, { patience: g.maxPatience })
      return
    }
    const game = useGame.getState()
    if (isCheckingOut(g)) {
      // 退房等太久：房卡丟在櫃台，minibar 不付了，直接走人
      const b = game.bookings.find((x) => x.id === g.bookingId)
      if (b) game.checkOut(b.id)
      useGame.setState({ items: useGame.getState().items.filter((i) => !(i.kind === 'cash' && i.payer === g.name)) })
      game.addComplaint(1, `${g.name} 退房等太久，minibar 也不付了`)
      if (game.panel === 'checkout' && game.checkoutGuest === id) useGame.setState({ panel: null, checkoutGuest: null })
      get().setState(id, 'angry')
      get().say(id, pick(['不等了！冰箱的錢我不付了！', '退個房要退到明年喔？', '房卡放這，我走了！']), 3)
      return
    }
    if (g.formId) game.removeItem(g.formId)
    const booking = game.bookings.find((b) => b.id === g.bookingId)
    // 收了單還讓客人氣走：連擊中斷
    if (booking?.formAt !== undefined && game.combo > 0) {
      game.showToast(`連擊中斷（停在 ${game.combo} 連）：${g.name} 等到氣走了`)
      useGame.setState({ combo: 0 })
    }
    if (booking) {
      // 房卡還回櫃台，現金拿回去
      game.checkOut(booking.id)
      useGame.setState({ items: useGame.getState().items.filter((i) => !(i.kind === 'cash' && i.payer === booking.guest)) })
    }
    const st = useGame.getState().stats
    useGame.setState({ stats: { ...st, angry: st.angry + 1 } })
    game.addComplaint(1, `${g.name} 等太久，氣到走人`)
    game.showToast(`${g.name} 等太久，氣到走人了！`)
    get().setState(id, 'angry', { formId: null })
    get().say(id, '不住了！我要去隔壁那間！', 3)
  },

  startCheckout: (id) => {
    const g = get().guests.find((x) => x.id === id)
    const game = useGame.getState()
    const b = game.bookings.find((x) => x.id === g?.bookingId)
    const rt = guestRuntime.get(id)
    if (!g || !b?.room || !rt) return
    const leave = pathLeaving(b.room)
    // 休息的客人一半直接把房卡丟櫃台就走（跟以前一樣）
    if (b.restHours && Math.random() < 0.5) {
      game.checkOut(b.id)
      game.showToast(`${g.name} 休息完把房卡丟在櫃台就走了，${b.room} 空出來`)
      get().remark(id, pick(['休息夠了，掰掰！', '時間到啦，走囉', '下次再來休息']))
      get().setState(id, 'leaving')
      Object.assign(rt, { path: leave, stairs: true, y: FLOORS[rt.floor].y, cy: FLOORS[rt.floor].y })
      return
    }
    // 團客：遊覽車在等，房卡丟櫃台就衝上車；minibar 記在旅行社帳上（月結）
    if (b.tour) {
      const mini = folioTotal(rollFolio(true, bookedPrice(b)))
      game.checkOut(b.id)
      if (mini > 0) game.addMoney(mini, `${b.guest} minibar（旅行社月結）`)
      game.showToast(`${g.name} 把 ${b.room} 房卡丟櫃台衝上遊覽車${mini > 0 ? `（minibar $${mini} 記旅行社帳）` : ''}`)
      get().remark(id, pick(['車要開了！房卡放這！', '導遊在按喇叭了啦！', '早餐我拿了兩個麵包，噓——']))
      get().setState(id, 'leaving')
      Object.assign(rt, { path: leave, stairs: true, y: FLOORS[rt.floor].y, cy: FLOORS[rt.floor].y })
      return
    }
    // 延後退房的人帳昨天就結了：空帳單，交房卡就好
    const folio = b.lateDone ? { minibar: [] } : rollFolio(!b.restHours, bookedPrice(b))
    useGame.setState({ bookings: game.bookings.map((x) => (x.id === b.id ? { ...x, folio } : x)) })
    get().remark(id, b.lateDone ? pick(['睡飽了！退房～', '這是我睡過最好的一覺', '下午了喔？我還以為才八點']) : pick(['下樓退房囉', '退房退房', '昨晚睡得不錯']))
    get().setState(id, 'toCheckout', { patience: g.maxPatience })
    Object.assign(rt, { path: [...leave.slice(0, -1), [0.4, 1.4] as [number, number]], stairs: true, y: FLOORS[rt.floor].y, cy: FLOORS[rt.floor].y })
  },

  finishCheckout: (id) => {
    const g = get().guests.find((x) => x.id === id)
    const game = useGame.getState()
    const b = game.bookings.find((x) => x.id === g?.bookingId)
    if (!g || !b) return
    const total = b.folio ? folioTotal(b.folio) : 0
    if (total > 0 && b.payment === '現金') {
      game.addItems([cashPile(total, b.guest)])
      get().setState(id, 'checkoutPay')
      get().say(id, `$${total.toLocaleString()} 是吧，給你`, 2.5)
      return
    }
    if (total > 0) {
      game.addMoney(total, `${b.guest} 退房刷卡`)
      game.showToast(`${b.guest} 退房刷卡 +$${total.toLocaleString()}`)
    }
    leaveHotel(id)
  },

  resetForNewDay: () => {
    // 還沒退房的客人留在房間裡；其他人（排隊、生氣的）都清掉
    const bookings = useGame.getState().bookings
    const staying: Guest[] = []
    for (const g of get().guests) {
      const b = bookings.find((x) => x.id === g.bookingId)
      const rt = guestRuntime.get(g.id)
      if (b?.room && g.room && rt) {
        const room = ROOMS.find((r) => r.id === g.room)!
        const [x, z] = roomSpots(g.room)[0]
        Object.assign(rt, { x, z, floor: room.floorIndex, path: [], cx: x + 0.6, cz: z, stairs: false })
        staying.push({ ...g, state: 'inRoom', line: null })
      } else guestRuntime.delete(g.id)
    }
    set({ guests: staying, spawnedToday: 0, nextSpawn: useGame.getState().simTime + 6 })
  },
}))

/** 退房辦完：房卡回櫃台、走出大門 */
export function leaveHotel(id: string) {
  const store = useGuests.getState()
  const g = store.guests.find((x) => x.id === id)
  const game = useGame.getState()
  const b = game.bookings.find((x) => x.id === g?.bookingId)
  const rt = guestRuntime.get(id)
  if (!g) return
  if (b) game.checkOut(b.id)
  if (b?.folio?.lostKey) game.showToast(`你重做了一張 ${b.room} 的房卡，放在櫃台上`)
  store.say(id, pick(['謝謝，下次再來！', '掰掰～', '房間很棒，會給五星']), 2.5)
  store.setState(id, 'leaving')
  if (rt) Object.assign(rt, { path: [DOOR], stairs: false })
}

/** 遊覽車團名單的一組：照一般客人的方式取名字，但不會生成人 */
export function makeTourBooking(override: Partial<Booking>): Booking {
  const used = namesInUse()
  const free = NAMES.filter((n) => !used.has(n))
  const name = pick(free.length ? free : NAMES)
  return {
    id: newId('booking'),
    guestId: '',
    guest: name,
    en: EN_NAMES[name] ?? name,
    people: 2,
    beds: BEDS_FOR_PEOPLE[2],
    nights: 1,
    payment: '信用卡',
    tag: undefined,
    note: '',
    room: null,
    ...override,
  }
}

/** 團員下車排在大廳的位置；導遊站在櫃台右邊 */
const TOUR_SPOTS: [number, number][] = [[2.3, -0.4], [3.5, -0.4], [2.3, 0.9], [3.5, 0.9], [2.9, 2.1]]
const GUIDE_SPOT: [number, number] = [1.55, -2.35]

/** 遊覽車團的人下車：booking 是團員那組，null 是導遊。回傳 Guest id */
export function spawnTourPerson(booking: Booking | null): string {
  const id = newId('guest')
  const store = useGuests.getState()
  const members = store.guests.filter((g) => g.tour === 'member' && g.state === 'tourWait').length
  const name = booking ? booking.guest : '杜導遊'
  const guest: Guest = {
    id,
    name,
    color: booking ? pick(COLORS) : '#f2c230',
    hat: booking ? '#f2c230' : '#c0392b',
    bookingId: booking?.id ?? '',
    formId: null,
    state: booking ? 'tourWait' : 'guide',
    queuedAt: useGame.getState().simTime,
    patience: 999,
    maxPatience: 999,
    line: null,
    lineUntil: 0,
    punched: false,
    room: null,
    companion: booking && booking.people >= 2 ? { name: pick(NAMES.filter((n) => n !== name)), color: pick(COLORS), hat: '#f2c230' } : null,
    kids: 0,
    tour: booking ? 'member' : 'guide',
  }
  const spot = booking ? TOUR_SPOTS[members % TOUR_SPOTS.length] : GUIDE_SPOT
  guestRuntime.set(id, { x: DOOR[0], z: DOOR[1], rot: Math.PI, floor: 0, path: [spot], nextIdle: 0, cx: DOOR[0] + 0.6, cz: DOOR[1] + 0.6, crot: Math.PI })
  if (booking) useGame.setState({ bookings: useGame.getState().bookings.map((b) => (b.id === booking.id ? { ...b, guestId: id } : b)) })
  useGuests.setState({ guests: [...store.guests, guest] })
  return id
}

/** 還沒被收下的訂房單資料（收下訂房單時才進入遊戲的訂房清單） */
export const pendingBookings = new Map<string, Booking>()

/** 企劃書：第 1 週每天 4–8 組，之後每週 +4，最多 20 組 */
/** 12 間房：第 1 週 5–8 組，之後慢慢加到 14 組封頂（尖峰大約住 8–9 間，偶爾要升等或超賣） */
export const guestsPerDay = (day: number) => Math.min(14, 4 + Math.ceil((day * 4) / 7))
/** 在大廳排隊／辦入住中的客人 */
export const isActive = (g: Guest) =>
  g.state === 'enter' || g.state === 'queue' || g.state === 'desk' || g.state === 'waitRoom' || g.state === 'waitKey' || g.state === 'waitChange' || isCheckingOut(g)
/** 在大廳辦退房中（排隊、在櫃台、等找錢） */
export const isCheckingOut = (g: Guest) => g.state === 'checkoutQueue' || g.state === 'checkoutDesk' || g.state === 'checkoutPay'

/** 這位客人的現金還放在櫃台或玩家手上（還沒收進收銀機） */
export const unpaid = (payer: string) => useGame.getState().items.some((i) => i.kind === 'cash' && i.payer === payer)
