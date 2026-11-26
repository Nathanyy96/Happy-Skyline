# Release notes — 0.1.0 PUBLIC TEST

2026-11-26. This is a public test build. The commercial-ready objective remains open.

## Included

25 independently modeled unit types with four faction palettes; 18 cities across four fictional countries in a 640 × 400 strategic extent; 13 building types including headquarters. Default automatic construction, a $650 starter force, three upgrade levels and grouping simplify command. Combat includes finite ammunition, fog/reconnaissance, destructible fortifications, enemy raids, infantry transport drops, carrier aircraft, automatic retreat/resupply/repair and vehicle recovery.

The full-screen 3D surface uses Traditional Chinese controls and self-hosted Barlow Latin branding. Mobile panels collapse, help remains accessible, and primary map navigation/tactical targets have a 44px minimum. Three public-test mobile review fixes addressed navigation/tactical targets, help access and compact panel presentation. Local campaign persistence and independent account cloud saves are implemented.

## Evidence and limits

- `release/simulation-test-results.txt`: all engine regression tests passed, including per-city 18-target combat/capture/victory fixtures and defeat handling. These fixtures do not establish a human whole-campaign playthrough or novice balance.
- 80 units over 30 simulated seconds took approximately 298ms on the test host. This measures simulation execution, not rendering FPS or device-wide performance.
- Additional Node tests passed for all 100 unit-type/faction model combinations and storage-denial fallback.
- Existing account/save backend tests and new HTTP route, account isolation and revision checks passed in the integration work.
- Manual local integrated UI: login and upload with 7 units → create 11 → restore 7 → reset to 3 passed. This establishes a local integration flow, not production persistence or backup recovery.
- JPEG evidence in `release` documents desktop, mobile, help, tactics and model views. Its softness does not certify crisp rendering or final art quality.

Own-force/total caps are 40/80; shots/particles each cap at 100. Simulation runs at fixed 30Hz with at most three catch-up steps; static instancing, merged/shared model geometry, automatic lower quality and background pause constrain work.

## Open release gates

Geometry and terrain remain visibly prototype/toy-like despite the requested realistic direction. Richer realistic art, cross-GPU/browser/touch validation, sustained stability, actual novice complete-campaign balance, persistent server volume/backups, and final licensing/accessibility review remain required. See `RELEASE_CHECKLIST.md`.

The planned production route is https://happy-skyline.onrender.com/war-clash/ in Nathanyy96/Happy-Skyline. No production availability or live save verification is asserted here.
