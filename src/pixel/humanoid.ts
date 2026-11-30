// Pixel paper-doll: every equipped slot is drawn as its own layer, in its
// material tier, so loot shows up on the character immediately.
import { CLOTH_HUES } from '../sim/data.ts';
import type { Rarity, Slot, Visual } from '../sim/types.ts';
import { PB, and, box, ell, hash, hex, or, ramp, shadeHex, type Mask, type Ramp } from './pb.ts';

export type Dir = 'down' | 'up' | 'side';
export type Pose = 'idle0' | 'idle1' | 'walk0' | 'walk1' | 'walk2' | 'walk3' | 'atk0' | 'atk1' | 'atk2' | 'atk3' | 'spin' | 'cast' | 'hurt';

export const RARITY_HEX = ['#c4c4c4', '#3fd35a', '#3b8cff', '#b44cff', '#ff9a1f'];

interface TierPal {
  m: Ramp;
  trim: string;
  blade: [string, string];
}
const TIER: TierPal[] = [
  { m: ['#8a5a33', '#5e3b1f', '#b07a48'], trim: '#4a2c1a', blade: ['#b5aea4', '#7d766c'] },
  { m: ['#9ba3ad', '#646b75', '#c9ced5'], trim: '#6b4424', blade: ['#cfd4da', '#858c95'] },
  { m: ['#d6dee8', '#8e9cb3', '#ffffff'], trim: '#c8a25a', blade: ['#f0f4f8', '#a9b6c6'] },
  { m: ['#e3b24a', '#a97a1e', '#fff0b0'], trim: '#8a1e2e', blade: ['#fff4d0', '#d8a94a'] },
  { m: ['#414c6c', '#262d44', '#5d6a92'], trim: '#3b8cff', blade: ['#aebfe6', '#5d6a92'] },
  { m: ['#eef2ff', '#aebad8', '#ffffff'], trim: '#ffd36b', blade: ['#ffffff', '#c9d6f2'] },
];
function tierPal(v: Visual): TierPal {
  const p = TIER[v.tier];
  if (v.tier === 4) return { ...p, trim: RARITY_HEX[Math.max(2, v.rarity)] };
  return p;
}
const cloth = (v: Visual): Ramp => {
  let c = hex(CLOTH_HUES[v.hue % CLOTH_HUES.length]);
  if (v.tier === 0) c = shadeHex(c, 0.85);
  return ramp(c);
};
const gem = (r: Rarity) => RARITY_HEX[r];

/** Runic gear gets glowing rune pixels scattered over its surface. */
function runes(pb: PB, m: Mask, x0: number, y0: number, x1: number, y1: number, v: Visual) {
  if (v.tier < 4) return;
  const c = v.tier === 4 ? RARITY_HEX[Math.max(2, v.rarity)] : '#ffe9a0';
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (m(x, y) && m(x + 1, y) && m(x, y + 1) && hash(x * 3 + v.style, y * 7) > 0.82) pb.set(x, y, c);
}

export interface NpcOutfit {
  body: string;
  legs?: string;
  robe?: boolean;
  apron?: string;
  hood?: string;
  staff?: boolean;
}

export interface Look {
  gear: Partial<Record<Slot, Visual>>;
  skin?: [string, string];
  hair?: string;
  hairStyle?: 'messy' | 'bald' | 'bun' | 'long';
  beard?: string;
  outfit?: NpcOutfit;
}

const SKIN: [string, string] = ['#f6cfa8', '#dca27c'];
const UNDER: Ramp = ['#c9b48e', '#9c8762', '#ddcaa4'];
const PANTS: Ramp = ['#6d5c4a', '#4e4034', '#85735f'];
const SHOES: Ramp = ['#4a3626', '#30221a', '#5e4632'];

// ---------------------------------------------------------------- weapons & shields
export function drawWeapon(pb: PB, x0: number, y0: number, ang: number, v: Visual) {
  const p = tierPal(v);
  const cx = Math.cos(ang);
  const cy = Math.sin(ang);
  const nx = -cy;
  const ny = cx;
  const at = (t: number, k = 0): [number, number] => [x0 + cx * t + nx * k, y0 + cy * t + ny * k];
  const grip = '#4a2c1a';
  const guard = v.tier < 2 ? '#8a6a4a' : p.trim;
  const edge = v.rarity === 4 ? gem(4) : p.blade[1];
  if (v.style === 0 || v.style === 3) {
    const big = v.style === 3;
    const len = (big ? 15 : 10) + Math.min(v.tier, 3) * 0.5;
    for (let t = -3; t <= 0; t += 0.5) pb.set(...at(t), grip);
    pb.set(...at(-4), v.rarity >= 2 ? gem(v.rarity) : guard);
    for (let k = big ? -3 : -2.5; k <= (big ? 3 : 2.5); k += 0.5) pb.set(...at(1, k), guard);
    for (let t = 2; t <= len; t += 0.4) {
      const tip = t > len - 1.5;
      pb.set(...at(t), p.blade[0]);
      pb.set(...at(t, 0.9), tip ? p.blade[0] : edge);
      if (big) {
        pb.set(...at(t, -0.9), p.blade[0]);
        if (!tip) pb.set(...at(t, 1.8), edge);
        if (v.rarity >= 2 && t > 3 && t < len - 3) pb.set(...at(t), gem(v.rarity));
      }
    }
  } else if (v.style === 1) {
    const len = 12;
    for (let t = -3; t <= len; t += 0.5) pb.set(...at(t), t < 0 ? grip : '#7a5232');
    // axe head: wedge on one side near the end
    for (let t = len - 4; t <= len; t += 0.5)
      for (let k = 1; k <= 4 + (t - (len - 4)) * 0.4; k += 0.5) pb.set(...at(t, k), k > 3.4 + (t - (len - 4)) * 0.4 ? edge : p.blade[0]);
    pb.set(...at(len + 0.5), guard);
    if (v.rarity >= 2) pb.set(...at(len - 2, 1), gem(v.rarity));
  } else {
    const len = 10;
    for (let t = -3; t <= len; t += 0.5) pb.set(...at(t), t < 0 ? grip : '#6b4424');
    const [hx, hy] = at(len + 1.5);
    pb.shape(ell(hx, hy, 2.6, 2.6), hx - 3, hy - 3, hx + 3, hy + 3, [p.m[0], p.m[1], p.m[2]]);
    for (const [dx, dy] of [
      [0, -3.5],
      [0, 3.5],
      [-3.5, 0],
      [3.5, 0],
    ])
      pb.set(hx + dx, hy + dy, p.blade[1]);
    if (v.rarity >= 2) pb.set(hx, hy, gem(v.rarity));
  }
}

export function drawShield(pb: PB, x: number, y: number, v: Visual) {
  const p = tierPal(v);
  const face = cloth(v);
  if (v.style === 0) {
    const m = ell(x, y, 3.6, 4.2);
    pb.shape(m, x - 4, y - 5, x + 4, y + 5, v.tier === 0 ? ['#a8743f', '#7a4f2a', '#c9935a'] : p.m);
    pb.set(x - 0.5, y - 0.5, v.rarity >= 2 ? gem(v.rarity) : '#d8dde6');
    return;
  }
  if (v.style === 3) {
    const m = ell(x, y, 5, 5.4);
    pb.shape(m, x - 6, y - 6, x + 6, y + 6, p.m);
    pb.shape(ell(x, y, 3.6, 4), x - 5, y - 5, x + 5, y + 5, face);
    for (const [dx, dy] of [
      [0, -2],
      [0, -1],
      [0, 0],
      [0, 1],
      [0, 2],
      [-2, 0],
      [-1, 0],
      [1, 0],
      [2, 0],
    ])
      pb.set(x + dx - 0.5, y + dy - 0.5, v.rarity >= 3 ? gem(v.rarity) : p.trim);
    return;
  }
  const tower = v.style === 2;
  const m: Mask = tower
    ? and(box(x - 4, y - 5, x + 3, y + 6), (px, py) => !((px === x - 4 || px === x + 3) && (py === y - 5 || py === y + 6)))
    : (px, py) => {
        const dy = py + 0.5 - y;
        const half = dy < 0 ? 4.4 : 4.4 * (1 - dy / 6.5);
        return Math.abs(px + 0.5 - x) <= half && dy >= -4.5 && dy <= 6;
      };
  pb.shape(m, x - 6, y - 6, x + 6, y + 7, p.m);
  pb.shape(and(m, (px, py) => Math.abs(px + 0.5 - x) <= (tower ? 2.6 : 3.1) && py >= y - 3.5 && py <= y + (tower ? 5 : 4)), x - 5, y - 5, x + 5, y + 6, face);
  for (let k = -3; k <= 3; k++) pb.set(x - 0.5, y + k, p.trim);
  for (let k = -2; k <= 2; k++) pb.set(x - 0.5 + k, y - 1, p.trim);
  if (v.rarity >= 2) pb.set(x - 0.5, y - 1, gem(v.rarity));
}

// ---------------------------------------------------------------- full character
const CX = 24;
export const FEET = 44;
export const SPRITE = 48;

export function humanoid(look: Look, dir: Dir, pose: Pose, spinAng = 0): HTMLCanvasElement {
  const pb = new PB(SPRITE, SPRITE);
  const g = look.gear;
  const skin = look.skin ?? SKIN;
  const o = look.outfit;
  const cx = CX;
  const bob = pose === 'idle1' || pose === 'walk1' || pose === 'walk3' ? 1 : pose === 'atk1' ? -1 : 0;
  const lunge = pose === 'atk1' || pose === 'atk2' ? 1 : 0;
  const lift = pose === 'walk0' ? [2, 0] : pose === 'walk2' ? [0, 2] : [0, 0];
  const by = bob + (pose === 'hurt' ? 1 : 0);

  const fwd = dir === 'down' ? Math.PI / 2 : dir === 'up' ? -Math.PI / 2 : 0;
  let wAng = fwd + (dir === 'side' ? 0.6 : dir === 'down' ? 0.35 : -0.35);
  if (pose === 'atk0') wAng = fwd - 2.3;
  if (pose === 'atk1') wAng = fwd - 0.3;
  if (pose === 'atk2') wAng = fwd + 0.7;
  if (pose === 'atk3') wAng = fwd + 0.5;
  if (pose === 'spin') wAng = spinAng;
  if (pose === 'cast') wAng = -Math.PI / 2 - 0.2;
  const raise = pose === 'atk0' ? 5 : pose === 'atk1' ? 2 : pose === 'cast' ? 7 : 0;
  const handX = dir === 'down' ? cx - 7 : dir === 'up' ? cx + 7 : cx + 2 + lunge;
  const handY = 33 + by - raise;

  const chestR: Ramp = g.chest ? tierPal(g.chest).m : o ? ramp(o.body) : UNDER;
  const sleeveR: Ramp = g.chest ? (g.chest.tier === 0 ? cloth(g.chest) : chestR) : o ? ramp(o.body) : UNDER;

  // ---- cape (behind)
  const cape = () => {
    const v = g.back;
    if (!v) return;
    const c = cloth(v);
    const len = [36, 40, 40, 43][v.style];
    const hem = v.rarity >= 3 ? gem(v.rarity) : v.tier >= 2 ? tierPal(v).trim : null;
    if (dir === 'up') {
      const m = box(cx - 6, 26 + by, cx + 5, len + by - 1);
      pb.shape(m, cx - 6, 26, cx + 5, 44, c);
      if (hem) pb.rect(cx - 6, len + by - 1, 12, 1, hem);
    } else if (dir === 'down') {
      pb.rect(cx - 7, 28 + by, 1, len - 29, c[1]);
      pb.rect(cx + 6, 28 + by, 1, len - 29, c[1]);
    } else {
      const flap = pose.startsWith('walk') || pose === 'spin' ? 2 : 0;
      const m: Mask = (x, y) => x >= cx - 8 - flap + (y - 27) * -0.15 && x <= cx - 2 && y >= 27 + by && y <= len - 1 + by - (x < cx - 6 ? 1 : 0);
      pb.shape(m, cx - 13, 26, cx - 1, 44, c);
      if (hem) for (let x = cx - 12; x <= cx - 2; x++) if (m(x, len - 1 + by - (x < cx - 6 ? 1 : 0))) pb.set(x, len - 1 + by - (x < cx - 6 ? 1 : 0), hem);
    }
  };

  // ---- legs & feet
  const legs = () => {
    const pr: Ramp = g.legs ? (g.legs.tier === 0 ? cloth(g.legs) : tierPal(g.legs).m) : o?.legs ? ramp(o.legs) : PANTS;
    const fr: Ramp = g.feet ? tierPal(g.feet).m : SHOES;
    const legAt = (x: number, l: number, back = false) => {
      pb.shape(box(x, 36 + by, x + 2, 41 - l), x, 36, x + 2, 41, back ? [pr[1], pr[1]] : pr);
      const cuff = g.feet?.style === 3 ? 1 : 0;
      pb.shape(box(x - cuff, 40 - l, x + 2 + cuff + (dir === 'side' ? 1 : 0), 43 - l), x - 1, 39, x + 4, 43, back ? [fr[1], fr[1]] : fr);
      if (g.feet && g.feet.style === 2 && dir === 'side') pb.set(x - 1, 42 - l, tierPal(g.feet).trim);
      if (g.legs && g.legs.style >= 1) pb.set(x + 1, 38 + by - l * 0.5, tierPal(g.legs).m[2]);
    };
    if (dir === 'side') {
      const a = pose === 'walk0' ? 2 : pose === 'walk2' ? -2 : 0;
      legAt(cx - 3 - a, 0, true);
      legAt(cx - 1 + a, 0);
    } else {
      legAt(cx - 4, lift[0]);
      legAt(cx + 1, lift[1]);
    }
    // robes cover the legs down to the shins
    if (o?.robe) {
      const rr = ramp(o.body);
      const m: Mask = (x, y) => y >= 34 + by && y <= 41 && Math.abs(x + 0.5 - cx) <= 5 + (y - 34) * 0.35;
      pb.shape(m, cx - 9, 34, cx + 9, 41, rr);
    }
    // tassets / battle skirt
    if (g.legs && g.legs.style >= 2) {
      const v = g.legs;
      const r = v.style === 3 ? cloth(v) : tierPal(v).m;
      const bottom = v.style === 3 ? 39 : 37;
      const m: Mask = (x, y) => y >= 34 + by && y <= bottom + by && Math.abs(x + 0.5 - cx) <= 5 + (y - 34 - by) * (v.style === 3 ? 0.4 : 0.15) && !(v.style === 2 && dir !== 'side' && Math.abs(x + 0.5 - cx) < 1);
      pb.shape(m, cx - 8, 33, cx + 8, 41, r);
      if (v.style === 3) for (let x = cx - 7; x <= cx + 7; x++) if (m(x, bottom + by)) pb.set(x, bottom + by, tierPal(v).trim);
    }
  };

  // ---- torso
  const torso = () => {
    const x0 = dir === 'side' ? cx - 4 : cx - 5;
    const x1 = dir === 'side' ? cx + 3 : cx + 4;
    const m = and(box(x0, 26 + by, x1, 37 + by), (x, y) => !((x === x0 || x === x1) && (y === 26 + by || y === 37 + by)));
    pb.shape(m, x0, 26, x1, 38, chestR);
    const v = g.chest;
    if (v) {
      runes(pb, m, x0, 26 + by, x1, 37 + by, v);
      const tp = tierPal(v);
      if (dir !== 'up') {
        if (v.style === 0) for (let i = 0; i < 3; i++) {
          pb.set(cx - 1 + (dir === 'side' ? 1 : 0), 28 + by + i * 2, tp.trim);
          pb.set(cx + (dir === 'side' ? 1 : 0), 29 + by + i * 2, tp.trim);
        }
        if (v.style === 1) for (let y = 27; y <= 33; y++) pb.set(dir === 'side' ? cx + 1 : cx - 0.5, y + by, tp.m[2]);
        if (v.style === 2) {
          const tx0 = dir === 'side' ? cx : cx - 2;
          pb.shape(box(tx0, 28 + by, tx0 + 3, 39 + by), tx0, 28, tx0 + 3, 40, cloth(v));
          pb.set(tx0 + 1, 30 + by, tp.trim);
          pb.set(tx0 + 2, 30 + by, tp.trim);
        }
        if (v.style === 3) {
          pb.rect(x0, 26 + by, x1 - x0 + 1, 2, tp.m[1]);
          pb.rect(dir === 'side' ? cx : cx - 1, 29 + by, 2, 2, gem(Math.max(1, v.rarity) as Rarity));
        }
      }
      pb.rect(x0, 34 + by, x1 - x0 + 1, 1, v.tier === 0 ? '#5e3b1f' : tp.trim);
      if (v.style !== 3 && v.rarity >= 2 && dir !== 'up') pb.set(dir === 'side' ? cx + 1 : cx, 34 + by, gem(v.rarity));
    } else if (o) {
      if (o.apron) pb.shape(box(cx - 3, 29 + by, cx + 2, 39 + by), cx - 3, 29, cx + 2, 40, ramp(o.apron));
      pb.rect(x0, 34 + by, x1 - x0 + 1, 1, '#5e3b1f');
    } else {
      pb.rect(x0, 34 + by, x1 - x0 + 1, 1, '#7a5a3a');
    }
    // shoulders
    const s = g.shoulders;
    if (s && dir !== 'up') {
      const tp = tierPal(s);
      const xs = dir === 'side' ? [cx - 1] : [cx - 6, cx + 5];
      for (const sx of xs) {
        pb.shape(ell(sx + 0.5, 28 + by, 2.8, 2.1), sx - 3, 25, sx + 3, 31, tp.m);
        if (s.style === 1) pb.shape(ell(sx + 0.5, 30 + by, 2.4, 1.4), sx - 3, 29, sx + 3, 32, [tp.m[1], tp.m[1]]);
        if (s.style === 2) {
          pb.set(sx + (sx < cx ? -2 : 2), 25 + by, tp.blade[0]);
          pb.set(sx + (sx < cx ? -1 : 1), 26 + by, tp.blade[0]);
          pb.set(sx, 25 + by, tp.blade[0]);
        }
        if (s.style === 3) for (let k = 0; k < 4; k++) pb.set(sx + (sx < cx ? -2 - k * 0.5 : 2 + k * 0.5), 26 + by - k, k > 2 ? tp.trim : tp.m[2]);
        if (s.rarity >= 3) pb.set(sx, 28 + by, gem(s.rarity));
      }
    } else if (s && dir === 'up') {
      const tp = tierPal(s);
      for (const sx of [cx - 6, cx + 5]) pb.shape(ell(sx + 0.5, 28 + by, 2.8, 2.1), sx - 3, 25, sx + 3, 31, tp.m);
    }
    if (g.back?.style === 2 && dir !== 'down') pb.rect(cx - 4, 25 + by, 8, 2, '#e8e2d6');
  };

  const arm = (x: number, y: number) => {
    pb.shape(box(x - 1, 27 + by, x + 1, y - 1), x - 1, 26, x + 1, y, sleeveR);
    const h = g.hands;
    if (h) {
      const tp = tierPal(h);
      pb.shape(ell(x + 0.5, y + 0.5, 1.8, 1.8), x - 2, y - 2, x + 2, y + 2, tp.m);
      pb.rect(x - 1, y - 2, 3, 1, h.tier === 0 ? '#5e3b1f' : tp.trim);
      if (h.style >= 2) pb.set(x + (dir === 'side' ? 2 : 0), y + 2, tp.blade[0]);
    } else pb.shape(ell(x + 0.5, y + 0.5, 1.6, 1.6), x - 2, y - 2, x + 2, y + 2, skin);
  };

  // ---- head
  const head = () => {
    const hx = dir === 'side' ? cx + 1 : cx;
    const hy = 19 + by;
    pb.shape(ell(hx, hy, 7, 6.5), hx - 8, hy - 8, hx + 8, hy + 8, [skin[0], skin[1]]);
    const helm = g.head;
    const shout = pose === 'atk1' || pose === 'atk2' || pose === 'spin';
    // face
    if (dir === 'down') {
      for (const ex of [hx - 4, hx + 2]) {
        pb.rect(ex, hy, 2, pose === 'hurt' ? 1 : 3, '#1d1426');
        if (pose !== 'hurt') pb.set(ex, hy, '#ffffff');
      }
      pb.set(hx - 5, hy + 3, '#f08a8a');
      pb.set(hx + 4, hy + 3, '#f08a8a');
      if (shout || pose === 'hurt') pb.rect(hx - 1, hy + 4, 2, 2, '#8a2234');
      else pb.rect(hx - 1, hy + 4, 2, 1, '#b8695a');
    } else if (dir === 'side') {
      pb.rect(hx + 3, hy, 2, pose === 'hurt' ? 1 : 3, '#1d1426');
      if (pose !== 'hurt') pb.set(hx + 3, hy, '#ffffff');
      pb.set(hx + 4, hy + 3, '#f08a8a');
      if (shout || pose === 'hurt') pb.rect(hx + 5, hy + 4, 1, 2, '#8a2234');
    }
    if (look.beard && dir !== 'up') {
      const bm: Mask = (x, y) => ell(hx + (dir === 'side' ? 2 : 0), hy + 4, dir === 'side' ? 4 : 5.5, 3.5)(x, y) && y >= hy + 3;
      pb.shape(bm, hx - 7, hy + 2, hx + 8, hy + 8, ramp(look.beard));
      if (dir === 'down') pb.rect(hx - 1, hy + 4, 2, 1, '#5a2a2a');
    }
    if (helm) {
      const tp = tierPal(helm);
      let m: Mask;
      if (helm.style === 1) {
        m =
          dir === 'up'
            ? ell(hx, hy - 0.5, 7.8, 7.3)
            : dir === 'down'
              ? and(ell(hx, hy - 0.5, 7.8, 7.3), (x, y) => !(y >= hy - 1 && y <= hy + 3 && x >= hx - 5 && x <= hx + 4))
              : and(ell(hx - 0.5, hy - 0.5, 7.6, 7.3), (x, y) => !(y >= hy - 1 && y <= hy + 3 && x >= hx + 1));
      } else {
        m =
          dir === 'up'
            ? and(ell(hx, hy - 0.5, 7.8, 7.3), (x, y) => y <= hy + 3)
            : dir === 'down'
              ? and(ell(hx, hy - 0.5, 7.8, 7.3), (x, y) => y < hy - 1 || ((x <= hx - 6 || x >= hx + 5) && y < hy + 3))
              : and(ell(hx - 0.5, hy - 0.5, 7.6, 7.3), (x, y) => y < hy - 1 || (x < hx - 2 && y < hy + 4));
      }
      pb.shape(m, hx - 9, hy - 9, hx + 9, hy + 8, tp.m);
      runes(pb, m, hx - 8, hy - 8, hx + 8, hy + 7, helm);
      for (let x = hx - 8; x <= hx + 8; x++) if (m(x, hy - 2) && helm.style !== 1) pb.set(x, hy - 2, helm.tier === 0 ? tp.m[1] : tp.trim);
      if (helm.style === 1 && dir === 'down') for (let y = hy - 1; y <= hy + 1; y++) pb.set(hx - 0.5, y, tp.m[1]);
      if (helm.style === 2) {
        const horn = '#eee3c8';
        const sides = dir === 'side' ? [-1] : [-1, 1];
        for (const sd of sides) {
          const bx = dir === 'side' ? hx - 3 : hx + sd * 7;
          for (let k = 0; k < 5; k++) {
            pb.set(bx + sd * Math.min(k, 2), hy - 4 - k, horn);
            if (k < 3) pb.set(bx + sd * Math.min(k, 2) - sd, hy - 4 - k, '#c9bda0');
          }
        }
      }
      if (helm.style === 3) {
        for (let x = hx - 5; x <= hx + 5; x += 2) {
          pb.set(x, hy - 8, tp.trim === '#4a2c1a' ? '#e3b24a' : tp.trim);
          pb.set(x, hy - 9, tp.trim === '#4a2c1a' ? '#e3b24a' : tp.trim);
        }
        if (helm.rarity >= 2 && dir !== 'up') pb.set(dir === 'side' ? hx + 2 : hx, hy - 8, gem(helm.rarity));
      }
      if (helm.rarity >= 3 && helm.style === 1) {
        const pl = cloth(helm);
        const d = dir === 'side' ? -1 : 0;
        for (let i = 0; i < 6; i++) {
          pb.set(hx + d * i, hy - 8 - (i < 3 ? i * 0.6 : 2 - (i - 3) * 0.3), pl[0]);
          pb.set(hx + d * i, hy - 7 - (i < 3 ? i * 0.6 : 2 - (i - 3) * 0.3), pl[1]);
        }
      }
      if (helm.rarity >= 2 && helm.style !== 3 && dir === 'down') pb.set(hx - 0.5, hy - 5, gem(helm.rarity));
    } else {
      const hairC = ramp(look.hair ?? '#7a4a2a');
      const style = look.hairStyle ?? 'messy';
      if (o?.hood) {
        const hr = ramp(o.hood);
        const m: Mask =
          dir === 'up'
            ? ell(hx, hy - 0.5, 8, 7.6)
            : dir === 'down'
              ? and(ell(hx, hy - 0.5, 8, 7.6), (x, y) => !(y >= hy - 2 && x >= hx - 5 && x <= hx + 4))
              : and(ell(hx - 0.5, hy - 0.5, 7.8, 7.6), (x, y) => !(y >= hy - 2 && x >= hx + 1));
        pb.shape(m, hx - 9, hy - 9, hx + 9, hy + 8, hr);
        if (dir !== 'up') pb.shape((x, y) => y > hy + 5 && y < hy + 9 && Math.abs(x + 0.5 - hx) < 6, hx - 7, hy + 5, hx + 7, hy + 9, hr);
      } else if (style !== 'bald') {
        const m: Mask =
          dir === 'up'
            ? and(ell(hx, hy - 0.5, 7.6, 7.2), (x, y) => y <= hy + (style === 'long' ? 9 : 5))
            : dir === 'down'
              ? and(or(ell(hx, hy - 1, 7.6, 7), style === 'long' ? box(hx - 8, hy, hx + 7, hy + 7) : () => false), (x, y) => y < hy - 1 || (y < hy + 1 && (x + y) % 3 !== 0 && Math.abs(x - hx) > 1) || x <= hx - 6 || x >= hx + 6)
              : and(or(ell(hx - 1, hy - 1, 7.4, 7), style === 'long' ? box(hx - 8, hy, hx - 3, hy + 7) : () => false), (x, y) => y < hy - 1 || x < hx - 2);
        pb.shape(m, hx - 9, hy - 9, hx + 9, hy + 9, hairC);
        if (style === 'messy') {
          pb.set(hx, hy - 8, hairC[0]);
          pb.set(hx + 1, hy - 9, hairC[0]);
          pb.set(hx + 2, hy - 9, hairC[2]);
        }
        if (style === 'bun') pb.shape(ell(hx + (dir === 'side' ? -3 : 0), hy - 8, 2.6, 2.2), hx - 6, hy - 11, hx + 4, hy - 5, hairC);
      } else {
        pb.set(hx - 2, hy - 5, '#ffffff');
      }
    }
  };

  // ---- draw order per direction
  cape();
  const shieldV = g.offhand;
  const weaponV = g.mainhand;
  if (dir === 'up') {
    if (weaponV) drawWeapon(pb, handX, handY, wAng, weaponV);
    if (shieldV) drawShield(pb, cx - 8, 32 + by, shieldV);
    if (o?.staff) staff(pb, cx - 8, 32 + by);
  }
  if (dir === 'side' && shieldV) drawShield(pb, cx - 5 + lunge, 31 + by, shieldV);
  legs();
  torso();
  if (dir === 'up' && g.back) {
    const c = cloth(g.back);
    const len = [36, 40, 40, 43][g.back.style];
    pb.shape(box(cx - 5, 27 + by, cx + 4, len - 1 + by), cx - 5, 27, cx + 4, 44, c);
  }
  if (dir === 'down') {
    arm(cx + 6, 32 + by);
    if (shieldV) drawShield(pb, cx + 8, 33 + by, shieldV);
    if (o?.staff) staff(pb, cx + 8, 33 + by);
  }
  head();
  if (dir === 'down') {
    arm(cx - 7, handY);
    if (weaponV) drawWeapon(pb, handX, handY - (pose === 'atk0' ? 1 : 0), wAng, weaponV);
  } else if (dir === 'side') {
    if (weaponV) drawWeapon(pb, handX, handY, wAng, weaponV);
    if (o?.staff) staff(pb, cx + 4, 33 + by);
    arm(cx + lunge, handY);
  } else {
    arm(cx + 6, handY);
    arm(cx - 7, 32 + by);
  }
  pb.outline();
  return pb.canvas();
}

function staff(pb: PB, x: number, y: number) {
  for (let k = -14; k <= 8; k++) pb.set(x, y + k, k < -12 ? '#7fe0ff' : '#7a5232');
  pb.set(x - 1, y - 13, '#bff0ff');
  pb.set(x + 1, y - 13, '#7fe0ff');
}

/** Gear-only layers (no body) for item icons. */
export function gearOnly(v: Visual): HTMLCanvasElement {
  if (v.slot === 'mainhand') {
    const pb = new PB(26, 26);
    drawWeapon(pb, 7, 19, -Math.PI / 4, v);
    pb.outline();
    return crop(pb);
  }
  if (v.slot === 'offhand') {
    const pb = new PB(18, 18);
    drawShield(pb, 9, 8, v);
    pb.outline();
    return crop(pb);
  }
  if (v.slot === 'hands' || v.slot === 'feet') {
    const tp = tierPal(v);
    const pb = new PB(16, 16);
    if (v.slot === 'hands') {
      // gauntlet: cuff, palm, fingers, thumb
      pb.shape(box(4, 1, 10, 5), 0, 0, 15, 15, v.tier === 0 ? cloth(v) : tp.m);
      pb.rect(4, 5, 7, 1, v.tier === 0 ? '#5e3b1f' : tp.trim);
      pb.shape(ell(7.5, 9.5, 4, 3.6), 0, 0, 15, 15, tp.m);
      for (let f = 0; f < 4; f++) pb.shape(box(4 + f * 2, 11, 4 + f * 2, 14), 0, 0, 15, 15, tp.m);
      pb.shape(box(11, 7, 12, 10), 0, 0, 15, 15, tp.m);
      if (v.style >= 2) for (let f = 0; f < 4; f++) pb.set(4 + f * 2, 15, tp.blade[0]);
      if (v.rarity >= 3) pb.set(7, 9, gem(v.rarity));
    } else {
      pb.shape(box(3, 1, 8, 10), 0, 0, 15, 15, tp.m);
      pb.shape(and(or(box(3, 9, 13, 13), ell(12, 11.5, 2.5, 2)), (x, y) => y <= 13), 0, 0, 15, 15, tp.m);
      pb.rect(3, 2, 6, 1, v.tier === 0 ? '#5e3b1f' : tp.trim);
      if (v.style === 3) pb.rect(2, 1, 8, 2, tp.m[2]);
      if (v.style === 2) pb.set(2, 11, tp.trim);
      if (v.style === 1) for (const x of [5, 8, 11]) pb.set(x, 10, tp.m[1]);
      if (v.rarity >= 3) pb.set(5, 5, gem(v.rarity));
    }
    pb.outline();
    return crop(pb);
  }
  // render the hero with and without the piece and keep the pixels that differ
  const dir: Dir = v.slot === 'back' ? 'up' : 'down';
  const base = humanoid({ gear: {} }, dir, 'idle0');
  const withIt = humanoid({ gear: { [v.slot]: v } }, dir, 'idle0');
  const a = base.getContext('2d')!.getImageData(0, 0, SPRITE, SPRITE).data;
  const b = withIt.getContext('2d')!.getImageData(0, 0, SPRITE, SPRITE).data;
  const pb = new PB(SPRITE, SPRITE);
  for (let i = 0; i < SPRITE * SPRITE; i++) {
    const k = i * 4;
    if (b[k + 3] === 0) continue;
    if (a[k] !== b[k] || a[k + 1] !== b[k + 1] || a[k + 2] !== b[k + 2] || a[k + 3] !== b[k + 3]) {
      if (b[k] === 0x1d && b[k + 1] === 0x14 && b[k + 2] === 0x26) continue; // drop outlines, re-add below
      pb.set(i % SPRITE, Math.floor(i / SPRITE), `rgb(${b[k]},${b[k + 1]},${b[k + 2]})`);
    }
  }
  pb.outline();
  return crop(pb);
}

function crop(pb: PB): HTMLCanvasElement {
  const { x0, y0, x1, y1 } = pb.bounds();
  const w = Math.max(1, x1 - x0 + 1);
  const h = Math.max(1, y1 - y0 + 1);
  const size = Math.max(w, h) + 2;
  const out = new PB(size, size);
  const ox = Math.floor((size - w) / 2) - x0;
  const oy = Math.floor((size - h) / 2) - y0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) out.set(x + ox, y + oy, pb.get(x, y));
  return out.canvas();
}

// ---------------------------------------------------------------- NPC looks
export const NPC_LOOKS: Record<string, Look> = {
  bram: { gear: {}, hairStyle: 'bald', beard: '#8a5634', outfit: { body: '#7a8a5a', legs: '#4e4034', apron: '#e8dcc0' } },
  maren: { gear: {}, hair: '#d8d4dc', hairStyle: 'bun', outfit: { body: '#4a6fb5', robe: true, staff: true } },
  fen: { gear: {}, hair: '#b8562a', hairStyle: 'long', outfit: { body: '#5a7a3a', robe: true, hood: '#3f5a2a' } },
};
