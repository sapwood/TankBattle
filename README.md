# Tank Battle: Blueberry Blast

A bright, blue-candy tank arcade adventure for kids and families that runs in any modern browser, installs as an offline PWA, and plays with keyboard + mouse, gamepad, or touch.

**Current release on `main`:** `v2.5.1` — adds a **2 Player Co-op** mode (two heroes on one keyboard or two gamepads, shared hearts and power-ups; automatically hidden on phones and tablets) and gives the player a **distinct hero tank design** (shield hull, armor fins, energy cannon, star/bolt emblem, glowing ground halo, and P1/P2 markers) that reads clearly apart from enemy tanks, on top of the bright blueberry-blue candy world, cute audio, smooth arcade handling, Endless Survival, and Daily Challenge.  
**3D track:** `feat/3d-remake` — a dedicated third-person chase-camera 3D campaign with elevation, ramps, cover, and its own missions/controls (see that branch's README).

![Tank Battle: Blueberry Blast menu](docs/screenshots/desktop-menu.png)

## Highlights

- **12 authored arenas across 4 blue candy worlds** — Blueberry Bay, Lemon Pop Shore, Aqua Lollipop, and Starlight Soda, each fought over 3 waves (4 on boss arenas).
- **Smooth arcade driving** — designed to feel like a great one-button WeChat game: tap a direction and the tank turns on the same frame, zooms to top speed in ~0.1 s, keeps a soft speed carry through corners, and glides to a gentle stop. Enemies stay slightly heavier so they remain readable.
- **2 Player Co-op** — local two-player campaign on one keyboard (P1: WASD + Space/F, P2: Arrow keys + Enter) or two gamepads. Both heroes share one heart pool and all power-ups; enemies and bosses target the nearest hero. Shared score, stars, and progression carry over between co-op levels. It is desktop-only: on phones and tablets the co-op menu entry and co-op how-to rows are hidden, since a single touch deck cannot drive two tanks at once.
- **Distinct hero tank** — Player 1's blue star hero and Player 2's coral bolt hero look unmistakably different from enemies: wide shield hull with side armor fins, wide glowing treads, energy cannon with a gold muzzle ring, friendly smiling face, star/bolt emblem, twin rear thrusters, antenna beacon, rotating ground halo, and a bouncing gold star (solo) or P1/P2 pill (co-op) above the tank.
- **Cute blue candy art** — framed by lollipop swirls, sugar clouds, sprinkles and polka dots on icy sky-blue backdrops; glossy gummy bricks, candy-cane wafer walls, swirled lollipop turrets, friendly enemy hulls with a golden crown for bosses, and a soap-bubble shield.
- **4 boss battles** — Blueberry Bandit, Gumdrop Sphinx, Minty Machine, and Candy King arrive on the final wave with escorts, telegraphed patterns, and an enraged Sugar Rush phase.
- **Endless Survival** — an escalating wave ladder with arena rotation every 4 waves, bosses every 5th wave, and a saved local best score.
- **Daily Challenge** — one deterministic, seeded arena per local day shared by every player, with a saved daily best score and a consecutive-day streak shown on the menu and result card.
- **Readable enemy roster** — Scouts, armored Brutes, mine-laying Bombers, and bosses, with a visible aim telegraph before every enemy shot and glowing portals before every spawn.
- **Meaningful power-ups** — Triple Shot, Rapid Fire, Shield, Mega Bomb, and Extra Heart, with HUD timers, a soft pickup magnet that pulls nearby drops toward you, and a guaranteed supply drop after each wave.
- **Replayable scoring** — combo multiplier, wave-clear bonuses, no-damage bonus, time bonus, per-level par times, and a 3-star mastery rule.
- **Friendly for kids** — soft failure ("Tank Needs a Tune-Up"), forgiving mercy invulnerability, bright blue candy-colored art with no harsh neon glare, no ads, no accounts, no network calls, no gore.
- **Cute, happy audio** — a bouncy marimba/glockenspiel candy-pop loop in C major, bubbly toy-pop shots, xylophone clinks, soft candy crunch, friendly boing hurts, rising pickup chimes, a happy fanfare, and a gentle "aww" on defeat — all synthesized at runtime.
- **Juicy game feel** — soft squash-and-stretch hulls while rolling, firing recoil pop, icy-blue muzzle glow while the cannon is hot, bobbing lollipop-medallion power-ups with magnet sparkle trails, three orbiting sugar pips for Triple Shot, floating combo text, hitstop, trauma-based screen shake, hit flashes, particles, soft sky-blue exhaust, floating score text, bullet clash sparks, wave/boss banners, HUD score/combo pop animations, and a one-tap Share Result button.
- **Thoughtful web-game polish** — auto-pauses when the tab is hidden or the window loses focus, remembers best/streak locally, works offline, and uses rounded Fredoka display type throughout.
- **First-class desktop + mobile** — keyboard (solo: arrows or WASD + Space/J/F; co-op: P1 WASD + Space/F, P2 Arrows + Enter), gamepad (stick/D-pad + A; two pads for co-op), and touch joystick + FIRE button, with portrait and landscape layouts.
- **Accessible by design** — focus-trapped menus, keyboard navigation, ARIA labels/live regions, reduced-motion mode (also honors OS preference), screen-shake toggle, and independent music/SFX volume controls.
- **Production-ready delivery** — strict TypeScript, unit + Playwright E2E tests, CI workflow, Netlify config, PWA offline caching, installable icons, semantic version tags, and release notes.

![Gameplay](docs/screenshots/desktop-action.png)

## Play it

Requires Node.js 22.12+ (tested on Node 24).

```bash
npm install
npm run dev        # local dev server at http://localhost:5173
```

Production build:

```bash
npm run build      # typecheck + static site in dist/
npm run preview    # serve dist/ at http://127.0.0.1:4173
```

`dist/` is a completely static site. Upload it to any static host (Netlify, GitHub Pages, Cloudflare Pages, S3 + CDN, nginx). Asset paths are relative (`base: './'`) so it also works from a sub-folder. `netlify.toml` is included with build settings and security headers.

## Controls

| Action | Soloing (Keyboard) | 2 Player Co-op | Gamepad | Touch |
| --- | --- | --- | --- | --- |
| Move P1 | Arrow keys or WASD | WASD | Pad 1 stick or D-pad | Drag the left joystick |
| Fire P1 (hold) | Space, J, or F | Space, F, or J | Pad 1 A / RT | Hold FIRE |
| Move P2 | — | Arrow keys | Pad 2 stick or D-pad | — |
| Fire P2 (hold) | — | Enter, Numpad Enter, Right Shift, `/` | Pad 2 A / RT | — |
| Pause / resume | Esc or P | Esc or P | Start (pauses) | Pause button, Resume button |
| Menus | Tab / Shift+Tab, Enter/Space, Esc | Tab / Shift+Tab, Enter/Space, Esc | — | Tap |

Touch players on a portrait phone get the joystick and FIRE button below the playfield; in landscape they float in the bottom corners of the arena. On first launch a single tutorial hint explains movement and firing, then dismisses itself as soon as you act. **2 Player Co-op** starts from the menu at your current unlocked level and continues through all 12 levels and bosses; each hero has their own movement, turning, firing cooldown, and buffs, while hearts, power-ups, score, and combos are shared. Co-op needs a keyboard or gamepads (the touch deck controls Player 1 only).

## Screenshots

| | |
| --- | --- |
| ![Level select](docs/screenshots/desktop-levels.png) | ![Boss fight](docs/screenshots/desktop-boss.png) |
| ![Win result](docs/screenshots/desktop-result-win.png) | ![How to play](docs/screenshots/desktop-howto.png) |
| ![Endless Survival](docs/screenshots/desktop-endless.png) | ![Endless result](docs/screenshots/desktop-result-endless.png) |
| ![Daily Challenge](docs/screenshots/desktop-daily.png) | ![Daily result](docs/screenshots/desktop-result-daily.png) |
| ![2 Player Co-op](docs/screenshots/desktop-coop.png) | ![Menu](docs/screenshots/desktop-menu.png) |
| ![Mobile portrait](docs/screenshots/mobile-gameplay.png) | ![Mobile landscape](docs/screenshots/mobile-landscape-gameplay.png) |

More captures, including settings and pause, are in [`docs/screenshots/`](docs/screenshots/).

## How the game works

- **Core loop:** clear every wave of enemy tanks in an arena while dodging telegraphed shots, collecting power-ups from breakable bricks, and protecting 3 hearts. Each wave opens with staggered spawn portals; clearing it grants a wave bonus, sweeps enemy fire, and drops a supply pickup before a 2.3 s breather. Fallen tanks leave a combo trail; chaining kills within 3.2 s raises the score multiplier up to ×2.5.
- **Smooth arcade driving:** tap a direction and the tank responds on the same frame with high acceleration (1500 px/s²) up to a 172 px/s top speed, a soft 72% speed carry on 90° corners (and 62% of that on a 180° turn-around), and a gentle 980 px/s² glide when you let go. Corridor lane assist still forgives late turns. Enemies use a slightly heavier version so their movement and aim telegraphs stay readable.
- **Daily Challenge:** every local calendar day hashes to a stable seed that drives the same endless-style arena, enemy roster, and wave rotation for everyone. Replays keep your streak and only raise today's best; playing on consecutive days grows the streak (shown on the menu, e.g. "Today's best 1,240 · 3-day streak"). Missing a day resets it to 1.
- **Waves & bosses:** regular arenas have 3 waves; boss arenas have 3 regular waves plus a final boss wave with world-specific escorts. Bosses arrive only on the last wave (Blueberry Bandit, Gumdrop Sphinx, Minty Machine, Candy King) with 8–14 HP, triple spreads, and an enraged Sugar Rush phase at half health.
- **Endless Survival:** a never-ending wave ladder. Waves grow in size and stats, the arena rotates every 4 waves, and a boss arrives every 5th wave. Runs end when hearts hit zero; the best score is stored on the device.
- **2 Player Co-op:** select **2 Player Co-op** from the menu to start a campaign run with two hero tanks. Both heroes drive and fire independently, share one heart pool (any hero hit costs one heart), share Triple/Rapid/Shield/Heart power-ups, and share the combo multiplier, score, stars, and level progression. Enemies, mines, and bosses target the nearest living hero; if both heroes' shared hearts reach zero the run ends. Endless Survival and Daily Challenge stay solo.
- **Stars:** 1 star for winning the arena, +1 for taking no damage, +1 for finishing within the par time. 36 stars total. Wave bonuses (100 × wave) are added as each non-final wave falls.
- **Progression:** clearing a level unlocks the next one and saves stars, best score, high score, Endless best, and Daily Challenge date/best/streak to `localStorage`. Progress is versioned (`neonTankArena.save.v2`) and migrates the original prototype's `tankSave` data automatically.
- **Enemies:** Scouts are fast one-hit flankers, Brutes take 3 hits (4 in worlds 2–3), Bombers drop fizzing mines, bosses add triple spreads and enrage at half health. Enemy shots always show a dotted aim line first so there are no unfair surprises.
- **Power-ups:** dropped when the player breaks a gummy brick (with a cap on active drops and a gentle low-health bias) or guaranteed as the post-wave supply drop: Triple Shot (10 s), Rapid Fire (10 s), Bubble Shield (8 s), Mega Bomb (damages all enemies; 3 damage to bosses), Extra Heart (up to 5 max). Drops within 96 px drift gently toward the tank before the 40 px pickup radius.

## Tech stack and architecture

- **Vite 8 + TypeScript 7 (strict)** — no runtime framework, tiny bundle.
- **Canvas 2D renderer** — entirely procedural candy art (lollipop swirls, sugar clouds, sprinkles, glossy gummy tiles, cute tanks), cached background/tile layers, DPR capped at 2, pooled particles.
- **DOM UI** — menus, HUD, settings, pause, and result screens are semantic HTML for accessibility and crisp responsive layout.
- **Web Audio engine** — every cute sound effect and the 4-bar happy candy-pop loop (marimba melody, glockenspiel sparkles, soft bass, bouncy kick, light shakers at 128 BPM) are synthesized at runtime; zero audio downloads.
- **PWA** — `vite-plugin-pwa` precaches the app shell and assets for offline play; candy tank icons and favicon are rendered from the app's own SVG artwork.
- **Tests** — Vitest for simulation/save/level logic; Playwright for desktop + mobile end-to-end flows against the production preview build.

```
src/
  main.ts              App state machine, loop, countdown, settings, debug hook
  ui.ts                DOM screens, HUD updates, focus trap, result actions
  styles.css           Blueberry Blast design system, layouts, portrait/landscape touch modes
  game/
    types.ts           Shared types
    constants.ts       Tuning constants, enemy stats, power-ups, colors
    levels.ts          4 worlds + 12 hand-authored maps + par times + wave rosters
    simulation.ts      Pure-ish rules: smooth arcade driving, 1–2 player co-op, waves, endless + daily modes, AI, shots, items, scoring
    renderer.ts        Canvas 2D candy presentation, lollipops, gummy tiles, hero tank art, cute enemy tanks, particles
    input.ts           Solo + co-op keyboard / two gamepads / touch -> per-player {dir, fire} + pause action
    audio.ts           Procedural Web Audio happy candy-pop music + bubbly SFX engine
    save.ts            Versioned save, daily seed/streak helpers, validation, legacy migration, reset
tests/                 Vitest unit tests (48)
e2e/                   Playwright desktop + mobile tests (12 definitions × 2 projects)
scripts/               Icon generator, screenshot capture
public/                Icons, favicon, robots.txt
docs/                  Checklist, plan, testing, release notes, credits, screenshots
legacy/                Original single-file prototype (tag v1.0.0-original)
```

The simulation never touches the DOM or Canvas. `GameSim` owns rules, AI, collisions, progression, and emits typed `SimEvent`s; the renderer consumes events for effects while reading state for drawing. The UI layer only sees HUD models and result views. This separation is what makes the 3D branch able to reuse the rules and design.

## Quality and verification

```bash
npm run typecheck
npm test
npm run build
npm run test:e2e    # uses installed Chrome locally; set PLAYWRIGHT_CHANNEL=chrome if CI=true in your shell
```

Verified for `v2.5.1`:

- TypeScript strict typecheck passes.
- **48/48 unit tests** pass (levels, save/migration/daily streak, smooth arcade driving, wave flow, boss waves, two-player co-op spawning/independent driving/dual firing/shared hearts & power-ups, Endless Survival, Daily Challenge determinism and results, pickup magnet, AI telegraphs, power-ups, mines, scoring).
- **12/12 applicable Playwright E2E runs** pass across desktop (1366×768) and mobile (390×844, touch, DPR 2) projects; the other 12 project runs are intentionally skipped per platform. Coverage includes real keyboard input, touch pointer events on the joystick/FIRE button, boss-wave arrival, **2 Player Co-op** (two heroes moving/firing at once with P1 WASD + P2 arrows, shared hearts, co-op result label, retry preserving co-op), **mobile co-op hidden** (menu entry, how-to rows, and co-op tip absent on touch devices), Endless Survival run/best-score flow, Daily Challenge seeded run/best/streak flow with Share Result feedback, win/loss flows, settings persistence, progress reset, layout fit assertions, and an offline relaunch served by the PWA service worker.
- Production build output (2026-12-30): JS 34.44 kB gzip, CSS 9.54 kB gzip, HTML 5.78 kB gzip, 6 latin woff2 font files, PWA precache 19 entries / 348.33 KiB.
- `npm audit --omit=dev`: 0 production vulnerabilities.
- Visual QA screenshots captured and reviewed (19 PNGs, including the co-op frame, hero tank art, and updated mobile menu without co-op); see [docs/TESTING.md](docs/TESTING.md) for results and [docs/releases/v2.5.1.md](docs/releases/v2.5.1.md) for the change rationale.

## Branching and version control

| Ref | Purpose |
| --- | --- |
| `v1.0.0-original` (tag) | The untouched original single-file prototype imported on `main`. |
| `main` | Polished 2D blue-candy game (`v2.5.1`). Stable, published-quality build with bright blue candy/lollipop art, distinct hero tank design, desktop-only 2 Player Co-op, cute audio, smooth arcade driving, juicy feedback, waves, Endless Survival, and Daily Challenge. |
| `feat/3d-remake` | Third-person chase-camera 3D campaign built with Three.js: elevation, ramps, cover, and its own missions and controls. |

```bash
git switch main          # 2D blue candy game
git switch feat/3d-remake  # 3D remake (see its README + docs for that track)
```

Commit history is organized by concern (legacy move, game feature, tests/CI, docs, release). Tags mark shipped milestones. See [CHANGELOG.md](CHANGELOG.md) and [docs/releases/](docs/releases/).

## Documentation

- [Professional standards checklist](docs/PROFESSIONAL_CHECKLIST.md) — exhaustive list of what a professional game team does across design, gameplay, feel, art, audio, UX, accessibility, engineering, QA, performance, security, release, and live ops, with status for this project.
- [2D plan, decisions, and rationale](docs/PLAN_2D.md) — the plan, what was built, and why each significant choice was made.
- [3D remake plan](docs/PLAN_3D.md) — agreed scope and planned architecture for the Three.js branch.
- [Testing and QA report](docs/TESTING.md) — strategy, test inventory, manual matrix, findings, and screenshot evidence.
- [v2.5.1 release notes](docs/releases/v2.5.1.md)
- [v2.5.0 release notes](docs/releases/v2.5.0.md)
- [v2.4.0 release notes](docs/releases/v2.4.0.md)
- [v2.3.0 release notes](docs/releases/v2.3.0.md)
- [v2.2.0 release notes](docs/releases/v2.2.0.md)
- [v2.1.0 release notes](docs/releases/v2.1.0.md)
- [v2.0.0 release notes](docs/releases/v2.0.0.md)
- [Changelog](CHANGELOG.md)
- [Credits and licenses](docs/CREDITS.md)

## Publishing

- **Netlify:** connect the repo; `netlify.toml` sets `npm run build`, publishes `dist`, and applies `nosniff`, referrer policy, frame options, permissions policy, and cache headers. No SPA redirects are needed (single route).
- **GitHub Pages / Cloudflare Pages / any static host:** build with `npm run build` and serve `dist/`.
- **CI:** `.github/workflows/ci.yml` runs typecheck, unit tests, build, and Playwright E2E on every push/PR to `main`. Playwright reports and traces are uploaded as artifacts on failure.
- **PWA:** the generated service worker precaches the built shell on first visit; an automated E2E test confirms the page reloads and starts a level with the network disabled. Updates are applied automatically on next load (`registerType: 'autoUpdate'`).

## Privacy, security, and licensing

- No accounts, no analytics, no cookies, no third-party requests, no ads. All progress and settings stay in `localStorage` on the device.
- No external runtime assets: fonts are bundled from npm (`@fontsource/fredoka`, `@fontsource/orbitron`, SIL OFL 1.1); all art, icons, music, and sound effects are procedurally generated in this repository.
- The code is **UNLICENSED** (proprietary) unless you choose a license before public distribution.
- Reporting security issues: there is no backend or user data collection; static-host header hardening is included in `netlify.toml`.

## Known limitations (2D v2.5.1)

- Canvas gameplay itself is not screen-reader playable; menus and HUD expose ARIA metadata, but the core loop requires sight and pointer/keyboard/touch input.
- Gamepad support covers stick/D-pad + A/RT + Start; menus still require keyboard or pointer.
- 2 Player Co-op is local-only (same device), needs a keyboard or gamepads, and is hidden on phones/tablets; Endless Survival and Daily Challenge remain solo.
- Progress is per-device (`localStorage`); there is no cloud sync.
- English only at launch; UI strings are centralized enough to localize later.