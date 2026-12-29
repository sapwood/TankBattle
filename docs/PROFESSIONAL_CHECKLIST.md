# Professional Standards Checklist

This is the list of what a professional game studio does to ship a browser game. Every item is marked with its real status in this repository so the gap between "shipped quality" and "nice to have later" is explicit and honest.

Status legend: **✅ Done** · **🟡 Partial** (implemented with a known gap or not yet verified on real hardware) · **⏭ Deferred** (deliberately postponed, with reason) · **➖ N/A** (not applicable to this product).

> **Scope note — this copy is on `feat/3d-remake` (`v3.0.0-beta.1`).** Sections 1–15 were written for the 2D release on `main` and remain valid for shared design, content, process, QA practice, and delivery. Where presentation or stack specifics differ on the 3D branch, **§16 lists the 3D deltas and outcomes explicitly** (Three.js renderer, 3D art/lighting/bloom, WebGL resilience, quality tiers, and the current build/performance/test numbers). The 2D release notes, README, and testing report on `main` hold the 2D-specific values (24.4 kB gzip JS etc.).

---

## 1. Product and game design

| # | Point | Status | What was done / why |
| --- | --- | --- | --- |
| 1.1 | Audience and rating target | ✅ Done | Kids and families (roughly 7+). Bright friendly neon, no gore, soft failure copy ("Tank Needs a Tune-Up"), no chat, ads, or purchases. |
| 1.2 | Player fantasy | ✅ Done | "Command a glowing mini-tank, out-drive enemy tanks, grab power-ups, and light up the grid." Reflected in the name, title screen, art, and sound. |
| 1.3 | Design pillars | ✅ Done | (1) Always readable, (2) Fair telegraphs, (3) Bouncy arcade feel, (4) Friendly for kids, (5) Instant play, zero downloads. Documented in [PLAN_2D.md](PLAN_2D.md). |
| 1.4 | Core loop | ✅ Done | Clear enemies → collect brick-dropped power-ups → chain kills for combo → earn up to 3 stars → unlock the next level. Loop supports both 2-minute sessions and full 12-level runs. |
| 1.5 | Session length | ✅ Done | Levels run ~20–60 s; a full run is roughly 10–15 minutes. Par times tuned 30–78 s. |
| 1.6 | Progression & mastery | ✅ Done | 12 levels across 4 themed worlds, 4 boss fights, 36 stars, best score + high score, level select with locked/unlocked states, "new best" feedback on the result screen. |
| 1.7 | Content scope | ✅ Done | 4 worlds, 12 authored maps, 3 regular enemy classes + bosses, 5 power-ups, 4 boss names with distinct health scaling and enrage. |
| 1.8 | Onboarding | ✅ Done | Title screen → Start Adventure; a single contextual level-1 hint ("Move with arrows or WASD · Hold SPACE to fire!" / touch wording) that disappears on first input; a full illustrated How to Play screen. |
| 1.9 | Monetization design | ➖ N/A | Intentionally none: no ads, no IAP, no account, no tracking. It is a self-contained kids arcade game. |
| 1.10 | Live-ops/event design | ⏭ Deferred | Not needed for a fixed 12-level offline release. Level data is isolated in `src/game/levels.ts` so seasonal levels can be added later. |
| 1.11 | Level authoring workflow | 🟡 Partial | Maps are hand-authored, readable 16×9 character grids in `src/game/levels.ts`, validated by unit tests (size, markers, row counts). No visual level editor yet. |
| 1.12 | Localization | ⏭ Deferred | English launch only. UI copy lives in markup and UI helpers; strings are not yet externalized into locale files. |

## 2. Gameplay and systems

| # | Point | Status | What was done / why |
| --- | --- | --- | --- |
| 2.1 | Movement and aiming | ✅ Done | 4-direction grid-friendly tank movement with axis-aligned aiming, wall sliding, and tank-to-tank separation. Player faces the last movement direction and fires that way. |
| 2.2 | Shooting | ✅ Done | Hold-to-fire with rate limit (`0.34 s`, Rapid Fire `0.15 s`), bullet-vs-bullet cancellation, swept 2-substep bullet collision to prevent tunneling. |
| 2.3 | Enemy variety and roles | ✅ Done | Scout (fast, 1 HP), Brute (slow, 3 HP with armor pips), Bomber (drops fizzing mines), Boss (multi-hit, triple spread, enrage below half health). |
| 2.4 | Enemy AI | ✅ Done | Grid BFS chase toward the player with small wobble, line-of-sight checks, deliberate aim-telegraph state before firing, bomber mine cadence, boss phase logic. |
| 2.5 | Fairness rules | ✅ Done | Every enemy shot has a dotted aim line for 0.3 s (boss 0.45 s) before firing; player starts each level with 2.0 s invulnerability; 1.8 s mercy invulnerability after a hit; shield and invulnerability block damage; loss clears bullets/mines immediately. |
| 2.6 | Health and failure state | ✅ Done | 3 starting hearts, max 5, Extra Heart only drops below max. 0 hearts → friendly "Tank Needs a Tune-Up" screen with Try Again / Level Select. |
| 2.7 | Power-ups | ✅ Done | Triple Shot (10 s), Rapid Fire (10 s), Shield (8 s), Mega Bomb (instant clear), Extra Heart (+1 up to 5). HUD chips show active timers. |
| 2.8 | Destructible arena | ✅ Done | Pink breakable bricks (can drop power-ups, cap 2 active drops, 36% roll, weighted, low-health pity bias) and indestructible steel blocks. Walls reset per level. |
| 2.9 | Combo and scoring | ✅ Done | Chain kills within 3.2 s; multiplier `1 + min(3, combo − 1) × 0.5` (up to ×2.5); per-kill points by enemy type; no-damage bonus +500; time bonus `floor((par − elapsed) × 10)`; score stored per level and as all-time high score. |
| 2.10 | 3-star rule | ✅ Done | 1 star clear, +1 no hearts lost, +1 within par time. Total 36 stars shown on menu and level select. Stars only ever increase on better runs (`recordResult`). |
| 2.11 | Level progression and unlocks | ✅ Done | Sequential unlocking; level select cards show world, name, boss badge, stars, or a lock. "Next" flows straight into the next level. |
| 2.12 | Boss encounters | ✅ Done | Every 3rd level; boss health scales `7 + world × 2`; triple-shot spread; enrages at half health (faster, wider pattern); dedicated boss HP bar with enrage styling. |
| 2.13 | Balance and difficulty curve | ✅ Done | Worlds ramp enemy counts/types, brick density, boss HP; Rapid Fire shortens cooldown; brick drop bias helps low-health players. Enemy stats and timings are centralized in `src/game/constants.ts`. |
| 2.14 | Determinism / testability | ✅ Done | `GameSim` accepts an injectable RNG so unit tests can verify timing and rules deterministically. |
| 2.15 | Save-compatible progression | ✅ Done | Versioned save schema v2 with validation and explicit migration from the legacy prototype's `tankSave` key (see §10). |
| 2.16 | Tutorial / practice mode | 🟡 Partial | Level 1 and the How to Play screen serve as onboarding; no separate sandbox/practice mode. |

## 3. Game feel ("juice")

| # | Point | Status | What was done / why |
| --- | --- | --- | --- |
| 3.1 | Input latency | ✅ Done | Simulation and render share one `requestAnimationFrame` loop; fire cooldown starts at 0 so the first press shoots immediately; keyboard and gamepad polled every frame; touch joystick updates on pointer events. |
| 3.2 | Movement feel | ✅ Done | Tuned player speed (188 px/s), instant direction response, smooth turret rotation interpolation, wall sliding via per-axis moves. |
| 3.3 | Muzzle and firing feedback | ✅ Done | Muzzle flash, recoil impulse on the tank, projectile glow, shoot sound, and a small camera kick. |
| 3.4 | Hit feedback | ✅ Done | White hit flash on damaged tanks, impact sparks, hitstop on kills/hits, score popups, brick shatter particles, bullet-clash sparks. |
| 3.5 | Camera feel | ✅ Done | Trauma-based decaying screen shake (clamped), subtle zoom/impact pulses, optional via Settings and disabled automatically for reduced motion. |
| 3.6 | Enemy telegraphing | ✅ Done | Dotted aim line grows before each enemy shot so attacks read clearly at a glance. |
| 3.7 | Particles and VFX | ✅ Done | Pooled particle system capped at ~420 particles; floating text; pickup sparkles; mine warning ring; shield bubble; spawn/countdown banners; win/lose overlay effects. |
| 3.8 | Death/win/lose cadence | ✅ Done | Short end delay (1.35 s win / 1.45 s lose) with slow-motion/confetti/explosion beats before the result card appears, so outcomes feel earned instead of abrupt. |
| 3.9 | Responsiveness settings | ✅ Done | `reduceMotion` plus `prefers-reduced-motion` reduce particles/shake; separate Screen Shake toggle; `body.reduce-motion` CSS removes UI animation/transition. |
| 3.10 | Audio/visual sync | 🟡 Partial | Events are emitted from the simulation and played in the same frame; final mix/haptics should still get a human listening pass on real phones (see §5). |
| 3.11 | Haptics | ⏭ Deferred | No `navigator.vibrate` on hits; optional mobile polish for a later release. |

## 4. Art direction and visual design

| # | Point | Status | What was done / why |
| --- | --- | --- | --- |
| 4.1 | Art direction | ✅ Done | "Toy-neon arcade": deep navy arenas, glowing pink bricks, bright cyan hero tank, warm yellow enemies, Orbitron display type + rounded Fredoka body type. |
| 4.2 | Palette and readability | ✅ Done | Player (cyan) vs enemies (yellow/amber) vs hazards (pink/amber) vs bricks (pink) are clearly separated; walls, tanks, bullets, and telegraphs each have distinct silhouettes. |
| 4.3 | Procedural art pipeline | ✅ Done | No external sprites: tanks, bricks, steel blocks, bullets, items, mines, glows, and backgrounds are drawn on Canvas 2D; backgrounds/tiles/glow sprites are cached offscreen. Keeps the bundle tiny and license-clean. |
| 4.4 | Tank orientation and polish | ✅ Done | Tank art points up at rotation 0 with tracks, hull gradient, headlights, bumper, markings per class, boss crown, and shield ring. Visual QA caught and fixed a 90° rotation offset in `renderer.ts`. |
| 4.5 | HUD visual hierarchy | ✅ Done | Glass HUD strip keeps the playfield clear: world/level left, hearts + power-up timers center, score/combo/mute/pause right. Boss introduces one compact centered HP bar. |
| 4.6 | Typography | ✅ Done | Self-hosted latin WOFF2 subsets: Fredoka (500/600/700) for friendly body/UI text, Orbitron (600/800/900) for arcade labels and banners. No runtime font CDN. |
| 4.7 | Icons and branding | ✅ Done | 18 inline SVG symbols in a sprite; generated favicon and PWA icons: 192, 512, and maskable 512 via `scripts/generate-icons.mjs`; consistent title treatment. |
| 4.8 | Responsive layout | ✅ Done | Desktop 16:9 frame; mobile portrait puts HUD + stage + touch deck in a centered column; mobile landscape fits stage + overlay controls inside 100dvh with safe-area padding; breakpoints at 760/520 px and short-height desktop. |
| 4.9 | Motion and transitions | ✅ Done | Countdown 3-2-1-GO with go-flash, screen fade/slide transitions, result card entrance, button press states, ambient menu gradient (all reduced-motion aware). |
| 4.10 | Visual QA | ✅ Done | 14 curated screenshots in [`docs/screenshots/`](screenshots/) reviewed across desktop and mobile; findings tracked in [TESTING.md](TESTING.md). |
| 4.11 | Key art / marketing art | ⏭ Deferred | Screenshots exist; no dedicated store capsule art/press kit until a store listing is planned. |

## 5. Audio

| # | Point | Status | What was done / why |
| --- | --- | --- | --- |
| 5.1 | Music | ✅ Done | Procedural 122 BPM 4-bar Am–F–C–G loop with bass, arpeggio, kick, and hats scheduled via Web Audio. Zero audio files to download. |
| 5.2 | Sound effects | ✅ Done | Full synthesized SFX suite: shoot, enemy aim, impacts, brick break, tank hit/destroy, player hurt, pickup, item spawn, bomb, mine drop/explode, bullet clash, combo, boss enrage, level win/loss, UI clicks. |
| 5.3 | Audio architecture | ✅ Done | Separate music/SFX gain buses, music ducking on big events, unlock-on-first-gesture for autoplay policies, `setSettings` live updates, `destroy` cleanup. |
| 5.4 | Audio controls | ✅ Done | Independent music/SFX toggles and volume sliders in Settings; HUD mute button toggles both; all persisted; music stops when tab is hidden/paused. |
| 5.5 | Mix and loudness | 🟡 Partial | Relative gains are tuned in code, but headless CI cannot judge loudness or harshness. A human listening pass on desktop + phone speakers is recommended before a wide public launch. |
| 5.6 | Licensing | ✅ Done | All sound is generated at runtime by our own code — no third-party samples or music licenses. |

## 6. UX, UI, and onboarding

| # | Point | Status | What was done / why |
| --- | --- | --- | --- |
| 6.1 | Screen flow | ✅ Done | Menu → Levels / How to Play / Settings; Play → Countdown → Playing → Pause / Result; Result → Next / Replay / Level Select; Settings can be opened from Menu or Pause with correct back destination. |
| 6.2 | First-playable screen | ✅ Done | Menu's single dominant CTA "Start Adventure" with the level name underneath; secondary actions are smaller. One tap to play. |
| 6.3 | Fast restart and retry | ✅ Done | Pause offers Resume/Restart/Settings/Quit; loss gives Try Again immediately; win offers Next Level. |
| 6.4 | Pause safety | ✅ Done | Auto-pauses on tab hide and window blur; Escape/P toggle pause and resume correctly (input manager ignores events already handled by the focused UI); simulation freezes while paused. |
| 6.5 | Settings and persistence | ✅ Done | Music/SFX toggles + volumes, screen shake, reduce motion, reset progress with double-confirm and 3.5 s auto-revert; everything persists in the versioned save. |
| 6.6 | Feedback and empty states | ✅ Done | Result cards for win and loss, "New best!" and bonus breakdown, reset-progress confirmation note, fatal boot fallback screen, locked level cards show a lock + "Locked". |
| 6.7 | Focus management and keyboard nav | ✅ Done | Menus are semantic buttons; Tab focus trap within the active screen; focus moves to the primary action when a screen opens; Escape follows the expected back path. |
| 6.8 | Touch ergonomics | ✅ Done | Large joystick (118–148 px) and FIRE button (88–108 px), pointer capture per touch pointer so moving and firing work simultaneously, fire pointers tracked as a set, safe-area insets, `touch-action` and text-selection suppression on controls. |
| 6.9 | Gamepad UX | 🟡 Partial | Stick/D-pad movement, A/RT fire, Start pause are implemented via the Gamepad API; optional menu navigation is not implemented and hardware testing is manual. |
| 6.10 | Error handling for users | ✅ Done | Unsupported browser / boot error shows a friendly fatal overlay with reload guidance; storage failures are caught so the game still runs without saving. |

## 7. Accessibility and inclusion

| # | Point | Status | What was done / why |
| --- | --- | --- | --- |
| 7.1 | Reduced motion | ✅ Done | In-game setting plus `prefers-reduced-motion` detection reduces particles, shake, and CSS animation; applied to both Canvas and DOM. |
| 7.2 | Screen shake control | ✅ Done | Independent toggle persisted in save. |
| 7.3 | Keyboard-only operation | ✅ Done | All menus work with Tab/Shift+Tab/Enter/Space/Escape; the game is playable without a mouse. |
| 7.4 | Touch targets | ✅ Done | Primary buttons ≥ 44 px; joystick/FIRE well above 80 px; pause/mute are 40 px+ with spacing. |
| 7.5 | Color and contrast | ✅ Done | High-contrast light text on deep navy glass; shape/silhouette cues back up color (armor pips, boss crown, shield ring, aim bullets, distinct icons). |
| 7.6 | Semantic markup and ARIA | ✅ Done | Regions labelled with `aria-labelledby`, live status hint (`role="status"`), boss HP `role="progressbar"` with value updates, icon buttons labelled, SVG sprite hidden from AT. |
| 7.7 | Audio/visual cue parity | ✅ Done | Aim telegraphs, hit flashes, damage blink, combo chip, and HUD text give information without relying on sound. |
| 7.8 | Screen-reader playable core loop | ⏭ Deferred | Canvas gameplay cannot be played by screen reader alone; would need a full non-visual mode. Out of scope for this release, disclosed in README. |
| 7.9 | Color-blind validation | 🟡 Partial | Palette uses luminance/shape redundancy, but no formal simulator pass (deuteranopia/protanopia) was run. |
| 7.10 | Touch deck accessibility | 🟡 Partial | The touch deck is `aria-hidden` for canvas-style direct manipulation; labelled FIRE/pause/mute buttons exist, but assistive-tech users rely on keyboard/menus. |

## 8. Engineering and architecture

| # | Point | Status | What was done / why |
| --- | --- | --- | --- |
| 8.1 | Language and strictness | ✅ Done | TypeScript strict mode with `noUnusedLocals`, `noUnusedParameters`, `verbatimModuleSyntax`, `isolatedModules`; typecheck runs before every build. |
| 8.2 | Simulation/render separation | ✅ Done | `GameSim` owns all rules and state and never touches DOM/Canvas; `Renderer2D` is a pure view adapter; `main.ts` orchestrates the loop; `ui.ts` owns DOM; `input.ts` maps devices to `{dir, fire}`; `audio.ts` reacts to events. |
| 8.3 | Typed events | ✅ Done | `SimEvent` union drives feedback/audio without callbacks inside the simulation. |
| 8.4 | Engine choice and rationale | ✅ Done | Vite + raw Canvas instead of Phaser: the existing game is raw canvas, the custom renderer needs only ~1,200 lines, and the shipped JS is 24.4 kB gzip. Rationale recorded in [PLAN_2D.md](PLAN_2D.md). |
| 8.5 | Build tooling | ✅ Done | Vite 8 with relative base (`./`), TypeScript 7, PWA plugin, npm scripts for dev/build/preview/typecheck/test/test:e2e/icons. |
| 8.6 | Debug and QA hooks | ✅ Done | `?debug=1` exposes `window.__TANK_DEBUG__` (`snapshot`, `startLevel`, `winLevel`, `hurtPlayer`, `skipCountdown`); off by default in normal visits. |
| 8.7 | Error boundary | ✅ Done | Boot wrapped in try/catch with a visible `#fatal` fallback; simulation loop is guarded by phase checks. |
| 8.8 | Code organization | ✅ Done | Small focused modules under `src/game/` and top-level app modules; constants centralized; tests mirror modules. |
| 8.9 | Lint / format automation | ⏭ Deferred | Strict TS + consistent style are enforced by typecheck and review; ESLint/Prettier were not added to keep the toolchain lean. |
| 8.10 | Dependency hygiene | 🟡 Partial | `package-lock.json` committed; `npm audit --omit=dev` reports 0 production vulnerabilities (dev-only moderate findings from build tooling were not force-upgraded); automated Dependabot not configured. |
| 8.11 | Documentation | ✅ Done | README, this checklist, 2D plan/decisions, 3D plan, testing report, release notes, changelog, credits. |

## 9. Save data and reliability

| # | Point | Status | What was done / why |
| --- | --- | --- | --- |
| 9.1 | Versioned schema | ✅ Done | `neonTankArena.save.v2` with explicit `version: 2` and typed `SaveData`. |
| 9.2 | Validation/sanitization | ✅ Done | `sanitizeSave`/`sanitizeSettings` clamp and type-check every field on load, so corrupted or hand-edited storage cannot crash the game. |
| 9.3 | Legacy migration | ✅ Done | Original `tankSave` `{level, best}` is migrated into stars/best scores/unlocked level once, with unit tests. |
| 9.4 | Persistence boundaries | ✅ Done | Saves on level completion, settings changes, tutorial dismissal, and reset; failures are caught gracefully. |
| 9.5 | Reset and recovery | ✅ Done | Two-step reset with 3.5 s revert, only clears progress (keeps settings), verified by unit and E2E tests. |
| 9.6 | Cloud sync / cross-device | ⏭ Deferred | Offline-first, no accounts. A sync backend is a separate product decision. |

## 10. QA and testing

| # | Point | Status | What was done / why |
| --- | --- | --- | --- |
| 10.1 | Unit tests | ✅ Done | 27 Vitest tests: levels (6), save/migration (7), simulation (14) covering arena construction, movement/lane assist, firing cooldowns, power-ups, brick drops, shield/invulnerability, enemy aim telegraphs, bomber mines, combo/star/scoring, loss conditions, bosses, directional input after level end, and enemy bullet caps. |
| 10.2 | End-to-end tests | ✅ Done | 16 Playwright definitions (8 applicable passes across desktop/mobile projects + 8 intentional platform skips): keyboard move/fire/pause/resume, win → next level → level select, loss → retry, boss HUD, how-to/level select/settings persistence/mute/reset, touch joystick + FIRE with pointer events, portrait/landscape layout fit assertions, offline PWA relaunch. |
| 10.3 | Visual QA | ✅ Done | Screenshot capture script (`scripts/capture-screenshots.mjs`) + manual review; fixed tank rotation offset, hint overlapping the player, and portrait vertical balance. |
| 10.4 | Browser matrix | 🟡 Partial | Fully automated and manually reviewed in Chrome (desktop + mobile emulation). Firefox, Safari/iOS Safari, and physical devices are untested in this environment. |
| 10.5 | Accessibility checks | 🟡 Partial | Keyboard-only E2E paths, ARIA, reduced-motion styles, and touch target sizes verified; no automated axe audit or screen reader session yet. |
| 10.6 | Performance/soak testing | 🟡 Partial | Caps and caching built in; no long-session memory soak or low-end Android profile yet. |
| 10.7 | CI regression | ✅ Done | GitHub Actions workflow runs typecheck, unit tests, build, and Playwright Chromium E2E on push/PR, uploading Playwright reports on failure. |
| 10.8 | Test documentation | ✅ Done | [TESTING.md](TESTING.md) lists strategy, commands, results, manual matrix, findings, and screenshot evidence. |

## 11. Performance

| # | Point | Status | What was done / why |
| --- | --- | --- | --- |
| 11.1 | Bundle budget | ✅ Done | 24.4 kB gzip JS, 7.3 kB gzip CSS, 5.1 kB gzip HTML, 6 latin fonts (~66 kB), 342 KiB precache total. No framework or engine runtime. |
| 11.2 | Render efficiency | ✅ Done | Cached offscreen backgrounds/tiles/glow sprites; DPR capped at 2; no per-frame allocations in hot draw paths where practical; shadows/blur replaced by cached glows; ResizeObserver-driven canvas sizing. |
| 11.3 | Particle budget | ✅ Done | Particle array capped (~420) with pooled reuse; reduced-motion lowers counts further. |
| 11.4 | Load performance | ✅ Done | Static single-page app; fonts self-hosted with `font-display: swap`; PWA precaches shell for repeat/offline loads. |
| 11.5 | Low-end device profiling | ⏭ Deferred | Needs physical devices and Chrome DevTools performance traces; not possible in this environment. |
| 11.6 | Network payload | ✅ Done | No runtime network requests beyond loading the static site; no analytics or font CDNs. |

## 12. Security, privacy, legal, and compliance

| # | Point | Status | What was done / why |
| --- | --- | --- | --- |
| 12.1 | Attack surface | ✅ Done | Static client-only app: no server, no auth, no cookies, no third-party scripts, no user-generated content, no external requests. |
| 12.2 | Security headers | ✅ Done | `netlify.toml` sets `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, restrictive `Permissions-Policy`, `Content-Security-Policy` (self-hosted scripts/styles/fonts/workers, no objects, frame ancestors self), and cache rules; `robots.txt` allows crawling. |
| 12.3 | Input from storage | ✅ Done | All localStorage data is sanitized before use (see §9). Debug hooks require `?debug=1` and expose no sensitive capability. |
| 12.4 | Privacy / kids compliance | ✅ Done | Zero data collection; nothing leaves the device. This is the simplest possible child-privacy posture (no COPPA/GDPR-K data processing). |
| 12.5 | Privacy policy page | ⏭ Deferred | No hosted privacy policy URL yet; required before app-store/PWA-store submission. The README documents the zero-data posture. |
| 12.6 | Third-party licenses | ✅ Done | Fonts are SIL OFL 1.1 via `@fontsource`; dev dependencies are MIT/Apache/BSD-family. [CREDITS.md](CREDITS.md) records them. Project code is UNLICENSED/proprietary. |
| 12.7 | Trademark/name clearance | ⏭ Deferred | "Tank Battle: Neon Arena" has not been trademark-searched; do this before commercial publishing. |
| 12.8 | Content safety | ✅ Done | No gore, no weapons realism, no external links, no chat, no ads, no purchases — age-appropriate for kids. |
| 12.9 | Supply chain | 🟡 Partial | Lockfile committed; CI uses `npm ci`; production audit clean; no SRI/provenance or Dependabot setup yet. |

## 13. Build, release, and distribution

| # | Point | Status | What was done / why |
| --- | --- | --- | --- |
| 13.1 | One-command build | ✅ Done | `npm run build` = `tsc --noEmit && vite build` → static `dist/`. |
| 13.2 | Versioning | ✅ Done | Semantic-ish versions: `1.0.0` prototype tag `v1.0.0-original`, `2.0.0` 2D release tag `v2.0.0`, 3D track on `feat/3d-remake`. `package.json` version matches release. |
| 13.3 | Changelog and release notes | ✅ Done | [CHANGELOG.md](../CHANGELOG.md) + [docs/releases/v2.0.0.md](releases/v2.0.0.md) describe features, fixes, verification, and limitations. |
| 13.4 | Branching strategy | ✅ Done | `main` holds the stable 2D release; `feat/3d-remake` is an isolated branch for the Three.js remake; original code preserved at tag `v1.0.0-original` and under `legacy/`. |
| 13.5 | PWA / installability | ✅ Done | Web app manifest, standalone display, theme colors, 192/512/maskable icons, apple-touch-icon, offline service worker verified by E2E. |
| 13.6 | Static hosting config | ✅ Done | `netlify.toml` ready; relative base makes `dist/` portable to any static host or sub-path. |
| 13.7 | CI pipeline | ✅ Done | `.github/workflows/ci.yml`: Node 22, `npm ci`, typecheck, unit tests, build, Playwright Chromium install, E2E, artifact upload on failure. |
| 13.8 | GitHub repository readiness | 🟡 Partial | `.gitignore`, CI, README, docs, tags in place; remote origin is not configured and nothing has been pushed (by design — no deployment was requested). |
| 13.9 | Native/store packaging | ⏭ Deferred | PWA covers install/offline on the web; Capacitor/TWA wrappers, store listings, and a hosted privacy policy are a later step. |
| 13.10 | Automated deployment | ⏭ Deferred | No live deploy or CD configured, per the agreed scope ("production-ready build, no live deployment unless asked"). |

## 14. Version control and engineering process

| # | Point | Status | What was done / why |
| --- | --- | --- | --- |
| 14.1 | Git history | ✅ Done | Initialized repo, baseline import commit + `v1.0.0-original` tag, then coherent commits for legacy move, game implementation, tests/CI, documentation, and release. |
| 14.2 | Branching for parallel track | ✅ Done | Feature branch `feat/3d-remake` created from the documented 3D plan commit; `main` remains the tested 2D release. |
| 14.3 | Tags and releases | ✅ Done | `v1.0.0-original` on baseline; `v2.0.0` on the verified 2D release; `v3.0.0-beta.1` on the 3D branch release commit. |
| 14.4 | Reviewability | ✅ Done | Changes split by concern; docs explain why, not just what; tests can be run locally with documented commands. |
| 14.5 | Generated artifacts hygiene | ✅ Done | `node_modules/`, `dist/`, `test-results/`, `coverage/`, `playwright-report/`, local files are ignored. Curated screenshots and lockfile are committed. |

## 15. Live operations and post-launch

| # | Point | Status | What was done / why |
| --- | --- | --- | --- |
| 15.1 | Analytics/telemetry | ⏭ Deferred | Deliberately none in an offline kids game. If added later, choose privacy-first, opt-in, aggregated events and disclose it. |
| 15.2 | Crash reporting | ⏭ Deferred | Fatal overlay guides the user to reload; remote crash reporting would add a network dependency and privacy review. |
| 15.3 | Feedback loop | ⏭ Deferred | No in-game feedback link (offline build). Add a hosted support page when a public URL exists. |
| 15.4 | Content update pipeline | 🟡 Partial | Levels, worlds, enemy stats, and par times are data-centralized and unit-tested; adding levels is a code change and a new tag. |
| 15.5 | Community/moderation | ➖ N/A | Single-player offline game with no social features. |
| 15.6 | Roadmap | ✅ Done | Documented in [PLAN_2D.md](PLAN_2D.md) and [PLAN_3D.md](PLAN_3D.md). |

---

## 16. 3D remake additions — outcomes (`feat/3d-remake`, `v3.0.0-beta.1`)

A modern 3D track adds concerns that the 2D game does not have. This section records what the branch implemented, what supersedes earlier 2D-specific rows, and what remains partial or deferred.

| # | Point | Status | What was done / why |
| --- | --- | --- | --- |
| 16.1 | Engine and stack | ✅ Done | **Three.js + TypeScript 7 strict + Vite 8** (no React). Matches the studio's Three.js track. Adds one runtime dependency (`three`, MIT) and dev types (`@types/three`). `npm audit --omit=dev`: 0 vulnerabilities. Supersedes §8.4 for this branch. |
| 16.2 | Rules/render separation | ✅ Done | `src/game/` simulation, levels, save, input, audio, and UI are reused unchanged; `Renderer3D` is a view adapter reading `GameSim` and consuming `SimEvent`s. 27 shared unit tests and 8 original E2E flows pass unmodified. 2D `renderer.ts` removed on this branch (kept on `main`). |
| 16.3 | Camera model | ✅ Done | Explicit fixed high-angle arcade camera (FOV 36.5°, pos `(0, 47.5, 15.5)`, target `(0, 0, -1)`), chosen with verified projection math so the full 48×27 arena fits 16:9 with readable perspective. Slow attract sway in menu, trauma shake gated by reduced-motion/shake settings. No zoom/free-look by design. |
| 16.4 | Lighting and materials | ✅ Done | Hemisphere + warm shadow-casting directional key (1536 PCFSoft desktop / 1024 PCF mobile), magenta rim light, world-accent point lights, pooled flash lights, PBR `MeshStandardMaterial`s + emissive neon trims, ACES tone mapping + sRGB output. |
| 16.5 | Post-processing | ✅ Done | Desktop-only `EffectComposer` + `RenderPass` + `UnrealBloomPass` (0.32/0.45/0.86) + `OutputPass`, tuned after screenshots caught overexposure. Mobile skips post-processing to protect frame time. Supersedes §4.3/4.4 Canvas-only descriptions. |
| 16.6 | 3D assets | ✅ Done (procedural) | All meshes/textures are procedural: tank/item/mine/telegraph factories with shared geometries, per-world canvas floor textures, radial glow and dashed beam textures, starfield, portal halo, canvas backdrop. No GLB/GLTF assets yet; module boundaries leave room for a loader later. No DCC-native formats. |
| 16.7 | Tank/model readability | ✅ Done | Class silhouettes and color roles: cyan player, amber Scout, green armored Brute with 3 pips, orange Bomber with 2 pips and rear pod, larger purple Boss (1.45×) with crown spikes + energy ring, enrage recolor, shield bubble, smooth Y rotation, recoil, hit flash, invulnerability pulse. |
| 16.8 | Depth readability | ✅ Done | Steep full-arena framing, persistent world grid, contact shadows, distinct brick/steel heights and silhouettes, glowing crate inlays, animated dashed 3D aim lanes with end markers + muzzle charge, glowing bolt/sprite bullets, pulsing mine rings, floating/rotating power cores. HUD stays low-chrome (same DOM HUD; boss bar and transient hint overlay the backdrop). |
| 16.9 | 3D game feel | ✅ Done | Pooled GPU particle shader (700 cap, floor bounce, reduced-motion cut), 10 shockwave rings, 3 flash point lights, world-projected DOM score/status texts, confetti, CSS flash/hurt vignettes, DOM countdown/GO banner, camera trauma shake, muzzle recoil. |
| 16.10 | WebGL resilience | ✅ Done | Friendly fatal fallback if WebGL cannot initialize; `webglcontextlost` prevents default, pauses rendering, and shows `.webgl-overlay`; `webglcontextrestored` hides it and forces a clean rebuild. Covered by an E2E test using the real `WEBGL_lose_context` extension (lose → overlay → restore → frames resume → input works). |
| 16.11 | Resize and orientation | ✅ Done | `ResizeObserver` on the stage updates pixel ratio, drawing buffer, camera aspect, composer size, and particle scale; existing portrait/landscape CSS layouts still verified in mobile E2E. |
| 16.12 | Quality tiers and mobile performance | ✅ Done (device profiling open) | `lowPower` from `pointer: coarse` or ≤2 logical cores: DPR cap 1.5 vs 2, shadow 1024 PCF vs 1536 PCFSoft, no bloom vs bloom. Measured level-1 scene: 158 calls / 3,578 tris mobile, 172 calls / 3,592 tris desktop (incl. passes). Shared geometry/materials, pooling, no per-frame allocations in hot paths. **Gap:** no physical-device GPU/battery profile; draw calls are the next optimization (merge/instance wall sub-meshes). Matches §11.5 partial status. |
| 16.13 | 3D diagnostics | ✅ Done | `?debug=1` adds `window.__TANK_DEBUG__.webgl()` → `{renderer:'three', calls, triangles, geometries, textures, dpr, contextLost, lowPower}`, with per-frame info reset so totals include post-processing passes. |
| 16.14 | 3D QA | ✅ Done | 27/27 unit tests; **10/10 applicable E2E passes** (20 definitions, 10 platform skips) across desktop 1366×768 and mobile 390×844 @2x. New tests: real context loss/restore + diagnostics + input; mobile lightweight profile + diagnostics + touch input. Visual QA: 17 screenshots across menus, action, boss, all four worlds, and mobile portrait/landscape; fixed camera framing, bloom overexposure, low-power misclassification, and diagnostics reset. |
| 16.15 | Build, size, and versioning | ✅ Done | Build: JS **171.13 kB gzip** (668.53 kB raw incl. Three.js + bloom addons), CSS 7.58 kB gzip, HTML 5.05 kB gzip, PWA precache 19 entries / 920.52 KiB. `package.json` = `3.0.0-beta.1`. Commits split by concern; release notes [releases/v3.0.0-beta.1.md](releases/v3.0.0-beta.1.md); tag `v3.0.0-beta.1`. CI config already triggers on `feat/**`. |
| 16.16 | WebGL browser matrix | 🟡 Partial | Automated only in Chrome (desktop + mobile emulation) using SwiftShader WebGL. Safari/iOS WebGL behavior and physical Android GPUs are untested. |
| 16.17 | Real-device performance / frame pacing | 🟡 Partial | Scene stats and tiering are measured; actual FPS, thermal throttling, and battery on phones/laptops are not. No adaptive resolution/auto-quality yet. |
| 16.18 | Advanced 3D features | ⏭ Deferred | No external GLB art, skeletal animation, physics engine (Rapier), particle collisions, dynamic shadows/IBL, or quality settings screen. Deliberate scope choice: the arcade simulation is grid-based and shared with 2D; physics/engine rewrite would break parity for little gain. |
| 16.19 | 2D fallback inside 3D build | ⏭ Deferred | On WebGL failure the user sees guidance; the 2D game is available on `main`. Bundling both renderers is possible later but doubles QA surface. |
| 16.20 | Shared open risks | 🟡 Partial | Same as 2D: human audio listening pass, physical-device matrix, axe/screen-reader audit, localization, trademark check, privacy policy page, and choosing a product license remain open before a public launch. |
