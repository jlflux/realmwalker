// Headless playthrough of Chapter 1: talks to NPCs, takes choices, fights
// encounters, and reports whether each step is winnable at that point.
import { Game } from '../src/sim/game.ts';
import { talk } from '../src/sim/story.ts';
import { findPath, NPCS, PACKS } from '../src/sim/world.ts';

const argv = (globalThis as { process?: { argv: string[] } }).process?.argv ?? [];
const path = argv[2] ?? 'cleanse';
const g = new Game(undefined, 7);
let minutes = 0;

function idle(sec: number) {
  for (let t = 0; t < sec; t += 0.05) {
    g.step(0.05);
    g.drain();
  }
  minutes += sec / 60;
  g.equipBest();
  g.salvageJunk();
}
function say(id: string, choice?: number) {
  const d = talk(g, id);
  if (!d) throw new Error('no dialogue for ' + id);
  if (d.choices) d.choices[choice ?? 0].act();
  else d.then?.();
  g.drain();
}
function fight(id: string) {
  for (let attempt = 0; attempt < 12; attempt++) {
    g.startEncounter(id);
    let t = 0;
    while (g.encounter && t < 240) {
      g.step(0.05);
      t += 0.05;
      if (g.encounter) for (const a of ['whirlwind', 'cleave', 'secondWind'] as const) g.castAbility(a);
      g.drain();
    }
    minutes += t / 60;
    const won = g.flag(`beat_${id}`) || (id === 'thornfang' && g.flag('thornfangDone'));
    console.log(`  fight ${id.padEnd(10)} lvl ${g.state.level} power ${g.stats.power} -> ${won ? 'WIN' : 'lose'} (${t.toFixed(0)}s)`);
    if (won) return;
    idle(180); // let patrol level us up, then retry
  }
  throw new Error('could not beat ' + id);
}

// reachability check from the start position
for (const n of NPCS) {
  const p = findPath(g.state.pos.x, g.state.pos.y, n.x, n.y + 0.8);
  if (!p.length) console.log('UNREACHABLE npc', n.id);
}
for (const p of PACKS) {
  const r = findPath(g.state.pos.x, g.state.pos.y, p.x, p.y + 0.8);
  if (!r.length) console.log('UNREACHABLE pack', p.id);
}

idle(60);
say('bram');
say('maren');
fight('meadow_a');
fight('meadow_b');
console.log('quest:', g.state.quest);
say('runt', 0);
console.log('pet pip:', g.flag('pip'), 'quest:', g.state.quest);
say('maren', path === 'burn' ? 0 : 1);
if (path === 'cleanse') {
  say('fen', 0);
  fight('forest_a');
  say('petal1');
  fight('forest_b');
  say('petal2');
  fight('forest_c');
  say('petal3');
  say('fen');
} else {
  fight('forest_a');
  fight('forest_b');
  fight('forest_c');
  say('heart');
}
console.log('quest:', g.state.quest, 'charm:', g.flag('charm'));
if (path === 'cleanse') say('thornfang', 0);
else {
  say('thornfang', 0);
  if (g.pendingEncounter) fight('thornfang');
}
console.log('quest:', g.state.quest);
say('waystone');
console.log(`chapter 1 complete (now chapter ${g.state.chapter}). quest=${g.state.quest} level=${g.state.level} ~${minutes.toFixed(0)} min, patrol stage ${g.state.stage}`);
