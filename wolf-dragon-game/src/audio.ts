// ============================================================================
// SILVERFANG: LUNA DRAGON — PROCEDURAL WEB AUDIO AAA COMBAT SFX
// Zero external audio assets; crisp synthesized punches, wolf howl & dragon roar.
// ============================================================================

let muted = false;
let ctx: AudioContext | null = null;
let noiseBuf: AudioBuffer | null = null;

export function setMuted(m: boolean) {
  muted = m;
}

export function isMuted(): boolean {
  return muted;
}

function getCtx(): AudioContext | null {
  if (muted || typeof window === "undefined") return null;
  if (!ctx) {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    try {
      ctx = new Ctor();
    } catch {
      return null;
    }
  }
  if (ctx.state === "suspended") {
    ctx.resume().catch(() => {});
  }
  return ctx;
}

function getNoise(c: AudioContext): AudioBuffer {
  if (noiseBuf && noiseBuf.sampleRate === c.sampleRate) return noiseBuf;
  const len = Math.floor(c.sampleRate * 1.4);
  const b = c.createBuffer(1, len, c.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  noiseBuf = b;
  return b;
}

function tone(
  c: AudioContext,
  f0: number,
  f1: number,
  delay: number,
  dur: number,
  gainPeak: number,
  type: OscillatorType
) {
  const t = c.currentTime + delay;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(Math.max(30, f0), t);
  if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(gainPeak, t + Math.min(0.014, dur * 0.2));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g);
  g.connect(c.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

function noise(
  c: AudioContext,
  filterType: BiquadFilterType,
  f0: number,
  f1: number,
  q: number,
  delay: number,
  dur: number,
  gainPeak: number
) {
  const t = c.currentTime + delay;
  const src = c.createBufferSource();
  src.buffer = getNoise(c);
  const flt = c.createBiquadFilter();
  flt.type = filterType;
  flt.Q.setValueAtTime(q, t);
  flt.frequency.setValueAtTime(Math.max(40, f0), t);
  if (f1 !== f0) flt.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(gainPeak, t + Math.min(0.02, dur * 0.2));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(flt);
  flt.connect(g);
  g.connect(c.destination);
  src.start(t);
  src.stop(t + dur + 0.03);
}

export function playWhoosh(pitchMul = 1.0) {
  const c = getCtx();
  if (!c) return;
  noise(c, "bandpass", 520 * pitchMul, 1450 * pitchMul, 1.8, 0, 0.11, 0.07);
}

export function playPunchHit(comboStep: number) {
  const c = getCtx();
  if (!c) return;
  const heavy = comboStep >= 4;
  const base = heavy ? 135 : 175 + comboStep * 22;
  // Visceral sub-punch thud + sharp crack
  tone(c, base, 42, 0, heavy ? 0.2 : 0.11, heavy ? 0.18 : 0.11, "sine");
  tone(c, base * 2.1, 65, 0, 0.08, heavy ? 0.09 : 0.055, "triangle");
  noise(c, "bandpass", heavy ? 1200 : 1800, 380, 1.2, 0, heavy ? 0.15 : 0.08, heavy ? 0.14 : 0.08);
  if (comboStep === 5) {
    // Moon-Breaker shockwave boom!
    noise(c, "lowpass", 280, 55, 0.9, 0.02, 0.42, 0.16);
    tone(c, 880, 1320, 0.02, 0.22, 0.045, "sine");
  }
}

export function playDash() {
  const c = getCtx();
  if (!c) return;
  noise(c, "bandpass", 900, 2600, 2.2, 0, 0.14, 0.075);
  tone(c, 620, 240, 0, 0.1, 0.035, "sine");
}

export function playPlayerHurt() {
  const c = getCtx();
  if (!c) return;
  tone(c, 180, 68, 0, 0.18, 0.14, "sawtooth");
  noise(c, "lowpass", 520, 120, 1.0, 0, 0.18, 0.11);
}

export function playEnemyKo() {
  const c = getCtx();
  if (!c) return;
  tone(c, 220, 55, 0, 0.24, 0.12, "triangle");
  tone(c, 587, 880, 0.04, 0.18, 0.04, "sine");
  noise(c, "bandpass", 750, 220, 1.1, 0, 0.22, 0.09);
}

export function playWolfHowlSummon() {
  const c = getCtx();
  if (!c) return;
  // Heroic rising lunar wolf howl + celestial silver chime + thunder roll!
  tone(c, 290, 640, 0, 0.55, 0.085, "triangle");
  tone(c, 580, 1280, 0.04, 0.52, 0.035, "sine");
  tone(c, 640, 440, 0.52, 0.5, 0.065, "triangle");
  // Silver celestial bell triad
  tone(c, 523.25, 526, 0.12, 0.65, 0.05, "sine");
  tone(c, 783.99, 788, 0.2, 0.7, 0.045, "sine");
  tone(c, 1046.5, 1052, 0.28, 0.8, 0.04, "triangle");
  // Deep approaching dragon thunder boom
  noise(c, "lowpass", 240, 52, 0.9, 0.22, 1.1, 0.15);
  noise(c, "bandpass", 420, 1380, 1.8, 0.18, 0.85, 0.08);
}

export function playDragonBreath() {
  const c = getCtx();
  if (!c) return;
  noise(c, "bandpass", 340, 1650, 1.5, 0, 0.95, 0.12);
  noise(c, "lowpass", 190, 60, 0.85, 0, 1.0, 0.13);
  tone(c, 146.83, 293.66, 0, 0.6, 0.06, "sawtooth");
  tone(c, 880, 1760, 0.08, 0.7, 0.04, "sine");
}

export function playThunderStrike() {
  const c = getCtx();
  if (!c) return;
  noise(c, "highpass", 2100, 650, 0.9, 0, 0.16, 0.12);
  noise(c, "lowpass", 260, 54, 0.85, 0.03, 0.75, 0.15);
  tone(c, 1540, 380, 0, 0.09, 0.045, "sawtooth");
}
