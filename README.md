# Tank Battle: Neon Arena — 3D Remake

> **Branch:** `feat/3d-remake` · **Version:** `v3.0.0-beta.1` · **2D counterpart:** `main` @ `v2.0.0`
>
> This branch remakes the polished 2D neon arcade game as a full 3D stylized sci-fi arena with Three.js, while reusing the same rules, levels, save system, controls, audio, and DOM UI. `main` remains the verified 2D release.

A kid-friendly 3D neon tank arcade adventure that runs in any modern WebGL browser, installs as an offline PWA, and plays with keyboard + mouse, gamepad, or touch.

![3D gameplay](docs/screenshots/desktop-gameplay.png)

## What the 3D remake adds

- **A real 3D arena** — the 16×9 grid becomes a floating 48×27-unit sci-fi deck with neon rim rails, corner pylons, distant stars, and an energy halo, viewed by a fixed high-angle arcade camera that keeps the whole battlefield readable.
- **Chunky procedural 3D tanks** — cyan hero tank, amber Scout, armored Brute with durability pips, mine-pod Bomber, and a larger crowned Nova boss with an energy ring. Hulls, turrets, barrels, tracks, headlights, armor, and boss crowns are built as reusable low-poly factories.
- **PBR lighting and shadow** — hemisphere + warm key light with shadow maps, colored rim lighting, world-tinted accent point lights, ACES tone mapping, and emissive neon materials. Desktop gets a measured UnrealBloom pass; mobile/low-power devices skip post-processing entirely.
- **Depth-readable combat** — enemy aim telegraphs become animated dashed energy lanes on the floor with an end marker and muzzle charge; bullets are glowing 3D bolts with halos; mines pulse with warning rings; power-ups float and spin on holo-pedestals with unique silhouettes per power.
- **3D game feel** — pooled additive particles (sparks, explosions, confetti), shockwave rings on the arena floor, flash point lights, recoil, hit flash, shield bubbles, boss enrage glow, floating world-projected score text, screen-space flash/hurt vignettes, camera shake, and a DOM countdown banner.
- **WebGL resilience** — a friendly fatal fallback if WebGL cannot initialize, explicit context-lost overlay, and automatic rebuild on context restore (verified in an automated test using the real `WEBGL_lose_context` extension).
- **Quality tiers** — desktop and mobile profiles chosen at boot (pixel ratio cap, shadow map size/filter, bloom on/off, particle counts), plus the existing reduced-motion and screen-shake settings.
- **Debug diagnostics** — `?debug=1` exposes `window.__TANK_DEBUG__.webgl()` with draw calls, triangles, geometry/texture counts, DPR, quality tier, and context-loss state.

Everything from the 2D design still applies: **12 authored levels across 4 neon worlds, 4 bosses, 5 power-ups, combo scoring, 3-star mastery, 36 stars, versioned saves with legacy migration, procedural Web Audio music/SFX, keyboard + gamepad + touch controls, accessible DOM menus, and an installable offline PWA.**

![Boss arena](docs/screenshots/desktop-boss.png)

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

`dist/` is a static site and can be hosted anywhere (Netlify config included, relative base works from a sub-folder). A WebGL-capable browser with hardware acceleration is required for the 3D renderer; if WebGL is unavailable the app shows a clear message instead of a blank canvas.

## Controls

| Action | Keyboard | Gamepad | Touch |
| --- | --- | --- | --- |
| Move | Arrow keys or WASD | Left stick or D-pad | Drag the left joystick |
| Fire (hold) | Space or J | A / RT | Hold FIRE |
| Pause / resume | Esc or P | Start (pauses) | Pause button, Resume button |
| Menus | Tab / Shift+Tab, Enter/Space, Esc | — | Tap |

## Screenshots

| | |
| --- | --- |
| ![Action](docs/screenshots/desktop-action.png) | ![Magenta Mile](docs/screenshots/desktop-world-magenta.png) |
| ![Emerald Circuit](docs/screenshots/desktop-world-emerald.png) | ![Nova Core](docs/screenshots/desktop-world-nova.png) |
| ![Mobile portrait](docs/screenshots/mobile-gameplay.png) | ![Mobile landscape](docs/screenshots/mobile-landscape-gameplay.png) |

More captures (menu, levels, how-to, settings, pause, win result) are in [`docs/screenshots/`](docs/screenshots/). All screenshots are generated from the production build by `scripts/capture-screenshots.mjs`.

## How the game works

The rules are unchanged from `main` — this branch proves the shared simulation boundary:

- **Core loop:** clear every enemy tank while dodging telegraphed shots, breaking glowing crates for power-ups, and protecting 3 hearts. Chained kills within 3.2 s raise the score multiplier up to ×2.5.
- **Stars:** clear the arena (1), take no damage (+1), beat the par time (+1) — 36 total.
- **Enemies:** Scout (fast, 1 HP), Brute (3 HP, armor pips), Bomber (drops pulsing mines), Boss (multi-hit, triple spread, enrages at half health).
- **Power-ups:** Triple Shot, Rapid Fire, Shield, Mega Bomb, Extra Heart — floating 3D pickups; drops have an active cap and low-health bias.
- **Saves:** `neonTankArena.save.v2` in `localStorage`, sanitized on load, migrated from the original `tankSave`.

## Tech stack and architecture

- **Three.js (WebGL2) + TypeScript 7 strict + Vite 8** — no React, no physics engine: the game uses the deterministic grid/XZ plane simulation, so collision and AI stay identical to 2D and remain unit-tested.
- **Simulation stays outside Three.js.** `src/game/` owns rules, AI, timers, levels, save, input, and audio. The 3D layer reads `GameSim` each frame and consumes typed `SimEvent`s for effects. No gameplay state lives in meshes or materials.
- **Procedural 3D art** — low-poly tank/arena/item/mine/telegraph meshes, canvas-generated floor textures per world, radial glow sprites, and a canvas backdrop. No external models, textures, or audio downloads; the module boundary leaves room for a GLB/GLTF pipeline later.
- **Desktop post-processing only** — `EffectComposer` + `RenderPass` + `UnrealBloomPass` + `OutputPass` on desktop; direct `WebGLRenderer` on mobile/low-power to protect frame time.
- **DOM HUD and menus** — the low-chrome HUD, screens, focus trap, ARIA labels, touch deck, and settings are reused; only 3D-specific overlay styles (floating text, countdown banner, flash/hurt vignettes, context-loss overlay) were added.
- **PWA** — same manifest, icons, and Workbox precache; offline relaunch is covered by E2E.

```
src/
  main.ts                  App state machine, loop, countdown, settings, debug hook
  ui.ts / styles.css       DOM HUD, menus, responsive/touch layouts, 3D overlay styles
  game/                    Shared simulation, levels, constants, save, input, audio, types
  three/
    coords.ts              sim-pixel -> world mapping, direction rotations, lane raycast
    environment.ts         procedural textures, materials, lights, arena, tanks, items, mines, telegraphs
    fx.ts                  pooled particle field, shockwave rings, flash lights
    renderer3d.ts          Renderer3D: composer/camera, sync, events -> FX, DOM overlays, diagnostics, context loss
tests/                     Vitest unit tests (27) — shared simulation/save/levels
e2e/                       Playwright desktop + mobile tests (20 definitions incl. platform skips)
scripts/                   Icon generator, screenshot capture
docs/                      Checklist, 2D/3D plans, testing report, release notes, credits, screenshots
legacy/                    Original single-file prototype (tag v1.0.0-original)
```

The 2D `renderer.ts` from `main` is removed on this branch; it remains available on `main` and in git history.

### Renderer responsibilities

| Concern | Where | Notes |
| --- | --- | --- |
| Camera | `renderer3d.ts` | Fixed perspective (FOV 36.5°) at `(0, 47.5, 15.5)` looking at `(0, 0, -1)`; subtle sway for the menu attract scene; trauma shake gated by reduced-motion/shake settings. |
| Arena/worlds | `environment.ts` | Floor texture, rim, platform, pylons per world palette; bricks as glowing crates (with center inlay), steel as armored blocks with X braces. |
| Tanks | `environment.ts` + `syncTanks` | Factory per class; smooth Y rotation, recoil, hit flash, invulnerability pulse, shield bubble, durability pips, boss enrage coloration. |
| Combat FX | `renderer3d.ts` + `fx.ts` | Events drive particle bursts, shockwave rings, flash lights, DOM floating text, confetti, screen flash/hurt vignette, camera shake. |
| DOM overlays | `renderer3d.ts` + CSS | `.fx-layer` (floating text, flash, hurt), `.three-banner` (countdown/GO), `.webgl-overlay` (context loss). |
| Diagnostics | `getDiagnostics()` | Exposed through `__TANK_DEBUG__.webgl()` when `?debug=1`. |

### Quality tiers and measured scene stats

| | Desktop | Mobile / low-power |
| --- | --- | --- |
| Detection | Default | `pointer: coarse` or ≤ 2 logical cores |
| Render path | `WebGLRenderer` + `EffectComposer` + UnrealBloomPass (0.32 strength, 0.45 radius, 0.86 threshold) + OutputPass | Direct `WebGLRenderer` (no post-processing) |
| Pixel ratio cap | 2 | 1.5 |
| Shadow map | 1536, PCFSoft | 1024, PCF |
| Canvas (measured, headless Chrome) | 1166×656 @ DPR 1 | 585×328 @ DPR 1.5 (DPR 2 device) |
| Draw calls / triangles (level 1) | 172 calls / 3,592 triangles | 158 calls / 3,578 triangles |
| Geometries / textures | 29 / 19 | 28 / 6 |

All characters, walls, items, and effects share cached geometries/materials; particle count is capped (700, reduced with reduced-motion); bullets/rings/lights/texts are pooled or capped. The next performance step for low-end phones is merging/instancing wall and tank sub-meshes to cut the ~160 draw calls.

## Quality and verification

```bash
npm run typecheck
npm test
npm run build
npm run test:e2e    # system Chrome locally; set PLAYWRIGHT_CHANNEL=chrome if CI=true in your shell
```

Verified for `v3.0.0-beta.1`:

- TypeScript strict typecheck passes.
- **27/27 unit tests** pass (shared levels, save/migration, simulation).
- **10/10 applicable Playwright E2E tests** pass across desktop (1366×768) and mobile (390×844, touch, DPR 2) projects; 10 platform-specific definitions are skipped. This includes all 2D gameplay/UI/persistence/offline tests **plus** new 3D tests: WebGL diagnostics, live mode assertions, real context loss/restore via `WEBGL_lose_context`, and a mobile lightweight-profile + touch-input test.
- Production build output: JS **171.13 kB gzip** (668.53 kB raw, includes Three.js and bloom addons), CSS 7.58 kB gzip, HTML 5.05 kB gzip, 6 latin WOFF2 font files, PWA precache 19 entries / 920.52 KiB.
- `npm audit --omit=dev`: 0 vulnerabilities.
- Visual QA: all 17 screenshots captured and reviewed; findings fixed (see below and [docs/TESTING.md](docs/TESTING.md)).

### Visual QA fixes during the 3D pass

1. **Camera framing** — the first camera/clip calculation was wrong for the real projection; tanks spawned off-screen. Recomputed framing with verified projection math and settled on `(0, 47.5, 15.5)` / FOV 36.5° so the whole 48×27 arena fits inside ±0.93 NDC with a tilted 3D perspective.
2. **Bloom overexposure** — first bloom settings blew out the rim, floor, and tanks to white. Reduced bloom strength/threshold, lowered rim/hull/brick emissive intensities, and re-captured screenshots; colors and shadows now read cleanly.
3. **Low-power detection** — `screen.height < 800` misclassified normal laptops/headless desktops as low-power (no bloom). Detection now uses coarse pointer / very low core count, so desktop gets bloom and mobile gets the lightweight path.
4. **Diagnostics under post-processing** — `renderer.info` only reflected the final pass. Disabled auto-reset and reset info once per frame so `webgl()` reports scene + pass totals.
5. **Durability / readability polish** — larger bullet bolts and halos, darker saturated hull materials, matte floor for clearer grid and shadows, glowing inlay on brick crates to read as energy crates for kids.

## Branching and version control

| Ref | Purpose |
| --- | --- |
| `v1.0.0-original` (tag) | Untouched original single-file prototype imported on `main`. |
| `main` @ `v2.0.0` | Polished 2D neon release (Canvas 2D, 24.4 kB gzip JS). |
| `feat/3d-remake` @ `v3.0.0-beta.1` | This branch: Three.js 3D stylized sci-fi arena remake. |

```bash
git switch main            # 2D neon game
git switch feat/3d-remake  # 3D remake
```

Commits on this branch are split by concern (3D feature, 3D tests/QA captures, 3D docs/release). Tags mark shipped milestones; see [CHANGELOG.md](CHANGELOG.md) and [docs/releases/](docs/releases/).

## Documentation

- [Professional standards checklist](docs/PROFESSIONAL_CHECKLIST.md) — all professional practice areas with status; §16 lists the 3D track additions and outcomes.
- [3D plan, decisions, and outcomes](docs/PLAN_3D.md)
- [2D plan, decisions, and rationale](docs/PLAN_2D.md) (context for the shared rules/design)
- [Testing and QA report](docs/TESTING.md) — strategy, inventory, 3D diagnostics, findings, residual risks.
- [v3.0.0-beta.1 release notes](docs/releases/v3.0.0-beta.1.md)
- [v2.0.0 release notes (2D)](docs/releases/v2.0.0.md)
- [Changelog](CHANGELOG.md)
- [Credits and licenses](docs/CREDITS.md)

## Publishing

- **Netlify:** `netlify.toml` sets `npm run build`, publishes `dist`, and applies security headers including CSP and cache rules.
- **Any static host:** build with `npm run build` and serve `dist/`.
- **CI:** `.github/workflows/ci.yml` runs typecheck, unit tests, build, and Playwright E2E on pushes/PRs to `main` and `feat/**`, uploading failure artifacts. Note: on GitHub-hosted Ubuntu runners WebGL uses SwiftShader software rendering, which is slower; if CI E2E becomes slow, run the 3D diagnostics tests on a GPU runner or keep the timeouts generous (60 s per test).
- **PWA:** offline caching works as on 2D; precache grows to ~920 KiB because Three.js and bloom are bundled.

## Known limitations of the 3D beta

- **No physical-device GPU profiling.** Desktop + mobile are verified in headless Chrome with SwiftShader WebGL; frame rate, thermal behavior, and battery on real phones/laptops have not been measured. Draw calls (~160) are the first optimization target if low-end mobile struggles.
- **WebGL2 required.** There is no automatic in-game switch to the 2D mode on weaker devices; if WebGL fails, the fatal overlay explains what to do, and the 2D game is available on `main`.
- **Bloom is desktop-only.** Mobile relies on emissive materials + additive glows without post-processing; visual style is consistent but slightly less glowy.
- **Steep arcade camera.** Chosen to keep the whole 16:9 arena readable with gameplay parity; there is no free camera, first-person, or zoom control.
- **Procedural low-poly art.** No external GLB models, textures, animations, or skeletal rigs; turrets and whole tanks rotate as rigid groups.
- **Untested browsers/devices:** Chrome is automated; Safari/iOS, Firefox, and physical Android/iOS devices are untested here. Audio mix and accessibility audits are unchanged from 2D (human listening pass and screen-reader core-loop playability still open).
- **Context restore** rebuilds scene content and is covered by a test, but heavy GPU driver edge cases may still require a manual reload.

## Privacy, security, and licensing

- No accounts, analytics, cookies, ads, or third-party runtime requests; all progress/settings stay in `localStorage` on-device.
- Fonts are bundled under SIL OFL 1.1; **Three.js and its addons are MIT-licensed** (see [CREDITS.md](docs/CREDITS.md)).
- All art, icons, music, sound effects, and level data are original/procedural. Project code is **UNLICENSED** (proprietary) unless you choose a license.
- Static-host security headers (including CSP) remain in `netlify.toml`.