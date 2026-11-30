import type { Game, TEvent } from '../sim/game.ts';
import type { AbilityId, Item } from '../sim/types.ts';
import { ABILITIES, RARITY, ZONES, isBossStage, stageLabel, xpToLevel } from '../sim/data.ts';
import { QUESTS } from '../sim/story.ts';
import { iconURL } from '../pixel/icons.ts';
import { SVG } from './svg.ts';
import { esc, fmt } from './itemText.ts';

export type Mode = 'patrol' | 'map' | 'battle';

export interface HudActions {
  setMode(m: Mode): void;
  openHero(): void;
  toggleZoom(): void;
  flee(): void;
}

export class Hud {
  private root = document.getElementById('hud')!;
  private els: Record<string, HTMLElement> = {};
  private cache: Record<string, string | number> = {};
  mode: Mode = 'patrol';

  constructor(
    private game: Game,
    private act: HudActions,
  ) {
    this.build();
  }

  private build() {
    this.root.innerHTML = `
      <div class="hud-top">
        <button class="hero-card glass" data-k="heroCard" aria-label="Hero and gear">
          <div class="crest"><span class="lvl" data-k="lvl">1</span></div>
          <div class="hc-body">
            <div class="name" data-k="name"></div>
            <div class="power">⚔ <span data-k="power">0</span></div>
            <div class="bar xp"><i data-k="xp"></i></div>
          </div>
        </button>
        <div class="center-col">
          <div class="quest glass" data-k="quest">
            <div class="q-title" data-k="qTitle"></div>
            <div class="q-goal" data-k="qGoal"></div>
          </div>
          <div class="stage-card glass" data-k="stageCard">
            <div class="zone" data-k="zone"></div>
            <div class="stage"><span data-k="stage"></span><span class="pips" data-k="pips"></span></div>
            <div class="push-row"><span class="status" data-k="status"></span><button class="btn small" data-k="push">Push ▶</button></div>
          </div>
          <div class="enc-card glass" data-k="encCard">
            <div class="zone" data-k="encName"></div>
            <div class="stage"><span data-k="encWave"></span><span class="pips" data-k="encPips"></span></div>
          </div>
          <div class="boss-bar" data-k="bossBar"><div class="bname" data-k="bossName"></div><div class="bar"><i data-k="bossHp"></i></div></div>
        </div>
        <div class="currency">
          <div class="coin glass">${SVG.gold}<span data-k="gold">0</span></div>
          <div class="coin glass">${SVG.gem}<span data-k="gems">0</span></div>
        </div>
      </div>
      <button class="patrol-chip glass" data-k="chip">
        <span class="pc-label">⚔ Patrol <b data-k="chipStage"></b></span>
        <span class="bar mini"><i data-k="chipHp"></i></span>
      </button>
      <div class="loot-feed" data-k="feed"></div>
      <div class="hud-bottom">
        <div class="left-col">
          <button class="btn ghost round" data-k="speed" title="Battle speed">x1</button>
          <button class="btn ghost" data-k="auto" title="Cast abilities automatically">Auto: Off</button>
        </div>
        <div class="abilities glass" data-k="abilities">
          ${ABILITIES.map((a) => `<button class="ability" data-ab="${a.id}" data-lvl="Lv ${a.unlock}" title="${a.name}: ${a.desc}">${SVG[a.id]}<i class="cd"></i><span class="cdn"></span><em>${a.name}</em></button>`).join('')}
        </div>
        <div class="right-col">
          <button class="btn ghost round" data-k="zoom" title="Zoom in / out">⊕</button>
          <button class="btn ghost" data-k="flee">Flee</button>
        </div>
      </div>
      <nav class="nav glass" data-k="nav">
        <button data-mode="patrol"><svg viewBox="0 0 24 24"><path d="M4 20l9-9M14 4l6 0 0 6-7 7-6-6z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/></svg>Patrol</button>
        <button data-mode="map"><svg viewBox="0 0 24 24"><path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z M9 3v15 M15 6v15" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>Explore</button>
        <button data-k="heroBtn"><svg viewBox="0 0 24 24"><path d="M12 3c-5 0-7 4-7 8v6l3 2v-6h8v6l3-2v-6c0-4-2-8-7-8z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>Hero<span class="badge hide" data-k="badge">0</span></button>
      </nav>`;
    this.root.querySelectorAll<HTMLElement>('[data-k]').forEach((el) => (this.els[el.dataset.k!] = el));
    this.els.heroCard.onclick = () => this.act.openHero();
    this.els.heroBtn.onclick = () => this.act.openHero();
    this.els.push.onclick = () => this.game.push();
    this.els.speed.onclick = () => this.game.toggleSpeed();
    this.els.zoom.onclick = () => this.act.toggleZoom();
    this.els.chip.onclick = () => this.act.setMode('patrol');
    this.els.flee.onclick = () => this.act.flee();
    this.els.auto.onclick = () => (this.game.state.autoAbilities = !this.game.state.autoAbilities);
    this.root.querySelectorAll<HTMLElement>('[data-mode]').forEach((b) => (b.onclick = () => this.act.setMode(b.dataset.mode as Mode)));
    this.root.querySelectorAll<HTMLElement>('[data-ab]').forEach((b) => {
      b.onclick = () => {
        if (this.mode === 'battle') this.game.castAbility(b.dataset.ab as AbilityId);
      };
    });
  }

  setMode(m: Mode) {
    this.mode = m;
    this.root.dataset.mode = m;
    this.root.querySelectorAll<HTMLElement>('[data-mode]').forEach((b) => b.classList.toggle('on', b.dataset.mode === m));
  }

  private set(key: string, value: string | number, html = false) {
    if (this.cache[key] === value) return;
    this.cache[key] = value;
    if (html) this.els[key].innerHTML = String(value);
    else this.els[key].textContent = String(value);
  }

  // ---------------------------------------------------------------- events
  handle(events: TEvent[]) {
    for (const e of events) {
      switch (e.t) {
        case 'loot':
          if (e.src === 'patrol' && this.mode === 'battle') break;
          this.lootToast(e.item, e.src === 'patrol' && this.mode !== 'patrol' ? 'from patrol' : undefined);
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
          if ((e.src === 'patrol') !== (this.mode === 'patrol')) break;
          const el = this.root.querySelector(`[data-ab="${e.id}"]`);
          el?.classList.remove('flash');
          void (el as HTMLElement | null)?.offsetWidth;
          el?.classList.add('flash');
          break;
        }
        case 'waveStart':
          if (e.boss && ((e.src === 'patrol' && this.mode === 'patrol') || e.src === 'encounter'))
            this.banner('Boss', (e.src === 'encounter' ? this.game.encounterPack?.bossName : this.game.zone.bossName) ?? '', true);
          break;
        case 'stageClear':
          if (e.firstClear && isBossStage(e.stage)) this.banner('Victory', `${ZONES[Math.floor((e.stage - 1) / 10) % 3].name} conquered · +${e.gems} gems`);
          break;
        case 'zoneChange':
          if (this.mode === 'patrol') this.banner(ZONES[e.zone].name, ZONES[e.zone].subtitle);
          break;
        case 'heroDeath':
          if (e.src === 'patrol' && this.mode === 'patrol') this.banner('Defeated', 'Falling back to grow stronger', true);
          break;
        case 'autoRetry':
          this.toast('Power increased — patrol is pushing forward again');
          break;
        case 'patrolCapped':
          this.toast('Patrol has reached the edge of the known realm. Finish the chapter to push further.');
          break;
        case 'quest':
          if (e.id !== 'wake') {
            const q = QUESTS[e.id];
            this.els.quest.classList.remove('pulse');
            void this.els.quest.offsetWidth;
            this.els.quest.classList.add('pulse');
            if (q && e.id !== 'done') this.toast(`Quest updated: ${q.title}`);
          }
          break;
        case 'chapter':
          this.banner('Chapter 1 Complete', 'The Waystone burns again · +25 gems');
          break;
        case 'toast':
          this.toast(e.text);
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
    setTimeout(() => t.remove(), 2800);
  }

  private lootToast(item: Item, sub?: string) {
    const delta = this.game.powerDelta(item);
    const el = document.createElement('div');
    el.className = 'loot-toast glass';
    el.innerHTML = `<img class="r${item.rarity}" src="${iconURL(item.visual)}"/>
      <div><div class="c${item.rarity}" style="font-weight:800">${esc(item.name)}</div>
      <div class="sub">${sub ?? `${RARITY[item.rarity].name} · iLvl ${item.ilvl}`} ${delta > 0 ? `<span class="up">▲ +${fmt(delta)}</span>` : ''}</div></div>`;
    this.els.feed.prepend(el);
    while (this.els.feed.children.length > 4) this.els.feed.lastElementChild!.remove();
    setTimeout(() => el.classList.add('out'), 4000);
    setTimeout(() => el.remove(), 4700);
  }

  // ---------------------------------------------------------------- frame
  update() {
    const g = this.game;
    const st = g.state;
    const s = g.stats;
    this.set('name', st.heroName);
    this.set('lvl', st.level);
    this.set('power', fmt(s.power));
    this.els.xp.style.transform = `scaleX(${Math.min(1, st.xp / xpToLevel(st.level))})`;
    this.set('gold', fmt(st.gold));
    this.set('gems', fmt(st.gems));
    const q = QUESTS[st.quest];
    this.set('qTitle', q?.title ?? '');
    this.set('qGoal', q ? q.goal(g) : '');

    const p = g.patrol;
    this.set('zone', g.zone.name);
    this.set('stage', `Stage ${stageLabel(st.stage)}`);
    const boss = isBossStage(st.stage);
    const pips = (n: number, cur: number, bossLast: boolean) =>
      Array.from({ length: n }, (_, i) => `<i class="${i < cur ? 'done' : i === cur ? 'cur' : ''} ${bossLast && i === n - 1 ? 'boss' : ''}"></i>`).join('');
    this.set('pips', pips(3, p.wave, boss), true);
    const capped = st.stage >= g.patrolCap && st.bestStage >= g.patrolCap;
    this.set('status', capped ? 'Chapter edge' : st.autoPush ? '▶ Pushing' : 'Farming');
    this.els.status.className = 'status' + (st.autoPush && !capped ? ' pushing' : '');
    this.els.push.style.display = st.autoPush || capped ? 'none' : '';
    this.set('speed', `x${st.speed}`);
    this.set('chipStage', `${stageLabel(st.stage)} · ${p.phase === 'dead' ? 'down' : p.phase === 'fight' ? `wave ${p.wave + 1}/3` : 'marching'}`);
    this.els.chipHp.style.transform = `scaleX(${Math.max(0, p.heroHp / s.maxHp)})`;

    const enc = g.encounter;
    if (enc && g.encounterPack) {
      const lead = g.encounterPack.bossName ?? g.encounterPack.id.split('_')[0];
      this.set('encName', lead === 'meadow' ? 'East Meadow' : lead === 'forest' ? 'The Thornwood' : lead);
      this.set('encWave', `Wave ${Math.min(enc.wave + 1, enc.waves.length)}/${enc.waves.length}`);
      this.set('encPips', pips(enc.waves.length, enc.wave, enc.waves[enc.waves.length - 1].some((w) => w.boss)), true);
    }
    this.set('auto', `Auto: ${st.autoAbilities ? 'On' : 'Off'}`);
    this.els.auto.classList.toggle('on', st.autoAbilities);

    const b = this.mode === 'battle' ? enc : this.mode === 'patrol' ? p : null;
    const bossE = b?.enemies.find((e) => e.boss && e.alive);
    this.els.bossBar.classList.toggle('on', !!bossE);
    if (bossE) {
      this.set('bossName', bossE.name);
      this.els.bossHp.style.transform = `scaleX(${Math.max(0, bossE.hp / bossE.maxHp)})`;
    }

    const ab = this.mode === 'battle' ? enc : p;
    for (const a of ABILITIES) {
      const el = this.root.querySelector<HTMLElement>(`[data-ab="${a.id}"]`)!;
      const unlocked = g.abilityUnlocked(a.id);
      el.classList.toggle('locked', !unlocked);
      const cd = ab?.cooldowns[a.id] ?? 0;
      el.classList.toggle('ready', this.mode === 'battle' && !!ab?.canCast(a.id));
      (el.querySelector('.cd') as HTMLElement).style.setProperty('--p', `${unlocked && cd > 0 ? (cd / a.cooldown) * 100 : 0}%`);
      (el.querySelector('.cdn') as HTMLElement).textContent = unlocked && cd > 0.05 ? String(Math.ceil(cd)) : '';
    }

    const newCount = st.inventory.filter((i) => i.isNew).length;
    this.set('badge', newCount);
    this.els.badge.classList.toggle('hide', newCount === 0);
  }
}
