// Headless balance run: plays the game at full speed with no rendering.
// Simulates a semi-active player who equips upgrades, spends gold on
// upgrades and salvages junk after every stage clear.
import { Game } from '../src/sim/game.ts';
import { stageLabel } from '../src/sim/data.ts';

const HOURS = Number((globalThis as { process?: { argv: string[] } }).process?.argv?.[2] ?? 2);
const game = new Game(undefined, 12345);
game.state.chapter = 99; // uncap patrol for balance runs
const STEP = 0.05;
let t = 0;
let deaths = 0;
let lastReport = 0;
const milestones: string[] = [];

while (t < HOURS * 3600) {
  game.step(STEP);
  t += STEP;
  for (const e of game.drain()) {
    if (e.t === 'heroDeath') deaths++;
    if (e.t === 'stageClear') {
      game.equipBest();
      game.salvageJunk();
      // spend gold on cheapest equipped upgrade
      for (let i = 0; i < 3; i++) {
        const eq = Object.values(game.state.equipment).filter(Boolean).sort((a, b) => a!.upgrade - b!.upgrade);
        if (eq[0]) game.upgrade(eq[0].id);
      }
      if (e.firstClear && e.stage % 5 === 0) {
        milestones.push(
          `${(t / 60).toFixed(1).padStart(6)} min  stage ${stageLabel(e.stage).padEnd(5)} lvl ${String(game.state.level).padStart(2)}  power ${String(game.stats.power).padStart(6)}  gs ${game.stats.gearScore}  deaths ${deaths}  kills/min ${game.state.killRate.toFixed(1)}`,
        );
      }
    }
  }
  if (t - lastReport > 1800) lastReport = t;
}

console.log(milestones.join('\n'));
console.log(`\nAfter ${HOURS}h: stage ${stageLabel(game.state.stage)} (best ${game.state.bestStage}), level ${game.state.level}, gold ${game.state.gold}, gems ${game.state.gems}, deaths ${deaths}`);
