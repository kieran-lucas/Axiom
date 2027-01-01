import React, { useEffect, useRef } from "react";

interface FlowingWaterCanvasProps {
  running: boolean;
  theme: "dark" | "light";
  pulseTrigger?: number;
}

interface WaveLayerSpec {
  depthT: number;       // 0 = far horizon, 1 = foreground
  baseYRatio: number;   // 0 = top, 1 = bottom
  freq: number;         // spatial cycles across width
  speed: number;        // flow speed multiplier
  ampRatio: number;     // wave amplitude relative to canvas height
  steep: number;        // Gerstner trochoidal asymmetry
  seed: number;
  hasCurls: boolean;
  curlSpacing: number;
}

const WAVE_LAYERS: WaveLayerSpec[] = [
  { depthT: 0.00, baseYRatio: 0.42, freq: 0.0044, speed: 0.34, ampRatio: 0.044, steep: 0.42, seed: 0.6, hasCurls: false, curlSpacing: 460 },
  { depthT: 0.25, baseYRatio: 0.52, freq: 0.0052, speed: 0.52, ampRatio: 0.056, steep: 0.62, seed: 2.3, hasCurls: true,  curlSpacing: 420 },
  { depthT: 0.52, baseYRatio: 0.63, freq: 0.0048, speed: 0.74, ampRatio: 0.068, steep: 0.78, seed: 4.1, hasCurls: true,  curlSpacing: 360 },
  { depthT: 0.78, baseYRatio: 0.75, freq: 0.0042, speed: 0.98, ampRatio: 0.076, steep: 0.92, seed: 6.4, hasCurls: true,  curlSpacing: 320 },
  { depthT: 1.00, baseYRatio: 0.87, freq: 0.0036, speed: 1.24, ampRatio: 0.074, steep: 1.04, seed: 8.9, hasCurls: false, curlSpacing: 340 },
];

interface Palette {
  bodyTop: string;
  bodyMid: string;
  bodyBot: string;
  celBand: string;
  inkLine: string;
  innerFlowLight: string;
  innerFlowDark: string;
  foamFill: string;
  foamEdge: string;
  curlStroke: string;
  curlFoam: string;
  alpha: number;
}

function getLayerPalette(depthT: number, light: boolean, energy: number): Palette {
  const boost = 0.86 + energy * 0.14;
  if (light) {
    // Iconic Ufotable Kimetsu no Yaiba Ukiyo-e Blue Palette (Light Sky Canvas #F2F8FD)
    const alphas = [0.22, 0.34, 0.48, 0.64, 0.74];
    const idx = Math.min(4, Math.round(depthT * 4));
    const topColors = ["#BAE6FD", "#7DD3FC", "#38BDF8", "#0EA5E9", "#0284C7"];
    const midColors = ["#93C5FD", "#38BDF8", "#0EA5E9", "#0284C7", "#0369A1"];
    const botColors = ["#60A5FA", "#0284C7", "#0369A1", "#075985", "#0C4A6E"];
    return {
      bodyTop: topColors[idx],
      bodyMid: midColors[idx],
      bodyBot: botColors[idx],
      celBand: idx <= 1 ? "rgba(224, 242, 254, 0.65)" : "rgba(186, 230, 253, 0.72)",
      inkLine: idx <= 1 ? "rgba(14, 116, 178, 0.24)" : "rgba(12, 74, 110, 0.42)",
      innerFlowLight: "rgba(240, 249, 255, 0.56)",
      innerFlowDark: "rgba(7, 89, 133, 0.26)",
      foamFill: idx <= 1 ? "rgba(248, 252, 255, 0.82)" : "rgba(255, 255, 255, 0.94)",
      foamEdge: "rgba(14, 116, 178, 0.30)",
      curlStroke: "rgba(2, 132, 199, 0.56)",
      curlFoam: "rgba(255, 255, 255, 0.92)",
      alpha: alphas[idx] * boost,
    };
  } else {
    // Moonlit Ufotable KnY Prussian-Cobalt & Electric Glacial Cyan Palette (Dark Canvas #0F1722)
    const alphas = [0.24, 0.38, 0.54, 0.72, 0.84];
    const idx = Math.min(4, Math.round(depthT * 4));
    const topColors = ["#1D4ED8", "#0284C7", "#0EA5E9", "#0284C7", "#0369A1"];
    const midColors = ["#1E3A8A", "#0369A1", "#075985", "#0C4A6E", "#0B3256"];
    const botColors = ["#0F172A", "#0C2545", "#09213C", "#081C33", "#0B1624"];
    return {
      bodyTop: topColors[idx],
      bodyMid: midColors[idx],
      bodyBot: botColors[idx],
      celBand: idx <= 1 ? "rgba(125, 211, 252, 0.36)" : "rgba(125, 211, 252, 0.54)",
      inkLine: idx <= 1 ? "rgba(56, 189, 248, 0.32)" : "rgba(186, 230, 253, 0.45)",
      innerFlowLight: "rgba(186, 230, 253, 0.42)",
      innerFlowDark: "rgba(8, 28, 56, 0.48)",
      foamFill: idx <= 1 ? "rgba(186, 230, 253, 0.58)" : "rgba(224, 242, 254, 0.84)",
      foamEdge: "rgba(56, 189, 248, 0.42)",
      curlStroke: "rgba(56, 189, 248, 0.62)",
      curlFoam: "rgba(224, 242, 254, 0.88)",
      alpha: alphas[idx] * boost,
    };
  }
}

/**
 * Gerstner-inspired asymmetric anime ocean wave height:
 * Smooth sweeping troughs + crisp forward-leaning rolling crests.
 */
function sampleWaveY(
  x: number,
  h: number,
  flowTime: number,
  layer: WaveLayerSpec,
  energy: number,
  surgeAge: number,
  w: number
): number {
  const baseY = layer.baseYRatio * h;
  const amp = layer.ampRatio * h * (0.82 + energy * 0.26);
  const p1 = x * layer.freq - flowTime * layer.speed + layer.seed;
  const p2 = x * layer.freq * 1.72 - flowTime * layer.speed * 1.38 + layer.seed * 2.13;
  const p3 = x * layer.freq * 3.05 - flowTime * layer.speed * 1.95 + layer.seed * 3.71;

  // Trochoidal forward curl bias
  const curl = Math.cos(p1) * layer.steep * 0.30 + Math.cos(p2) * layer.steep * 0.14;
  const raw =
    Math.sin(p1 + curl) * 0.62 +
    Math.sin(p2 + curl * 0.5) * 0.26 +
    Math.sin(p3) * 0.12;

  // Organic rolling swell envelope
  const swell = 0.78 + 0.22 * Math.sin(x * layer.freq * 0.33 - flowTime * layer.speed * 0.34 + layer.seed);

  // Smooth passing tidal surge on Start/Resume
  let surge = 0;
  if (surgeAge < 4.5) {
    const frontX = -0.15 * w + surgeAge * (w * 0.44);
    const dx = (x - frontX) / (w * 0.16);
    const env = Math.exp(-dx * dx) * Math.exp(-surgeAge * 0.65);
    surge = -env * h * 0.055 * (0.5 + 0.5 * layer.depthT);
  }

  return baseY + raw * amp * swell + surge;
}

/**
 * Draws a crisp, hand-inked Ukiyo-e / Kimetsu no Yaiba curling wave spiral (uzumaki curl)
 * riding gracefully on the crest of a blue wave.
 */
function drawUkiyoCurl(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number,
  angle: number,
  pal: Palette,
  alphaScale: number
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.scale(scale, scale);
  ctx.globalAlpha *= alphaScale;

  // Outer sweeping ukiyo-e water hook (cobalt-azure body)
  ctx.beginPath();
  ctx.moveTo(-30, 10);
  ctx.bezierCurveTo(-14, -10, 14, -16, 25, -2);
  ctx.bezierCurveTo(32, 6, 24, 16, 14, 13);
  ctx.bezierCurveTo(7, 11, 8, 3, 14, 2);
  ctx.strokeStyle = pal.curlStroke;
  ctx.lineWidth = 4.6;
  ctx.lineCap = "round";
  ctx.stroke();

  // Inner crisp luminous white-blue foam highlight tracing the spiral curl
  ctx.beginPath();
  ctx.moveTo(-26, 8);
  ctx.bezierCurveTo(-11, -9, 12, -14, 23, -1);
  ctx.bezierCurveTo(28, 5, 22, 13, 14, 11);
  ctx.bezierCurveTo(9, 10, 9.5, 4, 14.5, 3);
  ctx.strokeStyle = pal.curlFoam;
  ctx.lineWidth = 2.1;
  ctx.lineCap = "round";
  ctx.stroke();

  // Iconic Hokusai / KnY twin curling seafoam tendrils breaking off the crest lip
  ctx.beginPath();
  ctx.moveTo(-10, -4);
  ctx.quadraticCurveTo(8, -19, 24, -12);
  ctx.moveTo(4, -10);
  ctx.quadraticCurveTo(18, -19, 31, -8);
  ctx.strokeStyle = pal.curlFoam;
  ctx.lineWidth = 1.4;
  ctx.stroke();

  ctx.restore();
}

/**
 * Draws a long, sweeping, tapered Kimetsu no Yaiba Water-Breathing calligraphic ribbon
 * weaving smoothly through the water currents (pure vector curves, zero dots/blinking).
 */
function drawKnyWaterRibbon(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  flowTime: number,
  ribbonIdx: number,
  light: boolean,
  energy: number
) {
  const yBase = (0.34 + ribbonIdx * 0.17) * h;
  const speed = 0.65 + ribbonIdx * 0.24;
  const freq = 0.0046 - ribbonIdx * 0.00045;
  const amp = (0.045 + ribbonIdx * 0.012) * h * (0.85 + energy * 0.25);
  const seed = ribbonIdx * 2.7 + 1.1;

  // Ribbon spans a smooth gliding window across the viewport and wraps seamlessly
  const span = w * 1.45;
  const headX = (((flowTime * (88 + ribbonIdx * 34) + ribbonIdx * w * 0.42) % (w + span)) - span * 0.45);
  const tailX = headX - w * (0.58 + ribbonIdx * 0.08);
  const steps = 42;

  const pts: Array<{ x: number; y: number; nx: number; ny: number }> = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = tailX + (headX - tailX) * t;
    const p = x * freq - flowTime * speed + seed;
    const y =
      yBase +
      Math.sin(p) * amp +
      Math.sin(p * 1.85 + seed) * amp * 0.32;
    const dy =
      Math.cos(p) * amp * freq +
      Math.cos(p * 1.85 + seed) * amp * 0.32 * freq * 1.85;
    const inv = 1 / Math.hypot(1, dy);
    pts.push({ x, y, nx: -dy * inv, ny: inv });
  }

  // Build tapered calligraphic brush polygon (tapers smoothly to 0 at both ends)
  const maxHalfW = (5.2 + ribbonIdx * 1.8) * (0.88 + energy * 0.2);
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const taper = Math.sin(t * Math.PI);
    const hw = maxHalfW * Math.pow(taper, 0.72);
    const p = pts[i];
    const px = p.x + p.nx * hw;
    const py = p.y + p.ny * hw;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  for (let i = steps; i >= 0; i--) {
    const t = i / steps;
    const taper = Math.sin(t * Math.PI);
    const hw = maxHalfW * Math.pow(taper, 0.72);
    const p = pts[i];
    ctx.lineTo(p.x - p.nx * hw, p.y - p.ny * hw);
  }
  ctx.closePath();

  const grad = ctx.createLinearGradient(tailX, yBase, headX, yBase);
  if (light) {
    grad.addColorStop(0.0, "rgba(56, 189, 248, 0)");
    grad.addColorStop(0.25, "rgba(14, 165, 233, 0.28)");
    grad.addColorStop(0.65, "rgba(56, 189, 248, 0.42)");
    grad.addColorStop(0.88, "rgba(186, 230, 253, 0.55)");
    grad.addColorStop(1.0, "rgba(255, 255, 255, 0)");
  } else {
    grad.addColorStop(0.0, "rgba(14, 165, 233, 0)");
    grad.addColorStop(0.28, "rgba(14, 165, 233, 0.30)");
    grad.addColorStop(0.68, "rgba(56, 189, 248, 0.46)");
    grad.addColorStop(0.90, "rgba(186, 230, 253, 0.62)");
    grad.addColorStop(1.0, "rgba(224, 242, 254, 0)");
  }
  ctx.fillStyle = grad;
  ctx.fill();

  // Delicate luminous white-cyan calligraphic inner ink vein along the ribbon center
  ctx.beginPath();
  for (let i = 2; i <= steps - 2; i++) {
    const p = pts[i];
    if (i === 2) ctx.moveTo(p.x, p.y - p.ny * 1.1);
    else ctx.lineTo(p.x, p.y - p.ny * 1.1);
  }
  const coreGrad = ctx.createLinearGradient(tailX, yBase, headX, yBase);
  coreGrad.addColorStop(0.0, "rgba(255, 255, 255, 0)");
  coreGrad.addColorStop(0.45, light ? "rgba(255, 255, 255, 0.62)" : "rgba(224, 242, 254, 0.52)");
  coreGrad.addColorStop(0.85, light ? "rgba(255, 255, 255, 0.85)" : "rgba(240, 249, 255, 0.72)");
  coreGrad.addColorStop(1.0, "rgba(255, 255, 255, 0)");
  ctx.strokeStyle = coreGrad;
  ctx.lineWidth = 1.45;
  ctx.lineCap = "round";
  ctx.stroke();

  ctx.restore();
}

export const FlowingWaterCanvas: React.FC<FlowingWaterCanvasProps> = React.memo(
  ({ running, theme, pulseTrigger = 0 }) => {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const runningRef = useRef(running);
    const themeRef = useRef(theme);
    const surgeAgeRef = useRef(99);
    const prevPulseRef = useRef(pulseTrigger);

    runningRef.current = running;
    themeRef.current = theme;

    useEffect(() => {
      if (pulseTrigger !== prevPulseRef.current) {
        prevPulseRef.current = pulseTrigger;
        surgeAgeRef.current = 0;
      }
    }, [pulseTrigger]);

    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d", { alpha: true });
      if (!ctx) return;

      const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      let cssW = 1;
      let cssH = 1;
      let dpr = 1;

      const resize = () => {
        const rect = canvas.getBoundingClientRect();
        dpr = Math.min(window.devicePixelRatio || 1, 1.75);
        cssW = Math.max(1, rect.width);
        cssH = Math.max(1, rect.height);
        const pw = Math.max(1, Math.round(cssW * dpr));
        const ph = Math.max(1, Math.round(cssH * dpr));
        if (canvas.width !== pw || canvas.height !== ph) {
          canvas.width = pw;
          canvas.height = ph;
        }
      };

      resize();
      const ro = new ResizeObserver(resize);
      ro.observe(canvas);

      let rafId = 0;
      let lastTs = performance.now();
      let flowTime = 16.0;
      let energy = runningRef.current ? 1.0 : 0.0;

      // Pre-allocated point arrays to avoid per-frame GC churn
      const STEP_PX = 14;
      let xs: number[] = [];
      let ys: number[] = [];

      const renderFrame = (now: number) => {
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
        lastTs = now;

        const targetEnergy = runningRef.current ? 1.0 : 0.0;
        energy += (targetEnergy - energy) * (1.0 - Math.exp(-dt * 2.4));

        const speed = reducedMotion ? 0.0 : 0.48 + energy * 0.62;
        flowTime += dt * speed;
        if (surgeAgeRef.current < 10) {
          surgeAgeRef.current += dt;
        }

        if (document.visibilityState === "visible" && cssW > 4 && cssH > 4) {
          const light = themeRef.current === "light";
          const w = cssW;
          const h = cssH;

          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.clearRect(0, 0, w, h);

          // Soft atmospheric coastal blue horizon mist behind the waves
          const mist = ctx.createLinearGradient(0, h * 0.12, 0, h);
          if (light) {
            mist.addColorStop(0.0, "rgba(186, 230, 253, 0)");
            mist.addColorStop(0.45, "rgba(125, 211, 252, 0.16)");
            mist.addColorStop(1.0, "rgba(56, 189, 248, 0.12)");
          } else {
            mist.addColorStop(0.0, "rgba(14, 165, 233, 0)");
            mist.addColorStop(0.48, "rgba(14, 165, 233, 0.14)");
            mist.addColorStop(1.0, "rgba(3, 105, 161, 0.18)");
          }
          ctx.fillStyle = mist;
          ctx.fillRect(0, 0, w, h);

          // Rear calligraphic Water-Breathing ribbon
          drawKnyWaterRibbon(ctx, w, h, flowTime, 0, light, energy);

          const count = Math.ceil((w + 40) / STEP_PX) + 1;
          if (xs.length !== count) {
            xs = new Array(count);
            ys = new Array(count);
          }

          // Render 5 Depth-Sorted Kimetsu no Yaiba Ukiyo-e Blue Wave Layers
          for (let li = 0; li < WAVE_LAYERS.length; li++) {
            const layer = WAVE_LAYERS[li];
            const pal = getLayerPalette(layer.depthT, light, energy);

            // Sample wave crest curve across screen
            for (let i = 0; i < count; i++) {
              const x = -20 + i * STEP_PX;
              xs[i] = x;
              ys[i] = sampleWaveY(x, h, flowTime, layer, energy, surgeAgeRef.current, w);
            }

            ctx.save();
            ctx.globalAlpha = pal.alpha;

            // 1) Main cel-shaded blue ocean wave volume
            ctx.beginPath();
            ctx.moveTo(xs[0], ys[0]);
            for (let i = 1; i < count - 1; i++) {
              const xc = (xs[i] + xs[i + 1]) * 0.5;
              const yc = (ys[i] + ys[i + 1]) * 0.5;
              ctx.quadraticCurveTo(xs[i], ys[i], xc, yc);
            }
            ctx.lineTo(xs[count - 1], ys[count - 1]);
            ctx.lineTo(w + 24, h + 12);
            ctx.lineTo(-24, h + 12);
            ctx.closePath();

            const bodyGrad = ctx.createLinearGradient(0, layer.baseYRatio * h - h * 0.08, 0, h);
            bodyGrad.addColorStop(0.0, pal.bodyTop);
            bodyGrad.addColorStop(0.36, pal.bodyMid);
            bodyGrad.addColorStop(1.0, pal.bodyBot);
            ctx.fillStyle = bodyGrad;
            ctx.fill();

            // Clip internal anime cel-band & ukiyo-e water striations strictly inside this wave body
            ctx.save();
            ctx.clip();

            // 2) Stepped Ufotable translucent upper cyan-blue cel band beneath the crest
            const celThick = 11 + layer.depthT * 14;
            ctx.beginPath();
            ctx.moveTo(xs[0], ys[0]);
            for (let i = 1; i < count; i++) ctx.lineTo(xs[i], ys[i]);
            for (let i = count - 1; i >= 0; i--) {
              const pinch =
                0.65 +
                0.35 * Math.sin(xs[i] * layer.freq * 1.4 - flowTime * layer.speed * 1.1 + layer.seed);
              ctx.lineTo(xs[i], ys[i] + celThick * pinch);
            }
            ctx.closePath();
            ctx.fillStyle = pal.celBand;
            ctx.fill();

            // 3) Signature Hokusai / KnY parallel curved internal current ink-lines inside the wave
            const striations = layer.depthT >= 0.5 ? 3 : 2;
            for (let s = 0; s < striations; s++) {
              const offsetBase = 14 + s * (16 + layer.depthT * 8);
              ctx.beginPath();
              for (let i = 0; i < count; i++) {
                const ripple =
                  Math.sin(
                    xs[i] * layer.freq * 1.9 -
                      flowTime * layer.speed * 1.28 +
                      s * 1.9 +
                      layer.seed
                  ) *
                  (3.2 + layer.depthT * 2.5);
                const sy = ys[i] + offsetBase + ripple;
                if (i === 0) ctx.moveTo(xs[i], sy);
                else ctx.lineTo(xs[i], sy);
              }
              ctx.strokeStyle = s % 2 === 0 ? pal.innerFlowLight : pal.innerFlowDark;
              ctx.lineWidth = s === 0 ? 1.8 : 1.25;
              ctx.stroke();
            }

            ctx.restore(); // end wave body clip

            // 4) Scalloped Hokusai white-cyan seafoam crest ribbon (thickens organically on peaks!)
            ctx.beginPath();
            ctx.moveTo(xs[0], ys[0]);
            for (let i = 1; i < count; i++) {
              ctx.lineTo(xs[i], ys[i]);
            }
            for (let i = count - 1; i >= 0; i--) {
              // Peak elevation boosts scalloped white foam thickness naturally
              const peakNorm = Math.max(0, Math.min(1, (layer.baseYRatio * h - ys[i]) / (h * 0.065) + 0.45));
              const scallop =
                0.55 +
                0.45 *
                  Math.abs(
                    Math.sin(xs[i] * 0.048 - flowTime * layer.speed * 2.1 + layer.seed * 3.1)
                  );
              const foamH = (1.6 + peakNorm * (4.4 + layer.depthT * 3.8)) * scallop;
              ctx.lineTo(xs[i], ys[i] + foamH);
            }
            ctx.closePath();
            ctx.fillStyle = pal.foamFill;
            ctx.fill();

            // 5) Razor-crisp Ukiyo-e calligraphic crest contour ink line
            ctx.beginPath();
            ctx.moveTo(xs[0], ys[0]);
            for (let i = 1; i < count - 1; i++) {
              const xc = (xs[i] + xs[i + 1]) * 0.5;
              const yc = (ys[i] + ys[i + 1]) * 0.5;
              ctx.quadraticCurveTo(xs[i], ys[i], xc, yc);
            }
            ctx.strokeStyle = pal.inkLine;
            ctx.lineWidth = 1.05 + layer.depthT * 0.65;
            ctx.stroke();

            // 6) Hand-inked Hokusai curling eddies (uzumaki) phase-locked to the exact rolling wave crests!
            if (layer.hasCurls) {
              const wavelength = (Math.PI * 2) / layer.freq;
              // Exact crest phase (sin = -1 is visual peak since y grows downward) moving left -> right
              const crestBaseX = (flowTime * layer.speed - layer.seed - Math.PI * 0.5 + 0.16) / layer.freq;
              const kStart = Math.floor((-80 - crestBaseX) / wavelength);
              const kEnd = Math.ceil((w + 80 - crestBaseX) / wavelength);
              for (let k = kStart; k <= kEnd; k++) {
                const cx = crestBaseX + k * wavelength;
                if (cx < -70 || cx > w + 70) continue;
                const cy = sampleWaveY(cx, h, flowTime, layer, energy, surgeAgeRef.current, w);
                const cyL = sampleWaveY(cx - 12, h, flowTime, layer, energy, surgeAgeRef.current, w);
                const cyR = sampleWaveY(cx + 12, h, flowTime, layer, energy, surgeAgeRef.current, w);
                const slopeAngle = Math.atan2(cyR - cyL, 24);
                // Smoothly modulate curl presence with the rolling swell height
                const crestFactor = Math.max(
                  0,
                  Math.min(1, (layer.baseYRatio * h - cy) / (h * 0.055) + 0.25)
                );
                if (crestFactor > 0.22) {
                  const curlScale = (0.54 + layer.depthT * 0.36) * (0.76 + crestFactor * 0.34);
                  drawUkiyoCurl(
                    ctx,
                    cx,
                    cy - 1,
                    curlScale,
                    slopeAngle * 0.45 - 0.12,
                    pal,
                    Math.min(1, Math.pow((crestFactor - 0.2) * 1.3, 1.15))
                  );
                }
              }
            }

            ctx.restore();

            // Weave a sweeping KnY Water-Breathing ribbon right between mid waves
            if (li === 1) {
              drawKnyWaterRibbon(ctx, w, h, flowTime, 1, light, energy);
            } else if (li === 3) {
              drawKnyWaterRibbon(ctx, w, h, flowTime, 2, light, energy);
            }
          }

          // Seamless edge & bottom fade-out mask using destination-in (zero rectangular border!)
          ctx.save();
          ctx.globalCompositeOperation = "destination-in";

          // Vertical melt: transparent top sky -> full wave richness -> smooth bottom melt above hairline
          const vMask = ctx.createLinearGradient(0, 0, 0, h);
          vMask.addColorStop(0.0, "rgba(0,0,0,0)");
          vMask.addColorStop(0.18, "rgba(0,0,0,0.88)");
          vMask.addColorStop(0.84, "rgba(0,0,0,1)");
          vMask.addColorStop(1.0, "rgba(0,0,0,0)");
          ctx.fillStyle = vMask;
          ctx.fillRect(0, 0, w, h);

          // Gentle horizontal side feathering
          const hMask = ctx.createLinearGradient(0, 0, w, 0);
          hMask.addColorStop(0.0, "rgba(0,0,0,0)");
          hMask.addColorStop(0.05, "rgba(0,0,0,1)");
          hMask.addColorStop(0.95, "rgba(0,0,0,1)");
          hMask.addColorStop(1.0, "rgba(0,0,0,0)");
          ctx.fillStyle = hMask;
          ctx.fillRect(0, 0, w, h);
          ctx.restore();

          // Subtle editorial legibility halo right behind the central clock digits so numerals stay razor-sharp
          ctx.save();
          ctx.globalCompositeOperation = "destination-out";
          const haloX = w * 0.5;
          const haloY = h * 0.43;
          const haloR = Math.min(w * 0.34, 340);
          ctx.translate(haloX, haloY);
          ctx.scale(1.35, 0.72);
          const digitHalo = ctx.createRadialGradient(0, 0, haloR * 0.1, 0, 0, haloR);
          digitHalo.addColorStop(0.0, light ? "rgba(0,0,0,0.34)" : "rgba(0,0,0,0.28)");
          digitHalo.addColorStop(0.65, light ? "rgba(0,0,0,0.14)" : "rgba(0,0,0,0.10)");
          digitHalo.addColorStop(1.0, "rgba(0,0,0,0)");
          ctx.fillStyle = digitHalo;
          ctx.beginPath();
          ctx.arc(0, 0, haloR, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        if (!reducedMotion) {
          rafId = window.requestAnimationFrame(renderFrame);
        }
      };

      rafId = window.requestAnimationFrame(renderFrame);

      return () => {
        window.cancelAnimationFrame(rafId);
        ro.disconnect();
      };
    }, []);

    return (
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none select-none absolute inset-0 w-full h-full"
        style={{ zIndex: 0 }}
      />
    );
  }
);
