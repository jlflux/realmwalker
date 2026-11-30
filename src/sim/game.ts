import {
  ABILITIES,
  BAG_SIZE,
  LEVEL_CAP,
  STAGES_PER_ZONE,
  ZONES,
  ilvlForStage,
  isBossStage,
  killGold,
  killXp,
  xpToLevel,
  zoneIndexForStage,
} from './data.ts';
import { Battle, type BattleHost, type BattleKind, type WaveEnemy } from './battle.ts';
import { bestInSlot, computeStats, powerDelta } from './hero.ts';
import { MAX_UPGRADE, generateItem, parseVisualKey, rollRarity, salvageValue, upgradeCost, visualKey } from './items.ts';
import { Rng } from './rng.ts';
import { PACKS, type PackDef } from './world.ts';
import type { AbilityId, EnemyState, GameEvent, HeroStats, Item, OfflineReport, Rarity, SaveState, Slot, Visual } from './types.ts';
import { SLOTS } from './types.ts';

const STEP = 0.05;
const MAX_OFFLINE = 8 * 3600;

export type Src = BattleKind | 'game';
export type TEvent = GameEvent & { src: Src };

export class Game implements BattleHost {
  state: SaveState;
  rng: Rng;
  stats!: HeroStats;
  patrol!: Battle;
  encounter: Battle | null = null;
  encounterPack: PackDef | null = null;
  /** set by story choices ("Draw your weapon") — main.ts starts the transition */
  pendingEncounter: string | null = null;
  simTime = 0;

  private enemyId = 1;
  private killTimes: number[] = [];
  private acc = 0;
  private events: TEvent[] = [];
  private cappedWarned = false;

  constructor(save?: SaveState, seed?: number) {
    this.rng = new Rng(seed);
    this.state = save ?? Game.newSave(this.rng);
    this.refresh();
    this.newPatrolBattle(1.2);
  }

  static newSave(rng: Rng): SaveState {
    const s: SaveState = {
      version: 2,
      heroName: 'Realmwalker',
      level: 1,
      xp: 0,
      gold: 0,
      gems: 0,
      stage: 1,
      bestStage: 0,
      autoPush: true,
      failedPower: 0,
      equipment: {},
      inventory: [],
      wardrobe: [],
      transmog: {},
      speed: 1,
      lastSeen: Date.now(),
      killRate: 8,
      totalKills: 0,
      nextItemId: 1,
      chapter: 1,
      quest: 'wake',
      flags: {},
      pos: { x: 13.5, y: 24 },
      packs: {},
      autoAbilities: false,
    };
    const sword = generateItem(rng, s.nextItemId++, 3, 0, 'mainhand');
    sword.name = 'Worn Training Sword';
    Object.assign(sword.visual, { style: 0, tier: 0 });
    sword.isNew = false;
    const tunic = generateItem(rng, s.nextItemId++, 3, 0, 'chest');
    tunic.name = 'Tattered Tunic';
    Object.assign(tunic.visual, { style: 0, tier: 0, hue: 2 });
    tunic.isNew = false;
    s.equipment.mainhand = sword;
    s.equipment.chest = tunic;
    s.wardrobe.push(visualKey(sword.visual), visualKey(tunic.visual));
    return s;
  }

  /** Bring older saves up to date. */
  static migrate(s: SaveState): SaveState {
    const v = s as unknown as Record<string, unknown>;
    if (v.version === 1) {
      Object.assign(s, { version: 2, chapter: 1, quest: 'wake', flags: {}, pos: { x: 13.5, y: 24 }, packs: {}, autoAbilities: false });
      s.stage = Math.min(s.stage, 10);
      s.bestStage = Math.min(s.bestStage, 9);
    }
    s.transmog ??= {};
    s.wardrobe ??= [];
    s.flags ??= {};
    s.packs ??= {};
    return s;
  }

  // ---------------------------------------------------------------- BattleHost
  nextEnemyId() {
    return this.enemyId++;
  }
  emit(e: GameEvent, src: Src = 'game') {
    this.events.push({ ...e, src } as TEvent);
  }
  abilityUnlocked(id: AbilityId) {
    return this.state.level >= ABILITIES.find((a) => a.id === id)!.unlock;
  }

  onKill(e: EnemyState, b: Battle) {
    const st = this.state;
    st.totalKills++;
    const enc = b.kind === 'encounter';
    if (!enc) this.killTimes.push(this.simTime);
    const mult = (e.boss ? 8 : 1) * (enc ? 1.6 : 1);
    const gold = Math.round(killGold(b.level) * mult * this.rng.range(0.85, 1.2));
    st.gold += gold;
    b.summary.gold += gold;
    this.emit({ t: 'gold', amount: gold, from: e.id }, b.kind);
    const xp = Math.round(killXp(b.level) * mult);
    b.summary.xp += xp;
    this.gainXp(xp, b.kind);

    const drops: Rarity[] = [];
    if (e.boss) {
      drops.push(Math.max(2, rollRarity(this.rng, 1.5)) as Rarity);
      if (this.rng.chance(0.5)) drops.push(rollRarity(this.rng, 0.8));
    } else if (st.totalKills <= 4 || this.rng.chance(enc ? 0.3 : 0.13)) {
      drops.push(st.totalKills <= 4 ? (Math.min(1, rollRarity(this.rng)) as Rarity) : rollRarity(this.rng, enc ? 0.3 : 0));
    }
    for (const r of drops) {
      const ilvl = Math.max(1, ilvlForStage(b.level) + this.rng.int(-2, 1) + (e.boss ? 3 : 0));
      const empty = (['head', 'shoulders', 'hands', 'legs', 'feet', 'back', 'offhand'] as Slot[]).filter((sl) => !st.equipment[sl]);
      const slot = empty.length && this.rng.chance(0.7) ? this.rng.pick(empty) : undefined;
      const item = generateItem(this.rng, st.nextItemId++, ilvl, r, slot);
      if (this.addItem(item, e.id, b.kind)) b.summary.items.push(item);
    }
  }

  // ---------------------------------------------------------------- helpers
  get zoneIndex() {
    return zoneIndexForStage(this.state.stage);
  }
  get zone() {
    return ZONES[this.zoneIndex];
  }
  get patrolCap() {
    return this.state.chapter * STAGES_PER_ZONE;
  }

  refresh() {
    const prevMax = this.stats?.maxHp ?? 0;
    this.stats = computeStats(this.state.level, this.state.equipment);
    this.patrol?.rescale(prevMax);
    this.encounter?.rescale(prevMax);
  }

  drain(): TEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }

  private addItem(item: Item, from: number, src: Src): boolean {
    const st = this.state;
    const key = visualKey(item.visual);
    if (!st.wardrobe.includes(key)) st.wardrobe.push(key);
    if (st.inventory.length >= BAG_SIZE) {
      const g = salvageValue(item);
      st.gold += g;
      this.emit({ t: 'autoSalvage', item, gold: g }, src);
      return false;
    }
    st.inventory.push(item);
    this.emit({ t: 'loot', item, from }, src);
    return true;
  }

  private gainXp(amount: number, src: Src = 'game') {
    const st = this.state;
    if (st.level >= LEVEL_CAP) return;
    st.xp += amount;
    while (st.level < LEVEL_CAP && st.xp >= xpToLevel(st.level)) {
      st.xp -= xpToLevel(st.level);
      st.level++;
      this.refresh();
      this.patrol.heroHp = this.stats.maxHp;
      if (this.encounter) this.encounter.heroHp = this.stats.maxHp;
      this.emit({ t: 'levelUp', level: st.level }, src);
    }
  }

  // ---------------------------------------------------------------- loop
  update(realDt: number, paused = false) {
    if (paused) return;
    this.acc += Math.min(realDt, 0.25) * this.state.speed;
    while (this.acc >= STEP) {
      this.acc -= STEP;
      this.step(STEP);
    }
  }

  step(h: number) {
    this.simTime += h;
    // patrol never stops — it is the idle game running in the background
    const p = this.patrol;
    if (!this.state.autoPush && this.state.failedPower > 0 && p.phase === 'travel' && this.stats.power >= this.state.failedPower * 1.06) {
      this.state.autoPush = true;
      this.state.failedPower = 0;
      this.emit({ t: 'autoRetry' }, 'patrol');
    }
    p.autoCast();
    p.step(h);
    if (p.phase === 'done') this.patrolDone();

    const enc = this.encounter;
    if (enc) {
      if (this.state.autoAbilities) enc.autoCast();
      enc.step(h);
      if (enc.phase === 'done' && this.encounterPack) this.finishEncounter();
    }
  }

  // ---------------------------------------------------------------- patrol (always-on side-scroller)
  private patrolWaves(stage: number): WaveEnemy[][] {
    const zone = ZONES[zoneIndexForStage(stage)];
    const waves: WaveEnemy[][] = [];
    for (let w = 0; w < 3; w++) {
      if (isBossStage(stage) && w === 2) {
        const adds = stage > 10 ? 2 : 1;
        waves.push([{ kind: zone.boss, boss: true, name: zone.bossName }, ...Array.from({ length: adds }, () => ({ kind: this.rng.pick(zone.enemies) }))]);
      } else {
        const max = stage <= 2 ? 2 : 3;
        const n = this.rng.int(Math.min(2, max), max);
        waves.push(Array.from({ length: n }, () => ({ kind: this.rng.pick(zone.enemies) })));
      }
    }
    return waves;
  }

  private newPatrolBattle(delay = 2) {
    const prev = this.patrol;
    this.patrol = new Battle(this, 'patrol', this.state.stage, this.patrolWaves(this.state.stage), this.zone.bossName);
    this.patrol.phaseTimer = delay;
    if (prev) this.patrol.cooldowns = prev.cooldowns;
  }

  private patrolDone() {
    const st = this.state;
    const p = this.patrol;
    if (p.won) {
      const firstClear = st.stage > st.bestStage;
      let gems = 0;
      if (firstClear) {
        st.bestStage = st.stage;
        gems = isBossStage(st.stage) ? 15 : 2;
        st.gems += gems;
      }
      this.emit({ t: 'stageClear', stage: st.stage, firstClear, gems }, 'patrol');
      this.updateKillRate();
      if (st.autoPush) {
        if (st.stage < this.patrolCap) this.setStage(st.stage + 1);
        else if (!this.cappedWarned) {
          this.cappedWarned = true;
          this.emit({ t: 'patrolCapped' }, 'patrol');
        }
      }
      const hp = p.heroHp;
      this.newPatrolBattle(2);
      this.patrol.heroHp = hp;
      this.emit({ t: 'travel' }, 'patrol');
    } else {
      st.failedPower = this.stats.power;
      st.autoPush = false;
      if (st.stage > 1) this.setStage(Math.min(st.stage - 1, st.bestStage || 1));
      this.newPatrolBattle(1.5);
      this.emit({ t: 'heroRevive' }, 'patrol');
      this.emit({ t: 'travel' }, 'patrol');
    }
  }

  private setStage(stage: number) {
    const prevZone = this.zoneIndex;
    this.state.stage = Math.max(1, Math.min(stage, this.patrolCap));
    if (this.zoneIndex !== prevZone) this.emit({ t: 'zoneChange', zone: this.zoneIndex }, 'patrol');
  }

  push() {
    this.state.autoPush = true;
    this.state.failedPower = 0;
    if (this.state.stage <= this.state.bestStage && this.state.stage < this.patrolCap && this.patrol.phase === 'travel') {
      this.setStage(Math.min(this.patrolCap, this.state.bestStage + 1));
      this.newPatrolBattle(1);
    }
  }

  private updateKillRate() {
    const window = 180;
    this.killTimes = this.killTimes.filter((t) => t > this.simTime - window);
    const span = Math.min(window, this.simTime);
    if (span > 45) {
      const rate = (this.killTimes.length / span) * 60;
      this.state.killRate = this.state.killRate * 0.6 + rate * 0.4;
    }
  }

  // ---------------------------------------------------------------- encounters (from the map)
  packAvailable(id: string) {
    const p = PACKS.find((x) => x.id === id);
    if (!p) return false;
    if (id === 'thornfang') return !this.flag('thornfangDone');
    const t = this.state.packs[id];
    return t === undefined || Date.now() - t > p.respawn * 1000;
  }

  /** Seconds until a beaten pack respawns. */
  packRespawnIn(id: string) {
    const p = PACKS.find((x) => x.id === id)!;
    const t = this.state.packs[id];
    if (t === undefined) return 0;
    return Math.max(0, p.respawn - (Date.now() - t) / 1000);
  }

  requestEncounter(id: string) {
    this.pendingEncounter = id;
  }

  startEncounter(id: string): Battle | null {
    const pack = PACKS.find((p) => p.id === id);
    if (!pack || this.encounter) return null;
    this.pendingEncounter = null;
    this.encounterPack = pack;
    this.encounter = new Battle(this, 'encounter', pack.level, pack.waves, pack.bossName);
    this.encounter.cooldowns = { cleave: 0, secondWind: 0, whirlwind: 0 };
    return this.encounter;
  }

  private finishEncounter() {
    const b = this.encounter!;
    const pack = this.encounterPack!;
    const firstClear = b.won && !this.flag(`beat_${pack.id}`);
    if (b.won) {
      this.state.packs[pack.id] = Date.now();
      if (firstClear) {
        this.setFlag(`beat_${pack.id}`);
        this.state.gems += 3;
        const item = generateItem(this.rng, this.state.nextItemId++, ilvlForStage(pack.level) + 2, Math.max(1, rollRarity(this.rng, 1)) as Rarity);
        if (this.addItem(item, -1, 'encounter')) b.summary.items.push(item);
      }
      if (pack.id === 'thornfang') {
        const mantle = generateItem(this.rng, this.state.nextItemId++, 32, 4, 'back');
        mantle.name = 'Thornfang Mantle';
        mantle.visual.style = 2;
        mantle.visual.hue = 4;
        if (this.addItem(mantle, -1, 'encounter')) b.summary.items.push(mantle);
        this.setFlag('thornfangDone');
        this.setQuest('waystone');
      }
      this.storyProgress();
    }
    this.emit({ t: 'encounterEnd', win: b.won, pack: pack.id, xp: b.summary.xp, gold: b.summary.gold, items: b.summary.items, firstClear }, 'game');
    this.encounter = null;
    this.encounterPack = null;
  }

  /** Abandon a fight (no rewards beyond what was already earned). */
  fleeEncounter() {
    if (!this.encounter) return;
    this.encounter.phase = 'done';
    this.encounter.won = false;
    this.finishEncounter();
  }

  castAbility(id: AbilityId) {
    return this.encounter?.cast(id) ?? false;
  }

  // ---------------------------------------------------------------- story state
  flag(k: string) {
    return !!this.state.flags[k];
  }
  setFlag(k: string) {
    this.state.flags[k] = true;
  }
  setQuest(id: string) {
    this.state.quest = id;
    this.emit({ t: 'quest', id });
  }
  giveGold(n: number) {
    this.state.gold += n;
  }
  toast(text: string) {
    this.emit({ t: 'toast', text });
  }
  rewardChest(name: string) {
    const item = generateItem(this.rng, this.state.nextItemId++, 30, 3);
    this.addItem(item, -1, 'game');
    this.state.gold += 200;
    this.toast(`${name}: found ${item.name} and 200 gold`);
  }
  completeChapter() {
    this.state.chapter = Math.max(this.state.chapter, 2);
    this.cappedWarned = false;
    this.state.gems += 25;
    this.setQuest('done');
    this.emit({ t: 'chapter', n: 1 });
    if (this.state.autoPush) this.push();
  }
  /** Quest checks that depend on combat results. */
  storyProgress() {
    const q = this.state.quest;
    if (q === 'meadow' && this.flag('beat_meadow_a') && this.flag('beat_meadow_b')) {
      this.setFlag('runtAppears');
      this.setQuest('runt');
    }
  }

  // ---------------------------------------------------------------- items & gear
  findItem(id: string): { item: Item; where: 'bag' | 'equipped' } | undefined {
    const bag = this.state.inventory.find((i) => i.id === id);
    if (bag) return { item: bag, where: 'bag' };
    for (const it of Object.values(this.state.equipment)) if (it && it.id === id) return { item: it, where: 'equipped' };
    return undefined;
  }

  equip(id: string) {
    const st = this.state;
    const idx = st.inventory.findIndex((i) => i.id === id);
    if (idx < 0) return;
    const item = st.inventory[idx];
    item.isNew = false;
    const old = st.equipment[item.slot];
    st.inventory.splice(idx, 1);
    if (old) st.inventory.splice(idx, 0, old);
    st.equipment[item.slot] = item;
    const key = visualKey(item.visual);
    if (!st.wardrobe.includes(key)) st.wardrobe.push(key);
    this.refresh();
    this.emit({ t: 'equipChange' });
  }

  equipBest(): number {
    const picks = bestInSlot(this.state.level, this.state.equipment, this.state.inventory);
    let n = 0;
    for (const item of Object.values(picks)) {
      if (item) {
        this.equip(item.id);
        n++;
      }
    }
    return n;
  }

  powerDelta(item: Item) {
    return powerDelta(this.state.level, this.state.equipment, item);
  }

  salvage(id: string): number {
    const st = this.state;
    const idx = st.inventory.findIndex((i) => i.id === id);
    if (idx < 0) return 0;
    const g = salvageValue(st.inventory[idx]);
    st.inventory.splice(idx, 1);
    st.gold += g;
    return g;
  }

  salvageJunk(): { count: number; gold: number } {
    let count = 0;
    let gold = 0;
    for (const item of [...this.state.inventory]) {
      if (item.rarity <= 2 && this.powerDelta(item) <= 0) {
        gold += this.salvage(item.id);
        count++;
      }
    }
    return { count, gold };
  }

  upgrade(id: string): boolean {
    const found = this.findItem(id);
    if (!found) return false;
    const { item } = found;
    const cost = upgradeCost(item);
    if (item.upgrade >= MAX_UPGRADE || this.state.gold < cost) return false;
    this.state.gold -= cost;
    item.upgrade++;
    this.refresh();
    this.emit({ t: 'equipChange' });
    return true;
  }

  setTransmog(slot: Slot, key: string | null) {
    if (key) this.state.transmog[slot] = key;
    else delete this.state.transmog[slot];
    this.emit({ t: 'equipChange' });
  }

  appearance(previewItem?: Item): Partial<Record<Slot, Visual>> {
    const out: Partial<Record<Slot, Visual>> = {};
    for (const slot of SLOTS) {
      const t = this.state.transmog[slot];
      const eq = this.state.equipment[slot];
      if (t && eq) out[slot] = parseVisualKey(t);
      else if (eq) out[slot] = eq.visual;
    }
    if (previewItem) out[previewItem.slot] = previewItem.visual;
    return out;
  }

  markSeen(id: string) {
    const f = this.findItem(id);
    if (f) f.item.isNew = false;
  }

  toggleSpeed() {
    this.state.speed = this.state.speed === 1 ? 2 : 1;
  }

  // ---------------------------------------------------------------- AFK
  applyOffline(now = Date.now()): OfflineReport | null {
    const st = this.state;
    const seconds = Math.min(MAX_OFFLINE, Math.max(0, (now - st.lastSeen) / 1000));
    st.lastSeen = now;
    if (seconds < 90) return null;
    const kills = Math.floor(((st.killRate * seconds) / 60) * 0.8);
    const startLevel = st.level;
    const xp = kills * killXp(st.stage);
    const gold = Math.round(kills * killGold(st.stage));
    st.gold += gold;
    st.xp += xp;
    while (st.level < LEVEL_CAP && st.xp >= xpToLevel(st.level)) {
      st.xp -= xpToLevel(st.level);
      st.level++;
    }
    if (st.level >= LEVEL_CAP) st.xp = 0;
    const gems = Math.floor(seconds / 1800);
    st.gems += gems;
    const items: Item[] = [];
    let salvaged = 0;
    const n = Math.min(30, Math.floor(kills * 0.12));
    for (let i = 0; i < n; i++) {
      const it = generateItem(this.rng, st.nextItemId++, ilvlForStage(st.stage) + this.rng.int(-2, 1), rollRarity(this.rng));
      const key = visualKey(it.visual);
      if (!st.wardrobe.includes(key)) st.wardrobe.push(key);
      if (st.inventory.length < BAG_SIZE) {
        st.inventory.push(it);
        items.push(it);
      } else {
        st.gold += salvageValue(it);
        salvaged++;
      }
    }
    this.refresh();
    this.patrol.heroHp = this.stats.maxHp;
    return { seconds, xp, gold, gems, items, salvaged, levels: st.level - startLevel };
  }

  serialize(): string {
    this.state.lastSeen = Date.now();
    return JSON.stringify(this.state);
  }
}
