import {
  ARENA_MAX_Y,
  ARENA_MIN_Y,
  BOSS_BULLET_CAP,
  BOSS_BULLET_SPEED,
  BULLET_SPEED,
  CELL,
  COLS,
  COMBO_WINDOW,
  DX,
  DY,
  ENEMY_BULLET_CAP,
  ENEMY_BULLET_SPEED,
  ENEMY_STATS,
  ITEM_LIFETIME,
  MAX_HEARTS,
  MAX_ITEMS,
  MINE_FUSE,
  PLAYER_FIRE_CD,
  PLAYER_SPEED,
  POWER_INFO,
  RAPID_FIRE_CD,
  ROWS,
  START_HEARTS,
  TANK_RADIUS,
  VIEW_H,
  VIEW_W,
} from './constants';
import { getLevel, type LevelDef } from './levels';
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
  SimPhase,
  Tank,
  Wall,
} from './types';

export interface SimOptions {
  rng?: () => number;
}

type DamageSource = 'bullet' | 'bomb' | 'mine' | 'debug';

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
  readonly levelIndex: number;
  readonly level: LevelDef;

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
  result: LevelResult | null = null;
  events: SimEvent[] = [];

  private readonly rng: () => number;
  private readonly playerTank: Tank;
  private nextId = 1;

  constructor(levelIndex: number, opts: SimOptions = {}) {
    this.levelIndex = clamp(Math.round(levelIndex), 0, 9999);
    this.level = getLevel(this.levelIndex);
    this.rng = opts.rng ?? Math.random;

    let spawn = { x: CELL * 7.5, y: CELL * 8.5 };
    const markers: Array<{ x: number; y: number; kind: EnemyKind }> = [];

    for (let row = 0; row < this.level.map.length; row++) {
      const line = this.level.map[row];
      for (let col = 0; col < line.length; col++) {
        const ch = line[col];
        const x = col * CELL;
        const y = row * CELL;
        if (ch === 'b' || ch === '#') {
          this.walls.push({ col, row, x, y, steel: ch === '#' });
        } else if (ch === 'p') {
          spawn = { x: x + CELL / 2, y: y + CELL / 2 };
        } else {
          const kind = markerKind(ch);
          if (kind) markers.push({ x: x + CELL / 2, y: y + CELL / 2, kind });
        }
      }
    }

    this.playerTank = {
      id: this.nextId++,
      team: 'player',
      kind: 'player',
      x: spawn.x,
      y: spawn.y,
      dir: 0,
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
    this.tanks.push(this.playerTank);
    this.totalEnemies = markers.length;

    const world = this.level.world;
    const fireScale = Math.max(0.76, 1 - world * 0.045);
    for (const m of markers) {
      const stat = ENEMY_STATS[m.kind];
      const hp = m.kind === 'boss' ? 7 + world * 2 : stat.hp;
      const speed = stat.speed * (1 + world * 0.055) * (m.kind === 'boss' ? 1 + world * 0.04 : 1);
      this.tanks.push({
        id: this.nextId++,
        team: 'enemy',
        kind: m.kind,
        x: m.x,
        y: m.y,
        dir: 2,
        hp,
        maxHp: hp,
        radius: stat.radius,
        speed,
        cooldown: 0,
        invuln: 0,
        hitFlash: 0,
        alive: true,
        triple: 0,
        rapid: 0,
        shield: 0,
        fireTimer: this.range(1.5, 2.8) * (m.kind === 'boss' ? 0.85 : 1) * fireScale,
        aiming: false,
        aimTimer: 0,
        aimDir: 2,
        aiDir: 2,
        aiTimer: 0,
        mineTimer: this.range(2.2, 3.6),
        enraged: false,
      });
    }
  }

  get player(): Tank {
    return this.playerTank;
  }

  get boss(): Tank | null {
    return this.tanks.find((t) => t.alive && t.kind === 'boss') ?? null;
  }

  get buffs() {
    const p = this.playerTank;
    return { triple: p.triple, rapid: p.rapid, shield: p.shield };
  }

  enemiesAlive(): number {
    let n = 0;
    for (const t of this.tanks) if (t.team === 'enemy' && t.alive) n++;
    return n;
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

  private tryMove(t: Tank, dir: Dir, distance: number): boolean {
    t.dir = dir;
    const stepX = DX[dir] * distance;
    const stepY = DY[dir] * distance;
    let nx = t.x + stepX;
    let ny = t.y + stepY;

    // Magnetic lane assist: tanks slide toward the nearest lane so corners feel forgiving.
    if (dir === 0 || dir === 2) {
      const laneX = CELL / 2 + Math.round((t.x - CELL / 2) / CELL) * CELL;
      nx += clamp(laneX - t.x, -distance, distance);
    } else {
      const laneY = CELL / 2 + Math.round((t.y - CELL / 2) / CELL) * CELL;
      ny += clamp(laneY - t.y, -distance, distance);
    }

    if (this.canOccupy(t, nx, ny, t.radius)) {
      t.x = nx;
      t.y = ny;
      return true;
    }
    if (this.canOccupy(t, t.x + stepX, t.y + stepY, t.radius)) {
      t.x += stepX;
      t.y += stepY;
      return true;
    }
    return false;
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

    for (const tank of this.tanks) {
      if (!tank.alive) continue;
      tank.invuln = Math.max(0, tank.invuln - dt);
      tank.hitFlash = Math.max(0, tank.hitFlash - dt);
      if (tank.team === 'player') this.updatePlayer(tank, dt, input);
      else this.updateEnemy(tank, dt);
      if (this.phase !== 'playing') break;
    }

    if (this.phase === 'playing') this.updateBullets(dt);
    if (this.phase === 'playing') this.updateMines(dt);
    if (this.phase === 'playing') this.updateItems(dt);
    if (this.phase === 'playing' && this.enemiesAlive() === 0) this.finish(true);
  }

  private updatePlayer(t: Tank, dt: number, input: SimInput): void {
    t.cooldown = Math.max(0, t.cooldown - dt);
    t.triple = Math.max(0, t.triple - dt);
    t.rapid = Math.max(0, t.rapid - dt);
    t.shield = Math.max(0, t.shield - dt);

    if (input.dir !== -1) {
      this.tryMove(t, input.dir, t.speed * dt);
    }
    if (input.fire) this.tryPlayerFire(t);
  }

  private tryPlayerFire(t: Tank): void {
    if (t.cooldown > 0) return;
    t.cooldown = t.rapid > 0 ? RAPID_FIRE_CD : PLAYER_FIRE_CD;
    const base = dirAngle(t.dir);
    const offsets = t.triple > 0 ? [-0.24, 0, 0.24] : [0];
    const mx = t.x + DX[t.dir] * 28;
    const my = t.y + DY[t.dir] * 28;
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
        color: '#35e0ff',
        boss: false,
        alive: true,
      });
    }
    this.events.push({ type: 'shoot', team: 'player', x: mx, y: my, dir: t.dir, kind: 'player' });
  }

  private enemyBulletCount(): number {
    let n = 0;
    for (const b of this.bullets) if (b.alive && b.team === 'enemy') n++;
    return n;
  }

  private bulletCap(): number {
    return this.boss ? BOSS_BULLET_CAP : ENEMY_BULLET_CAP;
  }

  private updateEnemy(t: Tank, dt: number): void {
    if (t.aiming) {
      t.aimTimer -= dt;
      if (t.aimTimer <= 0) {
        t.aiming = false;
        this.enemyFire(t);
      }
      return;
    }

    t.fireTimer -= dt;
    const p = this.playerTank;
    if (t.fireTimer <= 0 && p.alive) {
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

    const speed = t.speed * (t.enraged ? 1.22 : 1);
    t.aiTimer -= dt;
    if (t.aiTimer <= 0) {
      t.aiDir = this.chooseEnemyDirection(t);
      t.aiTimer = this.range(0.2, 0.36);
    }
    if (!this.tryMove(t, t.aiDir, speed * dt)) {
      t.aiTimer = Math.min(t.aiTimer, 0.08);
    }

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

  private findAimDirection(t: Tank, p: Tank): Dir | null {
    const dx = p.x - t.x;
    const dy = p.y - t.y;
    const tol = t.kind === 'boss' ? 22 : 19;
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
    const p = this.playerTank;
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
    const wobble = t.kind === 'boss' ? 0 : t.kind === 'scout' ? 0.24 : 0.14;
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
      if (d !== ((t.dir + 2) % 4)) nonReverse.push(d);
    }
    const pool = nonReverse.length > 0 ? nonReverse : free;
    if (pool.length === 0) return t.dir;
    const index = Math.min(pool.length - 1, Math.floor(this.rand() * pool.length));
    return pool[index];
  }

  private enemyFire(t: Tank): void {
    if (this.enemyBulletCount() >= this.bulletCap()) {
      t.fireTimer = 0.35;
      return;
    }
    const stat = ENEMY_STATS[t.kind as EnemyKind];
    const speedScale = Math.min(1.12, 1 + this.level.world * 0.03);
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
          color: '#cf8bff',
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
        color: '#ff5ca8',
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

    const scale = Math.max(0.76, 1 - this.level.world * 0.045) * (t.enraged ? 0.78 : 1);
    t.fireTimer = this.range(stat.fireMin, stat.fireMax) * scale;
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
        });
        return;
      }
    } else if (t.invuln > 0 && source === 'bullet') {
      return;
    }

    t.hp -= amount;
    t.hitFlash = 0.14;

    if (t.team === 'player') {
      t.invuln = 1.8;
      this.heartsLost++;
      this.combo = 0;
      this.comboTimer = 0;
      this.events.push({ type: 'playerHurt', x: t.x, y: t.y });
      if (t.hp <= 0) {
        t.hp = 0;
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
        hp: t.hp,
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
    const bossBonus = t.kind === 'boss' ? 1 + this.level.world * 0.25 : 1;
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
    const lowHealth = this.playerTank.hp <= 1;
    if (roll < 0.26) kind = 'triple';
    else if (roll < 0.52) kind = 'rapid';
    else if (roll < 0.76) kind = 'shield';
    else if (roll < 0.88) kind = 'bomb';
    else kind = 'life';
    if (lowHealth && kind !== 'life' && this.chance(0.35)) kind = 'life';
    if (kind === 'life' && this.playerTank.hp >= MAX_HEARTS) kind = 'shield';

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
      const p = this.playerTank;
      if (p.alive && dist(p.x, p.y, m.x, m.y) <= 82) {
        this.damageTank(p, 1, 'mine');
      }
    }
    this.mines = this.mines.filter((m) => m.timer > 0);
  }

  private updateItems(dt: number): void {
    const p = this.playerTank;
    for (const item of this.items) item.life -= dt;
    if (p.alive) {
      for (const item of this.items) {
        if (item.life <= 0) continue;
        if (dist(p.x, p.y, item.x, item.y) <= 34) {
          item.life = 0;
          this.applyPickup(p, item);
          if (this.phase !== 'playing') break;
        }
      }
    }
    this.items = this.items.filter((item) => item.life > 0);
  }

  private applyPickup(p: Tank, item: Item): void {
    const info = POWER_INFO[item.kind];
    if (item.kind === 'triple') p.triple = Math.max(p.triple, info.duration);
    else if (item.kind === 'rapid') p.rapid = Math.max(p.rapid, info.duration);
    else if (item.kind === 'shield') p.shield = Math.max(p.shield, info.duration);
    else if (item.kind === 'life') p.hp = Math.min(MAX_HEARTS, p.hp + 1);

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
    let stars = 0;
    let timeBonus = 0;
    let noDamageBonus = 0;
    if (won) {
      noDamageBonus = this.heartsLost === 0 ? 500 : 0;
      timeBonus = Math.max(0, Math.floor((this.level.parTime - this.elapsed) * 10));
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
    };
    this.events.push({ type: won ? 'levelWon' : 'levelLost', result: this.result });
  }

  // --------------------------------------------------------------- QA helpers

  /** QA-only: defeat every remaining enemy immediately. Exposed via ?debug=1. */
  debugDefeatEnemies(): void {
    if (this.phase !== 'playing') return;
    const targets = this.tanks.filter((t) => t.team === 'enemy' && t.alive);
    for (const target of targets) {
      this.damageTank(target, 999, 'debug');
      if (this.phase !== 'playing') break;
    }
    if (this.phase === 'playing' && this.enemiesAlive() === 0) this.finish(true);
  }

  /** QA-only: remove invulnerability/shield and hurt the player. Exposed via ?debug=1. */
  debugHurtPlayer(amount = 1): void {
    if (this.phase !== 'playing') return;
    const p = this.playerTank;
    p.invuln = 0;
    p.shield = 0;
    const steps = Math.max(1, Math.round(amount));
    for (let i = 0; i < steps; i++) {
      p.invuln = 0;
      p.shield = 0;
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