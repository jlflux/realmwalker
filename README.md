# Realmwalker

A pixel-art idle RPG in the browser. A side-scrolling patrol fights on its own in the background. Meanwhile you explore a top-down world, follow the story, make choices and pick which fights to take. Every sprite, tile, building, icon and effect is generated in code. There are no image assets.

## Run it

```bash
npm install
npm run dev        # local dev server (reachable from your phone on the same Wi-Fi)
npm run build      # typecheck + production build to dist/
npm run balance    # headless patrol balance sim: `npm run balance -- 3` plays 3 hours
npm run story      # headless Chapter 1 playthrough: `npm run story -- burn` or `-- cleanse`
```

Vercel picks up `vercel.json` (Vite, output `dist/`).

## How it plays

- **Patrol (always on).** A side-scrolling auto-battle that pushes stage by stage, even while you're exploring or away. Time away is capped at 8 hours. Patrol can't go past the edge of the current chapter until you finish its story.
- **Explore.** A zoomed-out top-down map of Greenhollow Vale. Tap to walk (A* pathfinding), and talk to Bram, Elder Maren and Fen. Enemy groups wander in plain sight with their level shown, and nothing attacks you unless you walk into it.
- **Battles.** Walking into a group opens the same side-scrolling battle view. Fights run themselves; you tap Cleave, Whirlwind and Second Wind (or turn on Auto), or Flee. Map battles are tougher "elite" fights than patrol waves and pay out more.
- **Gear.** 9 slots, 5 rarities, 4 shapes per slot and 6 material tiers, from leather to celestial. Every slot is drawn as its own layer on the pixel character, so new loot shows up right away. The Hero screen has stats, bag, comparisons, upgrades and the wardrobe (transmog).

## Chapter 1: The Grey in the Green

You wake with a Realmwalker's mark. Slimes are turning violent because something grey is poisoning the vale's spring. The choices:

1. **The runt slime.** Spare it and Pip the slime joins you as a pet, or harvest its core for gold.
2. **The Thornwood.** Burn it on Elder Maren's word (quick, pays well, and Fen leaves), or gather Moonpetals for Fen to cleanse it (longer, unlocks Herbalism, Fen becomes an ally).
3. **Elder Thornfang.** Calm him with Fen's charm, or fight him for the legendary Thornfang Mantle.

Relighting the Waystone ends the chapter, introduces the rival, Kael Veyne, and opens Emberfall to your patrol.

## Code layout

```
src/sim/        game rules (no DOM): runs headless in Node
  battle.ts     one side-scrolling fight (used by patrol and map encounters)
  game.ts       patrol loop, encounters, rewards, story state, gear, AFK
  world.ts      Chapter 1 map data, collision, A* pathfinding
  story.ts      quests, dialogue, choices
src/pixel/      pixel-art renderer
  humanoid.ts   paper-doll hero + NPCs (all gear layers, 3 directions, poses)
  monsters.ts   side-view monster sprites
  props.ts      trees, props, buildings, story objects
  backdrop.ts   parallax battle backgrounds per zone
  battleView.ts side-scrolling battle
  worldView.ts  top-down exploration map
src/ui/         HUD, dialogue, results, hero screen, welcome-back
```

## Debug (browser console)

```js
realm.debug.gear(40, 3)        // equip a full epic set at item level 40
realm.debug.level(10)
realm.debug.quest('thornfang') // jump the story
realm.debug.fight('meadow_c')  // start a map encounter
```

Add `?reset` to the URL to wipe the save.

## Next up

- Companions: Bram, Wren and Ilka fighting beside you
- Profession minigames (Herbalism first, unlocked by Fen)
- Chapter 2: Emberfall
- Hourly rifts, daily dungeons and the weekly raid boss
- Gem shop: stamina refills, extra keys, cosmetic sets
