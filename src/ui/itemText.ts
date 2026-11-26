import { RARITY, SLOT_INFO, STAT_INFO } from '../sim/data.ts';
import { MAX_UPGRADE, effectiveStats, effectiveWeapon, itemLevelDisplay } from '../sim/items.ts';
import type { Item, StatKey } from '../sim/types.ts';

export const fmt = (n: number) => {
  if (n >= 1e9) return (n / 1e9).toFixed(2) + 'B';
  if (n >= 1e6) return (n / 1e6).toFixed(2) + 'M';
  if (n >= 1e4) return (n / 1e3).toFixed(1) + 'K';
  return Math.round(n).toLocaleString();
};

const ORDER: StatKey[] = ['str', 'sta', 'agi', 'haste', 'crit', 'armor'];

export function esc(s: string) {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}

/** Item stat block with per-line comparison against `compare` (usually the equipped item). */
export function itemDetailHTML(item: Item, compare?: Item, powerDelta?: number): string {
  const st = effectiveStats(item);
  const cs = compare ? effectiveStats(compare) : {};
  const lines: string[] = [];
  const w = effectiveWeapon(item);
  if (w) {
    const cw = compare ? effectiveWeapon(compare) : undefined;
    const avg = (w.min + w.max) / 2;
    const cavg = cw ? (cw.min + cw.max) / 2 : 0;
    lines.push(`<div style="grid-column: span 2">${w.min} – ${w.max} Damage ${compare && compare !== item ? delta(avg - cavg) : ''}</div>`);
  }
  for (const k of ORDER) {
    const v = st[k] ?? 0;
    const c = cs[k] ?? 0;
    if (!v && !(compare && compare !== item && c)) continue;
    const info = STAT_INFO[k];
    const val = info.pct ? `${v}%` : `${v}`;
    lines.push(`<div>+${val} ${info.label}${compare && compare !== item ? delta(v - c, info.pct) : ''}</div>`);
  }
  const stars = item.upgrade ? `<span class="stars">${'★'.repeat(item.upgrade)}${'☆'.repeat(MAX_UPGRADE - item.upgrade)}</span>` : '';
  let pd = '';
  if (powerDelta !== undefined && compare !== item) {
    pd =
      powerDelta > 0
        ? `<div class="pd d up">▲ +${fmt(powerDelta)} Power</div>`
        : powerDelta < 0
          ? `<div class="pd d down">▼ ${fmt(powerDelta)} Power</div>`
          : `<div class="pd muted">No change in Power</div>`;
  }
  return `
    <div class="iname c${item.rarity}">${esc(item.name)}${item.upgrade ? ` <span class="c4">+${item.upgrade}</span>` : ''}</div>
    <div class="meta">${RARITY[item.rarity].name} ${SLOT_INFO[item.slot].label} · Item Level ${itemLevelDisplay(item)} ${stars}</div>
    <div class="lines">${lines.join('')}</div>
    ${pd}`;
}

function delta(d: number, pct = false) {
  if (Math.abs(d) < 0.05) return '';
  const v = pct ? `${Math.round(d * 10) / 10}%` : `${Math.round(d)}`;
  return d > 0 ? `<span class="d up">(+${v})</span>` : `<span class="d down">(${v})</span>`;
}
