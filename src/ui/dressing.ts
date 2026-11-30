import type { Game } from '../sim/game.ts';
import type { Item, Slot, StatKey, Visual } from '../sim/types.ts';
import { BAG_SIZE, RARITY, SLOT_INFO, STAT_INFO, TIERS } from '../sim/data.ts';
import { MAX_UPGRADE, parseVisualKey, upgradeCost, visualKey } from '../sim/items.ts';
import { esc, fmt, itemDetailHTML } from './itemText.ts';
import { SVG } from './svg.ts';
import { iconURL } from '../pixel/icons.ts';
import { heroSpriteFor } from '../pixel/battleView.ts';
import type { Dir, Pose } from '../pixel/humanoid.ts';
import { SPRITE } from '../pixel/humanoid.ts';

const LEFT: Slot[] = ['head', 'shoulders', 'back', 'chest', 'mainhand'];
const RIGHT: Slot[] = ['hands', 'legs', 'feet', 'offhand'];

/** Big pixel preview of the hero that slowly turns through its directions. */
class PixelPreview {
  private c: CanvasRenderingContext2D;
  private raf = 0;
  private t = 0;
  private last = 0;
  private dirIdx = 0;
  private manual = 0;
  appearance: Partial<Record<Slot, Visual>> = {};
  constructor(private canvas: HTMLCanvasElement) {
    this.c = canvas.getContext('2d')!;
    canvas.addEventListener('pointerdown', () => {
      this.dirIdx = (this.dirIdx + 1) % 4;
      this.manual = 4;
    });
  }
  start() {
    this.last = performance.now();
    const loop = (now: number) => {
      this.raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      this.t += dt;
      this.manual -= dt;
      if (this.manual < 0 && Math.floor(this.t / 2.2) !== Math.floor((this.t - dt) / 2.2)) this.dirIdx = (this.dirIdx + 1) % 4;
      this.draw();
    };
    this.raf = requestAnimationFrame(loop);
  }
  stop() {
    cancelAnimationFrame(this.raf);
  }
  private draw() {
    const cv = this.canvas;
    const dpr = Math.min(3, devicePixelRatio || 1);
    const w = Math.round(cv.clientWidth * dpr);
    const h = Math.round(cv.clientHeight * dpr);
    if (cv.width !== w || cv.height !== h) {
      cv.width = w;
      cv.height = h;
    }
    const c = this.c;
    c.imageSmoothingEnabled = false;
    c.clearRect(0, 0, w, h);
    const scale = Math.max(2, Math.floor(Math.min(w / 40, h / 46)));
    const dirs: [Dir, boolean][] = [
      ['down', false],
      ['side', false],
      ['up', false],
      ['side', true],
    ];
    const [dir, flip] = dirs[this.dirIdx];
    const pose: Pose = Math.floor(this.t * 2) % 2 ? 'idle1' : 'idle0';
    const spr = heroSpriteFor(this.appearance, dir, pose);
    const x = Math.round(w / 2);
    const y = Math.round(h * 0.86);
    // pedestal
    c.fillStyle = 'rgba(242,192,79,0.18)';
    c.beginPath();
    c.ellipse(x, y, 15 * scale, 4 * scale, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = 'rgba(0,0,0,0.35)';
    c.fillRect(x - 7 * scale, y - scale, 14 * scale, 2 * scale);
    c.save();
    c.translate(x, y);
    if (flip) c.scale(-1, 1);
    c.drawImage(spr, (-SPRITE / 2) * scale, -44 * scale, SPRITE * scale, SPRITE * scale);
    c.restore();
  }
}

export class DressingRoom {
  private bg?: HTMLDivElement;
  private table?: PixelPreview;
  private tab: 'gear' | 'wardrobe' = 'gear';
  private selected: { kind: 'bag' | 'equipped'; id: string } | null = null;
  private wardrobeSlot: Slot = 'head';

  constructor(
    private game: Game,
    private onToast: (s: string) => void,
  ) {}

  get open() {
    return !!this.bg;
  }

  show() {
    if (this.bg) return;
    const bg = document.createElement('div');
    bg.className = 'modal-bg';
    bg.innerHTML = `
      <div class="panel dressing">
        <div class="panel-head">
          <h2>${esc(this.game.state.heroName)}</h2>
          <div class="tabs"><button class="tab" data-tab="gear">Gear</button><button class="tab" data-tab="wardrobe">Wardrobe</button></div>
          <div class="muted" style="margin-left:auto" data-r="power"></div>
          <button class="close" data-r="close">✕</button>
        </div>
        <div class="dress-body">
          <div class="paperdoll">
            <div class="slot-col" data-r="left"></div>
            <div class="stage3d"><canvas></canvas><div class="preview-tag" data-r="tag"></div><div class="hint">Tap to turn</div></div>
            <div class="slot-col" data-r="right"></div>
          </div>
          <div class="side" data-r="side"></div>
        </div>
      </div>`;
    document.getElementById('modals')!.appendChild(bg);
    this.bg = bg;
    bg.addEventListener('pointerdown', (e) => {
      if (e.target === bg) this.hide();
    });
    this.q('close').onclick = () => this.hide();
    bg.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((b) => {
      b.onclick = () => {
        this.tab = b.dataset.tab as 'gear' | 'wardrobe';
        this.selected = null;
        this.render();
      };
    });
    this.table = new PixelPreview(bg.querySelector('canvas')!);
    this.table.start();
    this.render();
  }

  hide() {
    if (!this.bg) return;
    this.table?.stop();
    this.table = undefined;
    this.bg.remove();
    this.bg = undefined;
    this.selected = null;
  }

  private q(r: string) {
    return this.bg!.querySelector(`[data-r="${r}"]`) as HTMLElement;
  }

  /** Called by main when the game state changes underneath us (loot etc.). */
  refreshSoft() {
    if (!this.bg) return;
    this.renderSide(true);
  }

  private selectedItem(): Item | undefined {
    if (!this.selected) return undefined;
    return this.game.findItem(this.selected.id)?.item;
  }

  render() {
    if (!this.bg) return;
    const g = this.game;
    this.bg.querySelectorAll<HTMLElement>('[data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === this.tab));
    this.q('power').innerHTML = `⚔ <b style="color:var(--gold)">${fmt(g.stats.power)}</b> Power · Lv ${g.state.level} · Gear ${g.stats.gearScore}`;

    const slotBtn = (slot: Slot) => {
      const it = g.state.equipment[slot];
      const tm = g.state.transmog[slot];
      const visual = tm && it ? parseVisualKey(tm) : it?.visual;
      const sel = this.tab === 'wardrobe' ? this.wardrobeSlot === slot : this.selected?.kind === 'equipped' && this.selected.id === it?.id;
      const inner = visual
        ? `<img src="${iconURL(visual)}"/>${it?.upgrade ? `<span class="upg">+${it.upgrade}</span>` : ''}${tm ? '<span class="tm">✦</span>' : ''}`
        : `<span class="empty">${SLOT_INFO[slot].label}</span>`;
      return `<button class="slot ${it ? 'r' + it.rarity : ''} ${sel ? 'sel' : ''}" data-slot="${slot}" title="${it ? esc(it.name) : SLOT_INFO[slot].label}">${inner}</button>`;
    };
    this.q('left').innerHTML = LEFT.map(slotBtn).join('');
    this.q('right').innerHTML = RIGHT.map(slotBtn).join('');
    this.bg.querySelectorAll<HTMLElement>('[data-slot]').forEach((el) => {
      el.onclick = () => {
        const slot = el.dataset.slot as Slot;
        if (this.tab === 'wardrobe') {
          this.wardrobeSlot = slot;
        } else {
          const it = g.state.equipment[slot];
          this.selected = it ? { kind: 'equipped', id: it.id } : null;
        }
        this.render();
      };
    });
    this.renderSide();
    this.updatePreview();
  }

  private updatePreview() {
    if (!this.table) return;
    const sel = this.selectedItem();
    const preview = this.tab === 'gear' && sel && this.selected?.kind === 'bag' ? sel : undefined;
    this.table.appearance = this.game.appearance(preview);
    const tag = this.q('tag');
    tag.innerHTML = preview ? `Previewing <span class="c${preview.rarity}">${esc(preview.name)}</span>` : '';
  }

  private renderSide(soft = false) {
    if (!this.bg) return;
    const side = this.q('side');
    const scroll = side.scrollTop;
    side.innerHTML = this.tab === 'gear' ? this.gearHTML() : this.wardrobeHTML();
    side.scrollTop = scroll;
    this.bindSide();
    if (soft) {
      this.q('power').innerHTML = `⚔ <b style="color:var(--gold)">${fmt(this.game.stats.power)}</b> Power · Lv ${this.game.state.level} · Gear ${this.game.stats.gearScore}`;
    }
  }

  private gearHTML(): string {
    const g = this.game;
    const s = g.stats;
    const stat = (k: string, v: string, hl = false, title = '') => `<div class="stat ${hl ? 'hl' : ''}" title="${title}"><div class="k">${k}</div><div class="v">${v}</div></div>`;
    const statTip = (k: StatKey) => STAT_INFO[k].desc;
    const stats = [
      stat('Power', fmt(s.power), true),
      stat('Health', fmt(s.maxHp), false, '70 + 10 per Stamina'),
      stat('Damage', `${s.hitMin}–${s.hitMax}`),
      stat('Strength', fmt(s.str), false, statTip('str')),
      stat('Stamina', fmt(s.sta), false, statTip('sta')),
      stat('Agility', fmt(s.agi), false, statTip('agi')),
      stat('Crit', `${(s.critChance * 100).toFixed(1)}%`),
      stat('Haste', `${s.haste}%`, false, statTip('haste')),
      stat('Armor', fmt(s.armor), false, statTip('armor')),
    ].join('');

    const inv = [...g.state.inventory].sort((a, b) => b.rarity - a.rarity || b.ilvl - a.ilvl);
    const cells = inv
      .map((it) => {
        const up = g.powerDelta(it) > 0;
        const sel = this.selected?.kind === 'bag' && this.selected.id === it.id;
        return `<button class="slot r${it.rarity} ${sel ? 'sel' : ''}" data-item="${it.id}" title="${esc(it.name)}"><img src="${iconURL(it.visual)}"/>${it.isNew ? '<span class="new"></span>' : ''}${up ? '<span class="arrow">▲</span>' : ''}${it.upgrade ? `<span class="upg">+${it.upgrade}</span>` : ''}</button>`;
      })
      .join('');
    const ghosts = Array.from({ length: Math.max(0, Math.min(10, BAG_SIZE - inv.length)) }, () => `<div class="slot ghost"></div>`).join('');

    const sel = this.selectedItem();
    let detail = `<div class="detail muted">Tap a piece of gear to inspect it. Items marked <span style="color:var(--good)">▲</span> are upgrades. Tap one to preview it on your hero.</div>`;
    if (sel) {
      const eq = g.state.equipment[sel.slot];
      const inBag = this.selected?.kind === 'bag';
      const delta = inBag ? g.powerDelta(sel) : undefined;
      const cost = upgradeCost(sel);
      const canUp = sel.upgrade < MAX_UPGRADE && g.state.gold >= cost;
      detail = `<div class="detail">
        ${itemDetailHTML(sel, inBag ? eq : sel, delta)}
        ${inBag && eq ? `<div class="muted" style="margin-top:6px">Equipped: <span class="c${eq.rarity}">${esc(eq.name)}</span></div>` : ''}
        <div class="actions">
          ${inBag ? `<button class="btn primary" data-act="equip">Equip</button>` : ''}
          <button class="btn" data-act="upgrade" ${canUp ? '' : 'disabled'}>${sel.upgrade >= MAX_UPGRADE ? 'Max upgrade' : `Upgrade +${sel.upgrade + 1} · ${fmt(cost)}g`}</button>
          ${inBag ? `<button class="btn ghost" data-act="salvage">Salvage</button>` : ''}
        </div>
      </div>`;
    }
    return `
      <div class="stats-grid">${stats}</div>
      ${detail}
      <div class="bag-head">
        <span class="title">Bag ${inv.length}/${BAG_SIZE}</span>
        <button class="btn primary" data-act="best">Equip Best</button>
        <button class="btn ghost" data-act="junk">Salvage Junk</button>
      </div>
      <div class="bag">${cells}${ghosts}</div>
      <div class="muted" style="display:flex;align-items:center;gap:6px">${SVG.gold.replace('<svg', '<svg width="16" height="16"')} ${fmt(g.state.gold)} gold — spend it upgrading the gear you love.</div>`;
  }

  private wardrobeHTML(): string {
    const g = this.game;
    const slot = this.wardrobeSlot;
    const eq = g.state.equipment[slot];
    const keys = g.state.wardrobe.filter((k) => k.startsWith(slot + ':')).map(parseVisualKey);
    keys.sort((a, b) => b.tier - a.tier || b.rarity - a.rarity || a.style - b.style);
    const current = g.state.transmog[slot];
    const cells = keys
      .map((v) => {
        const k = visualKey(v);
        const on = current === k || (!current && eq && visualKey(eq.visual) === k);
        const label = `${TIERS[v.tier]} ${SLOT_INFO[slot].bases[v.style]} (${RARITY[v.rarity].name})`;
        return `<button class="slot r${v.rarity} ${on ? 'sel' : ''}" data-look="${k}" title="${label}"><img src="${iconURL(v)}"/></button>`;
      })
      .join('');
    return `
      <div class="detail">
        <div class="iname" style="color:var(--gold-soft)">${SLOT_INFO[slot].label} Appearances</div>
        <div class="meta">${keys.length} collected · every look you've ever looted is saved here forever. Pick one to wear it over your current gear's stats.</div>
        <div class="actions">
          <button class="btn ghost" data-act="resetLook" ${current ? '' : 'disabled'}>Show equipped look</button>
        </div>
      </div>
      ${eq ? '' : `<div class="muted">Equip something in this slot to apply an appearance.</div>`}
      <div class="wardrobe-grid">${cells || '<div class="muted" style="grid-column:1/-1">Nothing collected yet.</div>'}</div>`;
  }

  private bindSide() {
    const g = this.game;
    const side = this.q('side');
    side.querySelectorAll<HTMLElement>('[data-item]').forEach((el) => {
      el.onclick = () => {
        const id = el.dataset.item!;
        this.selected = { kind: 'bag', id };
        g.markSeen(id);
        this.render();
      };
    });
    side.querySelectorAll<HTMLElement>('[data-look]').forEach((el) => {
      el.onclick = () => {
        if (!g.state.equipment[this.wardrobeSlot]) return this.onToast('Equip an item in this slot first');
        const k = el.dataset.look!;
        const eq = g.state.equipment[this.wardrobeSlot]!;
        g.setTransmog(this.wardrobeSlot, visualKey(eq.visual) === k ? null : k);
        this.render();
      };
    });
    side.querySelectorAll<HTMLElement>('[data-act]').forEach((el) => {
      el.onclick = () => {
        const act = el.dataset.act!;
        const sel = this.selectedItem();
        if (act === 'equip' && sel) {
          g.equip(sel.id);
          this.selected = { kind: 'equipped', id: sel.id };
        } else if (act === 'upgrade' && sel) {
          if (g.upgrade(sel.id)) this.onToast(`${sel.name} upgraded to +${sel.upgrade}`);
        } else if (act === 'salvage' && sel) {
          const gold = g.salvage(sel.id);
          this.onToast(`Salvaged for ${gold}g`);
          this.selected = null;
        } else if (act === 'best') {
          const n = g.equipBest();
          this.onToast(n ? `Equipped ${n} upgrade${n > 1 ? 's' : ''}` : 'Already wearing your best gear');
          this.selected = null;
        } else if (act === 'junk') {
          const r = g.salvageJunk();
          this.onToast(r.count ? `Salvaged ${r.count} items for ${fmt(r.gold)}g` : 'No junk to salvage');
          if (this.selected && !g.findItem(this.selected.id)) this.selected = null;
        } else if (act === 'resetLook') {
          g.setTransmog(this.wardrobeSlot, null);
        }
        this.render();
      };
    });
  }
}
