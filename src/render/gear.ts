import * as THREE from 'three';
import type { Visual } from '../sim/types.ts';
import {
  baseMat,
  bladeMat,
  capeMat,
  clothMat,
  furMat,
  gemMat,
  gripMat,
  hornMat,
  trimMat,
  woodMat,
} from './materials.ts';
import { CLOTH_HUES } from '../sim/data.ts';
import { SHIELD_BONE, WEAPON_BONE, type BoneName } from './rig.ts';

export interface GearPart {
  bone: BoneName;
  obj: THREE.Object3D;
  /** mirrored/left-side duplicate (icons only show one side) */
  mirror?: boolean;
}

export interface GearPiece {
  parts: GearPart[];
  cape?: Cape;
  hidesHair?: boolean;
}

// ---------------------------------------------------------------- helpers
function m(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  p: [number, number, number] = [0, 0, 0],
  r: [number, number, number] = [0, 0, 0],
  s: [number, number, number] | number = 1,
): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(...p);
  mesh.rotation.set(...r);
  if (typeof s === 'number') mesh.scale.setScalar(s);
  else mesh.scale.set(...s);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

const grp = (...children: THREE.Object3D[]) => {
  const g = new THREE.Group();
  for (const c of children) g.add(c);
  return g;
};

/** Paired pieces (shoulders, hands, legs, feet): build right side, mirror for left. */
function pair(build: () => THREE.Object3D, boneR: BoneName, boneL: BoneName): GearPart[] {
  const r = build();
  const l = build();
  l.scale.x *= -1;
  return [
    { bone: boneR, obj: r },
    { bone: boneL, obj: l, mirror: true },
  ];
}

/** Hard metal for guards etc. even on leather-tier items. */
const metalTrim = (v: Visual) => (v.tier < 2 ? baseMat(Math.max(1, v.tier), v.rarity) : trimMat(v.tier, v.rarity));

// ---------------------------------------------------------------- head
function buildHead(v: Visual): GearPiece {
  const base = baseMat(v.tier, v.rarity);
  const trim = trimMat(v.tier, v.rarity);
  const helm = new THREE.Group();
  helm.position.set(0, 0.36, 0);
  helm.rotation.x = -0.35;

  // shell edge sits just above the eyes at the sides, lifted at the front by the tilt
  helm.add(m(new THREE.SphereGeometry(0.445, 40, 22, 0, Math.PI * 2, 0, Math.PI * 0.46), base));
  helm.add(m(new THREE.TorusGeometry(0.44, 0.034, 10, 48), trim, [0, 0.056, 0], [Math.PI / 2, 0, 0]));

  if (v.style === 1) {
    helm.add(m(new THREE.BoxGeometry(0.05, 0.24, 0.05), metalTrim(v), [0, -0.04, 0.44]));
    for (const s of [-1, 1]) helm.add(m(new THREE.BoxGeometry(0.06, 0.24, 0.22), base, [s * 0.41, -0.05, -0.02], [0.1, 0, s * 0.12]));
    helm.add(m(new THREE.TorusGeometry(0.45, 0.032, 8, 32, Math.PI), trim, [0, 0, 0], [0, Math.PI / 2, 0]));
    if (v.rarity >= 3) {
      const plume = clothMat(v.hue, v.tier);
      for (let i = 0; i < 6; i++) {
        const a = 0.45 + i * 0.32;
        helm.add(m(new THREE.SphereGeometry(0.075 - i * 0.004, 12, 10), plume, [0, Math.sin(a) * 0.5, Math.cos(a) * 0.5 - 0.05], [0, 0, 0], [0.6, 1.1, 1.3]));
      }
    }
  } else if (v.style === 2) {
    for (const s of [-1, 1]) {
      const horn = hornMat();
      helm.add(m(new THREE.CylinderGeometry(0.04, 0.07, 0.17, 14), horn, [s * 0.43, 0.15, 0], [0, 0, -s * 1.1]));
      helm.add(m(new THREE.SphereGeometry(0.04, 12, 10), horn, [s * 0.505, 0.193, 0]));
      helm.add(m(new THREE.ConeGeometry(0.04, 0.25, 14), horn, [s * 0.54, 0.31, 0], [0, 0, -s * 0.3]));
      helm.add(m(new THREE.TorusGeometry(0.065, 0.018, 8, 20), trim, [s * 0.4, 0.13, 0], [0, Math.PI / 2, -s * 1.1]));
    }
  } else if (v.style === 3) {
    const crown = metalTrim(v);
    helm.add(m(new THREE.CylinderGeometry(0.4, 0.42, 0.12, 40, 1, true), crown, [0, 0.2, 0]));
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const big = i % 2 === 0;
      helm.add(m(new THREE.ConeGeometry(0.045, big ? 0.2 : 0.13, 10), crown, [Math.sin(a) * 0.4, big ? 0.35 : 0.31, Math.cos(a) * 0.4], [Math.cos(a) * 0.15, 0, -Math.sin(a) * 0.15]));
      if (big && v.rarity >= 2) helm.add(m(new THREE.OctahedronGeometry(0.032), gemMat(v.rarity), [Math.sin(a) * 0.42, 0.22, Math.cos(a) * 0.42]));
    }
  }
  if (v.rarity >= 2 && v.style !== 3) helm.add(m(new THREE.OctahedronGeometry(0.05), gemMat(v.rarity), [0, 0.14, 0.43], [0, 0, 0], [1, 1.3, 0.6]));
  return { parts: [{ bone: 'head', obj: helm }], hidesHair: true };
}

// ---------------------------------------------------------------- shoulders
function buildShoulders(v: Visual): GearPiece {
  const base = baseMat(v.tier, v.rarity);
  const trim = trimMat(v.tier, v.rarity);
  const build = () => {
    const g = new THREE.Group();
    const dome = grp(
      m(new THREE.SphereGeometry(0.19, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), base, [0, 0, 0], [0, 0, 0], [1, 0.8, 1.08]),
      m(new THREE.TorusGeometry(0.19, 0.024, 8, 36), trim, [0, 0, 0], [Math.PI / 2, 0, 0], [1, 1.08, 1]),
    );
    dome.position.set(0.04, 0.03, 0);
    dome.rotation.z = -0.45;
    g.add(dome);
    if (v.style === 1) {
      for (let i = 1; i <= 2; i++) {
        const plate = grp(
          m(new THREE.SphereGeometry(0.2 - i * 0.015, 24, 6, 0, Math.PI * 2, 0, Math.PI * 0.28), base, [0, 0, 0], [0, 0, 0], [1, 0.9, 1.05]),
          m(new THREE.TorusGeometry(0.2 - i * 0.015 - 0.005, 0.016, 6, 28), trim, [0, 0.03, 0], [Math.PI / 2, 0, 0]),
        );
        plate.position.set(0.06 + i * 0.05, -0.05 * i, 0);
        plate.rotation.z = -0.55 - i * 0.2;
        g.add(plate);
      }
    } else if (v.style === 2) {
      const spikeMat = metalTrim(v);
      for (let i = 0; i < 3; i++) {
        const a = -0.45 + (i - 1) * 0.0;
        const z = (i - 1) * 0.09;
        g.add(m(new THREE.ConeGeometry(0.035, 0.2, 10), spikeMat, [0.12, 0.13 - Math.abs(i - 1) * 0.03, z], [0, 0, a - 0.2]));
      }
    } else if (v.style === 3) {
      const s = new THREE.Shape();
      s.moveTo(0, 0);
      s.quadraticCurveTo(0.04, 0.24, 0.24, 0.42);
      s.quadraticCurveTo(0.12, 0.2, 0.17, 0.0);
      s.closePath();
      const fin = new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2 });
      g.add(m(fin, v.tier >= 4 ? trim : base, [0.1, 0.1, 0.06], [0, Math.PI / 2, -0.25]));
      g.add(m(fin.clone(), trim, [0.06, 0.08, 0.06], [0, Math.PI / 2, -0.05], [0.7, 0.7, 1]));
    }
    if (v.rarity >= 3) g.add(m(new THREE.OctahedronGeometry(0.04), gemMat(v.rarity), [0.15, 0.1, 0], [0, 0, -0.45]));
    return g;
  };
  return { parts: pair(build, 'shoulderR', 'shoulderL') };
}

// ---------------------------------------------------------------- chest
function buildChest(v: Visual): GearPiece {
  const base = baseMat(v.tier, v.rarity);
  const trim = trimMat(v.tier, v.rarity);
  const g = new THREE.Group();
  const pts = [
    [0.2, -0.11],
    [0.29, -0.03],
    [0.31, 0.12],
    [0.32, 0.27],
    [0.28, 0.41],
    [0.17, 0.51],
    [0.09, 0.53],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  g.add(m(new THREE.LatheGeometry(pts, 40), base, [0, 0, 0], [0, 0, 0], [1, 1, 0.9]));
  g.add(m(new THREE.TorusGeometry(0.295, 0.042, 10, 40), trim, [0, -0.03, 0], [Math.PI / 2, 0, 0], [1, 0.9, 1]));
  g.add(m(new THREE.BoxGeometry(0.11, 0.09, 0.04), v.rarity >= 2 ? gemMat(v.rarity) : metalTrim(v), [0, -0.03, 0.27]));

  if (v.style === 0) {
    for (let i = 0; i < 3; i++) {
      for (const s of [-1, 1]) g.add(m(new THREE.BoxGeometry(0.11, 0.014, 0.012), trim, [0, 0.12 + i * 0.1, 0.3], [0, 0, s * 0.5]));
    }
  } else if (v.style === 1) {
    g.add(m(new THREE.BoxGeometry(0.04, 0.42, 0.03), metalTrim(v), [0, 0.22, 0.29], [-0.08, 0, 0]));
    g.add(m(new THREE.TorusGeometry(0.19, 0.04, 10, 32), trim, [0, 0.47, 0], [Math.PI / 2, 0, 0]));
  } else if (v.style === 2) {
    const cloth = clothMat(v.hue, v.tier);
    for (const z of [1, -1]) {
      g.add(m(new THREE.BoxGeometry(0.3, 0.64, 0.014), cloth, [0, 0.11, z * 0.3], [z * 0.06, 0, 0]));
      g.add(m(new THREE.BoxGeometry(0.31, 0.03, 0.02), trim, [0, -0.2, z * 0.322], [z * 0.06, 0, 0]));
    }
    g.add(m(new THREE.CylinderGeometry(0.065, 0.065, 0.012, 24), metalTrim(v), [0, 0.26, 0.31], [Math.PI / 2 - 0.06, 0, 0]));
    if (v.rarity >= 2) g.add(m(new THREE.OctahedronGeometry(0.04), gemMat(v.rarity), [0, 0.26, 0.325], [0, 0, 0], [1, 1, 0.5]));
  } else {
    g.add(m(new THREE.TorusGeometry(0.2, 0.065, 12, 32), base, [0, 0.46, 0], [Math.PI / 2, 0, 0]));
    g.add(m(new THREE.TorusGeometry(0.205, 0.022, 8, 32), trim, [0, 0.5, 0], [Math.PI / 2, 0, 0]));
    for (const y of [0.07, 0.15]) g.add(m(new THREE.TorusGeometry(0.31, 0.016, 6, 40), trim, [0, y, 0], [Math.PI / 2, 0, 0], [1, 0.9, 1]));
    g.add(m(new THREE.OctahedronGeometry(0.075), gemMat(Math.max(1, v.rarity) as Visual['rarity']), [0, 0.3, 0.29], [0, 0, 0], [1, 1.2, 0.5]));
    g.add(m(new THREE.TorusGeometry(0.09, 0.016, 8, 24), trim, [0, 0.3, 0.285], [0.1, 0, 0]));
  }
  return { parts: [{ bone: 'torso', obj: g }] };
}

// ---------------------------------------------------------------- hands
function buildHands(v: Visual): GearPiece {
  const base = baseMat(v.tier, v.rarity);
  const trim = trimMat(v.tier, v.rarity);
  const build = () => {
    const g = new THREE.Group();
    g.add(m(new THREE.SphereGeometry(0.105, 20, 14), base));
    const flare = v.style >= 1 ? 0.135 : 0.11;
    g.add(m(new THREE.CylinderGeometry(flare, 0.088, 0.15, 20), base, [0, 0.1, 0]));
    g.add(m(new THREE.TorusGeometry(flare - 0.004, 0.018, 6, 24), trim, [0, 0.175, 0], [Math.PI / 2, 0, 0]));
    if (v.style === 2) {
      for (let i = -1; i <= 1; i++) g.add(m(new THREE.ConeGeometry(0.022, 0.08, 8), metalTrim(v), [i * 0.045, -0.02, 0.1], [Math.PI / 2, 0, 0]));
    } else if (v.style === 3) {
      for (let i = -1; i <= 1; i++) g.add(m(new THREE.ConeGeometry(0.02, 0.16, 8), metalTrim(v), [i * 0.045, -0.09, 0.07], [Math.PI * 0.75, 0, 0]));
    }
    if (v.rarity >= 3) g.add(m(new THREE.OctahedronGeometry(0.03), gemMat(v.rarity), [0, 0.02, 0.1]));
    return g;
  };
  return { parts: pair(build, 'handR', 'handL') };
}

// ---------------------------------------------------------------- legs
function buildLegs(v: Visual): GearPiece {
  const base = baseMat(v.tier, v.rarity);
  const trim = trimMat(v.tier, v.rarity);
  const build = () => {
    const g = new THREE.Group();
    g.add(m(new THREE.CylinderGeometry(0.115, 0.1, 0.33, 18), base, [0, -0.21, 0]));
    if (v.style >= 1) {
      g.add(m(new THREE.SphereGeometry(0.065, 14, 10), metalTrim(v), [0, -0.22, 0.09], [0, 0, 0], [1, 1, 0.7]));
      g.add(m(new THREE.TorusGeometry(0.105, 0.014, 6, 24), trim, [0, -0.37, 0], [Math.PI / 2, 0, 0]));
    }
    return g;
  };
  const parts = pair(build, 'legR', 'legL');
  const hips = new THREE.Group();
  hips.add(m(new THREE.CylinderGeometry(0.255, 0.27, 0.12, 32), base, [0, -0.02, 0]));
  if (v.style === 2) {
    for (const a of [-0.55, 0.55, -1.57, 1.57]) {
      const t = grp(
        m(new THREE.BoxGeometry(0.15, 0.17, 0.022), base),
        m(new THREE.BoxGeometry(0.155, 0.02, 0.026), trim, [0, -0.08, 0]),
      );
      t.position.set(Math.sin(a) * 0.28, -0.1, Math.cos(a) * 0.28);
      t.rotation.y = a;
      t.rotateX(-0.2);
      hips.add(t);
    }
  } else if (v.style === 3) {
    hips.add(m(new THREE.CylinderGeometry(0.28, 0.37, 0.24, 32, 1, true), clothMat(v.hue, v.tier), [0, -0.12, 0]));
    hips.add(m(new THREE.TorusGeometry(0.368, 0.018, 6, 40), trim, [0, -0.235, 0], [Math.PI / 2, 0, 0]));
  }
  parts.push({ bone: 'hips', obj: hips });
  return { parts };
}

// ---------------------------------------------------------------- feet
function buildFeet(v: Visual): GearPiece {
  const base = baseMat(v.tier, v.rarity);
  const trim = trimMat(v.tier, v.rarity);
  const build = () => {
    const g = new THREE.Group();
    g.add(m(new THREE.CapsuleGeometry(0.095, 0.1, 6, 14), base, [0, -0.04, 0.04], [Math.PI / 2, 0, 0], [1.05, 1, 0.75]));
    const top = v.style === 3 ? 0.15 : 0.115;
    g.add(m(new THREE.CylinderGeometry(top, 0.1, 0.14, 18), base, [0, 0.05, 0]));
    g.add(m(new THREE.TorusGeometry(top - 0.003, 0.016, 6, 24), trim, [0, 0.12, 0], [Math.PI / 2, 0, 0]));
    if (v.style === 1) {
      for (const z of [0.07, 0.12]) g.add(m(new THREE.TorusGeometry(0.075, 0.012, 6, 18), trim, [0, -0.03, z], [0, 0, 0], [1.1, 0.8, 1]));
    } else if (v.style === 2) {
      g.add(m(new THREE.ConeGeometry(0.025, 0.12, 8), metalTrim(v), [0, -0.01, -0.12], [-Math.PI / 2, 0, 0]));
      g.add(m(new THREE.TorusGeometry(0.03, 0.008, 6, 12), metalTrim(v), [0, -0.01, -0.19], [0, Math.PI / 2, 0]));
    } else if (v.style === 3 && v.rarity >= 2) {
      g.add(m(new THREE.OctahedronGeometry(0.03), gemMat(v.rarity), [0, 0.06, 0.12]));
    }
    return g;
  };
  return { parts: pair(build, 'footR', 'footL') };
}

// ---------------------------------------------------------------- back (cape)
export class Cape {
  mesh: THREE.Mesh;
  private base: Float32Array;
  private length: number;
  constructor(length: number, width: number, cloth: THREE.Color, hem: THREE.Color) {
    const geo = new THREE.PlaneGeometry(width, length, 8, 14);
    geo.translate(0, -length / 2, 0);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const t = -pos.getY(i) / length;
      const c = t > 0.88 ? hem : cloth;
      colors.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.base = new Float32Array(pos.array as Float32Array);
    this.length = length;
    this.mesh = new THREE.Mesh(geo, capeMat());
    this.mesh.castShadow = true;
    this.update(0, 0);
  }
  /** speed 0 = standing, 1 = running */
  update(time: number, speed: number) {
    const geo = this.mesh.geometry;
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;
    for (let i = 0; i < pos.count; i++) {
      const bx = this.base[i * 3];
      const by = this.base[i * 3 + 1];
      const t = -by / this.length;
      const wave = Math.sin(time * (3 + speed * 4) + t * 5 + bx * 4) * (0.025 + speed * 0.05) * t;
      arr[i * 3] = bx * (1 + t * 0.3);
      arr[i * 3 + 1] = by * (1 - speed * 0.22 * t) + speed * 0.05 * t * t;
      arr[i * 3 + 2] = -0.02 - t * 0.06 - t * t * (0.06 + speed * 0.45) + wave;
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
  }
}

function buildBack(v: Visual): GearPiece {
  const cloth = new THREE.Color(CLOTH_HUES[v.hue]);
  if (v.tier === 0) cloth.lerp(new THREE.Color(0x8a7a62), 0.5);
  const hem = new THREE.Color(v.tier >= 3 ? 0xe9c15a : v.tier >= 2 ? 0xb8924f : 0x3f2716);
  if (v.rarity >= 3) hem.set(0xffffff).lerp(new THREE.Color(v.rarity === 4 ? 0xffb040 : 0xd08cff), 0.6);
  const len = [0.55, 0.8, 0.78, 1.0][v.style];
  const cape = new Cape(len, 0.5, cloth, hem);
  const parts: GearPart[] = [{ bone: 'back', obj: cape.mesh }];
  const clasp = trimMat(Math.max(2, v.tier), v.rarity);
  for (const s of [-1, 1]) parts.push({ bone: 'torso', obj: m(new THREE.SphereGeometry(0.045, 12, 10), v.rarity >= 2 ? gemMat(v.rarity) : clasp, [s * 0.2, 0.45, 0.17]) });
  if (v.style === 2) parts.push({ bone: 'torso', obj: m(new THREE.TorusGeometry(0.2, 0.075, 12, 30), furMat(), [0, 0.47, -0.02], [Math.PI / 2, 0, 0], [1, 1, 0.8]) });
  return { parts, cape };
}

// ---------------------------------------------------------------- weapons
/** Orient a shape drawn with length along +y (width x, thickness z) so length→+z, width→y, thickness→x. */
function bladeOrient(geo: THREE.BufferGeometry) {
  geo.rotateX(Math.PI / 2);
  geo.rotateZ(Math.PI / 2);
  return geo;
}

function swordBlade(len: number, w: number, mat: THREE.Material) {
  const s = new THREE.Shape();
  s.moveTo(-w, 0);
  s.lineTo(-w * 0.85, len * 0.8);
  s.lineTo(0, len);
  s.lineTo(w * 0.85, len * 0.8);
  s.lineTo(w, 0);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.018, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.01, bevelSegments: 1 });
  geo.translate(0, 0, -0.009);
  return m(bladeOrient(geo), mat);
}

function buildMainhand(v: Visual): GearPiece {
  const g = new THREE.Group();
  const blade = bladeMat(v.tier, v.rarity);
  const guardMat = metalTrim(v);
  const grip = gripMat();
  const gem = gemMat(v.rarity);

  if (v.style === 0 || v.style === 3) {
    const big = v.style === 3;
    const len = big ? 1.0 : 0.66;
    const w = big ? 0.075 : 0.05;
    const b = swordBlade(len, w, blade);
    b.position.z = 0.1;
    g.add(b);
    if (big && v.rarity >= 2) {
      for (const s of [-1, 1]) g.add(m(new THREE.BoxGeometry(0.004, 0.022, len * 0.7), gem, [s * 0.021, 0, 0.1 + len * 0.38]));
    }
    g.add(m(new THREE.BoxGeometry(0.05, big ? 0.34 : 0.24, 0.05), guardMat, [0, 0, 0.09]));
    if (big) for (const s of [-1, 1]) g.add(m(new THREE.SphereGeometry(0.035, 10, 8), guardMat, [0, s * 0.17, 0.09]));
    g.add(m(new THREE.CylinderGeometry(0.026, 0.026, big ? 0.22 : 0.17, 10), grip, [0, 0, big ? -0.03 : 0], [Math.PI / 2, 0, 0]));
    g.add(m(new THREE.SphereGeometry(0.04, 12, 10), v.rarity >= 2 ? gem : guardMat, [0, 0, big ? -0.16 : -0.1]));
    if (v.rarity >= 2) g.add(m(new THREE.OctahedronGeometry(0.035), gem, [0, 0, 0.09], [0, 0, 0], [1.6, 1, 1]));
  } else if (v.style === 1) {
    g.add(m(new THREE.CylinderGeometry(0.024, 0.03, 0.78, 10), woodMat(), [0, 0, 0.24], [Math.PI / 2, 0, 0]));
    const s = new THREE.Shape();
    s.moveTo(-0.04, 0);
    s.lineTo(-0.055, 0.07);
    s.quadraticCurveTo(-0.21, 0.12, -0.17, 0.3);
    s.quadraticCurveTo(0.0, 0.22, 0.17, 0.3);
    s.quadraticCurveTo(0.21, 0.12, 0.055, 0.07);
    s.lineTo(0.04, 0);
    s.closePath();
    const geo = new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.01, bevelSegments: 1 });
    geo.translate(0, 0, -0.015);
    geo.rotateY(-Math.PI / 2);
    g.add(m(geo, blade, [0, 0.0, 0.52]));
    g.add(m(new THREE.CylinderGeometry(0.045, 0.045, 0.1, 12), guardMat, [0, 0, 0.52], [Math.PI / 2, 0, 0]));
    g.add(m(new THREE.ConeGeometry(0.03, 0.12, 8), guardMat, [0, -0.09, 0.52], [Math.PI, 0, 0]));
    if (v.rarity >= 2) g.add(m(new THREE.OctahedronGeometry(0.035), gem, [0.04, 0, 0.52]));
  } else {
    g.add(m(new THREE.CylinderGeometry(0.024, 0.03, 0.58, 10), grip, [0, 0, 0.14], [Math.PI / 2, 0, 0]));
    const head = new THREE.Group();
    head.position.z = 0.48;
    head.add(m(new THREE.IcosahedronGeometry(0.1, 1), blade));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      head.add(m(new THREE.BoxGeometry(0.022, 0.09, 0.18), guardMat, [Math.cos(a) * 0.09, Math.sin(a) * 0.09, 0], [0, 0, a - Math.PI / 2]));
    }
    head.add(m(new THREE.ConeGeometry(0.04, 0.12, 10), guardMat, [0, 0, 0.14], [Math.PI / 2, 0, 0]));
    if (v.rarity >= 2) head.add(m(new THREE.SphereGeometry(0.05, 14, 10), gem, [0, 0, 0], [0, 0, 0], [1.2, 1.2, 1.2]));
    g.add(head);
    g.add(m(new THREE.SphereGeometry(0.035, 10, 8), guardMat, [0, 0, -0.15]));
  }
  g.rotation.x = -0.3;
  return { parts: [{ bone: WEAPON_BONE, obj: g }] };
}

// ---------------------------------------------------------------- shields
function buildOffhand(v: Visual): GearPiece {
  const base = baseMat(v.tier, v.rarity);
  const trim = metalTrim(v);
  const paint = clothMat(v.hue, Math.max(1, v.tier));
  const face = new THREE.Group(); // faces +z

  const extrudeShape = (s: THREE.Shape, depth: number, mat: THREE.Material, z = 0, scale = 1) => {
    const geo = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.012, bevelSegments: 2, curveSegments: 18 });
    return m(geo, mat, [0, 0, z], [0, 0, 0], [scale, scale, 1]);
  };

  if (v.style === 0) {
    face.add(m(new THREE.CylinderGeometry(0.21, 0.21, 0.04, 32), v.tier === 0 ? woodMat() : base, [0, 0, 0], [Math.PI / 2, 0, 0]));
    face.add(m(new THREE.TorusGeometry(0.21, 0.022, 8, 40), trim));
    face.add(m(new THREE.SphereGeometry(0.065, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), v.rarity >= 2 ? gemMat(v.rarity) : trim, [0, 0, 0.02], [Math.PI / 2, 0, 0]));
  } else if (v.style === 1 || v.style === 2) {
    const s = new THREE.Shape();
    if (v.style === 1) {
      s.moveTo(0, 0.3);
      s.quadraticCurveTo(0.24, 0.3, 0.24, 0.1);
      s.quadraticCurveTo(0.22, -0.18, 0, -0.38);
      s.quadraticCurveTo(-0.22, -0.18, -0.24, 0.1);
      s.quadraticCurveTo(-0.24, 0.3, 0, 0.3);
    } else {
      const w = 0.24;
      const h = 0.36;
      const r = 0.06;
      s.moveTo(-w + r, -h);
      s.lineTo(w - r, -h);
      s.quadraticCurveTo(w, -h, w, -h + r);
      s.lineTo(w, h - r);
      s.quadraticCurveTo(w, h, w - r, h);
      s.lineTo(-w + r, h);
      s.quadraticCurveTo(-w, h, -w, h - r);
      s.lineTo(-w, -h + r);
      s.quadraticCurveTo(-w, -h, -w + r, -h);
    }
    face.add(extrudeShape(s, 0.03, base, -0.015));
    face.add(extrudeShape(s, 0.01, paint, 0.03, 0.82));
    if (v.style === 2) for (const y of [-0.18, 0.18]) face.add(m(new THREE.BoxGeometry(0.5, 0.035, 0.03), trim, [0, y, 0.045]));
    else face.add(m(new THREE.BoxGeometry(0.035, 0.55, 0.025), trim, [0, -0.03, 0.045]));
    face.add(m(new THREE.OctahedronGeometry(0.05), v.rarity >= 2 ? gemMat(v.rarity) : trim, [0, 0.05, 0.065], [0, 0, 0], [1, 1.2, 0.5]));
  } else {
    face.add(m(new THREE.CylinderGeometry(0.3, 0.3, 0.045, 40), base, [0, 0, 0], [Math.PI / 2, 0, 0]));
    face.add(m(new THREE.CylinderGeometry(0.23, 0.23, 0.02, 40), paint, [0, 0, 0.025], [Math.PI / 2, 0, 0]));
    face.add(m(new THREE.TorusGeometry(0.3, 0.028, 8, 48), trim));
    const star = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
      const r = i % 2 === 0 ? 0.17 : 0.07;
      if (i === 0) star.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else star.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    star.closePath();
    face.add(extrudeShape(star, 0.012, v.rarity >= 3 ? gemMat(v.rarity) : trim, 0.035));
  }
  const g = new THREE.Group();
  face.rotation.y = Math.PI / 2 - 0.5;
  face.position.set(0.09, 0.04, 0.04);
  g.add(face);
  return { parts: [{ bone: SHIELD_BONE, obj: g }] };
}

// ---------------------------------------------------------------- dispatch
export function buildGear(v: Visual): GearPiece {
  switch (v.slot) {
    case 'head':
      return buildHead(v);
    case 'shoulders':
      return buildShoulders(v);
    case 'chest':
      return buildChest(v);
    case 'hands':
      return buildHands(v);
    case 'legs':
      return buildLegs(v);
    case 'feet':
      return buildFeet(v);
    case 'back':
      return buildBack(v);
    case 'mainhand':
      return buildMainhand(v);
    case 'offhand':
      return buildOffhand(v);
  }
}

/** Dispose geometries (materials are shared and cached). */
export function disposeObject(o: THREE.Object3D) {
  o.traverse((c) => {
    const mesh = c as THREE.Mesh;
    if (mesh.isMesh) mesh.geometry.dispose();
  });
}
