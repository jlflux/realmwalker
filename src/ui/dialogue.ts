import type { Dialogue } from '../sim/story.ts';
import type { Slot, Visual } from '../sim/types.ts';
import { NPC_LOOKS, humanoid } from '../pixel/humanoid.ts';
import { heroSpriteFor } from '../pixel/battleView.ts';
import { pipSprite } from '../pixel/monsters.ts';
import { esc } from './itemText.ts';

const SPEAKER_LOOK: Record<string, string> = { Bram: 'bram', 'Elder Maren': 'maren', Fen: 'fen' };

function portrait(who: string, hero: Partial<Record<Slot, Visual>>): HTMLCanvasElement | null {
  let src: HTMLCanvasElement | null = null;
  if (SPEAKER_LOOK[who]) src = humanoid(NPC_LOOKS[SPEAKER_LOOK[who]], 'down', 'idle0');
  else if (who === 'You') src = heroSpriteFor(hero, 'down', 'idle0');
  else if (who === '???') {
    src = humanoid({ gear: {}, hairStyle: 'long', hair: '#2a2030', outfit: { body: '#2a2030', robe: true, hood: '#1a1420' } }, 'down', 'idle0');
  }
  if (!src) return null;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 26 * 4;
  const c = cv.getContext('2d')!;
  c.imageSmoothingEnabled = false;
  // crop the head and shoulders
  c.drawImage(src, 11, 9, 26, 26, 0, 0, 26 * 4, 26 * 4);
  if (who === '???') {
    c.globalCompositeOperation = 'source-atop';
    c.fillStyle = 'rgba(40,20,60,0.55)';
    c.fillRect(0, 0, cv.width, cv.height);
  }
  return cv;
}

/** Bottom-sheet dialogue with typewriter text and choices. */
export function showDialogue(d: Dialogue, hero: Partial<Record<Slot, Visual>>, onClose: () => void) {
  const root = document.getElementById('modals')!;
  const el = document.createElement('div');
  el.className = 'dialogue-wrap';
  el.innerHTML = `
    <div class="dialogue glass">
      <div class="portrait"></div>
      <div class="d-body">
        <div class="who"></div>
        <div class="text"></div>
        <div class="choices"></div>
        <div class="tap">Tap to continue ▸</div>
      </div>
    </div>`;
  root.appendChild(el);
  const box = el.querySelector('.dialogue') as HTMLElement;
  const pEl = el.querySelector('.portrait') as HTMLElement;
  const whoEl = el.querySelector('.who') as HTMLElement;
  const textEl = el.querySelector('.text') as HTMLElement;
  const chEl = el.querySelector('.choices') as HTMLElement;
  const tapEl = el.querySelector('.tap') as HTMLElement;
  let i = 0;
  let shown = 0;
  let timer = 0;
  let full = '';

  const close = () => {
    clearInterval(timer);
    el.remove();
    onClose();
  };

  const renderLine = () => {
    const line = d.lines[i];
    whoEl.textContent = line.who || '';
    whoEl.style.display = line.who ? '' : 'none';
    box.classList.toggle('narration', !line.who);
    pEl.innerHTML = '';
    const pc = line.who ? portrait(line.who, hero) : null;
    if (pc) pEl.appendChild(pc);
    else if (!line.who && d.lines.some((l) => l.text.includes('slime'))) pEl.appendChild(scaled(pipSprite(0), 5));
    pEl.style.display = pEl.childElementCount ? '' : 'none';
    full = line.text;
    shown = 0;
    textEl.textContent = '';
    chEl.innerHTML = '';
    tapEl.style.visibility = 'hidden';
    clearInterval(timer);
    timer = window.setInterval(() => {
      shown += 2;
      textEl.textContent = full.slice(0, shown);
      if (shown >= full.length) finishLine();
    }, 22);
  };

  const finishLine = () => {
    clearInterval(timer);
    shown = full.length;
    textEl.textContent = full;
    const last = i === d.lines.length - 1;
    if (last && d.choices?.length) {
      chEl.innerHTML = d.choices.map((c, k) => `<button class="choice" data-k="${k}"><span>${esc(c.text)}</span>${c.hint ? `<em>${esc(c.hint)}</em>` : ''}</button>`).join('');
      chEl.querySelectorAll<HTMLElement>('.choice').forEach((b) => {
        b.onclick = (ev) => {
          ev.stopPropagation();
          const c = d.choices![Number(b.dataset.k)];
          c.act();
          close();
        };
      });
      tapEl.style.visibility = 'hidden';
    } else tapEl.style.visibility = 'visible';
  };

  el.addEventListener('click', () => {
    if (shown < full.length) return finishLine();
    if (i === d.lines.length - 1) {
      if (d.choices?.length) return;
      d.then?.();
      close();
      return;
    }
    i++;
    renderLine();
  });
  renderLine();
}

function scaled(src: HTMLCanvasElement, k: number) {
  const cv = document.createElement('canvas');
  cv.width = src.width * k;
  cv.height = src.height * k;
  const c = cv.getContext('2d')!;
  c.imageSmoothingEnabled = false;
  c.drawImage(src, 0, 0, cv.width, cv.height);
  return cv;
}
