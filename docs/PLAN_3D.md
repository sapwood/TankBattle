# 3D Campaign Plan & Decisions (`feat/3d-remake`, `v4.0.0-beta.1`)

This document records the plan, the decisions that changed after playtest feedback, what was actually built, and what remains open. The earlier `v3.0.0-beta.1` top-down remake plan is superseded; its history is in git (`v3.0.0-beta.1` tag) and the changelog.

## 1. Goal and agreed direction

The v3 beta kept the 2D grid rules and viewed them from a fixed steep camera. Playtest feedback:

> "for 3d games, it's not real 3d game, it's just fake 3d, it is the same as 2d. 3d game should be totally different because of the perspective and structure."

Agreed direction:

- **Third-person chase 3D:** camera behind/above the tank like a real 3D action game.
- **New full-3D battlefields:** elevation, ramps, cover, bridges, and depth-based combat — not the 12 2D grid maps.
- **Dedicated 3D campaign:** its own maps, waves, objectives, bosses, and level design.
- **Physical tank driving:** the feedback also noted the 2D tank moved too fast and ignored physics; in 3D the tank accelerates, brakes, coasts, reverses only after stopping, pivots slowly when stationary, and climbs only via ramps.
- **Same family-friendly standards:** readable telegraphs, no gore/ads/accounts, offline PWA, desktop + mobile first-class.

For the 2D game, the same round of feedback was handled separately on `main` (`v2.1.0`): physical driving, multi-wave levels, tougher AI, and Endless Survival with a local best score.

## 2. Core structural decisions

| Decision | Choice | Why |
| --- | --- | --- |
| World units | Metres, arena 56×56 centred at origin, +Y up, yaw 0 faces −Z | Intuitive tuning for tank dimensions (~1.7 m wide), camera distances, shell speeds; Three.js camera/forward conventions align with `(-sin yaw, 0, -cos yaw)`. |
| Terrain model | Analytic `RaisedSurface` list with `height`, optional `base`, and inward n/s/e/w `ramps`; `terrainHeightAt` = max over surfaces | No mesh raycasts in gameplay: deterministic, fast, unit-testable in Node, and the renderer builds its heightfield meshes from the exact same functions so visuals and physics cannot drift. |
| Ramps | Ramp length spans inward from the deck edge (height = `base` at the edge → `height` at `rampLength` inside) | Makes deck footprints tight and guarantees ramp feet meet the surrounding lower terrain; also supports stacking a `base: 1.2` tier on an outer 1.2 m deck (Skyline Steps). |
| Slope gate | Block movement when rise > `0.06 + 1.05 × stepDist`; plus a hull-nose probe | Ramps (~0.36–0.45 gradient) pass comfortably; vertical cliffs of 1.2–1.8 m block. The nose probe stops the hull from visually clipping into cliffs (found in QA). |
| Hazards | Rect `HazardZone`s; `hazardBlocks(level,x,z)` is true only when inside a hazard and terrain height there `< 0.45` | One rule lets bridge decks sit over lava/chasms and be passable while the exposed hazard blocks tanks; drops into the hazard are also disallowed because the target can't stand there. |
| Obstacles | AABBs with `baseY/topY`; cover and pillars solid, crates destructible (2 HP) | Real 3D occlusion and shell blocking; crates add destructible cover and drops without a physics engine. |
| Shells | Full 3D velocity from muzzle toward the resolved aim point, sub-stepped; terrain height, obstacle AABB, and tank sphere collisions | Enables elevation-based combat (shoot over low cover from decks), ridges blocking shots, and consistent rules for player and AI. |
| Player aim | Independent turret; desktop cursor ray sampled against terrain (`pickGroundPoint`), auto-aim fallback with lead + 3D LOS | Matches third-person action-game expectations: you drive with W/S/A/D while the turret follows the cursor. Touch/gamepad stay playable via auto-aim. |
| AI | Local steering probes at 1.4/2.8/4.2 m checking bounds, hazards, obstacles, slopes, tanks; range bands per class | Grid BFS no longer applies; local probes handle ramps, cover, and hazards cheaply and deterministically. |
| Camera | Chase camera following hull yaw; camera yaw lags via spring; terrain floor clamp; FOV kick + shake settings-aware | Keeps tank and threats readable; avoids snapping when steering. |
| Waves | 2–3 waves per mission via portal spawn queue, intermission, wave bonus, supply drop, boss on final wave | Extends session length and gives each mission a cadence (clear → breather/pickup → next wave → boss). |
| Save | New `neonTankArena3d.save.v3`, version 3, 9 missions, 27 stars | 3D campaign progress is structurally different from 2D; keeps v2 2D saves untouched. |
| Reset/menus | Existing DOM UI/state machine reused, copy updated to "Mission"; new wave chip/banners | Fast, accessible, low-chrome HUD remains; no duplicated menu system. |

## 3. Module plan (as shipped)

```
src/game/types.ts        Tank (+y/turretYaw/aim/triple/rapid/shield/enraged/...), Shell, Item, Mine, SpawnOrder,
                         RaisedSurface, HazardZone, ObstacleDef, MissionDef, SimInput {throttle,steer,fire,manualAim?,aimX?,aimZ?}, SimEvent
src/game/constants.ts    Driving/turret/shell tuning, enemy stats (scout/heavy/bomber/boss), power-ups, wave timing
src/game/levels.ts       3 worlds, 9 missions, surfaceHeightAt, terrainHeightAt, hazardAt, hazardBlocks
src/game/simulation.ts   GameSim: driving, aim resolution, shells, AI, waves, bosses, mines, items, scoring, debug helpers
src/game/input.ts        RawInputState {throttle,steer,fire,manualAim,aimNdcX,aimNdcY}; keyboard, mouse, gamepad, joystick/FIRE
src/game/save.ts         v3 save + migration
src/game/audio.ts        Existing procedural audio + wave/waveClear cues
src/three/fx3d.ts        Additive point-sprite particle pool (900) + pooled ring meshes
src/three/renderer3d.ts  Chase camera, per-mission environment, tank/shell/item/mine/portal/telegraph/reticle sync,
                         event→FX, pickGroundPoint, banner, context loss, diagnostics
src/main.ts              State flow, input→SimInput with pickGroundPoint, events→audio/banners, hitstop, debug hooks
```

Rules preserved from the 2D architecture: simulation never touches Three.js; one `requestAnimationFrame` loop; typed `SimEvent`s; DOM owns HUD/menus; strict TypeScript.

## 4. Mission design intent

- **Ridge Runner (1):** teaches ramps and the high ground; a central ridge blocks ground shots and gives an elevated firing position.
- **Skybridge (2):** teaches hazard + bridge; the chasm splits the arena and the raised bridge is the only crossing.
- **Sentinel Prime (3):** first boss; side decks and a boss dais create layered heights.
- **Crucible (4):** two bridges at slightly different heights cross a lava pit, so pilots choose a lane; corner pillars provide cover from the boss arena centre.
- **Crossbeam (5):** wide chasm with two parallel bridges and crates on the decks (destructible cover on the bridge itself).
- **Magma Warden (6):** central dais above corner lava pools; boss fights around elevation and cover.
- **Skyline Steps (7):** stacked tiers (1.2 m outer, 2.4 m inner top) with ramps on all sides; pure elevation combat with scouts/heavies.
- **Causeway (8):** twin bridges plus a raised crosslink at bridge height with crates at the centre.
- **Nova Overlord (9):** finale; central dais plus four 1.6 m corner bastions with single-side ramps, waves that include brutes/bombers, and the hardest boss.

Enemy stats scale per world (HP, fire interval, shell speed, boss HP `22 + world×5`); wave rosters are deterministic arrays in `levels.ts` and validated by unit tests.

## 5. What was built, in order

1. **Data & simulation rewrite:** types, constants, 9 missions, analytic terrain, driving physics, 3D aiming/shells, AI probes, waves, bosses, mines, supply drops, scoring, debug helpers.
2. **Input rewrite:** throttle/steer + mouse NDC + click/Space firing + joystick/FIRE; gamepad mapping preserved.
3. **Save v3 + UI updates:** new key, wave HUD/chip/banners, mission copy.
4. **Renderer replacement:** deleted v3 `coords/environment/fx`; added `fx3d.ts` and rewrote `renderer3d.ts` as a self-contained chase renderer (environment builder from mission data, entity sync, events→FX, `pickGroundPoint`, DOM overlays, context loss, diagnostics).
5. **Main wiring:** raw input → `pickGroundPoint` → `SimInput`; new event audio mapping; wave banners; hitstop; extended debug hooks (`clearWave`, `skipIntermission`, `teleportPlayer`, `webgl`).
6. **HTML/CSS:** HUD wave chip, 3D menu/how-to/key hints/power list, 3D banner subtitle + floating text animation, crosshair cursor on desktop.
7. **Tests & QA:** 32 unit tests, rewritten Playwright suite, rebuild of screenshots and docs; fixes from visual QA.
8. **Release:** version `4.0.0-beta.1`, docs, tag.

## 6. QA findings fixed during implementation

1. **Spawn/obstacle overlaps** in Mission 8 (pillars) and Mission 4 (cover vs spawn; crate directly in front of the player blocking the bridge lane) — caught by unit tests and screenshot review; spawn coordinates and crate positions moved.
2. **Ramp geometry convention** clarified (ramps inward from deck edge); tests updated to check ramp feet/top heights and bridge crossing timing.
3. **Steep-cliff clipping** — hull centre could stop at the cliff plane while half the tank visually entered the ridge; added a forward hull probe to `canTankStand`.
4. **Auto-aim test geography** — initial test placed the player behind the ridge, so 3D LOS correctly refused a lock; the test now positions the player with genuine line-of-sight (and the test itself demonstrates terrain blocking).
5. **Banner overlapped early frames** — wave banners shortened to 1.45 s; screenshot capture waits for them to clear.
6. **Shadow warning** — `THREE.PCFSoftShadowMap` is removed in Three 0.188; switched to `PCFShadowMap`.
7. **2D wording left in UI** — menu/level select/result/pause copy replaced with Mission terminology and 3D tips.
8. **Camera felt distant** — chase distance/height reduced (8.6/3.75 → 7.7/3.3 m; snap 8.1/3.65) after comparing screenshots.

## 7. Deliberately not done (and future ideas)

- No physics engine (Rapier): analytic terrain + AABB/sphere collision is deterministic, fast, and fully unit-tested; rigid-body physics would add dependency weight and non-determinism.
- No bloom composer: direct rendering keeps desktop/mobile identical and avoids the v3 overexposure problems; bloom/SSAO with a quality toggle is a future option.
- No GLB models, skeletal animation, minimap/lock-on, co-op, or controller menu navigation yet.
- No online services (accounts, cloud saves, leaderboards), localization, or non-visual accessibility mode.
- 2D-track ideas not yet implemented: daily challenge seed, cosmetic tank skins, module/loadout upgrades, additional enemy archetypes, practice range.

## 8. Verification summary (`v4.0.0-beta.1`)

- Typecheck pass; **32/32** unit tests; **10/10** applicable E2E passes (20 runs, 10 platform skips); production build pass; `npm audit --omit=dev` 0 vulnerabilities.
- E2E includes real WebGL context loss/restore, offline PWA relaunch, touch joystick/FIRE with low-power profile, and physical driving/mouse-aiming checks.
- 22 screenshots captured from the production build and reviewed; details in [TESTING.md](TESTING.md); release notes in [releases/v4.0.0-beta.1.md](releases/v4.0.0-beta.1.md).
- Open risks: real-device GPU/battery profiling, Safari/Firefox/Android/iOS hardware, audio loudness pass, screen-reader playability, and the 2D/3D shared roadmap above.