/**
 * 畫面上的爆點（不只跳字）：給 3D 場景讀的短暫特效狀態。
 */
import { create } from 'zustand'

export interface Ride {
  id: string
  /** 遊戲秒：外送員出發的時間 */
  at: number
  room: string
  food: string
}

interface Fx {
  /** 外送員騎機車經過大門 */
  rides: Ride[]
  /** 連擊斷掉：霓虹燈炸掉（performance.now 毫秒） */
  comboBreak: { at: number; n: number } | null
}

export const useFx = create<Fx>(() => ({ rides: [], comboBreak: null }))

/** 外送員一趟要幾秒（進來、停在門口、騎走） */
export const RIDE_TIME = 9

export function addRide(r: Ride) {
  useFx.setState((s) => ({ rides: [...s.rides.filter((x) => r.at - x.at < RIDE_TIME), r] }))
}
