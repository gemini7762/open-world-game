// Tiny WebAudio synth: footsteps, pickups, beacon chimes and a soft
// wandering melody. No audio files, everything is oscillators.

let actx = null;
let muted = false;

export function ensureAudio() {
  if (!actx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) actx = new AC();
  }
  if (actx && actx.state === 'suspended') actx.resume();
  return actx;
}

export function toggleMute() {
  muted = !muted;
  return muted;
}

function tone(freq, dur, type = 'sine', gain = 0.08, slide = 0, delay = 0) {
  if (!actx || muted) return;
  const t0 = actx.currentTime + delay;
  const osc = actx.createOscillator();
  const amp = actx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
  amp.gain.setValueAtTime(gain, t0);
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(amp).connect(actx.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

// Short filtered noise burst: the "thock" layer under hits and chops.
let noiseBuf = null;
function noise(dur, gain, freq, delay = 0) {
  if (!actx || muted) return;
  if (!noiseBuf) {
    noiseBuf = actx.createBuffer(1, actx.sampleRate * 0.3, actx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const t0 = actx.currentTime + delay;
  const src = actx.createBufferSource();
  src.buffer = noiseBuf;
  const filter = actx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(freq, t0);
  filter.frequency.exponentialRampToValueAtTime(Math.max(80, freq * 0.3), t0 + dur);
  const amp = actx.createGain();
  amp.gain.setValueAtTime(gain, t0);
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filter).connect(amp).connect(actx.destination);
  src.start(t0);
  src.stop(t0 + dur + 0.02);
}

// Frequent combat sounds get a minimum gap so a swarm never turns to mush.
const lastAt = {};
function gate(name, gapMs) {
  const now = performance.now();
  if (now - (lastAt[name] || 0) < gapMs) return false;
  lastAt[name] = now;
  return true;
}

export const sfx = {
  step() { tone(140 + Math.random() * 40, 0.07, 'triangle', 0.02); },
  hoof() { tone(220, 0.06, 'square', 0.015); tone(180, 0.06, 'square', 0.012, 0, 0.09); },
  pickup() { tone(880, 0.12, 'sine', 0.07); tone(1320, 0.18, 'sine', 0.06, 0, 0.08); },
  swing() { if (gate('swing', 70)) { noise(0.14, 0.05, 2600); tone(720, 0.13, 'sawtooth', 0.018, -520); } },
  hurt() { tone(200, 0.2, 'sawtooth', 0.06, -110); noise(0.16, 0.07, 700); },
  pop() { tone(520, 0.1, 'sine', 0.06, 260); },
  // Meaty hit: low thump + noise crack, pitch rises a touch with damage.
  hit(dmg = 1) {
    if (!gate('hit', 45)) return;
    noise(0.09, 0.11, 1500);
    tone(210 + dmg * 45, 0.11, 'square', 0.055, -120);
    tone(920 + dmg * 160, 0.06, 'sine', 0.035, -300);
  },
  kill() {
    if (!gate('kill', 60)) return;
    noise(0.18, 0.12, 1100);
    tone(340, 0.16, 'triangle', 0.08, -190);
    tone(1047, 0.2, 'sine', 0.05, 0, 0.05);
    tone(1568, 0.24, 'sine', 0.04, 0, 0.11);
  },
  chop() { if (gate('chop', 80)) { noise(0.08, 0.1, 900); tone(150, 0.09, 'triangle', 0.07, -60); } },
  fell() { noise(0.4, 0.1, 500); tone(110, 0.4, 'triangle', 0.06, -55); },
  // Bow twang + arrow whoosh; higher tower levels sound brighter.
  shoot(lv = 1) {
    if (!gate('shoot', 60)) return;
    tone(300 + lv * 90, 0.09, 'triangle', 0.05, -170);
    noise(0.16, 0.035, 3400);
  },
  build() {
    noise(0.22, 0.09, 650);
    [262, 392, 523].forEach((f, i) => tone(f, 0.3, 'triangle', 0.07, 0, i * 0.09));
  },
  upgrade(lv = 2) {
    noise(0.2, 0.07, 800);
    const base = lv >= 3 ? 523 : 440;
    [base, base * 1.25, base * 1.5, base * 2].forEach((f, i) => tone(f, 0.38, 'triangle', 0.075, 0, i * 0.1));
    tone(base * 3, 0.5, 'sine', 0.04, 0, 0.4);
  },
  beacon() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.5, 'sine', 0.07, 0, i * 0.13)); },
  quest() { [392, 523, 659].forEach((f, i) => tone(f, 0.35, 'triangle', 0.07, 0, i * 0.11)); },
  fanfare() { [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, 0.45, 'triangle', 0.08, 0, i * 0.16)); },
};

// Gentle pentatonic wander, one note every couple of seconds while playing.
const SCALE = [262, 294, 330, 392, 440, 523, 587];
let noteIndex = 0;
export function musicTick(now) {
  if (!actx || muted) return;
  if (now - (musicTick.last || 0) < 2100) return;
  musicTick.last = now;
  noteIndex = Math.max(0, Math.min(SCALE.length - 1, noteIndex + [-2, -1, 0, 1, 2][Math.floor(Math.random() * 5)]));
  tone(SCALE[noteIndex], 1.6, 'sine', 0.028);
  tone(SCALE[noteIndex] / 2, 1.9, 'triangle', 0.02);
}
