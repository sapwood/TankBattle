import '@fontsource/fredoka/latin-500.css';
import '@fontsource/fredoka/latin-600.css';
import '@fontsource/fredoka/latin-700.css';
import '@fontsource/orbitron/latin-600.css';
import '@fontsource/orbitron/latin-800.css';
import '@fontsource/orbitron/latin-900.css';
import './styles.css';

import { AudioEngine } from './game/audio';
import { InputManager, type RawInputState } from './game/input';
import { LEVELS } from './game/levels';
import {
  loadSave,
  persistSave,
  recordResult,
  resetProgress,
  sanitizeSettings,
  type SaveData,
  type Settings,
} from './game/save';
import { GameSim } from './game/simulation';
import type { SimEvent, SimInput } from './game/types';
import { Renderer3D } from './three/renderer3d';
import { GameUI, type HudModel, type ResultView } from './ui';

type AppState = 'menu' | 'levels' | 'howto' | 'playing' | 'paused' | 'result';

function showFatal(message: string): void {
  const fatal = document.getElementById('fatal');
  const msg = document.getElementById('fatal-message');
  if (msg) msg.textContent = message;
  if (fatal) fatal.hidden = false;
}

interface WaveBanner {
  text: string;
  sub: string;
  color: string;
  timer: number;
  duration: number;
}

function init(): void {
  const app = document.getElementById('app');
  const canvasEl = document.getElementById('game-canvas');
  if (!app || !(canvasEl instanceof HTMLCanvasElement)) {
    showFatal('The game canvas could not be found. Please refresh the page.');
    return;
  }

  let renderer: Renderer3D;
  try {
    renderer = new Renderer3D(canvasEl);
  } catch (error) {
    console.error(error);
    showFatal(
      'This browser could not start the 3D arena (WebGL). Try a recent version of Chrome, Edge, Firefox, or Safari with hardware acceleration enabled.',
    );
    return;
  }

  const isTouch =
    window.matchMedia('(pointer: coarse)').matches ||
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0;
  document.body.classList.toggle('is-touch', isTouch);

  let save: SaveData = loadSave();
  let prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const effectiveMotion = (): boolean => save.settings.reduceMotion || prefersReducedMotion;
  const isMuted = (): boolean => !save.settings.music && !save.settings.sfx;

  const audio = new AudioEngine(save.settings);
  let state: AppState = 'menu';
  let sim: GameSim | null = null;
  let currentLevel = 0;

  let countdown = 0;
  let countLabel = '';
  let goFlash = 0;
  let ending = false;
  let endDelay = 0;
  let hitstop = 0;
  let hintVisible = false;
  let waveBanner: WaveBanner | null = null;
  let lastTime = performance.now();

  // ---------------------------------------------------------------- audio unlock

  const unlockAudio = (): void => {
    audio.unlock();
  };
  window.addEventListener('pointerdown', unlockAudio, { capture: true });
  window.addEventListener('keydown', unlockAudio, { capture: true });
  window.addEventListener('touchstart', unlockAudio, { capture: true, passive: true });

  // ----------------------------------------------------------------------- UI

  const ui = new GameUI({
    onPlay: () => startLevel(Math.min(save.unlockedLevel, LEVELS.length - 1)),
    onPickLevel: (index) => startLevel(index),
    onResume: () => resumeGame(),
    onRestart: () => startLevel(currentLevel),
    onRetry: () => startLevel(currentLevel),
    onNext: () => startLevel(Math.min(LEVELS.length - 1, currentLevel + 1)),
    onQuit: () => showMenu(),
    onShowMenu: () => showMenu(),
    onLevels: () => openLevels(),
    onHowTo: () => openHowTo(),
    onSettingsChanged: (settings) => applySettings(settings),
    onResetProgress: () => {
      save = resetProgress(save);
      persistSave(save);
      ui.renderMenu(save);
      ui.renderLevels(save);
    },
    onPause: () => pauseGame(),
    onToggleMute: () => toggleMute(),
    onUiSound: () => audio.play('click'),
  });

  const input = new InputManager(
    {
      deck: document.getElementById('touch-deck')!,
      pad: document.getElementById('joystick')!,
      knob: document.getElementById('joystick-knob')!,
      fire: document.getElementById('fire-btn')!,
    },
    canvasEl,
    {
      getEnabled: () => state === 'playing' && !ending,
      onPauseRequest: () => {
        if (state === 'playing' && !ending) pauseGame();
      },
      onAnyInteraction: () => audio.unlock(),
    },
  );

  function setAppState(next: AppState): void {
    state = next;
    app!.dataset.state = next;
  }

  function applySettings(next: Settings, persist = true): void {
    save.settings = sanitizeSettings(next);
    audio.setSettings(save.settings);
    ui.syncSettings(save.settings);
    renderer.setPreferences(effectiveMotion(), save.settings.screenShake);
    document.body.classList.toggle('reduce-motion', effectiveMotion());
    if (persist) persistSave(save);
  }

  function toggleMute(): void {
    const turnOn = isMuted();
    applySettings({ ...save.settings, music: turnOn, sfx: turnOn });
  }

  function buildHudModel(s: GameSim): HudModel {
    const p = s.player;
    const boss = s.boss;
    return {
      levelIndex: s.levelIndex,
      wave: s.wave,
      totalWaves: s.totalWaves,
      score: s.score,
      hp: p.hp,
      combo: s.combo,
      mult: s.combo >= 2 ? 1 + Math.min(3, s.combo - 1) * 0.5 : 1,
      triple: p.triple,
      rapid: p.rapid,
      shield: p.shield,
      boss: boss
        ? {
            name: s.level.bossName ?? 'BOSS',
            hp: boss.hp,
            maxHp: boss.maxHp,
            enraged: boss.enraged,
          }
        : null,
    };
  }

  // --------------------------------------------------------------- navigation

  function showMenu(): void {
    sim = null;
    ending = false;
    countdown = 0;
    goFlash = 0;
    hitstop = 0;
    hintVisible = false;
    waveBanner = null;
    setAppState('menu');
    input.reset();
    audio.setDucked(false);
    audio.startMusic();
    renderer.reset();
    renderer.drawBanner('', 1, 0, '#8ff0ff');
    ui.resetHud();
    ui.hideHint();
    ui.renderMenu(save);
    ui.show('menu');
  }

  function openLevels(): void {
    setAppState('levels');
    ui.renderLevels(save);
    ui.show('levels');
  }

  function openHowTo(): void {
    setAppState('howto');
    ui.show('howto');
  }

  // ------------------------------------------------------------------ gameplay

  function startLevel(index: number): void {
    currentLevel = Math.max(0, Math.min(LEVELS.length - 1, Math.round(index)));
    sim = new GameSim(currentLevel);
    renderer.reset();
    renderer.setPreferences(effectiveMotion(), save.settings.screenShake);
    renderer.drawBanner('', 1, 0, '#8ff0ff');
    ui.resetHud();
    ui.setLevelHeader(currentLevel);
    ui.hideHint();
    hintVisible = false;

    countdown = 1.6;
    countLabel = '';
    goFlash = 0;
    ending = false;
    endDelay = 0;
    hitstop = 0;
    waveBanner = null;
    lastTime = performance.now();

    input.reset();
    setAppState('playing');
    ui.show(null);
    audio.setDucked(false);
    audio.startMusic();
    ui.updateHud(buildHudModel(sim), isMuted());

    if (!save.tutorialSeen && currentLevel === 0) {
      hintVisible = true;
      ui.showHint(
        isTouch
          ? 'Left pad to drive · Hold FIRE to auto-aim and shoot!'
          : 'W/S drive · A/D steer · Aim with mouse · Click or SPACE to fire!',
      );
    }
  }

  function dismissHint(): void {
    if (!hintVisible) return;
    hintVisible = false;
    ui.hideHint();
    if (!save.tutorialSeen) {
      save.tutorialSeen = true;
      persistSave(save);
    }
  }

  function pauseGame(): void {
    if (state !== 'playing' || ending) return;
    setAppState('paused');
    input.reset();
    audio.setDucked(true);
    audio.play('pause');
    ui.show('pause');
  }

  function resumeGame(): void {
    if (state !== 'paused') return;
    input.reset();
    setAppState('playing');
    audio.setDucked(false);
    audio.play('resume');
    ui.show(null);
    lastTime = performance.now();
  }

  function handleEvents(events: SimEvent[], source: GameSim): void {
    renderer.onEvents(events, source);
    for (const e of events) {
      switch (e.type) {
        case 'shoot':
          audio.play(e.team === 'player' ? 'shoot' : 'enemyShoot');
          break;
        case 'enemyAim':
          audio.play('enemyAim');
          break;
        case 'bulletImpact':
          audio.play('hitSteel');
          break;
        case 'obstacleDestroyed':
          audio.play('brick');
          break;
        case 'tankHit':
          audio.play(e.shielded ? 'shieldBlock' : 'hitTank');
          break;
        case 'playerHurt':
          audio.play('hurt');
          hitstop = Math.max(hitstop, 0.07);
          break;
        case 'tankDestroyed':
          if (e.team === 'player') {
            // The hurt sound already fired on playerHurt.
          } else if (e.kind === 'boss') {
            audio.play('bossExplode');
            hitstop = Math.max(hitstop, 0.1);
          } else {
            audio.play('explode');
            hitstop = Math.max(hitstop, 0.035);
          }
          break;
        case 'pickup':
          audio.play(e.kind === 'life' ? 'powerup' : 'pickup');
          break;
        case 'mineDropped':
          audio.play('mineDrop');
          break;
        case 'mineExploded':
          audio.play('mineExplode');
          break;
        case 'combo':
          audio.play('combo');
          break;
        case 'bossEnraged':
          audio.play('alarm');
          hitstop = Math.max(hitstop, 0.05);
          break;
        case 'bossBarrage':
          audio.play('enemyShoot');
          hitstop = Math.max(hitstop, 0.03);
          break;
        case 'waveStart':
          audio.play('wave');
          if (countdown <= 0 && !ending) {
            waveBanner = {
              text: `WAVE ${e.wave}/${e.total}`,
              sub: e.boss ? `${source.level.bossName ?? 'BOSS'} INCOMING` : e.wave === 1 ? 'CLEAR EVERY ENEMY' : 'REINFORCEMENTS INBOUND',
              color: e.boss ? '#ff7ad9' : '#8ff0ff',
              timer: 1.45,
              duration: 1.45,
            };
          }
          break;
        case 'waveClear':
          audio.play('waveClear');
          if (countdown <= 0 && !ending) {
            waveBanner = {
              text: `WAVE ${e.wave} CLEAR`,
              sub: `+${e.bonus} BONUS · GRAB THE SUPPLY DROP`,
              color: '#8dffb0',
              timer: 1.45,
              duration: 1.45,
            };
          }
          break;
        case 'enemySpawn':
        case 'enemySpawned':
        case 'itemSpawned':
        case 'levelWon':
        case 'levelLost':
          break;
      }
    }
  }

  function finishLevel(): void {
    if (!sim || !sim.result) {
      showMenu();
      return;
    }
    const result = sim.result;
    const index = currentLevel;
    const outcome = recordResult(save, index, result.stars, result.score, result.won);
    save = outcome.save;
    persistSave(save);

    const view: ResultView = {
      levelIndex: index,
      result,
      isFinal: result.won && index === LEVELS.length - 1,
      newBestStars: outcome.newBestStars,
      newBestScore: outcome.newBestScore,
      unlockedNew: outcome.unlockedNew,
    };
    input.reset();
    audio.setDucked(true);
    setAppState('result');
    ui.renderResult(view);
    ui.show('result');
    audio.play(result.won ? 'win' : 'lose');
  }

  function updateCountdown(dt: number): void {
    countdown = Math.max(0, countdown - dt);
    let label: string;
    if (countdown > 1.2) label = '3';
    else if (countdown > 0.8) label = '2';
    else if (countdown > 0.4) label = '1';
    else label = 'GO!';
    if (label !== countLabel) {
      countLabel = label;
      if (label === 'GO!') {
        audio.play('go');
        goFlash = 0.5;
      } else {
        audio.play('countdown');
      }
    }
  }

  function countdownVisual(): { scale: number; alpha: number; color: string } {
    const segments: Record<string, number> = { '3': 1.6, '2': 1.2, '1': 0.8, 'GO!': 0.4 };
    const segmentStart = segments[countLabel] ?? 0.4;
    const age = Math.max(0, segmentStart - countdown);
    const scale = 1.28 - 0.28 * Math.min(1, age / 0.15);
    const alpha = countLabel === 'GO!' ? 1 : Math.max(0, Math.min(1, (0.4 - age) / 0.08));
    return { scale, alpha, color: countLabel === 'GO!' ? '#8dffb0' : '#8ff0ff' };
  }

  function drawGoFlash(): void {
    if (goFlash <= 0) return;
    const a = Math.min(1, goFlash / 0.2);
    renderer.drawBanner('GO!', 1 + (0.5 - goFlash) * 0.4, a, '#8dffb0');
  }

  function drawWaveBanner(dt: number): void {
    if (goFlash > 0) return;
    if (!waveBanner) {
      return;
    }
    waveBanner.timer = Math.max(0, waveBanner.timer - dt);
    if (waveBanner.timer <= 0) {
      waveBanner = null;
      renderer.drawBanner('', 1, 0, '#8ff0ff');
      return;
    }
    const age = waveBanner.duration - waveBanner.timer;
    const scale = 1.14 - 0.14 * Math.min(1, age / 0.16);
    const alpha = waveBanner.timer > 0.45 ? 1 : waveBanner.timer / 0.45;
    renderer.drawBanner(waveBanner.text, scale, alpha, waveBanner.color, waveBanner.sub);
  }

  function buildSimInput(s: GameSim, raw: RawInputState): SimInput {
    const base: SimInput = {
      throttle: raw.throttle,
      steer: raw.steer,
      fire: raw.fire,
      manualAim: false,
    };
    if (raw.manualAim) {
      const ground = renderer.pickGroundPoint(s.level, raw.aimNdcX, raw.aimNdcY);
      if (ground) {
        base.manualAim = true;
        base.aimX = ground.x;
        base.aimZ = ground.z;
      }
    }
    return base;
  }

  // ---------------------------------------------------------------------- loop

  function frame(now: number): void {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;

    if (state === 'playing' && sim) {
      if (ending) {
        endDelay -= dt;
        renderer.update(dt);
        renderer.draw(sim);
        if (endDelay <= 0) finishLevel();
        return;
      }

      if (countdown > 0) {
        updateCountdown(dt);
        renderer.update(dt);
        renderer.draw(sim);
        const vis = countdownVisual();
        renderer.drawBanner(countLabel, vis.scale, vis.alpha, vis.color);
        ui.updateHud(buildHudModel(sim), isMuted());
        return;
      }

      if (goFlash > 0) goFlash = Math.max(0, goFlash - dt);

      if (hitstop > 0) {
        hitstop -= dt;
        renderer.update(dt * 0.25);
        renderer.draw(sim);
        if (goFlash > 0) drawGoFlash();
        else drawWaveBanner(dt);
        ui.updateHud(buildHudModel(sim), isMuted());
        return;
      }

      const raw = input.getState();
      if (state !== 'playing' || !sim) return; // Pause requested by gamepad during polling.

      if (hintVisible && (raw.throttle !== 0 || raw.steer !== 0 || raw.fire)) dismissHint();

      const activeSim = sim;
      activeSim.update(dt, buildSimInput(activeSim, raw));
      const events = activeSim.consumeEvents();
      if (events.length > 0) handleEvents(events, activeSim);

      renderer.update(dt);

      if (activeSim.phase !== 'playing') {
        ending = true;
        endDelay = activeSim.phase === 'won' ? 1.35 : 1.45;
        waveBanner = null;
        input.reset();
      }

      renderer.draw(activeSim);
      if (goFlash > 0) drawGoFlash();
      else drawWaveBanner(dt);
      ui.updateHud(buildHudModel(activeSim), isMuted());
      return;
    }

    if (state === 'paused' && sim) {
      renderer.draw(sim);
      return;
    }

    if (state === 'result' && sim) {
      renderer.update(dt);
      renderer.draw(sim);
      return;
    }

    renderer.update(dt);
    renderer.draw(null);
  }

  // -------------------------------------------------------------------- wiring

  audio.setSettings(save.settings);
  ui.syncSettings(save.settings);
  renderer.setPreferences(effectiveMotion(), save.settings.screenShake);
  document.body.classList.toggle('reduce-motion', effectiveMotion());

  window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', (event) => {
    prefersReducedMotion = event.matches;
    renderer.setPreferences(effectiveMotion(), save.settings.screenShake);
    document.body.classList.toggle('reduce-motion', effectiveMotion());
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state === 'playing' && !ending) pauseGame();
  });
  window.addEventListener('blur', () => {
    if (state === 'playing' && !ending) pauseGame();
  });

  // QA hooks are exposed only when the URL includes ?debug=1.
  if (new URLSearchParams(window.location.search).has('debug')) {
    (window as unknown as { __TANK_DEBUG__?: unknown }).__TANK_DEBUG__ = {
      snapshot: () => ({
        state,
        screen: ui.currentScreen,
        level: currentLevel,
        mission: sim?.level.name ?? null,
        phase: sim?.phase ?? null,
        wave: sim?.wave ?? 0,
        totalWaves: sim?.totalWaves ?? 0,
        waveState: sim?.waveState ?? null,
        waveEnemies: sim?.waveEnemiesRemaining() ?? 0,
        wavesCleared: sim?.wavesCleared ?? 0,
        score: sim?.score ?? 0,
        hp: sim?.player.hp ?? 0,
        playerX: sim?.player.x ?? 0,
        playerY: sim?.player.y ?? 0,
        playerZ: sim?.player.z ?? 0,
        playerYaw: sim?.player.yaw ?? 0,
        turretYaw: sim?.player.turretYaw ?? 0,
        speed: sim?.player.speed ?? 0,
        manualAim: sim?.player.manualAim ?? false,
        aimX: sim?.player.aimPointX ?? 0,
        aimY: sim?.player.aimPointY ?? 0,
        aimZ: sim?.player.aimPointZ ?? 0,
        shells: sim?.shells.length ?? 0,
        enemies: sim?.enemiesAlive() ?? 0,
        kills: sim?.kills ?? 0,
        elapsed: sim?.elapsed ?? 0,
        countdown,
        ending,
        stars: sim?.result?.stars ?? null,
        combo: sim?.combo ?? 0,
      }),
      startLevel: (index: number) => startLevel(index),
      winLevel: () => {
        if (!sim || state !== 'playing' || ending) return;
        countdown = 0;
        goFlash = 0;
        sim.debugDefeatEnemies();
      },
      hurtPlayer: (amount = 1) => {
        if (!sim || state !== 'playing' || ending) return;
        countdown = 0;
        goFlash = 0;
        sim.debugHurtPlayer(amount);
      },
      skipCountdown: () => {
        if (state !== 'playing') return;
        countdown = 0;
        goFlash = 0;
      },
      clearWave: () => {
        if (!sim || state !== 'playing' || ending) return;
        countdown = 0;
        goFlash = 0;
        sim.debugClearWave();
      },
      skipIntermission: () => {
        if (!sim || state !== 'playing' || ending) return;
        countdown = 0;
        goFlash = 0;
        sim.debugSkipIntermission();
      },
      teleportPlayer: (x: number, z: number, yaw = 0) => {
        if (!sim || state !== 'playing' || ending) return;
        countdown = 0;
        goFlash = 0;
        sim.debugTeleportPlayer(x, z, yaw);
        renderer.reset();
      },
      webgl: () => renderer.getDiagnostics(),
    };
  }

  showMenu();
  requestAnimationFrame(frame);
}

try {
  init();
} catch (error) {
  console.error(error);
  showFatal('Something unexpected happened while starting the game. Please refresh and try again.');
}