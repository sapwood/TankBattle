import { LEVELS } from './levels';

export const SAVE_KEY = 'neonTankArena.save.v2';
export const LEGACY_KEY = 'tankSave';

export interface Settings {
  music: boolean;
  sfx: boolean;
  musicVolume: number;
  sfxVolume: number;
  reduceMotion: boolean;
  screenShake: boolean;
}

export interface SaveData {
  version: 2;
  /** Zero-based index of the furthest unlocked level. */
  unlockedLevel: number;
  stars: Record<string, number>;
  bestScores: Record<string, number>;
  highScore: number;
  /** Best score in Endless Survival on this device. */
  endlessBest: number;
  tutorialSeen: boolean;
  settings: Settings;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface RecordOutcome {
  save: SaveData;
  newBestStars: boolean;
  newBestScore: boolean;
  unlockedNew: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  music: true,
  sfx: true,
  musicVolume: 0.55,
  sfxVolume: 0.8,
  reduceMotion: false,
  screenShake: true,
};

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function defaultSave(): SaveData {
  return {
    version: 2,
    unlockedLevel: 0,
    stars: {},
    bestScores: {},
    highScore: 0,
    endlessBest: 0,
    tutorialSeen: false,
    settings: { ...DEFAULT_SETTINGS },
  };
}

export function sanitizeSettings(raw: unknown): Settings {
  const r = asRecord(raw);
  return {
    music: typeof r.music === 'boolean' ? r.music : DEFAULT_SETTINGS.music,
    sfx: typeof r.sfx === 'boolean' ? r.sfx : DEFAULT_SETTINGS.sfx,
    musicVolume: clampNumber(r.musicVolume, 0, 1, DEFAULT_SETTINGS.musicVolume),
    sfxVolume: clampNumber(r.sfxVolume, 0, 1, DEFAULT_SETTINGS.sfxVolume),
    reduceMotion: typeof r.reduceMotion === 'boolean' ? r.reduceMotion : DEFAULT_SETTINGS.reduceMotion,
    screenShake: typeof r.screenShake === 'boolean' ? r.screenShake : DEFAULT_SETTINGS.screenShake,
  };
}

function sanitizeValueRecord(raw: unknown, maxValue: number): Record<string, number> {
  const r = asRecord(raw);
  const out: Record<string, number> = {};
  for (const level of LEVELS) {
    const key = String(level.id);
    const value = r[key];
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
      out[key] = Math.min(maxValue, Math.round(value));
    }
  }
  return out;
}

export function sanitizeSave(raw: unknown): SaveData {
  const r = asRecord(raw);
  const save = defaultSave();
  save.settings = sanitizeSettings(r.settings);
  save.stars = sanitizeValueRecord(r.stars, 3);
  save.bestScores = sanitizeValueRecord(r.bestScores, Number.MAX_SAFE_INTEGER);
  save.highScore = Math.round(clampNumber(r.highScore, 0, Number.MAX_SAFE_INTEGER, 0));
  save.endlessBest = Math.round(clampNumber(r.endlessBest, 0, Number.MAX_SAFE_INTEGER, 0));
  save.unlockedLevel = Math.round(clampNumber(r.unlockedLevel, 0, LEVELS.length - 1, 0));
  save.tutorialSeen = typeof r.tutorialSeen === 'boolean' ? r.tutorialSeen : false;

  // Keep unlocked progression consistent with earned stars.
  for (const level of LEVELS) {
    if ((save.stars[String(level.id)] ?? 0) > 0) {
      const index = level.id - 1;
      save.unlockedLevel = Math.max(save.unlockedLevel, Math.min(LEVELS.length - 1, index + 1));
    }
  }
  return save;
}

/** Migrate the original single-file game's save format ({ level, best }). */
export function migrateLegacySave(raw: unknown, base: SaveData = defaultSave()): SaveData {
  const r = asRecord(raw);
  const save = sanitizeSave(base);
  const best = asRecord(r.best);
  let migratedAny = false;
  for (const level of LEVELS) {
    const value = best[String(level.id)];
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
      save.stars[String(level.id)] = Math.max(save.stars[String(level.id)] ?? 0, Math.min(3, Math.round(value)));
      migratedAny = true;
    }
  }
  const legacyLevel = typeof r.level === 'number' && Number.isFinite(r.level) ? Math.round(r.level) : 1;
  if (legacyLevel > 1 || migratedAny) {
    const unlocked = Math.max(0, Math.min(LEVELS.length - 1, legacyLevel - 1));
    save.unlockedLevel = Math.max(save.unlockedLevel, unlocked);
    save.tutorialSeen = true;
  }
  return save;
}

function defaultStorage(): StorageLike | null {
  try {
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    // Storage can be blocked by privacy settings; the game still works for the session.
  }
  return null;
}

function parseJson(text: string | null): unknown {
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

export function loadSave(storage?: StorageLike | null): SaveData {
  const store = storage === undefined ? defaultStorage() : storage;
  if (!store) return defaultSave();

  const rawMain = parseJson(store.getItem(SAVE_KEY));
  if (rawMain) return sanitizeSave(rawMain);

  const rawLegacy = parseJson(store.getItem(LEGACY_KEY));
  if (rawLegacy) {
    const migrated = migrateLegacySave(rawLegacy);
    persistSave(migrated, store);
    return migrated;
  }
  return defaultSave();
}

export function persistSave(save: SaveData, storage?: StorageLike | null): boolean {
  const store = storage === undefined ? defaultStorage() : storage;
  if (!store) return false;
  try {
    store.setItem(SAVE_KEY, JSON.stringify(save));
    return true;
  } catch {
    return false;
  }
}

export function totalStars(save: SaveData): number {
  let total = 0;
  for (const level of LEVELS) total += save.stars[String(level.id)] ?? 0;
  return total;
}

export function hasProgress(save: SaveData): boolean {
  return save.unlockedLevel > 0 || totalStars(save) > 0;
}

export function isLevelUnlocked(save: SaveData, levelIndex: number): boolean {
  return levelIndex >= 0 && levelIndex <= save.unlockedLevel;
}

export function recordResult(
  save: SaveData,
  levelIndex: number,
  stars: number,
  score: number,
  won: boolean,
): RecordOutcome {
  const next: SaveData = {
    ...save,
    stars: { ...save.stars },
    bestScores: { ...save.bestScores },
    settings: { ...save.settings },
  };
  const outcome: RecordOutcome = {
    save: next,
    newBestStars: false,
    newBestScore: false,
    unlockedNew: false,
  };
  if (!won || levelIndex < 0 || levelIndex >= LEVELS.length) return outcome;

  const key = String(LEVELS[levelIndex].id);
  const clampedStars = Math.max(1, Math.min(3, Math.round(stars)));
  const prevStars = next.stars[key] ?? 0;
  if (clampedStars > prevStars) {
    next.stars[key] = clampedStars;
    outcome.newBestStars = true;
  }

  const cleanScore = Math.max(0, Math.round(score));
  const prevScore = next.bestScores[key] ?? 0;
  if (cleanScore > prevScore) {
    next.bestScores[key] = cleanScore;
    outcome.newBestScore = true;
  }
  if (cleanScore > next.highScore) next.highScore = cleanScore;

  const nextUnlocked = Math.min(LEVELS.length - 1, levelIndex + 1);
  if (nextUnlocked > next.unlockedLevel) {
    next.unlockedLevel = nextUnlocked;
    outcome.unlockedNew = true;
  }
  if (levelIndex >= LEVELS.length - 1) {
    next.unlockedLevel = LEVELS.length - 1;
  }
  return outcome;
}

export interface EndlessOutcome {
  save: SaveData;
  newBest: boolean;
  best: number;
}

/** Records an Endless Survival run, keeping the best score on this device. */
export function recordEndlessResult(save: SaveData, score: number): EndlessOutcome {
  const next: SaveData = {
    ...save,
    stars: { ...save.stars },
    bestScores: { ...save.bestScores },
    settings: { ...save.settings },
  };
  const cleanScore = Math.max(0, Math.round(score));
  const newBest = cleanScore > next.endlessBest;
  if (newBest) next.endlessBest = cleanScore;
  if (cleanScore > next.highScore) next.highScore = cleanScore;
  return { save: next, newBest, best: next.endlessBest };
}

export function resetProgress(save: SaveData): SaveData {
  return {
    ...defaultSave(),
    settings: { ...save.settings },
  };
}