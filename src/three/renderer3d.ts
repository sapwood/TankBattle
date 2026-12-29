import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { CELL, MINE_FUSE, POWER_INFO, TANK_COLORS } from '../game/constants';
import { getWorld } from '../game/levels';
import { GameSim } from '../game/simulation';
import type { Dir, SimEvent } from '../game/types';
import { DIR_ROT, clearLaneLength, lerpAngle, toWorldX, toWorldZ, WORLD_SCALE } from './coords';
import {
  buildArena,
  createItemVisual,
  createMineVisual,
  createTankVisual,
  createTelegraphVisual,
  getBeamTexture,
  makeBackdropTexture,
  makeGlowTexture,
  setupLights,
  type ArenaBuild,
  type ItemVisual,
  type MineVisual,
  type SceneLights,
  type TankVisual,
  type TelegraphVisual,
} from './environment';
import { FlashLights, ParticleField, ShockRings, type BurstOptions } from './fx';

const BULLET_GEO = new THREE.CylinderGeometry(0.16, 0.16, 1.35, 10).rotateX(Math.PI / 2);
const WHITE = new THREE.Color('#ffffff');
const BULLET_COLOR = new THREE.Color();

const CAMERA_BASE = new THREE.Vector3(0, 47.5, 15.5);
const CAMERA_TARGET = new THREE.Vector3(0, 0, -1);
const PROJECT_VEC = new THREE.Vector3();

interface BulletView {
  group: THREE.Group;
  coreMat: THREE.MeshBasicMaterial;
  spriteMat: THREE.SpriteMaterial;
}

interface FloatText {
  el: HTMLSpanElement;
  world: THREE.Vector3;
  life: number;
  maxLife: number;
}

export interface Renderer3DDiagnostics {
  renderer: 'three';
  calls: number;
  triangles: number;
  geometries: number;
  textures: number;
  dpr: number;
  contextLost: boolean;
  lowPower: boolean;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export class Renderer3D {
  private readonly canvas: HTMLCanvasElement;
  private readonly stage: HTMLElement;
  private readonly webgl: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly lights: SceneLights;
  private readonly resizeObserver: ResizeObserver;
  private readonly composer: EffectComposer | null = null;

  private readonly particles: ParticleField;
  private readonly rings: ShockRings;
  private readonly flashes: FlashLights;

  private readonly fxLayer: HTMLDivElement;
  private readonly flashEl: HTMLDivElement;
  private readonly hurtEl: HTMLDivElement;
  private readonly bannerEl: HTMLDivElement;
  private readonly overlayEl: HTMLDivElement;
  private readonly texts: FloatText[] = [];

  private readonly attractSim = new GameSim(0);
  private readonly tankViews = new Map<number, TankVisual>();
  private readonly teleViews = new Map<number, TelegraphVisual>();
  private readonly itemViews = new Map<number, ItemVisual>();
  private readonly mineViews = new Map<number, MineVisual>();
  private readonly bulletPool: BulletView[] = [];

  private arena: ArenaBuild | null = null;
  private builtSim: GameSim | null = null;
  private width = 960;
  private height = 540;
  private time = 0;
  private pendingDt = 0;
  private shake = 0;
  private flash = 0;
  private hurt = 0;
  private reducedMotion = false;
  private screenShake = true;
  private contextLost = false;
  private readonly maxDpr: number;
  private readonly lowPower: boolean;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.stage = canvas.parentElement ?? canvas;

    const coarse = window.matchMedia('(pointer: coarse)').matches;
    const fewCores = (navigator.hardwareConcurrency ?? 8) <= 2;
    this.lowPower = coarse || fewCores;
    this.maxDpr = this.lowPower ? 1.5 : 2;

    this.webgl = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.webgl.outputColorSpace = THREE.SRGBColorSpace;
    this.webgl.toneMapping = THREE.ACESFilmicToneMapping;
    this.webgl.toneMappingExposure = 1.02;
    this.webgl.shadowMap.enabled = true;
    this.webgl.shadowMap.type = this.lowPower ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    this.webgl.info.autoReset = false;

    this.scene = new THREE.Scene();
    this.scene.background = makeBackdropTexture();
    this.scene.fog = new THREE.Fog(0x05071a, 50, 96);
    this.camera = new THREE.PerspectiveCamera(36.5, 16 / 9, 0.1, 180);

    if (!this.lowPower) {
      const composer = new EffectComposer(this.webgl);
      composer.addPass(new RenderPass(this.scene, this.camera));
      composer.addPass(new UnrealBloomPass(new THREE.Vector2(960, 540), 0.32, 0.45, 0.86));
      composer.addPass(new OutputPass());
      this.composer = composer;
    }

    this.lights = setupLights(this.scene, this.lowPower);
    this.particles = new ParticleField(this.scene);
    this.rings = new ShockRings(this.scene);
    this.flashes = new FlashLights(this.scene);
    this.buildBackdropDecor();

    // DOM overlays living above the WebGL canvas.
    this.fxLayer = document.createElement('div');
    this.fxLayer.className = 'fx-layer';
    this.fxLayer.setAttribute('aria-hidden', 'true');
    this.flashEl = document.createElement('div');
    this.flashEl.className = 'fx-flash';
    this.hurtEl = document.createElement('div');
    this.hurtEl.className = 'fx-hurt';
    this.fxLayer.append(this.flashEl, this.hurtEl);
    this.stage.appendChild(this.fxLayer);

    this.bannerEl = document.createElement('div');
    this.bannerEl.className = 'three-banner';
    this.bannerEl.setAttribute('aria-hidden', 'true');
    this.bannerEl.style.display = 'none';
    this.stage.appendChild(this.bannerEl);

    this.overlayEl = document.createElement('div');
    this.overlayEl.className = 'webgl-overlay';
    this.overlayEl.hidden = true;
    this.stage.appendChild(this.overlayEl);

    this.canvas.addEventListener('webglcontextlost', this.onContextLost, false);
    this.canvas.addEventListener('webglcontextrestored', this.onContextRestored, false);

    this.resize();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.stage);
  }

  // ------------------------------------------------------------- lifecycle

  destroy(): void {
    this.resizeObserver.disconnect();
    this.canvas.removeEventListener('webglcontextlost', this.onContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this.onContextRestored);
    this.fxLayer.remove();
    this.bannerEl.remove();
    this.overlayEl.remove();
    this.webgl.dispose();
  }

  setPreferences(reducedMotion: boolean, screenShake: boolean): void {
    this.reducedMotion = reducedMotion;
    this.screenShake = screenShake;
  }

  reset(): void {
    this.builtSim = null;
    this.pendingDt = 0;
    this.shake = 0;
    this.flash = 0;
    this.hurt = 0;
    this.particles.clear();
    this.rings.clear();
    this.flashes.clear();
    this.clearTexts();
    this.bannerEl.style.display = 'none';
    this.flashEl.style.opacity = '0';
    this.hurtEl.style.opacity = '0';
  }

  getDiagnostics(): Renderer3DDiagnostics {
    const info = this.webgl.info;
    return {
      renderer: 'three',
      calls: info.render.calls,
      triangles: info.render.triangles,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      dpr: this.webgl.getPixelRatio(),
      contextLost: this.contextLost,
      lowPower: this.lowPower,
    };
  }

  private readonly onContextLost = (event: Event): void => {
    event.preventDefault();
    this.contextLost = true;
    this.overlayEl.textContent = 'Graphics paused — restoring the 3D arena…';
    this.overlayEl.hidden = false;
  };

  private readonly onContextRestored = (): void => {
    this.contextLost = false;
    this.overlayEl.hidden = true;
    this.builtSim = null;
  };

  private resize(): void {
    const rect = this.stage.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width || 960));
    const height = Math.max(1, Math.round(rect.height || 540));
    this.width = width;
    this.height = height;
    const dpr = Math.min(this.maxDpr, window.devicePixelRatio || 1);
    this.webgl.setPixelRatio(dpr);
    this.webgl.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.particles.setPixelRatio(dpr);
    if (this.composer) {
      this.composer.setPixelRatio(dpr);
      this.composer.setSize(width, height);
    }
  }

  // -------------------------------------------------------------- backdrop

  private buildBackdropDecor(): void {
    // Starfield in the distant sky.
    const starCount = this.lowPower ? 160 : 320;
    const positions = new Float32Array(starCount * 3);
    const colors = new Float32Array(starCount * 3);
    const tint = new THREE.Color();
    let seed = 4242;
    const rand = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < starCount; i++) {
      positions[i * 3] = (rand() - 0.5) * 96;
      positions[i * 3 + 1] = 1 + rand() * 34;
      positions[i * 3 + 2] = -22 - rand() * 36;
      const pick = rand();
      if (pick < 0.55) tint.set('#ffffff');
      else if (pick < 0.8) tint.set('#8fe8ff');
      else if (pick < 0.93) tint.set('#ff9ed8');
      else tint.set('#d9b3ff');
      colors[i * 3] = tint.r;
      colors[i * 3 + 1] = tint.g;
      colors[i * 3 + 2] = tint.b;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const starMat = new THREE.PointsMaterial({
      size: 0.55,
      sizeAttenuation: true,
      map: makeGlowTexture(),
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    const stars = new THREE.Points(starGeo, starMat);
    stars.frustumCulled = false;
    this.scene.add(stars);

    // Distant energy portal halo.
    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(9.5, 0.11, 8, 72),
      new THREE.MeshBasicMaterial({
        color: 0xff6bd6,
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    halo.position.set(0, 10.5, -40);
    this.scene.add(halo);
    const innerHalo = new THREE.Mesh(
      new THREE.TorusGeometry(6.4, 0.06, 8, 64),
      new THREE.MeshBasicMaterial({
        color: 0x7ee8ff,
        transparent: true,
        opacity: 0.35,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    innerHalo.position.set(0, 10.5, -39.5);
    this.scene.add(innerHalo);
    const glowMat = new THREE.SpriteMaterial({
      map: makeGlowTexture(),
      color: 0xc77dff,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const glow = new THREE.Sprite(glowMat);
    glow.position.set(0, 10.5, -41);
    glow.scale.set(42, 42, 1);
    this.scene.add(glow);
  }

  // ------------------------------------------------------------- scene build

  private removeSceneContent(): void {
    if (this.arena) {
      this.scene.remove(this.arena.group);
      this.arena = null;
    }
    for (const view of this.tankViews.values()) this.scene.remove(view.group);
    this.tankViews.clear();
    for (const view of this.teleViews.values()) this.scene.remove(view.group);
    this.teleViews.clear();
    for (const view of this.itemViews.values()) this.scene.remove(view.group);
    this.itemViews.clear();
    for (const view of this.mineViews.values()) this.scene.remove(view.group);
    this.mineViews.clear();
    for (const view of this.bulletPool) view.group.visible = false;
  }

  private buildScene(active: GameSim): void {
    this.removeSceneContent();
    this.clearTexts();
    this.builtSim = active;
    this.arena = buildArena(active, this.lights);
    this.scene.add(this.arena.group);
    for (const tank of active.tanks) {
      const view = createTankVisual(tank.kind, tank.maxHp);
      const angle = DIR_ROT[tank.dir];
      view.angle = angle;
      view.group.rotation.y = angle;
      view.group.position.set(toWorldX(tank.x), 0, toWorldZ(tank.y));
      view.group.visible = tank.alive;
      this.scene.add(view.group);
      this.tankViews.set(tank.id, view);
    }
  }

  // ----------------------------------------------------------------- update

  update(rawDt: number): void {
    const dt = Math.max(0, Math.min(rawDt, 0.05));
    this.time += dt;
    this.pendingDt += dt;
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 1.7);
    if (this.flash > 0) this.flash = Math.max(0, this.flash - dt * 2.3);
    if (this.hurt > 0) this.hurt = Math.max(0, this.hurt - dt * 1.8);
    this.particles.update(dt);
    this.rings.update(dt);
    this.flashes.update(dt);

    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i];
      t.life -= dt;
      if (t.life <= 0) {
        t.el.remove();
        this.texts.splice(i, 1);
      }
    }
  }

  // ------------------------------------------------------------------- sync

  private syncTanks(sim: GameSim, step: number): void {
    for (const t of sim.tanks) {
      const view = this.tankViews.get(t.id);
      if (!view) continue;
      view.group.visible = t.alive;
      if (!t.alive) continue;

      view.group.position.set(toWorldX(t.x), 0, toWorldZ(t.y));
      const target = DIR_ROT[t.dir as Dir];
      if (step > 0) view.angle = lerpAngle(view.angle, target, 1 - Math.exp(-14 * step));
      view.group.rotation.y = view.angle;

      view.recoil = Math.max(0, view.recoil - step * 6.5);
      view.body.position.z = view.recoil * 0.2;

      const flashing = t.hitFlash > 0;
      const invulnPulse = t.team === 'player' && t.invuln > 0 && t.shield <= 0;
      const hull = view.hullMat;
      const trim = view.trimMat;

      if (flashing) {
        hull.emissive.copy(WHITE);
        hull.emissiveIntensity = 1.5;
        trim.emissive.copy(WHITE);
        trim.emissiveIntensity = 1.5;
      } else if (t.kind === 'boss' && t.enraged) {
        hull.emissive.setRGB(1, 0.3, 0.16);
        hull.emissiveIntensity = 0.34 + 0.16 * Math.sin(this.time * 12);
        trim.emissive.setRGB(1, 0.42, 0.24);
        trim.emissiveIntensity = 1.15 + 0.3 * Math.sin(this.time * 14);
      } else {
        hull.emissive.copy(view.baseEmissive);
        hull.emissiveIntensity = invulnPulse ? 0.22 + 0.2 * Math.sin(this.time * 24) : 0.13;
        trim.emissive.copy(view.baseTrimEmissive);
        trim.emissiveIntensity = invulnPulse
          ? 0.55 + 0.35 * Math.sin(this.time * 24)
          : t.kind === 'boss'
            ? 0.9
            : 0.68;
      }

      view.shield.visible = t.shield > 0;
      if (view.shield.visible) {
        const pulse = 1 + 0.035 * Math.sin(this.time * 6);
        view.shield.scale.setScalar(pulse);
        view.shield.rotation.y = this.time * 0.8;
      }
      for (let i = 0; i < view.pips.length; i++) view.pips[i].visible = i < t.hp;
    }
  }

  private syncBullets(sim: GameSim): void {
    const bullets = sim.bullets;
    for (let i = 0; i < bullets.length; i++) {
      const b = bullets[i];
      let view = this.bulletPool[i];
      if (!view) {
        view = this.createBulletView();
        this.bulletPool.push(view);
      }
      view.group.visible = true;
      view.group.position.set(toWorldX(b.x), b.boss ? 1.05 : 0.9, toWorldZ(b.y));
      const inv = 1 / (Math.hypot(b.vx, b.vy) || 1);
      view.group.rotation.y = Math.atan2(b.vx * inv, b.vy * inv);
      const scale = b.boss ? 1.55 : 1;
      view.group.scale.set(scale, scale, scale);
      BULLET_COLOR.set(b.color);
      view.coreMat.color.copy(BULLET_COLOR).lerp(WHITE, 0.55);
      view.spriteMat.color.copy(BULLET_COLOR);
    }
    for (let i = bullets.length; i < this.bulletPool.length; i++) {
      this.bulletPool[i].group.visible = false;
    }
  }

  private createBulletView(): BulletView {
    const group = new THREE.Group();
    const coreMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    const core = new THREE.Mesh(BULLET_GEO, coreMat);
    group.add(core);
    const spriteMat = new THREE.SpriteMaterial({
      map: makeGlowTexture(),
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    const sprite = new THREE.Sprite(spriteMat);
    sprite.scale.set(2.3, 2.3, 1);
    group.add(sprite);
    group.visible = false;
    this.scene.add(group);
    return { group, coreMat, spriteMat };
  }

  private syncItems(sim: GameSim): void {
    const seen = new Set<number>();
    for (const item of sim.items) {
      seen.add(item.id);
      let view = this.itemViews.get(item.id);
      if (!view) {
        view = createItemVisual(item.kind);
        this.scene.add(view.group);
        this.itemViews.set(item.id, view);
      }
      view.group.position.set(toWorldX(item.x), 0, toWorldZ(item.y));
      view.group.visible = item.life > 2 || Math.floor(this.time * 10) % 2 === 0;
      view.float.rotation.y = this.time * 1.9 + item.id;
      view.float.position.y = 0.88 + Math.sin(this.time * 3 + item.id) * 0.12;
      const mat0 = view.glow.material as THREE.SpriteMaterial;
      mat0.opacity = 0.45 + 0.18 * Math.sin(this.time * 4 + item.id);
      const s = 1 + 0.06 * Math.sin(this.time * 3.5 + item.id);
      view.glow.scale.set(2.7 * s, 2.7 * s, 1);
    }
    for (const [id, view] of this.itemViews) {
      if (!seen.has(id)) {
        this.scene.remove(view.group);
        this.itemViews.delete(id);
      }
    }
  }

  private syncMines(sim: GameSim): void {
    const seen = new Set<number>();
    for (const m of sim.mines) {
      seen.add(m.id);
      let view = this.mineViews.get(m.id);
      if (!view) {
        view = createMineVisual();
        this.scene.add(view.group);
        this.mineViews.set(m.id, view);
      }
      view.group.position.set(toWorldX(m.x), 0, toWorldZ(m.y));
      const remaining = clamp(m.timer / MINE_FUSE, 0, 1);
      const speed = 9 + (1 - remaining) * 16;
      const blink = Math.floor(this.time * speed) % 2 === 0;
      view.ringMat.color.set(blink ? '#ffd23f' : '#ff8a3d');
      view.coreMat.color.set(blink ? '#fff3b8' : '#ff8a3d');
      const pulse = 1 + 0.09 * Math.sin(this.time * speed);
      view.ring.scale.setScalar(pulse);
      view.halo.rotation.y = this.time * 0.7;
      view.haloMat.opacity = 0.22 + 0.14 * Math.sin(this.time * 5);
    }
    for (const [id, view] of this.mineViews) {
      if (!seen.has(id)) {
        this.scene.remove(view.group);
        this.mineViews.delete(id);
      }
    }
  }

  private syncTelegraphs(sim: GameSim): void {
    const seen = new Set<number>();
    const texture = getBeamTexture();
    texture.offset.y = -this.time * 1.4;
    for (const t of sim.tanks) {
      if (!(t.alive && t.team === 'enemy' && t.aiming)) continue;
      seen.add(t.id);
      let view = this.teleViews.get(t.id);
      if (!view) {
        view = createTelegraphVisual();
        this.scene.add(view.group);
        this.teleViews.set(t.id, view);
      }
      const dx = [0, 1, 0, -1][t.aimDir];
      const dy = [-1, 0, 1, 0][t.aimDir];
      const startX = t.x + dx * (t.radius + 6);
      const startY = t.y + dy * (t.radius + 6);
      const lengthPx = clearLaneLength(startX, startY, t.aimDir, sim.walls);
      if (lengthPx <= 0) {
        view.group.visible = false;
        continue;
      }
      view.group.visible = true;
      view.group.position.set(toWorldX(startX), 0, toWorldZ(startY));
      view.group.rotation.y = DIR_ROT[t.aimDir];
      const boss = t.kind === 'boss';
      const lenW = lengthPx * WORLD_SCALE;
      view.beam.scale.set(boss ? 0.95 : 0.6, 1, lenW);
      view.ring.position.z = -lenW;
      view.ring.scale.setScalar(boss ? 1.45 : 1);
      view.charge.position.y = boss ? 1.2 : 0.95;

      const pulse = 0.62 + 0.26 * Math.sin(this.time * 22);
      const color = boss ? '#ffb3ff' : '#ff6b9d';
      view.mat.color.set(color);
      view.mat.opacity = pulse;
      const ringMat = view.ring.material as THREE.MeshBasicMaterial;
      const chargeMat = view.charge.material as THREE.MeshBasicMaterial;
      ringMat.color.set(color);
      ringMat.opacity = pulse + 0.15;
      chargeMat.color.set(color);
      chargeMat.opacity = pulse + 0.1;
      view.charge.scale.setScalar(0.85 + 0.3 * Math.sin(this.time * 22));
    }
    for (const [id, view] of this.teleViews) {
      if (!seen.has(id)) view.group.visible = false;
    }
  }

  // ------------------------------------------------------------------ draw

  draw(sim: GameSim | null): void {
    if (this.contextLost) return;
    const active = sim ?? this.attractSim;
    if (this.builtSim !== active) this.buildScene(active);
    const step = Math.min(this.pendingDt, 0.05);
    this.pendingDt = 0;

    if (sim) {
      this.syncTanks(sim, step);
      this.syncBullets(sim);
      this.syncItems(sim);
      this.syncMines(sim);
      this.syncTelegraphs(sim);
    } else {
      this.syncTanks(this.attractSim, 0);
      for (const view of this.bulletPool) view.group.visible = false;
    }

    this.updateCamera(sim === null);
    this.flashEl.style.opacity = (this.flash * 0.32).toFixed(3);
    this.hurtEl.style.opacity = (this.hurt * 0.55).toFixed(3);
    this.bannerEl.style.display = 'none';

    this.webgl.info.reset();
    if (this.composer) this.composer.render();
    else this.webgl.render(this.scene, this.camera);
    this.updateTextProjection();
  }

  private updateCamera(attract: boolean): void {
    if (attract) {
      const sway = Math.sin(this.time * 0.22) * 0.075;
      this.camera.position.set(Math.sin(sway) * 15.5, 47.5, Math.cos(sway) * 15.5);
      this.camera.lookAt(0, 0.1, -1);
    } else {
      const amp = this.reducedMotion || !this.screenShake ? 0 : this.shake * this.shake;
      const t = this.time;
      const sx = Math.sin(t * 47.3) * 0.55 * amp;
      const sy = Math.sin(t * 41.7 + 1.3) * 0.45 * amp;
      const sz = Math.sin(t * 53.1 + 0.7) * 0.35 * amp;
      this.camera.position.set(CAMERA_BASE.x + sx, CAMERA_BASE.y + sy, CAMERA_BASE.z + sz);
      this.camera.lookAt(
        CAMERA_TARGET.x + Math.sin(t * 38.9 + 2.1) * 0.3 * amp,
        0,
        CAMERA_TARGET.z + Math.sin(t * 44.7 + 0.3) * 0.25 * amp,
      );
    }
    this.camera.updateMatrixWorld();
  }

  // ---------------------------------------------------------------- events

  onEvents(events: SimEvent[], sim: GameSim): void {
    for (const e of events) this.handleEvent(e, sim);
  }

  private burst(
    x: number,
    y: number,
    color: string,
    count: number,
    speedMin: number,
    speedMax: number,
    life: number,
    size: number,
    opts?: BurstOptions,
  ): void {
    const n = this.reducedMotion ? Math.max(1, Math.ceil(count * 0.45)) : count;
    this.particles.spawnBurst(x, y, color, n, speedMin, speedMax, life, size, opts);
  }

  private ring(x: number, y: number, color: string, startR: number, endR: number, life: number): void {
    this.rings.spawn(x, y, color, startR, endR, life);
  }

  private addShake(amount: number): void {
    this.shake = Math.min(1, this.shake + amount);
  }

  private handleEvent(e: SimEvent, sim: GameSim): void {
    const world = getWorld(sim.levelIndex);
    switch (e.type) {
      case 'shoot': {
        const shooter = sim.tanks.find(
          (t) => t.team === e.team && t.kind === e.kind && Math.hypot(t.x - e.x, t.y - e.y) < 60,
        );
        if (shooter) {
          const view = this.tankViews.get(shooter.id);
          if (view) view.recoil = 1;
        }
        if (e.team === 'player') {
          this.burst(e.x, e.y, '#c9f8ff', 3, 40, 150, 0.18, 0.32, { y: 1.35, up: 0.8 });
          this.ring(e.x, e.y, '#35e0ff', 4, 46, 0.14);
        } else {
          const color = e.kind === 'boss' ? '#cf8bff' : '#ff5ca8';
          this.ring(e.x, e.y, color, 4, 34, 0.16);
          this.burst(e.x, e.y, color, 2, 30, 100, 0.14, 0.26, { y: 1.2, up: 0.8 });
        }
        break;
      }
      case 'enemyAim':
        this.ring(e.x, e.y, '#ffb36b', 4, 24, 0.2);
        break;
      case 'bulletImpact':
        this.burst(e.x, e.y, '#e3f4ff', 4, 50, 170, 0.24, 0.3, { y: 0.9, up: 1.4 });
        this.ring(e.x, e.y, '#cfe8ff', 2, 18, 0.18);
        break;
      case 'brickDestroyed': {
        const key = `${Math.round(e.x - CELL / 2)},${Math.round(e.y - CELL / 2)}`;
        const obj = this.arena?.wallObjects.get(key);
        if (obj) {
          obj.removeFromParent();
          this.arena?.wallObjects.delete(key);
        }
        this.burst(e.x, e.y, world.brick, 15, 60, 280, 0.5, 0.45, { y: 0.75, up: 2.4 });
        this.burst(e.x, e.y, world.brickLight, 6, 40, 190, 0.4, 0.36, { y: 0.8, up: 2 });
        this.burst(e.x, e.y, world.brick, 4, 20, 70, 0.5, 0.85, { y: 0.7, up: 1.2, gravity: -3 });
        this.ring(e.x, e.y, world.brick, 8, 58, 0.28);
        break;
      }
      case 'tankHit': {
        const color = e.shielded ? '#8dffb0' : TANK_COLORS[e.kind];
        this.burst(e.x, e.y, color, e.shielded ? 4 : 8, 60, 220, 0.3, 0.36, { y: 1.1, up: 1.6 });
        this.ring(e.x, e.y, color, 10, e.shielded ? 54 : 36, 0.22);
        break;
      }
      case 'tankDestroyed': {
        const color = TANK_COLORS[e.kind];
        if (e.team === 'player') {
          this.burst(e.x, e.y, '#35e0ff', 28, 80, 380, 0.75, 0.6, { y: 1.1, up: 2.6 });
          this.burst(e.x, e.y, '#ffffff', 14, 60, 260, 0.55, 0.44, { y: 1.2, up: 2.2 });
          this.ring(e.x, e.y, '#35e0ff', 14, 150, 0.55);
          this.ring(e.x, e.y, '#ffffff', 8, 90, 0.35);
          this.flash = Math.max(this.flash, 0.3);
          this.shake = 1;
          this.flashes.spawn(e.x, e.y, '#35e0ff', 130, 0.45);
          break;
        }
        const boss = e.kind === 'boss';
        this.burst(e.x, e.y, color, boss ? 64 : 26, 70, boss ? 460 : 320, boss ? 0.9 : 0.6, boss ? 0.85 : 0.55, {
          y: 1.1,
          up: 3,
        });
        this.burst(e.x, e.y, '#ffffff', boss ? 22 : 8, 60, 280, 0.45, 0.42, { y: 1.2, up: 2.2 });
        this.ring(e.x, e.y, color, 10, boss ? 240 : 86, boss ? 0.6 : 0.34);
        if (boss) {
          this.ring(e.x, e.y, '#ffffff', 6, 170, 0.45);
          this.ring(e.x, e.y, '#ffe6a8', 4, 110, 0.7);
          this.flashes.spawn(e.x, e.y, '#f0c8ff', 200, 0.6, 2.4);
        }
        this.flash = Math.max(this.flash, boss ? 0.46 : 0);
        this.addShake(boss ? 1 : 0.36);
        this.addText(
          `+${e.points}`,
          e.x,
          e.y,
          e.mult > 1 ? '#ffe066' : '#ffffff',
          e.mult > 1 ? 25 : 20,
          0.95,
          2.2,
        );
        if (boss) this.addText('BOSS DOWN!', e.x, e.y, '#ffe6a8', 34, 1.6, 3);
        break;
      }
      case 'playerHurt':
        this.burst(e.x, e.y, '#ff6b9d', 16, 70, 260, 0.45, 0.46, { y: 1.1, up: 2.2 });
        this.ring(e.x, e.y, '#ff5c7a', 14, 80, 0.3);
        this.hurt = 1;
        this.flash = Math.max(this.flash, 0.16);
        this.addShake(0.35);
        this.addText('-1', e.x, e.y, '#ff6b9d', 26, 0.8, 2.1);
        break;
      case 'pickup': {
        const info = POWER_INFO[e.kind];
        this.burst(e.x, e.y, info.color, 12, 50, 210, 0.55, 0.42, { y: 1, up: 2.4 });
        this.ring(e.x, e.y, info.color, 10, 78, 0.4);
        this.addText(`${info.name.toUpperCase()}!`, e.x, e.y, info.color, 22, 1.1, 2.2);
        break;
      }
      case 'itemSpawned': {
        const info = POWER_INFO[e.kind];
        this.ring(e.x, e.y, info.color, 6, 42, 0.4);
        this.burst(e.x, e.y, info.color, 5, 30, 120, 0.4, 0.34, { y: 0.9, up: 1.6 });
        break;
      }
      case 'bomb':
        this.flash = Math.max(this.flash, 0.68);
        this.shake = 1;
        this.ring(e.x, e.y, '#f0d6ff', 18, 470, 0.55);
        this.ring(e.x, e.y, '#c77dff', 10, 330, 0.7);
        this.burst(e.x, e.y, '#dcb3ff', 30, 120, 520, 0.8, 0.62, { y: 1.1, up: 3.2 });
        this.flashes.spawn(e.x, e.y, '#d9a8ff', 190, 0.55, 2.2);
        break;
      case 'mineDropped':
        this.ring(e.x, e.y, '#ff8a3d', 4, 22, 0.25);
        break;
      case 'mineExploded':
        this.burst(e.x, e.y, '#ff8a3d', 18, 80, 320, 0.5, 0.52, { y: 0.7, up: 2.2 });
        this.ring(e.x, e.y, '#ff8a3d', 12, 100, 0.35);
        this.addShake(0.45);
        this.flash = Math.max(this.flash, 0.1);
        this.flashes.spawn(e.x, e.y, '#ff9a4d', 110, 0.35);
        break;
      case 'bulletClash':
        this.burst(e.x, e.y, '#ffffff', 4, 50, 160, 0.22, 0.3, { y: 0.9, up: 1.2 });
        this.ring(e.x, e.y, '#bfefff', 2, 20, 0.16);
        break;
      case 'combo':
        this.burst(sim.player.x, sim.player.y, '#ffe066', 4, 50, 160, 0.45, 0.4, { y: 1.4, up: 2 });
        break;
      case 'bossEnraged':
        this.ring(e.x, e.y, '#e0a8ff', 36, 230, 0.55);
        this.burst(e.x, e.y, '#f1c9ff', 22, 90, 340, 0.6, 0.5, { y: 1.2, up: 2.8 });
        this.flash = Math.max(this.flash, 0.28);
        this.addShake(0.7);
        this.flashes.spawn(e.x, e.y, '#e0a8ff', 150, 0.5, 2.2);
        this.addText('ENRAGED!', e.x, e.y, '#ffb0ff', 26, 1.2, 2.8);
        break;
      case 'levelWon':
        this.particles.spawnConfetti(this.reducedMotion);
        break;
      case 'levelLost':
        break;
    }
  }

  // ---------------------------------------------------------------- text fx

  private addText(
    text: string,
    simX: number,
    simY: number,
    color: string,
    size: number,
    life: number,
    worldY = 2,
  ): void {
    const el = document.createElement('span');
    el.className = 'fx-float';
    el.textContent = text;
    el.style.color = color;
    const scale = this.width / 960;
    el.style.fontSize = `${Math.max(11, Math.round(size * scale))}px`;
    this.fxLayer.appendChild(el);
    this.texts.push({
      el,
      world: new THREE.Vector3(toWorldX(simX), worldY, toWorldZ(simY)),
      life,
      maxLife: life,
    });
    while (this.texts.length > 12) {
      const oldest = this.texts.shift();
      oldest?.el.remove();
    }
  }

  private clearTexts(): void {
    for (const t of this.texts) t.el.remove();
    this.texts.length = 0;
  }

  private updateTextProjection(): void {
    const w = this.width;
    const h = this.height;
    for (const t of this.texts) {
      PROJECT_VEC.copy(t.world).project(this.camera);
      const onScreen = PROJECT_VEC.z < 1;
      const px = clamp((PROJECT_VEC.x * 0.5 + 0.5) * w, 36, w - 36);
      const progress = 1 - Math.max(0, t.life) / t.maxLife;
      const py = clamp((-PROJECT_VEC.y * 0.5 + 0.5) * h - progress * 34, 28, h - 24);
      t.el.style.display = onScreen ? 'block' : 'none';
      t.el.style.opacity = String(clamp(t.life / 0.3, 0, 1));
      t.el.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0) translate(-50%, -50%)`;
    }
  }

  // --------------------------------------------------------------- banners

  drawBanner(text: string, scale = 1, alpha = 1, color = '#8ff0ff'): void {
    this.bannerEl.style.display = 'block';
    if (this.bannerEl.textContent !== text) this.bannerEl.textContent = text;
    this.bannerEl.style.color = color;
    this.bannerEl.style.opacity = String(clamp(alpha, 0, 1));
    this.bannerEl.style.transform = `translate(-50%, -50%) scale(${scale.toFixed(3)})`;
  }
}