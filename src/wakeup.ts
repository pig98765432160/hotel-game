/**
 * 叫醒服務（Morning Call）：過夜的客人入住時交代「明早幾點叫我」。
 * 時間到了，拿起櫃台的電話聽筒、或點各樓的館內電話，就會打過去。
 * 客人常常「再五分鐘……」又睡著，要再打一次；沒叫到 → 錯過高鐵，衝下樓退房兼客訴。
 */
import { GAME_MIN_PER_SECOND, ROOMS, clockAt, floorIndexAt, formatClock, useGame, type Booking } from './store'
import { useGuests } from './guests'
import { useDialogue } from './dialogue'
import { playerMotion } from './scene/Player'
import { playDing, playRing } from './sound'

export interface Wake {
  /** 幾點叫（遊戲分鐘） */
  at: number
  done?: 'woke' | 'missed'
  tries?: number
  /** 他又睡著了：這之後才能再打 */
  nextTry?: number
}

/** 時間到後多久內要打（遊戲分鐘） */
export const WAKE_WINDOW = 75
/** 提前多久顯示在待辦清單 */
const HEADS_UP = 30
/** 又睡著後等幾秒可以再打 */
const SNOOZE = 5

const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)]
const WAKE_OK = ['……喂？……好……我起來了……（咚）', '啊！幾點了！謝謝謝謝！', '你的聲音好好聽，再說一次早安', '我早就醒了（其實沒有）', '是誰？……喔對，我要趕飛機！']
const SNOOZE_LINES = ['嗯……再五分鐘……', '（電話那頭傳來打呼聲）', '媽……我今天不想上學……', '喂？你是誰？……我在哪？……zzz', '好好好我起來了……（又睡著）']
const WHY = ['趕高鐵', '要搭早班飛機', '要去爬山看日出', '要去排早餐店']

/** 入住時：過夜的客人有機會交代 Morning Call（商務客比較常） */
export function rollWake(b: Booking, day: number) {
  // 住兩晚的人第一個早上不退房，不用叫（叫醒是為了趕車）
  if (day < 4 || b.restHours || b.nights > 1) return
  if (Math.random() > (b.tag === '商務客' ? 0.5 : 0.22)) return
  // 備註已經講了幾點要做什麼，就照備註叫
  const meeting = /6 點要開會|一早要開會/.test(b.note)
  const run = /5 點/.test(b.note)
  const at = meeting ? clockAt(5, 30) : run ? clockAt(4, 45) : pick([clockAt(5, 30), clockAt(6), clockAt(6, 30), clockAt(7)])
  b.wake = { at }
  b.note = `${b.note}（明早 ${formatClock(at)} 要叫醒，${meeting ? '6 點開會' : run ? '要去晨跑' : pick(WHY)}）`
}

const inRoom = (b: Booking) => useGuests.getState().guests.some((g) => g.bookingId === b.id && g.state === 'inRoom')

/** 還沒叫的 Morning Call（依時間排） */
export function pendingWakes() {
  return useGame
    .getState()
    .bookings.filter((b) => b.room && b.wake && !b.wake.done)
    .sort((a, b) => a.wake!.at - b.wake!.at)
}

/** 現在該打的那一通 */
export function dueWake() {
  const clock = useGame.getState().clockMin
  return pendingWakes().find((b) => clock >= b.wake!.at && inRoom(b))
}

/** 快到了：半夜不要快轉過頭 */
export const wakeSoon = () => pendingWakes().some((b) => b.wake!.at - useGame.getState().clockMin < 45)

const patchWake = (id: string, w: Partial<Wake>) =>
  useGame.setState({ bookings: useGame.getState().bookings.map((b) => (b.id === id && b.wake ? { ...b, wake: { ...b.wake, ...w } } : b)) })

/** 拿起電話：打給該叫的房間 */
export function wakeCall(): boolean {
  const b = dueWake()
  if (!b) return false
  const game = useGame.getState()
  if (b.wake!.nextTry && game.simTime < b.wake!.nextTry) {
    game.showToast(`${b.room} 剛掛電話，等 ${Math.ceil(b.wake!.nextTry - game.simTime)} 秒再打`)
    return true
  }
  const tries = (b.wake!.tries ?? 0) + 1
  patchWake(b.id, { tries, nextTry: game.simTime + 3 })
  playRing()
  const floor = floorIndexAt(playerMotion.pos[1])
  useDialogue.getState().speak('你', `早安！${b.room} 的 ${b.guest}，這是您的 Morning Call`, floor, 2)
  setTimeout(() => {
    const woke = Math.random() < (tries === 1 ? 0.55 : tries === 2 ? 0.8 : 1)
    useDialogue.getState().speak(`${b.guest}（電話）`, woke ? pick(WAKE_OK) : pick(SNOOZE_LINES), floorIndexAt(playerMotion.pos[1]), 3.5)
    if (woke) {
      patchWake(b.id, { done: 'woke' })
      useGame.getState().showToast(`${b.room} 叫醒了（打了 ${tries} 次）`)
    } else {
      patchWake(b.id, { nextTry: useGame.getState().simTime + SNOOZE })
      useGame.getState().showToast(`${b.guest} 又睡著了！${SNOOZE} 秒後再打一次`)
    }
  }, 1500)
  return true
}

let lastDing = -99
/** EventDirector 每幀呼叫：時間到提醒、錯過的處理 */
export function tickWake() {
  const game = useGame.getState()
  const clock = game.clockMin
  for (const b of pendingWakes()) {
    const w = b.wake!
    if (clock >= w.at && clock < w.at + 2 && game.simTime - lastDing > 3) {
      lastDing = game.simTime
      playDing()
    }
    // 他自己已經起床下樓了（在排隊退房之類）：不用叫了
    if (clock >= w.at && !inRoom(b) && useGuests.getState().guests.some((g) => g.bookingId === b.id)) {
      patchWake(b.id, { done: 'woke' })
      continue
    }
    if (clock > w.at + WAKE_WINDOW) {
      patchWake(b.id, { done: 'missed' })
      game.addComplaint(1, `${b.guest}：沒有 Morning Call，睡過頭${w.tries ? '（打了但他又睡著）' : ''}`)
      game.showToast(`${b.room} 的 ${b.guest} 睡過頭了！正衝下樓找你算帳`)
      // 馬上退房（他要衝去趕車）
      useGame.setState({ bookings: useGame.getState().bookings.map((x) => (x.id === b.id ? { ...x, checkoutAt: clock } : x)) })
    }
  }
}

/** 待辦清單用 */
export function wakeRows() {
  const game = useGame.getState()
  const clock = game.clockMin
  return pendingWakes()
    .filter((b) => b.wake!.at - clock <= HEADS_UP)
    .map((b) => {
      const w = b.wake!
      const due = clock >= w.at
      const room = ROOMS.find((r) => r.id === b.room)!
      return {
        id: b.id,
        floor: room.floorIndex,
        due,
        tag: `⏰ ${formatClock(w.at)} 叫醒 ${b.room}`,
        text: due
          ? w.nextTry && game.simTime < w.nextTry && w.tries
            ? `${b.guest} 又睡著了，${Math.ceil(w.nextTry - game.simTime)} 秒後再打`
            : `拿起櫃台電話（或各樓館內電話）打給 ${b.guest}`
          : `${b.guest} 交代的 Morning Call，時間到了再打`,
        secs: due ? Math.ceil((w.at + WAKE_WINDOW - clock) / GAME_MIN_PER_SECOND) : undefined,
      }
    })
}
