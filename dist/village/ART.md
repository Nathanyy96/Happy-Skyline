# 霧嶺遠征素材來源

使用內建 ImageGen 新繪四張透明圖集和一張草地材質，再裁切、縮放及轉碼為 WebP。遊戲載入 `dist/village/sprites/` 中的 76 個檔案。靜態部署的同一份資產位於 `deploy-staging/public/village/sprites/`。

圖集共用提示

> Use case: stylized-concept. Asset type: production transparent sprite atlas for original fantasy strategy game Mistvale Keep. Regular equal cells filling square canvas; exact ordering. Each object independently centered within its respective equal grid cell, with wide transparent gutters and at least 12 pixels margin, complete silhouettes, feet or ground contact around 76% of cell height. NO cell outlines, NO background, NO labels or letters. Hand-painted premium strategy video game assets, textured sculpted wood, cool slate stone and patinated metal, detailed painterly shading and carefully shaded contours, three-quarter isometric view from above, north-west daylight, readable at small scale, coherent alpine setting. Create genuinely original character and architectural designs. No flat vector, polygons, or block placeholders. No famous game designs or copied artwork. No terrain tiles connected between objects.

各圖集的提示與格位

- **村莊，4×4。** (1) Alpine blue slate stone citadel, carpenter hut, gold mine with ore cart, teal aether extraction pump. (2) Gold vault, crystalline aether storage tank, military barracks, army camp with tents. (3) Rune library, pine watchtower with archer, copper cannon on pivot, upturned short mortar. (4) Crossbow emplacement, flame brazier tower, prism obelisk, violet distillation well.
- **進階建築與藥水，4×4。** (1) Violet ore vault, raised anti-air bow tower, twin cannon battery, rune ring stone defense. (2) Storm lightning spire, buried stone trigger, spell altar, hero hall. (3) Floating shield shrine, timber pet sanctuary, garrison forge, siege workshop with tall door. (4) Single low stone wall segment aligned isometric, fire potion vial, green healing potion vial, golden speed potion vial.
- **部隊與英雄，5×4。** (1) Sword-and-shield militia, emerald feather archer, bulky living stone knight, blue electric sprite, orange demolition engineer. (2) Purple fire mage, pale green healer, feathered gryphon, silver lance rider, portable cannon gunner. (3) Tree-robed antler druid, red comet dragon with rider, luminous gold giant, masked violet dagger scout, crowned gold female swordswoman. (4) Ice feather bow hero, desert spear general with red armor, airborne violet moon archer, golden armored celestial dragon duke, hooded violet star oracle.
- **靈獸、攻城機械與藥水，5×5。** (1) Ember fox, blue owl, moss rhinoceros, pale antler fawn, icy white stoat. (2) Earth mole, green spined lizard, orange phoenix, blue otter, violet luminous jellyfish. (3) Rainbow crested jay, gold beaked raven, armored ram wagon, balloon airship, mechanical hammer wagon. (4) Canvas tent transport cart, angled log throwing machine, flame tracked cannon, drill siege car, violet portal transport. (5) Flying silver sail barge, ice potion vial, deep purple earthquake potion vial, empty, empty.

草地材質提示

> Use case: stylized-concept. Asset type: seamless hand-painted grass texture tile for the original Mistvale Keep alpine fantasy strategy game. Square, top-down surface texture showing continuous muted fern green soft grass and subtle moss, nuanced matte painterly blades and color variation. This is a tileable game material with equal edge colors and very subtle soft global variations. Soft overhead diffuse ambient daylight. No grid, no objects, stones, paths, trees, borders, crests, characters, watermarks or text. Detailed restrained grass consistent with hand-painted isometric alpine timber-and-slate game buildings.

## 升級外觀

28 種可升級建築各有初始、強化、菁英三套主體。強化造型從 2 級啟用，菁英造型在該建築上限的 65%（無條件進位且至少 3 級）啟用。中間等級使用另外繪製的牆冠、欄杆、支架、旗幟、通風口、燈具等構件，依建築功能安排在不同位置。工匠小屋的現有規則只支援 1 級。戰場和村莊由實際建築等級選用同一套素材，建築面板可預覽下一級。

使用內建 ImageGen 製作五張 4×4 透明圖集。共用提示如下。

> Use case stylized-concept. Production game sprite atlas for the original high-fantasy alpine village strategy game Mistvale Keep. Transparent square atlas, 4×4, absolutely precise equal cells and centered separate assets in the listed reading order. Hand-painted textured slate stone, dark alpine timber, patinated warm metal, cool blue cloth, miniature landscape style, clearly visible architectural silhouettes at tiny scale. Three-quarter isometric downward camera, sunlight from northwest, transparent empty space around every sprite. Each sprite occupies only the middle 78% of its cell, do not touch or cross cells. NO labels, NO dividing lines, NO backdrop, NO floor tile, NO famous game art.

- **前期建築強化圖集。** 加固城堡、雙礦口、雙管汲取器、開放式金庫、加箍晶庫、雙山牆營舍、指揮帳篷、圖書館觀測台、加甲木塔、加長銅砲、雙環迫擊砲、連弩、雙火盆、分裂晶柱和盤管蒸餾井。
- **進階建築強化圖集。** 結晶庫格柵、金屬防空弩架、三管砲台、浮石法陣、帶導電臂的雷塔、鋼顎陷阱、雙槽祭壇、柱廊英雄殿、螺旋柱聖壇、雙獸欄、裝甲煙囪鍛造坊、雙門機關坊和鐵箍城牆。
- **前期建築菁英圖集。** 層疊城垛、機械礦石升降機、雙球冷凝器、六角金庫、三槽晶庫、雙翼營舍、圓頂集結營、銅圓頂研習院、八角哨塔、重甲銅砲、重型曲射砲、旋轉弩台、封閉焰心塔、懸浮稜晶和多級蒸餾塔。
- **進階建築菁英圖集。** 三窗晶堡、雙防空弩、四向哨炮、冠形浮石法陣、分叉導電尖塔、線圈壓板、帶懸吊鍋的祭壇、雙石梯英雄殿、環石守護壇、雙屋靈獸庭院、雙火鍛爐、大拱機關棚和符文城牆。
- **構件圖集。** 燕尾旗、銅通風管、木欄杆、石支架、黃銅罐、銅欄杆、藍玻璃燈、雙煙囪、老虎窗、白藍掛旗、拱窗、外梯、銅矮牆、石板尖飾、符文牆冠和瞭望頂樓。

## 即時 3D 防禦

村莊、戰場和拖曳預覽的 13 種防禦物件改用原創 3D 網格，包括砲台、曲射砲、弩、哨塔、魔法塔、守護聖壇、陷阱與城牆。視圖即時投影網格，依面向和光向著色，砲管與弩架為可轉動、可後座的獨立部件。城牆方向由相鄰牆段決定。防禦升級由網格主體和構件切換；其他建築維持 WebP 升級美術。
