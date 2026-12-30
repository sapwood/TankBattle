export type Dir = 0 | 1 | 2 | 3; // up, right, down, left
export type Team = 'player' | 'enemy';
export type EnemyKind = 'scout' | 'heavy' | 'bomber' | 'boss';
export type TankKind = 'player' | EnemyKind;
export type PowerKind = 'triple' | 'rapid' | 'shield' | 'bomb' | 'life';
export type SimPhase = 'playing' | 'won' | 'lost';
export type SimMode = 'campaign' | 'endless' | 'daily';
export type WaveState = 'active' | 'intermission';

export interface Tank {
  id: number;
  team: Team;
  kind: TankKind;
  x: number;
  y: number;
  /** Hull / turret facing direction. */
  dir: Dir;
  /** Direction the hull is actually driving along (lags behind dir during turns). */
  moveDir: Dir;
  /** Signed forward speed in px/s (never negative; braking precedes turning around). */
  vel: number;
  /** Seconds left before the pending turn completes. */
  turnTimer: number;
  /** Direction waiting for the brake/turn delay, or -1 when not turning. */
  pendingDir: Dir | -1;
  hp: number;
  maxHp: number;
  radius: number;
  speed: number;
  cooldown: number;
  invuln: number;
  hitFlash: number;
  alive: boolean;
  triple: number;
  rapid: number;
  shield: number;
  fireTimer: number;
  aiming: boolean;
  aimTimer: number;
  aimDir: Dir;
  aiDir: Dir;
  aiTimer: number;
  mineTimer: number;
  enraged: boolean;
  /** 0 for Player 1, 1 for Player 2; only set on player tanks. */
  playerIndex?: 0 | 1;
}

export interface Wall {
  col: number;
  row: number;
  x: number;
  y: number;
  steel: boolean;
}

export interface Bullet {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  team: Team;
  radius: number;
  color: string;
  boss: boolean;
  alive: boolean;
}

export interface Item {
  id: number;
  kind: PowerKind;
  x: number;
  y: number;
  life: number;
}

export interface Mine {
  id: number;
  x: number;
  y: number;
  timer: number;
}

export interface LevelResult {
  levelIndex: number;
  mode: SimMode;
  won: boolean;
  score: number;
  stars: number;
  elapsed: number;
  parTime: number;
  kills: number;
  totalEnemies: number;
  heartsLost: number;
  maxCombo: number;
  timeBonus: number;
  noDamageBonus: number;
  waveBonus: number;
  /** 1-based wave reached when the run ended. */
  wave: number;
  totalWaves: number;
  wavesCleared: number;
}

export interface SimInput {
  dir: Dir | -1;
  fire: boolean;
}

export type SimEvent =
  | { type: 'shoot'; team: Team; x: number; y: number; dir: Dir; kind: TankKind; playerIndex?: 0 | 1 }
  | { type: 'enemyAim'; x: number; y: number; dir: Dir; kind: TankKind; duration: number }
  | { type: 'bulletImpact'; x: number; y: number; steel: boolean }
  | { type: 'brickDestroyed'; x: number; y: number; byPlayer: boolean }
  | {
      type: 'tankHit';
      x: number;
      y: number;
      team: Team;
      kind: TankKind;
      shielded: boolean;
      hp: number;
      playerIndex?: 0 | 1;
    }
  | {
      type: 'tankDestroyed';
      x: number;
      y: number;
      team: Team;
      kind: TankKind;
      points: number;
      combo: number;
      mult: number;
      playerIndex?: 0 | 1;
    }
  | { type: 'playerHurt'; x: number; y: number; playerIndex?: 0 | 1 }
  | { type: 'pickup'; x: number; y: number; kind: PowerKind }
  | { type: 'itemSpawned'; x: number; y: number; kind: PowerKind }
  | { type: 'bomb'; x: number; y: number }
  | { type: 'mineDropped'; x: number; y: number }
  | { type: 'mineExploded'; x: number; y: number }
  | { type: 'bulletClash'; x: number; y: number }
  | { type: 'combo'; combo: number; mult: number }
  | { type: 'bossEnraged'; x: number; y: number }
  | { type: 'waveStart'; wave: number; total: number; boss: boolean }
  | { type: 'waveClear'; wave: number; bonus: number; final: boolean }
  | { type: 'enemySpawn'; x: number; y: number; kind: EnemyKind; duration: number }
  | { type: 'enemySpawned'; x: number; y: number; kind: EnemyKind }
  | { type: 'arenaChanged'; levelIndex: number; name: string }
  | { type: 'levelWon'; result: LevelResult }
  | { type: 'levelLost'; result: LevelResult };