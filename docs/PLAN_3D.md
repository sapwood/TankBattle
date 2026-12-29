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

Planned module layout on the branch:

```
src/
  main.ts                  App state machine + rAF loop (3D renderer wired in)
  ui.ts / styles.css       DOM HUD, menus, responsive/touch layouts (3D-tuned)
  game/                    Shared simulation, levels, constants, save, input, audio
  three/
    scene.ts               Renderer bootstrap, resize, quality, context loss, loop hooks
    arena.ts               Floor, grid, walls, bricks, steel, lighting, environment
    tanks.ts               Tank meshes, class silhouettes, rotation smoothing, hit flash
    projectiles.ts         Bullets, mines, item pickups, telegraphs
    effects.ts             Particles, muzzle flashes, explosions, confetti, floating text
    camera.ts              Fixed high-angle arcade camera, impact shake, framing
    materials.ts           Shared PBR/emissive material library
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
- Day/night cycles, destructible terrain physics (Rapier), or open-world levels.
- External GLB character art, voice acting, localization, live deployment.
- Rewriting the core rules: the 3D branch intentionally proves the 2D/3D shared simulation boundary.
