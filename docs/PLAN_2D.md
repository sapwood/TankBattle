# 2D Track Plan, Decisions, and What Was Done

This document records the plan for turning the original tank battle prototype into a publishable neon arcade game, what was implemented, and why each meaningful decision was made. The companion [PROFESSIONAL_CHECKLIST.md](PROFESSIONAL_CHECKLIST.md) lists every professional practice area and its status.

## 1. Starting point: audit of the original prototype

The starting repository contained a single `tank-battle.html` (~12 KB, 266 lines):

- Raw Canvas rendering with one monolithic script and global variables.
- Arrow-key movement and Space firing; no touch, gamepad, menus, or settings.
- One localStorage key (`tankSave`) storing `{ level, best }`.
- A clear-every-enemy loop, pink destructible bricks, power-ups (Triple, Rapid, Shield, Bomb), a boss every third level, and a simple 3-star calculation (`clear + no damage + under par`).
- No build tooling, no tests, no version control, no audio design, no accessibility, and no responsive layout.

It was a charming but fragile prototype: all rules, rendering, input, and UI were coupled, so improvements were risky and features could not be tested in isolation.

## 2. Agreed direction

From clarifying questions with the user:

| Question | Decision |
| --- | --- |
| Direction | Polish the 2D game on `main`; branch later for a full 3D remake. |
| 2D art style | Neon lights, friendly for kids. |
| 3D art style | Recommended by me: stylized sci-fi arena. |
| Platforms | Desktop + mobile as first-class experiences. |
| Publishing | Production-ready build, docs, GitHub-ready static site, tags and release notes; no live deployment unless asked. |
| Documentation | Document the plan, what was done, and why; use version control. |

## 3. Goals, pillars, and non-goals

**Goals**

1. A complete, polished 2D game that a family can play on desktop or phone immediately.
2. Professional engineering: typed, modular, tested, reproducible builds, CI, release artifacts.
3. Clear documentation of the professional checklist, decisions, and verification.

**Design pillars**

1. **Always readable** — the player must instantly see themselves, enemies, bullets, walls, and telegraphs.
2. **Fair** — every enemy attack is telegraphed; damage is forgiven by mercy invulnerability; loss is gentle.
3. **Bouncy arcade feel** — muzzle flash, recoil, hitstop, shake, particles, sound, and countdown rhythm make every action satisfying.
4. **Kid-friendly** — bright neon, friendly copy, no gore, no ads, no accounts, no data collection.
5. **Instant play** — zero install, tiny download, works offline, one tap to start.

**Non-goals for the 2D release**

- Accounts, cloud saves, leaderboards, multiplayer, ads, purchases, or analytics.
- Level editor or UGC.
- Localization at launch.
- Advanced physics beyond the grid-based arcade rules.

## 4. Plan (phases) and outcomes

| Phase | Plan | Outcome |
| --- | --- | --- |
| 0. Preserve | Initialize git, tag the original work, keep the prototype accessible. | `git init -b main`; baseline commit and tag `v1.0.0-original`; prototype moved to `legacy/tank-battle.html`. |
| 1. Foundation | Set up Vite + strict TypeScript, tests, linting via typecheck, module boundaries. | Vite 8, TypeScript 7 strict, Vitest, Playwright, npm scripts, PWA plugin, Netlify config, CI workflow. |
| 2. Architecture | Separate simulation, renderer, UI, input, audio, and save with typed boundaries. | `src/game/{simulation,renderer,input,audio,save,levels,constants,types}.ts`, `src/main.ts`, `src/ui.ts`, `src/styles.css`. |
| 3. Gameplay | Rebuild and deepen the rules; add enemy classes, bosses, powers, combo, scoring, stars, safe save migration. | 12 levels / 4 worlds / 4 bosses; BFS chase AI; aimed telegraph shots; bomber mines; shield/invuln; 5 power-ups; combo multiplier; 3-star mastery; score bonuses. |
| 4. Game feel | Add juice and audio synthesis. | Muzzle flash, recoil, hitstop, trauma shake, hit flashes, particles, floating text, bullet clash sparks, aim telegraphs, procedural music and SFX, ducking. |
| 5. UI / UX | Build all screens, HUD, responsive layouts, onboarding. | Menu, Level Select, How to Play, Settings, Pause, Result, countdown, tutorial hint, boss bar, touch deck, focus trap, auto-pause. |
| 6. Accessibility | Add input alternatives and comfort settings. | Keyboard + touch + gamepad, reduced-motion (setting + OS media query), screen-shake toggle, volumes, ARIA labels/live regions, 44 px+ targets. |
| 7. Reliability | Version and sanitize saves; handle failures. | `neonTankArena.save.v2`, validation, legacy migration, reset confirm, fatal boot fallback. |
| 8. PWA / delivery | Static build, installability, offline, security headers, CI. | Relative-base build, manifest + icons, service worker precache, offline E2E test, Netlify headers + CSP, GitHub Actions. |
| 9. QA | Unit, E2E, and visual QA. | 27 unit tests, 8 applicable E2E passes across desktop/mobile, 14 screenshots reviewed, three visual findings fixed. |
| 10. Docs and release | Document plan/checklist/testing/release; commit in logical steps; tag. | This doc set, README, changelog, release notes, credits, testing report; commits split by concern; tag `v2.0.0`. |
| 11. 3D branch | Start a separate branch with a documented 3D plan and implement the remake. | `feat/3d-remake` (see [PLAN_3D.md](PLAN_3D.md) and the branch README/release notes). |

## 5. Key decisions and why

### 5.1 Vite + strict TypeScript, not Phaser (for 2D)

The studio default for 2D browser games is Phaser, which is excellent for sprite/tilemap-heavy games. I deliberately chose **Vite + strict TypeScript + raw Canvas 2D** here because:

- The prototype was already raw canvas and the game is geometric/neon, not sprite- or tilemap-driven; a full engine would add ~200–300 KB+ gzipped runtime for features we would not use.
- The final JS is **24.4 kB gzip**, so the game loads instantly on modest phones and school/home Wi-Fi.
- A custom renderer gives exact control over neon glows, cached layers, DPR handling, and game-feel effects.
- The simulation/renderer split gives the same architectural discipline an engine would, without engine lock-in.
- The 3D track then uses Three.js on its own branch, where an engine-level abstraction is genuinely needed.

Trade-off: we own more code and must keep it disciplined; this was offset with strict typing, unit tests, and clear module boundaries.

### 5.2 Canvas for the playfield, DOM for the UI

- **Why:** DOM buttons/menus are accessible, focusable, screen-reader friendly, locally styled, and responsive without duplicating a UI toolkit inside Canvas. Text stays crisp at any zoom. The Canvas stays purely about the arena and effects.
- **Trade-off:** Two visual layers to coordinate (stage sizing, overlays, touch deck). This is handled with CSS variables, `ResizeObserver`, and a simple app state machine.
- **Rejected:** all-Canvas UI (hurts accessibility and maintenance) and a framework UI (unnecessary weight for a few screens).

### 5.3 Procedural neon art on Canvas

- **Why:** Neon geometric tanks, walls, glows, and particles can be drawn crisply at any DPR with zero asset pipeline, zero image loading, zero licensing risk, and a tiny precache. The friendly toy-neon look comes from consistent shapes, bright cyan/yellow/pink palettes, and glow layering.
- **Trade-off:** No hand-painted character richness; adding expressive characters would need a sprite pipeline later. For this game's toy-tank fantasy, procedural art is sufficient and visually cohesive.
- **Result:** All rendered art is code, and the 3D branch gets an intentional contrast ("stylized sci-fi arena").

### 5.4 Fully procedural Web Audio music and SFX

- **Why:** No audio downloads, no sample licensing, small footprint, and sound can react precisely to simulation events (pitch-scaled shots, combo chimes, ducking on boss enrage).
- **Trade-off:** Synthesized tones have a limited palette; a human listening pass on real speakers/phones is still required before a wide launch. Noted as partial in the checklist.
- **Rejected:** Shipping MP3/OGG assets in the first pass (adds weight and licensing decisions without being needed for the arcade style).

### 5.5 Simulation owns rules; renderer/UI/audio only observe

- **Why:** Makes the game deterministic and testable (injectable RNG), keeps `GameSim` free of DOM/Canvas, and lets the 3D branch reuse rules and content instead of rewriting gameplay. Feedback flows through a typed `SimEvent` union.
- **Evidence:** `tests/simulation.test.ts` drives rules without a browser; `renderer.ts` and `audio.ts` consume the same events for effects.

### 5.6 Authored content over procedural levels

- **Why:** Twelve hand-authored maps across four worlds give a controlled difficulty curve and memorable pacing (bosses at levels 3, 6, 9, 12). Maps are readable 16×9 character grids and are validated by unit tests (dimensions, markers, walls, player/enemy counts).
- **Trade-off:** New content requires a code edit and a release; acceptable for the initial scope, and the data shape is already editor-friendly.

### 5.7 Kid-friendly fairness and feedback

- **Telegraphed enemy shots** (dotted aim line, 0.3 s normal / 0.45 s boss) mean no off-screen-feeling deaths; this is the single most important fairness choice.
- **Mercy invulnerability** (2.0 s at level start, 1.8 s after a hit) lets kids recover without a death spiral.
- **Soft failure copy** ("Tank Needs a Tune-Up") and instant Try Again reduce frustration.
- **3-star mastery** (clear, no damage, under par) gives replay depth without blocking progress; any win unlocks the next level.
- **Brick drop caps and low-health bias** keep power-ups exciting but not spammy and lend a subtle helping hand when a child is down to one heart.

### 5.8 Save schema v2 with sanitization and migration

- **Why:** Aligns with the user's preference for data correctness and recoverability. `sanitizeSave` clamps every field so corrupted/old data cannot crash the game; `migrateLegacySave` imports the original `tankSave` (`{level, best}`) into the new star/best-score structure; reset only clears progress and preserves settings.
- **Storage:** `localStorage` only — no backend, no accounts, no privacy exposure.

### 5.9 Fonts, PWA, and hosting

- **Self-hosted fonts:** `@fontsource/fredoka` + `@fontsource/orbitron` bundled at build time; no font CDN, no privacy leak, works offline. Initial imports pulled all language subsets (large CSS + Hebrew files); switched to `latin-*.css` imports, cutting CSS from ~57 KB to ~29 KB and removing the extra subset files.
- **PWA:** installable, standalone, offline via precached shell. Offline boot is verified by a Playwright test that disables the network and reloads.
- **Relative base (`./`):** `dist/` can be hosted at a domain root or a sub-path (GitHub Pages, Netlify, Cloudflare, S3).
- **Icons:** generated by `scripts/generate-icons.mjs` with `sharp` so the icon set is reproducible rather than hand-made binaries.

### 5.10 Input model

- One `InputManager` maps keyboard (Arrows/WASD + Space/J, Esc/P), gamepad (stick/D-pad + A/RT + Start), and touch (Pointer Events on joystick/FIRE) to the same `{dir, fire}` + pause action.
- Touch pointers are tracked in a `Set` and captured per pointer, so a child can hold FIRE with one thumb and steer with the other simultaneously; synthetic pointer events in E2E verified the mapping.
- Keyboard handlers ignore events from text inputs and events already handled (`defaultPrevented`) by the UI, which fixed a pause/resume toggle conflict found during design review.

### 5.11 Testing strategy

- **Unit tests (Vitest, node environment):** rules, levels, save logic — fast and deterministic.
- **E2E tests (Playwright):** built production preview, desktop and mobile emulation, real keyboard and pointer events, layout geometry assertions, and offline PWA relaunch.
- **Debug hook `?debug=1`:** a gated `window.__TANK_DEBUG__` lets tests start a level, win, take damage, and snapshot state without exposing anything in normal play; avoids brittle pixel-clicking for progression flows.
- **Local vs CI browser:** CI uses Playwright Chromium; locally the config uses installed Chrome unless `CI` is set, with `PLAYWRIGHT_CHANNEL=chrome` as an explicit override (the sandbox shell exports `CI=true`, which would otherwise request Chromium).
- **Visual QA:** a scripted capture pass produced screenshots at desktop and mobile sizes; reviewing them caught the tank-art rotation offset (fixed in `renderer.ts`), a tutorial hint covering the player (moved to top), and top-heavy portrait framing (centered).

### 5.12 Version control and release

- Baseline was tagged before any rewrite; the prototype was preserved under `legacy/`.
- Work was committed by concern: legacy move, game feature, tests/CI/QA assets, docs, release.
- `main` holds the verified 2D release (`v2.0.0`); the 3D remake is isolated on `feat/3d-remake` so the tested 2D game is never destabilized.
- No remote was configured and nothing was deployed, matching the agreed scope.

## 6. What was built (summary)

- **Game rules:** 4-direction movement, held fire, 3 enemy classes + bosses, BFS chase AI, aim telegraphs, bricks/steel, power-ups, mines, bullet cancels, combo multiplier, score/time/no-damage bonuses, 3-star rating, 12 levels across 4 worlds, sequential unlocks, 36 total stars.
- **Presentation:** procedural neon Canvas renderer with cached layers, DPR cap, particles (capped), screen shake, hitstop, banners, boss bar, responsive HUD.
- **Flow and UX:** menu, level select, how-to, settings, pause, win/loss results, countdown, tutorial hint, auto-pause, touch deck (portrait below stage, landscape overlay), focus trapping, settings persistence, reset-progress guard.
- **Audio:** synthesized 4-bar music loop and a full SFX suite with buses and ducking.
- **Platform:** PWA with auto-update service worker, manifest, icons, offline test, Netlify headers + CSP, GitHub Actions CI, portable static build.
- **Docs and QA:** unit + E2E suites, screenshot evidence, testing report, this plan, checklist, README, changelog, release notes, credits.

## 7. Verification and known limitations

See [TESTING.md](TESTING.md) and [releases/v2.0.0.md](releases/v2.0.0.md) for full results. In short: typecheck clean, 27/27 unit tests pass, 8/8 applicable E2E tests pass, production build verified, offline PWA verified, visual QA completed.

Known limitations (also disclosed in README): Chrome-only automation and emulation (no physical iOS/Android/Safari/Firefox runs), no automated gamepad hardware test, no formal audio listening/loudness pass, no screen-reader-playable core loop, no localization, and no remote deployment.

## 8. Next steps

1. Test the 3D remake on `feat/3d-remake`.
2. Before a public store launch: human audio pass, physical device matrix, axe accessibility audit, privacy policy page, trademark check, and a deliberate license choice.
3. Optional live-ops additions if desired later: privacy-first analytics, cloud saves, more worlds/levels via the existing data format.

## 9. v2.1.0 update — pacing and physical handling (2026-12-29)

### Feedback and goals

- Playtest feedback: levels ended in seconds; tank movement felt weightless and did not follow physical rules.
- Goals: stretch campaign levels into roughly 1.5–3 minute multi-wave fights, replace cursor-like movement with weighty tank handling, and add a replayable score-chase mode for players who want to stay longer.

### Plan and what was implemented

1. **Simulation (`src/game/simulation.ts`)** — physical driving model (`driveTank`) with acceleration, braking, coasting, turn delay, cornering scrub and stop-before-reverse; `moveTankAlong` lane snapping plus an align-only fallback so turns near corners do not snag. Wave state machine (`beginWave`, `spawnQueue`, `checkWaveProgress`, intermission), portal telegraph events, guaranteed supply drops, hazard sweeps between waves. Endless mode with arena rotation and boss waves. QA helpers (`debugClearWave`, `debugDefeatEnemies`, `debugSkipIntermission`).
2. **Data (`src/game/levels.ts`)** — `waves` per level (3 regular, 4 boss), rebalanced par times, deterministic `getWaveRoster`, `campaignEnemyTotal`, and `getEndlessRoster`.
3. **Persistence (`src/game/save.ts`)** — `endlessBest` field, sanitization, `recordEndlessResult`, reset handling.
4. **Presentation and UI** — wave chip HUD, canvas wave/boss/wave-clear banners, spawn portals, exhaust smoke, new audio cues, Endless menu card and result card, updated how-to copy.
5. **Tests and docs** — 37 unit tests, 9 E2E test definitions × 2 projects (9 applicable passes, 9 platform skips), refreshed screenshots, README/CHANGELOG/TESTING/checklist/release notes.

### Decisions and reasons

- **Waves over HP inflation:** more enemies over time adds positioning and rhythm without turning regular enemies into bullet sponges.
- **Hybrid physical model with lane assist:** keeps weighty handling readable for kids; pure inertia in 60 px grid corridors causes frustrating wall clips, so lane snapping and align-only resolution remove snags while preserving turn lag and braking.
- **Separate Endless mode:** satisfies "stay longer" without breaking finite, star-rated campaign levels or the 36-star total.
- **Unchanged star rules:** win + no damage + beat par remains easy to understand; par times and wave bonuses carry the rebalance.
- **RNG injection kept:** deterministic tests remain possible; wave composition itself is pure data.
- **Supply drop each wave:** gives a fair recovery beat before boss waves and another small decision (route to grab it during the breather).

### Verification summary

- `npm run typecheck`: pass.
- `npm test`: 37/37 pass.
- `npm run build`: pass (JS 28.60 kB gzip, CSS 7.45 kB gzip, HTML 5.26 kB gzip, PWA 19 entries / 358.31 KiB).
- `npm run test:e2e`: 9 pass / 0 fail / 9 platform skips.
- Visual QA: 16 screenshots reviewed, including new Endless gameplay and result captures.

Full details: [releases/v2.1.0.md](releases/v2.1.0.md).

## 10. v2.2.0 update — smooth, juicy, and a daily reason to return (2026-12-29)

### Feedback and goals

- Playtest feedback: heavy physical handling made the 2D game feel not smooth; the ideal is a WeChat-style game with one simple action but excellent, smooth, soft design that keeps players coming back.
- Goals: make control feel instant and cushioned; amplify moment-to-moment juice; add a low-friction retention loop without breaking offline/private/no-account rules; keep all v2.1.0 longevity features (multi-wave levels, Endless Survival).

### Plan and what was implemented

1. **Simulation (`src/game/simulation.ts`, `constants.ts`, `types.ts`)** — `driveTank` rewritten for same-frame direction changes with soft speed carry (72% corner, 62% of that for reversals), 1500 px/s² accel, 1900 brake, 980 coast, zero turn delay, 172 px/s top speed, 0.985 aligned speed factor. Enemy configs stay slightly heavier. Fire cooldown 0.30 s (rapid 0.14 s). Pickup magnet: 96 px pull radius at 175 px/s before the 40 px collect radius. `SimMode` extended with `'daily'`; `SimOptions` accepts injectable `rng` and `arenaOffset`; every arcade check now covers both Endless and Daily.
2. **Persistence (`src/game/save.ts`)** — daily fields (`dailyDate`, `dailyBest`, `dailyStreak`) with sanitization and repair; `dayKey`, `previousDayKey`, `dailySeed` (FNV-1a), `seededRng` (mulberry32), and `recordDailyResult` implementing streak extension, gap reset, and same-day replay rules. Reset clears daily data while preserving settings.
3. **Presentation (`src/game/renderer.ts`, `src/ui.ts`, `src/styles.css`)** — squash-and-stretch hulls, firing recoil pop, hit pop, muzzle glow, floating combo text, bobbing items and magnet sparkles; HUD score/combo pop animations; gold Daily menu card and Daily result accent/card.
4. **UI/flow (`index.html`, `src/ui.ts`, `src/main.ts`)** — Daily Challenge menu card with helper text, `startDaily()` seeded run, Daily result branch, Daily HUD/header/wave banners, retry replaying the same day, Daily QA hooks.
5. **Tests and docs** — 44 unit tests (was 37), 10 E2E definitions × 2 projects (10 applicable passes, 10 platform skips), 18 screenshots, README/CHANGELOG/TESTING/checklist/this plan/release notes.

### Decisions and reasons

- **Revert the physical model rather than tune it:** in a 60 px grid corridor, the extra lag from inertia and turn delay dominated every tap; responsiveness and softness beat simulated weight for this arcade audience. The v2.1.0 model remains available at tag `v2.1.0`.
- **Keep a small corner dip:** a brief speed dip that refills in ~2 frames gives a soft, toy-like cornering feel without losing same-frame responsiveness.
- **Magnet instead of a larger collect radius:** preserves some positioning decisions and the pleasure of drops rushing toward you, while forgiving imprecise movement for younger players.
- **Backend-free Daily Challenge:** deterministic local-date seed gives every player the same daily arena and spawn order offline, with zero privacy/account cost; local best + streak supplies the "come back tomorrow" hook.
- **Streak design:** same-day replays never reduce or double-count the streak; only missing a day resets it to 1. This keeps replays relaxed and the daily habit gentle.
- **Determinism via injection:** `rng` and `arenaOffset` are constructor options, so unit tests can assert identical rosters without exposing any date-based global state.

### Verification summary

- `npm run typecheck`: pass.
- `npm test`: 44/44 pass.
- `npm run build`: pass (JS 30.25 kB gzip, CSS 7.54 kB gzip, HTML 5.35 kB gzip, PWA 19 entries / 364.71 KiB).
- `npm run test:e2e`: 10 pass / 0 fail / 10 platform skips.
- Visual QA: 18 screenshots reviewed, including Daily Challenge gameplay and Daily result.

Full details: [releases/v2.2.0.md](releases/v2.2.0.md).

## 11. v2.3.0 update — Candy Kingdom art, cute audio, and finishing polish (2026-12-29)

### Feedback and goals

- Playtest feedback: the 2D game now plays well, but the dark neon colors and synth audio felt less appealing — switch to a bright, colorful, soft-candy/lollipop look and cute, happy sound effects. Also asked for any other improvements to make it feel like a perfect web game.
- Goals: replace the visual identity end-to-end (world, tanks, walls, bullets, UI, icons, branding), replace the audio identity end-to-end (music + every SFX), keep all gameplay/levels/saves intact, and add a couple of high-value web-game finishing touches.

### Plan and what was implemented

1. **Candy world data (`levels.ts`, `constants.ts`)** — 4 pastel worlds (Strawberry Swirl, Lemon Pop Lane, Mint Sprinkles, Grape Gummy Grove) with bright gradients, candy brick/steel colors, and white grid; 12 renamed candy levels and 4 candy bosses (Bubblegum Bandit, Gumdrop Sphinx, Minty Machine, Candy King); arcade boss renamed Candy Warden; player cyan-mint, scout lemon, heavy lime, bomber orange, boss grape; power-up palette updated (Bubble Shield).
2. **Canvas art (`renderer.ts`)** — procedural lollipop swirls, sugar clouds, diagonal stripes, polka dots, sprinkles, dotted grid, icing rim, gumdrop corners; glossy gummy bricks and candy-cane wafer walls; cute eye-and-cheek tanks with swirl turrets, wafer barrels, licorice tracks, player sprinkles, bomber gumball, boss crown; berry-outlined candy bullets; frosted medallion pickups; gumball mines; soap-bubble shield; berry-outlined Fredoka pop text and banners; normal-composite particles for light backgrounds.
3. **UI (`styles.css`, `index.html`, `ui.ts`, `vite.config.ts`, `public/favicon.svg`, `public/icons/*`)** — bright cream/pink frosted cards, white borders, hard-candy shadows, pink gradient brand title, pink HUD and cream portrait touch deck, lavender Endless and lemon Daily cards, rounded Fredoka everywhere; rebranded to Tank Battle: Candy Kingdom with new meta/PWA names, theme color, SVG favicon, and regenerated PNG icons; Share Result button with clipboard + fallback + "Copied!" state.
4. **Audio (`audio.ts`)** — full rewrite to cute happy WebAudio: 128 BPM C-major marimba/glockenspiel/bass/kick/shaker loop plus bubbly toy-pop SFX for every game event.
5. **Finishing polish (`main.ts`, `styles.css`)** — auto-pause on tab hide/window blur; fixed landscape touch-deck overlay regression; level card tint deepened; how-to/settings copy rewritten for the candy theme.
6. **Tests and docs** — names updated in unit tests and E2E; Daily E2E now checks Share Result visible and clickable; README, CHANGELOG, TESTING, checklist, this plan, v2.3.0 release notes rewritten; 18 screenshots recaptured.

### Decisions and reasons

- **Rework compositing, not just palette:** additive neon glow vanishes on pastel, so bullets/particles/text/pickups switched to normal compositing with berry outlines and white glints for readability on light backgrounds.
- **Cute faces on tanks:** eyes, glints and rosy cheeks change the mood immediately; rivals get small brows so they still read as opponents without being scary.
- **Stay 100% procedural:** every candy texture and every sound is generated at runtime, preserving offline PWA size, zero third-party licensing risk, and instant loading.
- **Keep the save key:** rebranding the game name and worlds should not erase players' stars, daily streak, or settings; `neonTankArena.save.v2` stays stable.
- **Share + auto-pause:** the highest-leverage "perfect web game" additions with no backend or new dependencies — a copyable result line extends the Daily streak loop, and auto-pause protects players' runs in a tab-based environment.

### Verification summary

- `npm run typecheck`: pass.
- `npm test`: 44/44 pass.
- `npm run build`: pass (JS 32.09 kB gzip, CSS 9.38 kB gzip, HTML 5.50 kB gzip, PWA 19 entries / 353.66 KiB).
- `npm run test:e2e`: 10 pass / 0 fail / 10 platform skips.
- `npm audit --omit=dev`: 0 vulnerabilities.
- Visual QA: 18 screenshots reviewed; found and fixed brand-title background-clip and landscape touch-deck overlay issues during QA.

Full details: [releases/v2.3.0.md](releases/v2.3.0.md).

## 12. v2.4.0 update — Blueberry Blast blue theme (2026-12-30)

### Feedback and goals

- Playtest feedback: the 2D game is fun now, but the pink/candy color theme does not feel right for a boy — switch the theme to blue.
- Goals: keep the soft-candy/lollipop textures, cute audio, smooth arcade handling, juice, Daily Challenge, levels, and saves intact; recolor worlds, tanks, effects, UI, icons, and branding to a bright blue-forward identity for boys.

### Plan and what was implemented

1. **Blue world data (`levels.ts`, `constants.ts`)** — 4 blue worlds: Blueberry Bay (`#2f8bff` accent, `#e3f2ff`→`#9cd0ff` sky), Lemon Pop Shore (`#14a9e8`, `#e0f8ff`→`#93dcff`), Aqua Lollipop (`#12b8a6`, `#e0fff8`→`#8de9dc`), Starlight Soda (`#4f6bff`, `#e9edff`→`#aebfff`); warm gummy bricks and blue/cyan wafers per world; player tank `#2f8bff` with existing enemy colors kept for readability; level 3 and boss renamed Blueberry Bandit / `BLUEBERRY BANDIT`; arcade boss renamed `BLUEBERRY WARDEN`.
2. **Renderer recolor (`renderer.ts`, `simulation.ts`, `main.ts`)** — outlines moved from berry `#4a2340` to deep navy `#14305c`; cool-player FX (icy muzzle glow, sky-blue exhaust, blue/cyan death rings, ice-white impact sparks and score text, sky-blue cheek blush, blue/silver tracks); blue-led confetti and corner gumdrops; player bullets changed to sunny yellow `#ffb703`; banners blue/violet/gold consistent with the new brand.
3. **UI recolor (`styles.css`, `index.html`, `ui.ts`, `vite.config.ts`, `package.json`, `public/favicon.svg`, `public/icons/*`)** — theme override layer mapped from pink/plum to navy/blue/sky-blue: pale-blue backdrop, frosted ice-white cards, blue primary buttons, sky borders/hard shadows, blue HUD/joystick/touch deck, blue brand gradient, with selective warm accents (gold FIRE/stars/combo, orange bricks, lavender Endless, violet bosses). Rebranded to **Tank Battle: Blueberry Blast** (title/meta/OG, manifest, theme `#dcefff`, background `#e3f2ff`, package name, favicon + regenerated PNG icons), kicker "Sweet & speedy arcade", tagline "Roll out, power up, and blast into fun!", share/result copy updated.
4. **Tests and docs** — unit tests updated for Blueberry Bay/Starlight Soda and Blueberry Bandit/Blueberry Warden; E2E title, level 3 name, boss name, and Endless world label updated; README, CHANGELOG, TESTING, checklist, this plan, and v2.4.0 release notes written; 18 screenshots recaptured.

### Decisions and reasons

- **Recolor through existing theme seams:** the v2.3.0 theme already lives in a dedicated CSS override layer plus central palette constants, so remapping tones preserved layout, accessibility structure, and test stability while transforming the look.
- **Blue-first with warm accents:** keeping gold FIRE/stars/combo, warm bricks, and violet boss/Endless accents preserves hierarchy and playful contrast inside an unmistakably blue theme.
- **Contrast-driven choices:** deep navy text on ice-white panels stays crisp; yellow player bullets read better on blue arenas than pink or blue bullets would.
- **Audio and saves untouched:** cute happy audio was already approved; keeping `neonTankArena.save.v2` ensures existing stars, streaks, and settings survive the rebrand.

### Verification summary

- `npm run typecheck`: pass.
- `npm test`: 44/44 pass.
- `npm run build`: pass (JS 32.06 kB gzip, CSS 9.34 kB gzip, HTML 5.48 kB gzip, PWA 19 entries / 336.51 KiB).
- `npm run test:e2e`: 10 pass / 0 fail / 10 platform skips.
- `npm audit --omit=dev`: 0 vulnerabilities.
- Visual QA: 18 screenshots reviewed; menu, level select, how-to, gameplay, boss, results, and mobile portrait/landscape confirmed blue-forward with no leftover pink panels or controls.

Full details: [releases/v2.4.0.md](releases/v2.4.0.md).

## 13. v2.5.0 update — distinct hero tank + 2 Player Co-op (2026-12-30)

### Feedback and goals

- Playtest feedback: "Cool the color theme is good now. But we have to make the user's tank different from the enemies. It should stand out, has a different design. And we have to make the game dual player, two players can play the game at the same time."
- Goals: give player tanks a unique hero silhouette/emblem/color presence that cannot be confused with enemy tanks; add local same-device two-player co-op across the campaign; keep solo play, touch, Endless, Daily, saves, audio, and blue theme unchanged.

### Plan and what was implemented

1. **Hero tank art (`renderer.ts`, `constants.ts`, `types.ts`)**
   - Added a separate `drawHeroTank` path used only for player tanks; enemy tanks keep the existing cute art untouched.
   - Hero-only features: wide shield hull, side armor fins with accent beads, wide glowing treads, energy cannon with glowing core and gold muzzle ring, larger ringed turret, friendly smiling face with sparkly eyes, rear-deck star (P1) or bolt (P2) emblem, twin thruster lights, antenna beacon, rotating ground halo, and an above-tank marker (bouncing gold star solo, P1/P2 pills in co-op).
   - Hero colors: P1 blue star hero (`#2f8bff`, cyan accent), P2 coral bolt hero (`#ff4f7b`, gold accent); bullets P1 `#ffb703`, P2 `#ff7b93`. Tank events now carry `playerIndex`; muzzle glow, exhaust, death FX, and pickup-magnet sparkles follow the correct hero.
2. **Co-op simulation (`simulation.ts`)**
   - `SimOptions.players?: 1 | 2`; `GameSim` spawns 1 or 2 player tanks (P2 one open cell left/right of P1) and exposes `player2`, `players`, `playerCount`.
   - `update()` accepts `SimInput | SimInput[]`; each player tank reads its own input slot and owns independent drive/turn/cooldown/buffs.
   - Shared hearts (hits sync hp across both tanks; zero ends the run for the team), shared power-ups (both gain triple/rapid/shield/heart), shared score/combo/stars. `nearestPlayer()` drives enemy/boss aiming, mines damage all nearby heroes, items magnet to the nearest hero, spawn/boss slots avoid both heroes.
3. **Dual input (`input.ts`)**
   - `InputManager` now keeps per-player directional orders/fire keys and `getStates()`; solo mapping unchanged (arrows or WASD + Space/J/F). Co-op mapping: P1 WASD + Space/F/J, P2 Arrows + Enter/Numpad Enter/Right Shift/`/`. Touch drives P1; connected gamepads map in order to P1 then P2; pause keys/Start remain shared.
4. **Co-op UI and flow (`index.html`, `ui.ts`, `main.ts`, `styles.css`)**
   - New coral **2 Player Co-op** menu button with `#i-users` icon; starts a co-op campaign at the current unlocked level. Retry and Next Level preserve co-op; solo Play/Level Select/Endless/Daily reset to 1 player.
   - Coral **CO-OP** HUD chip, co-op start hint listing both control schemes, co-op-aware How to Play list and tip, result kickers prefixed "Co-op ·".
   - Debug hooks expose `startCoop`, `startLevel(index, players)`, and snapshot fields `players`, `player2X/Y/Dir/Vel`.
5. **Tests, screenshots, and docs** — 4 new unit tests (spawning, independent driving, dual firing/colors, shared hearts & power-ups + team loss), 1 new E2E co-op flow, 19th screenshot `desktop-coop.png`, README/CHANGELOG/TESTING/checklist/plan/release notes updated, package bumped to `2.5.0`.

### Decisions and reasons

- **Structural difference over color swap:** a separate hero renderer with fins, shield hull, energy cannon, halo, and labels makes player tanks recognizable even amid dense bullets and across all four worlds; enemy art stays unchanged so both sides remain distinct.
- **Two distinct hero identities:** P2 needed its own color and emblem so two players can track themselves instantly; coral/rose-red avoids enemy yellow, green, orange, and violet.
- **Shared hearts/power-ups:** keeps co-op family-friendly, avoids player elimination downtime, and lets the existing single HUD heart row and buff timers represent both players accurately.
- **Backward-compatible simulation API:** accepting a single input object keeps every solo test and caller working unchanged.
- **Local keyboard/gamepad scope:** a second touch deck would complicate portrait/landscape UI; co-op clearly documents keyboard/gamepad and keeps mobile solo intact.
- **Audio/save schema untouched:** no regressions to approved audio or existing progress (`neonTankArena.save.v2`).

### Verification summary

- `npm run typecheck`: pass.
- `npm test`: 48/48 pass.
- `npm run build`: pass (JS 34.41 kB gzip, CSS 9.49 kB gzip, HTML 5.78 kB gzip, PWA 19 entries / 347.85 KiB).
- `npm run test:e2e`: 11 pass / 0 fail / 11 platform skips, including two heroes moving and firing simultaneously with shared hearts and co-op retry.
- `npm audit --omit=dev`: 0 vulnerabilities.
- Visual QA: 19 screenshots reviewed; hero tank clearly distinct from enemies solo and in co-op; P1/P2 separated and readable; menu/how-to/mobile layouts fit the new co-op controls.

Full details: [releases/v2.5.0.md](releases/v2.5.0.md).
