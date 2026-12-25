// Emberfall Vale — main loop, input, movement, combat, quests and screens.
// You are the vale courier: cross six regions on foot or by horse cart,
// deliver parcels, gather star crystals and relight the four beacons.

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
    hearts: 5, maxHearts: 5, stamina: 100, coins: 12, swing: 0, hurtT: 0, stepT: 0,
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
  muted: false,
  startedAt: 0,
};

const slimeRnd = mulberry32(4242);
const slimeColors = ['#7bd88a', '#6fc3df', '#f2a7c3', '#ffd166'];
for (let i = 0; i < 26; i++) {
  const x = 500 + slimeRnd() * 2700;
  const y = 300 + slimeRnd() * 2000;
  if (isWater(x, y)) continue;
  state.slimes.push({
    x, y, homeX: x, homeY: y, hp: 2, seed: slimeRnd() * 9,
    color: slimeColors[i % 4], flash: 0, hopT: slimeRnd() * 2,
  });
}

const keys = new Set();
window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  ensureAudio();
  if (state.mode === 'title' && (k === 'enter' || k === ' ')) startGame();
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
  if (state.mode === 'title') { startGame(); return; }
  if (state.mode === 'dialog') { advanceDialog(); return; }
  if (state.mode === 'map') { state.mode = 'play'; return; }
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
    if (Math.hypot(wx - state.player.x, wy - state.player.y) < 70) swingSword();
    else state.clickTarget = { x: wx, y: wy };
  }
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);

function startGame() {
  state.mode = 'play';
  state.startedAt = performance.now();
  showBanner('Emberfall Meadows', 'Talk to Postmistress Mira — press E');
  sfx.quest();
}

function showBanner(title, sub) {
  state.banner = { title, sub, born: state.time, until: state.time + 3400 };
}

function floater(x, y, text, color = '#ffe66d') {
  state.floaters.push({ x, y, text, color, born: state.time });
}

function burst(x, y, color, n = 16) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 40 + Math.random() * 130;
    state.particles.push({
      x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 50,
      life: 0.6 + Math.random() * 0.7, born: state.time, color,
      size: 2.5 + Math.random() * 4,
    });
  }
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
      mira: 'Mira: "Every road in the vale starts at my post office, dear."',
      tomas: 'Tomas: "Wind off the Gullcry could strip paint. Lovely, eh?"',
      wren: 'Wren: "Barley is high this year. The mill never sleeps."',
      sable: 'Sable: "I have charted every dune. Twice. They move."',
      oka: 'Oka: "Ember gems glow warm. Best pocket-warmers in the vale."',
    };
    state.dialog = { npc, lines: [smallTalk[npc.id]], index: 0, then: null };
    state.mode = 'dialog';
    return;
  }
  // Light a beacon.
  for (const b of state.beacons) {
    if (!b.lit && Math.hypot(b.x - p.x, b.y - p.y) < 92) {
      if (q && q.id === 'beacons' && state.questStage === 'do') {
        b.lit = true;
        burst(b.x, b.y - 84, '#ffb454', 34);
        sfx.beacon();
        const lit = state.beacons.filter((x) => x.lit).length;
        floater(b.x, b.y - 130, `Beacon lit ${lit}/4`, '#ffb454');
        if (lit === 4) completeQuest();
      } else {
        floater(b.x, b.y - 110, 'Cold. It needs a star crystal.', '#cfe8ff');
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
  state.player.coins += q.reward;
  floater(state.player.x, state.player.y - 80, `+${q.reward} coins`, '#ffe66d');
  burst(state.player.x, state.player.y - 40, '#ffe66d', 26);
  sfx.fanfare();
  state.questIndex++;
  state.questStage = 'talk';
  const next = currentQuest();
  if (next) {
    const npc = NPCS.find((n) => n.id === next.giver);
    showBanner('Quest complete!', `Next: find ${npc.name}`);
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
    floater(p.x, p.y - 70, 'On foot', '#ffffff');
  } else if (Math.hypot(state.cart.x - p.x, state.cart.y - p.y) < 110) {
    state.riding = true;
    state.clickTarget = null;
    floater(p.x, p.y - 80, 'Riding the courier cart!', '#ffe66d');
    sfx.hoof();
  } else {
    floater(p.x, p.y - 70, 'The cart is parked by the village post office', '#cfe8ff');
  }
}

function swingSword() {
  if (state.mode !== 'play' || state.riding) return;
  const p = state.player;
  if (p.swing > 0.35) return;
  p.swing = 1;
  sfx.swing();
  for (const s of state.slimes) {
    if (Math.hypot(s.x - p.x, s.y - p.y) < 92) {
      s.hp--;
      s.flash = 0.18;
      s.x += p.faceX * 34;
      s.y += p.faceY * 24;
      burst(s.x, s.y - 10, s.color, 10);
      if (s.hp <= 0) {
        s.dead = true;
        state.kills++;
        state.player.coins += 3;
        floater(s.x, s.y - 44, '+3 coins', '#ffe66d');
        sfx.coin();
      } else sfx.pop();
    }
  }
  state.slimes = state.slimes.filter((s) => !s.dead);
}

function update(dt) {
  state.time += dt * 1000;
  const p = state.player;
  state.dayT = (state.dayT + dt / 240) % 1;
  state.weatherT -= dt;
  if (state.weatherT <= 0) {
    state.weatherT = 26 + Math.random() * 30;
    state.weather = Math.random() < 0.3 ? 'rain' : 'clear';
  }
  if (state.mode === 'play') {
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
    const speed = state.riding ? 430 : sprint ? 330 : 215;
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
        floater(l.x, l.y - 120, `Discovered: ${l.name}`, l.color);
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
          floater(c.x, c.y - 90, `Star crystal ${got}/5`, '#9be7ff');
          if (got === 5) {
            state.dialog = {
              npc: NPCS.find((n) => n.id === 'tomas'),
              lines: [q.done], index: 0, then: 'complete',
            };
            state.mode = 'dialog';
          }
        } else {
          floater(c.x, c.y - 90, 'A star crystal hums softly…', '#9be7ff');
        }
      }
    }
    // Slimes wander, hop toward the courier, and bump for a heart.
    for (const s of state.slimes) {
      s.flash = Math.max(0, s.flash - dt);
      s.hopT -= dt;
      const dist = Math.hypot(p.x - s.x, p.y - s.y);
      if (s.hopT <= 0) {
        s.hopT = 0.7 + Math.random() * 0.8;
        const tx = dist < 300 ? p.x : s.homeX + (Math.random() - 0.5) * 220;
        const ty = dist < 300 ? p.y : s.homeY + (Math.random() - 0.5) * 220;
        const d = Math.hypot(tx - s.x, ty - s.y) || 1;
        const nx = s.x + ((tx - s.x) / d) * 44;
        const ny = s.y + ((ty - s.y) / d) * 44;
        if (!isWater(nx, ny)) { s.x = nx; s.y = ny; }
      }
      if (dist < 42 && p.hurtT <= 0 && !state.riding) {
        p.hearts--;
        p.hurtT = 1.1;
        sfx.hurt();
        burst(p.x, p.y - 30, '#ff6b6b', 14);
        if (p.hearts <= 0) {
          p.hearts = p.maxHearts;
          p.x = 1180; p.y = 1420;
          state.riding = false;
          state.cart.x = 1265; state.cart.y = 1420;
          showBanner('You wake at the post office', 'Mira patched you up. The vale awaits!');
        }
      }
    }
    musicTick(performance.now());
  }
  state.particles = state.particles.filter((pt) => state.time - pt.born < pt.life * 1000);
  state.floaters = state.floaters.filter((f) => state.time - f.born < 2400);
}

function drawWorld() {
  const cam = camera();
  ctx.drawImage(state.terrain, cam.x, cam.y, vw, vh, 0, 0, vw, vh);
  ctx.save();
  ctx.translate(-cam.x, -cam.y);

  // Animated water sparkle along the shore and river.
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  for (let i = 0; i < 46; i++) {
    const wx = cam.x + ((i * 173 + state.time * 0.02) % Math.max(1, vw));
    const wy = cam.y + ((i * 269) % Math.max(1, vh));
    if (isWater(wx, wy)) ctx.fillRect(wx, wy, 14, 2.4);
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
    if (o.x < cam.x - 190 || o.x > cam.x + vw + 190 || o.y < cam.y - 230 || o.y > cam.y + vh + 190) continue;
    drawables.push({ y: o.y, draw: () => drawSolid(ctx, o, state.time) });
  }
  for (const b of state.beacons) drawables.push({ y: b.y, draw: () => drawBeacon(ctx, b, state.time) });
  for (const c of state.crystals) {
    if (!c.taken) drawables.push({ y: c.y, draw: () => drawCrystal(ctx, c, state.time) });
  }
  for (const s of state.slimes) drawables.push({ y: s.y, draw: () => drawSlime(ctx, s, state.time) });
  for (const npc of NPCS) {
    drawables.push({
      y: npc.y,
      draw: () => {
        drawPerson(ctx, { ...npc, faceX: 0, moving: false }, state.time, { color: npc.color, hat: npc.hat });
        if (state.mode === 'title') return;
        ctx.font = 'bold 14.5px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = 'rgba(10,16,30,0.75)';
        ctx.lineWidth = 4;
        ctx.strokeText(npc.name, npc.x, npc.y - 78);
        ctx.fillText(npc.name, npc.x, npc.y - 78);
        const q = currentQuest();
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

  // Particles and floating text.
  for (const pt of state.particles) {
    const age = (state.time - pt.born) / 1000;
    ctx.globalAlpha = Math.max(0, 1 - age / pt.life);
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(pt.x + pt.vx * age, pt.y + pt.vy * age + 130 * age * age, pt.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.font = 'bold 19px system-ui, sans-serif';
  ctx.textAlign = 'center';
  for (const f of state.floaters) {
    const age = (state.time - f.born) / 1000;
    ctx.globalAlpha = Math.max(0, 1 - age / 2.4);
    ctx.fillStyle = f.color;
    ctx.strokeStyle = 'rgba(10,16,30,0.8)';
    ctx.lineWidth = 4;
    ctx.strokeText(f.text, f.x, f.y - age * 42);
    ctx.fillText(f.text, f.x, f.y - age * 42);
  }
  ctx.globalAlpha = 1;
  ctx.restore();

  drawSkyAndWeather();
}

function drawSkyAndWeather() {
  // Day cycle tint: dawn gold, noon clear, dusk amber, night indigo.
  const t = state.dayT;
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
  ctx.fillStyle = 'rgba(30,50,40,0.13)';
  for (let i = 0; i < 5; i++) {
    const cx = ((i * 620 + state.time * 0.018) % (vw + 520)) - 260;
    const cy = 90 + i * 150;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 210, 52, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 130, cy + 22, 150, 40, 0, 0, Math.PI * 2);
    ctx.fill();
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
  // Warm edge vignette.
  const vg = ctx.createRadialGradient(vw / 2, vh / 2, Math.min(vw, vh) * 0.42, vw / 2, vh / 2, Math.max(vw, vh) * 0.78);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(10,16,30,0.34)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, vw, vh);
}

function drawHUD() {
  const p = state.player;
  const q = currentQuest();
  const target = questObjective();
  // Hearts, coins, stamina.
  panel(ctx, 16, 14, 252, 86);
  ctx.font = '24px system-ui, sans-serif';
  ctx.textAlign = 'left';
  for (let i = 0; i < p.maxHearts; i++) {
    ctx.fillStyle = i < p.hearts ? '#ff5d73' : 'rgba(255,255,255,0.25)';
    ctx.fillText('♥', 30 + i * 30, 48);
  }
  ctx.fillStyle = '#ffe66d';
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillText(`◉ ${p.coins}`, 196, 48);
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  roundRect(ctx, 30, 62, 200, 12, 6);
  ctx.fill();
  ctx.fillStyle = '#7bd88a';
  roundRect(ctx, 30, 62, 200 * (p.stamina / 100), 12, 6);
  ctx.fill();
  ctx.fillStyle = '#cfe8ff';
  ctx.font = '600 12.5px system-ui, sans-serif';
  ctx.fillText(state.riding ? 'RIDING · F to hop off' : 'SHIFT sprint', 30, 94);

  // Quest tracker.
  if (q) {
    const w = 392;
    panel(ctx, vw - w - 16, 14, w, 104);
    ctx.fillStyle = '#ffe66d';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.fillText(`✦ QUEST ${state.questIndex + 1}/5`, vw - w + 2, 40);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px Georgia, serif';
    ctx.fillText(q.title, vw - w + 2, 66);
    ctx.fillStyle = '#cfe8ff';
    ctx.font = '13.5px system-ui, sans-serif';
    const line = state.questStage === 'talk'
      ? `Talk to ${NPCS.find((n) => n.id === q.giver).name}  (follow the gold route)`
      : q.brief;
    wrapText(line, vw - w + 2, 90, w - 48, 17, 2);
    if (target) {
      const dist = Math.round(Math.hypot(target.x - p.x, target.y - p.y) / 10);
      ctx.fillStyle = '#ffe66d';
      ctx.font = 'bold 14px system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(`★ ${target.label} · ${dist}m`, vw - 32, 40);
      ctx.textAlign = 'left';
    }
  }

  // Minimap bottom-right, controls bottom-left (hidden under dialog/map).
  if (state.mode === 'play' || state.mode === 'win') {
    drawMinimap(ctx, state, vw - 216, vh - 176, 200, target);
    panel(ctx, 16, vh - 64, 470, 48, 0.62);
    ctx.fillStyle = '#e8f1f8';
    ctx.font = '600 14.5px system-ui, sans-serif';
    ctx.fillText('WASD move · E talk / light · F cart · SPACE sword · M map · click to walk', 30, vh - 35);
  }

  // Context prompt.
  const prompt = contextPrompt();
  if (prompt && state.mode === 'play') {
    ctx.font = 'bold 17px system-ui, sans-serif';
    const w = ctx.measureText(prompt).width + 44;
    panel(ctx, vw / 2 - w / 2, vh - 128, w, 42, 0.85);
    ctx.fillStyle = '#ffe66d';
    ctx.textAlign = 'center';
    ctx.fillText(prompt, vw / 2, vh - 101);
    ctx.textAlign = 'left';
  }

  // Region / quest banner.
  if (state.banner && state.time < state.banner.until) {
    const remain = state.banner.until - state.time;
    const age = state.time - (state.banner.born || 0);
    ctx.globalAlpha = Math.min(1, remain / 600, age / 250 + 0.35);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff3d6';
    ctx.font = 'bold 40px Georgia, serif';
    ctx.strokeStyle = 'rgba(10,16,30,0.65)';
    ctx.lineWidth = 6;
    ctx.strokeText(state.banner.title, vw / 2, 96);
    ctx.fillText(state.banner.title, vw / 2, 96);
    if (state.banner.sub) {
      ctx.font = '600 17px system-ui, sans-serif';
      ctx.fillStyle = '#ffe9a8';
      ctx.strokeText(state.banner.sub, vw / 2, 124);
      ctx.fillText(state.banner.sub, vw / 2, 124);
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
  }
}

function contextPrompt() {
  const p = state.player;
  for (const npc of NPCS) {
    if (Math.hypot(npc.x - p.x, npc.y - p.y) < 86) return `E — Talk to ${npc.name}`;
  }
  for (const b of state.beacons) {
    if (!b.lit && Math.hypot(b.x - p.x, b.y - p.y) < 92) return 'E — Light the beacon';
  }
  if (!state.riding && Math.hypot(state.cart.x - p.x, state.cart.y - p.y) < 110) {
    return 'F — Ride the courier cart';
  }
  return null;
}

function wrapText(text, x, y, maxWidth, lineHeight, maxLines) {
  const words = text.split(' ');
  let line = '';
  let lines = 0;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, y + lines * lineHeight);
      lines++;
      if (lines >= maxLines) return;
      line = word;
    } else line = test;
  }
  if (line && lines < maxLines) ctx.fillText(line, x, y + lines * lineHeight);
}

function drawTitle() {
  const grad = ctx.createLinearGradient(0, 0, 0, vh);
  grad.addColorStop(0, 'rgba(13,21,38,0.42)');
  grad.addColorStop(0.55, 'rgba(13,21,38,0.08)');
  grad.addColorStop(1, 'rgba(13,21,38,0.62)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, vw, vh);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe66d';
  ctx.font = 'bold 19px system-ui, sans-serif';
  ctx.fillText('✦  A N   O P E N   W O R L D   C O U R I E R   A D V E N T U R E  ✦', vw / 2, vh * 0.16);
  ctx.font = 'bold 92px Georgia, serif';
  ctx.strokeStyle = 'rgba(10,16,30,0.75)';
  ctx.lineWidth = 10;
  ctx.strokeText('Emberfall Vale', vw / 2, vh * 0.16 + 96);
  const titleGrad = ctx.createLinearGradient(0, vh * 0.16, 0, vh * 0.16 + 100);
  titleGrad.addColorStop(0, '#fff3d6');
  titleGrad.addColorStop(1, '#ffb454');
  ctx.fillStyle = titleGrad;
  ctx.fillText('Emberfall Vale', vw / 2, vh * 0.16 + 96);
  ctx.font = '600 21px Georgia, serif';
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = 'rgba(10,16,30,0.7)';
  ctx.lineWidth = 5;
  const sub = 'Cross six regions on foot or by horse cart. Deliver the parcels,';
  const sub2 = 'gather the star crystals and relight the four beacons.';
  ctx.strokeText(sub, vw / 2, vh * 0.16 + 140);
  ctx.fillText(sub, vw / 2, vh * 0.16 + 140);
  ctx.strokeText(sub2, vw / 2, vh * 0.16 + 170);
  ctx.fillText(sub2, vw / 2, vh * 0.16 + 170);

  const bw = 560;
  panel(ctx, vw / 2 - bw / 2, vh - 196, bw, 150, 0.82);
  ctx.fillStyle = '#ffe66d';
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillText('▶  Press ENTER or click to start delivering', vw / 2, vh - 152);
  ctx.fillStyle = '#e8f1f8';
  ctx.font = '600 16.5px system-ui, sans-serif';
  ctx.fillText('WASD / arrows move · SHIFT sprint · E talk & light beacons', vw / 2, vh - 116);
  ctx.fillText('F ride the cart · SPACE sword vs slimes · M full map · N mute', vw / 2, vh - 88);
  ctx.fillStyle = '#9be7ff';
  ctx.font = '600 15px system-ui, sans-serif';
  ctx.fillText('8 landmarks · 5 quests · day & night · rain · one very good horse', vw / 2, vh - 60);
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
  ctx.font = 'bold 19px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText(d.npc.name, x + 124, y + 44);
  ctx.fillStyle = '#ffffff';
  ctx.font = '20px Georgia, serif';
  wrapText(d.lines[d.index], x + 124, y + 80, w - 160, 27, 3);
  ctx.fillStyle = '#9be7ff';
  ctx.font = 'bold 14.5px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(d.index < d.lines.length - 1 ? 'E ▸' : 'E — done', x + w - 24, y + 130);
  ctx.textAlign = 'left';
}

function drawWin() {
  ctx.fillStyle = 'rgba(13,21,38,0.55)';
  ctx.fillRect(0, 0, vw, vh);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe66d';
  ctx.font = 'bold 64px Georgia, serif';
  ctx.strokeStyle = 'rgba(10,16,30,0.8)';
  ctx.lineWidth = 8;
  ctx.strokeText('✦ The Beacon Festival ✦', vw / 2, vh * 0.34);
  ctx.fillText('✦ The Beacon Festival ✦', vw / 2, vh * 0.34);
  const minutes = Math.max(1, Math.round((performance.now() - state.startedAt) / 60000));
  ctx.fillStyle = '#ffffff';
  ctx.font = '600 22px Georgia, serif';
  ctx.fillText('Every road lit, every parcel home. The vale is yours, courier.', vw / 2, vh * 0.34 + 52);
  panel(ctx, vw / 2 - 300, vh * 0.34 + 84, 600, 150, 0.85);
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillStyle = '#e8f1f8';
  ctx.fillText(`Quests 5/5   ·   Beacons 4/4   ·   Crystals 5/5`, vw / 2, vh * 0.34 + 132);
  ctx.fillText(`Coins ◉ ${state.player.coins}   ·   Slimes bopped ${state.kills}   ·   Landmarks ${state.discovered.size}/8`, vw / 2, vh * 0.34 + 168);
  ctx.fillStyle = '#9be7ff';
  ctx.font = '600 16px system-ui, sans-serif';
  ctx.fillText(`Delivered in about ${minutes} minute${minutes > 1 ? 's' : ''} · Keep exploring, or refresh to ride again`, vw / 2, vh * 0.34 + 206);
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
  const dt = Math.min(0.05, (now - (frame.last || now)) / 1000);
  frame.last = now;
  update(dt);
  drawWorld();
  if (state.mode === 'title') drawTitle();
  else if (state.mode === 'map') drawFullMap(ctx, state, vw, vh, questObjective());
  else {
    drawHUD();
    if (state.mode === 'play') drawJoystick();
    if (state.mode === 'dialog') drawDialog();
    if (state.mode === 'win') drawWin();
  }
  requestAnimationFrame(frame);
}

// Screenshot staging: ?shot=cover|ride|quest|map poses the game so the
// entry screenshots are real renders of exactly what a player sees.
function stageShot(name) {
  const p = state.player;
  state.weather = 'clear';
  state.weatherT = 9999;
  if (name === 'cover') {
    state.mode = 'title';
    p.x = 1180; p.y = 1500; p.faceX = 1;
    state.cart.x = 1290; state.cart.y = 1500;
    state.dayT = 0.3;
  } else if (name === 'ride') {
    state.mode = 'play';
    state.questIndex = 2;
    state.questStage = 'do';
    state.beacons[0].lit = true;
    state.riding = true;
    p.x = 1700; p.y = 905; p.faceX = 1; p.faceY = -0.4; p.moving = true;
    state.cart.x = p.x; state.cart.y = p.y + 6; state.cart.faceX = 1; state.cart.moving = true;
    state.dayT = 0.58;
    state.discovered.add('castle');
    state.discovered.add('windmill');
  } else if (name === 'quest') {
    state.mode = 'dialog';
    state.questIndex = 0;
    state.questStage = 'talk';
    p.x = 1110; p.y = 1406; p.faceX = 1;
    state.cart.x = 1265; state.cart.y = 1420;
    state.dayT = 0.34;
    state.dialog = {
      npc: NPCS[0],
      lines: QUESTS[0].dialog,
      index: 0,
      then: 'accept',
    };
  } else if (name === 'map') {
    state.mode = 'map';
    state.questIndex = 1;
    state.questStage = 'do';
    state.crystals[0].taken = true;
    p.x = 1620; p.y = 1080;
    state.dayT = 0.36;
  }
  state.banner && (state.banner.until = state.time + 60000);
}
if (shotMode) stageShot(shotMode);

// A tiny read-only handle for automated play-testing.
window.__emberfall = {
  state,
  start: startGame,
  interact,
  toggleCart,
  swingSword,
};

requestAnimationFrame(frame);
