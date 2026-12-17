/**
 * 新手教學：第 1 天跟著第一位客人一步一步帶。
 * 不另外記步驟，每幀從遊戲狀態推算「現在該做什麼」，玩家亂做也不會卡住。
 * 教學中：不會來第二組客人，第一位客人也不會等到生氣。
 */
import { create } from 'zustand'
import { useGame, type Item } from './store'
import { guestRuntime, pendingBookings, useGuests } from './guests'

const KEY = 'tutorialDone'

interface TutorialState {
  /** 教學進行中 */
  active: boolean
  /** 跟著的那位客人 */
  guestId: string | null
  /** 完成畫面顯示到這個時間（performance.now 毫秒） */
  doneUntil: number
  start: () => void
  finish: (skipped?: boolean) => void
}

export const useTutorial = create<TutorialState>((set) => ({
  active: false,
  guestId: null,
  doneUntil: 0,
  start: () => set({ active: true, guestId: null, doneUntil: 0 }),
  finish: (skipped) => {
    localStorage.setItem(KEY, '1')
    set({ active: false, doneUntil: skipped ? 0 : performance.now() + 7000 })
  },
}))

/** 第 1 天、沒教過（或網址加 ?tutorial）就開始教學 */
export function maybeStartTutorial() {
  const day = useGame.getState().day
  const force = new URLSearchParams(location.search).has('tutorial')
  if (force || (day === 1 && !localStorage.getItem(KEY))) useTutorial.getState().start()
}

/** 新客人生成後：教學中的第一位客人固定付現金（順便教找零） */
export function onGuestSpawned(id: string) {
  const t = useTutorial.getState()
  if (!t.active || t.guestId) return
  const g = useGuests.getState().guests.find((x) => x.id === id)
  const b = g && pendingBookings.get(g.bookingId)
  if (b) pendingBookings.set(b.id, { ...b, payment: '現金', check: undefined, tag: undefined })
  useTutorial.setState({ guestId: id })
}

/** 教學中：先不要來下一組客人 */
export const tutorialHoldsSpawns = () => {
  const t = useTutorial.getState()
  return t.active && !!t.guestId
}
export const isTutorialGuest = (id: string) => {
  const t = useTutorial.getState()
  return t.active && t.guestId === id
}

export interface TutorialStep {
  /** 第幾步（1–4），給進度點用 */
  n: number
  key?: string
  text: string
  /** 3D 箭頭要指的位置 */
  at?: [number, number, number]
}
export const TUTORIAL_STEPS = 4

const COMPUTER: [number, number, number] = [-1.6, 2.0, -3.3]
const REGISTER: [number, number, number] = [0.75, 1.6, -3.38]
const itemAt = (i: Item | undefined, up = 0.35): [number, number, number] | undefined => (i ? [i.position[0], i.position[1] + up, i.position[2]] : undefined)

/** 現在該做什麼；教學結束（客人走向電梯）時回傳 'done' */
export function currentStep(): TutorialStep | 'done' | null {
  const t = useTutorial.getState()
  if (!t.active) return null
  const game = useGame.getState()
  if (!t.guestId) return { n: 1, text: '第一位客人快到了。用 WASD 走動、滑鼠轉頭，先在櫃台後面等他' }
  const g = useGuests.getState().guests.find((x) => x.id === t.guestId)
  if (!g) return 'done'
  const rt = guestRuntime.get(g.id)
  const guestHead: [number, number, number] | undefined = rt ? [rt.x, 2.3, rt.z] : undefined
  const held = game.held()
  const b = game.bookings.find((x) => x.id === g.bookingId)
  switch (g.state) {
    case 'enter':
    case 'queue':
      return { n: 1, text: '客人走進來了，等他走到櫃台前', at: guestHead }
    case 'desk':
      return { n: 1, key: '左鍵', text: '客人把訂房單放在櫃台上，對著它按左鍵收下', at: itemAt(game.items.find((i) => i.id === g.formId), 0.08) }
    case 'waitRoom':
      if (game.panel === 'computer') return { n: 2, key: '左鍵', text: `點一間跟訂房單「同顏色、同代碼」的空房，分給 ${g.name}` }
      return { n: 2, key: '左鍵', text: '轉身到右手邊的訂房電腦，對著螢幕按左鍵打開', at: COMPUTER }
    case 'waitKey': {
      if (game.panel === 'computer') return { n: 3, key: 'Enter', text: '記住大大的房號，按 Enter 關掉電腦去拿房卡' }
      if (held?.kind === 'keycard' && held.room === b?.room) return { n: 3, key: '左鍵', text: `拿到 ${b?.room} 的房卡了！轉回去對著客人按左鍵交給他`, at: guestHead }
      if (held?.kind === 'keycard') return { n: 3, key: '左鍵', text: `拿錯了，這是 ${held.room}。對著房卡架按左鍵掛回去，再拿 ${b?.room}` }
      const key = game.items.find((i) => i.kind === 'keycard' && i.room === b?.room && !i.withGuest && !i.held)
      // 房卡架上的卡很密：箭頭貼著卡、往前一點，才不會像在指上面那張
      return { n: 3, key: '左鍵', text: `轉身到房卡架，拿 ${b?.room ?? ''} 的房卡`, at: key ? [key.position[0], key.position[1] + 0.04, key.position[2] + 0.12] : undefined }
    }
    case 'waitChange': {
      if (game.panel === 'register') return { n: 4, text: '算一下：客人給的錢 − 房價 = 要找的錢。按 1–5 拿鈔票或硬幣（1 = $1000 … 5 = $10），湊好按 Enter 找錢' }
      const cash = game.items.find((i) => i.kind === 'cash' && i.payer === g.name)
      if (held?.kind === 'cash') return { n: 4, key: '左鍵', text: '拿著錢，對著收銀機按左鍵找零', at: REGISTER }
      return { n: 4, key: '左鍵', text: `${g.name} 付現金，錢放在櫃台上了，拿起來`, at: itemAt(cash, 0.1) }
    }
    default:
      return 'done'
  }
}
