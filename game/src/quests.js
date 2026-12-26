// The courier quest chain: five linked jobs that walk the player across
// every region — a parcel run, a crystal hunt, beacon relighting, a mine
// delivery and the festival finale back in the village.

import { landmarkById } from './world.js';

export const QUESTS = [
  {
    id: 'parcel',
    title: 'Lighthouse Parcel',
    giver: 'mira',
    brief: '★ Gull Lighthouse',
    target: { x: 350, y: 1900, label: 'Gull Lighthouse' },
    wood: 8,
    dialog: [
      'Mira: "Oil for Tomas at the lighthouse. Mind the slimes!"',
    ],
    done: 'Tomas: "Oil received — the light burns tonight!"',
  },
  {
    id: 'crystals',
    title: 'Five Star Crystals',
    giver: 'tomas',
    brief: '★ ×5',
    target: null,
    wood: 10,
    dialog: [
      'Tomas: "Five star crystals — marked on your map."',
    ],
    done: 'Tomas: "All five! Take them to Wren."',
  },
  {
    id: 'beacons',
    title: 'Light the Beacons',
    giver: 'wren',
    brief: '🔥 ×4',
    target: null,
    wood: 12,
    dialog: [
      'Wren: "Light all four beacons."',
    ],
    done: 'Wren: "The whole vale glows!"',
  },
  {
    id: 'mine',
    title: 'Emberdeep Delivery',
    giver: 'sable',
    brief: '★ Emberdeep Mine',
    target: { x: 2420, y: 2090, label: 'Emberdeep Mine' },
    wood: 12,
    dialog: [
      'Sable: "Map for Oka at Emberdeep. Ride the cart!"',
    ],
    done: 'Oka: "A safe vein — you saved us!"',
  },
  {
    id: 'festival',
    title: 'Home for the Festival',
    giver: 'oka',
    brief: '★ Ember Village',
    target: { x: 1180, y: 1380, label: 'Ember Village' },
    wood: 16,
    dialog: [
      'Oka: "Take this ember gem to Mira."',
    ],
    done: 'Mira: "Every parcel home. The vale is yours!"',
  },
];

export function questTarget(quest, state) {
  if (!quest) return null;
  if (quest.id === 'crystals') {
    const next = state.crystals.find((c) => !c.taken);
    return next ? { x: next.x, y: next.y, label: 'Star Crystal' } : null;
  }
  if (quest.id === 'beacons') {
    const next = state.beacons.find((b) => !b.lit);
    if (!next) return null;
    const near = ['windmill', 'castle', 'observatory', 'lighthouse']
      .map(landmarkById)
      .sort((a, b) => Math.hypot(a.x - next.x, a.y - next.y) - Math.hypot(b.x - next.x, b.y - next.y))[0];
    return { x: next.x, y: next.y, label: `${near.name} Beacon` };
  }
  return quest.target;
}
