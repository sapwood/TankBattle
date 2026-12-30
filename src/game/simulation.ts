import {
  ARENA_MAX_Y,
  ARENA_MIN_Y,
  BOSS_BULLET_CAP,
  BOSS_BULLET_SPEED,
  BULLET_SPEED,
  CELL,
  COLS,
  COMBO_WINDOW,
  CORNER_SPEED_FACTOR,
  ENEMY_CORNER_SPEED_FACTOR,
  DX,
  DY,
  ENDLESS_ARENA_WAVES,
  ENDLESS_BOSS_EVERY,
  ENEMY_BULLET_CAP,
  ENEMY_BULLET_SPEED,
  ENEMY_STATS,
  ITEM_LIFETIME,
  MAX_HEARTS,
  MAX_ITEMS,
  MINE_FUSE,
  PLAYER_ACCEL,
  PLAYER_BRAKE,
  PLAYER_BULLET_COLORS,
  PLAYER_COAST,
  PLAYER_MAGNET_RADIUS,
  PLAYER_MAGNET_SPEED,
  PLAYER_FIRE_CD,
  PLAYER_SPEED,
  PLAYER_TURN_DELAY,
  POWER_INFO,
  RAPID_FIRE_CD,
  ROWS,
  START_HEARTS,
  TANK_RADIUS,
  VIEW_H,
  VIEW_W,
  WAVE_INTERMISSION,
} from './constants';
import {
  LEVELS,
  campaignEnemyTotal,
  getEndlessRoster,
  getLevel,
  getWaveRoster,
  type LevelDef,
} from './levels';
import type {
  Bullet,
  Dir,
  EnemyKind,
  Item,
  LevelResult,
  Mine,
  PowerKind,
  SimEvent,
  SimInput,
  SimMode,
  SimPhase,
  Tank,
  Wall,
  WaveState,
} from './types';

export interface SimOptions {
  rng?: () => number;
  mode?: SimMode;
  /** Rotates the arena order in Endless / Daily runs so each run opens somewhere new. */
  arenaOffset?: number;
  /** 1 for solo play, 2 for local two-player co-op. */
  players?: 1 | 2;
}

type DamageSource = 'bullet' | 'bomb' | 'mine' | 'debug';

interface SpawnOrder {
  kind: EnemyKind;
  x: number;
  y: number;
  delay: number;
  wave: number;
}

interface DriveConfig {
  maxSpeed: number;
  accel: number;
  brake: number;
  coast: number;
  turnDelay: number;
  cornerFactor: number;
}

type DriveResult = 'driving' | 'turning' | 'blocked';
type MoveResult = 'moved' | 'aligned' | 'blocked';

const TAU = Math.PI * 2;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}

function dirAngle(dir: Dir): number {
  return Math.atan2(DY[dir], DX[dir]);
}

function markerKind(ch: string): EnemyKind | null {
  if (ch === '1') return 'scout';
  if (ch === '2') return 'heavy';
  if (ch === '3') return 'bomber';
  if (ch === '4') return 'boss';
  return null;
}

export class GameSim {
  readonly mode: SimMode;
  /** Campaign level index, or the current arena index in Endless Survival. */
  levelIndex: number;
  level: LevelDef;

  walls: Wall[] = [];
  tanks: Tank[] = [];
  bullets: Bullet[] = [];
  items: Item[] = [];
  mines: Mine[] = [];

  phase: SimPhase = 'playing';
  score = 0;
  elapsed = 0;
  kills = 0;
  totalEnemies = 0;
  heartsLost = 0;
  combo = 0;
  comboTimer = 0;
  maxCombo = 0;
  wave = 1;
  totalWaves = 0;
  wavesCleared = 0;
  waveBonus = 0;
  waveState: WaveState = 'active';
  waveTimer = 0;
  spawnQueue: SpawnOrder[] = [];
  result: LevelResult | null = null;
  events: SimEvent[] = [];

  private readonly rng: () => number;
  private readonly arenaOffset: number;
  private readonly playerTanks: Tank[] = [];
  /** Number of active player tanks (1 solo, 2 co-op). */
  readonly playerCount: number;
  private nextId = 1;
  private bossSpawn = { x: CELL * 7.5, y: CELL / 2 };
  private spawnSlots: Array<{ x: number; y: number }> = [];
  private openCells: Array<{ x: number; y: number }> = [];

  constructor(levelIndex: number, opts: SimOptions = {}) {
    this.mode = opts.mode ?? 'campaign';
    this.levelIndex = clamp(Math.round(levelIndex), 0, LEVELS.length - 1);
    this.level = getLevel(this.levelIndex);
    this.rng = opts.rng ?? Math.random;
    this.arenaOffset = Math.abs(Math.round(opts.arenaOffset ?? 0));
    this.playerCount = opts.players === 2 ? 2 : 1;

    for (let i = 0; i < this.playerCount; i++) {
      const tank: Tank = {
        id: this.nextId++,
        team: 'player',
        kind: 'player',
        playerIndex: i === 0 ? 0 : 1,
        x: CELL * 7.5,
        y: CELL * 8.5,
        dir: 0,
        moveDir: 0,
        vel: 0,
        turnTimer: 0,
        pendingDir: -1,
        hp: START_HEARTS,
        maxHp: MAX_HEARTS,
        radius: TANK_RADIUS,
        speed: PLAYER_SPEED,
        cooldown: 0,
        invuln: 2.0,
        hitFlash: 0,
        alive: true,
        triple: 0,
        rapid: 0,
        shield: 0,
        fireTimer: 0,
        aiming: false,
        aimTimer: 0,
        aimDir: 0,
        aiDir: 0,
        aiTimer: 0,
        mineTimer: 0,
        enraged: false,
      };
      this.playerTanks.push(tank);
      this.tanks.push(tank);
    }

    this.buildArena(this.level, true);
    if (this.mode === 'campaign') {
      this.totalWaves = this.level.waves;
      this.totalEnemies = campaignEnemyTotal(this.levelIndex);
    } else {
      this.totalWaves = 0;
      this.totalEnemies = 0;
    }
    this.beginWave(1);
  }

  get player(): Tank {
    return this.playerTanks[0];
  }

  get player2(): Tank | null {
    return this.playerTanks[1] ?? null;
  }

  get players(): readonly Tank[] {
    return this.playerTanks;
  }

  get boss(): Tank | null {
    return this.tanks.find((t) => t.alive && t.kind === 'boss') ?? null;
  }

  get bossName(): string {
    return this.mode !== 'campaign' ? 'BLUEBERRY WARDEN' : (this.level.bossName ?? 'BOSS');
  }

  get buffs() {
    const p = this.player;
    return { triple: p.triple, rapid: p.rapid, shield: p.shield };
  }

  get isFinalWave(): boolean {
    return this.mode === 'campaign' && this.wave >= this.totalWaves;
  }

  enemiesAlive(): number {
    let n = 0;
    for (const t of this.tanks) if (t.team === 'enemy' && t.alive) n++;
    return n;
  }

  /** Enemies still alive or queued to spawn in the current wave. */
  waveEnemiesRemaining(): number {
    return this.enemiesAlive() + this.spawnQueue.length;
  }

  consumeEvents(): SimEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  // ---------------------------------------------------------------- utilities

  private rand(): number {
    return this.rng();
  }

  private range(min: number, max: number): number {
    return min + (max - min) * this.rand();
  }

  private chance(p: number): boolean {
    return this.rand() < p;
  }

  /** Closest living player tank; enemies split their attention between co-op partners. */
  private nearestPlayer(x: number, y: number): Tank | null {
    let best: Tank | null = null;
    let bestDist = Infinity;
    for (const p of this.playerTanks) {
      if (!p.alive) continue;
      const d = dist(x, y, p.x, p.y);
      if (d < bestDist) {
        bestDist = d;
        best = p;
      }
    }
    return best;
  }

  private wallAtCell(col: number, row: number): Wall | undefined {
    return this.walls.find((w) => w.col === col && w.row === row);
  }

  private wallAtPoint(x: number, y: number): Wall | undefined {
    const col = Math.floor(x / CELL);
    const row = Math.floor(y / CELL);
    if (col < 0 || col >= COLS || row < 0 || row >= ROWS) return undefined;
    return this.wallAtCell(col, row);
  }

  private circleHitsWall(x: number, y: number, radius: number): boolean {
    const c0 = Math.max(0, Math.floor((x - radius) / CELL));
    const c1 = Math.min(COLS - 1, Math.floor((x + radius) / CELL));
    const r0 = Math.max(0, Math.floor((y - radius) / CELL));
    const r1 = Math.min(ROWS - 1, Math.floor((y + radius) / CELL));
    for (let row = r0; row <= r1; row++) {
      for (let col = c0; col <= c1; col++) {
        const w = this.wallAtCell(col, row);
        if (!w) continue;
        const nx = clamp(x, w.x, w.x + CELL);
        const ny = clamp(y, w.y, w.y + CELL);
        const ddx = x - nx;
        const ddy = y - ny;
        if (ddx * ddx + ddy * ddy < radius * radius - 0.01) return true;
      }
    }
    return false;
  }

  private canOccupy(self: Tank, x: number, y: number, radius: number): boolean {
    if (x < radius + 6 || x > VIEW_W - radius - 6) return false;
    if (y < radius + 6 || y > VIEW_H - radius - 6) return false;
    if (this.circleHitsWall(x, y, radius)) return false;
    for (const other of this.tanks) {
      if (other === self || !other.alive) continue;
      const minDist = radius + other.radius - 2;
      const ddx = other.x - x;
      const ddy = other.y - y;
      if (ddx * ddx + ddy * ddy < minDist * minDist) return false;
    }
    return true;
  }

  private buildArena(level: LevelDef, placePlayer: boolean): void {
    this.walls = [];
    this.bossSpawn = { x: CELL * 7.5, y: CELL / 2 };
    this.spawnSlots = [];
    this.openCells = [];

    const markerSlots: Array<{ x: number; y: number }> = [];
    let spawn = { x: CELL * 7.5, y: CELL * 8.5 };

    for (let row = 0; row < level.map.length; row++) {
      const line = level.map[row];
      for (let col = 0; col < line.length; col++) {
        const ch = line[col];
        const x = col * CELL;
        const y = row * CELL;
        const cx = x + CELL / 2;
        const cy = y + CELL / 2;
        if (ch === 'b' || ch === '#') {
          this.walls.push({ col, row, x, y, steel: ch === '#' });
          continue;
        }
        this.openCells.push({ x: cx, y: cy });
        if (ch === 'p') {
          spawn = { x: cx, y: cy };
        } else if (ch === '4') {
          this.bossSpawn = { x: cx, y: cy };
        } else if (markerKind(ch)) {
          markerSlots.push({ x: cx, y: cy });
        }
      }
    }

    // Prefer the map's enemy markers as portals, then fill up with clear top-row cells.
    this.spawnSlots = [...markerSlots];
    const addSlot = (x: number, y: number): void => {
      if (this.spawnSlots.some((s) => dist(s.x, s.y, x, y) < CELL * 0.5)) return;
      this.spawnSlots.push({ x, y });
    };
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < COLS; col++) {
        if (this.wallAtCell(col, row)) continue;
        addSlot(col * CELL + CELL / 2, row * CELL + CELL / 2);
      }
    }
    if (this.spawnSlots.length === 0) this.spawnSlots.push({ x: CELL * 7.5, y: CELL / 2 });

    if (placePlayer) {
      this.playerTanks.forEach((tank, i) => {
        let x = spawn.x;
        if (i > 0) {
          const leftX = spawn.x - CELL;
          const leftCol = Math.floor(leftX / CELL);
          const row = Math.floor(spawn.y / CELL);
          const leftFree = leftX >= TANK_RADIUS + 6 && !this.wallAtCell(leftCol, row);
          const rightX = spawn.x + CELL;
          const rightCol = Math.floor(rightX / CELL);
          const rightFree = rightX <= VIEW_W - TANK_RADIUS - 6 && !this.wallAtCell(rightCol, row);
          x = leftFree ? leftX : rightFree ? rightX : spawn.x;
        }
        tank.x = x;
        tank.y = spawn.y;
        tank.dir = 0;
        tank.moveDir = 0;
        tank.vel = 0;
        tank.pendingDir = -1;
        tank.turnTimer = 0;
      });
    }
  }

  // ----------------------------------------------------------- physical driving

  private playerDrive(maxSpeed: number): DriveConfig {
    return {
      maxSpeed,
      accel: PLAYER_ACCEL,
      brake: PLAYER_BRAKE,
      coast: PLAYER_COAST,
      turnDelay: PLAYER_TURN_DELAY,
      cornerFactor: CORNER_SPEED_FACTOR,
    };
  }

  private enemyDrive(t: Tank): DriveConfig {
    const maxSpeed = t.speed * (t.enraged ? 1.22 : 1);
    const turnDelay =
      t.kind === 'scout' ? 0.08 : t.kind === 'bomber' ? 0.12 : t.kind === 'heavy' ? 0.16 : 0.22;
    return {
      maxSpeed,
      accel: maxSpeed * 4.5,
      brake: maxSpeed * 7.5,
      coast: maxSpeed * 2.4,
      turnDelay,
      cornerFactor: ENEMY_CORNER_SPEED_FACTOR,
    };
  }

  /**
   * Moves a tank along its heading with magnetic lane alignment. When the direct
   * diagonal move is blocked, it first tries to slide onto the lane (so turning
   * into a corridor feels forgiving), then tries the raw forward step.
   */
  private moveTankAlong(t: Tank, dir: Dir, distance: number, dt: number): MoveResult {
    const horizontal = dir === 1 || dir === 3;
    const dx = DX[dir] * distance;
    const dy = DY[dir] * distance;
    const laneX = CELL / 2 + Math.round((t.x - CELL / 2) / CELL) * CELL;
    const laneY = CELL / 2 + Math.round((t.y - CELL / 2) / CELL) * CELL;
    const perp = horizontal ? t.y : t.x;
    const laneTarget = horizontal ? laneY : laneX;
    const diff = laneTarget - perp;
    const snap = Math.sign(diff) * Math.min(Math.abs(diff), Math.max(distance * 1.25, TANK_RADIUS * 2.4 * dt));

    const nx = t.x + dx + (horizontal ? 0 : snap);
    const ny = t.y + dy + (horizontal ? snap : 0);
    if (this.canOccupy(t, nx, ny, t.radius)) {
      t.x = nx;
      t.y = ny;
      return 'moved';
    }

    if (Math.abs(snap) > 0.05) {
      const ax = t.x + (horizontal ? 0 : snap);
      const ay = t.y + (horizontal ? snap : 0);
      if (this.canOccupy(t, ax, ay, t.radius)) {
        t.x = ax;
        t.y = ay;
        return 'aligned';
      }
    }

    if (this.canOccupy(t, t.x + dx, t.y + dy, t.radius)) {
      t.x += dx;
      t.y += dy;
      return 'moved';
    }
    return 'blocked';
  }

  private advanceTank(t: Tank, dt: number): MoveResult {
    if (t.vel <= 0.01) return 'blocked';
    const result = this.moveTankAlong(t, t.moveDir, t.vel * dt, dt);
    if (result === 'blocked') t.vel = 0;
    else if (result === 'aligned') t.vel *= 0.985;
    return result;
  }

  /**
   * Smooth arcade handling: direction changes take effect on the same frame with a
   * soft speed carry (no sluggish turn delay), acceleration is snappy, and
   * releasing the stick lets the tank glide gently to a stop.
   */
  private driveTank(t: Tank, desired: Dir | -1, dt: number, cfg: DriveConfig): DriveResult {
    if (desired === -1) {
      t.pendingDir = -1;
      t.turnTimer = 0;
      if (t.vel > 0) t.vel = Math.max(0, t.vel - cfg.coast * dt);
      const rolled = this.advanceTank(t, dt);
      return rolled === 'blocked' ? 'blocked' : 'driving';
    }

    if (desired !== t.moveDir) {
      const opposite = (desired + 2) % 4 === t.moveDir;
      const carry = opposite ? cfg.cornerFactor * 0.62 : cfg.cornerFactor;
      t.moveDir = desired;
      t.dir = desired;
      t.pendingDir = -1;
      t.turnTimer = 0;
      t.vel = Math.min(t.vel, cfg.maxSpeed * carry);
    }

    if (t.vel < cfg.maxSpeed) {
      t.vel = Math.min(cfg.maxSpeed, t.vel + cfg.accel * dt);
    } else if (t.vel > cfg.maxSpeed) {
      t.vel = Math.max(cfg.maxSpeed, t.vel - cfg.brake * dt);
    }
    const result = this.advanceTank(t, dt);
    return result === 'blocked' ? 'blocked' : 'driving';
  }

  // ------------------------------------------------------------- wave plumbing

  private pickSpawnSlot(index: number, used: Array<{ x: number; y: number }>): { x: number; y: number } {
    const slots = this.spawnSlots;
    for (let k = 0; k < slots.length; k++) {
      const slot = slots[(index + k) % slots.length];
      if (used.some((u) => dist(u.x, u.y, slot.x, slot.y) < 24)) continue;
      if (this.playerTanks.some((p) => p.alive && dist(slot.x, slot.y, p.x, p.y) < 86)) continue;
      if (this.tanks.some((t) => t.alive && dist(t.x, t.y, slot.x, slot.y) < t.radius + TANK_RADIUS + 8)) continue;
      return slot;
    }
    return slots[index % slots.length];
  }

  private pickBossSlot(used: Array<{ x: number; y: number }>): { x: number; y: number } {
    const preferred = this.bossSpawn;
    if (this.playerTanks.every((p) => dist(preferred.x, preferred.y, p.x, p.y) >= 120)) return preferred;
    return this.pickSpawnSlot(0, used);
  }

  private beginWave(waveNumber: number): void {
    this.wave = waveNumber;
    this.waveState = 'active';
    this.waveTimer = 0;

    if (this.mode !== 'campaign') {
      const arenaIndex =
        (Math.floor((waveNumber - 1) / ENDLESS_ARENA_WAVES) + this.arenaOffset) % LEVELS.length;
      if (arenaIndex !== this.levelIndex) this.enterEndlessArena(arenaIndex);
    }

    const roster =
      this.mode === 'campaign'
        ? getWaveRoster(this.levelIndex, waveNumber - 1)
        : getEndlessRoster(waveNumber);
    const hasBoss = roster.includes('boss');
    this.events.push({ type: 'waveStart', wave: waveNumber, total: this.totalWaves, boss: hasBoss });

    const used: Array<{ x: number; y: number }> = [];
    roster.forEach((kind, index) => {
      const slot = kind === 'boss' ? this.pickBossSlot(used) : this.pickSpawnSlot(index, used);
      used.push(slot);
      const delay = kind === 'boss' ? 0.9 : 0.55 + index * 0.5;
      this.spawnQueue.push({ kind, x: slot.x, y: slot.y, delay, wave: waveNumber });
      this.events.push({ type: 'enemySpawn', x: slot.x, y: slot.y, kind, duration: delay });
    });
  }

  private enterEndlessArena(arenaIndex: number): void {
    this.levelIndex = arenaIndex;
    this.level = getLevel(arenaIndex);
    this.buildArena(this.level, true);
    for (const p of this.playerTanks) {
      p.invuln = Math.max(p.invuln, 1.6);
      p.vel = 0;
      p.pendingDir = -1;
      p.turnTimer = 0;
      p.dir = 0;
      p.moveDir = 0;
    }
    this.bullets = [];
    this.mines = [];
    this.items = [];
    this.spawnQueue = [];
    this.events.push({ type: 'arenaChanged', levelIndex: arenaIndex, name: this.level.name });
  }

  private spawnEnemy(order: SpawnOrder): void {
    const stat = ENEMY_STATS[order.kind];
    const world = this.level.world;
    const boss = order.kind === 'boss';
    let hp = stat.hp;
    let speedScale: number;
    let fireScale: number;

    if (this.mode !== 'campaign') {
      const w = order.wave;
      speedScale = Math.min(1.75, 1 + w * 0.025);
      fireScale = Math.max(0.55, 1 - w * 0.018);
      if (order.kind === 'scout') hp = 1 + Math.floor((w - 1) / 8);
      else if (order.kind === 'heavy') hp = 3 + Math.floor((w - 1) / 3);
      else if (order.kind === 'bomber') hp = 2 + Math.floor((w - 1) / 4);
      else hp = 8 + Math.floor(w / ENDLESS_BOSS_EVERY) * 3;
    } else {
      const waveIndex = order.wave - 1;
      speedScale = (1 + world * 0.045) * (1 + waveIndex * 0.05);
      fireScale = Math.max(0.66, 1 - world * 0.04 - waveIndex * 0.045);
      if (order.kind === 'heavy') hp = stat.hp + (world >= 2 ? 1 : 0);
      else if (order.kind === 'bomber') hp = stat.hp + (world >= 3 ? 1 : 0);
      else if (boss) hp = 8 + world * 2;
    }

    this.tanks.push({
      id: this.nextId++,
      team: 'enemy',
      kind: order.kind,
      x: order.x,
      y: order.y,
      dir: 2,
      moveDir: 2,
      vel: 0,
      turnTimer: 0,
      pendingDir: -1,
      hp,
      maxHp: hp,
      radius: stat.radius,
      speed: stat.speed * speedScale,
      cooldown: 0,
      invuln: 0.35,
      hitFlash: 0,
      alive: true,
      triple: 0,
      rapid: 0,
      shield: 0,
      fireTimer: this.range(stat.fireMin, stat.fireMax) * fireScale * (boss ? 0.85 : 1),
      aiming: false,
      aimTimer: 0,
      aimDir: 2,
      aiDir: 2,
      aiTimer: 0,
      mineTimer: this.range(2.2, 3.6),
      enraged: false,
    });
    this.events.push({ type: 'enemySpawned', x: order.x, y: order.y, kind: order.kind });
  }

  private dropSupply(): void {
    const p = this.player;
    const candidates = this.openCells.filter(
      (c) => this.playerTanks.every((pl) => dist(c.x, c.y, pl.x, pl.y) > 110) && c.y > CELL * 0.8,
    );
    const pool = candidates.length > 0 ? candidates : this.openCells;
    const spot = pool.length > 0 ? pool[Math.floor(this.rand() * pool.length)] : { x: p.x, y: p.y };

    const roll = this.rand();
    let kind: PowerKind;
    if (roll < 0.24) kind = 'triple';
    else if (roll < 0.48) kind = 'rapid';
    else if (roll < 0.72) kind = 'shield';
    else if (roll < 0.84) kind = 'bomb';
    else kind = 'life';
    if (p.hp <= 1 && kind !== 'life' && this.chance(0.55)) kind = 'life';
    if (kind === 'life' && p.hp >= MAX_HEARTS) kind = 'shield';

    if (this.items.length >= MAX_ITEMS) this.items.shift();
    this.items.push({ id: this.nextId++, kind, x: spot.x, y: spot.y, life: ITEM_LIFETIME });
    this.events.push({ type: 'itemSpawned', x: spot.x, y: spot.y, kind });
  }

  private checkWaveProgress(): void {
    if (this.phase !== 'playing' || this.waveState !== 'active') return;
    if (this.spawnQueue.length > 0 || this.enemiesAlive() > 0) return;

    const final = this.isFinalWave;
    const bonus = final ? 0 : 100 * this.wave;
    if (bonus > 0) {
      this.score += bonus;
      this.waveBonus += bonus;
    }
    this.events.push({ type: 'waveClear', wave: this.wave, bonus, final });

    if (final) {
      this.wavesCleared = this.totalWaves;
      this.finish(true);
      return;
    }

    this.wavesCleared = Math.max(this.wavesCleared, this.wave);
    // Sweep enemy fire and mines so the breather between waves is safe.
    this.bullets = this.bullets.filter((b) => b.team === 'player');
    this.mines = [];
    this.dropSupply();
    this.waveState = 'intermission';
    this.waveTimer = WAVE_INTERMISSION;
  }

  // ------------------------------------------------------------------- update

  update(rawDt: number, input: SimInput | SimInput[]): void {
    if (this.phase !== 'playing') return;
    const inputs = Array.isArray(input) ? input : [input];
    const dt = clamp(rawDt, 0, 0.05);
    if (dt <= 0) return;

    this.elapsed += dt;
    if (this.combo > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.combo = 0;
        this.comboTimer = 0;
      }
    }

    if (this.waveState === 'intermission') {
      this.waveTimer -= dt;
      for (const tank of this.tanks) {
        if (!tank.alive) continue;
        tank.invuln = Math.max(0, tank.invuln - dt);
        tank.hitFlash = Math.max(0, tank.hitFlash - dt);
        if (tank.team === 'player') this.updatePlayer(tank, dt, inputs);
      }
      if (this.phase === 'playing') this.updateBullets(dt);
      if (this.phase === 'playing') this.updateMines(dt);
      if (this.phase === 'playing') this.updateItems(dt);
      if (this.phase === 'playing' && this.waveTimer <= 0) this.beginWave(this.wave + 1);
      return;
    }

    // Spawn queued wave enemies once their portal telegraph finishes.
    if (this.spawnQueue.length > 0) {
      const due: SpawnOrder[] = [];
      for (const order of this.spawnQueue) {
        order.delay -= dt;
        if (order.delay <= 0) due.push(order);
      }
      if (due.length > 0) {
        this.spawnQueue = this.spawnQueue.filter((o) => o.delay > 0);
        for (const order of due) {
          if (this.phase === 'playing') this.spawnEnemy(order);
        }
      }
    }

    for (const tank of this.tanks) {
      if (!tank.alive) continue;
      tank.invuln = Math.max(0, tank.invuln - dt);
      tank.hitFlash = Math.max(0, tank.hitFlash - dt);
      if (tank.team === 'player') this.updatePlayer(tank, dt, inputs);
      else this.updateEnemy(tank, dt);
      if (this.phase !== 'playing') break;
    }

    if (this.phase === 'playing') this.updateBullets(dt);
    if (this.phase === 'playing') this.updateMines(dt);
    if (this.phase === 'playing') this.updateItems(dt);
    if (this.phase === 'playing') this.checkWaveProgress();
  }

  private updatePlayer(t: Tank, dt: number, inputs: SimInput[]): void {
    t.cooldown = Math.max(0, t.cooldown - dt);
    t.triple = Math.max(0, t.triple - dt);
    t.rapid = Math.max(0, t.rapid - dt);
    t.shield = Math.max(0, t.shield - dt);

    const input = inputs[t.playerIndex ?? 0] ?? inputs[0] ?? { dir: -1, fire: false };
    this.driveTank(t, input.dir, dt, this.playerDrive(t.speed));
    if (input.fire) this.tryPlayerFire(t);
  }

  private tryPlayerFire(t: Tank): void {
    if (t.cooldown > 0) return;
    t.cooldown = t.rapid > 0 ? RAPID_FIRE_CD : PLAYER_FIRE_CD;
    const base = dirAngle(t.dir);
    const offsets = t.triple > 0 ? [-0.24, 0, 0.24] : [0];
    const mx = t.x + DX[t.dir] * 28;
    const my = t.y + DY[t.dir] * 28;
    const playerIndex = t.playerIndex ?? 0;
    const bulletColor = PLAYER_BULLET_COLORS[playerIndex] ?? PLAYER_BULLET_COLORS[0];
    for (const offset of offsets) {
      const angle = base + offset;
      this.bullets.push({
        id: this.nextId++,
        x: mx,
        y: my,
        vx: Math.cos(angle) * BULLET_SPEED,
        vy: Math.sin(angle) * BULLET_SPEED,
        team: 'player',
        radius: 5,
        color: bulletColor,
        boss: false,
        alive: true,
      });
    }
    this.events.push({
      type: 'shoot',
      team: 'player',
      x: mx,
      y: my,
      dir: t.dir,
      kind: 'player',
      playerIndex,
    });
  }

  private enemyBulletCount(): number {
    let n = 0;
    for (const b of this.bullets) if (b.alive && b.team === 'enemy') n++;
    return n;
  }

  private bulletCap(): number {
    return this.boss ? BOSS_BULLET_CAP : ENEMY_BULLET_CAP;
  }

  private bulletSpeedScale(): number {
    if (this.mode !== 'campaign') return Math.min(1.3, 1 + this.wave * 0.015);
    return Math.min(1.15, 1 + this.level.world * 0.03 + (this.wave - 1) * 0.02);
  }

  private fireIntervalScale(t: Tank): number {
    const base =
      this.mode !== 'campaign'
        ? Math.max(0.55, 1 - this.wave * 0.018)
        : Math.max(0.66, 1 - this.level.world * 0.04 - (this.wave - 1) * 0.045);
    return base * (t.enraged ? 0.78 : 1);
  }

  private updateEnemy(t: Tank, dt: number): void {
    const cfg = this.enemyDrive(t);

    if (t.aiming) {
      t.aimTimer -= dt;
      // Hold position while tracking: brake to a stop instead of gliding at full speed.
      t.vel = Math.max(0, t.vel - cfg.brake * dt);
      if (t.vel > 0.01) this.advanceTank(t, dt);
      if (t.aimTimer <= 0) {
        t.aiming = false;
        this.enemyFire(t);
      }
      return;
    }

    t.fireTimer -= dt;
    const p = this.nearestPlayer(t.x, t.y);
    if (t.fireTimer <= 0 && p) {
      const aim = this.findAimDirection(t, p);
      if (aim !== null && this.hasLineOfSight(t.x, t.y, p.x, p.y)) {
        if (this.enemyBulletCount() < this.bulletCap()) {
          t.dir = aim;
          t.aimDir = aim;
          t.aiming = true;
          t.aimTimer = t.kind === 'boss' ? 0.45 : 0.3;
          this.events.push({
            type: 'enemyAim',
            x: t.x,
            y: t.y,
            dir: aim,
            kind: t.kind,
            duration: t.aimTimer,
          });
          return;
        }
        t.fireTimer = 0.35;
      } else {
        t.fireTimer = Math.min(0.75, this.range(0.4, 0.75));
      }
    }

    t.aiTimer -= dt;
    if (t.aiTimer <= 0) {
      t.aiDir = this.chooseEnemyDirection(t);
      t.aiTimer = this.range(0.2, 0.36);
    }
    const result = this.driveTank(t, t.aiDir, dt, cfg);
    if (result === 'blocked') t.aiTimer = Math.min(t.aiTimer, 0.08);

    if (t.kind === 'bomber') {
      t.mineTimer -= dt;
      if (t.mineTimer <= 0) {
        if (this.mines.length < 3) {
          this.mines.push({ id: this.nextId++, x: t.x, y: t.y, timer: MINE_FUSE });
          this.events.push({ type: 'mineDropped', x: t.x, y: t.y });
        }
        t.mineTimer = this.range(4.6, 5.8);
      }
    }
  }

  private hasLineOfSight(x1: number, y1: number, x2: number, y2: number): boolean {
    const d = Math.hypot(x2 - x1, y2 - y1);
    const steps = Math.max(1, Math.ceil(d / 12));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      if (this.wallAtPoint(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t)) return false;
    }
    return true;
  }

  private cellOf(x: number, y: number): { col: number; row: number } {
    return {
      col: clamp(Math.round((x - CELL / 2) / CELL), 0, COLS - 1),
      row: clamp(Math.round((y - CELL / 2) / CELL), 0, ROWS - 1),
    };
  }

  private findAimDirection(t: Tank, p: Tank): Dir | null {
    const dx = p.x - t.x;
    const dy = p.y - t.y;
    const tol = t.kind === 'boss' ? 24 : 20;
    if (Math.abs(dx) <= tol && Math.abs(dy) >= 26) return dy < 0 ? 0 : 2;
    if (Math.abs(dy) <= tol && Math.abs(dx) >= 26) return dx < 0 ? 3 : 1;
    return null;
  }

  private dominantDirection(ax: number, ay: number, bx: number, by: number): Dir {
    const dx = bx - ax;
    const dy = by - ay;
    if (Math.abs(dx) >= Math.abs(dy)) return dx < 0 ? 3 : 1;
    return dy < 0 ? 0 : 2;
  }

  private bfsDirection(t: Tank): Dir | null {
    const start = this.cellOf(t.x, t.y);
    const p = this.nearestPlayer(t.x, t.y);
    if (!p) return null;
    const target = this.cellOf(p.x, p.y);
    if (start.col === target.col && start.row === target.row) {
      return this.dominantDirection(t.x, t.y, p.x, p.y);
    }

    const visited = new Uint8Array(COLS * ROWS);
    const queueCol: number[] = [start.col];
    const queueRow: number[] = [start.row];
    const queueFirst: number[] = [-1];
    visited[start.row * COLS + start.col] = 1;
    let head = 0;
    let found: Dir | null = null;

    while (head < queueCol.length && found === null) {
      const c = queueCol[head];
      const r = queueRow[head];
      const first = queueFirst[head];
      head++;
      for (let d = 0; d < 4; d++) {
        const nc = c + DX[d];
        const nr = r + DY[d];
        if (nc < 0 || nc >= COLS || nr < 0 || nr >= ROWS) continue;
        if (this.wallAtCell(nc, nr)) continue;
        const key = nr * COLS + nc;
        if (visited[key]) continue;
        visited[key] = 1;
        const nextFirst = first === -1 ? d : first;
        if (nc === target.col && nr === target.row) {
          found = nextFirst as Dir;
          break;
        }
        queueCol.push(nc);
        queueRow.push(nr);
        queueFirst.push(nextFirst);
      }
    }
    return found;
  }

  private chooseEnemyDirection(t: Tank): Dir {
    const bfs = this.bfsDirection(t);
    const wobble = t.kind === 'boss' ? 0 : t.kind === 'scout' ? 0.18 : 0.1;
    if (bfs !== null && !this.chance(wobble)) return bfs;

    const cell = this.cellOf(t.x, t.y);
    const free: Dir[] = [];
    const nonReverse: Dir[] = [];
    for (let d = 0 as Dir; d < 4; d = (d + 1) as Dir) {
      const nc = cell.col + DX[d];
      const nr = cell.row + DY[d];
      if (nc < 0 || nc >= COLS || nr < 0 || nr >= ROWS) continue;
      if (this.wallAtCell(nc, nr)) continue;
      free.push(d);
      if (d !== ((t.moveDir + 2) % 4)) nonReverse.push(d);
    }
    const pool = nonReverse.length > 0 ? nonReverse : free;
    if (pool.length === 0) return t.moveDir;
    const index = Math.min(pool.length - 1, Math.floor(this.rand() * pool.length));
    return pool[index];
  }

  private enemyFire(t: Tank): void {
    if (this.enemyBulletCount() >= this.bulletCap()) {
      t.fireTimer = 0.35;
      return;
    }
    const stat = ENEMY_STATS[t.kind as EnemyKind];
    const speedScale = this.bulletSpeedScale();
    const mx = t.x + DX[t.aimDir] * (t.radius + 8);
    const my = t.y + DY[t.aimDir] * (t.radius + 8);

    if (t.kind === 'boss') {
      const base = dirAngle(t.aimDir);
      for (const offset of [-0.24, 0, 0.24]) {
        const angle = base + offset;
        const speed = BOSS_BULLET_SPEED * speedScale;
        this.bullets.push({
          id: this.nextId++,
          x: mx,
          y: my,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          team: 'enemy',
          radius: 6,
          color: '#8b5cf6',
          boss: true,
          alive: true,
        });
      }
    } else {
      const speed = ENEMY_BULLET_SPEED * speedScale;
      this.bullets.push({
        id: this.nextId++,
        x: mx,
        y: my,
        vx: Math.cos(dirAngle(t.aimDir)) * speed,
        vy: Math.sin(dirAngle(t.aimDir)) * speed,
        team: 'enemy',
        radius: 5.5,
        color: '#ff7a3d',
        boss: false,
        alive: true,
      });
    }
    this.events.push({
      type: 'shoot',
      team: 'enemy',
      x: mx,
      y: my,
      dir: t.aimDir,
      kind: t.kind,
    });

    t.fireTimer = this.range(stat.fireMin, stat.fireMax) * this.fireIntervalScale(t);
  }

  // ------------------------------------------------------------------ bullets

  private updateBullets(dt: number): void {
    const half = dt / 2;
    for (const b of this.bullets) {
      if (this.phase !== 'playing') break;
      if (!b.alive) continue;
      for (let step = 0; step < 2 && b.alive && this.phase === 'playing'; step++) {
        b.x += b.vx * half;
        b.y += b.vy * half;

        if (b.x < 0 || b.x > VIEW_W || b.y < 0 || b.y > VIEW_H) {
          b.alive = false;
          break;
        }

        const wall = this.wallAtPoint(b.x, b.y);
        if (wall) {
          b.alive = false;
          if (wall.steel) {
            this.events.push({ type: 'bulletImpact', x: b.x, y: b.y, steel: true });
          } else {
            this.walls = this.walls.filter((w) => w !== wall);
            const cx = wall.x + CELL / 2;
            const cy = wall.y + CELL / 2;
            this.events.push({ type: 'brickDestroyed', x: cx, y: cy, byPlayer: b.team === 'player' });
            if (b.team === 'player') {
              this.score += 10;
              this.maybeDropItem(cx, cy);
            }
          }
          break;
        }

        let hitTank: Tank | null = null;
        for (const t of this.tanks) {
          if (!t.alive || t.team === b.team) continue;
          const rr = t.radius + b.radius;
          const ddx = t.x - b.x;
          const ddy = t.y - b.y;
          if (ddx * ddx + ddy * ddy <= rr * rr) {
            hitTank = t;
            break;
          }
        }
        if (hitTank) {
          b.alive = false;
          this.damageTank(hitTank, 1, 'bullet');
          break;
        }

        for (const other of this.bullets) {
          if (other === b || !other.alive || other.team === b.team) continue;
          const rr = b.radius + other.radius + 3;
          const ddx = other.x - b.x;
          const ddy = other.y - b.y;
          if (ddx * ddx + ddy * ddy <= rr * rr) {
            other.alive = false;
            b.alive = false;
            this.events.push({
              type: 'bulletClash',
              x: (b.x + other.x) / 2,
              y: (b.y + other.y) / 2,
            });
            break;
          }
        }
      }
    }
    this.bullets = this.bullets.filter((b) => b.alive);
  }

  private damageTank(t: Tank, amount: number, source: DamageSource): void {
    if (!t.alive || this.phase !== 'playing') return;

    if (t.team === 'player') {
      if (t.shield > 0 || t.invuln > 0) {
        this.events.push({
          type: 'tankHit',
          x: t.x,
          y: t.y,
          team: 'player',
          kind: 'player',
          shielded: true,
          hp: t.hp,
          playerIndex: t.playerIndex,
        });
        return;
      }
    } else if (t.invuln > 0 && source === 'bullet') {
      return;
    }

    t.hp -= amount;
    t.hitFlash = 0.14;

    if (t.team === 'player') {
      // Co-op partners share one heart pool so either hero taking a hit costs a heart.
      const sharedHp = Math.max(0, t.hp);
      for (const mate of this.playerTanks) mate.hp = sharedHp;
      t.invuln = 1.8;
      this.heartsLost++;
      this.combo = 0;
      this.comboTimer = 0;
      t.vel = 0;
      t.pendingDir = -1;
      t.turnTimer = 0;
      this.events.push({ type: 'playerHurt', x: t.x, y: t.y, playerIndex: t.playerIndex });
      if (sharedHp <= 0) {
        this.killTank(t);
        return;
      }
      this.events.push({
        type: 'tankHit',
        x: t.x,
        y: t.y,
        team: 'player',
        kind: 'player',
        shielded: false,
        hp: sharedHp,
        playerIndex: t.playerIndex,
      });
      return;
    }

    if (t.hp <= 0) {
      t.hp = 0;
      this.killTank(t);
      return;
    }
    this.events.push({
      type: 'tankHit',
      x: t.x,
      y: t.y,
      team: 'enemy',
      kind: t.kind,
      shielded: false,
      hp: t.hp,
    });
    if (t.kind === 'boss' && !t.enraged && t.hp <= t.maxHp / 2) {
      t.enraged = true;
      t.fireTimer = Math.min(t.fireTimer, 0.35);
      this.events.push({ type: 'bossEnraged', x: t.x, y: t.y });
    }
  }

  private killTank(t: Tank): void {
    t.alive = false;
    if (t.team === 'player') {
      this.events.push({
        type: 'tankDestroyed',
        x: t.x,
        y: t.y,
        team: 'player',
        kind: 'player',
        points: 0,
        combo: 0,
        mult: 1,
        playerIndex: t.playerIndex,
      });
      for (const mate of this.playerTanks) mate.alive = false;
      this.finish(false);
      return;
    }

    this.kills++;
    this.combo = this.comboTimer > 0 ? this.combo + 1 : 1;
    this.comboTimer = COMBO_WINDOW;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    const mult = 1 + Math.min(3, this.combo - 1) * 0.5;
    const stat = ENEMY_STATS[t.kind as EnemyKind];
    const worldBonus = this.mode !== 'campaign' ? 1 + Math.floor((this.wave - 1) / 3) * 0.25 : 1 + this.level.world * 0.25;
    const bossBonus = t.kind === 'boss' ? worldBonus : 1;
    const points = Math.round(stat.score * bossBonus * mult);
    this.score += points;

    this.events.push({
      type: 'tankDestroyed',
      x: t.x,
      y: t.y,
      team: 'enemy',
      kind: t.kind,
      points,
      combo: this.combo,
      mult,
    });
    if (this.combo >= 2) {
      this.events.push({ type: 'combo', combo: this.combo, mult });
    }
  }

  // -------------------------------------------------------------- drops & mines

  private maybeDropItem(x: number, y: number): void {
    if (this.items.length >= MAX_ITEMS || !this.chance(0.36)) return;
    const roll = this.rand();
    let kind: PowerKind;
    const lowHealth = this.player.hp <= 1;
    if (roll < 0.26) kind = 'triple';
    else if (roll < 0.52) kind = 'rapid';
    else if (roll < 0.76) kind = 'shield';
    else if (roll < 0.88) kind = 'bomb';
    else kind = 'life';
    if (lowHealth && kind !== 'life' && this.chance(0.35)) kind = 'life';
    if (kind === 'life' && this.player.hp >= MAX_HEARTS) kind = 'shield';

    this.items.push({ id: this.nextId++, kind, x, y, life: ITEM_LIFETIME });
    this.events.push({ type: 'itemSpawned', x, y, kind });
  }

  private updateMines(dt: number): void {
    for (const m of this.mines) {
      if (this.phase !== 'playing') break;
      m.timer -= dt;
      if (m.timer > 0 || this.phase !== 'playing') continue;
      this.events.push({ type: 'mineExploded', x: m.x, y: m.y });
      const survivors: Wall[] = [];
      for (const w of this.walls) {
        if (w.steel) {
          survivors.push(w);
          continue;
        }
        const cx = w.x + CELL / 2;
        const cy = w.y + CELL / 2;
        if (dist(cx, cy, m.x, m.y) <= 95) {
          this.events.push({ type: 'brickDestroyed', x: cx, y: cy, byPlayer: false });
        } else {
          survivors.push(w);
        }
      }
      this.walls = survivors;
      for (const p of this.playerTanks) {
        if (p.alive && dist(p.x, p.y, m.x, m.y) <= 82) {
          this.damageTank(p, 1, 'mine');
          if (this.phase !== 'playing') break;
        }
      }
    }
    this.mines = this.mines.filter((m) => m.timer > 0);
  }

  private updateItems(dt: number): void {
    for (const item of this.items) item.life -= dt;
    for (const item of this.items) {
      if (item.life <= 0 || this.phase !== 'playing') continue;
      const p = this.nearestPlayer(item.x, item.y);
      if (!p) continue;
      let d = dist(p.x, p.y, item.x, item.y);
      // Soft magnet: nearby pickups drift toward the closest player so grabbing them feels generous.
      if (d > 40 && d <= PLAYER_MAGNET_RADIUS) {
        const pull = Math.min(d - 12, PLAYER_MAGNET_SPEED * dt);
        item.x += ((p.x - item.x) / d) * pull;
        item.y += ((p.y - item.y) / d) * pull;
        d = dist(p.x, p.y, item.x, item.y);
      }
      if (d <= 40) {
        item.life = 0;
        this.applyPickup(p, item);
      }
    }
    this.items = this.items.filter((item) => item.life > 0);
  }

  private applyPickup(p: Tank, item: Item): void {
    const info = POWER_INFO[item.kind];
    if (item.kind === 'triple' || item.kind === 'rapid' || item.kind === 'shield') {
      // Co-op teams share power-ups so both heroes feel the reward.
      for (const mate of this.playerTanks) {
        if (!mate.alive) continue;
        if (item.kind === 'triple') mate.triple = Math.max(mate.triple, info.duration);
        else if (item.kind === 'rapid') mate.rapid = Math.max(mate.rapid, info.duration);
        else mate.shield = Math.max(mate.shield, info.duration);
      }
    } else if (item.kind === 'life') {
      for (const mate of this.playerTanks) mate.hp = Math.min(MAX_HEARTS, mate.hp + 1);
    }

    this.score += 50;
    this.events.push({ type: 'pickup', x: item.x, y: item.y, kind: item.kind });

    if (item.kind === 'bomb') {
      this.events.push({ type: 'bomb', x: p.x, y: p.y });
      for (const b of this.bullets) {
        if (b.team === 'enemy') b.alive = false;
      }
      this.bullets = this.bullets.filter((b) => b.alive);
      const targets = this.tanks.filter((t) => t.team === 'enemy' && t.alive);
      for (const target of targets) {
        this.damageTank(target, target.kind === 'boss' ? 3 : 99, 'bomb');
        if (this.phase !== 'playing') break;
      }
    }
  }

  // -------------------------------------------------------------------- finish

  private finish(won: boolean): void {
    if (this.phase !== 'playing') return;
    this.phase = won ? 'won' : 'lost';
    this.bullets = [];
    this.mines = [];
    this.spawnQueue = [];
    let stars = 0;
    let timeBonus = 0;
    let noDamageBonus = 0;
    if (won) {
      if (this.mode === 'campaign') this.wavesCleared = this.totalWaves;
      noDamageBonus = this.heartsLost === 0 ? 500 : 0;
      timeBonus = Math.max(0, Math.floor((this.level.parTime - this.elapsed) * 5));
      this.score += noDamageBonus + timeBonus;
      stars = 1 + (this.heartsLost === 0 ? 1 : 0) + (this.elapsed <= this.level.parTime ? 1 : 0);
    }
    this.combo = 0;
    this.comboTimer = 0;
    this.result = {
      levelIndex: this.levelIndex,
      mode: this.mode,
      won,
      score: this.score,
      stars,
      elapsed: Math.round(this.elapsed * 10) / 10,
      parTime: this.level.parTime,
      kills: this.kills,
      totalEnemies: this.mode === 'campaign' ? this.totalEnemies : this.kills,
      heartsLost: this.heartsLost,
      maxCombo: this.maxCombo,
      timeBonus,
      noDamageBonus,
      waveBonus: this.waveBonus,
      wave: this.wave,
      totalWaves: this.totalWaves,
      wavesCleared: this.wavesCleared,
    };
    this.events.push({ type: won ? 'levelWon' : 'levelLost', result: this.result });
  }

  // --------------------------------------------------------------- QA helpers

  /**
   * QA-only: defeats every remaining enemy in the current wave immediately.
   * Exposed via ?debug=1 so tests can jump to wave transitions.
   */
  debugClearWave(): void {
    if (this.phase !== 'playing' || this.waveState !== 'active') return;
    if (this.spawnQueue.length > 0) {
      const orders = this.spawnQueue.splice(0);
      for (const order of orders) this.spawnEnemy(order);
    }
    const targets = this.tanks.filter((t) => t.team === 'enemy' && t.alive);
    for (const target of targets) {
      this.damageTank(target, 999, 'debug');
      if (this.phase !== 'playing') break;
    }
    if (this.phase === 'playing') this.checkWaveProgress();
  }

  /**
   * QA-only: defeats every remaining enemy across every remaining wave and wins.
   * In Endless Survival it clears the current wave only.
   */
  debugDefeatEnemies(): void {
    if (this.phase !== 'playing') return;
    if (this.mode !== 'campaign') {
      this.debugClearWave();
      return;
    }
    let guard = 0;
    while (this.phase === 'playing' && guard++ < 64) {
      if (this.waveState === 'intermission') {
        this.beginWave(this.wave + 1);
      }
      if (this.spawnQueue.length > 0) {
        const orders = this.spawnQueue.splice(0);
        for (const order of orders) this.spawnEnemy(order);
      }
      const targets = this.tanks.filter((t) => t.team === 'enemy' && t.alive);
      for (const target of targets) {
        this.damageTank(target, 999, 'debug');
        if (this.phase !== 'playing') break;
      }
      if (this.phase !== 'playing') break;
      const beforeState = this.waveState;
      const beforeWave = this.wave;
      this.checkWaveProgress();
      if (this.phase !== 'playing') break;
      if (beforeState === 'active' && this.waveState === 'intermission') continue;
      if (this.wave === beforeWave && this.waveState === 'active') break;
    }
  }

  /** QA-only: end the between-wave breather immediately and start the next wave. */
  debugSkipIntermission(): void {
    if (this.phase !== 'playing' || this.waveState !== 'intermission') return;
    this.waveTimer = 0;
    this.beginWave(this.wave + 1);
  }

  /** QA-only: remove invulnerability/shield and hurt the player. Exposed via ?debug=1. */
  debugHurtPlayer(amount = 1): void {
    if (this.phase !== 'playing') return;
    const p = this.player;
    const steps = Math.max(1, Math.round(amount));
    for (let i = 0; i < steps; i++) {
      for (const pl of this.playerTanks) {
        pl.invuln = 0;
        pl.shield = 0;
      }
      this.damageTank(p, 1, 'debug');
      if (this.phase !== 'playing') break;
    }
  }

  // Arena bounds are exported for renderer parity checks.
  static get bounds(): { minX: number; maxX: number; minY: number; maxY: number } {
    return {
      minX: TANK_RADIUS + 6,
      maxX: VIEW_W - TANK_RADIUS - 6,
      minY: ARENA_MIN_Y,
      maxY: ARENA_MAX_Y,
    };
  }
}

export { TAU, dirAngle };
