import * as THREE from 'three';
import { ENEMIES, type EnemyKind } from '../sim/data.ts';

const ease = (t: number) => t * t * (3 - 2 * t);

/**
 * Procedural monsters. Built facing local +z; the scene turns them to face the hero.
 * Each enemy owns its materials so hit-flashes don't bleed between enemies.
 */
export class EnemyModel {
  object = new THREE.Group();
  body = new THREE.Group();
  kind: EnemyKind;
  boss: boolean;
  height: number;
  private mats: THREE.MeshStandardMaterial[] = [];
  private parts: Record<string, THREE.Object3D> = {};
  private t = Math.random() * 10;
  private attackT = -1;
  private hitT = -1;
  deathT = -1;
  private walk = 0;

  constructor(kindId: string, boss: boolean) {
    this.kind = ENEMIES[kindId];
    this.boss = boss;
    this.object.add(this.body);
    this.height = this.build();
    if (boss) {
      this.object.scale.setScalar(1.85);
      this.addCrown();
    }
  }

  private mat(color: THREE.ColorRepresentation, o: Partial<THREE.MeshStandardMaterialParameters> = {}) {
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...o });
    m.userData.baseEmissive = (m.emissive as THREE.Color).clone();
    m.userData.baseIntensity = m.emissiveIntensity;
    this.mats.push(m);
    return m;
  }

  private mesh(geo: THREE.BufferGeometry, mat: THREE.Material, p: [number, number, number] = [0, 0, 0], s: [number, number, number] | number = 1, r: [number, number, number] = [0, 0, 0], parent: THREE.Object3D = this.body) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(...p);
    if (typeof s === 'number') m.scale.setScalar(s);
    else m.scale.set(...s);
    m.rotation.set(...r);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  private eyes(y: number, z: number, spread: number, size: number, parent: THREE.Object3D = this.body, glow?: number) {
    const eye = glow !== undefined ? this.mat(glow, { emissive: glow, emissiveIntensity: 2.5 }) : this.mat(0x15101a, { roughness: 0.2 });
    const shine = new THREE.MeshBasicMaterial({ color: 0xffffff });
    for (const s of [-1, 1]) {
      this.mesh(new THREE.SphereGeometry(size, 14, 10), eye, [s * spread, y, z], [1, 1.25, 0.6], [0, 0, 0], parent);
      if (glow === undefined) this.mesh(new THREE.SphereGeometry(size * 0.35, 8, 6), shine, [s * spread + size * 0.3, y + size * 0.4, z + size * 0.45], 1, [0, 0, 0], parent);
    }
  }

  private build(): number {
    const k = this.kind;
    switch (k.model) {
      case 'slime': {
        const jelly = this.mat(k.color, { roughness: 0.15, metalness: 0, transparent: true, opacity: 0.86, emissive: k.color, emissiveIntensity: 0.18 });
        const blob = this.mesh(new THREE.SphereGeometry(0.42, 36, 26), jelly, [0, 0.34, 0], [1, 0.8, 1]);
        this.parts.blob = blob;
        this.mesh(new THREE.SphereGeometry(0.14, 16, 12), this.mat(k.accent, { emissive: k.accent, emissiveIntensity: 0.8 }), [0.05, 0.3, -0.05]);
        this.mesh(new THREE.SphereGeometry(0.08, 12, 10), this.mat(0xffffff, { transparent: true, opacity: 0.5, roughness: 0 }), [-0.18, 0.55, 0.22]);
        this.eyes(0.4, 0.33, 0.13, 0.06);
        return 0.75;
      }
      case 'shroom': {
        const stem = this.mat(k.accent, { roughness: 0.8 });
        const cap = this.mat(k.color, { roughness: 0.55 });
        this.mesh(new THREE.CapsuleGeometry(0.17, 0.22, 6, 16), stem, [0, 0.36, 0]);
        this.mesh(new THREE.SphereGeometry(0.4, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), cap, [0, 0.58, 0], [1, 0.72, 1]);
        this.mesh(new THREE.CylinderGeometry(0.4, 0.32, 0.05, 32), stem, [0, 0.58, 0]);
        const spot = this.mat(0xfff7e6, { roughness: 0.7 });
        for (let i = 0; i < 7; i++) {
          const a = i * 2.3;
          const pol = 0.35 + (i % 3) * 0.3;
          const p = new THREE.Vector3(Math.sin(pol) * Math.cos(a), Math.cos(pol) * 0.72, Math.sin(pol) * Math.sin(a)).multiplyScalar(0.4);
          const sp = this.mesh(new THREE.SphereGeometry(0.06, 10, 8), spot, [p.x, 0.58 + p.y, p.z], [1, 0.4, 1]);
          sp.lookAt(sp.position.clone().multiplyScalar(2));
        }
        this.eyes(0.4, 0.15, 0.08, 0.04);
        for (const s of [-1, 1]) this.parts[`leg${s}`] = this.mesh(new THREE.CapsuleGeometry(0.06, 0.08, 4, 8), stem, [s * 0.09, 0.08, 0]);
        return 0.9;
      }
      case 'wolf': {
        const fur = this.mat(k.color, { roughness: 0.9 });
        const dark = this.mat(new THREE.Color(k.color).multiplyScalar(0.6), { roughness: 0.9 });
        const thorn = this.mat(k.accent, { roughness: 0.5, emissive: k.accent, emissiveIntensity: k.id === 'hellhound' ? 1.6 : 0.25 });
        this.mesh(new THREE.CapsuleGeometry(0.2, 0.42, 8, 16), fur, [0, 0.48, -0.05], [1, 0.95, 1], [Math.PI / 2, 0, 0]);
        const head = new THREE.Group();
        head.position.set(0, 0.66, 0.36);
        this.body.add(head);
        this.parts.head = head;
        this.mesh(new THREE.SphereGeometry(0.19, 20, 16), fur, [0, 0, 0], [1, 0.95, 1.1], [0, 0, 0], head);
        this.mesh(new THREE.BoxGeometry(0.15, 0.11, 0.2), dark, [0, -0.05, 0.17], 1, [0.1, 0, 0], head);
        this.mesh(new THREE.SphereGeometry(0.035, 8, 6), this.mat(0x111111), [0, -0.01, 0.27], 1, [0, 0, 0], head);
        for (const s of [-1, 1]) this.mesh(new THREE.ConeGeometry(0.06, 0.16, 8), dark, [s * 0.11, 0.17, -0.02], 1, [-0.2, 0, s * -0.25], head);
        this.eyes(0.05, 0.15, 0.08, 0.032, head, k.id === 'hellhound' ? k.accent : undefined);
        for (let i = 0; i < 5; i++) this.mesh(new THREE.ConeGeometry(0.045, 0.16 - Math.abs(i - 1.5) * 0.02, 8), thorn, [0, 0.7, 0.22 - i * 0.13], 1, [-0.35, 0, 0]);
        const legs: THREE.Object3D[] = [];
        for (const [x, z] of [[-0.12, 0.22], [0.12, 0.22], [-0.12, -0.3], [0.12, -0.3]]) {
          const leg = new THREE.Group();
          leg.position.set(x, 0.42, z);
          this.body.add(leg);
          this.mesh(new THREE.CapsuleGeometry(0.055, 0.22, 4, 8), fur, [0, -0.2, 0], 1, [0, 0, 0], leg);
          this.mesh(new THREE.SphereGeometry(0.065, 8, 6), dark, [0, -0.36, 0.03], [1, 0.6, 1.3], [0, 0, 0], leg);
          legs.push(leg);
        }
        legs.forEach((l, i) => (this.parts[`leg${i}`] = l));
        const tail = this.mesh(new THREE.ConeGeometry(0.07, 0.35, 8), fur, [0, 0.58, -0.55], 1, [-2.2, 0, 0]);
        this.parts.tail = tail;
        return 0.9;
      }
      case 'imp': {
        const skin = this.mat(k.color, { emissive: k.color, emissiveIntensity: 0.9, roughness: 0.5 });
        const dark = this.mat(0x2a0d08, { roughness: 0.7 });
        const float = new THREE.Group();
        float.position.y = 0.55;
        this.body.add(float);
        this.parts.float = float;
        this.mesh(new THREE.SphereGeometry(0.27, 28, 20), skin, [0, 0, 0], [1, 1.05, 1], [0, 0, 0], float);
        this.mesh(new THREE.SphereGeometry(0.2, 20, 14), this.mat(k.accent, { emissive: k.accent, emissiveIntensity: 1.5 }), [0, -0.05, 0.1], [1, 1, 0.8], [0, 0, 0], float);
        for (const s of [-1, 1]) {
          this.mesh(new THREE.ConeGeometry(0.05, 0.2, 8), dark, [s * 0.15, 0.26, 0], 1, [0, 0, -s * 0.5], float);
          const wing = new THREE.Group();
          wing.position.set(s * 0.2, 0.08, -0.12);
          float.add(wing);
          const shape = new THREE.Shape();
          shape.moveTo(0, 0);
          shape.lineTo(s * 0.42, 0.22);
          shape.lineTo(s * 0.34, 0.02);
          shape.lineTo(s * 0.4, -0.12);
          shape.lineTo(s * 0.2, -0.05);
          shape.closePath();
          this.mesh(new THREE.ShapeGeometry(shape), new THREE.MeshStandardMaterial({ color: 0x3a120a, side: THREE.DoubleSide, roughness: 0.7 }), [0, 0, 0], 1, [0, s * 0.4, 0], wing);
          this.parts[`wing${s}`] = wing;
        }
        this.eyes(0.06, 0.24, 0.09, 0.04, float, 0xfff2a0);
        this.mesh(new THREE.ConeGeometry(0.04, 0.3, 6), dark, [0, -0.25, -0.2], 1, [-2.4, 0, 0], float);
        return 1.0;
      }
      case 'golem': {
        const rock = this.mat(k.color, { roughness: 0.95, flatShading: true });
        const glow = this.mat(k.accent, { emissive: k.accent, emissiveIntensity: 2.2 });
        const rockGeo = (r: number, detail = 0) => {
          const g = new THREE.DodecahedronGeometry(r, detail);
          const p = g.attributes.position as THREE.BufferAttribute;
          for (let i = 0; i < p.count; i++) {
            const f = 1 + Math.sin(p.getX(i) * 13 + p.getY(i) * 7) * 0.08;
            p.setXYZ(i, p.getX(i) * f, p.getY(i) * f, p.getZ(i) * f);
          }
          g.computeVertexNormals();
          return g;
        };
        this.mesh(rockGeo(0.36), rock, [0, 0.62, 0], [1.1, 1, 0.9]);
        this.mesh(rockGeo(0.17), rock, [0, 1.02, 0.06]);
        this.eyes(1.04, 0.2, 0.07, 0.03, this.body, k.accent);
        for (let i = 0; i < 4; i++) this.mesh(new THREE.OctahedronGeometry(0.06), glow, [Math.sin(i * 1.7) * 0.25, 0.5 + i * 0.09, 0.3], [0.6, 1.4, 0.4], [0, 0, i]);
        for (const s of [-1, 1]) {
          const arm = new THREE.Group();
          arm.position.set(s * 0.44, 0.8, 0);
          this.body.add(arm);
          this.mesh(rockGeo(0.13), rock, [0, -0.12, 0], 1, [0, 0, 0], arm);
          this.mesh(rockGeo(0.19), rock, [s * 0.03, -0.38, 0.05], 1, [0, 0, 0], arm);
          this.parts[`arm${s}`] = arm;
          this.mesh(rockGeo(0.14), rock, [s * 0.18, 0.13, 0], [1, 0.9, 1]);
        }
        return 1.25;
      }
      case 'wraith': {
        const robe = this.mat(k.color, { transparent: true, opacity: 0.78, roughness: 0.3, emissive: k.accent, emissiveIntensity: 0.25, side: THREE.DoubleSide });
        const float = new THREE.Group();
        float.position.y = 0.2;
        this.body.add(float);
        this.parts.float = float;
        const cone = new THREE.ConeGeometry(0.36, 0.9, 24, 6, true);
        const p = cone.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < p.count; i++) if (p.getY(i) < -0.3) p.setY(i, p.getY(i) + Math.sin(Math.atan2(p.getZ(i), p.getX(i)) * 6) * 0.06);
        cone.computeVertexNormals();
        this.mesh(cone, robe, [0, 0.5, 0], 1, [0, 0, 0], float);
        this.mesh(new THREE.SphereGeometry(0.24, 24, 18), robe, [0, 0.95, 0], [1, 1.05, 1], [0, 0, 0], float);
        this.mesh(new THREE.SphereGeometry(0.17, 18, 14), this.mat(0x0b1020), [0, 0.93, 0.08], [1, 1, 0.8], [0, 0, 0], float);
        this.eyes(0.95, 0.22, 0.07, 0.03, float, k.accent);
        const shard = this.mat(0xdff6ff, { emissive: k.accent, emissiveIntensity: 1.2, roughness: 0.1, metalness: 0.3 });
        const orbit = new THREE.Group();
        orbit.position.y = 0.7;
        float.add(orbit);
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * Math.PI * 2;
          this.mesh(new THREE.OctahedronGeometry(0.06), shard, [Math.cos(a) * 0.5, Math.sin(a * 2) * 0.1, Math.sin(a) * 0.5], [0.6, 1.6, 0.6], [0, 0, 0], orbit);
        }
        this.parts.orbit = orbit;
        for (const s of [-1, 1]) {
          const arm = this.mesh(new THREE.ConeGeometry(0.07, 0.4, 10, 1, true), robe, [s * 0.3, 0.68, 0.06], 1, [0.3, 0, s * 2.6], float);
          this.parts[`arm${s}`] = arm;
        }
        return 1.25;
      }
    }
  }

  private addCrown() {
    const gold = this.mat(0xf2c04f, { metalness: 1, roughness: 0.25, emissive: 0x6a3c00, emissiveIntensity: 0.5 });
    const crown = new THREE.Group();
    crown.position.y = this.height + 0.04;
    crown.add(new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.16, 0.07, 20, 1, true), gold));
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const c = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.1, 6), gold);
      c.position.set(Math.cos(a) * 0.15, 0.07, Math.sin(a) * 0.15);
      crown.add(c);
    }
    const head = this.parts.head ?? this.parts.float;
    if (head && this.kind.model === 'wolf') {
      crown.position.set(0, 0.2, 0);
      head.add(crown);
    } else if (this.parts.float) {
      crown.position.y = this.height - this.parts.float.position.y + 0.02;
      this.parts.float.add(crown);
    } else this.body.add(crown);
  }

  // ---------------------------------------------------------------- anims
  attack() {
    this.attackT = 0;
  }
  hit() {
    this.hitT = 0;
  }
  die() {
    this.deathT = 0;
  }

  update(dt: number, moving: boolean) {
    this.t += dt;
    const t = this.t;
    const P = this.parts;
    this.walk += dt * (moving ? 9 : 0);
    let lunge = 0;
    if (this.attackT >= 0) {
      this.attackT += dt / 0.45;
      const k = this.attackT;
      lunge = k < 0.4 ? -0.12 * ease(k / 0.4) : k < 0.6 ? -0.12 + 0.5 * ease((k - 0.4) / 0.2) : 0.38 * (1 - ease((k - 0.6) / 0.4));
      if (k >= 1) this.attackT = -1;
    }
    this.body.position.z = lunge;
    this.body.position.y = 0;
    this.body.scale.set(1, 1, 1);
    this.body.rotation.set(0, 0, 0);

    switch (this.kind.model) {
      case 'slime': {
        const hop = moving ? Math.abs(Math.sin(this.walk * 0.6)) : 0;
        const sq = Math.sin(t * 4) * 0.05;
        this.body.position.y = hop * 0.25;
        this.body.scale.set(1 + sq, 1 - sq + hop * 0.1, 1 + sq);
        break;
      }
      case 'shroom':
        this.body.rotation.z = Math.sin(t * 3 + this.walk) * 0.08;
        P['leg-1'].position.y = 0.08 + Math.max(0, Math.sin(this.walk)) * 0.06;
        P['leg1'].position.y = 0.08 + Math.max(0, -Math.sin(this.walk)) * 0.06;
        this.body.scale.y = 1 + Math.sin(t * 2.5) * 0.02;
        break;
      case 'wolf': {
        const w = this.walk;
        [0, 3].forEach((i) => (P[`leg${i}`].rotation.x = Math.sin(w) * 0.6));
        [1, 2].forEach((i) => (P[`leg${i}`].rotation.x = -Math.sin(w) * 0.6));
        P.head.rotation.x = Math.sin(t * 2) * 0.05 + (this.attackT >= 0 ? -0.3 : 0);
        P.tail.rotation.z = Math.sin(t * 6) * 0.3;
        this.body.position.y = Math.abs(Math.sin(w)) * 0.04;
        break;
      }
      case 'imp':
        P.float.position.y = 0.55 + Math.sin(t * 2.4) * 0.08;
        P['wing-1'].rotation.y = -0.4 + Math.sin(t * 14) * 0.5;
        P['wing1'].rotation.y = 0.4 - Math.sin(t * 14) * 0.5;
        break;
      case 'golem':
        this.body.rotation.z = Math.sin(this.walk * 0.5) * 0.06;
        P['arm-1'].rotation.x = Math.sin(t * 1.5) * 0.12 - (this.attackT >= 0 ? 1.2 * Math.sin(Math.min(1, this.attackT) * Math.PI) : 0);
        P['arm1'].rotation.x = -Math.sin(t * 1.5) * 0.12;
        break;
      case 'wraith':
        P.float.position.y = 0.2 + Math.sin(t * 1.8) * 0.08;
        P.orbit.rotation.y = t * 1.5;
        P['arm-1'].rotation.x = 0.3 + Math.sin(t * 2) * 0.15;
        P['arm1'].rotation.x = 0.3 - Math.sin(t * 2) * 0.15;
        break;
    }

    // hit flash
    if (this.hitT >= 0) {
      this.hitT += dt / 0.18;
      const k = 1 - Math.min(1, this.hitT);
      for (const m of this.mats) {
        m.emissive.copy(m.userData.baseEmissive).lerp(new THREE.Color(0xffffff), k * 0.8);
        m.emissiveIntensity = THREE.MathUtils.lerp(m.userData.baseIntensity, 1.2, k);
      }
      this.body.scale.multiplyScalar(1 + k * 0.08);
      if (this.hitT >= 1) this.hitT = -1;
    }

    if (this.deathT >= 0) {
      this.deathT += dt / 0.55;
      const k = Math.min(1, this.deathT);
      this.object.rotation.z = k * 0.6;
      const s = (this.boss ? 1.85 : 1) * (1 - ease(k) * 0.95);
      this.object.scale.setScalar(Math.max(0.001, s));
      this.object.position.y = -ease(k) * 0.2;
    }
  }

  get deathDone() {
    return this.deathT >= 1;
  }

  dispose() {
    this.object.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      }
    });
  }
}
