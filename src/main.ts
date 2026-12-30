import '@fontsource/fredoka/latin-500.css';
import '@fontsource/fredoka/latin-600.css';
import '@fontsource/fredoka/latin-700.css';
import '@fontsource/orbitron/latin-600.css';
import '@fontsource/orbitron/latin-800.css';
import '@fontsource/orbitron/latin-900.css';
import './styles.css';

import { AudioEngine } from './game/audio';
import { InputManager } from './game/input';
import { LEVELS } from './game/levels';
import { Renderer2D } from './game/renderer';
import {
  dailySeed,
  dayKey,
  loadSave,
  persistSave,
  recordDailyResult,
  recordEndlessResult,
  recordResult,
  resetProgress,
  sanitizeSettings,
  seededRng,
  type SaveData,
  type Settings,
} from './game/save';
import { GameSim } from './game/simulation';
import type { SimEvent, SimMode } from './game/types';
import { GameUI, type HudModel, type ResultView } from './ui';

type AppState = 'menu' | 'levels' | 'howto' | 'playing' | 'paused' | 'result';

function showFatal(message: string): void {
  const fatal = document.getElementById('fatal');
  const msg = document.getElementById('fatal-message');
  if (msg) msg.textContent = message;
  if (fatal) fatal.hidden = false;
}

function init(): void {
  const app = document.getElementById('app');
  const canvasEl = document.getElementById('game-canvas');
  if (!app || !(canvasEl instanceof HTMLCanvasElement)) {
    showFatal('The game canvas could not be found. Please refresh the page.');
    return;
  }

  let renderer: Renderer2D;
  try {
    renderer = new Renderer2D(canvasEl);
  } catch (error) {
    console.error(error);
    showFatal('This browser could not open the 2D canvas. Try a recent version of Chrome, Edge, Firefox, or Safari.');
    return;
  }

  const isCoarsePointer = window.matchMedia('(pointer: coarse)').matches;
  const isTouch =
    isCoarsePointer ||
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0;
  // Phones and tablets only expose one touch deck, so local co-op is desktop-only.
  const isHandheld = isCoarsePointer;
  document.body.classList.toggle('is-touch', isTouch);
  document.body.classList.toggle('is-handheld', isHandheld);
  if (isHandheld) {
    const coopBtn = document.getElementById('btn-coop');
    if (coopBtn) coopBtn.hidden = true;
  }

  let save: SaveData = loadSave();
  let prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const effectiveMotion = (): boolean => save.settings.reduceMotion || prefersReducedMotion;
  const isMuted = (): boolean => !save.settings.music && !save.settings.sfx;

  const audio = new AudioEngine(save.settings);
  let state: AppState = 'menu';
  let sim: GameSim | null = null;
  let currentLevel = 0;
  let runMode: SimMode = 'campaign';
  let playerCount: 1 | 2 = 1;
  let currentDailyKey = dayKey();

  let countdown = 0;
  let countLabel = '';
  let goFlash = 0;
  let ending = false;
  let endDelay = 0;
  let hitstop = 0;
  let hintVisible = false;
  let lastTime = performance.now();

  let bannerText = '';
  let bannerSub = '';
  let bannerColor = '#2f8bff';
  let bannerTimer = 0;
  let bannerDuration = 1.5;

  // ---------------------------------------------------------------- audio unlock

  const unlockAudio = (): void => {
    audio.unlock();
  };
  window.addEventListener('pointerdown', unlockAudio, { capture: true });
  window.addEventListener('keydown', unlockAudio, { capture: true });
  window.addEventListener('touchstart', unlockAudio, { capture: true, passive: true });

  // Never let a run continue unseen: auto-pause when the tab is hidden or the window loses focus.
  const pauseIfPlaying = (): void => {
    if (state === 'playing' && !ending) pauseGame();
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pauseIfPlaying();
  });
  window.addEventListener('blur', pauseIfPlaying);

  // ----------------------------------------------------------------------- UI

  const ui = new GameUI({
    onPlay: () => startLevel(Math.min(save.unlockedLevel, LEVELS.length - 1), 1),
    onCoop: () => startCoop(),
    onEndless: () => startEndless(),
    onDaily: () => startDaily(),
    onPickLevel: (index) => startLevel(index, 1),
    onResume: () => resumeGame(),
    onRestart: () => restartCurrent(),
    onRetry: () => restartCurrent(),
    onNext: () => startLevel(Math.min(LEVELS.length - 1, currentLevel + 1), playerCount),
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
    {
      getEnabled: () => state === 'playing' && !ending,
      onPauseRequest: () => {
        if (state === 'playing' && !ending) pauseGame();
      },
      onAnyInteraction: () => audio.unlock(),
      getPlayerCount: () => playerCount,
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
      mode: s.mode,
      coop: s.playerCount > 1,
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
            name: s.bossName,
            hp: boss.hp,
            maxHp: boss.maxHp,
            enraged: boss.enraged,
          }
        : null,
    };
  }

  function setBanner(text: string, sub: string, color: string, duration: number): void {
    bannerText = text;
    bannerSub = sub;
    bannerColor = color;
    bannerDuration = duration;
    bannerTimer = duration;
  }

  function drawWaveBanner(dt: number): void {
    if (bannerTimer <= 0) return;
    bannerTimer = Math.max(0, bannerTimer - dt);
    if (bannerTimer <= 0) return;
    const age = Math.max(0, bannerDuration - bannerTimer);
    const alpha = Math.min(1, age / 0.14) * Math.min(1, bannerTimer / 0.32);
    const scale = 0.72 * (1.16 - 0.16 * Math.min(1, age / 0.18));
    renderer.drawBanner(bannerText, scale, alpha, bannerColor, bannerSub);
  }

  // --------------------------------------------------------------- navigation

  function showMenu(): void {
    sim = null;
    ending = false;
    countdown = 0;
    goFlash = 0;
    hitstop = 0;
    hintVisible = false;
    bannerTimer = 0;
    setAppState('menu');
    input.reset();
    audio.setDucked(false);
    audio.startMusic();
    renderer.reset();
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

  function beginRun(next: GameSim, levelIndex: number, mode: SimMode): void {
    sim = next;
    runMode = mode;
    playerCount = next.playerCount === 2 ? 2 : 1;
    document.body.classList.toggle('is-coop', playerCount === 2);
    renderer.reset();
    renderer.setPreferences(effectiveMotion(), save.settings.screenShake);
    ui.resetHud();
    ui.setLevelHeader(levelIndex, mode);
    ui.hideHint();
    hintVisible = false;

    countdown = 1.6;
    countLabel = '';
    goFlash = 0;
    ending = false;
    endDelay = 0;
    hitstop = 0;
    bannerTimer = 0;
    lastTime = performance.now();

    input.reset();
    setAppState('playing');
    ui.show(null);
    audio.setDucked(false);
    audio.startMusic();
    ui.updateHud(buildHudModel(next), isMuted());

    if (playerCount === 2) {
      hintVisible = true;
      ui.showHint(
        isTouch
          ? 'Co-op needs a keyboard or two gamepads · P1: WASD + SPACE · P2: Arrows + ENTER'
          : '2 Player Co-op! P1: WASD + SPACE/F · P2: Arrow keys + ENTER',
      );
    } else if (!save.tutorialSeen && (mode !== 'campaign' || levelIndex === 0)) {
      hintVisible = true;
      ui.showHint(
        isTouch
          ? 'Use the pad to drive · Hold FIRE to shoot!'
          : 'Drive with arrows or WASD · Hold SPACE to fire!',
      );
    }
  }

  function startLevel(index: number, players: 1 | 2 = 1): void {
    currentLevel = Math.max(0, Math.min(LEVELS.length - 1, Math.round(index)));
    beginRun(new GameSim(currentLevel, { players }), currentLevel, 'campaign');
  }

  function startCoop(): void {
    if (isHandheld) return;
    startLevel(Math.min(save.unlockedLevel, LEVELS.length - 1), 2);
  }

  function startEndless(): void {
    currentLevel = 0;
    beginRun(new GameSim(0, { mode: 'endless' }), 0, 'endless');
  }

  function startDaily(): void {
    currentDailyKey = dayKey();
    const seed = dailySeed(currentDailyKey);
    currentLevel = 0;
    beginRun(
      new GameSim(0, {
        mode: 'daily',
        rng: seededRng(seed),
        arenaOffset: seed % LEVELS.length,
      }),
      0,
      'daily',
    );
  }

  function restartCurrent(): void {
    if (runMode === 'endless') startEndless();
    else if (runMode === 'daily') startDaily();
    else startLevel(currentLevel, playerCount);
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
        case 'brickDestroyed':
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
          audio.play(e.kind === 'bomb' || e.kind === 'life' ? 'powerup' : 'pickup');
          break;
        case 'bomb':
          audio.play('bomb');
          hitstop = Math.max(hitstop, 0.06);
          break;
        case 'mineDropped':
          audio.play('mineDrop');
          break;
        case 'mineExploded':
          audio.play('mineExplode');
          break;
        case 'bulletClash':
          audio.play('clash');
          break;
        case 'combo':
          audio.play('combo');
          break;
        case 'bossEnraged':
          audio.play('alarm');
          hitstop = Math.max(hitstop, 0.05);
          break;
        case 'waveStart':
          audio.play(e.boss ? 'alarm' : 'wave');
          if (e.wave > 1) {
            setBanner(
              e.boss ? 'BOSS WAVE' : `WAVE ${e.wave}`,
              e.boss
                ? e.total > 0
                  ? `Wave ${e.wave} of ${e.total} · Boss incoming`
                  : `Wave ${e.wave} · Boss incoming`
                : e.total > 0
                  ? `Wave ${e.wave} of ${e.total}`
                  : `${runMode === 'daily' ? 'Daily Challenge' : 'Endless Survival'} · Wave ${e.wave}`,
              e.boss ? '#9b6bff' : '#3f9bff',
              1.5,
            );
          }
          break;
        case 'waveClear':
          if (!e.final) {
            audio.play('waveClear');
            setBanner('WAVE CLEAR', `+${e.bonus} · Supply drop!`, '#ffb703', 1.25);
          }
          break;
        case 'arenaChanged':
          ui.setLevelHeader(e.levelIndex, runMode === 'daily' ? 'daily' : 'endless');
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
    let newBestStars = false;
    let newBestScore = false;
    let unlockedNew = false;
    let endlessBest = save.endlessBest;
    let dailyBest = save.dailyBest;
    let dailyStreak = save.dailyStreak;
    let dailyContinued = false;

    if (result.mode === 'daily') {
      const record = recordDailyResult(save, currentDailyKey, result.score);
      save = record.save;
      persistSave(save);
      newBestScore = record.newBest;
      dailyBest = record.best;
      dailyStreak = record.streak;
      dailyContinued = record.continued;
    } else if (result.mode === 'endless') {
      const record = recordEndlessResult(save, result.score);
      save = record.save;
      persistSave(save);
      newBestScore = record.newBest;
      endlessBest = record.best;
    } else {
      const outcome = recordResult(save, index, result.stars, result.score, result.won);
      save = outcome.save;
      persistSave(save);
      newBestStars = outcome.newBestStars;
      newBestScore = outcome.newBestScore;
      unlockedNew = outcome.unlockedNew;
    }

    const view: ResultView = {
      levelIndex: index,
      coop: result.mode === 'campaign' && playerCount === 2,
      result,
      isFinal: result.mode === 'campaign' && result.won && index === LEVELS.length - 1,
      newBestStars,
      newBestScore,
      unlockedNew,
      endlessBest,
      dailyBest,
      dailyStreak,
      dailyDate: currentDailyKey,
      dailyContinued,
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
    return { scale, alpha, color: countLabel === 'GO!' ? '#ffb703' : '#3f9bff' };
  }

  function drawGoFlash(): void {
    if (goFlash <= 0) return;
    const a = Math.min(1, goFlash / 0.2);
    renderer.drawBanner('GO!', 1 + (0.5 - goFlash) * 0.4, a, '#ffb703');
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
        drawWaveBanner(dt);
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
        drawGoFlash();
        drawWaveBanner(dt * 0.35);
        ui.updateHud(buildHudModel(sim), isMuted());
        return;
      }

      const inputStates = input.getStates();
      if (state !== 'playing' || !sim) return; // Pause requested by gamepad during polling.

      if (hintVisible && inputStates.some((s) => s.dir >= 0 || s.fire)) dismissHint();

      const activeSim = sim;
      activeSim.update(dt, inputStates);
      const events = activeSim.consumeEvents();
      if (events.length > 0) handleEvents(events, activeSim);

      renderer.update(dt);

      if (activeSim.phase !== 'playing') {
        ending = true;
        endDelay = activeSim.phase === 'won' ? 1.35 : 1.45;
        input.reset();
      }

      renderer.draw(activeSim);
      drawGoFlash();
      drawWaveBanner(dt);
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

  // QA hooks are exposed only when the URL includes ?debug=1.
  if (new URLSearchParams(window.location.search).has('debug')) {
    (window as unknown as { __TANK_DEBUG__?: unknown }).__TANK_DEBUG__ = {
      snapshot: () => ({
        state,
        screen: ui.currentScreen,
        mode: sim?.mode ?? runMode,
        level: currentLevel,
        wave: sim?.wave ?? 0,
        totalWaves: sim?.totalWaves ?? 0,
        waveState: sim?.waveState ?? null,
        waveEnemies: sim?.waveEnemiesRemaining() ?? 0,
        wavesCleared: sim?.wavesCleared ?? 0,
        phase: sim?.phase ?? null,
        score: sim?.score ?? 0,
        hp: sim?.player.hp ?? 0,
        playerX: sim?.player.x ?? 0,
        playerY: sim?.player.y ?? 0,
        playerDir: sim?.player.dir ?? -1,
        moveDir: sim?.player.moveDir ?? -1,
        vel: sim?.player.vel ?? 0,
        players: sim?.playerCount ?? playerCount,
        player2X: sim?.player2?.x ?? null,
        player2Y: sim?.player2?.y ?? null,
        player2Dir: sim?.player2?.dir ?? null,
        player2Vel: sim?.player2?.vel ?? null,
        bullets: sim?.bullets.length ?? 0,
        enemies: sim?.enemiesAlive() ?? 0,
        kills: sim?.kills ?? 0,
        elapsed: sim?.elapsed ?? 0,
        countdown,
        ending,
        stars: sim?.result?.stars ?? null,
        combo: sim?.combo ?? 0,
        endlessBest: save.endlessBest,
        dailyBest: save.dailyBest,
        dailyStreak: save.dailyStreak,
        dailyDate: save.dailyDate,
        dailyKey: currentDailyKey,
        magnet: sim?.items.map((it) => ({ x: Math.round(it.x), y: Math.round(it.y), kind: it.kind })) ?? [],
      }),
      startLevel: (index: number, players: 1 | 2 = 1) => startLevel(index, players),
      startCoop: () => startCoop(),
      startEndless: () => startEndless(),
      startDaily: () => startDaily(),
      clearWave: () => {
        if (!sim || state !== 'playing' || ending) return;
        countdown = 0;
        goFlash = 0;
        sim.debugClearWave();
      },
      skipIntermission: () => {
        if (!sim || state !== 'playing' || ending) return;
        sim.debugSkipIntermission();
      },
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