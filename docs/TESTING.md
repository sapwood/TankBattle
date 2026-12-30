# Testing and QA Report

## How to run

```bash
npm run typecheck    # strict TypeScript, includes tests/
npm test             # Vitest unit suite (44 tests)
npm run build        # typecheck + production build into dist/
npm run test:e2e     # Playwright against the production build via `npm run preview`
```

Notes:

- On a developer machine with Chrome installed, Playwright uses the system Chrome (`channel: 'chrome'`). In CI it uses Playwright Chromium. If your shell exports `CI=true` locally and you want system Chrome, run `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e` (PowerShell: `$env:PLAYWRIGHT_CHANNEL='chrome'; npm run test:e2e`).
- The Playwright config starts a preview server on `http://127.0.0.1:4173` automatically (reusing one if already running).
- Regenerate the documentation screenshots after UI changes:

```bash
npm run build
npm run preview -- --port 4173 --strictPort   # in one terminal
node scripts/capture-screenshots.mjs          # in another
```

## Test strategy

| Layer | Tool | Scope | Why |
| --- | --- | --- | --- |
| Static | `tsc --noEmit` | All app and test code | Catch type/nullability/strictness issues before anything runs. |
| Unit | Vitest (node) | Levels data, save/migration/sanitization, simulation rules | Fast, deterministic verification of rules with an injectable RNG; no browser needed because `GameSim` is decoupled from rendering. |
| End-to-end | Playwright | Built production bundle in real Chrome, desktop (1366×768) and mobile (390×844, DPR 2, touch, `isMobile`) | Verify the real loop: input mapping, UI state machine, persistence, layout geometry, touch pointer events, and PWA offline behavior. |
| Visual QA | Playwright screenshot script + manual review | All screens on desktop and mobile portrait/landscape | Automated assertions do not catch visual issues like rotated art or overlap; screenshots do. |

### Debug hook

Append `?debug=1` to the URL to expose `window.__TANK_DEBUG__`:

| Method | Effect |
| --- | --- |
| `snapshot()` | Returns `{state, screen, mode, level, wave, totalWaves, waveState, waveEnemies, wavesCleared, phase, score, hp, playerX, playerY, playerDir, moveDir, vel, bullets, enemies, kills, elapsed, countdown, ending, stars, combo, endlessBest, dailyBest, dailyStreak, dailyDate, dailyKey, magnet}`. |
| `startLevel(index)` | Immediately starts a 0-based campaign level (bypasses unlock for QA). |
| `startEndless()` | Starts an Endless Survival run. |
| `startDaily()` | Starts today's seeded Daily Challenge run. |
| `clearWave()` | Defeats all enemies of the current wave through the normal damage path (triggers intermission or boss-wave transition). |
| `skipIntermission()` | Ends the between-wave breather and begins the next wave immediately. |
| `winLevel()` | Defeats all remaining enemies across every remaining wave through the normal win path (in Endless, clears the current wave only). |
| `hurtPlayer(amount)` | Applies damage through the normal player-hit path (mercy invulnerability is reset per call). |
| `skipCountdown()` | Ends the intro countdown so tests can act immediately. |

The hook is not created without the query flag. Tests still use real keyboard and pointer input for movement, firing, pausing, and touch controls; debug methods are used only for deterministic progression and damage setup.

## Automated test inventory

### Unit tests — 48/48 passing (v2.5.0)

- `tests/levels.test.ts` (8): 12 sequential levels across 4 worlds; every map is 16×9 with valid characters and exactly one player spawn; bosses appear on every third level with names and other levels are boss-free; every level has at least one enemy and challenge climbs; every enemy spawn is reachable from the player through the cell grid; level/world lookups clamp safely; multi-wave rosters and boss placement; escalating Endless rosters with bosses every fifth wave.
- `tests/save.test.ts` (12): defaults when storage is empty or unavailable; survives corrupt JSON and clamps out-of-range values; migrates the original prototype `tankSave` format; records wins, bests, and unlocks while ignoring losses; persists and reloads the full save; records Endless best runs without touching campaign progress; reset clears progress while keeping settings; settings are sanitized independently; local day keys and previous-day rollover across months/years; stable daily seeds and deterministic RNG streams; Daily best/streak tracking (same-day replay, consecutive extension, gap reset, month/year boundary); daily field sanitization/repair and reset clearing.
- `tests/simulation.test.ts` (24): wave 1 portal start; wave-clear bonus, supply drop and next wave; hazard sweep between waves; combo multipliers, wave bonuses, stars and time bonuses; boss arrival only on the final wave with bomb phase damage; loss flow; first-frame response and fast top-speed cap; gentle glide on release; same-frame direction switch with soft speed carry (90°/180°); corridor lane glide; arena-edge collision and all four directions; fire cooldown and rapid fire; all pickups including bomb wave-clear; pickup magnet pull and soft collection; brick destruction, scoring and drops; shields and mercy invulnerability; aim telegraphs; bomber mines; combo timer reset; late-world armor scaling; Endless wave escalation, arena rotation and boss waves; Endless death result; Daily determinism for a fixed seed; Daily arena rotation/boss naming/death result.

### End-to-end tests — 10 definitions × 2 projects (20 runs), 10 applicable passing, 10 intentional platform skips

Playwright runs the same spec file under `desktop-chrome` and `mobile-chrome`; tests that do not apply to a platform skip themselves (for example, desktop input tests skip on mobile and mobile layout tests skip on desktop). All definitions below are passing on their applicable platform(s):

1. **Desktop — menu, play, move, fire, pause, resume.** Start from menu, verify countdown, real `ArrowLeft` hold moves and turns the tank, real `Space` hold creates bullets, tutorial hint disappears on input, `Escape` pauses (simulation freezes), `Escape` resumes, `P` pauses, Resume button resumes; no page or console errors.
2. **Desktop — win flow unlocks the next level and saves stars.** Debug win through the real win path; result card appears with 3 stars and "Next: Level 2"; localStorage has `stars['1'] = 3`, `unlockedLevel = 1`, high score; Next starts Level 2 with 3 hearts and countdown; winning again and opening Level Select shows 12 cards, 3 unlocked, boss badge on Level 3, Level 4 disabled, 6/36 stars; back to menu shows Continue / Level 3 / 6/36 stars.
3. **Desktop — loss flow offers a friendly retry.** Three hits through the normal damage path; result shows "Tank Needs a Tune-Up", "Out of Hearts", Try Again, lost styling, hidden stars; Try Again restarts Level 1 with 3 hearts in playing phase.
4. **Desktop — boss health bar appears when the boss wave arrives.** Start Level 3; level label is "Level 3 · Blueberry Bandit"; boss bar hidden during regular waves; clearing 3 regular waves via debug helpers shows `WAVE 4/4`, then the boss bar with BLUEBERRY BANDIT and progressbar `aria-valuenow="100"`.
5. **Desktop — Endless Survival tracks waves, ends on death, and saves the best run.** Start from the menu's Endless card; verify mode, `WAVE 1`, wave chip progression to `WAVE 2` and `WAVE 3` via debug helpers, score > 0, death opens the Endless result card ("New Best Run!/Run Over!", Try Again, hidden stars), localStorage `endlessBest > 0` with no campaign stars, Try Again restarts endless at wave 1, pause → quit shows `Best` on the menu.
6. **Desktop — Daily Challenge runs a seeded arena, saves best and streak, and updates the menu.** Fresh menu shows the Daily card and helper text; starting from the card sets `mode = daily`, a valid `YYYY-MM-DD` daily key, a rotated arena, wave 1 with `WAVE 1` chip and non-campaign header; clearing two waves via debug helpers reaches `WAVE 3` with score > 0; death opens the Daily result card (`Daily Challenge · date`, "New Daily Best!", hidden stars, `.is-daily`, no `.is-lost`, Streak 1 day, Try Again / Level Select / Quit to Menu, Share Result); clicking Share Result updates the label to Copied!/Copy failed; localStorage saves `dailyBest > 0`, `dailyStreak = 1`, `dailyDate` matching the run key, `highScore = dailyBest`, no campaign stars or Endless best; Try Again restarts the same day and arena; pause subtitle says Daily Challenge; quitting to menu shows "Today's best … · 1-day streak".
7. **Desktop — how-to, level select, settings persistence, mute, and reset.** How-to opens/closes with Escape; level select shows 1 unlocked and 11 locked; settings change music off, shake off, music volume 35, reload, values persist in UI and storage; back destination label correct; HUD mute toggles both buses and persists; after a win, pause → settings → reset progress requires two presses, shows "Progress cleared", preserves settings, clears daily fields, and menu returns to Start Adventure / 0 of 36 stars / fresh Daily helper text.
8. **Desktop — PWA service worker controls the page and the game boots offline.** Loads the app, waits for `navigator.serviceWorker.ready` and a controller, disables the network, reloads, confirms the menu renders and Play starts a level offline.
9. **Mobile portrait — controls sit below the stage and drive the tank.** `body.is-touch` applied; menu has no horizontal overflow and Play is in viewport; touch deck visible; joystick ≥110 px and FIRE ≥84 px; both sit below the stage and within the viewport; synthetic touch `pointerdown` on the joystick moves the tank right (same-frame turn + acceleration included); touch `pointerdown` on FIRE creates a bullet; pointer-up stops input; pause and resume work via real `tap()`; no horizontal overflow while playing.
10. **Mobile landscape — stage fits the viewport and controls overlay the corners.** 844×390 viewport: HUD ≤50 px, stage fits fully in the viewport, joystick sits in the lower half of the stage, FIRE stays inside the stage bottom-right, no horizontal overflow.

## Verification results (v2.5.1)

| Check | Result |
| --- | --- |
| `npm run typecheck` | Pass |
| `npm test` | 48 passed / 0 failed |
| `npm run build` | Pass — JS 34.44 kB gzip, CSS 9.54 kB gzip, HTML 5.78 kB gzip, PWA 19 precache entries / 348.33 KiB |
| `npm run test:e2e` | 12 passed / 0 failed / 12 skipped (platform) |
| Offline relaunch (in E2E) | Pass with `context.setOffline(true)` |
| `npm audit --omit=dev` | 0 production vulnerabilities |
| Visual QA | 19 screenshots captured and reviewed |

## v2.5.1 test and visual QA notes

- **New E2E test (mobile project only):** loads the menu on a 390×844 touch device, asserts `#btn-play` is visible and `#btn-coop` is hidden, opens How to Play, confirms both `.howto-coop-row` items and `.howto-coop-tip` are hidden, and asserts no console/page errors.
- **Desktop co-op regression:** the full two-hero co-op flow (drive/fire together, shared hearts, result label, retry, quit) still passes unchanged on desktop-chrome.
- **Visual QA:** mobile portrait menu now flows cleanly from Start Adventure to Endless Survival and Daily Challenge without a co-op card gap; mobile How to Play shows only solo controls; desktop menu, how-to, and co-op screenshots are unchanged. Hero tank art, audio, and saves are untouched.

## Verification results (v2.5.0, historical)

| Check | Result |
| --- | --- |
| `npm run typecheck` | Pass |
| `npm test` | 48 passed / 0 failed |
| `npm run build` | Pass — JS 34.41 kB gzip, CSS 9.49 kB gzip, HTML 5.78 kB gzip, PWA 19 precache entries / 347.85 KiB |
| `npm run test:e2e` | 11 passed / 0 failed / 11 skipped (platform) |
| Offline relaunch (in E2E) | Pass with `context.setOffline(true)` |
| `npm audit --omit=dev` | 0 production vulnerabilities |
| Visual QA | 19 screenshots captured and reviewed |

## v2.5.0 test and visual QA notes

- **New unit coverage (4 tests):** co-op spawns 2 tanks only when `players: 2` with P1/P2 indices and distinct positions; `W`/P1 input and `ArrowRight`/P2 input move each hero independently; both heroes fire simultaneously with P1 `#ffb703` and P2 `#ff7b93` bullets and events tagged `playerIndex` 0/1; a P2 pickup grants Rapid to both heroes, an enemy bullet hitting P2 removes one shared heart from both, and depleting shared hearts ends the run with both tanks dead.
- **New E2E flow:** starts co-op from the menu card; verifies `players === 2`, distinct hero positions, visible CO-OP chip and hint; holds `KeyW` + `ArrowRight` together and asserts P1 moved up while P2 moved right; fires `Space` + `Enter` together; debug hit drops shared hearts to 2; full loss shows "Co-op · Out of Hearts"; retry keeps 2 heroes at 3 hearts; pause/quit returns to menu without console errors.
- **Visual QA:** solo hero tank reads clearly distinct from yellow/green/orange/violet enemy tanks (shield hull, fins, gold muzzle, ground halo, bouncing gold star marker). Co-op frame shows P1 blue star hero and P2 coral bolt hero well separated with P1/P2 pills, distinct yellow and coral bullets, and coral CO-OP chip. Menu desktop + portrait fit the new co-op button; its mobile subtitle is untruncated; How to Play card 1 fits the two added co-op control rows; no overflow or clipping.

## Verification results (v2.4.0, historical)

| Check | Result |
| --- | --- |
| `npm run typecheck` | Pass |
| `npm test` | 44 passed / 0 failed |
| `npm run build` | Pass — JS 32.06 kB gzip, CSS 9.34 kB gzip, HTML 5.48 kB gzip, PWA 19 precache entries / 336.51 KiB |
| `npm run test:e2e` | 10 passed / 0 failed / 10 skipped (platform) |
| Offline relaunch (in E2E) | Pass with `context.setOffline(true)` |
| `npm audit --omit=dev` | 0 production vulnerabilities |
| Visual QA | 18 screenshots captured and reviewed |

## v2.4.0 visual QA notes

- Rebranded menu lockup ("Sweet & speedy arcade / TANK BATTLE / BLUEBERRY BLAST / Roll out, power up, and blast into fun!") verified on desktop 1366×768 and portrait 390×844: blue-to-cyan gradient title, ice-white polka-dot card, blue primary button, sky-blue secondary buttons, gold stars and Daily icon visible.
- Verified Blueberry Bay gameplay arena: sky-blue gradient, soft clouds, lollipops, sprinkles, white icing rim; blue player tank with navy outline and golden scout portals; orange gummy bricks; yellow player bullets visible against blue.
- Verified boss arena: Blueberry Bandit bar label, violet boss tank with crown, blue/cyan wafer walls, blue boss bar border with warm-to-violet fill; blue/violet WAVE banner readability.
- Verified level select world cards use the new blue/aqua/periwinkle world accents (Blueberry Bay, Lemon Pop Shore, Aqua Lollipop, Starlight Soda) with readable navy text and violet BOSS badges.
- Verified how-to cards, settings switches/sliders, pause, and win/Endless/Daily result cards use blue accents with dark-navy text and yellow earned stars.
- Verified mobile portrait/landscape: blue joystick knob and active ring, gold FIRE button, pale ice-blue portrait touch deck, transparent landscape overlay; no horizontal overflow.
- Confirmed audio was intentionally unchanged from v2.3.0.

## Verification results (v2.3.0, historical)

| Check | Result |
| --- | --- |
| `npm run typecheck` | Pass |
| `npm test` | 44 passed / 0 failed |
| `npm run build` | Pass — JS 32.09 kB gzip, CSS 9.38 kB gzip, HTML 5.50 kB gzip, PWA 19 precache entries / 353.66 KiB |
| `npm run test:e2e` | 10 passed / 0 failed / 10 skipped (platform) |
| Offline relaunch (in E2E) | Pass with `context.setOffline(true)` |
| `npm audit --omit=dev` | 0 production vulnerabilities |
| Visual QA | 18 screenshots captured and reviewed |

## v2.3.0 visual QA notes

- Rebranded menu lockup ("Sweet & friendly arcade / TANK BATTLE / CANDY KINGDOM / Roll out, sugar up, and sprinkle the fun!") verified on desktop 1366×768 and portrait 390×844; added 12px tagline spacing so the gradient title's drop shadow does not crowd the line on narrow screens.
- Verified bright pastel arenas in Strawberry Swirl (pink), Lemon Pop Lane (lemon), Mint Sprinkles (mint), and Grape Gummy Grove (lavender): lollipops at edges remain decorative without hiding grid/readability; speckled sugar clouds, sprinkles, and polka dots visible; white icing rim and gumdrop corners intact.
- Verified gummy bricks (gloss + sparkles) vs candy-cane wafer walls; cute tanks with faces, rosy cheeks, lollipop turrets, wafting cotton-candy exhaust in player pink; pink/orange/grape bullets with berry outlines and white cores; frosted power-up medallions, magnet dots, gumball mines, soap-bubble shield.
- Verified HUD, level select, how-to, settings, pause, win/daily/endless results, and Daily Challenge frames all use dark-berry text on bright frosted panels with strong contrast.
- **Bug caught and fixed:** on 844×390 landscape touch screens, the new light portrait touch-deck background also applied to the transparent landscape overlay, hiding the canvas. Scoped the paint to `@media (orientation: portrait)`; recaptured `mobile-landscape-gameplay.png` shows the playfield with corner controls.
- **Bug caught and fixed:** overriding the brand-title background reset `background-clip`, turning the gradient title into a solid gradient block; restored `background-clip: text` + transparent text color.
- Level select cards were deepened from 28% to 42% world-color tint for clearer world grouping.
- Verified Share Result appears on the Daily result card and responds to click (Copied!/fallback label) in E2E.

## Verification results (v2.2.0, historical)

| Check | Result |
| --- | --- |
| `npm run typecheck` | Pass |
| `npm test` | 44 passed / 0 failed |
| `npm run build` | Pass — JS 30.25 kB gzip, CSS 7.54 kB gzip, HTML 5.35 kB gzip, 6 latin WOFF2 fonts, PWA 19 precache entries / 364.71 KiB |
| `npm run test:e2e` | 10 passed / 0 failed / 10 skipped (platform) |
| Offline relaunch (in E2E) | Pass with `context.setOffline(true)` |
| `npm audit --omit=dev` | 0 production vulnerabilities |
| Visual QA | 18 screenshots captured and reviewed |

## v2.2.0 visual QA notes

- Reviewed the desktop and mobile menus with the new gold-accented Daily Challenge card and helper text; all four menu actions fit without overflow on 390×844 portrait and 1366×768 desktop.
- Captured `desktop-daily.png`: Daily HUD header ("DAILY CHALLENGE"), `WAVE 2` banner with the corrected "Daily Challenge · Wave 2" subtitle, floating `TRIPLE SHOT!` text, bobbing pickup with magnet sparkles, and `WAVE N` chip.
- Captured `desktop-result-daily.png`: golden Daily result card with kicker date, "New Daily Best!", score/waves/enemies/streak stats, record bonus line, and Try Again / Level Select / Quit to Menu.
- Confirmed the fresh smooth movement frame in `desktop-action.png` and refreshed all 16 existing captures (menus updated, how-to copy updated).

## v2.1.0 visual QA notes

- Verified desktop menu with the new Endless Survival card, wave chip beside hearts, portal rings + countdown arcs at spawn points, exhaust smoke behind moving tanks, `WAVE 2` / `WAVE CLEAR` banners and the boss bar on wave 4 of Captain Glitch.
- `desktop-action.png` was updated to hold the turn key for 650 ms so the acceleration/turn-delay model has time to move the hull visibly; the older 320 ms wait produced only ~10 px of travel.
- Added `desktop-endless.png` and `desktop-result-endless.png`; the result card hides stars, shows `New Best Run!`, the record bonus line, and Try Again / Level Select / Quit to Menu.
- Mobile portrait: new Endless card fits without overflow and Play remains in the viewport; HUD + wave chip + touch deck remain within 390×844.

## Verification results (v2.1.0, historical)

| Check | Result |
| --- | --- |
| `npm run typecheck` | Pass |
| `npm test` | 37 passed / 0 failed |
| `npm run build` | Pass — JS 92.08 kB (28.60 kB gzip), CSS 30.28 kB (7.45 kB gzip), HTML 23.08 kB (5.26 kB gzip), 6 latin WOFF2 fonts, PWA 19 precache entries / 358.31 KiB |
| `npm run test:e2e` | 9 passed / 0 failed / 9 skipped (platform) |
| Offline relaunch (in E2E) | Pass with `context.setOffline(true)` |
| `npm audit --omit=dev` | 0 production vulnerabilities |
| Visual QA | 16 screenshots captured and reviewed |

## Verification results (v2.0.0, historical)

| Check | Result |
| --- | --- |
| `npm run typecheck` | Pass |
| `npm test` | 27 passed / 0 failed |
| `npm run build` | Pass — JS 77.14 kB (24.44 kB gzip), CSS 29.33 kB (7.30 kB gzip), HTML 22.18 kB (5.05 kB gzip), 6 latin WOFF2 fonts, PWA 19 precache entries / 341.92 KiB |
| `npm run test:e2e` | 8 passed / 0 failed / 8 skipped (platform) |
| Offline relaunch (in E2E) | Pass with `context.setOffline(true)` |
| `npm audit --omit=dev` | 0 production vulnerabilities |
| Visual QA | 14 screenshots captured and reviewed |

## Visual QA findings and fixes

Screenshots were captured at desktop 1366×768, mobile portrait 390×844 @2x, and mobile landscape 844×390 @2x, then reviewed. Findings:

1. **Tank artwork rotated 90° (fixed).** In the first captures all tanks appeared to face left regardless of movement because the tank sprite points up at rotation 0 while `dirAngle` gives the movement-vector angle. Added a quarter-turn offset to the tank rotation target in `src/game/renderer.ts`; re-captured screenshots confirm player faces up at spawn and enemies face their travel direction.
2. **Tutorial hint covered the player on desktop (fixed).** The hint sat at bottom-center directly over the spawning player tank. Moved it to top-center in `src/styles.css`; it still auto-dismisses on first input and no longer obscures the player.
3. **Portrait gameplay was top-heavy (fixed).** HUD + stage + touch deck clustered at the top of tall phones. Centered the frame vertically for portrait touch layouts; E2E layout assertions still pass.
4. **Pause Esc could double-toggle (found in design review, fixed).** Resuming via Esc in the UI layer let the same keydown reach the gameplay input layer and re-pause. Gameplay input now ignores `defaultPrevented` events and `P` also resumes from pause; covered by the desktop pause/resume E2E test.
5. **Font payload was oversized (optimized).** Default `@fontsource` imports pulled all language subsets (including Hebrew) and ~57 KB CSS. Switched to `latin-*.css` imports: CSS dropped to ~29 KB and only 6 latin WOFF2 files ship.

### Screenshot evidence

| File | What it shows |
| --- | --- |
| `docs/screenshots/desktop-menu.png` | Blueberry Blast title/menu, primary CTA, 2 Player Co-op card, progress summary |
| `docs/screenshots/desktop-levels.png` | Level select with worlds, stars, boss badges, locks |
| `docs/screenshots/desktop-howto.png` | Controls, powers, star rules, enemy guide |
| `docs/screenshots/desktop-settings.png` | Audio, comfort, reset controls |
| `docs/screenshots/desktop-gameplay.png` | Sugar Spark in Blueberry Bay — bright blue candy arena, gummy bricks, distinct blue star hero tank with gold star marker, ice-white HUD |
| `docs/screenshots/desktop-action.png` | Moving/firing frame with sunny-yellow player bullets, floating pickup sparkles, and combo FX |
| `docs/screenshots/desktop-coop.png` | Two-player co-op in Blueberry Bay — P1 blue star hero + P2 coral bolt hero firing together with P1/P2 pills and CO-OP chip |
| `docs/screenshots/desktop-boss.png` | Blueberry Bandit arena, boss health bar, blue candy-cane wafer walls |
| `docs/screenshots/desktop-pause.png` | Pause overlay |
| `docs/screenshots/desktop-result-win.png` | 3-star win card with stats, bonuses, and Share Result button |
| `docs/screenshots/desktop-endless.png` | Endless Survival wave 2 with banner, portal, supply drop, wave chip |
| `docs/screenshots/desktop-result-endless.png` | Endless result card with best-run record and Try Again |
| `docs/screenshots/desktop-daily.png` | Daily Challenge wave 2 with seeded arena, banner, pickup sparkles, and Daily HUD |
| `docs/screenshots/desktop-result-daily.png` | Golden Daily result card with date, streak stat, record bonus, and Share Result |
| `docs/screenshots/mobile-menu.png` | Portrait menu |
| `docs/screenshots/mobile-levels.png` | Portrait level select |
| `docs/screenshots/mobile-gameplay.png` | Portrait gameplay: HUD, centered stage, touch deck below |
| `docs/screenshots/mobile-pause.png` | Portrait pause overlay |
| `docs/screenshots/mobile-landscape-gameplay.png` | Landscape candy gameplay with corner overlay controls (canvas visible after touch-deck fix) |

## Manual test matrix (reviewed)

| Area | Desktop | Mobile emulation |
| --- | --- | --- |
| Boot → menu → play → countdown → gameplay | ✅ | ✅ |
| Move, fire, pause/resume, restart, quit | ✅ | ✅ (pause via tap; movement via pointer events) |
| Win → stars → next level | ✅ | Covered by shared UI/logic and desktop E2E |
| Loss → Try Again | ✅ | Covered by shared UI/logic |
| Daily Challenge → result → best/streak → retry | ✅ E2E | Covered by shared UI/logic (screenshot) |
| Level select locks/unlocks/boss badge | ✅ | ✅ (screenshot) |
| How to Play / Settings / persistence across reload | ✅ | ✅ (screenshot) |
| Reset progress double-confirm | ✅ | Covered by shared UI logic |
| Mute toggle | ✅ | Shared HUD |
| Responsive fit / overflow | ✅ 1366×768 + CSS breakpoints | ✅ 390×844 and 844×390 geometry assertions |
| Offline boot after service worker install | ✅ | Same service worker |
| Reduced motion / screen-shake off | ✅ CSS + canvas flags | ✅ CSS + canvas flags |

## Not covered / residual risks

- **Real-device testing:** iOS Safari, Android Chrome on physical hardware, Firefox, and desktop Safari were not run here. Risk: touch CSS behavior, audio unlock quirks, and PWA install prompts vary by browser/OS.
- **Audio quality:** E2E runs exercise the rewritten audio engine (UI clicks, shots, pickups, explosions, wave clear, win/lose) without console or page errors, but automation cannot judge loudness or pleasantness; do a human pass on laptop and phone speakers. v2.3.0 replaced all SFX/music with a cute toy-box palette and has not yet been ear-checked on physical hardware.
- **Gamepad hardware:** the Gamepad API path is implemented and typechecked, but no automated or manual hardware test was run.
- **Accessibility tooling:** no axe-core scan or screen-reader session was run; keyboard-only, focus trap, ARIA, and reduced motion were implemented and spot-checked.
- **Long sessions / low-end performance:** no extended memory soak or DevTools trace on low-end Android was run.
- **Balance:** level pacing was designed and unit-checked, but no wide playtest with actual children; expect tuning after real playtesting.
