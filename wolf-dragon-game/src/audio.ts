// ============================================================================
// SILVERFANG: LUNA DRAGON — PROCEDURAL WEB AUDIO AAA COMBAT SFX ENGINE
// Crisp fighting-game impact layering, witch-time slow-mo chime, parry clang,
// rising lunar wolf howl, silver dragon roar, plasma beam & celestial thunder.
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
  const len = Math.floor(c.sampleRate * 1.5);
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
  osc.frequency.setValueAtTime(Math.max(28, f0), t);
  if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(28, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(gainPeak, t + Math.min(0.012, dur * 0.18));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g);
  g.connect(c.destination);
  osc.start(t);
  osc.stop(t + dur + 0.025);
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
  flt.frequency.setValueAtTime(Math.max(35, f0), t);
  if (f1 !== f0) flt.frequency.exponentialRampToValueAtTime(Math.max(35, f1), t + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(gainPeak, t + Math.min(0.018, dur * 0.18));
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
  noise(c, "bandpass", 560 * pitchMul, 1620 * pitchMul, 1.9, 0, 0.11, 0.068);
}

export function playPunchHit(comboStep: number) {
  const c = getCtx();
  if (!c) return;
  const heavy = comboStep >= 4;
  const base = heavy ? 128 : 170 + comboStep * 24;
  // Layered fighting-game impact: chest-thump sub + bone-crack transient + crisp air burst
  tone(c, base, 38, 0, heavy ? 0.22 : 0.11, heavy ? 0.2 : 0.12, "sine");
  tone(c, base * 2.25, 62, 0, 0.085, heavy ? 0.1 : 0.06, "triangle");
  noise(c, "bandpass", heavy ? 1350 : 1950, 360, 1.25, 0, heavy ? 0.16 : 0.08, heavy ? 0.15 : 0.085);
  if (comboStep === 4) {
    // Uppercut rising harmonic slice
    tone(c, 420, 980, 0.01, 0.16, 0.05, "sine");
  } else if (comboStep === 5) {
    // Moon-Breaker shockwave detonation!
    noise(c, "lowpass", 310, 48, 0.85, 0.015, 0.48, 0.18);
    tone(c, 740, 1480, 0.015, 0.26, 0.055, "sine");
    tone(c, 110, 34, 0, 0.34, 0.18, "sine");
  }
}

export function playAirSlam() {
  const c = getCtx();
  if (!c) return;
  tone(c, 140, 32, 0, 0.38, 0.22, "sine");
  noise(c, "lowpass", 360, 52, 0.9, 0, 0.46, 0.2);
  noise(c, "bandpass", 1200, 260, 1.1, 0, 0.24, 0.12);
}

export function playDash() {
  const c = getCtx();
  if (!c) return;
  noise(c, "bandpass", 920, 2850, 2.3, 0, 0.13, 0.075);
  tone(c, 680, 260, 0, 0.095, 0.036, "sine");
}

export function playPerfectDodge() {
  const c = getCtx();
  if (!c) return;
  // Iconic Witch-Time sub bass drop + shimmering lunar harmonic chord!
  tone(c, 210, 48, 0, 0.34, 0.14, "sine");
  tone(c, 880, 1320, 0.01, 0.28, 0.06, "sine");
  tone(c, 1320, 1760, 0.05, 0.34, 0.045, "triangle");
  noise(c, "bandpass", 2400, 720, 3.0, 0, 0.25, 0.07);
}

export function playParryClang() {
  const c = getCtx();
  if (!c) return;
  // Sharp Sekiro/DMC metallic lunar parry ring!
  tone(c, 1480, 1420, 0, 0.32, 0.11, "triangle");
  tone(c, 2217, 2160, 0, 0.26, 0.075, "sine");
  tone(c, 3120, 2840, 0, 0.16, 0.045, "sine");
  tone(c, 190, 58, 0, 0.18, 0.13, "sine");
  noise(c, "highpass", 2800, 900, 1.4, 0, 0.11, 0.09);
}

export function playDragonLance() {
  const c = getCtx();
  if (!c) return;
  tone(c, 1240, 620, 0, 0.12, 0.04, "sine");
  noise(c, "bandpass", 2200, 900, 2.5, 0, 0.09, 0.04);
}

export function playComboTierUp() {
  const c = getCtx();
  if (!c) return;
  tone(c, 659.25, 662, 0, 0.18, 0.04, "sine");
  tone(c, 987.77, 992, 0.05, 0.22, 0.045, "triangle");
}

export function playPlayerHurt() {
  const c = getCtx();
  if (!c) return;
  tone(c, 185, 62, 0, 0.2, 0.15, "sawtooth");
  noise(c, "lowpass", 520, 110, 1.0, 0, 0.19, 0.12);
}

export function playEnemyKo() {
  const c = getCtx();
  if (!c) return;
  tone(c, 215, 50, 0, 0.25, 0.12, "triangle");
  tone(c, 587, 880, 0.035, 0.19, 0.042, "sine");
  noise(c, "bandpass", 780, 210, 1.1, 0, 0.23, 0.09);
}

export function playBossRoar() {
  const c = getCtx();
  if (!c) return;
  tone(c, 115, 52, 0, 0.85, 0.13, "sawtooth");
  tone(c, 86, 40, 0.05, 0.9, 0.15, "triangle");
  noise(c, "lowpass", 320, 95, 1.2, 0, 0.88, 0.14);
}

export function playWolfHowlSummon() {
  const c = getCtx();
  if (!c) return;
  // Heroic rising lunar wolf howl + celestial silver chime + rolling dragon thunder!
  tone(c, 285, 660, 0, 0.56, 0.09, "triangle");
  tone(c, 570, 1320, 0.04, 0.54, 0.04, "sine");
  tone(c, 660, 440, 0.54, 0.52, 0.07, "triangle");
  // Celestial silver chord
  tone(c, 523.25, 526, 0.12, 0.72, 0.052, "sine");
  tone(c, 783.99, 788, 0.2, 0.78, 0.048, "sine");
  tone(c, 1046.5, 1052, 0.28, 0.86, 0.042, "triangle");
  tone(c, 1567.98, 1572, 0.36, 0.9, 0.03, "sine");
  // Deep approaching dragon wind & thunder boom
  noise(c, "lowpass", 240, 48, 0.9, 0.2, 1.2, 0.16);
  noise(c, "bandpass", 420, 1480, 1.9, 0.16, 0.92, 0.09);
}

export function playDragonBreath() {
  const c = getCtx();
  if (!c) return;
  noise(c, "bandpass", 320, 1780, 1.5, 0, 1.1, 0.13);
  noise(c, "lowpass", 195, 56, 0.85, 0, 1.15, 0.14);
  tone(c, 146.83, 293.66, 0, 0.68, 0.065, "sawtooth");
  tone(c, 880, 1760, 0.08, 0.78, 0.045, "sine");
}

export function playThunderStrike() {
  const c = getCtx();
  if (!c) return;
  noise(c, "highpass", 2200, 620, 0.9, 0, 0.17, 0.13);
  noise(c, "lowpass", 260, 50, 0.85, 0.025, 0.8, 0.16);
  tone(c, 1620, 360, 0, 0.09, 0.048, "sawtooth");
}
