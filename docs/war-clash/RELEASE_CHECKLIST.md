# Release checklist — 0.2.3 PUBLIC TEST

- [x] Chromium passed 121 regression tests, including coalition deployment, scouting visibility, convoy routing, allied rescue and autonomous forces.
- [x] WebGL playthrough confirmed scouting, training and the first city capture. In a staged ten-city attack, every deployed ally was visible and opened fire. Three player tanks followed a safe detour and opened fire at the objective.
- [x] Bun browser bundle and both standalone static-server tests passed.

## 0.2.2 release record

- [x] Chromium passed all 114 self-tests, including allied replies, mobilization, hostile reinforcements, capture, allied health bars and unit provenance.
- [x] Bun browser bundle and both Node static-server tests passed.

## 0.2.1 release record

- [x] Chromium passed all 110 self-tests, including a 357-unit campaign round trip, visible health bars above the former cap, city production and allied replenishment.
- [x] Integrated browser checks passed for mobile training, commands and legacy campaign migration. The isolated cloud server retained a save with more than 260 units.

## 0.2.0 release record

Checked items describe bounded evidence. Commercial release remains blocked by the unchecked gates.

## Public-test evidence

- [x] Chromium self-test passed all 109 results on 2026-11-30. The [full report](simulation-test-results.txt) includes 60-city map and migration, combat and capture, operational facilities, alliances, and both factions' carrier rescue.
- [x] Bun browser bundle and both standalone Node static-server tests passed, including all five WAV files.
- [x] The 30-second bounded simulation completed in 8.466 s with the 56/260 caps.
- [ ] Measure rendering performance across supported devices.
- [x] Node checks passed for 100 model type/faction combinations and storage-denial fallback.
- [x] Existing account/save tests and additional HTTP route/isolation/revision tests passed in local integration.
- [x] Manual local UI login/upload7 → create11 → restore7/reset3 passed.
- [x] Three public-test mobile review fixes applied; desktop/mobile/help/tactics JPEG evidence retained in `release`.
- [x] Three.js MIT and Barlow OFL notices retained; custom procedural models/audio documented.

## Deployment verification

- [x] Verified deployed `/war-clash/`, ten primary asset hashes, 3D launch and return-to-lobby navigation at https://happy-skyline.onrender.com.
- [ ] Verify production login, independent campaign ownership, upload/download, revision conflicts and reset behavior.
- [ ] Establish persistent server volume configuration; demonstrate restart/redeploy survival and backup/restore recovery.
- [x] Release designation aligned to 0.2.0 PUBLIC TEST.
- [x] Deployed 0.2.0 and verified 60 cities, 21 land masses, WebGL startup, governance controls, the canonical route, WAV delivery and the deployed game module hash.
- [x] Integrated browser tests preserved the previous campaign in the 60-city migration. The isolated server verified 60-city cloud round trips and backup recovery.

## Commercial release gates

- [ ] Replace/refine prototype and toy-like geometry, terrain and materials with richer realistic art; visually review gameplay and catalog at actual output resolution.
- [ ] Validate supported GPUs and browsers, small touch devices, zoom/input behavior and readable crisp rendering with suitable captures. Soft JPEG evidence is insufficient.
- [ ] Run sustained stability/performance sessions with measured rendering FPS, memory and save/load behavior across supported hardware.
- [ ] Observe actual novice players completing an entire campaign; tune pacing, economy, difficulty and recovery from setbacks. Per-city fixtures do not satisfy this gate.
- [ ] Prove persistent server storage and tested backups in the production environment.
- [ ] Complete final dependency/asset licensing review and distribution notices.
- [ ] Complete accessibility review: keyboard, focus, dialogs, screen-reader semantics, contrast, touch targets, reflow and motion preferences.

Do not label this build commercially finished or photorealistic, and do not close the commercial-ready goal until the required evidence exists.
