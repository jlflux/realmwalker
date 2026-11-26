import * as THREE from 'three';

// ---------------------------------------------------------------- soft particles
const vert = /* glsl */ `
  attribute float size;
  attribute float alpha;
  attribute vec3 color;
  varying float vAlpha;
  varying vec3 vColor;
  uniform float uScale;
  void main() {
    vAlpha = alpha;
    vColor = color;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = size * uScale / -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;
const frag = /* glsl */ `
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float d = length(p);
    float a = smoothstep(0.5, 0.0, d);
    a = a * a;
    gl_FragColor = vec4(vColor * (1.0 + a * 0.6), a * vAlpha);
  }
`;

export function softPointsMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: vert,
    fragmentShader: frag,
    uniforms: { uScale: { value: 300 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

/** Fixed-size pool of CPU-simulated additive particles. */
export class ParticlePool {
  points: THREE.Points;
  private n: number;
  private pos: Float32Array;
  private vel: Float32Array;
  private col: Float32Array;
  private size: Float32Array;
  private alpha: Float32Array;
  private life: Float32Array;
  private maxLife: Float32Array;
  private grav: Float32Array;
  private baseSize: Float32Array;
  private drag: Float32Array;
  private cursor = 0;

  constructor(n = 2500) {
    this.n = n;
    this.pos = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    this.col = new Float32Array(n * 3);
    this.size = new Float32Array(n);
    this.alpha = new Float32Array(n);
    this.life = new Float32Array(n);
    this.maxLife = new Float32Array(n);
    this.grav = new Float32Array(n);
    this.baseSize = new Float32Array(n);
    this.drag = new Float32Array(n);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1));
    geo.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
    this.points = new THREE.Points(geo, softPointsMaterial());
    this.points.frustumCulled = false;
    this.points.renderOrder = 10;
  }

  emit(o: {
    pos: THREE.Vector3;
    vel?: THREE.Vector3;
    spread?: number;
    color: THREE.ColorRepresentation;
    size?: number;
    life?: number;
    gravity?: number;
    drag?: number;
    jitter?: number;
  }) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.n;
    const j = o.jitter ?? 0;
    this.pos[i * 3] = o.pos.x + (Math.random() - 0.5) * j;
    this.pos[i * 3 + 1] = o.pos.y + (Math.random() - 0.5) * j;
    this.pos[i * 3 + 2] = o.pos.z + (Math.random() - 0.5) * j;
    const sp = o.spread ?? 0;
    const v = o.vel ?? new THREE.Vector3();
    this.vel[i * 3] = v.x + (Math.random() - 0.5) * sp;
    this.vel[i * 3 + 1] = v.y + (Math.random() - 0.5) * sp;
    this.vel[i * 3 + 2] = v.z + (Math.random() - 0.5) * sp;
    const c = new THREE.Color(o.color);
    this.col[i * 3] = c.r;
    this.col[i * 3 + 1] = c.g;
    this.col[i * 3 + 2] = c.b;
    this.baseSize[i] = (o.size ?? 0.3) * (0.7 + Math.random() * 0.6);
    this.maxLife[i] = this.life[i] = (o.life ?? 0.8) * (0.7 + Math.random() * 0.6);
    this.grav[i] = o.gravity ?? 0;
    this.drag[i] = o.drag ?? 1.5;
  }

  burst(pos: THREE.Vector3, color: THREE.ColorRepresentation, count: number, speed = 3, opts: { size?: number; life?: number; gravity?: number; up?: number } = {}) {
    for (let k = 0; k < count; k++) {
      const dir = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).normalize().multiplyScalar(speed * (0.4 + Math.random() * 0.8));
      dir.y += opts.up ?? 0;
      this.emit({ pos, vel: dir, color, size: opts.size ?? 0.25, life: opts.life ?? 0.7, gravity: opts.gravity ?? -4, drag: 2, jitter: 0.1 });
    }
  }

  update(dt: number) {
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) {
        if (this.alpha[i] !== 0) {
          this.alpha[i] = 0;
          this.size[i] = 0;
        }
        continue;
      }
      this.life[i] -= dt;
      const k = Math.max(0, 1 - this.drag[i] * dt);
      this.vel[i * 3] *= k;
      this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * k + this.grav[i] * dt;
      this.vel[i * 3 + 2] *= k;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      const t = this.life[i] / this.maxLife[i];
      this.alpha[i] = Math.min(1, t * 2.5);
      this.size[i] = this.baseSize[i] * (0.4 + 0.6 * t);
    }
    const g = this.points.geometry;
    (g.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (g.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    (g.attributes.size as THREE.BufferAttribute).needsUpdate = true;
    (g.attributes.alpha as THREE.BufferAttribute).needsUpdate = true;
  }

  /** Shift every live particle (used when the world scrolls). */
  shift(dx: number) {
    for (let i = 0; i < this.n; i++) if (this.life[i] > 0) this.pos[i * 3] += dx;
  }
}

// ---------------------------------------------------------------- textures
let glowTex: THREE.CanvasTexture | undefined;
export function radialGlowTexture(): THREE.CanvasTexture {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.45)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  glowTex = new THREE.CanvasTexture(c);
  return glowTex;
}

let beamTex: THREE.CanvasTexture | undefined;
function beamTexture(): THREE.CanvasTexture {
  if (beamTex) return beamTex;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const g = c.getContext('2d')!;
  const gx = g.createLinearGradient(0, 0, 64, 0);
  gx.addColorStop(0, 'rgba(255,255,255,0)');
  gx.addColorStop(0.5, 'rgba(255,255,255,1)');
  gx.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gx;
  g.fillRect(0, 0, 64, 128);
  g.globalCompositeOperation = 'destination-in';
  const gy = g.createLinearGradient(0, 0, 0, 128);
  gy.addColorStop(0, 'rgba(0,0,0,0)');
  gy.addColorStop(0.7, 'rgba(0,0,0,0.8)');
  gy.addColorStop(1, 'rgba(0,0,0,1)');
  g.fillStyle = gy;
  g.fillRect(0, 0, 64, 128);
  beamTex = new THREE.CanvasTexture(c);
  return beamTex;
}

// ---------------------------------------------------------------- one-shot effects
interface Transient {
  obj: THREE.Object3D;
  t: number;
  dur: number;
  update: (k: number, dt: number) => void;
  done?: () => void;
}

export class Effects {
  group = new THREE.Group();
  particles = new ParticlePool();
  private items: Transient[] = [];

  constructor() {
    this.group.add(this.particles.points);
  }

  private add(tr: Transient) {
    this.group.add(tr.obj);
    this.items.push(tr);
  }

  /** Crescent swipe in front of the hero. */
  slash(origin: THREE.Vector3, color: THREE.ColorRepresentation, wide = false) {
    const geo = new THREE.RingGeometry(0.75, wide ? 1.35 : 1.05, 40, 1, -1.1, wide ? 2.6 : 1.9);
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(origin);
    mesh.rotation.set(wide ? -Math.PI / 2 + 0.25 : 0, 0, 0);
    this.add({
      obj: mesh,
      t: 0,
      dur: 0.28,
      update: (k) => {
        mat.opacity = 0.9 * (1 - k);
        mesh.scale.setScalar(0.85 + k * 0.35);
        mesh.rotation.z = wide ? 0.7 - k * 1.4 : 0.4 - k * 1.0;
      },
      done: () => geo.dispose(),
    });
  }

  ring(pos: THREE.Vector3, color: THREE.ColorRepresentation, size = 2, dur = 0.6) {
    const geo = new THREE.RingGeometry(0.85, 1, 64);
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(pos);
    mesh.rotation.x = -Math.PI / 2;
    this.add({
      obj: mesh,
      t: 0,
      dur,
      update: (k) => {
        mesh.scale.setScalar(0.2 + k * size);
        mat.opacity = 1 - k;
      },
      done: () => geo.dispose(),
    });
  }

  /** Vertical light column, e.g. loot beams and level ups. */
  beam(pos: THREE.Vector3, color: THREE.ColorRepresentation, height = 3, dur = 1.2, width = 0.5) {
    const geo = new THREE.PlaneGeometry(width, height);
    geo.translate(0, height / 2, 0);
    const mat = new THREE.MeshBasicMaterial({ color, map: beamTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const g = new THREE.Group();
    const a = new THREE.Mesh(geo, mat);
    const b = new THREE.Mesh(geo, mat);
    b.rotation.y = Math.PI / 2;
    g.add(a, b);
    g.position.copy(pos);
    this.add({
      obj: g,
      t: 0,
      dur,
      update: (k) => {
        mat.opacity = k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85;
        g.scale.set(1 - k * 0.5, 0.6 + Math.min(1, k * 4) * 0.4, 1 - k * 0.5);
      },
      done: () => geo.dispose(),
    });
  }

  /** Glowing orb that pops from `from` and arcs into `to()`. */
  lootOrb(from: THREE.Vector3, to: () => THREE.Vector3, color: THREE.ColorRepresentation, big = false, onArrive?: () => void) {
    const mat = new THREE.SpriteMaterial({ map: radialGlowTexture(), color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
    const s = new THREE.Sprite(mat);
    s.scale.setScalar(big ? 0.9 : 0.55);
    const start = from.clone().add(new THREE.Vector3(0, 0.6, 0));
    const hop = start.clone().add(new THREE.Vector3((Math.random() - 0.3) * 0.8, 1.2, (Math.random() - 0.5) * 0.8));
    s.position.copy(start);
    const col = new THREE.Color(color);
    this.add({
      obj: s,
      t: 0,
      dur: big ? 1.6 : 1.1,
      update: (k, dt) => {
        const target = to();
        let p: THREE.Vector3;
        if (k < 0.45) {
          const u = k / 0.45;
          p = start.clone().lerp(hop, 1 - (1 - u) * (1 - u));
        } else {
          const u = (k - 0.45) / 0.55;
          const e = u * u;
          p = hop.clone().lerp(target.clone().add(new THREE.Vector3(0, 0.8, 0)), e);
          p.y += Math.sin(u * Math.PI) * 0.6;
        }
        s.position.copy(p);
        if (Math.random() < dt * 60) this.particles.emit({ pos: p, color: col, size: big ? 0.35 : 0.22, life: 0.45, spread: 0.3, gravity: 0.5 });
      },
      done: () => {
        this.particles.burst(s.position, col, big ? 30 : 12, 2.2, { size: 0.25, life: 0.5, gravity: 0 });
        onArrive?.();
      },
    });
  }

  update(dt: number) {
    this.particles.update(dt);
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.t += dt;
      const k = Math.min(1, it.t / it.dur);
      it.update(k, dt);
      if (k >= 1) {
        this.group.remove(it.obj);
        it.done?.();
        this.items.splice(i, 1);
      }
    }
  }
}
