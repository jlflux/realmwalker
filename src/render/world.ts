import * as THREE from 'three';
import { softPointsMaterial } from './fx.ts';

export type Theme = 'vale' | 'ember' | 'frost';

interface ThemeDef {
  skyTop: number;
  skyHorizon: number;
  skyBottom: number;
  fog: number;
  fogNear: number;
  fogFar: number;
  ground: number[];
  path: number[];
  pathGlow?: number;
  sun: number;
  sunIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  envIntensity: number;
  exposure: number;
  /** luminance above which things bloom — bright snow needs a higher bar */
  bloom: number;
}

const THEMES: Record<Theme, ThemeDef> = {
  vale: {
    skyTop: 0x3f86e0, skyHorizon: 0xffdcae, skyBottom: 0xa6c98a, fog: 0xd8e3d0, fogNear: 16, fogFar: 52,
    ground: [0x5c9e3c, 0x6fb046, 0x4b8a33, 0x86bf52], path: [0xb8996a, 0xa68759, 0xc9aa78],
    sun: 0xfff0d2, sunIntensity: 2.8, hemiSky: 0xc4e2ff, hemiGround: 0x4f6a2a, hemiIntensity: 1.1, envIntensity: 0.55, exposure: 1.0, bloom: 0.95,
  },
  ember: {
    skyTop: 0x170812, skyHorizon: 0xff6a2c, skyBottom: 0x3a120c, fog: 0x5a2216, fogNear: 12, fogFar: 44,
    ground: [0x2c1d19, 0x3a2620, 0x241612, 0x45302a], path: [0x1d1513, 0x271c19, 0x161010], pathGlow: 0xff5a10,
    sun: 0xffa060, sunIntensity: 1.9, hemiSky: 0xff9060, hemiGround: 0x2a0c06, hemiIntensity: 0.9, envIntensity: 0.4, exposure: 1.05, bloom: 0.85,
  },
  frost: {
    skyTop: 0x29477a, skyHorizon: 0xdfeaf6, skyBottom: 0xc7d8ea, fog: 0xc9dbec, fogNear: 14, fogFar: 46,
    ground: [0xc9d8e8, 0xbccde0, 0xd6e3ef, 0xb2c6dc], path: [0x9fb4cc, 0x93a9c3, 0xadc0d6],
    sun: 0xe9f2ff, sunIntensity: 1.7, hemiSky: 0xc8defa, hemiGround: 0x7088a8, hemiIntensity: 0.75, envIntensity: 0.5, exposure: 0.9, bloom: 1.5,
  },
};

const WORLD_LEN = 64;
const HALF = WORLD_LEN / 2;

// ---------------------------------------------------------------- textures
function noiseCanvas(colors: number[], size = 512, blobs = 900, glow?: number) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  g.fillStyle = '#' + new THREE.Color(colors[0]).getHexString();
  g.fillRect(0, 0, size, size);
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < blobs; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const r = 4 + rnd() * 28;
    const col = new THREE.Color(colors[1 + Math.floor(rnd() * (colors.length - 1))]);
    g.globalAlpha = 0.12 + rnd() * 0.25;
    g.fillStyle = '#' + col.getHexString();
    for (const dx of [-size, 0, size])
      for (const dy of [-size, 0, size]) {
        g.beginPath();
        g.ellipse(x + dx, y + dy, r, r * (0.6 + rnd() * 0.4), rnd() * 3, 0, Math.PI * 2);
        g.fill();
      }
  }
  g.globalAlpha = 1;
  let emissive: HTMLCanvasElement | undefined;
  if (glow !== undefined) {
    emissive = document.createElement('canvas');
    emissive.width = emissive.height = size;
    const e = emissive.getContext('2d')!;
    e.fillStyle = '#000';
    e.fillRect(0, 0, size, size);
    e.strokeStyle = '#' + new THREE.Color(glow).getHexString();
    e.lineCap = 'round';
    for (let i = 0; i < 26; i++) {
      let x = rnd() * size;
      let y = rnd() * size;
      e.lineWidth = 1.5 + rnd() * 3;
      e.beginPath();
      e.moveTo(x, y);
      for (let s = 0; s < 6; s++) {
        x += (rnd() - 0.5) * 70;
        y += (rnd() - 0.5) * 70;
        e.lineTo(x, y);
      }
      e.stroke();
    }
    g.drawImage(emissive, 0, 0);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  let etex: THREE.CanvasTexture | undefined;
  if (emissive) {
    etex = new THREE.CanvasTexture(emissive);
    etex.wrapS = etex.wrapT = THREE.RepeatWrapping;
    etex.colorSpace = THREE.SRGBColorSpace;
  }
  return { tex, etex };
}

function jitter(geo: THREE.BufferGeometry, amt: number, seed = 1) {
  const p = geo.attributes.position as THREE.BufferAttribute;
  // keep shared vertices together by hashing their position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const h = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719 + seed) * 43758.5453;
    const f = 1 + ((h - Math.floor(h)) - 0.5) * amt;
    p.setXYZ(i, x * f, y * f, z * f);
  }
  geo.computeVertexNormals();
  return geo;
}

// ---------------------------------------------------------------- props
interface Comp {
  geo: THREE.BufferGeometry;
  mat: THREE.Material;
  m: THREE.Matrix4;
  shadow?: boolean;
}
interface PropDef {
  comps: Comp[];
  count: number;
  z: [number, number][];
  scale: [number, number];
  y?: number;
}

const M = (p: [number, number, number] = [0, 0, 0], s: [number, number, number] | number = 1, r: [number, number, number] = [0, 0, 0]) =>
  new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s));

const std = (color: number, o: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, flatShading: true, ...o });

function propsFor(theme: Theme): PropDef[] {
  const BACK: [number, number] = [-16, -3.2];
  const NEAR_BACK: [number, number] = [-6, -2.4];
  const FRONT: [number, number] = [2.6, 6.5];
  if (theme === 'vale') {
    const trunk = std(0x6b4628);
    const leafs = [std(0x3f8f35), std(0x56a83f), std(0x2f7a32)];
    const tree = (leaf: THREE.Material, leaf2: THREE.Material): Comp[] => [
      { geo: new THREE.CylinderGeometry(0.12, 0.2, 1.4, 7), mat: trunk, m: M([0, 0.7, 0]) },
      { geo: jitter(new THREE.IcosahedronGeometry(0.95, 1), 0.25, 1), mat: leaf, m: M([0, 1.9, 0], [1, 0.85, 1]) },
      { geo: jitter(new THREE.IcosahedronGeometry(0.7, 1), 0.25, 2), mat: leaf2, m: M([0.45, 2.45, 0.1]) },
      { geo: jitter(new THREE.IcosahedronGeometry(0.6, 1), 0.25, 3), mat: leaf, m: M([-0.4, 2.6, -0.2]) },
    ];
    const flower = (c: number): Comp[] => [
      { geo: new THREE.CylinderGeometry(0.012, 0.012, 0.25, 4), mat: std(0x3f8f35), m: M([0, 0.12, 0]), shadow: false },
      { geo: new THREE.IcosahedronGeometry(0.06, 0), mat: std(c), m: M([0, 0.26, 0]), shadow: false },
    ];
    return [
      { comps: tree(leafs[0], leafs[1]), count: 16, z: [BACK], scale: [0.9, 1.5] },
      { comps: tree(leafs[2], leafs[0]), count: 12, z: [BACK], scale: [1.0, 1.7] },
      { comps: [{ geo: jitter(new THREE.IcosahedronGeometry(0.45, 1), 0.3), mat: leafs[1], m: M([0, 0.3, 0], [1.2, 0.8, 1]) }, { geo: jitter(new THREE.IcosahedronGeometry(0.32, 1), 0.3, 4), mat: leafs[0], m: M([0.35, 0.22, 0.1]) }], count: 18, z: [NEAR_BACK, FRONT], scale: [0.7, 1.2] },
      { comps: [{ geo: jitter(new THREE.DodecahedronGeometry(0.35, 0), 0.35), mat: std(0x8a8a82), m: M([0, 0.15, 0], [1.3, 0.8, 1]) }], count: 12, z: [NEAR_BACK, FRONT], scale: [0.5, 1.3] },
      { comps: flower(0xff7ab0), count: 30, z: [NEAR_BACK, [2.2, 5]], scale: [0.8, 1.3] },
      { comps: flower(0xfff07a), count: 30, z: [NEAR_BACK, [2.2, 5]], scale: [0.8, 1.3] },
      { comps: flower(0xe8e4ff), count: 20, z: [NEAR_BACK, [2.2, 5]], scale: [0.8, 1.3] },
      { comps: [0, 1, 2].map((i) => ({ geo: new THREE.ConeGeometry(0.05, 0.35, 4), mat: leafs[i], m: M([Math.cos(i * 2) * 0.07, 0.15, Math.sin(i * 2) * 0.07], 1, [Math.cos(i * 2) * 0.3, 0, Math.sin(i * 2) * 0.3]), shadow: false })), count: 120, z: [[-8, -1.6], [1.6, 6]], scale: [0.7, 1.4] },
      { comps: [{ geo: new THREE.CylinderGeometry(0.05, 0.06, 0.18, 6), mat: std(0xf2e8d5), m: M([0, 0.09, 0]) }, { geo: new THREE.SphereGeometry(0.12, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat: std(0xd9503f, { flatShading: false }), m: M([0, 0.17, 0], [1, 0.8, 1]) }], count: 14, z: [NEAR_BACK, FRONT], scale: [0.8, 1.4] },
    ];
  }
  if (theme === 'ember') {
    const char = std(0x1e1512);
    const basalt = std(0x2b2220, { roughness: 0.7 });
    const lava = new THREE.MeshStandardMaterial({ color: 0xff5a10, emissive: 0xff4a08, emissiveIntensity: 2.2, roughness: 0.4 });
    const obsidian = std(0x14101a, { metalness: 0.6, roughness: 0.2, emissive: 0xff3a00, emissiveIntensity: 0.6 });
    return [
      {
        comps: [
          { geo: new THREE.CylinderGeometry(0.08, 0.18, 1.9, 6), mat: char, m: M([0, 0.95, 0]) },
          { geo: new THREE.CylinderGeometry(0.04, 0.08, 0.9, 5), mat: char, m: M([0.3, 1.5, 0], 1, [0, 0, -0.9]) },
          { geo: new THREE.CylinderGeometry(0.03, 0.06, 0.7, 5), mat: char, m: M([-0.25, 1.75, 0.05], 1, [0.2, 0, 0.8]) },
        ],
        count: 16, z: [BACK], scale: [0.9, 1.6],
      },
      { comps: [0, 1, 2, 3].map((i) => ({ geo: new THREE.CylinderGeometry(0.28, 0.3, 1, 6), mat: basalt, m: M([Math.cos(i * 1.8) * 0.4, 0, Math.sin(i * 1.8) * 0.3], [1, 1.2 + i * 0.6, 1]) })), count: 14, z: [BACK], scale: [0.8, 1.6] },
      { comps: [{ geo: jitter(new THREE.DodecahedronGeometry(0.4, 0), 0.4), mat: basalt, m: M([0, 0.18, 0], [1.3, 0.8, 1]) }], count: 18, z: [NEAR_BACK, FRONT], scale: [0.5, 1.4] },
      { comps: [{ geo: new THREE.CircleGeometry(0.7, 18), mat: lava, m: M([0, 0.015, 0], [1.4, 1, 1], [-Math.PI / 2, 0, 0]), shadow: false }, { geo: new THREE.TorusGeometry(0.7, 0.12, 6, 18), mat: basalt, m: M([0, 0.02, 0], [1.4, 1, 1], [-Math.PI / 2, 0, 0]) }], count: 9, z: [[-9, -3], [3, 7]], scale: [0.7, 1.5] },
      { comps: [0, 1, 2].map((i) => ({ geo: new THREE.OctahedronGeometry(0.22, 0), mat: obsidian, m: M([i * 0.18 - 0.18, 0.3 + (i % 2) * 0.15, 0], [0.6, 1.9 - i * 0.3, 0.6], [0, 0, (i - 1) * 0.35]) })), count: 14, z: [NEAR_BACK, FRONT], scale: [0.6, 1.3] },
    ];
  }
  // frost
  const pine = std(0x1f4a3e);
  const snow = std(0xf4f8fc, { roughness: 0.9 });
  const ice = new THREE.MeshStandardMaterial({ color: 0xaee6ff, emissive: 0x4fc8ff, emissiveIntensity: 0.7, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.85, flatShading: true });
  const pineDef = (): Comp[] => [
    { geo: new THREE.CylinderGeometry(0.08, 0.12, 0.5, 6), mat: std(0x4a3222), m: M([0, 0.25, 0]) },
    ...[0, 1, 2].flatMap((i) => [
      { geo: new THREE.ConeGeometry(0.85 - i * 0.22, 1.0, 8), mat: pine, m: M([0, 0.85 + i * 0.6, 0]) },
      { geo: new THREE.ConeGeometry(0.62 - i * 0.18, 0.5, 8), mat: snow, m: M([0, 1.15 + i * 0.6, 0]) },
    ]),
  ];
  return [
    { comps: pineDef(), count: 30, z: [BACK], scale: [0.9, 1.8] },
    { comps: [0, 1, 2, 3].map((i) => ({ geo: new THREE.OctahedronGeometry(0.2, 0), mat: ice, m: M([Math.cos(i * 1.6) * 0.2, 0.35, Math.sin(i * 1.6) * 0.2], [0.55, 2.2 - i * 0.35, 0.55], [Math.cos(i * 1.6) * 0.4, 0, Math.sin(i * 1.6) * 0.4]) })), count: 14, z: [NEAR_BACK, FRONT], scale: [0.6, 1.4] },
    { comps: [{ geo: jitter(new THREE.DodecahedronGeometry(0.38, 0), 0.35), mat: std(0x8b97a6), m: M([0, 0.14, 0], [1.3, 0.8, 1]) }, { geo: jitter(new THREE.DodecahedronGeometry(0.3, 0), 0.2, 3), mat: snow, m: M([0, 0.32, 0], [1.3, 0.45, 1]) }], count: 16, z: [NEAR_BACK, FRONT], scale: [0.6, 1.4] },
    { comps: [{ geo: new THREE.SphereGeometry(0.7, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat: std(0xf0f5fa, { flatShading: false }), m: M([0, 0, 0], [1.5, 0.35, 1]) }], count: 14, z: [[-10, -2.6], [3, 7]], scale: [0.7, 1.8] },
  ];
}

function farFor(theme: Theme): PropDef[] {
  const col = theme === 'vale' ? 0x7a9cc0 : theme === 'ember' ? 0x3a1a1a : 0xa9bfd8;
  const cap = theme === 'frost' || theme === 'vale' ? 0xf4f8ff : 0xff6a20;
  const mtn = std(col, { fog: true });
  const capMat = theme === 'ember' ? new THREE.MeshBasicMaterial({ color: cap }) : std(cap);
  const defs: PropDef[] = [
    {
      comps: [
        { geo: jitter(new THREE.ConeGeometry(7, 5, 7, 3), 0.12), mat: mtn, m: M([0, 2.5, 0]), shadow: false },
        { geo: new THREE.ConeGeometry(2.1, 1.5, 7), mat: capMat, m: M([0, 4.3, 0]), shadow: false },
      ],
      count: 12, z: [[-44, -32]], scale: [0.6, 1.25],
    },
  ];
  if (theme !== 'ember') {
    const cloud = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: theme === 'vale' ? 0.25 : 0.1, roughness: 1, fog: false, flatShading: false });
    defs.push({
      comps: [0, 1, 2, 3].map((i) => ({ geo: new THREE.SphereGeometry(1.2 - i * 0.15, 14, 10), mat: cloud, m: M([i * 1.2 - 1.8, (i % 2) * 0.4, 0], [1.2, 0.7, 0.8]), shadow: false })),
      count: 7, z: [[-36, -26]], scale: [0.8, 1.5], y: 9,
    });
  }
  return defs;
}

class PropLayer {
  meshes: THREE.InstancedMesh[] = [];
  private inst: { x: number; z: number; r: number; s: number }[] = [];
  private tmp = new THREE.Matrix4();
  private base = new THREE.Matrix4();
  constructor(private def: PropDef, private group: THREE.Group, private parallax = 1, rnd: () => number) {
    for (let i = 0; i < def.count; i++) {
      const band = def.z[Math.floor(rnd() * def.z.length)];
      this.inst.push({ x: -HALF + rnd() * WORLD_LEN, z: band[0] + rnd() * (band[1] - band[0]), r: rnd() * Math.PI * 2, s: def.scale[0] + rnd() * (def.scale[1] - def.scale[0]) });
    }
    for (const c of def.comps) {
      const im = new THREE.InstancedMesh(c.geo, c.mat, def.count);
      im.castShadow = c.shadow !== false;
      im.receiveShadow = true;
      im.frustumCulled = false;
      this.meshes.push(im);
      group.add(im);
    }
    this.update(0);
  }
  update(dx: number) {
    const q = new THREE.Quaternion();
    const yAxis = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < this.inst.length; i++) {
      const it = this.inst[i];
      it.x -= dx * this.parallax;
      const span = this.parallax < 1 ? WORLD_LEN * 2 : WORLD_LEN;
      const half = span / 2;
      if (it.x < -half) it.x += span;
      q.setFromAxisAngle(yAxis, it.r);
      this.base.compose(new THREE.Vector3(it.x, this.def.y ?? 0, it.z), q, new THREE.Vector3(it.s, it.s, it.s));
      for (let c = 0; c < this.def.comps.length; c++) {
        this.tmp.multiplyMatrices(this.base, this.def.comps[c].m);
        this.meshes[c].setMatrixAt(i, this.tmp);
      }
    }
    for (const m of this.meshes) m.instanceMatrix.needsUpdate = true;
  }
  dispose() {
    for (const m of this.meshes) {
      this.group.remove(m);
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
      m.dispose();
    }
  }
}

// ---------------------------------------------------------------- ambient particles
class Ambient {
  points: THREE.Points;
  private n = 260;
  private pos: Float32Array;
  private seed: Float32Array;
  private alpha: Float32Array;
  private size: Float32Array;
  private col: Float32Array;
  constructor(private theme: Theme) {
    this.pos = new Float32Array(this.n * 3);
    this.seed = new Float32Array(this.n);
    this.alpha = new Float32Array(this.n);
    this.size = new Float32Array(this.n);
    this.col = new Float32Array(this.n * 3);
    const c = new THREE.Color(theme === 'vale' ? 0xd8ff7a : theme === 'ember' ? 0xff8a2a : 0xffffff);
    for (let i = 0; i < this.n; i++) {
      this.pos.set([-16 + Math.random() * 32, Math.random() * 6, -12 + Math.random() * 13.5], i * 3);
      this.seed[i] = Math.random() * 100;
      this.size[i] = theme === 'frost' ? 0.07 + Math.random() * 0.06 : 0.08 + Math.random() * 0.07;
      this.col.set([c.r, c.g, c.b], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1));
    geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    const mat = softPointsMaterial();
    if (theme === 'frost') mat.blending = THREE.NormalBlending;
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
  }
  update(dt: number, time: number, dx: number) {
    for (let i = 0; i < this.n; i++) {
      const s = this.seed[i];
      let x = this.pos[i * 3] - dx * 0.9;
      let y = this.pos[i * 3 + 1];
      let z = this.pos[i * 3 + 2];
      if (this.theme === 'vale') {
        x += Math.sin(time * 0.5 + s) * dt * 0.3;
        y += Math.cos(time * 0.7 + s * 1.3) * dt * 0.2;
        this.alpha[i] = Math.max(0, Math.sin(time * 1.5 + s * 3)) * 0.9 * (y < 3.5 ? 1 : 0.3);
      } else if (this.theme === 'ember') {
        y += dt * (0.5 + (s % 1) * 0.8);
        x += Math.sin(time + s) * dt * 0.4;
        if (y > 6) y = 0;
        this.alpha[i] = Math.min(1, y) * (1 - y / 6);
      } else {
        y -= dt * (0.6 + (s % 1) * 0.6);
        x += Math.sin(time * 0.8 + s) * dt * 0.3 - dt * 0.3;
        if (y < 0) y = 6;
        this.alpha[i] = 0.85;
      }
      if (x < -16) x += 32;
      if (x > 16) x -= 32;
      z = z;
      this.pos[i * 3] = x;
      this.pos[i * 3 + 1] = y;
      this.pos[i * 3 + 2] = z;
    }
    const g = this.points.geometry;
    (g.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (g.attributes.alpha as THREE.BufferAttribute).needsUpdate = true;
  }
  dispose() {
    this.points.geometry.dispose();
    (this.points.material as THREE.Material).dispose();
  }
}

// ---------------------------------------------------------------- world
export class World {
  group = new THREE.Group();
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  theme: Theme = 'vale';
  private sky: THREE.Mesh;
  private skyMat: THREE.ShaderMaterial;
  private ground: THREE.Mesh;
  private path: THREE.Mesh;
  private layers: PropLayer[] = [];
  private ambient?: Ambient;
  private scrolled = 0;

  constructor(private scene: THREE.Scene, private renderer: THREE.WebGLRenderer, mobile: boolean) {
    scene.add(this.group);
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        top: { value: new THREE.Color() },
        horizon: { value: new THREE.Color() },
        bottom: { value: new THREE.Color() },
        sunDir: { value: new THREE.Vector3(0.3, 0.25, -1).normalize() },
        sunCol: { value: new THREE.Color() },
      },
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `
        uniform vec3 top; uniform vec3 horizon; uniform vec3 bottom; uniform vec3 sunDir; uniform vec3 sunCol;
        varying vec3 vDir;
        void main(){
          float h = vDir.y;
          vec3 c = h > 0.0 ? mix(horizon, top, pow(smoothstep(0.0, 0.65, h), 0.8)) : mix(horizon, bottom, smoothstep(0.0, 0.2, -h));
          float s = max(dot(normalize(vDir), sunDir), 0.0);
          c += sunCol * (pow(s, 64.0) * 1.4 + pow(s, 6.0) * 0.25);
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(90, 32, 16), this.skyMat);
    this.group.add(this.sky);

    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(140, 70), new THREE.MeshStandardMaterial({ roughness: 0.95 }));
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.position.z = -10;
    this.ground.receiveShadow = true;
    this.group.add(this.ground);

    this.path = new THREE.Mesh(new THREE.PlaneGeometry(140, 2.6), new THREE.MeshStandardMaterial({ roughness: 0.9, transparent: true }));
    this.path.rotation.x = -Math.PI / 2;
    this.path.position.y = 0.01;
    this.path.receiveShadow = true;
    this.group.add(this.path);

    this.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
    this.group.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, 2);
    this.sun.position.set(-4, 10, 7);
    this.sun.target.position.set(1.5, 0, 0);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -12;
    sc.right = 12;
    sc.top = 9;
    sc.bottom = -9;
    sc.near = 1;
    sc.far = 30;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.02;
    this.sun.shadow.radius = 3;
    this.group.add(this.sun, this.sun.target);
  }

  get bloomThreshold() {
    return THEMES[this.theme].bloom;
  }

  setTheme(theme: Theme) {
    this.theme = theme;
    const t = THEMES[theme];
    this.skyMat.uniforms.top.value.set(t.skyTop);
    this.skyMat.uniforms.horizon.value.set(t.skyHorizon);
    this.skyMat.uniforms.bottom.value.set(t.skyBottom);
    this.skyMat.uniforms.sunCol.value.set(t.sun);
    this.scene.fog = new THREE.Fog(t.fog, t.fogNear, t.fogFar);
    this.scene.environmentIntensity = t.envIntensity;
    this.renderer.toneMappingExposure = t.exposure;
    this.sun.color.set(t.sun);
    this.sun.intensity = t.sunIntensity;
    this.hemi.color.set(t.hemiSky);
    this.hemi.groundColor.set(t.hemiGround);
    this.hemi.intensity = t.hemiIntensity;

    const gm = this.ground.material as THREE.MeshStandardMaterial;
    gm.map?.dispose();
    gm.map = noiseCanvas(t.ground).tex;
    gm.map.repeat.set(28, 14);
    gm.needsUpdate = true;

    const pm = this.path.material as THREE.MeshStandardMaterial;
    pm.map?.dispose();
    pm.emissiveMap?.dispose();
    const { tex, etex } = noiseCanvas(t.path, 512, 700, t.pathGlow);
    pm.map = tex;
    pm.map.repeat.set(28, 0.55);
    pm.emissiveMap = etex ?? null;
    if (etex) etex.repeat.set(28, 0.55);
    pm.emissive.set(etex ? 0xffffff : 0x000000);
    pm.emissiveIntensity = etex ? 1.4 : 0;
    pm.alphaMap = pathAlpha();
    pm.needsUpdate = true;

    for (const l of this.layers) l.dispose();
    this.layers = [];
    let seed = 1234;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (const d of propsFor(theme)) this.layers.push(new PropLayer(d, this.group, 1, rnd));
    for (const d of farFor(theme)) this.layers.push(new PropLayer(d, this.group, 0.12, rnd));

    if (this.ambient) {
      this.group.remove(this.ambient.points);
      this.ambient.dispose();
    }
    this.ambient = new Ambient(theme);
    this.group.add(this.ambient.points);
  }

  /** dx = world units scrolled this frame (hero running forward). */
  update(dt: number, time: number, dx: number) {
    this.scrolled += dx;
    const gm = this.ground.material as THREE.MeshStandardMaterial;
    if (gm.map) gm.map.offset.x = this.scrolled / 5;
    const pm = this.path.material as THREE.MeshStandardMaterial;
    if (pm.map) pm.map.offset.x = this.scrolled / 5;
    if (pm.emissiveMap) {
      pm.emissiveMap.offset.x = this.scrolled / 5;
      pm.emissiveIntensity = 1.2 + Math.sin(time * 1.6) * 0.35;
    }
    for (const l of this.layers) l.update(dx);
    this.ambient?.update(dt, time, dx);
  }
}

let pathAlphaTex: THREE.CanvasTexture | undefined;
function pathAlpha() {
  if (pathAlphaTex) return pathAlphaTex;
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 0, 64);
  grad.addColorStop(0, '#000');
  grad.addColorStop(0.22, '#fff');
  grad.addColorStop(0.78, '#fff');
  grad.addColorStop(1, '#000');
  g.fillStyle = grad;
  g.fillRect(0, 0, 4, 64);
  pathAlphaTex = new THREE.CanvasTexture(c);
  return pathAlphaTex;
}
