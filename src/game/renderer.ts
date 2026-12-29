import {
  CELL,
  DX,
  DY,
  MINE_FUSE,
  PLAYER_FIRE_CD,
  PLAYER_SPEED,
  POWER_INFO,
  RAPID_FIRE_CD,
  TANK_COLORS,
  VIEW_H,
  VIEW_W,
} from './constants';
import { getWorld, WORLDS, type WorldTheme } from './levels';
import { dirAngle, type GameSim } from './simulation';
import type { Dir, PowerKind, SimEvent, Tank } from './types';

const TAU = Math.PI * 2;

interface Particle {
  kind: 'spark' | 'ring' | 'smoke' | 'confetti' | 'star';
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  rot: number;
  vr: number;
  gravity: number;
  drag: number;
  grow: number;
  width: number;
}

interface FloatText {
  text: string;
  x: number;
  y: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

interface SpawnPortal {
  x: number;
  y: number;
  kind: keyof typeof TANK_COLORS;
  t: number;
  duration: number;
}

const rgbCache = new Map<string, [number, number, number]>();
const shadeCache = new Map<string, string>();

function rgbOf(hex: string): [number, number, number] {
  const cached = rgbCache.get(hex);
  if (cached) return cached;
  let h = hex.replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const value = Number.parseInt(h, 16);
  const rgb: [number, number, number] = [(value >> 16) & 255, (value >> 8) & 255, value & 255];
  rgbCache.set(hex, rgb);
  return rgb;
}

function rgba(hex: string, alpha: number): string {
  const [r, g, b] = rgbOf(hex);
  return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
}

function shade(hex: string, amt: number): string {
  const key = `${hex}|${amt}`;
  const cached = shadeCache.get(key);
  if (cached) return cached;
  const [r, g, b] = rgbOf(hex);
  const target = amt >= 0 ? 255 : 0;
  const t = Math.min(1, Math.abs(amt));
  const mix = (v: number) => Math.round(v + (target - v) * t);
  const out = `rgb(${mix(r)},${mix(g)},${mix(b)})`;
  shadeCache.set(key, out);
  return out;
}

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const STAR_POINTS: Array<[number, number]> = [
  [0, -1],
  [0.22, -0.22],
  [1, 0],
  [0.22, 0.22],
  [0, 1],
  [-0.22, 0.22],
  [-1, 0],
  [-0.22, -0.22],
];

export class Renderer2D {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly resizeObserver: ResizeObserver;

  private particles: Particle[] = [];
  private texts: FloatText[] = [];
  private portals: SpawnPortal[] = [];
  private tankAngles = new Map<number, number>();
  private tankPop = new Map<number, number>();
  private exhaustAcc = 0;
  private lastDrawTime = 0;
  private shake = 0;
  private flash = 0;
  private hurt = 0;
  private time = 0;
  private reducedMotion = false;
  private screenShake = true;

  private readonly bgCache = new Map<number, HTMLCanvasElement>();
  private readonly tileCache = new Map<string, HTMLCanvasElement>();
  private readonly glowCache = new Map<string, HTMLCanvasElement>();

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('2D canvas is not supported in this browser.');
    this.ctx = ctx;

    this.resize();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas.parentElement ?? canvas);
  }

  destroy(): void {
    this.resizeObserver.disconnect();
  }

  setPreferences(reducedMotion: boolean, screenShake: boolean): void {
    this.reducedMotion = reducedMotion;
    this.screenShake = screenShake;
  }

  reset(): void {
    this.particles = [];
    this.texts = [];
    this.portals = [];
    this.tankAngles.clear();
    this.tankPop.clear();
    this.exhaustAcc = 0;
    this.lastDrawTime = this.time;
    this.shake = 0;
    this.flash = 0;
    this.hurt = 0;
  }

  private resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const width = Math.max(320, Math.round((rect.width || VIEW_W) * dpr));
    const height = Math.max(180, Math.round((rect.height || VIEW_H) * dpr));
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
  }

  // --------------------------------------------------------------- caches

  private getBackground(worldIndex: number): HTMLCanvasElement {
    const cached = this.bgCache.get(worldIndex);
    if (cached) return cached;
    const world = WORLDS[worldIndex] ?? WORLDS[0];
    const c = document.createElement('canvas');
    c.width = VIEW_W;
    c.height = VIEW_H;
    const b = c.getContext('2d');
    if (!b) return c;

    const grad = b.createRadialGradient(VIEW_W / 2, VIEW_H * 0.46, 40, VIEW_W / 2, VIEW_H / 2, 640);
    grad.addColorStop(0, world.bgInner);
    grad.addColorStop(1, world.bgOuter);
    b.fillStyle = grad;
    b.fillRect(0, 0, VIEW_W, VIEW_H);

    const rand = seeded(worldIndex * 977 + 13);

    // Soft nebula dust.
    b.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 7; i++) {
      const x = rand() * VIEW_W;
      const y = rand() * VIEW_H;
      const r = 120 + rand() * 180;
      const g = b.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, rgba(world.accent, 0.06));
      g.addColorStop(1, rgba(world.accent, 0));
      b.fillStyle = g;
      b.fillRect(x - r, y - r, r * 2, r * 2);
    }
    b.globalCompositeOperation = 'source-over';

    // Star specks.
    for (let i = 0; i < 90; i++) {
      const x = rand() * VIEW_W;
      const y = rand() * VIEW_H;
      const r = 0.5 + rand() * 1.3;
      b.fillStyle = rgba('#ffffff', 0.08 + rand() * 0.32);
      b.beginPath();
      b.arc(x, y, r, 0, TAU);
      b.fill();
    }

    // Arena grid.
    b.strokeStyle = rgba(world.grid, 0.085);
    b.lineWidth = 1;
    for (let x = 0; x <= VIEW_W; x += CELL) {
      b.beginPath();
      b.moveTo(x + 0.5, 0);
      b.lineTo(x + 0.5, VIEW_H);
      b.stroke();
    }
    for (let y = 0; y <= VIEW_H; y += CELL) {
      b.beginPath();
      b.moveTo(0, y + 0.5);
      b.lineTo(VIEW_W, y + 0.5);
      b.stroke();
    }

    // Arena floor plate + neon rim.
    b.save();
    rr(b, 8, 8, VIEW_W - 16, VIEW_H - 16, 24);
    b.fillStyle = 'rgba(255,255,255,.018)';
    b.fill();
    b.shadowColor = rgba(world.accent, 0.55);
    b.shadowBlur = 16;
    b.strokeStyle = rgba(world.accent, 0.42);
    b.lineWidth = 2;
    b.stroke();
    b.restore();

    // Corner brackets.
    b.strokeStyle = rgba(world.accent, 0.8);
    b.lineWidth = 3;
    b.lineCap = 'round';
    const corners: Array<[number, number, number, number]> = [
      [24, 24, 1, 1],
      [VIEW_W - 24, 24, -1, 1],
      [24, VIEW_H - 24, 1, -1],
      [VIEW_W - 24, VIEW_H - 24, -1, -1],
    ];
    for (const [x, y, sx, sy] of corners) {
      b.beginPath();
      b.moveTo(x + 24 * sx, y);
      b.lineTo(x, y);
      b.lineTo(x, y + 24 * sy);
      b.stroke();
    }

    this.bgCache.set(worldIndex, c);
    return c;
  }

  private getGlow(color: string): HTMLCanvasElement {
    const cached = this.glowCache.get(color);
    if (cached) return cached;
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const g = c.getContext('2d');
    if (g) {
      const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      grad.addColorStop(0, rgba(color, 1));
      grad.addColorStop(0.25, rgba(color, 0.62));
      grad.addColorStop(0.6, rgba(color, 0.18));
      grad.addColorStop(1, rgba(color, 0));
      g.fillStyle = grad;
      g.fillRect(0, 0, 128, 128);
    }
    this.glowCache.set(color, c);
    return c;
  }

  private drawGlow(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    size: number,
    color: string,
    alpha: number,
  ): void {
    const prev = ctx.globalAlpha;
    ctx.globalAlpha = prev * alpha;
    ctx.drawImage(this.getGlow(color), x - size, y - size, size * 2, size * 2);
    ctx.globalAlpha = prev;
  }

  private getTile(worldIndex: number, steel: boolean): HTMLCanvasElement {
    const key = `${worldIndex}:${steel ? 's' : 'b'}`;
    const cached = this.tileCache.get(key);
    if (cached) return cached;
    const world = WORLDS[worldIndex] ?? WORLDS[0];
    const c = document.createElement('canvas');
    c.width = CELL + 12;
    c.height = CELL + 12;
    const g = c.getContext('2d');
    if (!g) return c;

    const base = steel ? world.steel : world.brick;
    const light = steel ? world.steelLight : world.brickLight;

    // Soft drop shadow.
    g.fillStyle = 'rgba(0,0,0,.35)';
    rr(g, 10, 13, 52, 52, 12);
    g.fill();

    // Neon body with outer glow.
    g.save();
    g.shadowColor = rgba(base, steel ? 0.55 : 0.7);
    g.shadowBlur = 12;
    const grad = g.createLinearGradient(0, 9, 0, 63);
    grad.addColorStop(0, shade(base, 0.28));
    grad.addColorStop(0.45, base);
    grad.addColorStop(1, shade(base, -0.22));
    rr(g, 9, 9, 54, 54, 12);
    g.fillStyle = grad;
    g.fill();
    g.restore();

    // Glassy top edge.
    rr(g, 11, 10, 50, 50, 11);
    g.strokeStyle = rgba('#ffffff', 0.5);
    g.lineWidth = 2;
    g.stroke();
    rr(g, 15, 15, 42, 42, 8);
    g.strokeStyle = rgba('#ffffff', 0.2);
    g.lineWidth = 1.5;
    g.stroke();

    if (steel) {
      // Cross brace + bolts for indestructible blocks.
      g.strokeStyle = rgba(light, 0.7);
      g.lineWidth = 3;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(20, 21);
      g.lineTo(52, 51);
      g.moveTo(52, 21);
      g.lineTo(20, 51);
      g.stroke();
      g.fillStyle = rgba('#ffffff', 0.85);
      for (const [x, y] of [
        [17, 17],
        [55, 17],
        [17, 55],
        [55, 55],
      ]) {
        g.beginPath();
        g.arc(x, y, 2.4, 0, TAU);
        g.fill();
      }
    } else {
      // Glossy highlight + corner studs for breakable neon blocks.
      g.fillStyle = rgba('#ffffff', 0.28);
      rr(g, 17, 15, 30, 6, 3);
      g.fill();
      g.fillStyle = rgba(light, 0.85);
      for (const [x, y] of [
        [17, 17],
        [55, 17],
        [17, 55],
        [55, 55],
      ]) {
        g.beginPath();
        g.arc(x, y, 2, 0, TAU);
        g.fill();
      }
      g.strokeStyle = rgba('#ffffff', 0.16);
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(21, 35);
      g.lineTo(51, 35);
      g.stroke();
    }

    this.tileCache.set(key, c);
    return c;
  }

  // -------------------------------------------------------------- events

  onEvents(events: SimEvent[], sim: GameSim): void {
    const world = getWorld(sim.levelIndex);
    for (const e of events) this.handleEvent(e, sim, world);
  }

  private handleEvent(e: SimEvent, sim: GameSim, world: WorldTheme): void {
    switch (e.type) {
      case 'shoot':
        if (e.team === 'player') {
          this.spawnSparks(e.x, e.y, '#c9f8ff', 4, 40, 160, 0.18, 3);
          this.spawnRing(e.x, e.y, '#35e0ff', 4, 46, 0.14, 2);
          this.tankPop.set(sim.player.id, 1);
        } else {
          const color = e.kind === 'boss' ? '#cf8bff' : '#ff5ca8';
          this.spawnRing(e.x, e.y, color, 4, 34, 0.16, 2);
          this.spawnSparks(e.x, e.y, color, 2, 30, 100, 0.14, 2.5);
        }
        break;
      case 'bulletImpact':
        this.spawnSparks(e.x, e.y, '#e3f4ff', 4, 50, 170, 0.24, 3);
        this.spawnRing(e.x, e.y, '#cfe8ff', 2, 18, 0.18, 2);
        break;
      case 'brickDestroyed': {
        this.spawnSparks(e.x, e.y, world.brick, 15, 60, 280, 0.5, 4.5);
        this.spawnSparks(e.x, e.y, world.brickLight, 6, 40, 190, 0.4, 3.5);
        this.spawnRing(e.x, e.y, world.brick, 8, 58, 0.28, 3);
        this.spawnSmoke(e.x, e.y, world.brick, 4);
        break;
      }
      case 'tankHit': {
        const color = e.shielded ? '#8dffb0' : TANK_COLORS[e.kind];
        const struck = sim.tanks.find((t) => t.alive && Math.hypot(t.x - e.x, t.y - e.y) < 40);
        if (struck) this.tankPop.set(struck.id, Math.max(this.tankPop.get(struck.id) ?? 0, 0.85));
        this.spawnSparks(e.x, e.y, color, e.shielded ? 4 : 9, 60, 230, 0.3, 3.5);
        this.spawnRing(e.x, e.y, color, 10, e.shielded ? 54 : 36, 0.22, 2.5);
        break;
      }
      case 'tankDestroyed': {
        const color = TANK_COLORS[e.kind];
        if (e.team === 'player') {
          this.spawnSparks(e.x, e.y, '#35e0ff', 28, 80, 380, 0.75, 5);
          this.spawnSparks(e.x, e.y, '#ffffff', 14, 60, 260, 0.55, 4);
          this.spawnRing(e.x, e.y, '#35e0ff', 14, 150, 0.55, 6);
          this.spawnRing(e.x, e.y, '#ffffff', 8, 90, 0.35, 3);
          this.spawnSmoke(e.x, e.y, '#9bd7ff', 10);
          this.flash = Math.max(this.flash, 0.3);
          this.shake = 1;
          break;
        }
        const boss = e.kind === 'boss';
        const sparkCount = boss ? 64 : 26;
        this.spawnSparks(e.x, e.y, color, sparkCount, 70, boss ? 460 : 320, boss ? 0.9 : 0.6, boss ? 6 : 4.5);
        this.spawnSparks(e.x, e.y, '#ffffff', boss ? 22 : 8, 60, 280, 0.45, 3.5);
        this.spawnRing(e.x, e.y, color, 10, boss ? 240 : 86, boss ? 0.6 : 0.34, boss ? 7 : 4);
        if (boss) {
          this.spawnRing(e.x, e.y, '#ffffff', 6, 170, 0.45, 4);
          this.spawnRing(e.x, e.y, '#ffe6a8', 4, 110, 0.7, 5);
        }
        this.spawnSmoke(e.x, e.y, color, boss ? 14 : 6);
        this.flash = Math.max(this.flash, boss ? 0.46 : 0);
        this.shake = Math.min(1, this.shake + (boss ? 1 : 0.36));
        this.addText(
          `+${e.points}`,
          e.x,
          e.y - 20,
          e.mult > 1 ? '#ffe066' : '#ffffff',
          e.mult > 1 ? 25 : 20,
          0.95,
        );
        if (boss) this.addText('BOSS DOWN!', e.x, e.y - 58, '#ffe6a8', 34, 1.6);
        break;
      }
      case 'playerHurt':
        this.spawnSparks(e.x, e.y, '#ff6b9d', 16, 70, 260, 0.45, 4);
        this.spawnRing(e.x, e.y, '#ff5c7a', 14, 80, 0.3, 4);
        this.hurt = 1;
        this.flash = Math.max(this.flash, 0.16);
        this.addText('-1', e.x, e.y - 32, '#ff6b9d', 26, 0.8);
        break;
      case 'pickup': {
        const info = POWER_INFO[e.kind];
        this.spawnStars(e.x, e.y, info.color, 12);
        this.spawnRing(e.x, e.y, info.color, 10, 78, 0.4, 3.5);
        this.addText(info.name.toUpperCase() + '!', e.x, e.y - 26, info.color, 22, 1.1);
        break;
      }
      case 'itemSpawned': {
        const info = POWER_INFO[e.kind];
        this.spawnRing(e.x, e.y, info.color, 6, 42, 0.4, 2.5);
        this.spawnStars(e.x, e.y, info.color, 5);
        break;
      }
      case 'bomb': {
        this.flash = Math.max(this.flash, 0.68);
        this.shake = 1;
        this.spawnRing(e.x, e.y, '#f0d6ff', 18, 470, 0.55, 9);
        this.spawnRing(e.x, e.y, '#c77dff', 10, 330, 0.7, 6);
        this.spawnSparks(e.x, e.y, '#dcb3ff', 30, 120, 520, 0.8, 5);
        break;
      }
      case 'mineDropped':
        this.spawnRing(e.x, e.y, '#ff8a3d', 4, 22, 0.25, 2);
        break;
      case 'mineExploded':
        this.spawnSparks(e.x, e.y, '#ff8a3d', 18, 80, 320, 0.5, 4.5);
        this.spawnRing(e.x, e.y, '#ff8a3d', 12, 100, 0.35, 4);
        this.spawnSmoke(e.x, e.y, '#ff8a3d', 5);
        this.shake = Math.min(1, this.shake + 0.45);
        this.flash = Math.max(this.flash, 0.1);
        break;
      case 'bulletClash':
        this.spawnSparks(e.x, e.y, '#ffffff', 4, 50, 160, 0.22, 3);
        this.spawnRing(e.x, e.y, '#bfefff', 2, 20, 0.16, 2);
        break;
      case 'combo':
        this.spawnStars(sim.player.x, sim.player.y - 10, '#ffe066', 4);
        if (e.combo >= 2) {
          const label = `COMBO ×${Number.isInteger(e.mult) ? e.mult : e.mult.toFixed(1)}`;
          this.addText(label, sim.player.x, sim.player.y - 42, '#ffe066', 22, 0.7);
        }
        break;
      case 'bossEnraged':
        this.spawnRing(e.x, e.y, '#e0a8ff', 36, 230, 0.55, 6);
        this.spawnSparks(e.x, e.y, '#f1c9ff', 22, 90, 340, 0.6, 4);
        this.flash = Math.max(this.flash, 0.28);
        this.shake = Math.min(1, this.shake + 0.7);
        this.addText('ENRAGED!', e.x, e.y - 46, '#ffb0ff', 26, 1.2);
        break;
      case 'enemySpawn': {
        this.portals.push({ x: e.x, y: e.y, kind: e.kind, t: e.duration, duration: Math.max(0.1, e.duration) });
        this.spawnRing(e.x, e.y, TANK_COLORS[e.kind], 6, 34, Math.min(0.45, e.duration), 2);
        break;
      }
      case 'enemySpawned': {
        const color = TANK_COLORS[e.kind];
        this.spawnRing(e.x, e.y, color, e.kind === 'boss' ? 18 : 8, e.kind === 'boss' ? 90 : 52, 0.3, e.kind === 'boss' ? 5 : 3);
        this.spawnSparks(e.x, e.y, color, e.kind === 'boss' ? 16 : 6, 40, 170, 0.3, 3);
        break;
      }
      case 'waveClear': {
        if (e.final) break;
        const p = sim.player;
        this.spawnRing(p.x, p.y, '#8dffb0', 10, 110, 0.45, 4);
        this.spawnStars(p.x, p.y - 8, '#ffe066', 8);
        break;
      }
      case 'waveStart':
      case 'arenaChanged':
        break;
      case 'levelWon':
        this.spawnConfetti();
        break;
      case 'levelLost':
        break;
    }
  }

  // ----------------------------------------------------------- spawning

  private push(particle: Particle): void {
    if (this.particles.length > 420) this.particles.splice(0, 40);
    this.particles.push(particle);
  }

  private spawnSparks(
    x: number,
    y: number,
    color: string,
    count: number,
    speedMin: number,
    speedMax: number,
    life: number,
    size: number,
  ): void {
    const n = this.reducedMotion ? Math.max(2, Math.ceil(count * 0.45)) : count;
    for (let i = 0; i < n; i++) {
      const angle = Math.random() * TAU;
      const speed = speedMin + Math.random() * (speedMax - speedMin);
      const l = life * (0.65 + Math.random() * 0.5);
      this.push({
        kind: 'spark',
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: l,
        maxLife: l,
        size: size * (0.7 + Math.random() * 0.6),
        color,
        rot: 0,
        vr: 0,
        gravity: 90,
        drag: 0.16,
        grow: 0,
        width: 0,
      });
    }
  }

  private spawnRing(
    x: number,
    y: number,
    color: string,
    startRadius: number,
    endRadius: number,
    life: number,
    width: number,
  ): void {
    this.push({
      kind: 'ring',
      x,
      y,
      vx: 0,
      vy: 0,
      life,
      maxLife: life,
      size: startRadius,
      color,
      rot: 0,
      vr: 0,
      gravity: 0,
      drag: 0,
      grow: (endRadius - startRadius) / Math.max(0.01, life),
      width,
    });
  }

  private spawnSmoke(x: number, y: number, color: string, count: number): void {
    const n = this.reducedMotion ? Math.max(1, Math.ceil(count * 0.4)) : count;
    for (let i = 0; i < n; i++) {
      const angle = Math.random() * TAU;
      const speed = 12 + Math.random() * 40;
      const l = 0.45 + Math.random() * 0.35;
      this.push({
        kind: 'smoke',
        x: x + (Math.random() - 0.5) * 10,
        y: y + (Math.random() - 0.5) * 10,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 18,
        life: l,
        maxLife: l,
        size: 12 + Math.random() * 12,
        color,
        rot: 0,
        vr: 0,
        gravity: -20,
        drag: 0.35,
        grow: 26,
        width: 0,
      });
    }
  }

  private spawnStars(x: number, y: number, color: string, count: number): void {
    const n = this.reducedMotion ? Math.max(2, Math.ceil(count * 0.5)) : count;
    for (let i = 0; i < n; i++) {
      const angle = Math.random() * TAU;
      const speed = 50 + Math.random() * 160;
      const l = 0.45 + Math.random() * 0.4;
      this.push({
        kind: 'star',
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 30,
        life: l,
        maxLife: l,
        size: 5 + Math.random() * 5,
        color,
        rot: Math.random() * TAU,
        vr: (Math.random() - 0.5) * 8,
        gravity: 60,
        drag: 0.3,
        grow: 0,
        width: 0,
      });
    }
  }

  private spawnConfetti(): void {
    const colors = ['#35e0ff', '#ff4fa3', '#ffd23f', '#6cff8f', '#c77dff', '#ffffff'];
    const count = this.reducedMotion ? 20 : 120;
    for (let i = 0; i < count; i++) {
      const l = 1.6 + Math.random() * 1.2;
      this.push({
        kind: 'confetti',
        x: Math.random() * VIEW_W,
        y: -20 - Math.random() * 120,
        vx: (Math.random() - 0.5) * 130,
        vy: this.reducedMotion ? 60 + Math.random() * 60 : 120 + Math.random() * 180,
        life: l,
        maxLife: l,
        size: 5 + Math.random() * 6,
        color: colors[Math.floor(Math.random() * colors.length)],
        rot: Math.random() * TAU,
        vr: (Math.random() - 0.5) * 9,
        gravity: this.reducedMotion ? 20 : 120,
        drag: 0.55,
        grow: 0,
        width: 0,
      });
    }
  }

  private addText(text: string, x: number, y: number, color: string, size: number, life: number): void {
    const clampedX = Math.max(70, Math.min(VIEW_W - 70, x));
    const clampedY = Math.max(40, Math.min(VIEW_H - 30, y));
    this.texts.push({ text, x: clampedX, y: clampedY, vy: -34, life, maxLife: life, color, size });
    if (this.texts.length > 10) this.texts.shift();
  }

  // --------------------------------------------------------------- update

  update(rawDt: number): void {
    const dt = Math.max(0, Math.min(rawDt, 0.05));
    this.time += dt;
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 1.7);
    if (this.flash > 0) this.flash = Math.max(0, this.flash - dt * 2.3);
    if (this.hurt > 0) this.hurt = Math.max(0, this.hurt - dt * 1.8);
    if (this.tankPop.size > 0) {
      const damp = Math.exp(-dt * 9);
      for (const [id, value] of this.tankPop) {
        const next = value * damp;
        if (next < 0.02) this.tankPop.delete(id);
        else this.tankPop.set(id, next);
      }
    }

    for (const p of this.particles) {
      p.life -= dt;
      if (p.kind === 'ring') {
        p.size += p.grow * dt;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += p.gravity * dt;
      const damp = Math.pow(p.drag, dt);
      p.vx *= damp;
      p.vy *= damp;
      p.rot += p.vr * dt;
      if (p.kind === 'smoke') p.size += p.grow * dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);

    for (const t of this.texts) {
      t.life -= dt;
      t.y += t.vy * dt;
    }
    this.texts = this.texts.filter((t) => t.life > 0);

    for (const portal of this.portals) portal.t -= dt;
    this.portals = this.portals.filter((portal) => portal.t > 0);
  }

  private drawPortals(ctx: CanvasRenderingContext2D): void {
    for (const portal of this.portals) {
      const color = TANK_COLORS[portal.kind];
      const progress = Math.max(0, Math.min(1, 1 - portal.t / portal.duration));
      const pulse = 0.7 + 0.3 * Math.sin(this.time * 18 + portal.x * 0.05);
      const radius = 16 + progress * 16;
      ctx.save();
      ctx.translate(portal.x, portal.y);
      ctx.globalCompositeOperation = 'lighter';
      this.drawGlow(ctx, 0, 0, 46, color, 0.3 + progress * 0.35);
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = rgba(color, 0.55 + progress * 0.4);
      ctx.lineWidth = 2.5;
      ctx.setLineDash([7, 7]);
      ctx.lineDashOffset = -this.time * 60;
      ctx.beginPath();
      ctx.arc(0, 0, radius * pulse, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = rgba(color, 0.9);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, radius + 5, -Math.PI / 2, -Math.PI / 2 + progress * TAU);
      ctx.stroke();
      // Downward chevrons mark the drop point.
      ctx.strokeStyle = rgba('#ffffff', 0.75 * pulse);
      ctx.lineWidth = 2.5;
      for (let i = 0; i < 2; i++) {
        const y = -8 + i * 8 + (this.time * 26) % 8;
        ctx.beginPath();
        ctx.moveTo(-6, y);
        ctx.lineTo(0, y + 6);
        ctx.lineTo(6, y);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private emitExhaust(sim: GameSim, dt: number): void {
    this.exhaustAcc += dt;
    const step = 0.065;
    while (this.exhaustAcc >= step) {
      this.exhaustAcc -= step;
      for (const t of sim.tanks) {
        if (!t.alive || t.vel < 36) continue;
        const isPlayer = t.team === 'player';
        const dx = DX[t.moveDir];
        const dy = DY[t.moveDir];
        const rx = t.x - dx * (t.radius - 2) + (Math.random() - 0.5) * 10;
        const ry = t.y - dy * (t.radius - 2) + (Math.random() - 0.5) * 10;
        const color = isPlayer ? '#7ee8ff' : TANK_COLORS[t.kind];
        const l = 0.26 + Math.random() * 0.16;
        this.push({
          kind: 'smoke',
          x: rx,
          y: ry,
          vx: -dx * 22 + (Math.random() - 0.5) * 18,
          vy: -dy * 22 + (Math.random() - 0.5) * 18,
          life: l,
          maxLife: l,
          size: isPlayer ? 5 + Math.random() * 3 : 7 + Math.random() * 4,
          color,
          rot: 0,
          vr: 0,
          gravity: 0,
          drag: 0.25,
          grow: 18,
          width: 0,
        });
      }
    }
  }

  // ----------------------------------------------------------------- draw

  draw(sim: GameSim | null): void {
    const ctx = this.ctx;
    const sx = this.canvas.width / VIEW_W;
    const sy = this.canvas.height / VIEW_H;
    ctx.setTransform(sx, 0, 0, sy, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (!sim) {
      this.drawAttract(ctx);
      return;
    }

    ctx.drawImage(this.getBackground(sim.level.world), 0, 0);
    const frameDt = Math.max(0, Math.min(0.1, this.time - this.lastDrawTime));
    this.lastDrawTime = this.time;
    this.emitExhaust(sim, frameDt);

    const shakeAmp = this.reducedMotion || !this.screenShake ? 0 : this.shake * this.shake * 11;
    ctx.save();
    if (shakeAmp > 0) {
      ctx.translate((Math.random() * 2 - 1) * shakeAmp, (Math.random() * 2 - 1) * shakeAmp);
    }

    // Walls.
    for (const w of sim.walls) {
      ctx.drawImage(this.getTile(sim.level.world, w.steel), w.x - 6, w.y - 6);
    }

    // Wave spawn portals.
    this.drawPortals(ctx);

    // Items: gentle bob + soft magnet sparkles drifting toward the player.
    const me0 = sim.player;
    for (const item of sim.items) {
      const bob = Math.sin(this.time * 4.2 + item.id) * 2.5;
      const dx = me0.x - item.x;
      const dy = me0.y - item.y;
      const d = Math.hypot(dx, dy);
      if (me0.alive && d > 46 && d < 112) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const color = POWER_INFO[item.kind].color;
        for (let i = 1; i <= 3; i++) {
          const k = (this.time * 1.5 + i / 3 + item.id * 0.13) % 1;
          const px = item.x + dx * (0.14 + k * 0.62);
          const py = item.y + bob + dy * (0.14 + k * 0.62);
          this.drawGlow(ctx, px, py, 5 * (1 - k * 0.55), color, 0.55 * (1 - k * 0.5));
        }
        ctx.restore();
      }
      this.drawItem(ctx, item.x, item.y + bob, item.kind, item.life, item.id);
    }

    // Mines.
    for (const m of sim.mines) {
      ctx.save();
      ctx.fillStyle = 'rgba(255,138,61,.05)';
      ctx.strokeStyle = 'rgba(255,138,61,.22)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(m.x, m.y, 84, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.globalCompositeOperation = 'lighter';
      this.drawGlow(ctx, m.x, m.y, 30, '#ff8a3d', 0.55);
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#160c22';
      ctx.beginPath();
      ctx.arc(m.x, m.y, 11, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,138,61,.85)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(m.x, m.y, 15, -Math.PI / 2, -Math.PI / 2 + (m.timer / MINE_FUSE) * TAU);
      ctx.stroke();
      const blink = Math.floor(this.time * 10) % 2 === 0;
      ctx.fillStyle = blink ? '#ffd23f' : '#ff8a3d';
      ctx.beginPath();
      ctx.arc(m.x, m.y, 4.5, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    // Enemy aim telegraphs sit on the floor beneath tanks and bullets.
    for (const t of sim.tanks) {
      if (t.alive && t.team === 'enemy' && t.aiming) this.drawAimTelegraph(ctx, t, sim);
    }

    // Muzzle flash while the player's cannon is still hot.
    const me = sim.player;
    if (me.alive && me.cooldown > 0) {
      const maxCd = me.rapid > 0 ? RAPID_FIRE_CD : PLAYER_FIRE_CD;
      const heat = me.cooldown / maxCd;
      if (heat > 0.72) {
        const flash = (heat - 0.72) / 0.28;
        const fx = me.x + DX[me.dir as Dir] * 25;
        const fy = me.y + DY[me.dir as Dir] * 25;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        this.drawGlow(ctx, fx, fy, 18 + flash * 16, '#bff6ff', 0.55 * flash);
        this.drawGlow(ctx, fx, fy, 8, '#ffffff', 0.8 * flash);
        ctx.restore();
      }
    }

    // Tanks: enemies first, player last.
    for (const t of sim.tanks) {
      if (t.alive && t.team === 'enemy') this.drawTank(ctx, t, false);
    }
    if (me.alive) this.drawTank(ctx, me, true);

    // Bullets.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const b of sim.bullets) {
      const speed = Math.hypot(b.vx, b.vy) || 1;
      const nx = b.vx / speed;
      const ny = b.vy / speed;
      const len = speed * 0.045 + (b.boss ? 8 : 0);
      const tailX = b.x - nx * len;
      const tailY = b.y - ny * len;
      const tailGrad = ctx.createLinearGradient(tailX, tailY, b.x, b.y);
      tailGrad.addColorStop(0, rgba(b.color, 0));
      tailGrad.addColorStop(1, rgba(b.color, 0.85));
      ctx.strokeStyle = tailGrad;
      ctx.lineWidth = b.boss ? 6 : 4.5;
      ctx.beginPath();
      ctx.moveTo(tailX, tailY);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      this.drawGlow(ctx, b.x, b.y, b.boss ? 24 : 18, b.color, 0.85);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.boss ? 4 : 3.2, 0, TAU);
      ctx.fill();
    }
    ctx.restore();

    this.drawParticles(ctx);
    this.drawTexts(ctx);

    ctx.restore();

    // Low-health + damage vignettes (not shaken).
    if (me.alive && me.hp === 1) {
      const pulse = 0.16 + 0.06 * Math.sin(this.time * 5);
      const g = ctx.createRadialGradient(480, 270, 180, 480, 270, 560);
      g.addColorStop(0, 'rgba(255,60,120,0)');
      g.addColorStop(1, `rgba(255,60,120,${pulse.toFixed(3)})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    }
    if (this.hurt > 0) {
      const g = ctx.createRadialGradient(480, 270, 150, 480, 270, 540);
      g.addColorStop(0, 'rgba(255,60,120,0)');
      g.addColorStop(1, `rgba(255,60,120,${(this.hurt * 0.45).toFixed(3)})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    }
    if (this.flash > 0) {
      const amount = this.reducedMotion ? this.flash * 0.35 : this.flash * 0.75;
      ctx.fillStyle = `rgba(255,255,255,${Math.min(0.8, amount).toFixed(3)})`;
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    }
  }

  private drawAttract(ctx: CanvasRenderingContext2D): void {
    ctx.drawImage(this.getBackground(0), 0, 0);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const colors = ['#35e0ff', '#ff4fa3', '#ffd23f', '#c77dff'];
    for (let i = 0; i < 4; i++) {
      const x = 480 + Math.sin(this.time * 0.22 + i * 1.7) * 330;
      const y = 270 + Math.cos(this.time * 0.18 + i * 2.1) * 150;
      this.drawGlow(ctx, x, y, 150 + i * 20, colors[i], 0.18);
    }
    ctx.restore();
  }

  private drawParticles(ctx: CanvasRenderingContext2D): void {
    // Soft smoke first.
    for (const p of this.particles) {
      if (p.kind !== 'smoke') continue;
      const a = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = rgba(p.color, a * 0.2);
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, TAU);
      ctx.fill();
    }

    // Confetti is drawn over gameplay but under flashes.
    for (const p of this.particles) {
      if (p.kind !== 'confetti') continue;
      const a = Math.min(1, (p.life / p.maxLife) * 1.6);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      ctx.restore();
    }

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const p of this.particles) {
      const a = Math.max(0, p.life / p.maxLife);
      if (p.kind === 'spark') {
        const tail = 0.022;
        ctx.strokeStyle = rgba(p.color, a * 0.75);
        ctx.lineWidth = p.size * 0.8;
        ctx.beginPath();
        ctx.moveTo(p.x - p.vx * tail, p.y - p.vy * tail);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
        this.drawGlow(ctx, p.x, p.y, p.size * 3.2, p.color, a * 0.7);
        ctx.fillStyle = `rgba(255,255,255,${(a * 0.9).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * 0.55, 0, TAU);
        ctx.fill();
      } else if (p.kind === 'ring') {
        ctx.strokeStyle = rgba(p.color, a * 0.85);
        ctx.lineWidth = Math.max(0.5, p.width * (0.4 + a * 0.6));
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(1, p.size), 0, TAU);
        ctx.stroke();
      } else if (p.kind === 'star') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = rgba(p.color, a);
        ctx.beginPath();
        for (let i = 0; i < STAR_POINTS.length; i++) {
          const [px, py] = STAR_POINTS[i];
          if (i === 0) ctx.moveTo(px * p.size, py * p.size);
          else ctx.lineTo(px * p.size, py * p.size);
        }
        ctx.closePath();
        ctx.fill();
        this.drawGlow(ctx, 0, 0, p.size * 2.4, p.color, a * 0.5);
        ctx.restore();
      }
    }
    ctx.restore();
  }

  private drawTexts(ctx: CanvasRenderingContext2D): void {
    if (this.texts.length === 0) return;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const t of this.texts) {
      const a = Math.max(0, Math.min(1, t.life / 0.28));
      const age = t.maxLife - t.life;
      const pop = 1 + Math.max(0, 0.25 - age) * 0.9;
      ctx.save();
      ctx.translate(t.x, t.y);
      ctx.scale(pop, pop);
      ctx.globalAlpha = a;
      ctx.font = `800 ${t.size}px Orbitron, "Arial Black", sans-serif`;
      ctx.lineWidth = Math.max(4, t.size * 0.24);
      ctx.strokeStyle = 'rgba(4,7,24,.88)';
      ctx.strokeText(t.text, 0, 0);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }

  private drawItem(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    kind: PowerKind,
    life: number,
    id: number,
  ): void {
    const info = POWER_INFO[kind];
    const pulse = 1 + 0.08 * Math.sin(this.time * 4 + id);
    const blink = life < 3 && Math.floor(this.time * 8) % 2 === 0;
    ctx.save();
    ctx.translate(x, y);
    if (blink) ctx.globalAlpha = 0.45;
    ctx.globalCompositeOperation = 'lighter';
    this.drawGlow(ctx, 0, 0, 46 * pulse, info.color, 0.55);
    ctx.globalCompositeOperation = 'source-over';
    ctx.save();
    ctx.rotate(this.time * 1.2 + id);
    ctx.strokeStyle = rgba(info.color, 0.75);
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 7]);
    ctx.beginPath();
    ctx.arc(0, 0, 24 * pulse, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
    ctx.fillStyle = '#09122e';
    ctx.beginPath();
    ctx.arc(0, 0, 17 * pulse, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = rgba('#ffffff', 0.35);
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.scale(pulse, pulse);
    ctx.fillStyle = info.color;
    ctx.strokeStyle = info.color;
    this.drawPowerIcon(ctx, kind);
    ctx.restore();
  }

  private drawPowerIcon(ctx: CanvasRenderingContext2D, kind: PowerKind): void {
    if (kind === 'triple') {
      for (const x of [-7, 0, 7]) {
        ctx.beginPath();
        ctx.moveTo(x, -9);
        ctx.lineTo(x + 3.5, -2);
        ctx.lineTo(x + 1.5, -2);
        ctx.lineTo(x + 1.5, 8);
        ctx.lineTo(x - 1.5, 8);
        ctx.lineTo(x - 1.5, -2);
        ctx.lineTo(x - 3.5, -2);
        ctx.closePath();
        ctx.fill();
      }
    } else if (kind === 'rapid') {
      ctx.beginPath();
      ctx.moveTo(3, -11);
      ctx.lineTo(-6, 1);
      ctx.lineTo(-1, 1);
      ctx.lineTo(-3, 11);
      ctx.lineTo(6, -2);
      ctx.lineTo(1, -2);
      ctx.closePath();
      ctx.fill();
    } else if (kind === 'shield') {
      ctx.beginPath();
      ctx.moveTo(0, -11);
      ctx.lineTo(9, -7);
      ctx.lineTo(9, 0);
      ctx.quadraticCurveTo(9, 8, 0, 12);
      ctx.quadraticCurveTo(-9, 8, -9, 0);
      ctx.lineTo(-9, -7);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(4,10,30,.5)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -6);
      ctx.lineTo(0, 6);
      ctx.stroke();
    } else if (kind === 'bomb') {
      ctx.beginPath();
      for (let i = 0; i < 16; i++) {
        const radius = i % 2 === 0 ? 11 : 5.5;
        const angle = (i / 16) * TAU - Math.PI / 2;
        const px = Math.cos(angle) * radius;
        const py = Math.sin(angle) * radius;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    } else {
      // Heart.
      ctx.beginPath();
      ctx.moveTo(0, 10);
      ctx.bezierCurveTo(-13, 1, -11, -9, -5, -9);
      ctx.bezierCurveTo(-2, -9, 0, -6, 0, -4);
      ctx.bezierCurveTo(0, -6, 2, -9, 5, -9);
      ctx.bezierCurveTo(11, -9, 13, 1, 0, 10);
      ctx.closePath();
      ctx.fill();
    }
  }

  private drawAimTelegraph(ctx: CanvasRenderingContext2D, t: Tank, sim: GameSim): void {
    const dx = DX[t.aimDir];
    const dy = DY[t.aimDir];
    const color = t.kind === 'boss' ? '#ffb3ff' : '#ff6b9d';
    const startX = t.x + dx * (t.radius + 6);
    const startY = t.y + dy * (t.radius + 6);
    let length = 0;
    const maxLength = 640;
    for (let d = 8; d < maxLength; d += 8) {
      const px = startX + dx * d;
      const py = startY + dy * d;
      if (px < 6 || px > VIEW_W - 6 || py < 6 || py > VIEW_H - 6) break;
      let blocked = false;
      for (const w of sim.walls) {
        if (px >= w.x && px < w.x + CELL && py >= w.y && py < w.y + CELL) {
          blocked = true;
          break;
        }
      }
      if (blocked) break;
      length = d;
    }
    if (length <= 0) return;
    const pulse = 0.35 + 0.25 * Math.sin(this.time * 22);
    ctx.save();
    ctx.strokeStyle = rgba(color, pulse);
    ctx.lineWidth = t.kind === 'boss' ? 3.5 : 2.5;
    ctx.setLineDash([10, 9]);
    ctx.lineDashOffset = -this.time * 46;
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(startX + dx * length, startY + dy * length);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = rgba(color, 0.8);
    ctx.beginPath();
    ctx.arc(startX + dx * length, startY + dy * length, t.kind === 'boss' ? 5 : 3.5, 0, TAU);
    ctx.fill();
    ctx.globalCompositeOperation = 'lighter';
    this.drawGlow(ctx, startX, startY, 14 + pulse * 12, color, 0.7);
    ctx.restore();
  }

  private drawTank(ctx: CanvasRenderingContext2D, t: Tank, isPlayer: boolean): void {
    const color = TANK_COLORS[t.kind];
    // Tank art points up at rotation 0, so add a quarter turn to the movement angle.
    const target = dirAngle(t.dir as Dir) + Math.PI / 2;
    const current = this.tankAngles.get(t.id) ?? target;
    const delta = Math.atan2(Math.sin(target - current), Math.cos(target - current));
    const angle = current + delta * 0.34;
    this.tankAngles.set(t.id, angle);

    const scale = t.kind === 'boss' ? 1.42 : t.kind === 'heavy' ? 1.06 : t.kind === 'scout' ? 0.92 : 1;
    const r = t.radius * scale;

    ctx.save();
    ctx.translate(t.x, t.y);
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    ctx.beginPath();
    ctx.ellipse(2, 6, r * 1.12, r * 0.92, 0, 0, TAU);
    ctx.fill();

    ctx.globalCompositeOperation = 'lighter';
    this.drawGlow(ctx, 0, 0, r * 3.1, color, 0.32);
    ctx.globalCompositeOperation = 'source-over';

    if (isPlayer && t.invuln > 0 && t.shield <= 0 && Math.floor(this.time * 16) % 2 === 0) {
      ctx.globalAlpha = 0.62;
    }

    ctx.rotate(angle);
    // Soft squash & stretch: subtle stretch while rolling, punchy recoil when firing.
    const pop = this.tankPop.get(t.id) ?? 0;
    const speedNorm = Math.min(1, Math.abs(t.vel) / PLAYER_SPEED);
    const squashY = 1 + speedNorm * 0.045 - pop * 0.11;
    const squashX = 1 - speedNorm * 0.02 + pop * 0.075;
    ctx.scale(scale * squashX, scale * squashY);

    // Tracks.
    for (const side of [-1, 1]) {
      const tx = side === -1 ? -23 : 10;
      rr(ctx, tx, -22, 13, 44, 6);
      ctx.fillStyle = '#0a1230';
      ctx.fill();
      ctx.strokeStyle = rgba(color, 0.6);
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,.2)';
      ctx.lineWidth = 1.5;
      for (let y = -15; y <= 16; y += 8) {
        ctx.beginPath();
        ctx.moveTo(tx + 3, y);
        ctx.lineTo(tx + 10, y);
        ctx.stroke();
      }
    }

    // Hull.
    const grad = ctx.createLinearGradient(-16, -20, 16, 20);
    grad.addColorStop(0, shade(color, 0.35));
    grad.addColorStop(0.45, color);
    grad.addColorStop(1, shade(color, -0.32));
    rr(ctx, -16, -19, 32, 38, 10);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.5)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Friendly headlights at the front (-y).
    ctx.fillStyle = 'rgba(255,255,255,.88)';
    ctx.beginPath();
    ctx.arc(-8, -13, 2.6, 0, TAU);
    ctx.arc(8, -13, 2.6, 0, TAU);
    ctx.fill();

    // Front bumper.
    rr(ctx, -9, -21.5, 18, 4.5, 2);
    ctx.fillStyle = shade(color, -0.45);
    ctx.fill();

    // Kind-specific hull markings.
    if (isPlayer) {
      ctx.strokeStyle = 'rgba(255,255,255,.85)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-7, 12);
      ctx.lineTo(0, 15.5);
      ctx.lineTo(7, 12);
      ctx.stroke();
    } else if (t.kind === 'heavy') {
      ctx.fillStyle = 'rgba(10,20,50,.5)';
      rr(ctx, -12, -5, 5, 18, 2);
      ctx.fill();
      rr(ctx, 7, -5, 5, 18, 2);
      ctx.fill();
    } else if (t.kind === 'bomber') {
      ctx.fillStyle = '#1c0d20';
      ctx.beginPath();
      ctx.arc(0, 12, 4.5, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#ffd23f';
      ctx.beginPath();
      ctx.arc(0, 12, 2, 0, TAU);
      ctx.fill();
    } else if (t.kind === 'boss') {
      ctx.strokeStyle = 'rgba(255,255,255,.75)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 1, 14, -2.3, -0.85);
      ctx.stroke();
      // Crown spikes at the rear.
      ctx.fillStyle = '#ffe6a8';
      for (const x of [-9, 0, 9]) {
        ctx.beginPath();
        ctx.moveTo(x - 3, 19);
        ctx.lineTo(x, 24);
        ctx.lineTo(x + 3, 19);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Barrel.
    rr(ctx, -3.5, -34, 7, 32, 3.5);
    ctx.fillStyle = '#effaff';
    ctx.fill();
    ctx.strokeStyle = 'rgba(10,20,50,.35)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Turret base + cap.
    ctx.fillStyle = '#0c1638';
    ctx.beginPath();
    ctx.arc(0, 1, 12.5, 0, TAU);
    ctx.fill();
    ctx.fillStyle = shade(color, -0.12);
    rr(ctx, -5.5, -15, 11, 9, 3);
    ctx.fill();
    const turretGrad = ctx.createRadialGradient(-3, -2, 1, 0, 1, 10.5);
    turretGrad.addColorStop(0, '#ffffff');
    turretGrad.addColorStop(0.32, color);
    turretGrad.addColorStop(1, shade(color, -0.25));
    ctx.fillStyle = turretGrad;
    ctx.beginPath();
    ctx.arc(0, 1, 8.5, 0, TAU);
    ctx.fill();

    // Hit flash.
    if (t.hitFlash > 0) {
      ctx.globalAlpha = Math.min(1, t.hitFlash / 0.14) * 0.8;
      ctx.fillStyle = '#ffffff';
      rr(ctx, -16, -19, 32, 38, 10);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, 1, 12.5, 0, TAU);
      ctx.fill();
      rr(ctx, -3.5, -34, 7, 32, 3.5);
      ctx.fill();
    }

    ctx.restore();

    // Shield bubble.
    if (t.shield > 0) {
      ctx.save();
      ctx.translate(t.x, t.y);
      ctx.globalCompositeOperation = 'lighter';
      this.drawGlow(ctx, 0, 0, r * 3.2, '#6cff8f', 0.38);
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = 'rgba(140,255,175,.9)';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([9, 6]);
      ctx.lineDashOffset = -this.time * 32;
      ctx.beginPath();
      ctx.arc(0, 0, r + 11, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // Power auras (subtle orbiting pips so buffs read in-world, not only in the HUD).
    if (isPlayer && (t.triple > 0 || t.rapid > 0)) {
      ctx.save();
      ctx.translate(t.x, t.y);
      ctx.globalCompositeOperation = 'lighter';
      if (t.triple > 0) {
        for (let i = 0; i < 3; i++) {
          const a = this.time * 2.6 + (i / 3) * TAU;
          const px = Math.cos(a) * (r + 17);
          const py = Math.sin(a) * (r + 17);
          this.drawGlow(ctx, px, py, 9, '#ffd23f', 0.9);
        }
      }
      if (t.rapid > 0) {
        ctx.strokeStyle = 'rgba(255,159,67,.75)';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 8]);
        ctx.lineDashOffset = this.time * 50;
        ctx.beginPath();
        ctx.arc(0, 0, r + 7, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();
    }

    // Durability pips for multi-hit enemies (the boss uses the HUD bar).
    if (!isPlayer && t.kind !== 'boss' && t.maxHp > 1) {
      const pipCount = t.maxHp;
      const gap = 9;
      const startX = t.x - ((pipCount - 1) * gap) / 2;
      const y = t.y - r - 14;
      for (let i = 0; i < pipCount; i++) {
        rr(ctx, startX + i * gap - 3.5, y - 2.5, 7, 5, 2.5);
        ctx.fillStyle = i < t.hp ? rgba(color, 0.95) : 'rgba(5,10,30,.7)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,.45)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
  }

  // --------------------------------------------------------------- banners

  drawBanner(text: string, scale = 1, alpha = 1, color = '#8ff0ff', subtitle = ''): void {
    const ctx = this.ctx;
    const sx = this.canvas.width / VIEW_W;
    const sy = this.canvas.height / VIEW_H;
    ctx.setTransform(sx, 0, 0, sy, 0, 0);
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.translate(VIEW_W / 2, subtitle ? VIEW_H * 0.4 : VIEW_H * 0.46);
    ctx.scale(scale, scale);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 96px Orbitron, "Arial Black", sans-serif';
    ctx.lineJoin = 'round';
    ctx.shadowColor = rgba('#35e0ff', 0.9);
    ctx.shadowBlur = 28;
    ctx.lineWidth = 14;
    ctx.strokeStyle = 'rgba(4,8,28,.92)';
    ctx.strokeText(text, 0, 0);
    ctx.shadowBlur = 0;
    const grad = ctx.createLinearGradient(0, -48, 0, 48);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.55, color);
    grad.addColorStop(1, shade(color, -0.25));
    ctx.fillStyle = grad;
    ctx.fillText(text, 0, 0);
    if (subtitle) {
      ctx.font = '700 24px Orbitron, "Arial Black", sans-serif';
      ctx.lineWidth = 7;
      ctx.strokeStyle = 'rgba(4,8,28,.92)';
      ctx.strokeText(subtitle, 0, 72);
      ctx.fillStyle = '#e8f7ff';
      ctx.fillText(subtitle, 0, 72);
    }
    ctx.restore();
  }
}

