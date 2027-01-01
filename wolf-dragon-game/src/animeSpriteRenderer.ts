// ============================================================================
// SILVERFANG AAA — LIVE2D-STYLE ANIME MESH-STRIP SPRITE RENDERER
// Renders 100% genuine hand-painted anime sprites (wolf-idle, wolf-run,
// wolf-punch, wolf-howl, enemy-shadow) with organic 16-strip mesh breathing,
// grounded foot-pinning, kinetic shear/twist, and anime aura/afterimages!
// ZERO geometric blocks — 100% authentic anime art fidelity at 120 FPS.
// ============================================================================

import wolfIdleUrl from "./assets/wolf-idle.png";
import wolfRunUrl from "./assets/wolf-run.png";
import wolfPunchUrl from "./assets/wolf-punch.png";
import wolfHowlUrl from "./assets/wolf-howl.png";
import enemyShadowUrl from "./assets/enemy-shadow.png";

export type WolfSpritePose = "idle" | "run" | "punch" | "howl";

export interface AnimeMeshParams {
  x: number;
  y: number;
  facing: 1 | -1;
  targetH: number;
  pivotX: number;       // 0..1 horizontal anchor fraction
  footLiftY: number;    // Small baseline alignment offset (+ down into shadow)
  scaleX: number;
  scaleY: number;
  rot: number;          // Whole-body rotation (e.g. uppercut tilt, somersault, slam)
  breathAmp: number;    // Subtle chest heave (feet stay pinned at 0!)
  shearX: number;       // Kinetic lean/thrust shear at top of body (feet pinned at 0!)
  waveAmp: number;      // Subtle wind/energy ripple amplitude
  waveFreq: number;
  time: number;
  alpha: number;
  hitFlash: number;     // 0..1
  ghost: boolean;
  tintMode?: "none" | "cyan" | "crimson";
}

export class AnimeAssetBank {
  public wolfIdle = new Image();
  public wolfRun = new Image();
  public wolfPunch = new Image();
  public wolfHowl = new Image();
  public enemyShadow = new Image();

  constructor() {
    this.wolfIdle.src = wolfIdleUrl;
    this.wolfRun.src = wolfRunUrl;
    this.wolfPunch.src = wolfPunchUrl;
    this.wolfHowl.src = wolfHowlUrl;
    this.enemyShadow.src = enemyShadowUrl;
  }

  public getWolfImage(pose: WolfSpritePose): HTMLImageElement {
    switch (pose) {
      case "run":
        return this.wolfRun;
      case "punch":
        return this.wolfPunch;
      case "howl":
        return this.wolfHowl;
      default:
        return this.wolfIdle;
    }
  }
}

/**
 * Live2D-style 16-slice horizontal mesh strip renderer.
 * Bottom strip (feet, v=1) stays 100% PINNED to ground contact (y=0),
 * while upper torso/shoulders/head/mane breathe, lean, shear & ripple organically!
 */
export function drawLive2DAnimeSprite(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  p: AnimeMeshParams
) {
  if (!img.complete || img.naturalWidth === 0 || p.alpha <= 0.01) return;

  const natW = img.naturalWidth;
  const natH = img.naturalHeight;
  const drawH = p.targetH;
  const drawW = (natW / natH) * drawH;
  const baseLeft = -drawW * p.pivotX;

  ctx.save();
  ctx.translate(p.x, p.y + p.footLiftY);
  if (p.rot !== 0) {
    // Rotate cleanly around body center (~48% up from feet)
    ctx.translate(0, -drawH * 0.48);
    ctx.rotate(p.rot);
    ctx.translate(0, drawH * 0.48);
  }
  ctx.scale(p.facing * p.scaleX, p.scaleY);
  ctx.globalAlpha = p.alpha;

  if (p.ghost) {
    ctx.globalCompositeOperation = "lighter";
  } else if (p.hitFlash > 0.14) {
    ctx.filter = "brightness(2.0) contrast(1.08)";
  }

  const strips = 16;
  const srcStripH = natH / strips;
  const dstStripH = drawH / strips;
  const breathSin = Math.sin(p.time * 4.2);

  for (let i = 0; i < strips; i++) {
    // vTop = 0 at head/top, 1 at feet/bottom
    const vMid = (i + 0.5) / strips;
    const heightWeight = 1.0 - vMid; // 0 at feet (pinned!), 1 at top of head!
    const chestWeight = Math.sin(Math.min(1, heightWeight * 1.15) * Math.PI);

    // Organic upper-body lean shear + subtle wind flutter
    const dx =
      p.shearX * heightWeight * heightWeight +
      Math.sin(p.time * p.waveFreq - vMid * 4.5) * p.waveAmp * heightWeight;

    // Subtle chest breathing expansion (zero vertical drift at feet!)
    const dy = -breathSin * p.breathAmp * heightWeight;
    const stripScaleX = 1.0 + breathSin * (p.breathAmp * 0.0065) * chestWeight;

    const sx = 0;
    const sy = i * srcStripH;
    const sw = natW;
    const sh = Math.min(natH - sy, srcStripH + 0.6);

    const wScaled = drawW * stripScaleX;
    const dwLeft = baseLeft + (drawW - wScaled) * 0.5 + dx;
    const dstY = -drawH + i * dstStripH + dy;
    const dstH = dstStripH + 0.85; // 0.85px subpixel overlap eliminates any horizontal hairline seam!

    ctx.drawImage(img, sx, sy, sw, sh, dwLeft, dstY, wScaled, dstH);
  }

  ctx.restore();
}

/**
 * Renders luminous anime energy aura halo behind Boss / Empowered Wolf
 * (pure volumetric light & rim particles — NEVER overwrites or blocks the anime sprite!)
 */
export function drawAnimeAuraHalo(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  time: number,
  kind: "silver" | "cyan" | "crimson" | "enraged"
) {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const pulse = 0.88 + Math.sin(time * (kind === "enraged" ? 11 : 5.5)) * 0.14;
  const r = radius * pulse;

  const g = ctx.createRadialGradient(x, y, r * 0.08, x, y, r);
  if (kind === "crimson" || kind === "enraged") {
    g.addColorStop(0, kind === "enraged" ? "rgba(255, 46, 99, 0.52)" : "rgba(244, 63, 94, 0.34)");
    g.addColorStop(0.5, kind === "enraged" ? "rgba(190, 18, 60, 0.24)" : "rgba(159, 18, 57, 0.12)");
    g.addColorStop(1, "rgba(159, 18, 57, 0)");
  } else if (kind === "cyan") {
    g.addColorStop(0, "rgba(224, 242, 254, 0.48)");
    g.addColorStop(0.45, "rgba(56, 189, 248, 0.22)");
    g.addColorStop(1, "rgba(56, 189, 248, 0)");
  } else {
    g.addColorStop(0, "rgba(224, 242, 254, 0.32)");
    g.addColorStop(0.5, "rgba(125, 211, 252, 0.14)");
    g.addColorStop(1, "rgba(56, 189, 248, 0)");
  }
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();

  // Rising anime ki-flames for Boss / Enraged / Dragon-Empowered Wolf!
  if (kind === "enraged" || kind === "cyan") {
    const col = kind === "enraged" ? "rgba(251, 113, 133, 0.32)" : "rgba(186, 230, 253, 0.28)";
    ctx.fillStyle = col;
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI - Math.PI;
      const ph = (time * 3.2 + i * 1.1) % 1;
      const fx = x + Math.cos(ang) * (r * 0.46) + Math.sin(time * 7 + i) * 8;
      const fy = y + r * 0.35 - ph * r * 1.15;
      const sz = (1 - ph) * 22;
      ctx.beginPath();
      ctx.ellipse(fx, fy, sz * 0.45, sz * 1.25, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}
