export type UiSoundKind = "tap" | "start" | "pause" | "stop" | "check";

let soundEnabled = true;
let audioCtx: AudioContext | null = null;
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
