export interface WorldTheme {
  name: string;
  accent: string;
  bgInner: string;
  bgOuter: string;
  grid: string;
  brick: string;
  brickLight: string;
  steel: string;
  steelLight: string;
}

import type { EnemyKind } from './types';
import { ENDLESS_BOSS_EVERY } from './constants';

export interface LevelDef {
  id: number;
  name: string;
  world: number;
  parTime: number;
  /** Number of enemy waves; the last wave is the boss wave on boss levels. */
  waves: number;
  bossName?: string;
  map: string[];
}

export const WORLDS: readonly WorldTheme[] = [
  {
    name: 'Strawberry Swirl',
    accent: '#ff5fa2',
    bgInner: '#ffe4f0',
    bgOuter: '#ffb1d3',
    grid: '#ffffff',
    brick: '#ff6b9a',
    brickLight: '#fff0f5',
    steel: '#77c7ff',
    steelLight: '#eaf8ff',
  },
  {
    name: 'Lemon Pop Lane',
    accent: '#f59f00',
    bgInner: '#fff6ca',
    bgOuter: '#ffd262',
    grid: '#ffffff',
    brick: '#ffa13d',
    brickLight: '#fff3da',
    steel: '#78d1f7',
    steelLight: '#eefaff',
  },
  {
    name: 'Mint Sprinkles',
    accent: '#12b886',
    bgInner: '#ddfff1',
    bgOuter: '#96e8d3',
    grid: '#ffffff',
    brick: '#ff7fa8',
    brickLight: '#ffe8f0',
    steel: '#7cc9ff',
    steelLight: '#edf9ff',
  },
  {
    name: 'Grape Gummy Grove',
    accent: '#8b5cf6',
    bgInner: '#f0e7ff',
    bgOuter: '#c8aeff',
    grid: '#ffffff',
    brick: '#ff9566',
    brickLight: '#fff0e6',
    steel: '#79c4ff',
    steelLight: '#edf9ff',
  },
];

export const LEVELS: readonly LevelDef[] = [
  {
    id: 1,
    name: 'Sugar Spark',
    world: 0,
    parTime: 70,
    waves: 3,
    map: [
      '..1..........1..',
      '..bb....bb....bb',
      '................',
      '....bb....bb....',
      '................',
      '..bb....bb..bb..',
      '................',
      '....bb....bb....',
      '.......p........',
    ],
  },
  {
    id: 2,
    name: 'Twin Swirls',
    world: 0,
    parTime: 80,
    waves: 3,
    map: [
      '.1...........1..',
      '...bb.####.bb...',
      '........2.......',
      '...bb......bb...',
      '......bbbb......',
      '...bb......bb...',
      '.bb..bb..bb..bb.',
      '................',
      '.......p........',
    ],
  },
  {
    id: 3,
    name: 'Bubblegum Bandit',
    world: 0,
    parTime: 100,
    waves: 4,
    bossName: 'BUBBLEGUM BANDIT',
    map: [
      '..1..........1..',
      '.bbb..####..bbb.',
      '........4.......',
      '...bb......bb...',
      '......bbbb......',
      '...bb......bb...',
      '.bb..bb..bb..bb.',
      '................',
      '.......p........',
    ],
  },
  {
    id: 4,
    name: 'Jellybean Junction',
    world: 1,
    parTime: 90,
    waves: 3,
    map: [
      '.1............2.',
      '..bb.b####b.bb..',
      '..1..........1..',
      '....bb....bb....',
      '..bb..bbbb..bb..',
      '....bb....bb....',
      '.bb..bb..bb..bb.',
      '................',
      '.......p........',
    ],
  },
  {
    id: 5,
    name: 'Lollipop Pinwheel',
    world: 1,
    parTime: 100,
    waves: 3,
    map: [
      '..1..........1..',
      '...#..bbbb..#...',
      '.2...bb..bb...2.',
      '...bb......bb...',
      '..bb..bbbb..bb..',
      '...bb......bb...',
      '.bb...2....bb...',
      '..#..bbbbbb..#..',
      '.......p........',
    ],
  },
  {
    id: 6,
    name: 'Gumdrop Sphinx',
    world: 1,
    parTime: 115,
    waves: 4,
    bossName: 'GUMDROP SPHINX',
    map: [
      '..1..........1..',
      '.bb#...##...#bb.',
      '..2....4........',
      '...bb......bb...',
      '..bb..bbbb..bb..',
      '...bb......bb...',
      '.bbb..bb..bbb...',
      '..#....bb....#..',
      '.......p........',
    ],
  },
  {
    id: 7,
    name: 'Sprinkle Meadow',
    world: 2,
    parTime: 100,
    waves: 3,
    map: [
      '..1..........1..',
      '...bb.bbbb.bb...',
      '.......3........',
      '..bb..####..bb..',
      '......bb..bb....',
      '..bb........bb..',
      '.bbb..bb..bbb...',
      '....bb....bb....',
      '.......p........',
    ],
  },
  {
    id: 8,
    name: 'Wafer Lattice',
    world: 2,
    parTime: 110,
    waves: 3,
    map: [
      '.1...........1..',
      '..#..bbbbbb..#..',
      '.2..b......b....',
      '...b..bbbb..b...',
      '.3.b..b##b..b...',
      '...b..bbbb..b...',
      '....b......b..2.',
      '..#..bbbbbb..#..',
      '.......p........',
    ],
  },
  {
    id: 9,
    name: 'Minty Machine',
    world: 2,
    parTime: 125,
    waves: 4,
    bossName: 'MINTY MACHINE',
    map: [
      '..1..........1..',
      '.bb#..bbbb..#bb.',
      '..3....4........',
      '...bb......bb...',
      '..bb..####..bb..',
      '...bb......bb...',
      '.bbb..bb..bbb...',
      '....bb....bb....',
      '.......p........',
    ],
  },
  {
    id: 10,
    name: 'Pop Rock Steps',
    world: 3,
    parTime: 115,
    waves: 3,
    map: [
      '.1......1.......',
      '..#..bbbbbb..#..',
      '.2............2.',
      '..bb..bb..bb....',
      '....bb.##.bb....',
      '..bb..bb..bb....',
      '.bbb...33...bbb.',
      '..#..bbbbbb..#..',
      '.......p........',
    ],
  },
  {
    id: 11,
    name: 'Gummy Grid',
    world: 3,
    parTime: 125,
    waves: 3,
    map: [
      '.2......1......2',
      '..##..bbbb..##..',
      '.1...bb..bb...1.',
      '..bb..b##b..bb..',
      '......b##b......',
      '..bb..b##b..bb..',
      '.3...bb..bb...3.',
      '..##..bbbb..##..',
      '.......p........',
    ],
  },
  {
    id: 12,
    name: 'Candy King',
    world: 3,
    parTime: 140,
    waves: 4,
    bossName: 'CANDY KING',
    map: [
      '.1.....2......1.',
      '.bb#..bbbb..#bb.',
      '..2....4....2...',
      '...bb..bb..bb...',
      '.bb...####...bb.',
      '...bb..bb..bb...',
      '.......3........',
      '.bb#..bbbb..#bb.',
      '.......p........',
    ],
  },
];

export const TOTAL_STARS = LEVELS.length * 3;

export function getLevel(index: number): LevelDef {
  return LEVELS[Math.max(0, Math.min(LEVELS.length - 1, index))];
}

export function getWorld(levelIndex: number): WorldTheme {
  return WORLDS[getLevel(levelIndex).world];
}

const MAX_REGULAR_WAVE_SIZE = 4;

const BOSS_ESCORTS: readonly (readonly EnemyKind[])[] = [
  ['scout', 'heavy'],
  ['scout', 'heavy', 'heavy'],
  ['scout', 'heavy', 'bomber'],
  ['scout', 'heavy', 'heavy', 'bomber'],
];

export interface LevelMarkers {
  regular: EnemyKind[];
  boss: boolean;
}

/** Reads enemy markers from a level map (used for wave rosters and spawn portals). */
export function getLevelMarkers(level: LevelDef): LevelMarkers {
  const regular: EnemyKind[] = [];
  let boss = false;
  for (const row of level.map) {
    for (const ch of row) {
      if (ch === '1') regular.push('scout');
      else if (ch === '2') regular.push('heavy');
      else if (ch === '3') regular.push('bomber');
      else if (ch === '4') boss = true;
    }
  }
  return { regular, boss };
}

/** Deterministic roster for one campaign wave (0-based index). */
export function getWaveRoster(levelIndex: number, waveIndex: number): EnemyKind[] {
  const level = getLevel(levelIndex);
  const markers = getLevelMarkers(level);
  const w = Math.max(0, Math.min(level.waves - 1, Math.round(waveIndex)));
  const bossWave = Boolean(level.bossName) && w === level.waves - 1;
  if (bossWave) {
    return ['boss', ...BOSS_ESCORTS[level.world % BOSS_ESCORTS.length]];
  }

  const base = markers.regular.length > 0 ? markers.regular : ['scout' as EnemyKind];
  const count = Math.min(MAX_REGULAR_WAVE_SIZE, Math.max(2, base.length + (w > 0 ? 1 : 0)));
  const roster: EnemyKind[] = [];
  for (let i = 0; i < count; i++) roster.push(base[(i + w) % base.length]);
  return roster;
}

/** Total enemies a player must defeat to clear a campaign level. */
export function campaignEnemyTotal(levelIndex: number): number {
  const level = getLevel(levelIndex);
  let total = 0;
  for (let w = 0; w < level.waves; w++) total += getWaveRoster(levelIndex, w).length;
  return total;
}

/**
 * Endless Survival roster for a 1-based wave number. Regular waves grow slowly
 * and mix in heavies from wave 2 and bombers from wave 4; every 5th wave is a boss wave.
 */
export function getEndlessRoster(wave: number): EnemyKind[] {
  const w = Math.max(0, Math.floor(wave) - 1);
  const isBoss = (w + 1) % ENDLESS_BOSS_EVERY === 0;
  if (isBoss) {
    const escorts: EnemyKind[] = ['scout', 'heavy'];
    if (wave >= 10) escorts.push('heavy');
    if (wave >= 15) escorts.push('bomber');
    if (wave >= 20) escorts.push('scout');
    return ['boss', ...escorts];
  }

  const pool: EnemyKind[] = ['scout'];
  if (w >= 1) pool.push('heavy');
  if (w >= 3) pool.push('bomber');
  const count = Math.min(6, 2 + Math.floor(w / 2));
  const roster: EnemyKind[] = [];
  for (let i = 0; i < count; i++) roster.push(pool[(i + w) % pool.length]);
  return roster;
}