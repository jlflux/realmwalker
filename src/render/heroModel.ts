import * as THREE from 'three';
import type { Slot, Visual } from '../sim/types.ts';
import { SLOTS } from '../sim/types.ts';
import { visualKey } from '../sim/items.ts';
import { buildGear, disposeObject, type Cape, type GearPiece } from './gear.ts';
import { blushMat, eyeMat, eyeShineMat, hairMat, shoeMat, skinMat, underMat, RARITY_HEX } from './materials.ts';
import { buildRig, type Rig } from './rig.ts';
import { ParticlePool, radialGlowTexture } from './fx.ts';

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, p: [number, number, number] = [0, 0, 0], s: [number, number, number] | number = 1, r: [number, number, number] = [0, 0, 0]) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(...p);
  if (typeof s === 'number') m.scale.setScalar(s);
  else m.scale.set(...s);
  m.rotation.set(...r);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

const ease = (t: number) => t * t * (3 - 2 * t);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export class HeroModel {
  /** world-positioned container; rotate this to face a direction */
  object = new THREE.Group();
  rig: Rig;
  private hair: THREE.Group;
  private pieces = new Map<Slot, { key: string; piece: GearPiece }>();
  private cape?: Cape;

  private moveBlend = 0;
  private phase = 0;
  private attackT = -1;
  private attackWide = false;
  private spinT = -1;
  private hitT = -1;
  private deadT = -1;
  private castT = -1;
  private lunge = 0;

  private aura?: { pool: ParticlePool; color: THREE.Color; rate: number; glow: THREE.Mesh };
  private auraAcc = 0;

  constructor() {
    this.rig = buildRig();
    this.object.add(this.rig.root);
    const b = this.rig.bones;
    const skin = skinMat();
    const under = underMat();

    // head
    const head = new THREE.Group();
    head.add(mesh(new THREE.SphereGeometry(0.4, 40, 30), skin, [0, 0.36, 0], [1, 0.94, 0.96]));
    for (const s of [-1, 1]) {
      head.add(mesh(new THREE.CapsuleGeometry(0.042, 0.05, 4, 10), eyeMat(), [s * 0.14, 0.33, 0.355], [1, 1, 0.5]));
      head.add(mesh(new THREE.SphereGeometry(0.016, 8, 6), eyeShineMat(), [s * 0.14 + 0.012, 0.36, 0.38]));
      const blush = mesh(new THREE.CircleGeometry(0.055, 16), blushMat(), [s * 0.24, 0.25, 0.3]);
      blush.lookAt(new THREE.Vector3(s * 0.7, 0.3, 1.2));
      blush.castShadow = false;
      head.add(blush);
    }
    head.add(mesh(new THREE.TorusGeometry(0.03, 0.009, 6, 12, Math.PI), eyeMat(), [0, 0.225, 0.37], 1, [0, 0, Math.PI]));
    b.head.add(head);

    // hair
    this.hair = new THREE.Group();
    const hm = hairMat();
    this.hair.add(mesh(new THREE.SphereGeometry(0.425, 32, 18, 0, Math.PI * 2, 0, Math.PI * 0.55), hm, [0, 0.37, -0.01], 1, [-0.42, 0, 0]));
    for (let i = -2; i <= 2; i++) {
      this.hair.add(mesh(new THREE.SphereGeometry(0.11, 12, 10), hm, [i * 0.1, 0.6 - Math.abs(i) * 0.03, 0.27 - Math.abs(i) * 0.03], [1.1, 0.55, 0.7], [0.5, 0, i * 0.25]));
    }
    this.hair.add(mesh(new THREE.ConeGeometry(0.09, 0.22, 10), hm, [0.05, 0.82, -0.05], 1, [-0.5, 0, -0.35]));
    b.head.add(this.hair);

    // torso, arms, legs
    b.torso.add(mesh(new THREE.CapsuleGeometry(0.24, 0.2, 8, 20), under, [0, 0.22, 0]));
    for (const side of ['L', 'R'] as const) {
      b[`shoulder${side}`].add(mesh(new THREE.CapsuleGeometry(0.075, 0.22, 6, 12), under, [0, -0.17, 0]));
      b[`hand${side}`].add(mesh(new THREE.SphereGeometry(0.085, 16, 12), skin));
      b[`leg${side}`].add(mesh(new THREE.CapsuleGeometry(0.085, 0.24, 6, 12), under, [0, -0.2, 0]));
      b[`foot${side}`].add(mesh(new THREE.CapsuleGeometry(0.085, 0.08, 6, 12), shoeMat(), [0, -0.04, 0.03], [1, 1, 0.7], [Math.PI / 2, 0, 0]));
    }
    this.restPose();
  }

  // ---------------------------------------------------------------- gear
  setVisuals(visuals: Partial<Record<Slot, Visual>>) {
    for (const slot of SLOTS) {
      const v = visuals[slot];
      const key = v ? visualKey(v) : '';
      const cur = this.pieces.get(slot);
      if ((cur?.key ?? '') === key) continue;
      if (cur) {
        for (const p of cur.piece.parts) {
          p.obj.parent?.remove(p.obj);
          disposeObject(p.obj);
        }
        this.pieces.delete(slot);
      }
      if (v) {
        const piece = buildGear(v);
        for (const p of piece.parts) this.rig.bones[p.bone].add(p.obj);
        this.pieces.set(slot, { key, piece });
      }
    }
    this.hair.visible = !this.pieces.get('head')?.piece.hidesHair;
    this.cape = this.pieces.get('back')?.piece.cape;
    this.updateAura(visuals);
  }

  private updateAura(visuals: Partial<Record<Slot, Visual>>) {
    const all = Object.values(visuals).filter(Boolean) as Visual[];
    const legendary = all.filter((v) => v.rarity === 4).length;
    const epic = all.filter((v) => v.rarity >= 3).length;
    const celestial = all.filter((v) => v.tier >= 5).length;
    let color: THREE.Color | null = null;
    let rate = 0;
    if (legendary > 0) {
      color = new THREE.Color(RARITY_HEX[4]);
      rate = 10 + legendary * 8;
    } else if (celestial >= 3) {
      color = new THREE.Color(0xfff0b8);
      rate = 14;
    } else if (epic >= 3) {
      color = new THREE.Color(RARITY_HEX[3]);
      rate = 6 + epic * 2;
    }
    if (!color) {
      if (this.aura) {
        this.object.remove(this.aura.pool.points, this.aura.glow);
        this.aura = undefined;
      }
      return;
    }
    if (!this.aura) {
      const pool = new ParticlePool(220);
      const glow = new THREE.Mesh(
        new THREE.PlaneGeometry(1.8, 1.8),
        new THREE.MeshBasicMaterial({ map: radialGlowTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
      );
      glow.rotation.x = -Math.PI / 2;
      glow.position.y = 0.02;
      this.object.add(pool.points, glow);
      this.aura = { pool, color, rate, glow };
    }
    this.aura.color = color;
    this.aura.rate = rate;
    (this.aura.glow.material as THREE.MeshBasicMaterial).color.copy(color).multiplyScalar(0.5);
  }

  // ---------------------------------------------------------------- animation triggers
  attack(wide = false) {
    this.attackT = 0;
    this.attackWide = wide;
  }
  whirlwind() {
    this.spinT = 0;
  }
  cast() {
    this.castT = 0;
  }
  hit() {
    if (this.hitT < 0 || this.hitT > 0.1) this.hitT = 0;
  }
  die() {
    this.deadT = 0;
  }
  revive() {
    this.deadT = -1;
    this.restPose();
  }
  get dead() {
    return this.deadT >= 0;
  }

  private restPose() {
    const b = this.rig.bones;
    for (const k of Object.keys(b) as (keyof typeof b)[]) b[k].rotation.set(0, 0, 0);
    b.hips.position.y = 0.52;
    this.rig.root.rotation.set(0, 0, 0);
    this.rig.root.position.set(0, 0, 0);
  }

  // ---------------------------------------------------------------- update
  update(dt: number, time: number, moving: boolean) {
    const b = this.rig.bones;
    this.moveBlend = THREE.MathUtils.damp(this.moveBlend, moving && this.deadT < 0 ? 1 : 0, 8, dt);
    const mb = this.moveBlend;
    this.phase += dt * 10 * mb;

    if (this.deadT >= 0) {
      this.deadT += dt;
      const k = ease(Math.min(1, this.deadT / 0.6));
      this.rig.root.rotation.x = -1.45 * k;
      this.rig.root.position.y = 0.12 * k;
      this.rig.root.position.z = -0.3 * k;
      b.shoulderL.rotation.x = lerp(b.shoulderL.rotation.x, -2.4, k);
      b.shoulderR.rotation.x = lerp(b.shoulderR.rotation.x, -2.4, k);
      this.cape?.update(time, 0);
      this.updateAuraParticles(dt);
      return;
    }

    const breathe = Math.sin(time * 2.2);
    const run = Math.sin(this.phase);
    b.hips.position.y = 0.52 + Math.abs(run) * 0.06 * mb + breathe * 0.006;
    b.torso.rotation.x = 0.14 * mb + breathe * 0.012;
    b.torso.rotation.y = 0;
    b.head.rotation.x = -0.08 * mb + breathe * 0.02;
    b.legL.rotation.x = run * 0.75 * mb;
    b.legR.rotation.x = -run * 0.75 * mb;
    b.footL.rotation.x = Math.max(0, -run) * 0.5 * mb;
    b.footR.rotation.x = Math.max(0, run) * 0.5 * mb;

    // weapon arm (L) and shield arm (R) defaults
    let wx = -0.55 + run * 0.35 * mb + breathe * 0.03;
    let wz = -0.18;
    let sx = -0.65 - run * 0.25 * mb;
    let sz = 0.22;
    this.lunge = THREE.MathUtils.damp(this.lunge, 0, 10, dt);

    if (this.attackT >= 0) {
      this.attackT += dt / 0.42;
      const t = this.attackT;
      if (t < 0.38) {
        const k = ease(t / 0.38);
        wx = lerp(wx, this.attackWide ? -2.9 : -2.75, k);
        wz = lerp(wz, this.attackWide ? -1.0 : -0.25, k);
        b.torso.rotation.y = lerp(0, this.attackWide ? 0.7 : 0.3, k);
      } else if (t < 0.6) {
        const k = ease((t - 0.38) / 0.22);
        wx = lerp(this.attackWide ? -2.9 : -2.75, this.attackWide ? -1.0 : -0.15, k);
        wz = lerp(this.attackWide ? -1.0 : -0.25, this.attackWide ? 0.4 : -0.18, k);
        b.torso.rotation.y = lerp(this.attackWide ? 0.7 : 0.3, this.attackWide ? -0.6 : -0.25, k);
        this.lunge = 0.18 * Math.sin(k * Math.PI);
      } else if (t < 1) {
        const k = ease((t - 0.6) / 0.4);
        wx = lerp(this.attackWide ? -1.0 : -0.15, wx, k);
        wz = lerp(this.attackWide ? 0.4 : -0.18, wz, k);
        b.torso.rotation.y = lerp(this.attackWide ? -0.6 : -0.25, 0, k);
      } else {
        this.attackT = -1;
      }
    }

    if (this.spinT >= 0) {
      this.spinT += dt / 0.95;
      const k = this.spinT;
      if (k >= 1) {
        this.spinT = -1;
        this.rig.root.rotation.y = 0;
      } else {
        this.rig.root.rotation.y = ease(k) * Math.PI * 4;
        wx = -1.5;
        wz = -1.45;
        sx = -1.3;
        sz = 1.2;
      }
    }

    if (this.castT >= 0) {
      this.castT += dt / 0.7;
      const k = Math.sin(Math.min(1, this.castT) * Math.PI);
      sx = lerp(sx, -2.8, k);
      wx = lerp(wx, -2.8, k);
      if (this.castT >= 1) this.castT = -1;
    }

    if (this.hitT >= 0) {
      this.hitT += dt / 0.25;
      const k = Math.sin(Math.min(1, this.hitT) * Math.PI);
      b.torso.rotation.x -= 0.25 * k;
      this.lunge -= 0.06 * k;
      if (this.hitT >= 1) this.hitT = -1;
    }

    b.shoulderL.rotation.set(wx, 0, wz);
    b.shoulderR.rotation.set(sx, 0, sz);
    this.rig.root.position.z = this.lunge;
    this.rig.root.position.y = 0;
    this.rig.root.rotation.x = 0;

    this.cape?.update(time, mb + (this.spinT >= 0 ? 0.8 : 0));
    this.updateAuraParticles(dt);
  }

  private updateAuraParticles(dt: number) {
    if (!this.aura) return;
    const { pool, color, rate } = this.aura;
    this.auraAcc += dt * rate;
    const wp = new THREE.Vector3();
    this.object.getWorldPosition(wp);
    while (this.auraAcc >= 1) {
      this.auraAcc--;
      const a = Math.random() * Math.PI * 2;
      const r = 0.25 + Math.random() * 0.35;
      // particles live in the hero's local space
      pool.emit({
        pos: new THREE.Vector3(Math.cos(a) * r, 0.05 + Math.random() * 0.6, Math.sin(a) * r),
        vel: new THREE.Vector3(0, 0.6 + Math.random() * 0.6, 0),
        color,
        size: 0.18,
        life: 1.4,
        spread: 0.15,
        drag: 0.3,
      });
    }
    pool.update(dt);
    void wp;
    const glow = this.aura.glow.material as THREE.MeshBasicMaterial;
    glow.opacity = 0.75 + Math.sin(performance.now() / 400) * 0.2;
  }

  dispose() {
    for (const { piece } of this.pieces.values()) for (const p of piece.parts) disposeObject(p.obj);
    this.object.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) m.geometry.dispose();
    });
  }
}
