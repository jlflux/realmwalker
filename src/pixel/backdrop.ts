// Parallax pixel backdrops for side-scrolling battles.
import { PB, cached, hash, ramp, shadeHex } from './pb.ts';

export type BattleTheme = 'vale' | 'woods' | 'thornwood' | 'ash' | 'den' | 'ember' | 'frost';

interface ThemeDef {
  sky: string[];
  far: string;
  farCap?: string;
  farKind: 'mountains' | 'trunks' | 'cave';
  mid: string;
  midKind: 'oaks' | 'pines' | 'dead' | 'rocks';
  grass: string;
  dirt: string;
  speck: string;
  glow?: string; // light-layer tint
  particles?: 'motes' | 'embers' | 'snow' | 'spores' | 'ash';
}

export const THEMES: Record<BattleTheme, ThemeDef> = {
  vale: { sky: ['#6fb8f2', '#9ad0f8', '#c4e4fb', '#ffe9c8'], far: '#8fb0d0', farCap: '#eef4ff', farKind: 'mountains', mid: '#4f9e3c', midKind: 'oaks', grass: '#5aa642', dirt: '#a8784a', speck: '#c9935a', particles: 'motes' },
  woods: { sky: ['#4f7a9a', '#6f9ab0', '#9ac0c8', '#c8e0c8'], far: '#2f5a3a', farKind: 'trunks', mid: '#3c7a32', midKind: 'oaks', grass: '#4a8d38', dirt: '#7a5a3a', speck: '#9a7a4a', particles: 'motes' },
  thornwood: { sky: ['#3e3a52', '#5a5470', '#7a7090', '#9a8fa8'], far: '#3a3648', farKind: 'trunks', mid: '#6a7066', midKind: 'dead', grass: '#5a6658', dirt: '#4a4440', speck: '#8a80a0', glow: 'rgba(160,130,220,0.12)', particles: 'spores' },
  ash: { sky: ['#3a2a2a', '#5a4038', '#7a5a48', '#9a7a5a'], far: '#2a2020', farKind: 'trunks', mid: '#1e1816', midKind: 'dead', grass: '#3a3230', dirt: '#2a2220', speck: '#ff7a2a', particles: 'ash' },
  den: { sky: ['#1a1620', '#241e2a', '#2e2634', '#3a3040'], far: '#2a2430', farKind: 'cave', mid: '#3e3444', midKind: 'rocks', grass: '#5a4a3a', dirt: '#4a3a2e', speck: '#eee3c8', glow: 'rgba(255,180,120,0.10)', particles: 'motes' },
  ember: { sky: ['#2a0a14', '#5a1a1a', '#a83a1a', '#ff8a3a'], far: '#3a1214', farCap: '#ff6a1a', farKind: 'mountains', mid: '#1a1010', midKind: 'dead', grass: '#3a2420', dirt: '#2a1a16', speck: '#ff5a10', particles: 'embers' },
  frost: { sky: ['#4a6aa8', '#6a8ac8', '#a8c8f0', '#e8f2ff'], far: '#b8cce8', farCap: '#ffffff', farKind: 'mountains', mid: '#2a5a4a', midKind: 'pines', grass: '#e8f0f8', dirt: '#b8c8dc', speck: '#ffffff', particles: 'snow' },
};

const TILE = 256;

/** Far layer, tileable horizontally. */
export function farLayer(theme: BattleTheme, h: number): HTMLCanvasElement {
  return cached(`far:${theme}:${h}`, () => {
    const t = THEMES[theme];
    const pb = new PB(TILE, h);
    const r = ramp(t.far);
    if (t.farKind === 'mountains') {
      const peaks = [
        [20, 0.55],
        [70, 0.85],
        [120, 0.6],
        [170, 0.95],
        [225, 0.7],
      ];
      for (let x = 0; x < TILE; x++) {
        let top = h;
        for (const [px, ph] of peaks)
          for (const off of [-TILE, 0, TILE]) {
            const d = Math.abs(x - px - off);
            top = Math.min(top, h - ph * h + d * 0.9);
          }
        for (let y = Math.max(0, Math.round(top)); y < h; y++) {
          const snow = t.farCap && y < top + 4 + hash(x, 1) * 3;
          pb.set(x, y, snow ? t.farCap! : hash(x, y) > 0.96 ? r[1] : x % 40 < 20 && y > top + 6 ? r[0] : shadeHex(r[0], 0.94));
        }
      }
    } else if (t.farKind === 'trunks') {
      pb.rect(0, Math.round(h * 0.35), TILE, h, r[1]);
      for (let i = 0; i < 18; i++) {
        const x = Math.round(hash(i, 3) * TILE);
        const w = 3 + Math.round(hash(i, 4) * 4);
        for (let y = 0; y < h; y++) for (let k = 0; k < w; k++) pb.set((x + k) % TILE, y, k === 0 ? r[2] : r[0]);
      }
    } else {
      for (let x = 0; x < TILE; x++) {
        const top = 6 + Math.sin(x * 0.07) * 5 + hash(x >> 2, 9) * 4;
        for (let y = 0; y < top; y++) pb.set(x, y, r[1]);
        const bottom = h - 10 - Math.sin(x * 0.05 + 1) * 6;
        for (let y = Math.round(bottom); y < h; y++) pb.set(x, y, r[0]);
      }
      for (let i = 0; i < 10; i++) {
        const x = Math.round(hash(i, 11) * TILE);
        const len = 6 + Math.round(hash(i, 12) * 12);
        for (let y = 0; y < len; y++) for (let k = -Math.max(0, 2 - y / 4); k <= Math.max(0, 2 - y / 4); k++) pb.set(x + k, 8 + y, r[0]);
      }
    }
    return pb.canvas();
  });
}

/** Mid layer: tree line / rocks, tileable horizontally. */
export function midLayer(theme: BattleTheme, h: number): HTMLCanvasElement {
  return cached(`mid:${theme}:${h}`, () => {
    const t = THEMES[theme];
    const pb = new PB(TILE, h);
    const r = ramp(t.mid);
    const base = h;
    for (let i = 0; i < 14; i++) {
      const x = Math.round(i * (TILE / 14) + hash(i, 7) * 10);
      const s = 0.7 + hash(i, 8) * 0.6;
      if (t.midKind === 'oaks') {
        const cy = base - 22 * s;
        for (let y = 0; y < h; y++)
          for (let dx = -16; dx <= 16; dx++) {
            const px = (x + dx + TILE) % TILE;
            const inBlob = (dx / (14 * s)) ** 2 + ((y - cy) / (12 * s)) ** 2 <= 1 || (dx / (9 * s)) ** 2 + ((y - cy + 8 * s) / (9 * s)) ** 2 <= 1;
            if (inBlob) pb.set(px, y, hash(px, y) > 0.93 ? r[1] : dx < -4 && y < cy ? r[2] : y > cy + 4 ? r[1] : r[0]);
            if (Math.abs(dx) < 2 && y > cy + 6 * s) pb.set(px, y, shadeHex(r[1], 0.7));
          }
      } else if (t.midKind === 'pines') {
        for (let y = 0; y < h; y++) {
          const top = base - 40 * s;
          if (y < top) continue;
          const w = ((y - top) / (40 * s)) * 10 * s;
          for (let dx = -Math.round(w); dx <= Math.round(w); dx++) pb.set((x + dx + TILE) % TILE, y, (y + dx) % 6 === 0 ? '#ffffff' : dx < 0 ? r[0] : r[1]);
        }
      } else if (t.midKind === 'dead') {
        for (let y = Math.round(base - 34 * s); y < h; y++) pb.set(x % TILE, y, r[0]);
        for (let k = 0; k < 10 * s; k++) {
          pb.set((x - k + TILE) % TILE, Math.round(base - 22 * s - k * 0.8), r[0]);
          pb.set((x + k) % TILE, Math.round(base - 28 * s - k * 0.6), r[0]);
        }
      } else {
        const top = base - 16 * s;
        for (let y = Math.round(top); y < h; y++) {
          const w = ((y - top) / (16 * s)) * 8 * s;
          for (let dx = -Math.round(w); dx <= Math.round(w); dx++) pb.set((x + dx + TILE) % TILE, y, dx < 0 ? r[2] : r[0]);
        }
      }
    }
    return pb.canvas();
  });
}

/** Ground strip tile: grass lip + soil. */
export function groundLayer(theme: BattleTheme, h: number): HTMLCanvasElement {
  return cached(`ground:${theme}:${h}`, () => {
    const t = THEMES[theme];
    const pb = new PB(64, h);
    const g = ramp(t.grass);
    const d = ramp(t.dirt);
    for (let x = 0; x < 64; x++) {
      const lip = 3 + Math.round(hash(x, 2) * 2);
      for (let y = 0; y < h; y++) {
        let c: string;
        if (y < lip) c = y === 0 ? g[2] : g[0];
        else if (y < lip + 2) c = g[1];
        else if (y < 14) c = (x + y) % 5 === 0 ? g[1] : g[0];
        else c = hash(x, y) > 0.93 ? t.speck : hash(x + 9, y) > 0.8 ? d[1] : d[0];
        if (y >= 14 && y < 16) c = d[1];
        pb.set(x, y, c);
      }
      if (hash(x, 5) > 0.7) {
        pb.set(x, -1, g[0]);
        pb.set(x, 0, g[2]);
      }
    }
    // grass blades poking above the lip
    for (let x = 0; x < 64; x += 3) if (hash(x, 6) > 0.4) pb.set(x, 0, g[2]);
    return pb.canvas();
  });
}

export function skyLayer(theme: BattleTheme, w: number, h: number): HTMLCanvasElement {
  return cached(`sky:${theme}:${w}:${h}`, () => {
    const t = THEMES[theme];
    const pb = new PB(w, h);
    const n = t.sky.length;
    for (let y = 0; y < h; y++) {
      const f = (y / h) * (n - 1);
      const i = Math.floor(f);
      const frac = f - i;
      for (let x = 0; x < w; x++) {
        // ordered dither between bands
        const thr = [0.1, 0.6, 0.35, 0.85][(x % 2) + (y % 2) * 2];
        pb.set(x, y, t.sky[Math.min(n - 1, frac > thr ? i + 1 : i)]);
      }
    }
    return pb.canvas();
  });
}

export function cloudSprite(i: number): HTMLCanvasElement {
  return cached(`cloud${i}`, () => {
    const pb = new PB(40, 14);
    const blobs = [
      [10, 9, 8, 5],
      [20, 6, 9, 6],
      [30, 9, 8, 4.5],
    ];
    for (let y = 0; y < 14; y++)
      for (let x = 0; x < 40; x++) {
        const inB = blobs.some(([bx, by, rx, ry]) => ((x - bx) / rx) ** 2 + ((y - by) / ry) ** 2 <= 1);
        if (inB) pb.set(x, y, y > 9 ? '#dde8f4' : '#ffffff');
      }
    return pb.canvas();
  });
}
