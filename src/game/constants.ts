import type { Dir, EnemyKind, PowerKind, TankKind } from './types';

export const VIEW_W = 960;
export const VIEW_H = 540;
export const COLS = 16;
export const ROWS = 9;
export const CELL = 60;

export const ARENA_MIN_X = 28;
export const ARENA_MAX_X = 932;
export const ARENA_MIN_Y = 28;
export const ARENA_MAX_Y = 512;

export const TANK_RADIUS = 22;
export const BOSS_RADIUS = 32;

// Smooth arcade handling: near-instant response, soft speed carry on turns, gentle glide when released.
export const PLAYER_SPEED = 172;
export const PLAYER_ACCEL = 1500;
export const PLAYER_BRAKE = 1900;
export const PLAYER_COAST = 980;
export const PLAYER_TURN_DELAY = 0;
export const CORNER_SPEED_FACTOR = 0.72;
export const ENEMY_CORNER_SPEED_FACTOR = 0.52;
export const PLAYER_FIRE_CD = 0.3;
export const RAPID_FIRE_CD = 0.14;
export const PLAYER_MAGNET_RADIUS = 96;
export const PLAYER_MAGNET_SPEED = 175;
export const WAVE_INTERMISSION = 2.3;
export const ENDLESS_BOSS_EVERY = 5;
export const ENDLESS_ARENA_WAVES = 4;
export const BULLET_SPEED = 470;
export const ENEMY_BULLET_SPEED = 252;
export const BOSS_BULLET_SPEED = 222;

export const START_HEARTS = 3;
export const MAX_HEARTS = 5;
export const MAX_ITEMS = 2;
export const ENEMY_BULLET_CAP = 14;
export const BOSS_BULLET_CAP = 20;
export const COMBO_WINDOW = 3.2;
export const ITEM_LIFETIME = 12;
export const MINE_FUSE = 1.6;

export const DX: readonly number[] = [0, 1, 0, -1];
export const DY: readonly number[] = [-1, 0, 1, 0];

export const DIR_LABEL: Record<Dir, string> = {
  0: 'up',
  1: 'right',
  2: 'down',
  3: 'left',
};

export const TANK_COLORS: Record<TankKind, string> = {
  player: '#2f8bff',
  scout: '#ffbd1f',
  heavy: '#4fd16b',
  bomber: '#ff8a4c',
  boss: '#a56bff',
};

/** Hero colors for Player 1 and Player 2 in co-op. */
export const PLAYER_COLORS: readonly string[] = ['#2f8bff', '#ff4f7b'];
/** Bullet colors for Player 1 and Player 2 so both are readable on blue arenas. */
export const PLAYER_BULLET_COLORS: readonly string[] = ['#ffb703', '#ff7b93'];

export const ENEMY_NAMES: Record<TankKind, string> = {
  player: 'Cadet',
  scout: 'Scout',
  heavy: 'Brute',
  bomber: 'Bomber',
  boss: 'Boss',
};

export interface EnemyStat {
  hp: number;
  speed: number;
  radius: number;
  fireMin: number;
  fireMax: number;
  score: number;
}

export const ENEMY_STATS: Record<EnemyKind, EnemyStat> = {
  scout: { hp: 1, speed: 84, radius: TANK_RADIUS, fireMin: 2.2, fireMax: 3.0, score: 100 },
  heavy: { hp: 3, speed: 58, radius: TANK_RADIUS, fireMin: 2.5, fireMax: 3.4, score: 200 },
  bomber: { hp: 2, speed: 66, radius: TANK_RADIUS, fireMin: 2.6, fireMax: 3.5, score: 250 },
  boss: { hp: 7, speed: 48, radius: BOSS_RADIUS, fireMin: 1.25, fireMax: 1.6, score: 1000 },
};

export interface PowerInfo {
  name: string;
  short: string;
  color: string;
  duration: number;
  blurb: string;
}

export const POWER_INFO: Record<PowerKind, PowerInfo> = {
  triple: { name: 'Triple Shot', short: 'Triple', color: '#ffc93c', duration: 10, blurb: 'Fires three shots at once.' },
  rapid: { name: 'Rapid Fire', short: 'Rapid', color: '#ff8a4c', duration: 10, blurb: 'Fires much faster.' },
  shield: { name: 'Bubble Shield', short: 'Shield', color: '#46d989', duration: 8, blurb: 'Blocks every hit while active.' },
  bomb: { name: 'Mega Bomb', short: 'Bomb', color: '#a56bff', duration: 0, blurb: 'Blasts every enemy instantly.' },
  life: { name: 'Extra Heart', short: 'Heart', color: '#ff4f7d', duration: 0, blurb: 'Restores one heart.' },
};

export const POWER_ORDER: readonly PowerKind[] = ['triple', 'rapid', 'shield', 'bomb', 'life'];