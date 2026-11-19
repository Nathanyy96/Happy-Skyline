# 霧嶺遠征 TH1–TH19 核對資料

基準是 Supercell 2026 年 11 月 16 日的 TH19 公告。逐級數字從固定的 ClashKing clashy.py 26.11.1 家鄉資料快照整理，並用公告核對新版關鍵級別與例外。原始快照來自 coc.guide。Supercell 公開公告沒有一份能獨立核實每個歷史表格格子的總表，因此整份矩陣標記為遊戲資料快照，官方公告明確確認的部分另列。 [官方更新](https://supercell.com/en/games/clashofclans/blog/release-notes/the-clash-of-titans-update-is-rolling-out/) · [固定版本與來源](https://clashy.clashk.ing/en/latest/advanced/game_data.html)

- [按 TH1–TH19 查新增項目與上限變動](./BY-TOWN-HALL.md)
- [全部逐級數量與最高等級矩陣](./TH1-TH19.md)
- [含每項升級門檻與來源雜湊的 JSON](./home-village.json)
- [固定來源與產生程式](./generate-reference.mjs)
- [上游授權](./UPSTREAM-LICENSE.txt)

## 已接入遊戲的範圍

22 種建築或陷阱使用快照中的合法數量、升級上限、費用、時間與貨幣。費用與時間乘以霧嶺既有的 0.5 係數。TH19 的 20 級牆段上限為 150。8 種對應兵種使用主堡、營舍與研究所門檻。霧嶺的英雄殿保留指定 TH7 開放。

普通兵種、法術、戰團與攻城器編成可跨戰保留。出兵紀錄可以重用合法的位置，會套用目前編成，並回報略過的指令；法術與主動技能由玩家操作。

## 仍需查證或接入的範圍

- 原作收集器與庫房的逐級容量、兵種研究成本和時間尚未換入。快照的研究成本和時間直接保存在來源列，仍要對照它屬於當前等級或下一級。原作建築基礎戰鬥屬性也未全面換入。
- 合併防禦的來源建築消耗、英雄裝備、工匠小屋的防禦與修復升級、守護者、黑暗法術工廠及缺少的兵種仍須接入。建築合併後的實際剩餘數量依合併選擇而異，對照表使用合併前的取得額度。TH19 的城牆配額已接入，較低主堡的歷史限額需再查。
- 資料快照並非霧嶺已實裝清單。原作 TH4 可使用第一位英雄，TH7 才能升級或安裝裝備。霧嶺採先前指定的 TH7 解鎖。 [英雄殿官方說明](https://support.supercell.com/clash-of-clans/en/articles/about-heroes-pets-9.html)
