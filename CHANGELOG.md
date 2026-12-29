# Changelog

All notable changes to Tank Battle: Neon Arena are documented here. Versions follow semantic versioning where practical; the original prototype is preserved as `v1.0.0-original`.

## [4.0.0-beta.1] — 2026-12-29

The true third-person 3D campaign on `feat/3d-remake`. Playtest feedback on `v3.0.0-beta.1` was that the fixed top-down view felt like a 2D game with 3D models; this release replaces the presentation *and* the underlying gameplay structure for 3D while keeping it a render-free, unit-tested simulation. The 2D track on `main` is now `v2.1.0` (physical driving, multi-wave levels, Endless Survival).

### Added

- **Third-person chase camera** (`renderer3d.ts`): yaw-following spring camera behind/above the tank, terrain floor clamp, speed widening, damped look-ahead, firing FOV kick, trauma shake, menu orbit camera; closer framing tuned from screenshot review.
- **Physical tank handling:** throttle/brake/coast/reverse model (`PLAYER_ACCEL`, `PLAYER_BRAKE`, `PLAYER_COAST`, `PLAYER_MAX_SPEED`, `PLAYER_REVERSE_SPEED`), speed-scaled pivot and steering, reverse only after stopping, slope-gated climbing, hazard blocking, and a hull-nose probe that stops tanks against cliffs.
- **Independent turret & 3D aiming:** mouse cursor ray-marched on the terrain heightfield via `Renderer3D.pickGroundPoint`; turret slews independently of the hull; click / `Space` fires at the reticle. Auto-aim with lead + real 3D line-of-sight when no cursor is active (touch/gamepad/idle desktop).
- **Dedicated 3D campaign:** 3 worlds (Cyan Outpost, Magenta Foundry, Nova Citadel), 9 missions (`Ridge Runner`, `Skybridge`, `Sentinel Prime`, `Crucible`, `Crossbeam`, `Magma Warden`, `Skyline Steps`, `Causeway`, `Nova Overlord`), 3 bosses, 27 stars.
- **Analytic 3D terrain:** `RaisedSurface` height function with supporting `base` tiers and internal n/s/e/w ramps, bridges over blocked hazards (`hazardBlocks`), low cover, tall pillars, destructible crates, and hull pitch/roll from terrain samples.
- **3D shells, enemies, and waves:** full 3D shell velocities with terrain/obstacle/tank collisions and 3D LOS checks; enemy heading probes for hazards/obstacles/slopes; bomber mines with fuse + blast radius; boss shell fans, radial barrages, and enrage; 2–3 waves per mission with portal spawns, intermissions, wave-clear bonuses, and supply pickups; 3D telegraph beams + impact rings; aim reticle and guide line.
- **New HUD/flow details:** wave chip (`WAVE x/y`), wave/boss/wave-clear banners, `WAVE CLEAR +bonus` score popups, mission-centric copy and result cards ("Mission Complete", "Next: Mission 2"), "3D Ace" perfect-run message.
- **New modules:** `src/three/fx3d.ts` (particle/ring pools), `src/three/renderer3d.ts` rewritten as the chase renderer/environment builder; `src/game/{types,constants,levels,simulation,input,save}.ts` rewritten for 3D.
- **Save v3:** dedicated `neonTankArena3d.save.v3` (version 3, 9 missions, 27 stars) with sanitization and legacy `tankSave` migration.
- **Tests:** 32 Vitest unit tests (6 levels/terrain, 7 save, 19 3D simulation) and a rewritten Playwright suite (10 definitions × 2 projects = 20 runs, 10 pass + 10 platform skips) covering physical driving, mouse aim/fire, waves/boss, win/loss, offline PWA, WebGL context loss/restore, and touch joystick/FIRE with low-power diagnostics.
- **Docs/screenshots:** rewritten README, 3D plan, testing report, checklist §16, v4 release notes, and 22 production screenshots including bridge, crucible, skyline, and boss-fire frames.

### Changed

- Camera moved from the v3 fixed top-down framing to a close chase camera; arena simulation moved from the shared 2D grid to a 3D metres-based arena (56×56, +Y up, analytic height).
- Boss names/rosters and world names are now 3D-specific; 3D missions use their own waves and `totalEnemies`/`waveBonus` result fields.
- Tiered platform ramps are modelled inward from the deck edge so ramp feet meet the lower surface; unit tests and level data were adjusted accordingly after this convention was clarified.
- Hazard shader planes, heightfield-derived deck meshes, pitch/roll tank orientation, and pooled additive FX replace the v3 top-down arena, sprites, and bloom composer.
- `package.json` version `4.0.0-beta.1`.

### Removed

- `src/three/{coords,environment,fx}.ts` from the v3 top-down renderer; replaced by `fx3d.ts` + the self-contained chase renderer.
- Bloom post-processing/composer and 2D-grid levels on this branch (`v3.0.0-beta.1` tag preserves the old beta; `main` preserves the 2D game).

### Fixed

- Hull nose previously clipped into steep cliffs because only the tank centre was tested; now a forward probe stops the hull at the cliff face.
- Mission 8 spawns and Mission 4 crates collided with pillars/blocked the bridge lane; spawn data and cover layout corrected and covered by level tests.
- Shadow filter warning (`PCFSoftShadowMap` removed in Three 0.188) replaced with `PCFShadowMap`.
- Menu, mission select, pause, and result copy no longer refer to "Levels"/"Start Adventure".

### Known limitations

- Third-person camera only (no free-look/first-person); no minimap yet. No physical-device GPU/battery profiling; Chrome-only automation. Audio listening pass, localization, and non-visual accessibility mode remain open. See README roadmap.

## [3.0.0-beta.1] — 2026-12-29

Historical beta on `feat/3d-remake`: the 2D grid game rendered from a fixed high-angle Three.js camera. Superseded by `v4.0.0-beta.1`; preserved in git history and docs/releases.

First beta of the full 3D remake on `feat/3d-remake`: the same game, levels, rules, save, audio, and UI, presented as a Three.js stylized sci-fi arena. `main` remains the 2D release (`v2.0.0`).

### Added

- **Three.js 3D renderer** (`src/three/renderer3d.ts`, `environment.ts`, `fx.ts`, `coords.ts`) with a fixed high-angle arcade camera (FOV 36.5°) framing the full 16:9 arena, slow menu attract sway, and trauma-based camera shake.
- **Procedural 3D models:** chunky low-poly tank factories per class (player, Scout, Brute with armor pips, Bomber with mine pod, Boss with crown spikes + energy ring and enrage recolor), glowing brick crates with inlay, armored steel blocks with X braces, floating power-up cores with distinct shapes, pulsing 3D mines, pooled energy-bolt bullets with halos, and animated dashed 3D aim telegraph lanes with end markers and muzzle charge.
- **Lighting and post-processing:** hemisphere + shadow-casting directional key light + magenta rim + world-accent point lights, PBR materials with emissive trims, ACES tone mapping, per-world generated floor textures, starfield, portal halo; desktop-only `EffectComposer` + `UnrealBloomPass` (0.32/0.45/0.86) + `OutputPass`.
- **3D effects:** custom-shader pooled particle field (700 cap, floor bounce), pooled shockwave rings, pooled flash point lights, world-projected DOM floating score/status text, confetti, screen flash/hurt vignettes, DOM countdown/GO banner, recoil, hit flash, invulnerability pulse, shield bubble.
- **Quality tiers:** desktop (DPR cap 2, 1536 PCFSoft shadows, bloom) vs mobile/low-power (DPR cap 1.5, 1024 PCF shadows, no post-processing) chosen by pointer type and logical core count.
- **WebGL resilience:** fatal fallback message when WebGL cannot start; context-lost overlay + paused rendering; automatic scene rebuild on context restore (verified with real `WEBGL_lose_context` in E2E).
- **Debug diagnostics:** `?debug=1` adds `__TANK_DEBUG__.webgl()` → renderer, draw calls, triangles, geometries, textures, DPR, context-lost, low-power.
- **Tests:** two new Playwright specs (desktop 3D render/context-loss/recovery/input; mobile 3D lightweight profile + touch input) → 20 E2E definitions, 10 applicable passes + 10 platform skips; all 27 shared unit tests unchanged and passing.
- **Docs:** 3D README, updated 3D plan/outcomes, checklist §16, testing report, credits (Three.js MIT), release notes, plus 3 world-tour screenshots (17 total).

### Changed

- `main.ts` now wires `Renderer3D`; fatal boot message mentions WebGL.
- Desktop gets bloom; mobile keeps direct rendering for frame-time safety.
- Bullets, crates, floor, and tanks re-tuned after visual QA (bullets larger, floor matte, hulls darker/more saturated, brick inlay glow, boss scale 1.45×).
- Package version `3.0.0-beta.1`; runtime dependency `three` added (MIT); `vite.config.ts` chunk warning limit raised for the Three.js chunk.

### Removed

- `src/game/renderer.ts` (2D Canvas renderer) on this branch only; it remains on `main` and in history.

### Known limitations

- WebGL2 required; no in-app switch to 2D. Bloom is desktop-only. No free camera/zoom. Procedural low-poly art only (no GLB/skeletal animation). Real-device GPU/battery profiling, physical iOS/Android and Safari/Firefox testing, audio listening pass, and draw-call instancing remain open.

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