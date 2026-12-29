# Testing and QA Report — Tank Battle: Neon Arena 3D (`feat/3d-remake`, `v4.0.0-beta.1`)

> This report covers the third-person chase 3D campaign (`v4.0.0-beta.1`). The 2D release (`v2.1.0`) is tested separately on `main`; the earlier `v3.0.0-beta.1` top-down beta report is superseded and preserved in git history.

## How to run

```bash
npm run typecheck    # strict TypeScript, includes tests/ and e2e/
npm test             # Vitest unit suite (32 tests)
npm run build        # typecheck + production build into dist/
npm run test:e2e     # Playwright against the production preview
```

Notes:

- On a machine with Chrome installed, Playwright uses system Chrome (`channel: 'chrome'`). In CI it uses Playwright Chromium. In PowerShell locally: `$env:PLAYWRIGHT_CHANNEL='chrome'; npm run test:e2e`.
- Playwright's `webServer` runs `npm run preview -- --port 4173 --strictPort` and reuses an existing server. Vite preview locks by project — stop any old preview process before starting a new one.
- Headless Chrome renders WebGL through SwiftShader here; tests validate correctness and visual output, not real-GPU frame rate.
- Regenerate documentation screenshots after rendering/UI changes:

```bash
npm run build
npm run preview -- --port 4173 --strictPort   # one terminal
node scripts/capture-screenshots.mjs          # another
```

## Test strategy

| Layer | Tool | Scope | Why |
| --- | --- | --- | --- |
| Static | `tsc --noEmit` | App, tests, E2E | Strict type safety across sim/renderer boundary. |
| Unit | Vitest (node) | Terrain/levels, save, 3D simulation | Terrain, driving, shells, AI, waves, and scoring are pure TypeScript with no WebGL dependency. Deterministic RNG injection. |
| End-to-end | Playwright | Production bundle, desktop 1366×768 + mobile 390×844 DPR 2 touch | Real keyboard/mouse/touch input, UI state machine, persistence, layout fit, PWA offline, WebGL context loss/restore. |
| Visual QA | Screenshot script + manual review | Menus, 7 mission/world frames, boss telegraphs, results, pause, mobile | Automated checks cannot judge 3D framing, readability, terrain layering, or HUD balance. |

### Debug hook (`?debug=1`)

| Method | Effect |
| --- | --- |
| `snapshot()` | `{state, screen, level, mission, phase, wave, totalWaves, waveState, waveEnemies, wavesCleared, score, hp, playerX, playerY, playerZ, playerYaw, turretYaw, speed, manualAim, aimX, aimY, aimZ, shells, enemies, kills, elapsed, countdown, ending, stars, combo}` |
| `startLevel(index)` | Starts a 0-based mission (bypasses unlock for QA). |
| `winLevel()` | Defeats all remaining enemies through the normal win path. |
| `hurtPlayer(amount)` | Applies damage through the normal hurt path. |
| `skipCountdown()` | Ends the intro countdown. |
| `clearWave()` | Clears the current wave (spawns any queued enemies, destroys them, triggers intermission/supply drop). |
| `skipIntermission()` | Starts the next wave immediately. |
| `teleportPlayer(x, z, yaw)` | Places the player on the terrain height at (x,z) and resets the camera snap. |
| `webgl()` | `{renderer:'three-chase', calls, triangles, geometries, textures, dpr, contextLost, lowPower, mission}` |

The hook exists only with the query flag. Tests use real keyboard and pointer/touch input; debug methods only set up deterministic states.

## Automated test inventory

### Unit tests — 32/32 passing

- **`tests/levels.test.ts` (6):** 9 missions across 3 worlds with bosses only on 3/6/9 and matching rosters/`campaignEnemyTotal`; 56×56 bounds and valid player spawns (inside arena, not in hazards, unique, not overlapping obstacles near spawns); well-formed surfaces/ramps (ramp feet near base, flat tops at declared height), hazards, and obstacles; Skybridge chasm + raised deck + ramp continuity; Crucible lava pit + two crossing bridges at different heights + corner pillars; Skyline Steps stacked tiers (2.4 top, 1.2 outer, 0 ground).
- **`tests/save.test.ts` (7):** v3 key/defaults (9 missions, 27 stars); corrupt JSON + clamped out-of-range values; migration of the original `tankSave`; record wins/bests/unlocks, ignore losses, star totals; persist/reload; reset clears progress but keeps settings; settings sanitization.
- **`tests/simulation.test.ts` (19):**
  - Physical driving: progressive acceleration and top speed; coast vs brake difference, reverse only after stopping; stationary vs rolling turn rate; climbing Ridge Runner's ramp; steep-side blocking (hull stays outside the cliff); chasm blocking off-bridge and successful bridge crossing.
  - Aiming/turret: manual cursor aiming rotates the turret independently of the hull; aim point lifts onto raised terrain (`terrain + 0.85`); auto-aim locks spawned enemies with lead; manual shell destroys a crate in two hits; shells stop on solid cover without destroying it; triple/rapid pickups, cooldown differences, shell count.
  - Waves/scoring: initial wave event, portals, queue, intermission + supply drop + bonus; skip intermission → wave 2 → flawless clear 3 stars with bonuses/wavesCleared; damage → 2 stars and 3 hits → loss; boss mission 3 waves, boss spawn, telegraphed aim (`enemyAim`), boss shot with big shell.
  - Items/mines/helpers: Repair Kit heals, mine blast damages after invulnerability expires; teleport lands on terrain height; `forwardOf`/`yawToDirection` consistency.

### End-to-end tests — 10 definitions × 2 projects = 20 runs; 10 pass, 10 intentional platform skips

1. **Desktop — menu, physical driving, mouse aim, fire, pause, resume.** Start Campaign / Mission 1 copy; hint dismiss; `W` accelerates/moves forward and coasts; `W+A` steers/curves; mouse move switches to manual aim with a forward aim point and moves the turret; click fires shells; `Esc`/`P`/Resume freeze/restore state; no console errors.
2. **Desktop — win flow unlocks next mission and saves v3 stars.** Win → "Mission 1 Complete" / "Mission Cleared!" / 3 stars / "Next: Mission 2"; storage `neonTankArena3d.save.v3` (`version:3`, stars/unlocked/highScore); play Mission 2 (3 waves); second win; mission select 9 cards, 3 unlocked, "Sentinel Prime" boss badge, locked card disabled, 6/27 stars; menu "Continue Campaign" → Mission 3.
3. **Desktop — loss flow.** 3 hits → "Out of Hearts" / "Tank Needs a Tune-Up" / Try Again; retry restarts Mission 1 with 3 hearts, wave 1, playing.
4. **Desktop — boss mission.** Mission 3 label, wave chip 1/3 → 2/3 → 3/3 across `clearWave`/`skipIntermission`, boss bar visible, `SENTINEL PRIME`, `aria-valuenow=100`, snapshot wave 3 / 3 waves / enemies ≥ 1.
5. **Desktop — how-to, mission select, settings persistence, mute, reset.** How-to copy; locked mission cards; music/shake/volume persist across reload; mute toggles both buses and persists; win → Mission Select → replay unlocked mission → pause → settings (Back to Pause) → double-confirm reset → quit → menu fresh (0/27 stars, Start Campaign), progress cleared while settings kept.
6. **Desktop — offline PWA relaunch.** Service worker controls the page; offline reload shows menu; Play starts Mission 1.
7. **Desktop 3D — chase renderer + WebGL context loss/restore.** Diagnostics: `three-chase`, `contextLost:false`, mission 0, calls > 20, triangles > 800, DPR ≤ 2, overlays attached; real `WEBGL_lose_context` lose → overlay visible + `contextLost:true`; restore → overlay hidden, calls > 15, `W` still drives.
8. **Mobile 3D — touch joystick + FIRE with lightweight profile.** Diagnostics: `three-chase`, calls > 15, triangles > 400, `lowPower:true`, DPR ≤ 1.5; joystick up drives forward (speed > 1.5, `manualAim:false`); FIRE produces shells; no errors.
9. **Mobile portrait — layout + controls.** Body `is-touch`, menu in viewport, no horizontal overflow; touch deck visible; joystick/FIRE sizes and positions below stage; joystick drives; FIRE fires; real taps pause/resume.
10. **Mobile landscape — fit and overlay controls.** 844×390: HUD ≤ 50 px, stage within viewport, joystick lower half, FIRE inside stage bottom-right, no overflow.

## Verification results (`v4.0.0-beta.1`)

| Check | Result |
| --- | --- |
| `npm run typecheck` | Pass |
| `npm test` | 32 passed / 0 failed |
| `npm run build` | Pass — JS 667.12 kB (172.46 kB gzip, includes Three.js), CSS 31.41 kB (7.77 kB gzip), HTML 23.21 kB (5.37 kB gzip), 6 latin WOFF2 fonts, PWA 19 precache entries / 921.10 KiB |
| `npm run test:e2e` | 10 passed / 0 failed / 10 skipped (platform) |
| Offline relaunch (E2E) | Pass with `context.setOffline(true)` |
| Real WebGL context loss/restore (E2E) | Pass — overlay shown, restore hides it, scene redraws, driving works |
| `npm audit --omit=dev` | 0 vulnerabilities |
| Visual QA | 22 current screenshots captured and reviewed (+1 legacy v3 image noted below) |

### Measured WebGL scene stats (headless Chrome, Mission 1, production build)

| | Desktop (1366×768) | Mobile (390×844, DPR 2) |
| --- | --- | --- |
| `dpr` reported | 1 | 1.35 (capped from 2) |
| Draw calls | 85 | 85 |
| Triangles | 8,886 | 8,886 |
| Geometries / textures | 104 / 3 | 105 / 3 |
| `lowPower` flag | false | true |
| Shadow map | 1536 PCF | 512 PCF |

## Visual QA findings and fixes (v4 pass)

Screenshots were captured at desktop 1366×768, mobile portrait 390×844 @2x, and landscape 844×390 @2x from the production build.

1. **Mission 4 crate blocked the bridge lane (fixed).** A crate spawned directly in front of the player, hiding the lava pit/crossing in the opening frame and blocking the straight route onto the central bridge. Moved the south/north crates to (±4.6, ±17.5).
2. **Mission 8 spawns overlapped pillars (fixed).** Found by the new level-data overlap assertion; moved two spawn points to (±24, −18).
3. **Ramp geometry/crossing validated (fixed tests).** Clarified that ramps lie inside the deck footprint; updated Skybridge/Skyline assertions and verified bridge crossing and ramp climb in unit tests and screenshots.
4. **Hull clipped into steep cliffs (fixed).** Added a hull-nose terrain probe to `canTankStand`; cliff test now asserts the hull stays outside the cliff face.
5. **Auto-aim LOS test misplaced (fixed test).** The ridge legitimately blocked line-of-sight from the original test position; the test now uses an open firing lane, while the game keeps terrain-blocked auto-aim.
6. **Shadow filter warning (fixed).** `PCFSoftShadowMap` removed in Three 0.188 → `PCFShadowMap`; browser console is clean in all E2E tests.
7. **Old 2D terminology in UI (fixed).** Menu "Start Adventure / Level 1", "Level Select", result "Level N Complete/Next: Level N" and pause copy now use Mission wording; result message "3D Ace".
8. **Camera too far (fixed).** Chase distance/height reduced after screenshot comparison so the tank reads larger while terrain ahead stays visible.
9. **Wave banner covered the opening frame (fixed capture + tuned).** Banner duration 1.45 s; screenshots wait for it to clear (in-game banners remain for readability).
10. **WebGL warning noise (fixed).** Removed unused old renderer modules and verified zero console warnings/errors in capture and E2E.

### Screenshot evidence (22 current files + 1 legacy in `docs/screenshots/`)

| File | What it shows |
| --- | --- |
| `desktop-menu.png` | Menu over the orbited 3D arena backdrop |
| `desktop-howto.png` | 3D controls, supply drops, star rules, enemies |
| `desktop-settings.png` | Audio, comfort, reset controls |
| `desktop-levels.png` | Mission Select: 9 missions, 3 worlds, 3 boss badges, 0/27 |
| `desktop-gameplay.png` | Mission 1 Ridge Runner spawn: chase view of tank, ridge ramp, crates, portals |
| `desktop-action.png` | Driving/aiming frame on the ridge approach |
| `desktop-skybridge.png` | Mission 2 energy chasm with raised bridge |
| `desktop-bridge-crossing.png` | Tank crossing the Skybridge deck |
| `desktop-crucible.png` | Mission 4 lava pit and crossing bridges |
| `desktop-crucible-bridge.png` | Elevated view from the NS bridge over lava |
| `desktop-boss.png` | Mission 3 boss wave: boss bar, Sentinel Prime on the dais |
| `desktop-boss-fire.png` | Boss wave firefight: aiming telegraph on player, heavy/scout enemies, supply beam |
| `desktop-world-magenta.png` | Mission 7 Skyline Steps (Magenta Foundry) |
| `desktop-world-nova.png` | Mission 9 Nova Overlord (Nova Citadel) |
| `desktop-result-win.png` | 3-star Mission 1 result card |
| `desktop-result-loss.png` | Friendly out-of-hearts result card |
| `desktop-pause.png` | Pause overlay |
| `mobile-menu.png` | Portrait menu |
| `mobile-gameplay.png` | Portrait 3D gameplay with controls below the stage |
| `mobile-pause.png` | Portrait pause overlay |
| `mobile-levels.png` | Portrait Mission Select |
| `mobile-landscape-gameplay.png` | Landscape gameplay with corner overlay controls |
| `desktop-world-emerald.png` *(legacy)* | Retained from the superseded v3 top-down beta; not referenced by current docs |

## Manual test matrix (reviewed)

| Area | Desktop | Mobile emulation |
| --- | --- | --- |
| Boot → menu → play → countdown → 3D gameplay | ✅ | ✅ |
| Physical driving, steering, coasting, ramps/cliffs | ✅ (unit + E2E) | ✅ touch joystick E2E |
| Mouse aim, turret independence, click/space fire | ✅ (E2E) | Auto-aim via FIRE ✅ |
| Pause/resume/restart/quit | ✅ | ✅ touch taps |
| Win → stars → next mission → mission select | ✅ (E2E + screenshots) | Shared UI/logic (screenshots) |
| Loss → Try Again | ✅ (E2E + screenshot) | Shared UI/logic |
| Boss wave + boss bar + telegraphs | ✅ (E2E + screenshots) | Shared renderer |
| Skybridge, Crucible bridges, Skyline tiers | ✅ (unit + screenshots) | Shared renderer |
| Settings persistence, mute, reset progress | ✅ (E2E) | Shared UI |
| Portrait/landscape fit, no overflow | ✅ 1366×768 | ✅ 390×844, 844×390 |
| WebGL context loss/restore | ✅ real extension E2E | Same path |
| Offline PWA relaunch | ✅ (E2E) | Same service worker |
| Reduced motion / screen-shake settings | ✅ (particle/shake/FOV gating) | ✅ |
| WebGL fatal fallback | Code path reviewed (thrown error → `showFatal`) | Same |

## Not covered / residual risks

- **Real GPU/device testing:** all automation ran in Chrome (SwiftShader WebGL). FPS, thermal behavior, and battery on physical phones/laptops are unmeasured; 85 draw calls / ~8.9k triangles is modest but unverified on low-end hardware.
- **Browser matrix:** Safari/iOS Safari, Firefox, and desktop Safari were not run; WebGL context-restore behavior and PWA install prompts vary by browser.
- **Gamepad hardware:** mapping is typechecked and shares the keyboard path but was not hardware-tested.
- **Audio:** synthesis code runs without errors; no human loudness/mix pass was done.
- **Accessibility tooling:** no axe-core scan or screen-reader session; canvas/WebGL gameplay is not screen-reader playable.
- **Balance:** no child playtest yet; mission tuning (enemy counts, par times, supply drops) may change after real sessions.
- **Context loss edge cases:** restoration is verified with the standard extension; exotic driver failures may still require a reload (overlay guides the user).