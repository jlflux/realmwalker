import './ui/styles.css';
import { Game } from './sim/game.ts';
import { clearSave, loadSave, writeSave } from './sim/save.ts';
import { GameView } from './render/scene.ts';
import { Hud } from './ui/hud.ts';
import { DressingRoom } from './ui/dressing.ts';
import { showWelcome } from './ui/welcome.ts';
import { generateItem } from './sim/items.ts';
import { SLOTS, type Rarity } from './sim/types.ts';

// ?reset wipes the save (handy while testing)
if (new URLSearchParams(location.search).has('reset')) {
  clearSave();
  history.replaceState(null, '', location.pathname);
}

const game = new Game(loadSave());
const offline = game.applyOffline();

const canvas = document.getElementById('game') as HTMLCanvasElement;
const view = new GameView(canvas, game);
let hud: Hud;
const dressing = new DressingRoom(game, (s) => hud.toast(s));
hud = new Hud(game, view, () => dressing.show());

let paused = false;
if (offline) {
  paused = true;
  showWelcome(offline, () => {
    paused = false;
    view.hero.setVisuals(game.appearance());
  });
}

const save = () => writeSave(game.serialize());
setInterval(save, 10_000);
addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') save();
  else {
    // came back to the tab: grant AFK rewards for the time away
    const r = game.applyOffline();
    if (r) {
      paused = true;
      showWelcome(r, () => (paused = false));
    }
  }
});
addEventListener('pagehide', save);
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') dressing.hide();
  if (e.key === 'h' || e.key === 'H') (dressing.open ? dressing.hide() : dressing.show());
});

// expose for debugging in the console: realm.debug.gear(60, 3), realm.debug.stage(21)
(window as unknown as { realm: unknown }).realm = {
  game,
  view,
  debug: {
    gear(ilvl: number, rarity: Rarity) {
      for (const slot of SLOTS) {
        const it = generateItem(game.rng, game.state.nextItemId++, ilvl, rarity, slot);
        game.state.inventory.push(it);
        game.equip(it.id);
      }
      view.hero.setVisuals(game.appearance());
    },
    stage(n: number) {
      game.state.stage = n;
      game.state.bestStage = Math.max(game.state.bestStage, n - 1);
      view.setZone(game.zoneIndex);
    },
    level(n: number) {
      game.state.level = n;
      game.refresh();
    },
  },
};

let last = performance.now();
function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (!paused) game.update(dt);
  const events = game.drain();
  if (events.length) {
    view.handle(events);
    hud.handle(events);
    if (dressing.open && events.some((e) => e.t === 'loot' || e.t === 'levelUp')) dressing.refreshSoft();
  }
  view.update(paused ? 0 : dt);
  hud.update(dt);
  // the dressing room covers the scene on small screens; skip the expensive render
  if (!(dressing.open && innerWidth <= 820)) view.render();
}
requestAnimationFrame(frame);
