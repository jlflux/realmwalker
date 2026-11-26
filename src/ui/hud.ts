import * as THREE from 'three';
import type { Game } from '../sim/game.ts';
import type { GameEvent, Item } from '../sim/types.ts';
import { ABILITIES, RARITY, ZONES, isBossStage, stageLabel, xpToLevel } from '../sim/data.ts';
import type { GameView } from '../render/scene.ts';
import { icons } from '../render/icons.ts';
import { SVG } from './svg.ts';
import { esc, fmt } from './itemText.ts';

const $ = <T extends HTMLElement = HTMLElement>(root: ParentNode, sel: string) => root.querySelector(sel) as T;

interface Floater {
  el: HTMLDivElement;
  world: THREE.Vector3;
  age: number;
  life: number;
  drift: number;
  active: boolean;
}

export class Hud {
  private root = document.getElementById('hud')!;
  private overlay = document.getElementById('overlay')!;
  private els: Record<string, HTMLElement> = {};
  private cache: Record<string, string | number> = {};
  private floaters: Floater[] = [];
  private hpBars = new Map<number | 'hero', { el: HTMLDivElement; fill: HTMLElement; trail: HTMLElement }>();
  private feed!: HTMLElement;

  constructor(
    private game: Game,
    private view: GameView,
    private openDressing: () => void,
  ) {
    this.build();
  }

  private build() {
    this.root.innerHTML = `
      <div class="hud-top">
        <div class="hero-card glass" data-k="heroCard">
          <div class="crest">R<span class="lvl" data-k="lvl">1</span></div>
          <div style="flex:1;min-width:0">
            <div class="name" data-k="name"></div>
            <div class="power">⚔ <span data-k="power">0</span> Power</div>
            <div class="bar xp"><i data-k="xp"></i></div>
          </div>
        </div>
        <div class="stage-card glass">
          <div class="zone" data-k="zone"></div>
          <div class="stage"><span data-k="stage"></span><span class="pips" data-k="pips"></span></div>
          <div class="push-row"><span class="status" data-k="status"></span><button class="btn" data-k="push">Push ▶</button></div>
        </div>
        <div class="currency">
          <div class="coin glass">${SVG.gold}<span data-k="gold">0</span></div>
          <div class="coin glass">${SVG.gem}<span data-k="gems">0</span></div>
        </div>
      </div>
      <div class="boss-bar" data-k="bossBar"><div class="bname" data-k="bossName"></div><div class="bar"><i data-k="bossHp"></i></div></div>
      <div class="loot-feed" data-k="feed"></div>
      <div class="hud-bottom">
        <div class="left-col"><button class="btn ghost speed-btn" data-k="speed">x1</button></div>
        <div class="abilities glass" data-k="abilities">
          ${ABILITIES.map((a) => `<div class="ability" data-ab="${a.id}" data-lvl="Lv ${a.unlock}" title="${a.name}: ${a.desc}">${SVG[a.id]}<div class="cd"></div><div class="cdn"></div></div>`).join('')}
        </div>
        <div class="side-btns">
          <button class="big-btn" data-k="heroBtn" title="Hero & Gear">${SVG.helm}<span class="lbl">HERO</span><span class="badge hide" data-k="badge">0</span></button>
        </div>
      </div>`;
    this.root.querySelectorAll<HTMLElement>('[data-k]').forEach((el) => (this.els[el.dataset.k!] = el));
    this.feed = this.els.feed;
    this.els.heroBtn.onclick = () => this.openDressing();
    this.els.heroCard.onclick = () => this.openDressing();
    this.els.push.onclick = () => this.game.push();
    this.els.speed.onclick = () => this.game.toggleSpeed();

    for (let i = 0; i < 60; i++) {
      const el = document.createElement('div');
      el.className = 'ftext';
      el.style.display = 'none';
      this.overlay.appendChild(el);
      this.floaters.push({ el, world: new THREE.Vector3(), age: 0, life: 1, drift: 0, active: false });
    }
    this.ensureBar('hero');
  }

  private set(key: string, value: string | number, prop: 'text' | 'html' = 'text') {
    if (this.cache[key] === value) return;
    this.cache[key] = value;
    const el = this.els[key];
    if (prop === 'text') el.textContent = String(value);
    else el.innerHTML = String(value);
  }

  private ensureBar(id: number | 'hero') {
    let b = this.hpBars.get(id);
    if (b) return b;
    const el = document.createElement('div');
    el.className = 'hpbar' + (id === 'hero' ? ' hero' : '');
    el.innerHTML = '<b></b><i></i>';
    this.overlay.appendChild(el);
    b = { el, fill: el.querySelector('i')!, trail: el.querySelector('b')! };
    this.hpBars.set(id, b);
    return b;
  }

  // ---------------------------------------------------------------- events
  handle(events: GameEvent[]) {
    for (const e of events) {
      switch (e.t) {
        case 'loot':
          this.lootToast(e.item);
          break;
        case 'autoSalvage':
          this.lootToast(e.item, `Bag full — salvaged for ${e.gold}g`);
          break;
        case 'levelUp': {
          const ab = ABILITIES.find((a) => a.unlock === e.level);
          this.banner('Level Up', ab ? `Level ${e.level} · New ability: ${ab.name}` : `Level ${e.level}`);
          break;
        }
        case 'ability': {
          const el = this.root.querySelector(`[data-ab="${e.id}"]`);
          el?.classList.remove('flash');
          void (el as HTMLElement | null)?.offsetWidth;
          el?.classList.add('flash');
          break;
        }
        case 'waveStart':
          if (e.boss) this.banner('Boss', this.game.zone.bossName, true);
          break;
        case 'stageClear':
          if (e.firstClear && isBossStage(e.stage)) this.banner('Victory', `${ZONES[(Math.floor((e.stage - 1) / 10)) % 3].name} conquered · +${e.gems} gems`);
          break;
        case 'zoneChange': {
          const fade = document.getElementById('fade')!;
          fade.classList.add('on');
          setTimeout(() => {
            fade.classList.remove('on');
            const z = ZONES[e.zone];
            this.banner(z.name, z.subtitle);
          }, 600);
          break;
        }
        case 'heroDeath':
          this.banner('Defeated', 'Falling back to grow stronger', true);
          break;
        case 'autoRetry':
          this.toast('Power increased — pushing forward again!');
          break;
      }
    }
  }

  banner(t1: string, t2: string, red = false) {
    const b = document.createElement('div');
    b.className = 'banner' + (red ? ' red' : '');
    b.innerHTML = `<div class="t1">${esc(t1)}</div><div class="t2">${esc(t2)}</div>`;
    this.root.appendChild(b);
    setTimeout(() => b.remove(), 2700);
  }

  toast(text: string) {
    const t = document.createElement('div');
    t.className = 'toast-center glass';
    t.textContent = text;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 2600);
  }

  private lootToast(item: Item, sub?: string) {
    const delta = sub ? 0 : this.game.powerDelta(item);
    const el = document.createElement('div');
    el.className = `loot-toast glass`;
    el.innerHTML = `<img class="r${item.rarity}" style="border:2px solid" src="${icons.get(item.visual)}"/>
      <div><div class="c${item.rarity}" style="font-weight:700">${esc(item.name)}</div>
      <div class="sub">${sub ?? `${RARITY[item.rarity].name} · iLvl ${item.ilvl}`} ${delta > 0 ? `<span class="up">▲ +${fmt(delta)}</span>` : ''}</div></div>`;
    this.feed.prepend(el);
    while (this.feed.children.length > 5) this.feed.lastElementChild!.remove();
    setTimeout(() => el.classList.add('out'), 4200);
    setTimeout(() => el.remove(), 4900);
  }

  // ---------------------------------------------------------------- frame
  update(dt: number) {
    const g = this.game;
    const st = g.state;
    const s = g.stats;
    this.set('name', st.heroName);
    this.set('lvl', st.level);
    this.set('power', fmt(s.power));
    const xpPct = Math.min(1, st.xp / xpToLevel(st.level));
    this.els.xp.style.transform = `scaleX(${xpPct})`;
    this.set('zone', g.zone.name);
    this.set('stage', `Stage ${stageLabel(st.stage)}`);
    const boss = isBossStage(st.stage);
    const pips = Array.from({ length: g.waves }, (_, i) => {
      const cls = i < g.wave ? 'done' : i === g.wave ? 'cur' : '';
      return `<i class="${cls} ${boss && i === g.waves - 1 ? 'boss' : ''}"></i>`;
    }).join('');
    this.set('pips', pips, 'html');
    const pushing = st.autoPush;
    this.set('status', pushing ? '▶ Pushing' : st.stage <= st.bestStage ? 'Farming' : 'Ready');
    this.els.status.className = 'status' + (pushing ? ' pushing' : '');
    this.els.push.style.display = pushing ? 'none' : '';
    this.set('gold', fmt(st.gold));
    this.set('gems', fmt(st.gems));
    this.set('speed', `x${st.speed}`);
    const newCount = st.inventory.filter((i) => i.isNew).length;
    this.set('badge', newCount);
    this.els.badge.classList.toggle('hide', newCount === 0);

    // abilities
    for (const a of ABILITIES) {
      const el = this.root.querySelector<HTMLElement>(`[data-ab="${a.id}"]`)!;
      const unlocked = g.abilityUnlocked(a.id);
      el.classList.toggle('locked', !unlocked);
      const cd = g.cooldowns[a.id];
      const p = unlocked && cd > 0 ? (cd / a.cooldown) * 100 : 0;
      (el.querySelector('.cd') as HTMLElement).style.setProperty('--p', `${p}%`);
      (el.querySelector('.cdn') as HTMLElement).textContent = unlocked && cd > 0.05 ? String(Math.ceil(cd)) : '';
    }

    // boss bar
    const bossE = g.enemies.find((e) => e.boss && e.alive);
    this.els.bossBar.classList.toggle('on', !!bossE);
    if (bossE) {
      this.set('bossName', bossE.name);
      this.els.bossHp.style.transform = `scaleX(${Math.max(0, bossE.hp / bossE.maxHp)})`;
    }

    this.updateOverlay(dt);
  }

  private updateOverlay(dt: number) {
    const g = this.game;
    const v = this.view;
    // hp bars
    const hero = this.ensureBar('hero');
    const hp = v.project(v.heroPos().add(new THREE.Vector3(0, 2.0, 0)));
    hero.el.style.transform = `translate(${hp.x}px, ${hp.y}px)`;
    const hk = Math.max(0, g.heroHp / g.stats.maxHp);
    hero.fill.style.transform = `scaleX(${hk})`;
    hero.trail.style.transform = `scaleX(${hk})`;
    hero.el.style.opacity = g.phase === 'dead' ? '0' : '1';

    const alive = new Set<number>();
    for (const e of g.enemies) {
      if (!e.alive) continue;
      const view = v.enemies.get(e.id);
      if (!view) continue;
      alive.add(e.id);
      const b = this.ensureBar(e.id);
      if (e.boss) b.el.classList.add('boss');
      const p = v.project(view.model.object.position.clone().add(new THREE.Vector3(0, v.enemyHeight(e.id) + 0.15, 0)));
      b.el.style.transform = `translate(${p.x}px, ${p.y}px)`;
      const k = Math.max(0, e.hp / e.maxHp);
      b.fill.style.transform = `scaleX(${k})`;
      b.trail.style.transform = `scaleX(${k})`;
    }
    for (const [id, b] of this.hpBars) {
      if (id === 'hero' || alive.has(id)) continue;
      b.el.remove();
      this.hpBars.delete(id);
    }

    // floating text
    for (const f of v.floatQueue.splice(0)) {
      const slot = this.floaters.find((x) => !x.active) ?? this.floaters[0];
      slot.active = true;
      slot.age = 0;
      slot.life = f.kind === 'crit' ? 1.1 : 0.9;
      slot.world.copy(f.world);
      slot.drift = (Math.random() - 0.5) * 40;
      slot.world.x += (Math.random() - 0.5) * 0.35;
      slot.world.y += (Math.random() - 0.5) * 0.2;
      slot.el.className = `ftext ${f.kind}`;
      slot.el.textContent = f.text;
      slot.el.style.display = '';
    }
    for (const f of this.floaters) {
      if (!f.active) continue;
      f.age += dt;
      const k = f.age / f.life;
      if (k >= 1) {
        f.active = false;
        f.el.style.display = 'none';
        continue;
      }
      const p = v.project(f.world);
      const pop = k < 0.12 ? 0.6 + (k / 0.12) * 0.7 : 1.3 - Math.min(0.3, (k - 0.12) * 1.5);
      f.el.style.transform = `translate(calc(-50% + ${p.x + f.drift * k}px), calc(-50% + ${p.y - k * 55}px)) scale(${pop})`;
      f.el.style.opacity = String(k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1);
    }
  }
}
