/**
 * 修理小遊戲的共用介面。
 * 每個小遊戲是一個 React 元件（預設匯出），畫在 640×400 的區塊裡，只用滑鼠（指標沒鎖定）。
 * 過關時呼叫 onWin() 一次；玩家想放棄會按外框的「先不修」，小遊戲本身不用處理。
 */
export interface MinigameProps {
  /** 過關：任務完成、關掉小遊戲 */
  onWin: () => void
  /** 難度 1–3（第 1、2、3 週以後），可以用來調整數量、速度、容許誤差 */
  difficulty: 1 | 2 | 3
}

/** 小遊戲區塊的大小（像素） */
export const MG_W = 640
export const MG_H = 400
