# Testing and QA Report — 3D Remake (`feat/3d-remake`)

> This report reflects the **3D branch (`v3.0.0-beta.1`)**. The 2D release's report (v2.0.0) is on `main`; the shared unit and UI/E2E coverage is identical plus the 3D-specific tests listed below.

## How to run

```bash
npm run typecheck    # strict TypeScript, includes tests/
npm test             # Vitest unit suite (27 tests)
npm run build        # typecheck + production build into dist/
npm run test:e2e     # Playwright against the production build via `npm run preview`
```

Notes:

- On a developer machine with Chrome installed, Playwright uses system Chrome (`channel: 'chrome'`). In CI it uses Playwright Chromium. If your shell exports `CI=true` locally and you want system Chrome, run `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e` (PowerShell: `$env:PLAYWRIGHT_CHANNEL='chrome'; npm run test:e2e`).
- The Playwright config starts `npm run preview -- --port 4173 --strictPort` automatically (reusing one if already running).
- Headless Chrome renders WebGL through SwiftShader in this environment; the tests validate correctness and visual output, not real-GPU frame rate.
- Regenerate documentation screenshots after UI/rendering changes:

```bash
npm run build
npm run preview -- --port 4173 --strictPort   # one terminal
node scripts/capture-screenshots.mjs          # another
```

## Test strategy

| Layer | Tool | Scope | Why |
| --- | --- | --- | --- |
| Static | `tsc --noEmit` | App and test code | Catch strictness/type errors before running. |
| Unit | Vitest (node) | Levels data, save/migration/sanitization, simulation rules | Rules are shared with the 2D game and are render-agnostic; fast deterministic checks with an injectable RNG. |
| End-to-end | Playwright | Production bundle in Chrome, desktop (1366×768) and mobile (390×844, DPR 2, touch, `isMobile`) | Verify real gameplay loops, UI state machine, persistence, layout geometry, touch events, PWA offline relaunch, and 3D/WebGL behavior. |
| Visual QA | Playwright screenshot script + manual review | Menu, levels, how-to, settings, gameplay, action, boss, four worlds, result, pause, mobile portrait/landscape | Automated assertions cannot judge camera framing, lighting, bloom balance, or 3D readability; screenshots can. |

### Debug hook (`?debug=1`)

| Method | Effect |
| --- | --- |
| `snapshot()` | Returns `{state, screen, level, phase, score, hp, playerX, playerY, playerDir, bullets, enemies, kills, elapsed, countdown, ending, stars, combo}`. |
| `startLevel(index)` | Immediately starts a 0-based level (bypasses unlock for QA). |
| `winLevel()` | Defeats all remaining enemies through the normal simulation win path. |
| `hurtPlayer(amount)` | Applies damage through the normal player-hit path. |
| `skipCountdown()` | Ends the intro countdown so tests can act immediately. |
| `webgl()` *(3D branch)* | Returns `{renderer:'three', calls, triangles, geometries, textures, dpr, contextLost, lowPower}`. `renderer.info` is reset once per frame with auto-reset off, so counts include the scene and post-processing passes. |

The hook is not created without the query flag. Tests use real keyboard and pointer/touch input; debug methods only set up deterministic progression and damage.

## Automated test inventory

### Unit tests — 27/27 passing (shared, unchanged)

- `tests/levels.test.ts` (6): 12 sequential levels across 4 worlds; every map is 16×9 with valid characters and exactly one player spawn; bosses on every third level with names and no bosses elsewhere; enemy counts and climbing challenge; every enemy spawn reachable from the player through the grid; safe clamping lookups.
- `tests/save.test.ts` (7): defaults when storage is empty/unavailable; survives corrupt JSON and clamps out-of-range values; migrates original `tankSave`; records wins/bests/unlocks and ignores losses; persists and reloads the full save; reset clears progress while keeping settings; settings sanitized independently.
- `tests/simulation.test.ts` (14): arena construction; movement/lane assist/edges; firing and cooldown plus Rapid Fire; all five power-ups; brick destruction, scoring, and power-up drops; shield and mercy invulnerability; enemy aim telegraph before firing; bomber mines with visible fuse; combo multipliers, star ratings, and bonuses; combo window reset; loss at zero hearts; scaled bosses and Mega Bomb phases; all four directions and input rejection after level end; enemy bullet cap and heavy armor values.

### End-to-end tests — 20 definitions, 10 applicable passing, 10 intentional platform skips

The same spec runs under `desktop-chrome` and `mobile-chrome`; non-applicable tests skip themselves. All definitions pass on their applicable platform(s):

**Inherited UI/gameplay coverage (8 pass on their platform, same assertions as 2D):**

1. **Desktop — menu, play, move, fire, pause, resume.** Real `ArrowLeft`/`Space` input, tutorial hint dismiss, `Escape` pause/resume freeze, `P` pause, Resume button; zero page/console errors.
2. **Desktop — win flow unlocks next level and saves stars.** 3 stars, "Next: Level 2", localStorage stars/unlock/high score, Level 2 start, second win → level select 12 cards, 3 unlocked, boss badge, 6/36 stars, menu Continue state.
3. **Desktop — loss flow and retry.** Friendly lost card, Try Again restarts Level 1 with 3 hearts.
4. **Desktop — boss HUD.** Level 3 label, CAPTAIN GLITCH bar with `aria-valuenow="100"`.
5. **Desktop — how-to, level select, settings persistence, mute, reset.** Music/shake/volume persist across reload; HUD mute toggles both buses and persists; reset requires two presses, keeps settings, clears progress.
6. **Desktop — offline PWA relaunch.** Service worker controller installed, network disabled, reload renders menu and Play starts a level.
7. **Mobile portrait — touch layout + joystick/FIRE.** Controls below stage, no overflow, joystick moves tank right, FIRE creates bullets, pause/resume via real taps.
8. **Mobile landscape — fit and overlay controls.** HUD ≤ 50 px, stage within 844×390, joystick lower half, FIRE inside stage bottom-right, no overflow.

**New 3D-specific coverage (2 pass, 2 skip):**

9. **Desktop 3D — Three.js renders the arena and recovers from WebGL context loss.** Plays Level 1, waits 350 ms, asserts `webgl()` reports `renderer:'three'`, `contextLost:false`, `calls > 15`, `triangles > 500`, `dpr ≤ 2`, overlay hidden, canvas visible, `.fx-layer` and `.three-banner` attached. Then triggers **real** context loss via `WEBGL_lose_context.loseContext()`: overlay visible and `contextLost:true`; calls `restoreContext()` (after 300 ms): overlay hides within 6 s, diagnostics show `contextLost:false` and `calls > 10`; finally holds `ArrowRight` and confirms the tank still moves (rebuild succeeded). Console filter ignores expected "WebGL context" notices; any other error fails.
10. **Mobile 3D — touch controls drive the 3D game with a lightweight WebGL profile.** Starts Level 1, asserts `renderer:'three'`, `calls > 10`, `triangles > 400`, `lowPower:true`, `dpr ≤ 1.5`; drags the joystick via touch pointer events and confirms player X increases; holds FIRE via touch pointer events and confirms a bullet exists; zero console/page errors.

## Verification results (`v3.0.0-beta.1`)

| Check | Result |
| --- | --- |
| `npm run typecheck` | Pass |
| `npm test` | 27 passed / 0 failed |
| `npm run build` | Pass — JS 668.53 kB (171.13 kB gzip, includes Three.js + bloom addons), CSS 30.43 kB (7.58 kB gzip), HTML 22.18 kB (5.05 kB gzip), 6 latin WOFF2 fonts, PWA 19 precache entries / 920.52 KiB |
| `npm run test:e2e` | 10 passed / 0 failed / 10 skipped (platform) |
| Offline relaunch (E2E) | Pass with `context.setOffline(true)` |
| Real WebGL context loss/restore (E2E) | Pass — overlay shown, restore hides it, scene redraws, input works |
| `npm audit --omit=dev` | 0 vulnerabilities |
| Visual QA | 17 screenshots captured and reviewed |

### Measured WebGL scene stats (headless Chrome, Level 1)

| | Desktop (1366×768) | Mobile (390×844, DPR 2 capped 1.5) |
| --- | --- | --- |
| Canvas buffer | 1166×656 @ DPR 1 | 585×328 @ DPR 1.5 |
| Draw calls | 172 (includes bloom/composite/output passes) | 158 (direct rendering) |
| Triangles | 3,592 | 3,578 |
| Geometries / textures | 29 / 19 | 28 / 6 |
| `lowPower` flag / bloom | false / on | true / off |

## Visual QA findings and fixes (3D pass)

Screenshots were captured at desktop 1366×768, mobile portrait 390×844 @2x, and mobile landscape 844×390 @2x, plus world-tour frames for Magenta Mile, Emerald Circuit, and Nova Core.

1. **Camera framing bug (fixed).** The initial camera constants came from a faulty projection calculation and rendered only the central ~55% of the arena, pushing tanks off-screen. Recomputed bounds with verified projection math and searched for the best fit: camera `(0, 47.5, 15.5)`, target `(0, 0, -1)`, FOV `36.5°`. Full arena now fits with readable perspective; re-captured all gameplay shots.
2. **Bloom overexposure (fixed).** With bloom active, the original settings + emissive values blew out the rim, floor, and player tank to near-white. Reduced bloom to strength 0.32 / radius 0.45 / threshold 0.86 and lowered rim, hull, trim, and brick emissive intensities. Re-captured and confirmed saturated cyan/yellow/purple tanks, readable floor/grid, and accent-only glow.
3. **Low-power misclassification (fixed).** `screen.height < 800` marked ordinary laptops/headless desktops as low-power, silently disabling bloom; screenshots looked identical before/after bloom changes. Detection now uses `pointer: coarse` or ≤ 2 logical cores, and E2E asserts desktop `lowPower:false` (implicitly via bloom calls) and mobile `lowPower:true`.
4. **Diagnostics reported one draw call with post-processing (fixed).** `renderer.info` reset between composer passes, so `webgl().calls` showed 1 (the output pass quad). Set `info.autoReset = false` and reset once per frame before rendering; diagnostics now report 172 calls desktop / 158 mobile.
5. **Readability polish (fixed iteratively).** Enlarged bullet bolts/halos, made floor matte (roughness 0.6, metalness 0.24) for stronger grid/shadow contrast, darkened/saturated hull materials, added a glowing inlay to brick crates so they read as kid-friendly energy crates, and tuned tank scale (boss 1.45×).
6. **Inherited fixes from 2D** (tank orientation, tutorial hint position, portrait centering, pause key conflict) were already resolved on `main` and remain verified by the inherited E2E assertions.

### Screenshot evidence (17 files in `docs/screenshots/`)

| File | What it shows |
| --- | --- |
| `desktop-menu.png` | Menu over blurred 3D attract scene |
| `desktop-levels.png` | Level select with worlds, stars, boss badges, locks |
| `desktop-howto.png` | Controls, powers, star rules, enemy guide |
| `desktop-settings.png` | Audio, comfort, reset controls |
| `desktop-gameplay.png` | Level 1 spawn, full arena, hint in top backdrop |
| `desktop-action.png` | Moving/firing frame with bullets and FX |
| `desktop-boss.png` | Boss arena, larger boss model, boss bar |
| `desktop-world-magenta.png` | Magenta Mile palette and arena layout |
| `desktop-world-emerald.png` | Emerald Circuit palette and enemies |
| `desktop-world-nova.png` | Nova Core palette and boss arena |
| `desktop-pause.png` | Pause overlay over 3D scene |
| `desktop-result-win.png` | 3-star win card over 3D scene |
| `mobile-menu.png` | Portrait menu |
| `mobile-levels.png` | Portrait level select |
| `mobile-gameplay.png` | Portrait 3D gameplay, centered stage, touch deck below |
| `mobile-pause.png` | Portrait pause overlay |
| `mobile-landscape-gameplay.png` | Landscape 3D gameplay with corner overlay controls |

## Manual test matrix (reviewed)

| Area | Desktop | Mobile emulation |
| --- | --- | --- |
| Boot → menu → play → countdown → 3D gameplay | ✅ | ✅ |
| Move, fire, pause/resume, restart, quit | ✅ | ✅ (pause via tap; movement via touch pointer events) |
| Win → stars → next level / Level Select | ✅ | Shared UI/logic (desktop E2E + screenshots) |
| Loss → Try Again | ✅ | Shared UI/logic |
| Boss arena + boss bar + enrage visuals | ✅ (screenshots) | Shared renderer |
| All four world palettes | ✅ (screenshots) | Shared renderer |
| Settings persistence, mute, reset progress | ✅ | Shared UI |
| Touch joystick + FIRE in 3D | n/a | ✅ (E2E) |
| Portrait/landscape fit, no overflow | ✅ 1366×768 | ✅ 390×844, 844×390 |
| WebGL context loss/restore | ✅ (real extension E2E) | Same path |
| Offline PWA relaunch | ✅ (E2E) | Same service worker |
| Reduced motion / screen-shake off | ✅ (flags applied to camera shake, particle counts, CSS) | ✅ |
| WebGL fatal fallback | Code path only (Thrown error → `showFatal` message); hard to force real driver failure in headless | Same |

## Not covered / residual risks

- **Real GPU/device testing:** all automation ran in Chrome with SwiftShader WebGL. Frame rate, thermal behavior, and battery on physical phones/laptops are unmeasured; 158–172 draw calls may need instancing/merging on low-end devices.
- **Browser matrix:** Safari/iOS Safari, Firefox, and desktop Safari were not run. WebGL2 context-restore behavior and PWA install prompts vary by browser.
- **Bloom off on mobile:** mobile visuals rely on emissive materials + additive sprites only; screenshots for mobile confirm readability but are not directly comparable to desktop glow.
- **Audio quality:** synthesis code runs without errors, but no human listening/loudness pass was done.
- **Gamepad hardware:** Gamepad API path is shared/typechecked, not hardware-tested.
- **Accessibility tooling:** no axe-core scan or screen-reader session; Canvas/WebGL gameplay is not screen-reader playable.
- **Balance:** no playtest with children yet; design/tuning may change after real sessions.
- **Context loss edge cases:** restoration is verified via the standard extension; exotic driver failures may still require a reload (overlay tells the user graphics are paused/restoring).
