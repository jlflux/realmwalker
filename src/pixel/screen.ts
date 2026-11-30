/** A crisp pixel screen: low-res buffer scaled by an integer onto a full-res canvas. */
export class PixelScreen {
  el: HTMLDivElement;
  canvas: HTMLCanvasElement;
  c: CanvasRenderingContext2D;
  buf = document.createElement('canvas');
  b: CanvasRenderingContext2D;
  overlay: HTMLDivElement;
  scale = 3;
  dpr = 1;
  bw = 1;
  bh = 1;
  cssW = 1;
  cssH = 1;

  constructor(parent: HTMLElement, cls: string) {
    this.el = document.createElement('div');
    this.el.className = 'screen ' + cls;
    this.canvas = document.createElement('canvas');
    this.overlay = document.createElement('div');
    this.overlay.className = 'screen-overlay';
    this.el.append(this.canvas, this.overlay);
    parent.appendChild(this.el);
    this.c = this.canvas.getContext('2d')!;
    this.b = this.buf.getContext('2d')!;
  }

  /** `unitsTall`: how many art pixels the shorter side should show. */
  resize(targetTall: number, targetWide: number) {
    const w = this.el.clientWidth || innerWidth;
    const h = this.el.clientHeight || innerHeight;
    this.cssW = w;
    this.cssH = h;
    this.dpr = Math.min(3, devicePixelRatio || 1);
    const devW = Math.round(w * this.dpr);
    const devH = Math.round(h * this.dpr);
    this.canvas.width = devW;
    this.canvas.height = devH;
    this.scale = Math.max(2, Math.round(Math.min(devH / targetTall, devW / targetWide)));
    this.bw = Math.ceil(devW / this.scale);
    this.bh = Math.ceil(devH / this.scale);
    this.buf.width = this.bw;
    this.buf.height = this.bh;
    this.b.imageSmoothingEnabled = false;
  }

  present() {
    this.c.setTransform(1, 0, 0, 1, 0, 0);
    this.c.imageSmoothingEnabled = false;
    this.c.drawImage(this.buf, 0, 0, this.bw * this.scale, this.bh * this.scale);
  }

  toCss(bx: number, by: number) {
    return { x: (bx * this.scale) / this.dpr, y: (by * this.scale) / this.dpr };
  }
  fromCss(px: number, py: number) {
    return { x: (px * this.dpr) / this.scale, y: (py * this.dpr) / this.scale };
  }

  /** Soft radial glow on the full-res canvas, positioned in buffer pixels. */
  glow(bx: number, by: number, r: number, rgba: string) {
    const c = this.c;
    const s = this.scale;
    const g = c.createRadialGradient(bx * s, by * s, 0, bx * s, by * s, r * s);
    g.addColorStop(0, rgba);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.fillRect((bx - r) * s, (by - r) * s, r * 2 * s, r * 2 * s);
  }

  show(on: boolean) {
    this.el.classList.toggle('on', on);
  }
}

// ---------------------------------------------------------------- floating numbers / hp bars
export class Floaters {
  private items: { el: HTMLDivElement; x: number; y: number; age: number; life: number; dx: number }[] = [];
  constructor(private screen: PixelScreen) {}
  add(text: string, cls: string, bx: number, by: number) {
    const el = document.createElement('div');
    el.className = 'num ' + cls;
    el.textContent = text;
    this.screen.overlay.appendChild(el);
    this.items.push({ el, x: bx + (Math.random() - 0.5) * 8, y: by, age: 0, life: cls === 'crit' ? 1.1 : 0.9, dx: (Math.random() - 0.5) * 26 });
    if (this.items.length > 40) this.items.shift()!.el.remove();
  }
  update(dt: number) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const n = this.items[i];
      n.age += dt;
      const k = n.age / n.life;
      if (k >= 1) {
        n.el.remove();
        this.items.splice(i, 1);
        continue;
      }
      const p = this.screen.toCss(n.x, n.y);
      const pop = k < 0.1 ? 0.5 + k * 7 : 1.2 - Math.min(0.2, (k - 0.1) * 0.8);
      n.el.style.transform = `translate(${p.x + n.dx * k}px, ${p.y - k * 50}px) translate(-50%, -50%) scale(${pop})`;
      n.el.style.opacity = String(k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1);
    }
  }
  clear() {
    for (const n of this.items) n.el.remove();
    this.items = [];
  }
}
