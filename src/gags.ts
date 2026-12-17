import { create } from 'zustand'

/**
 * 出包的搞笑演出（只管畫面，不改遊戲數值）：
 * splash＝螢幕被噴到；firemen＝消防隊衝進大廳亂噴水；slip＝有人踩到香蕉皮
 */
export type Gag =
  | { id: number; kind: 'splash'; color: string; at: number; until: number }
  | { id: number; kind: 'firemen'; room: string; at: number; until: number }

type NewGag = { kind: 'splash'; color: string } | { kind: 'firemen'; room: string }

const DURATION: Record<Gag['kind'], number> = { splash: 2600, firemen: 14000 }
let seq = 0

export const useGags = create<{ list: Gag[] }>(() => ({ list: [] }))

export function gag(g: NewGag) {
  const at = performance.now()
  const item = { ...g, id: ++seq, at, until: at + DURATION[g.kind] } as Gag
  useGags.setState((s) => ({ list: [...s.list, item] }))
  setTimeout(() => useGags.setState((s) => ({ list: s.list.filter((x) => x.id !== item.id) })), DURATION[g.kind] + 50)
}
