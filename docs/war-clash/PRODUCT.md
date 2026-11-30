# War Clash

## Platform
web

## Product Purpose
繁體中文 3D 陸海空軍事策略遊戲。以基地建設、實體軍隊作戰、偵查、有限彈藥及後勤為核心，玩家征服虛構國家的城鎮。

## Confirmed requirements
- 陸海空多型軍事裝備與各自獨立 3D 模型，包含人物、航母、登陸艇、補給與救援。
- 城市與工事有防守優勢，偵查後才顯示防禦情報，進攻方可摧毀設施。
- 基地有跑道、電力、訓練、生產、補給與維修；不能無限射擊。
- AI 集結協同，低彈藥與重傷撤退整補；失能載具可救援；通行停滯有防卡死處理。
- 地圖要大，操作簡單，升級門檻低；效能有明確上限。
- 整合 https://happy-skyline.onrender.com 大廳為全新獨立入口。
- 開發資料、圖片、原始碼與說明保存在指定 Google Drive，方便換機接續。
- 最終目標為完成可上市遊戲；未經相應驗收不得宣稱達標。

## Implemented platform choices
Three.js WebGL 2、本地 ESM 靜態資源；大廳沿用原 Node.js + SQLite 帳號系統，獨立表格儲存戰役。模型、材質及音效由程式產生。

## Current release boundary
0.2.0 公開測試版包含 60 座城市及 21 塊陸地。商業驗收仍包括實機美術、完整遊玩平衡、跨 GPU 與瀏覽器、長時間穩定性。
