# 模型放這裡

1. 把 .glb 檔放進這個資料夾（建議用 glTF Binary，貼圖包在檔案裡）。
2. 打開 `src/assets/manifest.ts`，在對應項目填上 `url: '/models/檔名.glb'`。
3. 如果大小或方向不對，用同一個項目的 `scale`、`position`、`rotationY` 微調。

沒填 url 或檔案讀不到時，遊戲會自動改用原本的灰盒造型。
