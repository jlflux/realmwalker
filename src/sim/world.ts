// Chapter 1 map: Greenhollow Vale. Pure data + geometry helpers shared by the
// renderer (to paint it) and the sim (collisions, pathfinding, interactions).
import type { WaveEnemy } from './battle.ts';

export const MAP_W = 64;
export const MAP_H = 44;

export interface Building {
  id: string;
  kind: 'inn' | 'house' | 'elder' | 'smithy' | 'hut';
  x: number; // center
  y: number; // front (door) edge
  w: number;
  d: number; // depth (how far back it goes)
  roof: string;
  sign?: string;
}

export const BUILDINGS: Building[] = [
  { id: 'inn', kind: 'inn', x: 12, y: 21, w: 6.5, d: 4, roof: '#b8443a', sign: 'The Sleeping Stag' },
  { id: 'elder', kind: 'elder', x: 21, y: 20, w: 4.5, d: 3.4, roof: '#4a6fb5' },
  { id: 'smithy', kind: 'smithy', x: 9.5, y: 31, w: 4.5, d: 3, roof: '#6b6b78' },
  { id: 'house1', kind: 'house', x: 21.5, y: 31.5, w: 4, d: 3, roof: '#c9773a' },
  { id: 'house2', kind: 'house', x: 4.5, y: 25.5, w: 3.6, d: 2.8, roof: '#8a5a9a' },
  { id: 'hut', kind: 'hut', x: 36, y: 12, w: 3.2, d: 2.4, roof: '#7a6a3a' },
];

export const PLAZA = { x: 16, y: 25.5, r: 4.6 };
export const POND = { x: 47, y: 33, rx: 3.4, ry: 2.2 };
export const LAIR = { x: 11, y: 7, r: 4.2 };
export const FOREST_Y = 16; // Thornwood: y < FOREST_Y, x > FOREST_X
export const FOREST_X = 30;
export const BRIDGE_Y = 25;

export function riverX(y: number) {
  return 27.5 + Math.sin(y * 0.22) * 1.4 + Math.sin(y * 0.07 + 1) * 0.8;
}
export const RIVER_HALF = 1.15;

/** Dirt road network, each a polyline. */
export const ROADS: [number, number][][] = [
  [
    [-1, 25],
    [8, 25.5],
    [PLAZA.x, PLAZA.y],
    [24, 25],
    [riverX(BRIDGE_Y), BRIDGE_Y],
    [33, 25],
    [38, 26.5],
    [43, 30],
  ],
  [
    [33, 25],
    [35, 20],
    [36, 14.5],
  ],
  [
    [36, 14.5],
    [41, 12],
    [47, 11],
    [53, 7],
  ],
  [
    [PLAZA.x, PLAZA.y],
    [15, 19],
    [13, 14],
    [11.5, 10],
  ],
  [
    [38, 26.5],
    [46, 25],
    [55, 27],
    [65, 26],
  ],
];

export interface NpcDef {
  id: string;
  name: string;
  x: number;
  y: number;
  look: 'bram' | 'maren' | 'fen' | 'runt' | 'thornfang' | 'waystone' | 'petal' | 'heart' | 'chest';
  /** flag that must be set for this to appear */
  showIf?: string;
  /** flag that hides it */
  hideIf?: string;
  /** an encounter pack that must be beaten before you can use this */
  guard?: string;
}

export const NPCS: NpcDef[] = [
  { id: 'bram', name: 'Bram', x: 13.5, y: 22.4, look: 'bram' },
  { id: 'maren', name: 'Elder Maren', x: 22.2, y: 21.3, look: 'maren' },
  { id: 'fen', name: 'Fen the Hermit', x: 38, y: 13.4, look: 'fen', hideIf: 'forestBurned' },
  { id: 'waystone', name: 'Waystone', x: PLAZA.x, y: PLAZA.y - 0.2, look: 'waystone' },
  { id: 'runt', name: 'Runt Slime', x: 43.5, y: 31.2, look: 'runt', showIf: 'runtAppears', hideIf: 'runtDone' },
  { id: 'petal1', name: 'Moonpetal', x: 42.5, y: 9.5, look: 'petal', showIf: 'pathCleanse', hideIf: 'petal1', guard: 'forest_a' },
  { id: 'petal2', name: 'Moonpetal', x: 50, y: 13.5, look: 'petal', showIf: 'pathCleanse', hideIf: 'petal2', guard: 'forest_b' },
  { id: 'petal3', name: 'Moonpetal', x: 57.5, y: 10, look: 'petal', showIf: 'pathCleanse', hideIf: 'petal3', guard: 'forest_c' },
  { id: 'heart', name: 'Blight Heart', x: 55, y: 4.8, look: 'heart', hideIf: 'blightGone', guard: 'forest_c' },
  { id: 'thornfang', name: 'Elder Thornfang', x: LAIR.x, y: LAIR.y - 0.5, look: 'thornfang', hideIf: 'thornfangDone' },
];

export interface PackDef {
  id: string;
  x: number;
  y: number;
  level: number;
  leader: string;
  waves: WaveEnemy[][];
  /** seconds until it comes back after being beaten (for farming) */
  respawn: number;
  bossName?: string;
  /** packs that sit still on a story node */
  stationary?: boolean;
  hidden?: boolean;
}

const w = (...k: string[]): WaveEnemy[] => k.map((kind) => ({ kind }));
export const PACKS: PackDef[] = [
  { id: 'meadow_a', x: 35, y: 31, level: 3, leader: 'slime', waves: [w('slime', 'slime'), w('slime', 'shroom')], respawn: 75 },
  { id: 'meadow_b', x: 40, y: 37.5, level: 4, leader: 'shroom', waves: [w('shroom', 'slime'), w('slime', 'shroom', 'slime')], respawn: 75 },
  { id: 'meadow_c', x: 52, y: 22.5, level: 6, leader: 'wolf', waves: [w('wolf'), w('shroom', 'wolf')], respawn: 90 },
  { id: 'meadow_d', x: 56, y: 37, level: 7, leader: 'wolf', waves: [w('wolf', 'slime'), w('wolf', 'shroom', 'wolf')], respawn: 90 },
  { id: 'forest_a', x: 43.5, y: 10.5, level: 8, leader: 'shroom', waves: [w('shroom', 'shroom'), w('wolf', 'shroom', 'wolf')], respawn: 100, stationary: true },
  { id: 'forest_b', x: 50.5, y: 14.3, level: 9, leader: 'wolf', waves: [w('wolf', 'wolf'), w('shroom', 'wolf', 'wolf')], respawn: 100, stationary: true },
  { id: 'forest_c', x: 56, y: 8, level: 10, leader: 'wolf', waves: [w('wolf', 'shroom'), w('wolf', 'wolf', 'shroom'), w('wolf', 'wolf', 'wolf')], respawn: 110, stationary: true },
  {
    id: 'thornfang',
    x: LAIR.x,
    y: LAIR.y - 0.5,
    level: 12,
    leader: 'wolf',
    waves: [w('wolf', 'wolf'), [{ kind: 'wolf', boss: true, name: 'Elder Thornfang' }, { kind: 'wolf' }]],
    respawn: 0,
    bossName: 'Elder Thornfang',
    hidden: true,
  },
];

// ---------------------------------------------------------------- geometry
export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
export function buildingRect(b: Building): Rect {
  return { x0: b.x - b.w / 2, y0: b.y - b.d, x1: b.x + b.w / 2, y1: b.y };
}

/** Deterministic tree positions (renderer draws them, sim collides with them). */
export interface Tree {
  x: number;
  y: number;
  s: number;
  seed: number;
  kind: 'oak' | 'pine' | 'dead';
}
export interface Prop {
  x: number;
  y: number;
  seed: number;
  kind: 'rock' | 'bush' | 'flowers' | 'stump' | 'fence' | 'crop' | 'barrel' | 'well' | 'lamp' | 'reeds' | 'bones';
}

function rng(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

export function distToRoads(x: number, y: number) {
  let best = 1e9;
  for (const road of ROADS) {
    for (let i = 0; i < road.length - 1; i++) {
      const [ax, ay] = road[i];
      const [bx, by] = road[i + 1];
      const l2 = (bx - ax) ** 2 + (by - ay) ** 2 || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / l2));
      best = Math.min(best, Math.hypot(x - (ax + t * (bx - ax)), y - (ay + t * (by - ay))));
    }
  }
  return best;
}

export function inRiver(x: number, y: number, pad = 0) {
  if (Math.abs(y - BRIDGE_Y) < 1.3) return false;
  return Math.abs(x - riverX(y)) < RIVER_HALF + pad;
}
export function inPond(x: number, y: number, pad = 0) {
  return ((x - POND.x) / (POND.rx + pad)) ** 2 + ((y - POND.y) / (POND.ry + pad)) ** 2 < 1;
}
export function inForest(x: number, y: number) {
  return y < FOREST_Y + Math.sin(x * 0.4) * 1.2 && x > FOREST_X - 2 + Math.sin(y * 0.5);
}
export function inVillage(x: number, y: number) {
  return x < 25 && y > 15 && y < 38;
}

function buildScenery() {
  const r = rng(2026);
  const trees: Tree[] = [];
  const props: Prop[] = [];
  const blocked = (x: number, y: number, pad: number) => {
    if (x < 0.5 || y < 0.5 || x > MAP_W - 0.5 || y > MAP_H - 0.5) return true;
    if (distToRoads(x, y) < 1.4 + pad) return true;
    if (inRiver(x, y, 0.8 + pad) || inPond(x, y, 0.8 + pad)) return true;
    if (Math.hypot(x - PLAZA.x, y - PLAZA.y) < PLAZA.r + 0.6 + pad) return true;
    if (Math.hypot(x - LAIR.x, y - LAIR.y) < LAIR.r + pad) return true;
    for (const b of BUILDINGS) {
      const rc = buildingRect(b);
      if (x > rc.x0 - 1 - pad && x < rc.x1 + 1 + pad && y > rc.y0 - 1 - pad && y < rc.y1 + 1.6 + pad) return true;
    }
    for (const n of NPCS) if (Math.hypot(x - n.x, y - n.y) < 1.6 + pad) return true;
    for (const p of PACKS) if (Math.hypot(x - p.x, y - p.y) < 2 + pad) return true;
    return false;
  };
  const near = (x: number, y: number, d: number) => trees.some((t) => Math.hypot(t.x - x, t.y - y) < d);

  // Thornwood: dense
  for (let i = 0; i < 2200 && trees.length < 150; i++) {
    const x = FOREST_X - 2 + r() * (MAP_W - FOREST_X + 2);
    const y = r() * (FOREST_Y + 1);
    if (!inForest(x, y) || blocked(x, y, 0.2) || near(x, y, 1.7)) continue;
    trees.push({ x, y, s: 0.9 + r() * 0.4, seed: Math.floor(r() * 1e6), kind: r() < 0.25 ? 'pine' : r() < 0.15 ? 'dead' : 'oak' });
  }
  // map border woods + lair surround
  for (let i = 0; i < 2600 && trees.length < 300; i++) {
    const x = r() * MAP_W;
    const y = r() * MAP_H;
    const border = x < 2.5 || x > MAP_W - 2.5 || y < 2.5 || y > MAP_H - 2.2;
    const lairRing = Math.hypot(x - LAIR.x, y - LAIR.y) < LAIR.r + 3.5 && y < 13;
    const northWest = y < 14 && x < FOREST_X - 4;
    const scattered = r() < 0.08;
    if (!(border || lairRing || northWest || scattered)) continue;
    if (inVillage(x, y) && !border) continue;
    if (blocked(x, y, 0.2) || near(x, y, northWest || border ? 1.8 : 3)) continue;
    trees.push({ x, y, s: 0.85 + r() * 0.4, seed: Math.floor(r() * 1e6), kind: r() < 0.3 ? 'pine' : 'oak' });
  }
  const place = (kind: Prop['kind'], n: number, area: (x: number, y: number) => boolean, pad = 0.1) => {
    for (let i = 0; i < n * 30 && n > 0; i++) {
      const x = r() * MAP_W;
      const y = r() * MAP_H;
      if (!area(x, y) || blocked(x, y, pad) || near(x, y, 0.9)) continue;
      if (props.some((p) => Math.hypot(p.x - x, p.y - y) < 0.8)) continue;
      props.push({ x, y, seed: Math.floor(r() * 1e6), kind });
      n--;
    }
  };
  const meadow = (x: number, y: number) => x > 29 && !inForest(x, y);
  place('flowers', 70, (x, y) => !inForest(x, y));
  place('rock', 26, () => true);
  place('bush', 34, (x, y) => !inVillage(x, y));
  place('stump', 8, (x, y) => inForest(x, y) || meadow(x, y));
  place('reeds', 10, (x, y) => inPond(x, y, 1.6) || inRiver(x, y, 1.6));
  place('bones', 6, (x, y) => Math.hypot(x - LAIR.x, y - LAIR.y) < LAIR.r + 1.5);
  // village dressing (hand placed)
  const hand: [Prop['kind'], number, number][] = [
    ['well', 19.6, 27.6],
    ['lamp', 12.8, 25.8],
    ['lamp', 19.4, 23.2],
    ['barrel', 15.6, 21.8],
    ['barrel', 16.3, 22.1],
    ['barrel', 12.3, 31.6],
    ['lamp', 24.6, 24],
  ];
  for (const [kind, x, y] of hand) props.push({ kind, x, y, seed: Math.floor(x * 100 + y) });
  for (let x = 2.5; x <= 7.5; x += 1) for (let y = 33; y <= 38; y += 1.25) props.push({ kind: 'crop', x, y, seed: Math.floor(x * 31 + y * 7) });
  for (let x = 1.8; x <= 8.4; x += 0.9) {
    props.push({ kind: 'fence', x, y: 32.2, seed: 1 });
    props.push({ kind: 'fence', x, y: 39.2, seed: 1 });
  }
  return { trees, props };
}

export const SCENERY = buildScenery();

// ---------------------------------------------------------------- collision + pathfinding
export function solidAt(x: number, y: number): boolean {
  if (x < 0.4 || y < 0.4 || x > MAP_W - 0.4 || y > MAP_H - 0.4) return true;
  if (inRiver(x, y, 0.1) || inPond(x, y, 0.15)) return true;
  for (const b of BUILDINGS) {
    const rc = buildingRect(b);
    if (x > rc.x0 && x < rc.x1 && y > rc.y0 && y < rc.y1 - 0.1) return true;
  }
  for (const t of SCENERY.trees) if (Math.hypot(t.x - x, (t.y - y) * 1.6) < 0.38 * t.s) return true;
  for (const p of SCENERY.props) {
    if ((p.kind === 'rock' || p.kind === 'well' || p.kind === 'barrel' || p.kind === 'stump') && Math.hypot(p.x - x, (p.y - y) * 1.5) < 0.42) return true;
    if (p.kind === 'fence' && Math.abs(p.y - y) < 0.2 && Math.abs(p.x - x) < 0.5) return true;
  }
  if (Math.hypot(x - PLAZA.x, y - PLAZA.y + 0.2) < 0.9) return true; // waystone
  return false;
}

const CELL = 0.5;
const GW = Math.ceil(MAP_W / CELL);
const GH = Math.ceil(MAP_H / CELL);
let grid: Uint8Array | null = null;
function navGrid() {
  if (grid) return grid;
  grid = new Uint8Array(GW * GH);
  for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) grid[j * GW + i] = solidAt((i + 0.5) * CELL, (j + 0.5) * CELL) ? 1 : 0;
  return grid;
}

/** A* over a half-metre grid; returns waypoints (excluding start). */
export function findPath(sx: number, sy: number, tx: number, ty: number): [number, number][] {
  const g = navGrid();
  const si = Math.floor(sx / CELL);
  const sj = Math.floor(sy / CELL);
  let ti = Math.max(0, Math.min(GW - 1, Math.floor(tx / CELL)));
  let tj = Math.max(0, Math.min(GH - 1, Math.floor(ty / CELL)));
  // snap target to nearest walkable cell
  if (g[tj * GW + ti]) {
    let best = -1;
    let bd = 1e9;
    for (let r = 1; r < 8 && best < 0; r++)
      for (let dj = -r; dj <= r; dj++)
        for (let di = -r; di <= r; di++) {
          const i = ti + di;
          const j = tj + dj;
          if (i < 0 || j < 0 || i >= GW || j >= GH || g[j * GW + i]) continue;
          const d = di * di + dj * dj;
          if (d < bd) {
            bd = d;
            best = j * GW + i;
          }
        }
    if (best < 0) return [];
    ti = best % GW;
    tj = Math.floor(best / GW);
  }
  const start = sj * GW + si;
  const goal = tj * GW + ti;
  const gScore = new Float32Array(GW * GH).fill(Infinity);
  const came = new Int32Array(GW * GH).fill(-1);
  const closed = new Uint8Array(GW * GH);
  const open: number[] = [start];
  const f = new Float32Array(GW * GH).fill(Infinity);
  gScore[start] = 0;
  f[start] = Math.hypot(ti - si, tj - sj);
  let iter = 0;
  while (open.length && iter++ < 20000) {
    let bi = 0;
    for (let k = 1; k < open.length; k++) if (f[open[k]] < f[open[bi]]) bi = k;
    const cur = open[bi];
    open.splice(bi, 1);
    if (cur === goal) break;
    closed[cur] = 1;
    const ci = cur % GW;
    const cj = Math.floor(cur / GW);
    for (let dj = -1; dj <= 1; dj++)
      for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const ni = ci + di;
        const nj = cj + dj;
        if (ni < 0 || nj < 0 || ni >= GW || nj >= GH) continue;
        const n = nj * GW + ni;
        if (g[n] || closed[n]) continue;
        if (di && dj && (g[cj * GW + ni] || g[nj * GW + ci])) continue;
        const ng = gScore[cur] + (di && dj ? 1.414 : 1);
        if (ng < gScore[n]) {
          gScore[n] = ng;
          came[n] = cur;
          f[n] = ng + Math.hypot(ti - ni, tj - nj);
          if (!open.includes(n)) open.push(n);
        }
      }
  }
  if (came[goal] < 0 && goal !== start) return [];
  const cells: number[] = [];
  for (let c = goal; c !== start && c >= 0; c = came[c]) cells.push(c);
  cells.reverse();
  // string-pull: drop waypoints that have line of sight
  const pts: [number, number][] = cells.map((c) => [((c % GW) + 0.5) * CELL, (Math.floor(c / GW) + 0.5) * CELL]);
  const out: [number, number][] = [];
  let from: [number, number] = [sx, sy];
  let k = 0;
  while (k < pts.length) {
    let far = k;
    for (let m = pts.length - 1; m > k; m--) {
      if (lineClear(from[0], from[1], pts[m][0], pts[m][1])) {
        far = m;
        break;
      }
    }
    out.push(pts[far]);
    from = pts[far];
    k = far + 1;
  }
  if (out.length && !g[Math.floor(ty / CELL) * GW + Math.floor(tx / CELL)]) out[out.length - 1] = [tx, ty];
  return out;
}

function lineClear(ax: number, ay: number, bx: number, by: number) {
  const g = navGrid();
  const steps = Math.ceil(Math.hypot(bx - ax, by - ay) / (CELL * 0.5));
  for (let i = 1; i <= steps; i++) {
    const x = ax + ((bx - ax) * i) / steps;
    const y = ay + ((by - ay) * i) / steps;
    if (g[Math.floor(y / CELL) * GW + Math.floor(x / CELL)]) return false;
  }
  return true;
}
