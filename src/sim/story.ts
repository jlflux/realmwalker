// Chapter 1 — "The Grey in the Green". Quests, dialogue and choices.
import type { Game } from './game.ts';

export interface Line {
  who: string;
  text: string;
}
export interface Choice {
  text: string;
  hint?: string;
  act: () => void;
}
export interface Dialogue {
  lines: Line[];
  choices?: Choice[];
  /** runs after the last line when there are no choices */
  then?: () => void;
}

export interface QuestDef {
  title: string;
  goal: (g: Game) => string;
  /** map marker target */
  target?: string;
}

const YOU = 'You';

export const QUESTS: Record<string, QuestDef> = {
  wake: { title: 'A Mark of Light', goal: () => 'Talk to Bram outside the inn', target: 'bram' },
  elder: { title: 'A Mark of Light', goal: () => 'Speak with Elder Maren', target: 'maren' },
  meadow: {
    title: 'The Sick Meadow',
    goal: (g) => `Drive back the slimes in the east meadow (${['meadow_a', 'meadow_b'].filter((p) => g.flag(`beat_${p}`)).length}/2)`,
    target: 'meadow',
  },
  runt: { title: 'The Sick Meadow', goal: () => 'Something is moving by the spring', target: 'runt' },
  report: { title: 'The Sick Meadow', goal: () => 'Return to Elder Maren', target: 'maren' },
  fen: { title: 'The Thornwood', goal: () => 'Find the hermit at the edge of the Thornwood', target: 'fen' },
  burn: {
    title: 'Fire and Ash',
    goal: (g) => (g.flag('beat_forest_c') ? 'Burn the Blight Heart' : 'Fight through the Thornwood to the Blight Heart'),
    target: 'heart',
  },
  petals: {
    title: 'Moonpetals',
    goal: (g) => `Gather Moonpetals in the Thornwood (${['petal1', 'petal2', 'petal3'].filter((p) => g.flag(p)).length}/3)`,
    target: 'petal',
  },
  fenReturn: { title: 'Moonpetals', goal: () => 'Bring the Moonpetals to Fen', target: 'fen' },
  thornfang: { title: 'The Old Wolf', goal: () => 'Face Elder Thornfang in his den, north of the village', target: 'thornfang' },
  waystone: { title: 'Light in the Square', goal: () => 'Relight the Waystone in the village square', target: 'waystone' },
  done: { title: 'Chapter 2 — Emberfall', goal: () => 'Coming soon. Your patrol can now push into Emberfall.' },
};

export function intro(g: Game): Dialogue {
  return {
    lines: [
      { who: 'Bram', text: 'Easy now. You were out cold on my inn floor half the night. Glowing, too.' },
      { who: 'Bram', text: "That mark on your hand — I haven't seen one of those since I was a boy. That's a Realmwalker's mark." },
      { who: YOU, text: "A Realmwalker? They've been gone for a hundred years." },
      { who: 'Bram', text: 'Were. Now there\'s you. And the grey sickness creeping up from the meadow. Can\'t be a coincidence.' },
      { who: 'Bram', text: 'Go see Elder Maren — the blue-roofed house by the square. She\'ll know what to make of you.' },
    ],
    then: () => g.setQuest('elder'),
  };
}

export function talk(g: Game, id: string): Dialogue | null {
  const q = g.state.quest;
  switch (id) {
    case 'bram':
      if (q === 'wake') return intro(g);
      return { lines: [{ who: 'Bram', text: bramLine(g) }] };

    case 'maren':
      if (q === 'wake' || q === 'elder')
        return {
          lines: [
            { who: 'Elder Maren', text: 'So the mark is real. Sit, child. No — stand. There\'s no time to sit.' },
            { who: 'Elder Maren', text: 'Since the Waystone went dark, the realms have been drifting apart. Now something grey is eating the edges of ours.' },
            { who: 'Elder Maren', text: 'Our meadow slimes are gentle things. This week they turned on the shepherds. Something has poisoned the spring.' },
            { who: 'Elder Maren', text: 'Drive them back from the east meadow, and see what is waiting at the spring.' },
          ],
          then: () => g.setQuest('meadow'),
        };
      if (q === 'report')
        return {
          lines: [
            { who: 'Elder Maren', text: 'The spring water runs grey from the north. From the Thornwood.' },
            { who: 'Elder Maren', text: 'The rot has a heart in there. Cut through the wood and burn it — root and branch. Fire is the only cure I trust.' },
            { who: 'Elder Maren', text: 'There is a hermit, Fen, who lives at the wood\'s edge. She will say otherwise. She always does.' },
          ],
          choices: [
            { text: "I'll burn it.", hint: 'Fast. Maren pays well. The Thornwood will not recover.', act: () => (g.setFlag('pathBurn'), g.setQuest('burn')) },
            { text: 'Let me hear what the hermit says first.', act: () => g.setQuest('fen') },
          ],
        };
      if (q === 'burn') return { lines: [{ who: 'Elder Maren', text: 'The heart lies deep in the Thornwood, past the hermit\'s hut. Burn it, Realmwalker.' }] };
      return { lines: [{ who: 'Elder Maren', text: marenLine(g) }] };

    case 'fen':
      if (q === 'fen')
        return {
          lines: [
            { who: 'Fen', text: 'Another one come to set my trees alight? Maren sends a new one every spring.' },
            { who: 'Fen', text: '...Oh. That mark. You\'re no torch-bearer. You\'re a Realmwalker.' },
            { who: 'Fen', text: 'The grey isn\'t rot. It\'s the Hollow — the space between realms leaking in. Fire won\'t kill it. It only feeds on what\'s left.' },
            { who: 'Fen', text: 'Moonpetals grow in the deep wood. Bring me three and I can brew something that will push the Hollow back without burning a single tree.' },
          ],
          choices: [
            { text: "I'll gather the Moonpetals.", hint: 'Longer. Unlocks Herbalism. Fen becomes an ally.', act: () => (g.setFlag('pathCleanse'), g.setQuest('petals')) },
            { text: 'Maren is right. It burns.', hint: 'Fen will leave the vale.', act: () => (g.setFlag('pathBurn'), g.setQuest('burn')) },
          ],
        };
      if (q === 'petals') return { lines: [{ who: 'Fen', text: 'Three Moonpetals. They glow — you can\'t miss them. Mind the wolves; the Hollow got to them first.' }] };
      if (q === 'fenReturn')
        return {
          lines: [
            { who: 'Fen', text: 'All three, and still glowing. You have gentle hands for someone carrying a sword that big.' },
            { who: 'Fen', text: 'There. The tonic is poured into the roots. Look — the grey is already pulling back.' },
            { who: 'Fen', text: 'Take this charm. The old wolf in the north den, Thornfang, guarded this wood before the Hollow took his mind. With this, you might reach him without killing him.' },
            { who: 'Fen', text: 'And come find me when you want to learn the herbs. You\'ve earned it.' },
          ],
          then: () => {
            g.setFlag('blightGone');
            g.setFlag('herbalism');
            g.setFlag('charm');
            g.giveGold(150);
            g.setQuest('thornfang');
          },
        };
      return { lines: [{ who: 'Fen', text: g.flag('charm') ? 'The wood remembers kindness. So do I.' : 'Mind the roots.' }] };

    case 'runt':
      return {
        lines: [
          { who: '', text: 'A tiny moss slime trembles at the edge of the spring. It\'s grey at the edges, but it isn\'t attacking.' },
          { who: '', text: 'It makes a sound like a hiccup and looks at you.' },
        ],
        choices: [
          {
            text: 'Spare it.',
            hint: 'It might follow you.',
            act: () => {
              g.setFlag('runtDone');
              g.setFlag('pip');
              g.toast('Pip the slime has joined you!');
              g.setQuest('report');
            },
          },
          {
            text: 'Harvest its core.',
            hint: '+250 gold.',
            act: () => {
              g.setFlag('runtDone');
              g.giveGold(250);
              g.toast('You harvested a Slime Core (+250 gold)');
              g.setQuest('report');
            },
          },
        ],
      };

    case 'petal1':
    case 'petal2':
    case 'petal3':
      return {
        lines: [{ who: '', text: 'A Moonpetal, glowing softly in the dark of the wood. You pick it carefully.' }],
        then: () => {
          g.setFlag(id);
          if (['petal1', 'petal2', 'petal3'].every((p) => g.flag(p))) g.setQuest('fenReturn');
        },
      };

    case 'heart':
      if (!g.flag('pathBurn')) return { lines: [{ who: '', text: 'A knot of grey roots pulses like something breathing. You feel it watching you.' }] };
      return {
        lines: [
          { who: '', text: 'A knot of grey roots pulses like something breathing.' },
          { who: '', text: 'You set the torch to it. The fire roars up the trunks — the grey shrieks as it burns, and so does the wood.' },
        ],
        then: () => {
          g.setFlag('blightGone');
          g.setFlag('forestBurned');
          g.giveGold(400);
          g.toast('The Thornwood burns. Maren pays you 400 gold.');
          g.setQuest('thornfang');
        },
      };

    case 'thornfang':
      if (q !== 'thornfang') return { lines: [{ who: '', text: 'Something huge breathes in the dark of the den. Best not to wake it yet.' }] };
      return {
        lines: [
          { who: '', text: 'Elder Thornfang rises from the bones of his den — a wolf the size of a cart, thorns growing grey along his spine.' },
          { who: '', text: 'His eyes find your mark. For a moment, something old and tired looks back at you.' },
        ],
        choices: [
          ...(g.flag('charm')
            ? [
                {
                  text: "Raise Fen's charm and calm him.",
                  hint: 'He may be your mount one day.',
                  act: () => {
                    g.setFlag('thornfangDone');
                    g.setFlag('thornfangCalmed');
                    g.rewardChest('Den of the Old Wolf');
                    g.setQuest('waystone');
                  },
                },
              ]
            : []),
          { text: 'Draw your weapon.', hint: 'Boss fight. Drops a legendary cloak.', act: () => g.requestEncounter('thornfang') },
        ],
      };

    case 'waystone':
      if (q !== 'waystone') return { lines: [{ who: '', text: 'The Waystone. Dark and cold, ringed with runes nobody can read anymore. Your mark tingles when you get close.' }] };
      return {
        lines: [
          { who: '', text: 'You press your marked hand to the stone. Light runs through the runes like water finding old riverbeds.' },
          { who: '', text: 'For a heartbeat you see another sky — red, full of ash and falling sparks. A city of forges. Emberfall.' },
          { who: '???', text: 'So the stones answer to someone again. Hello, little walker.' },
          { who: '???', text: 'My name is Kael Veyne. You\'re going to undo everything I\'ve done. I\'d like to talk you out of it before you do.' },
          { who: 'Bram', text: '...You\'re glowing again. And the stone\'s lit. Gods. Maren is going to cry.' },
        ],
        then: () => {
          g.setFlag('waystoneLit');
          g.completeChapter();
        },
      };
  }
  return null;
}

function bramLine(g: Game) {
  const q = g.state.quest;
  if (g.flag('waystoneLit')) return "Drinks are on the house for a Realmwalker. Well — the first one.";
  if (g.flag('thornfangCalmed')) return "You walked out of Thornfang's den without a scratch? Grandfather would have loved you.";
  if (q === 'thornfang') return "The old wolf? My grandfather said he used to guard the vale. Mind his teeth all the same.";
  if (g.flag('pip')) return 'Is that a slime following you? ...Does it eat bread? Asking for the inn.';
  if (q === 'meadow') return 'East meadow\'s across the bridge. Take some bread. You\'re too skinny to save a realm.';
  return 'If you need rest, the inn\'s door is always open.';
}
function marenLine(g: Game) {
  if (g.flag('waystoneLit')) return 'You did what a hundred years could not. The realms are listening again.';
  if (g.flag('forestBurned')) return 'The smoke will clear. The grey is gone. That is what matters.';
  if (g.flag('blightGone')) return 'Fen\'s way, then. ...I suppose the trees are still standing. Good.';
  return 'The meadow, child. The spring.';
}
