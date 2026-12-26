// Renderer: every sprite is drawn with canvas paths — trees, houses,
// landmarks, the courier, NPCs, slimes and the cart — plus the HUD,
// minimap and full-screen map. Sorted by y so the world has depth.

import { WORLD, LANDMARKS, ROADS, regionAt } from './world.js';

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function shadow(ctx, x, y, rx, ry) {
  // Sun from the top-left: soft offset shade, darker core.
  ctx.fillStyle = 'rgba(24,48,30,0.16)';
  ctx.beginPath();
  ctx.ellipse(x + rx * 0.22, y + ry * 0.4, rx * 1.18, ry * 1.25, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(20,40,25,0.3)';
  ctx.beginPath();
  ctx.ellipse(x + rx * 0.1, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

function pine(ctx, o, snowy) {
  const s = o.s;
  ctx.save();
  ctx.translate(o.x, o.y);
  ctx.rotate(((o.v || 0.5) - 0.5) * 0.05);
  ctx.translate(-o.x, -o.y);
  shadow(ctx, o.x, o.y + 4, 26 * s, 9 * s);
  ctx.fillStyle = '#6b4632';
  ctx.fillRect(o.x - 4 * s, o.y - 16 * s, 8 * s, 18 * s);
  const fam = Math.floor((o.hue || 0) * 3) % 3;
  const greens = snowy
    ? [['#35704f', '#43845e', '#529a6e'], ['#2c6355', '#387a66', '#479177'], ['#3d7a4a', '#4c9159', '#5fae6d']][fam]
    : [['#265c34', '#2f7442', '#3c8a50'], ['#1f5c4a', '#27755c', '#338c6e'], ['#3a6b2a', '#4a8436', '#5c9c44']][fam];
  const lights = snowy ? ['#4c9169', '#5da87a', '#74bd8f'] : ['#38804c', '#45975c', '#55ad6a'];
  const lean = ((o.v || 0.5) - 0.5) * 7 * s;
  const tall = 0.85 + (o.v || 0.5) * 0.45;
  for (let i = 0; i < 3; i++) {
    const w = (46 - i * 11) * s * (0.82 + (o.hue || 0) * 0.4);
    const top = o.y - (34 + i * 30 * tall) * s;
    // Dark underside, then the lit face, then a sunlit left edge.
    ctx.fillStyle = 'rgba(16,44,26,0.55)';
    ctx.beginPath();
    ctx.moveTo(o.x - w / 2, top + 37 * s);
    ctx.lineTo(o.x, top + 4 * s);
    ctx.lineTo(o.x + w / 2, top + 37 * s);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = greens[i];
    ctx.beginPath();
    ctx.moveTo(o.x - w / 2, top + 34 * s);
    ctx.lineTo(o.x, top);
    ctx.lineTo(o.x + w / 2, top + 34 * s);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = lights[i];
    ctx.beginPath();
    ctx.moveTo(o.x - w / 2, top + 34 * s);
    ctx.lineTo(o.x, top);
    ctx.lineTo(o.x - w * 0.08, top + 34 * s);
    ctx.closePath();
    ctx.fill();
    if (snowy) {
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      ctx.moveTo(o.x - w * 0.22, top + 15 * s);
      ctx.lineTo(o.x, top);
      ctx.lineTo(o.x + w * 0.22, top + 15 * s);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.restore();
}

function oak(ctx, o) {
  const s = o.s;
  shadow(ctx, o.x, o.y + 5, 34 * s, 11 * s);
  ctx.strokeStyle = '#6b4632';
  ctx.lineWidth = 9 * s;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(o.x, o.y);
  ctx.quadraticCurveTo(o.x + 4 * s, o.y - 26 * s, o.x - 2 * s, o.y - 44 * s);
  ctx.stroke();
  const wob = 0.85 + (o.v || 0.5) * 0.4;
  const blobs = [[0, -66, 34 * wob], [-26, -50, 25], [26, -52, 26 * (2 - wob)], [0, -42, 27]];
  // Canopy families: mostly green, some autumn, cherry and golden trees
  // so a wood never reads as one stamped sprite.
  const fam = o.hue < 0.72 ? 0 : o.hue < 0.82 ? 1 : o.hue < 0.9 ? 2 : 3;
  const shade = ['rgba(28,74,36,0.85)', 'rgba(122,58,24,0.85)', 'rgba(150,72,104,0.85)', 'rgba(140,104,26,0.85)'][fam];
  const hi = ['#8fe07a', '#ffc46b', '#ffd3e2', '#ffe98a'][fam];
  const mid = [
    ['#459544', '#55b052', '#67c75e', '#4ea64c'],
    ['#e07a35', '#ef8f3f', '#f5a94b', '#d96c2e'],
    ['#f2a7c3', '#f7bcd2', '#f9cddc', '#ee97b6'],
    ['#e9c94e', '#f2d86b', '#f7e58a', '#dfba3c'],
  ][fam];
  const deep = ['#35793c', '#b3541e', '#d67ba0', '#c39a26'][fam];
  // Deep shade under the canopy first.
  ctx.fillStyle = shade;
  blobs.forEach(([dx, dy, r]) => {
    ctx.beginPath();
    ctx.arc(o.x + dx * s, o.y + (dy + 7) * s, r * s, 0, Math.PI * 2);
    ctx.fill();
  });
  blobs.forEach(([dx, dy, r], i) => {
    const g = ctx.createRadialGradient(
      o.x + (dx - r * 0.35) * s, o.y + (dy - r * 0.4) * s, r * 0.15 * s,
      o.x + dx * s, o.y + dy * s, r * s,
    );
    g.addColorStop(0, hi);
    g.addColorStop(0.55, mid[(i + Math.floor(o.hue * 4)) % 4]);
    g.addColorStop(1, deep);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(o.x + dx * s, o.y + dy * s, r * s, 0, Math.PI * 2);
    ctx.fill();
  });
  // Sunlit leaf sparkles.
  ctx.fillStyle = 'rgba(255,248,190,0.75)';
  for (let i = 0; i < 7; i++) {
    const a = o.hue * 11 + i * 0.9;
    ctx.beginPath();
    ctx.arc(o.x + Math.cos(a) * 24 * s - 8 * s, o.y - 66 * s + Math.sin(a) * 15 * s, 2.6 * s, 0, Math.PI * 2);
    ctx.fill();
  }
  if (fam === 0 && o.v > 0.55) {
    ctx.fillStyle = '#e4572e';
    for (let i = 0; i < 6; i++) {
      const a = o.hue * 9 + i * 1.13;
      ctx.beginPath();
      ctx.arc(o.x + Math.cos(a) * 26 * s, o.y - 58 * s + Math.sin(a) * 18 * s, 3.6 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,220,180,0.9)';
      ctx.beginPath();
      ctx.arc(o.x + Math.cos(a) * 26 * s - 1.2 * s, o.y - 59.4 * s + Math.sin(a) * 18 * s, 1.3 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e4572e';
    }
  }
}

function house(ctx, o, time = 0) {
  shadow(ctx, o.x, o.y + 34, 58, 15);
  const wall = ctx.createLinearGradient(o.x - 46, 0, o.x + 46, 0);
  wall.addColorStop(0, '#fdf3dc');
  wall.addColorStop(0.6, '#f6ead2');
  wall.addColorStop(1, '#e2cda4');
  ctx.fillStyle = wall;
  ctx.fillRect(o.x - 46, o.y - 34, 92, 68);
  // Stone foundation + timber corners.
  ctx.fillStyle = '#b8a88e';
  ctx.fillRect(o.x - 46, o.y + 24, 92, 10);
  ctx.fillStyle = 'rgba(124,82,48,0.55)';
  ctx.fillRect(o.x - 46, o.y - 34, 5, 68);
  ctx.fillRect(o.x + 41, o.y - 34, 5, 68);
  ctx.fillRect(o.x - 46, o.y - 36, 92, 5);
  ctx.fillStyle = o.roof;
  ctx.beginPath();
  ctx.moveTo(o.x - 58, o.y - 30);
  ctx.lineTo(o.x, o.y - 82);
  ctx.lineTo(o.x + 58, o.y - 30);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.2)';
  ctx.beginPath();
  ctx.moveTo(o.x, o.y - 82);
  ctx.lineTo(o.x + 58, o.y - 30);
  ctx.lineTo(o.x, o.y - 30);
  ctx.closePath();
  ctx.fill();
  // Roof tile rows following the slope + bright ridge.
  ctx.strokeStyle = 'rgba(0,0,0,0.18)';
  ctx.lineWidth = 2;
  for (let r = 1; r <= 3; r++) {
    const yy = o.y - 82 + r * 14;
    const half = 58 * (r * 14) / 52;
    ctx.beginPath();
    ctx.moveTo(o.x - half, yy);
    ctx.lineTo(o.x + half, yy);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(o.x - 58, o.y - 30);
  ctx.lineTo(o.x, o.y - 82);
  ctx.stroke();
  // Eaves shadow on the wall.
  ctx.fillStyle = 'rgba(90,60,30,0.25)';
  ctx.fillRect(o.x - 46, o.y - 31, 92, 7);
  ctx.fillStyle = '#7c5230';
  roundRect(ctx, o.x - 11, o.y - 6, 22, 40, 9);
  ctx.fill();
  // Warm window glow with cross frames and flower boxes.
  for (const wx of [o.x - 36, o.x + 20]) {
    const wg = ctx.createRadialGradient(wx + 8, o.y - 10, 2, wx + 8, o.y - 10, 30);
    wg.addColorStop(0, 'rgba(255,220,140,0.55)');
    wg.addColorStop(1, 'rgba(255,220,140,0)');
    ctx.fillStyle = wg;
    ctx.beginPath(); ctx.arc(wx + 8, o.y - 10, 30, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffe9a8';
    ctx.fillRect(wx, o.y - 18, 16, 16);
    ctx.strokeStyle = '#7c5230';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(wx + 8, o.y - 18); ctx.lineTo(wx + 8, o.y - 2);
    ctx.moveTo(wx, o.y - 10); ctx.lineTo(wx + 16, o.y - 10);
    ctx.stroke();
    ctx.fillStyle = '#5b8e5d';
    ctx.fillRect(wx - 2, o.y - 1, 20, 6);
    ctx.fillStyle = '#ff8fab';
    for (let f = 0; f < 4; f++) { ctx.beginPath(); ctx.arc(wx + 2 + f * 5, o.y + 1, 2.2, 0, Math.PI * 2); ctx.fill(); }
  }
  ctx.strokeStyle = '#7c5230';
  ctx.lineWidth = 2;
  ctx.strokeRect(o.x - 36, o.y - 18, 16, 16);
  ctx.strokeRect(o.x + 20, o.y - 18, 16, 16);
  ctx.fillStyle = '#9a6a42';
  ctx.fillRect(o.x + 26, o.y - 76, 12, 26);
  ctx.fillStyle = '#7c5230';
  ctx.fillRect(o.x + 24, o.y - 79, 16, 5);
  // Lazy chimney smoke.
  for (let i = 0; i < 3; i++) {
    const ph = ((time * 0.00035 + i / 3 + o.x * 0.001) % 1);
    ctx.fillStyle = `rgba(255,255,255,${0.4 * (1 - ph)})`;
    ctx.beginPath();
    ctx.arc(o.x + 32 + ph * 16, o.y - 84 - ph * 34, 4 + ph * 8, 0, Math.PI * 2);
    ctx.fill();
  }
  // Doorstep + knob.
  ctx.fillStyle = '#cbb691';
  ctx.fillRect(o.x - 16, o.y + 32, 32, 6);
  ctx.fillStyle = '#ffd166';
  ctx.beginPath(); ctx.arc(o.x + 6, o.y + 14, 2.6, 0, Math.PI * 2); ctx.fill();
}

function castle(ctx, o, time) {
  shadow(ctx, o.x, o.y + 66, 118, 24);
  const stone = ctx.createLinearGradient(o.x - 88, 0, o.x + 88, 0);
  stone.addColorStop(0, '#b4bcca');
  stone.addColorStop(0.55, '#9aa3b2');
  stone.addColorStop(1, '#7e8798');
  ctx.fillStyle = stone;
  ctx.fillRect(o.x - 88, o.y - 40, 176, 106);
  ctx.strokeStyle = 'rgba(70,80,100,0.35)';
  ctx.lineWidth = 2;
  for (let ry = -22; ry < 60; ry += 18) {
    ctx.beginPath(); ctx.moveTo(o.x - 88, o.y + ry); ctx.lineTo(o.x + 88, o.y + ry); ctx.stroke();
    for (let rx = -70 + (ry % 36 === -4 ? 18 : 0); rx < 88; rx += 36) {
      ctx.beginPath(); ctx.moveTo(o.x + rx, o.y + ry); ctx.lineTo(o.x + rx, o.y + ry + 18); ctx.stroke();
    }
  }
  ctx.fillStyle = '#7e8798';
  for (let x = -88; x < 88; x += 24) ctx.fillRect(o.x + x, o.y - 58, 15, 20);
  for (const dx of [-104, 104]) {
    ctx.fillStyle = '#aab3c2';
    ctx.fillRect(o.x + dx - 26, o.y - 96, 52, 162);
    ctx.fillStyle = '#5b5bd6';
    ctx.beginPath();
    ctx.moveTo(o.x + dx - 34, o.y - 92);
    ctx.lineTo(o.x + dx, o.y - 152);
    ctx.lineTo(o.x + dx + 34, o.y - 92);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffe9a8';
    ctx.fillRect(o.x + dx - 7, o.y - 66, 14, 20);
  }
  ctx.fillStyle = '#4a3b2a';
  roundRect(ctx, o.x - 24, o.y + 6, 48, 60, 22);
  ctx.fill();
  ctx.fillStyle = '#ffe9a8';
  for (const dx of [-58, 0, 58]) ctx.fillRect(o.x + dx - 8, o.y - 22, 16, 22);
  // Pennant flags that wave with time.
  for (const dx of [-104, 104]) {
    const wave = Math.sin(time * 0.006 + dx) * 5;
    ctx.fillStyle = '#e4572e';
    ctx.beginPath();
    ctx.moveTo(o.x + dx, o.y - 152);
    ctx.lineTo(o.x + dx + 34, o.y - 144 + wave);
    ctx.lineTo(o.x + dx, o.y - 134);
    ctx.closePath();
    ctx.fill();
  }
}

function lighthouse(ctx, o, time) {
  shadow(ctx, o.x, o.y + 40, 52, 14);
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = i % 2 ? '#f4f1ea' : '#e4572e';
    const w = 46 - i * 4;
    ctx.fillRect(o.x - w / 2, o.y + 36 - (i + 1) * 34, w, 34);
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.fillRect(o.x + w * 0.18, o.y + 36 - (i + 1) * 34, w * 0.32, 34);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(o.x - w / 2, o.y + 36 - (i + 1) * 34, 5, 34);
  }
  ctx.fillStyle = '#264653';
  ctx.fillRect(o.x - 20, o.y - 162, 40, 30);
  const glow = 0.55 + Math.sin(time * 0.004) * 0.25;
  ctx.fillStyle = `rgba(255,233,168,${glow})`;
  ctx.beginPath();
  ctx.arc(o.x, o.y - 147, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#264653';
  ctx.beginPath();
  ctx.moveTo(o.x - 26, o.y - 160);
  ctx.lineTo(o.x, o.y - 192);
  ctx.lineTo(o.x + 26, o.y - 160);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#7c5230';
  roundRect(ctx, o.x - 10, o.y + 2, 20, 34, 8);
  ctx.fill();
}

function windmill(ctx, o, time) {
  shadow(ctx, o.x, o.y + 46, 56, 15);
  ctx.fillStyle = '#f6ead2';
  ctx.beginPath();
  ctx.moveTo(o.x - 38, o.y + 46);
  ctx.lineTo(o.x - 20, o.y - 74);
  ctx.lineTo(o.x + 20, o.y - 74);
  ctx.lineTo(o.x + 38, o.y + 46);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(160,130,90,0.35)';
  ctx.beginPath();
  ctx.moveTo(o.x + 6, o.y - 74);
  ctx.lineTo(o.x + 20, o.y - 74);
  ctx.lineTo(o.x + 38, o.y + 46);
  ctx.lineTo(o.x + 10, o.y + 46);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#bc4b51';
  ctx.beginPath();
  ctx.moveTo(o.x - 28, o.y - 70);
  ctx.lineTo(o.x, o.y - 108);
  ctx.lineTo(o.x + 28, o.y - 70);
  ctx.closePath();
  ctx.fill();
  ctx.save();
  ctx.translate(o.x, o.y - 66);
  ctx.rotate(time * 0.00045);
  for (let i = 0; i < 4; i++) {
    ctx.rotate(Math.PI / 2);
    ctx.fillStyle = '#fff7e0';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(13, -16);
    ctx.lineTo(10, -78);
    ctx.lineTo(-3, -78);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#9a6a42';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.restore();
  ctx.fillStyle = '#7c5230';
  roundRect(ctx, o.x - 10, o.y + 8, 20, 38, 8);
  ctx.fill();
  ctx.fillStyle = '#ffe9a8';
  ctx.fillRect(o.x - 8, o.y - 34, 16, 16);
}

function observatory(ctx, o) {
  shadow(ctx, o.x, o.y + 52, 76, 18);
  ctx.fillStyle = '#dfe7ef';
  ctx.fillRect(o.x - 58, o.y - 26, 116, 78);
  ctx.fillStyle = '#b9c9d9';
  ctx.beginPath();
  ctx.arc(o.x, o.y - 26, 58, Math.PI, 0);
  ctx.fill();
  ctx.strokeStyle = '#7e97ad';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(o.x + 6, o.y - 78);
  ctx.lineTo(o.x + 66, o.y - 128);
  ctx.stroke();
  ctx.lineWidth = 13;
  ctx.strokeStyle = '#3d5a80';
  ctx.beginPath();
  ctx.moveTo(o.x + 30, o.y - 98);
  ctx.lineTo(o.x + 78, o.y - 138);
  ctx.stroke();
  ctx.fillStyle = '#ffe9a8';
  for (const dx of [-36, 0, 36]) ctx.fillRect(o.x + dx - 8, o.y + 2, 16, 20);
  ctx.fillStyle = '#7c5230';
  roundRect(ctx, o.x - 11, o.y + 14, 22, 38, 9);
  ctx.fill();
}

function mine(ctx, o) {
  shadow(ctx, o.x, o.y + 48, 92, 20);
  ctx.fillStyle = '#6e4a3a';
  ctx.beginPath();
  ctx.moveTo(o.x - 104, o.y + 48);
  ctx.lineTo(o.x - 40, o.y - 72);
  ctx.lineTo(o.x + 36, o.y - 96);
  ctx.lineTo(o.x + 104, o.y + 48);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#8a5f49';
  ctx.beginPath();
  ctx.moveTo(o.x - 40, o.y - 72);
  ctx.lineTo(o.x + 36, o.y - 96);
  ctx.lineTo(o.x + 60, o.y + 48);
  ctx.lineTo(o.x - 8, o.y + 48);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#1d1210';
  roundRect(ctx, o.x - 34, o.y - 34, 68, 82, 30);
  ctx.fill();
  ctx.strokeStyle = '#9a6a42';
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.moveTo(o.x - 42, o.y + 48);
  ctx.lineTo(o.x - 42, o.y - 26);
  ctx.lineTo(o.x + 42, o.y - 26);
  ctx.lineTo(o.x + 42, o.y + 48);
  ctx.stroke();
  ctx.fillStyle = '#ffb454';
  for (const [dx, dy] of [[-72, 6], [70, -8], [-58, -38], [56, 26]]) {
    ctx.beginPath();
    ctx.moveTo(o.x + dx, o.y + dy - 13);
    ctx.lineTo(o.x + dx + 8, o.y + dy + 8);
    ctx.lineTo(o.x + dx - 8, o.y + dy + 8);
    ctx.closePath();
    ctx.fill();
  }
}

export function drawSolid(ctx, o, time) {
  const s = o.s;
  // Chop shudder: canopy rocks for a fifth of a second after each hit.
  if (o.shakeBorn !== undefined && time - o.shakeBorn < 240) {
    const age = (time - o.shakeBorn) / 240;
    ctx.save();
    ctx.translate(Math.sin(age * Math.PI * 5) * 3.2 * (1 - age), 0);
    drawSolidInner(ctx, o, time);
    ctx.restore();
    return;
  }
  drawSolidInner(ctx, o, time);
}

function drawSolidInner(ctx, o, time) {
  const s = o.s;
  switch (o.kind) {
    case 'pine': pine(ctx, o, false); break;
    case 'snowpine': pine(ctx, o, true); break;
    case 'oak': oak(ctx, o); break;
    case 'birch': {
      shadow(ctx, o.x, o.y + 4, 22 * s, 8 * s);
      ctx.strokeStyle = '#f0ead8';
      ctx.lineWidth = 6 * s;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(o.x, o.y);
      ctx.quadraticCurveTo(o.x + 3 * s, o.y - 34 * s, o.x - 2 * s, o.y - 62 * s);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(70,60,50,0.7)';
      ctx.lineWidth = 2.4 * s;
      for (let i = 0; i < 4; i++) {
        const by = o.y - (12 + i * 13) * s;
        ctx.beginPath(); ctx.moveTo(o.x - 3 * s, by); ctx.lineTo(o.x + 3 * s, by - 2 * s); ctx.stroke();
      }
      const leaf = o.hue < 0.5 ? ['#a8d86a', '#8fce62', '#c4e88a'] : ['#f2d86b', '#e9c94e', '#f7e58a'];
      for (const [dx, dy, r] of [[0, -78, 24], [-18, -62, 17], [18, -64, 18], [0, -56, 16]]) {
        const g = ctx.createRadialGradient(o.x + (dx - 6) * s, o.y + (dy - 6) * s, 3, o.x + dx * s, o.y + dy * s, r * s);
        g.addColorStop(0, leaf[2]); g.addColorStop(0.6, leaf[0]); g.addColorStop(1, leaf[1]);
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(o.x + dx * s, o.y + dy * s, r * s, 0, Math.PI * 2); ctx.fill();
      }
      break;
    }
    case 'palm': {
      shadow(ctx, o.x, o.y + 4, 26 * s, 8 * s);
      ctx.strokeStyle = '#9a6a42';
      ctx.lineWidth = 7 * s;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(o.x, o.y);
      ctx.quadraticCurveTo(o.x + 10 * s, o.y - 34 * s, o.x + 22 * s, o.y - 58 * s);
      ctx.stroke();
      ctx.strokeStyle = '#2f7d3c';
      ctx.lineWidth = 6.5 * s;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + o.hue;
        ctx.beginPath();
        ctx.moveTo(o.x + 22 * s, o.y - 58 * s);
        ctx.quadraticCurveTo(
          o.x + 22 * s + Math.cos(a) * 30 * s, o.y - 58 * s + Math.sin(a) * 16 * s - 12 * s,
          o.x + 22 * s + Math.cos(a) * 46 * s, o.y - 58 * s + Math.sin(a) * 26 * s + 8 * s,
        );
        ctx.stroke();
      }
      ctx.strokeStyle = '#55b85e';
      ctx.lineWidth = 3 * s;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + o.hue;
        ctx.beginPath();
        ctx.moveTo(o.x + 22 * s, o.y - 60 * s);
        ctx.quadraticCurveTo(
          o.x + 22 * s + Math.cos(a) * 30 * s, o.y - 62 * s + Math.sin(a) * 16 * s - 12 * s,
          o.x + 22 * s + Math.cos(a) * 46 * s, o.y - 60 * s + Math.sin(a) * 26 * s + 8 * s,
        );
        ctx.stroke();
      }
      break;
    }
    case 'bush': {
      shadow(ctx, o.x, o.y + 3, 20 * s, 7 * s);
      ctx.fillStyle = ['#35793c', '#2f7d5c', '#4a8436'][Math.floor(o.hue * 3) % 3];
      for (const [dx, dy, r] of [[-12, -4, 14], [10, -6, 16], [0, -14, 15]]) {
        ctx.beginPath();
        ctx.arc(o.x + dx * s, o.y + dy * s, r * s, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = ['#5cb85a', '#4cb08a', '#7cc24e'][Math.floor(o.hue * 3) % 3];
      for (const [dx, dy, r] of [[-12, -10, 13], [10, -12, 15], [0, -20, 14]]) {
        ctx.beginPath();
        ctx.arc(o.x + dx * s, o.y + dy * s, r * s, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(200,245,170,0.8)';
      ctx.beginPath();
      ctx.arc(o.x - 6 * s, o.y - 24 * s, 6 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ff8fab';
      for (let i = 0; i < 5; i++) {
        ctx.beginPath();
        ctx.arc(o.x + Math.cos(i * 2.4 + o.hue * 7) * 14 * s, o.y - 14 * s + Math.sin(i * 2.4) * 8 * s, 2.6 * s, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'cactus': {
      shadow(ctx, o.x, o.y + 3, 18 * s, 6 * s);
      ctx.fillStyle = '#3f8f5f';
      roundRect(ctx, o.x - 8 * s, o.y - 54 * s, 16 * s, 56 * s, 8 * s);
      ctx.fill();
      roundRect(ctx, o.x - 24 * s, o.y - 40 * s, 11 * s, 26 * s, 5 * s);
      ctx.fill();
      roundRect(ctx, o.x + 13 * s, o.y - 48 * s, 11 * s, 30 * s, 5 * s);
      ctx.fill();
      ctx.strokeStyle = 'rgba(24,80,46,0.55)';
      ctx.lineWidth = 2 * s;
      for (const rx of [-4, 0, 4]) {
        ctx.beginPath();
        ctx.moveTo(o.x + rx * s, o.y - 50 * s);
        ctx.lineTo(o.x + rx * s, o.y - 4 * s);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(190,245,200,0.55)';
      roundRect(ctx, o.x - 7 * s, o.y - 52 * s, 4 * s, 48 * s, 2 * s);
      ctx.fill();
      ctx.fillStyle = '#ff8fab';
      ctx.beginPath();
      ctx.arc(o.x, o.y - 58 * s, 5 * s, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'rock':
    case 'obsidian': {
      shadow(ctx, o.x, o.y + 4, 24 * s, 8 * s);
      ctx.fillStyle = o.kind === 'rock' ? '#9aa3b2' : '#3a2e3f';
      ctx.beginPath();
      ctx.moveTo(o.x - 22 * s, o.y + 4 * s);
      ctx.lineTo(o.x - 12 * s, o.y - 24 * s);
      ctx.lineTo(o.x + 6 * s, o.y - 34 * s);
      ctx.lineTo(o.x + 22 * s, o.y - 12 * s);
      ctx.lineTo(o.x + 18 * s, o.y + 4 * s);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath();
      ctx.moveTo(o.x + 6 * s, o.y - 34 * s);
      ctx.lineTo(o.x + 22 * s, o.y - 12 * s);
      ctx.lineTo(o.x + 18 * s, o.y + 4 * s);
      ctx.lineTo(o.x + 4 * s, o.y - 6 * s);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = o.kind === 'rock' ? '#c3cad6' : '#5b4a6e';
      ctx.beginPath();
      ctx.moveTo(o.x - 12 * s, o.y - 24 * s);
      ctx.lineTo(o.x + 6 * s, o.y - 34 * s);
      ctx.lineTo(o.x + 4 * s, o.y - 6 * s);
      ctx.lineTo(o.x - 8 * s, o.y - 2 * s);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'house': house(ctx, o, time); break;
    case 'castle': castle(ctx, o, time); break;
    case 'lighthouse': lighthouse(ctx, o, time); break;
    case 'windmill': windmill(ctx, o, time); break;
    case 'observatory': observatory(ctx, o); break;
    case 'mine': mine(ctx, o); break;
    case 'dock': {
      ctx.fillStyle = '#9a6a42';
      ctx.fillRect(o.x - 90, o.y - 12, 130, 24);
      ctx.fillStyle = '#b98355';
      for (let p = -86; p < 40; p += 14) ctx.fillRect(o.x + p, o.y - 12, 9, 24);
      // A little sailboat bobbing at the pier.
      const bob = Math.sin(time * 0.003) * 3;
      ctx.fillStyle = '#8a4b2a';
      ctx.beginPath();
      ctx.moveTo(o.x - 128, o.y + 26 + bob);
      ctx.lineTo(o.x - 52, o.y + 26 + bob);
      ctx.lineTo(o.x - 66, o.y + 46 + bob);
      ctx.lineTo(o.x - 114, o.y + 46 + bob);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#6b4632';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(o.x - 90, o.y + 26 + bob);
      ctx.lineTo(o.x - 90, o.y - 58 + bob);
      ctx.stroke();
      ctx.fillStyle = '#fff7e0';
      ctx.beginPath();
      ctx.moveTo(o.x - 86, o.y - 56 + bob);
      ctx.lineTo(o.x - 86, o.y + 20 + bob);
      ctx.lineTo(o.x - 44, o.y + 20 + bob);
      ctx.closePath();
      ctx.fill();
      break;
    }
    default: break;
  }
}

export function drawDecal(ctx, d) {
  if (d.kind === 'flower') {
    const col = ['#ff8fab', '#ffe66d', '#ffffff', '#c39bff'][Math.floor(d.hue * 4)];
    ctx.fillStyle = col;
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + d.hue * 6;
      ctx.beginPath();
      ctx.arc(d.x + Math.cos(a) * 3.2 * d.s, d.y + Math.sin(a) * 3.2 * d.s, 2.5 * d.s, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#ffb454';
    ctx.beginPath();
    ctx.arc(d.x, d.y, 1.9 * d.s, 0, Math.PI * 2);
    ctx.fill();
  } else if (d.kind === 'grass' || d.kind === 'tuft') {
    ctx.strokeStyle = d.hue < 0.5 ? 'rgba(46,107,62,0.65)' : 'rgba(90,160,70,0.7)';
    ctx.lineWidth = 1.7;
    ctx.lineCap = 'round';
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(d.x + i * 2.6, d.y);
      ctx.quadraticCurveTo(d.x + i * 3.6, d.y - 6 * d.s, d.x + i * 5.2, d.y - (8 + Math.abs(i)) * d.s);
      ctx.stroke();
    }
  } else if (d.kind === 'sparkle') {
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.beginPath();
    ctx.moveTo(d.x, d.y - 4 * d.s);
    ctx.lineTo(d.x + 1.4 * d.s, d.y);
    ctx.lineTo(d.x, d.y + 4 * d.s);
    ctx.lineTo(d.x - 1.4 * d.s, d.y);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.fillStyle = 'rgba(160,120,70,0.55)';
    ctx.beginPath();
    ctx.ellipse(d.x, d.y, 5 * d.s, 3 * d.s, d.hue * 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,240,200,0.6)';
    ctx.beginPath();
    ctx.ellipse(d.x - 1.5 * d.s, d.y - 1.2 * d.s, 2.4 * d.s, 1.3 * d.s, d.hue * 3, 0, Math.PI * 2);
    ctx.fill();
  }
}

// A chibi traveller with a satchel; used for the courier and every NPC.
export function drawPerson(ctx, p, time, opts = {}) {
  const bob = p.moving ? Math.abs(Math.sin(time * 0.014)) * 4 : Math.sin(time * 0.003 + p.x) * 1.2;
  const legSwing = p.moving ? Math.sin(time * 0.014) * 7 : 0;
  shadow(ctx, p.x, p.y + 16, 17, 6);
  // Cape behind the courier.
  if (opts.cape) {
    ctx.fillStyle = '#bc4b51';
    ctx.beginPath();
    ctx.moveTo(p.x - 11, p.y - 26 - bob);
    ctx.quadraticCurveTo(p.x - p.faceX * 30, p.y - 6 - bob, p.x - p.faceX * 20 - 8, p.y + 14);
    ctx.lineTo(p.x + 8, p.y + 10);
    ctx.lineTo(p.x + 11, p.y - 26 - bob);
    ctx.closePath();
    ctx.fill();
  }
  ctx.strokeStyle = '#3a3a52';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(p.x - 5, p.y + 2 - bob);
  ctx.lineTo(p.x - 5 + legSwing * 0.6, p.y + 15);
  ctx.moveTo(p.x + 5, p.y + 2 - bob);
  ctx.lineTo(p.x + 5 - legSwing * 0.6, p.y + 15);
  ctx.stroke();
  ctx.fillStyle = opts.color || '#2e86ab';
  roundRect(ctx, p.x - 12, p.y - 28 - bob, 24, 32, 9);
  ctx.fill();
  ctx.strokeStyle = 'rgba(20,26,44,0.55)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#ffd166';
  ctx.fillRect(p.x - 12, p.y - 28 - bob, 24, 3.5);
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  roundRect(ctx, p.x - 12, p.y - 28 - bob, 10, 32, 9);
  ctx.fill();
  // Satchel with a parcel when carrying one.
  ctx.fillStyle = '#9a6a42';
  roundRect(ctx, p.x + 7, p.y - 16 - bob, 13, 12, 3);
  ctx.fill();
  if (opts.parcel) {
    ctx.fillStyle = '#e3c98f';
    ctx.fillRect(p.x + 8, p.y - 26 - bob, 12, 11);
    ctx.strokeStyle = '#bc4b51';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(p.x + 14, p.y - 26 - bob);
    ctx.lineTo(p.x + 14, p.y - 15 - bob);
    ctx.stroke();
  }
  // Head, hair and hat.
  ctx.fillStyle = '#ffd9b3';
  ctx.beginPath();
  ctx.arc(p.x, p.y - 40 - bob, 12.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(90,55,30,0.45)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.fillStyle = opts.hair || '#5b3a29';
  ctx.beginPath();
  ctx.arc(p.x, p.y - 44 - bob, 12.5, Math.PI * 0.95, Math.PI * 2.05);
  ctx.fill();
  if (opts.hat) {
    ctx.fillStyle = opts.hat;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y - 50 - bob, 17, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();
    roundRect(ctx, p.x - 9, p.y - 63 - bob, 18, 14, 5);
    ctx.fill();
  }
  // Sun rim light on the head and shoulders (light from top-left).
  ctx.strokeStyle = 'rgba(255,240,200,0.85)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(p.x, p.y - 40 - bob, 12, Math.PI * 0.85, Math.PI * 1.55);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,240,200,0.5)';
  ctx.beginPath();
  ctx.moveTo(p.x - 11, p.y - 24 - bob);
  ctx.lineTo(p.x - 11, p.y - 2 - bob);
  ctx.stroke();
  ctx.fillStyle = '#26263a';
  const lookX = (p.faceX || 0) * 3;
  ctx.beginPath();
  ctx.arc(p.x - 4.5 + lookX, p.y - 39 - bob, 1.9, 0, Math.PI * 2);
  ctx.arc(p.x + 4.5 + lookX, p.y - 39 - bob, 1.9, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,150,150,0.55)';
  ctx.beginPath();
  ctx.arc(p.x - 8 + lookX, p.y - 35 - bob, 3, 0, Math.PI * 2);
  ctx.arc(p.x + 8 + lookX, p.y - 35 - bob, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(60,40,25,0.8)';
  ctx.fillRect(p.x - 12, p.y - 6 - bob, 24, 4);
  ctx.fillStyle = '#ffd166';
  ctx.fillRect(p.x - 3, p.y - 6 - bob, 6, 4);
  ctx.strokeStyle = '#b5654d';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(p.x + lookX, p.y - 34 - bob, 4, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();
  if (opts.sword && p.swing > 0) {
    const a = -1.9 + (1 - p.swing) * 2.6;
    ctx.strokeStyle = '#e8f1f8';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(p.x + p.faceX * 12, p.y - 18 - bob);
    ctx.lineTo(p.x + p.faceX * 12 + Math.cos(a) * 34 * (p.faceX || 1), p.y - 18 - bob + Math.sin(a) * 30);
    ctx.stroke();
  }
}

export function drawCart(ctx, cart, time, riding) {
  const { x, y } = cart;
  const dir = cart.faceX >= 0 ? 1 : -1;
  const bounce = riding && cart.moving ? Math.abs(Math.sin(time * 0.02)) * 3 : 0;
  shadow(ctx, x, y + 22, 62, 13);
  // Horse.
  const hx = x + dir * 58;
  const gallop = riding && cart.moving ? Math.sin(time * 0.02) * 8 : 0;
  ctx.strokeStyle = '#7c4a2d';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  for (const [lx, ph] of [[-16, 0], [-6, 1], [14, 1], [24, 0]]) {
    ctx.beginPath();
    ctx.moveTo(hx + lx, y + 2 - bounce);
    ctx.lineTo(hx + lx + (ph ? gallop : -gallop) * 0.7, y + 24);
    ctx.stroke();
  }
  ctx.fillStyle = '#a9713f';
  ctx.beginPath();
  ctx.ellipse(hx, y - 14 - bounce, 34, 17, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(hx + dir * 36, y - 30 - bounce, 15, 10, dir * -0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#5b3a29';
  ctx.beginPath();
  ctx.ellipse(hx + dir * 24, y - 34 - bounce, 16, 7, dir * -0.7, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#5b3a29';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(hx - dir * 32, y - 18 - bounce);
  ctx.quadraticCurveTo(hx - dir * 48, y - 2, hx - dir * 42, y + 16);
  ctx.stroke();
  ctx.fillStyle = '#26263a';
  ctx.beginPath();
  ctx.arc(hx + dir * 40, y - 33 - bounce, 2.4, 0, Math.PI * 2);
  ctx.fill();
  // Harness shafts to the cart.
  ctx.strokeStyle = '#7c5230';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(x + dir * 18, y + 2 - bounce);
  ctx.lineTo(hx - dir * 26, y - 4 - bounce);
  ctx.stroke();
  // Cart bed, parcels and big spoked wheels.
  ctx.fillStyle = '#9a6a42';
  roundRect(ctx, x - 44, y - 26 - bounce, 80, 34, 6);
  ctx.fill();
  ctx.fillStyle = '#b98355';
  ctx.fillRect(x - 44, y - 26 - bounce, 80, 9);
  const parcels = [[-34, '#e3c98f'], [-8, '#d9b45b'], [18, '#e8d5b0']];
  for (const [dx, c] of parcels) {
    ctx.fillStyle = c;
    ctx.fillRect(x + dx, y - 44 - bounce, 22, 19);
    ctx.strokeStyle = '#bc4b51';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x + dx + 11, y - 44 - bounce);
    ctx.lineTo(x + dx + 11, y - 25 - bounce);
    ctx.stroke();
  }
  for (const dx of [-26, 26]) {
    ctx.save();
    ctx.translate(x + dx, y + 14);
    ctx.rotate(cart.wheel || 0);
    ctx.strokeStyle = '#6b4632';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, 0, 17, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 3;
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 4);
      ctx.beginPath();
      ctx.moveTo(-16, 0);
      ctx.lineTo(16, 0);
      ctx.stroke();
    }
    ctx.restore();
  }
}

export function drawSlime(ctx, s, time) {
  // Idle jelly wobble, plus a hard squash for a beat after each hit.
  const hitSquash = (s.squashT || 0) > 0 ? Math.sin((s.squashT / 0.2) * Math.PI) * 0.34 : 0;
  const squash = 1 + Math.sin(time * 0.008 + s.seed) * 0.16 + hitSquash;
  const stretchY = 1 / squash - hitSquash * 0.55;
  shadow(ctx, s.x, s.y + 12, 20 * squash, 6);
  if (s.flash > 0) ctx.fillStyle = '#ffffff';
  else {
    const g = ctx.createRadialGradient(s.x - 8, s.y - 12, 3, s.x, s.y, 27);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.32, s.color);
    g.addColorStop(0.82, s.color);
    g.addColorStop(1, 'rgba(20,30,40,0.55)');
    ctx.fillStyle = g;
  }
  ctx.beginPath();
  ctx.ellipse(s.x, s.y, 21 * squash, 17 * stretchY, 0, Math.PI, 0);
  ctx.lineTo(s.x + 21 * squash, s.y + 10);
  ctx.quadraticCurveTo(s.x, s.y + 16, s.x - 21 * squash, s.y + 10);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(16,34,30,0.5)';
  ctx.lineWidth = 2.2;
  ctx.stroke();
  // Dark jelly rim along the base grounds the body.
  ctx.strokeStyle = 'rgba(18,34,28,0.35)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.ellipse(s.x, s.y + 8, 19 * squash, 6.5, 0, 0.12 * Math.PI, 0.88 * Math.PI);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath();
  ctx.ellipse(s.x - 8, s.y - 9, 7, 4, -0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#26263a';
  ctx.beginPath();
  ctx.arc(s.x - 6, s.y - 2, 2.6, 0, Math.PI * 2);
  ctx.arc(s.x + 6, s.y - 2, 2.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(s.x - 6.9, s.y - 2.9, 0.9, 0, Math.PI * 2);
  ctx.arc(s.x + 5.1, s.y - 2.9, 0.9, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(38,38,58,0.75)';
  ctx.lineWidth = 1.7;
  ctx.beginPath();
  ctx.arc(s.x, s.y + 2, 4, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,150,170,0.5)';
  ctx.beginPath();
  ctx.arc(s.x - 12, s.y + 2, 3.4, 0, Math.PI * 2);
  ctx.arc(s.x + 12, s.y + 2, 3.4, 0, Math.PI * 2);
  ctx.fill();
}

export function drawCrystal(ctx, c, time) {
  const bob = Math.sin(time * 0.004 + c.x) * 6;
  const pulse = 0.5 + Math.sin(time * 0.006 + c.x) * 0.25;
  ctx.fillStyle = `rgba(155,231,255,${pulse * 0.5})`;
  ctx.beginPath();
  ctx.arc(c.x, c.y - 26 + bob, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#9be7ff';
  ctx.beginPath();
  ctx.moveTo(c.x, c.y - 58 + bob);
  ctx.lineTo(c.x + 15, c.y - 26 + bob);
  ctx.lineTo(c.x, c.y + 2 + bob);
  ctx.lineTo(c.x - 15, c.y - 26 + bob);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#e6fbff';
  ctx.beginPath();
  ctx.moveTo(c.x, c.y - 58 + bob);
  ctx.lineTo(c.x + 15, c.y - 26 + bob);
  ctx.lineTo(c.x, c.y - 26 + bob);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(70,150,200,0.65)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(c.x, c.y - 58 + bob);
  ctx.lineTo(c.x, c.y + 2 + bob);
  ctx.moveTo(c.x - 15, c.y - 26 + bob);
  ctx.lineTo(c.x + 15, c.y - 26 + bob);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 17px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('★', c.x, c.y - 66 + bob);
}

export function drawBeacon(ctx, b, time) {
  shadow(ctx, b.x, b.y + 16, 30, 9);
  ctx.fillStyle = '#7e8798';
  ctx.beginPath();
  ctx.moveTo(b.x - 22, b.y + 16);
  ctx.lineTo(b.x - 12, b.y - 52);
  ctx.lineTo(b.x + 12, b.y - 52);
  ctx.lineTo(b.x + 22, b.y + 16);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#9aa3b2';
  ctx.fillRect(b.x - 17, b.y - 66, 34, 16);
  if (b.lit) {
    const flicker = 0.75 + Math.sin(time * 0.02 + b.x) * 0.2;
    const grad = ctx.createRadialGradient(b.x, b.y - 84, 4, b.x, b.y - 84, 90);
    grad.addColorStop(0, `rgba(255,190,80,${0.75 * flicker})`);
    grad.addColorStop(1, 'rgba(255,140,40,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(b.x, b.y - 84, 90, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffb454';
    ctx.beginPath();
    ctx.moveTo(b.x, b.y - 112 - flicker * 8);
    ctx.quadraticCurveTo(b.x + 15, b.y - 84, b.x, b.y - 66);
    ctx.quadraticCurveTo(b.x - 15, b.y - 84, b.x, b.y - 112 - flicker * 8);
    ctx.fill();
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath();
    ctx.ellipse(b.x, b.y - 80, 7, 13, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = '#4a4a5e';
    ctx.beginPath();
    ctx.ellipse(b.x, b.y - 74, 11, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('!', b.x, b.y - 96 + Math.sin(time * 0.005) * 4);
  }
}

// ---- HUD pieces -----------------------------------------------------------

export function panel(ctx, x, y, w, h, alpha = 0.78) {
  const g = ctx.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, `rgba(34,50,76,${alpha})`);
  g.addColorStop(0.5, `rgba(16,24,40,${alpha})`);
  g.addColorStop(1, `rgba(10,16,30,${alpha})`);
  ctx.fillStyle = g;
  roundRect(ctx, x, y, w, h, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,220,150,0.6)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 1.2;
  roundRect(ctx, x + 3, y + 3, w - 6, h - 6, 11);
  ctx.stroke();
}

export function drawMinimap(ctx, state, x, y, size, target) {
  panel(ctx, x - 6, y - 6, size + 12, size * (WORLD.h / WORLD.w) + 12, 0.72);
  const sx = size / WORLD.w;
  const sy = (size * (WORLD.h / WORLD.w)) / WORLD.h;
  ctx.save();
  roundRect(ctx, x, y, size, size * (WORLD.h / WORLD.w), 9);
  ctx.clip();
  ctx.fillStyle = '#79b657';
  ctx.fillRect(x, y, size, size * (WORLD.h / WORLD.w));
  ctx.fillStyle = '#2f9fd8';
  ctx.fillRect(x, y, size * 0.11, size * (WORLD.h / WORLD.w));
  ctx.fillStyle = '#eef6fb';
  ctx.fillRect(x + size * 0.69, y, size * 0.31, size * (WORLD.h / WORLD.w) * 0.33);
  ctx.fillStyle = '#f0d08a';
  ctx.fillRect(x + size * 0.67, y + size * (WORLD.h / WORLD.w) * 0.36, size * 0.33, size * (WORLD.h / WORLD.w) * 0.38);
  ctx.fillStyle = '#8a5a44';
  ctx.fillRect(x + size * 0.57, y + size * (WORLD.h / WORLD.w) * 0.74, size * 0.43, size * (WORLD.h / WORLD.w) * 0.26);
  ctx.strokeStyle = 'rgba(255,250,230,0.9)';
  ctx.lineWidth = 1.6;
  for (const road of ROADS) {
    ctx.beginPath();
    road.forEach(([rx, ry], i) => {
      if (i === 0) ctx.moveTo(x + rx * sx, y + ry * sy);
      else ctx.lineTo(x + rx * sx, y + ry * sy);
    });
    ctx.stroke();
  }
  if (target) {
    ctx.strokeStyle = '#ffe66d';
    ctx.lineWidth = 2.4;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(x + state.player.x * sx, y + state.player.y * sy);
    ctx.lineTo(x + target.x * sx, y + target.y * sy);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#ffe66d';
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('★', x + target.x * sx, y + target.y * sy + 5);
  }
  for (const l of LANDMARKS) {
    ctx.fillStyle = l.color;
    ctx.beginPath();
    ctx.arc(x + l.x * sx, y + l.y * sy, 3.4, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const sk of state.skills || []) {
    if (sk.taken) continue;
    ctx.fillStyle = sk.type === 'orbit' ? '#9be7ff' : sk.type === 'swift' ? '#7bd88a' : '#ff8fab';
    ctx.beginPath(); ctx.arc(x + sk.x * sx, y + sk.y * sy, 3, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = '#ffd166';
  for (const c of state.chests || []) {
    if (!c.opened) ctx.fillRect(x + c.x * sx - 2.4, y + c.y * sy - 2.4, 4.8, 4.8);
  }
  // Arrow towers: hollow plot, then gold pips as they level.
  for (const tw of state.towers || []) {
    const tx = x + tw.x * sx;
    const ty = y + tw.y * sy;
    if (!tw.built) {
      ctx.strokeStyle = 'rgba(255,230,160,0.8)';
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(tx, ty, 3.4, 0, Math.PI * 2); ctx.stroke();
    } else {
      ctx.fillStyle = tw.level >= 3 ? '#ffd166' : tw.level === 2 ? '#9be7ff' : '#ffe9a8';
      ctx.beginPath(); ctx.arc(tx, ty, 2.6 + tw.level * 0.9, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(90,60,10,0.85)';
      ctx.lineWidth = 1.2; ctx.stroke();
    }
  }
  const boss = (state.slimes || []).find((s) => s.boss);
  if (boss) {
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('👑', x + boss.x * sx, y + boss.y * sy + 4);
  }
  // Player dot with facing wedge.
  const mpx = x + state.player.x * sx;
  const mpy = y + state.player.y * sy;
  const fang = Math.atan2(state.player.faceY, state.player.faceX);
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.beginPath();
  ctx.moveTo(mpx, mpy);
  ctx.arc(mpx, mpy, 15, fang - 0.5, fang + 0.5);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#bc4b51';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(mpx, mpy, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

export function drawFullMap(ctx, state, vw, vh, target) {
  ctx.fillStyle = 'rgba(10,16,30,0.82)';
  ctx.fillRect(0, 0, vw, vh);
  const w = Math.min(vw - 90, (vh - 150) * (WORLD.w / WORLD.h), 1060);
  const h = w * (WORLD.h / WORLD.w);
  const x = (vw - w) / 2;
  const y = (vh - h) / 2 + 16;
  ctx.fillStyle = '#fff3d6';
  ctx.font = 'bold 34px Georgia, system-ui, serif';
  ctx.textAlign = 'center';
  ctx.fillText('✦ Emberfall Vale — 6 Regions · 8 Landmarks ✦', vw / 2, y - 26);
  ctx.save();
  roundRect(ctx, x, y, w, h, 16);
  ctx.clip();
  ctx.drawImage(state.terrain, x, y, w, h);
  const sx = w / WORLD.w;
  const sy = h / WORLD.h;
  // Region names + monster level zones, so danger is readable at a glance.
  const zones = [
    ['Gull Coast', 330, 1180, 'Lv.2-4'], ['Thorn Pines', 1620, 330, 'Lv.3-6'],
    ['Frost Peaks', 2560, 190, 'Lv.6-9'], ['Mirage Dunes', 2820, 1120, 'Lv.5-8'],
    ['Ember Badlands', 2320, 2340, 'Lv.8-10'], ['Ember Meadows', 1180, 1620, 'Lv.1-3'],
  ];
  ctx.textAlign = 'center';
  for (const [name, zx, zy, lv] of zones) {
    ctx.font = 'italic bold 19px Georgia, system-ui, serif';
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.strokeStyle = 'rgba(10,16,30,0.55)';
    ctx.lineWidth = 4;
    ctx.strokeText(name, x + zx * sx, y + zy * sy);
    ctx.fillText(name, x + zx * sx, y + zy * sy);
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.fillStyle = lv.includes('10') ? '#ffb59d' : '#ffe9a8';
    ctx.strokeText(`👾 ${lv}`, x + zx * sx, y + zy * sy + 21);
    ctx.fillText(`👾 ${lv}`, x + zx * sx, y + zy * sy + 21);
  }
  // Skill orbs, chests, boss.
  for (const sk of state.skills || []) {
    if (sk.taken) continue;
    ctx.font = 'bold 17px system-ui, sans-serif';
    ctx.fillStyle = sk.type === 'orbit' ? '#9be7ff' : sk.type === 'swift' ? '#7bd88a' : '#ff8fab';
    ctx.strokeStyle = 'rgba(10,16,30,0.8)';
    ctx.lineWidth = 3.5;
    const icon = sk.type === 'orbit' ? '🌀' : sk.type === 'swift' ? '»' : '♥';
    ctx.strokeText(icon, x + sk.x * sx, y + sk.y * sy + 6);
    ctx.fillText(icon, x + sk.x * sx, y + sk.y * sy + 6);
  }
  ctx.font = 'bold 16px system-ui, sans-serif';
  for (const c of state.chests || []) {
    if (c.opened) continue;
    ctx.fillStyle = '#ffd166';
    ctx.fillText('▣', x + c.x * sx, y + c.y * sy + 6);
  }
  const mapBoss = (state.slimes || []).find((s) => s.boss);
  if (mapBoss) {
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillText('👑', x + mapBoss.x * sx, y + mapBoss.y * sy + 8);
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.fillStyle = '#ffd166';
    ctx.strokeStyle = 'rgba(10,16,30,0.85)';
    ctx.lineWidth = 3.5;
    ctx.strokeText('👑 Lv.10', x + mapBoss.x * sx, y + mapBoss.y * sy + 28);
    ctx.fillText('👑 Lv.10', x + mapBoss.x * sx, y + mapBoss.y * sy + 28);
  }
  if (target) {
    ctx.strokeStyle = '#ffe66d';
    ctx.lineWidth = 4;
    ctx.setLineDash([12, 9]);
    ctx.beginPath();
    ctx.moveTo(x + state.player.x * sx, y + state.player.y * sy);
    ctx.lineTo(x + target.x * sx, y + target.y * sy);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  for (const l of LANDMARKS) {
    const lx = x + l.x * sx;
    const ly = y + l.y * sy;
    ctx.fillStyle = 'rgba(16,24,40,0.85)';
    ctx.beginPath();
    ctx.arc(lx, ly, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = l.color;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = l.color;
    ctx.font = 'bold 17px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(l.icon, lx, ly + 6);
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = 'rgba(10,16,30,0.8)';
    ctx.lineWidth = 4;
    ctx.strokeText(l.name, lx, ly - 24);
    ctx.fillText(l.name, lx, ly - 24);
  }
  for (const c of state.crystals) {
    if (c.taken) continue;
    ctx.fillStyle = '#9be7ff';
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.fillText('★', x + c.x * sx, y + c.y * sy + 7);
  }
  const px = x + state.player.x * sx;
  const py = y + state.player.y * sy;
  // Facing arrow so you know which way you'll walk when the map closes.
  const pang = Math.atan2(state.player.faceY, state.player.faceX);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(pang);
  ctx.fillStyle = '#bc4b51';
  ctx.beginPath();
  ctx.moveTo(24, 0); ctx.lineTo(6, -9); ctx.lineTo(10, 0); ctx.lineTo(6, 9);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#bc4b51';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.arc(px, py, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.strokeStyle = 'rgba(10,16,30,0.85)';
  ctx.lineWidth = 4;
  ctx.strokeText('▼', px, py - 16);
  ctx.fillText('▼', px, py - 16);
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,220,150,0.8)';
  ctx.lineWidth = 3;
  roundRect(ctx, x, y, w, h, 16);
  ctx.stroke();
  ctx.fillStyle = '#ffe9a8';
  ctx.font = '600 17px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('★ Crystal   ⚔ Skill   ▣ Chest   👑 Lv.10 Boss   ✕ Close', vw / 2, y + h + 34);
}

export { regionAt };
