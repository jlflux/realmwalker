import type { AbilityDef, Rarity, Slot, StatKey } from './types.ts';

export const RARITY = [
  { name: 'Common', color: '#c4c4c4', mult: 1.0, affixes: 0 },
  { name: 'Uncommon', color: '#3fd35a', mult: 1.22, affixes: 1 },
  { name: 'Rare', color: '#3b8cff', mult: 1.5, affixes: 2 },
  { name: 'Epic', color: '#b44cff', mult: 1.85, affixes: 3 },
  { name: 'Legendary', color: '#ff9a1f', mult: 2.35, affixes: 3 },
] as const satisfies readonly { name: string; color: string; mult: number; affixes: number }[];

export const rarityColor = (r: Rarity) => RARITY[r].color;

/** Visual material tiers, gated by item level. */
export const TIERS = ['Leather', 'Iron', 'Steel', 'Gilded', 'Runic', 'Celestial'] as const;
export const WEAPON_TIERS = ['Worn', 'Iron', 'Steel', 'Gilded', 'Runic', 'Celestial'] as const;
export const TIER_ILVL = [0, 14, 28, 42, 58, 75];

export function tierForIlvl(ilvl: number): number {
  let t = 0;
  for (let i = 0; i < TIER_ILVL.length; i++) if (ilvl >= TIER_ILVL[i]) t = i;
  return t;
}

export const SLOT_INFO: Record<
  Slot,
  { label: string; weight: number; armor: number; bases: [string, string, string, string] }
> = {
  head: { label: 'Head', weight: 0.8, armor: 0.8, bases: ['Coif', 'Greathelm', 'Horned Helm', 'Crowned Helm'] },
  shoulders: { label: 'Shoulders', weight: 0.75, armor: 0.75, bases: ['Pauldrons', 'Layered Spaulders', 'Spiked Mantle', 'Winged Spaulders'] },
  chest: { label: 'Chest', weight: 1.0, armor: 1.2, bases: ['Jerkin', 'Breastplate', 'Tabard Hauberk', 'Warplate'] },
  hands: { label: 'Hands', weight: 0.6, armor: 0.55, bases: ['Gloves', 'Gauntlets', 'Spiked Gauntlets', 'Clawed Grips'] },
  legs: { label: 'Legs', weight: 0.95, armor: 1.0, bases: ['Leggings', 'Greaves', 'Tasseted Legplates', 'Battle Skirt'] },
  feet: { label: 'Feet', weight: 0.6, armor: 0.6, bases: ['Boots', 'Sabatons', 'Spurred Boots', 'Warboots'] },
  back: { label: 'Back', weight: 0.5, armor: 0.25, bases: ['Cloak', 'Cape', 'Mantle', 'Banner Cloak'] },
  mainhand: { label: 'Main Hand', weight: 1.0, armor: 0, bases: ['Sword', 'Axe', 'Mace', 'Greatblade'] },
  offhand: { label: 'Off Hand', weight: 0.7, armor: 1.6, bases: ['Buckler', 'Kite Shield', 'Tower Shield', 'Aegis'] },
};

export const STAT_INFO: Record<StatKey, { label: string; pct?: boolean; desc: string }> = {
  str: { label: 'Strength', desc: 'Increases damage dealt' },
  sta: { label: 'Stamina', desc: '+10 maximum health per point' },
  agi: { label: 'Agility', desc: 'Increases critical strike chance' },
  haste: { label: 'Haste', pct: true, desc: 'Attack faster' },
  crit: { label: 'Critical Strike', pct: true, desc: 'Chance to deal double damage' },
  armor: { label: 'Armor', desc: 'Reduces damage taken' },
};

export const SUFFIX_BY_STAT: Record<StatKey, string> = {
  str: 'the Tiger',
  sta: 'the Bear',
  agi: 'the Falcon',
  haste: 'the Whirlwind',
  crit: 'the Viper',
  armor: 'the Bastion',
};

export const EPIC_PREFIX = ['Dreadforged', "Stormcaller's", 'Duskwrought', "Warlord's", 'Bloodsworn', 'Starfall', "Vanquisher's", 'Ironheart'];
export const LEGENDARY_NAMES = ['Dawnbringer', 'The Ashen Verdict', 'Oathkeeper', 'Worldsplitter', 'Embrace of the Undying', 'Kingsfall', 'Heart of the Mountain', 'Whisper of Eternity', 'Sunforged Promise', 'Last Light'];

export const CLOTH_HUES = [0x9b1d2a, 0x1f4fa0, 0x2f6b3a, 0x5b2a86, 0x24252d, 0xe3d8c0];

export const ABILITIES: AbilityDef[] = [
  { id: 'cleave', name: 'Cleave', unlock: 1, cooldown: 6, desc: 'Strike all enemies for 140% damage.' },
  { id: 'secondWind', name: 'Second Wind', unlock: 3, cooldown: 24, desc: 'Below 40% health, recover 35% of maximum health.' },
  { id: 'whirlwind', name: 'Whirlwind', unlock: 8, cooldown: 14, desc: 'Spin for 3 hits of 90% damage to all enemies.' },
];

export interface EnemyKind {
  id: string;
  name: string;
  model: 'slime' | 'shroom' | 'wolf' | 'imp' | 'golem' | 'wraith';
  color: number;
  accent: number;
  hp: number;
  dmg: number;
  interval: number;
}

export interface ZoneDef {
  name: string;
  subtitle: string;
  theme: 'vale' | 'ember' | 'frost';
  enemies: string[];
  boss: string;
  bossName: string;
}

export const ENEMIES: Record<string, EnemyKind> = {
  slime: { id: 'slime', name: 'Meadow Slime', model: 'slime', color: 0x6fdc6a, accent: 0xd8ffb0, hp: 0.85, dmg: 0.8, interval: 1.7 },
  shroom: { id: 'shroom', name: 'Spore Stalker', model: 'shroom', color: 0xd9503f, accent: 0xfff1d6, hp: 1.0, dmg: 1.0, interval: 1.6 },
  wolf: { id: 'wolf', name: 'Thornback Wolf', model: 'wolf', color: 0x6b5a4a, accent: 0x9fd36b, hp: 1.1, dmg: 1.15, interval: 1.3 },
  imp: { id: 'imp', name: 'Cinder Imp', model: 'imp', color: 0xff6a1a, accent: 0xffd36b, hp: 0.8, dmg: 1.25, interval: 1.2 },
  golem: { id: 'golem', name: 'Ashstone Golem', model: 'golem', color: 0x4a3f3c, accent: 0xff5a1f, hp: 1.5, dmg: 1.0, interval: 2.0 },
  hellhound: { id: 'hellhound', name: 'Ember Hound', model: 'wolf', color: 0x2b2222, accent: 0xff7a2a, hp: 1.05, dmg: 1.2, interval: 1.25 },
  frostslime: { id: 'frostslime', name: 'Rime Ooze', model: 'slime', color: 0x8fd8ff, accent: 0xffffff, hp: 0.95, dmg: 0.95, interval: 1.6 },
  wraith: { id: 'wraith', name: 'Frost Wraith', model: 'wraith', color: 0xbfe6ff, accent: 0x6fd8ff, hp: 0.9, dmg: 1.3, interval: 1.4 },
  icegolem: { id: 'icegolem', name: 'Glacial Sentinel', model: 'golem', color: 0x9cc8e6, accent: 0x7fe9ff, hp: 1.6, dmg: 1.05, interval: 2.0 },
};

export const ZONES: ZoneDef[] = [
  { name: 'Greenhollow Vale', subtitle: 'Where every legend begins', theme: 'vale', enemies: ['slime', 'shroom', 'wolf'], boss: 'wolf', bossName: 'Elder Thornfang' },
  { name: 'Emberfall Wastes', subtitle: 'The ground still remembers the fire', theme: 'ember', enemies: ['imp', 'golem', 'hellhound'], boss: 'golem', bossName: 'Magma Colossus' },
  { name: 'Frostmere Reach', subtitle: 'Silence, and the cold beneath it', theme: 'frost', enemies: ['frostslime', 'wraith', 'icegolem'], boss: 'wraith', bossName: 'The Rime Queen' },
];

export const STAGES_PER_ZONE = 10;

export function zoneIndexForStage(stage: number): number {
  return Math.floor((stage - 1) / STAGES_PER_ZONE) % ZONES.length;
}

export function stageLabel(stage: number): string {
  const chapter = Math.floor((stage - 1) / STAGES_PER_ZONE) + 1;
  const sub = ((stage - 1) % STAGES_PER_ZONE) + 1;
  return `${chapter}-${sub}`;
}

export const isBossStage = (stage: number) => stage % STAGES_PER_ZONE === 0;

// ---- Scaling curves (tuned with `npm run balance`) ----
export const enemyHp = (stage: number) => 55 * Math.pow(1.135, stage - 1);
export const enemyDmg = (stage: number) => 3.6 * Math.pow(1.128, stage - 1);
export const killXp = (stage: number) => Math.round(7 * Math.pow(1.115, stage - 1));
export const killGold = (stage: number) => Math.round(3 * Math.pow(1.1, stage - 1));
export const xpToLevel = (level: number) => Math.round(55 * Math.pow(level, 2.05));
export const ilvlForStage = (stage: number) => Math.round(3 + stage * 2.5);
export const LEVEL_CAP = 60;
export const BAG_SIZE = 40;
