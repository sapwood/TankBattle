import type { EnemyKind, PowerKind, TankKind } from './types';

export const START_HEARTS = 3;
export const MAX_HEARTS = 4;

// Player driving (world units are metres; arena is 56 x 56).
export const PLAYER_MAX_SPEED = 9.2;
export const PLAYER_REVERSE_SPEED = 4.4;
export const PLAYER_ACCEL = 9.5;
export const PLAYER_BRAKE = 17;
export const PLAYER_COAST = 4.2;
export const PLAYER_TURN_RATE = 2.15;
export const TURRET_TURN_RATE = 4.8;
export const TURRET_AUTO_TURN_RATE = 6.6;

export const PLAYER_FIRE_CD = 0.52;
export const RAPID_FIRE_CD = 0.26;
export const SHELL_SPEED = 28;
export const SHELL_LIFE = 1.45;
export const SHELL_RADIUS = 0.2;
export const SHELL_MAX_ENEMY = 26;
export const SHELL_MAX_BOSS = 40;

export const COMBO_WINDOW = 4.2;
export const ITEM_LIFETIME = 18;
export const MINE_FUSE = 1.8;
export const MINE_RADIUS = 3.2;
export const WAVE_INTERMISSION = 2.6;
export const ENEMY_BARRAGE_RADIUS = 0;

export const TANK_COLORS: Record<TankKind, string> = {
  player: '#35e0ff',
  scout: '#ffd23f',
  heavy: '#5ee06a',
  bomber: '#ff8a3d',
  boss: '#c77dff',
};

export const TANK_NAMES: Record<TankKind, string> = {
  player: 'Cadet',
  scout: 'Scout',
  heavy: 'Brute',
  bomber: 'Bomber',
  boss: 'Warden',
};

export interface EnemyStat {
  hp: number;
  speed: number;
  radius: number;
  fireMin: number;
  fireMax: number;
  aimTime: number;
  shellSpeed: number;
  turretRate: number;
  turnRate: number;
  accel: number;
  score: number;
  prefMin: number;
  prefMax: number;
}

export const ENEMY_STATS: Record<EnemyKind, EnemyStat> = {
  scout: {
    hp: 2,
    speed: 6.2,
    radius: 0.78,
    fireMin: 1.9,
    fireMax: 2.7,
    aimTime: 0.5,
    shellSpeed: 17,
    turretRate: 2.8,
    turnRate: 2.6,
    accel: 9,
    score: 100,
    prefMin: 7.5,
    prefMax: 11.5,
  },
  heavy: {
    hp: 5,
    speed: 4.0,
    radius: 1.0,
    fireMin: 2.2,
    fireMax: 3.0,
    aimTime: 0.62,
    shellSpeed: 15.5,
    turretRate: 1.7,
    turnRate: 1.75,
    accel: 5.5,
    score: 220,
    prefMin: 6.5,
    prefMax: 10,
  },
  bomber: {
    hp: 3,
    speed: 4.8,
    radius: 0.9,
    fireMin: 2.4,
    fireMax: 3.2,
    aimTime: 0.58,
    shellSpeed: 14.5,
    turretRate: 1.9,
    turnRate: 2.0,
    accel: 6.2,
    score: 260,
    prefMin: 8,
    prefMax: 12,
  },
  boss: {
    hp: 22,
    speed: 3.3,
    radius: 1.48,
    fireMin: 1.55,
    fireMax: 2.1,
    aimTime: 0.55,
    shellSpeed: 16.5,
    turretRate: 1.5,
    turnRate: 1.35,
    accel: 4.5,
    score: 1200,
    prefMin: 8,
    prefMax: 13,
  },
};

export interface PowerInfo {
  name: string;
  short: string;
  color: string;
  duration: number;
  blurb: string;
}

export const POWER_INFO: Record<PowerKind, PowerInfo> = {
  triple: { name: 'Triple Shot', short: 'Triple', color: '#ffd23f', duration: 12, blurb: 'Fires three shells in a fan.' },
  rapid: { name: 'Rapid Fire', short: 'Rapid', color: '#ff9f43', duration: 12, blurb: 'Reloads much faster.' },
  shield: { name: 'Shield', short: 'Shield', color: '#6cff8f', duration: 9, blurb: 'Blocks hits while active.' },
  life: { name: 'Repair Kit', short: 'Repair', color: '#ff5c7a', duration: 0, blurb: 'Restores one heart.' },
};

export const POWER_ORDER: readonly PowerKind[] = ['triple', 'rapid', 'shield', 'life'];