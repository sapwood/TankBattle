import { describe, expect, it } from 'vitest';
import { LEVELS } from '../src/game/levels';
import {
  DEFAULT_SETTINGS,
  LEGACY_KEY,
  SAVE_KEY,
  dailySeed,
  dayKey,
  defaultSave,
  hasProgress,
  isLevelUnlocked,
  loadSave,
  migrateLegacySave,
  persistSave,
  previousDayKey,
  recordDailyResult,
  recordEndlessResult,
  recordResult,
  seededRng,
  resetProgress,
  sanitizeSave,
  sanitizeSettings,
  totalStars,
  type StorageLike,
} from '../src/game/save';

class MemoryStorage implements StorageLike {
  data = new Map<string, string>();

  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
}

describe('save data', () => {
  it('returns defaults when storage is empty or unavailable', () => {
    const fresh = loadSave(new MemoryStorage());
    expect(fresh.version).toBe(2);
    expect(fresh.unlockedLevel).toBe(0);
    expect(fresh.stars).toEqual({});
    expect(fresh.endlessBest).toBe(0);
    expect(fresh.settings).toEqual(DEFAULT_SETTINGS);
    expect(hasProgress(fresh)).toBe(false);
    expect(totalStars(fresh)).toBe(0);

    const noStorage = loadSave(null);
    expect(noStorage.unlockedLevel).toBe(0);
  });

  it('survives corrupt JSON and clamps out-of-range values', () => {
    const store = new MemoryStorage();
    store.setItem(SAVE_KEY, '{not valid json');
    expect(loadSave(store).unlockedLevel).toBe(0);

    store.setItem(
      SAVE_KEY,
      JSON.stringify({
        version: 99,
        unlockedLevel: 500,
        stars: { '1': 99, '2': -4, '3': 2.6, '999': 3, bogus: 3 },
        bestScores: { '1': 1234.7, '2': 'nope' },
        highScore: -10,
        endlessBest: 4321.6,
        settings: { music: 'yes', musicVolume: 4, sfxVolume: -2 },
      }),
    );
    const loaded = loadSave(store);
    expect(loaded.unlockedLevel).toBe(LEVELS.length - 1);
    expect(loaded.stars).toEqual({ '1': 3, '3': 3 });
    expect(loaded.bestScores).toEqual({ '1': 1235 });
    expect(loaded.highScore).toBe(0);
    expect(loaded.endlessBest).toBe(4322);
    expect(loaded.settings.music).toBe(true);
    expect(loaded.settings.musicVolume).toBe(1);
    expect(loaded.settings.sfxVolume).toBe(0);
  });

  it('migrates the original prototype save format', () => {
    const store = new MemoryStorage();
    store.setItem(LEGACY_KEY, JSON.stringify({ level: 4, best: { '1': 3, '2': 2, '3': 1 } }));
    const loaded = loadSave(store);
    expect(loaded.stars).toEqual({ '1': 3, '2': 2, '3': 1 });
    expect(loaded.unlockedLevel).toBe(3);
    expect(loaded.tutorialSeen).toBe(true);
    expect(store.getItem(SAVE_KEY)).not.toBeNull();

    const migrated = migrateLegacySave({ level: 50, best: { '12': 9 } });
    expect(migrated.unlockedLevel).toBe(LEVELS.length - 1);
    expect(migrated.stars['12']).toBe(3);
  });

  it('records wins, bests, unlocks, and ignores losses', () => {
    const base = defaultSave();
    const first = recordResult(base, 0, 2, 500, true);
    expect(first.newBestStars).toBe(true);
    expect(first.newBestScore).toBe(true);
    expect(first.unlockedNew).toBe(true);
    expect(first.save.stars['1']).toBe(2);
    expect(first.save.bestScores['1']).toBe(500);
    expect(first.save.highScore).toBe(500);
    expect(first.save.unlockedLevel).toBe(1);
    expect(isLevelUnlocked(first.save, 1)).toBe(true);
    expect(isLevelUnlocked(first.save, 2)).toBe(false);
    expect(hasProgress(first.save)).toBe(true);

    const worse = recordResult(first.save, 0, 1, 400, true);
    expect(worse.newBestStars).toBe(false);
    expect(worse.newBestScore).toBe(false);
    expect(worse.unlockedNew).toBe(false);
    expect(worse.save.stars['1']).toBe(2);
    expect(worse.save.bestScores['1']).toBe(500);

    const better = recordResult(worse.save, 0, 3, 900, true);
    expect(better.newBestStars).toBe(true);
    expect(better.newBestScore).toBe(true);
    expect(better.save.stars['1']).toBe(3);
    expect(better.save.highScore).toBe(900);

    const lost = recordResult(better.save, 1, 3, 9999, false);
    expect(lost.newBestStars).toBe(false);
    expect(lost.save.stars['2']).toBeUndefined();
    expect(lost.save.unlockedLevel).toBe(1);

    let save = lost.save;
    for (let i = 1; i < LEVELS.length; i++) save = recordResult(save, i, 1, 100, true).save;
    expect(save.unlockedLevel).toBe(LEVELS.length - 1);
    expect(totalStars(save)).toBe(14);
  });

  it('persists and reloads the full save', () => {
    const store = new MemoryStorage();
    const outcome = recordResult(defaultSave(), 4, 3, 2222, true);
    expect(persistSave(outcome.save, store)).toBe(true);
    const loaded = loadSave(store);
    expect(loaded.stars['5']).toBe(3);
    expect(loaded.bestScores['5']).toBe(2222);
    expect(loaded.unlockedLevel).toBe(5);
    expect(loaded.highScore).toBe(2222);
  });

  it('resets progress while keeping settings', () => {
    const save = sanitizeSave({
      unlockedLevel: 7,
      stars: { '1': 3, '2': 2 },
      bestScores: { '1': 1200 },
      highScore: 1200,
      tutorialSeen: true,
      settings: { ...DEFAULT_SETTINGS, music: false, reduceMotion: true },
    });
    const reset = resetProgress(save);
    expect(reset.unlockedLevel).toBe(0);
    expect(reset.stars).toEqual({});
    expect(reset.bestScores).toEqual({});
    expect(reset.highScore).toBe(0);
    expect(reset.endlessBest).toBe(0);
    expect(reset.tutorialSeen).toBe(false);
    expect(reset.settings.music).toBe(false);
    expect(reset.settings.reduceMotion).toBe(true);
  });

  it('records endless best runs without touching campaign progress', () => {
    const base = defaultSave();
    const first = recordEndlessResult(base, 1234.6);
    expect(first.newBest).toBe(true);
    expect(first.best).toBe(1235);
    expect(first.save.endlessBest).toBe(1235);
    expect(first.save.highScore).toBe(1235);
    expect(first.save.stars).toEqual({});
    expect(first.save.unlockedLevel).toBe(0);

    const worse = recordEndlessResult(first.save, 900);
    expect(worse.newBest).toBe(false);
    expect(worse.best).toBe(1235);
    expect(worse.save.highScore).toBe(1235);

    const better = recordEndlessResult(worse.save, 2000);
    expect(better.newBest).toBe(true);
    expect(better.best).toBe(2000);
    expect(better.save.highScore).toBe(2000);
    expect(base.endlessBest).toBe(0);

    const store = new MemoryStorage();
    persistSave(better.save, store);
    expect(loadSave(store).endlessBest).toBe(2000);
  });

  it('sanitizes settings independently', () => {
    const clean = sanitizeSettings({ music: false, sfx: false, musicVolume: 0.25, sfxVolume: 0.75, screenShake: false });
    expect(clean).toEqual({
      music: false,
      sfx: false,
      musicVolume: 0.25,
      sfxVolume: 0.75,
      reduceMotion: false,
      screenShake: false,
    });
  });
});

describe('daily challenge helpers', () => {
  it('builds local day keys, previous days, and crossing month boundaries', () => {
    const xmas = new Date(2026, 11, 25, 23, 30, 0);
    expect(dayKey(xmas)).toBe('2026-12-25');
    expect(previousDayKey('2026-12-25')).toBe('2026-12-24');
    expect(previousDayKey('2026-01-01')).toBe('2025-12-31');
    expect(previousDayKey('2026-03-01')).toBe('2026-02-28');
  });

  it('produces stable seeds and deterministic RNG streams', () => {
    expect(dailySeed('2026-12-29')).toBe(dailySeed('2026-12-29'));
    expect(dailySeed('2026-12-29')).not.toBe(dailySeed('2026-12-30'));

    const a = seededRng(dailySeed('2026-12-29'));
    const b = seededRng(dailySeed('2026-12-29'));
    const picksA = [a(), a(), a(), a()];
    const picksB = [b(), b(), b(), b()];
    expect(picksA).toEqual(picksB);
    for (const v of picksA) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('tracks daily best and streaks across consecutive days', () => {
    const base = defaultSave();
    expect(base.dailyDate).toBe('');
    expect(base.dailyBest).toBe(0);
    expect(base.dailyStreak).toBe(0);

    const day1 = recordDailyResult(base, '2026-12-27', 900);
    expect(day1).toMatchObject({ newBest: true, best: 900, streak: 1, continued: false });
    expect(day1.save.dailyDate).toBe('2026-12-27');
    expect(day1.save.dailyStreak).toBe(1);
    expect(day1.save.highScore).toBe(900);

    // Same day: replaying raises the best but never double-counts the streak.
    const replay = recordDailyResult(day1.save, '2026-12-27', 1400);
    expect(replay).toMatchObject({ newBest: true, best: 1400, streak: 1, continued: false });
    const worse = recordDailyResult(replay.save, '2026-12-27', 800);
    expect(worse).toMatchObject({ newBest: false, best: 1400, streak: 1, continued: false });
    expect(worse.save.dailyBest).toBe(1400);

    const day2 = recordDailyResult(worse.save, '2026-12-28', 500);
    expect(day2).toMatchObject({ newBest: true, best: 500, streak: 2, continued: true });
    expect(day2.save.dailyDate).toBe('2026-12-28');
    expect(day2.save.dailyStreak).toBe(2);
    expect(day2.save.highScore).toBe(1400);

    // Skipping a day resets the streak to 1 with a fresh daily best.
    const afterGap = recordDailyResult(day2.save, '2026-12-30', 300);
    expect(afterGap).toMatchObject({ newBest: true, best: 300, streak: 1, continued: false });
    expect(afterGap.save.dailyStreak).toBe(1);

    // Streak carries over month/year boundaries.
    const dec31 = recordDailyResult(afterGap.save, '2026-12-31', 600);
    const jan1 = recordDailyResult(dec31.save, '2027-01-01', 700);
    expect(jan1.continued).toBe(true);
    expect(jan1.streak).toBe(3);
    expect(jan1.save.dailyStreak).toBe(3);
  });

  it('sanitizes daily fields and clears them on reset', () => {
    const cleaned = sanitizeSave({
      dailyDate: 'not-a-date',
      dailyBest: 9999,
      dailyStreak: 9,
      settings: DEFAULT_SETTINGS,
    });
    expect(cleaned.dailyDate).toBe('');
    expect(cleaned.dailyBest).toBe(0);
    expect(cleaned.dailyStreak).toBe(0);

    const valid = sanitizeSave({
      dailyDate: '2026-12-29',
      dailyBest: 1234.6,
      dailyStreak: 5000,
      settings: DEFAULT_SETTINGS,
    });
    expect(valid.dailyDate).toBe('2026-12-29');
    expect(valid.dailyBest).toBe(1235);
    expect(valid.dailyStreak).toBeGreaterThan(0);

    const reset = resetProgress(valid);
    expect(reset.dailyDate).toBe('');
    expect(reset.dailyBest).toBe(0);
    expect(reset.dailyStreak).toBe(0);
    const repaired = sanitizeSave({ dailyDate: '2026-12-29', dailyBest: 10, dailyStreak: 0 });
    expect(repaired.dailyBest).toBe(10);
    expect(repaired.dailyStreak).toBe(1);
  });
});