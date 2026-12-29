import * as THREE from 'three';
import { MINE_RADIUS, POWER_INFO, TANK_COLORS } from '../game/constants';
import { getLevel, surfaceHeightAt, terrainHeightAt, WORLDS, type WorldTheme } from '../game/levels';
import { angleDiff, forwardOf, type GameSim } from '../game/simulation';
import type {
  EnemyKind,
  MissionDef,
  Obstacle,
  PowerKind,
  RaisedSurface,
  SimEvent,
  TankKind,
} from '../game/types';
import { hexToRgb, ParticleSystem, RingPool } from './fx3d';

export interface Renderer3DDiagnostics {
  renderer: 'three-chase';
  calls: number;
  triangles: number;
  geometries: number;
  textures: number;
  dpr: number;
  contextLost: boolean;
  lowPower: boolean;
  mission: number | null;
}

interface MatBase {
  mat: THREE.MeshStandardMaterial;
  emissive: number;
  intensity: number;
}

interface TankVisual {
  group: THREE.Group;
  turret: THREE.Group;
  body: THREE.Group;
  mats: MatBase[];
  accent: THREE.MeshBasicMaterial;
  scale: number;
  core?: THREE.Mesh;
  coreMat?: THREE.MeshBasicMaterial;
  shield?: THREE.Mesh;
  shieldWire?: THREE.Mesh;
}

interface ShellVisual {
  group: THREE.Group;
  core: THREE.Mesh;
  glow: THREE.Mesh;
  glowMat: THREE.MeshBasicMaterial;
  coreMat: THREE.MeshBasicMaterial;
  lastX: number;
  lastZ: number;
}

interface ItemVisual {
  group: THREE.Group;
  gem: THREE.Mesh;
  gemMat: THREE.MeshBasicMaterial;
  ring: THREE.Mesh;
  beam: THREE.Mesh;
  beamMat: THREE.MeshBasicMaterial;
  ringMat: THREE.MeshBasicMaterial;
}

interface MineVisual {
  group: THREE.Group;
  ring: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  radiusRing: THREE.Mesh;
  radiusMat: THREE.MeshBasicMaterial;
  light: THREE.PointLight;
}

interface PortalVisual {
  group: THREE.Group;
  beam: THREE.Mesh;
  beamMat: THREE.MeshBasicMaterial;
  ring: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
}

interface TelegraphVisual {
  line: THREE.Line;
  lineMat: THREE.LineBasicMaterial;
  ring: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
}

interface ObstacleView {
  group: THREE.Group;
  baseY: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function damp(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

function kindColor(kind: TankKind): string {
  return TANK_COLORS[kind] ?? '#35e0ff';
}

function enemyColor(kind: EnemyKind): string {
  return TANK_COLORS[kind] ?? '#ffd23f';
}

function disposeObject(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const mat = (mesh as unknown as { material?: THREE.Material | THREE.Material[] }).material;
    if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
    else if (mat) mat.dispose();
  });
}

/** Third-person chase-camera renderer for the 3D campaign. */
export class Renderer3D {
  private readonly canvas: HTMLCanvasElement;
  private readonly stage: HTMLElement;
  private readonly webgl: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly particles: ParticleSystem;
  private readonly rings: RingPool;
  private readonly hemi: THREE.HemisphereLight;
  private readonly sun: THREE.DirectionalLight;
  private readonly playerLight: THREE.PointLight;

  // Environment
  private readonly envGroup = new THREE.Group();
  private readonly skyMat: THREE.ShaderMaterial;
  private envMission = -1;
  private obstacleViews = new Map<string, ObstacleView>();

  // Dynamic entities
  private readonly tanksGroup = new THREE.Group();
  private readonly shellsGroup = new THREE.Group();
  private readonly itemsGroup = new THREE.Group();
  private readonly minesGroup = new THREE.Group();
  private readonly portalsGroup = new THREE.Group();
  private readonly telegraphGroup = new THREE.Group();
  private readonly reticleGroup = new THREE.Group();
  private readonly aimLine: THREE.Line;
  private readonly aimLineMat: THREE.LineBasicMaterial;
  private readonly tankViews = new Map<number, TankVisual>();
  private readonly shellViews = new Map<number, ShellVisual>();
  private readonly itemViews = new Map<number, ItemVisual>();
  private readonly mineViews = new Map<number, MineVisual>();
  private readonly portals: PortalVisual[] = [];
  private readonly telegraphs: TelegraphVisual[] = [];
  private readonly reticleRing: THREE.Mesh;
  private readonly reticleMat: THREE.MeshBasicMaterial;
  private readonly reticleDot: THREE.Mesh;

  // DOM overlays
  private readonly fxLayer: HTMLDivElement;
  private readonly flashEl: HTMLDivElement;
  private readonly hurtEl: HTMLDivElement;
  private readonly bannerEl: HTMLDivElement;
  private readonly bannerSubEl: HTMLDivElement;
  private readonly overlayEl: HTMLDivElement;

  // Camera state
  private camYaw = 0;
  private readonly camPos = new THREE.Vector3(0, 12, 30);
  private readonly camLook = new THREE.Vector3(0, 1, 0);
  private needSnap = true;
  private lastSimLevel = -1;
  private pendingDt = 0.016;
  private time = 0;
  private shake = 0;
  private fovKick = 0;
  private flash = 0;
  private hurt = 0;
  private reducedMotion = false;
  private screenShake = true;
  private contextLost = false;
  private readonly lowPower: boolean;
  private readonly maxDpr: number;
  private readonly resizeObserver: ResizeObserver;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const parent = canvas.parentElement;
    if (!parent) throw new Error('Canvas needs a stage parent');
    this.stage = parent;

    this.lowPower =
      (navigator.hardwareConcurrency ?? 8) <= 4 ||
      ((navigator as unknown as { deviceMemory?: number }).deviceMemory ?? 8) <= 2 ||
      window.matchMedia?.('(pointer: coarse)').matches === true;
    this.maxDpr = this.lowPower ? 1.35 : 1.75;

    this.webgl = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.webgl.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.maxDpr));
    this.webgl.shadowMap.enabled = true;
    this.webgl.shadowMap.type = THREE.PCFShadowMap;
    this.webgl.toneMapping = THREE.ACESFilmicToneMapping;
    this.webgl.toneMappingExposure = 1.08;

    this.camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.15, 260);
    this.scene.fog = new THREE.Fog(WORLDS[0].fog, 46, 128);

    // Sky dome
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTop: { value: new THREE.Color(WORLDS[0].skyTop) },
        uBottom: { value: new THREE.Color(WORLDS[0].skyBottom) },
        uGlow: { value: new THREE.Color(WORLDS[0].accent) },
      },
      vertexShader: `
        varying vec3 vPos;
        void main() {
          vPos = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uTop;
        uniform vec3 uBottom;
        uniform vec3 uGlow;
        varying vec3 vPos;
        void main() {
          float h = normalize(vPos).y;
          vec3 col = mix(uBottom, uTop, smoothstep(-0.05, 0.55, h));
          float horizon = exp(-abs(h) * 7.0);
          col += uGlow * horizon * 0.16;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(180, 32, 20), this.skyMat);
    sky.frustumCulled = false;
    this.scene.add(sky);

    this.hemi = new THREE.HemisphereLight(WORLDS[0].hemiSky, WORLDS[0].hemiGround, 1.15);
    this.scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight(WORLDS[0].sun, 2.3);
    this.sun.position.set(20, 38, 18);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(this.lowPower ? 512 : 1536, this.lowPower ? 512 : 1536);
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 120;
    this.sun.shadow.camera.left = -38;
    this.sun.shadow.camera.right = 38;
    this.sun.shadow.camera.top = 38;
    this.sun.shadow.camera.bottom = -38;
    this.sun.shadow.bias = -0.0008;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);

    this.playerLight = new THREE.PointLight(WORLDS[0].accent, 18, 15, 2);
    this.scene.add(this.playerLight);

    // Stars
    const starCount = this.lowPower ? 220 : 420;
    const starPos = new Float32Array(starCount * 3);
    let seed = 1337;
    const rand = (): number => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let i = 0; i < starCount; i++) {
      const theta = rand() * Math.PI * 2;
      const phi = 0.08 + rand() * 1.25;
      const r = 150;
      starPos[i * 3] = Math.cos(theta) * Math.cos(phi) * r;
      starPos[i * 3 + 1] = Math.sin(phi) * r;
      starPos[i * 3 + 2] = Math.sin(theta) * Math.cos(phi) * r;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const stars = new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({
        color: 0xdfeeff,
        size: 0.55,
        sizeAttenuation: true,
        transparent: true,
        opacity: 0.75,
        fog: false,
        depthWrite: false,
      }),
    );
    stars.frustumCulled = false;
    this.scene.add(stars);

    this.particles = new ParticleSystem();
    this.scene.add(this.particles.points);
    this.rings = new RingPool(16);
    this.scene.add(this.rings.group);

    this.scene.add(this.envGroup);
    this.tanksGroup.renderOrder = 1;
    this.scene.add(this.tanksGroup, this.shellsGroup, this.itemsGroup, this.minesGroup);
    this.scene.add(this.portalsGroup, this.telegraphGroup, this.reticleGroup);
    this.tanksGroup.name = 'tanks';
    this.shellsGroup.name = 'shells';
    this.itemsGroup.name = 'items';
    this.minesGroup.name = 'mines';
    this.portalsGroup.name = 'portals';
    this.telegraphGroup.name = 'telegraphs';
    this.reticleGroup.name = 'reticle';

    // Aim line + reticle
    const aimGeo = new THREE.BufferGeometry();
    aimGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
    this.aimLineMat = new THREE.LineBasicMaterial({
      color: 0x8ff4ff,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    });
    this.aimLine = new THREE.Line(aimGeo, this.aimLineMat);
    this.aimLine.frustumCulled = false;
    this.scene.add(this.aimLine);

    this.reticleMat = new THREE.MeshBasicMaterial({
      color: 0x8ff4ff,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    });
    this.reticleRing = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.58, 36), this.reticleMat);
    this.reticleRing.rotation.x = -Math.PI / 2;
    this.reticleRing.renderOrder = 9;
    this.reticleDot = new THREE.Mesh(
      new THREE.SphereGeometry(0.12, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, depthWrite: false }),
    );
    this.reticleDot.renderOrder = 9;
    this.reticleGroup.add(this.reticleRing, this.reticleDot);
    this.reticleGroup.visible = false;

    for (let i = 0; i < 8; i++) {
      const group = new THREE.Group();
      const beamMat = new THREE.MeshBasicMaterial({
        color: 0xffd23f,
        transparent: true,
        opacity: 0.35,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      });
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.0, 6, 18, 1, true), beamMat);
      beam.position.y = 3;
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xffd23f,
        transparent: true,
        opacity: 0.8,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.92, 1.12, 32), ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.08;
      group.add(beam, ring);
      group.visible = false;
      group.renderOrder = 4;
      this.portalsGroup.add(group);
      this.portals.push({ group, beam, beamMat, ring, ringMat });
    }

    for (let i = 0; i < 8; i++) {
      const lineMat = new THREE.LineBasicMaterial({
        color: 0xff5c7a,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const lineGeo = new THREE.BufferGeometry();
      lineGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
      const line = new THREE.Line(lineGeo, lineMat);
      line.frustumCulled = false;
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xff5c7a,
        transparent: true,
        opacity: 0.75,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.82, 1.0, 28), ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.visible = false;
      this.telegraphGroup.add(line, ring);
      this.telegraphs.push({ line, lineMat, ring, ringMat });
    }

    // DOM overlays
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
    this.bannerSubEl = document.createElement('div');
    this.bannerSubEl.className = 'three-banner-sub';
    this.bannerSubEl.style.display = 'none';
    this.stage.appendChild(this.bannerEl);
    this.stage.appendChild(this.bannerSubEl);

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
    this.bannerSubEl.remove();
    this.overlayEl.remove();
    this.webgl.dispose();
  }

  setPreferences(reducedMotion: boolean, screenShake: boolean): void {
    this.reducedMotion = reducedMotion;
    this.screenShake = screenShake;
    if (reducedMotion) this.shake = 0;
  }

  reset(): void {
    this.needSnap = true;
    this.lastSimLevel = -1;
    this.camYaw = 0;
    this.shake = 0;
    this.fovKick = 0;
    this.flash = 0;
    this.hurt = 0;
    this.flashEl.style.opacity = '0';
    this.hurtEl.style.opacity = '0';
    this.particles.reset();
    this.rings.reset();
    this.fxLayer.querySelectorAll('.fx-float').forEach((el) => el.remove());
    this.clearDynamic();
  }

  getDiagnostics(): Renderer3DDiagnostics {
    const info = this.webgl.info;
    return {
      renderer: 'three-chase',
      calls: info.render.calls,
      triangles: info.render.triangles,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      dpr: this.webgl.getPixelRatio(),
      contextLost: this.contextLost,
      lowPower: this.lowPower,
      mission: this.envMission >= 0 ? this.envMission : null,
    };
  }

  private clearDynamic(): void {
    for (const view of this.tankViews.values()) this.tanksGroup.remove(view.group);
    for (const view of this.shellViews.values()) this.shellsGroup.remove(view.group);
    for (const view of this.itemViews.values()) this.itemsGroup.remove(view.group);
    for (const view of this.mineViews.values()) this.minesGroup.remove(view.group);
    this.tankViews.clear();
    this.shellViews.clear();
    this.itemViews.clear();
    this.mineViews.clear();
    for (const portal of this.portals) portal.group.visible = false;
    for (const tele of this.telegraphs) {
      tele.line.visible = false;
      tele.ring.visible = false;
    }
    this.reticleGroup.visible = false;
    this.aimLine.visible = false;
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
    this.envMission = -1;
  };

  private resize(): void {
    const w = Math.max(320, this.stage.clientWidth);
    const h = Math.max(180, this.stage.clientHeight);
    this.webgl.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.maxDpr));
    this.webgl.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.particles.setScale(h / 720);
  }

  // ----------------------------------------------------------- environment

  private applyTheme(theme: WorldTheme): void {
    (this.scene.fog as THREE.Fog).color.set(theme.fog);
    (this.scene.fog as THREE.Fog).near = 44;
    (this.scene.fog as THREE.Fog).far = 132;
    (this.skyMat.uniforms.uTop.value as THREE.Color).set(theme.skyTop);
    (this.skyMat.uniforms.uBottom.value as THREE.Color).set(theme.skyBottom);
    (this.skyMat.uniforms.uGlow.value as THREE.Color).set(theme.accent);
    this.hemi.color.set(theme.hemiSky);
    this.hemi.groundColor.set(theme.hemiGround);
    this.hemi.intensity = 1.2;
    this.sun.color.set(theme.sun);
    this.sun.intensity = 2.35;
    this.playerLight.color.set(theme.accent);
  }

  private buildEnvironment(level: MissionDef): void {
    disposeObject(this.envGroup);
    this.envGroup.clear();
    this.obstacleViews.clear();
    const theme = WORLDS[level.world] ?? WORLDS[0];
    this.applyTheme(theme);

    // Arena floor
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(170, 170),
      new THREE.MeshStandardMaterial({
        color: theme.ground,
        roughness: 0.94,
        metalness: 0.08,
      }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.02;
    floor.receiveShadow = true;
    this.envGroup.add(floor);

    const grid = new THREE.GridHelper(168, 84, theme.groundLine, theme.groundLine);
    grid.position.y = 0.015;
    const gridMats = Array.isArray(grid.material) ? grid.material : [grid.material];
    for (const m of gridMats) {
      m.transparent = true;
      m.opacity = 0.13;
      m.depthWrite = false;
    }
    this.envGroup.add(grid);

    // Horizon monoliths
    const monoMat = new THREE.MeshStandardMaterial({ color: theme.rock, roughness: 0.85, metalness: 0.2 });
    for (let i = 0; i < 14; i++) {
      const angle = (i / 14) * Math.PI * 2 + 0.22;
      const radius = 52 + (i % 3) * 9;
      const w = 5 + (i % 4) * 2;
      const h = 9 + ((i * 7) % 5) * 4.5;
      const tower = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), monoMat);
      tower.position.set(Math.sin(angle) * radius, h / 2 - 0.5, Math.cos(angle) * radius);
      tower.rotation.y = angle;
      this.envGroup.add(tower);
      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.24, h * 0.72, w * 0.24),
        new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? theme.decor : theme.deckEdge }),
      );
      strip.position.set(
        tower.position.x + Math.sin(angle + 0.4) * (w * 0.52),
        h * 0.55,
        tower.position.z + Math.cos(angle + 0.4) * (w * 0.52),
      );
      this.envGroup.add(strip);
    }

    const hw = level.width / 2;
    const hd = level.depth / 2;

    // Perimeter walls + pylons
    const wallMat = new THREE.MeshStandardMaterial({
      color: theme.rock,
      roughness: 0.62,
      metalness: 0.35,
      emissive: new THREE.Color(theme.accent),
      emissiveIntensity: 0.06,
    });
    const railMat = new THREE.MeshBasicMaterial({ color: theme.deckEdge });
    const addWall = (w: number, d: number, x: number, z: number): void => {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(w, 0.95, d), wallMat);
      wall.position.set(x, 0.475, z);
      wall.castShadow = true;
      wall.receiveShadow = true;
      this.envGroup.add(wall);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(w === 0.7 ? 0.16 : w, 0.09, d === 0.7 ? 0.16 : d), railMat);
      rail.position.set(x, 1.0, z);
      this.envGroup.add(rail);
    };
    addWall(level.width + 2.2, 0.7, 0, -(hd + 0.65));
    addWall(level.width + 2.2, 0.7, 0, hd + 0.65);
    addWall(0.7, level.depth + 2.2, -(hw + 0.65), 0);
    addWall(0.7, level.depth + 2.2, hw + 0.65, 0);

    const pylonMat = new THREE.MeshStandardMaterial({ color: theme.rock, roughness: 0.55, metalness: 0.4 });
    const pylonGlow = new THREE.MeshBasicMaterial({ color: theme.accent });
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const px = sx * (hw + 0.65);
        const pz = sz * (hd + 0.65);
        const pylon = new THREE.Mesh(new THREE.BoxGeometry(1.8, 3.4, 1.8), pylonMat);
        pylon.position.set(px, 1.7, pz);
        pylon.castShadow = true;
        this.envGroup.add(pylon);
        const band = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.22, 1.9), pylonGlow);
        band.position.set(px, 3.0, pz);
        this.envGroup.add(band);
        const cap = new THREE.Mesh(
          new THREE.SphereGeometry(0.34, 12, 10),
          new THREE.MeshBasicMaterial({ color: theme.decor }),
        );
        cap.position.set(px, 3.65, pz);
        this.envGroup.add(cap);
      }
    }

    // Hazards
    for (const zone of level.hazards) {
      const w = zone.x1 - zone.x0;
      const d = zone.z1 - zone.z0;
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uColor: { value: new THREE.Color(theme.hazard) },
          uGlow: { value: new THREE.Color(theme.hazardGlow) },
          uTime: { value: 0 },
        },
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform vec3 uColor;
          uniform vec3 uGlow;
          uniform float uTime;
          varying vec2 vUv;
          void main() {
            vec2 size = vec2(${w.toFixed(2)}, ${d.toFixed(2)});
            vec2 p = vUv * size;
            float w1 = sin(p.x * 2.4 + uTime * 2.2) * 0.5 + 0.5;
            float w2 = sin(p.y * 2.0 - uTime * 1.7 + sin(p.x * 1.3) * 1.4) * 0.5 + 0.5;
            float w3 = sin((p.x + p.y) * 3.4 - uTime * 3.0) * 0.5 + 0.5;
            float m = mix(mix(w1, w2, 0.5), w3, 0.28);
            vec2 e = min(vUv, 1.0 - vUv) * size;
            float edge = smoothstep(0.0, 0.9, min(e.x, e.y));
            vec3 col = mix(uColor * 0.32, uColor * 0.95, m);
            col = mix(col, uGlow, smoothstep(0.72, 1.0, m) * 0.75);
            col += uGlow * (1.0 - edge) * 0.65;
            gl_FragColor = vec4(col, 1.0);
          }
        `,
        fog: false,
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set((zone.x0 + zone.x1) / 2, 0.05, (zone.z0 + zone.z1) / 2);
      mesh.renderOrder = 2;
      this.envGroup.add(mesh);
    }

    // Raised surfaces
    for (const surface of level.surfaces) this.buildSurface(surface, theme);

    // Obstacles
    for (const def of level.obstacles) {
      const baseY = terrainHeightAt(level, def.x, def.z);
      const group = new THREE.Group();
      group.position.set(def.x, baseY, def.z);
      if (def.kind === 'cover') {
        const body = new THREE.Mesh(
          new THREE.BoxGeometry(def.w, def.h, def.d),
          new THREE.MeshStandardMaterial({
            color: theme.cover,
            roughness: 0.5,
            metalness: 0.35,
            emissive: new THREE.Color(theme.accent),
            emissiveIntensity: 0.08,
          }),
        );
        body.position.y = def.h / 2;
        body.castShadow = true;
        body.receiveShadow = true;
        group.add(body);
        const cap = new THREE.Mesh(
          new THREE.BoxGeometry(def.w + 0.08, 0.14, def.d + 0.08),
          new THREE.MeshBasicMaterial({ color: theme.coverEdge }),
        );
        cap.position.y = def.h + 0.02;
        group.add(cap);
        const slitCount = Math.max(1, Math.floor(Math.max(def.w, def.d) / 1.8));
        const horizontal = def.w >= def.d;
        for (let i = 0; i < slitCount; i++) {
          const offset = slitCount === 1 ? 0 : -0.5 + i / (slitCount - 1);
          const slit = new THREE.Mesh(
            new THREE.BoxGeometry(horizontal ? 0.32 : def.w + 0.04, 0.16, horizontal ? def.d + 0.04 : 0.32),
            new THREE.MeshBasicMaterial({ color: theme.coverEdge, transparent: true, opacity: 0.8 }),
          );
          slit.position.set(horizontal ? offset * (def.w * 0.62) : 0, def.h * 0.52, horizontal ? 0 : offset * (def.d * 0.62));
          group.add(slit);
        }
      } else if (def.kind === 'pillar') {
        const body = new THREE.Mesh(
          new THREE.BoxGeometry(def.w, def.h, def.d),
          new THREE.MeshStandardMaterial({ color: theme.rock, roughness: 0.6, metalness: 0.4 }),
        );
        body.position.y = def.h / 2;
        body.castShadow = true;
        body.receiveShadow = true;
        group.add(body);
        const band = new THREE.Mesh(
          new THREE.BoxGeometry(def.w + 0.1, 0.22, def.d + 0.1),
          new THREE.MeshBasicMaterial({ color: theme.deckEdge }),
        );
        band.position.y = def.h * 0.72;
        group.add(band);
        const cap = new THREE.Mesh(
          new THREE.BoxGeometry(def.w * 0.65, 0.22, def.d * 0.65),
          new THREE.MeshBasicMaterial({ color: theme.decor }),
        );
        cap.position.y = def.h + 0.11;
        group.add(cap);
      } else {
        // Destructible crate
        const s = Math.max(def.w, def.d);
        const body = new THREE.Mesh(
          new THREE.BoxGeometry(s, def.h, s),
          new THREE.MeshStandardMaterial({
            color: 0xb86b2d,
            roughness: 0.62,
            metalness: 0.18,
            emissive: new THREE.Color(0xffb347),
            emissiveIntensity: 0.16,
          }),
        );
        body.position.y = def.h / 2;
        body.castShadow = true;
        body.receiveShadow = true;
        group.add(body);
        const strapMat = new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.8 });
        const strapA = new THREE.Mesh(new THREE.BoxGeometry(s + 0.04, 0.12, 0.22), strapMat);
        strapA.position.y = def.h * 0.55;
        const strapB = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, s + 0.04), strapMat);
        strapB.position.y = def.h * 0.55;
        group.add(strapA, strapB);
      }
      this.envGroup.add(group);
      this.obstacleViews.set(def.id, { group, baseY });
    }

    this.envMission = level.id - 1;
  }

  private buildSurface(surface: RaisedSurface, theme: WorldTheme): void {
    let minX = surface.x0;
    let maxX = surface.x1;
    let minZ = surface.z0;
    let maxZ = surface.z1;
    for (const ramp of surface.ramps) {
      if (ramp.side === 'n') minZ -= ramp.length;
      else if (ramp.side === 's') maxZ += ramp.length;
      else if (ramp.side === 'w') minX -= ramp.length;
      else maxX += ramp.length;
    }
    const step = 0.55;
    const nx = Math.max(2, Math.round((maxX - minX) / step));
    const nz = Math.max(2, Math.round((maxZ - minZ) / step));
    const geo = new THREE.BufferGeometry();
    const verts = new Float32Array((nx + 1) * (nz + 1) * 3);
    let ptr = 0;
    for (let j = 0; j <= nz; j++) {
      const z = minZ + ((maxZ - minZ) * j) / nz;
      for (let i = 0; i <= nx; i++) {
        const x = minX + ((maxX - minX) * i) / nx;
        const raw = surfaceHeightAt(surface, x, z);
        const y = Number.isFinite(raw) ? raw : 0;
        verts[ptr++] = x;
        verts[ptr++] = y;
        verts[ptr++] = z;
      }
    }
    const indices: number[] = [];
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const a = j * (nx + 1) + i;
        const b = a + 1;
        const c = a + nx + 1;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
    geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({
      color: theme.deck,
      roughness: 0.58,
      metalness: 0.35,
      emissive: new THREE.Color(theme.deckEdge),
      emissiveIntensity: 0.05,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.envGroup.add(mesh);

    // Neon top trim on non-ramped edges
    const trimMat = new THREE.MeshBasicMaterial({ color: theme.deckEdge });
    const ramped = new Set(surface.ramps.map((r) => r.side));
    const topY = surface.height + 0.04;
    const cx = (surface.x0 + surface.x1) / 2;
    const cz = (surface.z0 + surface.z1) / 2;
    const w = surface.x1 - surface.x0;
    const d = surface.z1 - surface.z0;
    if (!ramped.has('n')) {
      const trim = new THREE.Mesh(new THREE.BoxGeometry(w, 0.1, 0.2), trimMat);
      trim.position.set(cx, topY, surface.z0 + 0.1);
      this.envGroup.add(trim);
    }
    if (!ramped.has('s')) {
      const trim = new THREE.Mesh(new THREE.BoxGeometry(w, 0.1, 0.2), trimMat);
      trim.position.set(cx, topY, surface.z1 - 0.1);
      this.envGroup.add(trim);
    }
    if (!ramped.has('w')) {
      const trim = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, d), trimMat);
      trim.position.set(surface.x0 + 0.1, topY, cz);
      this.envGroup.add(trim);
    }
    if (!ramped.has('e')) {
      const trim = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, d), trimMat);
      trim.position.set(surface.x1 - 0.1, topY, cz);
      this.envGroup.add(trim);
    }
  }

  // -------------------------------------------------------------- entities

  private createTank(kind: TankKind, isPlayer: boolean): TankVisual {
    const color = kindColor(kind);
    const scale = kind === 'boss' ? 1.58 : kind === 'heavy' ? 1.14 : kind === 'scout' ? 0.9 : kind === 'bomber' ? 1.02 : 1;
    const group = new THREE.Group();
    group.rotation.order = 'YXZ';
    const body = new THREE.Group();
    group.add(body);
    const mats: MatBase[] = [];
    const hullMat = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.42,
      metalness: 0.42,
      emissive: new THREE.Color(color),
      emissiveIntensity: 0.14,
    });
    mats.push({ mat: hullMat, emissive: 0.14, intensity: 0.14 });
    const darkMat = new THREE.MeshStandardMaterial({
      color: 0x1a2238,
      roughness: 0.72,
      metalness: 0.45,
    });
    mats.push({ mat: darkMat, emissive: 0, intensity: 0 });
    const accent = new THREE.MeshBasicMaterial({ color });

    // Tracks
    for (const side of [-1, 1]) {
      const track = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.52, 2.42), darkMat);
      track.position.set(side * 0.82, 0.3, 0);
      track.castShadow = true;
      body.add(track);
      const tread = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.1, 2.1), accent);
      tread.position.set(side * 0.82, 0.58, 0);
      body.add(tread);
      for (let i = -1; i <= 1; i++) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.1, 10), darkMat);
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(side * 1.05, 0.28, i * 0.72);
        body.add(wheel);
      }
    }

    // Hull
    const hull = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.5, 2.05), hullMat);
    hull.position.set(0, 0.6, 0.06);
    hull.castShadow = true;
    hull.receiveShadow = true;
    body.add(hull);
    const nose = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.3, 0.5), hullMat);
    nose.position.set(0, 0.5, -1.02);
    nose.rotation.x = -0.32;
    nose.castShadow = true;
    body.add(nose);
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.1, 1.9), accent);
    skirt.position.set(0, 0.37, 0.04);
    skirt.scale.set(1, 1, 0.86);
    body.add(skirt);

    // Turret
    const turret = new THREE.Group();
    turret.position.set(0, 0.86, 0.02);
    group.add(turret);
    const turretBody = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.68, 0.36, 10), hullMat);
    turretBody.castShadow = true;
    turret.add(turretBody);
    const hatch = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.28, 0.12, 12), darkMat);
    hatch.position.y = 0.23;
    turret.add(hatch);
    const hatchRing = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.04, 6, 18), accent);
    hatchRing.rotation.x = Math.PI / 2;
    hatchRing.position.y = 0.3;
    turret.add(hatchRing);

    const barrelMat = new THREE.MeshStandardMaterial({ color: 0x2a3552, roughness: 0.45, metalness: 0.6 });
    mats.push({ mat: barrelMat, emissive: 0, intensity: 0 });
    const barrelLen = isPlayer ? 1.62 : kind === 'boss' ? 2.05 : 1.55;
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.12, barrelLen, 10), barrelMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.06, -barrelLen / 2 - 0.45);
    barrel.castShadow = true;
    turret.add(barrel);
    const muzzle = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.26, 10), accent);
    muzzle.rotation.x = Math.PI / 2;
    muzzle.position.set(0, 0.06, -barrelLen - 0.4);
    turret.add(muzzle);
    const mantle = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.3, 0.34), darkMat);
    mantle.position.set(0, 0.06, -0.5);
    turret.add(mantle);

    let core: THREE.Mesh | undefined;
    let coreMat: THREE.MeshBasicMaterial | undefined;
    let shieldMesh: THREE.Mesh | undefined;
    let shieldWire: THREE.Mesh | undefined;

    if (kind === 'boss') {
      for (const side of [-1, 1]) {
        const sideBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 1.35, 8), barrelMat);
        sideBarrel.rotation.x = Math.PI / 2;
        sideBarrel.position.set(side * 0.52, 0.02, -1.02);
        turret.add(sideBarrel);
        const sideTip = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.2, 8), accent);
        sideTip.rotation.x = Math.PI / 2;
        sideTip.position.set(side * 0.52, 0.02, -1.68);
        turret.add(sideTip);
      }
      coreMat = new THREE.MeshBasicMaterial({ color: 0xf2d4ff });
      core = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), coreMat);
      core.position.set(0, 0.56, 0.12);
      turret.add(core);
      for (const side of [-1, 1]) {
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.7, 6), accent);
        spike.position.set(side * 0.72, 0.28, 0.2);
        spike.rotation.z = side * -0.5;
        turret.add(spike);
      }
    }

    if (kind === 'heavy') {
      const plateL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.6, 1.5), darkMat);
      plateL.position.set(-0.78, 0.72, 0.05);
      const plateR = plateL.clone();
      plateR.position.x = 0.78;
      body.add(plateL, plateR);
    }

    if (isPlayer) {
      shieldMesh = new THREE.Mesh(
        new THREE.SphereGeometry(2.0, 22, 16),
        new THREE.MeshBasicMaterial({
          color: 0x6cff8f,
          transparent: true,
          opacity: 0.13,
          depthWrite: false,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
        }),
      );
      shieldMesh.position.y = 0.7;
      shieldMesh.visible = false;
      shieldWire = new THREE.Mesh(
        new THREE.IcosahedronGeometry(2.03, 1),
        new THREE.MeshBasicMaterial({
          color: 0x9dffb8,
          wireframe: true,
          transparent: true,
          opacity: 0.3,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      shieldWire.position.y = 0.7;
      shieldWire.visible = false;
      group.add(shieldMesh, shieldWire);
    }

    group.scale.setScalar(scale);
    return { group, turret, body, mats, accent, scale, core, coreMat, shield: shieldMesh, shieldWire };
  }

  private syncTanks(sim: GameSim): void {
    const seen = new Set<number>();
    for (const tank of sim.tanks) {
      if (!tank.alive) continue;
      seen.add(tank.id);
      let view = this.tankViews.get(tank.id);
      if (!view) {
        view = this.createTank(tank.kind, tank.team === 'player');
        this.tankViews.set(tank.id, view);
        this.tanksGroup.add(view.group);
      }
      const level = sim.level;
      // Hull pose + terrain tilt
      const fwd = forwardOf(tank.yaw);
      const rightX = Math.cos(tank.yaw);
      const rightZ = -Math.sin(tank.yaw);
      const half = 0.85 * view.scale;
      const hFront = terrainHeightAt(level, tank.x + fwd.x * half, tank.z + fwd.z * half);
      const hBack = terrainHeightAt(level, tank.x - fwd.x * half, tank.z - fwd.z * half);
      const hRight = terrainHeightAt(level, tank.x + rightX * half, tank.z + rightZ * half);
      const hLeft = terrainHeightAt(level, tank.x - rightX * half, tank.z - rightZ * half);
      const pitch = clamp(Math.atan2(hFront - hBack, half * 2), -0.42, 0.42);
      const roll = clamp(Math.atan2(hRight - hLeft, half * 2), -0.42, 0.42);
      view.group.position.set(tank.x, tank.y, tank.z);
      view.group.rotation.y = tank.yaw;
      view.group.rotation.x = pitch;
      view.group.rotation.z = roll;
      view.turret.rotation.y = tank.turretYaw - tank.yaw;

      // Blink while invulnerable
      const blinking = tank.invuln > 0 && Math.floor(this.time * 13) % 2 === 0;
      view.group.visible = !blinking;

      // Hit flash
      const flash = clamp(tank.hitFlash / 0.18, 0, 1);
      for (const entry of view.mats) {
        if (flash > 0.02) {
          entry.mat.emissive.setRGB(1, 1, 1);
          entry.mat.emissiveIntensity = entry.intensity + flash * 2.6;
        } else {
          entry.mat.emissive.set(kindColor(tank.kind));
          entry.mat.emissiveIntensity = entry.intensity;
        }
      }

      if (view.coreMat && view.core) {
        view.core.rotation.y += 0.04;
        view.core.rotation.x += 0.02;
        const pulse = 0.75 + Math.sin(this.time * 6) * 0.25;
        if (tank.enraged) view.coreMat.color.setRGB(1, 0.35 + pulse * 0.2, 0.45);
        else view.coreMat.color.setRGB(0.85 + pulse * 0.15, 0.6 + pulse * 0.25, 1);
        view.core.scale.setScalar(1 + (tank.enraged ? 0.25 : 0.1) * pulse);
      }
      if (view.shield && view.shieldWire) {
        const active = tank.shield > 0;
        view.shield.visible = active;
        view.shieldWire.visible = active;
        if (active) {
          view.shield.rotation.y += 0.01;
          view.shieldWire.rotation.y -= 0.018;
          const fade = tank.shield < 1.5 ? Math.abs(Math.sin(this.time * 16)) * 0.5 + 0.5 : 1;
          (view.shield.material as THREE.MeshBasicMaterial).opacity = 0.13 * fade;
          (view.shieldWire.material as THREE.MeshBasicMaterial).opacity = 0.3 * fade;
        }
      }
    }
    for (const [id, view] of this.tankViews) {
      if (!seen.has(id)) {
        this.tanksGroup.remove(view.group);
        disposeObject(view.group);
        this.tankViews.delete(id);
      }
    }
  }

  private syncShells(sim: GameSim): void {
    const seen = new Set<number>();
    for (const shell of sim.shells) {
      if (!shell.alive) continue;
      seen.add(shell.id);
      let view = this.shellViews.get(shell.id);
      if (!view) {
        const group = new THREE.Group();
        const coreMat = new THREE.MeshBasicMaterial({ color: shell.color });
        const core = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.62, 8), coreMat);
        core.rotation.x = Math.PI / 2;
        const glowMat = new THREE.MeshBasicMaterial({
          color: shell.color,
          transparent: true,
          opacity: 0.32,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        const glow = new THREE.Mesh(new THREE.SphereGeometry(0.36, 10, 8), glowMat);
        group.add(core, glow);
        const scale = shell.big ? 1.75 : 1;
        group.scale.setScalar(scale);
        this.shellsGroup.add(group);
        view = { group, core, glow, glowMat, coreMat, lastX: shell.x, lastZ: shell.z };
        this.shellViews.set(shell.id, view);
      }
      view.group.position.set(shell.x, shell.y, shell.z);
      const tx = shell.x + shell.vx * 0.2;
      const ty = shell.y + shell.vy * 0.2;
      const tz = shell.z + shell.vz * 0.2;
      view.group.lookAt(tx, ty, tz);
      view.coreMat.color.set(shell.color);
      view.glowMat.color.set(shell.color);

      // Trail particles
      if (shell.team === 'player' || shell.big || Math.random() < 0.55) {
        const [r, g, b] = hexToRgb(shell.color);
        this.particles.emit(shell.x, shell.y, shell.z, 1, r, g, b, 0.1, 0.5, 0.2, 0.36, {
          upBias: 0,
          spread: 2,
          gravity: 0.2,
          drag: 2.2,
        });
      }
    }
    for (const [id, view] of this.shellViews) {
      if (!seen.has(id)) {
        this.shellsGroup.remove(view.group);
        disposeObject(view.group);
        this.shellViews.delete(id);
      }
    }
  }

  private syncItems(sim: GameSim): void {
    const seen = new Set<number>();
    for (const item of sim.items) {
      seen.add(item.id);
      let view = this.itemViews.get(item.id);
      const info = POWER_INFO[item.kind as PowerKind] ?? POWER_INFO.triple;
      if (!view) {
        const group = new THREE.Group();
        const gemMat = new THREE.MeshBasicMaterial({ color: info.color });
        const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.52, 0), gemMat);
        gem.position.y = 1.15;
        const ringMat = new THREE.MeshBasicMaterial({
          color: info.color,
          transparent: true,
          opacity: 0.85,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.85, 1.05, 30), ringMat);
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.09;
        const beamMat = new THREE.MeshBasicMaterial({
          color: info.color,
          transparent: true,
          opacity: 0.22,
          depthWrite: false,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
        });
        const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.62, 5.2, 16, 1, true), beamMat);
        beam.position.y = 2.6;
        group.add(gem, ring, beam);
        this.itemsGroup.add(group);
        view = { group, gem, gemMat, ring, beam, beamMat, ringMat };
        this.itemViews.set(item.id, view);
      }
      const groundY = terrainHeightAt(sim.level, item.x, item.z);
      view.group.position.set(item.x, groundY, item.z);
      view.gem.rotation.y = this.time * 2.2;
      view.gem.position.y = 1.15 + Math.sin(this.time * 3 + item.id) * 0.14;
      const urgent = item.life < 4 && Math.floor(this.time * 10) % 2 === 0;
      view.group.visible = !urgent;
      const sc = 1 + Math.sin(this.time * 5 + item.id) * 0.08;
      view.ring.scale.setScalar(sc);
    }
    for (const [id, view] of this.itemViews) {
      if (!seen.has(id)) {
        this.itemsGroup.remove(view.group);
        disposeObject(view.group);
        this.itemViews.delete(id);
      }
    }
  }

  private syncMines(sim: GameSim): void {
    const seen = new Set<number>();
    for (const mine of sim.mines) {
      seen.add(mine.id);
      let view = this.mineViews.get(mine.id);
      if (!view) {
        const group = new THREE.Group();
        const base = new THREE.Mesh(
          new THREE.CylinderGeometry(0.52, 0.62, 0.16, 14),
          new THREE.MeshStandardMaterial({ color: 0x24172e, roughness: 0.5, metalness: 0.5 }),
        );
        base.position.y = 0.08;
        const ringMat = new THREE.MeshBasicMaterial({
          color: 0xff5c3d,
          transparent: true,
          opacity: 0.9,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.78, 26), ringMat);
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.19;
        const radiusMat = new THREE.MeshBasicMaterial({
          color: 0xff3d2e,
          transparent: true,
          opacity: 0.24,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        const radiusRing = new THREE.Mesh(
          new THREE.RingGeometry(MINE_RADIUS - 0.12, MINE_RADIUS, 44),
          radiusMat,
        );
        radiusRing.rotation.x = -Math.PI / 2;
        radiusRing.position.y = 0.1;
        const light = new THREE.PointLight(0xff5c3d, 6, 6, 2);
        light.position.y = 0.8;
        group.add(base, ring, radiusRing, light);
        this.minesGroup.add(group);
        view = { group, ring, ringMat, radiusRing, radiusMat, light };
        this.mineViews.set(mine.id, view);
      }
      const groundY = terrainHeightAt(sim.level, mine.x, mine.z);
      view.group.position.set(mine.x, groundY, mine.z);
      const urgency = 1 - clamp(mine.timer / Math.max(0.01, mine.fuse), 0, 1);
      const blink = Math.abs(Math.sin(this.time * (5 + urgency * 18)));
      view.ringMat.opacity = 0.35 + blink * 0.65;
      view.radiusMat.opacity = 0.14 + blink * 0.14 + urgency * 0.18;
      view.light.intensity = 3 + blink * 6;
      view.ring.scale.setScalar(0.9 + urgency * 0.35);
    }
    for (const [id, view] of this.mineViews) {
      if (!seen.has(id)) {
        this.minesGroup.remove(view.group);
        disposeObject(view.group);
        this.mineViews.delete(id);
      }
    }
  }

  private syncPortals(sim: GameSim): void {
    for (const portal of this.portals) portal.group.visible = false;
    const queue = sim.spawnQueue;
    for (let i = 0; i < queue.length && i < this.portals.length; i++) {
      const order = queue[i];
      const portal = this.portals[i];
      const groundY = terrainHeightAt(sim.level, order.x, order.z);
      portal.group.position.set(order.x, groundY, order.z);
      portal.group.visible = true;
      const color = enemyColor(order.kind);
      portal.beamMat.color.set(color);
      portal.ringMat.color.set(color);
      const f = 1 - clamp(order.delay / Math.max(0.01, order.total), 0, 1);
      const pulse = 0.5 + 0.5 * Math.sin(this.time * 10 + i);
      portal.beamMat.opacity = 0.2 + f * 0.35 + pulse * 0.1;
      portal.ringMat.opacity = 0.55 + pulse * 0.35;
      portal.ring.scale.setScalar(0.8 + pulse * 0.25 + f * 0.3);
      portal.beam.rotation.y = this.time * 1.5 + i;
    }
  }

  private syncTelegraphs(sim: GameSim): void {
    let used = 0;
    for (const tank of sim.tanks) {
      if (!tank.alive || tank.team === 'player' || used >= this.telegraphs.length) continue;
      if (!tank.aiming || tank.aimTimer <= 0) continue;
      const tele = this.telegraphs[used];
      used++;
      const fwd = forwardOf(tank.turretYaw);
      const muzzle = new THREE.Vector3(tank.x + fwd.x * 1.5, tank.y + 0.92, tank.z + fwd.z * 1.5);
      const target = new THREE.Vector3(tank.aimX, tank.aimY, tank.aimZ);
      const pos = tele.line.geometry.attributes.position as THREE.BufferAttribute;
      pos.setXYZ(0, muzzle.x, muzzle.y, muzzle.z);
      pos.setXYZ(1, target.x, target.y, target.z);
      pos.needsUpdate = true;
      const color = tank.kind === 'boss' ? 0xff7ad9 : tank.kind === 'bomber' ? 0xff9f43 : 0xff5c7a;
      tele.lineMat.color.setHex(color);
      const pulse = 0.6 + 0.4 * Math.sin(this.time * 26);
      tele.lineMat.opacity = 0.3 + pulse * 0.4;
      tele.line.visible = true;
      tele.ring.visible = true;
      tele.ring.position.set(tank.aimX, tank.aimY + 0.15, tank.aimZ);
      tele.ringMat.color.setHex(color);
      tele.ringMat.opacity = 0.45 + pulse * 0.4;
      tele.ring.scale.setScalar(0.85 + pulse * 0.18);
    }
    for (let i = used; i < this.telegraphs.length; i++) {
      this.telegraphs[i].line.visible = false;
      this.telegraphs[i].ring.visible = false;
    }
  }

  private syncReticle(sim: GameSim): void {
    const p = sim.player;
    if (!p.alive) {
      this.reticleGroup.visible = false;
      this.aimLine.visible = false;
      return;
    }
    this.reticleGroup.visible = true;
    const pulse = 1 + Math.sin(this.time * 5) * 0.08;
    this.reticleRing.position.set(p.aimPointX, p.aimPointY + 0.16, p.aimPointZ);
    this.reticleRing.scale.setScalar((p.manualAim ? 1.25 : 1.0) * pulse);
    this.reticleMat.color.set(p.manualAim ? 0xb8fbff : 0x6fe6ff);
    this.reticleDot.position.set(p.aimPointX, p.aimPointY + 0.2, p.aimPointZ);
    this.reticleGroup.visible = true;

    // Subtle barrel → target guide line
    const fwd = forwardOf(p.turretYaw);
    const pos = this.aimLine.geometry.attributes.position as THREE.BufferAttribute;
    pos.setXYZ(0, p.x + fwd.x * 1.9, p.y + 0.95, p.z + fwd.z * 1.9);
    pos.setXYZ(1, p.aimPointX, p.aimPointY + 0.2, p.aimPointZ);
    pos.needsUpdate = true;
    this.aimLine.visible = true;
    this.aimLineMat.opacity = p.manualAim ? 0.2 : 0.1;
  }

  private syncObstacles(sim: GameSim): void {
    for (const obstacle of sim.obstacles as Obstacle[]) {
      const view = this.obstacleViews.get(obstacle.id);
      if (view) view.group.visible = obstacle.alive;
    }
  }

  // ---------------------------------------------------------------- camera

  private updateChaseCamera(sim: GameSim, dt: number): void {
    const p = sim.player;
    const snap = this.needSnap || this.lastSimLevel !== sim.levelIndex;
    if (snap) {
      this.camYaw = p.yaw;
      this.lastSimLevel = sim.levelIndex;
      this.camPos.set(
        p.x + Math.sin(p.yaw) * 8.1,
        p.y + 3.65,
        p.z + Math.cos(p.yaw) * 8.1,
      );
      this.camLook.set(p.x - Math.sin(p.yaw) * 2.7, p.y + 1.35, p.z - Math.cos(p.yaw) * 2.7);
    }
    const follow = snap ? 1 : 1 - Math.exp(-dt * 4.8);
    this.camYaw += angleDiff(this.camYaw, p.yaw) * follow;

    const back = forwardOf(this.camYaw);
    const dist = 7.7 + clamp(Math.abs(p.speed) / 9.2, 0, 1) * 0.85;
    const height = 3.3;
    const desiredX = p.x - back.x * dist;
    const desiredZ = p.z - back.z * dist;
    const floor = terrainHeightAt(sim.level, desiredX, desiredZ);
    const desiredY = Math.max(p.y + height, floor + 1.35);
    this.camPos.x = damp(this.camPos.x, desiredX, 6.2, dt);
    this.camPos.y = damp(this.camPos.y, desiredY, 6.2, dt);
    this.camPos.z = damp(this.camPos.z, desiredZ, 6.2, dt);

    const lookFwd = forwardOf(p.yaw);
    const lookX = p.x + lookFwd.x * 2.6;
    const lookY = p.y + 1.35;
    const lookZ = p.z + lookFwd.z * 2.6;
    this.camLook.x = damp(this.camLook.x, lookX, 9, dt);
    this.camLook.y = damp(this.camLook.y, lookY, 9, dt);
    this.camLook.z = damp(this.camLook.z, lookZ, 9, dt);

    let shakeX = 0;
    let shakeY = 0;
    if (!this.reducedMotion && this.screenShake && this.shake > 0.001) {
      shakeX = (Math.random() - 0.5) * this.shake;
      shakeY = (Math.random() - 0.5) * this.shake * 0.7;
    }

    this.camera.position.set(this.camPos.x + shakeX, this.camPos.y + shakeY, this.camPos.z);
    this.camera.lookAt(this.camLook.x + shakeX * 0.4, this.camLook.y + shakeY * 0.4, this.camLook.z);

    const speedNorm = clamp(Math.abs(p.speed) / 9.2, 0, 1);
    const targetFov = 62 + speedNorm * 2.2 + (this.reducedMotion ? 0 : this.fovKick);
    this.camera.fov = damp(this.camera.fov, targetFov, 9, dt);
    this.camera.updateProjectionMatrix();

    this.playerLight.position.set(p.x, p.y + 3.2, p.z);
    this.playerLight.intensity = 16 + Math.sin(this.time * 4) * 3;
    this.needSnap = false;
  }

  private updateOrbitCamera(dt: number): void {
    const angle = this.time * 0.085 + 0.7;
    const radius = 34;
    const desiredX = Math.sin(angle) * radius;
    const desiredY = 16.5 + Math.sin(this.time * 0.2) * 1.2;
    const desiredZ = Math.cos(angle) * radius;
    this.camPos.x = damp(this.camPos.x, desiredX, 2.2, dt);
    this.camPos.y = damp(this.camPos.y, desiredY, 2.2, dt);
    this.camPos.z = damp(this.camPos.z, desiredZ, 2.2, dt);
    this.camLook.x = damp(this.camLook.x, 0, 3, dt);
    this.camLook.y = damp(this.camLook.y, 1.2, 3, dt);
    this.camLook.z = damp(this.camLook.z, 0, 3, dt);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
    this.camera.fov = damp(this.camera.fov, 56, 4, dt);
    this.camera.updateProjectionMatrix();
    this.playerLight.intensity = 0;
  }

  // ------------------------------------------------------------- public API

  pickGroundPoint(level: MissionDef, ndcX: number, ndcY: number): { x: number; z: number } | null {
    const origin = this.camera.position.clone();
    const dir = new THREE.Vector3(ndcX, ndcY, 0.5).unproject(this.camera).sub(origin).normalize();
    const hw = level.width / 2 - 0.8;
    const hd = level.depth / 2 - 0.8;
    let prevT = 0.6;
    let prevInside = false;
    let prevY = 0;
    let prevH = 0;
    for (let t = 0.6; t < 110; t += 0.35) {
      const x = origin.x + dir.x * t;
      const y = origin.y + dir.y * t;
      const z = origin.z + dir.z * t;
      const inside = x >= -hw && x <= hw && z >= -hd && z <= hd;
      if (inside) {
        const h = terrainHeightAt(level, x, z);
        if (y <= h + 0.04) {
          // Bisect between previous and current sample for a precise ground hit.
          let lo = prevInside ? prevT : t;
          let hi = t;
          for (let i = 0; i < 7; i++) {
            const mid = (lo + hi) / 2;
            const mx = origin.x + dir.x * mid;
            const my = origin.y + dir.y * mid;
            const mz = origin.z + dir.z * mid;
            if (my <= terrainHeightAt(level, mx, mz)) hi = mid;
            else lo = mid;
          }
          const hx = origin.x + dir.x * hi;
          const hz = origin.z + dir.z * hi;
          return { x: clamp(hx, -hw, hw), z: clamp(hz, -hd, hd) };
        }
        prevY = y;
        prevH = h;
      } else if (prevInside) {
        // Left the arena mid-flight; clamp the crossing point.
        return { x: clamp(origin.x + dir.x * prevT, -hw, hw), z: clamp(origin.z + dir.z * prevT, -hd, hd) };
      }
      prevInside = inside;
      prevT = t;
    }
    void prevY;
    void prevH;
    // Fallback: intersect the y = 0 plane, clamped to the arena.
    if (dir.y < -0.01) {
      const t = -origin.y / dir.y;
      if (t > 0 && t < 200) {
        return {
          x: clamp(origin.x + dir.x * t, -hw, hw),
          z: clamp(origin.z + dir.z * t, -hd, hd),
        };
      }
    }
    const far = 16;
    return {
      x: clamp(origin.x + dir.x * far, -hw, hw),
      z: clamp(origin.z + dir.z * far, -hd, hd),
    };
  }

  update(dt: number): void {
    if (this.contextLost) return;
    this.pendingDt = clamp(dt, 0, 0.05);
    this.time += this.pendingDt;
    this.particles.update(this.pendingDt);
    this.rings.update(this.pendingDt);
    const decay = Math.exp(-this.pendingDt * 6.5);
    this.shake *= decay;
    this.fovKick *= Math.exp(-this.pendingDt * 8);
    this.flash *= Math.exp(-this.pendingDt * 5.5);
    this.hurt *= Math.exp(-this.pendingDt * 4.2);
    if (this.flash > 0.01) this.flashEl.style.opacity = this.flash.toFixed(3);
    else if (this.flashEl.style.opacity !== '0') this.flashEl.style.opacity = '0';
    if (this.hurt > 0.01) this.hurtEl.style.opacity = this.hurt.toFixed(3);
    else if (this.hurtEl.style.opacity !== '0') this.hurtEl.style.opacity = '0';
    // Animate hazard shaders
    this.envGroup.traverse((obj) => {
      const mat = (obj as THREE.Mesh).material as THREE.Material | undefined;
      if (mat instanceof THREE.ShaderMaterial && mat.uniforms.uTime) {
        mat.uniforms.uTime.value = this.time;
      }
    });
  }

  draw(sim: GameSim | null): void {
    if (this.contextLost) return;
    this.resizeIfNeeded();
    const dt = this.pendingDt;
    if (sim) {
      if (this.envMission !== sim.levelIndex) this.buildEnvironment(sim.level);
      this.syncObstacles(sim);
      this.syncTanks(sim);
      this.syncShells(sim);
      this.syncItems(sim);
      this.syncMines(sim);
      this.syncPortals(sim);
      this.syncTelegraphs(sim);
      this.syncReticle(sim);
      this.updateChaseCamera(sim, dt);
    } else {
      if (this.envMission < 0) this.buildEnvironment(getLevel(0));
      this.clearDynamic();
      this.updateOrbitCamera(dt);
    }
    this.webgl.render(this.scene, this.camera);
  }

  private lastW = 0;
  private lastH = 0;
  private resizeIfNeeded(): void {
    const w = this.stage.clientWidth;
    const h = this.stage.clientHeight;
    if (w > 0 && h > 0 && (w !== this.lastW || h !== this.lastH)) {
      this.lastW = w;
      this.lastH = h;
      this.resize();
    }
  }

  drawBanner(text: string, scale: number, alpha: number, color: string, subtitle?: string): void {
    const visible = alpha > 0.01 && text.length > 0;
    this.bannerEl.style.display = visible ? 'block' : 'none';
    if (visible) {
      if (this.bannerEl.textContent !== text) this.bannerEl.textContent = text;
      this.bannerEl.style.opacity = String(Math.min(1, alpha));
      this.bannerEl.style.transform = `translate(-50%, -50%) scale(${scale.toFixed(3)})`;
      this.bannerEl.style.color = color;
      this.bannerEl.style.textShadow = `0 0 34px ${color}, 0 8px 0 rgba(4, 8, 28, 0.4)`;
    }
    const showSub = visible && !!subtitle;
    this.bannerSubEl.style.display = showSub ? 'block' : 'none';
    if (showSub) {
      if (this.bannerSubEl.textContent !== subtitle) this.bannerSubEl.textContent = subtitle ?? '';
      this.bannerSubEl.style.opacity = String(Math.min(1, alpha));
      this.bannerSubEl.style.color = '#dff6ff';
    }
  }

  // ---------------------------------------------------------------- events

  onEvents(events: SimEvent[], sim: GameSim | null): void {
    for (const ev of events) this.handleEvent(ev, sim);
  }

  private burst(x: number, y: number, z: number, color: string, count: number, speed: number, size: number, life = 0.5): void {
    const [r, g, b] = hexToRgb(color);
    this.particles.emit(x, y, z, count, r, g, b, speed * 0.35, speed, life, size, {
      upBias: 0.4,
      spread: 1,
      gravity: 8,
      drag: 0.8,
      floorY: 0.05,
      radius: 0.25,
    });
  }

  private handleEvent(ev: SimEvent, sim: GameSim | null): void {
    switch (ev.type) {
      case 'shoot': {
        const color = ev.team === 'player' ? '#9beeff' : ev.kind === 'boss' ? '#e6b3ff' : ev.kind === 'scout' ? '#ffe066' : '#ffb35c';
        this.burst(ev.x, ev.y, ev.z, color, ev.big ? 18 : 10, ev.big ? 10 : 7, ev.big ? 0.34 : 0.22, 0.22);
        this.rings.spawn(ev.x, ev.y, ev.z, color, 0.15, ev.big ? 1.3 : 0.75, 0.22, false);
        if (ev.team === 'player' && !this.reducedMotion) {
          this.fovKick = Math.min(4.5, this.fovKick + (ev.big ? 2.4 : 1.1));
          this.shake = Math.max(this.shake, ev.big ? 0.22 : 0.09);
        }
        break;
      }
      case 'enemyAim': {
        const color = ev.kind === 'boss' ? '#ff7ad9' : '#ff5c7a';
        this.rings.spawn(ev.tx, ev.ty + 0.12, ev.tz, color, 0.35, 1.55, Math.max(0.25, ev.duration), true);
        break;
      }
      case 'bulletImpact': {
        const color = ev.steel ? '#ffe066' : '#9beeff';
        this.burst(ev.x, ev.y, ev.z, color, ev.steel ? 14 : 8, ev.steel ? 8 : 5, ev.steel ? 0.24 : 0.18, 0.32);
        this.rings.spawn(ev.x, ev.y, ev.z, color, 0.12, ev.steel ? 1.1 : 0.75, 0.24, !ev.steel);
        break;
      }
      case 'tankHit': {
        const color = ev.shielded ? '#6cff8f' : '#ffffff';
        this.burst(ev.x, ev.y, ev.z, color, 16, 8, 0.24, 0.36);
        this.rings.spawn(ev.x, ev.y, ev.z, color, 0.3, 1.5, 0.3, false);
        break;
      }
      case 'playerHurt': {
        this.burst(ev.x, ev.y, ev.z, '#ff4f6d', 26, 9, 0.28, 0.5);
        this.rings.spawn(ev.x, ev.y + 0.2, ev.z, '#ff4f6d', 0.5, 3.0, 0.4, true);
        this.hurt = 1;
        this.flash = Math.max(this.flash, 0.35);
        if (!this.reducedMotion && this.screenShake) this.shake = Math.max(this.shake, 0.55);
        break;
      }
      case 'tankDestroyed': {
        const base = kindColor(ev.kind);
        const big = ev.kind === 'boss';
        this.burst(ev.x, ev.y + 0.4, ev.z, base, big ? 60 : 30, big ? 16 : 11, big ? 0.42 : 0.32, big ? 1.0 : 0.72);
        this.burst(ev.x, ev.y + 0.4, ev.z, '#ffd8a8', big ? 34 : 16, big ? 12 : 8, big ? 0.34 : 0.26, 0.6);
        this.rings.spawn(ev.x, ev.y + 0.25, ev.z, base, 0.4, big ? 7.5 : 4.2, big ? 0.7 : 0.5, true);
        if (big) {
          this.rings.spawn(ev.x, ev.y + 0.25, ev.z, '#ffffff', 0.3, 5.5, 0.55, true);
          this.flash = Math.max(this.flash, 0.55);
          if (!this.reducedMotion && this.screenShake) this.shake = Math.max(this.shake, 0.7);
        } else if (!this.reducedMotion && this.screenShake) {
          const distSq = sim ? (ev.x - sim.player.x) ** 2 + (ev.z - sim.player.z) ** 2 : 400;
          this.shake = Math.max(this.shake, clamp(0.3 - distSq * 0.0004, 0, 0.3));
        }
        if (ev.team === 'enemy' && ev.points > 0) {
          this.spawnFloat(`+${ev.points}${ev.mult > 1 ? ` ×${ev.mult}` : ''}`, ev.x, ev.y + 1.8, ev.z, base);
        }
        break;
      }
      case 'obstacleDestroyed': {
        this.burst(ev.x, ev.y + 0.3, ev.z, ev.kind === 'crate' ? '#ffb347' : '#9fb8ff', 26, 9, 0.28, 0.6);
        this.rings.spawn(ev.x, ev.y + 0.1, ev.z, '#ffd27a', 0.4, 2.4, 0.4, true);
        break;
      }
      case 'itemSpawned': {
        const color = POWER_INFO[ev.kind].color;
        this.burst(ev.x, ev.y + 1.2, ev.z, color, 22, 6, 0.24, 0.6);
        this.rings.spawn(ev.x, ev.y + 0.12, ev.z, color, 0.3, 2.4, 0.55, true);
        break;
      }
      case 'pickup': {
        const color = POWER_INFO[ev.kind].color;
        this.burst(ev.x, ev.y + 0.8, ev.z, color, 26, 7, 0.24, 0.55);
        this.rings.spawn(ev.x, ev.y + 0.1, ev.z, color, 0.4, 2.2, 0.45, true);
        this.spawnFloat(POWER_INFO[ev.kind].name, ev.x, ev.y + 2.0, ev.z, color);
        break;
      }
      case 'mineDropped': {
        this.rings.spawn(ev.x, ev.y + 0.12, ev.z, '#ff5c3d', 0.25, 1.3, 0.3, true);
        break;
      }
      case 'mineExploded': {
        this.burst(ev.x, ev.y + 0.3, ev.z, '#ff8a3d', 40, 13, 0.34, 0.72);
        this.burst(ev.x, ev.y + 0.3, ev.z, '#fff0c2', 18, 9, 0.28, 0.5);
        this.rings.spawn(ev.x, ev.y + 0.15, ev.z, '#ff8a3d', 0.5, MINE_RADIUS + 0.7, 0.45, true);
        const dist = sim ? Math.hypot(ev.x - sim.player.x, ev.z - sim.player.z) : 99;
        if (!this.reducedMotion && this.screenShake && dist < 12) {
          this.shake = Math.max(this.shake, (1 - dist / 12) * 0.45);
        }
        break;
      }
      case 'bossEnraged': {
        this.flash = Math.max(this.flash, 0.5);
        this.rings.spawn(ev.x, ev.y + 0.2, ev.z, '#ff5c7a', 0.6, 8, 0.7, true);
        this.burst(ev.x, ev.y + 1, ev.z, '#ff7ad9', 46, 13, 0.36, 0.9);
        if (!this.reducedMotion && this.screenShake) this.shake = Math.max(this.shake, 0.5);
        break;
      }
      case 'bossBarrage': {
        this.flash = Math.max(this.flash, 0.32);
        this.rings.spawn(ev.x, ev.y + 0.2, ev.z, '#c77dff', 0.6, 6, 0.55, true);
        this.burst(ev.x, ev.y + 0.8, ev.z, '#e6b3ff', 24, 10, 0.3, 0.5);
        break;
      }
      case 'enemySpawn': {
        const color = enemyColor(ev.kind);
        const y = terrainHeightAt(sim ? sim.level : getLevel(0), ev.x, ev.z);
        this.rings.spawn(ev.x, y + 0.1, ev.z, color, 2.6, 0.4, Math.max(0.3, ev.duration), true);
        break;
      }
      case 'enemySpawned': {
        const color = enemyColor(ev.kind);
        const y = terrainHeightAt(sim ? sim.level : getLevel(0), ev.x, ev.z);
        this.burst(ev.x, y + 0.8, ev.z, color, 20, 7, 0.26, 0.55);
        this.rings.spawn(ev.x, y + 0.12, ev.z, color, 0.4, 2.4, 0.45, true);
        break;
      }
      case 'waveStart': {
        if (sim) {
          const p = sim.player;
          this.rings.spawn(p.x, p.y + 0.1, p.z, ev.boss ? '#c77dff' : '#35e0ff', 0.6, 4.0, 0.7, true);
        }
        break;
      }
      case 'waveClear': {
        const p = sim?.player;
        if (p) {
          this.burst(p.x, p.y + 1.2, p.z, '#8dffb0', 26, 8, 0.26, 0.75);
          this.rings.spawn(p.x, p.y + 0.12, p.z, '#8dffb0', 0.5, 4.4, 0.65, true);
          if (ev.bonus > 0) this.spawnFloat(`WAVE CLEAR +${ev.bonus}`, p.x, p.y + 2.4, p.z, '#8dffb0', 1.15);
        }
        break;
      }
      case 'levelWon': {
        if (sim) {
          const p = sim.player;
          this.rings.spawn(p.x, p.y + 0.15, p.z, '#35e0ff', 0.6, 6, 0.9, true);
          this.burst(p.x, p.y + 1.4, p.z, '#8dffb0', 50, 11, 0.3, 0.9);
        }
        break;
      }
      case 'levelLost':
      case 'combo':
        break;
      default:
        break;
    }
  }

  private spawnFloat(text: string, x: number, y: number, z: number, color: string, weight = 1): void {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    if (v.z > 1 || v.z < -1) return;
    const sx = (v.x * 0.5 + 0.5) * this.stage.clientWidth;
    const sy = (-v.y * 0.5 + 0.5) * this.stage.clientHeight;
    if (sx < -60 || sx > this.stage.clientWidth + 60 || sy < -40 || sy > this.stage.clientHeight + 40) return;
    const el = document.createElement('div');
    el.className = 'fx-float fx-float-3d';
    el.textContent = text;
    el.style.color = color;
    el.style.fontSize = `${Math.round(clamp(20 * weight, 18, 34))}px`;
    el.style.left = `${sx}px`;
    el.style.top = `${sy}px`;
    this.fxLayer.appendChild(el);
    window.setTimeout(() => el.remove(), 1000);
  }
}

// Re-export for tests / QA helpers that inspect canvas anchors.
export type { WorldTheme };