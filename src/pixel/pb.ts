// Tiny pixel-buffer toolkit: shaded masks, 1px outlines, canvases.

export const OUT = '#1d1426';
export type Mask = (x: number, y: number) => boolean;
export type Ramp = [string, string, string]; // base, shade, highlight

export class PB {
  px: (string | null)[];
  constructor(
    public w: number,
    public h: number,
  ) {
    this.px = new Array(w * h).fill(null);
  }
  set(x: number, y: number, c: string | null) {
    x = Math.round(x);
    y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    this.px[y * this.w + x] = c;
  }
  get(x: number, y: number) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return null;
    return this.px[y * this.w + x];
  }
  /** Fill a mask: base colour, bottom/right shade, dithered top-left highlight. */
  shape(m: Mask, x0: number, y0: number, x1: number, y1: number, r: Ramp | [string, string]) {
    const [base, shade, hi] = r as Ramp;
    for (let y = Math.floor(y0); y <= y1; y++)
      for (let x = Math.floor(x0); x <= x1; x++) {
        if (!m(x, y)) continue;
        let c = base;
        if (!m(x + 1, y) || !m(x, y + 1)) c = shade;
        else if (hi && (!m(x - 1, y) || !m(x, y - 1)) && (x + y) % 2 === 0) c = hi;
        this.set(x, y, c);
      }
  }
  rect(x: number, y: number, w: number, h: number, c: string) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c);
  }
  line(x0: number, y0: number, x1: number, y1: number, c: string) {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1) * 2;
    for (let i = 0; i <= n; i++) this.set(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, c);
  }
  /** Dark 1px outline around everything drawn so far. */
  outline(c = OUT) {
    const add: number[] = [];
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++) {
        if (this.get(x, y)) continue;
        if (this.get(x + 1, y) || this.get(x - 1, y) || this.get(x, y + 1) || this.get(x, y - 1)) add.push(y * this.w + x);
      }
    for (const i of add) this.px[i] = c;
  }
  canvas(scale = 1): HTMLCanvasElement {
    const cv = document.createElement('canvas');
    cv.width = this.w * scale;
    cv.height = this.h * scale;
    const c = cv.getContext('2d')!;
    for (let i = 0; i < this.px.length; i++) {
      const col = this.px[i];
      if (!col) continue;
      c.fillStyle = col;
      c.fillRect((i % this.w) * scale, Math.floor(i / this.w) * scale, scale, scale);
    }
    return cv;
  }
  /** Bounding box of drawn pixels. */
  bounds() {
    let x0 = this.w;
    let y0 = this.h;
    let x1 = -1;
    let y1 = -1;
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++)
        if (this.px[y * this.w + x]) {
          x0 = Math.min(x0, x);
          y0 = Math.min(y0, y);
          x1 = Math.max(x1, x);
          y1 = Math.max(y1, y);
        }
    return { x0, y0, x1, y1 };
  }
}

export const ell =
  (cx: number, cy: number, rx: number, ry: number): Mask =>
  (x, y) =>
    ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1;
export const box =
  (x0: number, y0: number, x1: number, y1: number): Mask =>
  (x, y) =>
    x >= x0 && x <= x1 && y >= y0 && y <= y1;
export const or =
  (...m: Mask[]): Mask =>
  (x, y) =>
    m.some((f) => f(x, y));
export const and =
  (a: Mask, b: Mask): Mask =>
  (x, y) =>
    a(x, y) && b(x, y);
export const not =
  (a: Mask): Mask =>
  (x, y) =>
    !a(x, y);

// ---------------------------------------------------------------- colour helpers
export function hex(n: number) {
  return '#' + n.toString(16).padStart(6, '0');
}
export function shadeHex(h: string, k: number) {
  const n = parseInt(h.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(k < 1 ? v * k : v + (255 - v) * (k - 1))));
  return '#' + [f(n >> 16), f((n >> 8) & 255), f(n & 255)].map((v) => v.toString(16).padStart(2, '0')).join('');
}
export function ramp(base: string): Ramp {
  return [base, shadeHex(base, 0.72), shadeHex(base, 1.25)];
}
export function hash(x: number, y: number) {
  const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return h - Math.floor(h);
}
export function vnoise(x: number, y: number) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const s = (t: number) => t * t * (3 - 2 * t);
  const a = hash(xi, yi);
  const b = hash(xi + 1, yi);
  const c = hash(xi, yi + 1);
  const d = hash(xi + 1, yi + 1);
  return a + (b - a) * s(xf) + (c - a) * s(yf) + (a - b - c + d) * s(xf) * s(yf);
}

/** A white silhouette of a sprite (for hit flashes). */
export function flashOf(src: HTMLCanvasElement): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = src.width;
  cv.height = src.height;
  const c = cv.getContext('2d')!;
  c.drawImage(src, 0, 0);
  c.globalCompositeOperation = 'source-atop';
  c.fillStyle = 'rgba(255,255,255,0.85)';
  c.fillRect(0, 0, cv.width, cv.height);
  return cv;
}

const cache = new Map<string, HTMLCanvasElement>();
export function cached(key: string, make: () => HTMLCanvasElement) {
  let c = cache.get(key);
  if (!c) {
    c = make();
    cache.set(key, c);
  }
  return c;
}
