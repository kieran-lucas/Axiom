export type UiSoundKind = "hover" | "tap" | "start" | "pause" | "stop" | "check";

let soundEnabled = true;
let audioCtx: AudioContext | null = null;
let audioWarmed = false;
let installed = false;
let scrollingUntil = 0;

/** Called by scroll drivers to suppress pointer-spotlight DOMRect reads mid-scroll (zero reflow!). */
export function markScrollingActive() {
  scrollingUntil = performance.now() + 140;
}

export function setUiSoundEnabled(enabled: boolean) {
  soundEnabled = enabled;
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  );
}

function getAudioContext(createIfNeeded = true): AudioContext | null {
  if (!soundEnabled || typeof window === "undefined") return null;
  if (!audioCtx) {
    if (!createIfNeeded) return null;
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    try {
      audioCtx = new Ctor({ latencyHint: "interactive" });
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
  gain.gain.linearRampToValueAtTime(peakGain, now + Math.min(0.008, duration * 0.22));
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

/**
 * Synthesized crystal-water AAA UI audio feedback (zero external audio files, 0ms latency).
 */
export function playUiSound(kind: UiSoundKind) {
  // Never spawn AudioContext on hover before user's first click/key gesture
  const ctx = getAudioContext(kind !== "hover");
  if (!ctx || (kind === "hover" && (!audioWarmed || ctx.state !== "running"))) return;
  try {
    switch (kind) {
      case "hover":
        playTone(ctx, 1480, 1240, 0, 0.022, 0.0065, "sine");
        break;
      case "tap":
        playTone(ctx, 1020, 720, 0, 0.036, 0.015, "sine");
        break;
      case "check":
        playTone(ctx, 740, 1174, 0, 0.072, 0.022, "triangle");
        playTone(ctx, 1174, 1480, 0.038, 0.09, 0.017, "sine");
        break;
      case "start":
        playTone(ctx, 587.33, 594, 0, 0.16, 0.026, "sine");
        playTone(ctx, 880, 888, 0.044, 0.19, 0.02, "sine");
        playTone(ctx, 1174.66, 1184, 0.092, 0.24, 0.015, "triangle");
        break;
      case "pause":
        playTone(ctx, 783.99, 587.33, 0, 0.095, 0.02, "sine");
        playTone(ctx, 587.33, 493.88, 0.04, 0.115, 0.015, "sine");
        break;
      case "stop":
        playTone(ctx, 523.25, 523.25, 0, 0.17, 0.022, "sine");
        playTone(ctx, 783.99, 783.99, 0.05, 0.21, 0.018, "sine");
        playTone(ctx, 1046.5, 1052, 0.102, 0.26, 0.014, "sine");
        break;
    }
  } catch {
    // Never interrupt interaction if audio context is unavailable
  }
}

const INTERACTIVE_SELECTOR = ".ax-aaa-cta, .ax-aaa-sec, .ax-btn-primary, .ax-btn-subtle";
const MAGNETIC_SELECTOR = ".ax-aaa-cta, .ax-aaa-sec";

interface TrackedState {
  el: HTMLElement;
  magHost: HTMLElement | null;
  rect: DOMRect;
  targetMx: number;
  targetMy: number;
  curMx: number;
  curMy: number;
  targetTx: number;
  targetTy: number;
  curTx: number;
  curTy: number;
  active: boolean;
}

/**
 * Installs ONE ultra-smooth 120Hz delegated AAA interaction engine:
 * - Exponential critically-damped spotlight & subtle magnetic pull (--mx, --my, --tx, --ty)
 *   that glides smoothly like Honkai: Star Rail / Destiny 2 menus and sleeps at 0% CPU when idle
 * - Crystalline expanding shock-ring on click (replaces generic Material circle blobs)
 * - Whisper-quiet hover micro-tick on primary hero actuators
 * - Zero DOMRect reads mid-scroll
 */
export function installAaaInteractions() {
  if (installed || typeof document === "undefined") return;
  installed = true;

  const states = new Map<HTMLElement, TrackedState>();
  let activeHoverEl: HTMLElement | null = null;
  let rafId = 0;
  let lastFrame = 0;
  let lastHoverSoundAt = 0;

  const invalidateRects = () => {
    states.forEach((st) => {
      st.active = false;
      st.targetTx = 0;
      st.targetTy = 0;
    });
    activeHoverEl = null;
  };
  window.addEventListener("resize", invalidateRects, { passive: true });
  document.addEventListener("scroll", invalidateRects, { passive: true, capture: true });

  const warmAudio = () => {
    audioWarmed = true;
    getAudioContext(true);
  };
  window.addEventListener("pointerdown", warmAudio, { passive: true, once: true });
  window.addEventListener("keydown", warmAudio, { passive: true, once: true });

  const stepPhysics = (now: number) => {
    rafId = 0;
    const dt = lastFrame ? Math.min(0.05, Math.max(0.004, (now - lastFrame) / 1000)) : 1 / 120;
    lastFrame = now;
    // Frame-rate independent exponential damping (silky at both 60Hz and 120Hz+)
    const alphaPos = 1 - Math.exp(-20 * dt);
    const alphaMag = 1 - Math.exp(-15 * dt);

    let keepRunning = false;

    states.forEach((st, el) => {
      if (!el.isConnected) {
        states.delete(el);
        return;
      }

      st.curMx += (st.targetMx - st.curMx) * alphaPos;
      st.curMy += (st.targetMy - st.curMy) * alphaPos;
      st.curTx += (st.targetTx - st.curTx) * alphaMag;
      st.curTy += (st.targetTy - st.curTy) * alphaMag;

      el.style.setProperty("--mx", `${st.curMx.toFixed(1)}px`);
      el.style.setProperty("--my", `${st.curMy.toFixed(1)}px`);
      if (st.magHost && st.magHost.isConnected) {
        st.magHost.style.setProperty("--tx", `${st.curTx.toFixed(2)}px`);
        st.magHost.style.setProperty("--ty", `${st.curTy.toFixed(2)}px`);
      }

      const settled =
        !st.active &&
        Math.abs(st.curTx) < 0.04 &&
        Math.abs(st.curTy) < 0.04 &&
        Math.abs(st.targetMx - st.curMx) < 0.4 &&
        Math.abs(st.targetMy - st.curMy) < 0.4;

      if (settled) {
        if (st.magHost && st.magHost.isConnected) {
          st.magHost.style.setProperty("--tx", "0px");
          st.magHost.style.setProperty("--ty", "0px");
        }
        states.delete(el);
      } else {
        keepRunning = true;
      }
    });

    if (keepRunning) {
      rafId = window.requestAnimationFrame(stepPhysics);
    } else {
      lastFrame = 0;
    }
  };

  const ensureLoop = () => {
    if (!rafId) {
      lastFrame = 0;
      rafId = window.requestAnimationFrame(stepPhysics);
    }
  };

  document.addEventListener(
    "pointermove",
    (e) => {
      if (performance.now() < scrollingUntil) return;
      const target = (e.target as HTMLElement | null)?.closest?.(
        INTERACTIVE_SELECTOR
      ) as HTMLElement | null;

      if (target !== activeHoverEl) {
        if (activeHoverEl) {
          const prev = states.get(activeHoverEl);
          if (prev) {
            prev.active = false;
            prev.targetTx = 0;
            prev.targetTy = 0;
            ensureLoop();
          }
        }
        activeHoverEl = target;
        if (target && !(target as HTMLButtonElement).disabled && target.matches(MAGNETIC_SELECTOR)) {
          const now = performance.now();
          if (now - lastHoverSoundAt > 95) {
            lastHoverSoundAt = now;
            playUiSound("hover");
          }
        }
      }

      if (!target || (target as HTMLButtonElement).disabled) return;

      let st = states.get(target);
      if (!st) {
        const rect = target.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        const lx = e.clientX - rect.left;
        const ly = e.clientY - rect.top;
        const magHost =
          !prefersReducedMotion() && target.matches(MAGNETIC_SELECTOR)
            ? ((target.closest(".ax-aaa-shell, .ax-aaa-sec-shell") as HTMLElement | null) ?? null)
            : null;
        st = {
          el: target,
          magHost,
          rect,
          targetMx: lx,
          targetMy: ly,
          curMx: lx,
          curMy: ly,
          targetTx: 0,
          targetTy: 0,
          curTx: 0,
          curTy: 0,
          active: true,
        };
        states.set(target, st);
      } else {
        st.active = true;
      }

      const lx = e.clientX - st.rect.left;
      const ly = e.clientY - st.rect.top;
      st.targetMx = lx;
      st.targetMy = ly;

      if (st.magHost) {
        const nx = Math.max(-1, Math.min(1, (lx / st.rect.width - 0.5) * 2));
        const ny = Math.max(-1, Math.min(1, (ly / st.rect.height - 0.5) * 2));
        st.targetTx = nx * 2.4;
        st.targetTy = ny * 1.6;
      }
      ensureLoop();
    },
    { passive: true }
  );

  document.addEventListener(
    "pointerdown",
    (e) => {
      if (e.button !== 0) return;
      const btn = (e.target as HTMLElement | null)?.closest?.(
        INTERACTIVE_SELECTOR
      ) as HTMLElement | null;
      if (!btn || (btn as HTMLButtonElement).disabled) return;

      if (!prefersReducedMotion()) {
        const existing = btn.querySelectorAll(":scope > .ax-aaa-pulse");
        if (existing.length >= 2) {
          existing[0].remove();
        }

        const st = states.get(btn);
        const rect = st ? st.rect : btn.getBoundingClientRect();
        const size = Math.max(rect.width, rect.height) * 0.92;
        const x = e.clientX - rect.left - size / 2;
        const y = e.clientY - rect.top - size / 2;

        const ring = document.createElement("span");
        const isPrimary =
          btn.classList.contains("ax-aaa-cta") || btn.classList.contains("ax-btn-primary");
        ring.className = isPrimary ? "ax-aaa-pulse ax-aaa-pulse-bright" : "ax-aaa-pulse";
        ring.style.width = `${size}px`;
        ring.style.height = `${size}px`;
        ring.style.left = `${x}px`;
        ring.style.top = `${y}px`;
        btn.appendChild(ring);
        ring.addEventListener("animationend", () => ring.remove(), { once: true });
      }

      if (!btn.dataset.soundCustom) {
        playUiSound("tap");
      }
    },
    { passive: true }
  );
}
