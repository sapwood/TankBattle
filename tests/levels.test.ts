import { describe, expect, it } from 'vitest';
import { COLS, ROWS } from '../src/game/constants';
import {
  LEVELS,
  TOTAL_STARS,
  WORLDS,
  campaignEnemyTotal,
  getEndlessRoster,
  getLevel,
  getWaveRoster,
  getWorld,
} from '../src/game/levels';

const VALID_CHARS = new Set(['.', 'b', '#', 'p', '1', '2', '3', '4']);

describe('campaign data', () => {
  it('ships 12 sequential levels across 4 worlds', () => {
    expect(LEVELS).toHaveLength(12);
    expect(WORLDS).toHaveLength(4);
    expect(TOTAL_STARS).toBe(36);
    LEVELS.forEach((level, index) => {
      expect(level.id).toBe(index + 1);
      expect(level.parTime).toBeGreaterThan(0);
      expect(level.world).toBeGreaterThanOrEqual(0);
      expect(level.world).toBeLessThan(WORLDS.length);
    });
  });

  it('uses 16x9 maps with valid characters and exactly one player spawn', () => {
    for (const level of LEVELS) {
      expect(level.map, `level ${level.id} rows`).toHaveLength(ROWS);
      let players = 0;
      level.map.forEach((row, rowIndex) => {
        expect(row, `level ${level.id} row ${rowIndex} width`).toHaveLength(COLS);
        for (const ch of row) {
          expect(VALID_CHARS.has(ch), `level ${level.id} invalid char "${ch}"`).toBe(true);
          if (ch === 'p') players++;
        }
      });
      expect(players, `level ${level.id} player markers`).toBe(1);
      expect(level.map[ROWS - 1].replace(/[.p]/g, ''), `level ${level.id} player row clear`).toBe('');
      expect(level.map[0].replace(/[.1234]/g, ''), `level ${level.id} enemy spawn row clear`).toBe('');
    }
  });

  it('places bosses on every third level with names and keeps other levels boss-free', () => {
    LEVELS.forEach((level, index) => {
      const hasBossMarker = level.map.some((row) => row.includes('4'));
      const isBossLevel = index % 3 === 2;
      expect(hasBossMarker, `level ${level.id} boss marker`).toBe(isBossLevel);
      expect(Boolean(level.bossName), `level ${level.id} boss name`).toBe(isBossLevel);
    });
  });

  it('gives every level at least one enemy and a climb in challenge', () => {
    const enemyCounts = LEVELS.map((level) =>
      level.map.reduce((sum, row) => sum + (row.match(/[1234]/g)?.length ?? 0), 0),
    );
    enemyCounts.forEach((count, index) => {
      expect(count, `level ${index + 1} enemy count`).toBeGreaterThan(0);
    });
    expect(enemyCounts[0]).toBeLessThanOrEqual(3);
    expect(enemyCounts[11]).toBeGreaterThanOrEqual(5);
  });

  it('keeps every enemy spawn reachable from the player through the cell grid', () => {
    for (const level of LEVELS) {
      let start = { col: 0, row: 0 };
      const targets: Array<{ col: number; row: number; label: string }> = [];
      level.map.forEach((row, r) => {
        [...row].forEach((ch, c) => {
          if (ch === 'p') start = { col: c, row: r };
          if ('1234'.includes(ch)) targets.push({ col: c, row: r, label: ch });
        });
      });

      const seen = new Set<string>([`${start.col},${start.row}`]);
      const queue = [start];
      while (queue.length) {
        const cur = queue.shift()!;
        for (const [dc, dr] of [
          [0, -1],
          [1, 0],
          [0, 1],
          [-1, 0],
        ]) {
          const nc = cur.col + dc;
          const nr = cur.row + dr;
          if (nc < 0 || nc >= COLS || nr < 0 || nr >= ROWS) continue;
          const key = `${nc},${nr}`;
          if (seen.has(key)) continue;
          const cell = level.map[nr][nc];
          if (cell === 'b' || cell === '#') continue;
          seen.add(key);
          queue.push({ col: nc, row: nr });
        }
      }

      for (const target of targets) {
        expect(
          seen.has(`${target.col},${target.row}`),
          `level ${level.id} enemy at ${target.col},${target.row} should be reachable without blasting bricks`,
        ).toBe(true);
      }
    }
  });

  it('clamps lookups safely', () => {
    expect(getLevel(-5).id).toBe(1);
    expect(getLevel(99).id).toBe(12);
    expect(getWorld(0).name).toBe('Strawberry Swirl');
    expect(getWorld(99).name).toBe('Grape Gummy Grove');
  });

  it('defines multi-wave rosters with bosses only on the final wave', () => {
    LEVELS.forEach((level, index) => {
      const isBoss = Boolean(level.bossName);
      expect(level.waves, `level ${level.id} wave count`).toBe(isBoss ? 4 : 3);
      const total = campaignEnemyTotal(index);
      expect(total, `level ${level.id} total enemies`).toBeGreaterThanOrEqual(8);

      for (let w = 0; w < level.waves; w++) {
        const roster = getWaveRoster(index, w);
        expect(roster.length, `level ${level.id} wave ${w + 1} size`).toBeGreaterThanOrEqual(2);
        expect(roster.length, `level ${level.id} wave ${w + 1} size`).toBeLessThanOrEqual(5);
        const hasBoss = roster.includes('boss');
        expect(hasBoss, `level ${level.id} wave ${w + 1} boss placement`).toBe(
          isBoss && w === level.waves - 1,
        );
        if (hasBoss) expect(roster[0]).toBe('boss');
      }
      if (isBoss) {
        expect(getWaveRoster(index, 0)).not.toContain('boss');
      }
    });
    // Later worlds field more enemies in total than the opening arena.
    expect(campaignEnemyTotal(11)).toBeGreaterThan(campaignEnemyTotal(0));
  });

  it('plans escalating endless waves with a boss every fifth wave', () => {
    expect(getEndlessRoster(1)).toEqual(['scout', 'scout']);
    expect(getEndlessRoster(2)).toContain('heavy');
    expect(getEndlessRoster(4)).toContain('bomber');
    expect(getEndlessRoster(5)[0]).toBe('boss');
    expect(getEndlessRoster(6)).not.toContain('boss');
    for (let wave = 1; wave <= 30; wave++) {
      const roster = getEndlessRoster(wave);
      expect(roster.length).toBeGreaterThanOrEqual(2);
      expect(roster.length).toBeLessThanOrEqual(6);
      expect(roster.includes('boss')).toBe(wave % 5 === 0);
    }
    // Endless waves grow in size over time.
    const size = (wave: number) => {
      let n = 0;
      for (let i = 1; i <= wave; i++) n += getEndlessRoster(i).length;
      return n;
    };
    expect(size(8)).toBeGreaterThan(size(3));
  });
});