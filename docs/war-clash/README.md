# War Clash — 陸海空聯合作戰

**0.1.0 PUBLIC TEST / 公開測試版**。繁體中文、瀏覽器 WebGL 2 單人即時策略遊戲。現有幾何仍有原型／玩具感；寫實軍事美術是後續方向，尚未達到商業完成品質。

## 本機安裝與啟動

需要 Node.js；根目錄沒有需安裝的 npm 套件，Three.js 已隨專案提供。於專案根目錄執行：

```powershell
node server.js
```

開啟 [本機遊戲](http://localhost:5173)。亦可用 `npm start`。需要支援 WebGL 2 且啟用硬體加速的瀏覽器。

瀏覽器模擬回歸測試：[http://localhost:5173/?selftest](http://localhost:5173/?selftest)。測試模式不修改實際戰役存檔；結果見 `release/simulation-test-results.txt`。`npm run check` 僅檢查主程式語法。

## 遊玩內容

- 25 型獨立建模陸海空與後勤單位、4 組陣營配色；640 × 400 作戰範圍、4 個虛構國家及 18 座城鎮。
- 13 型建築（含指揮中心）；預設自動配置、$650 先遣隊、3 階全軍升級與部隊分組。
- 偵查與戰爭迷霧、可破壞工事、敵軍襲擊、運輸步兵卸載、航母艦載機。
- 有限彈藥、自動撤退補給與維修、失能載具救援；本機持久存檔及獨立帳號雲端戰役。
- 全螢幕 3D 指揮介面、裝備展示、手機收合面板與操作指南；主要手機地圖導航及戰術按鈕至少 44px。

拖曳旋轉、滾輪縮放、WASD 平移；手機亦有直接地圖導航與縮放按鈕。先偵查，集結至少三支健康且有彈藥的部隊後出擊。帳號與雲端 API 由整合大廳後端提供；根目錄 `server.js` 僅提供靜態檔案，本機單獨啟動不包含帳號服務。

## 效能與驗證範圍

我方上限 40 支，全場 80 支；彈體與粒子各 100。30 Hz 固定步長、每影格最多 3 次追趕、背景暫停、低效能自動降低畫質；使用靜態 instancing、合併模型幾何與共用快取。

引擎測試全數通過，包含 18 城各自交火佔領／勝利條件 fixtures 與失敗流程；這不是真人完整戰役通關。測試主機上的 80 單位、30 秒模擬約耗時 298ms，此數字不是渲染 FPS。詳見 `RELEASE_NOTES.md` 與 `RELEASE_CHECKLIST.md`。

## 整合與限制

GitHub： [Nathanyy96/Happy-Skyline](https://github.com/Nathanyy96/Happy-Skyline)。規劃正式入口：[War Clash](https://happy-skyline.onrender.com/war-clash/)；此文件不代表正式部署已驗證。

目前沒有多人模式；路徑、城市掩護、彈道與損傷規則均有簡化。上市前仍需更寫實美術、跨 GPU／瀏覽器／觸控驗證、長時穩定性、真人新手全戰役平衡、伺服器持久磁碟與備份證據、最終授權及無障礙審查。

Three.js 0.170.0（MIT）位於 `vendor`，Barlow Condensed Bold（OFL）位於 `assets`；模型、材質與音效由程式產生。授權文件見 `THIRD-PARTY.md`。發行標記為 0.1.0 PUBLIC TEST。
