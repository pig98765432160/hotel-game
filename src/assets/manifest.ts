/**
 * 美術素材清單：之後換成正式的 3D 模型時，只要改這個檔案。
 *
 * - 把 .glb 檔放進 public/models/，然後在對應項目填上 url（例如 '/models/guest.glb'）。
 * - 沒填 url，或檔案載入失敗，就會繼續用目前的灰盒造型，遊戲照樣能玩。
 * - scale／position／rotationY 用來把模型對齊灰盒的大小與方向（灰盒的原點都在腳底或物體中心，面向 +z）。
 */
export interface ModelEntry {
  /** 說明這是什麼、尺寸參考，給美術看 */
  note: string
  url?: string
  scale?: number
  position?: [number, number, number]
  rotationY?: number
}

export const MODELS = {
  // ── 角色（原點在腳底，面向 +z，身高約 1.8 公尺）
  guest: { note: '客人（可以做多套，之後再加隨機換裝）' },
  'staff-ale': { note: '同事阿雷：懶散、帽子歪一邊' },
  'staff-mei': { note: '工讀生小美：俐落' },
  hand: { note: '玩家右手（第一人稱，原點在手掌中心，手指朝 -z）' },

  // ── 可以拿的物品（原點在物體中心）
  'item-keycard': { note: '房卡 8×12 公分' },
  'item-form': { note: '訂房單 A4（表面文字由程式畫上，模型只要紙張）' },
  'item-receiver': { note: '電話聽筒 20 公分' },
  'item-cash': { note: '鈔票 16×7.5 公分' },
  'item-trash-paper': { note: '紙團 直徑 10 公分' },
  'item-trash-can': { note: '空鋁罐 高 10 公分' },
  'item-trash-banana': { note: '香蕉皮' },
  'item-broom': { note: '掃把 長 1.1 公尺，沿 z 軸躺平' },
  'item-extinguisher': { note: '滅火器 高 50 公分，噴嘴朝 +z' },
  'item-towel': { note: '摺好的毛巾 30×20 公分' },
  'item-pillow': { note: '枕頭 50×32 公分' },
  'item-food': { note: '外送紙袋 22×14×18 公分' },

  // ── 家具與場景（原點在地面中心）
  // Kenney Furniture Kit（CC0）：放在 public/models/kenney/；有 fit 的地方會自動縮放到灰盒大小
  bed: { note: '單人床 1×2 公尺，床頭朝 -z', url: '/models/kenney/bedSingle.glb' },
  'bed-double': { note: '雙人床 1.8×2 公尺，床頭朝 -z', url: '/models/kenney/bedDouble.glb' },
  'bed-bunk': { note: '上下舖 1×2 公尺，床頭朝 -z', url: '/models/kenney/bedBunk.glb' },
  sofa: { note: '大廳沙發 2 公尺寬，椅背朝 +z', url: '/models/kenney/loungeSofa.glb', rotationY: Math.PI },
  plant: { note: '盆栽 高 1.3 公尺', url: '/models/kenney/pottedPlant.glb' },
  nightstand: { note: '床頭櫃 48×45 公分，高 50，正面朝 +z', url: '/models/kenney/cabinetBedDrawerTable.glb' },
  desk: { note: '書桌 110×55 公分，高 77，正面朝 +z', url: '/models/kenney/desk.glb' },
  chair: { note: '書桌椅，面向 -z（書桌）', url: '/models/kenney/chairDesk.glb', rotationY: Math.PI },
  wardrobe: { note: '衣櫃 60×115 公分，高 2.1 公尺，門朝 +x', url: '/models/kenney/bookcaseClosedDoors.glb', rotationY: Math.PI / 2 },
  'tv-cabinet': { note: '電視櫃 120×45 公分，高 50，正面朝 -z', url: '/models/kenney/cabinetTelevision.glb', rotationY: Math.PI },
  toilet: { note: '馬桶，正面朝 -x', url: '/models/kenney/toilet.glb', rotationY: -Math.PI / 2 },
  sink: { note: '浴室洗手台 50×70 公分，高 86，正面朝 -x', url: '/models/kenney/bathroomSink.glb', rotationY: -Math.PI / 2 },
  counter: { note: '櫃台一段 1×0.6 公尺，高 1.08，正面朝 +z（大廳）', url: '/models/kenney/kitchenBar.glb' },
  'coffee-table': { note: '大廳茶几 80×70 公分，高 40', url: '/models/kenney/tableCoffee.glb' },
  tv: { note: '電視 110 公分寬（含腳座高 88），螢幕朝 -z', url: '/models/kenney/televisionModern.glb', rotationY: Math.PI },
  monitor: { note: '訂房電腦螢幕，朝 -z（櫃台內側）', url: '/models/kenney/computerScreen.glb', rotationY: Math.PI },
  keyboard: { note: '鍵盤', url: '/models/kenney/computerKeyboard.glb', rotationY: Math.PI },
  // Kenney Mini Shop（CC0）
  register: { note: '收銀機 46×40 公分，螢幕朝 -z（櫃台內側）', url: '/models/mini-shop/cash-register.glb', rotationY: Math.PI },
  bin: { note: '垃圾桶 直徑 44 公分，高 60', url: '/models/kenney/trashcan.glb' },
  'room-door': { note: '客房門 1×2.35 公尺，原點在門軸（左側），門板朝 +x 延伸' },
} satisfies Record<string, ModelEntry>

export type ModelId = keyof typeof MODELS
