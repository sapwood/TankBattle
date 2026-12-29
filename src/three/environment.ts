import * as THREE from 'three';
import {
  CELL,
  POWER_INFO,
  TANK_COLORS,
} from '../game/constants';
import { getWorld, type WorldTheme } from '../game/levels';
import { GameSim } from '../game/simulation';
import type { PowerKind, TankKind } from '../game/types';
import { ARENA_D, ARENA_W, toWorldX, toWorldZ } from './coords';

// ------------------------------------------------------------------ textures

const glowTextures = new Map<string, THREE.CanvasTexture>();

export function makeGlowTexture(color = '#ffffff'): THREE.Texture {
  const cached = glowTextures.get(color);
  if (cached) return cached;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, 'rgba(255,255,255,0.85)');
    g.addColorStop(0.55, 'rgba(255,255,255,0.28)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  glowTextures.set(color, tex);
  return tex;
}

let beamTexture: THREE.CanvasTexture | null = null;

export function getBeamTexture(): THREE.CanvasTexture {
  if (beamTexture) return beamTexture;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (ctx) {
    const across = ctx.createLinearGradient(0, 0, 64, 0);
    across.addColorStop(0, 'rgba(255,255,255,0)');
    across.addColorStop(0.34, 'rgba(255,255,255,0.25)');
    across.addColorStop(0.5, 'rgba(255,255,255,0.95)');
    across.addColorStop(0.66, 'rgba(255,255,255,0.25)');
    across.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = across;
    ctx.fillRect(0, 0, 64, 256);
    // Dashed energy lane along the length.
    ctx.globalCompositeOperation = 'destination-in';
    for (let y = 0; y < 256; y += 32) {
      const g = ctx.createLinearGradient(0, y, 0, y + 22);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(0.2, 'rgba(0,0,0,1)');
      g.addColorStop(0.8, 'rgba(0,0,0,1)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, y, 64, 22);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  beamTexture = tex;
  return tex;
}

const floorTextures = new Map<number, THREE.CanvasTexture>();

function makeFloorTexture(worldIndex: number, world: WorldTheme): THREE.CanvasTexture {
  const cached = floorTextures.get(worldIndex);
  if (cached) return cached;
  const w = 1024;
  const h = 576;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (ctx) {
    const base = ctx.createRadialGradient(w * 0.5, h * 0.46, 40, w * 0.5, h * 0.5, w * 0.68);
    base.addColorStop(0, world.bgInner);
    base.addColorStop(0.55, '#0b1334');
    base.addColorStop(1, world.bgOuter);
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);

    // Slightly lighter deck panels per cell.
    const cw = w / 16;
    const ch = h / 9;
    for (let row = 0; row < 9; row++) {
      for (let col = 0; col < 16; col++) {
        const inset = 4;
        ctx.fillStyle = `rgba(255,255,255,${(row + col) % 2 === 0 ? 0.022 : 0.012})`;
        ctx.fillRect(col * cw + inset, row * ch + inset, cw - inset * 2, ch - inset * 2);
        ctx.fillStyle = 'rgba(255,255,255,0.05)';
        ctx.fillRect(col * cw + cw / 2 - 2, row * ch + ch / 2 - 2, 4, 4);
      }
    }

    // Neon grid.
    ctx.strokeStyle = 'rgba(255,255,255,0.07)';
    ctx.lineWidth = 1;
    for (let col = 0; col <= 16; col++) {
      ctx.beginPath();
      ctx.moveTo(col * cw + 0.5, 0);
      ctx.lineTo(col * cw + 0.5, h);
      ctx.stroke();
    }
    for (let row = 0; row <= 9; row++) {
      ctx.beginPath();
      ctx.moveTo(0, row * ch + 0.5);
      ctx.lineTo(w, row * ch + 0.5);
      ctx.stroke();
    }
    ctx.strokeStyle = hexWithAlpha(world.grid.replace('#', ''), 0.5);
    ctx.lineWidth = 2.5;
    ctx.strokeRect(10, 10, w - 20, h - 20);

    // Center ring + corner brackets.
    ctx.save();
    ctx.globalAlpha = 0.3;
    ctx.strokeStyle = world.accent;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 128, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 0.16;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 82, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    ctx.strokeStyle = world.accent;
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    const corners: Array<[number, number, number, number]> = [
      [28, 28, 1, 1],
      [w - 28, 28, -1, 1],
      [28, h - 28, 1, -1],
      [w - 28, h - 28, -1, -1],
    ];
    for (const [x, y, sx, sy] of corners) {
      ctx.beginPath();
      ctx.moveTo(x + 48 * sx, y);
      ctx.lineTo(x, y);
      ctx.lineTo(x, y + 48 * sy);
      ctx.stroke();
    }

    // Soft accent wash.
    const wash = ctx.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w * 0.5);
    wash.addColorStop(0, hexWithAlpha(world.accent.replace('#', ''), 0.1));
    wash.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, w, h);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  floorTextures.set(worldIndex, tex);
  return tex;
}

function hexWithAlpha(hex: string, alpha: number): string {
  const v = Number.parseInt(hex, 16);
  return `rgba(${(v >> 16) & 255},${(v >> 8) & 255},${v & 255},${alpha})`;
}

export function makeBackdropTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#040616');
    g.addColorStop(0.45, '#080d28');
    g.addColorStop(1, '#120a2a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    const blobs: Array<[number, number, number, string, number]> = [
      [180, 140, 260, '53,224,255', 0.16],
      [820, 130, 300, '255,79,163', 0.14],
      [520, 360, 340, '199,125,255', 0.15],
      [900, 420, 240, '53,224,255', 0.08],
    ];
    for (const [x, y, r, rgb, a] of blobs) {
      const rg = ctx.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, `rgba(${rgb},${a})`);
      rg.addColorStop(1, `rgba(${rgb},0)`);
      ctx.fillStyle = rg;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    let seed = 1337;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < 180; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const r = 0.6 + rand() * 1.5;
      ctx.fillStyle = `rgba(255,255,255,${0.15 + rand() * 0.6})`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// -------------------------------------------------------------------- lights

export interface SceneLights {
  hemi: THREE.HemisphereLight;
  sun: THREE.DirectionalLight;
  rim: THREE.DirectionalLight;
  accentLeft: THREE.PointLight;
  accentRight: THREE.PointLight;
  setWorldAccent(hex: string): void;
}

export function setupLights(scene: THREE.Scene, lowPower: boolean): SceneLights {
  const hemi = new THREE.HemisphereLight(0xb8dcff, 0x1b1038, 1.0);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff2dd, 2.15);
  sun.position.set(9, 30, 14);
  sun.target.position.set(0, 0, -0.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(lowPower ? 1024 : 1536, lowPower ? 1024 : 1536);
  sun.shadow.camera.near = 4;
  sun.shadow.camera.far = 62;
  sun.shadow.camera.left = -27;
  sun.shadow.camera.right = 27;
  sun.shadow.camera.top = 18;
  sun.shadow.camera.bottom = -18;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  scene.add(sun);
  scene.add(sun.target);

  const rim = new THREE.DirectionalLight(0xff7ad9, 0.9);
  rim.position.set(-14, 16, -22);
  rim.target.position.set(0, 0, 0);
  scene.add(rim);
  scene.add(rim.target);

  const accentLeft = new THREE.PointLight(0x35e0ff, 70, 34, 2);
  accentLeft.position.set(-21, 4.5, 11);
  scene.add(accentLeft);

  const accentRight = new THREE.PointLight(0xff4fa3, 70, 34, 2);
  accentRight.position.set(21, 4.5, 11);
  scene.add(accentRight);

  const accentLeftColor = new THREE.Color('#35e0ff');
  return {
    hemi,
    sun,
    rim,
    accentLeft,
    accentRight,
    setWorldAccent(hex: string) {
      accentLeftColor.set(hex);
      accentRight.color.set(hex).lerp(new THREE.Color('#ff4fa3'), 0.4);
    },
  };
}

// -------------------------------------------------------------------- arena

interface WorldMaterials {
  floor: THREE.MeshStandardMaterial;
  rim: THREE.MeshStandardMaterial;
  platform: THREE.MeshStandardMaterial;
  pylon: THREE.MeshStandardMaterial;
  pylonCap: THREE.MeshBasicMaterial;
  brick: THREE.MeshStandardMaterial;
  brickTop: THREE.MeshStandardMaterial;
  brickInlay: THREE.MeshStandardMaterial;
  steel: THREE.MeshStandardMaterial;
  steelTop: THREE.MeshStandardMaterial;
  brace: THREE.MeshBasicMaterial;
}

const worldMaterials = new Map<number, WorldMaterials>();

function getWorldMaterials(worldIndex: number, world: WorldTheme): WorldMaterials {
  const cached = worldMaterials.get(worldIndex);
  if (cached) return cached;
  const accent = new THREE.Color(world.accent);
  const mats: WorldMaterials = {
    floor: new THREE.MeshStandardMaterial({
      map: makeFloorTexture(worldIndex, world),
      roughness: 0.6,
      metalness: 0.24,
      emissive: accent.clone(),
      emissiveIntensity: 0.05,
    }),
    rim: new THREE.MeshStandardMaterial({
      color: accent.clone(),
      emissive: accent.clone(),
      emissiveIntensity: 0.62,
      roughness: 0.3,
      metalness: 0.2,
    }),
    platform: new THREE.MeshStandardMaterial({
      color: 0x0a1230,
      roughness: 0.36,
      metalness: 0.78,
      emissive: accent.clone(),
      emissiveIntensity: 0.06,
    }),
    pylon: new THREE.MeshStandardMaterial({
      color: 0x121c44,
      roughness: 0.32,
      metalness: 0.75,
    }),
    pylonCap: new THREE.MeshBasicMaterial({ color: accent.clone(), toneMapped: false }),
    brick: new THREE.MeshStandardMaterial({
      color: new THREE.Color(world.brick),
      emissive: new THREE.Color(world.brick),
      emissiveIntensity: 0.32,
      roughness: 0.34,
      metalness: 0.26,
    }),
    brickTop: new THREE.MeshStandardMaterial({
      color: new THREE.Color(world.brickLight),
      emissive: new THREE.Color(world.brickLight),
      emissiveIntensity: 0.16,
      roughness: 0.32,
      metalness: 0.22,
    }),
    brickInlay: new THREE.MeshStandardMaterial({
      color: new THREE.Color(world.brick),
      emissive: new THREE.Color(world.brick),
      emissiveIntensity: 0.62,
      roughness: 0.3,
      metalness: 0.22,
    }),
    steel: new THREE.MeshStandardMaterial({
      color: new THREE.Color(world.steel).multiplyScalar(0.55),
      roughness: 0.28,
      metalness: 0.86,
      emissive: new THREE.Color(world.steel),
      emissiveIntensity: 0.12,
    }),
    steelTop: new THREE.MeshStandardMaterial({
      color: new THREE.Color(world.steelLight).multiplyScalar(0.55),
      roughness: 0.22,
      metalness: 0.8,
      emissive: new THREE.Color(world.steelLight),
      emissiveIntensity: 0.3,
    }),
    brace: new THREE.MeshBasicMaterial({ color: new THREE.Color(world.steelLight), toneMapped: false }),
  };
  worldMaterials.set(worldIndex, mats);
  return mats;
}

const sharedGeometries = {
  brick: new THREE.BoxGeometry(2.5, 1.35, 2.5),
  brickTop: new THREE.BoxGeometry(1.8, 0.1, 1.8),
  brickInlay: new THREE.BoxGeometry(0.95, 0.09, 0.95),
  steel: new THREE.BoxGeometry(2.72, 2.0, 2.72),
  steelTop: new THREE.BoxGeometry(2.32, 0.08, 2.32),
  brace: new THREE.BoxGeometry(1.95, 0.09, 0.2),
  post: new THREE.CylinderGeometry(0.26, 0.34, 1.8, 8),
  postCap: new THREE.SphereGeometry(0.3, 12, 10),
};

export interface ArenaBuild {
  group: THREE.Group;
  wallObjects: Map<string, THREE.Object3D>;
  world: WorldTheme;
}

export function buildArena(sim: GameSim, lights: SceneLights): ArenaBuild {
  const world = getWorld(sim.levelIndex);
  const mats = getWorldMaterials(sim.level.world, world);
  lights.setWorldAccent(world.accent);
  const group = new THREE.Group();
  const wallObjects = new Map<string, THREE.Object3D>();

  // Floor plate.
  const floorGeo = new THREE.PlaneGeometry(ARENA_W, ARENA_D);
  floorGeo.rotateX(-Math.PI / 2);
  const floor = new THREE.Mesh(floorGeo, mats.floor);
  floor.receiveShadow = true;
  floor.position.y = 0.01;
  group.add(floor);

  // Floating platform base + neon rim.
  const margin = 0.9;
  const platform = new THREE.Mesh(
    new THREE.BoxGeometry(ARENA_W + margin * 2, 1.0, ARENA_D + margin * 2),
    mats.platform,
  );
  platform.position.y = -0.51;
  platform.receiveShadow = true;
  group.add(platform);

  const rimLong = new THREE.BoxGeometry(ARENA_W + margin * 2, 0.1, 0.16);
  const rimShort = new THREE.BoxGeometry(0.16, 0.1, ARENA_D + margin * 2);
  const rimY = 0.0;
  const rimPositions: Array<[THREE.BufferGeometry, number, number]> = [
    [rimLong, 0, ARENA_D / 2 + margin],
    [rimLong, 0, -ARENA_D / 2 - margin],
    [rimShort, ARENA_W / 2 + margin, 0],
    [rimShort, -ARENA_W / 2 - margin, 0],
  ];
  for (const [geo, x, z] of rimPositions) {
    const rim = new THREE.Mesh(geo, mats.rim);
    rim.position.set(x, rimY, z);
    group.add(rim);
  }

  // Corner pylons on the far edge frame the arena from the camera.
  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(sharedGeometries.post, mats.pylon);
    post.position.set(side * (ARENA_W / 2 + 0.35), 0.9, -ARENA_D / 2 - 0.35);
    post.castShadow = true;
    group.add(post);
    const cap = new THREE.Mesh(sharedGeometries.postCap, mats.pylonCap);
    cap.position.set(side * (ARENA_W / 2 + 0.35), 1.95, -ARENA_D / 2 - 0.35);
    group.add(cap);
    const nearPost = new THREE.Mesh(sharedGeometries.post, mats.pylon);
    nearPost.position.set(side * (ARENA_W / 2 + 0.35), 0.45, ARENA_D / 2 + 0.35);
    nearPost.scale.y = 0.5;
    group.add(nearPost);
    const nearCap = new THREE.Mesh(sharedGeometries.postCap, mats.pylonCap);
    nearCap.position.set(side * (ARENA_W / 2 + 0.35), 1.0, ARENA_D / 2 + 0.35);
    nearCap.scale.setScalar(0.7);
    group.add(nearCap);
  }

  // Walls: glowing crates and armored steel blocks.
  for (const w of sim.walls) {
    const holder = new THREE.Group();
    const cx = toWorldX(w.x + CELL / 2);
    const cz = toWorldZ(w.y + CELL / 2);
    holder.position.set(cx, 0, cz);
    if (w.steel) {
      const base = new THREE.Mesh(sharedGeometries.steel, mats.steel);
      base.position.y = 1.0;
      base.castShadow = true;
      base.receiveShadow = true;
      holder.add(base);
      const top = new THREE.Mesh(sharedGeometries.steelTop, mats.steelTop);
      top.position.y = 2.04;
      holder.add(top);
      for (const rot of [Math.PI / 4, -Math.PI / 4]) {
        const brace = new THREE.Mesh(sharedGeometries.brace, mats.brace);
        brace.position.y = 2.1;
        brace.rotation.y = rot;
        holder.add(brace);
      }
    } else {
      const base = new THREE.Mesh(sharedGeometries.brick, mats.brick);
      base.position.y = 0.7;
      base.castShadow = true;
      base.receiveShadow = true;
      holder.add(base);
      const top = new THREE.Mesh(sharedGeometries.brickTop, mats.brickTop);
      top.position.y = 1.43;
      holder.add(top);
      const inlay = new THREE.Mesh(sharedGeometries.brickInlay, mats.brickInlay);
      inlay.position.y = 1.5;
      holder.add(inlay);
    }
    group.add(holder);
    wallObjects.set(`${w.x},${w.y}`, holder);
  }

  return { group, wallObjects, world };
}

// -------------------------------------------------------------------- tanks

const tankGeometries = {
  track: new THREE.BoxGeometry(0.42, 0.52, 2.55),
  trackStripe: new THREE.BoxGeometry(0.14, 0.1, 2.0),
  hull: new THREE.BoxGeometry(1.72, 0.66, 2.3),
  deck: new THREE.BoxGeometry(1.3, 0.14, 1.55),
  turret: new THREE.CylinderGeometry(0.56, 0.66, 0.4, 18),
  barrel: new THREE.CylinderGeometry(0.12, 0.145, 1.55, 12).rotateX(Math.PI / 2),
  muzzle: new THREE.CylinderGeometry(0.175, 0.175, 0.2, 12).rotateX(Math.PI / 2),
  headlight: new THREE.BoxGeometry(0.28, 0.16, 0.1),
  bumper: new THREE.BoxGeometry(1.16, 0.16, 0.12),
  rearBar: new THREE.BoxGeometry(0.96, 0.12, 0.08),
  pip: new THREE.SphereGeometry(0.115, 8, 8),
  shield: new THREE.SphereGeometry(1.78, 24, 16),
  shieldRing: new THREE.TorusGeometry(1.78, 0.035, 6, 44),
  crown: new THREE.ConeGeometry(0.16, 0.52, 4),
  bossRing: new THREE.TorusGeometry(0.98, 0.06, 8, 32).rotateX(Math.PI / 2),
  armor: new THREE.BoxGeometry(0.22, 0.5, 1.95),
  armorStripe: new THREE.BoxGeometry(0.26, 0.1, 1.2),
  pod: new THREE.SphereGeometry(0.36, 12, 10),
  antenna: new THREE.CylinderGeometry(0.035, 0.035, 0.85, 6),
  antennaTip: new THREE.SphereGeometry(0.09, 8, 8),
};

const darkMetal = new THREE.MeshStandardMaterial({ color: 0x0b1230, metalness: 0.7, roughness: 0.48 });
const brightWhite = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
const goldGlow = new THREE.MeshStandardMaterial({
  color: 0xffe6a8,
  emissive: 0xffd23f,
  emissiveIntensity: 1.4,
  metalness: 0.5,
  roughness: 0.25,
});

export interface TankVisual {
  group: THREE.Group;
  body: THREE.Group;
  shield: THREE.Group;
  pips: THREE.Mesh[];
  hullMat: THREE.MeshStandardMaterial;
  trimMat: THREE.MeshStandardMaterial;
  baseColor: THREE.Color;
  baseEmissive: THREE.Color;
  baseTrimEmissive: THREE.Color;
  angle: number;
  recoil: number;
  kind: TankKind;
  invulnMat: THREE.MeshStandardMaterial;
}

const TANK_SCALE: Record<TankKind, number> = {
  player: 0.98,
  scout: 0.92,
  heavy: 1.12,
  bomber: 0.98,
  boss: 1.45,
};

function addPart(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  if (mat instanceof THREE.MeshStandardMaterial) mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}

export function createTankVisual(kind: TankKind, maxHp: number): TankVisual {
  const baseColor = new THREE.Color(TANK_COLORS[kind]);
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);

  const hullMat = new THREE.MeshStandardMaterial({
    color: baseColor.clone().multiplyScalar(0.92),
    emissive: baseColor.clone(),
    emissiveIntensity: 0.13,
    metalness: 0.38,
    roughness: 0.4,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0xdff8ff,
    emissive: baseColor.clone(),
    emissiveIntensity: 0.68,
    metalness: 0.35,
    roughness: 0.24,
  });

  // Tracks with glowing strips.
  for (const side of [-1, 1]) {
    addPart(body, tankGeometries.track, darkMetal, side * 1.0, 0.44, 0);
    const stripe = addPart(body, tankGeometries.trackStripe, trimMat, side * 1.0, 0.73, 0);
    stripe.castShadow = false;
  }

  // Hull + deck + trim.
  addPart(body, tankGeometries.hull, hullMat, 0, 0.72, 0);
  addPart(body, tankGeometries.deck, hullMat, 0, 1.1, 0.08);
  addPart(body, tankGeometries.bumper, trimMat, 0, 0.76, -1.18).castShadow = false;
  addPart(body, tankGeometries.rearBar, trimMat, 0, 0.95, 1.19).castShadow = false;

  // Turret, barrel, muzzle.
  const turret = addPart(body, tankGeometries.turret, hullMat, 0, 1.36, 0.06);
  turret.castShadow = true;
  addPart(body, tankGeometries.barrel, trimMat, 0, 1.32, -1.02);
  addPart(body, tankGeometries.muzzle, brightWhite, 0, 1.32, -1.86).castShadow = false;

  // Headlights.
  for (const side of [-1, 1]) {
    addPart(body, tankGeometries.headlight, brightWhite, side * 0.53, 0.8, -1.17).castShadow = false;
  }

  if (kind === 'boss') {
    for (const [x, y] of [
      [-0.36, 1.86],
      [0, 2.04],
      [0.36, 1.86],
    ] as const) {
      const spike = addPart(body, tankGeometries.crown, goldGlow, x, y, 0.32);
      spike.rotation.y = Math.PI / 4;
    }
    addPart(body, tankGeometries.bossRing, trimMat, 0, 0.98, 0).castShadow = false;
  } else if (kind === 'heavy') {
    for (const side of [-1, 1]) {
      addPart(body, tankGeometries.armor, darkMetal, side * 1.18, 0.72, 0.05);
      addPart(body, tankGeometries.armorStripe, trimMat, side * 1.18, 0.99, 0.05).castShadow = false;
    }
  } else if (kind === 'bomber') {
    const pod = addPart(body, tankGeometries.pod, trimMat, 0, 1.08, 1.22);
    pod.castShadow = true;
  } else if (kind === 'player') {
    addPart(body, tankGeometries.antenna, darkMetal, 0.62, 1.62, 0.62);
    addPart(body, tankGeometries.antennaTip, trimMat, 0.62, 2.06, 0.62).castShadow = false;
  }

  group.scale.setScalar(TANK_SCALE[kind]);

  // Shield bubble.
  const shield = new THREE.Group();
  const shieldSphereMat = new THREE.MeshBasicMaterial({
    color: 0x6cff8f,
    transparent: true,
    opacity: 0.14,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const shieldRingMat = new THREE.MeshBasicMaterial({
    color: 0xb9ffcb,
    transparent: true,
    opacity: 0.75,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const sphere = new THREE.Mesh(tankGeometries.shield, shieldSphereMat);
  sphere.position.y = 0.9;
  shield.add(sphere);
  const ring = new THREE.Mesh(tankGeometries.shieldRing, shieldRingMat);
  ring.position.y = 0.9;
  ring.rotation.x = Math.PI / 2;
  shield.add(ring);
  shield.visible = false;
  group.add(shield);

  // Durability pips for multi-hit enemies.
  const pips: THREE.Mesh[] = [];
  if (kind !== 'player' && kind !== 'boss' && maxHp > 1) {
    const pipMat = new THREE.MeshBasicMaterial({ color: baseColor.clone(), toneMapped: false });
    for (let i = 0; i < maxHp; i++) {
      const pip = new THREE.Mesh(tankGeometries.pip, pipMat);
      pip.position.set((i - (maxHp - 1) / 2) * 0.36, 2.12, 0.05);
      pip.visible = false;
      group.add(pip);
      pips.push(pip);
    }
  }

  return {
    group,
    body,
    shield,
    pips,
    hullMat,
    trimMat,
    baseColor,
    baseEmissive: baseColor.clone(),
    baseTrimEmissive: baseColor.clone(),
    angle: 0,
    recoil: 0,
    kind,
    invulnMat: hullMat,
  };
}

// -------------------------------------------------------------------- items

const itemGeometries = {
  octa: new THREE.OctahedronGeometry(0.46, 0),
  orb: new THREE.IcosahedronGeometry(0.44, 0),
  gem: new THREE.SphereGeometry(0.22, 12, 10),
  torus: new THREE.TorusGeometry(0.36, 0.12, 8, 22),
  bomb: new THREE.DodecahedronGeometry(0.44, 0),
  cone: new THREE.ConeGeometry(0.3, 0.5, 12),
  pedestal: new THREE.RingGeometry(0.62, 0.8, 32).rotateX(-Math.PI / 2),
};

export interface ItemVisual {
  group: THREE.Group;
  float: THREE.Group;
  glow: THREE.Sprite;
  ringMat: THREE.MeshBasicMaterial;
  coreMats: THREE.MeshBasicMaterial[];
}

export function createItemVisual(kind: PowerKind): ItemVisual {
  const info = POWER_INFO[kind];
  const color = new THREE.Color(info.color);
  const group = new THREE.Group();
  const float = new THREE.Group();
  float.position.y = 0.85;
  group.add(float);

  const coreMats: THREE.MeshBasicMaterial[] = [];
  const mkMat = (c: THREE.Color, opacity = 1): THREE.MeshBasicMaterial => {
    const m = new THREE.MeshBasicMaterial({ color: c, transparent: opacity < 1, opacity, toneMapped: false });
    coreMats.push(m);
    return m;
  };
  const bright = color.clone().lerp(new THREE.Color(0xffffff), 0.35);

  if (kind === 'triple') {
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const m = new THREE.Mesh(itemGeometries.octa, mkMat(bright));
      m.scale.setScalar(0.5);
      m.position.set(Math.cos(a) * 0.34, 0, Math.sin(a) * 0.34);
      float.add(m);
    }
  } else if (kind === 'rapid') {
    const m = new THREE.Mesh(itemGeometries.octa, mkMat(bright));
    m.scale.set(0.85, 1.35, 0.85);
    float.add(m);
  } else if (kind === 'shield') {
    float.add(new THREE.Mesh(itemGeometries.torus, mkMat(bright)));
    const inner = new THREE.Mesh(itemGeometries.gem, mkMat(color.clone().lerp(new THREE.Color(0xffffff), 0.6)));
    inner.scale.setScalar(0.9);
    float.add(inner);
  } else if (kind === 'bomb') {
    const m = new THREE.Mesh(itemGeometries.bomb, mkMat(color.clone().lerp(new THREE.Color(0xffffff), 0.15)));
    float.add(m);
  } else {
    // Heart: two lobes + a downward cone.
    for (const side of [-1, 1]) {
      const lobe = new THREE.Mesh(itemGeometries.gem, mkMat(bright));
      lobe.position.set(side * 0.2, 0.14, 0);
      float.add(lobe);
    }
    const tip = new THREE.Mesh(itemGeometries.cone, mkMat(bright));
    tip.rotation.x = Math.PI;
    tip.position.y = -0.2;
    tip.scale.set(1.1, 1.15, 1.1);
    float.add(tip);
  }

  const glowMat = new THREE.SpriteMaterial({
    map: makeGlowTexture(),
    color: color.clone(),
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const glow = new THREE.Sprite(glowMat);
  glow.scale.setScalar(2.7);
  glow.position.y = 0.85;
  group.add(glow);

  const ringMat = new THREE.MeshBasicMaterial({
    color: color.clone(),
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const ring = new THREE.Mesh(itemGeometries.pedestal, ringMat);
  ring.position.y = 0.08;
  group.add(ring);

  return { group, float, glow, ringMat, coreMats };
}

// -------------------------------------------------------------------- mines

const mineGeo = {
  base: new THREE.CylinderGeometry(0.62, 0.74, 0.2, 20),
  ring: new THREE.TorusGeometry(0.78, 0.075, 8, 30).rotateX(Math.PI / 2),
  core: new THREE.SphereGeometry(0.17, 10, 8),
  halo: new THREE.RingGeometry(3.1, 3.3, 40).rotateX(-Math.PI / 2),
};
const mineBaseMat = new THREE.MeshStandardMaterial({
  color: 0x1b1230,
  roughness: 0.4,
  metalness: 0.65,
  emissive: 0x3a1b12,
  emissiveIntensity: 0.4,
});

export interface MineVisual {
  group: THREE.Group;
  ring: THREE.Mesh;
  core: THREE.Mesh;
  halo: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  coreMat: THREE.MeshBasicMaterial;
  haloMat: THREE.MeshBasicMaterial;
}

export function createMineVisual(): MineVisual {
  const group = new THREE.Group();
  const base = new THREE.Mesh(mineGeo.base, mineBaseMat);
  base.position.y = 0.12;
  base.castShadow = true;
  group.add(base);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xff8a3d, toneMapped: false });
  const ring = new THREE.Mesh(mineGeo.ring, ringMat);
  ring.position.y = 0.26;
  group.add(ring);
  const coreMat = new THREE.MeshBasicMaterial({ color: 0xffd23f, toneMapped: false });
  const core = new THREE.Mesh(mineGeo.core, coreMat);
  core.position.y = 0.3;
  group.add(core);
  const haloMat = new THREE.MeshBasicMaterial({
    color: 0xff8a3d,
    transparent: true,
    opacity: 0.35,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const halo = new THREE.Mesh(mineGeo.halo, haloMat);
  halo.position.y = 0.05;
  group.add(halo);
  return { group, ring, core, halo, ringMat, coreMat, haloMat };
}

// --------------------------------------------------------------- telegraphs

const teleGeo = {
  beam: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, -0.5),
  ring: new THREE.RingGeometry(0.3, 0.46, 26).rotateX(-Math.PI / 2),
  charge: new THREE.SphereGeometry(0.2, 10, 8),
};

export interface TelegraphVisual {
  group: THREE.Group;
  beam: THREE.Mesh;
  ring: THREE.Mesh;
  charge: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
}

export function createTelegraphVisual(): TelegraphVisual {
  const group = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({
    map: getBeamTexture(),
    color: 0xff6b9d,
    transparent: true,
    opacity: 0.7,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const beam = new THREE.Mesh(teleGeo.beam, mat);
  beam.position.y = 0.06;
  group.add(beam);
  const ringMat = mat.clone();
  ringMat.map = null;
  const ring = new THREE.Mesh(teleGeo.ring, ringMat);
  ring.position.y = 0.08;
  group.add(ring);
  const chargeMat = mat.clone();
  chargeMat.map = null;
  const charge = new THREE.Mesh(teleGeo.charge, chargeMat);
  charge.position.y = 0.95;
  group.add(charge);
  return { group, beam, ring, charge, mat };
}
