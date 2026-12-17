# 手忙腳亂大飯店

第一人稱 3D 飯店櫃台模擬遊戲（原型）。你是夜班櫃台，一個人要辦入住、找零、接電話、上樓修馬桶、滅火、對付喝醉的客人和遊覽車團。

飯店真的會遇到的狀況都在這裡，只是被誇張成無厘頭的版本：超賣、假鈔、房間沒打掃、客人搞錯房間、樓上漏水淹樓下……

## 快速開始

需要 Node.js 20 以上。

```powershell
npm install
```

```powershell
npm run dev
```

打開 http://localhost:5173 ，按「點擊開始上班」。

打包成靜態網站：

```powershell
npm run build
```

輸出在 `dist/`。

## 操作

| 操作 | 按鍵 |
| --- | --- |
| 移動／跑步／跳 | WASD／Shift／空白鍵 |
| 轉視角 | 滑鼠 |
| 拉近拉遠 | 滑鼠滾輪 |
| 拿起、放下、交給客人、按按鈕 | 滑鼠左鍵 |
| 把手上的東西丟出去 | 滑鼠右鍵 |
| 開門／關門、細看手上的東西 | E |
| 查看全部訂房單（時間暫停） | Tab |
| 暫停 | Esc 或 P |

## 玩法

一天從遊戲時間 14:00 到隔天 11:00，大約真實時間 8 分鐘。每天結束會結算收入和客訴，然後進升級商店。

- **入住**：客人把訂房單放在櫃台 → 收下 → 用電腦分房 → 收錢、自己算找零 → 從房卡架拿房卡交給客人。
- **客房事件**：電話響了就上樓處理，壞掉的東西各有小遊戲（接水管、通馬桶、拍電視……）。
- **出包**：失火、房內烤肉、淹水往下漏、外送送錯房、喝醉找不到房間、上一位客人還在床上睡。
- **住客個性**：派對咖、淺眠、老菸槍、帶嬰兒……放錯房會互相吵，半夜接抱怨電話。
- **同事**：阿雷會幫忙，但常偷懶，拿東西丟他就會起來做事。
- **後期玩法**：超賣（把客人送去汽車旅館）、叫醒服務、延後退房、遊覽車團（把整團的房卡交給導遊）。
- **連擊**：連續快速辦好入住會累積連擊，門口的「入住之神」霓虹燈會亮起來。

## 測試用網址參數

- `?day=8`：直接從第 8 天開始。

開發模式下，瀏覽器主控台可以用 `__game`、`__guests`、`__player`、`__camera` 等全域變數查看或修改遊戲狀態，例如 `__game.getState().endDay()` 直接跳到當天結算。

## 技術

- [Vite](https://vite.dev) 8 + React 19 + TypeScript
- [three.js](https://threejs.org) + [React Three Fiber](https://r3f.docs.pmnd.rs) + drei
- [Rapier](https://rapier.rs)（物理）
- [Zustand](https://zustand.docs.pmnd.rs)（狀態管理）
- 音效都是 WebAudio 即時合成，沒有音檔。

## 程式結構

```
src/
  store.ts          遊戲狀態：時鐘、金錢、訂房、雙手、客訴
  guests.ts         客人產生、排隊、入住、退房
  events.ts         隨機事件排程（電話、失火、外送……）
  personality.ts    住客個性與衝突規則
  chain.ts          連環出包（淹水往下漏等）
  housekeeping.ts   房務打掃
  overbook.ts       超賣
  tour.ts           遊覽車團
  combo.ts          連擊
  scene/            3D 場景：飯店、電梯、客人、同事、雙手、互動
  ui/               HUD、開始畫面、結帳、教學、小遊戲
public/models/      3D 模型（.glb）
```

## 替換 3D 模型

把 `.glb` 放進 `public/models/`，再到 `src/assets/manifest.ts` 對應的 id 填上 `url`（可以再調 `scale`、`position`、`rotationY`）。檔案讀不到時會自動用灰盒造型。

## 文件

- [DEVLOG.md](DEVLOG.md)：每一輪的開發紀錄。
- [PLAYTEST.md](PLAYTEST.md)：模擬玩家的試玩回饋，以及每輪的後續處理。

## 素材授權

- 家具模型：[Kenney](https://www.kenney.nl) Furniture Kit（CC0）
- 人物模型：Kenney Mini Characters、Mini Shop（CC0）
- 介面圖示：[Lucide](https://lucide.dev)（ISC）

各素材的授權文字放在 `public/models/` 各資料夾的 License.txt。
