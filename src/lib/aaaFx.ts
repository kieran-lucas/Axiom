export type UiSoundKind =
  | "tap"
  | "start"
  | "pause"
  | "stop"
  | "check"
  | "dragon_flux"
  | "dragon_breath"
  | "dragon_lightning"
  | "dragon_vortex"
  | "dragon_blossom"
  | "dragon_clash"
  | "dragon_meteor"
  | "dragon_slash"
  | "dragon_domain";

let soundEnabled = true;
let audioCtx: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;
let installed = false;

export function setUiSoundEnabled(enabled: boolean) {
  soundEnabled = enabled;
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  );
}

function getAudioContext(): AudioContext | null {
  if (!soundEnabled || typeof window === "undefined") return null;
  if (!audioCtx) {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    try {
      audioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(
  ctx: AudioContext,
  freqStart: number,
  freqEnd: number,
  startOffset: number,
  duration: number,
  peakGain: number,
  type: OscillatorType = "sine"
) {
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freqStart, now);
  if (freqEnd !== freqStart) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
  }
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(peakGain, now + Math.min(0.012, duration * 0.2));
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) {
    return noiseBuffer;
  }
  const len = Math.floor(ctx.sampleRate * 1.3);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBuffer = buf;
  return buf;
}

function playFilteredNoise(
  ctx: AudioContext,
  filterType: BiquadFilterType,
  freqStart: number,
  freqEnd: number,
  q: number,
  startOffset: number,
  duration: number,
  peakGain: number
) {
  const now = ctx.currentTime + startOffset;
  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer(ctx);

  const filter = ctx.createBiquadFilter();
  filter.type = filterType;
  filter.Q.setValueAtTime(q, now);
  filter.frequency.setValueAtTime(Math.max(40, freqStart), now);
  if (freqEnd !== freqStart) {
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
  }

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(peakGain, now + Math.min(0.035, duration * 0.22));
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  src.start(now);
  src.stop(now + duration + 0.03);
}

/**
 * Ultra-subtle synthesized crystal-water AAA UI audio feedback (0 KB external assets).
 */
export function playUiSound(kind: UiSoundKind) {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    switch (kind) {
      case "tap":
        playTone(ctx, 980, 680, 0, 0.04, 0.018, "sine");
        break;
      case "check":
        playTone(ctx, 740, 1174, 0, 0.08, 0.026, "triangle");
        playTone(ctx, 1174, 1480, 0.042, 0.1, 0.02, "sine");
        break;
      case "start":
        // Luminous ascending Water-Breathing triad (D5 -> A5 -> D6)
        playTone(ctx, 587.33, 594, 0, 0.18, 0.03, "sine");
        playTone(ctx, 880, 888, 0.052, 0.21, 0.024, "sine");
        playTone(ctx, 1174.66, 1184, 0.105, 0.26, 0.018, "triangle");
        break;
      case "pause":
        // Soft descending water hush (A5 -> E5)
        playTone(ctx, 783.99, 587.33, 0, 0.11, 0.024, "sine");
        playTone(ctx, 587.33, 493.88, 0.048, 0.13, 0.017, "sine");
        break;
      case "stop":
        // Serene resolving chime (C5 -> G5 -> C6)
        playTone(ctx, 523.25, 523.25, 0, 0.19, 0.026, "sine");
        playTone(ctx, 783.99, 783.99, 0.058, 0.23, 0.022, "sine");
        playTone(ctx, 1046.5, 1052, 0.116, 0.32, 0.018, "sine");
        break;
      case "dragon_flux":
        // Swirling storm gust + Water-Breathing pentatonic ripple
        playFilteredNoise(ctx, "bandpass", 420, 960, 2.2, 0, 0.42, 0.045);
        playTone(ctx, 392.0, 587.33, 0, 0.26, 0.024, "sine");
        playTone(ctx, 587.33, 880.0, 0.07, 0.28, 0.022, "triangle");
        playTone(ctx, 783.99, 1174.66, 0.14, 0.34, 0.018, "sine");
        break;
      case "dragon_breath":
        // Pressurized gale roar + thunderous sub-swell + glacial resonance
        playFilteredNoise(ctx, "bandpass", 280, 1150, 1.4, 0, 0.65, 0.06);
        playFilteredNoise(ctx, "lowpass", 190, 75, 0.9, 0.06, 0.55, 0.055);
        playTone(ctx, 293.66, 440.0, 0, 0.36, 0.026, "triangle");
        playTone(ctx, 880.0, 1318.5, 0.09, 0.42, 0.018, "sine");
        playTone(ctx, 1318.5, 1760.0, 0.18, 0.38, 0.014, "sine");
        break;
      case "dragon_lightning":
        // Crackling thunderbolt snap + deep rolling thunder rumble + gale burst
        playFilteredNoise(ctx, "highpass", 1900, 620, 0.8, 0, 0.14, 0.075);
        playFilteredNoise(ctx, "lowpass", 220, 58, 0.8, 0.03, 0.88, 0.095);
        playTone(ctx, 1480.0, 420.0, 0, 0.09, 0.026, "sawtooth");
        playTone(ctx, 110.0, 46.0, 0.02, 0.42, 0.04, "sine");
        playTone(ctx, 1174.66, 1760.0, 0.06, 0.18, 0.018, "triangle");
        break;
      case "dragon_vortex":
        // Howling swirling cyclone tornado + distant thunder + celestial pearl chord
        playFilteredNoise(ctx, "bandpass", 260, 880, 2.8, 0, 0.72, 0.065);
        playFilteredNoise(ctx, "lowpass", 160, 65, 0.9, 0.12, 0.58, 0.05);
        playTone(ctx, 329.63, 493.88, 0, 0.3, 0.024, "sine");
        playTone(ctx, 493.88, 659.25, 0.08, 0.34, 0.022, "sine");
        playTone(ctx, 659.25, 987.77, 0.16, 0.38, 0.02, "triangle");
        playTone(ctx, 987.77, 1318.51, 0.25, 0.44, 0.015, "sine");
        break;
      case "dragon_blossom":
        // Sparkling glacial crystal bell shower
        playTone(ctx, 1046.5, 1052.0, 0, 0.22, 0.018, "sine");
        playTone(ctx, 1318.5, 1324.0, 0.07, 0.24, 0.016, "sine");
        playTone(ctx, 1567.98, 1575.0, 0.14, 0.28, 0.015, "triangle");
        playTone(ctx, 2093.0, 2100.0, 0.21, 0.34, 0.012, "sine");
        break;
      case "dragon_clash":
        // Shockwave thunderboom + howling wind slash + twin-dragon harmonic impact
        playFilteredNoise(ctx, "lowpass", 260, 62, 0.85, 0, 0.65, 0.085);
        playFilteredNoise(ctx, "bandpass", 520, 1280, 1.9, 0.04, 0.45, 0.05);
        playTone(ctx, 220.0, 98.0, 0, 0.38, 0.036, "sine");
        playTone(ctx, 659.25, 987.77, 0.03, 0.22, 0.022, "triangle");
        playTone(ctx, 1318.5, 1760.0, 0.07, 0.28, 0.016, "sine");
        break;
      case "dragon_meteor":
        // Descending whistling comet rush + deep seismic meteor impact
        playFilteredNoise(ctx, "bandpass", 1450, 260, 2.6, 0, 0.56, 0.068);
        playFilteredNoise(ctx, "lowpass", 210, 52, 0.9, 0.16, 0.72, 0.09);
        playTone(ctx, 880.0, 185.0, 0, 0.32, 0.024, "triangle");
        playTone(ctx, 130.81, 55.0, 0.16, 0.48, 0.042, "sine");
        break;
      case "dragon_slash":
        // Blistering katana dimension-cut whip + crystalline glass-shatter overtone
        playFilteredNoise(ctx, "highpass", 2400, 900, 1.1, 0, 0.18, 0.078);
        playTone(ctx, 1760.0, 440.0, 0, 0.11, 0.028, "sawtooth");
        playTone(ctx, 2349.3, 1567.98, 0.06, 0.22, 0.02, "sine");
        playTone(ctx, 2960.0, 2093.0, 0.11, 0.26, 0.014, "triangle");
        break;
      case "dragon_domain":
        // Sacred Eastern bell resonance + shimmering celestial magic array hum
        playFilteredNoise(ctx, "bandpass", 360, 740, 3.2, 0, 0.68, 0.048);
        playTone(ctx, 261.63, 261.63, 0, 0.58, 0.032, "sine");
        playTone(ctx, 523.25, 524.5, 0.05, 0.52, 0.024, "triangle");
        playTone(ctx, 783.99, 1046.5, 0.12, 0.46, 0.02, "sine");
        playTone(ctx, 1567.98, 1572.0, 0.2, 0.5, 0.014, "sine");
        break;
    }
  } catch {
    // Never interrupt interaction if audio context is unavailable
  }
}

const SPOTLIGHT_SELECTOR = ".ax-btn-primary, .ax-btn-subtle, .ax-nav-item";
const RIPPLE_SELECTOR = ".ax-btn-primary, .ax-btn-subtle";

/**
 * Installs ONE lightweight delegated pointer engine for AAA button feel across the entire app:
 * - Zero-layout-read rAF cursor spotlight (--mx, --my): caches DOMRect on target entry, invalidating on scroll/resize
 * - Bounded GPU water-ripple ring bursting from exact click (x, y) coordinates (max 2 concurrent per button)
 * - Subtle tactile crystal click sound on interactive actuators
 */
export function installAaaInteractions() {
  if (installed || typeof document === "undefined") return;
  installed = true;

  let rafPending = false;
  let cachedTarget: HTMLElement | null = null;
  let cachedRect: DOMRect | null = null;
  let lastX = 0;
  let lastY = 0;

  const invalidateRect = () => {
    cachedRect = null;
  };
  window.addEventListener("resize", invalidateRect, { passive: true });
  document.addEventListener("scroll", invalidateRect, { passive: true, capture: true });

  document.addEventListener(
    "pointermove",
    (e) => {
      const target = (e.target as HTMLElement | null)?.closest?.(
        SPOTLIGHT_SELECTOR
      ) as HTMLElement | null;
      if (!target) {
        cachedTarget = null;
        cachedRect = null;
        return;
      }
      if (target !== cachedTarget) {
        cachedTarget = target;
        cachedRect = null;
      }
      lastX = e.clientX;
      lastY = e.clientY;
      if (!rafPending) {
        rafPending = true;
        window.requestAnimationFrame(() => {
          rafPending = false;
          if (!cachedTarget || !cachedTarget.isConnected) return;
          if (!cachedRect) {
            cachedRect = cachedTarget.getBoundingClientRect();
          }
          if (cachedRect.width <= 0 || cachedRect.height <= 0) return;
          cachedTarget.style.setProperty("--mx", `${(lastX - cachedRect.left).toFixed(1)}px`);
          cachedTarget.style.setProperty("--my", `${(lastY - cachedRect.top).toFixed(1)}px`);
        });
      }
    },
    { passive: true }
  );

  document.addEventListener(
    "pointerdown",
    (e) => {
      if (e.button !== 0) return;
      const btn = (e.target as HTMLElement | null)?.closest?.(
        RIPPLE_SELECTOR
      ) as HTMLElement | null;
      if (!btn || (btn as HTMLButtonElement).disabled) return;

      if (!prefersReducedMotion()) {
        // Bound active ripples per button to <= 2 so rapid clicking never piles up DOM nodes
        const existing = btn.querySelectorAll(":scope > .ax-water-ripple");
        if (existing.length >= 2) {
          existing[0].remove();
        }

        const rect =
          btn === cachedTarget && cachedRect ? cachedRect : btn.getBoundingClientRect();
        const size = Math.max(rect.width, rect.height) * 1.15;
        const x = e.clientX - rect.left - size / 2;
        const y = e.clientY - rect.top - size / 2;

        const ripple = document.createElement("span");
        ripple.className = btn.classList.contains("ax-btn-primary")
          ? "ax-water-ripple ax-water-ripple-bright"
          : "ax-water-ripple";
        ripple.style.width = `${size}px`;
        ripple.style.height = `${size}px`;
        ripple.style.left = `${x}px`;
        ripple.style.top = `${y}px`;
        btn.appendChild(ripple);
        ripple.addEventListener("animationend", () => ripple.remove(), { once: true });
      }

      if (!btn.dataset.soundCustom) {
        playUiSound("tap");
      }
    },
    { passive: true }
  );
}
