export type UiSoundKind = "tap" | "start" | "pause" | "stop" | "check";

let soundEnabled = true;
let audioCtx: AudioContext | null = null;
let installed = false;

export function setUiSoundEnabled(enabled: boolean) {
  soundEnabled = enabled;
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

/**
 * Ultra-subtle synthesized crystal-water AAA UI audio feedback (0 KB external assets).
 */
export function playUiSound(kind: UiSoundKind) {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    switch (kind) {
      case "tap":
        playTone(ctx, 980, 680, 0, 0.042, 0.02, "sine");
        break;
      case "check":
        playTone(ctx, 740, 1174, 0, 0.085, 0.028, "triangle");
        playTone(ctx, 1174, 1480, 0.045, 0.11, 0.022, "sine");
        break;
      case "start":
        // Luminous ascending Water-Breathing triad (D5 -> A5 -> D6)
        playTone(ctx, 587.33, 594, 0, 0.19, 0.032, "sine");
        playTone(ctx, 880, 888, 0.055, 0.22, 0.026, "sine");
        playTone(ctx, 1174.66, 1184, 0.11, 0.28, 0.02, "triangle");
        break;
      case "pause":
        // Soft descending water hush (A5 -> E5)
        playTone(ctx, 783.99, 587.33, 0, 0.12, 0.026, "sine");
        playTone(ctx, 587.33, 493.88, 0.05, 0.14, 0.018, "sine");
        break;
      case "stop":
        // Serene resolving chime (C5 -> G5 -> C6)
        playTone(ctx, 523.25, 523.25, 0, 0.2, 0.028, "sine");
        playTone(ctx, 783.99, 783.99, 0.06, 0.24, 0.024, "sine");
        playTone(ctx, 1046.5, 1052, 0.12, 0.34, 0.02, "sine");
        break;
    }
  } catch {
    // Never interrupt interaction if audio context is unavailable
  }
}

/**
 * Installs ONE lightweight delegated pointer engine for AAA button feel across the entire app:
 * - 120Hz rAF-throttled cursor-tracking specular spotlight (--mx, --my) on buttons
 * - Crisp GPU water-ripple ring bursting from exact click (x, y) coordinates
 * - Subtle tactile crystal click on interactive controls
 */
export function installAaaInteractions() {
  if (installed || typeof document === "undefined") return;
  installed = true;

  let rafPending = false;
  let lastTarget: HTMLElement | null = null;
  let lastX = 0;
  let lastY = 0;

  document.addEventListener(
    "pointermove",
    (e) => {
      const target = (e.target as HTMLElement | null)?.closest?.(
        ".ax-btn-primary, .ax-btn-subtle, .ax-nav-item"
      ) as HTMLElement | null;
      if (!target) return;
      lastTarget = target;
      lastX = e.clientX;
      lastY = e.clientY;
      if (!rafPending) {
        rafPending = true;
        window.requestAnimationFrame(() => {
          rafPending = false;
          if (!lastTarget) return;
          const rect = lastTarget.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) return;
          lastTarget.style.setProperty("--mx", `${(lastX - rect.left).toFixed(1)}px`);
          lastTarget.style.setProperty("--my", `${(lastY - rect.top).toFixed(1)}px`);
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
        ".ax-btn-primary, .ax-btn-subtle"
      ) as HTMLElement | null;
      if (!btn || (btn as HTMLButtonElement).disabled) return;

      const rect = btn.getBoundingClientRect();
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

      // Subtle tactile tick for standard buttons (hero timer buttons play dedicated chime)
      if (!btn.dataset.soundCustom) {
        playUiSound("tap");
      }
    },
    { passive: true }
  );
}
