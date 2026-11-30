// One side-scrolling fight: waves of enemies vs the hero. Used for the
// always-on patrol and for encounters started from the world map.
import { ENEMIES, enemyDmg, enemyHp } from './data.ts';
import { armorReduction } from './hero.ts';
import type { Rng } from './rng.ts';
import type { AbilityId, EnemyState, GameEvent, HeroStats, Item } from './types.ts';

export type BattleKind = 'patrol' | 'encounter';
export type Phase = 'travel' | 'fight' | 'dead' | 'done';

export interface WaveEnemy {
  kind: string;
  boss?: boolean;
  name?: string;
}

export interface BattleHost {
  readonly stats: HeroStats;
  readonly rng: Rng;
  abilityUnlocked(id: AbilityId): boolean;
  nextEnemyId(): number;
  /** reward hook: called when an enemy dies */
  onKill(e: EnemyState, b: Battle): void;
  emit(e: GameEvent, src: BattleKind): void;
}

export interface BattleSummary {
  xp: number;
  gold: number;
  items: Item[];
  kills: number;
}

export class Battle {
  phase: Phase = 'travel';
  phaseTimer: number;
  wave = 0;
  enemies: EnemyState[] = [];
  heroHp: number;
  cooldowns: Record<AbilityId, number> = { cleave: 2, secondWind: 0, whirlwind: 5 };
  summary: BattleSummary = { xp: 0, gold: 0, items: [], kills: 0 };
  won = false;

  private atkTimer = 0.6;
  private whirlHits = 0;
  private whirlTimer = 0;

  private host: BattleHost;
  kind: BattleKind;
  /** scaling level for enemy stats & rewards */
  level: number;
  waves: WaveEnemy[][];
  bossName?: string;

  constructor(host: BattleHost, kind: BattleKind, level: number, waves: WaveEnemy[][], bossName?: string) {
    this.host = host;
    this.kind = kind;
    this.level = level;
    this.waves = waves;
    this.bossName = bossName;
    this.heroHp = host.stats.maxHp;
    this.phaseTimer = kind === 'encounter' ? 0.6 : 1.2;
  }

  private emit(e: GameEvent) {
    this.host.emit(e, this.kind);
  }

  get boss() {
    return this.waves[this.wave]?.some((w) => w.boss) ?? false;
  }

  /** Called when hero stats change (gear/level) so hp scales proportionally. */
  rescale(prevMax: number) {
    const s = this.host.stats;
    if (prevMax > 0 && this.heroHp > 0) this.heroHp = Math.min(s.maxHp, Math.max(1, (this.heroHp / prevMax) * s.maxHp));
  }

  step(h: number) {
    for (const k of Object.keys(this.cooldowns) as AbilityId[]) this.cooldowns[k] = Math.max(0, this.cooldowns[k] - h);
    if (this.phase === 'done') return;
    if (this.phase === 'dead') {
      this.phaseTimer -= h;
      if (this.phaseTimer <= 0) this.phase = 'done';
      return;
    }
    if (this.phase === 'travel') {
      this.heroHp = Math.min(this.host.stats.maxHp, this.heroHp + this.host.stats.maxHp * 0.14 * h);
      this.phaseTimer -= h;
      if (this.phaseTimer <= 0) this.startWave();
      return;
    }
    this.fightStep(h);
  }

  private startWave() {
    const spec = this.waves[this.wave];
    this.phase = 'fight';
    // map encounters are tougher "elite" groups than the patrol's waves
    const elite = this.kind === 'encounter' ? 1.8 : 1;
    const hpBase = enemyHp(this.level) * elite;
    const dmgBase = enemyDmg(this.level) * (this.kind === 'encounter' ? 1.45 : 1);
    this.enemies = spec.map((w, slot) => {
      const k = ENEMIES[w.kind];
      const hp = Math.round(hpBase * k.hp * (w.boss ? 9 : 1));
      return {
        id: this.host.nextEnemyId(),
        kind: w.kind,
        name: w.name ?? (w.boss ? (this.bossName ?? k.name) : k.name),
        boss: !!w.boss,
        level: this.level,
        hp,
        maxHp: hp,
        dmg: dmgBase * k.dmg * (w.boss ? 2.1 : 1),
        interval: k.interval * (w.boss ? 1.15 : 1),
        timer: 0.4 + this.host.rng.next() * 0.5,
        slot,
        alive: true,
        approach: 0.9 + slot * 0.25,
      };
    });
    this.atkTimer = Math.min(this.atkTimer, 1.0);
    this.emit({ t: 'waveStart', wave: this.wave, waves: this.waves.length, boss: this.boss });
    for (const e of this.enemies) this.emit({ t: 'spawn', enemy: e });
  }

  private arrived() {
    return this.enemies.filter((e) => e.alive && e.approach <= 0.15);
  }

  private hitEnemy(e: EnemyState, mult: number) {
    const s = this.host.stats;
    const base = this.host.rng.range(s.hitMin, s.hitMax) * mult;
    const crit = this.host.rng.chance(s.critChance);
    const amount = Math.max(1, Math.round(base * (crit ? 2 : 1)));
    e.hp -= amount;
    this.emit({ t: 'damage', target: e.id, amount, crit });
    if (e.hp <= 0 && e.alive) {
      e.alive = false;
      e.hp = 0;
      this.summary.kills++;
      this.emit({ t: 'enemyDeath', enemy: e.id, boss: e.boss });
      this.host.onKill(e, this);
    }
  }

  private fightStep(h: number) {
    const s = this.host.stats;
    for (const e of this.enemies) if (e.alive && e.approach > 0) e.approach -= h;
    const ready = this.arrived();

    if (ready.length) {
      if (this.host.abilityUnlocked('secondWind') && this.cooldowns.secondWind <= 0 && this.heroHp < s.maxHp * 0.4) this.useSecondWind();
      if (this.whirlHits > 0) {
        this.whirlTimer -= h;
        if (this.whirlTimer <= 0) {
          this.whirlHits--;
          this.whirlTimer = 0.28;
          for (const e of this.arrived()) this.hitEnemy(e, 0.9);
        }
      } else {
        this.atkTimer -= h;
        if (this.atkTimer <= 0) {
          const target = ready[0];
          this.emit({ t: 'heroAttack', target: target.id });
          this.hitEnemy(target, 1);
          this.atkTimer = s.interval;
        }
      }
    }

    const dr = armorReduction(s.armor, this.level);
    for (const e of this.enemies) {
      if (!e.alive || e.approach > 0) continue;
      e.timer -= h;
      if (e.timer <= 0) {
        e.timer = e.interval;
        const dmg = Math.max(1, Math.round(e.dmg * this.host.rng.range(0.85, 1.15) * (1 - dr)));
        this.heroHp -= dmg;
        this.emit({ t: 'enemyAttack', enemy: e.id });
        this.emit({ t: 'damage', target: 'hero', amount: dmg, crit: false });
        if (this.heroHp <= 0) {
          this.heroHp = 0;
          this.phase = 'dead';
          this.phaseTimer = 2.4;
          this.whirlHits = 0;
          this.emit({ t: 'heroDeath' });
          return;
        }
      }
    }

    if (this.enemies.every((e) => !e.alive)) {
      if (this.wave < this.waves.length - 1) {
        this.wave++;
        this.phase = 'travel';
        this.phaseTimer = 1.1;
        this.emit({ t: 'travel' });
      } else {
        this.won = true;
        this.phase = 'done';
      }
    }
  }

  // ---------------------------------------------------------------- abilities (auto in patrol, tappable in encounters)
  private useSecondWind() {
    const s = this.host.stats;
    const heal = Math.round(s.maxHp * 0.35);
    this.heroHp = Math.min(s.maxHp, this.heroHp + heal);
    this.cooldowns.secondWind = 24;
    this.emit({ t: 'ability', id: 'secondWind' });
    this.emit({ t: 'damage', target: 'hero', amount: heal, crit: false, heal: true });
  }

  /** Auto-cast logic: patrol always, encounters only when auto-abilities is on. */
  autoCast() {
    const ready = this.arrived();
    if (!ready.length || this.whirlHits > 0) return;
    if (this.host.abilityUnlocked('whirlwind') && this.cooldowns.whirlwind <= 0 && (ready.length >= 2 || ready.some((e) => e.boss))) this.cast('whirlwind');
    else if (this.host.abilityUnlocked('cleave') && this.cooldowns.cleave <= 0 && this.atkTimer < 0.2) this.cast('cleave');
  }

  canCast(id: AbilityId) {
    return this.phase === 'fight' && this.host.abilityUnlocked(id) && this.cooldowns[id] <= 0 && this.arrived().length > 0 && this.whirlHits === 0;
  }

  cast(id: AbilityId): boolean {
    if (!this.canCast(id)) return false;
    const ready = this.arrived();
    const def = { cleave: 6, secondWind: 24, whirlwind: 14 }[id];
    if (id === 'secondWind') {
      this.useSecondWind();
      return true;
    }
    this.cooldowns[id] = def;
    this.emit({ t: 'ability', id });
    if (id === 'cleave') {
      this.emit({ t: 'heroAttack', target: ready[0].id, ability: 'cleave' });
      for (const e of ready) this.hitEnemy(e, 1.6);
      this.atkTimer = this.host.stats.interval;
    } else {
      this.whirlHits = 3;
      this.whirlTimer = 0.15;
    }
    return true;
  }
}
