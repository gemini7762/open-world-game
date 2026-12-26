// Emberfall Vale — 6 Regions · 8 Landmarks · 5 Quests.
// Tower-defense courier: cross six regions on foot or by horse cart,
// deliver parcels, gather star crystals, relight four beacons — and
// raise arrow towers so Lv.1-10 monsters never reach Mira.

import { WORLD, LANDMARKS, NPCS, CRYSTALS, BEACONS, REGION_NAMES, regionAt, scatterWorld, mulberry32 } from './world.js';
import { paintTerrain, isWater } from './terrain.js';
import { QUESTS, questTarget } from './quests.js';
import { ensureAudio, toggleMute, sfx, musicTick } from './audio.js';
import {
  drawSolid, drawDecal, drawPerson, drawCart, drawSlime, drawCrystal,
  drawBeacon, panel, roundRect, drawMinimap, drawFullMap,
} from './render.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);
const shotMode = params.get('shot');

let vw = 1280;
let vh = 720;
function resize() {
  const dpr = Math.min(window.innerWidth < 900 ? 1.5 : 2, window.devicePixelRatio || 1);
  vw = window.innerWidth;
  vh = window.innerHeight;
  canvas.width = Math.round(vw * dpr);
  canvas.height = Math.round(vh * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

const { solids, decals } = scatterWorld();
const state = {
  terrain: paintTerrain(),
  mode: 'title', // title | play | dialog | map | win
  time: 0,
  dayT: 0.32, // 0 dawn .. 1 dusk, wraps through night
  weather: 'clear',
  weatherT: 0,
  player: {
    x: 1180, y: 1420, vx: 0, vy: 0, faceX: 1, faceY: 0, moving: false,
    hearts: 5, maxHearts: 5, stamina: 100, swing: 0, hurtT: 0, stepT: 0,
  },
  cart: { x: 1265, y: 1420, faceX: 1, moving: false, wheel: 0 },
  riding: false,
  questIndex: 0,
  questStage: 'talk', // talk | do | return
  dialog: null,
  crystals: CRYSTALS.map((c) => ({ ...c, taken: false })),
  beacons: BEACONS.map((b) => ({ ...b, lit: false })),
  slimes: [],
  particles: [],
  floaters: [],
  banner: null,
  region: 'meadow',
  discovered: new Set(['village']),
  kills: 0,
  orbitAngle: 0,
  orbitLevel: 1, // the courier starts with one orbiting blade; levels add more
  swiftLevel: 0,
  skills: [
    { type: 'orbit', x: 1300, y: 1520 }, { type: 'orbit', x: 760, y: 1320 },
    { type: 'orbit', x: 1560, y: 1120 }, { type: 'orbit', x: 1980, y: 840 },
    { type: 'orbit', x: 2520, y: 1180 }, { type: 'orbit', x: 2480, y: 1900 },
    { type: 'swift', x: 1020, y: 1640 }, { type: 'swift', x: 2140, y: 1500 },
    { type: 'heart', x: 620, y: 1560 }, { type: 'heart', x: 2860, y: 980 },
  ].map((s) => ({ ...s, taken: false, seed: Math.random() * 9 })),
  chestsOpened: 0,
  wood: 8, // starter timber: one chest + one tree from the first tower
  treesFelled: 0,
  fallingTrees: [],
  logs: [],
  // Four tower plots ringing the village centre (Mira's post office).
  towers: [
    { x: 968, y: 1168, built: false, level: 0, cd: 0 },
    { x: 1392, y: 1168, built: false, level: 0, cd: 0 },
    { x: 968, y: 1592, built: false, level: 0, cd: 0 },
    { x: 1392, y: 1592, built: false, level: 0, cd: 0 },
  ],
  arrows: [],
  rings: [], // ground shockwaves: kills, builds, upgrades
  slashes: [], // sword swing arcs
  shake: 0,
  hurtFlash: 0,
  shardsGot: 0,
  bossDown: false,
  chests: [
    [980, 1180], [430, 1720], [700, 1120], [1760, 860], [2200, 700],
    [2720, 560], [2900, 1560], [2240, 2180],
  ].map(([x, y], i) => ({ x, y, opened: false, wood: 6 + i * 2 })),
  shards: [],
  muted: false,
  startedAt: 0,
  playT: 0, // seconds since play began; paces the monster march
  waveWarned: false,
  waveSpawned: false,
  centerHp: 100,
  centerMaxHp: 100,
  centerHurtT: 0,
  centerLastHurt: -99,
};

const slimeRnd = mulberry32(4242);
const slimeColors = ['#7bd88a', '#6fc3df', '#f2a7c3', '#ffd166'];
for (let i = 0; i < 26; i++) {
  const x = 500 + slimeRnd() * 2700;
  const y = 300 + slimeRnd() * 2000;
  if (isWater(x, y)) continue;
  // Monster level 1-10: gentle near the village, deadly in the far wilds.
  const distHome = Math.hypot(x - 1180, y - 1420);
  const regionBonus = { meadow: 0, coast: 1, pine: 2, desert: 3, snow: 4, ember: 5 }[regionAt(x, y)] || 0;
  const level = Math.max(1, Math.min(10, 1 + Math.floor(distHome / 420) + regionBonus + (slimeRnd() < 0.3 ? 1 : 0)));
  const hp = 1 + Math.ceil(level * 0.9);
  state.slimes.push({
    x, y, homeX: x, homeY: y, hp, maxHp: hp, level, seed: slimeRnd() * 9,
    color: level >= 8 ? '#e4572e' : level >= 5 ? '#c39bff' : slimeColors[i % 4],
    flash: 0, hopT: slimeRnd() * 2, orbitCd: 0,
  });
}

// Ember shards: glowing collectibles sprinkled along the roads and wilds.
const shardRnd = mulberry32(777);
for (let i = 0; i < 90 && state.shards.length < 36; i++) {
  const x = 160 + shardRnd() * (WORLD.w - 320);
  const y = 160 + shardRnd() * (WORLD.h - 320);
  if (!isWater(x, y)) state.shards.push({ x, y, taken: false, seed: shardRnd() * 9 });
}
// The Slime King holds court in the Emberdeep Badlands: a proper mini-boss.
state.slimes.push({
  x: 2660, y: 2160, homeX: 2660, homeY: 2160, hp: 16, maxHp: 16, seed: 3.3,
  color: '#ff8c42', flash: 0, hopT: 0, boss: true, level: 10, orbitCd: 0,
});

const keys = new Set();
window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  ensureAudio();
  if (state.mode === 'over' && (k === 'enter' || k === ' ')) location.reload();
  else if (state.mode === 'title' && (k === 'enter' || k === ' ')) startGame();
  else if (state.mode === 'dialog' && (k === 'e' || k === 'enter' || k === ' ')) advanceDialog();
  else if (k === 'm') state.mode = state.mode === 'map' ? 'play' : 'map';
  else if (k === 'escape' && state.mode === 'map') state.mode = 'play';
  else if (k === 'e') interact();
  else if (k === 'f') toggleCart();
  else if (k === ' ' || k === 'j') swingSword();
  else if (k === 'n') state.muted = toggleMute();
  keys.add(k);
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
const joy = { active: false, id: null, sx: 0, sy: 0, dx: 0, dy: 0, moved: false, t0: 0 };
canvas.addEventListener('pointerdown', (e) => {
  ensureAudio();
  if (state.mode === 'over') { location.reload(); return; }
  if (state.mode === 'title') { startGame(); return; }
  if (state.mode === 'dialog') { advanceDialog(); return; }
  if (state.mode === 'map') { state.mode = 'play'; return; }
  // Tap the minimap (bottom-right) to open the full map. No on-screen buttons.
  if (e.clientX > vw - 216 && e.clientY > vh - 176) { state.mode = 'map'; return; }
  joy.active = true; joy.id = e.pointerId;
  joy.sx = e.clientX; joy.sy = e.clientY; joy.dx = 0; joy.dy = 0;
  joy.moved = false; joy.t0 = performance.now();
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (!joy.active || e.pointerId !== joy.id) return;
  joy.dx = e.clientX - joy.sx;
  joy.dy = e.clientY - joy.sy;
  if (Math.hypot(joy.dx, joy.dy) > 14) { joy.moved = true; state.clickTarget = null; }
});
function endPointer(e) {
  if (!joy.active || e.pointerId !== joy.id) return;
  joy.active = false; joy.dx = 0; joy.dy = 0;
  // A short tap (no drag) still walks to that point / swings up close.
  if (!joy.moved && performance.now() - joy.t0 < 350 && state.mode === 'play') {
    const cam = camera();
    const wx = e.clientX + cam.x;
    const wy = e.clientY + cam.y;
    const nearNpc = NPCS.some((n) => Math.hypot(n.x - state.player.x, n.y - state.player.y) < 96);
    const nearCart = Math.hypot(state.cart.x - state.player.x, state.cart.y - state.player.y) < 110;
    // Tap a built tower to upgrade it on the spot (deliberate spend).
    const tapTower = state.towers.find((tw) => tw.built && towerUpCost(tw) !== null
      && Math.hypot(wx - tw.x, wy - (tw.y - 70)) < 96
      && Math.hypot(tw.x - state.player.x, tw.y - state.player.y) < 340);
    if (tapTower && state.wood >= towerUpCost(tapTower)) upgradeTower(tapTower);
    else if (tapTower) floater(tapTower.x, tapTower.y - 190, `🪵 ${state.wood}/${towerUpCost(tapTower)}`, '#ffffff', 17);
    else if (nearNpc && Math.hypot(wx - state.player.x, wy - state.player.y) < 160) interact();
    else if (nearCart && Math.hypot(wx - state.cart.x, wy - state.cart.y) < 90) toggleCart();
    else if (Math.hypot(wx - state.player.x, wy - state.player.y) < 70) swingSword();
    else state.clickTarget = { x: wx, y: wy };
  }
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);

function startGame() {
  state.mode = 'play';
  state.startedAt = performance.now();
  // One clear job in the first seconds: defend Mira, build, deliver.
  showBanner('⚔ DEFEND MIRA!', '🏹 Chop wood → build towers · 📦 Deliver parcels', 5600);
  burst(state.player.x, state.player.y - 40, '#9be7ff', 30, { glow: true });
  ring(state.player.x, state.player.y + 10, 'rgba(155,231,255,0.8)', 110, 0.55, 6);
  sfx.quest();
}

function showBanner(title, sub, ms = 3400) {
  state.banner = { title, sub, born: state.time, until: state.time + ms };
}

// Wave 1: a warned, visible first assault so the tower loop clicks fast.
function spawnFirstWave() {
  const spots = [[1180, 560], [560, 1050], [1850, 1120], [900, 2050], [1620, 1980]];
  spots.forEach(([x, y], i) => {
    const level = 1 + (i % 2);
    const hp = 1 + Math.ceil(level * 0.9);
    state.slimes.push({
      x, y, homeX: x, homeY: y, hp, maxHp: hp, level, seed: i * 1.7,
      color: slimeColors[i % 4], flash: 0, hopT: 0, orbitCd: 0, marchNow: true,
    });
  });
}

function floater(x, y, text, color = '#ffe66d', size = 19) {
  state.floaters.push({
    x: x + (Math.random() - 0.5) * 14, y, text, color, size,
    drift: (Math.random() - 0.5) * 26, born: state.time,
  });
  if (state.floaters.length > 42) state.floaters.splice(0, state.floaters.length - 42);
}

function burst(x, y, color, n = 16, opt = {}) {
  const sp0 = opt.speed || 130;
  for (let i = 0; i < n; i++) {
    const a = opt.angle !== undefined
      ? opt.angle + (Math.random() - 0.5) * (opt.spread || 1.4)
      : Math.random() * Math.PI * 2;
    const sp = 40 + Math.random() * sp0;
    state.particles.push({
      x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (opt.lift ?? 50),
      life: 0.6 + Math.random() * 0.7, born: state.time, color,
      size: 2.5 + Math.random() * 4,
      spark: !!opt.spark, glow: !!opt.glow,
    });
  }
  // Hard cap keeps phones smooth even in a big swarm fight.
  if (state.particles.length > 430) state.particles.splice(0, state.particles.length - 430);
}

// Expanding ground ellipse: the readable "thump" under big moments.
function ring(x, y, color, r1 = 90, life = 0.45, width = 5) {
  state.rings.push({ x, y, color, r1, life, width, born: state.time });
  if (state.rings.length > 24) state.rings.shift();
}

function addShake(amount) {
  state.shake = Math.min(11, Math.max(state.shake, amount));
}

let camX = null;
let camY = null;
function camera() {
  const p = state.player;
  const lookX = p.faceX * 60;
  const lookY = p.faceY * 40;
  const tx = Math.max(0, Math.min(WORLD.w - vw, p.x - vw / 2 + lookX));
  const ty = Math.max(0, Math.min(WORLD.h - vh, p.y - vh / 2 + lookY));
  if (camX === null || Math.hypot(tx - camX, ty - camY) > 900) { camX = tx; camY = ty; }
  else { camX += (tx - camX) * 0.12; camY += (ty - camY) * 0.12; }
  return { x: camX, y: camY };
}

function collides(x, y, r) {
  if (x < 40 || y < 40 || x > WORLD.w - 40 || y > WORLD.h - 40) return true;
  if (isWater(x, y)) return true;
  for (const o of solids) {
    if (o.dead) continue; // felled trees / stumps never block the path
    if (Math.abs(o.x - x) > 130 || Math.abs(o.y - y) > 130) continue;
    if (Math.hypot(o.x - x, o.y - y) < o.r + r) return true;
  }
  return false;
}

function currentQuest() {
  return QUESTS[state.questIndex] || null;
}

function questObjective() {
  const q = currentQuest();
  if (!q) return null;
  if (state.questStage === 'talk') {
    const npc = NPCS.find((n) => n.id === q.giver);
    return { x: npc.x, y: npc.y, label: npc.name };
  }
  return questTarget(q, state);
}

function interact() {
  if (state.mode !== 'play') return;
  const p = state.player;
  const q = currentQuest();
  // Talk to the quest giver, or hand in at the destination NPC.
  for (const npc of NPCS) {
    if (Math.hypot(npc.x - p.x, npc.y - p.y) > 86) continue;
    if (q && state.questStage === 'talk' && npc.id === q.giver) {
      state.dialog = { npc, lines: q.dialog, index: 0, then: 'accept' };
      state.mode = 'dialog';
      return;
    }
    if (q && state.questStage === 'do' && q.target
      && Math.hypot(q.target.x - npc.x, q.target.y - npc.y) < 120) {
      state.dialog = { npc, lines: [q.done], index: 0, then: 'complete' };
      state.mode = 'dialog';
      return;
    }
    const smallTalk = {
      mira: 'Mira: "Every road starts at my post office."',
      tomas: 'Tomas: "Bright light tonight."',
      wren: 'Wren: "The mill never sleeps."',
      sable: 'Sable: "The dunes move. Twice-charted."',
      oka: 'Oka: "Ember gems warm the pocket."',
    };
    state.dialog = { npc, lines: [smallTalk[npc.id]], index: 0, then: null };
    state.mode = 'dialog';
    return;
  }
  // Upgrade a tower by hand (may spend into the auto-upgrade reserve).
  for (const tw of state.towers) {
    if (tw.built && towerUpCost(tw) !== null && Math.hypot(tw.x - p.x, tw.y - p.y) < 110) {
      if (!upgradeTower(tw)) floater(tw.x, tw.y - 190, `🪵 ${state.wood}/${towerUpCost(tw)}`, '#ffffff', 17);
      return;
    }
  }
  // Open a treasure chest.
  for (const c of state.chests) {
    if (!c.opened && Math.hypot(c.x - p.x, c.y - p.y) < 84) {
      c.opened = true;
      state.chestsOpened++;
      state.wood += c.wood;
      if (p.hearts < p.maxHearts) p.hearts++;
      burst(c.x, c.y - 30, '#ffe66d', 36);
      floater(c.x, c.y - 84, `🪵 +${c.wood}  ♥ +1`, '#ffe66d');
      sfx.fanfare();
      if (state.chestsOpened === 1) showBanner('▣ First chest!', '');
      else if (state.chestsOpened === state.chests.length) showBanner('🏆 All chests!', '');
      return;
    }
  }
  // Light a beacon.
  for (const b of state.beacons) {
    if (!b.lit && Math.hypot(b.x - p.x, b.y - p.y) < 92) {
      if (q && q.id === 'beacons' && state.questStage === 'do') {
        b.lit = true;
        burst(b.x, b.y - 84, '#ffb454', 34);
        sfx.beacon();
        const lit = state.beacons.filter((x) => x.lit).length;
        floater(b.x, b.y - 130, `🔥 ${lit}/4`, '#ffb454');
        if (lit === 4) completeQuest();
      } else {
        floater(b.x, b.y - 110, '★ first!', '#cfe8ff');
      }
      return;
    }
  }
}

function advanceDialog() {
  const d = state.dialog;
  if (!d) { state.mode = 'play'; return; }
  d.index++;
  sfx.pop();
  if (d.index < d.lines.length) return;
  const then = d.then;
  state.dialog = null;
  state.mode = 'play';
  if (then === 'accept') {
    state.questStage = 'do';
    showBanner(currentQuest().title, currentQuest().brief);
    sfx.quest();
  } else if (then === 'complete') {
    completeQuest();
  }
}

function completeQuest() {
  const q = currentQuest();
  if (!q) return;
  state.wood += q.wood || 0;
  floater(state.player.x, state.player.y - 80, `🪵 +${q.wood || 0}`, '#ffd9a8');
  burst(state.player.x, state.player.y - 40, '#ffe66d', 26);
  sfx.fanfare();
  state.questIndex++;
  state.questStage = 'talk';
  const next = currentQuest();
  if (next) {
    const npc = NPCS.find((n) => n.id === next.giver);
    showBanner('✓ Quest done!', '');
  } else {
    state.mode = 'win';
    for (let i = 0; i < 5; i++) {
      setTimeout(() => burst(
        state.player.x + (Math.random() - 0.5) * 500,
        state.player.y - 160 - Math.random() * 160,
        ['#ff8fab', '#ffe66d', '#9be7ff', '#7bd88a'][i % 4], 40,
      ), i * 260);
    }
  }
}

function toggleCart() {
  if (state.mode !== 'play') return;
  const p = state.player;
  if (state.riding) {
    state.riding = false;
    p.x = state.cart.x + 46;
    p.y = state.cart.y + 26;
    floater(p.x, p.y - 70, '🚶', '#ffffff');
  } else if (Math.hypot(state.cart.x - p.x, state.cart.y - p.y) < 110) {
    state.riding = true;
    state.clickTarget = null;
    floater(p.x, p.y - 80, '🐴!', '#ffe66d');
    sfx.hoof();
  } else {
    floater(p.x, p.y - 70, '🐴 ★ village', '#cfe8ff');
  }
}

function damageSlime(s, kx, ky, dmg = 1) {
  s.hp -= dmg;
  s.flash = 0.18;
  s.squashT = 0.2; // jelly squash on every hit
  const resist = s.boss ? 0.22 : 1;
  // Knockback as decaying velocity: the body slides and settles,
  // instead of teleporting a few pixels.
  s.kx = (s.kx || 0) + kx * 7.5 * resist;
  s.ky = (s.ky || 0) + ky * 7.5 * resist;
  s.x += kx * 0.35 * resist;
  s.y += ky * 0.35 * resist;
  const hitAng = Math.atan2(ky, kx);
  burst(s.x, s.y - 12, s.color, s.boss ? 18 : 9);
  burst(s.x, s.y - 14, '#fff3c4', 5 + dmg * 2, { spark: true, glow: true, angle: hitAng, spread: 1.7, speed: 230, lift: 10 });
  floater(s.x, s.y - (s.boss ? 92 : 52), `-${dmg}`,
    dmg >= 4 ? '#ffd166' : dmg >= 3 ? '#ffe9a8' : '#ffffff', 17 + dmg * 3.5);
  if (s.hp <= 0) {
    s.dead = true;
    state.hitstop = Math.max(state.hitstop || 0, s.boss ? 0.11 : 0.04);
    addShake(s.boss ? 10 : 3.2);
    ring(s.x, s.y + 8, s.boss ? 'rgba(255,170,80,0.9)' : 'rgba(255,240,190,0.8)', s.boss ? 170 : 84, 0.5, s.boss ? 8 : 5);
    sfx.kill();
    state.kills++;
    const loot = s.boss ? 12 : 1 + Math.floor((s.level || 1) / 4);
    state.wood += loot;
    floater(s.x, s.y - 54, `🪵 +${loot}`, '#ffd9a8');
    if (!s.boss && Math.random() < 0.07 + (s.level || 1) * 0.022) {
      const types = ['orbit', 'orbit', 'swift', 'heart'];
      state.skills.push({
        type: types[Math.floor(Math.random() * types.length)],
        x: s.x, y: s.y, taken: false, seed: Math.random() * 9, drop: true,
      });
      floater(s.x, s.y - 84, '✦ Skill!', '#9be7ff');
    }
    burst(s.x, s.y - 20, '#ffe66d', s.boss ? 60 : 14, { glow: true });
    // Soul wisps drifting up from the splat.
    burst(s.x, s.y - 16, 'rgba(190,240,255,0.9)', s.boss ? 22 : 7, { glow: true, speed: 34, lift: 95 });
    if (s.boss && !state.bossDown) {
      state.bossDown = true;
      state.player.hearts = Math.min(state.player.maxHearts, state.player.hearts + 2);
      showBanner('👑 Slime King down!', '🪵 +12  ♥ +2');
      sfx.fanfare();
    }
  } else sfx.hit(dmg);
}

const TREE_KINDS = new Set(['pine', 'snowpine', 'oak', 'birch', 'palm', 'bush', 'cactus']);
function damageTree(o, kx, ky) {
  if (o.dead || (o.chopCd || 0) > state.time) return;
  o.chopCd = state.time + 420;
  o.hp = (o.hp === undefined ? 3 : o.hp) - 1;
  o.shakeBorn = state.time; // canopy shudders with each chop
  burst(o.x, o.y - 40, '#8fce62', 9);
  burst(o.x, o.y - 26, '#d9a05b', 7, { spark: true, angle: Math.atan2(ky, kx), spread: 1.5, speed: 190, lift: 20 });
  sfx.chop();
  if (o.hp > 0) return;
  o.dead = true; // felled for good: a stump stays where the tree stood
  sfx.fell();
  addShake(2.6);
  ring(o.x, o.y + 6, 'rgba(217,185,138,0.75)', 96, 0.5, 5);
  state.treesFelled++;
  state.fallingTrees.push({ o, born: state.time, dir: kx >= 0 ? 1 : -1 });
  const logs = 2 + Math.floor(Math.random() * 3);
  for (let i = 0; i < logs; i++) {
    state.logs.push({
      x: o.x + (Math.random() - 0.5) * 90, y: o.y + 14 + (Math.random() - 0.5) * 50,
      taken: false, seed: Math.random() * 9,
    });
  }
  floater(o.x, o.y - 92, `🪵 ×${logs}`, '#ffd9a8');
  burst(o.x, o.y - 30, '#b98355', 26);
  const roll = Math.random();
  if (roll < 0.07) {
    state.skills.push({ type: 'orbit', x: o.x, y: o.y + 20, taken: false, seed: Math.random() * 9, drop: true });
    floater(o.x, o.y - 120, '✦ Skill!', '#9be7ff');
  } else if (roll < 0.16 && state.player.hearts < state.player.maxHearts) {
    state.player.hearts++;
    floater(o.x, o.y - 120, '♥ +1', '#ff8fab');
  }
  if (state.treesFelled === 10) showBanner('🪓 10 trees!', '🏹 🪵 20');
}

// Star-ring blades: glowing weapons that orbit the courier on their own,
// slicing any slime they sweep through. One more blade per quest done.
function orbitBlades() { return state.orbitLevel; } // Lv1=1 blade, Lv2=2, ...
function orbitRadius() { return 74 + state.orbitLevel * 6; }
function orbitSpeed() { return 1.35 + state.orbitLevel * 0.3; } // rad/s, a little faster each level
function learnSkill(type) {
  const p = state.player;
  if (type === 'orbit') {
    if (state.orbitLevel >= 6) { p.hearts = Math.min(p.maxHearts, p.hearts + 2); floater(p.x, p.y - 90, '⚔ MAX  ♥ +2', '#ffe66d'); return; }
    state.orbitLevel++;
    burst(p.x, p.y - 30, '#9be7ff', 44);
    showBanner(
      state.orbitLevel === 1 ? '⚔ Orbit Sword!' : `⚔ Lv.${state.orbitLevel}!`,
      `⚔ ×${state.orbitLevel}`,
    );
    sfx.fanfare();
  } else if (type === 'swift') {
    state.swiftLevel = Math.min(3, state.swiftLevel + 1);
    burst(p.x, p.y - 20, '#7bd88a', 30);
    showBanner('👢 Swift Boots!', `Lv.${state.swiftLevel}`);
    sfx.pickup();
  } else {
    p.hearts = Math.min(p.maxHearts, p.hearts + 2);
    burst(p.x, p.y - 30, '#ff8fab', 30);
    showBanner('♥ +2', '');
    sfx.pickup();
  }
}

// Position of sword i: a plain ring around the player, nothing else.
// The swords only circle the player; monsters walk into them at their peril.
function orbitBladePos(i) {
  const p = state.player;
  const n = orbitBlades();
  const r = orbitRadius();
  const a = state.orbitAngle + (i / n) * Math.PI * 2;
  return {
    a, stretch: 1, leanX: 0, leanY: 0, r,
    x: p.x + Math.cos(a) * r,
    y: p.y - 18 + Math.sin(a) * r * 0.62,
  };
}

const CENTER = { x: 1180, y: 1380 }; // Mira at the post office: defend her
const TOWER_COST = 20;
// Arrow towers level up with wood: Lv.1 build, then two upgrades.
// Range, fire rate, damage and arrow speed all climb; Lv.3 is the cap.
// Costs sit between a sword forge (12) and a new tower (20) so the
// wood economy never starves: build 20 -> Lv.2 15 -> Lv.3 25.
const TOWER_MAX = 3;
const TOWER_STATS = [
  null,
  { range: 470, cd: 0.55, dmg: 2, speed: 680 },
  { range: 550, cd: 0.42, dmg: 3, speed: 770 },
  { range: 635, cd: 0.32, dmg: 4, speed: 860 },
];
const TOWER_UP_COST = [0, 0, 15, 25]; // index = level being bought
const TOWER_H = [0, 1, 1.24, 1.5]; // tower body height per level
function towerStats(tw) { return TOWER_STATS[tw.level || 1]; }
function towerMuzzleY(tw) { return tw.y - 96 * TOWER_H[tw.level || 1]; }
function towerUpCost(tw) {
  return tw.built && tw.level < TOWER_MAX ? TOWER_UP_COST[tw.level + 1] : null;
}
// Wood the auto-upgrade must leave untouched: the next unbuilt tower
// plot first, then the next orbit-sword forge. Tapping a tower (or E)
// is a deliberate choice and may spend into that reserve.
function woodReserve() {
  let r = state.towers.some((tw) => !tw.built) ? TOWER_COST : 0;
  if (state.orbitLevel >= 1 && state.orbitLevel < 6) r += 12;
  return r;
}
function buildTower(tw) {
  tw.built = true;
  tw.level = 1;
  tw.lastUp = state.time;
  state.wood -= TOWER_COST;
  burst(tw.x, tw.y - 50, '#ffd9a8', 44);
  burst(tw.x, tw.y - 70, '#ffe9a8', 18, { glow: true, speed: 90 });
  ring(tw.x, tw.y + 10, 'rgba(255,217,168,0.85)', 120, 0.55, 6);
  addShake(3);
  floater(tw.x, tw.y - 180, '🏹 Lv.1', '#ffe9a8', 23);
  showBanner('🏹 Tower built!', '🪵 -20');
  sfx.build();
}
function upgradeTower(tw) {
  const cost = towerUpCost(tw);
  if (cost === null || state.wood < cost) return false;
  state.wood -= cost;
  tw.level++;
  tw.lastUp = state.time;
  tw.cd = Math.min(tw.cd, 0.15); // celebrate with a quick next shot
  const topY = tw.y - 150 * TOWER_H[tw.level];
  burst(tw.x, tw.y - 60, '#ffd9a8', 40);
  burst(tw.x, topY + 30, tw.level >= 3 ? '#ffd166' : '#9be7ff', 30, { glow: true, speed: 150 });
  ring(tw.x, tw.y + 10, tw.level >= 3 ? 'rgba(255,209,102,0.95)' : 'rgba(155,231,255,0.85)', 140, 0.6, 7);
  addShake(3.6);
  state.hitstop = Math.max(state.hitstop || 0, 0.05);
  floater(tw.x, topY - 26, `⬆ Lv.${tw.level}`, tw.level >= 3 ? '#ffd166' : '#9be7ff', 26);
  showBanner(`🏹 Lv.${tw.level}!`, `🪵 -${cost}`);
  sfx.upgrade(tw.level);
  return true;
}
function updateTowers(dt) {
  const p = state.player;
  for (const tw of state.towers) {
    const nearPlayer = Math.hypot(tw.x - p.x, tw.y - p.y) < 84;
    if (!tw.built) {
      // Walk onto the plot with enough wood and it builds itself.
      if (nearPlayer && state.wood >= TOWER_COST) buildTower(tw);
      continue;
    }
    // Walk up to a built tower and it upgrades itself — but only from
    // surplus wood, so it never eats the next tower plot or sword forge.
    // A short pause after each step lets the player see it grow.
    const cost = towerUpCost(tw);
    if (cost !== null && nearPlayer && state.time - (tw.lastUp || 0) > 900
      && state.wood >= cost + woodReserve()) {
      upgradeTower(tw);
    }
    const st = towerStats(tw);
    const muzzleY = towerMuzzleY(tw);
    tw.cd -= dt;
    tw.recoil = Math.max(0, (tw.recoil || 0) - dt * 6);
    // Auto-attack: always track the most dangerous slime in range —
    // the one closest to Mira at the centre — and keep the bow aimed at it.
    let best = null;
    let bestScore = Infinity;
    for (const s of state.slimes) {
      const dTower = Math.hypot(s.x - tw.x, s.y - tw.y);
      if (dTower > st.range) continue;
      const score = Math.hypot(s.x - CENTER.x, s.y - CENTER.y) + dTower * 0.3;
      if (score < bestScore) { bestScore = score; best = s; }
    }
    tw.target = best;
    if (best) {
      const want = Math.atan2(best.y - 14 - muzzleY, best.x - tw.x);
      let diff = want - (tw.aim ?? want);
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      tw.aim = (tw.aim ?? want) + diff * Math.min(1, dt * 10);
    }
    if (best && tw.cd <= 0) {
      tw.cd = st.cd;
      tw.recoil = 1;
      const dx = best.x - tw.x;
      const dy = best.y - 14 - muzzleY;
      const d = Math.hypot(dx, dy) || 1;
      state.arrows.push({
        x: tw.x, y: muzzleY, vx: (dx / d) * st.speed, vy: (dy / d) * st.speed,
        target: best, life: 1.4, dmg: st.dmg, speed: st.speed, lv: tw.level,
      });
      burst(tw.x + Math.cos(tw.aim) * 26, muzzleY + Math.sin(tw.aim) * 26,
        tw.level >= 3 ? '#ffd166' : '#ffe9a8', 5, { glow: true, speed: 70 });
      sfx.shoot(tw.level);
    }
  }
  for (const ar of state.arrows) {
    ar.life -= dt;
    if (ar.target && !ar.target.dead) {
      const dx = ar.target.x - ar.x;
      const dy = ar.target.y - 12 - ar.y;
      const d = Math.hypot(dx, dy) || 1;
      ar.vx += ((dx / d) * ar.speed - ar.vx) * Math.min(1, dt * 8);
      ar.vy += ((dy / d) * ar.speed - ar.vy) * Math.min(1, dt * 8);
      if (d < (ar.target.boss ? 58 : 36)) {
        ar.life = 0;
        burst(ar.x, ar.y, ar.lv >= 3 ? '#ffd166' : '#ffe9a8', 8 + ar.dmg * 3,
          { spark: true, glow: true, angle: Math.atan2(ar.vy, ar.vx), spread: 1.9, speed: 240, lift: 8 });
        ring(ar.target.x, ar.target.y + 8, 'rgba(255,233,168,0.55)', 46 + ar.dmg * 8, 0.32, 4);
        damageSlime(ar.target, ar.vx * 0.055, ar.vy * 0.035, ar.dmg);
      }
    }
    ar.x += ar.vx * dt;
    ar.y += ar.vy * dt;
    state.particles.push({
      x: ar.x, y: ar.y, vx: -ar.vx * 0.05, vy: -ar.vy * 0.05,
      life: 0.28, born: state.time,
      color: ar.lv >= 3 ? 'rgba(255,209,102,0.9)' : ar.lv === 2 ? 'rgba(155,231,255,0.85)' : 'rgba(255,233,168,0.85)',
      size: 2.6 + ar.lv * 0.7, glow: true,
    });
  }
  state.arrows = state.arrows.filter((a) => a.life > 0);
  state.slimes = state.slimes.filter((s) => !s.dead);
}

function updateOrbit(dt) {
  const p = state.player;
  const n = orbitBlades();
  if (n === 0) return;
  // Swords circle the player at a steady pace, a little faster each level.
  state.orbitAngle += dt * orbitSpeed();
  const r = orbitRadius();
  for (const s of state.slimes) {
    s.orbitCd = Math.max(0, (s.orbitCd || 0) - dt);
    if (s.orbitCd > 0 || s.dead) continue;
    for (let i = 0; i < n; i++) {
      const bp = orbitBladePos(i);
      const a = bp.a;
      const bx = bp.x;
      const by = bp.y;
      const hitR = s.boss ? 62 : 40;
      if (Math.hypot(s.x - bx, s.y - 8 - by) < hitR) {
        s.orbitCd = 0.45;
        damageSlime(s, -Math.sin(a) * 46 + Math.cos(a) * 18, Math.cos(a) * 30 + Math.sin(a) * 12, state.orbitLevel >= 4 ? 2 : 1);
        break;
      }
    }
  }
  state.slimes = state.slimes.filter((s) => !s.dead);
  for (const o of solids) {
    if (o.dead || !TREE_KINDS.has(o.kind)) continue;
    if (Math.abs(o.x - p.x) > r + 90 || Math.abs(o.y - p.y) > r + 90) continue;
    for (let i = 0; i < n; i++) {
      const bp = orbitBladePos(i);
      if (Math.hypot(o.x - bp.x, o.y - 24 - bp.y) < 46) {
        damageTree(o, Math.cos(bp.a), Math.sin(bp.a));
        break;
      }
    }
  }
}

function swingSword() {
  if (state.mode !== 'play' || state.riding) return;
  const p = state.player;
  if (p.swing > 0.35) return;
  p.swing = 1;
  sfx.swing();
  state.slashes.push({ x: p.x, y: p.y - 16, ang: Math.atan2(p.faceY, p.faceX), born: state.time });
  for (const s of state.slimes) {
    if (Math.hypot(s.x - p.x, s.y - p.y) < (s.boss ? 130 : 92)) {
      damageSlime(s, p.faceX * 40, p.faceY * 28);
    }
  }
  state.slimes = state.slimes.filter((s) => !s.dead);
  for (const o of solids) {
    if (!o.dead && TREE_KINDS.has(o.kind) && Math.hypot(o.x - p.x, o.y - p.y) < 96) {
      damageTree(o, p.faceX, p.faceY);
    }
  }
}

function update(dt) {
  state.time += dt * 1000;
  state.fallingTrees = state.fallingTrees.filter((f) => state.time - f.born < 1100);
  const p = state.player;
  state.dayT = (state.dayT + dt / 240) % 1;
  state.weatherT -= dt;
  if (state.weatherT <= 0) {
    state.weatherT = 26 + Math.random() * 30;
    state.weather = Math.random() < 0.3 ? 'rain' : 'clear';
  }
  if (state.mode === 'play') {
    state.playT += dt;
    if (!state.waveWarned && state.playT > 16) {
      state.waveWarned = true;
      showBanner('⚠ MONSTERS INCOMING!', '🏹 First tower: 20 wood — chop fast!', 4600);
      ring(CENTER.x, CENTER.y + 10, 'rgba(255,93,93,0.85)', 150, 0.7, 7);
      sfx.hurt();
    }
    if (!state.waveSpawned && state.playT > 27) {
      state.waveSpawned = true;
      spawnFirstWave();
      floater(CENTER.x, CENTER.y - 120, '👾 Wave 1!', '#ff9d7a', 24);
    }
    state.centerHurtT = Math.max(0, state.centerHurtT - dt);
    if (state.playT - state.centerLastHurt > 8 && state.centerHp > 0) {
      state.centerHp = Math.min(state.centerMaxHp, state.centerHp + dt * 1.4);
    }
    let ax = 0;
    let ay = 0;
    if (keys.has('a') || keys.has('arrowleft')) ax -= 1;
    if (keys.has('d') || keys.has('arrowright')) ax += 1;
    if (keys.has('w') || keys.has('arrowup')) ay -= 1;
    if (keys.has('s') || keys.has('arrowdown')) ay += 1;
    if (ax === 0 && ay === 0 && joy.active && joy.moved) {
      const jd = Math.hypot(joy.dx, joy.dy);
      if (jd > 14) { ax = joy.dx; ay = joy.dy; }
    }
    if (ax === 0 && ay === 0 && state.clickTarget) {
      const dx = state.clickTarget.x - p.x;
      const dy = state.clickTarget.y - p.y;
      if (Math.hypot(dx, dy) < 18) state.clickTarget = null;
      else { ax = dx; ay = dy; }
    }
    // Steer gently around obstacles ahead instead of bumping and sticking:
    // probe a point in front; if blocked, rotate the wanted direction to
    // whichever side is free, more rotation the closer the obstacle is.
    if ((ax !== 0 || ay !== 0) && !state.riding) {
      const dl = Math.hypot(ax, ay) || 1;
      const ux = ax / dl;
      const uy = ay / dl;
      const r0 = 15;
      for (const probe of [46, 34]) {
        if (collides(p.x + ux * probe, p.y + uy * probe, r0)) {
          for (const ang of [0.7, -0.7, 1.25, -1.25]) {
            const ca = Math.cos(ang);
            const sa = Math.sin(ang);
            const rx = ux * ca - uy * sa;
            const ry = ux * sa + uy * ca;
            if (!collides(p.x + rx * probe, p.y + ry * probe, r0)) { ax = rx; ay = ry; break; }
          }
          break;
        }
      }
    }
    const len = Math.hypot(ax, ay) || 1;
    const sprint = (keys.has('shift')) && p.stamina > 1 && !state.riding;
    const speed = (state.riding ? 430 : sprint ? 330 : 215) * (1 + state.swiftLevel * 0.12);
    // Ease velocity toward the wanted direction: no instant start/stop jerk.
    const wantX = (ax / len) * speed * (ax !== 0 || ay !== 0 ? 1 : 0);
    const wantY = (ay / len) * speed * (ax !== 0 || ay !== 0 ? 1 : 0);
    const ease = 1 - Math.exp(-10 * dt);
    p.vx += (wantX - p.vx) * ease;
    p.vy += (wantY - p.vy) * ease;
    if (Math.abs(p.vx) < 2) p.vx = 0;
    if (Math.abs(p.vy) < 2) p.vy = 0;
    p.moving = Math.hypot(p.vx, p.vy) > 12;
    if (p.moving) {
      const vl = Math.hypot(p.vx, p.vy) || 1;
      p.faceX = p.vx / vl;
      p.faceY = p.vy / vl;
      const r = state.riding ? 30 : 15;
      const stepX = p.vx * dt;
      const stepY = p.vy * dt;
      const ox = p.x;
      const oy = p.y;
      if (!collides(p.x + stepX, p.y + stepY, r)) { p.x += stepX; p.y += stepY; }
      else if (!collides(p.x + stepX, p.y, r)) p.x += stepX;
      else if (!collides(p.x, p.y + stepY, r)) p.y += stepY;
      else {
        // Slide tangentially around whatever is blocking instead of sticking.
        const txv = -stepY;
        const tyv = stepX;
        if (!collides(p.x + txv, p.y + tyv, r)) { p.x += txv; p.y += tyv; }
        else if (!collides(p.x - txv, p.y - tyv, r)) { p.x -= txv; p.y -= tyv; }
      }
      // Tap-to-walk got wedged on an obstacle: steer around, then give up cleanly.
      if (state.clickTarget && Math.hypot(p.x - ox, p.y - oy) < speed * dt * 0.25) {
        p.stuckT = (p.stuckT || 0) + dt;
        if (p.stuckT > 0.5) {
          const dx = state.clickTarget.x - p.x;
          const dy = state.clickTarget.y - p.y;
          const dl = Math.hypot(dx, dy) || 1;
          state.clickTarget = { x: p.x - (dy / dl) * 190, y: p.y + (dx / dl) * 190 };
          p.stuckT = -1.2;
        }
      } else p.stuckT = 0;
      if (sprint) p.stamina = Math.max(0, p.stamina - dt * 26);
      p.stepT -= dt;
      if (p.stepT <= 0) {
        p.stepT = state.riding ? 0.24 : 0.34;
        if (state.riding) sfx.hoof(); else sfx.step();
        state.particles.push({
          x: p.x + (Math.random() - 0.5) * 22, y: p.y + 14,
          vx: -p.faceX * 22, vy: -14, life: 0.5, born: state.time,
          color: 'rgba(230,215,180,0.8)', size: 3.5,
        });
      }
    } else {
      p.stamina = Math.min(100, p.stamina + dt * 20);
    }
    if (state.riding) {
      state.cart.x = p.x;
      state.cart.y = p.y + 6;
      state.cart.faceX = p.faceX || state.cart.faceX;
      state.cart.moving = p.moving;
      if (p.moving) state.cart.wheel += dt * 7 * Math.sign(p.faceX || 1);
    }
    updateOrbit(dt);
    updateTowers(dt);
    for (const sk of state.skills) {
      if (!sk.taken && Math.hypot(sk.x - p.x, sk.y - p.y) < 52) {
        sk.taken = true;
        learnSkill(sk.type);
      }
    }
    for (const log of state.logs) {
      if (!log.taken && Math.hypot(log.x - p.x, log.y - p.y) < 48) {
        log.taken = true;
        state.wood++;
        floater(log.x, log.y - 44, '+1', '#ffd9a8');
        sfx.pickup();
        const reserve = state.towers.some((tw) => !tw.built) ? TOWER_COST : 0;
        if (state.wood >= 12 + reserve && state.orbitLevel >= 1 && state.orbitLevel < 6) {
          state.wood -= 12;
          showBanner('🔥 ⚔ +1', '🪵 -12');
          learnSkill('orbit');
        } else if (state.wood === 12 && state.orbitLevel === 0) {
          showBanner('🪵 12', '⚔ first!');
        }
      }
    }
    for (const sh of state.shards) {
      if (!sh.taken && Math.hypot(sh.x - p.x, sh.y - p.y) < 46) {
        sh.taken = true;
        state.shardsGot++;
        burst(sh.x, sh.y - 16, '#ffb454', 10);
        floater(sh.x, sh.y - 52, `✦ ${state.shardsGot}/${state.shards.length}`, '#ffb454');
        sfx.pickup();
        if (state.shardsGot === 10) showBanner('✦ ×10!', '');
        if (state.shardsGot === state.shards.length) showBanner('🏆 All shards!', '');
      }
    }
    p.swing = Math.max(0, p.swing - dt * 3.4);
    p.hurtT = Math.max(0, p.hurtT - dt);

    // Region banner and landmark discovery.
    const region = regionAt(p.x, p.y);
    if (region !== state.region) {
      state.region = region;
      showBanner(REGION_NAMES[region], '');
    }
    for (const l of LANDMARKS) {
      if (!state.discovered.has(l.id) && Math.hypot(l.x - p.x, l.y - p.y) < 240) {
        state.discovered.add(l.id);
        floater(l.x, l.y - 120, `📍 ${l.name}`, l.color);
        sfx.pickup();
      }
    }
    // Crystal pickup.
    for (const c of state.crystals) {
      if (!c.taken && Math.hypot(c.x - p.x, c.y - p.y) < 56) {
        const q = currentQuest();
        if (q && q.id === 'crystals' && state.questStage === 'do') {
          c.taken = true;
          burst(c.x, c.y - 30, '#9be7ff', 30);
          sfx.pickup();
          const got = state.crystals.filter((x) => x.taken).length;
          floater(c.x, c.y - 90, `★ ${got}/5`, '#9be7ff');
          if (got === 5) {
            state.dialog = {
              npc: NPCS.find((n) => n.id === 'tomas'),
              lines: [q.done], index: 0, then: 'complete',
            };
            state.mode = 'dialog';
          }
        } else {
          floater(c.x, c.y - 90, '★', '#9be7ff');
        }
      }
    }
    // Slimes: chase the courier up close; otherwise march on the village
    // centre and chew on Mira. Paced so the village is not flooded at
    // once — low levels first, high levels lumber in minutes later.
    for (const s of state.slimes) {
      s.flash = Math.max(0, s.flash - dt);
      s.squashT = Math.max(0, (s.squashT || 0) - dt);
      // Knockback slide with friction.
      if (s.kx || s.ky) {
        const nx = s.x + s.kx * dt;
        const ny = s.y + s.ky * dt;
        if (!isWater(nx, ny)) { s.x = nx; s.y = ny; }
        const decay = Math.exp(-7 * dt);
        s.kx *= decay; s.ky *= decay;
        if (Math.abs(s.kx) < 4) s.kx = 0;
        if (Math.abs(s.ky) < 4) s.ky = 0;
      }
      s.hopT -= dt;
      s.npcCd = Math.max(0, (s.npcCd || 0) - dt);
      const dist = Math.hypot(p.x - s.x, p.y - s.y);
      const distCenter = Math.hypot(CENTER.x - s.x, CENTER.y - s.y);
      const chasePlayer = dist < (s.boss ? 460 : 340);
      const marchAt = 30 + ((s.level || 1) - 1) * 22;
      const marchCenter = !chasePlayer && (s.marchNow || state.playT > marchAt) && distCenter < 1750;
      if (marchCenter && distCenter < 72 && state.centerHp > 0) {
        // At the post office: bite Mira.
        if (s.npcCd <= 0) {
          s.npcCd = 1.15;
          const dmg = s.boss ? 6 : 1 + Math.floor((s.level || 1) / 3);
          state.centerHp -= dmg;
          state.centerHurtT = 0.45;
          state.centerLastHurt = state.playT;
          floater(CENTER.x, CENTER.y - 96, `-${dmg}`, '#ff5d5d', 22);
          burst(CENTER.x, CENTER.y - 40, '#ff8fab', 10);
          ring(CENTER.x, CENTER.y + 8, 'rgba(255,93,93,0.7)', 78, 0.4, 5);
          addShake(4.5);
          sfx.hurt();
          if (state.centerHp <= 0) {
            state.centerHp = 0;
            state.mode = 'over';
            burst(CENTER.x, CENTER.y - 50, '#ff5d5d', 60);
          }
        }
      } else if (s.hopT <= 0) {
        s.hopT = Math.max(0.32, 0.85 - (s.level || 1) * 0.05) + Math.random() * 0.7;
        let tx;
        let ty;
        let hopScale = 1;
        if (chasePlayer) { tx = p.x; ty = p.y; }
        else if (marchCenter) { tx = CENTER.x; ty = CENTER.y; hopScale = 0.5; }
        else { tx = s.homeX + (Math.random() - 0.5) * 220; ty = s.homeY + (Math.random() - 0.5) * 220; }
        const d = Math.hypot(tx - s.x, ty - s.y) || 1;
        const hop = (38 + (s.level || 1) * 4.5) * hopScale;
        const nx = s.x + ((tx - s.x) / d) * hop;
        const ny = s.y + ((ty - s.y) / d) * hop;
        if (!isWater(nx, ny)) { s.x = nx; s.y = ny; }
        else if (marchCenter) {
          // Slide along the water's edge instead of getting stuck.
          const px2 = s.x + (-(ty - s.y) / d) * hop;
          const py2 = s.y + ((tx - s.x) / d) * hop;
          if (!isWater(px2, py2)) { s.x = px2; s.y = py2; }
        }
      }
      if (dist < (s.boss ? 68 : 42) && p.hurtT <= 0 && !state.riding) {
        p.hearts -= (s.boss || (s.level || 1) >= 9) ? 2 : 1;
        p.hurtT = 1.1;
        state.hurtFlash = 0.55;
        addShake(5);
        sfx.hurt();
        burst(p.x, p.y - 30, '#ff6b6b', 14);
        if (p.hearts <= 0) {
          p.hearts = p.maxHearts;
          p.x = 1180; p.y = 1420;
          state.riding = false;
          state.cart.x = 1265; state.cart.y = 1420;
          showBanner('🏠', '');
        }
      }
    }
    musicTick(performance.now());
  }
  state.particles = state.particles.filter((pt) => state.time - pt.born < pt.life * 1000);
  state.floaters = state.floaters.filter((f) => state.time - f.born < 2400);
  state.rings = state.rings.filter((r) => state.time - r.born < r.life * 1000);
  state.slashes = state.slashes.filter((sl) => state.time - sl.born < 240);
  state.shake = Math.max(0, state.shake - dt * 26);
  state.hurtFlash = Math.max(0, state.hurtFlash - dt * 1.6);
}

function drawChest(c) {
  const bob = c.opened ? 0 : Math.sin(state.time * 0.004 + c.x) * 2;
  ctx.fillStyle = 'rgba(20,30,20,0.3)';
  ctx.beginPath(); ctx.ellipse(c.x, c.y + 16, 30, 8, 0, 0, Math.PI * 2); ctx.fill();
  if (!c.opened) {
    const glow = ctx.createRadialGradient(c.x, c.y - 10, 4, c.x, c.y - 10, 62);
    glow.addColorStop(0, 'rgba(255,220,120,0.5)');
    glow.addColorStop(1, 'rgba(255,220,120,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(c.x, c.y - 10, 62, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = c.opened ? '#8a6a4a' : '#a9743f';
  roundRect(ctx, c.x - 28, c.y - 14 + bob, 56, 32, 6); ctx.fill();
  ctx.fillStyle = c.opened ? '#6e5439' : '#c98d4e';
  roundRect(ctx, c.x - 28, c.y - 30 + bob, 56, 20, 9); ctx.fill();
  ctx.strokeStyle = 'rgba(90,55,25,0.5)';
  ctx.lineWidth = 2;
  for (const gx of [-18, -9, 9, 18]) {
    ctx.beginPath();
    ctx.moveTo(c.x + gx, c.y - 28 + bob);
    ctx.lineTo(c.x + gx, c.y + 16 + bob);
    ctx.stroke();
  }
  ctx.fillStyle = '#ffd166';
  ctx.fillRect(c.x - 4, c.y - 30 + bob, 8, 48);
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.fillRect(c.x - 4, c.y - 30 + bob, 3, 48);
  ctx.beginPath(); ctx.arc(c.x, c.y - 8 + bob, 7, 0, Math.PI * 2); ctx.fill();
  if (!c.opened) {
    ctx.fillStyle = '#ffe66d';
    ctx.font = 'bold 17px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('✦', c.x, c.y - 44 + Math.sin(state.time * 0.006 + c.x) * 5);
  }
}

function drawShard(sh) {
  const bob = Math.sin(state.time * 0.005 + sh.seed * 7) * 5;
  const glow = ctx.createRadialGradient(sh.x, sh.y - 14 + bob, 2, sh.x, sh.y - 14 + bob, 30);
  glow.addColorStop(0, 'rgba(255,180,84,0.65)');
  glow.addColorStop(1, 'rgba(255,180,84,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(sh.x, sh.y - 14 + bob, 30, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffb454';
  ctx.beginPath();
  ctx.moveTo(sh.x, sh.y - 30 + bob); ctx.lineTo(sh.x + 8, sh.y - 14 + bob);
  ctx.lineTo(sh.x, sh.y + 2 + bob); ctx.lineTo(sh.x - 8, sh.y - 14 + bob);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffe9a8';
  ctx.beginPath();
  ctx.moveTo(sh.x, sh.y - 30 + bob); ctx.lineTo(sh.x + 8, sh.y - 14 + bob);
  ctx.lineTo(sh.x, sh.y - 14 + bob); ctx.closePath(); ctx.fill();
}

const SKILL_STYLE = {
  orbit: { icon: '⚔', label: 'Sword', color: '#9be7ff' },
  swift: { icon: '👢', label: 'Boots', color: '#7bd88a' },
  heart: { icon: '♥', label: 'Heart', color: '#ff8fab' },
};
function drawSkillOrb(sk) {
  const st = SKILL_STYLE[sk.type];
  const bob = Math.sin(state.time * 0.005 + sk.seed * 5) * 6;
  const y = sk.y - 34 + bob;
  const glow = ctx.createRadialGradient(sk.x, y, 4, sk.x, y, 58);
  glow.addColorStop(0, 'rgba(255,255,255,0.75)');
  glow.addColorStop(0.45, `${st.color}88`);
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(sk.x, y, 58, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = st.color;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(sk.x, sk.y + 8, 30 + Math.sin(state.time * 0.006) * 5, 10, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(16,24,40,0.85)';
  ctx.beginPath(); ctx.arc(sk.x, y, 25, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = st.color; ctx.lineWidth = 3; ctx.stroke();
  ctx.font = 'bold 25px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = st.color;
  ctx.fillText(st.icon, sk.x, y + 9);
  if (Math.hypot(sk.x - state.player.x, sk.y - state.player.y) < 190) {
    ctx.font = 'bold 12.5px system-ui, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = 'rgba(10,16,30,0.85)';
    ctx.lineWidth = 3.5;
    const label = sk.type === 'orbit' && state.orbitLevel > 0
      ? `⚔ Lv.${state.orbitLevel + 1}` : st.label;
    ctx.strokeText(label, sk.x, y - 36);
    ctx.fillText(label, sk.x, y - 36);
  }
}

// The orbit sword itself: glowing crescent blades with light trails,
// leaning toward prey when the blades smell a slime nearby.
function drawOrbitBlades() {
  const n = orbitBlades();
  if (n === 0) return;
  const p = state.player;
  const r = orbitRadius();
  ctx.save();
  ctx.strokeStyle = 'rgba(155,231,255,0.45)';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([6, 10]);
  ctx.lineDashOffset = -state.time * 0.05;
  ctx.beginPath();
  ctx.ellipse(p.x, p.y - 18, r, r * 0.62, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  for (let i = 0; i < n; i++) {
    const bp = orbitBladePos(i);
    const a = bp.a;
    const stretch = bp.stretch;
    const leanX = bp.leanX;
    const leanY = bp.leanY;
    const bx = bp.x;
    const by = bp.y;
    // Light trail behind the blade (longer as spin speed grows).
    for (let k = 1; k <= 5; k++) {
      const ta = a - k * 0.09 * (1 + state.orbitLevel * 0.14);
      ctx.globalAlpha = 0.34 - k * 0.055;
      ctx.fillStyle = '#9be7ff';
      ctx.beginPath();
      ctx.arc(p.x + leanX + Math.cos(ta) * r * stretch,
        p.y - 18 + leanY + Math.sin(ta) * r * 0.62 * stretch, 9 - k, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    const glow = ctx.createRadialGradient(bx, by, 2, bx, by, 34);
    glow.addColorStop(0, 'rgba(190,240,255,0.85)');
    glow.addColorStop(1, 'rgba(120,200,255,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(bx, by, 34, 0, Math.PI * 2); ctx.fill();
    // A proper little sword flying point-first along its orbit:
    // silver blade, gold guard, brown grip, round pommel.
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(a + Math.PI / 2);
    ctx.scale(1.5, 1.5);
    ctx.fillStyle = '#f4fbff';
    ctx.beginPath();
    ctx.moveTo(0, -26);
    ctx.lineTo(5, -8);
    ctx.lineTo(3.4, 8);
    ctx.lineTo(-3.4, 8);
    ctx.lineTo(-5, -8);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#8fd0f2';
    ctx.beginPath();
    ctx.moveTo(0, -26);
    ctx.lineTo(5, -8);
    ctx.lineTo(3.4, 8);
    ctx.lineTo(0, 8);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(70,120,160,0.7)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, -22); ctx.lineTo(0, 8); ctx.stroke();
    ctx.fillStyle = '#f2c14e';
    ctx.fillRect(-10, 8, 20, 4);
    ctx.fillStyle = '#7a4a21';
    ctx.fillRect(-2.6, 12, 5.2, 11);
    ctx.fillStyle = '#f2c14e';
    ctx.beginPath(); ctx.arc(0, 26, 4, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function drawTower(tw) {
  const p = state.player;
  const near = Math.hypot(tw.x - p.x, tw.y - p.y) < 320;
  if (!tw.built) {
    // Reserved building plot in the village centre.
    ctx.save();
    ctx.strokeStyle = 'rgba(255,230,160,0.9)';
    ctx.lineWidth = 3;
    ctx.setLineDash([9, 8]);
    ctx.lineDashOffset = -state.time * 0.03;
    ctx.beginPath();
    ctx.ellipse(tw.x, tw.y + 8, 52, 24, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(255,230,160,0.16)';
    ctx.beginPath();
    ctx.ellipse(tw.x, tw.y + 8, 52, 24, 0, 0, Math.PI * 2);
    ctx.fill();
    // Ghost silhouette of the tower to come.
    ctx.globalAlpha = 0.16 + 0.06 * Math.sin(state.time * 0.004);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(tw.x - 26, tw.y + 10); ctx.lineTo(tw.x - 17, tw.y - 66);
    ctx.lineTo(tw.x + 17, tw.y - 66); ctx.lineTo(tw.x + 26, tw.y + 10);
    ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(tw.x - 38, tw.y - 80); ctx.lineTo(tw.x, tw.y - 116); ctx.lineTo(tw.x + 38, tw.y - 80);
    ctx.closePath(); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center';
    ctx.font = 'bold 14.5px system-ui, sans-serif';
    ctx.fillStyle = state.wood >= TOWER_COST ? '#7bd88a' : '#ffffff';
    ctx.strokeStyle = 'rgba(10,16,30,0.85)';
    ctx.lineWidth = 4;
    const label = state.wood >= TOWER_COST
      ? '🏹 ✓'
      : `🏹 🪵 ${state.wood}/${TOWER_COST}`;
    ctx.strokeText(label, tw.x, tw.y - 132);
    ctx.fillText(label, tw.x, tw.y - 132);
    ctx.restore();
    return;
  }
  const lv = tw.level || 1;
  const h = TOWER_H[lv];
  const wdt = [0, 1, 1.13, 1.27][lv];
  const st = towerStats(tw);
  const muzzleY = towerMuzzleY(tw);
  if (near || tw.target) {
    ctx.strokeStyle = tw.target ? 'rgba(255,210,110,0.45)' : 'rgba(255,230,160,0.24)';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([7, 12]);
    ctx.lineDashOffset = -state.time * 0.02;
    ctx.beginPath();
    ctx.ellipse(tw.x, tw.y, st.range, st.range * 0.78, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  // Grounding shadow grows with the tower.
  ctx.fillStyle = 'rgba(20,36,22,0.22)';
  ctx.beginPath(); ctx.ellipse(tw.x + 8, tw.y + 16, 52 * wdt, 15, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(20,36,22,0.3)';
  ctx.beginPath(); ctx.ellipse(tw.x + 3, tw.y + 14, 42 * wdt, 12, 0, 0, Math.PI * 2); ctx.fill();
  // Stone body: cooler, richer stone as it levels; gold band at Lv.3.
  const stoneCols = [null,
    ['#c2cad6', '#9aa3b2', '#78828f'],
    ['#b9c6d8', '#8d9cb3', '#66738a'],
    ['#cdd6e4', '#97a5bb', '#5f6c82']][lv];
  const twStone = ctx.createLinearGradient(tw.x - 32 * wdt, 0, tw.x + 32 * wdt, 0);
  twStone.addColorStop(0, stoneCols[0]);
  twStone.addColorStop(0.55, stoneCols[1]);
  twStone.addColorStop(1, stoneCols[2]);
  const topY = tw.y - 74 * h;
  ctx.fillStyle = twStone;
  ctx.beginPath();
  ctx.moveTo(tw.x - 30 * wdt, tw.y + 14); ctx.lineTo(tw.x - 20 * wdt, topY);
  ctx.lineTo(tw.x + 20 * wdt, topY); ctx.lineTo(tw.x + 30 * wdt, tw.y + 14);
  ctx.closePath(); ctx.fill();
  // Sunlit left edge + brick courses.
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(tw.x - 30 * wdt, tw.y + 14); ctx.lineTo(tw.x - 20 * wdt, topY); ctx.stroke();
  ctx.fillStyle = 'rgba(70,80,100,0.35)';
  for (let ry = -58 * h; ry < 2; ry += 18) {
    ctx.fillRect(tw.x - 24 * wdt + ((Math.round(ry) % 36 === -22) ? 6 : 0), tw.y + ry, 46 * wdt, 4);
  }
  if (lv >= 3) {
    ctx.fillStyle = '#f2c14e';
    ctx.fillRect(tw.x - 22 * wdt, topY + 8, 44 * wdt, 6);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fillRect(tw.x - 22 * wdt, topY + 8, 44 * wdt, 2);
  }
  // Door, taller and arched with level; warm window slit.
  ctx.fillStyle = '#6b4632';
  roundRect(ctx, tw.x - 8, tw.y + 14 - 48 * h, 16, 48 * h, 7); ctx.fill();
  ctx.fillStyle = '#ffd166';
  ctx.beginPath(); ctx.arc(tw.x + 4.5, tw.y - 12, 2.4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffe9a8';
  ctx.fillRect(tw.x - 4, topY + 22, 8, 13);
  ctx.strokeStyle = '#6b4632'; ctx.lineWidth = 1.6;
  ctx.strokeRect(tw.x - 4, topY + 22, 8, 13);
  // Hanging banner from Lv.2: blue, then royal gold-trimmed red.
  if (lv >= 2) {
    const bx = tw.x + 13 * wdt;
    const by = topY + 26;
    const sway = Math.sin(state.time * 0.005 + tw.x) * 2.5;
    ctx.fillStyle = lv >= 3 ? '#bc4b51' : '#2e86ab';
    ctx.beginPath();
    ctx.moveTo(bx, by); ctx.lineTo(bx + 15, by);
    ctx.lineTo(bx + 15 + sway, by + 34 * h); ctx.lineTo(bx + 7.5 + sway, by + 27 * h);
    ctx.lineTo(bx + sway, by + 34 * h);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffe9a8';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('🏹', bx + 7.5 + sway * 0.5, by + 19);
    if (lv >= 3) {
      ctx.strokeStyle = '#f2c14e'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(bx, by + 2); ctx.lineTo(bx + 15, by + 2); ctx.stroke();
    }
  }
  // Timber platform: wider balcony + corner posts from Lv.2.
  const platY = tw.y - 92 * h;
  ctx.fillStyle = '#b98355';
  roundRect(ctx, tw.x - 38 * wdt, platY, 76 * wdt, 22, 6); ctx.fill();
  ctx.fillStyle = '#8a5f36';
  ctx.fillRect(tw.x - 38 * wdt, platY + 16, 76 * wdt, 6);
  ctx.strokeStyle = 'rgba(90,55,25,0.45)';
  ctx.lineWidth = 2;
  for (let px = -30; px <= 30; px += 12) {
    ctx.beginPath();
    ctx.moveTo(tw.x + px * wdt, platY + 2);
    ctx.lineTo(tw.x + px * wdt, platY + 20);
    ctx.stroke();
  }
  if (lv >= 2) {
    ctx.fillStyle = '#7c5230';
    for (const dx of [-36, 36]) ctx.fillRect(tw.x + dx * wdt - 3, platY - 26, 6, 28);
    ctx.fillRect(tw.x - 38 * wdt, platY - 28, 76 * wdt, 5);
  }
  // Roof: terracotta -> ember orange -> deep plum with gold ridge.
  const roofCol = [null, '#8a4b2a', '#b5541e', '#7a2e4f'][lv];
  const eaveY = tw.y - 90 * h;
  const peakY = tw.y - 128 * h;
  ctx.fillStyle = roofCol;
  ctx.beginPath();
  ctx.moveTo(tw.x - 44 * wdt, eaveY); ctx.lineTo(tw.x, peakY); ctx.lineTo(tw.x + 44 * wdt, eaveY);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.beginPath();
  ctx.moveTo(tw.x, peakY); ctx.lineTo(tw.x + 44 * wdt, eaveY); ctx.lineTo(tw.x, eaveY);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.2)';
  ctx.lineWidth = 2;
  for (let r = 1; r <= 2; r++) {
    const yy = peakY + (eaveY - peakY) * (r / 3);
    const half = 44 * wdt * (r / 3);
    ctx.beginPath(); ctx.moveTo(tw.x - half, yy); ctx.lineTo(tw.x + half, yy); ctx.stroke();
  }
  ctx.strokeStyle = lv >= 3 ? '#f2c14e' : 'rgba(255,235,200,0.65)';
  ctx.lineWidth = lv >= 3 ? 4 : 3;
  ctx.beginPath(); ctx.moveTo(tw.x - 44 * wdt, eaveY); ctx.lineTo(tw.x, peakY); ctx.stroke();
  // Lanterns at Lv.3, glowing either side of the platform.
  if (lv >= 3) {
    for (const dx of [-40, 40]) {
      const lx = tw.x + dx * wdt;
      const ly = platY - 6 + Math.sin(state.time * 0.006 + dx) * 2;
      const glow = ctx.createRadialGradient(lx, ly, 2, lx, ly, 34);
      glow.addColorStop(0, 'rgba(255,214,120,0.8)');
      glow.addColorStop(1, 'rgba(255,180,84,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(lx, ly, 34, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffd166';
      roundRect(ctx, lx - 5, ly - 7, 10, 14, 3); ctx.fill();
      ctx.strokeStyle = '#6b4632'; ctx.lineWidth = 2;
      ctx.strokeRect(lx - 5, ly - 7, 10, 14);
    }
  }
  // Flag: bigger and richer each level; gold finial orb at Lv.3.
  const poleTop = tw.y - 150 * h;
  ctx.strokeStyle = '#6b4632';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(tw.x, peakY); ctx.lineTo(tw.x, poleTop); ctx.stroke();
  const flagCol = [null, '#e4572e', '#2e86ab', '#ffd166'][lv];
  const flagLen = 24 + lv * 7;
  const wave = Math.sin(state.time * 0.009 + tw.x * 0.01) * 4.5;
  const wave2 = Math.sin(state.time * 0.009 + tw.x * 0.01 + 1.2) * 3;
  ctx.fillStyle = flagCol;
  ctx.beginPath();
  ctx.moveTo(tw.x, poleTop);
  ctx.quadraticCurveTo(tw.x + flagLen * 0.55, poleTop + 3 + wave, tw.x + flagLen, poleTop + 8 + wave2);
  ctx.quadraticCurveTo(tw.x + flagLen * 0.55, poleTop + 12 + wave, tw.x, poleTop + 15);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  ctx.beginPath();
  ctx.moveTo(tw.x, poleTop + 15);
  ctx.quadraticCurveTo(tw.x + flagLen * 0.55, poleTop + 12 + wave, tw.x + flagLen, poleTop + 8 + wave2);
  ctx.quadraticCurveTo(tw.x + flagLen * 0.55, poleTop + 16 + wave, tw.x, poleTop + 15);
  ctx.closePath(); ctx.fill();
  if (lv >= 3) {
    const orbGlow = ctx.createRadialGradient(tw.x, poleTop - 6, 1, tw.x, poleTop - 6, 20);
    orbGlow.addColorStop(0, 'rgba(255,230,150,0.95)');
    orbGlow.addColorStop(1, 'rgba(255,200,80,0)');
    ctx.fillStyle = orbGlow;
    ctx.beginPath(); ctx.arc(tw.x, poleTop - 6, 20, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffd166';
    ctx.beginPath(); ctx.arc(tw.x, poleTop - 6, 5, 0, Math.PI * 2); ctx.fill();
  }
  // Bow on the platform, turning to aim, kicking on each shot; bigger per level.
  ctx.save();
  ctx.translate(tw.x, muzzleY);
  ctx.rotate(tw.aim ?? -Math.PI / 2);
  ctx.translate(-(tw.recoil || 0) * 5, 0);
  const bs = 0.92 + lv * 0.14;
  ctx.scale(bs, bs);
  ctx.strokeStyle = lv >= 3 ? '#8a5a1e' : '#6b4632';
  ctx.lineWidth = 4.2;
  ctx.beginPath();
  ctx.arc(6, 0, 17, -1.25, 1.25);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 1.6;
  const bowTipX = 6 + Math.cos(1.25) * 17;
  const bowTipY = Math.sin(1.25) * 17;
  ctx.beginPath();
  ctx.moveTo(bowTipX, -bowTipY);
  ctx.lineTo(2 - (tw.recoil || 0) * 7, 0);
  ctx.lineTo(bowTipX, bowTipY);
  ctx.stroke();
  ctx.strokeStyle = '#8a6a4a';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(-4, 0); ctx.lineTo(24, 0); ctx.stroke();
  ctx.fillStyle = lv >= 3 ? '#ffd166' : '#e6fbff';
  ctx.beginPath(); ctx.moveTo(31, 0); ctx.lineTo(22, -4.5); ctx.lineTo(22, 4.5); ctx.closePath(); ctx.fill();
  ctx.restore();
  if (tw.target) {
    const pulse = 1 + Math.sin(state.time * 0.02) * 0.25;
    ctx.strokeStyle = 'rgba(255,90,90,0.9)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(tw.target.x, tw.target.y - 14, 15 * pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,90,90,0.95)';
    ctx.beginPath();
    ctx.arc(tw.target.x, tw.target.y - 52, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }
  // Level pips under the base: gold filled, hollow for levels to come.
  for (let i = 0; i < TOWER_MAX; i++) {
    const px = tw.x + (i - 1) * 17;
    ctx.beginPath();
    ctx.arc(px, tw.y + 30, 5.5, 0, Math.PI * 2);
    if (i < lv) {
      ctx.fillStyle = '#ffd166';
      ctx.fill();
      ctx.strokeStyle = 'rgba(120,80,10,0.8)';
    } else {
      ctx.fillStyle = 'rgba(16,24,40,0.45)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    }
    ctx.lineWidth = 1.8;
    ctx.stroke();
  }
  // Upgrade prompt when close: icon + numbers only.
  if (near) {
    const cost = towerUpCost(tw);
    ctx.textAlign = 'center';
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.strokeStyle = 'rgba(10,16,30,0.85)';
    ctx.lineWidth = 4;
    const label = cost === null
      ? `🏹 Lv.${lv} MAX`
      : state.wood >= cost
        ? `⬆ Lv.${lv + 1}  🪵 ${cost}`
        : `⬆ Lv.${lv + 1}  🪵 ${state.wood}/${cost}`;
    ctx.fillStyle = cost === null ? '#ffd166' : state.wood >= cost ? '#7bd88a' : '#ffffff';
    const ly = poleTop - 24 + Math.sin(state.time * 0.005) * 3;
    ctx.strokeText(label, tw.x, ly);
    ctx.fillText(label, tw.x, ly);
  }
}

function drawWorld() {
  const cam = camera();
  // Impact shake: whole world jitters a few pixels and settles fast.
  const shX = state.shake > 0.1 ? (Math.random() - 0.5) * 2 * state.shake : 0;
  const shY = state.shake > 0.1 ? (Math.random() - 0.5) * 1.4 * state.shake : 0;
  ctx.drawImage(state.terrain, cam.x - shX, cam.y - shY, vw, vh, 0, 0, vw, vh);
  ctx.save();
  ctx.translate(-cam.x + shX, -cam.y + shY);

  // Animated water sparkle along the shore and river.
  for (let i = 0; i < 80; i++) {
    const wx = cam.x + ((i * 173 + state.time * 0.02) % Math.max(1, vw));
    const wy = cam.y + ((i * 269) % Math.max(1, vh));
    if (isWater(wx, wy)) {
      const tw = Math.abs(Math.sin(state.time * 0.003 + i * 1.7));
      ctx.fillStyle = `rgba(255,255,255,${0.18 + 0.45 * tw})`;
      ctx.beginPath();
      ctx.ellipse(wx, wy, 7 + tw * 9, 1.8, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  for (const d of decals) {
    if (d.x < cam.x - 30 || d.x > cam.x + vw + 30 || d.y < cam.y - 30 || d.y > cam.y + vh + 30) continue;
    drawDecal(ctx, d);
  }

  // Route ribbon from courier to objective, drawn on the ground.
  const target = questObjective();
  if (target && state.mode !== 'title') {
    ctx.strokeStyle = 'rgba(255,230,109,0.75)';
    ctx.lineWidth = 5;
    ctx.setLineDash([4, 22]);
    ctx.lineDashOffset = -state.time * 0.06;
    ctx.beginPath();
    ctx.moveTo(state.player.x, state.player.y);
    ctx.quadraticCurveTo(
      (state.player.x + target.x) / 2, (state.player.y + target.y) / 2 - 60,
      target.x, target.y,
    );
    ctx.stroke();
    ctx.setLineDash([]);
    const pulse = 1 + Math.sin(state.time * 0.006) * 0.18;
    ctx.strokeStyle = '#ffe66d';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(target.x, target.y + 8, 42 * pulse, 15 * pulse, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#ffe66d';
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('▼', target.x, target.y - 86 + Math.sin(state.time * 0.005) * 7);
  }

  // Depth-sorted entities.
  const drawables = [];
  for (const o of solids) {
    if (o.dead) {
      if (TREE_KINDS.has(o.kind)
        && o.x > cam.x - 80 && o.x < cam.x + vw + 80 && o.y > cam.y - 80 && o.y < cam.y + vh + 80) {
        drawables.push({
          y: o.y,
          draw: () => {
            ctx.fillStyle = '#8a6a4a';
            ctx.beginPath(); ctx.ellipse(o.x, o.y, 17, 9, 0, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#d9b98a';
            ctx.beginPath(); ctx.ellipse(o.x, o.y - 5, 15, 8, 0, 0, Math.PI * 2); ctx.fill();
            ctx.strokeStyle = '#b98355'; ctx.lineWidth = 2;
            ctx.beginPath(); ctx.ellipse(o.x, o.y - 5, 9, 4.6, 0, 0, Math.PI * 2); ctx.stroke();
            ctx.beginPath(); ctx.ellipse(o.x, o.y - 5, 4, 2.2, 0, 0, Math.PI * 2); ctx.stroke();
          },
        });
      }
      continue;
    }
    if (o.x < cam.x - 190 || o.x > cam.x + vw + 190 || o.y < cam.y - 230 || o.y > cam.y + vh + 190) continue;
    drawables.push({ y: o.y, draw: () => drawSolid(ctx, o, state.time) });
  }
  for (const b of state.beacons) drawables.push({ y: b.y, draw: () => drawBeacon(ctx, b, state.time) });
  for (const c of state.crystals) {
    if (!c.taken) drawables.push({ y: c.y, draw: () => drawCrystal(ctx, c, state.time) });
  }
  for (const c of state.chests) drawables.push({ y: c.y, draw: () => drawChest(c) });
  for (const log of state.logs) {
    if (log.taken) continue;
    drawables.push({
      y: log.y,
      draw: () => {
        const bob = Math.sin(state.time * 0.005 + log.seed * 6) * 2.5;
        ctx.save();
        ctx.translate(log.x, log.y + bob);
        ctx.rotate(0.5);
        ctx.fillStyle = '#9a6a42';
        roundRect(ctx, -17, -7, 34, 14, 7); ctx.fill();
        ctx.fillStyle = '#d9b98a';
        ctx.beginPath(); ctx.ellipse(16, 0, 6, 7, 0, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#b98355'; ctx.lineWidth = 1.8;
        ctx.beginPath(); ctx.ellipse(16, 0, 3, 3.6, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      },
    });
  }
  for (const sh of state.shards) {
    if (!sh.taken) drawables.push({ y: sh.y, draw: () => drawShard(sh) });
  }
  for (const sk of state.skills) {
    if (!sk.taken) drawables.push({ y: sk.y, draw: () => drawSkillOrb(sk) });
  }
  for (const s of state.slimes) {
    drawables.push({
      y: s.y,
      draw: () => {
        if (!s.boss) {
          const sc = 0.85 + (s.level || 1) * 0.05;
          ctx.save();
          ctx.translate(s.x, s.y);
          ctx.scale(sc, sc);
          ctx.translate(-s.x, -s.y);
          drawSlime(ctx, s, state.time);
          ctx.restore();
          ctx.font = 'bold 13px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillStyle = (s.level || 1) >= 8 ? '#ff9d7a' : (s.level || 1) >= 5 ? '#dcc6ff' : '#ffffff';
          ctx.strokeStyle = 'rgba(10,16,30,0.8)';
          ctx.lineWidth = 3.5;
          ctx.strokeText(`Lv.${s.level || 1}`, s.x, s.y - 30 * sc);
          ctx.fillText(`Lv.${s.level || 1}`, s.x, s.y - 30 * sc);
          if (s.hp < s.maxHp) {
            ctx.fillStyle = 'rgba(10,16,30,0.65)';
            roundRect(ctx, s.x - 22, s.y - 26 * sc, 44, 6, 3); ctx.fill();
            ctx.fillStyle = '#7bd88a';
            roundRect(ctx, s.x - 21, s.y - 25 * sc, 42 * Math.max(0, s.hp / s.maxHp), 4, 2); ctx.fill();
          }
          return;
        }
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.scale(2.35, 2.35);
        ctx.translate(-s.x, -s.y);
        drawSlime(ctx, s, state.time);
        ctx.restore();
        // Crown + name + HP bar for the Slime King.
        ctx.fillStyle = '#ffd166';
        ctx.beginPath();
        const cy = s.y - 52 + Math.sin(state.time * 0.006) * 3;
        ctx.moveTo(s.x - 20, cy + 12); ctx.lineTo(s.x - 20, cy - 8); ctx.lineTo(s.x - 7, cy + 3);
        ctx.lineTo(s.x, cy - 14); ctx.lineTo(s.x + 7, cy + 3); ctx.lineTo(s.x + 20, cy - 8);
        ctx.lineTo(s.x + 20, cy + 12); ctx.closePath(); ctx.fill();
        ctx.font = 'bold 16px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffd166';
        ctx.strokeStyle = 'rgba(10,16,30,0.8)';
        ctx.lineWidth = 4;
        ctx.strokeText('👑 Lv.10', s.x, s.y - 78);
        ctx.fillText('👑 Lv.10', s.x, s.y - 78);
        ctx.fillStyle = 'rgba(10,16,30,0.7)';
        roundRect(ctx, s.x - 55, s.y - 70, 110, 11, 5); ctx.fill();
        ctx.fillStyle = '#ff8c42';
        roundRect(ctx, s.x - 53, s.y - 68, 106 * Math.max(0, s.hp / s.maxHp), 7, 4); ctx.fill();
      },
    });
  }
  for (const npc of NPCS) {
    drawables.push({
      y: npc.y,
      draw: () => {
        drawPerson(ctx, { ...npc, faceX: 0, moving: false }, state.time, { color: npc.color, hat: npc.hat });
        if (npc.id === 'mira' && state.mode !== 'title') {
          if (state.centerHurtT > 0) {
            ctx.fillStyle = `rgba(255,60,60,${0.35 * state.centerHurtT})`;
            ctx.beginPath();
            ctx.arc(npc.x, npc.y - 34, 34, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.fillStyle = 'rgba(10,16,30,0.65)';
          roundRect(ctx, npc.x - 30, npc.y - 92, 60, 8, 4); ctx.fill();
          ctx.fillStyle = state.centerHp > 35 ? '#ff8fab' : '#ff5d5d';
          roundRect(ctx, npc.x - 29, npc.y - 91, 58 * Math.max(0, state.centerHp / state.centerMaxHp), 6, 3); ctx.fill();
        }
        if (state.mode === 'title') return;
        const q = currentQuest();
        if (Math.hypot(npc.x - state.player.x, npc.y - state.player.y) < 230) {
          ctx.font = 'bold 12px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillStyle = '#ffffff';
          ctx.strokeStyle = 'rgba(10,16,30,0.75)';
          ctx.lineWidth = 3.5;
          const shortName = npc.name;
          ctx.strokeText(shortName, npc.x, npc.y - 74);
          ctx.fillText(shortName, npc.x, npc.y - 74);
        }
        if (q && state.questStage === 'talk' && q.giver === npc.id) {
          ctx.fillStyle = '#ffe66d';
          ctx.font = 'bold 30px system-ui, sans-serif';
          ctx.fillText('!', npc.x, npc.y - 100 + Math.sin(state.time * 0.006) * 5);
        }
      },
    });
  }
  drawables.push({
    y: state.cart.y + 4,
    draw: () => drawCart(ctx, state.cart, state.time, state.riding),
  });
  if (!state.riding) {
    drawables.push({
      y: state.player.y,
      draw: () => {
        if (state.player.hurtT > 0 && Math.floor(state.time / 90) % 2 === 0) ctx.globalAlpha = 0.45;
        drawPerson(ctx, state.player, state.time, {
          color: '#2e86ab', hat: '#e4572e', cape: true, sword: true,
          parcel: currentQuest() && state.questStage === 'do' && !!currentQuest().target,
        });
        ctx.globalAlpha = 1;
      },
    });
  } else {
    drawables.push({
      y: state.cart.y + 6,
      draw: () => drawPerson(ctx, {
        ...state.player, x: state.cart.x - 6, y: state.cart.y - 34, moving: false,
      }, state.time, { color: '#2e86ab', hat: '#e4572e', cape: true }),
    });
  }
  drawables.sort((a, b) => a.y - b.y);
  for (const d of drawables) d.draw();

  for (const f of state.fallingTrees) {
    const prog = Math.min(1, (state.time - f.born) / 900);
    ctx.save();
    ctx.globalAlpha = 1 - prog * 0.85;
    ctx.translate(f.o.x, f.o.y);
    ctx.rotate(f.dir * prog * prog * 1.35);
    ctx.translate(-f.o.x, -f.o.y);
    drawSolid(ctx, f.o, state.time);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
  for (const tw of state.towers) drawTower(tw);
  for (const ar of state.arrows) {
    const ang = Math.atan2(ar.vy, ar.vx);
    ctx.save();
    ctx.translate(ar.x, ar.y);
    ctx.rotate(ang);
    ctx.strokeStyle = '#8a6a4a';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-17, 0); ctx.lineTo(14, 0); ctx.stroke();
    ctx.fillStyle = '#e6fbff';
    ctx.beginPath(); ctx.moveTo(24, 0); ctx.lineTo(12, -6); ctx.lineTo(12, 6); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ff8fab';
    ctx.beginPath(); ctx.moveTo(-14, 0); ctx.lineTo(-20, -6); ctx.lineTo(-18, 0); ctx.lineTo(-20, 6); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  drawOrbitBlades();

  // Sword swing arcs: a bright crescent that sweeps and fades.
  for (const sl of state.slashes) {
    const age = (state.time - sl.born) / 240;
    const sweep = sl.ang - 1.15 + age * 2.3;
    ctx.save();
    ctx.globalAlpha = Math.max(0, 0.85 * (1 - age));
    ctx.strokeStyle = '#dff6ff';
    ctx.lineWidth = 13 * (1 - age * 0.6);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(sl.x, sl.y, 58, sweep - 0.85, sweep);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(155,231,255,0.75)';
    ctx.lineWidth = 24 * (1 - age * 0.6);
    ctx.beginPath();
    ctx.arc(sl.x, sl.y, 52, sweep - 0.7, sweep - 0.08);
    ctx.stroke();
    ctx.restore();
  }
  // Ground shockwave rings.
  for (const r of state.rings) {
    const age = (state.time - r.born) / 1000;
    const t = Math.min(1, age / r.life);
    const ease = 1 - (1 - t) * (1 - t);
    ctx.globalAlpha = (1 - t) * 0.9;
    ctx.strokeStyle = r.color;
    ctx.lineWidth = Math.max(1, r.width * (1 - t * 0.7));
    ctx.beginPath();
    ctx.ellipse(r.x, r.y, 12 + (r.r1 - 12) * ease, (12 + (r.r1 - 12) * ease) * 0.42, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Particles: plain bits first, then glowing sparks additively.
  for (const pass of [0, 1]) {
    if (pass === 1) ctx.globalCompositeOperation = 'lighter';
    for (const pt of state.particles) {
      if (!!pt.glow !== (pass === 1)) continue;
      const age = (state.time - pt.born) / 1000;
      const px = pt.x + pt.vx * age;
      const py = pt.y + pt.vy * age + 130 * age * age;
      ctx.globalAlpha = Math.max(0, 1 - age / pt.life);
      if (pt.spark) {
        // Stretched streak along its velocity.
        ctx.strokeStyle = pt.color;
        ctx.lineWidth = Math.max(1.4, pt.size * 0.55);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(px - pt.vx * 0.045, py - pt.vy * 0.045);
        ctx.lineTo(px, py);
        ctx.stroke();
      } else {
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(px, py, pt.size * (pt.glow ? 1.5 : 1), 0, Math.PI * 2);
        ctx.fill();
        if (pt.glow) {
          ctx.globalAlpha *= 0.35;
          ctx.beginPath();
          ctx.arc(px, py, pt.size * 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  // Floating numbers pop in with an overshoot, drift and fade.
  ctx.textAlign = 'center';
  for (const f of state.floaters) {
    const age = (state.time - f.born) / 1000;
    const pop = age < 0.16 ? 0.55 + (age / 0.16) * 0.65 : 1.2 - Math.min(0.2, (age - 0.16) * 0.9);
    ctx.globalAlpha = Math.max(0, 1 - Math.max(0, age - 1.5) / 0.9);
    ctx.font = `bold ${Math.round((f.size || 19) * pop)}px system-ui, sans-serif`;
    ctx.fillStyle = f.color;
    ctx.strokeStyle = 'rgba(10,16,30,0.85)';
    ctx.lineWidth = 4.5;
    const fx = f.x + (f.drift || 0) * age;
    const fy = f.y - age * 46 - Math.sin(Math.min(1, age * 3) * Math.PI) * 7;
    ctx.strokeText(f.text, fx, fy);
    ctx.fillText(f.text, fx, fy);
  }
  ctx.globalAlpha = 1;
  ctx.restore();

  drawSkyAndWeather();
}

function drawSkyAndWeather() {
  // Day cycle tint: dawn gold, noon clear, dusk amber, night indigo.
  const t = state.dayT;
  // Sun glow and faint god rays while the light is up.
  if (t < 0.7) {
    const sunA = t < 0.14 ? 0.5 : t > 0.52 ? 0.65 : 0.34;
    const sun = ctx.createRadialGradient(vw * 0.82, -60, 10, vw * 0.82, -60, vh * 0.95);
    sun.addColorStop(0, `rgba(255,226,150,${sunA})`);
    sun.addColorStop(0.4, `rgba(255,205,110,${sunA * 0.35})`);
    sun.addColorStop(1, 'rgba(255,205,110,0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, vw, vh);
    ctx.fillStyle = `rgba(255,240,190,${sunA * 0.1})`;
    for (let i = 0; i < 3; i++) {
      const rx = vw * (0.62 + i * 0.16) + Math.sin(state.time * 0.0004 + i) * 18;
      ctx.beginPath();
      ctx.moveTo(rx, -20);
      ctx.lineTo(rx + 70, -20);
      ctx.lineTo(rx - 190, vh);
      ctx.lineTo(rx - 300, vh);
      ctx.closePath();
      ctx.fill();
    }
  }
  let tint = null;
  if (t < 0.14) tint = `rgba(255,170,90,${0.22 * (1 - t / 0.14)})`;
  else if (t > 0.52 && t < 0.68) tint = `rgba(255,120,60,${0.26 * ((t - 0.52) / 0.16)})`;
  else if (t >= 0.68) tint = `rgba(18,24,64,${Math.min(0.52, (t - 0.68) * 2.4)})`;
  if (tint) {
    ctx.fillStyle = tint;
    ctx.fillRect(0, 0, vw, vh);
  }
  if (t >= 0.72) {
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (let i = 0; i < 90; i++) {
      const sx = (i * 389) % Math.max(1, vw);
      const sy = (i * 211) % Math.max(1, vh * 0.6);
      ctx.fillRect(sx, sy, 2, 2);
    }
  }
  // Drifting cloud shadows.
  for (let i = 0; i < 5; i++) {
    const cx = ((i * 620 + state.time * 0.018) % (vw + 520)) - 260;
    const cy = 90 + i * 150;
    for (const [ox, oy, rx, ry, a] of [[0, 0, 230, 58, 0.07], [40, 8, 180, 46, 0.08], [120, 22, 140, 38, 0.09]]) {
      ctx.fillStyle = `rgba(28,52,44,${a})`;
      ctx.beginPath();
      ctx.ellipse(cx + ox, cy + oy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (state.weather === 'rain') {
    ctx.strokeStyle = 'rgba(180,220,255,0.55)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let i = 0; i < 130; i++) {
      const rx = (i * 197 + state.time * 0.55) % Math.max(1, vw);
      const ry = (i * 149 + state.time * 0.9) % Math.max(1, vh);
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 5, ry + 17);
    }
    ctx.stroke();
  }
  // Ambient life by region: fireflies, petals, snow, embers, sea sparkles.
  const amb = {
    meadow: 'rgba(255,240,170,', pine: 'rgba(170,255,190,', coast: 'rgba(190,235,255,',
    snow: 'rgba(255,255,255,', desert: 'rgba(255,220,160,', ember: 'rgba(255,150,80,',
  }[state.region] || 'rgba(255,240,170,';
  for (let i = 0; i < 42; i++) {
    const ax = (i * 271 + Math.sin(state.time * 0.0006 + i * 2.1) * 60 + state.time * 0.012) % Math.max(1, vw);
    const ay = (i * 173 + Math.cos(state.time * 0.0008 + i * 1.7) * 44 + state.time * (state.region === 'snow' ? 0.03 : 0.008)) % Math.max(1, vh);
    const tw = 0.25 + 0.55 * Math.abs(Math.sin(state.time * 0.002 + i * 1.3));
    const px2 = ax < 0 ? ax + vw : ax;
    const py2 = ay < 0 ? ay + vh : ay;
    ctx.fillStyle = `${amb}${tw * 0.28})`;
    ctx.beginPath();
    ctx.arc(px2, py2, state.region === 'snow' ? 5 : 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `${amb}${tw})`;
    ctx.beginPath();
    ctx.arc(px2, py2, state.region === 'snow' ? 2.4 : 2, 0, Math.PI * 2);
    ctx.fill();
  }
  // Lantern glow around the courier as light fades.
  if (t > 0.5) {
    const cam = camera();
    const px = state.player.x - cam.x;
    const py = state.player.y - 20 - cam.y;
    const lamp = ctx.createRadialGradient(px, py, 10, px, py, 240);
    lamp.addColorStop(0, `rgba(255,205,110,${Math.min(0.4, (t - 0.5) * 0.9)})`);
    lamp.addColorStop(1, 'rgba(255,205,110,0)');
    ctx.fillStyle = lamp;
    ctx.beginPath(); ctx.arc(px, py, 240, 0, Math.PI * 2); ctx.fill();
  }
  // Warm edge vignette.
  const vg = ctx.createRadialGradient(vw / 2, vh / 2, Math.min(vw, vh) * 0.42, vw / 2, vh / 2, Math.max(vw, vh) * 0.78);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(0.72, 'rgba(24,30,44,0.1)');
  vg.addColorStop(1, 'rgba(10,16,30,0.36)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, vw, vh);
  // Colour grade: warm sunlight from the top, cool shade pooling below.
  // Two cached gradients; rebuilt only when the viewport changes.
  if (!drawSkyAndWeather.grade || drawSkyAndWeather.gw !== vw || drawSkyAndWeather.gh !== vh) {
    const warm = ctx.createLinearGradient(0, 0, vw * 0.35, vh);
    warm.addColorStop(0, 'rgba(255,196,96,0.13)');
    warm.addColorStop(0.45, 'rgba(255,196,96,0)');
    warm.addColorStop(1, 'rgba(38,64,110,0.12)');
    drawSkyAndWeather.grade = warm;
    drawSkyAndWeather.gw = vw;
    drawSkyAndWeather.gh = vh;
  }
  ctx.fillStyle = drawSkyAndWeather.grade;
  ctx.fillRect(0, 0, vw, vh);
  // Hurt flash: red edges closing in, gone in half a second.
  if (state.hurtFlash > 0.01) {
    const hf = ctx.createRadialGradient(vw / 2, vh / 2, Math.min(vw, vh) * 0.3, vw / 2, vh / 2, Math.max(vw, vh) * 0.72);
    hf.addColorStop(0, 'rgba(255,40,40,0)');
    hf.addColorStop(1, `rgba(220,30,40,${0.5 * state.hurtFlash})`);
    ctx.fillStyle = hf;
    ctx.fillRect(0, 0, vw, vh);
  }
}


// Big clear arrow at the screen edge pointing to the quest objective.
function drawObjectiveArrow(target) {
  if (!target || state.mode !== 'play') return;
  const cam = camera();
  const sx = target.x - cam.x;
  const sy = target.y - cam.y;
  if (sx > 60 && sx < vw - 60 && sy > 60 && sy < vh - 60) return;
  const cx = vw / 2;
  const cy = vh / 2;
  const ang = Math.atan2(sy - cy, sx - cx);
  const ex = Math.max(64, Math.min(vw - 64, cx + Math.cos(ang) * (vw / 2 - 70)));
  const ey = Math.max(150, Math.min(vh - 110, cy + Math.sin(ang) * (vh / 2 - 90)));
  const dist = Math.round(Math.hypot(target.x - state.player.x, target.y - state.player.y) / 10);
  ctx.save();
  ctx.translate(ex, ey);
  ctx.fillStyle = 'rgba(16,24,40,0.8)';
  ctx.beginPath(); ctx.arc(0, 0, 34, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#ffe66d'; ctx.lineWidth = 3; ctx.stroke();
  ctx.rotate(ang);
  ctx.fillStyle = '#ffe66d';
  ctx.beginPath();
  ctx.moveTo(20, 0); ctx.lineTo(-10, -13); ctx.lineTo(-4, 0); ctx.lineTo(-10, 13);
  ctx.closePath(); ctx.fill();
  ctx.rotate(-ang);
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`${dist}m`, 0, 52);
  ctx.restore();
  ctx.textAlign = 'left';
}

function drawHUD() {
  const p = state.player;
  const q = currentQuest();
  const target = questObjective();
  // Labelled HUD: every icon carries a short English word.
  const panelW = Math.min(304, vw - 32);
  panel(ctx, 16, 14, panelW, 132);
  ctx.textAlign = 'left';
  ctx.font = '20px system-ui, sans-serif';
  for (let i = 0; i < p.maxHearts; i++) {
    ctx.fillStyle = i < p.hearts ? '#ff5d73' : 'rgba(255,255,255,0.25)';
    ctx.fillText('♥', 28 + i * 25, 44);
  }
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.fillText('HP', 28 + p.maxHearts * 25 + 2, 44);
  ctx.fillStyle = '#ffe66d';
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`✦ Shards ${state.shardsGot}/${state.shards.length}`, 16 + panelW - 14, 44);
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.fillText('RUN', 28, 70);
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  roundRect(ctx, 62, 60, panelW - 92, 10, 5);
  ctx.fill();
  ctx.fillStyle = '#7bd88a';
  roundRect(ctx, 62, 60, (panelW - 92) * (p.stamina / 100), 10, 5);
  ctx.fill();
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.fillStyle = '#9be7ff';
  ctx.fillText(`⚔ Sword Lv.${state.orbitLevel}`, 26, 96);
  ctx.fillStyle = '#ffd9a8';
  ctx.fillText(`🪵 Wood ${state.wood}`, 124, 96);
  ctx.fillStyle = '#cfe8ff';
  const towersBuilt = state.towers.filter((tw) => tw.built).length;
  ctx.fillText(`🏹 Towers ${towersBuilt}/${state.towers.length}`, 212, 96);
  // Mira's health, named so the stakes are never a mystery.
  ctx.font = 'bold 13.5px system-ui, sans-serif';
  ctx.fillStyle = '#ff8fab';
  ctx.fillText('♥ Mira', 28, 122);
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  roundRect(ctx, 92, 112, panelW - 156, 10, 5);
  ctx.fill();
  ctx.fillStyle = state.centerHp > 35 ? '#ff8fab' : '#ff5d5d';
  roundRect(ctx, 92, 112, (panelW - 156) * Math.max(0, state.centerHp / state.centerMaxHp), 10, 5);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`${Math.ceil(Math.max(0, state.centerHp))}`, 16 + panelW - 52, 122);

  if (q) {
    const narrow = vw < 760;
    const w = narrow ? Math.min(304, vw - 32) : 316;
    const qx = narrow ? 16 : vw - w - 16;
    const qy = narrow ? 154 : 14;
    panel(ctx, qx, qy, w, 82);
    ctx.fillStyle = '#ffe66d';
    ctx.font = 'bold 12.5px system-ui, sans-serif';
    ctx.fillText(`✦ Quest ${state.questIndex + 1}/5`, qx + 18, qy + 24);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 19px system-ui, sans-serif';
    ctx.fillText(q.title, qx + 18, qy + 50);
    ctx.fillStyle = '#cfe8ff';
    ctx.font = '600 13.5px system-ui, sans-serif';
    const giver = NPCS.find((n) => n.id === q.giver);
    const objective = state.questStage === 'talk'
      ? `★ Talk to ${giver ? giver.name : ''}`
      : `★ Go: ${target ? target.label : q.brief}`;
    ctx.fillText(objective, qx + 18, qy + 72);
    if (target) {
      const dist = Math.round(Math.hypot(target.x - p.x, target.y - p.y) / 10);
      ctx.fillStyle = '#ffe66d';
      ctx.font = 'bold 14px system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(`★ ${dist}m`, qx + w - 16, qy + 24);
      ctx.textAlign = 'left';
    }
  }

  if (state.mode === 'play' || state.mode === 'win') {
    drawMinimap(ctx, state, vw - 216, vh - 176, 200, target);
    drawObjectiveArrow(target);
  }

  // Region / quest / wave banner on a dark pill, readable over any ground.
  if (state.banner && state.time < state.banner.until) {
    const remain = state.banner.until - state.time;
    const age = state.time - (state.banner.born || 0);
    ctx.globalAlpha = Math.min(1, remain / 600, age / 250 + 0.35);
    ctx.textAlign = 'center';
    const titleSize = Math.max(24, Math.min(40, vw / 22));
    ctx.font = `bold ${titleSize}px Georgia, system-ui, serif`;
    const titleW = ctx.measureText(state.banner.title).width;
    ctx.font = '600 15.5px system-ui, sans-serif';
    const subW = state.banner.sub ? ctx.measureText(state.banner.sub).width : 0;
    ctx.font = `bold ${titleSize}px Georgia, system-ui, serif`;
    const tw2 = Math.max(titleW, subW) + 64;
    const bw = Math.min(vw - 24, tw2);
    const by = vw < 760 ? 246 : 62;
    panel(ctx, vw / 2 - bw / 2, by, bw, state.banner.sub ? 84 : 62, 0.72);
    ctx.fillStyle = '#fff3d6';
    ctx.fillText(state.banner.title, vw / 2, by + titleSize + 8);
    if (state.banner.sub) {
      let subSize = 15.5;
      ctx.font = `600 ${subSize}px system-ui, sans-serif`;
      const subW2 = ctx.measureText(state.banner.sub).width;
      if (subW2 > bw - 36) {
        subSize = Math.max(11, subSize * (bw - 36) / subW2);
        ctx.font = `600 ${subSize}px system-ui, sans-serif`;
      }
      ctx.fillStyle = '#ffe9a8';
      ctx.fillText(state.banner.sub, vw / 2, by + titleSize + 36);
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
  }
}

function wrapText(text, x, y, maxWidth, lineHeight, maxLines) {
  // Character-based wrapping so Chinese text (no spaces) breaks correctly.
  let line = '';
  let lines = 0;
  for (const ch of text) {
    const test = line + ch;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, y + lines * lineHeight);
      lines++;
      if (lines >= maxLines) return;
      line = ch === ' ' ? '' : ch;
    } else line = test;
  }
  if (line && lines < maxLines) ctx.fillText(line, x, y + lines * lineHeight);
}

function drawTitle() {
  // Golden hour wash: indigo crown, amber horizon, low sun.
  const grad = ctx.createLinearGradient(0, 0, 0, vh);
  grad.addColorStop(0, 'rgba(24,28,66,0.55)');
  grad.addColorStop(0.42, 'rgba(120,52,66,0.18)');
  grad.addColorStop(0.72, 'rgba(255,140,60,0.12)');
  grad.addColorStop(1, 'rgba(20,16,40,0.66)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, vw, vh);
  const sunX = vw * 0.87;
  const sunY = vh * 0.24;
  const sun = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, vh * 0.62);
  sun.addColorStop(0, 'rgba(255,236,180,0.95)');
  sun.addColorStop(0.14, 'rgba(255,196,110,0.55)');
  sun.addColorStop(1, 'rgba(255,150,70,0)');
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, vw, vh);
  ctx.fillStyle = '#fff0c4';
  ctx.beginPath(); ctx.arc(sunX, sunY, Math.min(34, vh * 0.05), 0, Math.PI * 2); ctx.fill();
  // Birds drifting across the dusk.
  ctx.strokeStyle = 'rgba(30,26,54,0.8)';
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  for (let i = 0; i < 7; i++) {
    const bx = ((i * 263 + state.time * 0.014) % (vw + 160)) - 80;
    const by2 = vh * 0.1 + (i % 3) * 26 + Math.sin(state.time * 0.004 + i * 2) * 5;
    const flap = Math.sin(state.time * 0.012 + i * 1.7) * 4;
    ctx.beginPath();
    ctx.moveTo(bx - 11, by2 + flap);
    ctx.quadraticCurveTo(bx - 4, by2 - 5, bx, by2);
    ctx.quadraticCurveTo(bx + 4, by2 - 5, bx + 11, by2 + flap);
    ctx.stroke();
  }
  // Parallax silhouette ranges framing the village: far peaks, near pines,
  // a lighthouse left and a castle right — the whole vale in one frame.
  const ridge = (base, amp, color, seed) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, vh);
    for (let x = 0; x <= vw; x += 24) {
      const y = base - Math.abs(Math.sin(x * 0.004 + seed)) * amp
        - Math.abs(Math.sin(x * 0.011 + seed * 2)) * amp * 0.45;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(vw, vh);
    ctx.closePath();
    ctx.fill();
  };
  ridge(vh * 0.99, vh * 0.16, 'rgba(52,44,92,0.5)', 1.3);
  ridge(vh * 1.02, vh * 0.1, 'rgba(30,28,62,0.72)', 4.1);
  ctx.fillStyle = 'rgba(18,18,44,0.92)';
  // Lighthouse silhouette, beam sweeping.
  const lx = vw * 0.07;
  const ly = vh * 0.985;
  ctx.beginPath();
  ctx.moveTo(lx - 17, ly); ctx.lineTo(lx - 9, ly - vh * 0.21);
  ctx.lineTo(lx + 9, ly - vh * 0.21); ctx.lineTo(lx + 17, ly);
  ctx.closePath(); ctx.fill();
  ctx.fillRect(lx - 13, ly - vh * 0.245, 26, vh * 0.04);
  ctx.beginPath();
  ctx.moveTo(lx - 16, ly - vh * 0.245); ctx.lineTo(lx, ly - vh * 0.285);
  ctx.lineTo(lx + 16, ly - vh * 0.245); ctx.closePath(); ctx.fill();
  const beamA = Math.sin(state.time * 0.0006) * 0.5 - 0.35;
  const beam = ctx.createLinearGradient(lx, ly - vh * 0.225, lx + Math.cos(beamA) * vw * 0.34, ly - vh * 0.225 + Math.sin(beamA) * vw * 0.34);
  beam.addColorStop(0, 'rgba(255,240,190,0.4)');
  beam.addColorStop(1, 'rgba(255,240,190,0)');
  ctx.fillStyle = beam;
  ctx.beginPath();
  ctx.moveTo(lx, ly - vh * 0.225);
  ctx.lineTo(lx + Math.cos(beamA - 0.09) * vw * 0.34, ly - vh * 0.225 + Math.sin(beamA - 0.09) * vw * 0.34);
  ctx.lineTo(lx + Math.cos(beamA + 0.09) * vw * 0.34, ly - vh * 0.225 + Math.sin(beamA + 0.09) * vw * 0.34);
  ctx.closePath(); ctx.fill();
  // Castle silhouette right, pine fringe along the bottom.
  ctx.fillStyle = 'rgba(18,18,44,0.92)';
  const cx2 = vw * 0.93;
  ctx.fillRect(cx2 - 44, ly - vh * 0.13, 88, vh * 0.13);
  for (const dx of [-52, 34]) {
    ctx.fillRect(cx2 + dx, ly - vh * 0.19, 26, vh * 0.19);
    ctx.beginPath();
    ctx.moveTo(cx2 + dx - 5, ly - vh * 0.19);
    ctx.lineTo(cx2 + dx + 13, ly - vh * 0.255);
    ctx.lineTo(cx2 + dx + 31, ly - vh * 0.19);
    ctx.closePath(); ctx.fill();
  }
  for (let i = 0; i < 26; i++) {
    const px3 = (i / 25) * vw + Math.sin(i * 7.3) * 14;
    const ph = vh * (0.05 + ((i * 37) % 10) / 10 * 0.055);
    const pw = ph * 0.42;
    ctx.beginPath();
    ctx.moveTo(px3 - pw / 2, vh);
    ctx.lineTo(px3, vh - ph);
    ctx.lineTo(px3 + pw / 2, vh);
    ctx.closePath(); ctx.fill();
  }

  ctx.textAlign = 'center';
  const titleSize = Math.max(38, Math.min(92, vw / 11.5));
  const ty = vh * 0.13;
  ctx.fillStyle = '#ffe9a8';
  ctx.font = `bold ${Math.max(13, Math.min(19, vw / 58))}px system-ui, sans-serif`;
  ctx.strokeStyle = 'rgba(16,14,40,0.8)';
  ctx.lineWidth = 4;
  const kicker = '✦ TOWER-DEFENSE COURIER · OPEN WORLD ✦';
  ctx.strokeText(kicker, vw / 2, ty);
  ctx.fillText(kicker, vw / 2, ty);
  ctx.font = `bold ${titleSize}px Georgia, system-ui, serif`;
  ctx.lineWidth = Math.max(7, titleSize / 8);
  ctx.strokeStyle = 'rgba(26,16,44,0.85)';
  ctx.strokeText('Emberfall Vale', vw / 2, ty + titleSize * 1.12);
  const titleGrad = ctx.createLinearGradient(0, ty, 0, ty + titleSize * 1.2);
  titleGrad.addColorStop(0, '#fff7dd');
  titleGrad.addColorStop(0.55, '#ffd98a');
  titleGrad.addColorStop(1, '#ff9a4d');
  ctx.fillStyle = titleGrad;
  ctx.fillText('Emberfall Vale', vw / 2, ty + titleSize * 1.12);
  // The numbers are the pitch — and every one is true in game.
  const sub1 = '6 REGIONS · 8 LANDMARKS · 5 QUESTS';
  const sub2 = '4 Arrow Towers · Lv.1–10 Monsters · 8 Chests';
  const subSize = Math.max(15, Math.min(26, vw / 40));
  ctx.font = `bold ${subSize}px system-ui, sans-serif`;
  const pillW = Math.min(vw - 32, ctx.measureText(sub1).width + 56);
  const pillY = ty + titleSize * 1.12 + 20;
  panel(ctx, vw / 2 - pillW / 2, pillY, pillW, subSize + 26, 0.78);
  ctx.fillStyle = '#ffe66d';
  ctx.fillText(sub1, vw / 2, pillY + subSize + 9);
  ctx.font = `600 ${Math.max(13, subSize * 0.72)}px system-ui, sans-serif`;
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = 'rgba(16,14,40,0.85)';
  ctx.lineWidth = 4;
  ctx.strokeText(sub2, vw / 2, pillY + subSize + 42);
  ctx.fillText(sub2, vw / 2, pillY + subSize + 42);

  const pulse = 1 + Math.sin(state.time * 0.005) * 0.1;
  const playY = vh - Math.max(64, vh * 0.13);
  ctx.fillStyle = 'rgba(16,24,40,0.72)';
  ctx.beginPath(); ctx.arc(vw / 2, playY - 16, 40 * pulse, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#ffe66d';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = '#ffe66d';
  ctx.font = `bold ${Math.round(44 * pulse)}px system-ui, sans-serif`;
  ctx.fillText('▶', vw / 2 + 4, playY);
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = 'rgba(16,14,40,0.85)';
  ctx.lineWidth = 4;
  ctx.strokeText('PLAY', vw / 2, playY + 42);
  ctx.fillText('PLAY', vw / 2, playY + 42);
  ctx.textAlign = 'left';
}

function drawDialog() {
  const d = state.dialog;
  if (!d) return;
  const w = Math.min(860, vw - 80);
  const x = vw / 2 - w / 2;
  const y = vh - 196;
  panel(ctx, x, y, w, 150, 0.9);
  // Speaker portrait medallion.
  ctx.fillStyle = d.npc.color;
  ctx.beginPath();
  ctx.arc(x + 62, y + 62, 40, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#ffe66d';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.save();
  ctx.beginPath();
  ctx.arc(x + 62, y + 62, 38, 0, Math.PI * 2);
  ctx.clip();
  drawPerson(ctx, { x: x + 62, y: y + 96, faceX: 0, moving: false }, state.time,
    { color: d.npc.color, hat: d.npc.hat });
  ctx.restore();
  ctx.fillStyle = '#ffe66d';
  ctx.font = 'bold 19px Georgia, system-ui, serif';
  ctx.textAlign = 'left';
  ctx.fillText(d.npc.name, x + 124, y + 44);
  ctx.fillStyle = '#ffffff';
  ctx.font = '20px Georgia, system-ui, serif';
  wrapText(d.lines[d.index], x + 124, y + 80, w - 170, 27, 2);
  ctx.fillStyle = '#9be7ff';
  ctx.font = 'bold 14.5px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(d.index < d.lines.length - 1 ? '▸' : '✓', x + w - 24, y + 130);
  ctx.textAlign = 'left';
}

function drawWin() {
  ctx.fillStyle = 'rgba(13,21,38,0.55)';
  ctx.fillRect(0, 0, vw, vh);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe66d';
  ctx.font = 'bold 64px Georgia, system-ui, serif';
  ctx.strokeStyle = 'rgba(10,16,30,0.8)';
  ctx.lineWidth = 8;
  ctx.strokeText('✦ Beacon Festival ✦', vw / 2, vh * 0.34);
  ctx.fillText('✦ Beacon Festival ✦', vw / 2, vh * 0.34);
  const minutes = Math.max(1, Math.round((performance.now() - state.startedAt) / 60000));
  ctx.fillStyle = '#ffffff';
  ctx.font = '600 22px Georgia, system-ui, serif';
  ctx.fillText('Every parcel home!', vw / 2, vh * 0.34 + 52);
  panel(ctx, vw / 2 - 300, vh * 0.34 + 84, 600, 150, 0.85);
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillStyle = '#e8f1f8';
  ctx.fillText(`✦ 5/5   ·   🔥 4/4   ·   ★ 5/5`, vw / 2, vh * 0.34 + 132);
  ctx.fillText(`🪵 ${state.wood}   ·   👾 ${state.kills}   ·   📍 ${state.discovered.size}/8`, vw / 2, vh * 0.34 + 168);
  ctx.fillStyle = '#9be7ff';
  ctx.font = '600 16px system-ui, sans-serif';
  ctx.fillText(`⏱ ${minutes} min · ↻`, vw / 2, vh * 0.34 + 206);
  ctx.textAlign = 'left';
}

function drawOver() {
  ctx.fillStyle = 'rgba(30,10,16,0.62)';
  ctx.fillRect(0, 0, vw, vh);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ff8fab';
  ctx.font = 'bold 58px Georgia, system-ui, serif';
  ctx.strokeStyle = 'rgba(10,16,30,0.85)';
  ctx.lineWidth = 8;
  ctx.strokeText('🏠💔', vw / 2, vh * 0.4);
  ctx.fillText('🏠💔', vw / 2, vh * 0.4);
  ctx.fillStyle = '#ffffff';
  ctx.font = '600 24px Georgia, system-ui, serif';
  ctx.fillText('Mira is down!', vw / 2, vh * 0.4 + 52);
  ctx.fillStyle = '#ffe66d';
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillText('↻', vw / 2, vh * 0.4 + 104);
  ctx.textAlign = 'left';
}

// Circular touch joystick: press anywhere on the full screen and drag;
// the ring appears under your finger, the knob follows it.
function drawJoystick() {
  const baseR = 56;
  const knobR = 24;
  let bx = 86;
  let by = vh - 96;
  let kx = bx;
  let ky = by;
  let alpha = 0.35;
  if (joy.active) {
    bx = joy.sx; by = joy.sy;
    const d = Math.hypot(joy.dx, joy.dy);
    const cl = Math.min(d, baseR - 6);
    if (d > 0) { kx = bx + (joy.dx / d) * cl; ky = by + (joy.dy / d) * cl; }
    alpha = 0.85;
  }
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  ctx.arc(bx, by, baseR, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(13,21,38,0.45)';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(kx, ky, knobR, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,230,160,0.9)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(90,60,20,0.6)';
  ctx.stroke();
  ctx.restore();
}

function frame(now) {
  let dt = Math.min(0.05, (now - (frame.last || now)) / 1000);
  frame.last = now;
  if (state.hitstop > 0) { state.hitstop -= dt; dt *= 0.18; }
  update(dt);
  drawWorld();
  if (state.mode === 'title') drawTitle();
  else if (state.mode === 'map') drawFullMap(ctx, state, vw, vh, questObjective());
  else {
    drawHUD();
    if (state.mode === 'over') drawOver();
    if (state.mode === 'play') drawJoystick();
    if (state.mode === 'dialog') drawDialog();
    if (state.mode === 'win') drawWin();
  }
  requestAnimationFrame(frame);
}

// Screenshot staging: ?shot=cover|coast|towers|map poses the game so the
// entry screenshots are real renders of exactly what a player sees —
// sunset title, coast ride, tower battle and the full map.
function stageShot(name) {
  const p = state.player;
  state.weather = 'clear';
  state.weatherT = 9999;
  state.waveWarned = true;
  state.waveSpawned = true;
  const poseSlimes = (spots) => {
    spots.forEach(([x, y, level], i) => {
      const sl = state.slimes[i];
      if (!sl) return;
      sl.x = x; sl.y = y; sl.homeX = x; sl.homeY = y;
      sl.level = level;
      sl.maxHp = 1 + Math.ceil(level * 0.9);
      sl.hp = sl.maxHp;
      sl.color = level >= 8 ? '#e4572e' : level >= 5 ? '#c39bff' : slimeColors[i % 4];
    });
  };
  if (name === 'cover') {
    state.orbitLevel = 3;
    state.mode = 'title';
    p.x = 1120; p.y = 1490; p.faceX = 1;
    state.cart.x = 1250; state.cart.y = 1490;
    state.dayT = 0.6; // golden hour
    state.wood = 46;
    state.towers[2].built = true; state.towers[2].level = 3;
    state.towers[3].built = true; state.towers[3].level = 2;
    poseSlimes([[760, 1420, 3], [1620, 1380, 5]]);
  } else if (name === 'coast') {
    // Riding the shore road into Gull Lighthouse at sunset.
    state.orbitLevel = 2;
    state.mode = 'play';
    state.questIndex = 0;
    state.questStage = 'do';
    state.riding = true;
    p.x = 700; p.y = 1680; p.faceX = -1; p.faceY = 0.35; p.moving = true;
    state.cart.x = p.x; state.cart.y = p.y + 6; state.cart.faceX = -1; state.cart.moving = true;
    state.dayT = 0.6;
    state.wood = 24;
    state.shardsGot = 4;
    state.discovered.add('lighthouse');
    state.discovered.add('harbor');
    state.region = 'coast';
    poseSlimes([[900, 1620, 2], [980, 1880, 3], [760, 1980, 2]]);
  } else if (name === 'towers') {
    // The tower-defense heart: four towers firing on a monster wave.
    state.orbitLevel = 3;
    state.mode = 'play';
    state.playT = 90;
    state.questIndex = 0;
    state.questStage = 'do';
    p.x = 1180; p.y = 1410; p.faceX = 1; p.faceY = -0.3;
    state.cart.x = 1290; state.cart.y = 1500;
    state.dayT = 0.56;
    state.wood = 38;
    state.shardsGot = 7;
    state.towers.forEach((tw, i) => {
      tw.built = true;
      tw.level = [2, 3, 3, 2][i];
      tw.cd = i * 0.09;
    });
    poseSlimes([
      [1180, 1010, 4], [900, 1120, 3], [1480, 1100, 5], [700, 1380, 3],
      [1680, 1400, 6], [880, 1780, 4], [1500, 1800, 5], [1180, 1900, 3],
      [1020, 1240, 2], [1360, 1260, 3],
    ]);
    // Tough wave so the shot catches arrows mid-flight, not empty ground.
    for (let i = 0; i < 10; i++) { state.slimes[i].hp *= 7; state.slimes[i].maxHp = state.slimes[i].hp; }
    showBanner('👾 Monster Wave!', '🏹 Towers firing — defend Mira!', 60000);
  } else if (name === 'map') {
    state.mode = 'map';
    state.questIndex = 1;
    state.questStage = 'do';
    state.crystals[0].taken = true;
    p.x = 1180; p.y = 1420;
    state.dayT = 0.36;
    for (const id of ['harbor', 'windmill', 'lighthouse']) state.discovered.add(id);
  }
  state.banner && name !== 'towers' && (state.banner.until = state.time + 60000);
}
if (shotMode) stageShot(shotMode);

// A tiny read-only handle for automated play-testing.
window.__emberfall = {
  state,
  start: startGame,
  interact,
  toggleCart,
  swingSword,
  learnSkill,
  orbitBlades,
  buildTower,
  upgradeTower,
  towerStats,
  towerUpCost,
  solids,
};

requestAnimationFrame(frame);
