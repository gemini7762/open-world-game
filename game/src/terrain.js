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
  base.addColorStop(0, '#6cab4e');
  base.addColorStop(0.35, '#8fce62');
  base.addColorStop(0.62, '#7fbf57');
  base.addColorStop(1, '#5f9c48');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, WORLD.w, WORLD.h);

  // Region washes, laid as overlapping soft blobs so borders feel organic.
  // Each region gets its own unmistakable ground colour.
  const washes = [
    ['pine', '#3e7d52'], ['snow', '#e8f2fa'], ['desert', '#f2c96b'],
    ['ember', '#7c4634'], ['coast', '#f6df9e'], ['meadow', '#93d668'],
  ];
  for (const [region, color] of washes) {
    for (let i = 0; i < 420; i++) {
      const x = rnd() * WORLD.w;
      const y = rnd() * WORLD.h;
      if (regionAt(x, y) !== region) continue;
      blob(ctx, rnd, x, y, 90 + rnd() * 170, color);
    }
  }
  // Mottled sunlight and shade pools so flat colour becomes living ground.
  for (let i = 0; i < 520; i++) {
    const x = rnd() * WORLD.w;
    const y = rnd() * WORLD.h;
    const region = regionAt(x, y);
    if (region === 'snow' || region === 'desert') continue;
    ctx.globalAlpha = 0.1 + rnd() * 0.12;
    blob(ctx, rnd, x, y, 60 + rnd() * 150,
      rnd() < 0.55 ? '#c9ec8f' : (region === 'ember' ? '#5e3a2c' : '#4e8f42'));
  }
  ctx.globalAlpha = 1;
  // Pine-forest floor: deep mossy shade under the trees.
  for (let i = 0; i < 220; i++) {
    const x = rnd() * WORLD.w;
    const y = rnd() * WORLD.h;
    if (regionAt(x, y) !== 'pine') continue;
    ctx.globalAlpha = 0.16 + rnd() * 0.14;
    blob(ctx, rnd, x, y, 50 + rnd() * 110, '#2f6b3a');
  }
  ctx.globalAlpha = 1;
  // Snow drifts: soft blue-shadowed mounds.
  for (let i = 0; i < 180; i++) {
    const x = 2300 + rnd() * 1060;
    const y = rnd() * 860;
    if (regionAt(x, y) !== 'snow') continue;
    ctx.fillStyle = 'rgba(178,212,238,0.35)';
    ctx.beginPath();
    ctx.ellipse(x, y + 8, 46 + rnd() * 70, 13 + rnd() * 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath();
    ctx.ellipse(x, y, 42 + rnd() * 64, 12 + rnd() * 11, 0, 0, Math.PI * 2);
    ctx.fill();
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
    ctx.globalAlpha = 0.32;
    ctx.strokeStyle = '#5d8a3c';
    ctx.lineWidth = 2.4;
    for (let s = -80; s < 90; s += 14) {
      ctx.beginPath();
      ctx.moveTo(s, -46);
      ctx.quadraticCurveTo(s + 6, 0, s, 46);
      ctx.stroke();
    }
    ctx.globalAlpha = 0.5;
    ctx.strokeStyle = 'rgba(255,246,200,0.8)';
    ctx.lineWidth = 3;
    ctx.strokeRect(-90, -46, 180, 92);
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
  const seaPath = () => {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(300, 0);
    ctx.bezierCurveTo(430, 420, 300, 760, 430, 1080);
    ctx.bezierCurveTo(540, 1360, 380, 1620, 560, 1960);
    ctx.bezierCurveTo(680, 2200, 760, 2320, 820, 2500);
    ctx.lineTo(0, 2500);
    ctx.closePath();
  };
  // Pale sand beach peeking out from under the waterline.
  seaPath();
  ctx.strokeStyle = '#f7e7b4';
  ctx.lineWidth = 34;
  ctx.stroke();
  const sea = ctx.createLinearGradient(0, 0, 620, 0);
  sea.addColorStop(0, '#155e9e');
  sea.addColorStop(0.45, '#1d86c4');
  sea.addColorStop(0.78, '#35a9dc');
  sea.addColorStop(1, '#8fdcf0');
  ctx.fillStyle = sea;
  seaPath();
  ctx.fill();
  // Depth bands and drifting wave lines inside the sea.
  ctx.save();
  seaPath();
  ctx.clip();
  for (let i = 0; i < 130; i++) {
    const y = rnd() * WORLD.h;
    const x = rnd() * 460;
    ctx.strokeStyle = `rgba(255,255,255,${0.1 + rnd() * 0.22})`;
    ctx.lineWidth = 2 + rnd() * 2;
    ctx.beginPath();
    ctx.arc(x, y, 16 + rnd() * 30, Math.PI * 1.12, Math.PI * 1.62);
    ctx.stroke();
  }
  const deep = ctx.createLinearGradient(0, 0, 300, 0);
  deep.addColorStop(0, 'rgba(8,48,96,0.5)');
  deep.addColorStop(1, 'rgba(8,48,96,0)');
  ctx.fillStyle = deep;
  ctx.fillRect(0, 0, 300, WORLD.h);
  ctx.restore();
  seaPath();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 6;
  ctx.stroke();
  seaPath();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 16;
  ctx.stroke();
  // Oasis lake.
  blob(ctx, rnd, 2760, 1470, 168, '#f7e7b4');
  blob(ctx, rnd, 2760, 1470, 150, '#2b8fc4');
  blob(ctx, rnd, 2760, 1470, 112, '#63c7e6');
  blob(ctx, rnd, 2720, 1430, 58, 'rgba(190,240,255,0.55)');

  // River from the castle hills to the southern shore.
  strokePath(ctx, RIVER, 84, 'rgba(247,231,180,0.85)');
  strokePath(ctx, RIVER, 66, '#7cc4e2');
  strokePath(ctx, RIVER, 50, '#2f97cc');
  strokePath(ctx, RIVER, 30, '#45b2e2');
  strokePath(ctx, RIVER, 13, 'rgba(205,242,255,0.85)', [26, 34]);

  // Courier roads: pale bed, warm surface, dashed centre line.
  for (const road of ROADS) {
    strokePath(ctx, road, 48, 'rgba(90,110,60,0.35)');
    strokePath(ctx, road, 42, '#bd9a5e');
    strokePath(ctx, road, 33, '#e8d09a');
    strokePath(ctx, road, 22, '#efdcae');
    strokePath(ctx, road, 4, 'rgba(255,252,238,0.9)', [16, 20]);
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
    ctx.fillStyle = 'rgba(20,40,50,0.3)';
    ctx.fillRect(-54, -18, 116, 48);
    ctx.fillStyle = '#7c5230';
    ctx.fillRect(-58, -28, 116, 7);
    ctx.fillRect(-58, 21, 116, 7);
    ctx.fillStyle = '#a9743f';
    for (let px = -52; px < 58; px += 18) {
      ctx.fillRect(px, -32, 6, 12);
      ctx.fillRect(px, 20, 6, 12);
    }
    ctx.restore();
  }

  // Fine ground texture: speckles, grass strokes, shore foam, road stones.
  for (let i = 0; i < 5200; i++) {
    const x = rnd() * WORLD.w;
    const y = rnd() * WORLD.h;
    const region = regionAt(x, y);
    ctx.fillStyle = region === 'snow' ? 'rgba(190,220,240,0.5)'
      : region === 'desert' ? 'rgba(190,145,70,0.45)'
        : region === 'ember' ? 'rgba(40,24,20,0.5)' : 'rgba(60,120,50,0.4)';
    ctx.fillRect(x, y, 3 + rnd() * 5, 2 + rnd() * 3);
  }
  ctx.strokeStyle = 'rgba(70,140,60,0.55)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 1500; i++) {
    const x = 420 + rnd() * (WORLD.w - 460);
    const y = rnd() * WORLD.h;
    if (regionAt(x, y) !== 'meadow' && regionAt(x, y) !== 'pine') continue;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + 3, y - 9, x + 7, y - 13);
    ctx.moveTo(x + 6, y);
    ctx.quadraticCurveTo(x + 8, y - 8, x + 13, y - 11);
    ctx.stroke();
  }
  // Foam flecks along the shoreline and river banks.
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  for (let i = 0; i < 260; i++) {
    const y = rnd() * WORLD.h;
    const x = 300 + Math.sin(y * 0.004) * 70 + (rnd() - 0.5) * 46;
    ctx.beginPath();
    ctx.ellipse(x, y, 7 + rnd() * 13, 2.6, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Edge stones lining the courier roads.
  for (const road of ROADS) {
    for (let seg = 0; seg < road.length - 1; seg++) {
      const [ax, ay] = road[seg];
      const [bx, by] = road[seg + 1];
      const len = Math.hypot(bx - ax, by - ay);
      const steps = Math.floor(len / 64);
      for (let sIdx = 0; sIdx <= steps; sIdx++) {
        const tt = steps === 0 ? 0 : sIdx / steps;
        const px = ax + (bx - ax) * tt;
        const py = ay + (by - ay) * tt;
        const nx = -(by - ay) / (len || 1);
        const ny = (bx - ax) / (len || 1);
        for (const side of [-1, 1]) {
          ctx.fillStyle = 'rgba(150,140,125,0.9)';
          ctx.beginPath();
          ctx.arc(px + nx * 24 * side, py + ny * 24 * side, 3.4 + rnd() * 2.4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  // Flower meadow drifts in the grassland.
  for (let i = 0; i < 130; i++) {
    const cx = 520 + rnd() * 1900;
    const cy = 620 + rnd() * 1500;
    if (regionAt(cx, cy) !== 'meadow') continue;
    const cols = ['#ff8fab', '#ffe66d', '#ffffff', '#c39bff'];
    for (let f = 0; f < 14; f++) {
      ctx.fillStyle = cols[Math.floor(rnd() * 4)];
      ctx.globalAlpha = 0.55 + rnd() * 0.4;
      ctx.beginPath();
      ctx.arc(cx + (rnd() - 0.5) * 110, cy + (rnd() - 0.5) * 60, 2 + rnd() * 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
  // Ember glow seeping through badland cracks.
  for (let i = 0; i < 90; i++) {
    const x = 1980 + rnd() * 1350;
    const y = 1880 + rnd() * 560;
    const g = ctx.createRadialGradient(x, y, 1, x, y, 26 + rnd() * 30);
    g.addColorStop(0, 'rgba(255,140,50,0.5)');
    g.addColorStop(1, 'rgba(255,140,50,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, 56, 0, Math.PI * 2); ctx.fill();
  }
  // Wind ripples combing the dunes.
  ctx.strokeStyle = 'rgba(255,240,200,0.5)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 240; i++) {
    const x = 2320 + rnd() * 1000;
    const y = 950 + rnd() * 830;
    ctx.beginPath();
    ctx.arc(x, y, 18 + rnd() * 26, Math.PI * 1.15, Math.PI * 1.6);
    ctx.stroke();
  }

  // Fine ground grain + sunlit patches: breaks up flat colour fields so
  // the ground reads as textured earth rather than a painted board.
  const grainCols = {
    meadow: ['rgba(255,248,190,0.16)', 'rgba(38,92,40,0.18)', 'rgba(140,210,110,0.2)'],
    pine: ['rgba(200,240,190,0.13)', 'rgba(18,56,30,0.2)', 'rgba(90,160,90,0.18)'],
    coast: ['rgba(255,250,220,0.25)', 'rgba(196,160,96,0.22)', 'rgba(255,255,255,0.2)'],
    desert: ['rgba(255,244,200,0.28)', 'rgba(196,140,70,0.2)', 'rgba(255,226,160,0.24)'],
    snow: ['rgba(255,255,255,0.5)', 'rgba(170,200,228,0.22)', 'rgba(220,238,252,0.4)'],
    ember: ['rgba(255,170,90,0.16)', 'rgba(40,22,16,0.26)', 'rgba(170,100,64,0.2)'],
  };
  for (let i = 0; i < 5200; i++) {
    const x = rnd() * WORLD.w;
    const y = rnd() * WORLD.h;
    if (isWater(x, y)) continue;
    const cols = grainCols[regionAt(x, y)] || grainCols.meadow;
    ctx.fillStyle = cols[Math.floor(rnd() * 3)];
    ctx.beginPath();
    ctx.ellipse(x, y, 2 + rnd() * 7, 1.2 + rnd() * 3.2, rnd() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 130; i++) {
    const x = 420 + rnd() * (WORLD.w - 700);
    const y = 120 + rnd() * (WORLD.h - 240);
    if (isWater(x, y)) continue;
    const r = 70 + rnd() * 170;
    const g = ctx.createRadialGradient(x, y, 4, x, y, r);
    const warm = rnd() < 0.62;
    g.addColorStop(0, warm ? 'rgba(255,226,150,0.1)' : 'rgba(30,60,44,0.1)');
    g.addColorStop(1, 'rgba(255,226,150,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.62, 0, 0, Math.PI * 2);
    ctx.fill();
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
