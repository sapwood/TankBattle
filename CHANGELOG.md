# Changelog

All notable changes to Tank Battle: Neon Arena are documented here. Versions follow semantic versioning where practical; the original prototype is preserved as `v1.0.0-original`.

## [2.5.1] — 2026-12-30

Hides local co-op on phones and tablets, since a single touch deck cannot control two tanks at once. Desktop co-op, keyboard/gamepad controls, gameplay, audio, and saves are unchanged.

### Changed

- **Co-op is desktop-only:** on coarse-pointer touch devices (`body.is-handheld` and `@media (pointer: coarse)`), the **2 Player Co-op** menu button, both co-op how-to rows, and the co-op tip are hidden; the button is also marked `hidden` at boot and `startCoop()` refuses to start a two-player run.
- Package version bumped to `2.5.1`.

### Verified

- `npm run typecheck`: pass; 48/48 unit tests; 12/12 applicable E2E runs (new mobile assertion that co-op entry and how-to rows are hidden); production build succeeds; screenshots refreshed.

## [2.5.0] — 2026-12-30

Adds local two-player co-op and gives the player's tank a distinctive hero design so players never confuse it with enemy tanks. Level layout, waves, audio, save schema, blue theme, and solo modes are unchanged.

### Added

- **2 Player Co-op (local campaign)**
  - New **2 Player Co-op** button on the main menu starts a two-hero campaign run from the current unlocked level and continues through all 12 arenas and bosses.
  - Players share one keyboard: **P1** drives with WASD and fires with Space / F / J; **P2** drives with Arrow keys and fires with Enter / Numpad Enter / Right Shift / `/`. Two gamepads are also supported (Pad 1 → P1, Pad 2 → P2).
  - `GameSim` now supports `players: 2`: two player tanks spawn side by side, each with independent movement, turning, firing cooldown, and shots (P1 sunny-yellow bullets, P2 rose-coral bullets). Enemies, mines, item magnets, and bosses target the nearest living hero.
  - Co-op teams share one heart pool (any hero hit costs a shared heart), share Triple / Rapid / Shield / Heart pickups, and share score, combo, stars, and level progression. Losing all shared hearts ends the run with a "Co-op · Out of Hearts" result; retry and Next Level keep co-op active.
  - HUD shows a coral **CO-OP** chip; a start-of-run hint lists both players' controls; result kickers are prefixed with "Co-op ·".
- **Distinct hero tank design**
  - Player tanks no longer reuse the enemy hull. The new hero art features a wide shield-shaped hull, side armor fins with accent beads, wide treads with glowing lugs, an energy cannon with a glowing core and gold muzzle ring, a friendly smiling face with sparkly eyes, a rear-deck star (P1) or bolt (P2) emblem, big round turret with accent ring, twin rear thruster lights, an antenna beacon, a pulsing/rotating ground halo, and an identity marker above the tank (bouncing gold star in solo; **P1** blue pill / **P2** coral pill in co-op).
  - P1 is the blue **star hero** (`#2f8bff`, cyan accent); P2 is the coral **bolt hero** (`#ff4f7b`, gold accent); both stand apart from yellow Scouts, green Brutes, orange Bombers, and violet Bosses.
  - Co-op HUD/menu/how-to copy updated with controls; new co-op action screenshot added (19 PNGs total).

### Changed

- `GameSim.update()` now accepts either one `SimInput` or an array of per-player inputs; existing solo callers are unchanged.
- `InputManager` maps keys per player, exposes `getStates()`, and maps connected gamepads to P1 then P2 while keeping touch controls on P1.
- Renderer draws enemies with the existing cute enemy art and players with the new hero art; player-colored bullets, muzzle flashes, exhaust, death FX, and item-magnet sparkles follow the correct hero.
- Package version bumped to `2.5.0`.

### Verified

- `npm run typecheck`: pass; 48/48 unit tests (4 new co-op tests); 11/11 applicable E2E runs (new co-op keyboard flow); production build succeeds (JS 34.41 kB gzip, CSS 9.49 kB gzip, HTML 5.78 kB gzip, PWA precache 19 entries / 347.85 KiB); `npm audit --omit=dev`: 0 vulnerabilities; 19 screenshots refreshed and reviewed.

## [2.4.0] — 2026-12-30

A blue-themed recoating of the 2D game into **Tank Battle: Blueberry Blast**, driven by feedback that the soft-candy look was fun but the pink palette did not feel right for a boy. Gameplay, audio, save data, and structure are unchanged.

### Changed

- **Blue candy visual theme across the whole game**
  - Four blue-forward worlds replace the pink/pastel worlds: **Blueberry Bay** (sky blue, orange gummy bricks, blue wafers), **Lemon Pop Shore** (aqua sky, honey bricks, cyan wafers), **Aqua Lollipop** (mint-aqua sky, golden bricks, blue wafers), and **Starlight Soda** (periwinkle sky, peach bricks, cyan wafers).
  - Renderer palette moved to deep navy outlines (`#14305c`), a bold blue player tank (`#2f8bff`), icy-blue exhaust and muzzle glow, blue/cyan player death effects, icy-white sparks and banners, and blue-first confetti/sprinkles. Enemy colors stay readable: yellow Scouts, green Brutes, orange Bombers, violet Bosses.
  - Player bullets are now warm sunny yellow with navy outlines (`#ffb703`) so they pop against the blue arenas.
  - Full UI recolor: blue ambient backdrop, paler-blue body/stage, frosted ice-white cards and panels, blue primary buttons, sky-blue borders and shadows, blue HUD accents and world dot, blue joystick knob and portrait touch deck. Gold fire button, yellow stars, gold Daily card, and violet boss accents are kept for warm/cool contrast.
  - Brand title gradient, kicker, badges, level cards, result/pause/settings panels, and focus states updated to the blue palette with dark navy text for contrast.
- **Rebrand:** *Tank Battle: Blueberry Blast* across HTML title/meta/OG tags, PWA manifest (`short_name: Blueberry Blast`, theme `#dcefff`, background `#e3f2ff`), favicon SVG (blue-gradient background + blue hero tank), regenerated 192/512/maskable PNG icons, package name `tank-battle-blueberry-blast`, and docs. Kicker is now "Sweet & speedy arcade" and tagline "Roll out, power up, and blast into fun!".
- **Renames:** Level 3 and its boss become **Blueberry Bandit** / `BLUEBERRY BANDIT`; the arcade/Endless/Daily boss becomes **BLUEBERRY WARDEN**; share copy and result messages use the new brand ("Blast Ace", "Smooth blue tank driving").
- Save key `neonTankArena.save.v2`, schema, tuning, levels/maps, waves, audio engine, and controls are unchanged so existing progress carries over.
- Package version bumped to `2.4.0`. Unit tests and E2E expectations updated for the new names; all 18 screenshots recaptured for the blue theme.

### Verified

- `npm run typecheck`: pass; 44/44 unit tests; 10/10 applicable E2E runs (10 platform skips); production build succeeds (JS 32.06 kB gzip, CSS 9.34 kB gzip, HTML 5.48 kB gzip, PWA precache 19 entries / 336.51 KiB); `npm audit --omit=dev`: 0 vulnerabilities; 18 screenshots refreshed and reviewed.

## [2.3.0] — 2026-12-29

A full look-and-sound makeover to **Tank Battle: Candy Kingdom**, driven by playtest feedback that the 2D game was fun but the dark neon palette and synth audio felt less appealing than a bright, soft-candy, cute style.

### Added

- **Candy visual theme across the whole game**
  - Four bright pastel worlds: **Strawberry Swirl**, **Lemon Pop Lane**, **Mint Sprinkles**, and **Grape Gummy Grove**.
  - Procedural backgrounds with soft diagonal candy stripes, sugar clouds, lollipop swirls (spiral-drawn), polka dots, colorful sprinkles, a dotted grid, and a thick white icing rim with gumdrop corners.
  - Gummy/jelly breakable bricks with glossy shines, inner glow, and sugar sparkles; candy-cane striped wafer walls for indestructible blocks.
  - Cute candy tanks: rounded glossy hulls with big jelly-bean eyes, glints, rosy cheeks and playful brows for rivals, licorice tracks with cream treads, wafer-stick barrels, swirled lollipop turrets, white-chocolate player sprinkles, a jelly button on bombers, and a frosting crown on bosses.
  - Pastel soap-bubble shield, gumball mines with blinking candy buttons, frosted medallion power-ups, and candy-drop bullets with berry outlines so they pop on the bright backdrop.
  - Full bright UI restyle: rounded Fredoka display type, frosted cream cards with polka-dot texture, pink hard-candy buttons, candy-color world cards, soft pink HUD, light joystick/FIRE controls, and pastel result/pause/settings panels.
  - Renamed worlds, 12 levels, and bosses for the theme: Sugar Spark, Twin Swirls, Bubblegum Bandit, Jellybean Junction, Lollipop Pinwheel, Gumdrop Sphinx, Sprinkle Meadow, Wafer Lattice, Minty Machine, Pop Rock Steps, Gummy Grid, Candy King; arcade boss is now **Candy Warden**. Save key and schema are unchanged so existing progress carries over.
  - Rebranded HTML/meta/PWA manifest to **Tank Battle: Candy Kingdom**, theme color `#ffd6ea`, with a new candy tank SVG favicon and regenerated 192/512/maskable PNG icons.
- **Cute, happy audio engine** rewritten in `src/game/audio.ts`:
  - New 4-bar, 128 BPM candy-pop loop in C major: bouncy marimba melody, glockenspiel sparkles, soft sine bass, light bouncy kick, and airy shakers.
  - Bubbly toy-pop shots, cartoon boop enemy shots, gentle two-note aim telegraph, xylophone steel clink, soft squishy tank hits, double candy crunch for bricks, soft poof explosions, descending-cute boss pop, rising pickup chimes, friendly "boing" hurt, glassy bubble shield, ascending bomb sparkles, happy wave fanfare, gentle two-tone warning, sweet win melody, gentle descending "aww" defeat, plus soft pause/resume bubbles.
- **Share Result button** on every result card (campaign, Endless, Daily): copies a friendly score message to the clipboard via `navigator.clipboard` with an `execCommand` fallback and shows "Copied!" feedback.
- **Auto-pause on tab hide / window blur** so a run never continues unseen.
- Candy-colored update to How to Play copy, player/foe markers, and setting descriptions.

### Changed

- Bullets, particles, aim telegraphs, spawn portals, texts, banners, and pickups redrawn for light backgrounds: berry outlines instead of additive neon glow, berry-stroked rounded pop text, and readable saturated colors.
- Player bullet color is bubblegum pink, enemy bullets orange, boss bullets grape.
- Renderer text and banners use Fredoka with berry outlines; HUD/UI copy now says "Sweet & friendly arcade", "Candy Ace", and "Sugar Rush!".
- Package renamed to `tank-battle-candy-kingdom`, version bumped to `2.3.0`.
- Tests updated for the new world/level/boss names and Share Result; E2E suite title updated to Candy Kingdom.

### Fixed

- Scoped the light mobile touch-deck background to portrait so it no longer paints over the playfield in landscape touch mode.
- Removed a duplicate visibility change listener introduced while adding auto-pause.

### Verified

- `npm run typecheck`: pass; 44/44 unit tests; 10/10 applicable E2E runs (10 platform skips); production build succeeds; `npm audit --omit=dev`: 0 vulnerabilities; all 18 screenshots refreshed and reviewed.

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