import type { Item } from '../sim/types.ts';
import { iconURL } from '../pixel/icons.ts';
import { esc, fmt } from './itemText.ts';

export function showResults(r: { win: boolean; xp: number; gold: number; items: Item[]; firstClear: boolean; boss?: string }, onClose: () => void) {
  const bg = document.createElement('div');
  bg.className = 'modal-bg';
  bg.innerHTML = `
    <div class="panel results ${r.win ? 'win' : 'lose'}">
      <div class="res-title">${r.win ? 'Victory' : 'Defeated'}</div>
      <div class="res-sub">${r.win ? (r.boss ? `${esc(r.boss)} has fallen.` : r.firstClear ? 'First clear bonus: +3 gems and an extra item' : 'The pack is scattered — it will regroup in a minute or two.') : 'Your hero retreats to the map. Patrol a while, gear up, and try again.'}</div>
      <div class="rewards">
        <div class="reward"><div class="n" style="color:var(--gold)">${fmt(r.gold)}</div><div class="k">Gold</div></div>
        <div class="reward"><div class="n" style="color:#c08cff">${fmt(r.xp)}</div><div class="k">XP</div></div>
      </div>
      ${r.items.length ? `<div class="res-items">${r.items.map((i) => `<div class="res-item"><div class="slot r${i.rarity}"><img src="${iconURL(i.visual)}"/></div><span class="c${i.rarity}">${esc(i.name)}</span></div>`).join('')}</div>` : ''}
      <button class="btn primary big">Continue</button>
    </div>`;
  document.getElementById('modals')!.appendChild(bg);
  bg.querySelector('button')!.onclick = () => {
    bg.remove();
    onClose();
  };
}
