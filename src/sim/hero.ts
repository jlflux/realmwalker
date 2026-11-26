import { effectiveStats, effectiveWeapon, itemLevelDisplay } from './items.ts';
import type { Equipment, HeroStats, Item, Slot, StatKey } from './types.ts';
import { SLOTS } from './types.ts';

export function computeStats(level: number, equipment: Equipment): HeroStats {
  const s: Record<StatKey, number> = {
    str: 8 + (level - 1) * 2,
    sta: 8 + (level - 1) * 2,
    agi: 5 + (level - 1),
    haste: 0,
    crit: 0,
    armor: level * 2,
  };
  let wMin = 1;
  let wMax = 3;
  let ilvlSum = 0;
  let count = 0;

  for (const slot of SLOTS) {
    const item = equipment[slot];
    if (!item) continue;
    const st = effectiveStats(item);
    for (const [k, v] of Object.entries(st) as [StatKey, number][]) s[k] += v;
    const w = effectiveWeapon(item);
    if (w) {
      wMin = w.min;
      wMax = w.max;
    }
    ilvlSum += itemLevelDisplay(item);
    count++;
  }

  const maxHp = Math.round(70 + s.sta * 10);
  const strBonus = s.str * 0.75;
  const hitMin = Math.round(wMin + strBonus);
  const hitMax = Math.round(wMax + strBonus);
  const hastePct = Math.min(60, s.haste);
  const interval = 1.25 / (1 + hastePct / 100);
  const critChance = Math.min(0.6, 0.05 + s.agi * 0.0012 + s.crit / 100);
  const avgHit = (hitMin + hitMax) / 2;
  // auto attacks + cleave share (approx.)
  const dps = ((avgHit * (1 + critChance)) / interval) * 1.22;
  const ehp = maxHp / (1 - armorReduction(s.armor, level));
  const power = Math.round(Math.sqrt(dps * ehp) * 10);

  return {
    level,
    ...s,
    haste: Math.round(s.haste * 10) / 10,
    crit: Math.round(s.crit * 10) / 10,
    maxHp,
    hitMin,
    hitMax,
    interval,
    critChance,
    dps,
    power,
    gearScore: count ? Math.round(ilvlSum / SLOTS.length) : 0,
  };
}

/** Fraction of damage blocked by armor against an enemy of `enemyLevel`. */
export function armorReduction(armor: number, enemyLevel: number): number {
  return Math.min(0.75, armor / (armor + 60 + enemyLevel * 14));
}

/** Power change if `item` replaced what's in its slot. */
export function powerDelta(level: number, equipment: Equipment, item: Item): number {
  const before = computeStats(level, equipment).power;
  const after = computeStats(level, { ...equipment, [item.slot]: item }).power;
  return after - before;
}

export function bestInSlot(level: number, equipment: Equipment, candidates: Item[]): Partial<Record<Slot, Item>> {
  const picks: Partial<Record<Slot, Item>> = {};
  let eq = { ...equipment };
  // greedy, a couple of passes is plenty for 9 independent-ish slots
  for (let pass = 0; pass < 2; pass++) {
    for (const slot of SLOTS) {
      let best = eq[slot];
      let bestPow = computeStats(level, eq).power;
      for (const c of candidates) {
        if (c.slot !== slot || c === best) continue;
        const p = computeStats(level, { ...eq, [slot]: c }).power;
        if (p > bestPow) {
          bestPow = p;
          best = c;
        }
      }
      if (best && best !== equipment[slot]) picks[slot] = best;
      if (best) eq = { ...eq, [slot]: best };
    }
  }
  return picks;
}
