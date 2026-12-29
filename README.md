# Tank Battle: Neon Arena 3D

> **Branch:** `feat/3d-remake` · **Version:** `v4.0.0-beta.1` · **2D release:** `main` @ `v2.1.0`

A kid-friendly **third-person chase-camera 3D tank campaign** that runs in any modern WebGL browser, installs as an offline PWA, and plays with keyboard + mouse, gamepad, or touch. The camera rides behind and above your tank while the turret aims independently — climb ramps, hold the high ground, cross bridges over hazards, and use solid cover in 9 hand-built 3D missions across 3 worlds.

![Mission 1 gameplay](docs/screenshots/desktop-gameplay.png)

## What changed after the v3.0.0 top-down beta

The v3 beta rendered the 2D grid from a fixed high-angle camera, so it felt like a 2D game with 3D models. **v4 is a different game structure, not a re-skin:**

- **Third-person chase camera** — a smooth spring camera follows behind the hull (yaw-follow, terrain floor clamp, speed-based widening, fire FOV kick, trauma shake gated by settings). The menu uses a slow orbit of the arena.
- **Real tank handling** — `W/S` throttle/brake/reverse, `A/D` steer; acceleration, braking, coasting, reverse-only-after-stopping, pivot speed that scales with track speed, and a hull-nose probe so the tank stops against cliffs instead of clipping into them.
- **Independent turret + 3D aiming** — on desktop the mouse cursor is ray-marched onto the terrain heightfield (`pickGroundPoint`), the turret slews independently of the hull, and click / `Space` fires at the reticle. No cursor (touch, gamepad, idle desktop) falls back to auto-aim with lead and real 3D line-of-sight. Touch `FIRE` auto-aims while the left pad drives.
- **Dedicated 3D campaign** — 9 new missions (not the 12 2D grid maps) across 3 worlds with their own geometry, wave rosters, cover layouts, hazards, and 3 bosses.
- **True elevation and structure** — analytic terrain made of raised surfaces (`RaisedSurface`), internal ramps with slope-gated climbing, multi-tier platforms, bridges over blocked hazards (lava, energy chasms), low cover and tall pillars, and destructible crates. Tanks tilt with the terrain (pitch/roll from height samples).
- **3D combat** — shells are full 3D projectiles with terrain, obstacle, and sphere collisions; line-of-sight checks use terrain height, so ridges and cover actually block shots and elevated decks let you fire over low walls. Enemy targeting beams show the 3D line to the impact point.
- **Waves and supply drops** — every mission runs 2–3 waves with portal spawns, intermissions, a wave-clear bonus, and a glowing supply pickup; boss missions add a final boss wave with escorts.
- **WebGL, PWA, mobile** — context-loss overlay and automatic rebuild, low-power quality profile, offline service worker, and portrait/landscape touch layouts, all verified by automated tests.

The 2D release on `main` (`v2.1.0`) received its own longevity pass: physical tank driving, multi-wave levels, tougher AI, and an Endless Survival mode with a local best score. Both tracks are documented separately.

![Boss wave firefight](docs/screenshots/desktop-boss-fire.png)

## The 9-mission campaign

| # | Mission | World | Structure | Boss |
| --- | --- | --- | --- | --- |
| 1 | Ridge Runner | Cyan Outpost | Central ridge with north/south ramps, cover, pillars, crates | — |
| 2 | Skybridge | Cyan Outpost | Energy chasm crossed by a raised ramp bridge | — |
| 3 | Sentinel Prime | Cyan Outpost | Side decks, boss dais, crates | **Sentinel Prime** |
| 4 | Crucible | Magenta Foundry | Lava pit with two crossing bridges at different heights, corner pillars | — |
| 5 | Crossbeam | Magenta Foundry | Wide chasm with two parallel bridges and deck crates | — |
| 6 | Magma Warden | Magenta Foundry | Central dais above lava pools, corner hazards | **Magma Warden** |
| 7 | Skyline Steps | Nova Citadel | Two stacked tiers (outer deck + inner top) with ramps on all sides | — |
| 8 | Causeway | Nova Citadel | Twin bridges plus a raised crosslink over the chasm | — |
| 9 | Nova Overlord | Nova Citadel | Central dais plus four corner bastions with single-side ramps | **Nova Overlord** |

Collect up to 3 stars per mission (**27 total**): clear every wave (1), take no damage (+1), beat the par time (+1). Waves: 3 regular waves on most missions, 2 on the opener plus a final boss wave on boss missions.

## Controls

| Action | Keyboard / Mouse | Gamepad | Touch |
| --- | --- | --- | --- |
| Drive | `W` / `S` throttle, brake, reverse | Left stick / D-pad | Left joystick |
| Steer | `A` / `D` | Left stick / D-pad | Left joystick |
| Aim | Move the mouse (cursor ray on terrain) | Auto-aim | Auto-aim |
| Fire (hold) | Left click or `Space` / `J` | `A` / `RT` | Hold `FIRE` |
| Pause / resume | `Esc` or `P` | `Start` | Pause / Resume buttons |
| Menus | `Tab` / `Shift+Tab`, `Enter`/`Space`, `Esc` | — | Tap |

## Play it

Requires Node.js 22.12+ (tested on Node 24), and a WebGL-capable browser with hardware acceleration.

```bash
npm install
npm run dev        # local dev server at http://localhost:5173
npm run build      # strict typecheck + static site in dist/
npm run preview    # serve dist/ at http://127.0.0.1:4173
```

`dist/` is a static site (relative base, Netlify config included) and works from any static host or sub-folder. If WebGL cannot initialize, the game shows a clear fallback message instead of a blank canvas.

## How the 3D game works

- **Simulation is still render-free.** `src/game/` owns rules, 3D terrain queries, shells, AI, waves, saves, input mapping, and audio; `src/three/` only reads `GameSim` and consumes typed `SimEvent`s for effects. No gameplay state lives in Three.js objects.
- **Terrain:** `src/game/levels.ts` exports `surfaceHeightAt`, `terrainHeightAt`, `hazardAt`, and `hazardBlocks`. Raised surfaces are rectangles with a height, optional supporting `base` (for stacked tiers), and ramps on n/s/e/w sides; ramp length spans inward from that side so the ramp foot meets the lower ground. `terrainHeightAt` is the max over all surfaces.
- **Movement:** `canTankStand` rejects steps whose rise exceeds `0.06 + 1.05 × step` (ramps pass, cliffs do not), blocks hazard cells with `terrain < 0.45` when `hazardBlocks` is true (bridge decks pass), checks obstacles/tanks, and probes the hull nose. Drops are allowed (within limits), ascending steep faces is not.
- **Shells:** full 3D velocity with sub-stepping, terrain-height hit tests, obstacle AABBs (`baseY..topY`), and sphere tests against tanks; shells pass over low ground/chasms. Enemy fire and player fire share the same path.
- **Enemies:** Scout (fast, light), Brute (slow, armored), Bomber (drops fused mines), Boss (shell fans, radial barrages, enrage below half health). AI probes headings for bounds, hazards, obstacles, slopes, and tanks; prefers approach/orbit/retreat ranges; aims with lead and line-of-sight, telegraphs with a targeting beam, then fires. Enemy stats scale per world and wave.
- **Scoring:** combo window 4.2 s, multiplier up to ×2.5, per-kill points, wave-clear bonus `100 × wave`, no-damage bonus 500, time bonus `5 × (par − elapsed)` at 3D scale. Stars are only ever increased by `recordResult`.
- **Supply drops:** clearing a wave drops a glowing pickup (Triple Shot 12 s, Rapid Fire 12 s, Shield 9 s, Repair Kit +1 heart up to 4) during the intermission; crates also have a small drop chance.
- **Save:** dedicated `neonTankArena3d.save.v3` in `localStorage` (version 3, 9 missions, 27 stars), sanitized on load, with migration from the original prototype `tankSave`.

## Tech stack and architecture

- **Three.js (WebGL2) + TypeScript 7 strict + Vite 8**, no React and no physics engine: terrain and collision are deterministic analytic functions in `src/game/`, so they run in Node unit tests.
- **Procedural art only:** low-poly tank/factory meshes, per-mission heightfield meshes generated from the same terrain functions used by gameplay, shader hazards, gradient sky, stars, monolith horizon, neon trims, additive particle shaders, pooled rings/telegraph lines/portals. No external models, textures, or audio files.
- **One rAF loop** in `main.ts` owns countdown, simulation, hitstop, camera/render updates, banners, and the `?debug=1` QA hooks.
- **PWA:** manifest, generated icons, Workbox precache; offline relaunch is covered by E2E.

```
src/
  main.ts                  App state machine, loop, input→SimInput with terrain pick, banners, debug hook
  ui.ts / styles.css       DOM HUD (wave chip, hearts, boss bar), menus, responsive/touch layouts, FX overlays
  game/
    types.ts               Tank/Shell/Item/Mine/Mission/SimEvent types
    constants.ts           3D tuning: speeds, turret rates, enemy stats, power-ups
    levels.ts              3 worlds, 9 missions, terrain/hazard queries
    simulation.ts          GameSim: physical driving, 3D aiming/shells, AI, waves, bosses, scoring
    input.ts               Keyboard, mouse aim, gamepad, touch joystick + FIRE
    save.ts                Versioned v3 save, sanitization, legacy migration
    audio.ts               Procedural Web Audio music + SFX
  three/
    renderer3d.ts          Chase camera, environment build, entity sync, events→FX, pickGroundPoint, banners, diagnostics
    fx3d.ts                Pooled additive particles + shockwave rings
tests/                     Vitest unit tests (32): levels/terrain, save, 3D simulation
e2e/                       Playwright desktop + mobile tests (10 definitions × 2 projects)
scripts/                   Icon generator, screenshot capture
docs/                      Plan, checklist, testing report, release notes, credits, screenshots
legacy/                    Original single-file prototype (tag v1.0.0-original)
```

### Renderer responsibilities

| Concern | Where | Notes |
| --- | --- | --- |
| Camera | `renderer3d.ts` | Chase camera: yaw-follow spring (`camYaw`), distance `7.7–8.55 m` + height `3.3 m` above hull, terrain floor clamp, damped look-ahead, FOV kick on fire (disabled by reduced motion), trauma shake (reduced-motion / Screen Shake aware). Menu orbit camera. |
| Environment | `renderer3d.ts` | Rebuilt per mission: floor + grid, sky-gradient dome, stars, horizon monoliths, perimeter walls/pylons, shader hazards (lava/energy), heightfield deck meshes + neon trims, cover/pillars/crates. |
| Tanks | `renderer3d.ts` | Hull group follows position + terrain pitch/roll, turret rotates to `turretYaw − yaw`; tracks/hull/turret/barrel/muzzle, boss extra barrels + core + spikes, heavy plates, hit flash, invuln blink, shield bubble, enrage core. |
| Combat FX | `renderer3d.ts` + `fx3d.ts` | 3D shells with trails, portal beams, enemy aim telegraph lines + target rings, aim reticle + guide line, mines with blast-radius rings, supply beams, particle bursts, shockwave rings, floating score text, flash/hurt vignettes. |
| DOM overlays | `renderer3d.ts` + CSS | `.fx-layer` (floating text, flash, hurt), `.three-banner` + `.three-banner-sub`, `.webgl-overlay` (context loss). |
| Diagnostics | `getDiagnostics()` | Exposed via `__TANK_DEBUG__.webgl()` when `?debug=1`. |

### Quality profile and measured scene stats (Mission 1)

| | Desktop | Mobile / low-power |
| --- | --- | --- |
| Detection | Default | coarse pointer, ≤ 4 logical cores, or ≤ 2 GB (`deviceMemory`) |
| Pixel ratio cap | 1.75 | 1.35 |
| Shadow map | 1536 PCF | 512 PCF |
| Shadow-casting lights | 1 directional (`~2.35` intensity) + hemisphere + player point light | Same |
| Draw calls (measured) | 85 | 85 |
| Triangles (measured) | 8,886 | 8,886 |
| Geometries / textures | 104 / 3 | 105 / 3 |
| `lowPower` / DPR in E2E | false / 1 | true / 1.35 |

Desktop and mobile share the same direct `WebGLRenderer` path (no bloom composer) so 3D depth, shadows, and neon materials stay consistent; mobile caps resolution/shadows instead of dropping features. Environment meshes are disposed and rebuilt per mission; towers/walls are merged into the scene graph per build.

## Quality and verification

```bash
npm run typecheck
npm test
npm run build
npm run test:e2e    # system Chrome locally; set PLAYWRIGHT_CHANNEL=chrome if CI=true
```

Verified for `v4.0.0-beta.1`:

- TypeScript strict typecheck passes.
- **32/32 unit tests** pass: levels/terrain geometry (6), save/migration v3 (7), 3D simulation (19: physical driving, coast/brake/reverse, stationary vs rolling turning, ramp climbing, cliff blocking, chasm/bridge rules, manual turret aiming + terrain aim height, auto-aim, crate destruction, cover blocking, power-ups/cooldowns, waves/intermission/supply, stars/loss, boss telegraphs + big shells, items/mines, debug helpers, yaw helpers).
- **10/10 applicable Playwright E2E tests** pass (10 definitions × 2 projects = 20 runs, 10 platform skips) across desktop 1366×768 and mobile 390×844 touch @2x: physical driving/steering/mouse aim/fire/pause, win flow + v3 save, loss/retry, boss wave + HP bar, how-to/select/settings/mute/reset, offline PWA, 3D diagnostics + real WebGL context loss/restore, touch joystick + FIRE with lightweight profile, portrait and landscape layouts.
- Production build: JS **172.46 kB gzip** (667.12 kB raw incl. Three.js), CSS 7.77 kB gzip, HTML 5.37 kB gzip, 6 latin WOFF2 fonts, PWA precache 19 entries / 921.10 KiB.
- `npm audit --omit=dev`: 0 vulnerabilities.
- Visual QA: 22 screenshots regenerated from the production build and reviewed (menu, mission select, how-to, settings, 7 missions/worlds, boss telegraphs, win/loss, pause, mobile portrait/landscape). Findings fixed during the pass: shadow filter deprecation warning, world-centered crates blocking mission paths, HUD copy still using 2D "Level" wording, camera pulled closer for readability, hull-nose cliff collision.

## Branching and version control

| Ref | Purpose |
| --- | --- |
| `v1.0.0-original` (tag) | Untouched original single-file prototype imported on `main`. |
| `main` @ `v2.1.0` | Polished **2D** release: physical driving, multi-wave arenas, tougher AI, Endless Survival, 12 levels / 4 worlds / 4 bosses / 36 stars. |
| `feat/3d-remake` @ `v4.0.0-beta.1` | This branch: true third-person chase-camera 3D campaign (9 missions / 3 worlds / 3 bosses / 27 stars). Earlier tag `v3.0.0-beta.1` on this branch is the historical top-down parity beta. |

```bash
git switch main            # 2D release (v2.1.0)
git switch feat/3d-remake  # 3D chase campaign (v4.0.0-beta.1)
```

## Documentation

- [3D plan, decisions, and outcomes](docs/PLAN_3D.md)
- [Testing and QA report](docs/TESTING.md)
- [Professional standards checklist](docs/PROFESSIONAL_CHECKLIST.md) — shared studio practices; §16 lists the 3D-track details and outcomes.
- [v4.0.0-beta.1 release notes](docs/releases/v4.0.0-beta.1.md)
- [Changelog](CHANGELOG.md) — includes the v2.x 2D releases and the v3 top-down beta history.
- [Credits and licenses](docs/CREDITS.md)

## Ideas not yet implemented (roadmap)

**Gameplay (both versions):** daily challenge seed with local streak, tank skins/decals earned by 3-star clears, weapon/module loadouts (e.g., shell bounce, smoke, faster turret), more enemy archetypes (sniper, artillery, shield carrier), destructible cover variety, a practice range, and optional split-screen or co-op.

**3D-specific:** minimap/radar for far enemies, lock-on indicator cycling, shell arc preview, richer terrain (multi-level bridges, moving hazards, breakable floors), post-processing bloom/SSAO on high-end devices with a quality toggle, GLB/skeletal tank art, controller menu navigation, and haptics.

**Platform/product:** cloud saves with accounts, localization, accessibility non-visual mode, physical-device performance profiling and adaptive quality, Safari/Firefox matrix testing, audio loudness pass, live deployment/hosted privacy policy.

## Known limitations of the 3D beta

- **No physical-device GPU profiling:** automation runs in headless Chrome (SwiftShader WebGL on this machine). Real-phone FPS, heat, and battery are unmeasured.
- **WebGL required:** no in-app switch to the 2D game; WebGL failure shows guidance, and the 2D release lives on `main`.
- **Procedural low-poly art:** no external models/animations; no minimap yet (the camera is the only view).
- **Untested browsers/devices:** Chrome is automated; Safari/iOS, Firefox, and physical Android/iOS devices are untested. Audio mix and screen-reader core-loop playability remain open.
- **Context restore** rebuilds scene content and is E2E-tested with the standard extension, but exotic driver failures may require a reload (the overlay guides the user).
- **Unreferenced legacy screenshot:** `docs/screenshots/desktop-world-emerald.png` is retained from the earlier v3 top-down beta for history and is not part of the current gallery.

## Privacy, security, and licensing

- No accounts, analytics, cookies, ads, or third-party runtime requests; progress and settings stay in `localStorage` on-device.
- Fonts are bundled under SIL OFL 1.1; **Three.js is MIT-licensed** (see [CREDITS.md](docs/CREDITS.md)).
- All art, icons, music, sound effects, and mission data are original/procedural. Project code is **UNLICENSED** (proprietary) unless you choose a license.
- Static-host security headers (including CSP) remain in `netlify.toml`.