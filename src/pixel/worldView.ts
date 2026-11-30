// Zoomed-out top-down exploration map of Greenhollow Vale.
import type { Game } from '../sim/game.ts';
import { QUESTS } from '../sim/story.ts';
import {
  BRIDGE_Y,
  BUILDINGS,
  LAIR,
  MAP_H,
  MAP_W,
  NPCS,
  PACKS,
  PLAZA,
  POND,
  RIVER_HALF,
  SCENERY,
  distToRoads,
  findPath,
  inForest,
  inPond,
  inRiver,
  riverX,
  type NpcDef,
  type PackDef,
} from '../sim/world.ts';
import { ENEMIES } from '../sim/data.ts';
import { heroSpriteFor } from './battleView.ts';
import { FEET, NPC_LOOKS, SPRITE, humanoid, type Dir, type Pose } from './humanoid.ts';
import { MSIZE, monsterSprite, pipSprite } from './monsters.ts';
import { cached, hash, vnoise } from './pb.ts';
import { buildingSprite, objectSprite, propSprite, treeSprite, type Blight } from './props.ts';
import { PixelScreen } from './screen.ts';

const PPM = 16;

interface PackView {
  def: PackDef;
  x: number;
  y: number;
  tx: number;
  ty: number;
  wait: number;
  facing: 1 | -1;
}

export interface WorldCallbacks {
  talk(id: string): void;
  encounter(packId: string): void;
}

export class WorldView {
  screen: PixelScreen;
  private ground?: HTMLCanvasElement;
  private groundKey = '';
  private river!: { cv: HTMLCanvasElement; x0: number; px: number[] };
  private pond!: { cv: HTMLCanvasElement; x0: number; y0: number; px: number[] };
  private waterT = 1;
  private t = 0;
  private camX = 0;
  private camY = 0;
  private hero = { x: 0, y: 0, path: [] as [number, number][], dir: 'down' as Dir, facing: 1 as 1 | -1, walkT: 0, moving: false };
  private target: { kind: 'npc' | 'pack'; id: string } | null = null;
  private packs = new Map<string, PackView>();
  private pip = { x: 0, y: 0, hop: 0 };
  private labels = new Map<string, HTMLDivElement>();
  private arrow: HTMLDivElement;
  private tapMark: { x: number; y: number; t: number } | null = null;
  zoomFar = true;
  locked = false;

  constructor(
    parent: HTMLElement,
    private game: Game,
    private cb: WorldCallbacks,
  ) {
    this.screen = new PixelScreen(parent, 'world-screen');
    this.hero.x = game.state.pos.x;
    this.hero.y = game.state.pos.y;
    this.pip = { x: this.hero.x - 1, y: this.hero.y, hop: 0 };
    this.camX = this.hero.x;
    this.camY = this.hero.y;
    for (const p of PACKS) this.packs.set(p.id, { def: p, x: p.x, y: p.y, tx: p.x, ty: p.y, wait: Math.random() * 3, facing: -1 });
    this.arrow = document.createElement('div');
    this.arrow.className = 'quest-arrow';
    this.arrow.innerHTML = '<span>▲</span>';
    this.screen.overlay.appendChild(this.arrow);
    this.screen.canvas.addEventListener('pointerdown', (e) => this.onTap(e));
    this.buildWater();
  }

  resize() {
    const portrait = this.screen.el.clientWidth < this.screen.el.clientHeight;
    const z = this.zoomFar ? 1 : 0.62;
    this.screen.resize((portrait ? 520 : 380) * z, (portrait ? 330 : 660) * z);
  }

  toggleZoom() {
    this.zoomFar = !this.zoomFar;
    this.resize();
  }

  // ---------------------------------------------------------------- ground
  private blight(): Blight {
    return this.game.flag('forestBurned') ? 'burned' : this.game.flag('blightGone') ? 'healthy' : 'blighted';
  }

  private buildGround() {
    const state = this.blight();
    if (this.ground && this.groundKey === state) return;
    this.groundKey = state;
    const W = MAP_W * PPM;
    const H = MAP_H * PPM;
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    const c = cv.getContext('2d')!;
    const img = c.createImageData(W, H);
    const put = (i: number, n: number) => {
      img.data[i * 4] = n >> 16;
      img.data[i * 4 + 1] = (n >> 8) & 255;
      img.data[i * 4 + 2] = n & 255;
      img.data[i * 4 + 3] = 255;
    };
    for (let py = 0; py < H; py++)
      for (let px = 0; px < W; px++) {
        const x = (px + 0.5) / PPM;
        const y = (py + 0.5) / PPM;
        const i = py * W + px;
        const fine = hash(px, py);
        const n = vnoise(x * 1.3, y * 1.3);
        // bridge
        if (Math.abs(y - BRIDGE_Y) < 1.25 && Math.abs(x - riverX(y)) < RIVER_HALF + 0.5) {
          const plank = Math.floor(px / 4) % 2;
          put(i, py % 16 === 0 || Math.abs(y - BRIDGE_Y) > 1.1 ? 0x5e3b22 : plank ? 0xa8774a : 0x9a6a3e);
          continue;
        }
        if (inRiver(x, y) || inPond(x, y)) {
          put(i, 0x3d8fd6);
          continue;
        }
        if (inRiver(x, y, 0.35) || inPond(x, y, 0.4)) {
          put(i, fine < 0.2 ? 0xc8b070 : 0xdcc690);
          continue;
        }
        const dPlaza = Math.hypot(x - PLAZA.x, y - PLAZA.y);
        if (dPlaza < PLAZA.r) {
          const sx = px % 8;
          const sy = (py + (Math.floor(px / 8) % 2) * 4) % 8;
          put(i, sx === 0 || sy === 0 ? 0x8a8278 : fine > 0.85 ? 0xc8beb0 : 0xb5aa9a);
          continue;
        }
        const dr = distToRoads(x, y);
        const edge = 0.78 + (n - 0.5) * 0.25;
        if (dr < edge) {
          let col = dr > edge - 0.12 ? 0xb08a56 : dr < 0.35 ? 0xe6c690 : 0xd8b47a;
          if (fine < 0.04) col = 0x9a7444;
          else if (fine > 0.97) col = 0xf2dcae;
          put(i, col);
          continue;
        }
        const dl = Math.hypot(x - LAIR.x, y - LAIR.y);
        if (dl < LAIR.r + n * 0.6) {
          put(i, fine < 0.06 ? 0x6a5a48 : fine > 0.95 ? 0xb8a890 : dl > LAIR.r - 0.4 ? 0x7a6a52 : 0x8a7a62);
          continue;
        }
        if (inForest(x, y)) {
          if (state === 'burned') put(i, fine > 0.995 ? 0xff7a2a : fine < 0.3 ? 0x2e2a28 : 0x3a3432);
          else if (state === 'blighted') put(i, fine > 0.993 ? 0xb8a8d8 : fine < 0.1 ? 0x535a50 : n > 0.55 ? 0x6a7266 : 0x5f675c);
          else put(i, fine < 0.08 ? 0x2f6a2a : n > 0.55 ? 0x3f7d34 : 0x377230);
          continue;
        }
        const patch = vnoise(x * 0.45 + 10, y * 0.45);
        let col = patch > 0.55 ? 0x6fbf4a : patch < 0.32 ? 0x5aa642 : 0x64b246;
        const blade = hash(Math.floor(px / 2), py);
        if (blade > 0.93) col = 0x4a8d38;
        else if (blade < 0.05) col = 0x8ad45a;
        if (dr < edge + 0.06 && fine < 0.5) col = 0x4a8d38;
        if (fine > 0.997) col = [0xffffff, 0xfff07a, 0xff9ac8][Math.floor(hash(px, py + 9) * 3)];
        put(i, col);
      }
    c.putImageData(img, 0, 0);
    this.ground = cv;
  }

  private buildWater() {
    const rx0 = Math.floor((24 - 0.5) * PPM);
    const rw = Math.ceil(8.5 * PPM);
    const riverPx: number[] = [];
    for (let py = 0; py < MAP_H * PPM; py++)
      for (let px = 0; px < rw; px++) {
        const x = (rx0 + px + 0.5) / PPM;
        const y = (py + 0.5) / PPM;
        if (inRiver(x, y) && !(Math.abs(y - BRIDGE_Y) < 1.25)) riverPx.push(py * rw + px);
      }
    const rcv = document.createElement('canvas');
    rcv.width = rw;
    rcv.height = MAP_H * PPM;
    this.river = { cv: rcv, x0: rx0, px: riverPx };
    const px0 = Math.floor((POND.x - POND.rx - 0.2) * PPM);
    const py0 = Math.floor((POND.y - POND.ry - 0.2) * PPM);
    const pw = Math.ceil((POND.rx * 2 + 0.4) * PPM);
    const ph = Math.ceil((POND.ry * 2 + 0.4) * PPM);
    const pondPx: number[] = [];
    for (let py = 0; py < ph; py++) for (let px = 0; px < pw; px++) if (inPond((px0 + px + 0.5) / PPM, (py0 + py + 0.5) / PPM)) pondPx.push(py * pw + px);
    const pcv = document.createElement('canvas');
    pcv.width = pw;
    pcv.height = ph;
    this.pond = { cv: pcv, x0: px0, y0: py0, px: pondPx };
  }

  private paintWater() {
    const t = this.t;
    for (const [layer, ox, oy, isRiver] of [
      [this.river, this.river.x0, 0, true],
      [this.pond, this.pond.x0, this.pond.y0, false],
    ] as const) {
      const cv = layer.cv;
      const c = cv.getContext('2d')!;
      const img = c.createImageData(cv.width, cv.height);
      for (const i of layer.px) {
        const px = i % cv.width;
        const py = Math.floor(i / cv.width);
        const wx = (ox + px) / PPM;
        const wy = (oy + py) / PPM;
        let col = [61, 143, 214];
        if (isRiver) {
          const d = Math.abs(wx - riverX(wy)) / RIVER_HALF;
          col = d < 0.45 ? [42, 107, 176] : d > 0.85 ? [95, 182, 240] : [61, 143, 214];
          const flow = Math.sin((py - t * 30) * 0.35 + Math.sin(px * 0.5) * 2) * Math.sin(px * 0.8 + py * 0.05);
          if (flow > 0.9 && (px + py) % 2 === 0) col = [170, 228, 255];
        } else {
          const e = ((wx - POND.x) / POND.rx) ** 2 + ((wy - POND.y) / POND.ry) ** 2;
          col = e < 0.35 ? [42, 107, 176] : e < 0.75 ? [61, 143, 214] : [95, 182, 240];
          const w = Math.sin(px * 0.22 + t * 1.6 + Math.sin(py * 0.25 + t) * 2) * Math.sin(py * 0.4 - t * 1.1);
          if (w > 0.93 && (px + py) % 2 === 0) col = [170, 228, 255];
          if (e > 0.88 && (Math.floor(px / 2 + t * 4) + py) % 4 === 0) col = [230, 248, 255];
        }
        img.data[i * 4] = col[0];
        img.data[i * 4 + 1] = col[1];
        img.data[i * 4 + 2] = col[2];
        img.data[i * 4 + 3] = 255;
      }
      c.putImageData(img, 0, 0);
    }
  }

  // ---------------------------------------------------------------- visibility
  npcVisible(n: NpcDef) {
    if (n.showIf && !this.game.flag(n.showIf)) return false;
    if (n.hideIf && this.game.flag(n.hideIf)) return false;
    return true;
  }
  packVisible(p: PackDef) {
    return !p.hidden && this.game.packAvailable(p.id);
  }

  private questTargets(): { x: number; y: number }[] {
    const q = QUESTS[this.game.state.quest];
    if (!q?.target) return [];
    if (q.target === 'meadow')
      return ['meadow_a', 'meadow_b'].filter((id) => !this.game.flag(`beat_${id}`)).map((id) => this.packs.get(id)!).filter((p) => p && this.game.packAvailable(p.def.id));
    if (q.target === 'petal') return NPCS.filter((n) => n.look === 'petal' && this.npcVisible(n));
    const n = NPCS.find((x) => x.id === q.target);
    return n && this.npcVisible(n) ? [n] : [];
  }

  // ---------------------------------------------------------------- input
  private onTap(e: PointerEvent) {
    if (this.locked) return;
    const r = this.screen.canvas.getBoundingClientRect();
    const b = this.screen.fromCss(e.clientX - r.left, e.clientY - r.top);
    const ox = Math.round(this.screen.bw / 2 - this.camX * PPM);
    const oy = Math.round(this.screen.bh / 2 - this.camY * PPM);
    const wx = (b.x - ox) / PPM;
    const wy = (b.y - oy) / PPM;
    // sprites are drawn above their feet, so test a box around the body
    const hit = (x: number, y: number, h = 1.6) => Math.abs(wx - x) < 0.9 && wy < y + 0.5 && wy > y - h;
    for (const p of this.packs.values()) {
      if (!this.packVisible(p.def)) continue;
      if (hit(p.x, p.y, 1.4)) return this.goTo(p.x, p.y, { kind: 'pack', id: p.def.id });
    }
    for (const n of NPCS) {
      if (!this.npcVisible(n)) continue;
      if (hit(n.x, n.y, n.look === 'waystone' ? 2.6 : n.look === 'thornfang' ? 2.4 : 1.9)) return this.goTo(n.x, n.y + 0.9, { kind: 'npc', id: n.id });
    }
    this.goTo(wx, wy, null);
    this.tapMark = { x: wx, y: wy, t: 0 };
  }

  goTo(x: number, y: number, target: WorldView['target']) {
    this.target = target;
    this.hero.path = findPath(this.hero.x, this.hero.y, x, y);
    if (!this.hero.path.length && target) this.arrive();
  }

  private arrive() {
    const t = this.target;
    this.target = null;
    this.hero.path = [];
    if (!t) return;
    if (t.kind === 'pack') this.cb.encounter(t.id);
    else {
      const n = NPCS.find((x) => x.id === t.id)!;
      // story nodes guarded by a pack: fight the guards first
      if (n.guard && !this.game.flag(`beat_${n.guard}`) && this.game.packAvailable(n.guard)) {
        this.cb.encounter(n.guard);
        return;
      }
      const dx = n.x - this.hero.x;
      const dy = n.y - this.hero.y;
      if (Math.abs(dx) > Math.abs(dy)) {
        this.hero.dir = 'side';
        this.hero.facing = dx > 0 ? 1 : -1;
      } else this.hero.dir = dy > 0 ? 'down' : 'up';
      this.cb.talk(n.id);
    }
  }

  // ---------------------------------------------------------------- frame
  frame(dt: number, visible: boolean) {
    this.t += dt;
    if (!visible) return;
    this.buildGround();
    const h = this.hero;

    // walking
    h.moving = false;
    if (h.path.length && !this.locked) {
      const [tx, ty] = h.path[0];
      const dx = tx - h.x;
      const dy = ty - h.y;
      const d = Math.hypot(dx, dy);
      const step = 4.4 * dt;
      if (d <= step) {
        h.x = tx;
        h.y = ty;
        h.path.shift();
      } else {
        h.x += (dx / d) * step;
        h.y += (dy / d) * step;
      }
      h.moving = true;
      h.walkT += dt;
      if (Math.abs(dx) > Math.abs(dy) * 0.8) {
        h.dir = 'side';
        h.facing = dx > 0 ? 1 : -1;
      } else h.dir = dy > 0 ? 'down' : 'up';
      if (!h.path.length && this.target) this.arrive();
    }
    if (this.target?.kind === 'pack') {
      const p = this.packs.get(this.target.id);
      if (p && Math.hypot(p.x - h.x, p.y - h.y) < 0.9) this.arrive();
    }
    this.game.state.pos = { x: h.x, y: h.y };

    // pet follows
    if (this.game.flag('pip')) {
      const back = h.dir === 'side' ? -h.facing * 1.0 : 0;
      const tx = h.x + back;
      const ty = h.y + (h.dir === 'down' ? -0.9 : h.dir === 'up' ? 0.9 : 0.2);
      const d = Math.hypot(tx - this.pip.x, ty - this.pip.y);
      if (d > 0.3) {
        this.pip.x += ((tx - this.pip.x) / d) * Math.min(d, 4.6 * dt);
        this.pip.y += ((ty - this.pip.y) / d) * Math.min(d, 4.6 * dt);
        this.pip.hop += dt * 10;
      }
      if (d > 6) Object.assign(this.pip, { x: tx, y: ty });
    }

    // packs wander around their home spot
    for (const p of this.packs.values()) {
      if (p.def.stationary) continue;
      const d = Math.hypot(p.tx - p.x, p.ty - p.y);
      if (d > 0.05) {
        p.x += ((p.tx - p.x) / d) * Math.min(d, 0.9 * dt);
        p.y += ((p.ty - p.y) / d) * Math.min(d, 0.9 * dt);
      } else if ((p.wait -= dt) < 0) {
        const a = Math.random() * Math.PI * 2;
        p.tx = p.def.x + Math.cos(a) * 1.4;
        p.ty = p.def.y + Math.sin(a) * 1.0;
        p.facing = p.tx > p.x ? 1 : -1;
        p.wait = 1.5 + Math.random() * 3;
      }
    }

    // camera
    const S = this.screen;
    const halfW = S.bw / 2 / PPM;
    const halfH = S.bh / 2 / PPM;
    const cx = Math.max(halfW, Math.min(MAP_W - halfW, h.x));
    const cy = Math.max(halfH, Math.min(MAP_H - halfH, h.y - 0.5));
    this.camX += (cx - this.camX) * (1 - Math.exp(-dt * 6));
    this.camY += (cy - this.camY) * (1 - Math.exp(-dt * 6));
    this.draw(dt);
  }

  private draw(dt: number) {
    const S = this.screen;
    const c = S.b;
    const ox = Math.round(S.bw / 2 - this.camX * PPM);
    const oy = Math.round(S.bh / 2 - this.camY * PPM);
    const P = (x: number, y: number): [number, number] => [Math.round(x * PPM) + ox, Math.round(y * PPM) + oy];
    const onScreen = (x: number, y: number, pad = 60) => {
      const [sx, sy] = P(x, y);
      return sx > -pad && sx < S.bw + pad && sy > -pad && sy < S.bh + pad * 1.5;
    };

    c.fillStyle = '#2f6a2a';
    c.fillRect(0, 0, S.bw, S.bh);
    c.drawImage(this.ground!, ox, oy);
    this.waterT += dt;
    if (this.waterT > 0.15) {
      this.waterT = 0;
      this.paintWater();
    }
    c.drawImage(this.river.cv, ox + this.river.x0, oy);
    c.drawImage(this.pond.cv, ox + this.pond.x0, oy + this.pond.y0);

    const shadow = (x: number, y: number, rx: number) => {
      const [sx, sy] = P(x, y);
      c.fillStyle = 'rgba(15,30,15,0.32)';
      c.fillRect(sx - rx, sy - 1, rx * 2, 2);
      c.fillRect(sx - rx + 2, sy - 2, rx * 2 - 4, 4);
    };

    type Item = { y: number; draw: () => void };
    const items: Item[] = [];
    const blight = this.blight();
    const f2 = Math.floor(this.t * 1.6) % 2;
    for (const t of SCENERY.trees) {
      if (!onScreen(t.x, t.y, 70)) continue;
      items.push({
        y: t.y,
        draw: () => {
          const st: Blight = inForest(t.x, t.y) ? blight : 'healthy';
          shadow(t.x + 0.1, t.y, 11);
          const spr = treeSprite(t.kind, t.seed, (Math.floor(this.t * 1.3 + t.seed) % 2), st);
          const [sx, sy] = P(t.x, t.y);
          c.drawImage(spr, sx - 22, sy - 53);
        },
      });
    }
    for (const p of SCENERY.props) {
      if (!onScreen(p.x, p.y)) continue;
      items.push({
        y: p.y - (p.kind === 'flowers' ? 0.5 : 0),
        draw: () => {
          const spr = propSprite(p.kind, p.seed, f2);
          const [sx, sy] = P(p.x, p.y);
          if (p.kind === 'rock' || p.kind === 'bush' || p.kind === 'barrel' || p.kind === 'well') shadow(p.x, p.y, Math.round(spr.width / 2.5));
          c.drawImage(spr, sx - Math.floor(spr.width / 2), sy - spr.height + 2);
        },
      });
    }
    for (const b of BUILDINGS) {
      if (!onScreen(b.x, b.y, 120)) continue;
      items.push({
        y: b.y,
        draw: () => {
          const spr = buildingSprite(b, PPM);
          const [sx, sy] = P(b.x, b.y);
          c.drawImage(spr, sx - Math.floor(spr.width / 2), sy - spr.height + 2);
        },
      });
    }
    for (const n of NPCS) {
      if (!this.npcVisible(n) || !onScreen(n.x, n.y)) continue;
      items.push({ y: n.y, draw: () => this.drawNpc(n, P, shadow) });
    }
    for (const p of this.packs.values()) {
      if (!this.packVisible(p.def) || !onScreen(p.x, p.y)) continue;
      items.push({ y: p.y, draw: () => this.drawPack(p, P, shadow) });
    }
    if (this.game.flag('pip'))
      items.push({
        y: this.pip.y,
        draw: () => {
          const [sx, sy] = P(this.pip.x, this.pip.y);
          const fr = Math.floor(this.pip.hop) % 2;
          shadow(this.pip.x, this.pip.y, 5);
          c.drawImage(pipSprite(fr), sx - 8, sy - 13 - fr);
        },
      });
    items.push({ y: this.hero.y, draw: () => this.drawHero(P, shadow) });
    items.sort((a, b) => a.y - b.y);
    for (const it of items) it.draw();

    // tap marker
    if (this.tapMark) {
      this.tapMark.t += dt;
      const k = this.tapMark.t / 0.45;
      if (k >= 1) this.tapMark = null;
      else {
        const [sx, sy] = P(this.tapMark.x, this.tapMark.y);
        const r = Math.round(2 + k * 5);
        c.fillStyle = '#ffffff';
        for (let a = 0; a < Math.PI * 2; a += 0.3) c.fillRect(Math.round(sx + Math.cos(a) * r), Math.round(sy + Math.sin(a) * r * 0.6), 1, 1);
      }
    }

    // quest markers
    for (const t of this.questTargets()) {
      if (!onScreen(t.x, t.y)) continue;
      const [sx, sy] = P(t.x, t.y);
      const bob = Math.round(Math.sin(this.t * 5) * 2);
      const tall = (t as NpcDef).look === 'waystone' ? 46 : (t as NpcDef).look === 'thornfang' ? 40 : 34;
      c.fillStyle = '#1d1426';
      c.fillRect(sx - 2, sy - tall - 10 + bob, 5, 9);
      c.fillStyle = '#ffd34d';
      c.fillRect(sx - 1, sy - tall - 9 + bob, 3, 5);
      c.fillRect(sx - 1, sy - tall - 3 + bob, 3, 1);
    }

    S.present();
    this.drawLight(P);
    this.updateLabels(P);
  }

  private drawHero(P: (x: number, y: number) => [number, number], shadow: (x: number, y: number, r: number) => void) {
    const h = this.hero;
    const c = this.screen.b;
    let pose: Pose = Math.floor(this.t * 2.2) % 2 ? 'idle1' : 'idle0';
    if (h.moving) pose = (['walk0', 'walk1', 'walk2', 'walk3'] as Pose[])[Math.floor(h.walkT * 9) % 4];
    const spr = heroSpriteFor(this.game.appearance(), h.dir, pose);
    const [sx, sy] = P(h.x, h.y);
    shadow(h.x, h.y, 6);
    c.save();
    if (h.dir === 'side' && h.facing < 0) {
      c.translate(sx * 2, 0);
      c.scale(-1, 1);
    }
    c.drawImage(spr, sx - SPRITE / 2, sy - FEET);
    c.restore();
  }

  private drawNpc(n: NpcDef, P: (x: number, y: number) => [number, number], shadow: (x: number, y: number, r: number) => void) {
    const c = this.screen.b;
    const [sx, sy] = P(n.x, n.y);
    const f = Math.floor(this.t * 2 + n.x) % 2;
    if (n.look === 'bram' || n.look === 'maren' || n.look === 'fen') {
      const look = NPC_LOOKS[n.look];
      const dx = this.hero.x - n.x;
      const dy = this.hero.y - n.y;
      const near = Math.hypot(dx, dy) < 4;
      const dir: Dir = near && Math.abs(dx) > Math.abs(dy) ? 'side' : 'down';
      const spr = cached(`npc:${n.look}:${dir}:${f}`, () => humanoid(look, dir, f ? 'idle1' : 'idle0'));
      shadow(n.x, n.y, 6);
      c.save();
      if (dir === 'side' && dx < 0) {
        c.translate(sx * 2, 0);
        c.scale(-1, 1);
      }
      c.drawImage(spr, sx - SPRITE / 2, sy - FEET);
      c.restore();
      return;
    }
    if (n.look === 'runt') {
      shadow(n.x, n.y, 5);
      c.drawImage(pipSprite(f), sx - 8, sy - 13 - f);
      return;
    }
    if (n.look === 'thornfang') {
      const spr = monsterSprite('wolf', f ? 'idle1' : 'idle0');
      shadow(n.x, n.y, 18);
      c.save();
      c.translate(sx, sy);
      c.scale(-2, 2);
      c.drawImage(spr, -MSIZE / 2, -36);
      c.restore();
      return;
    }
    const spr = objectSprite(n.look, f, n.look === 'waystone' && this.game.flag('waystoneLit'));
    c.drawImage(spr, sx - Math.floor(spr.width / 2), sy - spr.height + 3);
  }

  private drawPack(p: PackView, P: (x: number, y: number) => [number, number], shadow: (x: number, y: number, r: number) => void) {
    const c = this.screen.b;
    const [sx, sy] = P(p.x, p.y);
    const moving = Math.hypot(p.tx - p.x, p.ty - p.y) > 0.05;
    const f = Math.floor(this.t * (moving ? 6 : 2.4) + p.def.x) % 2;
    const spr = monsterSprite(p.def.leader, moving ? (f ? 'move1' : 'move0') : f ? 'idle1' : 'idle0');
    shadow(p.x, p.y, 7);
    c.save();
    c.translate(sx, sy);
    c.scale(p.facing, 1);
    c.drawImage(spr, -MSIZE / 2, -36);
    c.restore();
    // a second, smaller member behind the leader hints that it's a group
    const second = p.def.waves[0][1]?.kind;
    if (second) {
      const s2 = monsterSprite(second, f ? 'idle0' : 'idle1');
      c.save();
      c.translate(sx - 9 * p.facing, sy - 4);
      c.scale(p.facing * 0.75, 0.75);
      c.globalAlpha = 0.95;
      c.drawImage(s2, -MSIZE / 2, -36);
      c.restore();
    }
  }

  private drawLight(P: (x: number, y: number) => [number, number]) {
    const S = this.screen;
    const c = S.c;
    c.save();
    c.globalCompositeOperation = 'lighter';
    for (const p of SCENERY.props) if (p.kind === 'lamp') {
      const [sx, sy] = P(p.x, p.y);
      S.glow(sx, sy - 22, 16, 'rgba(255,220,140,0.22)');
    }
    for (const n of NPCS) {
      if (!this.npcVisible(n)) continue;
      const [sx, sy] = P(n.x, n.y);
      if (n.look === 'waystone') S.glow(sx, sy - 20, this.game.flag('waystoneLit') ? 40 : 14, this.game.flag('waystoneLit') ? 'rgba(120,230,255,0.4)' : 'rgba(150,120,220,0.12)');
      if (n.look === 'petal') S.glow(sx, sy - 8, 14, `rgba(190,220,255,${0.35 + Math.sin(this.t * 3) * 0.1})`);
      if (n.look === 'heart') S.glow(sx, sy - 10, 26, `rgba(150,110,220,${0.25 + Math.sin(this.t * 2) * 0.08})`);
    }
    const app = this.game.appearance();
    if (Object.values(app).some((v) => v && v.rarity === 4)) {
      const [sx, sy] = P(this.hero.x, this.hero.y);
      S.glow(sx, sy - 14, 18, 'rgba(255,170,60,0.2)');
    }
    c.restore();
    // grey haze over the blighted wood
    if (this.blight() === 'blighted') {
      const [fx] = P(30, 0);
      const [, fy] = P(0, 16);
      const g = c.createLinearGradient(0, 0, 0, fy * S.scale);
      g.addColorStop(0, 'rgba(90,80,110,0.25)');
      g.addColorStop(1, 'rgba(90,80,110,0)');
      c.fillStyle = g;
      c.fillRect(Math.max(0, fx * S.scale), 0, S.canvas.width, Math.max(0, fy * S.scale));
    }
    const W = S.canvas.width;
    const H = S.canvas.height;
    const vg = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.4, W / 2, H / 2, Math.max(W, H) * 0.78);
    vg.addColorStop(0, 'rgba(20,10,30,0)');
    vg.addColorStop(1, 'rgba(20,10,30,0.38)');
    c.fillStyle = vg;
    c.fillRect(0, 0, W, H);
  }

  // ---------------------------------------------------------------- DOM labels + quest arrow
  private updateLabels(P: (x: number, y: number) => [number, number]) {
    const seen = new Set<string>();
    const lvl = this.game.state.level;
    const show = (key: string, x: number, y: number, html: string, cls: string) => {
      seen.add(key);
      let el = this.labels.get(key);
      if (!el) {
        el = document.createElement('div');
        this.screen.overlay.appendChild(el);
        this.labels.set(key, el);
      }
      el.className = 'map-label ' + cls;
      if (el.dataset.html !== html) {
        el.innerHTML = html;
        el.dataset.html = html;
      }
      const [bx, by] = P(x, y);
      const p = this.screen.toCss(bx, by);
      el.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -100%)`;
    };
    for (const p of this.packs.values()) {
      if (!this.packVisible(p.def)) continue;
      const diff = p.def.level - lvl;
      const cls = diff >= 3 ? 'hard' : diff >= 1 ? 'mid' : 'easy';
      const n = p.def.waves.reduce((a, w) => a + w.length, 0);
      show(`p:${p.def.id}`, p.x, p.y - 1.55, `Lv ${p.def.level} · ${ENEMIES[p.def.leader].name}${n > 1 ? ` ×${n}` : ''}`, 'pack ' + cls);
    }
    for (const n of NPCS) {
      if (!this.npcVisible(n) || n.look === 'petal' || n.look === 'heart' || n.look === 'runt') continue;
      const tall = n.look === 'waystone' ? 2.8 : n.look === 'thornfang' ? 2.4 : 2.1;
      show(`n:${n.id}`, n.x, n.y - tall, n.name, 'npc');
    }
    for (const [k, el] of this.labels) if (!seen.has(k)) (el.remove(), this.labels.delete(k));

    // arrow toward the nearest off-screen quest target
    const targets = this.questTargets();
    const S = this.screen;
    let best: { x: number; y: number } | null = null;
    let bd = 1e9;
    for (const t of targets) {
      const d = Math.hypot(t.x - this.hero.x, t.y - this.hero.y);
      if (d < bd) {
        bd = d;
        best = t;
      }
    }
    if (!best) {
      this.arrow.style.display = 'none';
      return;
    }
    const [bx, by] = P(best.x, best.y - 1);
    const inside = bx > 8 && bx < S.bw - 8 && by > 8 && by < S.bh - 8;
    if (inside) {
      this.arrow.style.display = 'none';
      return;
    }
    const cx = S.bw / 2;
    const cy = S.bh / 2;
    const ang = Math.atan2(by - cy, bx - cx);
    const k = Math.min((S.bw / 2 - 14) / Math.abs(Math.cos(ang) || 1e-3), (S.bh / 2 - 14) / Math.abs(Math.sin(ang) || 1e-3));
    const p = S.toCss(cx + Math.cos(ang) * k, cy + Math.sin(ang) * k);
    this.arrow.style.display = '';
    this.arrow.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -50%) rotate(${ang + Math.PI / 2}rad)`;
    (this.arrow.firstChild as HTMLElement).textContent = '▲';
    this.arrow.dataset.dist = `${Math.round(bd)}m`;
  }
}
