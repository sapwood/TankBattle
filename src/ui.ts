import { POWER_INFO, START_HEARTS } from './game/constants';
import { getLevel, LEVELS, TOTAL_STARS, WORLDS } from './game/levels';
import {
  DEFAULT_SETTINGS,
  dayKey,
  hasProgress,
  isLevelUnlocked,
  totalStars,
  type SaveData,
  type Settings,
} from './game/save';
import type { LevelResult, SimMode } from './game/types';

export type ScreenName = 'menu' | 'levels' | 'howto' | 'settings' | 'pause' | 'result';
export type SettingsReturn = 'menu' | 'pause';

export interface HudModel {
  levelIndex: number;
  mode: SimMode;
  coop?: boolean;
  wave: number;
  totalWaves: number;
  score: number;
  hp: number;
  combo: number;
  mult: number;
  triple: number;
  rapid: number;
  shield: number;
  boss: { name: string; hp: number; maxHp: number; enraged: boolean } | null;
}

export interface ResultView {
  levelIndex: number;
  coop?: boolean;
  result: LevelResult;
  isFinal: boolean;
  newBestStars: boolean;
  newBestScore: boolean;
  unlockedNew: boolean;
  endlessBest: number;
  dailyBest: number;
  dailyStreak: number;
  dailyDate: string;
  dailyContinued: boolean;
}

export interface UIBindings {
  onPlay(): void;
  onCoop(): void;
  onEndless(): void;
  onDaily(): void;
  onPickLevel(index: number): void;
  onResume(): void;
  onRestart(): void;
  onRetry(): void;
  onNext(): void;
  onQuit(): void;
  onShowMenu(): void;
  onLevels(): void;
  onHowTo(): void;
  onSettingsChanged(settings: Settings): void;
  onResetProgress(): void;
  onPause(): void;
  onToggleMute(): void;
  onUiSound(): void;
}

const NOTE_DEFAULT = 'Clears stars, unlocked levels and best runs on this device. Settings stay.';
const NOTE_ARMED = 'This erases all stars, unlocked levels and best runs on this device. Tap again to confirm.';
const NOTE_RESET = 'Progress cleared. A fresh adventure awaits!';

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing required element #${id}`);
  return el as T;
}

function makeIcon(id: string, extraClass = ''): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', extraClass ? `icon ${extraClass}` : 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `#${id}`);
  svg.appendChild(use);
  return svg;
}

function formatNumber(n: number): string {
  return Math.round(n).toLocaleString('en-US');
}

function formatMult(mult: number): string {
  return Number.isInteger(mult) ? `×${mult}` : `×${mult.toFixed(1)}`;
}

function statCell(label: string, value: string, sub?: string, good = false, subGood = false): HTMLElement {
  const cell = document.createElement('div');
  cell.className = 'stat-cell';
  const l = document.createElement('span');
  l.textContent = label;
  const v = document.createElement('strong');
  v.textContent = value;
  if (good) v.classList.add('good');
  cell.append(l, v);
  if (sub) {
    const em = document.createElement('em');
    em.textContent = sub;
    if (subGood) em.style.color = '#8dffb0';
    cell.appendChild(em);
  }
  return cell;
}

interface BuffRef {
  fill: HTMLElement;
  time: HTMLElement;
  duration: number;
}

/**
 * Owns every DOM overlay: menu flow, level select, settings, pause, results and HUD.
 * Renderer / simulation never touch the DOM directly.
 */
export class GameUI {
  private readonly b: UIBindings;
  private readonly screens = new Map<ScreenName, HTMLElement>();
  private current: ScreenName | null = null;

  // Menu
  private readonly btnPlay = byId<HTMLButtonElement>('btn-play');
  private readonly playLabel = byId<HTMLElement>('play-label');
  private readonly playSub = byId<HTMLElement>('play-sub');
  private readonly btnCoop = byId<HTMLButtonElement>('btn-coop');
  private readonly coopSub = byId<HTMLElement>('coop-sub');
  private readonly btnEndless = byId<HTMLButtonElement>('btn-endless');
  private readonly endlessBest = byId<HTMLElement>('endless-best');
  private readonly btnDaily = byId<HTMLButtonElement>('btn-daily');
  private readonly dailyInfo = byId<HTMLElement>('daily-info');
  private readonly btnLevels = byId<HTMLButtonElement>('btn-levels');
  private readonly btnHowto = byId<HTMLButtonElement>('btn-howto');
  private readonly btnSettingsMenu = byId<HTMLButtonElement>('btn-settings-menu');
  private readonly menuStars = byId<HTMLElement>('menu-stars');
  private readonly menuHighscore = byId<HTMLElement>('menu-highscore');

  // Level select
  private readonly btnLevelsBack = byId<HTMLButtonElement>('btn-levels-back');
  private readonly levelsTotal = byId<HTMLElement>('levels-total');
  private readonly levelGrid = byId<HTMLElement>('level-grid');

  // How to play
  private readonly btnHowtoBack = byId<HTMLButtonElement>('btn-howto-back');

  // Settings
  private readonly btnSettingsBack = byId<HTMLButtonElement>('btn-settings-back');
  private readonly settingsBackLabel = byId<HTMLElement>('settings-back-label');
  private readonly musicInput = byId<HTMLInputElement>('set-music');
  private readonly sfxInput = byId<HTMLInputElement>('set-sfx');
  private readonly musicVol = byId<HTMLInputElement>('set-music-vol');
  private readonly sfxVol = byId<HTMLInputElement>('set-sfx-vol');
  private readonly shakeInput = byId<HTMLInputElement>('set-shake');
  private readonly motionInput = byId<HTMLInputElement>('set-motion');
  private readonly btnReset = byId<HTMLButtonElement>('btn-reset-progress');
  private readonly resetLabel = byId<HTMLElement>('reset-label');
  private readonly settingsNote = byId<HTMLElement>('settings-note');

  // Pause
  private readonly btnResume = byId<HTMLButtonElement>('btn-resume');
  private readonly btnRestart = byId<HTMLButtonElement>('btn-restart');
  private readonly btnPauseSettings = byId<HTMLButtonElement>('btn-pause-settings');
  private readonly btnQuit = byId<HTMLButtonElement>('btn-quit');
  private readonly pauseSub = byId<HTMLElement>('pause-sub');

  // Result
  private readonly resultCard = document.querySelector<HTMLElement>('.result-card')!;
  private readonly resultKicker = byId<HTMLElement>('result-kicker');
  private readonly resultTitle = byId<HTMLElement>('result-title');
  private readonly resultStars = byId<HTMLElement>('result-stars');
  private readonly resultMessage = byId<HTMLElement>('result-message');
  private readonly resultStats = byId<HTMLElement>('result-stats');
  private readonly resultBonus = byId<HTMLElement>('result-bonus');
  private readonly btnResultPrimary = byId<HTMLButtonElement>('btn-result-primary');
  private readonly btnResultSecondary = byId<HTMLButtonElement>('btn-result-secondary');
  private readonly btnResultTertiary = byId<HTMLButtonElement>('btn-result-tertiary');
  private readonly btnResultShare = byId<HTMLButtonElement>('btn-result-share');
  private readonly shareLabel = byId<HTMLElement>('share-label');

  // HUD
  private readonly muteBtn = byId<HTMLButtonElement>('mute-btn');
  private readonly muteUse = this.muteBtn.querySelector('use')!;
  private readonly pauseBtn = byId<HTMLButtonElement>('pause-btn');
  private readonly scoreEl = byId<HTMLElement>('score');
  private readonly comboEl = byId<HTMLElement>('combo-chip');
  private readonly waveChip = byId<HTMLElement>('wave-chip');
  private readonly coopChip = byId<HTMLElement>('coop-chip');
  private readonly heartsEl = byId<HTMLElement>('hearts');
  private readonly buffsEl = byId<HTMLElement>('buffs');
  private readonly worldDot = byId<HTMLElement>('world-dot');
  private readonly worldName = byId<HTMLElement>('world-name');
  private readonly levelLabel = byId<HTMLElement>('level-label');
  private readonly bossBar = byId<HTMLElement>('boss-bar');
  private readonly bossName = byId<HTMLElement>('boss-name');
  private readonly bossFill = byId<HTMLElement>('boss-fill');
  private readonly bossTrack = byId<HTMLElement>('boss-track');
  private readonly hintEl = byId<HTMLElement>('hint');

  private settings: Settings = { ...DEFAULT_SETTINGS };
  private settingsReturn: SettingsReturn = 'menu';
  private resetArmed = false;
  private resetTimer: number | null = null;
  private resultActions: { primary: () => void; secondary: () => void; tertiary: () => void } | null =
    null;
  private shareText = '';
  private shareTimer: number | null = null;

  // HUD signatures keep per-frame DOM writes to a minimum.
  private heartSig = '';
  private buffKindsSig = '';
  private buffRefs: BuffRef[] = [];
  private scoreSig = '';
  private comboSig = '';
  private waveSig = '';
  private coopSig = false;
  private bossSig = '';
  private bossPctSig = '';
  private muteSig = '';

  constructor(bindings: UIBindings) {
    this.b = bindings;

    document.querySelectorAll<HTMLElement>('.screen').forEach((el) => {
      const name = el.dataset.screen as ScreenName | undefined;
      if (name) this.screens.set(name, el);
    });

    this.bindButtons();
    this.bindSettings();
    window.addEventListener('keydown', this.handleKeyDown);
  }

  get currentScreen(): ScreenName | null {
    return this.current;
  }

  // ------------------------------------------------------------- bindings

  private bindButtons(): void {
    const bind = (el: HTMLElement, fn: () => void): void => {
      el.addEventListener('click', () => {
        this.b.onUiSound();
        fn();
      });
    };

    bind(this.btnPlay, () => this.b.onPlay());
    bind(this.btnCoop, () => this.b.onCoop());
    bind(this.btnEndless, () => this.b.onEndless());
    bind(this.btnDaily, () => this.b.onDaily());
    bind(this.btnLevels, () => this.b.onLevels());
    bind(this.btnHowto, () => this.b.onHowTo());
    bind(this.btnSettingsMenu, () => this.openSettings('menu'));

    bind(this.btnLevelsBack, () => this.b.onShowMenu());
    bind(this.btnHowtoBack, () => this.b.onShowMenu());
    bind(this.btnSettingsBack, () => this.closeSettings());

    bind(this.btnResume, () => this.b.onResume());
    bind(this.btnRestart, () => this.b.onRestart());
    bind(this.btnPauseSettings, () => this.openSettings('pause'));
    bind(this.btnQuit, () => this.b.onQuit());

    bind(this.btnResultPrimary, () => this.resultActions?.primary());
    bind(this.btnResultSecondary, () => this.resultActions?.secondary());
    bind(this.btnResultTertiary, () => this.resultActions?.tertiary());
    this.btnResultShare.addEventListener('click', () => {
      this.b.onUiSound();
      this.handleShare();
    });

    bind(this.pauseBtn, () => this.b.onPause());
    bind(this.muteBtn, () => this.b.onToggleMute());
    bind(this.btnReset, () => this.handleResetClick());
  }

  private bindSettings(): void {
    const checkboxes = [this.musicInput, this.sfxInput, this.shakeInput, this.motionInput];
    for (const input of checkboxes) input.addEventListener('change', () => this.emitSettings());
    for (const input of [this.musicVol, this.sfxVol]) {
      input.addEventListener('input', () => this.emitSettings());
    }
  }

  private emitSettings(): void {
    this.settings = {
      ...this.settings,
      music: this.musicInput.checked,
      sfx: this.sfxInput.checked,
      musicVolume: Number(this.musicVol.value) / 100,
      sfxVolume: Number(this.sfxVol.value) / 100,
      reduceMotion: this.motionInput.checked,
      screenShake: this.shakeInput.checked,
    };
    this.b.onSettingsChanged({ ...this.settings });
  }

  syncSettings(settings: Settings): void {
    this.settings = { ...settings };
    this.musicInput.checked = settings.music;
    this.sfxInput.checked = settings.sfx;
    this.musicVol.value = String(Math.round(settings.musicVolume * 100));
    this.sfxVol.value = String(Math.round(settings.sfxVolume * 100));
    this.motionInput.checked = settings.reduceMotion;
    this.shakeInput.checked = settings.screenShake;
  }

  private handleResetClick(): void {
    if (!this.resetArmed) {
      this.resetArmed = true;
      this.btnReset.classList.add('is-armed');
      this.resetLabel.textContent = 'Tap again to erase';
      this.settingsNote.textContent = NOTE_ARMED;
      this.settingsNote.style.color = '#ffb7cc';
      if (this.resetTimer !== null) window.clearTimeout(this.resetTimer);
      this.resetTimer = window.setTimeout(() => this.resetResetState(), 3500);
      return;
    }
    if (this.resetTimer !== null) {
      window.clearTimeout(this.resetTimer);
      this.resetTimer = null;
    }
    this.resetArmed = false;
    this.btnReset.classList.remove('is-armed');
    this.resetLabel.textContent = 'Reset progress';
    this.b.onResetProgress();
    this.settingsNote.textContent = NOTE_RESET;
    this.settingsNote.style.color = '#8dffb0';
  }

  private resetResetState(): void {
    if (this.resetTimer !== null) {
      window.clearTimeout(this.resetTimer);
      this.resetTimer = null;
    }
    this.resetArmed = false;
    this.btnReset.classList.remove('is-armed');
    this.resetLabel.textContent = 'Reset progress';
    this.settingsNote.textContent = NOTE_DEFAULT;
    this.settingsNote.style.color = '';
  }

  // ---------------------------------------------------------- screen flow

  show(screen: ScreenName | null): void {
    this.current = screen;
    for (const [name, el] of this.screens) el.hidden = name !== screen;

    if (!screen) {
      delete document.body.dataset.screen;
      const active = document.activeElement as HTMLElement | null;
      active?.blur?.();
      return;
    }

    const container = this.screens.get(screen);
    if (!container) return;
    document.body.dataset.screen = screen;
    container.scrollTop = 0;

    let target: HTMLElement | null = null;
    if (screen === 'levels') {
      target = this.levelGrid.querySelector<HTMLElement>('.level-card:not(:disabled)');
    } else if (screen === 'pause') {
      target = this.btnResume;
    } else if (screen === 'result') {
      target = this.btnResultPrimary;
    } else if (screen === 'menu') {
      target = this.btnPlay;
    }
    if (!target) {
      target = container.querySelector<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), [href]',
      );
    }
    target?.focus({ preventScroll: true });
  }

  openSettings(returnTo: SettingsReturn): void {
    this.settingsReturn = returnTo;
    this.settingsBackLabel.textContent = returnTo === 'pause' ? 'Back to Pause' : 'Back to Menu';
    this.resetResetState();
    this.show('settings');
  }

  private closeSettings(): void {
    if (this.settingsReturn === 'pause') {
      this.show('pause');
    } else {
      this.b.onShowMenu();
    }
  }

  handleBack(): boolean {
    if (this.current === null) return false;
    if (this.current === 'settings') {
      this.closeSettings();
      return true;
    }
    if (this.current === 'levels' || this.current === 'howto') {
      this.b.onShowMenu();
      return true;
    }
    if (this.current === 'pause') {
      this.b.onResume();
      return true;
    }
    if (this.current === 'menu') return false;
    return true;
  }

  private handleKeyDown = (event: KeyboardEvent): void => {
    if (this.current === null) return;

    if (event.code === 'Escape' || (event.code === 'KeyP' && this.current === 'pause')) {
      if (!event.repeat) {
        event.preventDefault();
        this.handleBack();
      }
      return;
    }

    if (event.code !== 'Tab') return;
    const container = this.screens.get(this.current);
    if (!container) return;
    const focusables = Array.from(
      container.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), [href], select, textarea',
      ),
    ).filter((el) => el.getClientRects().length > 0);
    if (focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || !container.contains(active))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || !container.contains(active))) {
      event.preventDefault();
      first.focus();
    }
  };

  // ------------------------------------------------------------ renderers

  /** Tiny bounce animation for HUD numbers; skipped when reduced motion is requested. */
  private pop(el: HTMLElement, peak: number, duration: number): void {
    if (this.settings.reduceMotion) return;
    if (document.body.classList.contains('reduce-motion')) return;
    if (typeof el.animate !== 'function') return;
    el.animate(
      [{ transform: 'scale(1)' }, { transform: `scale(${peak})` }, { transform: 'scale(1)' }],
      { duration, easing: 'cubic-bezier(0.22, 1.4, 0.36, 1)' },
    );
  }

  renderMenu(save: SaveData): void {
    const total = totalStars(save);
    this.menuStars.textContent = `${total} / ${TOTAL_STARS} stars`;
    this.menuHighscore.textContent = `High score ${formatNumber(save.highScore)}`;
    const started = hasProgress(save);
    const index = Math.min(save.unlockedLevel, LEVELS.length - 1);
    const def = getLevel(index);
    this.playLabel.textContent = started ? 'Continue Adventure' : 'Start Adventure';
    this.playSub.textContent = `Level ${def.id} · ${def.name}`;
    this.coopSub.textContent = `P1 WASD + Space · P2 Arrows + Enter`;
    this.endlessBest.textContent =
      save.endlessBest > 0 ? `Best ${formatNumber(save.endlessBest)}` : 'How long can you last?';
    const today = dayKey();
    if (save.dailyDate === today && save.dailyBest > 0) {
      this.dailyInfo.textContent = `Today's best ${formatNumber(save.dailyBest)} · ${save.dailyStreak}-day streak`;
    } else if (save.dailyStreak > 0) {
      this.dailyInfo.textContent = `Keep your ${save.dailyStreak}-day streak alive!`;
    } else {
      this.dailyInfo.textContent = 'A fresh seeded arena every day';
    }
  }

  renderLevels(save: SaveData): void {
    this.levelsTotal.textContent = `${totalStars(save)} / ${TOTAL_STARS}`;
    this.levelGrid.replaceChildren();

    LEVELS.forEach((def, index) => {
      const world = WORLDS[def.world] ?? WORLDS[0];
      const unlocked = isLevelUnlocked(save, index);
      const stars = save.stars[String(def.id)] ?? 0;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'level-card';
      card.style.setProperty('--wc', world.accent);

      if (def.bossName) {
        const badge = document.createElement('span');
        badge.className = 'level-boss';
        badge.append(makeIcon('i-crown'), 'BOSS');
        card.appendChild(badge);
      }

      const num = document.createElement('span');
      num.className = 'level-num';
      num.textContent = `LEVEL ${String(def.id).padStart(2, '0')}`;
      const worldEl = document.createElement('span');
      worldEl.className = 'level-world';
      worldEl.textContent = world.name;
      const name = document.createElement('strong');
      name.className = 'level-name';
      name.textContent = def.name;
      card.append(num, worldEl, name);

      if (unlocked) {
        const starRow = document.createElement('span');
        starRow.className = 'level-stars';
        for (let i = 0; i < 3; i++) {
          starRow.appendChild(makeIcon('i-star', i < stars ? '' : 'star-off'));
        }
        card.appendChild(starRow);
        card.setAttribute(
          'aria-label',
          `Level ${def.id}: ${def.name}${def.bossName ? ', boss level' : ''}, ${stars} of 3 stars earned`,
        );
        card.addEventListener('click', () => {
          this.b.onUiSound();
          this.b.onPickLevel(index);
        });
      } else {
        card.disabled = true;
        const lock = document.createElement('span');
        lock.className = 'level-lock';
        lock.append(makeIcon('i-lock'), 'Locked');
        card.appendChild(lock);
        card.setAttribute('aria-label', `Level ${def.id}: ${def.name}, locked`);
      }

      this.levelGrid.appendChild(card);
    });
  }

  private resetShareLabel(): void {
    if (this.shareTimer !== null) {
      window.clearTimeout(this.shareTimer);
      this.shareTimer = null;
    }
    this.shareLabel.textContent = 'Share result';
  }

  private handleShare(): void {
    const text = this.shareText;
    if (!text) return;
    const settle = (ok: boolean): void => {
      this.shareLabel.textContent = ok ? 'Copied!' : 'Copy failed';
      if (this.shareTimer !== null) window.clearTimeout(this.shareTimer);
      this.shareTimer = window.setTimeout(() => this.resetShareLabel(), 1800);
    };
    const fallback = (): void => {
      try {
        const area = document.createElement('textarea');
        area.value = text;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        const ok = document.execCommand('copy');
        area.remove();
        settle(ok);
      } catch {
        settle(false);
      }
    };
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(() => settle(true)).catch(fallback);
    } else {
      fallback();
    }
  }

  renderResult(view: ResultView): void {
    const { result, levelIndex, isFinal } = view;
    const isEndless = result.mode === 'endless';
    const isDaily = result.mode === 'daily';
    this.resetShareLabel();
    this.resultCard.classList.toggle('is-endless', isEndless);
    this.resultCard.classList.toggle('is-daily', isDaily);
    this.resultCard.classList.toggle('is-lost', isEndless || isDaily ? !isDaily : !result.won);
    this.resultStars.replaceChildren();
    this.resultStars.hidden = false;

    if (isDaily) {
      this.resultStars.hidden = true;
      const wavesWord = result.wavesCleared === 1 ? 'wave' : 'waves';
      this.resultKicker.textContent = `Daily Challenge · ${view.dailyDate}`;
      this.resultTitle.textContent = view.newBestScore ? 'New Daily Best!' : 'Daily Run Complete!';
      this.resultMessage.textContent = view.newBestScore
        ? `You cleared ${result.wavesCleared} ${wavesWord} in today's arena!`
        : `You cleared ${result.wavesCleared} ${wavesWord}. Today's best: ${formatNumber(view.dailyBest)}.`;
      this.shareText = `I scored ${formatNumber(result.score)} on today's Daily Challenge in Tank Battle: Blueberry Blast with a ${view.dailyStreak}-day streak!`;
      this.resultStats.replaceChildren(
        statCell('Score', formatNumber(result.score), view.newBestScore ? 'New best!' : undefined),
        statCell('Waves cleared', String(result.wavesCleared), `Reached wave ${result.wave}`),
        statCell('Enemies popped', String(result.kills)),
        statCell(
          'Streak',
          `${view.dailyStreak} ${view.dailyStreak === 1 ? 'day' : 'days'}`,
          view.dailyContinued ? 'Streak extended!' : 'Play tomorrow to keep it',
          view.dailyContinued,
          view.dailyContinued,
        ),
      );
      const streakNote =
        view.dailyStreak > 1
          ? `${view.dailyStreak}-day streak — keep it going!`
          : 'Come back tomorrow for a fresh arena.';
      this.resultBonus.innerHTML = view.newBestScore
        ? `New daily record <b>${formatNumber(result.score)}</b> · ${streakNote}`
        : `Best today <b>${formatNumber(view.dailyBest)}</b> · ${streakNote}`;
      this.btnResultPrimary.textContent = 'Try Again';
      this.btnResultSecondary.textContent = 'Level Select';
      this.btnResultTertiary.textContent = 'Quit to Menu';
      this.resultActions = {
        primary: () => this.b.onRetry(),
        secondary: () => this.b.onLevels(),
        tertiary: () => this.b.onQuit(),
      };
      return;
    }

    if (isEndless) {
      this.resultStars.hidden = true;
      this.resultKicker.textContent = 'Endless Survival';
      this.resultTitle.textContent = view.newBestScore ? 'New Best Run!' : 'Run Over!';
      const wavesWord = result.wavesCleared === 1 ? 'wave' : 'waves';
      this.resultMessage.textContent = view.newBestScore
        ? `You held the arena for ${result.wavesCleared} ${wavesWord}!`
        : `You held the arena for ${result.wavesCleared} ${wavesWord}. Best run: ${formatNumber(view.endlessBest)}.`;
      this.shareText = `I survived ${result.wavesCleared} waves and scored ${formatNumber(result.score)} in Endless Survival in Tank Battle: Blueberry Blast!`;
      this.resultStats.replaceChildren(
        statCell(
          'Score',
          formatNumber(result.score),
          view.newBestScore ? 'New best!' : undefined,
        ),
        statCell(
          'Waves cleared',
          String(result.wavesCleared),
          `Reached wave ${result.wave}`,
        ),
        statCell('Enemies popped', String(result.kills)),
        statCell('Time', `${result.elapsed.toFixed(1)}s`),
      );
      this.resultBonus.innerHTML = view.newBestScore
        ? `New endless record <b>${formatNumber(result.score)}</b>!`
        : `Best run <b>${formatNumber(view.endlessBest)}</b> — can you beat it?`;
      this.btnResultPrimary.textContent = 'Try Again';
      this.btnResultSecondary.textContent = 'Level Select';
      this.btnResultTertiary.textContent = 'Quit to Menu';
      this.resultActions = {
        primary: () => this.b.onRetry(),
        secondary: () => this.b.onLevels(),
        tertiary: () => this.b.onQuit(),
      };
      return;
    }

    const def = getLevel(levelIndex);
    this.shareText = result.won
      ? `I cleared Level ${def.id} · ${def.name} with ${result.stars}/3 stars and ${formatNumber(result.score)} points in Tank Battle: Blueberry Blast!`
      : `I'm training to become a Blueberry Blast ace — ${result.kills}/${result.totalEnemies} enemies popped and ${formatNumber(result.score)} points!`;

    if (result.won) {
      this.resultKicker.textContent = isFinal
        ? view.coop
          ? 'Co-op Campaign Complete'
          : 'Campaign Complete'
        : `${view.coop ? 'Co-op · ' : ''}Level ${def.id} Complete`;
      this.resultTitle.textContent = isFinal ? 'Arena Champion!' : 'Arena Cleared!';
      for (let i = 0; i < 3; i++) {
        const star = document.createElement('span');
        star.className = i < result.stars ? 'star is-earned' : 'star';
        star.appendChild(makeIcon('i-star'));
        this.resultStars.appendChild(star);
      }
      this.resultStars.setAttribute('aria-label', `${result.stars} of 3 stars earned`);

      const messages = [
        'Sweet win! Grab two more stars next time.',
        'Awesome! Smooth blue tank driving.',
        "Perfect run! You're a Blast Ace!",
      ];
      let message = messages[Math.max(0, Math.min(2, result.stars - 1))];
      if (view.newBestStars) message += ' New star record!';
      this.resultMessage.textContent = message;

      const underPar = result.elapsed <= def.parTime;
      this.resultStats.replaceChildren(
        statCell(
          'Score',
          formatNumber(result.score),
          view.newBestScore ? 'New best!' : undefined,
        ),
        statCell(
          'Time',
          `${result.elapsed.toFixed(1)}s`,
          underPar ? 'Under par!' : `Par ${def.parTime}s`,
          underPar,
          underPar,
        ),
        statCell(
          'Hearts lost',
          String(result.heartsLost),
          result.heartsLost === 0 ? 'Flawless!' : undefined,
          result.heartsLost === 0,
          result.heartsLost === 0,
        ),
        statCell('Max combo', `${result.maxCombo}`, result.maxCombo > 1 ? 'in a row' : undefined),
      );

      const bonuses: string[] = [];
      if (result.noDamageBonus > 0) {
        bonuses.push(`No-damage bonus <b>+${result.noDamageBonus}</b>`);
      }
      if (result.timeBonus > 0) {
        bonuses.push(`Time bonus <b>+${result.timeBonus}</b>`);
      }
      if (result.waveBonus > 0) {
        bonuses.push(`Wave bonus <b>+${result.waveBonus}</b>`);
      }
      this.resultBonus.innerHTML = bonuses.length
        ? bonuses.join(' · ')
        : 'Clear faster and without damage for bonus points!';

      if (isFinal) {
        this.btnResultPrimary.textContent = 'Level Select';
        this.btnResultSecondary.textContent = 'Replay Finale';
        this.btnResultTertiary.textContent = 'Quit to Menu';
        this.resultActions = {
          primary: () => this.b.onLevels(),
          secondary: () => this.b.onRestart(),
          tertiary: () => this.b.onQuit(),
        };
      } else {
        const next = getLevel(levelIndex + 1);
        this.btnResultPrimary.textContent = `Next: Level ${next.id}`;
        this.btnResultSecondary.textContent = 'Replay Level';
        this.btnResultTertiary.textContent = 'Level Select';
        this.resultActions = {
          primary: () => this.b.onNext(),
          secondary: () => this.b.onRestart(),
          tertiary: () => this.b.onLevels(),
        };
      }
    } else {
      this.resultKicker.textContent = view.coop ? 'Co-op · Out of Hearts' : 'Out of Hearts';
      this.resultTitle.textContent = 'Tank Needs a Tune-Up';
      for (let i = 0; i < 3; i++) {
        const star = document.createElement('span');
        star.className = 'star';
        star.appendChild(makeIcon('i-star'));
        this.resultStars.appendChild(star);
      }
      this.resultStars.setAttribute('aria-label', 'No stars earned');
      this.resultMessage.textContent = 'Every ace tries again. You’ve got this!';
      this.resultStats.replaceChildren(
        statCell('Score', formatNumber(result.score)),
        statCell('Enemies popped', `${result.kills}/${result.totalEnemies}`),
        statCell('Time', `${result.elapsed.toFixed(1)}s`),
        statCell('Max combo', `${result.maxCombo}`),
      );
      const left = Math.max(0, result.totalEnemies - result.kills);
      this.resultBonus.textContent =
        left > 0
          ? `Almost there! ${left} enemy tank${left === 1 ? '' : 's'} left. Tip: hold FIRE and use blocks for cover.`
          : 'Tip: hold FIRE and use blocks for cover.';
      this.btnResultPrimary.textContent = 'Try Again';
      this.btnResultSecondary.textContent = 'Level Select';
      this.btnResultTertiary.textContent = 'Quit to Menu';
      this.resultActions = {
        primary: () => this.b.onRetry(),
        secondary: () => this.b.onLevels(),
        tertiary: () => this.b.onQuit(),
      };
    }
  }

  // ------------------------------------------------------------------ HUD

  resetHud(): void {
    this.heartSig = '';
    this.buffKindsSig = '';
    this.buffRefs = [];
    this.scoreSig = '';
    this.comboSig = '';
    this.waveSig = '';
    this.bossSig = '';
    this.bossPctSig = '';
    this.bossBar.hidden = true;
    this.comboEl.hidden = true;
    this.coopChip.hidden = true;
    this.coopSig = false;
  }

  setLevelHeader(levelIndex: number, mode: SimMode = 'campaign'): void {
    const def = getLevel(levelIndex);
    const world = WORLDS[def.world] ?? WORLDS[0];
    this.worldDot.style.background = world.accent;
    this.worldDot.style.boxShadow = `0 0 14px ${world.accent}`;
    if (mode === 'endless' || mode === 'daily') {
      const title = mode === 'daily' ? 'Daily Challenge' : 'Endless Survival';
      this.worldName.textContent = title;
      this.levelLabel.textContent = world.name;
      this.pauseSub.textContent = `${title} · ${world.name}`;
      return;
    }
    this.worldName.textContent = world.name;
    this.levelLabel.textContent = `Level ${def.id} · ${def.name}`;
    this.pauseSub.textContent = `Level ${def.id} · ${def.name}`;
  }

  updateHud(model: HudModel, muted: boolean): void {
    // Hearts.
    const slots = Math.max(START_HEARTS, model.hp);
    const heartSig = `${model.hp}/${slots}`;
    if (heartSig !== this.heartSig) {
      this.heartSig = heartSig;
      this.heartsEl.replaceChildren();
      for (let i = 0; i < slots; i++) {
        const heart = document.createElement('span');
        heart.className = i < model.hp ? 'heart' : 'heart is-empty';
        heart.appendChild(makeIcon('i-heart'));
        this.heartsEl.appendChild(heart);
      }
      this.heartsEl.classList.toggle('is-danger', model.hp === 1);
      this.heartsEl.setAttribute(
        'aria-label',
        model.hp === 1 ? '1 heart remaining' : `${model.hp} of ${slots} hearts`,
      );
    }

    // Buffs.
    const active: Array<{ kind: 'triple' | 'rapid' | 'shield'; time: number }> = [];
    if (model.triple > 0) active.push({ kind: 'triple', time: model.triple });
    if (model.rapid > 0) active.push({ kind: 'rapid', time: model.rapid });
    if (model.shield > 0) active.push({ kind: 'shield', time: model.shield });
    const kindsSig = active.map((a) => a.kind).join(',');
    if (kindsSig !== this.buffKindsSig) {
      this.buffKindsSig = kindsSig;
      this.buffsEl.replaceChildren();
      this.buffRefs = [];
      for (const entry of active) {
        const info = POWER_INFO[entry.kind];
        const chip = document.createElement('span');
        chip.className = 'buff-chip';
        chip.style.setProperty('--bc', info.color);
        const name = document.createElement('span');
        name.textContent = info.short.toUpperCase();
        const bar = document.createElement('span');
        bar.className = 'buff-bar';
        const fill = document.createElement('i');
        bar.appendChild(fill);
        const time = document.createElement('b');
        chip.append(name, bar, time);
        this.buffsEl.appendChild(chip);
        this.buffRefs.push({ fill, time, duration: info.duration });
      }
    }
    active.forEach((entry, index) => {
      const ref = this.buffRefs[index];
      if (!ref) return;
      const pct = Math.max(0, Math.min(100, (entry.time / ref.duration) * 100));
      ref.fill.style.width = `${pct.toFixed(1)}%`;
      const label = `${Math.ceil(entry.time)}s`;
      if (ref.time.textContent !== label) ref.time.textContent = label;
    });

    // Co-op indicator.
    const coop = Boolean(model.coop);
    if (coop !== this.coopSig) {
      this.coopSig = coop;
      this.coopChip.hidden = !coop;
    }

    // Wave indicator.
    const arcade = model.mode !== 'campaign';
    const waveLabel = arcade
      ? `WAVE ${model.wave}`
      : `WAVE ${model.wave}/${Math.max(1, model.totalWaves)}`;
    if (waveLabel !== this.waveSig) {
      this.waveSig = waveLabel;
      this.waveChip.textContent = waveLabel;
      this.waveChip.setAttribute(
        'aria-label',
        arcade
          ? `${model.mode === 'daily' ? 'Daily Challenge' : 'Endless Survival'}, wave ${model.wave}`
          : `Wave ${model.wave} of ${model.totalWaves}`,
      );
    }

    // Score + combo.
    const scoreText = formatNumber(model.score);
    if (scoreText !== this.scoreSig) {
      const hadScore = this.scoreSig !== '';
      this.scoreSig = scoreText;
      this.scoreEl.textContent = scoreText;
      if (hadScore) this.pop(this.scoreEl, 1.16, 190);
    }
    const comboSig = model.combo >= 2 ? `${model.combo}|${model.mult}` : '';
    if (comboSig !== this.comboSig) {
      this.comboSig = comboSig;
      if (comboSig) {
        this.comboEl.hidden = false;
        this.comboEl.textContent = `COMBO ${formatMult(model.mult)}`;
        this.pop(this.comboEl, 1.24, 220);
      } else {
        this.comboEl.hidden = true;
      }
    }

    // Boss bar.
    const bossSig = model.boss ? `${model.boss.name}|${model.boss.enraged ? '1' : '0'}` : '';
    if (bossSig !== this.bossSig) {
      this.bossSig = bossSig;
      this.bossPctSig = '';
      if (model.boss) {
        this.bossBar.hidden = false;
        this.bossName.textContent = model.boss.name;
        this.bossBar.classList.toggle('is-enraged', model.boss.enraged);
      } else {
        this.bossBar.hidden = true;
      }
    }
    if (model.boss) {
      const pct = Math.max(0, Math.min(100, (model.boss.hp / model.boss.maxHp) * 100));
      const pctSig = `${pct.toFixed(1)}|${model.boss.enraged ? '1' : '0'}`;
      if (pctSig !== this.bossPctSig) {
        this.bossPctSig = pctSig;
        this.bossFill.style.width = `${pct.toFixed(1)}%`;
        this.bossTrack.setAttribute('aria-valuenow', String(Math.round(pct)));
      }
    }

    // Mute state.
    const muteSig = muted ? 'muted' : 'on';
    if (muteSig !== this.muteSig) {
      this.muteSig = muteSig;
      this.muteBtn.classList.toggle('is-muted', muted);
      const label = muted ? 'Unmute sound' : 'Mute sound';
      this.muteBtn.setAttribute('aria-label', label);
      this.muteBtn.title = label;
      this.muteUse.setAttribute('href', muted ? '#i-sound-off' : '#i-sound-on');
    }
  }

  showHint(text: string): void {
    this.hintEl.textContent = text;
    this.hintEl.hidden = false;
  }

  hideHint(): void {
    this.hintEl.hidden = true;
  }
}