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

export interface LevelDef {
  id: number;
  name: string;
  world: number;
  parTime: number;
  bossName?: string;
  map: string[];
}

export const WORLDS: readonly WorldTheme[] = [
  {
    name: 'Cyan Courtyard',
    accent: '#35e0ff',
    bgInner: '#152a66',
    bgOuter: '#050817',
    grid: '#7ee8ff',
    brick: '#ff4fa3',
    brickLight: '#ffd0ea',
    steel: '#7f9ad6',
    steelLight: '#d9e6ff',
  },
  {
    name: 'Magenta Mile',
    accent: '#ff6bd6',
    bgInner: '#3b1554',
    bgOuter: '#0a061c',
    grid: '#ff86dd',
    brick: '#33dcff',
    brickLight: '#caf9ff',
    steel: '#8f8fe6',
    steelLight: '#e1e0ff',
  },
  {
    name: 'Emerald Circuit',
    accent: '#4dffd2',
    bgInner: '#0c3d3b',
    bgOuter: '#031218',
    grid: '#64f5c8',
    brick: '#ffd23f',
    brickLight: '#fff3b8',
    steel: '#7ec9bd',
    steelLight: '#d9fff5',
  },
  {
    name: 'Nova Core',
    accent: '#c48bff',
    bgInner: '#33205f',
    bgOuter: '#08051a',
    grid: '#b392ff',
    brick: '#ff8a3d',
    brickLight: '#ffe0bd',
    steel: '#a99ee0',
    steelLight: '#ece7ff',
  },
];

export const LEVELS: readonly LevelDef[] = [
  {
    id: 1,
    name: 'First Sparks',
    world: 0,
    parTime: 30,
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
    name: 'Twin Lanes',
    world: 0,
    parTime: 36,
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
    name: 'Captain Glitch',
    world: 0,
    parTime: 50,
    bossName: 'CAPTAIN GLITCH',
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
    name: 'Crossfire',
    world: 1,
    parTime: 38,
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
    name: 'Pinwheel',
    world: 1,
    parTime: 44,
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
    name: 'Neon Sphinx',
    world: 1,
    parTime: 58,
    bossName: 'NEON SPHINX',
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
    name: 'Minefield Meadow',
    world: 2,
    parTime: 44,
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
    name: 'Laser Lattice',
    world: 2,
    parTime: 52,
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
    name: 'Emerald Engine',
    world: 2,
    parTime: 62,
    bossName: 'EMERALD ENGINE',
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
    name: 'Starfall Steps',
    world: 3,
    parTime: 52,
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
    name: 'Hyper Grid',
    world: 3,
    parTime: 60,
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
    name: 'Nova Overlord',
    world: 3,
    parTime: 78,
    bossName: 'NOVA OVERLORD',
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