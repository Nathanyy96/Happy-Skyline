# War Clash v1.1.49-perf.1 發行驗收

日期為 2026-12-11（亞利桑那時間）。開發基準為 v1.1.49，GitHub 主線提交 `e1a4b6001ca0e280bf498aa9b75bdbdb2b2a3c1b`。

## 修正

- 守軍與襲擊部隊從現有設施空間索引找最近可攻擊目標。保留原本的射程、設施資格和同距離時的選擇順序。
- 港口登船點被設施占用時，陸軍與救援車可走到同一港口附近的可通行集合點再登船。船仍須靠泊，陸軍仍須實際走到集合點。
- 手機的基地／存檔面板與戰術情報欄各有自己的版面空間，匯出與還原按鈕可在兩欄同時展開時操作。
- 自動招募回歸依戰鬥編制計數。救援車仍依原本的獨立人力規則生產。

## 效能

使用 Chromium 在隔離的新地圖戰役測量 851 單位的模擬，先暖機 80 步，再記錄 120 步。舊版與候選交替各跑兩輪，步長固定為 1/30 遊戲秒。

| 版本 | 每步中位數 | 每步第 90 百分位 |
| --- | ---: | ---: |
| v1.1.49 | 7.3–7.5 ms | 9.2–9.3 ms |
| v1.1.49-perf.1 | 4.7–4.8 ms | 7.2–7.3 ms |

兩版各前進約 6.67 遊戲秒，結束均為 851 單位。這組數字量測模擬步進。完整畫面幀率還需要按硬體、縮放倍率、解析度與影格長尾分開測量。

## GitHub Actions

主線、版本分支、PR 及手動執行保留驗收。同一開發分支的新提交可取消已過時的檢查，主線正在執行的檢查會繼續完成。手機備份專項納入既有 Chromium 工作，沿用同一套瀏覽器安裝。發行僅提交程式、樣式、測試和文件。

## 驗收

- 完整引擎回歸 160 項通過。候選版上傳至 GitHub，Render 部署待正式存檔持久性確認。

- Node 核心、靜態回歸、HTTP、驗證及存檔服務共 63 項通過。
- Chromium 全套通過，包含 132 項遊戲內模擬及後續招募、手機操作與舊地圖存檔遷移。手機備份額外測試 320、390、1440 px，涵蓋匯出、取消還原及確認還原。
- 在隔離戰局重驗鏡頭外的 24 部隊。隱藏模型後傷害和命令仍生效，鏡頭移回時模型恢復。
- 使用本機測試資料與 Chromium。實體 iPhone／Safari 與 Render 正式服重啟後的存檔持久性尚未實測。

## 重跑方式

在儲存庫根目錄使用 Node 24。Chromium 腳本沿用 CI 的 Playwright 1.56.1。

```powershell
node --test dist/war-clash/runtime-e2e.mjs
node --test dist/war-clash/static-server-test.mjs dist/war-clash/war-clash-model-test.mjs dist/war-clash/regression-verify.mjs war-clash-http-test.cjs password-auth-test.cjs save-service-test.cjs
node war-clash-browser-test.mjs
node war-clash-mobile-save-browser-test.mjs
node war-clash-offscreen-performance-browser-test.mjs
```

GitHub 瀏覽器續驗發現兩個過時的測試假設。首領標籤會顯示威望。盟軍拖救情境的原始座標會把傷車放到新維修站內，因此改用同城可通行位置。續驗仍要求三輛車各自被實際掛接，並在重傷期間保留盟城維修狀態。維修站佔用傷車座標造成的原地拖救卡住仍待另案修正。
