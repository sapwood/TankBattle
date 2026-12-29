import * as THREE from 'three';
import { ARENA_D, ARENA_W, toWorldX, toWorldZ, WORLD_SCALE } from './coords';

// ----------------------------------------------------------- particle field

interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  r: number;
  g: number;
  b: number;
  gravity: number;
  drag: number;
}

const MAX_PARTICLES = 700;
const particleColor = new THREE.Color();

const particleVertex = /* glsl */ `
  attribute float aSize;
  attribute vec3 aColor;
  varying vec3 vColor;
  uniform float uScale;
  void main() {
    vColor = aColor;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uScale * (520.0 / max(1.0, -mv.z));
    gl_Position = projectionMatrix * mv;
  }
`;

const particleFragment = /* glsl */ `
  varying vec3 vColor;
  void main() {
    vec2 d = gl_PointCoord - vec2(0.5);
    float r = length(d);
    float a = smoothstep(0.5, 0.02, r);
    gl_FragColor = vec4(vColor, a);
  }
`;

export interface BurstOptions {
  y?: number;
  up?: number;
  spread?: number;
  gravity?: number;
  drag?: number;
  flat?: boolean;
}

export class ParticleField {
  readonly points: THREE.Points;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.ShaderMaterial;
  private readonly positions = new Float32Array(MAX_PARTICLES * 3);
  private readonly colors = new Float32Array(MAX_PARTICLES * 3);
  private readonly sizes = new Float32Array(MAX_PARTICLES);
  private particles: Particle[] = [];

  constructor(scene: THREE.Scene) {
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('aColor', new THREE.BufferAttribute(this.colors, 3));
    this.geometry.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1));
    this.material = new THREE.ShaderMaterial({
      vertexShader: particleVertex,
      fragmentShader: particleFragment,
      uniforms: { uScale: { value: 1 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.points.visible = false;
    scene.add(this.points);
  }

  setPixelRatio(ratio: number): void {
    this.material.uniforms.uScale.value = ratio;
  }

  clear(): void {
    this.particles = [];
    this.points.visible = false;
  }

  private push(p: Particle): void {
    if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
    this.particles.push(p);
  }

  /** Burst at a simulation-space position (pixels). */
  spawnBurst(
    simX: number,
    simY: number,
    color: THREE.Color | string,
    count: number,
    speedMin: number,
    speedMax: number,
    life: number,
    size: number,
    opts: BurstOptions = {},
  ): void {
    particleColor.set(color as THREE.ColorRepresentation);
    const cx = toWorldX(simX);
    const cz = toWorldZ(simY);
    const baseY = opts.y ?? 0.85;
    const up = opts.up ?? 1.6;
    const gravity = opts.gravity ?? -9;
    const drag = opts.drag ?? 1.6;
    const spread = opts.spread ?? 1;
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = (speedMin + Math.random() * (speedMax - speedMin)) * WORLD_SCALE;
      const l = life * (0.65 + Math.random() * 0.5);
      const shade = 0.72 + Math.random() * 0.45;
      this.push({
        x: cx + (Math.random() - 0.5) * 0.2 * spread,
        y: baseY + (Math.random() - 0.5) * 0.18,
        z: cz + (Math.random() - 0.5) * 0.2 * spread,
        vx: Math.cos(angle) * speed,
        vy: opts.flat ? (Math.random() - 0.5) * up : up * (0.35 + Math.random() * 0.9),
        vz: Math.sin(angle) * speed,
        life: l,
        maxLife: l,
        size: size * (0.7 + Math.random() * 0.6),
        r: Math.min(1.4, particleColor.r * shade),
        g: Math.min(1.4, particleColor.g * shade),
        b: Math.min(1.4, particleColor.b * shade),
        gravity,
        drag,
      });
    }
  }

  spawnConfetti(reducedMotion: boolean): void {
    const palette = ['#35e0ff', '#ff4fa3', '#ffd23f', '#6cff8f', '#c77dff', '#ffffff'];
    const count = reducedMotion ? 24 : 150;
    for (let i = 0; i < count; i++) {
      particleColor.set(palette[Math.floor(Math.random() * palette.length)]);
      const life = 2.0 + Math.random() * 1.4;
      this.push({
        x: toWorldX(Math.random() * 960),
        y: 9 + Math.random() * 6,
        z: toWorldZ(Math.random() * 540) - 1,
        vx: (Math.random() - 0.5) * 3.2,
        vy: -(2.4 + Math.random() * 2.8),
        vz: (Math.random() - 0.5) * 2.4,
        life,
        maxLife: life,
        size: 0.28 + Math.random() * 0.22,
        r: particleColor.r,
        g: particleColor.g,
        b: particleColor.b,
        gravity: -2.4,
        drag: 0.7,
      });
    }
  }

  update(dt: number): void {
    if (this.particles.length === 0) {
      this.points.visible = false;
      return;
    }
    let write = 0;
    const next: Particle[] = [];
    for (const p of this.particles) {
      p.life -= dt;
      if (p.life <= 0) continue;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vy += p.gravity * dt;
      const damp = Math.exp(-p.drag * dt);
      p.vx *= damp;
      p.vz *= damp;
      if (p.y < 0.05) {
        p.y = 0.05;
        p.vy = Math.abs(p.vy) * 0.35;
        p.vx *= 0.7;
        p.vz *= 0.7;
      }
      next.push(p);
    }
    this.particles = next;
    for (const p of this.particles) {
      const fade = Math.max(0, p.life / p.maxLife);
      const i3 = write * 3;
      this.positions[i3] = p.x;
      this.positions[i3 + 1] = p.y;
      this.positions[i3 + 2] = p.z;
      this.colors[i3] = p.r * fade;
      this.colors[i3 + 1] = p.g * fade;
      this.colors[i3 + 2] = p.b * fade;
      this.sizes[write] = p.size * (0.35 + 0.65 * fade);
      write++;
    }
    const posAttr = this.geometry.getAttribute('position') as THREE.BufferAttribute;
    const colAttr = this.geometry.getAttribute('aColor') as THREE.BufferAttribute;
    const sizeAttr = this.geometry.getAttribute('aSize') as THREE.BufferAttribute;
    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    sizeAttr.needsUpdate = true;
    this.geometry.setDrawRange(0, write);
    this.points.visible = write > 0;
  }
}

// ------------------------------------------------------------- shock rings

interface RingState {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  active: boolean;
  life: number;
  maxLife: number;
  startR: number;
  endR: number;
}

export class ShockRings {
  private rings: RingState[] = [];
  private cursor = 0;

  constructor(scene: THREE.Scene) {
    const baseGeo = new THREE.RingGeometry(0.86, 1.0, 48).rotateX(-Math.PI / 2);
    for (let i = 0; i < 10; i++) {
      const material = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(baseGeo, material);
      mesh.position.y = 0.07;
      mesh.visible = false;
      scene.add(mesh);
      this.rings.push({
        mesh,
        material,
        active: false,
        life: 0,
        maxLife: 1,
        startR: 0.2,
        endR: 2,
      });
    }
  }

  /** Radii are in simulation pixels (matched to the 2D renderer numbers). */
  spawn(simX: number, simY: number, color: THREE.ColorRepresentation, startRadius: number, endRadius: number, life: number): void {
    const ring = this.rings[this.cursor % this.rings.length];
    this.cursor++;
    ring.active = true;
    ring.life = life;
    ring.maxLife = life;
    ring.startR = startRadius * WORLD_SCALE;
    ring.endR = endRadius * WORLD_SCALE;
    ring.material.color.set(color);
    ring.mesh.position.x = toWorldX(simX);
    ring.mesh.position.z = toWorldZ(simY);
    ring.mesh.scale.setScalar(ring.startR);
    ring.material.opacity = 0.85;
    ring.mesh.visible = true;
  }

  update(dt: number): void {
    for (const ring of this.rings) {
      if (!ring.active) continue;
      ring.life -= dt;
      if (ring.life <= 0) {
        ring.active = false;
        ring.mesh.visible = false;
        continue;
      }
      const t = 1 - ring.life / ring.maxLife;
      const eased = 1 - (1 - t) * (1 - t);
      ring.mesh.scale.setScalar(ring.startR + (ring.endR - ring.startR) * eased);
      ring.material.opacity = (1 - t) * 0.8;
    }
  }

  clear(): void {
    for (const ring of this.rings) {
      ring.active = false;
      ring.mesh.visible = false;
    }
  }
}

// ------------------------------------------------------------ flash lights

interface FlashState {
  light: THREE.PointLight;
  active: boolean;
  life: number;
  maxLife: number;
  intensity: number;
}

export class FlashLights {
  private flashes: FlashState[] = [];
  private cursor = 0;

  constructor(scene: THREE.Scene) {
    for (let i = 0; i < 3; i++) {
      const light = new THREE.PointLight(0xffffff, 0, 26, 2);
      light.position.y = 2;
      light.visible = false;
      scene.add(light);
      this.flashes.push({ light, active: false, life: 0, maxLife: 1, intensity: 0 });
    }
  }

  spawn(simX: number, simY: number, color: THREE.ColorRepresentation, intensity: number, duration: number, y = 2): void {
    const flash = this.flashes[this.cursor % this.flashes.length];
    this.cursor++;
    flash.active = true;
    flash.life = duration;
    flash.maxLife = duration;
    flash.intensity = intensity;
    flash.light.color.set(color);
    flash.light.position.set(toWorldX(simX), y, toWorldZ(simY));
    flash.light.intensity = intensity;
    flash.light.visible = true;
  }

  update(dt: number): void {
    for (const f of this.flashes) {
      if (!f.active) continue;
      f.life -= dt;
      if (f.life <= 0) {
        f.active = false;
        f.light.visible = false;
        continue;
      }
      const t = f.life / f.maxLife;
      f.light.intensity = f.intensity * t * t;
    }
  }

  clear(): void {
    for (const f of this.flashes) {
      f.active = false;
      f.light.visible = false;
      f.light.intensity = 0;
    }
  }
}

export const ARENA_BOUNDS = { halfW: ARENA_W / 2, halfD: ARENA_D / 2 };
