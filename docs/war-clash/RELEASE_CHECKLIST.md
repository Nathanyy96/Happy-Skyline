# Release checklist — 0.2.0 PUBLIC TEST

Checked items describe bounded evidence. Commercial release remains blocked by the unchecked gates.

## Public-test evidence

- [x] Chromium self-test passed all 107 results on 2026-11-30. The [full report](simulation-test-results.txt) includes 60-city map and migration, combat and capture, operational facilities, alliances, and both factions' carrier rescue.
- [x] Bun browser bundle and both standalone Node static-server tests passed, including all five WAV files.
- [x] The 30-second bounded simulation completed in 8.618 s with the 56/260 caps.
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
- [ ] Deploy and verify the 60-city build, cloud saves, route parity and migrations. The currently observed online build is still the 36-city version.

## Commercial release gates

- [ ] Replace/refine prototype and toy-like geometry, terrain and materials with richer realistic art; visually review gameplay and catalog at actual output resolution.
- [ ] Validate supported GPUs and browsers, small touch devices, zoom/input behavior and readable crisp rendering with suitable captures. Soft JPEG evidence is insufficient.
- [ ] Run sustained stability/performance sessions with measured rendering FPS, memory and save/load behavior across supported hardware.
- [ ] Observe actual novice players completing an entire campaign; tune pacing, economy, difficulty and recovery from setbacks. Per-city fixtures do not satisfy this gate.
- [ ] Prove persistent server storage and tested backups in the production environment.
- [ ] Complete final dependency/asset licensing review and distribution notices.
- [ ] Complete accessibility review: keyboard, focus, dialogs, screen-reader semantics, contrast, touch targets, reflow and motion preferences.

Do not label this build commercially finished or photorealistic, and do not close the commercial-ready goal until the required evidence exists.
