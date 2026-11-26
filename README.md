# Realmwalker

A solo idle MMO in the browser: your hero fights on autopilot, you make the decisions. Every model, texture, icon and effect is generated in code. There are no image or 3D assets.

## Run it

```bash
npm install
npm run dev        # local dev server (also reachable from your phone on the same Wi-Fi)
npm run build      # typecheck + production build to dist/
npm run balance    # headless balance sim: `npm run balance -- 3` plays 3 hours
```

Vercel picks up `vercel.json` (Vite, output `dist/`).

## What's in v0.1

- **Auto-combat.** Your hero travels the path, fights waves on its own and pushes stage by stage. If it dies, it falls back a stage and farms, then pushes again on its own once your Power is 6% higher.
- **Three zones.** Greenhollow Vale, Emberfall Wastes and Frostmere Reach each have their own sky, lighting, props, ambient particles and enemies. Every 10th stage is a boss.
- **Abilities.** Cleave (Lv 1), Second Wind (Lv 3) and Whirlwind (Lv 8) fire automatically.
- **Loot.** There are 9 gear slots and 5 rarities, plus item level, stat rolls and generated names. Each slot has 4 silhouette styles, and 6 material tiers (Leather → Iron → Steel → Gilded → Runic → Celestial) unlock as item level rises.
- **Visible gear.** Everything you equip shows on the chibi hero. Epic and legendary sets add an aura.
- **Hero screen.** A turntable dressing room with stats, bag, comparisons, try-on preview, Equip Best, Salvage Junk and gold upgrades (+1 to +10).
- **Wardrobe.** Every appearance you've ever looted is collected, and you can transmog any slot.
- **AFK rewards.** Up to 8 hours of offline progress, with a "Welcome back" summary.
- **Currencies.** Gold is spent on upgrades. Gems are earned slowly from first clears, boss kills and time away; there's no gem shop yet.

## Code layout

```
src/sim/      game rules — no Three.js, no DOM (runs headless in Node)
  game.ts     combat loop, waves, loot, XP, actions, AFK rewards
  items.ts    item generation, names, upgrades, salvage
  hero.ts     stat calculation, power, best-in-slot
  data.ts     zones, enemies, abilities, scaling curves
src/render/   Three.js
  gear.ts     procedural armor & weapon builders (per slot / style / tier)
  heroModel.ts chibi rig, animation, aura
  enemyModel.ts procedural monsters
  world.ts    sky shader, scrolling ground, instanced props, particles
  icons.ts    renders item icons from the real 3D gear
  scene.ts    camera, bloom, event → effect wiring
src/ui/       DOM HUD, dressing room, welcome-back modal
```

The sim/render split is deliberate. Offline progress and balance testing run without drawing anything, and the same rules can later move to a server once gems can be bought.

## Debug (browser console)

```js
realm.debug.gear(65, 4)  // equip a full legendary set at item level 65
realm.debug.stage(21)    // jump to Frostmere Reach
realm.debug.level(20)
realm.game.state.speed = 2
```

Add `?reset` to the URL to wipe the save.

## Next up

- Companions and pets that fight alongside you
- Profession minigames (mining, smithing, fishing, alchemy, enchanting, cooking) with stamina timers
- Hourly rifts, daily dungeons and the weekly raid boss with lockouts
- Gem shop: stamina refills, extra dungeon keys, cosmetic sets
- More classes (Mage, Ranger) and talent trees
- Accounts and server-side saves, which are required before real-money gems
