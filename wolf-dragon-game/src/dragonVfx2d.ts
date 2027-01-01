// ============================================================================
// SILVERFANG AAA 2D HIGH-CRAFT VFX ENGINE (INHERITED FROM AXIOM DRAGON ENGINE)
//  1) Recursive Midpoint-Displacement Lichtenberg Fractal Lightning (32-seg)
//  2) Ufotable Sculpted Calligraphic Tapered Wind-Ribbons
//  3) Jaw-Charge Suction Orb (3-Beat Anticipation before Dragon Breath!)
//  4) Ufotable Dimension-Slash Scars & 8-Point Anime Impact Flares
//  5) Celestial Silver Ice-Comet Meteors & Flowing 12-Node Dragon Whiskers
// ============================================================================

export type VfxTone = "silver" | "cyan" | "crimson";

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
  bolt.life = master ? 0.36 + Math.random() * 0.12 : 0.2 + Math.random() * 0.12;
  bolt.width = width;
  bolt.tone = tone;
  bolt.master = master;
  bolt.seed = Math.random() * 100;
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
    const bPts = buildFractalLightning(
      origin.x,
      origin.y,
      origin.x + Math.cos(ang) * bLen,
      origin.y + Math.sin(ang) * bLen,
      master ? 4 : 3,
      0.22
    );
    bolt.branches.push({ pts: bPts, widthMul: 0.55 });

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

function strokeTaperedPlasma(
  ctx: CanvasRenderingContext2D,
  pts: Pt[],
  baseWidth: number,
  tone: VfxTone,
  flash: number,
  master: boolean,
  jitterAmp: number,
  timeSeed: number
) {
  const n = pts.length;
  if (n < 2) return;
  const jx = (i: number) =>
    i === 0 || i === n - 1 ? 0 : Math.sin(timeSeed * 95 + i * 7.3) * jitterAmp;
  const jy = (i: number) =>
    i === 0 || i === n - 1 ? 0 : Math.cos(timeSeed * 88 + i * 11.1) * jitterAmp;

  const isCrimson = tone === "crimson";
  const deepHalo = isCrimson
    ? `rgba(244, 63, 94, ${(0.28 * flash).toFixed(3)})`
    : `rgba(56, 189, 248, ${(0.26 * flash).toFixed(3)})`;
  const midPlasma = isCrimson
    ? `rgba(251, 113, 133, ${(0.9 * flash).toFixed(3)})`
    : `rgba(125, 211, 252, ${(0.9 * flash).toFixed(3)})`;
  const innerBright = isCrimson
    ? `rgba(255, 228, 230, ${(0.96 * flash).toFixed(3)})`
    : `rgba(224, 242, 254, ${(0.96 * flash).toFixed(3)})`;

  ctx.lineCap = "round";
  ctx.lineJoin = "round";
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

    if (master) {
      ctx.strokeStyle = deepHalo;
      ctx.lineWidth = w * 6.8;
      ctx.stroke();
    }
    ctx.strokeStyle = midPlasma;
    ctx.lineWidth = w * 2.9;
    ctx.stroke();
    ctx.strokeStyle = innerBright;
    ctx.lineWidth = w * 1.55;
    ctx.stroke();
    ctx.strokeStyle = `rgba(255, 255, 255, ${(0.99 * flash).toFixed(3)})`;
    ctx.lineWidth = Math.max(0.65, w * 0.78);
    ctx.stroke();
  }
}

export function drawFractalBolt(ctx: CanvasRenderingContext2D, bolt: FractalBolt, globalTime: number) {
  const t = bolt.age / bolt.life;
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
  for (let i = 0; i < bolt.branches.length; i++) {
    const br = bolt.branches[i];
    strokeTaperedPlasma(ctx, br.pts, bolt.width * br.widthMul, bolt.tone, strobe * 0.88, false, jitterAmp * 0.8, globalTime + bolt.seed + i);
  }
  strokeTaperedPlasma(ctx, bolt.main, bolt.width, bolt.tone, strobe, bolt.master, jitterAmp, globalTime + bolt.seed);
}

/** Ufotable Sculpted Calligraphic Tapered Wind-Ribbon (zero thin wireframe!) */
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
  alpha: number
) {
  const spd = Math.hypot(vx, vy) || 1;
  const dx = vx / spd;
  const dy = vy / spd;
  const nx = -dy;
  const ny = dx;

  const x0 = x - dx * len;
  const y0 = y - dy * len;
  const mx = (x0 + x) * 0.5 + nx * curve;
  const my = (y0 + y) * 0.5 + ny * curve;

  const outerCx = mx + nx * maxHalfWidth;
  const outerCy = my + ny * maxHalfWidth;
  const innerCx = mx - nx * (maxHalfWidth * 0.42);
  const innerCy = my - ny * (maxHalfWidth * 0.42);

  const grad = ctx.createLinearGradient(x0, y0, x, y);
  if (tone === "crimson") {
    grad.addColorStop(0, "rgba(244, 63, 94, 0)");
    grad.addColorStop(0.4, `rgba(244, 63, 94, ${(alpha * 0.58).toFixed(3)})`);
    grad.addColorStop(0.8, `rgba(253, 164, 175, ${(alpha * 0.88).toFixed(3)})`);
    grad.addColorStop(1, `rgba(255, 241, 242, ${(alpha * 0.94).toFixed(3)})`);
  } else {
    grad.addColorStop(0, "rgba(56, 189, 248, 0)");
    grad.addColorStop(0.38, `rgba(125, 211, 252, ${(alpha * 0.6).toFixed(3)})`);
    grad.addColorStop(0.8, `rgba(224, 242, 254, ${(alpha * 0.88).toFixed(3)})`);
    grad.addColorStop(1, `rgba(255, 255, 255, ${(alpha * 0.95).toFixed(3)})`);
  }

  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.quadraticCurveTo(outerCx, outerCy, x, y);
  ctx.quadraticCurveTo(innerCx, innerCy, x0, y0);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(x0 + dx * (len * 0.18), y0 + dy * (len * 0.18));
  ctx.quadraticCurveTo(outerCx, outerCy, x, y);
  ctx.strokeStyle = `rgba(255, 255, 255, ${(alpha * 0.78).toFixed(3)})`;
  ctx.lineWidth = Math.max(0.8, maxHalfWidth * 0.22);
  ctx.lineCap = "round";
  ctx.stroke();
  ctx.restore();
}

/** 8-Point Ufotable Impact Star-Flare */
export function drawAnimeImpactFlare(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  rot: number,
  tone: VfxTone,
  alpha: number
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = alpha;

  const isCrimson = tone === "crimson";
  const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, size * 1.15);
  halo.addColorStop(0, "rgba(255, 255, 255, 0.98)");
  halo.addColorStop(0.32, isCrimson ? "rgba(251, 113, 133, 0.75)" : "rgba(125, 211, 252, 0.75)");
  halo.addColorStop(1, isCrimson ? "rgba(244, 63, 94, 0)" : "rgba(56, 189, 248, 0)");
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, size * 1.15, 0, Math.PI * 2);
  ctx.fill();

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

  drawSpikeStar(size * 0.72, size * 0.08, isCrimson ? "#FDA4AF" : "#7DD3FC", Math.PI / 4);
  drawSpikeStar(size * 1.15, size * 0.11, "#FFFFFF", 0);
  ctx.restore();
}

/** Ufotable Dimension-Slash Scar carved physically behind Dragon's supersonic dash! */
export function drawDimensionSlash(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  progress: number,
  scale: number,
  tone: VfxTone
) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy);
  if (len < 12) return;
  const ang = Math.atan2(dy, dx);
  const fade = progress < 0.72 ? 1.0 : Math.max(0, 1.0 - (progress - 0.72) / 0.28);
  const pulse = 1.0 + Math.sin(progress * Math.PI * 5) * 0.1;
  const halfW = 14 * scale * pulse * (0.45 + 0.55 * fade);

  ctx.save();
  ctx.translate(x0, y0);
  ctx.rotate(ang);
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = Math.min(1, fade * 1.15);

  const halo = ctx.createLinearGradient(0, -halfW * 2.1, 0, halfW * 2.1);
  if (tone === "crimson") {
    halo.addColorStop(0, "rgba(244, 63, 94, 0)");
    halo.addColorStop(0.32, "rgba(244, 63, 94, 0.78)");
    halo.addColorStop(0.5, "rgba(255, 228, 230, 0.98)");
    halo.addColorStop(0.68, "rgba(244, 63, 94, 0.78)");
    halo.addColorStop(1, "rgba(244, 63, 94, 0)");
  } else {
    halo.addColorStop(0, "rgba(56, 189, 248, 0)");
    halo.addColorStop(0.32, "rgba(125, 211, 252, 0.78)");
    halo.addColorStop(0.5, "rgba(240, 249, 255, 0.98)");
    halo.addColorStop(0.68, "rgba(125, 211, 252, 0.78)");
    halo.addColorStop(1, "rgba(56, 189, 248, 0)");
  }
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(len * 0.5, -halfW * 2.0, len, 0);
  ctx.quadraticCurveTo(len * 0.5, halfW * 2.0, 0, 0);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#FFFFFF";
  ctx.beginPath();
  ctx.moveTo(len * 0.03, 0);
  ctx.quadraticCurveTo(len * 0.5, -halfW * 0.38, len * 0.97, 0);
  ctx.quadraticCurveTo(len * 0.5, halfW * 0.38, len * 0.03, 0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** Beat-1 Anticipation Jaw-Charge Suction Orb inside Dragon's mouth! */
export function drawJawChargeOrb(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  power: number,
  scale: number,
  time: number
) {
  if (power <= 0.02) return;
  const r = (10 + power * 20) * scale;
  ctx.save();
  ctx.translate(x, y);
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = Math.min(1, power * 1.15);

  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 2.4);
  g.addColorStop(0, "rgba(255, 255, 255, 0.98)");
  g.addColorStop(0.35, "rgba(186, 230, 253, 0.88)");
  g.addColorStop(0.7, "rgba(56, 189, 248, 0.35)");
  g.addColorStop(1, "rgba(14, 165, 233, 0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, r * 2.4, 0, Math.PI * 2);
  ctx.fill();

  for (let k = 0; k < 4; k++) {
    const a = time * 5.2 + (k * Math.PI) / 2;
    const outerR = r * (2.6 - ((time * 2.4 + k * 0.25) % 1) * 1.8);
    ctx.beginPath();
    ctx.arc(0, 0, outerR, a, a + 0.85);
    ctx.strokeStyle = "rgba(224, 242, 254, 0.88)";
    ctx.lineWidth = (1.8 + power * 1.3) * scale;
    ctx.lineCap = "round";
    ctx.stroke();
  }

  ctx.fillStyle = "#FFFFFF";
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.55, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Celestial Silver Glacial Comet Meteor */
export function drawCelestialMeteor(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  vx: number,
  vy: number,
  radius: number,
  alpha: number
) {
  const spd = Math.hypot(vx, vy) || 1;
  const ang = Math.atan2(vy, vx);
  const tailLen = Math.max(95, Math.min(230, spd * 0.22));

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = alpha;

  const tailGrad = ctx.createLinearGradient(-tailLen, 0, radius * 0.8, 0);
  tailGrad.addColorStop(0, "rgba(56, 189, 248, 0)");
  tailGrad.addColorStop(0.45, "rgba(125, 211, 252, 0.6)");
  tailGrad.addColorStop(0.82, "rgba(224, 242, 254, 0.92)");
  tailGrad.addColorStop(1, "rgba(255, 255, 255, 0.98)");
  ctx.fillStyle = tailGrad;
  ctx.beginPath();
  ctx.moveTo(radius * 0.85, 0);
  ctx.quadraticCurveTo(-tailLen * 0.22, -radius * 1.35, -tailLen, 0);
  ctx.quadraticCurveTo(-tailLen * 0.22, radius * 1.35, radius * 0.85, 0);
  ctx.closePath();
  ctx.fill();

  const coma = ctx.createRadialGradient(0, 0, 0, 0, 0, radius * 2.4);
  coma.addColorStop(0, "rgba(255, 255, 255, 0.98)");
  coma.addColorStop(0.32, "rgba(186, 230, 253, 0.88)");
  coma.addColorStop(0.62, "rgba(56, 189, 248, 0.36)");
  coma.addColorStop(1, "rgba(14, 165, 233, 0)");
  ctx.fillStyle = coma;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 2.4, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#F0F9FF";
  ctx.strokeStyle = "#7DD3FC";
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

/** Smooth 12-Node Flowing Imperial Silver Dragon Whiskers (inherited from Axiom!) */
export function drawDragonWhiskers(ctx: CanvasRenderingContext2D, chainA: Pt[], chainB: Pt[], alpha: number) {
  const drawOne = (pts: Pt[], width: number) => {
    if (pts.length < 3) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i].x + pts[i + 1].x) * 0.5;
      const my = (pts[i].y + pts[i + 1].y) * 0.5;
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last.x, last.y);
    ctx.strokeStyle = "rgba(125, 211, 252, 0.48)";
    ctx.lineWidth = width * 2.4;
    ctx.stroke();
    ctx.strokeStyle = "rgba(241, 247, 255, 0.92)";
    ctx.lineWidth = width;
    ctx.stroke();
    ctx.restore();
  };
  drawOne(chainA, 1.9);
  drawOne(chainB, 1.5);
}
