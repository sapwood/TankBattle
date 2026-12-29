# 3D Remake Plan (`feat/3d-remake`)

This is the plan for the full 3D remake of Tank Battle on the isolated `feat/3d-remake` branch. `main` remains the tested 2D neon release. The branch's README and release notes record what was actually built and how it was verified.

## 1. Goal and agreed direction

- **Goal:** remake the game as a complete, playable 3D tank arena with the same design DNA — 12 levels, 4 worlds, 4 bosses, 5 power-ups, combo scoring, 3-star mastery, the same save and progression — so the 2D and 3D versions can be compared fairly.
- **Art style:** stylized sci-fi arena (toy-like chunky tanks, glowing energy blocks, sleek navy/cyan/pink arena, soft rim lights and bloom-like glows) — modern and dimensional but still kid-friendly and readable.
- **Platforms:** desktop + mobile first-class, matching the 2D release (keyboard/mouse, gamepad, touch).
- **Scope:** branch-local production build, tests, screenshots, docs, and a prerelease tag. No live deployment unless requested later.

## 2. Stack and architecture

| Area | Choice | Why |
| --- | --- | --- |
| 3D runtime | **Three.js + TypeScript + Vite** | Plain imperative WebGL control, direct scene/camera/render-loop ownership, mature ecosystem, easy Playwright screenshot tests. Matches the studio's `three-webgl-game` default for non-React 3D. |
| Rules | **Reuse the 2D `GameSim`** (`src/game/simulation.ts`, `levels.ts`, `constants.ts`, `types.ts`) | Simulation is already render-agnostic and tested; the 3D release is a new presentation of the same proven game design. |
| Presentation | New `ThreeRenderer` scene adapter | Scene graph, materials, lights, camera, particles, and shadows are view concerns; simulation stays outside Three.js objects. |
| UI/HUD | Existing DOM surfaces, restyled for 3D | Low-chrome HUD keeps the scene readable; menus/overlays stay accessible and crisp. |
| Audio/save/input | Reuse `audio.ts`, `save.ts`, `input.ts` | Same procedural Web Audio, versioned save/migration, and unified keyboard/gamepad/touch mapping. |
| Assets | Procedural low-poly geometry factories first; GLB/GLTF boundary if external models are added | Zero external asset downloads, instant load, license-clean; factories keep a future GLB pipeline easy to drop in. |

Actual module layout shipped on the branch (slightly consolidated from the original plan to keep related factory code together):

```
src/
  main.ts                  App state machine + rAF loop (Renderer3D wired in, shared)
  ui.ts / styles.css       DOM HUD, menus, responsive/touch layouts + 3D overlay styles
  game/                    Shared simulation, levels, constants, save, input, audio, types
                           (the 2D renderer.ts is removed on this branch)
  three/
    coords.ts              Sim-pixel -> world mapping, direction rotations, lane raycast
    environment.ts         Textures, materials, lights, arena, tank/item/mine/telegraph factories
    fx.ts                  Pooled particle field, shockwave rings, flash lights
    renderer3d.ts          WebGL bootstrap, composer/quality, camera, sync, events->FX, DOM overlays, diagnostics, context loss
```

Key rules carried over from the 2D architecture:

1. Simulation state never lives in Three.js meshes; the renderer reads `GameSim` each frame and maps ids to meshes.
2. Only one `requestAnimationFrame` loop drives simulation, effects, and rendering.
3. Explicit camera state boundary; no ad hoc camera mutation from menus. Pause/menu states suspend gameplay and camera shake.
4. DOM HUD stays low-chrome (compact objective/status strip, transient hints) so the scene remains the star.

## 3. Visual and game-feel plan

- **Arena:** a futuristic grid-deck floor with subtle panel lines and emissive edge rails; perimeter railings/holo-barriers; fog for depth; bricks become glowing breakable crates, steel becomes dark armored blocks.
- **Tanks:** chunky low-poly hulls with tracks, turret, barrel, headlights/emissive accents; class silhouettes: Scout small/agile, Brute wide with armored plates, Bomber with rear mine pod, Boss oversized with crown/energy ring. Cyan hero, amber/yellow enemies, purple/pink bosses — same readability rules as 2D.
- **Lighting:** hemisphere/ambient fill + directional key light with soft shadows + colored point/rim lights and emissive materials; ACES tone mapping and sRGB output. Optional bloom only if measured and quality-gated so it never hurts readability or low-end frame time.
- **Depth readability:** consistent grid alignment, contact shadows, elevation cues, 3D aim laser lines along the floor toward the target lane, and bullet tracers/glows.
- **Camera:** fixed high-angle perspective view over the entire 16×9 arena so gameplay parity is preserved; subtle trauma shake on hits/explosions, clamped and disabled by reduced-motion/shake settings.
- **Effects:** muzzle flash sprites/point light pulse, recoil tween, hit flash (emissive boost), explosions with pooled particles, floating score labels, item bobbing/rotation, mine pulsing ring, shield bubble, boss enrage color/light shift, win confetti.
- **HUD:** keep the 2D HUD model (world/level, hearts, buff chips, score/combo, mute/pause, boss bar) restyled into a minimal translucent strip that does not box in the scene.

## 4. Reliability and performance plan

- **WebGL fallback:** if WebGL cannot initialize, show a friendly full-screen fallback with guidance and mention the 2D version; never leave a blank canvas.
- **Context loss/restore:** listen for `webglcontextlost` (preventDefault and pause) and `webglcontextrestored` (rebuild resources/resume or show a clear reload prompt).
- **Resize:** ResizeObserver handles viewport and orientation changes; update renderer size, camera aspect, and DPR cap.
- **Performance budget:** cap DPR (≤2 desktop, lower on mobile if needed), share geometries/materials, pool bullets/particles, avoid per-frame allocations, fixed-timestep simulation with clamped delta, pause when hidden/blurred; target 60 fps desktop and smooth mobile. Expose renderer diagnostics via the existing `?debug=1` hook (draw calls, triangles, FPS sample if useful).
- **Quality tiers:** a small quality profile (e.g., shadow map size, pixel ratio, particle cap) chosen from device hints with a manual toggle if time allows; reduced-motion reuses the same flags.
- **Tests:** reuse all unit tests; add unit tests for any new 3D-specific logic (camera math, quality profile, geometry factory invariants if pure); Playwright desktop + mobile E2E covering boot/no console errors, real input (keyboard + touch), win/loss flows, settings persistence, resize/orientation, WebGL canvas presence and screenshot capture. CI config already triggers on `feat/**`.

## 5. Milestones

1. Create `feat/3d-remake` from the documented plan; add Three.js dependency and 3D scene bootstrap with fallback + context-loss handling.
2. Build the arena renderer (floor, walls, bricks, steel, lighting, shadows) reading `GameSim` walls.
3. Build tank meshes + movement/rotation/flash, bullets, mines, items, telegraphs from simulation state/events.
4. Add camera rig, shake, effects/particles, countdown/result/win/loss presentation.
5. Adapt HUD/menus/touch layouts for 3D; verify mobile portrait/landscape.
6. QA: typecheck, unit tests, build, desktop/mobile E2E, screenshot review, performance sanity check.
7. Documentation and release: branch README notice, changelog + `docs/releases/v3.0.0-beta.1.md`, checklist updates, commit in logical steps, tag `v3.0.0-beta.1`.

## 6. Out of scope for this beta

- Online multiplayer, accounts, cloud saves, leaderboards.
- Day/night cycles, destroyable terrain physics (Rapier), or open-world levels.
- External GLB character art, voice acting, localization, live deployment.
- Rewriting the core rules: the 3D branch intentionally proves the 2D/3D shared simulation boundary.

## 7. What was actually built and why (v3.0.0-beta.1 outcomes)

### 7.1 Shared rules, new presentation

The planned reuse worked cleanly: `GameSim`, `levels`, `constants`, `save`, `input`, `audio`, `ui`, and `main`'s state machine are unchanged apart from wiring `Renderer3D` and exposing `webgl()` diagnostics. All 27 shared unit tests pass unmodified; all 8 original applicable E2E flows pass unmodified on the 3D branch, plus 2 new 3D-specific tests (10/10 applicable pass, 10 platform skips).

Only `src/game/renderer.ts` (2D Canvas renderer) was removed on this branch to avoid carrying a dead alternative presentation. It remains on `main`.

### 7.2 Camera: measured framing, steep arcade angle

The first camera constants were derived from a faulty projection calculation and produced a heavily zoomed view where tanks spawned off-screen. I rewrote the framing calculation with verified projection math and searched for the best fit of the 48×27 arena inside 16:9 NDC bounds. The result is a fixed perspective camera at `(0, 47.5, 15.5)`, looking at `(0, 0, -1)`, FOV `36.5°`, which fills the width (±0.93 NDC) with a mild perspective trapezoid, leaving ~16% backdrop at the top (stars/portal) and a small platform edge at the bottom.

Why a steep fixed angle instead of a dramatic low or chase camera: this is a 16×9 full-arena arcade game; all enemies, telegraph lanes, power-ups, and hazards must be readable at once. A chase or low camera would hide far-lane threats and break parity with the 2D game. The menu attract mode slowly sways the same camera for life. Impact shake is trauma-based and disabled by reduced-motion or the Screen Shake setting.

### 7.3 Renderer, lighting, and bloom

- `WebGLRenderer` with antialias, ACES Filmic tone mapping (exposure 1.02), sRGB output, PCF shadows, and `renderer.info.autoReset = false` so diagnostics can sum all passes per frame.
- Hemisphere fill + warm directional key with shadow map + magenta rim directional + two world-tinted accent point lights, plus pooled flash point lights for bombs/kills/explosions.
- World-tinted canvas floor textures (grid, panels, center ring, corner brackets, accent wash) generated once per world and cached.
- **Desktop only:** `EffectComposer` + `RenderPass` + `UnrealBloomPass` (strength 0.32, radius 0.45, threshold 0.86) + `OutputPass`. Mobile/low-power uses direct rendering.
- Desktop/mobile split is based on `pointer: coarse` or ≤ 2 logical cores. An initial screen-size heuristic misclassified normal desktops as low-power, so it was replaced.
- First bloom pass blew out rim, floor, and tanks to white; I lowered bloom strength/threshold and reduced emissive intensities on the rim, hulls, trims, and bricks. Final screenshots show saturated tanks, readable floor, and a glow that accents rather than obscures.

### 7.4 Models and effects (all procedural)

- **Tanks:** shared geometries + per-tank hull/trim materials (needed for hit flash/enrage/shield pulse); tracks, hull, deck, turret, barrel, muzzle, headlights, bumpers; class extras: Brute side armor (plus 3 pips), Bomber rear pod (plus 2 pips), Boss crown spikes + energy ring (scale 1.45), player antenna. Y-rotation smoothly interpolates toward `DIR_ROT[dir]`; recoil pushes the body along +Z.
- **Arena:** floor plane, platform box, four neon rim strips, four corner pylons with caps, bricks (body + pale top + glowing inlay, reading as toy energy crates), steel blocks (base + top + crossed braces).
- **Bullets:** pooled bolt meshes (cylinder along velocity) + additive glow sprite, tinted per team/boss and scaled up for bosses.
- **Mines:** base disc + pulsing torus ring + core + floor halo; blink rate accelerates as the fuse runs out.
- **Power-ups:** floating core with distinct shape per power (3 orbiting octahedra, stretched octahedron, torus+gem, dodecahedron, heart-like lobes+cone), additive glow sprite, ring pedestal; bobs/rotates; blinks in the last 2 s.
- **Telegraphs:** per-enemy group oriented along `aimDir` with a tiled glow-lane texture scrolled along the lane, end ring at the lane's first obstacle, and a pulsing muzzle charge. Lane length is computed by stepping sim pixels through the grid (`clearLaneLength`), matching the 2D renderer's logic.
- **FX:** GPU point-sprite particle field (custom shader, additive, per-particle color/size fade, 700 cap, floor bounce, reduced-motion count cut), 10 pooled floor shockwave rings, 3 pooled flash point lights, DOM floating texts projected from world positions, confetti on win, CSS flash/hurt vignettes, DOM countdown/GO banner.

### 7.5 Resilience and diagnostics

- WebGL init failure throws and `main.ts` shows a specific fatal message.
- `webglcontextlost` calls `preventDefault()`, shows a `.webgl-overlay` message, and stops rendering; `webglcontextrestored` hides the overlay and forces a clean scene rebuild on the next frame (existing DOM/flows remain).
- Verified in Playwright using the real `WEBGL_lose_context` extension: lose → overlay visible → restore → overlay hidden → renderer still drawing → movement input still works.
- `?debug=1` adds `webgl()` diagnostics; tests assert renderer type, no context loss, draw calls, triangles, DPR caps, and the mobile `lowPower` flag.

### 7.6 Measured stats and performance

Headless Chrome, level 1, production build:

| | Desktop (1366×768, DPR 1) | Mobile (390×844, DPR 2 → capped 1.5) |
| --- | --- | --- |
| Canvas pixels | 1166×656 | 585×328 |
| Draw calls | 172 (includes 4 bloom passes / scene composite) | 158 |
| Triangles | 3,592 | 3,578 |
| Geometries | 29 | 28 |
| Textures | 19 | 6 |
| Bloom | Yes | No |

Triangles are low; draw calls (~160) come from the many wall sub-meshes and are the obvious next optimization (instancing/merged geometry per material) if real low-end phones need headroom. No physical-device profiling was possible in this environment; this is disclosed as a beta limitation.

### 7.7 Verification summary

- Typecheck, 27/27 unit tests, production build pass.
- E2E: **10/10 applicable pass** (20 definitions across desktop/mobile projects, 10 intentional platform skips), including real WebGL context loss/restore and mobile lightweight-profile + touch input.
- `npm audit --omit=dev`: 0 vulnerabilities.
- 17 screenshots captured and reviewed across menu, gameplay, action, boss, four worlds, result, pause, settings, how-to, and mobile portrait/landscape; findings and fixes are in [TESTING.md](TESTING.md).
- Release tag `v3.0.0-beta.1`; release notes in [releases/v3.0.0-beta.1.md](releases/v3.0.0-beta.1.md).

### 7.8 Decisions that changed from the plan or remain open

- **No GLB assets:** stayed fully procedural, which keeps loading instant and license-clean; the factories keep a future GLB loader boundary.
- **Bloom is desktop-only**, not an optional setting; mobile skips the composer to protect frame time. A manual quality toggle is still a future improvement.
- **No physics engine (Rapier):** the game uses the shared grid/XZ-plane arcade simulation, so physics-engine collision response would be overkill and hurt parity. Documented as an intentional deviation from the studio's general 3D physics guidance.
- **No in-app 2D fallback:** WebGL failure shows guidance; the 2D game lives on `main`.
- **Open risks:** real mobile GPU/battery profiling, Safari/iOS WebGL fidelity, audio listening pass, and lowering draw calls via instancing.
