/**
 * 連環出包：小問題拖著不處理，會變成下一個更大的問題（禍不單行）。
 *   馬桶塞／水龍頭漏水沒處理 → 水淹到樓下那間（天花板滴水、電燈短路）；2F 的話淹到大廳
 *   短路的燈沒修 → 電線走火 → 失火
 *   烤肉沒收 → 失火（原本就有）
 *   失火太久消防隊來噴水 → 水又淹到樓下
 *   噪音沒處理 → 隔壁房受不了，半夜退房
 * 每多一環，畫面中間跳「連環出包 ×N」。
 */
import { ROOMS, newId, taskHooks, useGame, type RoomTask } from './store'
import { useGuests } from './guests'

/** 第 5 天才教滅火，連環出包也從第 5 天開始 */
const CHAIN_DAY = 5

/** 樓下漏水的修理時間（比一般任務短，水一直滴） */
const LEAK_TIME = 80

const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)]
const HEADLINES = ['禍不單行！', '骨牌倒下去了……', '今天是水逆嗎？', '問題自己長大了', '一個沒處理，全部找上門', '連鎖反應！']

const below = (roomId: string) => {
  const r = ROOMS.find((x) => x.id === roomId)!
  return ROOMS.find((x) => x.floorIndex === r.floorIndex - 1 && x.id.slice(-2) === roomId.slice(-2))
}
const occupied = (roomId: string) => useGame.getState().bookings.some((b) => b.room === roomId)

/** 連環出包計數：畫面跳字、記今天最長的 */
export function chainFlash(n: number, text: string) {
  const s = useGame.getState()
  useGame.setState({
    chainFlash: { n, text, headline: pick(HEADLINES), at: performance.now() },
    stats: { ...s.stats, maxChain: Math.max(s.stats.maxChain ?? 0, n) },
  })
}

/** 水往下流：樓下有人住 → 天花板漏水任務；沒人住 → 要打掃；2F → 淹到大廳 */
function leakDown(from: string, n: number, why: string) {
  const game = useGame.getState()
  const r = below(from)
  if (!r) {
    // 2F 再下去是大廳
    game.addComplaint(1, `${from} 的水沿著樓梯流到大廳`)
    chainFlash(n, `${why} → 水流到 1F 大廳，客人在大廳划船`)
    return
  }
  if (occupied(r.id) && game.tasks.some((t) => t.room === r.id)) {
    // 樓下有人住、已經有別的事在等：雪上加霜，直接客訴
    game.addComplaint(1, `${r.id}：天花板也開始滴水了（${from} 淹下來的）`)
    chainFlash(n, `${why} → 水淹到樓下 ${r.id}，雪上加霜`)
    return
  }
  if (occupied(r.id)) {
    const task: RoomTask = { id: newId('task'), room: r.id, text: `天花板在滴水，電燈短路了（${from} 淹下來的）`, target: 'light', deadline: game.simTime + LEAK_TIME, chain: n }
    useGame.setState({ tasks: [...game.tasks, task] })
    chainFlash(n, `${why} → 水淹到樓下 ${r.id}，電燈短路`)
  } else {
    useGame.setState({ housekeeping: { ...game.housekeeping, [r.id]: { since: game.simTime, flooded: true } } })
    chainFlash(n, `${why} → 水淹到樓下 ${r.id}（空房），要重新打掃`)
  }
}

/** 店內任務逾時（store 呼叫） */
function onExpired(t: RoomTask) {
  const n = (t.chain ?? 1) + 1
  const game = useGame.getState()
  if (game.day < CHAIN_DAY) return
  if (t.target === 'toilet' || t.target === 'sink') return leakDown(t.room, n, `${t.room}「${t.text}」沒人處理`)
  if (t.target === 'light' && t.chain && !game.fire) {
    game.startFire(t.room)
    useGame.setState({ fire: useGame.getState().fire && { ...useGame.getState().fire!, chain: n } })
    return chainFlash(n, `${t.room} 短路的燈沒人修 → 電線走火了！`)
  }
  if (t.target === 'grill' && game.fire?.room === t.room) {
    useGame.setState({ fire: useGame.getState().fire && { ...useGame.getState().fire!, chain: n } })
    return chainFlash(n, `${t.room} 烤肉沒人管 → 失火了！`)
  }
  if (t.target === 'door' && !t.need) {
    // 打電話來抱怨的那間受不了：提早退房
    const b = t.victim && game.bookings.find((x) => x.room === t.victim && !x.restHours)
    if (b) {
      const fv = Number(t.victim!.slice(0, -2)), fn = Number(t.room.slice(0, -2))
      const where = fv === fn ? '隔壁' : fv < fn ? '樓下' : '樓上'
      useGame.setState({ bookings: game.bookings.map((x) => (x.id === b.id ? { ...x, checkoutAt: game.clockMin } : x)) })
      game.addComplaint(1, `${b.guest}：被 ${t.room} 吵到受不了，提早退房`)
      chainFlash(n, `${t.room} 一直吵 → ${where} ${t.victim} 的 ${b.guest} 受不了，拖著行李下樓退房`)
    }
  }
}

/** 消防隊噴完水：水往下淹 */
function onFiremen(room: string, chain?: number) {
  if (useGame.getState().day < CHAIN_DAY) return
  leakDown(room, (chain ?? 1) + 1, `${room} 消防隊噴了一大堆水`)
}

taskHooks.expired = onExpired
taskHooks.firemen = onFiremen

/** 骨牌事件：浴缸放水放到睡著（處理時間比較短，故意讓骨牌容易倒） */
export const FLOOD_TIME = 60
/** 可以淹水的房間：客人人在房間裡、樓下還有房間、那間沒別的事 */
function floodCandidates() {
  const game = useGame.getState()
  const guests = useGuests.getState().guests
  return game.bookings.filter((b) => b.room && below(b.room) && guests.some((g) => g.bookingId === b.id && g.state === 'inRoom') && !game.tasks.some((t) => t.room === b.room) && game.fire?.room !== b.room)
}
export const canFlood = () => floodCandidates().length > 0
export function startFlood() {
  const game = useGame.getState()
  const list = floodCandidates()
  if (!list.length) return false
  // 越高樓層越好（骨牌比較長）
  const b = list.sort((x, y) => ROOMS.find((r) => r.id === y.room)!.floorIndex - ROOMS.find((r) => r.id === x.room)!.floorIndex)[0]
  const task: RoomTask = { id: newId('task'), room: b.room!, text: '浴缸放水放到睡著，水滿出來了', target: 'sink', deadline: game.simTime + FLOOD_TIME }
  useGame.setState({ tasks: [...game.tasks, task] })
  game.showToast(`${b.room} 的 ${b.guest} 放洗澡水放到睡著了！水快淹到樓下，快去浴室洗手台把水管接好（接水管小遊戲）`)
  return true
}
