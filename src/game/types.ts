export type EnemyKind = 'scout' | 'heavy' | 'bomber' | 'boss';
export type TankKind = 'player' | EnemyKind;
export type PowerKind = 'triple' | 'rapid' | 'shield' | 'life';
export type SimPhase = 'playing' | 'won' | 'lost';
export type WaveState = 'active' | 'intermission';
export type RampSide = 'n' | 's' | 'e' | 'w';
export type ObstacleKind = 'cover' | 'pillar' | 'crate';
export type HazardKind = 'energy' | 'lava';

export interface RaisedSurface {
  id: string;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  /** Absolute height of the flat top. */
  height: number;
  /** Height at the edges where ramps begin (defaults to 0 / ground). */
  base?: number;
  ramps: Array<{ side: RampSide; length: number }>;
}

export interface HazardZone {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  kind: HazardKind;
}

export interface ObstacleDef {
  id: string;
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  kind: ObstacleKind;
  destructible?: boolean;
  hp?: number;
}

export interface Obstacle extends ObstacleDef {
  hp: number;
  maxHp: number;
  alive: boolean;
  baseY: number;
  topY: number;
}

export interface MissionDef {
  id: number;
  name: string;
  world: number;
  parTime: number;
  blurb: string;
  width: number;
  depth: number;
  playerSpawn: { x: number; z: number; yaw: number };
  surfaces: RaisedSurface[];
  hazards: HazardZone[];
  obstacles: ObstacleDef[];
  spawns: Array<{ x: number; z: number }>;
  waves: EnemyKind[][];
  bossName?: string;
}

export interface Tank {
  id: number;
  team: 'player' | 'enemy';
  kind: TankKind;
  x: number;
  z: number;
  y: number;
  /** Hull heading. Forward = (-sin(yaw), 0, -cos(yaw)). */
  yaw: number;
  /** Signed forward speed in world units per second. */
  speed: number;
  /** World-space turret angle, same convention as yaw. */
  turretYaw: number;
  hp: number;
  maxHp: number;
  radius: number;
  maxSpeed: number;
  accel: number;
  turnRate: number;
  turretRate: number;
  cooldown: number;
  invuln: number;
  hitFlash: number;
  alive: boolean;
  // Player power-ups.
  triple: number;
  rapid: number;
  shield: number;
  // Enemy AI.
  fireTimer: number;
  aimTimer: number;
  aiming: boolean;
  aimX: number;
  aimY: number;
  aimZ: number;
  hasAimTarget: boolean;
  aiTimer: number;
  aiYaw: number;
  strafeDir: number;
  mineTimer: number;
  barrageTimer: number;
  volley: number;
  enraged: boolean;
  // Resolved player aim point (either manual cursor or auto-aim).
  aimPointX: number;
  aimPointY: number;
  aimPointZ: number;
  autoAim: boolean;
  /** True when the player is steering the turret with the cursor. */
  manualAim: boolean;
}

export interface Shell {
  id: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  team: 'player' | 'enemy';
  ownerKind: TankKind;
  radius: number;
  life: number;
  gravity: number;
  alive: boolean;
  color: string;
  big: boolean;
}

export interface ItemPickup {
  id: number;
  kind: PowerKind;
  x: number;
  z: number;
  y: number;
  life: number;
}

export interface Mine {
  id: number;
  x: number;
  z: number;
  y: number;
  timer: number;
  fuse: number;
}

export interface SpawnOrder {
  kind: EnemyKind;
  x: number;
  z: number;
  delay: number;
  total: number;
  wave: number;
}

export interface SimInput {
  /** -1..1: forward / reverse throttle. */
  throttle: number;
  /** -1..1: +1 steers left, -1 steers right. */
  steer: number;
  fire: boolean;
  /** True when aimX/aimZ come from the mouse cursor; false/absent = auto-aim. */
  manualAim?: boolean;
  aimX?: number | null;
  aimZ?: number | null;
}

export interface LevelResult {
  levelIndex: number;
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
  wave: number;
  totalWaves: number;
  wavesCleared: number;
}

export type SimEvent =
  | { type: 'shoot'; team: 'player' | 'enemy'; kind: TankKind; x: number; y: number; z: number; vx: number; vy: number; vz: number; big?: boolean }
  | { type: 'enemyAim'; x: number; y: number; z: number; tx: number; ty: number; tz: number; kind: EnemyKind; duration: number }
  | { type: 'tankHit'; x: number; y: number; z: number; team: 'player' | 'enemy'; kind: TankKind; shielded: boolean; hp: number }
  | { type: 'playerHurt'; x: number; y: number; z: number }
  | { type: 'tankDestroyed'; x: number; y: number; z: number; team: 'player' | 'enemy'; kind: TankKind; points: number; combo: number; mult: number }
  | { type: 'combo'; combo: number; mult: number }
  | { type: 'bulletImpact'; x: number; y: number; z: number; steel: boolean; ground?: boolean }
  | { type: 'obstacleDestroyed'; x: number; y: number; z: number; kind: ObstacleKind; byPlayer: boolean }
  | { type: 'itemSpawned'; x: number; y: number; z: number; kind: PowerKind }
  | { type: 'pickup'; x: number; y: number; z: number; kind: PowerKind }
  | { type: 'mineDropped'; x: number; y: number; z: number }
  | { type: 'mineExploded'; x: number; y: number; z: number }
  | { type: 'bossEnraged'; x: number; y: number; z: number }
  | { type: 'bossBarrage'; x: number; y: number; z: number }
  | { type: 'enemySpawn'; x: number; z: number; kind: EnemyKind; duration: number }
  | { type: 'enemySpawned'; x: number; z: number; kind: EnemyKind }
  | { type: 'waveStart'; wave: number; total: number; boss: boolean }
  | { type: 'waveClear'; wave: number; bonus: number; final: boolean }
  | { type: 'levelWon'; result: LevelResult }
  | { type: 'levelLost'; result: LevelResult };