// Terrain painter: renders the whole continent once into an offscreen
// canvas — region washes, the sea, the river, courier roads with bridges,
// fields, dunes and lava cracks — so play only blits the visible slice.

import { WORLD, ROADS, RIVER, mulberry32, regionAt } from './world.js';

function blob(ctx, rnd, cx, cy, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  const points = 9;
  for (let i = 0; i <= points; i++) {
    const a = (i / points) * Math.PI * 2;
    const rr = r * (0.72 + rnd() * 0.45);
    const x = cx + Math.cos(a) * rr;
    const y = cy + Math.sin(a) * rr * 0.78;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
}

function strokePath(ctx, pts, width, color, dash = []) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.setLineDash(dash);
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i][0] + pts[i + 1][0]) / 2;
    const my = (pts[i][1] + pts[i + 1][1]) / 2;
    ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
  }
  ctx.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
  ctx.stroke();
  ctx.setLineDash([]);
}

export function paintTerrain() {
  const canvas = document.createElement('canvas');
  canvas.width = WORLD.w;
  canvas.height = WORLD.h;
  const ctx = canvas.getContext('2d');
  const rnd = mulberry32(777);

  // Base meadow with mowing stripes of light.
  const base = ctx.createLinearGradient(0, 0, WORLD.w, WORLD.h);
  base.addColorStop(0, '#79b657');
  base.addColorStop(0.55, '#8fce62');
  base.addColorStop(1, '#6fae52');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, WORLD.w, WORLD.h);

  // Region washes, laid as overlapping soft blobs so borders feel organic.
  const washes = [
    ['pine', '#4e8f4a'], ['snow', '#eef6fb'], ['desert', '#f0d08a'],
    ['ember', '#8a5a44'], ['coast', '#f4e3ac'],
  ];
  for (const [region, color] of washes) {
    for (let i = 0; i < 340; i++) {
      const x = rnd() * WORLD.w;
      const y = rnd() * WORLD.h;
      if (regionAt(x, y) !== region) continue;
      blob(ctx, rnd, x, y, 90 + rnd() * 170, color);
    }
  }
  // Meadow patchwork fields near the village and mill.
  const fieldColors = ['#a7d46a', '#e9d66b', '#93c95e', '#d9b45b', '#7fb069'];
  for (let i = 0; i < 46; i++) {
    const x = 760 + rnd() * 1250;
    const y = 760 + rnd() * 980;
    if (regionAt(x, y) !== 'meadow') continue;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((rnd() - 0.5) * 0.5);
    ctx.fillStyle = fieldColors[i % fieldColors.length];
    ctx.globalAlpha = 0.55;
    ctx.fillRect(-90, -46, 180, 92);
    ctx.globalAlpha = 0.25;
    ctx.strokeStyle = '#5d8a3c';
    for (let s = -80; s < 90; s += 16) {
      ctx.beginPath(); ctx.moveTo(s, -46); ctx.lineTo(s, 46); ctx.stroke();
    }
    ctx.restore();
  }
  ctx.globalAlpha = 1;

  // Dune ridges in the desert, lava cracks in the badlands.
  ctx.lineWidth = 5;
  for (let i = 0; i < 90; i++) {
    const x = 2320 + rnd() * 1000;
    const y = 950 + rnd() * 830;
    ctx.strokeStyle = 'rgba(199,150,74,0.55)';
    ctx.beginPath();
    ctx.arc(x, y, 40 + rnd() * 70, Math.PI * 1.08, Math.PI * 1.72);
    ctx.stroke();
  }
  for (let i = 0; i < 70; i++) {
    let x = 1980 + rnd() * 1350;
    let y = 1880 + rnd() * 560;
    ctx.strokeStyle = rnd() < 0.5 ? 'rgba(255,110,40,0.85)' : 'rgba(60,32,24,0.8)';
    ctx.lineWidth = 2.5 + rnd() * 2.5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let s = 0; s < 5; s++) { x += (rnd() - 0.5) * 130; y += (rnd() - 0.5) * 70; ctx.lineTo(x, y); }
    ctx.stroke();
  }

  // The sea along the west and south-west, with a foam shoreline.
  const sea = ctx.createLinearGradient(0, 0, 560, 0);
  sea.addColorStop(0, '#1d6fb8');
  sea.addColorStop(0.75, '#2f9fd8');
  sea.addColorStop(1, '#7fd4e8');
  ctx.fillStyle = sea;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(300, 0);
  ctx.bezierCurveTo(430, 420, 300, 760, 430, 1080);
  ctx.bezierCurveTo(540, 1360, 380, 1620, 560, 1960);
  ctx.bezierCurveTo(680, 2200, 760, 2320, 820, 2500);
  ctx.lineTo(0, 2500);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 7;
  ctx.stroke();
  // Oasis lake.
  blob(ctx, rnd, 2760, 1470, 150, '#3fa7d6');
  blob(ctx, rnd, 2760, 1470, 112, '#63c7e6');

  // River from the castle hills to the southern shore.
  strokePath(ctx, RIVER, 64, '#8fd0e8');
  strokePath(ctx, RIVER, 46, '#3fa7d6');
  strokePath(ctx, RIVER, 16, 'rgba(190,235,250,0.8)');

  // Courier roads: pale bed, warm surface, dashed centre line.
  for (const road of ROADS) {
    strokePath(ctx, road, 40, '#c9a86a');
    strokePath(ctx, road, 30, '#e3c98f');
    strokePath(ctx, road, 4, 'rgba(255,250,230,0.85)', [16, 20]);
  }
  // Bridges where roads cross the river.
  for (const [bx, by] of [[1500, 1330], [1280, 1660], [1760, 1040]]) {
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(0.6);
    ctx.fillStyle = '#9a6a42';
    ctx.fillRect(-58, -24, 116, 48);
    ctx.fillStyle = '#b98355';
    for (let p = -52; p < 58; p += 13) ctx.fillRect(p, -24, 8, 48);
    ctx.fillStyle = '#7c5230';
    ctx.fillRect(-58, -28, 116, 7);
    ctx.fillRect(-58, 21, 116, 7);
    ctx.restore();
  }

  // Soft vignette of darker grass at the world rim.
  const rim = ctx.createRadialGradient(WORLD.w / 2, WORLD.h / 2, 900, WORLD.w / 2, WORLD.h / 2, 2300);
  rim.addColorStop(0, 'rgba(0,0,0,0)');
  rim.addColorStop(1, 'rgba(20,40,20,0.35)');
  ctx.fillStyle = rim;
  ctx.fillRect(0, 0, WORLD.w, WORLD.h);
  return canvas;
}

// Water test shared by movement collision and the boat-free shoreline rule.
export function isWater(x, y) {
  if (x < 285 + Math.sin(y * 0.004) * 70) return true;
  if (y > 2050 && x < 560 + (y - 2050) * 0.55) return true;
  if (Math.hypot(x - 2760, y - 1470) < 118) return true;
  for (let i = 0; i < RIVER.length - 1; i++) {
    const [ax, ay] = RIVER[i];
    const [bx, by] = RIVER[i + 1];
    const dx = bx - ax; const dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    if (Math.hypot(x - (ax + dx * t), y - (ay + dy * t)) < 26) {
      const bridged = [[1500, 1330], [1280, 1660], [1760, 1040]]
        .some(([px, py]) => Math.hypot(px - x, py - y) < 78);
      if (!bridged) return true;
    }
  }
  return false;
}
