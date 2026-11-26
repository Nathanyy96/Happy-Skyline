# Happy-Skyline 整合與復原

此遊戲為獨立入口 `/war-clash/`，前端位於 `dist/war-clash`。

在 Happy-Skyline 儲存庫根目錄執行 `node server.cjs`，預設 http://127.0.0.1:4173/war-clash/ 。如需不保留帳號資料的本機端到端測試，可執行 `node war-clash-preview.cjs`，使用 http://127.0.0.1:5174/ 。該測試伺服器只用記憶體資料庫，停止後測試帳號與雲端存檔會消失。

Google Drive 中的「獨立原始碼 ZIP」另含 `game/server.js`，切到 game 資料夾後使用 `node server.js`，在 http://localhost:5173/ 開啟靜態預覽；這個啟動方式不提供帳號雲端 API。

後端：`war-clash-service.cjs` 只處理 `/api/war-clash/save`，沿用既有大廳登入 cookie，使用獨立 SQLite 表 `war_clash_saves`，不修改城市的 saves 表內容。請配置並實際驗證持久磁碟；既有 Render 設定本身不能當作磁碟持久性的證據。

測試：`node --test war-clash-model-test.mjs war-clash-http-test.cjs password-auth-test.cjs save-service-test.cjs`。瀏覽器模擬測試：本機入口加 `?selftest`；正式主機不啟用測試掛鉤。

每次更新先在測試資料庫驗證，再更新前端與路由，驗證大廳連結、build.json 與所有模組。回復版本時使用 Git 的反向提交，不覆寫或清空使用者資料庫。修改存檔格式前先備份實際資料庫並進行 migration/restore 演練。
