// Side-view monster sprites (facing right), generated per frame.
import { ENEMIES } from '../sim/data.ts';
import { PB, and, box, cached, ell, hex, or, ramp, shadeHex, type Mask } from './pb.ts';

export type MPose = 'idle0' | 'idle1' | 'move0' | 'move1' | 'atk0' | 'atk1';
export const MSIZE = 40;
const FEET = 36;

export function monsterSprite(kind: string, pose: MPose): HTMLCanvasElement {
  return cached(`m:${kind}:${pose}`, () => build(kind, pose));
}

function build(kind: string, pose: MPose): HTMLCanvasElement {
  const k = ENEMIES[kind];
  const pb = new PB(MSIZE, MSIZE);
  const col = ramp(hex(k.color));
  const acc = hex(k.accent);
  const cx = 20;
  const alt = pose.endsWith('1');
  const atk = pose.startsWith('atk');
  const mv = pose.startsWith('move');
  const eye = (x: number, y: number, glow?: string, angry = atk) => {
    pb.rect(x, y, 2, 3, glow ?? '#1d1426');
    if (!glow) pb.set(x, y, '#ffffff');
    if (angry) {
      pb.set(x - 1, y - 2, '#1d1426');
      pb.set(x, y - 1, '#1d1426');
    }
  };
  switch (k.model) {
    case 'slime': {
      const sq = pose === 'atk0' ? 0.8 : pose === 'atk1' ? 1.2 : mv ? (alt ? 1.18 : 0.85) : alt ? 1.06 : 1;
      const rx = 9 / Math.sqrt(sq);
      const ry = 7.5 * sq;
      const lift = mv && alt ? 3 : 0;
      const dx = pose === 'atk1' ? 3 : 0;
      const m = and(ell(cx + dx, FEET - lift, rx, ry * 1.6), (x, y) => y <= FEET - lift);
      pb.shape(m, 0, 0, MSIZE - 1, FEET, [col[0], col[1], shadeHex(col[0], 1.4)]);
      const ey = Math.round(FEET - lift - ry * 0.9);
      eye(cx + dx + 1, ey);
      eye(cx + dx + 5, ey);
      pb.set(cx + dx - 5, Math.round(FEET - lift - ry * 1.25), '#ffffff');
      pb.set(cx + dx - 4, Math.round(FEET - lift - ry * 1.35), '#ffffff');
      break;
    }
    case 'shroom': {
      const bob = alt ? 1 : 0;
      const lean = atk ? (pose === 'atk1' ? 3 : -2) : 0;
      // feet
      const step = mv ? (alt ? 2 : -2) : 0;
      pb.shape(box(cx - 4 + step, FEET - 2, cx - 2 + step, FEET), 0, 0, 39, 39, ramp('#c9b48e'));
      pb.shape(box(cx + 2 - step, FEET - 2, cx + 4 - step, FEET), 0, 0, 39, 39, ramp('#c9b48e'));
      // stem
      pb.shape(and(ell(cx + lean * 0.5, FEET - 8 + bob, 5.5, 7), (x, y) => y < FEET - 2), 0, 0, 39, 39, ramp(acc));
      eye(cx + 1 + lean, FEET - 10 + bob);
      eye(cx + 4 + lean, FEET - 10 + bob);
      // cap
      const capY = FEET - 15 + bob;
      const cap = and(ell(cx + lean, capY, 11, 7), (x, y) => y <= capY + 2);
      pb.shape(cap, 0, 0, 39, 39, col);
      for (const [sx, sy] of [
        [-6, -2],
        [-1, -5],
        [4, -2],
        [7, -4],
        [-3, 0],
      ])
        if (cap(cx + lean + sx, capY + sy)) {
          pb.set(cx + lean + sx, capY + sy, '#fff6e8');
          pb.set(cx + lean + sx + 1, capY + sy, '#fff6e8');
        }
      break;
    }
    case 'wolf': {
      const glow = kind === 'hellhound' ? acc : undefined;
      const lunge = pose === 'atk1' ? 3 : pose === 'atk0' ? -2 : 0;
      const by = FEET - 12;
      const ph = mv ? (alt ? 1 : -1) : 0;
      const legC = ramp(shadeHex(col[0], 0.75));
      // legs
      for (const [lx, d] of [
        [cx - 8, ph],
        [cx - 5, -ph],
        [cx + 5, -ph],
        [cx + 8, ph],
      ] as [number, number][]) {
        pb.shape(box(lx + lunge + d, by + 4, lx + 1 + lunge + d, FEET), 0, 0, 39, 39, legC);
      }
      // tail
      for (let i = 0; i < 6; i++) pb.set(cx - 12 - i * 0.6 + lunge, by - 1 - i * (alt ? 0.6 : 0.4), col[1]);
      // body
      const body = ell(cx + lunge, by + 1, 11, 5.5);
      pb.shape(body, 0, 0, 39, 39, col);
      // thorns / spikes on the back
      for (let i = -2; i <= 2; i++) {
        pb.set(cx + i * 3 + lunge, by - 5, acc);
        pb.set(cx + i * 3 + lunge, by - 6, acc);
        pb.set(cx + i * 3 + 1 + lunge, by - 5, shadeHex(acc, 0.8));
      }
      // head
      const hx = cx + 11 + lunge;
      const hy = by - 3 + (atk ? 1 : 0);
      pb.shape(or(ell(hx, hy, 5, 4.5), box(hx + 2, hy, hx + 7, hy + 3)), 0, 0, 39, 39, col);
      pb.set(hx - 2, hy - 5, col[1]);
      pb.set(hx - 2, hy - 6, col[1]);
      pb.set(hx + 1, hy - 5, col[1]);
      pb.set(hx + 1, hy - 6, col[1]);
      pb.set(hx + 7, hy, '#1d1426');
      eye(hx + 1, hy - 2, glow, false);
      if (atk) {
        pb.rect(hx + 3, hy + 3, 5, 1, '#ffffff');
        pb.rect(hx + 3, hy + 4, 4, 1, '#8a2234');
      }
      break;
    }
    case 'imp': {
      const fy = FEET - 14 + (alt ? -2 : 0);
      const lunge = pose === 'atk1' ? 4 : 0;
      // wings
      const wy = alt ? -3 : 1;
      for (let i = 0; i < 6; i++) for (let j = 0; j <= i * 0.7; j++) pb.set(cx - 4 - i + lunge, fy - 2 + wy - j + i * 0.2, '#5a1a0a');
      // tail
      for (let i = 0; i < 6; i++) pb.set(cx - 5 - i + lunge, fy + 5 + Math.round(Math.sin(i) * 1.2), '#5a1a0a');
      pb.shape(ell(cx + lunge, fy, 6.5, 6.5), 0, 0, 39, 39, [col[0], col[1], acc]);
      pb.shape(ell(cx + 1 + lunge, fy + 2, 3.5, 3), 0, 0, 39, 39, ramp(acc));
      pb.set(cx - 3 + lunge, fy - 7, '#3a0a04');
      pb.set(cx - 3 + lunge, fy - 8, '#3a0a04');
      pb.set(cx + 3 + lunge, fy - 7, '#3a0a04');
      pb.set(cx + 3 + lunge, fy - 8, '#3a0a04');
      eye(cx + 1 + lunge, fy - 3, '#fff2a0', false);
      eye(cx + 4 + lunge, fy - 3, '#fff2a0', false);
      break;
    }
    case 'golem': {
      const lunge = pose === 'atk1' ? 2 : 0;
      const step = mv ? (alt ? 1 : -1) : 0;
      const rock = ramp(hex(k.color));
      pb.shape(box(cx - 6 + step, FEET - 6, cx - 2 + step, FEET), 0, 0, 39, 39, rock);
      pb.shape(box(cx + 2 - step, FEET - 6, cx + 6 - step, FEET), 0, 0, 39, 39, rock);
      const torso: Mask = or(ell(cx + lunge * 0.5, FEET - 14, 10, 9), box(cx - 8, FEET - 16, cx + 8, FEET - 6));
      pb.shape(torso, 0, 0, 39, 39, rock);
      pb.shape(ell(cx + 2 + lunge * 0.5, FEET - 24, 4.5, 4), 0, 0, 39, 39, rock);
      // glowing cracks
      for (const [x, y] of [
        [cx - 3, FEET - 15],
        [cx - 2, FEET - 14],
        [cx - 2, FEET - 13],
        [cx + 3, FEET - 11],
        [cx + 4, FEET - 10],
        [cx + 1, FEET - 18],
      ])
        pb.set(x, y, acc);
      eye(cx + 3 + lunge * 0.5, FEET - 25, acc, false);
      // fist arm (front)
      const armY = pose === 'atk0' ? FEET - 26 : pose === 'atk1' ? FEET - 12 : FEET - 16;
      const armX = pose === 'atk1' ? cx + 12 : cx + 9;
      pb.shape(ell(armX, armY, 4, 4), 0, 0, 39, 39, rock);
      pb.set(armX, armY, acc);
      break;
    }
    case 'wraith': {
      const fy = FEET - 18 + (alt ? -2 : 0);
      const lunge = pose === 'atk1' ? 3 : 0;
      const robe: Mask = (x, y) => {
        const t = (y - fy) / 16;
        if (t < 0 || t > 1) return false;
        const half = 4 + t * 5;
        const wav = y > fy + 13 ? (x + (alt ? 1 : 0)) % 3 === 0 : false;
        return Math.abs(x + 0.5 - cx - lunge) <= half && !wav;
      };
      pb.shape(robe, 0, 0, 39, 39, [col[0], col[1], '#ffffff']);
      pb.shape(ell(cx + lunge, fy, 5.5, 5.5), 0, 0, 39, 39, [col[0], col[1], '#ffffff']);
      pb.shape(ell(cx + 1 + lunge, fy + 1, 3.6, 3.4), 0, 0, 39, 39, ['#0b1020', '#0b1020']);
      pb.set(cx + 1 + lunge, fy + 1, acc);
      pb.set(cx + 3 + lunge, fy + 1, acc);
      // arms
      const ay = atk ? fy + 3 : fy + 6;
      for (let i = 0; i < 5; i++) pb.set(cx + 4 + i + lunge, ay + (atk ? -i * 0.4 : i * 0.3), col[1]);
      break;
    }
  }
  pb.outline();
  return pb.canvas();
}

/** Small golden crown drawn over bosses. */
export function crownSprite(): HTMLCanvasElement {
  return cached('crown', () => {
    const pb = new PB(12, 8);
    pb.shape(box(1, 3, 10, 6), 0, 0, 11, 7, ['#ffd34d', '#c98a1a', '#fff0b0']);
    for (const x of [1, 5, 10]) {
      pb.set(x, 2, '#ffd34d');
      pb.set(x, 1, '#ffd34d');
    }
    pb.set(5, 4, '#ff4a6a');
    pb.outline();
    return pb.canvas();
  });
}

/** Pip — the little moss slime companion. */
export function pipSprite(frame: number): HTMLCanvasElement {
  return cached(`pip${frame}`, () => {
    const pb = new PB(16, 14);
    const sq = frame ? 1.15 : 0.95;
    const m = and(ell(8, 12, 6 / Math.sqrt(sq), 5 * sq * 1.5), (x, y) => y <= 12);
    pb.shape(m, 0, 0, 15, 13, ['#8fd85e', '#5aa63d', '#d8ffb8']);
    pb.set(9, Math.round(12 - 5 * sq), '#1d1426');
    pb.set(12, Math.round(12 - 5 * sq), '#1d1426');
    pb.set(7, Math.round(12 - 7 * sq), '#ffffff');
    pb.set(10, 2, '#6fbf4a');
    pb.set(11, 1, '#6fbf4a');
    pb.outline();
    return pb.canvas();
  });
}
