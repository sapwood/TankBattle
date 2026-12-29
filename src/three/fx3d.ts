import * as THREE from 'three';

interface Particle {
  life: number;
  maxLife: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  drag: number;
  size0: number;
  size1: number;
  r: number;
  g: number;
  b: number;
  floorY: number;
}

const MAX_PARTICLES = 900;

/** Additive point-sprite particle pool in world units. */
export class ParticleSystem {
  readonly points: THREE.Points;
  private readonly positions = new Float32Array(MAX_PARTICLES * 3);
  private readonly colors = new Float32Array(MAX_PARTICLES * 3);
  private readonly sizes = new Float32Array(MAX_PARTICLES);
  private readonly items: Particle[] = [];
  private cursor = 0;
  private readonly material: THREE.ShaderMaterial;

  constructor() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1));
    this.material = new THREE.ShaderMaterial({
      vertexShader: `
        attribute float aSize;
        varying vec3 vColor;
        uniform float uScale;
        void main() {
          vColor = color;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = aSize * uScale * 46.0 / max(1.0, -mv.z);
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        void main() {
          vec2 p = gl_PointCoord - 0.5;
          float d = length(p);
          if (d > 0.5) discard;
          float halo = smoothstep(0.5, 0.0, d);
          float core = smoothstep(0.2, 0.0, d);
          gl_FragColor = vec4(vColor, 1.0) * (halo * halo + core * 0.6);
        }
      `,
      uniforms: { uScale: { value: 1 } },
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 6;
  }

  setScale(scale: number): void {
    this.material.uniforms.uScale.value = scale;
  }

  reset(): void {
    this.items.length = 0;
    this.positions.fill(0);
    this.colors.fill(0);
    this.sizes.fill(0);
    this.syncAttributes();
  }

  /** Emits `count` particles. Colours are 0..1 RGB. */
  emit(
    x: number,
    y: number,
    z: number,
    count: number,
    r: number,
    g: number,
    b: number,
    speedMin: number,
    speedMax: number,
    life: number,
    size: number,
    opts: {
      upBias?: number;
      spread?: number;
      gravity?: number;
      drag?: number;
      sizeEnd?: number;
      floorY?: number;
      radius?: number;
    } = {},
  ): void {
    const upBias = opts.upBias ?? 0.5;
    const spread = opts.spread ?? 1;
    const gravity = opts.gravity ?? 6;
    const drag = opts.drag ?? 0.6;
    const sizeEnd = opts.sizeEnd ?? 0.08;
    const floorY = opts.floorY ?? -50;
    const radius = opts.radius ?? 0.2;
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const elev = (Math.random() - 0.5) * Math.PI * spread + upBias;
      const sp = speedMin + Math.random() * (speedMax - speedMin);
      const h = Math.cos(elev) * sp;
      const p: Particle = {
        life,
        maxLife: life,
        x: x + (Math.random() - 0.5) * radius * 2,
        y: y + (Math.random() - 0.5) * radius * 2,
        z: z + (Math.random() - 0.5) * radius * 2,
        vx: Math.cos(angle) * h,
        vy: Math.sin(elev) * sp,
        vz: Math.sin(angle) * h,
        gravity,
        drag,
        size0: size * (0.65 + Math.random() * 0.7),
        size1: sizeEnd,
        r,
        g,
        b,
        floorY,
      };
      if (this.items.length < MAX_PARTICLES) {
        this.items.push(p);
      } else {
        this.items[this.cursor % MAX_PARTICLES] = p;
        this.cursor++;
      }
    }
  }

  update(dt: number): void {
    const items = this.items;
    let alive = 0;
    for (let i = items.length - 1; i >= 0; i--) {
      const p = items[i];
      p.life -= dt;
      if (p.life <= 0) {
        items[i] = items[items.length - 1];
        items.pop();
        continue;
      }
      const damp = Math.max(0, 1 - p.drag * dt);
      p.vx *= damp;
      p.vz *= damp;
      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < p.floorY) {
        p.y = p.floorY;
        p.vy = Math.abs(p.vy) * 0.25;
      }
      alive++;
    }
    void alive;

    const pos = this.positions;
    const col = this.colors;
    const siz = this.sizes;
    const count = Math.min(items.length, MAX_PARTICLES);
    for (let i = 0; i < count; i++) {
      const p = items[i];
      const f = Math.max(0, p.life / p.maxLife);
      pos[i * 3] = p.x;
      pos[i * 3 + 1] = p.y;
      pos[i * 3 + 2] = p.z;
      const fade = f * f;
      col[i * 3] = p.r * fade;
      col[i * 3 + 1] = p.g * fade;
      col[i * 3 + 2] = p.b * fade;
      siz[i] = p.size1 + (p.size0 - p.size1) * f;
    }
    (this.points.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.points.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    (this.points.geometry.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
    this.points.geometry.setDrawRange(0, count);
  }

  private syncAttributes(): void {
    (this.points.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.points.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    (this.points.geometry.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
    this.points.geometry.setDrawRange(0, 0);
  }
}

interface Ring {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
  fromR: number;
  toR: number;
  active: boolean;
  flat: boolean;
}

/** Pooled additive shock rings lying parallel to the terrain. */
export class RingPool {
  readonly group = new THREE.Group();
  private readonly rings: Ring[] = [];

  constructor(count = 14) {
    const geo = new THREE.RingGeometry(0.82, 1, 48);
    for (let i = 0; i < count; i++) {
      const material = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(geo, material);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      mesh.renderOrder = 5;
      this.group.add(mesh);
      this.rings.push({ mesh, material, life: 0, maxLife: 1, fromR: 1, toR: 2, active: false, flat: true });
    }
  }

  spawn(
    x: number,
    y: number,
    z: number,
    colorHex: string,
    fromR: number,
    toR: number,
    duration: number,
    flat = true,
  ): void {
    const ring = this.rings.find((r) => !r.active) ?? this.rings[0];
    ring.active = true;
    ring.life = duration;
    ring.maxLife = duration;
    ring.fromR = fromR;
    ring.toR = toR;
    ring.flat = flat;
    ring.material.color.set(colorHex);
    ring.mesh.position.set(x, y, z);
    ring.mesh.visible = true;
    ring.mesh.scale.setScalar(fromR);
    ring.material.opacity = 0.9;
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
      const f = 1 - ring.life / ring.maxLife;
      ring.mesh.scale.setScalar(ring.fromR + (ring.toR - ring.fromR) * f);
      ring.material.opacity = (1 - f) * 0.9;
    }
  }

  reset(): void {
    for (const ring of this.rings) {
      ring.active = false;
      ring.mesh.visible = false;
    }
  }
}

export function hexToRgb(hex: string): [number, number, number] {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
}