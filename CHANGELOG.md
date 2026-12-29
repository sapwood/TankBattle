# Changelog

All notable changes to Tank Battle: Neon Arena are documented here. Versions follow semantic versioning where practical; the original prototype is preserved as `v1.0.0-original`.

## [2.2.0] — 2026-12-29

A feel and retention update for the 2D game, driven by playtest feedback that physical inertia/turn-delay handling felt sluggish rather than smooth. The goal: the instant, soft, juicy satisfaction of a great one-button WeChat game, with reasons to come back tomorrow.

### Added

- **Daily Challenge:** every local calendar day derives a stable seed (FNV-1a + mulberry32) that drives a deterministic endless-style arena for all players — same arena rotation, spawn order, and enemy roster. Replays keep your streak and only raise today's best; consecutive days increment the streak; missing a day resets it to 1. Save schema gains `dailyDate`, `dailyBest`, `dailyStreak` (sanitized, cleared by Reset Progress). New menu card with live today's-best/streak helper text, dedicated Daily result card (never marked lost, hides stars, shows streak), and retry that replays the same day's arena.
- **Pickup magnet:** power-ups within 96 px drift gently toward the tank at 175 px/s before the 40 px collect radius, with bobbing item sprites and additive sparkle trails while pulled.
- **Extra juice:** squash-and-stretch hulls while rolling, firing recoil pop, hit pop on struck tanks, muzzle glow while the cannon is hot, floating `COMBO ×N` text, HUD score and combo scale pops, gold Daily Challenge card styling, and Daily result accent styling.
- **QA/debug hooks:** `startDaily()`, plus `dailyBest`, `dailyStreak`, `dailyDate`, `dailyKey`, and `magnet` fields in `snapshot()`.

### Changed

- **Smooth arcade driving replaces physical handling:** top speed 172 px/s (was 140), acceleration 1500 px/s², brake 1900 px/s², coast 980 px/s², zero turn delay. Direction changes take effect on the same frame with a soft speed carry (72% on 90° turns, 62% of that on 180° reversals); corridor lane alignment is preserved (0.985 aligned speed factor). Enemies keep a slightly heavier version so telegraphs remain readable. Fire cooldown is 0.30 s (Rapid Fire 0.14 s).
- How to Play copy, README, checklist, 2D plan, testing report, and screenshots updated for the smooth feel and Daily Challenge.
- Package version bumped to 2.2.0; unit suite expanded to 44 tests, Playwright suite to 10 definitions × 2 projects (10 applicable passes, 10 platform skips), screenshots to 18.

### Fixed

- Daily Challenge wave banners now read "Daily Challenge · Wave N" instead of "Endless Survival · Wave N".
- Save sanitization repairs a missing daily streak to at least 1 when a valid daily date exists.

## [2.1.0] — 2026-12-29

A play-feel and longevity update for the 2D game, driven by playtest feedback that levels were over in seconds and the tank felt weightless.

### Added

- **Physical tank driving:** lower top speed (140 px/s, down from 188), real acceleration, braking, coasting inertia, a short turn delay, cornering speed scrub on 90° turns, and a full stop before 180° reversals. Enemies use the same inertia model with class-specific turn delays.
- **Multi-wave levels:** every arena now fights out 3 waves (4 on boss levels, with the boss arriving only on the final wave). Enemies teleport in through telegraphed spawn portals with staggered timing.
- **Wave rhythm:** wave-clear bonuses (100 × wave), a 2.3 s breather between waves that sweeps enemy bullets and mines, and a guaranteed supply drop after every cleared wave.
- **Endless Survival mode:** an endless wave ladder with escalating enemy stats, arena rotation every 4 waves, bosses every 5th wave, local best-score persistence, and a dedicated result screen.
- **Tougher AI and scaling:** late-world armored Brutes (4 HP on world 2+), world-3 Bombers with 3 HP, wave-scaled enemy speed/fire rate/bullet speed, farther-reaching boss waves with world-specific escorts, and a 20 px aim tolerance.
- **HUD and feedback:** persistent wave chip in the HUD, animated wave/boss/wave-clear banners, spawn portal telegraphs with countdown rings, exhaust smoke while tanks are moving, and new wave/wave-clear audio cues.
- **Help and menu updates:** Endless Survival menu card with best run, updated How to Play text for weighty driving, waves, portals, and supply drops.
- **Tests and docs:** 37 Vitest unit tests, 9 Playwright E2E definitions across desktop + mobile projects (9 applicable passes, 9 platform skips), refreshed 16-image screenshot set, updated README, testing report, plan, checklist, and release notes.

### Changed

- Par times rebalanced for multi-wave fights (70–140 s). Time bonus is now 5 points per second under par; no-damage bonus stays 500.
- Level result screen reports wave bonuses; save schema adds `endlessBest` (default 0, sanitized, cleared by Reset Progress).
- Total campaign enemy count rises (e.g. Level 1: 8 enemies across 3 waves; final level: 17 enemies across 4 waves).
- README, professional checklist, 2D plan, testing report and screenshots updated for v2.1.0.

### Fixed

- QA hooks in `?debug=1` now include `startEndless`, `clearWave`, `skipIntermission`, plus mode/wave/velocity fields in `snapshot()`.

## [2.0.0] — 2026-12-29

The first production-ready 2D release: a complete rebuild of the prototype on Vite, strict TypeScript, Canvas 2D, and a PWA shell, with desktop and mobile as first-class platforms.

### Added

- **Game structure:** 12 hand-authored levels across 4 themed worlds (Cyan Courtyard, Magenta Mile, Emerald Circuit, Nova Core) with par times and 4 named bosses (Captain Glitch, Neon Sphinx, Emerald Engine, Nova Overlord).
- **Enemies:** Scout, Brute (3 HP with armor pips), Bomber (drops mines), and Boss (triple-shot spread and enraged phase below half health), driven by grid BFS chase AI and line-of-sight checks.
- **Fairness systems:** visible aim telegraph before enemy shots, player level-start invulnerability, post-hit mercy invulnerability, shield blocking, and clean loss cleanup.
- **Power-ups:** Triple Shot, Rapid Fire, Shield, Mega Bomb, and Extra Heart, with HUD timer chips, brick drop chances, active-drop cap, and low-health bias.
- **Scoring and mastery:** kill combo multiplier up to ×2.5, no-damage bonus, time bonus, per-level best scores, high score, 3-star rule, 36 total stars.
- **Game feel:** muzzle flashes, recoil, hit flashes, hitstop, trauma-based screen shake, pooled particles, floating score text, bullet-clash sparks, boss bar, countdown banners, win/lose result cards.
- **Audio:** fully procedural Web Audio music loop (122 BPM, 4 bars) and a synthesized SFX suite with separate music/SFX buses, ducking, and independent volume controls.
- **UX:** menu, level select with locks and boss badges, how-to-play screen, settings (music/SFX toggles and volumes, screen shake, reduce motion), pause menu, win/loss results, first-level tutorial hint, auto-pause on blur/tab hide, reset-progress double confirm.
- **Controls:** keyboard (Arrows/WASD, Space/J, Esc/P), gamepad (stick/D-pad, A/RT, Start), and touch joystick + FIRE with multi-pointer support; portrait layout with controls below the stage and landscape overlay controls.
- **Accessibility:** semantic DOM menus, focus trapping, keyboard-only navigation, ARIA labels/live regions/progressbar, reduced-motion mode honoring OS preference, screen-shake toggle, large touch targets.
- **Save system:** versioned `neonTankArena.save.v2` with field sanitization, legacy `tankSave` migration, and safe storage failure handling.
- **PWA and delivery:** web manifest, generated 192/512/maskable icons, offline service worker with auto-update, relative-base static build, Netlify config with security headers and CSP, GitHub Actions CI (typecheck, unit, build, Playwright, failure artifacts).
- **Tests and QA:** 27 Vitest unit tests; 16 Playwright E2E definitions (8 applicable passes across desktop and mobile projects, including offline PWA relaunch); screenshot capture script and 14 reviewed QA screenshots.
- **Documentation:** README, professional checklist, 2D and 3D plans, testing report, release notes, credits, this changelog.

### Changed

- Moved the original single-file prototype to `legacy/tank-battle.html`; preserved at tag `v1.0.0-original`.
- Replaced the monolithic script with separated simulation, renderer, UI, input, audio, and save modules.
- Replaced all-subsets font imports with self-hosted latin WOFF2 subsets (Fredoka, Orbitron), reducing CSS from ~57 KB to ~29 KB and removing unused language font files.
- Rebuilt UI full-screen: everything from menus to results is now responsive with dedicated mobile portrait/landscape layouts.
- Player can fire immediately on press (initial cooldown starts at 0).

### Fixed

- **Tank orientation:** tank art was rotated 90° from its movement direction; fixed in the renderer's rotation target and verified by re-capturing screenshots.
- **Pause key conflict:** pressing Esc on the pause screen could resume and immediately re-pause; UI-handled key events are now ignored by gameplay input, and P now also resumes from pause.
- **Tutorial hint overlap:** desktop hint covered the player tank at spawn; moved to the top of the arena.
- **Portrait layout balance:** playfield and touch deck are now vertically centered on tall phones.
- **End-of-level cleanup:** bullets and mines are cleared on level finish and guarded by phase checks so no post-loss events leak.

### Removed

- Root-level `tank-battle.html` (moved to `legacy/`).

## [1.0.0-original] — 2026-12-29

- Imported the original single-file `tank-battle.html` prototype unchanged and tagged it `v1.0.0-original` as the baseline.