# 灣岸市 · 線上發佈紀錄

- Site ID：`4586eba8-a085-4f74-9341-0eb4b69ab61b`（名稱：灣岸市 Bayfront City）
- 線上網址（preview，已發佈）：https://site-2fbf7005179b4624a9f7d42c7d1025c6.freebuff.page
- 大廳 `/` → 戰爭／城市模式開局；遊戲 `/game?mode=war|city`
- 部署內容：`deploy-staging/` → worker.js + deploy.json + public/（由 dist 精簡而來，9.2 MiB / 123 檔）
- 精簡掉的（不上線）：dist/tests/、根目錄三份 .bayfront.json 大存檔、Kenney 模型包中遊戲沒用到的 220 個 .glb
- 單機可玩：模擬、存檔（localStorage＋存到本機／讀本機檔）、建築、戰爭／貿易全功能正常（已在線上實測開機＋3D＋60FPS）
- 尚未上線的（需後端）：帳號登入、雲端存檔、雙人配對。線上點登入會顯示「單機模式可直接遊玩」，不擋開局
- 下次更新：改完 dist 後重建 deploy-staging/public（同樣排除規則），sites_deploy 同一 siteId＋新 requestId 即可
