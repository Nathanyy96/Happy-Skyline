# 3D 資產來源與授權

遊戲的模型採 Kenney 官方公開資產，CC0 1.0。所有下載來源、原始壓縮包及授權檔均保留在工作區；載入模型不依賴外部 CDN。

| 資產 | 官方頁面 | 使用方式 |
|---|---|---|
| City Kit Suburban 2.0 | https://kenney.nl/assets/city-kit-suburban | 多款住宅、樹木、附屬物 |
| City Kit Commercial 2.1 | https://kenney.nl/assets/city-kit-commercial | 商店、公寓、辦公；部分市政暫使用商業模型改作 |
| City Kit Industrial 2.0 | https://kenney.nl/assets/city-kit-industrial | 廠房、風機、太陽能板、水槽、煙囪、貨櫃 |
| City Kit Roads 2.2 | https://kenney.nl/assets/city-kit-roads | 直路、彎路、T 字路、十字路、路燈、號誌、施工物件 |
| Car Kit 3.1 | https://kenney.nl/assets/car-kit | 轎車、SUV、計程車、貨車、消防、警車、救護、垃圾車 |

各包原始 License.txt 存於 dist/assets/對應目錄。所有模型屬低多邊形遊戲資產，並非 Cities: Skylines 的擷取內容。

Three.js 0.180.0，MIT 授權；本機檔案位於 dist/vendor，授權見 THREE-LICENSE.txt。下載自 https://registry.npmjs.org/three/-/three-0.180.0.tgz 。

classic.html 前版曾以加長廂型車作為暫用模型；目前主頁公車為本專案原創程式模型（vehicle-models.js）。部分專用市政建築仍共用模型，後續應製作專屬校園、醫院、銀行、處理廠與公車資產。未宣稱是寫實或 AAA 模型品質。

v0.5 的細格建造版沿用已授權的本機 Kenney 建築、樹木及車輛模型（實際載入 28 個 GLB）。道路剖面、院子、圍籬、停車位線、收費升降桿由專案程式產生；沒有擷取或重新發布 Cities: Skylines II 的美術資產。細格版停車場使用 sedan / suv 模型，既有公車代理模型僅屬 classic.html 前版。


## v0.9 市政車隊

主頁載入既有 Car Kit 中的 police、firetruck、garbage-truck、ambulance GLB，回收車從同系列清運底盤調整塗裝，依原 CC0 授權使用。公車模型由本專案原創程式建立（倒角殼體、車窗、滑動車門、輪軸及設備），非加長廂型車。公車調度站棚架與場地為本專案程式構建，辦公小屋沿用 Kenney 工業資產。

曾查閱 Quaternius Public Transport 官方頁面，但 Google Drive 下載未通過瀏覽器授權，沒有取得或使用其模型；未使用替代通道下載。
