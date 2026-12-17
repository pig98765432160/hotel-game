/**
 * 教學小卡：每種狀況「第一次」發生時，暫停遊戲跳一張小卡，一句話＋按鍵講怎麼處理。
 * 看過的記在 localStorage，之後不會再跳；也可以整個關掉。
 * 不用在各事件裡埋程式：每隔一下看遊戲狀態，符合條件的第一張沒看過的就跳出來。
 */
import { create } from 'zustand'
import { useGame } from './store'
import { pendingBookings, useGuests } from './guests'
import { hasDrunk } from './drunk'
import { dueWake } from './wakeup'
import { useTutorial } from './tutorial'
import { useTour } from './tour'

type Game = ReturnType<typeof useGame.getState>

export interface TipStep {
  /** 按鍵（顯示成小框） */
  key?: string
  text: string
}
export interface TipDef {
  id: string
  icon: string
  title: string
  /** 一句話：發生什麼事 */
  what: string
  steps: TipStep[]
  /** 沒處理會怎樣 */
  ifNot?: string
  when: (g: Game) => boolean
}

const guestsIn = (state: string) => useGuests.getState().guests.some((x) => x.state === state)

export const TIP_DEFS: TipDef[] = [
  {
    id: 'fire',
    icon: '🔥',
    title: '失火了！',
    what: '有一間房間燒起來了，畫面邊緣會變紅、警鈴一直響。',
    steps: [
      { text: '每層樓電梯旁都有滅火器，走過去拿起來' },
      { key: '左鍵', text: '到失火的房間，按住左鍵對準火噴到熄滅' },
    ],
    ifNot: '75 秒內沒滅掉，消防隊會衝進來把大廳噴成游泳池，罰 $3,000',
    when: (g) => !!g.fire,
  },
  {
    id: 'checkout',
    icon: '🧳',
    title: '客人要退房',
    what: '客人下樓了，把房卡放在櫃台上等你結帳。',
    steps: [
      { key: '左鍵', text: '對著櫃台上的房卡按左鍵，打開帳單（房卡會拿在手上；房卡弄丟的客人直接點他）' },
      { text: '帳單上有 minibar 賴帳、延後退房的話，選一個處理方式，再按「結帳」' },
      { text: '付現金的客人會把錢放櫃台：拿去收銀機找錢' },
      { key: '左鍵', text: '把手上的房卡掛回房卡架' },
    ],
    ifNot: '客人等太久會生氣客訴',
    when: () => guestsIn('checkoutDesk'),
  },
  {
    id: 'housekeeping',
    icon: '🧹',
    title: '房間要打掃',
    what: '客人退房後，房間要等房務阿珠打掃完才能再賣。',
    steps: [
      { text: '電腦房況表上寫「🧹 待打掃」的房間，先別給客人' },
      { text: '急著要用：空手上樓，對著房門口的打掃牌子按左鍵快速打掃（可能會漏東西）' },
    ],
    ifNot: '硬把髒房間給客人，他進去會發現，客訴',
    when: (g) => Object.keys(g.housekeeping).length > 0,
  },
  {
    id: 'phone',
    icon: '📞',
    title: '電話響了',
    what: '房客打電話到櫃台，可能是東西壞了、要毛巾，或隔壁太吵。',
    steps: [
      { key: '左鍵', text: '拿起櫃台的聽筒接電話（各樓電梯旁的館內電話也能接）' },
      { key: '1', text: '說「馬上到」：多 45 秒，但沒到客訴加倍' },
      { key: '2', text: '派阿雷去處理（他可能會偷睡）' },
      { text: '講完記得對著電話按左鍵，把聽筒掛回去' },
    ],
    ifNot: '響太久沒人接，客訴',
    when: (g) => g.phone.ringing,
  },
  {
    id: 'fix',
    icon: '🔧',
    title: '房間有東西壞了',
    what: '待辦清單會寫哪一間、什麼壞了、在幾樓。',
    steps: [
      { text: '搭電梯（或走樓梯）上樓到那間門口' },
      { key: 'E', text: '開門走進去' },
      { key: '左鍵', text: '對著壞掉的東西按左鍵，玩修理小遊戲' },
    ],
    ifNot: '倒數結束沒修好，客訴',
    when: (g) => g.tasks.some((t) => t.fromCall && t.target !== 'door'),
  },
  {
    id: 'supply',
    icon: '🧺',
    title: '客人要備品',
    what: '有房客要毛巾或枕頭。',
    steps: [
      { key: '左鍵', text: '到 1F 的備品櫃拿他要的東西' },
      { key: 'E', text: '送到他房門口按 E 開門，客人會走過來' },
      { key: '左鍵', text: '對著客人按左鍵交給他' },
    ],
    when: (g) => g.tasks.some((t) => t.target === 'door' && !!t.need && t.need !== 'food'),
  },
  {
    id: 'noise',
    icon: '📢',
    title: '有人太吵',
    what: '有房客在吵（派對、晨跑、抽菸……），隔壁打來抱怨。',
    steps: [
      { key: 'E', text: '上樓到吵的那間門口，按 E 開門' },
      { key: '左鍵', text: '他走到門口後對著他按左鍵，勸他安靜' },
    ],
    ifNot: '不處理的話，被吵的那間會受不了退房',
    when: (g) => g.tasks.some((t) => t.target === 'door' && !t.need),
  },
  {
    id: 'grill',
    icon: '🍖',
    title: '有人在房間烤肉',
    what: '房卡架上那間的燈在閃紅燈——有人在房間裡烤肉！',
    steps: [
      { key: 'E', text: '上樓到那間門口，按 E 開門進去' },
      { key: '左鍵', text: '對著冒煙的烤肉爐按左鍵沒收（炭一燒紅就點它澆水）' },
    ],
    ifNot: '90 秒內沒沒收，會烤到失火',
    when: (g) => g.tasks.some((t) => t.target === 'grill'),
  },
  {
    id: 'drunk',
    icon: '🍺',
    title: '喝醉的客人',
    what: '有住客喝醉回來，跑錯樓層在敲別人的門。',
    steps: [
      { key: '左鍵', text: '找到他，對著他按左鍵，他就會跟著你走' },
      { text: '他記不得房號（還會亂報），到電腦房況表找他的名字' },
      { text: '帶他走到他自己的房門口就好' },
    ],
    ifNot: '放著不管，被他敲門的客人會客訴',
    when: () => hasDrunk(),
  },
  {
    id: 'overbook',
    icon: '⚔️',
    title: '超賣：兩組人搶一間房',
    what: '訂房網站把最後一間房賣給了兩組人，兩組都拿著確認信來搶。',
    steps: [
      { text: '在電腦上把房間給其中一組' },
      { text: '另一組：幫他升等到別種房，或按「🚕 送去汽車旅館」（飯店出錢）' },
    ],
    ifNot: '拖太久兩組都會氣走',
    when: (g) =>
      g.bookings.some((b) => b.overbook && !b.room) ||
      [...pendingBookings.values()].some((b) => b.overbook && useGuests.getState().guests.some((x) => x.bookingId === b.id)),
  },
  {
    id: 'wake',
    icon: '⏰',
    title: 'Morning Call 時間到',
    what: '有客人交代早上要叫醒他，時間到了。',
    steps: [
      { key: '左鍵', text: '空手拿起櫃台的聽筒，就會打到他房間（或各樓電梯旁的館內電話）' },
      { text: '他可能又睡著，過一下再打一次' },
    ],
    ifNot: '沒叫醒他會睡過頭，衝下樓客訴',
    when: () => !!dueWake(),
  },
  {
    id: 'flood',
    icon: '🛁',
    title: '浴缸滿出來了',
    what: '有客人放洗澡水放到睡著，水快淹到樓下了！',
    steps: [
      { key: 'E', text: '馬上上樓到那間門口，按 E 開門進去' },
      { key: '左鍵', text: '對著浴室洗手台按左鍵，轉水管把水導進排水口（接水管小遊戲）' },
    ],
    ifNot: '沒處理的話水會淹到樓下，一路連環出包',
    when: (g) => g.tasks.some((t) => t.target === 'sink' && t.text.includes('浴缸')),
  },
  {
    id: 'delivery',
    icon: '🛵',
    title: '宵夜外送到了',
    what: '半夜外送員把房客叫的宵夜丟在櫃台就走了。',
    steps: [
      { key: '左鍵', text: '拿起櫃台上的外送袋' },
      { key: 'E', text: '送到他房門口按 E 開門，客人會走過來' },
      { key: '左鍵', text: '對著客人按左鍵交給他' },
    ],
    ifNot: '宵夜涼掉，客訴',
    when: (g) => g.tasks.some((t) => t.need === 'food'),
  },
  {
    id: 'tour',
    icon: '🚌',
    title: '遊覽車團要來了',
    what: '旅行社傳真了團員名單，已經在電腦的「等待分房」裡（標著 🚌）。團員不用填單、不用付錢，團費旅行社月結。',
    steps: [
      { key: '左鍵', text: '倒數結束前，點櫃台的電腦，把名單上的每一組排好房（雙人房不夠就升等到三人、四人房）' },
      { text: '遊覽車到了：舉黃色小旗子的導遊會站在櫃台右邊，團員在大廳等' },
      { key: '左鍵', text: '去房卡架拿排好的房卡，對著導遊按左鍵交給他，他會叫那組上樓（空手點他會說還差誰）' },
      { text: '拖太久導遊會拿大聲公催（客訴），催 3 次還沒排到房的，他會帶去別間住' },
    ],
    when: () => !!useTour.getState().tour,
  },
  {
    id: 'chain',
    icon: '🔗',
    title: '連環出包',
    what: '小問題拖著不處理，會變成下一個更大的問題。',
    steps: [
      { text: '樓上漏水 → 樓下天花板滴水、電燈短路 → 短路沒修會走火 → 消防隊噴水又淹到樓下' },
      { text: '待辦清單上標著「🔗連環」的是骨牌的下一塊，先處理它；有些連環會直接變成客訴，擋不了就算了' },
    ],
    when: (g) => !!g.chainFlash,
  },
]

const SEEN_KEY = 'seenTips'
const OFF_KEY = 'tipsOff'
const readSeen = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]')
  } catch {
    return []
  }
}

interface TipState {
  /** 現在顯示的卡 */
  current: string | null
  seen: string[]
  off: boolean
  /** 關卡後這個時間（performance.now）之前不跳下一張，免得一關掉又跳 */
  quietUntil: number
  show: (id: string) => void
  close: () => void
  setOff: (v: boolean) => void
  reset: () => void
}

export const useTips = create<TipState>((set, get) => ({
  current: null,
  seen: readSeen(),
  off: localStorage.getItem(OFF_KEY) === '1',
  quietUntil: 0,
  show: (id) => {
    const seen = [...get().seen, id]
    localStorage.setItem(SEEN_KEY, JSON.stringify(seen))
    set({ current: id, seen })
  },
  close: () => set({ current: null, quietUntil: performance.now() + 9000 }),
  setOff: (v) => {
    localStorage.setItem(OFF_KEY, v ? '1' : '0')
    set({ off: v })
  },
  reset: () => {
    localStorage.removeItem(SEEN_KEY)
    set({ seen: [] })
  },
}))

/** 現在該跳哪一張（沒有就 null）。只在玩家正在走動、沒開任何面板時跳 */
export function dueTip(): TipDef | null {
  const t = useTips.getState()
  if (t.off || t.current || performance.now() < t.quietUntil) return null
  const g = useGame.getState()
  if (!g.locked || g.panel) return null
  // 電話「按 1／按 2」的卡還在：先讓他選
  if (g.callCard && g.simTime < g.callCard.until) return null
  // 第 1 天教學進行中：先跟著教學走
  const tut = useTutorial.getState()
  if (tut.active || performance.now() < tut.doneUntil) return null
  return TIP_DEFS.find((d) => !t.seen.includes(d.id) && d.when(g)) ?? null
}

export const tipById = (id: string | null) => TIP_DEFS.find((d) => d.id === id)
