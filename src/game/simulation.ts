import {
  COMBO_WINDOW,
  ENEMY_STATS,
  ITEM_LIFETIME,
  MAX_HEARTS,
  MINE_FUSE,
  MINE_RADIUS,
  PLAYER_ACCEL,
  PLAYER_BRAKE,
  PLAYER_COAST,
  PLAYER_FIRE_CD,
  PLAYER_MAX_SPEED,
  PLAYER_REVERSE_SPEED,
  PLAYER_TURN_RATE,
  POWER_INFO,
  RAPID_FIRE_CD,
  SHELL_LIFE,
  SHELL_MAX_BOSS,
  SHELL_MAX_ENEMY,
  SHELL_RADIUS,
  SHELL_SPEED,
  START_HEARTS,
  TURRET_AUTO_TURN_RATE,
  TURRET_TURN_RATE,
  WAVE_INTERMISSION,
} from './constants';
import {
  campaignEnemyTotal,
  getLevel,
  hazardBlocks,
  terrainHeightAt,
} from './levels';
import type {
  EnemyKind,
  ItemPickup,
  LevelResult,
  Mine,
  MissionDef,
  Obstacle,
  PowerKind,
  Shell,
  SimEvent,
  SimInput,
  SimPhase,
  SpawnOrder,
  Tank,
  TankKind,
  WaveState,
} from './types';

export interface SimOptions {
  rng?: () => number;
  mode?: 'campaign';
}

type DamageSource = 'shell' | 'mine' | 'debug';

const TAU = Math.PI * 2;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function wrapAngle(a: number): number {
  while (a > Math.PI) a -= TAU;
  while (a < -Math.PI) a += TAU;
  return a;
}

export function angleDiff(from: number, to: number): number {
  return wrapAngle(to - from);
}

function moveToward(value: number, target: number, maxDelta: number): number {
  if (Math.abs(target - value) <= maxDelta) return target;
  return value + Math.sign(target - value) * maxDelta;
}

/** Facing yaw so that forward (-sin(yaw), -cos(yaw)) points from A toward B. */
export function yawToDirection(dx: number, dz: number): number {
  return Math.atan2(-dx, -dz);
}

export function forwardOf(yaw: number): { x: number; z: number } {
  return { x: -Math.sin(yaw), z: -Math.cos(yaw) };
}

function dist2D(ax: number, az: number, bx: number, bz: number): number {
  return Math.hypot(ax - bx, az - bz);
}

export class GameSim {
  readonly levelIndex: number;
  readonly level: MissionDef;
  readonly halfW: number;
  readonly halfD: number;

  obstacles: Obstacle[] = [];
  tanks: Tank[] = [];
  shells: Shell[] = [];
  items: ItemPickup[] = [];
  mines: Mine[] = [];
  spawnQueue: SpawnOrder[] = [];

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
  result: LevelResult | null = null;
  events: SimEvent[] = [];

  private readonly rng: () => number;
  private readonly playerTank: Tank;
  private nextId = 1;

  constructor(levelIndex: number, opts: SimOptions = {}) {
    this.levelIndex = clamp(Math.round(levelIndex), 0, 999);
    this.level = getLevel(this.levelIndex);
    this.halfW = this.level.width / 2;
    this.halfD = this.level.depth / 2;
    this.rng = opts.rng ?? Math.random;

    this.obstacles = this.level.obstacles.map((def) => {
      const baseY = terrainHeightAt(this.level, def.x, def.z);
      const maxHp = def.destructible ? (def.hp ?? 2) : Number.POSITIVE_INFINITY;
      return {
        ...def,
        hp: maxHp,
        maxHp,
        alive: true,
        baseY,
        topY: baseY + def.h,
      };
    });

    const spawn = this.level.playerSpawn;
    const y = terrainHeightAt(this.level, spawn.x, spawn.z);
    this.playerTank = {
      id: this.nextId++,
      team: 'player',
      kind: 'player',
      x: spawn.x,
      z: spawn.z,
      y,
      yaw: spawn.yaw,
      speed: 0,
      turretYaw: spawn.yaw,
      hp: START_HEARTS,
      maxHp: MAX_HEARTS,
      radius: 0.86,
      maxSpeed: PLAYER_MAX_SPEED,
      accel: PLAYER_ACCEL,
      turnRate: PLAYER_TURN_RATE,
      turretRate: TURRET_TURN_RATE,
      cooldown: 0,
      invuln: 2.0,
      hitFlash: 0,
      alive: true,
      triple: 0,
      rapid: 0,
      shield: 0,
      fireTimer: 0,
      aimTimer: 0,
      aiming: false,
      aimX: 0,
      aimY: 0,
      aimZ: 0,
      hasAimTarget: false,
      aiTimer: 0,
      aiYaw: spawn.yaw,
      strafeDir: 1,
      mineTimer: 0,
      barrageTimer: 0,
      volley: 0,
      enraged: false,
      aimPointX: spawn.x,
      aimPointY: y + 1,
      aimPointZ: spawn.z - 10,
      autoAim: true,
      manualAim: false,
    };
    this.tanks.push(this.playerTank);

    this.totalWaves = this.level.waves.length;
    this.totalEnemies = campaignEnemyTotal(this.levelIndex);
    this.beginWave(1);
  }

  get player(): Tank {
    return this.playerTank;
  }

  get boss(): Tank | null {
    return this.tanks.find((t) => t.alive && t.kind === 'boss') ?? null;
  }

  get bossName(): string {
    return this.level.bossName ?? 'BOSS';
  }

  get buffs() {
    const p = this.playerTank;
    return { triple: p.triple, rapid: p.rapid, shield: p.shield };
  }

  get isFinalWave(): boolean {
    return this.wave >= this.totalWaves;
  }

  enemiesAlive(): number {
    let n = 0;
    for (const t of this.tanks) if (t.team === 'enemy' && t.alive) n++;
    return n;
  }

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

  terrainHeight(x: number, z: number): number {
    return terrainHeightAt(this.level, x, z);
  }

  private boundsMargin(radius: number): number {
    return radius + 0.35;
  }

  private insideBounds(x: number, z: number, margin: number): boolean {
    return x >= -this.halfW + margin && x <= this.halfW - margin && z >= -this.halfD + margin && z <= this.halfD - margin;
  }

  private clampToArena(x: number, z: number, margin: number): { x: number; z: number } {
    return {
      x: clamp(x, -this.halfW + margin, this.halfW - margin),
      z: clamp(z, -this.halfD + margin, this.halfD - margin),
    };
  }

  private overlapsObstacle(x: number, z: number, radius: number): boolean {
    for (const o of this.obstacles) {
      if (!o.alive) continue;
      const nx = clamp(x, o.x - o.w / 2, o.x + o.w / 2);
      const nz = clamp(z, o.z - o.d / 2, o.z + o.d / 2);
      const dx = x - nx;
      const dz = z - nz;
      if (dx * dx + dz * dz < radius * radius) return true;
    }
    return false;
  }

  private resolveObstacles(x: number, z: number, radius: number): { x: number; z: number } {
    let px = x;
    let pz = z;
    for (let pass = 0; pass < 2; pass++) {
      for (const o of this.obstacles) {
        if (!o.alive) continue;
        const minX = o.x - o.w / 2;
        const maxX = o.x + o.w / 2;
        const minZ = o.z - o.d / 2;
        const maxZ = o.z + o.d / 2;
        const cx = clamp(px, minX, maxX);
        const cz = clamp(pz, minZ, maxZ);
        let dx = px - cx;
        let dz = pz - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= radius * radius) continue;
        if (d2 > 1e-8) {
          const d = Math.sqrt(d2);
          const push = radius - d;
          px += (dx / d) * push;
          pz += (dz / d) * push;
        } else {
          // Centre is inside the box: push out through the nearest face.
          const left = px - minX;
          const right = maxX - px;
          const top = pz - minZ;
          const bottom = maxZ - pz;
          const m = Math.min(left, right, top, bottom);
          if (m === left) px = minX - radius;
          else if (m === right) px = maxX + radius;
          else if (m === top) pz = minZ - radius;
          else pz = maxZ + radius;
        }
      }
    }
    return { x: px, z: pz };
  }

  private pointInObstacle(x: number, y: number, z: number, margin: number): boolean {
    for (const o of this.obstacles) {
      if (!o.alive) continue;
      if (
        x >= o.x - o.w / 2 - margin &&
        x <= o.x + o.w / 2 + margin &&
        z >= o.z - o.d / 2 - margin &&
        z <= o.z + o.d / 2 + margin &&
        y >= o.baseY - 0.05 &&
        y <= o.topY + margin
      ) {
        return true;
      }
    }
    return false;
  }

  private hasLineOfSight3D(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
  ): boolean {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dy, dz);
    const steps = Math.max(2, Math.ceil(len / 0.65));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const px = x0 + dx * t;
      const py = y0 + dy * t;
      const pz = z0 + dz * t;
      if (py < terrainHeightAt(this.level, px, pz) - 0.04) return false;
      if (this.pointInObstacle(px, py, pz, 0.08)) return false;
    }
    return true;
  }

  private canTankStand(t: Tank, x: number, z: number, fromX: number, fromZ: number): boolean {
    const margin = this.boundsMargin(t.radius);
    if (!this.insideBounds(x, z, margin)) return false;
    if (hazardBlocks(this.level, x, z)) return false;
    const newY = terrainHeightAt(this.level, x, z);
    const rise = newY - t.y;
    const stepDist = Math.hypot(x - fromX, z - fromZ);
    if (rise > 0.06 + 1.05 * stepDist) return false;
    if (rise < -2.8) return false;
    // Probe the nose of the hull so it stops against cliffs instead of clipping in.
    if (stepDist > 1e-5) {
      const ux = (x - fromX) / stepDist;
      const uz = (z - fromZ) / stepDist;
      const probe = t.radius * 1.05;
      const frontY = terrainHeightAt(this.level, x + ux * probe, z + uz * probe);
      if (frontY - t.y > 0.06 + 1.05 * (stepDist + probe * 0.45)) return false;
    }
    if (this.overlapsObstacle(x, z, t.radius)) return false;
    return true;
  }

  private moveTank(t: Tank, dx: number, dz: number): boolean {
    if (Math.abs(dx) + Math.abs(dz) < 1e-6) return false;
    const attempts: Array<[number, number]> = [
      [dx, dz],
      [dx, 0],
      [0, dz],
    ];
    for (const [ax, az] of attempts) {
      if (Math.abs(ax) + Math.abs(az) < 1e-6) continue;
      const margin = this.boundsMargin(t.radius);
      const raw = this.clampToArena(t.x + ax, t.z + az, margin);
      const resolved = this.resolveObstacles(raw.x, raw.z, t.radius);
      if (!this.canTankStand(t, resolved.x, resolved.z, t.x, t.z)) continue;
      t.x = resolved.x;
      t.z = resolved.z;
      t.y = terrainHeightAt(this.level, t.x, t.z);
      return true;
    }
    return false;
  }

  private tryShift(t: Tank, dx: number, dz: number): boolean {
    if (!t.alive) return false;
    const margin = this.boundsMargin(t.radius);
    const raw = this.clampToArena(t.x + dx, t.z + dz, margin);
    const resolved = this.resolveObstacles(raw.x, raw.z, t.radius);
    if (hazardBlocks(this.level, resolved.x, resolved.z)) return false;
    if (Math.abs(terrainHeightAt(this.level, resolved.x, resolved.z) - t.y) > 0.9) return false;
    t.x = resolved.x;
    t.z = resolved.z;
    t.y = terrainHeightAt(this.level, t.x, t.z);
    return true;
  }

  private separateTanks(): void {
    const list = this.tanks.filter((t) => t.alive);
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i];
        const b = list[j];
        if (Math.abs(a.y - b.y) > 1.5) continue;
        let dx = b.x - a.x;
        let dz = b.z - a.z;
        let d = Math.hypot(dx, dz);
        const minD = a.radius + b.radius - 0.05;
        if (d >= minD) continue;
        if (d < 1e-4) {
          dx = 1;
          dz = 0;
          d = 1;
        }
        const push = (minD - d) / 2;
        const ux = dx / d;
        const uz = dz / d;
        const aMoved = this.tryShift(a, -ux * push, -uz * push);
        const bMoved = this.tryShift(b, ux * push, uz * push);
        if (!aMoved && bMoved) this.tryShift(b, ux * push, uz * push);
        else if (aMoved && !bMoved) this.tryShift(a, -ux * push, -uz * push);
      }
    }
  }

  // ------------------------------------------------------------- wave plumbing

  private spawnSlotBlocked(x: number, z: number): boolean {
    if (hazardBlocks(this.level, x, z)) return true;
    if (this.overlapsObstacle(x, z, 1.25)) return true;
    if (!this.insideBounds(x, z, 1.4)) return true;
    return false;
  }

  private pickSpawn(index: number, used: Array<{ x: number; z: number }>): { x: number; z: number } {
    const p = this.playerTank;
    const slots = this.level.spawns;
    for (let k = 0; k < slots.length; k++) {
      const slot = slots[(index + k) % slots.length];
      if (used.some((u) => dist2D(u.x, u.z, slot.x, slot.z) < 3.2)) continue;
      if (dist2D(slot.x, slot.z, p.x, p.z) < 8) continue;
      if (this.spawnSlotBlocked(slot.x, slot.z)) continue;
      return slot;
    }
    return slots[index % slots.length];
  }

  private pickBossSpawn(used: Array<{ x: number; z: number }>): { x: number; z: number } {
    const preferred = this.level.spawns[0] ?? { x: 0, z: -18 };
    const p = this.playerTank;
    if (dist2D(preferred.x, preferred.z, p.x, p.z) >= 10 && !this.spawnSlotBlocked(preferred.x, preferred.z)) {
      return preferred;
    }
    return this.pickSpawn(0, used);
  }

  private beginWave(waveNumber: number): void {
    this.wave = waveNumber;
    this.waveState = 'active';
    this.waveTimer = 0;
    const roster = this.level.waves[waveNumber - 1] ?? ['scout'];
    const hasBoss = roster.includes('boss');
    this.events.push({ type: 'waveStart', wave: waveNumber, total: this.totalWaves, boss: hasBoss });

    const used: Array<{ x: number; z: number }> = [];
    roster.forEach((kind, index) => {
      const slot = kind === 'boss' ? this.pickBossSpawn(used) : this.pickSpawn(index, used);
      used.push(slot);
      const delay = kind === 'boss' ? 1.0 : 0.7 + index * 0.55;
      this.spawnQueue.push({ kind, x: slot.x, z: slot.z, delay, total: delay, wave: waveNumber });
      this.events.push({ type: 'enemySpawn', x: slot.x, z: slot.z, kind, duration: delay });
    });
  }

  private enemyHp(kind: EnemyKind): number {
    const world = this.level.world;
    if (kind === 'scout') return 2 + (world >= 2 ? 1 : 0);
    if (kind === 'heavy') return 5 + world;
    if (kind === 'bomber') return 3 + (world >= 1 ? 1 : 0);
    return 22 + world * 5;
  }

  private enemyScale(kind: EnemyKind): { speed: number; fireInterval: number; shellSpeed: number } {
    const world = this.level.world;
    return {
      speed: (ENEMY_STATS[kind].speed * (1 + world * 0.05 + (this.wave - 1) * 0.03)),
      fireInterval: Math.max(0.68, 1 - world * 0.045 - (this.wave - 1) * 0.04),
      shellSpeed: ENEMY_STATS[kind].shellSpeed * (1 + world * 0.03 + (this.wave - 1) * 0.015),
    };
  }

  private spawnEnemy(order: SpawnOrder): void {
    const stat = ENEMY_STATS[order.kind];
    const scale = this.enemyScale(order.kind);
    const hp = this.enemyHp(order.kind);
    const y = terrainHeightAt(this.level, order.x, order.z);
    const p = this.playerTank;
    const facing = yawToDirection(p.x - order.x, p.z - order.z);
    this.tanks.push({
      id: this.nextId++,
      team: 'enemy',
      kind: order.kind,
      x: order.x,
      z: order.z,
      y,
      yaw: facing,
      speed: 0,
      turretYaw: facing,
      hp,
      maxHp: hp,
      radius: stat.radius,
      maxSpeed: scale.speed,
      accel: stat.accel,
      turnRate: stat.turnRate,
      turretRate: stat.turretRate,
      cooldown: 0,
      invuln: 0.4,
      hitFlash: 0,
      alive: true,
      triple: 0,
      rapid: 0,
      shield: 0,
      fireTimer: this.range(stat.fireMin, stat.fireMax) * scale.fireInterval + 0.4,
      aimTimer: 0,
      aiming: false,
      aimX: p.x,
      aimY: p.y + 0.9,
      aimZ: p.z,
      hasAimTarget: true,
      aiTimer: this.range(0.1, 0.4),
      aiYaw: facing,
      strafeDir: this.chance(0.5) ? 1 : -1,
      mineTimer: this.range(2.4, 3.8),
      barrageTimer: order.kind === 'boss' ? 3.0 : 999,
      volley: 0,
      enraged: false,
      aimPointX: order.x,
      aimPointY: y + 1,
      aimPointZ: order.z,
      autoAim: false,
      manualAim: false,
    });
    this.events.push({ type: 'enemySpawned', x: order.x, z: order.z, kind: order.kind });
  }

  private dropSupply(): void {
    const p = this.playerTank;
    let spot: { x: number; z: number } | null = null;
    for (let i = 0; i < 40; i++) {
      const x = this.range(-this.halfW + 5, this.halfW - 5);
      const z = this.range(-this.halfD + 5, this.halfD - 5);
      const d = dist2D(x, z, p.x, p.z);
      if (d < 7 || d > 26) continue;
      if (hazardBlocks(this.level, x, z)) continue;
      if (this.overlapsObstacle(x, z, 1.4)) continue;
      spot = { x, z };
      break;
    }
    if (!spot) {
      const away = yawToDirection(p.x, p.z + 1);
      const f = forwardOf(away);
      spot = this.clampToArena(p.x + f.x * 8, p.z + f.z * 8, 3);
    }
    const roll = this.rand();
    let kind: PowerKind;
    if (roll < 0.26) kind = 'triple';
    else if (roll < 0.52) kind = 'rapid';
    else if (roll < 0.78) kind = 'shield';
    else kind = 'life';
    if (p.hp <= 1 && kind !== 'life' && this.chance(0.6)) kind = 'life';
    if (kind === 'life' && p.hp >= MAX_HEARTS) kind = 'shield';
    if (this.items.length >= 2) this.items.shift();
    const y = terrainHeightAt(this.level, spot.x, spot.z) + 0.65;
    this.items.push({ id: this.nextId++, kind, x: spot.x, z: spot.z, y, life: ITEM_LIFETIME });
    this.events.push({ type: 'itemSpawned', x: spot.x, y, z: spot.z, kind });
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
    this.shells = this.shells.filter((s) => s.team === 'player');
    this.mines = [];
    this.dropSupply();
    this.waveState = 'intermission';
    this.waveTimer = WAVE_INTERMISSION;
  }

  // ------------------------------------------------------------------- update

  update(rawDt: number, input: SimInput): void {
    if (this.phase !== 'playing') return;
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
        if (tank.team === 'player') this.updatePlayer(tank, dt, input);
      }
      if (this.phase === 'playing') this.updateShells(dt);
      if (this.phase === 'playing') this.updateMines(dt);
      if (this.phase === 'playing') this.updateItems(dt);
      if (this.phase === 'playing' && this.waveTimer <= 0) this.beginWave(this.wave + 1);
      return;
    }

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
      if (tank.team === 'player') this.updatePlayer(tank, dt, input);
      else this.updateEnemy(tank, dt);
      if (this.phase !== 'playing') break;
    }

    if (this.phase === 'playing') this.separateTanks();
    if (this.phase === 'playing') this.updateShells(dt);
    if (this.phase === 'playing') this.updateMines(dt);
    if (this.phase === 'playing') this.updateItems(dt);
    if (this.phase === 'playing') this.checkWaveProgress();
  }

  private updatePlayer(t: Tank, dt: number, input: SimInput): void {
    t.cooldown = Math.max(0, t.cooldown - dt);
    t.triple = Math.max(0, t.triple - dt);
    t.rapid = Math.max(0, t.rapid - dt);
    t.shield = Math.max(0, t.shield - dt);

    const throttle = clamp(Number.isFinite(input.throttle) ? input.throttle : 0, -1, 1);
    const steer = clamp(Number.isFinite(input.steer) ? input.steer : 0, -1, 1);

    if (Math.abs(throttle) < 0.05) {
      t.speed = moveToward(t.speed, 0, PLAYER_COAST * dt);
    } else {
      const target = throttle > 0 ? throttle * PLAYER_MAX_SPEED : throttle * PLAYER_REVERSE_SPEED;
      if (target * t.speed < -0.01) {
        t.speed = moveToward(t.speed, 0, PLAYER_BRAKE * dt);
      } else {
        t.speed = moveToward(t.speed, target, PLAYER_ACCEL * dt);
      }
    }

    const speedNorm = clamp(Math.abs(t.speed) / 2.2, 0, 1);
    const reverseSign = t.speed < -0.2 ? -1 : 1;
    t.yaw = wrapAngle(t.yaw + steer * PLAYER_TURN_RATE * (0.36 + 0.64 * speedNorm) * reverseSign * dt);

    const fwd = forwardOf(t.yaw);
    if (Math.abs(t.speed) > 0.002) {
      const moved = this.moveTank(t, fwd.x * t.speed * dt, fwd.z * t.speed * dt);
      if (!moved) t.speed *= -0.12;
    }

    const targetYaw = this.resolvePlayerAim(t, input, fwd);
    const rate = (t.autoAim ? TURRET_AUTO_TURN_RATE : TURRET_TURN_RATE) * dt;
    t.turretYaw = wrapAngle(t.turretYaw + clamp(angleDiff(t.turretYaw, targetYaw), -rate, rate));

    if (input.fire && t.cooldown <= 0) this.playerFire(t);
  }

  private resolvePlayerAim(t: Tank, input: SimInput, fwd: { x: number; z: number }): number {
    const manual = Boolean(input.manualAim) && Number.isFinite(input.aimX) && Number.isFinite(input.aimZ);
    if (manual && input.aimX !== null && input.aimX !== undefined && input.aimZ !== null && input.aimZ !== undefined) {
      const raw = this.clampToArena(input.aimX, input.aimZ, 0.5);
      let ax = raw.x;
      let az = raw.z;
      const dist = dist2D(ax, az, t.x, t.z);
      if (dist > 38) {
        const s = 38 / dist;
        ax = t.x + (ax - t.x) * s;
        az = t.z + (az - t.z) * s;
      }
      const ay = terrainHeightAt(this.level, ax, az) + 0.85;
      t.aimPointX = ax;
      t.aimPointY = ay;
      t.aimPointZ = az;
      t.autoAim = false;
      t.manualAim = true;
      if (dist2D(ax, az, t.x, t.z) < 0.9) return t.turretYaw;
      return yawToDirection(ax - t.x, az - t.z);
    }

    t.autoAim = true;
    t.manualAim = false;
    const target = this.pickAutoTarget(t);
    if (target) {
      const dist = dist2D(target.x, target.z, t.x, t.z);
      const lead = Math.min(0.85, dist / SHELL_SPEED);
      const tf = forwardOf(target.yaw);
      let ex = target.x + tf.x * target.speed * lead;
      let ez = target.z + tf.z * target.speed * lead;
      const clamped = this.clampToArena(ex, ez, 1);
      ex = clamped.x;
      ez = clamped.z;
      const ey = terrainHeightAt(this.level, ex, ez) + 0.92;
      t.aimPointX = ex;
      t.aimPointY = ey;
      t.aimPointZ = ez;
      return yawToDirection(ex - t.x, ez - t.z);
    }

    const ax = clamp(t.x + fwd.x * 10, -this.halfW + 1, this.halfW - 1);
    const az = clamp(t.z + fwd.z * 10, -this.halfD + 1, this.halfD - 1);
    t.aimPointX = ax;
    t.aimPointY = terrainHeightAt(this.level, ax, az) + 0.85;
    t.aimPointZ = az;
    return t.yaw;
  }

  private pickAutoTarget(player: Tank): Tank | null {
    const mx = player.x;
    const my = player.y + 1.18;
    const mz = player.z;
    let best: Tank | null = null;
    let bestScore = Infinity;
    for (const t of this.tanks) {
      if (!t.alive || t.team === 'player') continue;
      const dist = dist2D(t.x, t.z, player.x, player.z);
      if (dist > 34) continue;
      const ty = t.y + 0.95;
      if (!this.hasLineOfSight3D(mx, my, mz, t.x, ty, t.z)) continue;
      const desired = yawToDirection(t.x - player.x, t.z - player.z);
      const off = Math.abs(angleDiff(player.turretYaw, desired));
      const score = off * 6 + dist * 0.12;
      if (score < bestScore) {
        bestScore = score;
        best = t;
      }
    }
    return best;
  }

  private muzzleOf(t: Tank): { x: number; y: number; z: number; f: { x: number; z: number } } {
    const f = forwardOf(t.turretYaw);
    const reach = t.kind === 'boss' ? 2.05 : 1.55;
    return {
      x: t.x + f.x * reach,
      y: t.y + (t.kind === 'boss' ? 1.45 : 1.18),
      z: t.z + f.z * reach,
      f,
    };
  }

  private playerFire(t: Tank): void {
    t.cooldown = t.rapid > 0 ? RAPID_FIRE_CD : PLAYER_FIRE_CD;
    const m = this.muzzleOf(t);
    let dx = t.aimPointX - m.x;
    let dy = t.aimPointY - m.y;
    let dz = t.aimPointZ - m.z;
    let len = Math.hypot(dx, dy, dz);
    if (len < 0.5) {
      dx = m.f.x;
      dy = 0;
      dz = m.f.z;
      len = 1;
    }
    dx /= len;
    dy /= len;
    dz /= len;

    const offsets = t.triple > 0 ? [-0.085, 0, 0.085] : [0];
    let primary: [number, number, number] = [dx, dy, dz];
    offsets.forEach((offset, index) => {
      const cos = Math.cos(offset);
      const sin = Math.sin(offset);
      const rx = dx * cos + dz * sin;
      const rz = -dx * sin + dz * cos;
      const rl = Math.hypot(rx, dy, rz) || 1;
      const dir: [number, number, number] = [rx / rl, dy / rl, rz / rl];
      if (index === 0) primary = dir;
      this.spawnShell('player', 'player', m.x, m.y, m.z, dir[0], dir[1], dir[2], SHELL_SPEED, false);
    });
    this.events.push({
      type: 'shoot',
      team: 'player',
      kind: 'player',
      x: m.x,
      y: m.y,
      z: m.z,
      vx: primary[0],
      vy: primary[1],
      vz: primary[2],
    });
  }

  private spawnShell(
    team: 'player' | 'enemy',
    ownerKind: TankKind,
    x: number,
    y: number,
    z: number,
    dx: number,
    dy: number,
    dz: number,
    speed: number,
    big: boolean,
    life = SHELL_LIFE,
  ): Shell {
    const len = Math.hypot(dx, dy, dz) || 1;
    const shell: Shell = {
      id: this.nextId++,
      x,
      y,
      z,
      vx: (dx / len) * speed,
      vy: (dy / len) * speed,
      vz: (dz / len) * speed,
      team,
      ownerKind,
      radius: big ? 0.32 : SHELL_RADIUS,
      life,
      gravity: 0,
      alive: true,
      color: team === 'player' ? '#35e0ff' : ownerKind === 'boss' ? '#e0a8ff' : '#ff6b7a',
      big,
    };
    this.shells.push(shell);
    return shell;
  }

  private enemyShellCount(): number {
    let n = 0;
    for (const s of this.shells) if (s.alive && s.team === 'enemy') n++;
    return n;
  }

  private shellCap(): number {
    return this.boss ? SHELL_MAX_BOSS : SHELL_MAX_ENEMY;
  }

  private enemyFire(t: Tank): void {
    if (this.enemyShellCount() >= this.shellCap()) return;
    const kind = t.kind as EnemyKind;
    const scale = this.enemyScale(kind);
    const m = this.muzzleOf(t);
    const dx = t.aimX - m.x;
    const dy = t.aimY - m.y;
    const dz = t.aimZ - m.z;
    const len = Math.hypot(dx, dy, dz) || 1;
    const dir: [number, number, number] = [dx / len, dy / len, dz / len];
    let primary: [number, number, number] = dir;

    if (t.kind === 'boss') {
      const fan = t.enraged ? [-0.26, -0.13, 0, 0.13, 0.26] : [-0.17, 0, 0.17];
      fan.forEach((offset, idx) => {
        const cos = Math.cos(offset);
        const sin = Math.sin(offset);
        const rx = dir[0] * cos + dir[2] * sin;
        const rz = -dir[0] * sin + dir[2] * cos;
        if (idx === Math.floor(fan.length / 2)) primary = [rx, dir[1], rz];
        this.spawnShell('enemy', 'boss', m.x, m.y, m.z, rx, dir[1], rz, scale.shellSpeed, true);
      });
    } else {
      this.spawnShell('enemy', t.kind, m.x, m.y, m.z, dir[0], dir[1], dir[2], scale.shellSpeed, false);
    }
    t.volley++;
    this.events.push({
      type: 'shoot',
      team: 'enemy',
      kind: t.kind,
      x: m.x,
      y: m.y,
      z: m.z,
      vx: primary[0],
      vy: primary[1],
      vz: primary[2],
      big: t.kind === 'boss',
    });
  }

  private fireBossBarrage(t: Tank): void {
    const kind = 'boss' as EnemyKind;
    const stat = ENEMY_STATS[kind];
    const scale = this.enemyScale(kind);
    const m = this.muzzleOf(t);
    const count = t.enraged ? 12 : 10;
    const speed = scale.shellSpeed * 0.66;
    const yLevel = Math.max(0.9, terrainHeightAt(this.level, t.x, t.z) + 0.95);
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * TAU + this.wave * 0.37 + t.volley * 0.21;
      const dx = Math.cos(angle);
      const dz = Math.sin(angle);
      const dy = (yLevel - m.y) / 12;
      this.spawnShell('enemy', 'boss', m.x, m.y, m.z, dx, dy, dz, speed, false, 1.9);
    }
    this.events.push({ type: 'bossBarrage', x: t.x, y: t.y + 1, z: t.z });
    void stat;
  }

  private probeHeading(t: Tank, yaw: number): number {
    const f = forwardOf(yaw);
    let prevH = t.y;
    for (const d of [1.4, 2.8, 4.2]) {
      const px = t.x + f.x * d;
      const pz = t.z + f.z * d;
      if (!this.insideBounds(px, pz, t.radius + 0.6)) return 9 - d * 0.9;
      if (hazardBlocks(this.level, px, pz)) return 9 - d * 1.2;
      if (this.overlapsObstacle(px, pz, t.radius + 0.3)) return 9 - d * 1.5;
      const h = terrainHeightAt(this.level, px, pz);
      if (h - prevH > 0.52 * 1.4 + 0.35) return 8 - d;
      prevH = h;
      for (const other of this.tanks) {
        if (other === t || !other.alive) continue;
        if (dist2D(other.x, other.z, px, pz) < t.radius + other.radius + 0.8) return 6 - d;
      }
    }
    return 0;
  }

  private bestHeading(t: Tank, desiredYaw: number): number {
    const offsets = [0, 0.35, -0.35, 0.7, -0.7, 1.1, -1.1, 1.6, -1.6, 2.3, -2.3, Math.PI];
    let best = desiredYaw;
    let bestScore = Infinity;
    for (const off of offsets) {
      const yaw = desiredYaw + off;
      const penalty = this.probeHeading(t, yaw);
      const score = penalty + Math.abs(off) * 0.55;
      if (score < bestScore) {
        bestScore = score;
        best = yaw;
      }
      if (off === 0 && penalty === 0) break;
    }
    return best;
  }

  private updateEnemy(t: Tank, dt: number): void {
    const kind = t.kind as EnemyKind;
    const stat = ENEMY_STATS[kind];
    const scale = this.enemyScale(kind);
    const p = this.playerTank;

    if (t.aiming) {
      t.aimTimer -= dt;
      t.speed = moveToward(t.speed, 0, stat.accel * 1.8 * dt);
      if (Math.abs(t.speed) > 0.01) {
        const fwd = forwardOf(t.yaw);
        this.moveTank(t, fwd.x * t.speed * dt, fwd.z * t.speed * dt);
      }
      if (t.aimTimer <= 0) {
        t.aiming = false;
        this.enemyFire(t);
        t.fireTimer = this.range(stat.fireMin, stat.fireMax) * scale.fireInterval * (t.enraged ? 0.76 : 1);
      }
      return;
    }

    t.fireTimer -= dt;
    t.barrageTimer -= dt;
    t.mineTimer -= dt;
    t.aiTimer -= dt;

    const dxP = p.x - t.x;
    const dzP = p.z - t.z;
    const dist = Math.hypot(dxP, dzP);
    const shellSpeed = scale.shellSpeed;
    const lead = Math.min(0.75, dist / shellSpeed);
    const pf = forwardOf(p.yaw);
    const aimX = clamp(p.x + pf.x * p.speed * lead, -this.halfW + 0.8, this.halfW - 0.8);
    const aimZ = clamp(p.z + pf.z * p.speed * lead, -this.halfD + 0.8, this.halfD - 0.8);
    const aimY = terrainHeightAt(this.level, aimX, aimZ) + 0.92;
    const desiredTurret = yawToDirection(aimX - t.x, aimZ - t.z);
    t.turretYaw = wrapAngle(t.turretYaw + clamp(angleDiff(t.turretYaw, desiredTurret), -stat.turretRate * dt, stat.turretRate * dt));

    const muzzle = this.muzzleOf(t);
    if (
      t.fireTimer <= 0 &&
      p.alive &&
      dist < 38 &&
      Math.abs(angleDiff(t.turretYaw, desiredTurret)) < 0.17 &&
      this.enemyShellCount() < this.shellCap() &&
      this.hasLineOfSight3D(muzzle.x, muzzle.y, muzzle.z, aimX, aimY, aimZ)
    ) {
      t.aimX = aimX;
      t.aimY = aimY;
      t.aimZ = aimZ;
      t.hasAimTarget = true;
      t.aiming = true;
      t.aimTimer = stat.aimTime * (t.enraged ? 0.82 : 1);
      this.events.push({
        type: 'enemyAim',
        x: muzzle.x,
        y: muzzle.y,
        z: muzzle.z,
        tx: aimX,
        ty: aimY,
        tz: aimZ,
        kind,
        duration: t.aimTimer,
      });
      return;
    }

    if (t.kind === 'boss' && t.barrageTimer <= 0 && dist < 28 && p.alive) {
      this.fireBossBarrage(t);
      t.barrageTimer = t.enraged ? 4.2 : 6.0;
    }

    if (t.kind === 'bomber' && t.mineTimer <= 0 && dist < 10.5 && this.mines.length < 4) {
      const my = terrainHeightAt(this.level, t.x, t.z);
      this.mines.push({ id: this.nextId++, x: t.x, z: t.z, y: my, timer: MINE_FUSE, fuse: MINE_FUSE });
      this.events.push({ type: 'mineDropped', x: t.x, y: my, z: t.z });
      t.mineTimer = this.range(3.0, 4.2);
    }

    const toPlayerYaw = yawToDirection(dxP, dzP);
    let desiredMove: number;
    if (dist > stat.prefMax + 1.5) desiredMove = toPlayerYaw;
    else if (dist < stat.prefMin) desiredMove = toPlayerYaw + Math.PI;
    else desiredMove = toPlayerYaw + t.strafeDir * Math.PI * 0.5;

    if (t.aiTimer <= 0) {
      t.aiYaw = this.bestHeading(t, desiredMove);
      t.aiTimer = this.range(0.22, 0.4);
      if (dist >= stat.prefMin && dist <= stat.prefMax + 1.5 && this.chance(0.22)) {
        t.strafeDir *= -1;
      }
    }

    const yawErr = Math.abs(angleDiff(t.yaw, t.aiYaw));
    t.yaw = wrapAngle(t.yaw + clamp(angleDiff(t.yaw, t.aiYaw), -stat.turnRate * dt, stat.turnRate * dt));
    const throttle = yawErr > 1.15 ? 0.35 : 1;
    const maxSpeed = t.maxSpeed * (t.enraged ? 1.12 : 1);
    t.speed = moveToward(t.speed, maxSpeed * throttle, stat.accel * dt);
    if (t.speed > 0.02) {
      const fwd = forwardOf(t.yaw);
      const moved = this.moveTank(t, fwd.x * t.speed * dt, fwd.z * t.speed * dt);
      if (!moved) {
        t.speed *= 0.2;
        t.aiTimer = Math.min(t.aiTimer, 0.08);
      }
    }
  }

  // ------------------------------------------------------------------ shells

  private updateShells(dt: number): void {
    if (this.shells.length === 0) return;
    const half = dt / 2;
    for (const s of this.shells) {
      if (!s.alive) continue;
      for (let step = 0; step < 2 && s.alive && this.phase === 'playing'; step++) {
        s.x += s.vx * half;
        s.y += s.vy * half + 0.5 * s.gravity * half * half;
        s.z += s.vz * half;
        s.vy += s.gravity * half;
        s.life -= half;
        if (s.life <= 0) {
          s.alive = false;
          break;
        }
        if (!this.insideBounds(s.x, s.z, -2.5)) {
          s.alive = false;
          break;
        }
        const groundH = terrainHeightAt(this.level, s.x, s.z);
        if (s.y < groundH - 0.02) {
          s.alive = false;
          this.events.push({ type: 'bulletImpact', x: s.x, y: groundH + 0.05, z: s.z, steel: false, ground: true });
          break;
        }
        let hitObstacle = false;
        for (const o of this.obstacles) {
          if (!o.alive) continue;
          if (
            s.x >= o.x - o.w / 2 - s.radius &&
            s.x <= o.x + o.w / 2 + s.radius &&
            s.z >= o.z - o.d / 2 - s.radius &&
            s.z <= o.z + o.d / 2 + s.radius &&
            s.y >= o.baseY - 0.05 &&
            s.y <= o.topY + s.radius
          ) {
            hitObstacle = true;
            s.alive = false;
            this.hitObstacle(o, s.team === 'player', s.x, s.y, s.z);
            break;
          }
        }
        if (hitObstacle) break;

        let hitTank: Tank | null = null;
        for (const t of this.tanks) {
          if (!t.alive || t.team === s.team) continue;
          const cy = t.y + 0.9;
          const rr = t.radius + s.radius + 0.35;
          const ddx = t.x - s.x;
          const ddy = cy - s.y;
          const ddz = t.z - s.z;
          if (ddx * ddx + ddy * ddy + ddz * ddz <= rr * rr) {
            hitTank = t;
            break;
          }
        }
        if (hitTank) {
          s.alive = false;
          this.damageTank(hitTank, 1, s.team === 'player' ? 'shell' : 'shell');
          break;
        }
      }
    }
    this.shells = this.shells.filter((s) => s.alive);
  }

  private hitObstacle(o: Obstacle, byPlayer: boolean, x: number, y: number, z: number): void {
    if (o.destructible) {
      o.hp -= 1;
      if (o.hp <= 0) {
        o.alive = false;
        if (byPlayer) this.score += 25;
        this.events.push({
          type: 'obstacleDestroyed',
          x: o.x,
          y: o.baseY + o.h / 2,
          z: o.z,
          kind: o.kind,
          byPlayer,
        });
      } else {
        this.events.push({ type: 'bulletImpact', x, y, z, steel: false });
      }
    } else {
      this.events.push({ type: 'bulletImpact', x, y, z, steel: true });
    }
  }

  private damageTank(t: Tank, amount: number, source: DamageSource): void {
    if (!t.alive || this.phase !== 'playing') return;

    if (t.team === 'player') {
      if (t.shield > 0 || t.invuln > 0) {
        this.events.push({
          type: 'tankHit',
          x: t.x,
          y: t.y + 1,
          z: t.z,
          team: 'player',
          kind: 'player',
          shielded: true,
          hp: t.hp,
        });
        return;
      }
      t.hp -= amount;
      t.invuln = 2.0;
      t.hitFlash = 0.2;
      t.speed *= 0.25;
      this.heartsLost++;
      this.combo = 0;
      this.comboTimer = 0;
      this.events.push({ type: 'playerHurt', x: t.x, y: t.y + 1, z: t.z });
      if (t.hp <= 0) {
        t.hp = 0;
        this.killTank(t);
        return;
      }
      this.events.push({
        type: 'tankHit',
        x: t.x,
        y: t.y + 1,
        z: t.z,
        team: 'player',
        kind: 'player',
        shielded: false,
        hp: t.hp,
      });
      return;
    }

    if (t.invuln > 0 && source !== 'debug') return;
    t.hp -= amount;
    t.hitFlash = 0.16;
    if (t.hp <= 0) {
      t.hp = 0;
      this.killTank(t);
      return;
    }
    this.events.push({
      type: 'tankHit',
      x: t.x,
      y: t.y + 1,
      z: t.z,
      team: 'enemy',
      kind: t.kind,
      shielded: false,
      hp: t.hp,
    });
    if (t.kind === 'boss' && !t.enraged && t.hp <= t.maxHp / 2) {
      t.enraged = true;
      t.fireTimer = Math.min(t.fireTimer, 0.4);
      t.barrageTimer = Math.min(t.barrageTimer, 0.8);
      this.events.push({ type: 'bossEnraged', x: t.x, y: t.y + 1.5, z: t.z });
    }
  }

  private killTank(t: Tank): void {
    t.alive = false;
    t.speed = 0;
    if (t.team === 'player') {
      this.events.push({
        type: 'tankDestroyed',
        x: t.x,
        y: t.y + 0.8,
        z: t.z,
        team: 'player',
        kind: 'player',
        points: 0,
        combo: 0,
        mult: 1,
      });
      this.finish(false);
      return;
    }

    this.kills++;
    this.combo = this.comboTimer > 0 ? this.combo + 1 : 1;
    this.comboTimer = COMBO_WINDOW;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    const mult = 1 + Math.min(3, this.combo - 1) * 0.5;
    const stat = ENEMY_STATS[t.kind as EnemyKind];
    const worldBonus = 1 + this.level.world * 0.25;
    const points = Math.round(stat.score * (t.kind === 'boss' ? worldBonus : 1) * mult);
    this.score += points;
    this.events.push({
      type: 'tankDestroyed',
      x: t.x,
      y: t.y + 1,
      z: t.z,
      team: 'enemy',
      kind: t.kind,
      points,
      combo: this.combo,
      mult,
    });
    if (this.combo >= 2) this.events.push({ type: 'combo', combo: this.combo, mult });
    this.maybeDropItem(t.x, t.z);
  }

  private maybeDropItem(x: number, z: number): void {
    if (this.items.length >= 2 || !this.chance(0.16)) return;
    const roll = this.rand();
    let kind: PowerKind;
    if (roll < 0.3) kind = 'triple';
    else if (roll < 0.6) kind = 'rapid';
    else if (roll < 0.82) kind = 'shield';
    else kind = 'life';
    const p = this.playerTank;
    if (p.hp <= 1 && kind !== 'life' && this.chance(0.45)) kind = 'life';
    if (kind === 'life' && p.hp >= MAX_HEARTS) kind = 'shield';
    let ix = x;
    let iz = z;
    if (this.overlapsObstacle(ix, iz, 1.2) || hazardBlocks(this.level, ix, iz)) {
      ix = p.x;
      iz = p.z + 2.5;
    }
    const y = terrainHeightAt(this.level, ix, iz) + 0.65;
    this.items.push({ id: this.nextId++, kind, x: ix, z: iz, y, life: ITEM_LIFETIME });
    this.events.push({ type: 'itemSpawned', x: ix, y, z: iz, kind });
  }

  private updateMines(dt: number): void {
    for (const m of this.mines) {
      if (this.phase !== 'playing') break;
      m.timer -= dt;
      if (m.timer > 0) continue;
      this.events.push({ type: 'mineExploded', x: m.x, y: m.y + 0.3, z: m.z });
      const p = this.playerTank;
      if (p.alive && dist2D(p.x, p.z, m.x, m.z) <= MINE_RADIUS + p.radius * 0.5 && Math.abs(p.y - m.y) < 1.7) {
        this.damageTank(p, 1, 'mine');
      }
    }
    this.mines = this.mines.filter((m) => m.timer > 0);
  }

  private updateItems(dt: number): void {
    const p = this.playerTank;
    for (const item of this.items) {
      item.life -= dt;
      if (item.life <= 0 || !p.alive) continue;
      if (dist2D(p.x, p.z, item.x, item.z) <= 1.8 && Math.abs(p.y + 0.6 - item.y) < 2.4) {
        item.life = 0;
        this.applyPickup(p, item);
        if (this.phase !== 'playing') break;
      }
    }
    this.items = this.items.filter((item) => item.life > 0);
  }

  private applyPickup(p: Tank, item: ItemPickup): void {
    const info = POWER_INFO[item.kind];
    if (item.kind === 'triple') p.triple = Math.max(p.triple, info.duration);
    else if (item.kind === 'rapid') p.rapid = Math.max(p.rapid, info.duration);
    else if (item.kind === 'shield') p.shield = Math.max(p.shield, info.duration);
    else if (item.kind === 'life') p.hp = Math.min(MAX_HEARTS, p.hp + 1);
    this.score += 50;
    this.events.push({ type: 'pickup', x: item.x, y: item.y, z: item.z, kind: item.kind });
  }

  // -------------------------------------------------------------------- finish

  private finish(won: boolean): void {
    if (this.phase !== 'playing') return;
    this.phase = won ? 'won' : 'lost';
    this.shells = [];
    this.mines = [];
    this.spawnQueue = [];
    let stars = 0;
    let timeBonus = 0;
    let noDamageBonus = 0;
    if (won) {
      this.wavesCleared = this.totalWaves;
      noDamageBonus = this.heartsLost === 0 ? 500 : 0;
      timeBonus = Math.max(0, Math.floor((this.level.parTime - this.elapsed) * 5));
      this.score += noDamageBonus + timeBonus;
      stars = 1 + (this.heartsLost === 0 ? 1 : 0) + (this.elapsed <= this.level.parTime ? 1 : 0);
    }
    this.combo = 0;
    this.comboTimer = 0;
    this.result = {
      levelIndex: this.levelIndex,
      won,
      score: this.score,
      stars,
      elapsed: Math.round(this.elapsed * 10) / 10,
      parTime: this.level.parTime,
      kills: this.kills,
      totalEnemies: this.totalEnemies,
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

  debugDefeatEnemies(): void {
    if (this.phase !== 'playing') return;
    let guard = 0;
    while (this.phase === 'playing' && guard++ < 64) {
      if (this.waveState === 'intermission') this.beginWave(this.wave + 1);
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

  debugSkipIntermission(): void {
    if (this.phase !== 'playing' || this.waveState !== 'intermission') return;
    this.waveTimer = 0;
    this.beginWave(this.wave + 1);
  }

  debugHurtPlayer(amount = 1): void {
    if (this.phase !== 'playing') return;
    const p = this.playerTank;
    const steps = Math.max(1, Math.round(amount));
    for (let i = 0; i < steps; i++) {
      p.invuln = 0;
      p.shield = 0;
      this.damageTank(p, 1, 'debug');
      if (this.phase !== 'playing') break;
    }
  }

  /** QA-only: reposition the player (used by browser tests to inspect specific terrain features). */
  debugTeleportPlayer(x: number, z: number, yaw = 0): void {
    if (this.phase !== 'playing') return;
    const p = this.playerTank;
    const c = this.clampToArena(x, z, this.boundsMargin(p.radius));
    p.x = c.x;
    p.z = c.z;
    p.y = terrainHeightAt(this.level, p.x, p.z);
    p.yaw = wrapAngle(yaw);
    p.turretYaw = p.yaw;
    p.speed = 0;
  }

  get waveDebug(): {
    wave: number;
    totalWaves: number;
    waveState: WaveState;
    waveEnemies: number;
    wavesCleared: number;
  } {
    return {
      wave: this.wave,
      totalWaves: this.totalWaves,
      waveState: this.waveState,
      waveEnemies: this.waveEnemiesRemaining(),
      wavesCleared: this.wavesCleared,
    };
  }
}