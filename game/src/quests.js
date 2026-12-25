// The courier quest chain: five linked jobs that walk the player across
// every region — a parcel run, a crystal hunt, beacon relighting, a mine
// delivery and the festival finale back in the village.

import { landmarkById } from './world.js';

export const QUESTS = [
  {
    id: 'parcel',
    title: 'A Parcel for the Lighthouse',
    giver: 'mira',
    brief: 'Take Mira\'s parcel west to Keeper Tomas at Gullcry Lighthouse.',
    target: { x: 350, y: 1900, label: 'Gullcry Lighthouse' },
    reward: 40,
    dialog: [
      'Mira: "Storm season is coming and Tomas needs his lamp oil, courier."',
      'Mira: "Follow the west road past the harbor. Mind the slimes!"',
    ],
    done: 'Tomas: "Lamp oil! The Gullcry light will burn bright tonight."',
  },
  {
    id: 'crystals',
    title: 'Five Star Crystals',
    giver: 'tomas',
    brief: 'Gather 5 star crystals scattered to the corners of the vale.',
    target: null,
    reward: 60,
    dialog: [
      'Tomas: "The beacon lenses cracked. Star crystals would mend them."',
      'Tomas: "Five fell across the vale. Your map marks each one."',
    ],
    done: 'Tomas: "Five crystals, shining like bottled dawn. Take them to Wren."',
  },
  {
    id: 'beacons',
    title: 'Relight the Vale Beacons',
    giver: 'wren',
    brief: 'Light the 4 beacons: mill, castle, observatory and lighthouse.',
    target: null,
    reward: 90,
    dialog: [
      'Wren: "Set a crystal in each beacon and the roads will glow again."',
      'Wren: "Mill first, then the castle, the Frostpeak, and home to Gullcry."',
    ],
    done: 'Wren: "Look at that — the whole vale is lit like a festival!"',
  },
  {
    id: 'mine',
    title: 'Ember for the Deep Mine',
    giver: 'sable',
    brief: 'Carry Sable\'s chart south-east to Prospector Oka at Emberdeep Mine.',
    target: { x: 2420, y: 2090, label: 'Emberdeep Mine' },
    reward: 70,
    dialog: [
      'Sable: "I charted a safe seam through the badlands. Oka must see it."',
      'Sable: "Ride the cart if you can — the ember flats are no stroll."',
    ],
    done: 'Oka: "A safe seam! You just saved my whole crew, courier."',
  },
  {
    id: 'festival',
    title: 'Home for the Festival',
    giver: 'oka',
    brief: 'Return to Mira in Emberfall Village for the Beacon Festival.',
    target: { x: 1180, y: 1380, label: 'Emberfall Village' },
    reward: 120,
    dialog: [
      'Oka: "Take this ember gem to Mira. Tell her the mine sends its thanks."',
      'Oka: "And courier — stay for the festival. You earned it."',
    ],
    done: 'Mira: "Every road lit, every parcel home. Emberfall Vale is yours!"',
  },
];

export function questTarget(quest, state) {
  if (!quest) return null;
  if (quest.id === 'crystals') {
    const next = state.crystals.find((c) => !c.taken);
    return next ? { x: next.x, y: next.y, label: 'Star crystal' } : null;
  }
  if (quest.id === 'beacons') {
    const next = state.beacons.find((b) => !b.lit);
    if (!next) return null;
    const near = ['windmill', 'castle', 'observatory', 'lighthouse']
      .map(landmarkById)
      .sort((a, b) => Math.hypot(a.x - next.x, a.y - next.y) - Math.hypot(b.x - next.x, b.y - next.y))[0];
    return { x: next.x, y: next.y, label: `${near.name} beacon` };
  }
  return quest.target;
}
