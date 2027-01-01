// ============================================================================
// AXIOM AAA 2D HIGH-CRAFT VFX RENDERER
//  1) Recursive Midpoint-Displacement Lichtenberg Fractal Lightning
//     (32-segment organic plasma path + hierarchical tapered sub-forks +
//      deep contrast bloom halo + incandescent white core)
//  2) Ufotable Sculpted Calligraphic Tapered Wind-Ribbons (variable-width
//     filled bezier crescents with luminous windward edge — zero thin wires!)
//  3) Pre-Baked Soft Volumetric Watercolor Cloud & Glow Sprite Cache
//  4) High-Contrast Anime Impact Flares, Crescent Wind-Blades & Ice Lances
// ============================================================================

import type { VfxTone } from "./dragonVfxGl";

export interface Pt {
  x: number;
  y: number;
}

export interface FractalBranch {
  pts: Pt[];
  widthMul: number;
}

export interface FractalBolt {
  active: boolean;
  age: number;
  life: number;
  main: Pt[];
  branches: FractalBranch[];
  width: number;
  tone: VfxTone;
  master: boolean;
  seed: number;
}

// ----------------------------------------------------------------------------
// 1) RECURSIVE MIDPOINT-DISPLACEMENT FRACTAL LIGHTNING (LICHTENBERG PATH)
// ----------------------------------------------------------------------------
function subdivideLightning(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  disp: number,
  depth: number,
  out: Pt[]
) {
  if (depth <= 0) {
    out.push({ x: x1, y: y1 });
    return;
  }
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  // Slightly biased Gaussian-like sum of 2 randoms for realistic sharp kinks
  const offset = ((Math.random() + Math.random()) * 0.5 - 0.5) * 2.0 * disp;
  const mx = (x0 + x1) * 0.5 + nx * offset;
  const my = (y0 + y1) * 0.5 + ny * offset;

  subdivideLightning(x0, y0, mx, my, disp * 0.54, depth - 1, out);
  subdivideLightning(mx, my, x1, y1, disp * 0.54, depth - 1, out);
}

export function buildFractalLightning(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  depth: number,
  roughness: number
): Pt[] {
  const len = Math.hypot(x1 - x0, y1 - y0);
  const pts: Pt[] = [{ x: x0, y: y0 }];
  subdivideLightning(x0, y0, x1, y1, len * roughness, depth, pts);
  return pts;
}

export function populateFractalBolt(
  bolt: FractalBolt,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  width: number,
  tone: VfxTone,
  master: boolean
) {
  bolt.active = true;
  bolt.age = 0;
  bolt.life = master ? 0.34 + Math.random() * 0.12 : 0.18 + Math.random() * 0.12;
  bolt.width = width;
  bolt.tone = tone;
  bolt.master = master;
  bolt.seed = Math.random() * 100;
  // Depth 5 = 32 crisp high-frequency micro-segments! Depth 4 = 16 segments.
  bolt.main = buildFractalLightning(x0, y0, x1, y1, master ? 5 : 4, master ? 0.17 : 0.15);
  bolt.branches = [];

  const baseAng = Math.atan2(y1 - y0, x1 - x0);
  const totalLen = Math.hypot(x1 - x0, y1 - y0);
  const primaryCount = master ? 4 + Math.floor(Math.random() * 3) : 1 + Math.floor(Math.random() * 2);

  for (let i = 0; i < primaryCount; i++) {
    const idx = Math.floor(bolt.main.length * (0.14 + (i / primaryCount) * 0.68));
    const origin = bolt.main[Math.min(bolt.main.length - 2, Math.max(2, idx))];
    const side = i % 2 === 0 ? 1 : -1;
    const ang = baseAng + side * (0.32 + Math.random() * 0.56);
    const bLen = totalLen * (master ? 0.22 + Math.random() * 0.26 : 0.2 + Math.random() * 0.2);
    const bx1 = origin.x + Math.cos(ang) * bLen;
    const by1 = origin.y + Math.sin(ang) * bLen;
    const bPts = buildFractalLightning(origin.x, origin.y, bx1, by1, master ? 4 : 3, 0.22);
    bolt.branches.push({ pts: bPts, widthMul: 0.55 });

    // Tertiary razor-thin Lichtenberg sub-fork branching off primary fork!
    if (master && bPts.length > 6 && Math.random() < 0.72) {
      const subOrigin = bPts[Math.floor(bPts.length * (0.35 + Math.random() * 0.3))];
      const subAng = ang + (Math.random() < 0.5 ? 1 : -1) * (0.38 + Math.random() * 0.45);
      const subLen = bLen * (0.45 + Math.random() * 0.3);
      bolt.branches.push({
        pts: buildFractalLightning(
          subOrigin.x,
          subOrigin.y,
          subOrigin.x + Math.cos(subAng) * subLen,
          subOrigin.y + Math.sin(subAng) * subLen,
          3,
          0.24
        ),
        widthMul: 0.28,
      });
    }
  }
}

/**
 * Draws a tapered, multi-layer AAA plasma lightning polyline with deep contrast bloom
 * so it looks blazing and photographic on BOTH Light Mode & Dark Mode!
 */
function strokeTaperedPlasma(
  ctx: CanvasRenderingContext2D,
  pts: Pt[],
  baseWidth: number,
  tone: VfxTone,
  isDark: boolean,
  flash: number,
  master: boolean,
  jitterAmp: number,
  timeSeed: number
) {
  const n = pts.length;
  if (n < 2) return;

  // Build lightly crackling frame-jittered ribbon path
  const jx = (i: number) =>
    i === 0 || i === n - 1 ? 0 : Math.sin(timeSeed * 95 + i * 7.3) * jitterAmp;
  const jy = (i: number) =>
    i === 0 || i === n - 1 ? 0 : Math.cos(timeSeed * 88 + i * 11.1) * jitterAmp;

  const isJade = tone === "jade";
  const deepHalo = isJade
    ? isDark
      ? `rgba(16, 185, 129, ${(0.24 * flash).toFixed(3)})`
      : `rgba(4, 120, 87, ${(0.34 * flash).toFixed(3)})`
    : isDark
      ? `rgba(14, 165, 233, ${(0.24 * flash).toFixed(3)})`
      : `rgba(3, 105, 161, ${(0.34 * flash).toFixed(3)})`;

  const midPlasma = isJade
    ? isDark
      ? `rgba(52, 211, 153, ${(0.88 * flash).toFixed(3)})`
      : `rgba(5, 150, 105, ${(0.86 * flash).toFixed(3)})`
    : isDark
      ? `rgba(56, 189, 248, ${(0.88 * flash).toFixed(3)})`
      : `rgba(2, 132, 199, ${(0.86 * flash).toFixed(3)})`;

  const innerBright = isJade
    ? `rgba(209, 250, 229, ${(0.95 * flash).toFixed(3)})`
    : `rgba(224, 242, 254, ${(0.95 * flash).toFixed(3)})`;

  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  // Split polyline into 3 progressive taper bands (thick root -> medium mid -> razor tip)
  const bands = 3;
  const segPerBand = Math.max(1, Math.ceil((n - 1) / bands));

  for (let b = 0; b < bands; b++) {
    const iStart = b * segPerBand;
    const iEnd = Math.min(n - 1, (b + 1) * segPerBand);
    if (iStart >= iEnd) continue;
    const taper = 1.0 - (b / bands) * 0.56;
    const w = Math.max(0.7, baseWidth * taper);

    ctx.beginPath();
    ctx.moveTo(pts[iStart].x + jx(iStart), pts[iStart].y + jy(iStart));
    for (let i = iStart + 1; i <= iEnd; i++) {
      ctx.lineTo(pts[i].x + jx(i), pts[i].y + jy(i));
    }

    // Pass 1: Wide atmospheric ionization halo (high-contrast rim on Light Mode!)
    if (master) {
      ctx.strokeStyle = deepHalo;
      ctx.lineWidth = w * 6.8;
      ctx.stroke();
    }
    // Pass 2: Saturated elemental electric sheath
    ctx.strokeStyle = midPlasma;
    ctx.lineWidth = w * 2.9;
    ctx.stroke();
    // Pass 3: Luminous cyan/mint inner corona
    ctx.strokeStyle = innerBright;
    ctx.lineWidth = w * 1.55;
    ctx.stroke();
    // Pass 4: Razor incandescent white plasma filament
    ctx.strokeStyle = `rgba(255, 255, 255, ${(0.99 * flash).toFixed(3)})`;
    ctx.lineWidth = Math.max(0.65, w * 0.78);
    ctx.stroke();
  }
}

export function drawFractalBolt(
  ctx: CanvasRenderingContext2D,
  bolt: FractalBolt,
  globalTime: number,
  isDark: boolean
) {
  const t = bolt.age / bolt.life;
  // Ufotable crisp 2-3 frame strobe flicker (blinding initial strike -> quick dip -> crisp after-crackle!)
  const strobe =
    t < 0.22
      ? 1.0
      : t < 0.36
        ? 0.42
        : t < 0.55
          ? 0.92
          : Math.max(0, 1.0 - (t - 0.55) / 0.45);
  if (strobe <= 0.02) return;

  const jitterAmp = bolt.master ? 2.2 : 1.3;
  // Draw secondary/tertiary branches first so main incandescent bolt sits cleanly on top
  for (let i = 0; i < bolt.branches.length; i++) {
    const br = bolt.branches[i];
    strokeTaperedPlasma(
      ctx,
      br.pts,
      bolt.width * br.widthMul,
      bolt.tone,
      isDark,
      strobe * 0.88,
      false,
      jitterAmp * 0.8,
      globalTime + bolt.seed + i
    );
  }
  strokeTaperedPlasma(
    ctx,
    bolt.main,
    bolt.width,
    bolt.tone,
    isDark,
    strobe,
    bolt.master,
    jitterAmp,
    globalTime + bolt.seed
  );
}

// ----------------------------------------------------------------------------
// 2) UFOTABLE SCULPTED CALLIGRAPHIC TAPERED WIND-RIBBONS
// ----------------------------------------------------------------------------
export function drawCalligraphicWindRibbon(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  vx: number,
  vy: number,
  len: number,
  curve: number,
  maxHalfWidth: number,
  tone: VfxTone,
  isDark: boolean,
  alpha: number
) {
  const spd = Math.hypot(vx, vy) || 1;
  const dx = vx / spd;
  const dy = vy / spd;
  const nx = -dy;
  const ny = dx;

  // Head = (x, y), Tail = (x - dx*len, y - dy*len), Mid = bowed along normal by `curve`
  const x0 = x - dx * len;
  const y0 = y - dy * len;
  const mx = (x0 + x) * 0.5 + nx * curve;
  const my = (y0 + y) * 0.5 + ny * curve;

  // Sculpted tapered crescent shape: outer arc bulges wider than inner arc, meeting at needle points!
  const outerCx = mx + nx * maxHalfWidth;
  const outerCy = my + ny * maxHalfWidth;
  const innerCx = mx - nx * (maxHalfWidth * 0.42);
  const innerCy = my - ny * (maxHalfWidth * 0.42);

  const grad = ctx.createLinearGradient(x0, y0, x, y);
  if (tone === "jade") {
    grad.addColorStop(0, "rgba(16, 185, 129, 0)");
    grad.addColorStop(
      0.35,
      isDark ? `rgba(52, 211, 153, ${(alpha * 0.58).toFixed(3)})` : `rgba(5, 150, 105, ${(alpha * 0.52).toFixed(3)})`
    );
    grad.addColorStop(
      0.78,
      isDark ? `rgba(167, 243, 208, ${(alpha * 0.85).toFixed(3)})` : `rgba(16, 185, 129, ${(alpha * 0.72).toFixed(3)})`
    );
    grad.addColorStop(1, `rgba(240, 253, 244, ${(alpha * 0.92).toFixed(3)})`);
  } else {
    grad.addColorStop(0, "rgba(14, 165, 233, 0)");
    grad.addColorStop(
      0.35,
      isDark ? `rgba(56, 189, 248, ${(alpha * 0.58).toFixed(3)})` : `rgba(2, 132, 199, ${(alpha * 0.52).toFixed(3)})`
    );
    grad.addColorStop(
      0.78,
      isDark ? `rgba(186, 230, 253, ${(alpha * 0.85).toFixed(3)})` : `rgba(14, 165, 233, ${(alpha * 0.72).toFixed(3)})`
    );
    grad.addColorStop(1, `rgba(240, 249, 255, ${(alpha * 0.92).toFixed(3)})`);
  }

  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.quadraticCurveTo(outerCx, outerCy, x, y);
  ctx.quadraticCurveTo(innerCx, innerCy, x0, y0);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();

  // Razor-crisp luminous windward calligraphy highlight edge
  ctx.beginPath();
  ctx.moveTo(x0 + dx * (len * 0.18), y0 + dy * (len * 0.18));
  ctx.quadraticCurveTo(outerCx, outerCy, x, y);
  ctx.strokeStyle = `rgba(255, 255, 255, ${(alpha * (isDark ? 0.72 : 0.85)).toFixed(3)})`;
  ctx.lineWidth = Math.max(0.8, maxHalfWidth * 0.2);
  ctx.lineCap = "round";
  ctx.stroke();
}

// ----------------------------------------------------------------------------
// 3) PRE-BAKED PROCEDURAL VOLUMETRIC WATERCOLOR CLOUD & GLOW SPRITE CACHE
// ----------------------------------------------------------------------------
export interface VfxSpriteAtlas {
  cloudAzureLight: HTMLCanvasElement;
  cloudAzureDark: HTMLCanvasElement;
  cloudJadeLight: HTMLCanvasElement;
  cloudJadeDark: HTMLCanvasElement;
}

function bakeCloudPuff(innerRgba: string, midRgba: string, outerRgba: string): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d");
  if (!ctx) return c;

  // Stamp 7 softly offset overlapping volumetric lobes -> organic painted anime cloud puff!
  const lobes = [
    [64, 64, 48, 0.55],
    [46, 56, 36, 0.44],
    [82, 58, 34, 0.42],
    [56, 76, 34, 0.38],
    [74, 72, 30, 0.36],
    [60, 46, 30, 0.38],
    [68, 62, 26, 0.52],
  ];
  for (const [cx, cy, r, a] of lobes) {
    ctx.save();
    ctx.globalAlpha = a;
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, innerRgba);
    g.addColorStop(0.52, midRgba);
    g.addColorStop(1, outerRgba);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  return c;
}

export function createVfxSpriteAtlas(): VfxSpriteAtlas {
  return {
    cloudAzureLight: bakeCloudPuff(
      "rgba(255, 255, 255, 0.85)",
      "rgba(125, 211, 252, 0.42)",
      "rgba(14, 165, 233, 0)"
    ),
    cloudAzureDark: bakeCloudPuff(
      "rgba(224, 242, 254, 0.56)",
      "rgba(56, 189, 248, 0.28)",
      "rgba(14, 165, 233, 0)"
    ),
    cloudJadeLight: bakeCloudPuff(
      "rgba(240, 253, 244, 0.85)",
      "rgba(110, 231, 183, 0.42)",
      "rgba(16, 185, 129, 0)"
    ),
    cloudJadeDark: bakeCloudPuff(
      "rgba(209, 250, 229, 0.56)",
      "rgba(52, 211, 153, 0.28)",
      "rgba(16, 185, 129, 0)"
    ),
  };
}

// ----------------------------------------------------------------------------
// 4) UFOTABLE IMPACT STAR-FLARE & DIRECTIONAL SPEED SPIKES
// ----------------------------------------------------------------------------
export function drawAnimeImpactFlare(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  rot: number,
  tone: VfxTone,
  isDark: boolean,
  alpha: number
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.globalAlpha = alpha;

  // High-contrast outer luminous aura
  const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, size * 1.15);
  if (tone === "jade") {
    halo.addColorStop(0, "rgba(255, 255, 255, 0.95)");
    halo.addColorStop(0.32, isDark ? "rgba(52, 211, 153, 0.72)" : "rgba(5, 150, 105, 0.62)");
    halo.addColorStop(1, "rgba(16, 185, 129, 0)");
  } else if (tone === "azure") {
    halo.addColorStop(0, "rgba(255, 255, 255, 0.95)");
    halo.addColorStop(0.32, isDark ? "rgba(56, 189, 248, 0.72)" : "rgba(2, 132, 199, 0.62)");
    halo.addColorStop(1, "rgba(14, 165, 233, 0)");
  } else {
    halo.addColorStop(0, "rgba(255, 255, 255, 1.0)");
    halo.addColorStop(0.28, isDark ? "rgba(125, 211, 252, 0.78)" : "rgba(2, 132, 199, 0.62)");
    halo.addColorStop(0.6, "rgba(52, 211, 153, 0.35)");
    halo.addColorStop(1, "rgba(14, 165, 233, 0)");
  }
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, size * 1.15, 0, Math.PI * 2);
  ctx.fill();

  // Sharp 4-point primary + diagonal 4-point secondary Ufotable impact spikes
  const drawSpikeStar = (outerR: number, innerR: number, fill: string, rotOff: number) => {
    ctx.save();
    ctx.rotate(rotOff);
    ctx.fillStyle = fill;
    ctx.beginPath();
    for (let k = 0; k < 8; k++) {
      const r = k % 2 === 0 ? outerR : innerR;
      const a = (k * Math.PI) / 4;
      if (k === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  drawSpikeStar(
    size * 0.72,
    size * 0.08,
    tone === "jade" ? (isDark ? "#6EE7B7" : "#059669") : isDark ? "#7DD3FC" : "#0284C7",
    Math.PI / 4
  );
  drawSpikeStar(size * 1.12, size * 0.11, "#FFFFFF", 0);
  ctx.restore();
}

// ----------------------------------------------------------------------------
// 5) UFOTABLE ANIME DIMENSION-SLASH SCAR (PHYSICALLY CARVED ALONG DRAGON PATH)
// ----------------------------------------------------------------------------
export function drawDimensionSlash(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  progress: number, // 0..1 lifespan (after carve completes)
  scale: number,
  tone: VfxTone,
  isDark: boolean,
  liveExtend = 1.0 // 0..1 physical unzip right behind dashing dragon!
) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy);
  if (len < 12) return;
  const ang = Math.atan2(dy, dx);

  const extend = Math.max(0.05, Math.min(1, liveExtend));
  const fade = progress < 0.72 ? 1.0 : Math.max(0, 1.0 - (progress - 0.72) / 0.28);
  const pulse = 1.0 + Math.sin(progress * Math.PI * 5) * 0.1;
  const curLen = len * extend;
  const halfW = 12.5 * scale * pulse * (0.45 + 0.55 * fade);

  ctx.save();
  ctx.translate(x0, y0);
  ctx.rotate(ang);
  ctx.globalAlpha = Math.min(1, fade * 1.15);

  const halo = ctx.createLinearGradient(0, -halfW * 2.1, 0, halfW * 2.1);
  const isJade = tone === "jade";
  if (isJade) {
    halo.addColorStop(0, "rgba(16, 185, 129, 0)");
    halo.addColorStop(0.32, isDark ? "rgba(52, 211, 153, 0.72)" : "rgba(4, 120, 87, 0.68)");
    halo.addColorStop(0.5, "rgba(236, 253, 245, 0.96)");
    halo.addColorStop(0.68, isDark ? "rgba(52, 211, 153, 0.72)" : "rgba(4, 120, 87, 0.68)");
    halo.addColorStop(1, "rgba(16, 185, 129, 0)");
  } else {
    halo.addColorStop(0, "rgba(14, 165, 233, 0)");
    halo.addColorStop(0.32, isDark ? "rgba(56, 189, 248, 0.72)" : "rgba(3, 105, 161, 0.68)");
    halo.addColorStop(0.5, "rgba(240, 249, 255, 0.96)");
    halo.addColorStop(0.68, isDark ? "rgba(56, 189, 248, 0.72)" : "rgba(3, 105, 161, 0.68)");
    halo.addColorStop(1, "rgba(14, 165, 233, 0)");
  }

  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(curLen * 0.5, -halfW * 2.0, curLen, 0);
  ctx.quadraticCurveTo(curLen * 0.5, halfW * 2.0, 0, 0);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#FFFFFF";
  ctx.beginPath();
  ctx.moveTo(curLen * 0.03, 0);
  ctx.quadraticCurveTo(curLen * 0.5, -halfW * 0.38, curLen * 0.97, 0);
  ctx.quadraticCurveTo(curLen * 0.5, halfW * 0.38, curLen * 0.03, 0);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

// ----------------------------------------------------------------------------
// 5.5) ANTICIPATION JAW-CHARGE ORB (INWARD SUCTION ARCS INTO DRAGON MOUTH)
// ----------------------------------------------------------------------------
export function drawJawChargeOrb(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  power: number, // 0..1
  scale: number,
  time: number,
  tone: "azure" | "jade",
  isDark: boolean
) {
  if (power <= 0.02) return;
  const r = (9 + power * 18) * scale;
  const isJade = tone === "jade";

  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = Math.min(1, power * 1.15);

  // Soft outer suction glow
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 2.3);
  g.addColorStop(0, "rgba(255, 255, 255, 0.98)");
  g.addColorStop(0.35, isJade ? "rgba(110, 231, 183, 0.85)" : "rgba(125, 211, 252, 0.85)");
  g.addColorStop(
    0.7,
    isJade
      ? isDark
        ? "rgba(16, 185, 129, 0.32)"
        : "rgba(4, 120, 87, 0.32)"
      : isDark
        ? "rgba(14, 165, 233, 0.32)"
        : "rgba(3, 105, 161, 0.32)"
  );
  g.addColorStop(1, "rgba(14, 165, 233, 0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, r * 2.3, 0, Math.PI * 2);
  ctx.fill();

  // 4 inward-pulling energy arcs converging into the dragon's jaw!
  for (let k = 0; k < 4; k++) {
    const a = time * 4.8 + (k * Math.PI) / 2;
    const outerR = r * (2.6 - ((time * 2.2 + k * 0.25) % 1) * 1.8);
    ctx.beginPath();
    ctx.arc(0, 0, outerR, a, a + 0.85);
    ctx.strokeStyle = isJade
      ? isDark
        ? "rgba(167, 243, 208, 0.82)"
        : "rgba(4, 120, 87, 0.72)"
      : isDark
        ? "rgba(186, 230, 253, 0.82)"
        : "rgba(3, 105, 161, 0.72)";
    ctx.lineWidth = (1.6 + power * 1.2) * scale;
    ctx.lineCap = "round";
    ctx.stroke();
  }

  // Crisp bright white-hot core
  ctx.fillStyle = "#FFFFFF";
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.55, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// ----------------------------------------------------------------------------
// 6) CELESTIAL GLACIAL ICE-COMET & EMERALD STORM-METEOR (THIÊN THẠCH)
// ----------------------------------------------------------------------------
export function drawCelestialMeteor(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  vx: number,
  vy: number,
  radius: number,
  tone: "azure" | "jade",
  isDark: boolean,
  alpha: number
) {
  const spd = Math.hypot(vx, vy) || 1;
  const ang = Math.atan2(vy, vx);
  const tailLen = Math.max(95, Math.min(240, spd * 0.24));
  const isJade = tone === "jade";

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.globalAlpha = alpha;

  // 1) Blazing volumetric comet plasma wake tail trailing behind (-X direction)
  const tailGrad = ctx.createLinearGradient(-tailLen, 0, radius * 0.8, 0);
  if (isJade) {
    tailGrad.addColorStop(0, "rgba(16, 185, 129, 0)");
    tailGrad.addColorStop(0.45, isDark ? "rgba(52, 211, 153, 0.55)" : "rgba(4, 120, 87, 0.52)");
    tailGrad.addColorStop(0.82, "rgba(167, 243, 208, 0.9)");
    tailGrad.addColorStop(1, "rgba(255, 255, 255, 0.98)");
  } else {
    tailGrad.addColorStop(0, "rgba(14, 165, 233, 0)");
    tailGrad.addColorStop(0.45, isDark ? "rgba(56, 189, 248, 0.55)" : "rgba(3, 105, 161, 0.52)");
    tailGrad.addColorStop(0.82, "rgba(186, 230, 253, 0.9)");
    tailGrad.addColorStop(1, "rgba(255, 255, 255, 0.98)");
  }
  ctx.fillStyle = tailGrad;
  ctx.beginPath();
  ctx.moveTo(radius * 0.85, 0);
  ctx.quadraticCurveTo(-tailLen * 0.22, -radius * 1.35, -tailLen, 0);
  ctx.quadraticCurveTo(-tailLen * 0.22, radius * 1.35, radius * 0.85, 0);
  ctx.closePath();
  ctx.fill();

  // 2) Luminous outer atmospheric coma halo
  const coma = ctx.createRadialGradient(0, 0, 0, 0, 0, radius * 2.4);
  coma.addColorStop(0, "rgba(255, 255, 255, 0.98)");
  coma.addColorStop(0.32, isJade ? "rgba(110, 231, 183, 0.86)" : "rgba(125, 211, 252, 0.86)");
  coma.addColorStop(
    0.62,
    isJade
      ? isDark
        ? "rgba(16, 185, 129, 0.36)"
        : "rgba(4, 120, 87, 0.38)"
      : isDark
        ? "rgba(14, 165, 233, 0.36)"
        : "rgba(3, 105, 161, 0.38)"
  );
  coma.addColorStop(1, "rgba(14, 165, 233, 0)");
  ctx.fillStyle = coma;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 2.4, 0, Math.PI * 2);
  ctx.fill();

  // 3) Faceted crystalline meteor core
  ctx.fillStyle = isJade ? "#ECFDF5" : "#F0F9FF";
  ctx.strokeStyle = isJade ? (isDark ? "#34D399" : "#047857") : isDark ? "#38BDF8" : "#0369A1";
  ctx.lineWidth = Math.max(1.2, radius * 0.14);
  ctx.beginPath();
  ctx.moveTo(radius * 1.15, 0);
  ctx.lineTo(radius * 0.2, -radius * 0.72);
  ctx.lineTo(-radius * 0.95, -radius * 0.42);
  ctx.lineTo(-radius * 0.55, 0);
  ctx.lineTo(-radius * 0.95, radius * 0.42);
  ctx.lineTo(radius * 0.2, radius * 0.72);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

// ----------------------------------------------------------------------------
// 7) DIEGETIC VITALITY ARC & 5-SECOND IMPERIAL RESURRECTION SPIRIT CORE
// ----------------------------------------------------------------------------
/**
 * Ultra-sleek diegetic vitality arc floating unobtrusively near a dragon's crown
 * ONLY when wounded or recently struck (zero HUD clutter over study timer!).
 */
export function drawDragonVitalityArc(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  hpFrac: number, // 0..1
  visibility: number, // 0..1 fade
  scale: number,
  tone: "azure" | "jade",
  isDark: boolean
) {
  if (visibility <= 0.02 || hpFrac <= 0) return;
  const clamped = Math.max(0, Math.min(1, hpFrac));
  const w = 52 * scale;
  const h = 4.2 * scale;
  const bx = x - w * 0.5;
  const by = y - 42 * scale;
  const isCritical = clamped <= 0.3;
  const isWounded = clamped <= 0.6;

  ctx.save();
  ctx.globalAlpha = visibility * 0.92;

  // Sleek recessed glass track
  ctx.fillStyle = isDark ? "rgba(10, 22, 38, 0.72)" : "rgba(15, 23, 42, 0.18)";
  ctx.beginPath();
  ctx.roundRect(bx - 1, by - 1, w + 2, h + 2, 3);
  ctx.fill();

  // Dynamic elemental -> coral-wounded -> crimson-critical fill
  const fillCol = isCritical
    ? "#F43F5E"
    : isWounded
      ? "#FB7185"
      : tone === "jade"
        ? "#10B981"
        : "#0EA5E9";
  ctx.fillStyle = fillCol;
  ctx.beginPath();
  ctx.roundRect(bx, by, Math.max(2, w * clamped), h, 2.5);
  ctx.fill();

  // Tiny status tag when Trọng Thương (Critical)
  if (isCritical) {
    ctx.font = `600 ${Math.round(9.5 * scale)}px "Be Vietnam Pro", system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.fillStyle = isDark ? "#FDA4AF" : "#BE123C";
    ctx.fillText("TRỌNG THƯƠNG", x, by - 5 * scale);
  }
  ctx.restore();
}

/**
 * Luminous Elemental Spirit Soul Core + 5-second clockwise Resurrection Rune Ring
 * hovering while a defeated dragon regenerates to burst back into battle!
 */
export function drawRevivalSpiritCore(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  progress: number, // 0..1 over exact 5.0 seconds
  remainingSec: number,
  scale: number,
  time: number,
  tone: "azure" | "jade",
  isDark: boolean
) {
  const isJade = tone === "jade";
  const r = (24 + progress * 14 + Math.sin(time * 7) * 2.5) * scale;
  const ringR = (38 + progress * 8) * scale;

  ctx.save();
  ctx.translate(x, y);

  // Soft rising spirit halo
  const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, ringR * 1.9);
  halo.addColorStop(0, "rgba(255, 255, 255, 0.96)");
  halo.addColorStop(
    0.35,
    isJade
      ? `rgba(52, 211, 153, ${(0.45 + progress * 0.4).toFixed(3)})`
      : `rgba(56, 189, 248, ${(0.45 + progress * 0.4).toFixed(3)})`
  );
  halo.addColorStop(1, "rgba(14, 165, 233, 0)");
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, ringR * 1.9, 0, Math.PI * 2);
  ctx.fill();

  // Faint full rune circle track
  ctx.beginPath();
  ctx.arc(0, 0, ringR, 0, Math.PI * 2);
  ctx.strokeStyle = isDark ? "rgba(255, 255, 255, 0.16)" : "rgba(15, 23, 42, 0.14)";
  ctx.lineWidth = 2.4 * scale;
  ctx.stroke();

  // Glowing clockwise 5-second regeneration arc
  const startA = -Math.PI * 0.5;
  ctx.beginPath();
  ctx.arc(0, 0, ringR, startA, startA + Math.PI * 2 * Math.max(0.02, Math.min(1, progress)));
  ctx.strokeStyle = isJade ? (isDark ? "#6EE7B7" : "#059669") : isDark ? "#7DD3FC" : "#0284C7";
  ctx.lineWidth = 3.2 * scale;
  ctx.lineCap = "round";
  ctx.stroke();

  // Rotating inner spirit diamond
  ctx.save();
  ctx.rotate(time * (1.8 + progress * 4.5));
  ctx.fillStyle = "#FFFFFF";
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.62);
  ctx.lineTo(r * 0.36, 0);
  ctx.lineTo(0, r * 0.62);
  ctx.lineTo(-r * 0.36, 0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Crisp countdown whisper beneath spirit orb ("Hồi sinh 3.2s")
  ctx.font = `600 ${Math.round(10.5 * scale)}px "JetBrains Mono", "Be Vietnam Pro", monospace`;
  ctx.textAlign = "center";
  ctx.fillStyle = isJade
    ? isDark
      ? "#A7F3D0"
      : "#047857"
    : isDark
      ? "#BAE6FD"
      : "#0369A1";
  ctx.fillText(`HỒI SINH ${Math.max(0, remainingSec).toFixed(1)}s`, 0, ringR + 17 * scale);

  ctx.restore();
}
