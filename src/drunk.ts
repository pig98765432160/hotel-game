/**
 * 喝醉找不到房間：晚上有住客喝完酒回來，跑到別層的走廊，對著別人的房門狂敲。
 * 玩家去找他、點他 → 他跟著玩家走（搭電梯、走樓梯都會跟上）。
 * 他記不得房號（只會報顛倒的數字），要自己去電腦查他住哪間，帶到房門口他就自己進去。
 * 放著不管：被敲門的房客客訴，醉客最後自己爬回房間。
 */
import { create } from 'zustand'
import { FLOORS, ROOMS, clockAt, floorIndexAt, useGame } from './store'
import { guestRuntime, pathToRoom, roomSpots, useGuests, type Guest, type GuestRuntime } from './guests'
import { playKnock } from './sound'
import { playerMotion } from './scene/Player'
import { insideCarXZ } from './scene/Elevator'

/** 放著不管多久（遊戲秒）會被客訴 */
export const DRUNK_TIME = 110
/** 扶起來以後跟著你走多久；丟著不管他會在走廊睡著 */
export const FOLLOW_TIME = 120
/** 剛被送回房的醉客：進房不要再講「房間不錯耶」 */
export const drunkHome = new Set<string>()
/** 晚上 21:00 到凌晨 02:00 才會發生 */
const FROM = clockAt(21)
const TO = clockAt(2)

export interface Drunk {
  guestId: string
  name: string
  /** 他真正的房間 */
  room: string
  /** 被他敲門的房間 */
  wrongRoom: string
  until: number
  following: boolean
}

export const useDrunk = create<{ list: Drunk[] }>(() => ({ list: [] }))
const patch = (id: string, p: Partial<Drunk>) => useDrunk.setState({ list: useDrunk.getState().list.map((d) => (d.guestId === id ? { ...d, ...p } : d)) })
const drop = (id: string) => useDrunk.setState({ list: useDrunk.getState().list.filter((d) => d.guestId !== id) })
export const drunkOf = (guestId: string) => useDrunk.getState().list.find((d) => d.guestId === guestId)

const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)]

const KNOCK = ['開門啦！是我啦！', '老婆～～開門～～', '我的房卡怎麼刷不進去……（拿的是悠遊卡）', '這走廊怎麼一直在轉', '誰把我的房間搬走了！', '叩叩叩！客房服務！……我是客人啦', '你們這間飯店有八樓嗎？有九樓嗎？']
const PICKED = ['你是誰？……好啦你人很好', '你是我媽嗎？', '帶我回家……我付你小費', '我沒醉！我只是……地板在動']
const FOLLOW = ['等……等我……', '你走好快喔', '這電梯好會轉', '嗝——', '我們是好朋友對不對']
const HOME = ['到家了……晚安……', '就是這間！我認得這張床！', '謝謝你，你是好人', '明天……我什麼都不記得了']

const reverse = (s: string) => [...s].reverse().join('')
/** 他記得的房號：數字顛倒、記錯一碼，反正不是對的 */
function clue(room: string) {
  const swapped = room[0] + room[2] + room[1]
  return pick([
    `我住 ${reverse(room)}！……還是 ${swapped}？`,
    `我房號……是我的生日……我生日幾號？`,
    `有個 ${room[0]}……還是 ${Number(room[0]) + 1}？反正有電梯`,
    `我住……有床的那間！`,
  ])
}

export const hasDrunk = () => useDrunk.getState().list.length > 0

/** 現在可以有人喝醉回來嗎 */
export function canDrunk() {
  const game = useGame.getState()
  if (game.clockMin < FROM || game.clockMin > TO || hasDrunk()) return false
  return candidates().length > 0
}

function candidates() {
  const game = useGame.getState()
  return useGuests.getState().guests.filter((g) => {
    if (g.state !== 'inRoom' || !g.room) return false
    const b = game.bookings.find((x) => x.id === g.bookingId)
    return !!b && !b.restHours && !game.tasks.some((t) => t.room === g.room) && game.fire?.room !== g.room
  })
}

/** 醉客出現在別層樓的走廊，對著別人的門敲 */
export function startDrunk() {
  const list = candidates()
  if (!list.length) return
  const g = pick(list)
  const room = ROOMS.find((r) => r.id === g.room)!
  const others = ROOMS.filter((r) => r.floorIndex !== room.floorIndex)
  // 優先敲有人住的門（才有人被吵醒）
  const taken = others.filter((r) => useGame.getState().bookings.some((b) => b.room === r.id))
  const wrong = pick(taken.length ? taken : others)
  const rt = guestRuntime.get(g.id)!
  Object.assign(rt, { floor: wrong.floorIndex, x: wrong.door[0] + 0.3, z: -3.4, stairs: false, y: FLOORS[wrong.floorIndex].y, path: [], atDoor: false, nextIdle: 0 })
  Object.assign(rt, { cx: rt.x + 0.6, cz: rt.z + 0.4, cy: rt.y })
  useGuests.getState().setState(g.id, 'drunk')
  useDrunk.setState({ list: [...useDrunk.getState().list, { guestId: g.id, name: g.name, room: room.id, wrongRoom: wrong.id, until: useGame.getState().simTime + DRUNK_TIME, following: false }] })
  useGame.getState().showToast(`${FLOORS[wrong.floorIndex].label}F 有個喝醉的客人在狂敲 ${wrong.id} 的門，說那是他的房間！去扶他回去`)
}

/** 玩家點醉客：他開始跟著你走，順便報一個錯的房號 */
export function leadDrunk(guestId: string) {
  const d = drunkOf(guestId)
  if (!d) return
  const store = useGuests.getState()
  if (!d.following) {
    patch(guestId, { following: true, until: useGame.getState().simTime + FOLLOW_TIME })
    store.setState(guestId, 'drunkFollow')
    store.say(guestId, `${pick(PICKED)}　${clue(d.room)}`, 4)
  } else store.say(guestId, clue(d.room), 3)
}

const lastKnock = new Map<string, number>()
const floorLost = new Map<string, number>()

/** Guests 每幀呼叫（state 是 drunk / drunkFollow 的客人） */
export function drunkStep(g: Guest, rt: GuestRuntime, now: number) {
  const d = drunkOf(g.id)
  const store = useGuests.getState()
  const game = useGame.getState()
  if (!d) {
    store.setState(g.id, 'inRoom')
    return
  }
  const home = ROOMS.find((r) => r.id === d.room)!
  if (g.state === 'drunk') {
    const wrong = ROOMS.find((r) => r.id === d.wrongRoom)!
    // 在別人門口晃來晃去、敲門、亂喊
    if (rt.path.length === 0 && Math.random() < 0.02) rt.path = [[wrong.door[0] + (Math.random() - 0.5) * 1.6, -3.2 - Math.random() * 0.5]]
    if (now - (lastKnock.get(g.id) ?? 0) > 5) {
      lastKnock.set(g.id, now)
      rt.rot = Math.PI
      if (floorIndexAt(playerMotion.pos[1]) === rt.floor) playKnock()
      store.say(g.id, pick(KNOCK), 3)
    }
    if (now > d.until) {
      drop(g.id)
      const someone = game.bookings.some((b) => b.room === d.wrongRoom)
      game.addComplaint(1, someone ? `${d.wrongRoom} 的客人被醉漢敲門敲到睡不著` : `整層樓都聽到 ${d.name} 在走廊鬼吼鬼叫`)
      game.showToast(`${someone ? `${d.wrongRoom} 的客人` : '隔壁的客人'}受不了，打來客訴了。${d.name} 最後自己爬回 ${d.room}……`)
      sendHome(g, rt, home.id)
    }
    return
  }

  // 跟著走太久沒送到：在走廊睡著，被阿珠拖回房
  if (now > d.until) {
    drop(g.id)
    game.addComplaint(1, `${d.name} 在 ${FLOORS[rt.floor].label}F 走廊睡著打呼，吵到整層`)
    game.showToast(`${d.name} 跟你跟到睡著了，趴在走廊打呼……阿珠把他拖回 ${d.room}`)
    sendHome(g, rt, home.id)
    return
  }
  // 跟著玩家走
  const [px, py, pz] = playerMotion.pos
  const pf = floorIndexAt(py)
  if (pf !== rt.floor) {
    // 玩家換樓層了：等玩家走出電梯／樓梯一下子，他就「跟上來了」
    const since = floorLost.get(g.id) ?? now
    floorLost.set(g.id, since)
    if (now - since > 1.2 && !insideCarXZ(px, pz)) {
      floorLost.delete(g.id)
      const x = Math.max(-7.3, Math.min(7.3, px + 0.9))
      Object.assign(rt, { floor: pf, x, z: pz, y: FLOORS[pf].y, stairs: false, path: [], cx: x + 0.5, cz: pz + 0.5, cy: FLOORS[pf].y })
      store.say(g.id, pick(FOLLOW), 2.5)
    }
    return
  }
  floorLost.delete(g.id)
  const dx = px - rt.x
  const dz = pz - rt.z
  const dist = Math.hypot(dx, dz)
  // 搖搖晃晃地跟在後面 1.2 公尺
  rt.path = dist > 1.4 ? [[px - (dx / dist) * 1.2 + Math.sin(now * 3) * 0.25, pz - (dz / dist) * 1.2]] : []
  if (dist <= 1.4) rt.rot = Math.atan2(dx, dz)
  if (Math.random() < 0.004) store.say(g.id, pick(FOLLOW), 2.5)

  // 走到自己的房門口（或玩家站在他房門口、他就在旁邊）：自己進去
  const meToDoor = Math.hypot(rt.x - home.door[0], rt.z - -3.6)
  const youToDoor = Math.hypot(px - home.door[0], pz - -3.6)
  if (rt.floor === home.floorIndex && (meToDoor < 1.7 || (youToDoor < 1.4 && meToDoor < 3.2))) {
    drop(g.id)
    store.say(g.id, pick(HOME), 3)
    const tip = 200
    game.addMoney(tip, `${d.name} 醉醺醺塞的小費`)
    game.showToast(`你把 ${d.name} 送回 ${d.room} 了！他塞給你 $${tip} 小費（還有一顆滷蛋）`)
    drunkHome.add(g.id)
    store.setState(g.id, 'toRoom')
    rt.path = pathToRoom(home.id).slice(2)
  }
}

/** 自己爬回房間（放著不管的結局） */
function sendHome(g: Guest, rt: GuestRuntime, room: string) {
  const r = ROOMS.find((x) => x.id === room)!
  const [x, z] = roomSpots(room)[0]
  Object.assign(rt, { floor: r.floorIndex, x, z, y: FLOORS[r.floorIndex].y, stairs: false, path: [], cx: x + 0.5, cz: z, cy: FLOORS[r.floorIndex].y, nextIdle: 0 })
  useGuests.getState().setState(g.id, 'inRoom')
}

/** 新的一天：醉客都回房了 */
export function resetDrunk() {
  for (const d of useDrunk.getState().list) {
    const g = useGuests.getState().guests.find((x) => x.id === d.guestId)
    const rt = guestRuntime.get(d.guestId)
    if (g && rt) sendHome(g, rt, d.room)
  }
  useDrunk.setState({ list: [] })
}

