// Core game types. Nothing in /sim knows about Three.js or the DOM.

export type Slot =
  | 'head'
  | 'shoulders'
  | 'chest'
  | 'hands'
  | 'legs'
  | 'feet'
  | 'back'
  | 'mainhand'
  | 'offhand';

export const SLOTS: Slot[] = [
  'head',
  'shoulders',
  'chest',
  'hands',
  'legs',
  'feet',
  'back',
  'mainhand',
  'offhand',
];

/** 0 common · 1 uncommon · 2 rare · 3 epic · 4 legendary */
export type Rarity = 0 | 1 | 2 | 3 | 4;

export type StatKey = 'str' | 'sta' | 'agi' | 'haste' | 'crit' | 'armor';

export type Stats = Partial<Record<StatKey, number>>;

/** Everything the renderer needs to build a gear piece. */
export interface Visual {
  slot: Slot;
  /** 0-3 — silhouette variant (e.g. coif / greathelm / horned / crowned) */
  style: number;
  /** 0-5 — material: leather, iron, steel, gilded, runic, celestial */
  tier: number;
  rarity: Rarity;
  /** 0-5 — cloth/paint colour index */
  hue: number;
}

export interface Item {
  id: string;
  slot: Slot;
  name: string;
  ilvl: number;
  rarity: Rarity;
  stats: Stats;
  weapon?: { min: number; max: number };
  upgrade: number;
  visual: Visual;
  isNew?: boolean;
}

export type Equipment = Partial<Record<Slot, Item>>;

export interface HeroStats {
  level: number;
  str: number;
  sta: number;
  agi: number;
  haste: number;
  crit: number;
  armor: number;
  maxHp: number;
  hitMin: number;
  hitMax: number;
  /** seconds between auto attacks */
  interval: number;
  /** 0-1 */
  critChance: number;
  dps: number;
  power: number;
  gearScore: number;
}

export interface SaveState {
  version: 2;
  heroName: string;
  level: number;
  xp: number;
  gold: number;
  gems: number;
  stage: number;
  bestStage: number;
  autoPush: boolean;
  failedPower: number;
  equipment: Equipment;
  inventory: Item[];
  /** visual keys of every appearance ever obtained, for the wardrobe */
  wardrobe: string[];
  /** per-slot transmog override (visual key) */
  transmog: Partial<Record<Slot, string>>;
  speed: 1 | 2;
  lastSeen: number;
  /** rolling kills/minute estimate used for AFK rewards */
  killRate: number;
  totalKills: number;
  nextItemId: number;
  // ---- story & world (v2)
  chapter: number;
  quest: string;
  flags: Record<string, boolean>;
  pos: { x: number; y: number };
  /** pack id -> time it was last beaten (ms) */
  packs: Record<string, number>;
  autoAbilities: boolean;
}

export interface EnemyState {
  id: number;
  kind: string;
  name: string;
  boss: boolean;
  level: number;
  hp: number;
  maxHp: number;
  dmg: number;
  interval: number;
  timer: number;
  slot: number;
  alive: boolean;
  /** seconds until it reaches the hero and starts swinging */
  approach: number;
}

export type AbilityId = 'cleave' | 'secondWind' | 'whirlwind';

export interface AbilityDef {
  id: AbilityId;
  name: string;
  unlock: number;
  cooldown: number;
  desc: string;
}

export interface OfflineReport {
  seconds: number;
  xp: number;
  gold: number;
  gems: number;
  items: Item[];
  salvaged: number;
  levels: number;
}

export type GameEvent =
  | { t: 'spawn'; enemy: EnemyState }
  | { t: 'heroAttack'; target: number; ability?: AbilityId }
  | { t: 'enemyAttack'; enemy: number }
  | { t: 'damage'; target: number | 'hero'; amount: number; crit: boolean; heal?: boolean }
  | { t: 'enemyDeath'; enemy: number; boss: boolean }
  | { t: 'loot'; item: Item; from: number }
  | { t: 'autoSalvage'; item: Item; gold: number }
  | { t: 'gold'; amount: number; from: number }
  | { t: 'xp'; amount: number }
  | { t: 'levelUp'; level: number }
  | { t: 'ability'; id: AbilityId }
  | { t: 'waveStart'; wave: number; waves: number; boss: boolean }
  | { t: 'stageClear'; stage: number; firstClear: boolean; gems: number }
  | { t: 'zoneChange'; zone: number }
  | { t: 'travel' }
  | { t: 'heroDeath' }
  | { t: 'heroRevive' }
  | { t: 'autoRetry' }
  | { t: 'equipChange' }
  | { t: 'encounterEnd'; win: boolean; pack: string; xp: number; gold: number; items: Item[]; firstClear: boolean }
  | { t: 'quest'; id: string }
  | { t: 'toast'; text: string }
  | { t: 'chapter'; n: number }
  | { t: 'patrolCapped' };
