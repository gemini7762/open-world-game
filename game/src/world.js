// Emberfall Vale world data: one hand-shaped continent, six regions, eight
// landmarks joined by courier roads, and the seeded scatter that fills it.

export const WORLD = { w: 3400, h: 2500 };

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const LANDMARKS = [
  { id: 'village', name: 'Ember Village', x: 1180, y: 1330, icon: '⌂', color: '#ffb454' },
  { id: 'lighthouse', name: 'Gull Lighthouse', x: 300, y: 1880, icon: '♜', color: '#ff6b6b' },
  { id: 'harbor', name: 'Saltwind Harbor', x: 560, y: 980, icon: '⚓', color: '#4ecdc4' },
  { id: 'windmill', name: 'Wheatmill', x: 1620, y: 980, icon: '✿', color: '#ffe66d' },
  { id: 'castle', name: 'Thorn Castle', x: 2050, y: 560, icon: '♞', color: '#c39bff' },
  { id: 'observatory', name: 'Frost Observatory', x: 2880, y: 420, icon: '★', color: '#9be7ff' },
  { id: 'oasis', name: 'Mirage Oasis', x: 2760, y: 1420, icon: '☀', color: '#ffd166' },
  { id: 'mine', name: 'Emberdeep Mine', x: 2380, y: 2050, icon: '◆', color: '#ff8c42' },
];

export const landmarkById = (id) => LANDMARKS.find((l) => l.id === id);

// Courier roads: waypoint polylines the terrain painter strokes and the
// minimap draws as the route network.
export const ROADS = [
  [[560, 980], [820, 1080], [1010, 1200], [1180, 1330]],
  [[1180, 1330], [900, 1520], [620, 1720], [340, 1840], [300, 1880]],
  [[1180, 1330], [1400, 1160], [1620, 980]],
  [[1620, 980], [1820, 760], [2050, 560]],
  [[2050, 560], [2440, 470], [2880, 420]],
  [[1620, 980], [2050, 1120], [2440, 1280], [2760, 1420]],
  [[1180, 1330], [1620, 1620], [2050, 1880], [2380, 2050]],
  [[2760, 1420], [2620, 1760], [2380, 2050]],
  [[1180, 1330], [1180, 1760], [1420, 2050], [1900, 2180], [2380, 2050]],
];

export const RIVER = [[2050, 300], [1960, 700], [1760, 1040], [1500, 1330], [1280, 1660], [1180, 2050], [1260, 2500]];

// Region test used by scatter, terrain tint and the "you entered" banner.
export function regionAt(x, y) {
  if (x < 430 || (x < 760 && y > 1560)) return 'coast';
  if (x > 2350 && y < 820) return 'snow';
  if (x > 2280 && y > 900 && y < 1850) return 'desert';
  if (x > 1950 && y >= 1850) return 'ember';
  if (y < 760 && x > 900) return 'pine';
  return 'meadow';
}

export const REGION_NAMES = {
  coast: 'Gull Coast',
  snow: 'Frost Peaks',
  desert: 'Mirage Dunes',
  ember: 'Ember Badlands',
  pine: 'Thorn Pines',
  meadow: 'Ember Meadows',
};

const nearRoad = (x, y, pad) => ROADS.some((road) => road.some(([rx, ry]) => Math.hypot(rx - x, ry - y) < pad));
const nearLandmark = (x, y, pad) => LANDMARKS.some((l) => Math.hypot(l.x - x, l.y - y) < pad);

// Deterministic scatter: trees, rocks, flowers, cacti, crystals, houses.
// Every solid carries a collision radius; render sorts by y for depth.
export function scatterWorld(seed = 20261225) {
  const rnd = mulberry32(seed);
  const solids = [];
  const decals = [];
  // Wide size spread + a variant roll per solid, so no two trees match.
  const push = (kind, x, y, r, extra = {}) => solids.push({
    kind, x, y, r, s: 0.62 + rnd() * 0.72, hue: rnd(), v: rnd(), ...extra,
  });

  // Sparser, clumped scatter with clearings: landmarks and roads stay
  // readable, woods come in groves instead of an even green carpet.
  for (let i = 0; i < 1250; i++) {
    const x = 60 + rnd() * (WORLD.w - 120);
    const y = 60 + rnd() * (WORLD.h - 120);
    const region = regionAt(x, y);
    if (nearLandmark(x, y, 235) || nearRoad(x, y, 82)) continue;
    if (Math.hypot(x - 1180, y - 1420) < 310) continue; // village plaza stays open
    // Grove noise: dense in some patches, open meadow in others.
    const grove = 0.5 + 0.5 * Math.sin(x * 0.0031 + Math.sin(y * 0.0027) * 2.2)
      * Math.cos(y * 0.0026 - Math.sin(x * 0.0021) * 1.8);
    if (rnd() > 0.34 + grove * 0.78) continue;
    if (solids.some((o) => Math.abs(o.x - x) < 58 && Math.abs(o.y - y) < 58
      && Math.hypot(o.x - x, o.y - y) < 58)) continue;
    const roll = rnd();
    if (region === 'pine' && roll < 0.6) push('pine', x, y, 15);
    else if (region === 'pine' && roll < 0.72) push('oak', x, y, 17);
    else if (region === 'meadow' && roll < 0.3) push('oak', x, y, 17);
    else if (region === 'meadow' && roll < 0.38) push('birch', x, y, 13);
    else if (region === 'meadow' && roll < 0.5) push('bush', x, y, 12);
    else if (region === 'snow' && roll < 0.42) push('snowpine', x, y, 15);
    else if (region === 'snow' && roll < 0.5) push('birch', x, y, 13);
    else if (region === 'desert' && roll < 0.3) push('cactus', x, y, 13);
    else if (region === 'ember' && roll < 0.38) push('obsidian', x, y, 16);
    else if (region === 'coast' && roll < 0.24) push('palm', x, y, 13);
    else if (region === 'coast' && roll < 0.32) push('oak', x, y, 17);
    else if (roll < 0.14) push('rock', x, y, 14);
  }
  for (let i = 0; i < 2600; i++) {
    const x = rnd() * WORLD.w;
    const y = rnd() * WORLD.h;
    const region = regionAt(x, y);
    decals.push({
      kind: region === 'meadow' ? (rnd() < 0.5 ? 'flower' : 'grass')
        : region === 'snow' ? 'sparkle' : region === 'desert' ? 'pebble' : 'tuft',
      x, y, hue: rnd(), s: 0.7 + rnd() * 0.8,
    });
  }
  // Village houses and harbor huts, placed by hand so streets read clearly.
  const houses = [
    [1030, 1210, '#e4572e'], [1330, 1200, '#2e86ab'], [1010, 1440, '#f2b134'],
    [1360, 1450, '#7fb069'], [1180, 1120, '#bc4b51'], [940, 1330, '#5b8e7d'],
    [1430, 1320, '#e07a5f'], [470, 880, '#3d8bfd'], [660, 880, '#e4572e'], [560, 820, '#f2b134'],
  ];
  for (const [x, y, roof] of houses) push('house', x, y, 44, { roof, s: 1 });
  push('windmill', 1620, 940, 40, { s: 1 });
  push('castle', 2050, 520, 86, { s: 1 });
  push('lighthouse', 300, 1830, 34, { s: 1 });
  push('observatory', 2880, 380, 52, { s: 1 });
  push('mine', 2380, 2010, 56, { s: 1 });
  push('dock', 470, 1030, 30, { s: 1 });
  return { solids, decals };
}

// Star crystals for the collection quest, one per far corner of the vale.
export const CRYSTALS = [
  { x: 420, y: 520 }, { x: 1180, y: 420 }, { x: 2500, y: 760 },
  { x: 3050, y: 1900 }, { x: 820, y: 2180 },
];

// Beacons the courier relights, in quest order.
export const BEACONS = [
  { id: 'b1', x: 1620, y: 980 }, { id: 'b2', x: 2050, y: 560 },
  { id: 'b3', x: 2880, y: 420 }, { id: 'b4', x: 300, y: 1880 },
];

export const NPCS = [
  { id: 'mira', name: 'Mira', x: 1180, y: 1380, color: '#ff8fab', hat: '#7b2d8b' },
  { id: 'tomas', name: 'Tomas', x: 350, y: 1900, color: '#ffd166', hat: '#264653' },
  { id: 'wren', name: 'Wren', x: 1580, y: 1030, color: '#8ecae6', hat: '#606c38' },
  { id: 'sable', name: 'Sable', x: 2090, y: 640, color: '#c39bff', hat: '#22223b' },
  { id: 'oka', name: 'Oka', x: 2420, y: 2090, color: '#ff8c42', hat: '#5f0f40' },
];
