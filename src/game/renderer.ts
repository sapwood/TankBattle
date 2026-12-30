import {
  CELL,
  DX,
  DY,
  MINE_FUSE,
  PLAYER_COLORS,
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
const INK = '#14305c';
const CANDY_COLORS = ['#2f8bff', '#ffc93c', '#2ecfe0', '#46d989', '#9b6bff', '#ff8a4c'];
/** Distinct accent colors for Player 1 (cyan) and Player 2 (gold). */
const HERO_ACCENTS = ['#2ecfe0', '#ffd166'];

function heroColorOf(t: Tank): string {
  return PLAYER_COLORS[t.playerIndex ?? 0] ?? PLAYER_COLORS[0];
}

function heroAccentOf(t: Tank): string {
  return HERO_ACCENTS[t.playerIndex ?? 0] ?? HERO_ACCENTS[0];
}

function starPath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outer: number,
  inner: number,
  points = 5,
  rot = -Math.PI / 2,
): void {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const radius = i % 2 === 0 ? outer : inner;
    const angle = rot + (i / (points * 2)) * TAU;
    const px = cx + Math.cos(angle) * radius;
    const py = cy + Math.sin(angle) * radius;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function drawLollipop(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  color: string,
  alpha: number,
  spin = 0,
): void {
  g.save();
  g.globalAlpha = alpha;
  g.translate(x, y);
  g.rotate(spin);
  g.fillStyle = 'rgba(255,255,255,.85)';
  g.beginPath();
  g.arc(0, 0, r * 1.04, 0, TAU);
  g.fill();
  g.fillStyle = color;
  g.beginPath();
  g.arc(0, 0, r * 0.92, 0, TAU);
  g.fill();
  g.strokeStyle = '#f7fcff';
  g.lineWidth = r * 0.26;
  g.lineCap = 'round';
  g.beginPath();
  const turns = 2.35;
  for (let i = 0; i <= 38; i++) {
    const k = i / 38;
    const a = k * TAU * turns;
    const rad = r * (0.1 + k * 0.72);
    const px = Math.cos(a) * rad;
    const py = Math.sin(a) * rad;
    if (i === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  }
  g.stroke();
  g.fillStyle = 'rgba(255,255,255,.45)';
  g.beginPath();
  g.ellipse(-r * 0.34, -r * 0.42, r * 0.24, r * 0.14, -0.6, 0, TAU);
  g.fill();
  g.restore();
}

function drawSprinkle(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  len: number,
  color: string,
  rot: number,
  alpha = 1,
): void {
  g.save();
  g.globalAlpha = alpha;
  g.translate(x, y);
  g.rotate(rot);
  g.fillStyle = color;
  rr(g, -len / 2, -len * 0.16, len, len * 0.32, len * 0.16);
  g.fill();
  g.restore();
}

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

    // Bright frosted-candy backdrop: pastel gradient, soft sugar clouds, lollipop swirls, sprinkles.
    const grad = b.createLinearGradient(0, 0, 0, VIEW_H);
    grad.addColorStop(0, world.bgInner);
    grad.addColorStop(1, world.bgOuter);
    b.fillStyle = grad;
    b.fillRect(0, 0, VIEW_W, VIEW_H);

    const rand = seeded(worldIndex * 977 + 13);

    // Wide diagonal candy stripes, very soft so the playfield stays readable.
    b.save();
    b.translate(VIEW_W / 2, VIEW_H / 2);
    b.rotate(-0.42);
    b.fillStyle = 'rgba(255,255,255,.11)';
    for (let i = -9; i <= 9; i += 2) {
      b.fillRect(i * 92 - 46, -520, 52, 1040);
    }
    b.restore();

    // Sugar clouds / frosting blobs.
    for (let i = 0; i < 8; i++) {
      const x = rand() * VIEW_W;
      const y = rand() * VIEW_H;
      const r = 110 + rand() * 170;
      const g = b.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(255,255,255,.38)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      b.fillStyle = g;
      b.fillRect(x - r, y - r, r * 2, r * 2);
    }

    // Lollipop swirls tucked around the edges.
    const pops: Array<[number, number, number, string]> = [
      [88, 488, 62, world.accent],
      [874, 70, 58, '#ffc93c'],
      [838, 478, 46, '#46d989'],
      [118, 90, 42, '#9b6bff'],
      [486, 44, 28, '#ff8a4c'],
    ];
    pops.forEach(([x, y, r, color], i) => {
      drawLollipop(b, x, y, r, color, 0.26, i * 0.7);
    });

    // Polka dots and sprinkles.
    for (let i = 0; i < 26; i++) {
      const x = rand() * VIEW_W;
      const y = rand() * VIEW_H;
      const r = 5 + rand() * 13;
      b.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,.26)' : rgba(world.accent, 0.12);
      b.beginPath();
      b.arc(x, y, r, 0, TAU);
      b.fill();
    }
    for (let i = 0; i < 54; i++) {
      drawSprinkle(
        b,
        rand() * VIEW_W,
        rand() * VIEW_H,
        11 + rand() * 9,
        CANDY_COLORS[Math.floor(rand() * CANDY_COLORS.length)],
        rand() * TAU,
        0.5,
      );
    }

    // Dotted candy grid.
    b.fillStyle = 'rgba(255,255,255,.42)';
    for (let x = 0; x <= VIEW_W; x += CELL) {
      for (let y = 0; y <= VIEW_H; y += CELL) {
        b.beginPath();
        b.arc(x, y, 2.2, 0, TAU);
        b.fill();
      }
    }

    // Frosted arena tray with a thick icing rim.
    b.save();
    rr(b, 8, 8, VIEW_W - 16, VIEW_H - 16, 30);
    b.fillStyle = 'rgba(255,255,255,.15)';
    b.fill();
    b.shadowColor = 'rgba(20,48,92,.22)';
    b.shadowBlur = 16;
    b.shadowOffsetY = 6;
    b.strokeStyle = '#f7fcff';
    b.lineWidth = 6;
    b.stroke();
    b.shadowColor = 'transparent';
    b.strokeStyle = rgba(world.accent, 0.55);
    b.lineWidth = 2.5;
    rr(b, 15, 15, VIEW_W - 30, VIEW_H - 30, 24);
    b.stroke();
    b.restore();

    // Gumdrop corners.
    const cornerColors = [world.accent, '#ffc93c', '#46d989', '#9b6bff'];
    const corners: Array<[number, number]> = [
      [26, 26],
      [VIEW_W - 26, 26],
      [26, VIEW_H - 26],
      [VIEW_W - 26, VIEW_H - 26],
    ];
    corners.forEach(([x, y], i) => {
      b.fillStyle = cornerColors[i];
      b.beginPath();
      b.arc(x, y, 9, 0, TAU);
      b.fill();
      b.fillStyle = 'rgba(255,255,255,.65)';
      b.beginPath();
      b.arc(x - 3, y - 3, 3, 0, TAU);
      b.fill();
    });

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

    // Soft frosting drop shadow.
    g.fillStyle = 'rgba(20,48,92,.26)';
    rr(g, 9, 13, 54, 54, 16);
    g.fill();

    if (steel) {
      // Indestructible wafer block: rounded pastel candy with candy-cane stripes.
      const grad = g.createLinearGradient(0, 8, 0, 64);
      grad.addColorStop(0, shade(base, 0.38));
      grad.addColorStop(0.5, base);
      grad.addColorStop(1, shade(base, -0.22));
      rr(g, 8, 8, 56, 56, 16);
      g.fillStyle = grad;
      g.fill();
      g.save();
      rr(g, 8, 8, 56, 56, 16);
      g.clip();
      g.strokeStyle = 'rgba(255,255,255,.55)';
      g.lineWidth = 7;
      for (let i = -2; i < 8; i++) {
        g.beginPath();
        g.moveTo(4 + i * 14, 66);
        g.lineTo(26 + i * 14, 6);
        g.stroke();
      }
      g.restore();
      rr(g, 8, 8, 56, 56, 16);
      g.strokeStyle = shade(base, -0.42);
      g.lineWidth = 2.5;
      g.stroke();
      rr(g, 12, 10, 48, 14, 7);
      g.fillStyle = 'rgba(255,255,255,.4)';
      g.fill();
      g.fillStyle = 'rgba(255,255,255,.9)';
      g.beginPath();
      g.arc(48, 20, 3.2, 0, TAU);
      g.fill();
    } else {
      // Breakable gummy/jelly block with a glossy sugar shine.
      const grad = g.createLinearGradient(0, 8, 0, 64);
      grad.addColorStop(0, shade(base, 0.5));
      grad.addColorStop(0.4, base);
      grad.addColorStop(1, shade(base, -0.16));
      rr(g, 8, 8, 56, 56, 15);
      g.fillStyle = grad;
      g.fill();
      g.strokeStyle = shade(base, -0.45);
      g.lineWidth = 2.5;
      g.stroke();
      // Soft inner glow at the base, like translucent jelly.
      g.save();
      rr(g, 8, 8, 56, 56, 15);
      g.clip();
      const inner = g.createRadialGradient(30, 54, 2, 30, 54, 36);
      inner.addColorStop(0, rgba(light, 0.7));
      inner.addColorStop(1, rgba(light, 0));
      g.fillStyle = inner;
      g.fillRect(8, 20, 56, 44);
      g.restore();
      // Glossy highlight pill.
      g.fillStyle = 'rgba(255,255,255,.48)';
      rr(g, 16, 13, 34, 9, 4.5);
      g.fill();
      g.fillStyle = 'rgba(255,255,255,.85)';
      g.beginPath();
      g.arc(18, 18, 2.4, 0, TAU);
      g.fill();
      // Sugar sparkles.
      for (const [x, y, r] of [
        [48, 22, 2.4],
        [54, 38, 1.8],
        [38, 52, 2],
      ] as Array<[number, number, number]>) {
        g.fillStyle = rgba('#ffffff', 0.55);
        g.beginPath();
        g.arc(x, y, r, 0, TAU);
        g.fill();
      }
      // Tiny drizzle swirl for extra candy texture.
      g.strokeStyle = rgba('#ffffff', 0.32);
      g.lineWidth = 2.2;
      g.beginPath();
      g.moveTo(20, 36);
      g.quadraticCurveTo(30, 30, 40, 36);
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
          const heroColor = PLAYER_COLORS[e.playerIndex ?? 0] ?? PLAYER_COLORS[0];
          const accent = HERO_ACCENTS[e.playerIndex ?? 0] ?? HERO_ACCENTS[0];
          this.spawnSparks(e.x, e.y, '#e8f4ff', 4, 40, 160, 0.18, 3);
          this.spawnRing(e.x, e.y, accent, 4, 46, 0.14, 2);
          const shooter = sim.players.find(
            (p) => p.alive && Math.hypot(p.x - e.x + DX[p.dir] * 28, p.y - e.y + DY[p.dir] * 28) < 14,
          );
          if (shooter) this.tankPop.set(shooter.id, 1);
          else this.spawnRing(e.x, e.y, heroColor, 2, 22, 0.1, 1.5);
        } else {
          const color = e.kind === 'boss' ? '#9b6bff' : '#ff8a4c';
          this.spawnRing(e.x, e.y, color, 4, 34, 0.16, 2);
          this.spawnSparks(e.x, e.y, color, 2, 30, 100, 0.14, 2.5);
        }
        break;
      case 'bulletImpact':
        this.spawnSparks(e.x, e.y, '#f2f9ff', 4, 50, 170, 0.24, 3);
        this.spawnRing(e.x, e.y, '#e3f1ff', 2, 18, 0.18, 2);
        break;
      case 'brickDestroyed': {
        this.spawnSparks(e.x, e.y, world.brick, 15, 60, 280, 0.5, 4.5);
        this.spawnSparks(e.x, e.y, world.brickLight, 6, 40, 190, 0.4, 3.5);
        this.spawnRing(e.x, e.y, world.brick, 8, 58, 0.28, 3);
        this.spawnSmoke(e.x, e.y, world.brick, 4);
        break;
      }
      case 'tankHit': {
        const color = e.shielded
          ? '#46d989'
          : e.kind === 'player'
            ? (PLAYER_COLORS[e.playerIndex ?? 0] ?? PLAYER_COLORS[0])
            : TANK_COLORS[e.kind];
        const struck = sim.tanks.find((t) => t.alive && Math.hypot(t.x - e.x, t.y - e.y) < 40);
        if (struck) this.tankPop.set(struck.id, Math.max(this.tankPop.get(struck.id) ?? 0, 0.85));
        this.spawnSparks(e.x, e.y, color, e.shielded ? 4 : 9, 60, 230, 0.3, 3.5);
        this.spawnRing(e.x, e.y, color, 10, e.shielded ? 54 : 36, 0.22, 2.5);
        break;
      }
      case 'tankDestroyed': {
        const color =
          e.kind === 'player'
            ? (PLAYER_COLORS[e.playerIndex ?? 0] ?? PLAYER_COLORS[0])
            : TANK_COLORS[e.kind];
        if (e.team === 'player') {
          const accent = HERO_ACCENTS[e.playerIndex ?? 0] ?? HERO_ACCENTS[0];
          this.spawnSparks(e.x, e.y, accent, 28, 80, 380, 0.75, 5);
          this.spawnSparks(e.x, e.y, '#f2f9ff', 14, 60, 260, 0.55, 4);
          this.spawnRing(e.x, e.y, color, 14, 150, 0.55, 6);
          this.spawnRing(e.x, e.y, '#ffffff', 8, 90, 0.35, 3);
          this.spawnSmoke(e.x, e.y, '#cfe9ff', 10);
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
          this.spawnRing(e.x, e.y, '#ffd45c', 4, 110, 0.7, 5);
        }
        this.spawnSmoke(e.x, e.y, color, boss ? 14 : 6);
        this.flash = Math.max(this.flash, boss ? 0.46 : 0);
        this.shake = Math.min(1, this.shake + (boss ? 1 : 0.36));
        this.addText(
          `+${e.points}`,
          e.x,
          e.y - 20,
          e.mult > 1 ? '#ffe066' : '#f2f9ff',
          e.mult > 1 ? 25 : 20,
          0.95,
        );
        if (boss) this.addText('BOSS DOWN!', e.x, e.y - 58, '#ffd45c', 34, 1.6);
        break;
      }
      case 'playerHurt':
        this.spawnSparks(e.x, e.y, '#ff6b6b', 16, 70, 260, 0.45, 4);
        this.spawnRing(e.x, e.y, '#ff4f7d', 14, 80, 0.3, 4);
        this.hurt = 1;
        this.flash = Math.max(this.flash, 0.16);
        this.addText('-1', e.x, e.y - 32, '#ff6b6b', 26, 0.8);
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
        this.spawnRing(e.x, e.y, '#f3e4ff', 18, 470, 0.55, 9);
        this.spawnRing(e.x, e.y, '#9b6bff', 10, 330, 0.7, 6);
        this.spawnSparks(e.x, e.y, '#cdb4ff', 30, 120, 520, 0.8, 5);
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
        this.spawnRing(e.x, e.y, '#eaf6ff', 2, 20, 0.16, 2);
        break;
      case 'combo': {
        const hero = sim.players.find((p) => p.alive) ?? sim.player;
        this.spawnStars(hero.x, hero.y - 10, '#ffb703', 4);
        if (e.combo >= 2) {
          const label = `COMBO ×${Number.isInteger(e.mult) ? e.mult : e.mult.toFixed(1)}`;
          this.addText(label, hero.x, hero.y - 42, '#ffb703', 22, 0.7);
        }
        break;
      }
      case 'bossEnraged':
        this.spawnRing(e.x, e.y, '#c9a6ff', 36, 230, 0.55, 6);
        this.spawnSparks(e.x, e.y, '#e3d0ff', 22, 90, 340, 0.6, 4);
        this.flash = Math.max(this.flash, 0.28);
        this.shake = Math.min(1, this.shake + 0.7);
        this.addText('SUGAR RUSH!', e.x, e.y - 46, '#c9a6ff', 26, 1.2);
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
        for (const p of sim.players) {
          if (!p.alive) continue;
          this.spawnRing(p.x, p.y, '#46d989', 10, 110, 0.45, 4);
          this.spawnStars(p.x, p.y - 8, '#ffb703', 8);
        }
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
    const colors = [...CANDY_COLORS, '#ffffff'];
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
      this.drawGlow(ctx, 0, 0, 44, color, 0.28 + progress * 0.3);
      ctx.strokeStyle = '#f7fcff';
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.arc(0, 0, radius * pulse, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = rgba(color, 0.65 + progress * 0.35);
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
      ctx.strokeStyle = rgba(INK, 0.78 * pulse);
      ctx.lineWidth = 3;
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
        const color = isPlayer
          ? (t.playerIndex ?? 0) === 0
            ? '#8fd8ff'
            : '#ffc2cf'
          : TANK_COLORS[t.kind];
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

    // Items: gentle bob + soft magnet sparkles drifting toward the nearest hero.
    for (const item of sim.items) {
      const bob = Math.sin(this.time * 4.2 + item.id) * 2.5;
      let target: Tank | null = null;
      let bestDist = Infinity;
      for (const p of sim.players) {
        if (!p.alive) continue;
        const dd = Math.hypot(p.x - item.x, p.y - item.y);
        if (dd < bestDist) {
          bestDist = dd;
          target = p;
        }
      }
      const dx = target ? target.x - item.x : 0;
      const dy = target ? target.y - item.y : 0;
      const d = target ? bestDist : Infinity;
      if (target && d > 46 && d < 112) {
        ctx.save();
        const color = POWER_INFO[item.kind].color;
        for (let i = 1; i <= 3; i++) {
          const k = (this.time * 1.5 + i / 3 + item.id * 0.13) % 1;
          const px = item.x + dx * (0.14 + k * 0.62);
          const py = item.y + bob + dy * (0.14 + k * 0.62);
          const radius = 4.2 * (1 - k * 0.55);
          ctx.fillStyle = rgba(INK, 0.45 * (1 - k * 0.5));
          ctx.beginPath();
          ctx.arc(px, py, radius + 1.4, 0, TAU);
          ctx.fill();
          ctx.fillStyle = rgba(color, 0.85 * (1 - k * 0.45));
          ctx.beginPath();
          ctx.arc(px, py, radius, 0, TAU);
          ctx.fill();
        }
        ctx.restore();
      }
      this.drawItem(ctx, item.x, item.y + bob, item.kind, item.life, item.id);
    }

    // Mines.
    for (const m of sim.mines) {
      ctx.save();
      ctx.fillStyle = 'rgba(255,138,76,.1)';
      ctx.strokeStyle = 'rgba(255,138,76,.35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(m.x, m.y, 84, 0, TAU);
      ctx.fill();
      ctx.stroke();
      this.drawGlow(ctx, m.x, m.y, 30, '#ff8a4c', 0.5);
      ctx.fillStyle = '#2b4b7d';
      ctx.beginPath();
      ctx.arc(m.x, m.y, 12, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#ff8a4c';
      ctx.beginPath();
      ctx.arc(m.x, m.y, 9, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.55)';
      ctx.beginPath();
      ctx.arc(m.x - 3, m.y - 3, 3, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#ff8a4c';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(m.x, m.y, 15.5, -Math.PI / 2, -Math.PI / 2 + (m.timer / MINE_FUSE) * TAU);
      ctx.stroke();
      const blink = Math.floor(this.time * 10) % 2 === 0;
      ctx.fillStyle = blink ? '#f2f9ff' : '#ff8a4c';
      ctx.beginPath();
      ctx.arc(m.x, m.y, 2.6, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    // Enemy aim telegraphs sit on the floor beneath tanks and bullets.
    for (const t of sim.tanks) {
      if (t.alive && t.team === 'enemy' && t.aiming) this.drawAimTelegraph(ctx, t, sim);
    }

    // Muzzle flash while each hero's cannon is still hot.
    for (const hero of sim.players) {
      if (!hero.alive || hero.cooldown <= 0) continue;
      const maxCd = hero.rapid > 0 ? RAPID_FIRE_CD : PLAYER_FIRE_CD;
      const heat = hero.cooldown / maxCd;
      if (heat > 0.72) {
        const flash = (heat - 0.72) / 0.28;
        const fx = hero.x + DX[hero.dir as Dir] * 25;
        const fy = hero.y + DY[hero.dir as Dir] * 25;
        ctx.save();
        this.drawGlow(ctx, fx, fy, 16 + flash * 16, heroAccentOf(hero), 0.6 * flash);
        this.drawGlow(ctx, fx, fy, 7, '#ffffff', 0.95 * flash);
        ctx.restore();
      }
    }

    // Tanks: enemies first, distinct hero tanks last so they stand out.
    for (const t of sim.tanks) {
      if (t.alive && t.team === 'enemy') this.drawTank(ctx, t, false);
    }
    for (const t of sim.tanks) {
      if (t.alive && t.team === 'player') this.drawHeroTank(ctx, t, sim.playerCount > 1);
    }

    // Bullets: candy drops with a berry outline so they pop on the bright backdrop.
    ctx.save();
    for (const b of sim.bullets) {
      const speed = Math.hypot(b.vx, b.vy) || 1;
      const nx = b.vx / speed;
      const ny = b.vy / speed;
      const len = speed * 0.05 + (b.boss ? 9 : 0);
      const tailX = b.x - nx * len;
      const tailY = b.y - ny * len;
      const radius = b.boss ? 6.2 : 4.6;
      this.drawGlow(ctx, b.x, b.y, b.boss ? 22 : 16, b.color, 0.55);
      ctx.strokeStyle = rgba(INK, 0.55);
      ctx.lineWidth = (b.boss ? 7 : 5.2);
      ctx.beginPath();
      ctx.moveTo(tailX, tailY);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      const tailGrad = ctx.createLinearGradient(tailX, tailY, b.x, b.y);
      tailGrad.addColorStop(0, rgba(b.color, 0));
      tailGrad.addColorStop(1, rgba(b.color, 0.95));
      ctx.strokeStyle = tailGrad;
      ctx.lineWidth = b.boss ? 4.2 : 3;
      ctx.beginPath();
      ctx.moveTo(tailX, tailY);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(b.x, b.y, radius + 1.6, 0, TAU);
      ctx.fill();
      ctx.fillStyle = b.color;
      ctx.beginPath();
      ctx.arc(b.x, b.y, radius, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.92)';
      ctx.beginPath();
      ctx.arc(b.x - radius * 0.28, b.y - radius * 0.28, radius * 0.42, 0, TAU);
      ctx.fill();
    }
    ctx.restore();

    this.drawParticles(ctx);
    this.drawTexts(ctx);

    ctx.restore();

    // Low-health + damage vignettes (not shaken).
    if (sim.players.some((p) => p.alive && p.hp === 1)) {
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
    const colors = ['#8fd8ff', '#ffc93c', '#8ee9f2', '#c9b0ff'];
    for (let i = 0; i < 4; i++) {
      const x = 480 + Math.sin(this.time * 0.22 + i * 1.7) * 330;
      const y = 270 + Math.cos(this.time * 0.18 + i * 2.1) * 150;
      drawLollipop(ctx, x, y, 54 + i * 9, colors[i], 0.35, this.time * 0.25 * (i % 2 === 0 ? 1 : -1) + i);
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

    for (const p of this.particles) {
      const a = Math.max(0, p.life / p.maxLife);
      if (p.kind === 'spark') {
        const tail = 0.022;
        ctx.strokeStyle = rgba(p.color, a * 0.95);
        ctx.lineWidth = p.size * 0.9;
        ctx.beginPath();
        ctx.moveTo(p.x - p.vx * tail, p.y - p.vy * tail);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
        this.drawGlow(ctx, p.x, p.y, p.size * 2.8, p.color, a * 0.35);
        ctx.fillStyle = rgba(INK, a * 0.35);
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * 0.68, 0, TAU);
        ctx.fill();
        ctx.fillStyle = `rgba(255,255,255,${(a * 0.9).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * 0.45, 0, TAU);
        ctx.fill();
      } else if (p.kind === 'ring') {
        ctx.strokeStyle = rgba(p.color, a * 0.9);
        ctx.lineWidth = Math.max(0.5, p.width * (0.4 + a * 0.6));
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(1, p.size), 0, TAU);
        ctx.stroke();
      } else if (p.kind === 'star') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = rgba(p.color, a);
        ctx.strokeStyle = rgba(INK, a * 0.55);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        for (let i = 0; i < STAR_POINTS.length; i++) {
          const [px, py] = STAR_POINTS[i];
          if (i === 0) ctx.moveTo(px * p.size, py * p.size);
          else ctx.lineTo(px * p.size, py * p.size);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }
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
      ctx.font = `700 ${t.size}px Fredoka, "Arial Rounded MT Bold", "Arial Black", sans-serif`;
      ctx.lineWidth = Math.max(5, t.size * 0.28);
      ctx.strokeStyle = rgba(INK, 0.92);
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
    this.drawGlow(ctx, 0, 0, 42 * pulse, info.color, 0.42);
    ctx.save();
    ctx.rotate(this.time * 1.2 + id);
    ctx.strokeStyle = '#f7fcff';
    ctx.lineWidth = 3;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.arc(0, 0, 24 * pulse, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
    // Frosted candy medallion.
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(0, 1.5, 19 * pulse, 0, TAU);
    ctx.fill();
    const coinGrad = ctx.createRadialGradient(-5, -6, 2, 0, 0, 19);
    coinGrad.addColorStop(0, '#ffffff');
    coinGrad.addColorStop(0.55, '#f4faff');
    coinGrad.addColorStop(1, '#cfe6ff');
    ctx.fillStyle = coinGrad;
    ctx.beginPath();
    ctx.arc(0, 0, 18.5 * pulse, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = info.color;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(0, 0, 18.5 * pulse, 0, TAU);
    ctx.stroke();
    ctx.scale(pulse, pulse);
    ctx.fillStyle = info.color;
    ctx.strokeStyle = info.color;
    this.drawPowerIcon(ctx, kind);
    ctx.fillStyle = 'rgba(255,255,255,.55)';
    ctx.beginPath();
    ctx.ellipse(-6, -9, 5, 2.6, -0.5, 0, TAU);
    ctx.fill();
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
      ctx.strokeStyle = 'rgba(255,255,255,.8)';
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
    const color = t.kind === 'boss' ? '#c3b2ff' : '#ff6b6b';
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
    const pulse = 0.55 + 0.25 * Math.sin(this.time * 22);
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,.6)';
    ctx.lineWidth = t.kind === 'boss' ? 6 : 4.5;
    ctx.setLineDash([10, 9]);
    ctx.lineDashOffset = -this.time * 46;
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(startX + dx * length, startY + dy * length);
    ctx.stroke();
    ctx.strokeStyle = rgba(color, pulse);
    ctx.lineWidth = t.kind === 'boss' ? 3.2 : 2.4;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(startX + dx * length, startY + dy * length, (t.kind === 'boss' ? 6 : 4.4), 0, TAU);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(startX + dx * length, startY + dy * length, t.kind === 'boss' ? 4.2 : 3, 0, TAU);
    ctx.fill();
    this.drawGlow(ctx, startX, startY, 14 + pulse * 12, color, 0.45);
    ctx.restore();
  }

  /**
 * Hero tank art used only by Player 1 / Player 2. Deliberately different from
 * enemy tanks: wide shield hull, side armor fins, twin treads, energy cannon
 * with gold muzzle, friendly face with smile, star/bolt emblem, rotating ground
 * halo, rear thrusters, antenna beacon, and a P1/P2 or gold-star marker above.
 */
  private drawHeroTank(ctx: CanvasRenderingContext2D, t: Tank, coop: boolean): void {
    const color = heroColorOf(t);
    const accent = heroAccentOf(t);
    const slot = t.playerIndex ?? 0;
    const target = dirAngle(t.dir as Dir) + Math.PI / 2;
    const current = this.tankAngles.get(t.id) ?? target;
    const delta = Math.atan2(Math.sin(target - current), Math.cos(target - current));
    const angle = current + delta * 0.34;
    this.tankAngles.set(t.id, angle);

    const scale = 1.16;
    const r = t.radius * scale;

    ctx.save();
    ctx.translate(t.x, t.y);

    // Ground halo: pulses beneath the hero so players read as "the good guys" instantly.
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 4 + slot * 1.7);
    ctx.save();
    ctx.fillStyle = rgba(color, 0.14);
    ctx.beginPath();
    ctx.arc(0, 0, r + 9, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = rgba(accent, 0.58 + pulse * 0.25);
    ctx.lineWidth = 2.6;
    ctx.setLineDash([7, 6]);
    ctx.lineDashOffset = -this.time * 24 * (slot === 0 ? 1 : -1);
    ctx.beginPath();
    ctx.arc(0, 0, r + 11 + pulse * 2, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // Soft candy drop shadow + hero glow.
    ctx.fillStyle = 'rgba(20,48,92,.28)';
    ctx.beginPath();
    ctx.ellipse(2, 9, r * 1.18, r * 0.9, 0, 0, TAU);
    ctx.fill();
    this.drawGlow(ctx, 0, 0, r * 3.1, color, 0.3);

    ctx.save();
    if (t.invuln > 0 && t.shield <= 0 && Math.floor(this.time * 16) % 2 === 0) {
      ctx.globalAlpha = 0.62;
    }
    ctx.rotate(angle);
    const pop = this.tankPop.get(t.id) ?? 0;
    const speedNorm = Math.min(1, Math.abs(t.vel) / PLAYER_SPEED);
    const squashY = 1 + speedNorm * 0.045 - pop * 0.11;
    const squashX = 1 - speedNorm * 0.02 + pop * 0.075;
    ctx.scale(scale * squashX, scale * squashY);

    // Hero-only side armor fins (enemies never have these wing-like skirts).
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.scale(side, 1);
      ctx.beginPath();
      ctx.moveTo(18, -14);
      ctx.quadraticCurveTo(28, -12, 27, 4);
      ctx.lineTo(25, 18);
      ctx.quadraticCurveTo(21, 22, 17, 18);
      ctx.closePath();
      ctx.fillStyle = shade(color, -0.2);
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(24.5, 12.5, 2.6, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = rgba(INK, 0.8);
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();
    }

    // Wide hero treads with glowing accent lugs.
    for (const side of [-1, 1]) {
      const tx = side === -1 ? -25 : 12;
      rr(ctx, tx, -24, 13, 48, 7);
      ctx.fillStyle = '#274a7c';
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.strokeStyle = rgba(accent, 0.85);
      ctx.lineWidth = 2;
      for (let y = -18; y <= 19; y += 7.4) {
        ctx.beginPath();
        ctx.moveTo(tx + 3, y);
        ctx.lineTo(tx + 10, y);
        ctx.stroke();
      }
    }

    // Shield-shaped hero hull: wide rounded front, tapered rear.
    const hullGrad = ctx.createLinearGradient(-20, -26, 18, 26);
    hullGrad.addColorStop(0, shade(color, 0.62));
    hullGrad.addColorStop(0.45, color);
    hullGrad.addColorStop(1, shade(color, -0.24));
    ctx.beginPath();
    ctx.moveTo(0, -26);
    ctx.quadraticCurveTo(15, -26, 19, -13);
    ctx.lineTo(19, 10);
    ctx.quadraticCurveTo(19, 24, 0, 26);
    ctx.quadraticCurveTo(-19, 24, -19, 10);
    ctx.lineTo(-19, -13);
    ctx.quadraticCurveTo(-15, -26, 0, -26);
    ctx.closePath();
    ctx.fillStyle = hullGrad;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.9;
    ctx.stroke();
    // Ice-white trim stripe across the rear deck.
    ctx.strokeStyle = 'rgba(255,255,255,.75)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-13, 15);
    ctx.quadraticCurveTo(0, 21, 13, 15);
    ctx.stroke();
    // Glossy shine.
    ctx.fillStyle = 'rgba(255,255,255,.42)';
    rr(ctx, -13, -23, 26, 9, 4.5);
    ctx.fill();

    // Friendly hero face: bigger sparkly eyes, cool cheeks, tiny smile.
    for (const ex of [-7.2, 7.2]) {
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(ex, -14, 3.8, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.95)';
      ctx.beginPath();
      ctx.arc(ex - 1.2, -15.2, 1.5, 0, TAU);
      ctx.fill();
      ctx.fillStyle = rgba(accent, 0.9);
      ctx.beginPath();
      ctx.arc(ex + 1.2, -13, 0.9, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = slot === 0 ? 'rgba(120,200,255,.65)' : 'rgba(255,190,170,.62)';
    ctx.beginPath();
    ctx.arc(-13, -8.5, 2.6, 0, TAU);
    ctx.arc(13, -8.5, 2.6, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, -10.5, 3.6, 0.25 * Math.PI, 0.75 * Math.PI);
    ctx.stroke();

    // Rear-deck emblem: white star (P1) or white bolt (P2) on a navy badge.
    ctx.save();
    ctx.translate(0, 17.5);
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(0, 0, 7, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#fff6e0';
    if (slot === 0) {
      starPath(ctx, 0, 0, 5.2, 2.2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(1.2, -5.2);
      ctx.lineTo(-3.2, 0.6);
      ctx.lineTo(-0.4, 0.6);
      ctx.lineTo(-1.6, 5.4);
      ctx.lineTo(3.2, -1);
      ctx.lineTo(0.4, -1);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Big round turret with accent ring and emblem core.
    const turretGrad = ctx.createRadialGradient(-4, -4, 1, 0, 1, 15);
    turretGrad.addColorStop(0, '#ffffff');
    turretGrad.addColorStop(0.38, shade(color, 0.2));
    turretGrad.addColorStop(1, shade(color, -0.28));
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(0, 1, 15.6, 0, TAU);
    ctx.fill();
    ctx.fillStyle = turretGrad;
    ctx.beginPath();
    ctx.arc(0, 1, 13.4, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, 1, 11, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = rgba(INK, 0.9);
    if (slot === 0) {
      starPath(ctx, 0, 1, 5.6, 2.4);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(0, 1, 4.2, 0, TAU);
      ctx.fill();
    }

    // Energy cannon barrel with glowing accent core and gold muzzle ring.
    const barrelGrad = ctx.createLinearGradient(-5, 0, 5, 0);
    barrelGrad.addColorStop(0, '#d7efff');
    barrelGrad.addColorStop(0.5, '#ffffff');
    barrelGrad.addColorStop(1, '#9cc9ee');
    rr(ctx, -5, -42, 10, 44, 5);
    ctx.fillStyle = barrelGrad;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.fillStyle = accent;
    rr(ctx, -1.5, -38, 3, 26, 1.5);
    ctx.fill();
    rr(ctx, -7, -46, 14, 9, 4);
    ctx.fillStyle = '#ffd166';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.2;
    ctx.stroke();

    // Twin rear thruster lights + antenna beacon (another hero-only silhouette cue).
    for (const side of [-1, 1]) {
      ctx.fillStyle = rgba(accent, 0.95);
      ctx.beginPath();
      ctx.arc(side * 8, 24.5, 2.8, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-14, 13);
    ctx.lineTo(-19, 25);
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(-19, 26, 3.2, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.4;
    ctx.stroke();

    if (t.hitFlash > 0) {
      ctx.fillStyle = `rgba(255,255,255,${Math.min(0.7, t.hitFlash * 4).toFixed(3)})`;
      rr(ctx, -21, -28, 42, 56, 15);
      ctx.fill();
    }
    ctx.restore();

    // Soap-bubble shield.
    if (t.shield > 0) {
      ctx.save();
      this.drawGlow(ctx, 0, 0, r * 3.1, '#46d989', 0.3);
      ctx.fillStyle = 'rgba(120,235,190,.16)';
      ctx.beginPath();
      ctx.arc(0, 0, r + 12, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(0, 0, r + 12, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = '#46d989';
      ctx.lineWidth = 2.4;
      ctx.setLineDash([9, 7]);
      ctx.lineDashOffset = -this.time * 32;
      ctx.beginPath();
      ctx.arc(0, 0, r + 12, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(255,255,255,.85)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, r + 6, -2.4, -1.3);
      ctx.stroke();
      ctx.restore();
    }

    // Power auras orbiting the hero.
    if (t.triple > 0 || t.rapid > 0) {
      ctx.save();
      if (t.triple > 0) {
        for (let i = 0; i < 3; i++) {
          const a = this.time * 2.6 + (i / 3) * TAU;
          const px = Math.cos(a) * (r + 18);
          const py = Math.sin(a) * (r + 18);
          ctx.fillStyle = INK;
          ctx.beginPath();
          ctx.arc(px, py, 5, 0, TAU);
          ctx.fill();
          ctx.fillStyle = '#ffc93c';
          ctx.beginPath();
          ctx.arc(px, py, 3.6, 0, TAU);
          ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,.85)';
          ctx.beginPath();
          ctx.arc(px - 1, py - 1.2, 1.2, 0, TAU);
          ctx.fill();
        }
      }
      if (t.rapid > 0) {
        ctx.strokeStyle = '#ff8a4c';
        ctx.lineWidth = 2.6;
        ctx.setLineDash([5, 8]);
        ctx.lineDashOffset = this.time * 50;
        ctx.beginPath();
        ctx.arc(0, 0, r + 8, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();
    }
    ctx.restore();

    // Identity marker above the hero: P1/P2 pill in co-op, bouncing gold star solo.
    ctx.save();
    ctx.translate(t.x, t.y - r - 21);
    if (coop) {
      const bob = Math.sin(this.time * 3.5 + slot) * 2;
      ctx.translate(0, bob);
      const label = slot === 0 ? 'P1' : 'P2';
      const w = 27;
      ctx.fillStyle = INK;
      rr(ctx, -w / 2 - 1.6, -10.2, w + 3.2, 20, 10);
      ctx.fill();
      ctx.fillStyle = color;
      rr(ctx, -w / 2, -8.6, w, 16.8, 8.4);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 12px Fredoka, "Arial Rounded MT Bold", "Arial Black", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, 0, 0.6);
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.moveTo(-4, 10);
      ctx.lineTo(0, 14.5);
      ctx.lineTo(4, 10);
      ctx.closePath();
      ctx.fill();
    } else {
      const bob = Math.sin(this.time * 3.5) * 2;
      ctx.translate(0, bob);
      ctx.fillStyle = INK;
      starPath(ctx, 0, 0, 9.6, 4.3);
      ctx.fill();
      ctx.fillStyle = '#ffd166';
      starPath(ctx, 0, 0, 6.8, 3);
      ctx.fill();
    }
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
    // Soft candy drop shadow.
    ctx.fillStyle = 'rgba(20,48,92,.24)';
    ctx.beginPath();
    ctx.ellipse(2, 8, r * 1.14, r * 0.88, 0, 0, TAU);
    ctx.fill();
    this.drawGlow(ctx, 0, 0, r * 2.9, color, 0.24);

    if (isPlayer && t.invuln > 0 && t.shield <= 0 && Math.floor(this.time * 16) % 2 === 0) {
      ctx.globalAlpha = 0.6;
    }

    ctx.rotate(angle);
    // Soft squash & stretch: subtle stretch while rolling, punchy recoil when firing.
    const pop = this.tankPop.get(t.id) ?? 0;
    const speedNorm = Math.min(1, Math.abs(t.vel) / PLAYER_SPEED);
    const squashY = 1 + speedNorm * 0.045 - pop * 0.11;
    const squashX = 1 - speedNorm * 0.02 + pop * 0.075;
    ctx.scale(scale * squashX, scale * squashY);

    // Licorice tracks with cream treads.
    for (const side of [-1, 1]) {
      const tx = side === -1 ? -23 : 10;
      rr(ctx, tx, -22, 13, 44, 7);
      ctx.fillStyle = '#3a5a8f';
      ctx.fill();
      ctx.strokeStyle = rgba(INK, 0.75);
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(226,242,255,.65)';
      ctx.lineWidth = 2.2;
      for (let y = -15; y <= 16; y += 7.5) {
        ctx.beginPath();
        ctx.moveTo(tx + 3, y);
        ctx.lineTo(tx + 10, y);
        ctx.stroke();
      }
    }

    // Frosted gummy hull.
    const grad = ctx.createLinearGradient(-16, -22, 14, 22);
    grad.addColorStop(0, shade(color, 0.58));
    grad.addColorStop(0.42, color);
    grad.addColorStop(1, shade(color, -0.18));
    rr(ctx, -16, -19, 32, 38, 14);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = rgba(INK, 0.7);
    ctx.lineWidth = 2.2;
    ctx.stroke();
    // Glossy sugar shine on the front-left.
    ctx.fillStyle = 'rgba(255,255,255,.38)';
    rr(ctx, -11, -16, 22, 10, 5.5);
    ctx.fill();

    // Cute face: big jelly-bean eyes, glints, and rosy cheeks.
    const eyeR = isPlayer ? 3.5 : 3.1;
    for (const ex of [-6.6, 6.6]) {
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(ex, -9.2, eyeR, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.95)';
      ctx.beginPath();
      ctx.arc(ex - 1.1, -10.3, eyeR * 0.38, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(120,190,255,.5)';
    ctx.beginPath();
    ctx.arc(-11.2, -4.4, 2.5, 0, TAU);
    ctx.arc(11.2, -4.4, 2.5, 0, TAU);
    ctx.fill();
    if (!isPlayer) {
      // Playful determined brows for the candy rivals.
      ctx.strokeStyle = rgba(INK, 0.8);
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-10.5, -14.2);
      ctx.lineTo(-4.6, -12.6);
      ctx.moveTo(10.5, -14.2);
      ctx.lineTo(4.6, -12.6);
      ctx.stroke();
    }

    // Front wafer bumper.
    rr(ctx, -10, -21.5, 20, 5.5, 2.8);
    ctx.fillStyle = '#f4faff';
    ctx.fill();
    ctx.strokeStyle = rgba(INK, 0.55);
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Kind-specific candy markings.
    if (isPlayer) {
      // Sugar-sprinkle smile at the rear.
      drawSprinkle(ctx, -4.5, 13, 7, '#ffffff', 0.5, 0.9);
      drawSprinkle(ctx, 0, 14.5, 7, '#8fd8ff', 1.57, 0.9);
      drawSprinkle(ctx, 4.5, 13, 7, '#ffffff', -0.5, 0.9);
      ctx.fillStyle = 'rgba(255,255,255,.75)';
      ctx.beginPath();
      ctx.arc(0, -1.5, 1.5, 0, TAU);
      ctx.fill();
    } else if (t.kind === 'heavy') {
      ctx.fillStyle = 'rgba(255,255,255,.55)';
      rr(ctx, -13, 4, 5, 16, 2.5);
      ctx.fill();
      rr(ctx, 8, 4, 5, 16, 2.5);
      ctx.fill();
    } else if (t.kind === 'bomber') {
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(0, 12.5, 5, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#ffc93c';
      ctx.beginPath();
      ctx.arc(0, 12.5, 3, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.8)';
      ctx.beginPath();
      ctx.arc(-1, 11.5, 1.1, 0, TAU);
      ctx.fill();
    } else if (t.kind === 'boss') {
      // Frosting crown with a jelly gem.
      ctx.fillStyle = '#ffd45c';
      ctx.strokeStyle = rgba(INK, 0.75);
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-11, 19);
      ctx.lineTo(-12, 27);
      ctx.lineTo(-5, 23);
      ctx.lineTo(0, 28);
      ctx.lineTo(5, 23);
      ctx.lineTo(12, 27);
      ctx.lineTo(11, 19);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#2f8bff';
      ctx.beginPath();
      ctx.arc(0, 22.5, 2.3, 0, TAU);
      ctx.fill();
    }

    // Wafer-stick barrel with a candy tip.
    rr(ctx, -3.8, -35, 7.6, 34, 4);
    ctx.fillStyle = '#f2f9ff';
    ctx.fill();
    ctx.strokeStyle = rgba(INK, 0.65);
    ctx.lineWidth = 1.8;
    ctx.stroke();
    rr(ctx, -4.4, -35.5, 8.8, 6.5, 3.2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = rgba(INK, 0.65);
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Swirled lollipop turret.
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(0, 1, 13.2, 0, TAU);
    ctx.fill();
    const turretGrad = ctx.createRadialGradient(-3, -2, 1, 0, 1, 10.5);
    turretGrad.addColorStop(0, '#ffffff');
    turretGrad.addColorStop(0.36, color);
    turretGrad.addColorStop(1, shade(color, -0.3));
    ctx.fillStyle = turretGrad;
    ctx.beginPath();
    ctx.arc(0, 1, 11, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.7)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 1, 6.2, 0.4, 4.6);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.9)';
    ctx.beginPath();
    ctx.arc(-3.2, -2.6, 2.2, 0, TAU);
    ctx.fill();

    // Hit flash.
    if (t.hitFlash > 0) {
      ctx.globalAlpha = Math.min(1, t.hitFlash / 0.14) * 0.85;
      ctx.fillStyle = '#ffffff';
      rr(ctx, -16, -19, 32, 38, 14);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, 1, 13.2, 0, TAU);
      ctx.fill();
      rr(ctx, -3.8, -35, 7.6, 34, 4);
      ctx.fill();
    }

    ctx.restore();

    // Soap-bubble shield.
    if (t.shield > 0) {
      ctx.save();
      ctx.translate(t.x, t.y);
      this.drawGlow(ctx, 0, 0, r * 3.1, '#46d989', 0.3);
      ctx.fillStyle = 'rgba(120,235,190,.16)';
      ctx.beginPath();
      ctx.arc(0, 0, r + 11, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(0, 0, r + 11, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = '#46d989';
      ctx.lineWidth = 2.4;
      ctx.setLineDash([9, 7]);
      ctx.lineDashOffset = -this.time * 32;
      ctx.beginPath();
      ctx.arc(0, 0, r + 11, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(255,255,255,.85)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, r + 5, -2.4, -1.3);
      ctx.stroke();
      ctx.restore();
    }

    // Power auras (orbiting candy pips so buffs read in-world, not only in the HUD).
    if (isPlayer && (t.triple > 0 || t.rapid > 0)) {
      ctx.save();
      ctx.translate(t.x, t.y);
      if (t.triple > 0) {
        for (let i = 0; i < 3; i++) {
          const a = this.time * 2.6 + (i / 3) * TAU;
          const px = Math.cos(a) * (r + 17);
          const py = Math.sin(a) * (r + 17);
          ctx.fillStyle = INK;
          ctx.beginPath();
          ctx.arc(px, py, 5, 0, TAU);
          ctx.fill();
          ctx.fillStyle = '#ffc93c';
          ctx.beginPath();
          ctx.arc(px, py, 3.6, 0, TAU);
          ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,.85)';
          ctx.beginPath();
          ctx.arc(px - 1, py - 1.2, 1.2, 0, TAU);
          ctx.fill();
        }
      }
      if (t.rapid > 0) {
        ctx.strokeStyle = '#ff8a4c';
        ctx.lineWidth = 2.6;
        ctx.setLineDash([5, 8]);
        ctx.lineDashOffset = this.time * 50;
        ctx.beginPath();
        ctx.arc(0, 0, r + 7, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();
    }

    // Sugar-pip durability for multi-hit enemies (the boss uses the HUD bar).
    if (!isPlayer && t.kind !== 'boss' && t.maxHp > 1) {
      const pipCount = t.maxHp;
      const gap = 10;
      const startX = t.x - ((pipCount - 1) * gap) / 2;
      const y = t.y - r - 14;
      for (let i = 0; i < pipCount; i++) {
        ctx.fillStyle = rgba(INK, 0.75);
        ctx.beginPath();
        ctx.arc(startX + i * gap, y, 4.2, 0, TAU);
        ctx.fill();
        ctx.fillStyle = i < t.hp ? color : '#f4faff';
        ctx.beginPath();
        ctx.arc(startX + i * gap, y, 3, 0, TAU);
        ctx.fill();
      }
    }
  }

  // --------------------------------------------------------------- banners

  drawBanner(text: string, scale = 1, alpha = 1, color = '#2f8bff', subtitle = ''): void {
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
    ctx.font = '700 92px Fredoka, "Arial Rounded MT Bold", "Arial Black", sans-serif';
    ctx.lineJoin = 'round';
    ctx.shadowColor = 'rgba(20,48,92,.35)';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 8;
    ctx.lineWidth = 16;
    ctx.strokeStyle = rgba(INK, 0.95);
    ctx.strokeText(text, 0, 0);
    ctx.shadowOffsetY = 0;
    const grad = ctx.createLinearGradient(0, -48, 0, 48);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.52, color);
    grad.addColorStop(1, shade(color, -0.18));
    ctx.fillStyle = grad;
    ctx.fillText(text, 0, 0);
    if (subtitle) {
      ctx.font = '700 26px Fredoka, "Arial Rounded MT Bold", "Arial Black", sans-serif';
      ctx.lineWidth = 8;
      ctx.strokeStyle = rgba(INK, 0.95);
      ctx.strokeText(subtitle, 0, 72);
      ctx.fillStyle = '#f2f9ff';
      ctx.fillText(subtitle, 0, 72);
    }
    ctx.restore();
  }
}

