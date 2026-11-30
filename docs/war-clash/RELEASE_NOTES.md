# Release notes — 0.2.3 PUBLIC TEST

- One invitation still reaches the entire alliance. Nearby eligible cities share up to eight offensive reinforcement slots per target. Other members retain their garrisons.
- The attacked city activates up to two reservists per muster check with up to eight active units under the frontline rule. Allied cities outside the fighting keep their existing standing garrisons and reserve rosters.
- Scouting reports defenders and reserves in the city panel. Idle and patrolling enemy units stay off the battlefield display and minimap. Combat and active support remain visible.
- Automatic graphics quality batches military models when the battlefield is crowded.
- Ground units route around hostile cities encountered on the way to a different objective. Allied recovery vehicles can retrieve each other's casualties on land and by carrier, including after a campaign reload.
- Autonomous cities mobilize local reserves under their own command, reinforce the player promptly, and turn their own army against the garrison in an uprising.
- The local browser passed all 121 regression tests. In a ten-city coalition browser scenario, eight allies deployed and fired. The earlier build sent 40 in the same scenario. [Browser report](simulation-test-results.txt)

## 0.2.2 public test

- With reserves available, a city can field four standing defenders. Active fronts muster up to six reservists per wave and can field up to eighteen under the frontline rule. Rival cities update their supply and reserve production every twelve campaign seconds.
- One war invitation reaches the entire player alliance. Each eligible city evaluates its own defense, supplies and travel options. The invitation has no five-unit requirement, and each city retains a home guard before sending troops.
- When city defenses are exhausted, attackers close on hostile ground reinforcements contesting the center. Aircraft and embarked troops cannot hold the city center on their own.
- Player allies have green health bars. The unit inspection panel shows the source city, relevant alliance and current support objective. Units trained in captured cities or released from a garrison can retain a city source through saves.
- Chromium passed all 114 engine self-tests, including coalition invitations, faster mobilization, direct combat with hostile reinforcements and city capture. [Full browser results](simulation-test-results.txt)

## 0.2.1 public test

- Removed the shared 260-unit cap. Player command capacity remains independent of city garrisons and reserves. Rendering batches grow as units are added.
- Rival cities produce supplies and spend surplus stock on reserves. Working military facilities improve output or allow cities to train tanks. Units can replenish from stocked allied depots, and allies can send existing reinforcements.
- Campaign loading and cloud validation accept more than 260 units. The backup and cloud upload size limit is 2 MiB.
- Chromium passed all 110 self-test results, including a 357-unit save, reload and health-bar check, plus city production and allied ammunition resupply. [Full browser results](simulation-test-results.txt)
- Render deployed 0.2.1 from `a94cd24`. Chromium opened the live battlefield with 273 active units across 60 cities, and the live game module matched the deployed source. [Release checks](https://github.com/Nathanyy96/Happy-Skyline/actions/runs/46386126447)

## 0.2.0 public test

Expanded map update. This remains a public test build; the commercial-ready objective remains open.

## Included

25 independently modeled unit types with four faction palettes; allied city forces can accept or decline a battle invitation, attack a selected city, return home after capture, or share occupation garrison and half the city's income; 60 cities across 21 islands and four fictional countries in an approximately 2,980 × 2,070 strategic extent; 13 building types including headquarters. Default automatic construction, a $650 starter force, three upgrade levels and grouping simplify command. Combat includes finite ammunition, fog/reconnaissance, destructible fortifications, enemy raids, infantry transport drops, carrier aircraft, automatic retreat/resupply/repair and vehicle recovery.

The full-screen 3D surface uses Traditional Chinese controls and self-hosted Barlow Latin branding. Mobile panels collapse, help remains accessible, and primary map navigation/tactical targets have a 44px minimum. Three public-test mobile review fixes addressed navigation/tactical targets, help access and compact panel presentation. Local campaign persistence and independent account cloud saves are implemented.

## Evidence and limits

- Chromium self-test passed all 109 results on 2026-11-30. Bun browser bundling and both Node static-server tests passed. The 56-friendly/260-total-unit 30-second simulation took 8.466 s. [0.2.0 browser results](https://github.com/Nathanyy96/Happy-Skyline/blob/71df5b8c96dfff446d4921f9dd6851039692c23b/docs/war-clash/simulation-test-results.txt)
- Cities can retain ownership and income after withdrawing the garrison, remove outposts, or choose reversible autonomy. Autonomous cities protect their local recruitment pool and send spare stationed troops to active fronts.
- Surviving military facilities transfer with a captured city. A captured camp deploys infantry in eight seconds at base upgrade level. Local repair and ammunition production use the city's stock.
- Enemy reinforcements are visible en route and require a valid sea route for transport. Player and enemy carriers can dispatch recovery trucks, retrieve disabled vehicles and return to repair. The suite exercises portable recovery saves and carrier loss.
- A fresh campaign in the regular Chromium game scouted 灰石鎮, trained troops, captured the town, established an outpost and promoted it to autonomy. After reloading that campaign, demotion and outpost removal preserved ownership.
- The world unit cap reserves slots for the player's army during campaign initialization. Cities keep the remaining enemy troops in their reserves until a front requires them.
- Additional Node tests passed for all 100 unit-type/faction model combinations and storage-denial fallback.
- Existing account/save backend tests and new HTTP route, account isolation and revision checks passed in the integration work.
- Manual local integrated UI: login and upload with 7 units → create 11 → restore 7 → reset to 3 passed. This establishes a local integration flow, not production persistence or backup recovery.
- JPEG evidence in `release` documents desktop, mobile, help, tactics and model views. Its softness does not certify crisp rendering or final art quality.

Own-force/total caps are 56/260; shots/particles each cap at 100. Simulation runs at fixed 30Hz with at most three catch-up steps; static instancing, merged/shared model geometry, automatic lower quality and background pause constrain work.

## Open release gates

Geometry and terrain remain visibly prototype/toy-like despite the requested realistic direction. Richer realistic art, cross-GPU/browser/touch validation, sustained stability, actual novice complete-campaign balance, persistent server volume/backups, and final licensing/accessibility review remain required. See `RELEASE_CHECKLIST.md`.

The 0.2.0 60-city build went live on 2026-11-30. Chromium loaded the production 3D battlefield, the 60 city choices and 21 land masses, and the autonomy and outpost controls. The deployed game module matched release commit `71df5b8`. The canonical route and WAV delivery passed. Unauthenticated cloud access returned HTTP 401. Local integration tests verified 60-city cloud round trips, account isolation, revisions, restart and SQLite backup recovery. Production account and persistent volume behavior still require separate verification. [Live game](https://happy-skyline.onrender.com/war-clash/) · [Release checks](https://github.com/Nathanyy96/Happy-Skyline/actions/runs/46379999841)
