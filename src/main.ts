import './ui/styles.css';
import { Game } from './sim/game.ts';
import { clearSave, loadSave, writeSave } from './sim/save.ts';
import { ZONES } from './sim/data.ts';
import { intro, talk } from './sim/story.ts';
import { generateItem } from './sim/items.ts';
import { SLOTS, type Item, type Rarity } from './sim/types.ts';
import { BattleView } from './pixel/battleView.ts';
import { WorldView } from './pixel/worldView.ts';
import type { BattleTheme } from './pixel/backdrop.ts';
import { Hud, type Mode } from './ui/hud.ts';
import { DressingRoom } from './ui/dressing.ts';
import { showWelcome } from './ui/welcome.ts';
import { showDialogue } from './ui/dialogue.ts';
import { showResults } from './ui/results.ts';

if (new URLSearchParams(location.search).has('reset')) {
  clearSave();
  history.replaceState(null, '', location.pathname);
}

const game = new Game(loadSave());
const offline = game.applyOffline();
const stage = document.getElementById('stage')!;
const fade = document.getElementById('fade')!;

const encTheme = (): BattleTheme => {
  const id = game.encounterPack?.id ?? '';
  if (id.startsWith('forest')) return game.flag('forestBurned') ? 'ash' : game.flag('blightGone') ? 'woods' : 'thornwood';
  if (id === 'thornfang') return 'den';
  return 'vale';
};

const patrolView = new BattleView(stage, game, 'patrol', () => game.patrol, () => ZONES[game.zoneIndex].theme);
const encView = new BattleView(stage, game, 'encounter', () => game.encounter, encTheme);
let mode: Mode = 'map';
let paused = false;
let busy = false; // dialogue / transition / results on screen

const world = new WorldView(stage, game, {
  talk: (id) => openTalk(id),
  encounter: (id) => startEncounter(id),
});

const hud = new Hud(game, {
  setMode: (m) => {
    if (mode === 'battle' || busy) return;
    setMode(m);
  },
  openHero: () => dressing.show(),
  toggleZoom: () => world.toggleZoom(),
  flee: () => game.fleeEncounter(),
});
const dressing = new DressingRoom(game, (s) => hud.toast(s));

function setMode(m: Mode) {
  mode = m;
  patrolView.screen.show(m === 'patrol');
  encView.screen.show(m === 'battle');
  world.screen.show(m === 'map');
  hud.setMode(m);
  if (m === 'patrol') patrolView.resize();
  if (m === 'battle') encView.resize();
  if (m === 'map') world.resize();
}

function openTalk(id: string) {
  const d = talk(game, id);
  if (!d) return;
  busy = true;
  world.locked = true;
  showDialogue(d, game.appearance(), () => {
    busy = false;
    world.locked = false;
    if (game.pendingEncounter) startEncounter(game.pendingEncounter);
  });
}

function startEncounter(id: string) {
  if (game.encounter || busy) return;
  if (!game.packAvailable(id)) return;
  busy = true;
  world.locked = true;
  fade.className = 'wipe';
  setTimeout(() => {
    encView.reset();
    game.startEncounter(id);
    setMode('battle');
    fade.className = 'wipe out';
    setTimeout(() => {
      fade.className = '';
      busy = false;
    }, 450);
  }, 420);
}

function endEncounter(e: { win: boolean; pack: string; xp: number; gold: number; items: Item[]; firstClear: boolean }) {
  busy = true;
  setTimeout(() => {
    showResults({ ...e, boss: e.pack === 'thornfang' && e.win ? 'Elder Thornfang' : undefined }, () => {
      fade.className = 'wipe';
      setTimeout(() => {
        setMode('map');
        world.locked = false;
        fade.className = 'wipe out';
        setTimeout(() => {
          fade.className = '';
          busy = false;
          if (e.win && game.state.quest === 'runt') hud.toast('Something is moving by the spring…');
        }, 450);
      }, 420);
    });
  }, 900);
}

if (offline) {
  paused = true;
  showWelcome(offline, () => (paused = false));
}

setMode('map');
if (game.state.quest === 'wake' && !offline) {
  setTimeout(() => {
    busy = true;
    world.locked = true;
    showDialogue(intro(game), game.appearance(), () => {
      busy = false;
      world.locked = false;
    });
  }, 700);
}

// ---------------------------------------------------------------- save
const save = () => writeSave(game.serialize());
setInterval(save, 10_000);
addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') save();
  else {
    const r = game.applyOffline();
    if (r) {
      paused = true;
      showWelcome(r, () => (paused = false));
    }
  }
});
addEventListener('pagehide', save);
addEventListener('resize', () => setMode(mode));
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') dressing.hide();
  if ((e.key === 'h' || e.key === 'H') && !busy) (dressing.open ? dressing.hide() : dressing.show());
  if (mode === 'battle') {
    if (e.key === '1') game.castAbility('cleave');
    if (e.key === '2') game.castAbility('whirlwind');
    if (e.key === '3') game.castAbility('secondWind');
  }
});

// debug helpers: realm.debug.gear(40, 3), realm.debug.level(8), realm.debug.quest('thornfang')
(window as unknown as { realm: unknown }).realm = {
  game,
  world,
  setMode,
  debug: {
    gear(ilvl: number, rarity: Rarity) {
      for (const slot of SLOTS) {
        const it = generateItem(game.rng, game.state.nextItemId++, ilvl, rarity, slot);
        game.state.inventory.push(it);
        game.equip(it.id);
      }
    },
    level(n: number) {
      game.state.level = n;
      game.refresh();
    },
    quest(q: string) {
      game.setQuest(q);
    },
    flag(k: string) {
      game.setFlag(k);
    },
    tp(x: number, y: number) {
      world.goTo(x, y, null);
    },
    fight(id: string) {
      startEncounter(id);
    },
  },
};

// ---------------------------------------------------------------- loop
let last = performance.now();
function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  game.update(dt, paused);
  const events = game.drain();
  if (events.length) {
    patrolView.handle(events);
    encView.handle(events);
    hud.handle(events);
    for (const e of events) if (e.t === 'encounterEnd') endEncounter(e);
    if (dressing.open && events.some((e) => e.t === 'loot' || e.t === 'levelUp')) dressing.refreshSoft();
  }
  const covered = dressing.open && innerWidth <= 820;
  patrolView.frame(paused ? 0 : dt, mode === 'patrol' && !covered);
  encView.frame(paused ? 0 : dt, mode === 'battle' && !covered);
  world.frame(dt, mode === 'map' && !covered);
  hud.update();
}
requestAnimationFrame(frame);
