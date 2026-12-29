import type { EnemyKind, HazardZone, MissionDef, ObstacleDef, RaisedSurface } from './types';

export interface WorldTheme {
  name: string;
  accent: string;
  skyTop: string;
  skyBottom: string;
  fog: string;
  ground: string;
  groundLine: string;
  deck: string;
  deckEdge: string;
  rock: string;
  cover: string;
  coverEdge: string;
  hazard: string;
  hazardGlow: string;
  sun: string;
  hemiSky: string;
  hemiGround: string;
  decor: string;
}

export const WORLDS: readonly WorldTheme[] = [
  {
    name: 'Cyan Outpost',
    accent: '#35e0ff',
    skyTop: '#0b1f52',
    skyBottom: '#04091d',
    fog: '#081633',
    ground: '#112856',
    groundLine: '#63dcff',
    deck: '#1b3a78',
    deckEdge: '#7ee8ff',
    rock: '#22396d',
    cover: '#2a4f9a',
    coverEdge: '#86eaff',
    hazard: '#2fd3ff',
    hazardGlow: '#c8fbff',
    sun: '#d6efff',
    hemiSky: '#74acff',
    hemiGround: '#0a1124',
    decor: '#ff4fa3',
  },
  {
    name: 'Magenta Foundry',
    accent: '#ff6bd6',
    skyTop: '#36123f',
    skyBottom: '#0b0414',
    fog: '#1c0a22',
    ground: '#3a1a40',
    groundLine: '#ff86dd',
    deck: '#5a2858',
    deckEdge: '#ff8ae0',
    rock: '#44264a',
    cover: '#7a3a66',
    coverEdge: '#ff9be6',
    hazard: '#ff7a3d',
    hazardGlow: '#ffe1b5',
    sun: '#ffd3c2',
    hemiSky: '#ff8ad6',
    hemiGround: '#150818',
    decor: '#ffd23f',
  },
  {
    name: 'Nova Citadel',
    accent: '#c48bff',
    skyTop: '#1d1a52',
    skyBottom: '#06051a',
    fog: '#10102e',
    ground: '#1d1c48',
    groundLine: '#b392ff',
    deck: '#322a72',
    deckEdge: '#c9a8ff',
    rock: '#2c2a5c',
    cover: '#493f8f',
    coverEdge: '#d2b6ff',
    hazard: '#ffd23f',
    hazardGlow: '#fff3b8',
    sun: '#e8dcff',
    hemiSky: '#9a8cff',
    hemiGround: '#0a081c',
    decor: '#35e0ff',
  },
];

const cover = (id: string, x: number, z: number, w: number, d: number, h = 2.1): ObstacleDef => ({
  id,
  x,
  z,
  w,
  d,
  h,
  kind: 'cover',
});

const pillar = (id: string, x: number, z: number, s = 1.8, h = 3.4): ObstacleDef => ({
  id,
  x,
  z,
  w: s,
  d: s,
  h,
  kind: 'pillar',
});

const crate = (id: string, x: number, z: number, s = 1.8): ObstacleDef => ({
  id,
  x,
  z,
  w: s,
  d: s,
  h: s * 0.95,
  kind: 'crate',
  destructible: true,
  hp: 2,
});

interface MissionInput {
  id: number;
  name: string;
  world: number;
  parTime: number;
  blurb: string;
  bossName?: string;
  playerSpawn?: { x: number; z: number; yaw: number };
  surfaces?: RaisedSurface[];
  hazards?: HazardZone[];
  obstacles?: ObstacleDef[];
  spawns: Array<{ x: number; z: number }>;
  waves: EnemyKind[][];
}

function mission(input: MissionInput): MissionDef {
  return {
    id: input.id,
    name: input.name,
    world: input.world,
    parTime: input.parTime,
    blurb: input.blurb,
    bossName: input.bossName,
    width: 56,
    depth: 56,
    playerSpawn: input.playerSpawn ?? { x: 0, z: 20, yaw: 0 },
    surfaces: input.surfaces ?? [],
    hazards: input.hazards ?? [],
    obstacles: input.obstacles ?? [],
    spawns: input.spawns,
    waves: input.waves,
  };
}

export const LEVELS: readonly MissionDef[] = [
  mission({
    id: 1,
    name: 'Ridge Runner',
    world: 0,
    parTime: 95,
    blurb: 'Climb the central ridge for a firing-height advantage and clear two scout waves.',
    surfaces: [
      {
        id: 'ridge',
        x0: -9,
        x1: 9,
        z0: -6,
        z1: 6,
        height: 1.8,
        ramps: [
          { side: 'n', length: 5 },
          { side: 's', length: 5 },
        ],
      },
    ],
    obstacles: [
      cover('c-south-w', -15, 7, 5, 1.6),
      cover('c-south-e', 15, 7, 5, 1.6),
      pillar('p-nw', -17, -12),
      pillar('p-ne', 17, -12),
      crate('x-sw', -7, 13),
      crate('x-se', 7, 13),
    ],
    spawns: [
      { x: -18, z: -21 },
      { x: 0, z: -22 },
      { x: 18, z: -21 },
      { x: -22, z: -8 },
      { x: 22, z: -8 },
      { x: 0, z: -15 },
    ],
    waves: [
      ['scout', 'scout', 'scout'],
      ['scout', 'heavy', 'scout'],
    ],
  }),
  mission({
    id: 2,
    name: 'Skybridge',
    world: 0,
    parTime: 105,
    blurb: 'An energy chasm splits the arena. Cross the raised bridge or trade shells across it.',
    surfaces: [
      {
        id: 'skybridge',
        x0: -4,
        x1: 4,
        z0: -12,
        z1: 12,
        height: 1.8,
        ramps: [
          { side: 'n', length: 5 },
          { side: 's', length: 5 },
        ],
      },
    ],
    hazards: [{ x0: -28, x1: 28, z0: -4.5, z1: 4.5, kind: 'energy' }],
    obstacles: [
      cover('c-sw', -11, 11, 5, 1.6),
      cover('c-se', 11, 11, 5, 1.6),
      cover('c-nw', -11, -11, 5, 1.6),
      cover('c-ne', 11, -11, 5, 1.6),
      pillar('p-sw', -22, 15),
      pillar('p-se', 22, 15),
      pillar('p-nw', -22, -15),
      pillar('p-ne', 22, -15),
      crate('x-s-w', -8, 10),
      crate('x-s-e', 8, 10),
      crate('x-n-w', -8, -10),
      crate('x-n-e', 8, -10),
    ],
    spawns: [
      { x: -14, z: -21 },
      { x: 0, z: -22 },
      { x: 14, z: -21 },
      { x: -21, z: -10 },
      { x: 21, z: -10 },
      { x: -8, z: -15 },
      { x: 8, z: -15 },
    ],
    waves: [
      ['scout', 'scout', 'scout'],
      ['heavy', 'scout', 'scout'],
      ['heavy', 'bomber', 'scout'],
    ],
  }),
  mission({
    id: 3,
    name: 'Sentinel Prime',
    world: 0,
    parTime: 115,
    blurb: 'Side decks flank a raised command dais. Break the escorts, then topple Sentinel Prime.',
    bossName: 'SENTINEL PRIME',
    surfaces: [
      {
        id: 'west-deck',
        x0: -25,
        x1: -13,
        z0: -8,
        z1: 8,
        height: 1.8,
        ramps: [{ side: 'e', length: 5 }],
      },
      {
        id: 'east-deck',
        x0: 13,
        x1: 25,
        z0: -8,
        z1: 8,
        height: 1.8,
        ramps: [{ side: 'w', length: 5 }],
      },
      {
        id: 'boss-dais',
        x0: -6,
        x1: 6,
        z0: -25,
        z1: -14,
        height: 1.2,
        ramps: [{ side: 's', length: 4 }],
      },
    ],
    obstacles: [
      pillar('p-w', -9, -9),
      pillar('p-e', 9, -9),
      cover('c-w', -18, 12, 5, 1.6),
      cover('c-e', 18, 12, 5, 1.6),
      cover('c-mid-w', -12, -2, 1.6, 4),
      cover('c-mid-e', 12, -2, 1.6, 4),
      crate('x-w', -6, 8),
      crate('x-e', 6, 8),
    ],
    spawns: [
      { x: 0, z: -20 },
      { x: -21, z: 0 },
      { x: 21, z: 0 },
      { x: -9, z: -20 },
      { x: 9, z: -20 },
      { x: -9, z: 12 },
      { x: 9, z: 12 },
    ],
    waves: [
      ['scout', 'scout', 'heavy'],
      ['scout', 'bomber', 'heavy'],
      ['boss', 'scout', 'heavy'],
    ],
  }),
  mission({
    id: 4,
    name: 'Crucible',
    world: 1,
    parTime: 110,
    blurb: 'A lava crucible sits at the centre with two cross-over bridges at different heights.',
    surfaces: [
      {
        id: 'bridge-ew',
        x0: -13,
        x1: 13,
        z0: -2.8,
        z1: 2.8,
        height: 1.6,
        ramps: [
          { side: 'w', length: 5 },
          { side: 'e', length: 5 },
        ],
      },
      {
        id: 'bridge-ns',
        x0: -2.8,
        x1: 2.8,
        z0: -13,
        z1: 13,
        height: 1.62,
        ramps: [
          { side: 'n', length: 5 },
          { side: 's', length: 5 },
        ],
      },
    ],
    hazards: [{ x0: -8, x1: 8, z0: -8, z1: 8, kind: 'lava' }],
    obstacles: [
      pillar('p-sw', -10.8, 10.8),
      pillar('p-se', 10.8, 10.8),
      pillar('p-nw', -10.8, -10.8),
      pillar('p-ne', 10.8, -10.8),
      cover('c-w-s', -18, 4, 3.5, 1.6),
      cover('c-e-n', 18, -4, 3.5, 1.6),
      cover('c-w-n', -18, -16, 5, 1.6),
      cover('c-e-s', 18, 12, 5, 1.6),
      crate('x-s', 4.6, 17.5),
      crate('x-n', -4.6, -17.5),
      crate('x-e', 17, 0),
    ],
    spawns: [
      { x: -21, z: -21 },
      { x: 0, z: -22 },
      { x: 21, z: -21 },
      { x: -22, z: 2 },
      { x: 22, z: -2 },
      { x: -14, z: -20 },
      { x: 16, z: -16 },
    ],
    waves: [
      ['scout', 'scout', 'heavy'],
      ['scout', 'bomber', 'heavy'],
      ['heavy', 'heavy', 'bomber', 'scout'],
    ],
  }),
  mission({
    id: 5,
    name: 'Crossbeam',
    world: 1,
    parTime: 120,
    blurb: 'Two long bridges span a foundry chasm. Hold the high ground and watch the bridge decks.',
    surfaces: [
      {
        id: 'bridge-w',
        x0: -15.2,
        x1: -8.8,
        z0: -13,
        z1: 13,
        height: 1.8,
        ramps: [
          { side: 'n', length: 5 },
          { side: 's', length: 5 },
        ],
      },
      {
        id: 'bridge-e',
        x0: 8.8,
        x1: 15.2,
        z0: -13,
        z1: 13,
        height: 1.8,
        ramps: [
          { side: 'n', length: 5 },
          { side: 's', length: 5 },
        ],
      },
    ],
    hazards: [{ x0: -28, x1: 28, z0: -7, z1: 7, kind: 'energy' }],
    obstacles: [
      pillar('p-s-w', -20, 8),
      pillar('p-s-e', 20, 8),
      pillar('p-n-w', -20, -8),
      pillar('p-n-e', 20, -8),
      cover('c-s-w', -5, 11, 5, 1.6),
      cover('c-s-e', 5, 11, 5, 1.6),
      cover('c-n-w', -5, -11, 5, 1.6),
      cover('c-n-e', 5, -11, 5, 1.6),
      crate('x-sw', -21, 15),
      crate('x-se', 21, 15),
      crate('x-bridge-w', -12, 0),
      crate('x-bridge-e', 12, 0),
    ],
    spawns: [
      { x: -20, z: -21 },
      { x: -10, z: -22 },
      { x: 0, z: -23 },
      { x: 10, z: -22 },
      { x: 20, z: -21 },
      { x: -22, z: -15 },
      { x: 22, z: -15 },
    ],
    waves: [
      ['scout', 'scout', 'bomber'],
      ['heavy', 'scout', 'scout'],
      ['heavy', 'heavy', 'bomber', 'scout'],
    ],
  }),
  mission({
    id: 6,
    name: 'Magma Warden',
    world: 1,
    parTime: 135,
    blurb: 'Lava pools ring the corners and a stepped dais commands the centre. Face the Magma Warden.',
    bossName: 'MAGMA WARDEN',
    surfaces: [
      {
        id: 'dais',
        x0: -7,
        x1: 7,
        z0: -7,
        z1: 7,
        height: 1.5,
        ramps: [
          { side: 'n', length: 4 },
          { side: 's', length: 4 },
          { side: 'e', length: 4 },
          { side: 'w', length: 4 },
        ],
      },
    ],
    hazards: [
      { x0: -28, x1: -19, z0: -28, z1: -19, kind: 'lava' },
      { x0: 19, x1: 28, z0: -28, z1: -19, kind: 'lava' },
      { x0: -28, x1: -19, z0: 19, z1: 28, kind: 'lava' },
      { x0: 19, x1: 28, z0: 19, z1: 28, kind: 'lava' },
    ],
    obstacles: [
      pillar('p-sw', -12, 12),
      pillar('p-se', 12, 12),
      pillar('p-nw', -12, -12),
      pillar('p-ne', 12, -12),
      cover('c-w', -16, 6, 3.5, 1.6),
      cover('c-e', 16, -6, 3.5, 1.6),
      cover('c-n', -6, -16, 1.6, 3.5),
      cover('c-s', 6, 16, 1.6, 3.5),
      crate('x-w', -22, -8),
      crate('x-e', 22, 8),
    ],
    spawns: [
      { x: 0, z: 0 },
      { x: -22, z: 0 },
      { x: 22, z: 0 },
      { x: 0, z: -23 },
      { x: -14, z: -16 },
      { x: 14, z: -16 },
      { x: -16, z: 14 },
      { x: 16, z: 14 },
    ],
    waves: [
      ['scout', 'heavy', 'bomber'],
      ['scout', 'scout', 'heavy', 'heavy'],
      ['boss', 'heavy', 'bomber'],
    ],
  }),
  mission({
    id: 7,
    name: 'Skyline Steps',
    world: 2,
    parTime: 125,
    blurb: 'A two-tier ziggurat dominates the citadel plaza. Own the top step and rain shells down.',
    surfaces: [
      {
        id: 'step-lower',
        x0: -10,
        x1: 10,
        z0: -10,
        z1: 10,
        height: 1.2,
        ramps: [
          { side: 'n', length: 4 },
          { side: 's', length: 4 },
          { side: 'e', length: 4 },
          { side: 'w', length: 4 },
        ],
      },
      {
        id: 'step-upper',
        x0: -4,
        x1: 4,
        z0: -4,
        z1: 4,
        height: 2.4,
        base: 1.2,
        ramps: [
          { side: 'n', length: 4 },
          { side: 's', length: 4 },
          { side: 'e', length: 4 },
          { side: 'w', length: 4 },
        ],
      },
    ],
    obstacles: [
      pillar('p-sw', -15, 12),
      pillar('p-se', 15, 12),
      pillar('p-nw', -15, -12),
      pillar('p-ne', 15, -12),
      cover('c-w', -14, 0, 3.5, 1.6),
      cover('c-e', 14, 0, 3.5, 1.6),
      crate('x-s-w', -7, 16),
      crate('x-s-e', 7, 16),
      crate('x-n-w', -7, -16),
      crate('x-n-e', 7, -16),
    ],
    spawns: [
      { x: -20, z: -20 },
      { x: 0, z: -22 },
      { x: 20, z: -20 },
      { x: -22, z: 4 },
      { x: 22, z: 4 },
      { x: -14, z: -8 },
      { x: 14, z: -8 },
    ],
    waves: [
      ['scout', 'scout', 'bomber', 'scout'],
      ['heavy', 'scout', 'heavy', 'scout'],
      ['heavy', 'heavy', 'bomber', 'scout'],
    ],
  }),
  mission({
    id: 8,
    name: 'Causeway',
    world: 2,
    parTime: 135,
    blurb: 'Twin bridges linked by a sky causeway cross a plasma rift. Push across under heavy fire.',
    surfaces: [
      {
        id: 'bridge-w',
        x0: -16.8,
        x1: -11.2,
        z0: -13,
        z1: 13,
        height: 1.8,
        ramps: [
          { side: 'n', length: 5 },
          { side: 's', length: 5 },
        ],
      },
      {
        id: 'bridge-e',
        x0: 11.2,
        x1: 16.8,
        z0: -13,
        z1: 13,
        height: 1.8,
        ramps: [
          { side: 'n', length: 5 },
          { side: 's', length: 5 },
        ],
      },
      {
        id: 'causeway',
        x0: -11.2,
        x1: 11.2,
        z0: -2.4,
        z1: 2.4,
        height: 1.8,
        ramps: [],
      },
    ],
    hazards: [{ x0: -28, x1: 28, z0: -7, z1: 7, kind: 'energy' }],
    obstacles: [
      cover('c-s-w', -20, 12, 5, 1.6),
      cover('c-s-e', 20, 12, 5, 1.6),
      cover('c-n-w', -20, -12, 5, 1.6),
      cover('c-n-e', 20, -12, 5, 1.6),
      pillar('p-s-w', -22, 15),
      pillar('p-s-e', 22, 15),
      pillar('p-n-w', -22, -15),
      pillar('p-n-e', 22, -15),
      crate('x-link-w', -5, 0),
      crate('x-link-e', 5, 0),
      crate('x-s', 0, 10),
      crate('x-n', 0, -10),
    ],
    spawns: [
      { x: -20, z: -21 },
      { x: -8, z: -22 },
      { x: 0, z: -23 },
      { x: 8, z: -22 },
      { x: 20, z: -21 },
      { x: -24, z: -18 },
      { x: 24, z: -18 },
    ],
    waves: [
      ['heavy', 'bomber', 'scout', 'scout'],
      ['heavy', 'heavy', 'bomber', 'scout'],
      ['heavy', 'heavy', 'bomber', 'bomber', 'scout'],
    ],
  }),
  mission({
    id: 9,
    name: 'Nova Overlord',
    world: 2,
    parTime: 150,
    blurb: 'Four corner bastions and a central dais frame the final duel with the Nova Overlord.',
    bossName: 'NOVA OVERLORD',
    surfaces: [
      {
        id: 'dais',
        x0: -8,
        x1: 8,
        z0: -8,
        z1: 8,
        height: 1.5,
        ramps: [
          { side: 'n', length: 5 },
          { side: 's', length: 5 },
          { side: 'e', length: 5 },
          { side: 'w', length: 5 },
        ],
      },
      {
        id: 'bastion-nw',
        x0: -26,
        x1: -16,
        z0: -26,
        z1: -16,
        height: 1.6,
        ramps: [{ side: 's', length: 5 }],
      },
      {
        id: 'bastion-ne',
        x0: 16,
        x1: 26,
        z0: -26,
        z1: -16,
        height: 1.6,
        ramps: [{ side: 's', length: 5 }],
      },
      {
        id: 'bastion-sw',
        x0: -26,
        x1: -16,
        z0: 16,
        z1: 26,
        height: 1.6,
        ramps: [{ side: 'n', length: 5 }],
      },
      {
        id: 'bastion-se',
        x0: 16,
        x1: 26,
        z0: 16,
        z1: 26,
        height: 1.6,
        ramps: [{ side: 'n', length: 5 }],
      },
    ],
    obstacles: [
      pillar('p-sw', -12, 12),
      pillar('p-se', 12, 12),
      pillar('p-nw', -12, -12),
      pillar('p-ne', 12, -12),
      cover('c-s-w', -4.5, 14, 5, 1.6),
      cover('c-s-e', 4.5, 14, 5, 1.6),
      cover('c-n-w', -4.5, -14, 5, 1.6),
      cover('c-n-e', 4.5, -14, 5, 1.6),
      crate('x-w', -15, 0),
      crate('x-e', 15, 0),
    ],
    spawns: [
      { x: 0, z: 0 },
      { x: -12, z: -18 },
      { x: 12, z: -18 },
      { x: -20, z: 0 },
      { x: 20, z: 0 },
      { x: -12, z: 18 },
      { x: 12, z: 18 },
      { x: -22, z: -23 },
      { x: 22, z: 23 },
    ],
    waves: [
      ['heavy', 'scout', 'bomber', 'scout'],
      ['heavy', 'heavy', 'bomber', 'scout', 'scout'],
      ['boss', 'heavy', 'heavy', 'bomber'],
    ],
  }),
];

export const TOTAL_STARS = LEVELS.length * 3;
export const WORLD_COUNT = WORLDS.length;

export function getLevel(index: number): MissionDef {
  return LEVELS[Math.max(0, Math.min(LEVELS.length - 1, index))];
}

export function getWorld(levelIndex: number): WorldTheme {
  return WORLDS[getLevel(levelIndex).world] ?? WORLDS[0];
}

export function campaignEnemyTotal(levelIndex: number): number {
  const level = getLevel(levelIndex);
  let total = 0;
  for (const wave of level.waves) total += wave.length;
  return total;
}

// ----------------------------------------------------------------- 3D terrain

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/** Height of one raised surface at (x, z), or -Infinity outside its footprint. */
export function surfaceHeightAt(surface: RaisedSurface, x: number, z: number): number {
  if (x < surface.x0 || x > surface.x1 || z < surface.z0 || z > surface.z1) return -Infinity;
  let factor = 1;
  for (const ramp of surface.ramps) {
    let d: number;
    if (ramp.side === 'n') d = z - surface.z0;
    else if (ramp.side === 's') d = surface.z1 - z;
    else if (ramp.side === 'w') d = x - surface.x0;
    else d = surface.x1 - x;
    factor = Math.min(factor, clamp(d / Math.max(0.4, ramp.length), 0, 1));
  }
  const base = surface.base ?? 0;
  return base + (surface.height - base) * factor;
}

/** Walkable terrain height at (x, z). Outside the arena returns 0. */
export function terrainHeightAt(level: MissionDef, x: number, z: number): number {
  let h = 0;
  for (const surface of level.surfaces) {
    const value = surfaceHeightAt(surface, x, z);
    if (value > h) h = value;
  }
  return h;
}

export function hazardAt(level: MissionDef, x: number, z: number): HazardZone | null {
  for (const zone of level.hazards) {
    if (x >= zone.x0 && x <= zone.x1 && z >= zone.z0 && z <= zone.z1) return zone;
  }
  return null;
}

/** True when (x, z) is in a hazard and not safely above it on a bridge deck. */
export function hazardBlocks(level: MissionDef, x: number, z: number): boolean {
  if (!hazardAt(level, x, z)) return false;
  return terrainHeightAt(level, x, z) < 0.45;
}