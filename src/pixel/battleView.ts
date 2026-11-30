// Side-scrolling pixel battle. Renders whichever Battle it is pointed at:
// the always-on patrol or an encounter started from the map.
import type { Battle } from '../sim/battle.ts';
import type { Game, TEvent } from '../sim/game.ts';
import { ENEMIES } from '../sim/data.ts';
import type { EnemyState, Slot, Visual } from '../sim/types.ts';
import { FEET, SPRITE, humanoid, RARITY_HEX, type Dir, type Pose } from './humanoid.ts';
import { MSIZE, crownSprite, monsterSprite, pipSprite, type MPose } from './monsters.ts';
import { cached, flashOf, hex } from './pb.ts';
import { PixelScreen, Floaters } from './screen.ts';
import { THEMES, cloudSprite, farLayer, groundLayer, midLayer, skyLayer, type BattleTheme } from './backdrop.ts';
import { iconURL } from './icons.ts';
import { visualKey } from '../sim/items.ts';

interface EView {
  s: EnemyState;
  x: number;
  tx: number;
  y: number;
  attackT: number;
  hitT: number;
  deathT: number;
  dead: boolean;
}

interface Fx {
  kind: 'smear' | 'ring' | 'spark' | 'poof' | 'coin' | 'beam' | 'orb' | 'heal' | 'flash';
  x: number;
  y: number;
  t: number;
  life: number;
  vx?: number;
  vy?: number;
  col?: string;
  wide?: boolean;
  big?: boolean;
  tx?: number;
  ty?: number;
}

export function heroSpriteFor(appearance: Partial<Record<Slot, Visual>>, dir: Dir, pose: Pose, spin = 0) {
  const key = (Object.entries(appearance) as [Slot, Visual][]).map(([, v]) => visualKey(v)).sort().join('|');
  return cached(`hero:${key}:${dir}:${pose}:${spin.toFixed(1)}`, () => humanoid({ gear: appearance }, dir, pose, spin));
}

export class BattleView {
  screen: PixelScreen;
  private floats: Floaters;
  private enemies = new Map<number, EView>();
  private fx: Fx[] = [];
  private t = 0;
  private scroll = 0;
  private hero = { attackT: -1, wide: false, spinT: -1, castT: -1, hurtT: -1, deadT: -1 };
  private bars = new Map<number | 'hero', HTMLDivElement>();
  private clouds: { x: number; y: number; i: number; v: number }[] = [];
  private shake = 0;

  constructor(
    parent: HTMLElement,
    private game: Game,
    private src: 'patrol' | 'encounter',
    private battle: () => Battle | null,
    private theme: () => BattleTheme,
  ) {
    this.screen = new PixelScreen(parent, 'battle-screen ' + src);
    this.floats = new Floaters(this.screen);
    for (let i = 0; i < 4; i++) this.clouds.push({ x: Math.random() * 300, y: 6 + Math.random() * 30, i: i % 3, v: 2 + Math.random() * 3 });
  }

  resize() {
    const portrait = this.screen.el.clientWidth < this.screen.el.clientHeight;
    this.screen.resize(portrait ? 210 : 140, portrait ? 190 : 300);
  }

  get groundY() {
    return Math.round(this.screen.bh * (this.screen.bw < this.screen.bh ? 0.66 : 0.76));
  }
  get heroX() {
    return Math.round(this.screen.bw * (this.screen.bw < this.screen.bh ? 0.24 : 0.3));
  }
  private slotX(s: EnemyState) {
    const boss = this.battle()?.enemies.some((e) => e.boss);
    const base = this.heroX + (boss && s.boss ? 46 : 36) + s.slot * (boss ? 24 : 20);
    return Math.min(base, this.screen.bw - 14);
  }

  reset() {
    this.enemies.clear();
    this.fx = [];
    this.floats.clear();
    for (const b of this.bars.values()) b.remove();
    this.bars.clear();
    this.hero = { attackT: -1, wide: false, spinT: -1, castT: -1, hurtT: -1, deadT: -1 };
  }

  // ---------------------------------------------------------------- events
  handle(events: TEvent[]) {
    let delay = 0;
    for (const e of events) {
      if (e.src !== this.src) continue;
      switch (e.t) {
        case 'spawn': {
          const tx = this.slotX(e.enemy);
          this.enemies.set(e.enemy.id, { s: e.enemy, x: this.screen.bw + 20 + e.enemy.slot * 16, tx, y: this.groundY + (e.enemy.slot === 1 ? -5 : e.enemy.slot === 2 ? 4 : 0), attackT: -1, hitT: -1, deathT: -1, dead: false });
          break;
        }
        case 'heroAttack':
          this.hero.attackT = 0;
          this.hero.wide = e.ability === 'cleave';
          delay = 0.13;
          setTimeout(() => this.fx.push({ kind: 'smear', x: this.heroX + 8, y: this.groundY - 14, t: 0, life: 0.16, wide: e.ability === 'cleave', col: this.weaponGlow() }), 110 / this.game.state.speed);
          break;
        case 'ability':
          if (e.id === 'whirlwind') {
            this.hero.spinT = 0;
            for (let i = 0; i < 3; i++) setTimeout(() => this.fx.push({ kind: 'ring', x: this.heroX, y: this.groundY - 10, t: 0, life: 0.3, col: '#ffe9a0' }), (150 + i * 280) / this.game.state.speed);
          } else if (e.id === 'secondWind') {
            this.hero.castT = 0;
            for (let i = 0; i < 18; i++) this.fx.push({ kind: 'heal', x: this.heroX + (Math.random() - 0.5) * 16, y: this.groundY - Math.random() * 10, t: -Math.random() * 0.3, life: 0.9, vy: -18 - Math.random() * 10 });
          }
          break;
        case 'enemyAttack': {
          const v = this.enemies.get(e.enemy);
          if (v) v.attackT = 0;
          delay = 0.2;
          break;
        }
        case 'damage': {
          const d = e.heal ? 0 : delay;
          setTimeout(() => this.onDamage(e), (d * 1000) / this.game.state.speed);
          break;
        }
        case 'enemyDeath': {
          const id = e.enemy;
          setTimeout(() => this.kill(id), ((delay + 0.02) * 1000) / this.game.state.speed);
          break;
        }
        case 'gold': {
          const v = this.enemies.get(e.from);
          if (v) for (let i = 0; i < 4; i++) this.fx.push({ kind: 'coin', x: v.x, y: v.y - 10, t: -0.1 - i * 0.04, life: 0.9, vx: -10 - Math.random() * 30, vy: -40 - Math.random() * 30 });
          break;
        }
        case 'loot': {
          const v = this.enemies.get(e.from);
          const x = v?.x ?? this.heroX + 40;
          const r = e.item.rarity;
          if (r >= 2) this.fx.push({ kind: 'beam', x, y: this.groundY, t: 0, life: r === 4 ? 2 : 1.3, col: RARITY_HEX[r], big: r === 4 });
          this.fx.push({ kind: 'orb', x, y: this.groundY - 12, t: -0.15, life: 1.0, col: RARITY_HEX[r], tx: this.heroX, ty: this.groundY - 16, big: r >= 3 });
          if (r === 4) this.shake = 0.3;
          break;
        }
        case 'levelUp':
          this.fx.push({ kind: 'beam', x: this.heroX, y: this.groundY, t: 0, life: 1.6, col: '#ffd76a', big: true });
          for (let i = 0; i < 24; i++) this.fx.push({ kind: 'spark', x: this.heroX, y: this.groundY - 14, t: 0, life: 0.9, vx: (Math.random() - 0.5) * 80, vy: -30 - Math.random() * 60, col: '#ffe28a' });
          break;
        case 'heroDeath':
          this.hero.deadT = 0;
          break;
        case 'heroRevive':
          this.hero.deadT = -1;
          this.enemies.clear();
          this.fx.push({ kind: 'beam', x: this.heroX, y: this.groundY, t: 0, life: 1.2, col: '#bfe4ff' });
          break;
        case 'zoneChange':
          this.enemies.clear();
          break;
      }
    }
  }

  private weaponGlow() {
    const w = this.game.state.equipment.mainhand;
    return w && w.rarity >= 2 ? RARITY_HEX[w.rarity] : '#ffffff';
  }

  private onDamage(e: Extract<TEvent, { t: 'damage' }>) {
    if (e.target === 'hero') {
      if (e.heal) this.floats.add(`+${e.amount}`, 'heal', this.heroX, this.groundY - 36);
      else {
        this.hero.hurtT = 0;
        this.floats.add(`-${e.amount}`, 'hurt', this.heroX, this.groundY - 36);
      }
      return;
    }
    const v = this.enemies.get(e.target);
    if (!v) return;
    v.hitT = 0;
    const h = this.eh(v);
    this.floats.add(String(e.amount), e.crit ? 'crit' : '', v.x, v.y - h - 4);
    this.fx.push({ kind: 'flash', x: v.x - 4, y: v.y - h * 0.5, t: 0, life: 0.14, col: e.crit ? '#ffd34d' : '#ffffff' });
    for (let i = 0; i < (e.crit ? 8 : 4); i++) {
      const a = Math.random() * Math.PI * 2;
      this.fx.push({ kind: 'spark', x: v.x - 2, y: v.y - h * 0.5, t: 0, life: 0.3, vx: Math.cos(a) * 60, vy: Math.sin(a) * 60, col: e.crit ? '#ffd34d' : '#ffffff' });
    }
    if (e.crit) this.shake = Math.max(this.shake, 0.12);
  }

  private kill(id: number) {
    const v = this.enemies.get(id);
    if (!v) return;
    v.dead = true;
    v.deathT = 0;
    const h = this.eh(v);
    this.fx.push({ kind: 'poof', x: v.x, y: v.y - h * 0.4, t: 0, life: 0.45, big: v.s.boss });
    if (v.s.boss) this.shake = 0.4;
  }

  private eh(v: EView) {
    const k = ENEMIES[v.s.kind];
    const base = k.model === 'golem' || k.model === 'wraith' ? 28 : k.model === 'wolf' ? 22 : 18;
    return base * (v.s.boss ? 2 : 1);
  }

  // ---------------------------------------------------------------- frame
  frame(dt: number, visible: boolean) {
    const sdt = dt * this.game.state.speed;
    this.t += sdt;
    const b = this.battle();
    const traveling = b?.phase === 'travel' && this.hero.deadT < 0;
    if (traveling) this.scroll += sdt * 34;

    // enemy movement / anim timers
    for (const [id, v] of this.enemies) {
      const live = b?.enemies.find((e) => e.id === id);
      if (live) v.s = live;
      const k = v.s.approach > 0 ? Math.max(0, v.s.approach) / (0.9 + v.s.slot * 0.25) : 0;
      v.tx = this.slotX(v.s);
      v.x = v.tx + k * (this.screen.bw + 20 - v.tx);
      if (traveling) v.x -= this.scroll % 1;
      if (v.attackT >= 0) v.attackT += sdt;
      if (v.attackT > 0.45) v.attackT = -1;
      if (v.hitT >= 0) v.hitT += sdt;
      if (v.hitT > 0.14) v.hitT = -1;
      if (v.dead) {
        v.deathT += sdt;
        if (v.deathT > 0.4) this.enemies.delete(id);
      }
    }
    const h = this.hero;
    for (const k of ['attackT', 'spinT', 'castT', 'hurtT'] as const) if (h[k] >= 0) h[k] += sdt;
    if (h.attackT > 0.42) h.attackT = -1;
    if (h.spinT > 0.95) h.spinT = -1;
    if (h.castT > 0.6) h.castT = -1;
    if (h.hurtT > 0.2) h.hurtT = -1;
    if (h.deadT >= 0) h.deadT += sdt;

    this.floats.update(dt);
    if (!visible) {
      for (let i = this.fx.length - 1; i >= 0; i--) if ((this.fx[i].t += sdt) > this.fx[i].life) this.fx.splice(i, 1);
      return;
    }
    this.draw(sdt, b);
  }

  private draw(dt: number, b: Battle | null) {
    const S = this.screen;
    const c = S.b;
    const theme = this.theme();
    const T = THEMES[theme];
    const gy = this.groundY;
    const bw = S.bw;
    this.shake = Math.max(0, this.shake - dt);
    const sx = this.shake > 0 ? Math.round((Math.random() - 0.5) * 3) : 0;
    c.save();
    c.translate(sx, 0);

    // sky + clouds
    c.drawImage(skyLayer(theme, bw + 4, gy + 4), -2, 0);
    if (theme === 'vale' || theme === 'frost' || theme === 'woods') {
      for (const cl of this.clouds) {
        cl.x -= cl.v * dt + (this.scrollDelta(dt) * 0.05);
        if (cl.x < -44) cl.x = bw + Math.random() * 60;
        c.drawImage(cloudSprite(cl.i), Math.round(cl.x), Math.round(cl.y));
      }
    }
    // far + mid parallax
    const far = farLayer(theme, Math.round(gy * 0.55));
    const fo = -Math.round(this.scroll * 0.15) % 256;
    for (let x = fo - 256; x < bw + 256; x += 256) c.drawImage(far, x, gy - far.height + 2);
    const mid = midLayer(theme, Math.round(gy * 0.42));
    const mo = -Math.round(this.scroll * 0.45) % 256;
    for (let x = mo - 256; x < bw + 256; x += 256) c.drawImage(mid, x, gy - mid.height + 3);
    // ground
    const gh = S.bh - gy + 2;
    const ground = groundLayer(theme, gh);
    const go = -Math.round(this.scroll) % 64;
    for (let x = go - 64; x < bw + 64; x += 64) c.drawImage(ground, x, gy - 2);

    // shadows
    c.fillStyle = 'rgba(0,0,0,0.25)';
    const shadow = (x: number, y: number, w: number) => c.fillRect(Math.round(x - w / 2), Math.round(y) - 1, w, 2);

    // pet
    if (this.game.flag('pip')) {
      const px = this.heroX - 18;
      shadow(px, gy + 3, 10);
      c.drawImage(pipSprite(Math.floor(this.t * 3) % 2), px - 8, gy + 3 - 13 - (Math.floor(this.t * 3) % 2));
    }

    // enemies, back to front
    const list = [...this.enemies.values()].sort((a2, b2) => a2.y - b2.y);
    for (const v of list) {
      if (v.y > gy) continue;
      this.drawEnemy(v, shadow);
    }
    this.drawHero(shadow);
    for (const v of list) if (v.y <= gy) continue;
    else this.drawEnemy(v, shadow);

    // fx
    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i];
      f.t += dt;
      if (f.t >= f.life) {
        this.fx.splice(i, 1);
        continue;
      }
      if (f.t >= 0) this.drawFx(f);
    }

    // foreground grass tufts
    c.fillStyle = THEMES[theme].grass;
    const fgo = -Math.round(this.scroll * 1.4) % 40;
    for (let x = fgo - 40; x < bw + 40; x += 40) {
      c.fillRect(x + 6, S.bh - 4, 1, 4);
      c.fillRect(x + 8, S.bh - 6, 1, 6);
      c.fillRect(x + 10, S.bh - 3, 1, 3);
    }
    c.restore();

    S.present();
    this.drawLight(theme, T.glow);
    this.updateBars();
  }

  private lastScroll = 0;
  private scrollDelta(_dt: number) {
    const d = this.scroll - this.lastScroll;
    this.lastScroll = this.scroll;
    return d;
  }

  private drawHero(shadow: (x: number, y: number, w: number) => void) {
    const c = this.screen.b;
    const h = this.hero;
    const gy = this.groundY;
    const b = this.battle();
    const app = this.game.appearance();
    let pose: Pose = Math.floor(this.t * 2.2) % 2 ? 'idle1' : 'idle0';
    let dir: Dir = 'side';
    let flip = false;
    let spin = 0;
    if (b?.phase === 'travel') pose = (['walk0', 'walk1', 'walk2', 'walk3'] as Pose[])[Math.floor(this.t * 9) % 4];
    if (h.attackT >= 0) pose = h.attackT < 0.12 ? 'atk0' : h.attackT < 0.2 ? 'atk1' : h.attackT < 0.3 ? 'atk2' : 'atk3';
    if (h.castT >= 0) pose = 'cast';
    if (h.hurtT >= 0 && h.attackT < 0) pose = 'hurt';
    if (h.spinT >= 0) {
      const step = Math.floor(h.spinT * 12) % 4;
      dir = (['side', 'down', 'side', 'up'] as Dir[])[step];
      flip = step === 2;
      pose = 'spin';
      spin = [0.2, Math.PI / 2 + 0.3, 0.2, -Math.PI / 2 - 0.3][step];
    }
    const spr = heroSpriteFor(app, dir, pose, spin);
    const x = this.heroX;
    shadow(x, gy + 1, 14);
    c.save();
    if (h.deadT >= 0) {
      c.translate(x, gy - 4);
      c.rotate(-Math.PI / 2 * Math.min(1, h.deadT * 3));
      c.drawImage(spr, -SPRITE / 2, -FEET + 4);
    } else {
      if (flip) {
        c.translate(x * 2, 0);
        c.scale(-1, 1);
      }
      c.drawImage(spr, x - SPRITE / 2, gy - FEET);
    }
    c.restore();
  }

  private drawEnemy(v: EView, shadow: (x: number, y: number, w: number) => void) {
    const c = this.screen.b;
    let pose: MPose = Math.floor(this.t * 2.4 + v.s.id) % 2 ? 'idle1' : 'idle0';
    if (v.s.approach > 0) pose = Math.floor(this.t * 8) % 2 ? 'move1' : 'move0';
    if (v.attackT >= 0) pose = v.attackT < 0.2 ? 'atk0' : 'atk1';
    let spr = monsterSprite(v.s.kind, pose);
    if (v.hitT >= 0) spr = cached(`flash:${v.s.kind}:${pose}`, () => flashOf(monsterSprite(v.s.kind, pose)));
    const scale = v.s.boss ? 2 : 1;
    const alpha = v.dead ? Math.max(0, 1 - v.deathT / 0.35) : 1;
    shadow(v.x, v.y + 1, 14 * scale);
    c.save();
    c.globalAlpha = alpha;
    // monsters face left (toward the hero)
    c.translate(Math.round(v.x), Math.round(v.y));
    c.scale(-scale, scale);
    c.drawImage(spr, -MSIZE / 2, -36);
    if (v.s.boss) {
      const off: Record<string, [number, number]> = { wolf: [11, -30], slime: [0, -24], shroom: [0, -32], imp: [0, -32], golem: [2, -38], wraith: [0, -34] };
      const [cx, cy] = off[ENEMIES[v.s.kind].model] ?? [0, -30];
      c.drawImage(crownSprite(), cx - 6, cy - (pose === 'idle1' ? 1 : 0));
    }
    c.restore();
  }

  private drawFx(f: Fx) {
    const c = this.screen.b;
    const k = f.t / f.life;
    switch (f.kind) {
      case 'smear': {
        c.fillStyle = f.col ?? '#fff';
        const r0 = f.wide ? 16 : 12;
        for (let a = -1.4; a <= 1.2; a += 0.05) {
          const thick = Math.round((f.wide ? 4 : 3) * (1 - Math.abs(a + 0.1) / 1.3) * (1 - k)) + 1;
          for (let r = r0; r < r0 + thick; r++) c.fillRect(Math.round(f.x + Math.cos(a) * r), Math.round(f.y + Math.sin(a) * r), 1, 1);
        }
        break;
      }
      case 'ring': {
        c.fillStyle = f.col ?? '#fff';
        const r = 8 + k * 22;
        for (let a = 0; a < Math.PI * 2; a += 0.05) c.fillRect(Math.round(f.x + Math.cos(a) * r), Math.round(f.y + Math.sin(a) * r * 0.4), 1, 1);
        break;
      }
      case 'spark':
        f.x += (f.vx ?? 0) * (1 / 60);
        f.y += (f.vy ?? 0) * (1 / 60);
        f.vy = (f.vy ?? 0) + 4;
        c.fillStyle = f.col ?? '#fff';
        c.fillRect(Math.round(f.x), Math.round(f.y), 1, 1);
        if (k < 0.5) c.fillRect(Math.round(f.x) - 1, Math.round(f.y), 3, 1);
        break;
      case 'heal':
        f.y += (f.vy ?? -20) * (1 / 60);
        c.fillStyle = k < 0.5 ? '#c8ffd0' : '#6fe08a';
        c.fillRect(Math.round(f.x), Math.round(f.y), 1, 3);
        c.fillRect(Math.round(f.x) - 1, Math.round(f.y) + 1, 3, 1);
        break;
      case 'flash': {
        c.fillStyle = f.col ?? '#fff';
        const r = Math.round(3 + k * 4);
        c.fillRect(Math.round(f.x) - r, Math.round(f.y), r * 2 + 1, 1);
        c.fillRect(Math.round(f.x), Math.round(f.y) - r, 1, r * 2 + 1);
        c.fillRect(Math.round(f.x) - 1, Math.round(f.y) - 1, 3, 3);
        break;
      }
      case 'poof': {
        const r = Math.round((f.big ? 6 : 3) + k * (f.big ? 18 : 10));
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * Math.PI * 2 + k;
          const px = Math.round(f.x + Math.cos(a) * r);
          const py = Math.round(f.y + Math.sin(a) * r * 0.8);
          const s = Math.max(1, Math.round((f.big ? 6 : 4) * (1 - k)));
          c.fillStyle = '#1d1426';
          c.fillRect(px - s - 1, py - s - 1, s * 2 + 2, s * 2 + 2);
          c.fillStyle = '#fdfaf2';
          c.fillRect(px - s, py - s, s * 2, s * 2);
        }
        break;
      }
      case 'coin': {
        // arc toward the hero
        const p = Math.min(1, k * 1.3);
        const x = f.x + (this.heroX - f.x) * p * p + (f.vx ?? 0) * k * (1 - p);
        const y = f.y + (f.vy ?? 0) * k * (1 - p) + (this.groundY - 18 - f.y) * p * p;
        const w = [2, 1, 0, 1][Math.floor(f.t * 14) % 4];
        c.fillStyle = '#1d1426';
        c.fillRect(Math.round(x) - w - 1, Math.round(y) - 3, w * 2 + 3, 5);
        c.fillStyle = '#ffd34d';
        c.fillRect(Math.round(x) - w, Math.round(y) - 2, w * 2 + 1, 3);
        break;
      }
      case 'beam': {
        const a = k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85;
        c.globalAlpha = a * 0.8;
        c.fillStyle = f.col ?? '#fff';
        const w = f.big ? 7 : 4;
        c.fillRect(Math.round(f.x - w / 2), 0, w, f.y);
        c.globalAlpha = a;
        c.fillStyle = '#ffffff';
        c.fillRect(Math.round(f.x) - 1, 0, 2, f.y);
        c.globalAlpha = 1;
        break;
      }
      case 'orb': {
        const p = k * k;
        const x = f.x + ((f.tx ?? f.x) - f.x) * p;
        const y = f.y + ((f.ty ?? f.y) - f.y) * p - Math.sin(k * Math.PI) * 22;
        c.fillStyle = '#1d1426';
        c.fillRect(Math.round(x) - 2, Math.round(y) - 2, 5, 5);
        c.fillStyle = f.col ?? '#fff';
        c.fillRect(Math.round(x) - 1, Math.round(y) - 1, 3, 3);
        c.fillStyle = '#ffffff';
        c.fillRect(Math.round(x) - 1, Math.round(y) - 1, 1, 1);
        if (Math.random() < 0.6) this.fx.push({ kind: 'spark', x, y, t: 0, life: 0.25, vx: 0, vy: 0, col: f.col });
        break;
      }
    }
  }

  private drawLight(theme: BattleTheme, tint?: string) {
    const S = this.screen;
    const c = S.c;
    c.save();
    c.globalCompositeOperation = 'lighter';
    if (theme === 'vale' || theme === 'frost' || theme === 'woods') {
      for (let i = 0; i < 2; i++) {
        const x = ((this.t * 10 + i * 420) % (S.canvas.width + 500)) - 250;
        const g = c.createLinearGradient(x, 0, x + 200, S.canvas.height);
        g.addColorStop(0, 'rgba(255,240,190,0)');
        g.addColorStop(0.5, 'rgba(255,240,190,0.06)');
        g.addColorStop(1, 'rgba(255,240,190,0)');
        c.fillStyle = g;
        c.beginPath();
        c.moveTo(x, 0);
        c.lineTo(x + 110, 0);
        c.lineTo(x + 380, S.canvas.height);
        c.lineTo(x + 240, S.canvas.height);
        c.fill();
      }
    }
    if (theme === 'ember') S.glow(S.bw * 0.5, this.groundY + 20, S.bw * 0.6, 'rgba(255,90,20,0.18)');
    const app = this.game.appearance();
    const legendary = Object.values(app).some((v) => v && v.rarity === 4);
    if (legendary) S.glow(this.heroX, this.groundY - 14, 26, 'rgba(255,170,60,0.18)');
    for (const f of this.fx) {
      if (f.t < 0) continue;
      const k = f.t / f.life;
      if (f.kind === 'flash') S.glow(f.x, f.y, 12, `rgba(255,240,200,${0.45 * (1 - k)})`);
      if (f.kind === 'beam') S.glow(f.x, f.y - 20, 30, hexA(f.col ?? '#ffffff', 0.25 * (1 - k)));
      if (f.kind === 'orb') S.glow(f.x + ((f.tx ?? f.x) - f.x) * k * k, f.y, 8, hexA(f.col ?? '#ffffff', 0.4));
      if (f.kind === 'smear' && f.col !== '#ffffff') S.glow(f.x, f.y, 18, hexA(f.col ?? '#ffffff', 0.25 * (1 - k)));
    }
    c.restore();
    if (tint) {
      c.fillStyle = tint;
      c.fillRect(0, 0, S.canvas.width, S.canvas.height);
    }
    const W = S.canvas.width;
    const H = S.canvas.height;
    const vg = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.4, W / 2, H / 2, Math.max(W, H) * 0.8);
    vg.addColorStop(0, 'rgba(20,10,30,0)');
    vg.addColorStop(1, 'rgba(20,10,30,0.35)');
    c.fillStyle = vg;
    c.fillRect(0, 0, W, H);
  }

  // ---------------------------------------------------------------- hp bars (DOM)
  private bar(id: number | 'hero') {
    let b = this.bars.get(id);
    if (!b) {
      b = document.createElement('div');
      b.className = 'hpbar' + (id === 'hero' ? ' hero' : '');
      b.innerHTML = '<i></i>';
      this.screen.overlay.appendChild(b);
      this.bars.set(id, b);
    }
    return b;
  }
  private updateBars() {
    const b = this.battle();
    const hb = this.bar('hero');
    const hp = b ? b.heroHp / this.game.stats.maxHp : 1;
    const p = this.screen.toCss(this.heroX, this.groundY - 40);
    hb.style.transform = `translate(${p.x}px, ${p.y}px)`;
    (hb.firstChild as HTMLElement).style.transform = `scaleX(${Math.max(0, hp)})`;
    hb.style.opacity = this.hero.deadT >= 0 ? '0' : '1';
    const alive = new Set<number>();
    for (const [id, v] of this.enemies) {
      if (v.dead || v.s.boss) continue;
      alive.add(id);
      const el = this.bar(id);
      const q = this.screen.toCss(v.x, v.y - this.eh(v) - 6);
      el.style.transform = `translate(${q.x}px, ${q.y}px)`;
      (el.firstChild as HTMLElement).style.transform = `scaleX(${Math.max(0, v.s.hp / v.s.maxHp)})`;
    }
    for (const [id, el] of this.bars) if (id !== 'hero' && !alive.has(id)) (el.remove(), this.bars.delete(id));
  }
}

function hexA(h: string, a: number) {
  const n = parseInt(h.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
}
export { hex, iconURL };
