import type { OfflineReport } from '../sim/types.ts';
import { icons } from '../render/icons.ts';
import { SVG } from './svg.ts';
import { esc, fmt } from './itemText.ts';

function duration(s: number) {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}h ${m}m` : `${m}m`;
}

export function showWelcome(r: OfflineReport, onClose: () => void) {
  const bg = document.createElement('div');
  bg.className = 'modal-bg';
  const items = [...r.items].sort((a, b) => b.rarity - a.rarity).slice(0, 24);
  bg.innerHTML = `
    <div class="panel welcome">
      <div class="panel-head"><h2>Welcome Back</h2></div>
      <div class="body">
        <div class="time">Your hero kept fighting for <b>${duration(r.seconds)}</b>${r.seconds >= 8 * 3600 - 60 ? ' (8h max)' : ''}.</div>
        <div class="rewards">
          <div class="reward"><div class="n" style="color:var(--gold)">${fmt(r.gold)}</div><div class="k">Gold</div></div>
          <div class="reward"><div class="n" style="color:#c08cff">${fmt(r.xp)}</div><div class="k">XP${r.levels ? ` · +${r.levels} lvl` : ''}</div></div>
          ${r.gems ? `<div class="reward"><div class="n" style="color:#d79cff">${r.gems}</div><div class="k">Gems</div></div>` : ''}
        </div>
        ${items.length ? `<div class="muted" style="margin-bottom:6px">${r.items.length} items found${r.salvaged ? ` · ${r.salvaged} auto-salvaged (bag full)` : ''}</div><div class="items">${items.map((i) => `<div class="slot r${i.rarity}" title="${esc(i.name)}"><img src="${icons.get(i.visual)}"/></div>`).join('')}</div>` : ''}
        <button class="btn primary" style="padding:10px 28px;display:inline-flex;gap:8px;align-items:center">${SVG.gold.replace('<svg', '<svg width="18" height="18"')} Collect</button>
      </div>
    </div>`;
  document.getElementById('modals')!.appendChild(bg);
  bg.querySelector('button')!.onclick = () => {
    bg.remove();
    onClose();
  };
}
