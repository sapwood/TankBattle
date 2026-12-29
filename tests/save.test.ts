import { describe, expect, it } from 'vitest';
import { LEVELS, TOTAL_STARS } from '../src/game/levels';
import {
  DEFAULT_SETTINGS,
  LEGACY_KEY,
  SAVE_KEY,
  defaultSave,
  hasProgress,
  isLevelUnlocked,
  loadSave,
  migrateLegacySave,
  persistSave,
  recordResult,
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

describe('save data (3D campaign)', () => {
  it('uses a dedicated v3 key and defaults', () => {
    expect(SAVE_KEY).toBe('neonTankArena3d.save.v3');
    expect(LEVELS.length).toBe(9);
    expect(TOTAL_STARS).toBe(27);

    const fresh = loadSave(new MemoryStorage());
    expect(fresh.version).toBe(3);
    expect(fresh.unlockedLevel).toBe(0);
    expect(fresh.stars).toEqual({});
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
        settings: { music: 'yes', musicVolume: 4, sfxVolume: -2 },
      }),
    );
    const loaded = loadSave(store);
    expect(loaded.unlockedLevel).toBe(LEVELS.length - 1);
    expect(loaded.stars).toEqual({ '1': 3, '3': 3 });
    expect(loaded.bestScores).toEqual({ '1': 1235 });
    expect(loaded.highScore).toBe(0);
    expect(loaded.settings.music).toBe(true);
    expect(loaded.settings.musicVolume).toBe(1);
    expect(loaded.settings.sfxVolume).toBe(0);
  });

  it('migrates the original prototype save format into the 3D campaign', () => {
    const store = new MemoryStorage();
    store.setItem(LEGACY_KEY, JSON.stringify({ level: 4, best: { '1': 3, '2': 2, '3': 1 } }));
    const loaded = loadSave(store);
    expect(loaded.version).toBe(3);
    expect(loaded.stars).toEqual({ '1': 3, '2': 2, '3': 1 });
    expect(loaded.unlockedLevel).toBe(3);
    expect(loaded.tutorialSeen).toBe(true);
    expect(store.getItem(SAVE_KEY)).not.toBeNull();

    const migrated = migrateLegacySave({ level: 50, best: { '9': 9, '42': 2 } });
    expect(migrated.unlockedLevel).toBe(LEVELS.length - 1);
    expect(migrated.stars['9']).toBe(3);
    expect(migrated.stars['42']).toBeUndefined();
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
    expect(totalStars(save)).toBe(11);
    expect(totalStars(save)).toBeLessThanOrEqual(TOTAL_STARS);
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
    expect(reset.tutorialSeen).toBe(false);
    expect(reset.settings.music).toBe(false);
    expect(reset.settings.reduceMotion).toBe(true);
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