import { create } from 'zustand'

export interface Line {
  id: number
  speaker: string
  text: string
  /** 講話的人在哪一層（FLOORS 索引），用來標「樓上」「樓下」 */
  floor: number
  until: number
}

interface DialogueStore {
  lines: Line[]
  speak: (speaker: string, text: string, floor: number, seconds?: number) => void
  prune: () => void
}

let lineId = 0
const now = () => performance.now() / 1000

/** 角色講的話：顯示在畫面下方的對話框，不再放在頭上 */
export const useDialogue = create<DialogueStore>((set, get) => ({
  lines: [],
  speak: (speaker, text, floor, seconds = 3.5) => {
    // 同一個人講新的話就把舊的換掉
    const others = get().lines.filter((l) => l.speaker !== speaker && l.until > now())
    set({ lines: [...others, { id: ++lineId, speaker, text, floor, until: now() + seconds }].slice(-3) })
  },
  prune: () => {
    const alive = get().lines.filter((l) => l.until > now())
    if (alive.length !== get().lines.length) set({ lines: alive })
  },
}))

/** 某個人現在是不是在講話（頭上顯示小對話圖示用） */
export const isSpeaking = (speaker: string) => useDialogue.getState().lines.some((l) => l.speaker === speaker && l.until > now())
