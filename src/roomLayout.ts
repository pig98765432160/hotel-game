/**
 * 客房格局（場景、事件、客人走位都用這份）。
 * 兩間房格局一樣：x01 西牆在 x = -7.9，x02 在 x = -1.9；走廊牆在 z = -4.1，房間後牆內側在 z = ROOM_BACK。
 * 進門先是一段玄關走道（右邊浴室、左邊隔間牆），走到 HALL_END 才進到臥室。
 */
export const ROOM_BACK = -12.9
/** 玄關走道的盡頭（臥室從這裡開始） */
export const HALL_END = -7.1
/** 玄關走道的西側隔間牆（相對 ox） */
export const HALL_WEST = 2.7
/** 房間比原本加深的距離：靠後牆的家具都往後移這麼多 */
export const D = ROOM_BACK + 7.9

export function roomOx(roomId: string) {
  return roomId.endsWith('01') ? -7.9 : -1.9
}

/** 客房事件：要到房間裡點對應的東西才算處理好 */
export type FixTarget = 'light' | 'toilet' | 'sink' | 'tv' | 'remote' | 'ac' | 'curtain' | 'grill' | 'door'
/** phone: false = 不會從電話來，是房間自己發生的事件 */
export const FIX_DEFS: { target: FixTarget; text: string; hover: string; where: string; phone?: false }[] = [
  { target: 'light', text: '電燈不亮', hover: '修好天花板的燈', where: '天花板的燈' },
  { target: 'toilet', text: '馬桶塞住了', hover: '通馬桶', where: '浴室的馬桶' },
  { target: 'sink', text: '水龍頭漏水', hover: '修水管', where: '浴室的洗手台' },
  { target: 'tv', text: '電視打不開', hover: '拍一拍電視', where: '電視' },
  { target: 'remote', text: '找不到遙控器', hover: '翻床底找遙控器', where: '床底下' },
  { target: 'ac', text: '冷氣不冷', hover: '調整冷氣', where: '床頭上方的冷氣' },
  { target: 'curtain', text: '窗簾拉不起來', hover: '把窗簾拉好', where: '窗簾' },
  { target: 'grill', text: '有人在房間烤肉', hover: '沒收烤肉爐', where: '冒煙的烤肉爐', phone: false },
  // 送物與噪音：在房門口處理（文字依任務另外組）
  { target: 'door', text: '', hover: '敲門', where: '房門口', phone: false },
]

/** 要修的東西在哪（[x, 離地高度, z]），給驚嘆號標記用 */
export function fixSpot(roomId: string, target: FixTarget): [number, number, number] {
  const ox = roomOx(roomId)
  const bedX = roomId.endsWith('01') ? ox + 0.9 : ox + 0.75
  switch (target) {
    case 'light':
      return [ox + 2.6, 3.3, D - 4.2]
    case 'toilet':
      return [ox + 5.4, 1.2, -6.4]
    case 'sink':
      return [ox + 5.5, 1.3, -4.65]
    case 'tv':
      return [ox + 1.5, 1.75, -4.4]
    case 'remote':
      return [bedX, 1.0, D - 6.85]
    case 'ac':
      return [ox + 1.5, 3.4, D - 7.7]
    case 'curtain':
      return [ox + 3.65, 2.95, D - 7.7]
    case 'grill':
      return [ox + 3.0, 1.1, D - 3.4]
    case 'door':
      return [ox + 3.4, 2.4, -3.75]
  }
}
