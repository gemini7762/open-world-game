// Tiny WebAudio synth: footsteps, pickups, beacon chimes and a soft
// wandering melody. No audio files, everything is oscillators.

let ctx = null;
let muted = false;

export function ensureAudio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) ctx = new AC();
  }
  if (ctx && ctx.state === 'suspended') ctx.resume();
  return ctx;
}

export function toggleMute() {
  muted = !muted;
  return muted;
}

function tone(freq, dur, type = 'sine', gain = 0.08, slide = 0, delay = 0) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
  amp.gain.setValueAtTime(gain, t0);
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(amp).connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

export const sfx = {
  step() { tone(140 + Math.random() * 40, 0.07, 'triangle', 0.02); },
  hoof() { tone(220, 0.06, 'square', 0.015); tone(180, 0.06, 'square', 0.012, 0, 0.09); },
  pickup() { tone(880, 0.12, 'sine', 0.07); tone(1320, 0.18, 'sine', 0.06, 0, 0.08); },
  coin() { tone(1568, 0.09, 'square', 0.03); tone(2093, 0.16, 'square', 0.025, 0, 0.07); },
  swing() { tone(600, 0.12, 'sawtooth', 0.025, -420); },
  hurt() { tone(200, 0.2, 'sawtooth', 0.06, -110); },
  pop() { tone(520, 0.1, 'sine', 0.06, 260); },
  beacon() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.5, 'sine', 0.07, 0, i * 0.13)); },
  quest() { [392, 523, 659].forEach((f, i) => tone(f, 0.35, 'triangle', 0.07, 0, i * 0.11)); },
  fanfare() { [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, 0.45, 'triangle', 0.08, 0, i * 0.16)); },
};

// Gentle pentatonic wander, one note every couple of seconds while playing.
const SCALE = [262, 294, 330, 392, 440, 523, 587];
let noteIndex = 0;
export function musicTick(now) {
  if (!ctx || muted) return;
  if (now - (musicTick.last || 0) < 2100) return;
  musicTick.last = now;
  noteIndex = Math.max(0, Math.min(SCALE.length - 1, noteIndex + [-2, -1, 0, 1, 2][Math.floor(Math.random() * 5)]));
  tone(SCALE[noteIndex], 1.6, 'sine', 0.028);
  tone(SCALE[noteIndex] / 2, 1.9, 'triangle', 0.02);
}
