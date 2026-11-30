// Map scenery sprites: trees, props, buildings, story objects.
import type { Building } from '../sim/world.ts';
import { PB, and, box, cached, ell, hash, or, ramp, shadeHex, type Ramp } from './pb.ts';

export type Blight = 'healthy' | 'blighted' | 'burned';

const GREENS: Ramp[] = [
  ['#4f9e3c', '#357a2e', '#79c24e'],
  ['#46963f', '#2f7034', '#6fba52'],
  ['#5aa842', '#3c8432', '#86cc58'],
];
const GREYS: Ramp[] = [
  ['#7d8578', '#5c6358', '#9aa294'],
  ['#727a6e', '#535a50', '#8e968a'],
  ['#868c80', '#666c60', '#a2a89a'],
];

export function treeSprite(kind: 'oak' | 'pine' | 'dead', seed: number, frame: number, state: Blight): HTMLCanvasElement {
  const k = state === 'burned' ? 'dead' : kind;
  return cached(`tree:${k}:${seed % 6}:${frame}:${state}`, () => {
    const pb = new PB(44, 56);
    const trunk: Ramp = state === 'burned' ? ['#2e2420', '#1a1412', '#3e322c'] : ['#8a5a36', '#5e3b22', '#a8774a'];
    const g = (state === 'blighted' ? GREYS : GREENS)[seed % 3];
    if (k === 'dead') {
      pb.shape(box(20, 20, 23, 53), 0, 0, 43, 55, trunk);
      for (const [x0, y0, dx, dy, n] of [
        [21, 30, -1, -1, 9],
        [22, 26, 1, -1, 8],
        [21, 22, -0.4, -1, 6],
      ])
        for (let i = 0; i < n; i++) {
          pb.set(x0 + dx * i, y0 + dy * i, trunk[0]);
          pb.set(x0 + dx * i + 1, y0 + dy * i, trunk[1]);
        }
      if (state === 'burned') for (let i = 0; i < 6; i++) pb.set(19 + (hash(seed, i) * 6) | 0, 30 + ((hash(i, seed) * 20) | 0), '#ff7a2a');
      pb.outline();
      return pb.canvas();
    }
    pb.shape(box(19, 34, 24, 53), 0, 0, 43, 55, trunk);
    const o = frame;
    if (k === 'pine') {
      for (let tier = 0; tier < 4; tier++) {
        const y = 10 + tier * 8;
        const w = 6 + tier * 4;
        pb.shape((x, yy) => yy >= y && yy <= y + 10 && Math.abs(x + 0.5 - 22 - o * (3 - tier) * 0.3) <= ((yy - y) / 10) * w, 0, 0, 43, 55, [g[1], shadeHex(g[1], 0.75), g[0]]);
      }
      if (state === 'blighted') pb.set(22, 12, '#b8b0c8');
      pb.outline();
      return pb.canvas();
    }
    const blobs: [number, number, number, number][] = [
      [22 + o, 16, 13, 12],
      [12 + o, 26, 10, 9],
      [32 + o, 26, 10, 9],
      [22 + o, 30, 12, 8],
    ];
    const all = or(...blobs.map(([x, y, rx, ry]) => ell(x, y, rx, ry)));
    for (let y = 0; y < 56; y++)
      for (let x = 0; x < 44; x++) {
        if (!all(x, y)) continue;
        let best = 9;
        for (const [bx, byy, rx, ry] of blobs) {
          if (((x - bx) / rx) ** 2 + ((y - byy) / ry) ** 2 <= 1) best = Math.min(best, Math.hypot((x - (bx - rx * 0.35)) / rx, (y - (byy - ry * 0.4)) / ry));
        }
        let c = g[0];
        if (best > 0.95) c = g[1];
        if (best > 1.25) c = shadeHex(g[1], 0.75);
        if ((best < 0.45 && (x + y) % 2 === 0) || best < 0.3) c = g[2];
        if ((x * 7 + y * 13 + seed) % 23 === 0 && best < 1.1) c = g[1];
        pb.set(x, y, c);
      }
    if (state === 'healthy' && seed % 4 === 0) for (const [x, y] of [[14, 22], [28, 18], [24, 30]]) {
      pb.set(x + o, y, '#ff5a5a');
      pb.set(x + o + 1, y, '#ff8a8a');
    }
    if (state === 'blighted') for (const [x, y] of [[16, 20], [27, 24]]) pb.set(x + o, y, '#c8b8e8');
    pb.outline();
    return pb.canvas();
  });
}

export function propSprite(kind: string, seed: number, frame: number): HTMLCanvasElement {
  return cached(`prop:${kind}:${seed % 7}:${frame}`, () => {
    let pb: PB;
    switch (kind) {
      case 'rock': {
        pb = new PB(20, 16);
        const m = and(ell(10, 11, 8.5 - (seed % 3), 6.5 - (seed % 2)), (x, y) => y <= 14);
        pb.shape(m, 0, 0, 19, 15, ['#a9a6b0', '#77727f', '#cfcdd5']);
        for (let x = 5; x < 14; x++) if (m(x, 5) && (x + seed) % 3) pb.set(x, 5, '#7fbf55');
        break;
      }
      case 'bush': {
        pb = new PB(22, 18);
        const m = or(ell(7, 11, 6, 5.5), ell(15, 11, 6, 5.5), ell(11, 8, 6.5, 6));
        pb.shape(and(m, (x, y) => y <= 16), 0, 0, 21, 17, ['#46963f', '#2f7034', '#6fba52']);
        if (seed % 2) for (const [x, y] of [[6, 9], [13, 6], [16, 12]]) pb.set(x, y, seed % 3 ? '#5f7bff' : '#ff5a7a');
        break;
      }
      case 'stump':
        pb = new PB(18, 14);
        pb.shape(box(3, 4, 14, 12), 0, 0, 17, 13, ['#8a5a36', '#5e3b22', '#a8774a']);
        pb.shape(ell(9, 4.5, 6, 2.5), 0, 0, 17, 8, ['#e0b070', '#c08a4a']);
        break;
      case 'flowers': {
        pb = new PB(16, 12);
        const cols = ['#ff7ab0', '#fff07a', '#ffffff', '#b48cff'];
        for (let i = 0; i < 4; i++) {
          const x = 2 + ((seed * (i + 3)) % 12);
          const y = 4 + ((seed * (i + 7)) % 5);
          const sw = frame && i % 2 ? 1 : 0;
          pb.set(x, y + 1, '#3f7a30');
          pb.set(x, y + 2, '#3f7a30');
          const c = cols[(seed + i) % 4];
          pb.set(x + sw, y - 1, c);
          pb.set(x - 1 + sw, y, c);
          pb.set(x + 1 + sw, y, c);
          pb.set(x + sw, y, '#ffb340');
        }
        return pb.canvas();
      }
      case 'reeds':
        pb = new PB(12, 14);
        for (let i = 0; i < 4; i++) {
          const x = 2 + i * 2.5;
          for (let y = 13; y > 4 + (i % 2) * 2; y--) pb.set(x + (y < 7 && frame ? 1 : 0), y, '#5a8a3a');
          pb.set(x + (frame ? 1 : 0), 4 + (i % 2) * 2, '#8a5a36');
        }
        return pb.canvas();
      case 'fence':
        pb = new PB(16, 12);
        pb.shape(box(2, 2, 4, 11), 0, 0, 15, 11, ['#a8774a', '#7a5232', '#c9935a']);
        pb.shape(box(11, 2, 13, 11), 0, 0, 15, 11, ['#a8774a', '#7a5232', '#c9935a']);
        pb.rect(0, 4, 16, 2, '#8a5a36');
        pb.rect(0, 8, 16, 1, '#7a5232');
        break;
      case 'crop':
        pb = new PB(14, 14);
        for (let i = 0; i < 3; i++) {
          const x = 3 + i * 4;
          for (let y = 12; y > 5; y--) pb.set(x, y, '#5a9a3a');
          pb.shape(ell(x + 0.5, 4.5 + (i % 2), 1.8, 2.6), 0, 0, 13, 13, ['#f2c94a', '#c9962a', '#fff0a0']);
        }
        break;
      case 'barrel':
        pb = new PB(14, 16);
        pb.shape(box(2, 2, 11, 14), 0, 0, 13, 15, ['#a8743f', '#7a4f2a', '#c9935a']);
        pb.rect(2, 4, 10, 1, '#5a5a66');
        pb.rect(2, 11, 10, 1, '#5a5a66');
        pb.shape(ell(7, 2.5, 4.5, 1.5), 0, 0, 13, 5, ['#7a4f2a', '#5e3b22']);
        break;
      case 'well':
        pb = new PB(26, 28);
        pb.shape(box(3, 14, 22, 25), 0, 0, 25, 27, ['#a9a6b0', '#77727f', '#cfcdd5']);
        pb.shape(ell(12.5, 14, 9.5, 3), 0, 0, 25, 27, ['#2a4a6a', '#1a2a3a']);
        pb.rect(4, 3, 2, 12, '#7a5232');
        pb.rect(19, 3, 2, 12, '#7a5232');
        pb.shape(box(2, 1, 23, 4), 0, 0, 25, 27, ['#b8443a', '#8a2a24', '#d8645a']);
        for (let x = 4; x < 24; x += 3) pb.set(x, 18, '#8a8790');
        break;
      case 'lamp':
        pb = new PB(10, 26);
        pb.rect(4, 6, 2, 19, '#3a3440');
        pb.shape(box(2, 1, 7, 6), 0, 0, 9, 8, ['#ffe08a', '#d8a94a', '#fff6c8']);
        break;
      case 'bones':
        pb = new PB(16, 10);
        pb.rect(2, 6, 11, 2, '#eee3c8');
        pb.shape(ell(3, 5, 2, 2), 0, 0, 15, 9, ['#eee3c8', '#c9bda0']);
        pb.shape(ell(13, 7, 2, 2), 0, 0, 15, 9, ['#eee3c8', '#c9bda0']);
        break;
      default:
        pb = new PB(4, 4);
    }
    pb.outline();
    return pb.canvas();
  });
}

/** A building drawn as a 3/4 top-down sprite. Origin = bottom-centre. */
export function buildingSprite(b: Building, ppm: number): HTMLCanvasElement {
  return cached(`bld:${b.id}`, () => {
    const W = Math.round(b.w * ppm);
    const wallH = Math.round((b.kind === 'hut' ? 1.6 : 2.1) * ppm);
    const roofH = Math.round(b.d * ppm * 0.95);
    const H = wallH + roofH + 8;
    const pb = new PB(W + 4, H);
    const x0 = 2;
    const wallTop = H - wallH;
    const wall: Ramp = b.kind === 'smithy' ? ['#8a8790', '#5e5b66', '#a9a6b0'] : b.kind === 'hut' ? ['#8a6a4a', '#5e4632', '#a8865a'] : ['#e8dcc0', '#bfae8a', '#fff4dc'];
    pb.shape(box(x0, wallTop, x0 + W - 1, H - 1), 0, 0, W + 3, H - 1, wall);
    // timber frame
    if (b.kind !== 'smithy') {
      const timber = '#6b4424';
      pb.rect(x0, wallTop, W, 1, timber);
      for (let x = x0; x < x0 + W; x += Math.max(8, Math.round(W / 5))) pb.rect(x, wallTop, 1, wallH, timber);
      pb.rect(x0 + W - 1, wallTop, 1, wallH, timber);
    } else {
      for (let y = wallTop + 3; y < H; y += 4) for (let x = x0 + ((y / 4) % 2 ? 0 : 3); x < x0 + W; x += 6) pb.set(x, y, '#5e5b66');
    }
    // door
    const dw = 7;
    const dx = Math.round(x0 + W / 2 - dw / 2);
    pb.shape(box(dx, H - 11, dx + dw - 1, H - 1), 0, 0, W + 3, H - 1, ['#7a4a2a', '#54301a', '#9a6a3a']);
    pb.set(dx + dw - 2, H - 6, '#e3b24a');
    // windows
    for (const wx of [x0 + 4, x0 + W - 10]) {
      if (W < 40 && wx > x0 + 4) continue;
      pb.shape(box(wx, wallTop + 4, wx + 5, wallTop + 9), 0, 0, W + 3, H - 1, ['#ffe9a0', '#d8b860']);
      pb.rect(wx + 2, wallTop + 4, 1, 6, '#6b4424');
      pb.rect(wx, wallTop + 6, 6, 1, '#6b4424');
    }
    // roof (seen from above-front): trapezoid with shingle rows
    const r = ramp(b.roof);
    const roofTop = wallTop - roofH;
    const roofM = (x: number, y: number) => {
      if (y < roofTop || y > wallTop + 1) return false;
      const inset = Math.max(0, Math.round((wallTop - y) * 0.12));
      return x >= x0 - 2 + inset && x <= x0 + W + 1 - inset;
    };
    pb.shape(roofM, 0, 0, W + 3, H - 1, r);
    for (let y = roofTop + 2; y <= wallTop; y += 3) for (let x = 0; x < W + 4; x++) if (roofM(x, y) && (x + y) % 5 !== 0) pb.set(x, y, r[1]);
    // ridge highlight
    for (let x = 0; x < W + 4; x++) if (roofM(x, roofTop)) pb.set(x, roofTop, r[2]);
    if (b.kind === 'smithy') {
      pb.shape(box(x0 + W - 9, roofTop - 6, x0 + W - 5, roofTop + 4), 0, 0, W + 3, H - 1, ['#6b6b78', '#4a4a56']);
    }
    if (b.kind === 'inn') {
      // hanging sign
      pb.shape(box(x0 + W - 15, wallTop + 2, x0 + W - 7, wallTop + 7), 0, 0, W + 3, H - 1, ['#a8774a', '#7a5232', '#c9935a']);
      pb.set(x0 + W - 11, wallTop + 4, '#e3b24a');
      pb.set(x0 + W - 12, wallTop + 4, '#e3b24a');
    }
    pb.outline();
    return pb.canvas();
  });
}

export function objectSprite(look: string, frame: number, lit = false): HTMLCanvasElement {
  return cached(`obj:${look}:${frame}:${lit}`, () => {
    let pb: PB;
    switch (look) {
      case 'waystone': {
        pb = new PB(36, 44);
        pb.shape(ell(18, 38, 16, 5), 0, 0, 35, 43, ['#8a8790', '#5e5b66', '#a9a6b0']);
        const crystal = lit ? (['#7fe9ff', '#3fb6e6', '#e0ffff'] as Ramp) : (['#4a4560', '#2e2a40', '#5e5878'] as Ramp);
        pb.shape((x, y) => y >= 6 && y <= 37 && Math.abs(x + 0.5 - 18) <= Math.min(5, (y - 6) * 0.6 + 1) - (y > 30 ? (y - 30) * 0.3 : 0), 0, 0, 35, 43, crystal);
        for (const y of [14, 20, 26]) {
          pb.set(17, y, lit ? '#ffffff' : '#7a7090');
          pb.set(18, y + 1, lit ? '#ffffff' : '#7a7090');
        }
        for (const sx of [5, 31]) pb.shape(box(sx - 2, 26, sx + 1, 38), 0, 0, 35, 43, ['#a9a6b0', '#77727f', '#cfcdd5']);
        break;
      }
      case 'petal':
        pb = new PB(14, 16);
        for (let y = 15; y > 8; y--) pb.set(7, y, '#4a7a3a');
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2 + frame * 0.5;
          pb.set(7 + Math.round(Math.cos(a) * 3), 6 + Math.round(Math.sin(a) * 3), '#e0f0ff');
          pb.set(7 + Math.round(Math.cos(a) * 2), 6 + Math.round(Math.sin(a) * 2), '#b8d8ff');
        }
        pb.set(7, 6, '#ffffff');
        break;
      case 'heart': {
        pb = new PB(30, 26);
        const pulse = frame ? 1 : 0;
        pb.shape(ell(15, 16, 8 + pulse, 7 + pulse), 0, 0, 29, 25, ['#6a6078', '#423a52', '#8a80a0']);
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          for (let r = 7; r < 13; r++) pb.set(15 + Math.cos(a + r * 0.08) * r, 16 + Math.sin(a + r * 0.08) * r * 0.7, '#55506a');
        }
        pb.set(13, 14, '#c8b8e8');
        pb.set(17, 15, '#c8b8e8');
        break;
      }
      case 'chest':
        pb = new PB(16, 14);
        pb.shape(box(1, 4, 14, 12), 0, 0, 15, 13, ['#a8743f', '#7a4f2a', '#c9935a']);
        pb.rect(1, 6, 14, 1, '#e3b24a');
        pb.rect(7, 6, 2, 3, '#e3b24a');
        break;
      default:
        pb = new PB(4, 4);
    }
    pb.outline();
    return pb.canvas();
  });
}
