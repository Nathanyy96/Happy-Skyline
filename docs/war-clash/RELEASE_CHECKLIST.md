# Release checklist — 0.1.0 PUBLIC TEST

Checked items describe bounded evidence. Commercial release remains blocked by the unchecked gates.

## Public-test evidence

- [x] Engine regressions pass: 25 model geometries, own40/total80 limits, ammunition and recovery, recon, fortification combat, 18-city target fixtures, victory/defeat and serialization. Record: `release/simulation-test-results.txt`.
- [x] Bounded 80-unit simulation exercised for 30 simulated seconds; approximately 298ms on test host. No render-FPS inference.
- [x] Node checks passed for 100 model type/faction combinations and storage-denial fallback.
- [x] Existing account/save tests and additional HTTP route/isolation/revision tests passed in local integration.
- [x] Manual local UI login/upload7 → create11 → restore7/reset3 passed.
- [x] Three public-test mobile review fixes applied; desktop/mobile/help/tactics JPEG evidence retained in `release`.
- [x] Three.js MIT and Barlow OFL notices retained; custom procedural models/audio documented.

## Deployment verification

- [ ] Verify the deployed `/war-clash/` route, static modules/fonts and return-to-lobby navigation at https://happy-skyline.onrender.com.
- [ ] Verify production login, independent campaign ownership, upload/download, revision conflicts and reset behavior.
- [ ] Establish persistent server volume configuration; demonstrate restart/redeploy survival and backup/restore recovery.
- [x] Release designation aligned to 0.1.0 PUBLIC TEST.

## Commercial release gates

- [ ] Replace/refine prototype and toy-like geometry, terrain and materials with richer realistic art; visually review gameplay and catalog at actual output resolution.
- [ ] Validate supported GPUs and browsers, small touch devices, zoom/input behavior and readable crisp rendering with suitable captures. Soft JPEG evidence is insufficient.
- [ ] Run sustained stability/performance sessions with measured rendering FPS, memory and save/load behavior across supported hardware.
- [ ] Observe actual novice players completing an entire campaign; tune pacing, economy, difficulty and recovery from setbacks. Per-city fixtures do not satisfy this gate.
- [ ] Prove persistent server storage and tested backups in the production environment.
- [ ] Complete final dependency/asset licensing review and distribution notices.
- [ ] Complete accessibility review: keyboard, focus, dialogs, screen-reader semantics, contrast, touch targets, reflow and motion preferences.

Do not label this build commercially finished or photorealistic, and do not close the commercial-ready goal until the required evidence exists.
