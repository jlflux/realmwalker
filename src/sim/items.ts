import {
  EPIC_PREFIX,
  LEGENDARY_NAMES,
  RARITY,
  SLOT_INFO,
  SUFFIX_BY_STAT,
  TIERS,
  WEAPON_TIERS,
  tierForIlvl,
} from './data.ts';
import type { Rng } from './rng.ts';
import type { Item, Rarity, Slot, StatKey, Stats, Visual } from './types.ts';
import { SLOTS } from './types.ts';

export const visualKey = (v: Visual) => `${v.slot}:${v.style}:${v.tier}:${v.rarity}:${v.hue}`;

export function parseVisualKey(key: string): Visual {
  const [slot, style, tier, rarity, hue] = key.split(':');
  return { slot: slot as Slot, style: +style, tier: +tier, rarity: +rarity as Rarity, hue: +hue };
}

export function rollRarity(rng: Rng, luck = 0): Rarity {
  // luck shifts weight toward the high end
  const l = 1 + luck;
  return rng.weighted<Rarity>([
    [0, 52 / l],
    [1, 30],
    [2, 13 * l],
    [3, 4.2 * l * l],
    [4, 0.8 * l * l * l],
  ]);
}

const SECONDARY: StatKey[] = ['agi', 'haste', 'crit', 'sta', 'str'];

export function generateItem(
  rng: Rng,
  id: number,
  ilvl: number,
  rarity: Rarity,
  slot: Slot = rng.pick(SLOTS),
): Item {
  const info = SLOT_INFO[slot];
  const r = RARITY[rarity];
  const budget = (ilvl * 0.9 + 2) * r.mult * info.weight;

  const stats: Stats = {};
  const add = (k: StatKey, v: number) => {
    stats[k] = (stats[k] ?? 0) + v;
  };

  // primaries
  const strShare = slot === 'mainhand' ? 0.6 : rng.range(0.3, 0.55);
  add('str', Math.max(1, Math.round(budget * strShare)));
  add('sta', Math.max(1, Math.round(budget * (1 - strShare))));

  // secondaries
  const pool = [...SECONDARY];
  for (let i = 0; i < r.affixes; i++) {
    const k = pool.splice(Math.floor(rng.next() * pool.length), 1)[0];
    const v = budget * rng.range(0.35, 0.55);
    if (k === 'haste' || k === 'crit') add(k, Math.max(0.5, Math.round((v / 14) * 10) / 10));
    else add(k, Math.max(1, Math.round(v)));
  }

  if (info.armor > 0) add('armor', Math.round((4 + ilvl * 1.6) * info.armor * (0.85 + rarity * 0.08)));

  let weapon: Item['weapon'];
  if (slot === 'mainhand') {
    const avg = (4 + ilvl * 1.15) * r.mult;
    weapon = { min: Math.round(avg * 0.8), max: Math.round(avg * 1.2) };
  }

  let tier = tierForIlvl(ilvl);
  if (rarity === 4) tier = Math.min(5, tier + 1);
  const style = rarity >= 3 ? rng.int(1, 3) : rng.int(0, 3);
  const visual: Visual = { slot, style, tier, rarity, hue: rng.int(0, 5) };

  return { id: `i${id}`, slot, name: nameFor(rng, visual, stats), ilvl, rarity, stats, weapon, upgrade: 0, visual, isNew: true };
}

function topSecondary(stats: Stats): StatKey {
  let best: StatKey = 'str';
  let bv = -1;
  for (const k of ['agi', 'haste', 'crit', 'sta', 'str'] as StatKey[]) {
    const v = (stats[k] ?? 0) * (k === 'haste' || k === 'crit' ? 14 : 1);
    if (v > bv) {
      bv = v;
      best = k;
    }
  }
  return best;
}

function nameFor(rng: Rng, v: Visual, stats: Stats): string {
  const base = SLOT_INFO[v.slot].bases[v.style];
  const mat = (v.slot === 'mainhand' ? WEAPON_TIERS : TIERS)[v.tier];
  const matWord = v.slot === 'back' ? ['Ragged', 'Woven', 'Fine', 'Royal', 'Runeweave', 'Starweave'][v.tier] : mat;
  if (v.rarity === 4) return `${rng.pick(LEGENDARY_NAMES)}`;
  if (v.rarity === 3) return `${rng.pick(EPIC_PREFIX)} ${base}`;
  if (v.rarity === 0) return `${matWord} ${base}`;
  return `${matWord} ${base} of ${SUFFIX_BY_STAT[topSecondary(stats)]}`;
}

/** Stats including the upgrade bonus (+7% per level). */
export function effectiveStats(item: Item): Stats {
  const m = 1 + item.upgrade * 0.07;
  const out: Stats = {};
  for (const [k, v] of Object.entries(item.stats) as [StatKey, number][]) {
    out[k] = k === 'haste' || k === 'crit' ? Math.round(v * m * 10) / 10 : Math.round(v * m);
  }
  return out;
}

export function effectiveWeapon(item: Item) {
  if (!item.weapon) return undefined;
  const m = 1 + item.upgrade * 0.07;
  return { min: Math.round(item.weapon.min * m), max: Math.round(item.weapon.max * m) };
}

export const upgradeCost = (item: Item) => Math.round((20 + item.ilvl * 6) * Math.pow(1.45, item.upgrade) * (1 + item.rarity * 0.25));
export const MAX_UPGRADE = 10;
export const salvageValue = (item: Item) => Math.round((2 + item.ilvl * 0.8) * (1 + item.rarity * item.rarity * 0.6));

export const itemLevelDisplay = (item: Item) => item.ilvl + item.upgrade * 2;
