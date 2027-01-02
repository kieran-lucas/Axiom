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
 * Synthesized crystal-water Ufotable UI audio feedback (zero external audio files, 0ms latency).
 */
export function playUiSound(kind: UiSoundKind) {
  const ctx = getAudioContext(kind !== "hover");
  if (!ctx || (kind === "hover" && (!audioWarmed || ctx.state !== "running"))) return;
  try {
    switch (kind) {
      case "hover":
        playTone(ctx, 1460, 1220, 0, 0.022, 0.006, "sine");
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
    // Ignore audio unavailability
  }
}

// ============================================================================
// ZERO-IDLE-CPU UFOTABLE WATER-BREATHING SLASH & CEL-SHADED DROPLET BURST VFX
// Spawns an ephemeral transparent canvas ONLY during the ~480ms click burst,
// renders a razor-sharp Japanese sumi-e + electric cyan Water Surface Slash
// and crisp cel-shaded splashing droplets at locked 120Hz, then sleeps at 0% CPU!
// ============================================================================
interface KnyDroplet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  life: number;
  maxLife: number;
  bright: boolean;
}

interface KnySlashArc {
  cx: number;
  cy: number;
  radius: number;
  startAngle: number;
  sweep: number;
  age: number;
  duration: number;
  hero: boolean;
}

let vfxCanvas: HTMLCanvasElement | null = null;
let vfxCtx: CanvasRenderingContext2D | null = null;
let vfxRaf = 0;
let vfxLastTs = 0;
const vfxDroplets: KnyDroplet[] = [];
const vfxSlashes: KnySlashArc[] = [];

function ensureVfxCanvas(): CanvasRenderingContext2D | null {
  if (typeof document === "undefined") return null;
  if (!vfxCanvas) {
    vfxCanvas = document.createElement("canvas");
    vfxCanvas.setAttribute("aria-hidden", "true");
    Object.assign(vfxCanvas.style, {
      position: "fixed",
      inset: "0",
      width: "100vw",
      height: "100vh",
      pointerEvents: "none",
      zIndex: "60",
    });
    document.body.appendChild(vfxCanvas);
    vfxCtx = vfxCanvas.getContext("2d");
  }
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.round(window.innerWidth * dpr);
  const h = Math.round(window.innerHeight * dpr);
  if (vfxCanvas.width !== w || vfxCanvas.height !== h) {
    vfxCanvas.width = w;
    vfxCanvas.height = h;
  }
  if (vfxCtx) {
    vfxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  return vfxCtx;
}

function stepKnyVfx(now: number) {
  vfxRaf = 0;
  const ctx = ensureVfxCanvas();
  if (!ctx || !vfxCanvas) return;

  const dt = vfxLastTs ? Math.min(0.04, Math.max(0.004, (now - vfxLastTs) / 1000)) : 1 / 120;
  vfxLastTs = now;

  ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

  // 1) Render Ufotable Water-Surface Slash Arcs (3-tier cel: Indigo ink -> Electric Cyan -> White foam)
  for (let i = vfxSlashes.length - 1; i >= 0; i--) {
    const s = vfxSlashes[i];
    s.age += dt;
    if (s.age >= s.duration) {
      vfxSlashes.splice(i, 1);
      continue;
    }
    const p = s.age / s.duration;
    const easeOut = 1 - Math.pow(1 - p, 3);
    const fade = 1 - Math.pow(p, 1.8);

    const curR = s.radius * (0.62 + 0.58 * easeOut);
    const headA = s.startAngle + s.sweep * Math.min(1, easeOut * 1.18);
    const tailA = s.startAngle + s.sweep * Math.max(0, (p - 0.14) * 1.18);

    if (headA > tailA + 0.02) {
      ctx.save();
      ctx.lineCap = "round";

      // Layer A: Outer Sumi-e Indigo Ukiyo-e Ink Contour
      ctx.globalAlpha = fade * 0.58;
      ctx.strokeStyle = "#102458";
      ctx.lineWidth = (s.hero ? 9.5 : 6.2) * (1 - p * 0.52);
      ctx.beginPath();
      ctx.arc(s.cx, s.cy, curR, tailA, headA);
      ctx.stroke();

      // Layer B: Vibrant Ufotable Electric Cyan-Azure Water Body
      ctx.globalAlpha = fade * 0.92;
      ctx.strokeStyle = "#22B8FF";
      ctx.shadowColor = "#38D8FF";
      ctx.shadowBlur = s.hero ? 14 : 8;
      ctx.lineWidth = (s.hero ? 6.0 : 3.8) * (1 - p * 0.5);
      ctx.beginPath();
      ctx.arc(s.cx, s.cy, curR, tailA, headA);
      ctx.stroke();

      // Layer C: Crisp Pure White Foam Core
      ctx.shadowBlur = 0;
      ctx.globalAlpha = fade * 0.95;
      ctx.strokeStyle = "#FFFFFF";
      ctx.lineWidth = (s.hero ? 2.1 : 1.4) * (1 - p * 0.55);
      ctx.beginPath();
      ctx.arc(s.cx, s.cy, curR - 0.6, tailA + (headA - tailA) * 0.22, headA);
      ctx.stroke();

      // Expanding Dead Calm (凪) concentric hairline ring
      if (s.hero) {
        ctx.globalAlpha = fade * 0.42;
        ctx.strokeStyle = "#5CE4FF";
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.ellipse(s.cx, s.cy, curR * 1.16, curR * 0.48, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // 2) Render Crisp Cel-Shaded Water Breathing Splashing Droplets (Indigo rim + Cyan/White core)
  for (let i = vfxDroplets.length - 1; i >= 0; i--) {
    const d = vfxDroplets[i];
    d.life += dt;
    if (d.life >= d.maxLife) {
      vfxDroplets.splice(i, 1);
      continue;
    }
    const p = d.life / d.maxLife;
    const drag = Math.exp(-3.6 * dt);
    d.vx *= drag;
    d.vy = d.vy * drag + 165 * dt; // Gentle physical arc
    d.x += d.vx * dt;
    d.y += d.vy * dt;

    const alpha = Math.min(1, (1 - p) * 1.45);
    const r = Math.max(0.9, d.r * (1 - p * 0.55));
    const angle = Math.atan2(d.vy, d.vx);

    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.rotate(angle);
    ctx.globalAlpha = alpha;

    // Stylized anime water droplet teardrop shape
    ctx.beginPath();
    ctx.moveTo(r * 1.75, 0);
    ctx.quadraticCurveTo(0, -r * 0.95, -r * 1.35, 0);
    ctx.quadraticCurveTo(0, r * 0.95, r * 1.75, 0);
    ctx.closePath();

    ctx.fillStyle = d.bright ? "#EAFBFF" : "#32C6FF";
    ctx.fill();
    ctx.strokeStyle = "#122B68";
    ctx.lineWidth = 1.05;
    ctx.stroke();
    ctx.restore();
  }

  if (vfxDroplets.length > 0 || vfxSlashes.length > 0) {
    vfxRaf = window.requestAnimationFrame(stepKnyVfx);
  } else {
    vfxLastTs = 0;
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
  }
}

/**
 * Triggers an authentic Ufotable Kimetsu no Yaiba Water-Surface Slash + Cel Droplet Splash
 * at exact viewport coordinates (x, y). Sleeps at 0% CPU once finished (~460ms).
 */
export function spawnKnyWaterSlash(x: number, y: number, hero = true) {
  if (prefersReducedMotion() || typeof window === "undefined") return;
  if (!ensureVfxCanvas()) return;

  // Cap active particles for guaranteed 120Hz under rapid spamming
  if (vfxSlashes.length > 4) vfxSlashes.shift();
  const baseAngle = -Math.PI * 0.84 + (Math.random() - 0.5) * 0.25;
  vfxSlashes.push({
    cx: x,
    cy: y,
    radius: hero ? 56 : 36,
    startAngle: baseAngle,
    sweep: Math.PI * (hero ? 1.32 : 1.05),
    age: 0,
    duration: hero ? 0.46 : 0.36,
    hero,
  });

  const count = hero ? 14 : 7;
  for (let i = 0; i < count; i++) {
    if (vfxDroplets.length > 44) vfxDroplets.shift();
    const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
    const spd = (hero ? 115 : 80) + Math.random() * (hero ? 165 : 95);
    vfxDroplets.push({
      x: x + Math.cos(ang) * (hero ? 14 : 8),
      y: y + Math.sin(ang) * (hero ? 8 : 5),
      vx: Math.cos(ang) * spd * 1.15,
      vy: Math.sin(ang) * spd * 0.72 - (hero ? 42 : 24),
      r: (hero ? 2.4 : 1.9) + Math.random() * 2.2,
      life: 0,
      maxLife: 0.34 + Math.random() * 0.24,
      bright: i % 3 === 0,
    });
  }

  if (!vfxRaf) {
    vfxLastTs = 0;
    vfxRaf = window.requestAnimationFrame(stepKnyVfx);
  }
}

// ============================================================================
// DELEGATED 120Hz DAMPED-SPRING MAGNETIC INTERACTION ENGINE
// ============================================================================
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

      const isHeroCta = btn.classList.contains("ax-aaa-cta");
      const isHeroSec = btn.classList.contains("ax-aaa-sec");

      if (isHeroCta || isHeroSec) {
        // Authentic Ufotable Water-Surface Slash + Cel Droplet Burst right at pointer coordinates!
        spawnKnyWaterSlash(e.clientX, e.clientY, isHeroCta);
      } else if (!prefersReducedMotion()) {
        const existing = btn.querySelectorAll(":scope > .ax-aaa-pulse");
        if (existing.length >= 2) {
          existing[0].remove();
        }
        const st = states.get(btn);
        const rect = st ? st.rect : btn.getBoundingClientRect();
        const size = Math.max(rect.width, rect.height) * 0.92;
        const ring = document.createElement("span");
        ring.className = btn.classList.contains("ax-btn-primary")
          ? "ax-aaa-pulse ax-aaa-pulse-bright"
          : "ax-aaa-pulse";
        ring.style.width = `${size}px`;
        ring.style.height = `${size}px`;
        ring.style.left = `${e.clientX - rect.left - size / 2}px`;
        ring.style.top = `${e.clientY - rect.top - size / 2}px`;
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
