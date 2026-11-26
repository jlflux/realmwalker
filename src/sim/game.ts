import {
  ABILITIES,
  BAG_SIZE,
  ENEMIES,
  LEVEL_CAP,
  ZONES,
  enemyDmg,
  enemyHp,
  ilvlForStage,
  isBossStage,
  killGold,
  killXp,
  xpToLevel,
  zoneIndexForStage,
} from './data.ts';
import { armorReduction, bestInSlot, computeStats, powerDelta } from './hero.ts';
import { MAX_UPGRADE, generateItem, parseVisualKey, rollRarity, salvageValue, upgradeCost, visualKey } from './items.ts';
import { Rng } from './rng.ts';
import type {
  AbilityId,
  EnemyState,
  GameEvent,
  HeroStats,
  Item,
  OfflineReport,
  Rarity,
  SaveState,
  Slot,
  Visual,
} from './types.ts';
import { SLOTS } from './types.ts';

const STEP = 0.05;
const MAX_OFFLINE = 8 * 3600;

export type Phase = 'travel' | 'fight' | 'dead';

export class Game {
  state: SaveState;
  rng: Rng;
  stats!: HeroStats;

  phase: Phase = 'travel';
  phaseTimer = 1.2;
  wave = 0;
  waves = 3;
  enemies: EnemyState[] = [];
  heroHp = 0;
  cooldowns: Record<AbilityId, number> = { cleave: 2, secondWind: 0, whirlwind: 5 };
  simTime = 0;

  private atkTimer = 0.6;
  private whirlHits = 0;
  private whirlTimer = 0;
  private nextEnemyId = 1;
  private killTimes: number[] = [];
  private acc = 0;
  private events: GameEvent[] = [];

  constructor(save?: SaveState, seed?: number) {
    this.rng = new Rng(seed);
    this.state = save ?? Game.newSave(this.rng);
    this.refresh();
    this.heroHp = this.stats.maxHp;
  }

  static newSave(rng: Rng): SaveState {
    const s: SaveState = {
      version: 1,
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
    };
    const sword = generateItem(rng, s.nextItemId++, 3, 0, 'mainhand');
    sword.name = 'Worn Training Sword';
    sword.visual.style = 0;
    sword.visual.tier = 0;
    sword.isNew = false;
    const tunic = generateItem(rng, s.nextItemId++, 3, 0, 'chest');
    tunic.name = 'Tattered Tunic';
    tunic.visual.style = 0;
    tunic.visual.tier = 0;
    tunic.isNew = false;
    s.equipment.mainhand = sword;
    s.equipment.chest = tunic;
    s.wardrobe.push(visualKey(sword.visual), visualKey(tunic.visual));
    return s;
  }

  // ---------------------------------------------------------------- helpers
  get zoneIndex() {
    return zoneIndexForStage(this.state.stage);
  }
  get zone() {
    return ZONES[this.zoneIndex];
  }

  refresh() {
    const prevMax = this.stats?.maxHp ?? 0;
    this.stats = computeStats(this.state.level, this.state.equipment);
    if (prevMax > 0 && this.heroHp > 0) {
      this.heroHp = Math.min(this.stats.maxHp, Math.max(1, (this.heroHp / prevMax) * this.stats.maxHp));
    }
  }

  private emit(e: GameEvent) {
    this.events.push(e);
  }

  drain(): GameEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }

  abilityUnlocked(id: AbilityId) {
    return this.state.level >= ABILITIES.find((a) => a.id === id)!.unlock;
  }

  // ---------------------------------------------------------------- loop
  update(realDt: number) {
    this.acc += Math.min(realDt, 0.25) * this.state.speed;
    while (this.acc >= STEP) {
      this.acc -= STEP;
      this.step(STEP);
    }
  }

  step(h: number) {
    this.simTime += h;
    for (const k of Object.keys(this.cooldowns) as AbilityId[]) this.cooldowns[k] = Math.max(0, this.cooldowns[k] - h);

    if (this.phase === 'dead') {
      this.phaseTimer -= h;
      if (this.phaseTimer <= 0) this.revive();
      return;
    }

    if (this.phase === 'travel') {
      this.heroHp = Math.min(this.stats.maxHp, this.heroHp + this.stats.maxHp * 0.14 * h);
      this.phaseTimer -= h;
      if (!this.state.autoPush && this.state.failedPower > 0 && this.stats.power >= this.state.failedPower * 1.06) {
        this.state.autoPush = true;
        this.state.failedPower = 0;
        this.emit({ t: 'autoRetry' });
      }
      if (this.phaseTimer <= 0) this.startWave();
      return;
    }

    this.fightStep(h);
  }

  private startWave() {
    const stage = this.state.stage;
    const boss = isBossStage(stage) && this.wave === this.waves - 1;
    this.phase = 'fight';
    this.enemies = [];
    const zone = this.zone;
    const hpBase = enemyHp(stage);
    const dmgBase = enemyDmg(stage);

    const make = (kindId: string, slot: number, isBoss: boolean): EnemyState => {
      const k = ENEMIES[kindId];
      const hp = Math.round(hpBase * k.hp * (isBoss ? 9 : 1));
      return {
        id: this.nextEnemyId++,
        kind: kindId,
        name: isBoss ? zone.bossName : k.name,
        boss: isBoss,
        level: stage,
        hp,
        maxHp: hp,
        dmg: dmgBase * k.dmg * (isBoss ? 2.1 : 1),
        interval: k.interval * (isBoss ? 1.15 : 1),
        timer: 0.4 + this.rng.next() * 0.5,
        slot,
        alive: true,
        approach: 0.9 + slot * 0.25,
      };
    };

    if (boss) {
      this.enemies.push(make(zone.boss, 0, true));
      const adds = stage > 10 ? 2 : 1;
      for (let i = 0; i < adds; i++) this.enemies.push(make(this.rng.pick(zone.enemies), i + 1, false));
    } else {
      const max = stage <= 2 ? 2 : 3;
      const n = this.rng.int(Math.min(2, max), max);
      for (let i = 0; i < n; i++) this.enemies.push(make(this.rng.pick(zone.enemies), i, false));
    }
    this.atkTimer = Math.min(this.atkTimer, 1.0);
    this.emit({ t: 'waveStart', wave: this.wave, waves: this.waves, boss });
    for (const e of this.enemies) this.emit({ t: 'spawn', enemy: e });
  }

  private arrived() {
    return this.enemies.filter((e) => e.alive && e.approach <= 0.15);
  }

  private rollHit(mult = 1) {
    const s = this.stats;
    const base = this.rng.range(s.hitMin, s.hitMax) * mult;
    const crit = this.rng.chance(s.critChance);
    return { amount: Math.max(1, Math.round(base * (crit ? 2 : 1))), crit };
  }

  private hitEnemy(e: EnemyState, mult: number, ability?: AbilityId) {
    const { amount, crit } = this.rollHit(mult);
    e.hp -= amount;
    this.emit({ t: 'damage', target: e.id, amount, crit });
    if (e.hp <= 0 && e.alive) this.killEnemy(e);
    return ability;
  }

  private fightStep(h: number) {
    const s = this.stats;
    for (const e of this.enemies) if (e.alive && e.approach > 0) e.approach -= h;
    const ready = this.arrived();

    // --- hero
    if (ready.length) {
      // Second Wind
      if (this.abilityUnlocked('secondWind') && this.cooldowns.secondWind <= 0 && this.heroHp < s.maxHp * 0.4) {
        const heal = Math.round(s.maxHp * 0.35);
        this.heroHp = Math.min(s.maxHp, this.heroHp + heal);
        this.cooldowns.secondWind = 24;
        this.emit({ t: 'ability', id: 'secondWind' });
        this.emit({ t: 'damage', target: 'hero', amount: heal, crit: false, heal: true });
      }

      // Whirlwind (channel: 3 hits)
      if (this.whirlHits > 0) {
        this.whirlTimer -= h;
        if (this.whirlTimer <= 0) {
          this.whirlHits--;
          this.whirlTimer = 0.28;
          for (const e of this.arrived()) this.hitEnemy(e, 0.9);
        }
      } else if (
        this.abilityUnlocked('whirlwind') &&
        this.cooldowns.whirlwind <= 0 &&
        (ready.length >= 2 || ready.some((e) => e.boss))
      ) {
        this.cooldowns.whirlwind = 14;
        this.whirlHits = 3;
        this.whirlTimer = 0.15;
        this.emit({ t: 'ability', id: 'whirlwind' });
      } else {
        this.atkTimer -= h;
        if (this.atkTimer <= 0) {
          if (this.abilityUnlocked('cleave') && this.cooldowns.cleave <= 0) {
            this.cooldowns.cleave = 6;
            this.emit({ t: 'ability', id: 'cleave' });
            this.emit({ t: 'heroAttack', target: ready[0].id, ability: 'cleave' });
            for (const e of ready) this.hitEnemy(e, 1.4);
          } else {
            const target = ready[0];
            this.emit({ t: 'heroAttack', target: target.id });
            this.hitEnemy(target, 1);
          }
          this.atkTimer = s.interval;
        }
      }
    }

    // --- enemies
    const dr = armorReduction(s.armor, this.state.stage);
    for (const e of this.enemies) {
      if (!e.alive || e.approach > 0) continue;
      e.timer -= h;
      if (e.timer <= 0) {
        e.timer = e.interval;
        const dmg = Math.max(1, Math.round(e.dmg * this.rng.range(0.85, 1.15) * (1 - dr)));
        this.heroHp -= dmg;
        this.emit({ t: 'enemyAttack', enemy: e.id });
        this.emit({ t: 'damage', target: 'hero', amount: dmg, crit: false });
        if (this.heroHp <= 0) {
          this.heroDeath();
          return;
        }
      }
    }

    if (this.enemies.every((e) => !e.alive)) this.waveCleared();
  }

  private killEnemy(e: EnemyState) {
    e.alive = false;
    e.hp = 0;
    const st = this.state;
    st.totalKills++;
    this.killTimes.push(this.simTime);
    this.emit({ t: 'enemyDeath', enemy: e.id, boss: e.boss });

    const mult = e.boss ? 8 : 1;
    const gold = Math.round(killGold(st.stage) * mult * this.rng.range(0.85, 1.2));
    st.gold += gold;
    this.emit({ t: 'gold', amount: gold, from: e.id });
    this.gainXp(killXp(st.stage) * mult);

    // loot
    const drops: { rarity: Rarity }[] = [];
    if (e.boss) {
      drops.push({ rarity: Math.max(2, rollRarity(this.rng, 1.5)) as Rarity });
      if (this.rng.chance(0.5)) drops.push({ rarity: rollRarity(this.rng, 0.8) });
    } else if (st.totalKills <= 4 || this.rng.chance(0.13)) {
      drops.push({ rarity: st.totalKills <= 4 ? (Math.min(1, rollRarity(this.rng)) as Rarity) : rollRarity(this.rng) });
    }
    for (const d of drops) {
      const ilvl = Math.max(1, ilvlForStage(st.stage) + this.rng.int(-2, 1) + (e.boss ? 3 : 0));
      // early on, steer drops toward empty slots so the hero fills out fast
      const empty = (['head', 'shoulders', 'hands', 'legs', 'feet', 'back', 'offhand'] as Slot[]).filter((sl) => !st.equipment[sl]);
      const slot = empty.length && this.rng.chance(0.7) ? this.rng.pick(empty) : undefined;
      const item = generateItem(this.rng, st.nextItemId++, ilvl, d.rarity, slot);
      this.addItem(item, e.id);
    }
  }

  private addItem(item: Item, from: number) {
    const st = this.state;
    const key = visualKey(item.visual);
    if (!st.wardrobe.includes(key)) st.wardrobe.push(key);
    if (st.inventory.length >= BAG_SIZE) {
      const g = salvageValue(item);
      st.gold += g;
      this.emit({ t: 'autoSalvage', item, gold: g });
      return;
    }
    st.inventory.push(item);
    this.emit({ t: 'loot', item, from });
  }

  private gainXp(amount: number) {
    const st = this.state;
    if (st.level >= LEVEL_CAP) return;
    st.xp += amount;
    this.emit({ t: 'xp', amount });
    while (st.level < LEVEL_CAP && st.xp >= xpToLevel(st.level)) {
      st.xp -= xpToLevel(st.level);
      st.level++;
      this.refresh();
      this.heroHp = this.stats.maxHp;
      this.emit({ t: 'levelUp', level: st.level });
    }
  }

  private waveCleared() {
    if (this.wave < this.waves - 1) {
      this.wave++;
      this.phase = 'travel';
      this.phaseTimer = 1.1;
      this.emit({ t: 'travel' });
      return;
    }
    const st = this.state;
    const firstClear = st.stage > st.bestStage;
    let gems = 0;
    if (firstClear) {
      st.bestStage = st.stage;
      gems = isBossStage(st.stage) ? 15 : 2;
      st.gems += gems;
    }
    this.emit({ t: 'stageClear', stage: st.stage, firstClear, gems });
    this.updateKillRate();
    if (st.autoPush) this.setStage(st.stage + 1);
    this.wave = 0;
    this.waves = 3;
    this.phase = 'travel';
    this.phaseTimer = 2.0;
    this.emit({ t: 'travel' });
  }

  private setStage(stage: number) {
    const prevZone = this.zoneIndex;
    this.state.stage = Math.max(1, stage);
    if (this.zoneIndex !== prevZone) this.emit({ t: 'zoneChange', zone: this.zoneIndex });
  }

  private heroDeath() {
    this.heroHp = 0;
    this.phase = 'dead';
    this.phaseTimer = 2.6;
    this.whirlHits = 0;
    this.emit({ t: 'heroDeath' });
  }

  private revive() {
    const st = this.state;
    st.failedPower = this.stats.power;
    st.autoPush = false;
    if (st.stage > 1) this.setStage(Math.min(st.stage - 1, st.bestStage || 1));
    this.enemies = [];
    this.wave = 0;
    this.heroHp = this.stats.maxHp;
    this.phase = 'travel';
    this.phaseTimer = 1.5;
    this.emit({ t: 'heroRevive' });
    this.emit({ t: 'travel' });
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

  // ---------------------------------------------------------------- actions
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

  /** Salvage every non-upgrade item of rare quality or lower. */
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

  /** What the hero looks like: equipped gear with transmog overrides applied. */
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

  push() {
    this.state.autoPush = true;
    this.state.failedPower = 0;
    if (this.state.stage <= this.state.bestStage && this.phase === 'travel') {
      // jump straight to the frontier
      this.setStage(this.state.bestStage + 1);
      this.wave = 0;
    }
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
    const kills = Math.floor((st.killRate * seconds) / 60 * 0.8);
    const startLevel = st.level;
    const xpBefore = st.xp;
    const xp = kills * killXp(st.stage);
    const gold = Math.round(kills * killGold(st.stage));
    st.gold += gold;
    // gain xp quietly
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
    this.heroHp = this.stats.maxHp;
    void xpBefore;
    return { seconds, xp, gold, gems, items, salvaged, levels: st.level - startLevel };
  }

  serialize(): string {
    this.state.lastSeen = Date.now();
    return JSON.stringify(this.state);
  }
}
