import React, { useEffect, useRef } from "react";
import knyWaveLightUrl from "@/assets/kny-wave-light.webp";
import knyWaveDarkUrl from "@/assets/kny-wave-dark.webp";

interface FlowingWaterCanvasProps {
  running: boolean;
  theme: "dark" | "light";
  pulseTrigger?: number;
  pausedByScrollRef?: React.RefObject<boolean>;
}

const VERT_SRC = `#version 300 es
precision highp float;
const vec2 POS[3] = vec2[3](
  vec2(-1.0, -1.0),
  vec2( 3.0, -1.0),
  vec2(-1.0,  3.0)
);
out vec2 vUv;
void main() {
  vec2 p = POS[gl_VertexID];
  vUv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}
`;

/**
 * AAA Ufotable Kimetsu no Yaiba (Mizu no Kokyū) Deep-Blue Anime Water Engine
 * - Pure, weighty, richly saturated Prussian/Cobalt/Cyan anime cel-shaded waves (zero bubbles/fog!)
 * - Full native resolution (DPR up to 2.0) + Mip-0 textureLod + crisp 4-tap CAS ink sharpening
 * - 3 weighty parallax depth planes with calm, grounded majestic ocean tempo
 * - Crisp Ufotable stepped cel-highlight along rising wave crests & deepened indigo ink contours
 * - Subtle living uzumaki whirlpool twist, Start/Resume tidal surge & 4-point cursor wake
 * - Early-out tile culling + auto-pause when scrolled offscreen -> blazing 120Hz performance!
 */
const FRAG_SRC = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTexLight;
uniform sampler2D uTexDark;
uniform vec2 uRes;
uniform float uTime;
uniform float uScroll;
uniform float uEnergy;
uniform float uThemeLight;
uniform float uSurgeAge;
uniform float uReady;
uniform vec3 uWakes[4];

vec4 blendOver(vec4 dst, vec4 src) {
  float outA = src.a + dst.a * (1.0 - src.a);
  if (outA < 0.0001) return vec4(0.0);
  vec3 outCol = (src.rgb * src.a + dst.rgb * dst.a * (1.0 - src.a)) / outA;
  return vec4(outCol, outA);
}

vec4 sampleArtRaw(vec2 uv) {
  if (uv.y <= 0.002 || uv.y >= 0.998) return vec4(0.0);
  vec2 c = vec2(clamp(uv.x, 0.001, 0.999), clamp(uv.y, 0.002, 0.998));
  if (uThemeLight >= 0.995) return textureLod(uTexLight, c, 0.0);
  if (uThemeLight <= 0.005) return textureLod(uTexDark, c, 0.0);
  return mix(textureLod(uTexDark, c, 0.0), textureLod(uTexLight, c, 0.0), uThemeLight);
}

// 4-tap Contrast-Adaptive Sharpening keeps every sumi-e ink contour & foam claw razor-sharp!
vec4 sampleArtSharp(vec2 uv, float sharpAmt) {
  vec4 center = sampleArtRaw(uv);
  if (center.a < 0.01 || sharpAmt <= 0.001) return center;
  vec2 px = vec2(1.0 / 1344.0, 1.0 / 514.0);
  vec3 n = (
    sampleArtRaw(uv + vec2(px.x, 0.0)).rgb +
    sampleArtRaw(uv - vec2(px.x, 0.0)).rgb +
    sampleArtRaw(uv + vec2(0.0, px.y)).rgb +
    sampleArtRaw(uv - vec2(0.0, px.y)).rgb
  ) * 0.25;
  vec3 diff = center.rgb - n;
  // Clamp overshoot softly so ink lines sharpen crisply with zero ringing halo
  vec3 sharp = clamp(center.rgb + clamp(diff * sharpAmt, -0.18, 0.18), 0.0, 1.0);
  return vec4(sharp, center.a);
}

// Smooth, weighty Live2D liquid flow + gentle uzumaki whirlpool swirl
vec4 sampleFluidArt(vec2 uv, float t, float energy, float sharpAmt) {
  float amp = mix(0.0015, 0.0023, energy);
  vec2 rip = vec2(
    sin(uv.y * 6.4 - t * 1.45 + uv.x * 4.0) * amp,
    cos(uv.x * 7.2 - t * 1.20 - uv.y * 3.0) * amp * 0.80
  );

  // Living rotational twist centered on the painted uzumaki whirlpool eddy
  vec2 vOff = (uv - vec2(0.27, 0.34)) * vec2(2.2, 1.0);
  float vDist2 = dot(vOff, vOff);
  if (vDist2 < 0.16) {
    float vMask = exp(-vDist2 * 14.0);
    float twistAngle = sin(t * 1.05) * 0.10 * mix(0.75, 1.15, energy) * vMask;
    float ca = cos(twistAngle);
    float sa = sin(twistAngle);
    vec2 twisted = vec2(vOff.x * ca - vOff.y * sa, vOff.x * sa + vOff.y * ca) / vec2(2.2, 1.0);
    rip += (twisted - (uv - vec2(0.27, 0.34)));
  }

  return sampleArtSharp(uv + rip, sharpAmt);
}

struct WaveSample {
  vec4 col;
  float lift;
  float slope;
};

WaveSample sampleLivingWave(
  float xWorld,
  float yLocal,
  float scrollPos,
  float t,
  float energy,
  float layerSeed,
  vec2 screenUv,
  float layerDepth,
  float sharpAmt
) {
  // Grounded, weighty ocean swells (broad majestic rhythm, zero twitchy ripples)
  float swellEnv = 0.78 + 0.22 * sin(xWorld * 1.35 - t * 0.36 + layerSeed * 1.3);
  float swellAmp = mix(0.028, 0.040, energy) * mix(0.72, 1.10, layerDepth) * swellEnv;

  float p1 = xWorld * 4.3 - t * 1.08 + layerSeed;
  float p2 = xWorld * 7.2 - t * 1.48 + layerSeed * 1.85;

  // Passing smooth tidal surge on Start / Resume
  float surgeDy = 0.0;
  float surgeDx = 0.0;
  if (uSurgeAge < 5.0) {
    float frontX = -0.14 + uSurgeAge * 0.48;
    float dx = (screenUv.x - frontX) / 0.16;
    float env = exp(-dx * dx) * exp(-uSurgeAge * 0.62);
    surgeDy = -env * 0.082 * mix(0.55, 1.12, layerDepth);
    surgeDx = -env * 0.028 * smoothstep(0.0, 1.0, yLocal);
  }

  // Subtle 4-point physical cursor water wake
  float wakeDy = 0.0;
  float wakeDx = 0.0;
  for (int i = 0; i < 4; i++) {
    float ws = uWakes[i].z;
    if (ws > 0.004) {
      vec2 wd = (screenUv - uWakes[i].xy) * vec2(2.8, 1.45);
      float dist2 = dot(wd, wd);
      if (dist2 < 0.72) {
        float dist = sqrt(dist2);
        float wEnv = exp(-dist2 * 7.2) * ws * mix(0.4, 1.05, layerDepth);
        float ring = sin(dist * 20.0 - t * 4.4);
        wakeDy += ring * wEnv * 0.015;
        wakeDx += (wd.x / max(dist, 0.08)) * ring * wEnv * 0.007;
      }
    }
  }

  float rawWave = sin(p1) * 0.70 + sin(p2) * 0.30;
  float rawSlope = cos(p1) * 0.70 + cos(p2) * 0.30 * 1.65;

  float dy = -rawWave * swellAmp + surgeDy + wakeDy;
  float crestFlex = smoothstep(0.10, 0.92, yLocal);
  float curlLag = cos(p1 - 0.32) * 0.018 + cos(p2 - 0.22) * 0.008;
  float dx = curlLag * crestFlex * mix(0.84, 1.15, energy) + surgeDx + wakeDx;

  float yDef = yLocal + dy;
  float xDef = xWorld + dx;

  // Narrow-overlap zero-seam scrolling with early-out culling (78% pure single-layer sharp art!)
  float uA = fract(xDef - scrollPos);
  float uB = fract(xDef - scrollPos + 0.5);
  float fadeA = smoothstep(0.0, 0.11, uA) * smoothstep(1.0, 0.89, uA);
  float fadeB = smoothstep(0.0, 0.11, uB) * smoothstep(1.0, 0.89, uB);

  vec4 colA = vec4(0.0);
  if (fadeA > 0.004) {
    float yA = yDef + 0.009 * sin(uA * 6.2831 + layerSeed);
    colA = sampleFluidArt(vec2(uA, yA), t + layerSeed + 1.8, energy, sharpAmt);
    colA.a *= fadeA;
  }

  vec4 outCol = colA;
  if (fadeB > 0.004 && colA.a < 0.992) {
    float yB = yDef - 0.009 * sin(uB * 6.2831 + layerSeed + 1.5);
    vec4 colB = sampleFluidArt(vec2(uB, yB), t + layerSeed, energy, sharpAmt);
    colB.a *= fadeB;
    outCol = blendOver(colB, colA);
  }

  WaveSample res;
  res.col = outCol;
  res.lift = clamp(rawWave - surgeDy * 6.0, -1.0, 1.0);
  res.slope = clamp(rawSlope, -1.5, 1.5);
  return res;
}

// Authentic Ufotable Kimetsu no Yaiba (Mizu no Kokyū / 水の呼吸) Color Grading & Composite Bloom
// Strips out dull greyish-teal cast -> pure radiant anime cyan (#38CEFF), vivid azure (#1D84F2),
// royal cobalt (#1347A8), crisp Port-Gore indigo sumi-e ink (#0F1D4A), and snow-white Hokusai foam!
vec4 gradeKnyAnime(
  vec4 base,
  float lift,
  float slope,
  vec2 uv,
  float t,
  float energy,
  float depthT
) {
  if (base.a < 0.01) return base;
  vec3 col = base.rgb;

  float luma = dot(col, vec3(0.299, 0.587, 0.114));
  float maxC = max(col.r, max(col.g, col.b));
  float minC = min(col.r, min(col.g, col.b));
  float sat = (maxC - minC) / max(maxC, 0.001);

  float isWaterBody = smoothstep(0.06, 0.28, sat) * smoothstep(0.92, 0.44, luma);
  float isInkLine   = smoothstep(0.36, 0.10, luma);
  float isFoamCrest = smoothstep(0.64, 0.90, luma);

  // 1) Remap muted greyish-teal pixels into Ufotable's vibrant 3-tier Water Breathing blue spectrum
  vec3 deepIndigo   = mix(vec3(0.055, 0.095, 0.265), vec3(0.075, 0.145, 0.360), uThemeLight); // Port-Gore indigo
  vec3 royalCobalt  = mix(vec3(0.075, 0.285, 0.690), vec3(0.095, 0.365, 0.800), uThemeLight); // Rich KnY cobalt
  vec3 vividAzure   = mix(vec3(0.110, 0.560, 0.960), vec3(0.125, 0.610, 0.975), uThemeLight); // Havelock electric azure
  vec3 brightCyan   = mix(vec3(0.360, 0.865, 1.000), vec3(0.380, 0.880, 1.000), uThemeLight); // Luminous Water Breathing cyan

  // Smooth 3-tier Ufotable cel color ramp driven by pixel luminance
  vec3 knyRamp = mix(
    deepIndigo,
    mix(royalCobalt, mix(vividAzure, brightCyan, smoothstep(0.56, 0.84, luma)), smoothstep(0.28, 0.60, luma)),
    smoothstep(0.12, 0.38, luma)
  );
  // Blend art strongly into the pure Ufotable palette so ZERO muddy slate-grey remains
  col = mix(col, knyRamp, isWaterBody * mix(0.58, 0.72, uThemeLight));

  // Crisp, clean Port-Gore indigo sumi-e calligraphy contours
  vec3 sumiInk = mix(vec3(0.045, 0.075, 0.210), vec3(0.070, 0.135, 0.335), uThemeLight);
  col = mix(col, sumiInk, isInkLine * mix(0.52, 0.58, uThemeLight));

  // 2) Authentic Ufotable stepped cel-highlight & digital composite bloom on rising wave crests
  float celLift = smoothstep(0.14, 0.54, lift);
  float celTrough = smoothstep(-0.10, -0.54, lift);
  col = mix(col, col + brightCyan * 0.22, celLift * isWaterBody * mix(0.50, 0.82, energy));
  col = mix(col, mix(col, deepIndigo, 0.44), celTrough * isWaterBody * 0.46);

  // 3) Pure snow-white Ukiyo-e foam crests with electric ice-cyan Ufotable rim bloom (NO dingy grey foam!)
  float slopeCatch = smoothstep(0.08, 0.82, slope) * (0.45 + 0.55 * celLift);
  float lightBand = smoothstep(0.45, 0.95, 0.5 + 0.5 * sin(uv.x * 7.4 + uv.y * 2.6 - t * 1.25 - depthT * 1.7));
  vec3 pureFoam = mix(vec3(0.84, 0.97, 1.00), vec3(1.00, 1.00, 1.00), uThemeLight);
  col = mix(col, pureFoam, isFoamCrest * (0.42 + 0.34 * slopeCatch * lightBand));
  // Subtle luminous cyan composite halo kissing the edge between azure water and white foam
  float foamEdge = isFoamCrest * (1.0 - smoothstep(0.82, 0.96, luma));
  col += brightCyan * foamEdge * (0.14 + 0.16 * energy) * (0.5 + 0.5 * lightBand);

  return vec4(clamp(col, 0.0, 1.0), base.a);
}

// Delicate luminous Ufotable Water Breathing mist-droplets drifting smoothly off the wave crests
vec4 sampleWaterBreathingMotes(vec2 uv, float t, float energy, float aspect) {
  vec3 glowCol = vec3(0.0);
  float glowA = 0.0;
  vec2 p = vec2(uv.x * aspect, uv.y);

  // 10 crisp, gently rising luminous water-breathing spirit sparks (zero muddy bokeh!)
  for (int i = 0; i < 10; i++) {
    float fi = float(i);
    float seed = fi * 1.6180339;
    float speed = (0.045 + fract(sin(seed * 41.3) * 193.7) * 0.055) * mix(0.65, 1.25, energy);
    float life = fract(t * speed + fract(sin(seed * 17.1) * 97.3));

    float baseX = fract(sin(seed * 83.2) * 437.5) * aspect;
    // Keep motes framing left & right waves gracefully (less dense over center digits)
    float driftX = baseX + sin(t * 0.9 + fi * 2.1) * 0.045 + life * 0.08;
    float driftY = 0.12 + life * 0.68;

    vec2 d = p - vec2(driftX, driftY);
    float r2 = dot(d, d);
    if (r2 < 0.00055) {
      float radius = mix(0.0038, 0.0072, fract(sin(seed * 29.7) * 61.2));
      float core = smoothstep(radius, radius * 0.22, sqrt(r2));
      float halo = exp(-r2 / (radius * radius * 5.2)) * 0.55;
      float fade = sin(life * 3.1415926) * smoothstep(0.10, 0.22, uv.y);
      float a = (core * 0.85 + halo * 0.45) * fade * mix(0.42, 0.88, energy);
      vec3 c = mix(vec3(0.28, 0.86, 1.0), vec3(1.0, 1.0, 1.0), core * 0.72);
      glowCol += c * a;
      glowA = max(glowA, a);
    }
  }
  return vec4(glowCol / max(glowA, 0.001), clamp(glowA, 0.0, 0.9));
}

void main() {
  if (uReady <= 0.001) {
    fragColor = vec4(0.0);
    return;
  }

  vec2 uv = vUv;
  float screenAspect = uRes.x / max(uRes.y, 1.0);
  float texAspect = 2.615;

  // ---- LAYER 1: Distant Atmospheric KnY Horizon Swell (luminous azure-cyan mist) ----
  float farBandH = 0.60;
  float farY = (uv.y - 0.25) / farBandH;
  float farX = uv.x * (screenAspect / (texAspect * farBandH)) * 0.72 + 0.43;

  vec4 farCol = vec4(0.0);
  if (farY > -0.09 && farY < 1.09) {
    WaveSample farS = sampleLivingWave(farX, farY, uScroll * 0.34, uTime * 0.68, uEnergy, 2.7, uv, 0.15, 0.0);
    farCol = gradeKnyAnime(farS.col, farS.lift, farS.slope, uv, uTime * 0.7, uEnergy, 0.15);
    vec3 mistTint = mix(vec3(0.075, 0.185, 0.440), vec3(0.680, 0.900, 1.000), uThemeLight);
    farCol.rgb = mix(farCol.rgb, mistTint, mix(0.26, 0.32, uThemeLight));
    farCol.a *= mix(0.54, 0.46, uThemeLight) * mix(0.90, 1.08, uEnergy);
  }

  // ---- LAYER 2: Primary Mid Hero Ufotable KnY Wave Scroll (4-tap CAS razor-sharp!) ----
  float midBandH = 0.67;
  float midY = (uv.y - 0.13) / midBandH;
  float midX = uv.x * (screenAspect / (texAspect * midBandH)) * 0.92;

  vec4 midCol = vec4(0.0);
  if (midY > -0.09 && midY < 1.09) {
    WaveSample midS = sampleLivingWave(midX, midY, uScroll * 0.86, uTime * 0.96, uEnergy, 0.0, uv, 0.65, 0.48);
    midCol = gradeKnyAnime(midS.col, midS.lift, midS.slope, uv, uTime, uEnergy, 0.65);
    midCol.a *= mix(0.92, 0.99, uEnergy);
  }

  // ---- LAYER 3: Weighty Deep-Cobalt Foreground Swell (4-tap CAS razor-sharp!) ----
  float nearBandH = 0.47;
  float nearY = (uv.y - 0.05) / nearBandH;
  float nearX = uv.x * (screenAspect / (texAspect * nearBandH)) * 0.66 + 0.71;

  vec4 nearCol = vec4(0.0);
  if (nearY > -0.09 && nearY < 1.09 && uv.y < 0.64) {
    WaveSample nearS = sampleLivingWave(nearX, nearY, uScroll * 1.44, uTime * 1.24, uEnergy, 5.4, uv, 1.0, 0.54);
    nearCol = gradeKnyAnime(nearS.col, nearS.lift, nearS.slope, uv, uTime * 1.2, uEnergy, 1.0);
    vec3 foreCobalt = mix(vec3(0.050, 0.135, 0.365), vec3(0.085, 0.340, 0.780), uThemeLight);
    nearCol.rgb = mix(nearCol.rgb, foreCobalt, 0.18);
    nearCol.a *= mix(0.78, 0.92, uEnergy) * smoothstep(0.62, 0.18, uv.y);
  }

  // Luminous Water-Breathing ambient tide wash tying the waves seamlessly into the canvas
  vec3 canvasRgb = mix(vec3(0.043, 0.075, 0.169), vec3(0.957, 0.980, 1.000), uThemeLight);
  vec3 tideWashRgb = mix(vec3(0.075, 0.195, 0.440), vec3(0.760, 0.925, 1.000), uThemeLight);
  float tideBand = smoothstep(0.0, 0.25, uv.y) * smoothstep(0.80, 0.26, uv.y);
  vec4 ambientTide = vec4(tideWashRgb, tideBand * mix(0.38, 0.34, uThemeLight));

  vec4 combined = blendOver(ambientTide, farCol);
  combined = blendOver(combined, midCol);
  combined = blendOver(combined, nearCol);

  // Overlay crisp luminous Water-Breathing droplets & cyan spirit motes
  vec4 motes = sampleWaterBreathingMotes(uv, uTime, uEnergy, screenAspect);
  combined = blendOver(combined, motes);

  // Crisp anime tonal curve for unmistakable Ufotable pop
  combined.rgb = clamp(mix(combined.rgb, combined.rgb * combined.rgb * (3.0 - 2.0 * combined.rgb), 0.12), 0.0, 1.0);

  // Seamless bottom melt into --bg-canvas & soft top sky melt
  float edgeBottom = smoothstep(0.0, 0.20, uv.y);
  float edgeTop = smoothstep(1.0, 0.92, uv.y);
  float bottomMelt = smoothstep(0.0, 0.24, uv.y);
  combined.rgb = mix(canvasRgb, combined.rgb, 0.36 + 0.64 * bottomMelt);

  // Keep waves seamless behind the center — zero visible white patch or cutout around the digits
  vec2 digitDist = (uv - vec2(0.5, 0.62)) * vec2(1.75, 2.55);
  float centerClarity = mix(
    mix(0.86, 0.84, uThemeLight),
    1.0,
    smoothstep(0.18, 0.72, length(digitDist))
  );

  float masterAlpha = mix(
    mix(0.92, 0.99, uEnergy),
    mix(0.90, 0.98, uEnergy),
    uThemeLight
  );

  float finalAlpha = clamp(
    combined.a * edgeBottom * edgeTop * centerClarity * masterAlpha * uReady,
    0.0,
    0.99
  );
  fragColor = vec4(combined.rgb, finalAlpha);
}
`;

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

function createPlaceholderTexture(gl: WebGL2RenderingContext): WebGLTexture | null {
  const tex = gl.createTexture();
  if (!tex) return null;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA,
    1,
    1,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    new Uint8Array([0, 0, 0, 0])
  );
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return tex;
}

export const FlowingWaterCanvas: React.FC<FlowingWaterCanvasProps> = React.memo(
  ({ running, theme, pulseTrigger = 0, pausedByScrollRef }) => {
    const glCanvasRef = useRef<HTMLCanvasElement | null>(null);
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
      const glCanvas = glCanvasRef.current;
      if (!glCanvas) return;

      const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const gl = glCanvas.getContext("webgl2", {
        alpha: true,
        antialias: false,
        depth: false,
        stencil: false,
        powerPreference: "high-performance",
        premultipliedAlpha: false,
      });
      if (!gl) return;

      const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
      const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
      if (!vs || !fs) {
        if (vs) gl.deleteShader(vs);
        if (fs) gl.deleteShader(fs);
        return;
      }

      const prog = gl.createProgram();
      if (!prog) {
        gl.deleteShader(vs);
        gl.deleteShader(fs);
        return;
      }
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);

      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        gl.deleteProgram(prog);
        return;
      }

      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      gl.useProgram(prog);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

      const texLight = createPlaceholderTexture(gl);
      const texDark = createPlaceholderTexture(gl);
      let lightReady = false;
      let darkReady = false;
      let disposed = false;

      const uploadImage = (
        tex: WebGLTexture | null,
        img: HTMLImageElement,
        isLight: boolean
      ) => {
        if (disposed || !tex) return;
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        if (isLight) lightReady = true;
        else darkReady = true;
      };

      const imgLight = new Image();
      imgLight.decoding = "async";
      imgLight.onload = () => uploadImage(texLight, imgLight, true);
      imgLight.src = knyWaveLightUrl;

      const imgDark = new Image();
      imgDark.decoding = "async";
      imgDark.onload = () => uploadImage(texDark, imgDark, false);
      imgDark.src = knyWaveDarkUrl;

      const locTexLight = gl.getUniformLocation(prog, "uTexLight");
      const locTexDark = gl.getUniformLocation(prog, "uTexDark");
      const locRes = gl.getUniformLocation(prog, "uRes");
      const locTime = gl.getUniformLocation(prog, "uTime");
      const locScroll = gl.getUniformLocation(prog, "uScroll");
      const locEnergy = gl.getUniformLocation(prog, "uEnergy");
      const locThemeLight = gl.getUniformLocation(prog, "uThemeLight");
      const locSurgeAge = gl.getUniformLocation(prog, "uSurgeAge");
      const locReady = gl.getUniformLocation(prog, "uReady");
      const locWakes =
        gl.getUniformLocation(prog, "uWakes[0]") ?? gl.getUniformLocation(prog, "uWakes");

      gl.uniform1i(locTexLight, 0);
      gl.uniform1i(locTexDark, 1);

      let width = 1;
      let height = 1;
      let cachedRect = glCanvas.getBoundingClientRect();
      let rectDirty = false;

      const resize = () => {
        cachedRect = glCanvas.getBoundingClientRect();
        rectDirty = false;
        // Full sharp native Retina/HiDPI up to 2.0 (now effortless at 120Hz with zero Voronoi/2D overhead!)
        const dpr = Math.min(window.devicePixelRatio || 1, 2.0);
        width = Math.max(1, Math.round(cachedRect.width * dpr));
        height = Math.max(1, Math.round(cachedRect.height * dpr));
        if (glCanvas.width !== width || glCanvas.height !== height) {
          glCanvas.width = width;
          glCanvas.height = height;
          gl.viewport(0, 0, width, height);
        }
      };

      resize();
      const ro = new ResizeObserver(resize);
      ro.observe(glCanvas);

      const onScrollOrResize = () => {
        rectDirty = true;
      };
      window.addEventListener("scroll", onScrollOrResize, { passive: true, capture: true });

      const wakes = new Float32Array([
        0.5, 0.5, 0.0,
        0.5, 0.5, 0.0,
        0.5, 0.5, 0.0,
        0.5, 0.5, 0.0,
      ]);
      let wakeHead = 0;
      let lastClientX = -999;
      let lastClientY = -999;
      let wakeAccumDist = 0;

      const onPointerMove = (e: PointerEvent) => {
        if (reducedMotion || pausedByScrollRef?.current) return;
        if (rectDirty) {
          cachedRect = glCanvas.getBoundingClientRect();
          rectDirty = false;
        }
        const r = cachedRect;
        if (
          r.width <= 0 ||
          r.height <= 0 ||
          e.clientX < r.left ||
          e.clientX > r.right ||
          e.clientY < r.top ||
          e.clientY > r.bottom
        ) {
          return;
        }
        const moveDist =
          lastClientX < -500 ? 12 : Math.hypot(e.clientX - lastClientX, e.clientY - lastClientY);
        lastClientX = e.clientX;
        lastClientY = e.clientY;
        wakeAccumDist += moveDist;

        const ux = (e.clientX - r.left) / r.width;
        const uy = 1.0 - (e.clientY - r.top) / r.height;
        if (wakeAccumDist >= 26) {
          wakeAccumDist = 0;
          wakeHead = (wakeHead + 1) % 4;
        }
        const idx = wakeHead * 3;
        wakes[idx] = ux;
        wakes[idx + 1] = uy;
        wakes[idx + 2] = Math.min(1.0, wakes[idx + 2] + Math.min(0.5, moveDist * 0.014));
      };

      window.addEventListener("pointermove", onPointerMove, { passive: true });

      let rafId = 0;
      let lastTs = performance.now();
      let animTime = 6.0;
      let scroll = 0.14;
      let energy = runningRef.current ? 1.0 : 0.0;
      let themeLight = themeRef.current === "light" ? 1.0 : 0.0;
      let readyAlpha = 0.0;

      const renderFrame = (now: number) => {
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
        lastTs = now;

        const isOffscreen = pausedByScrollRef?.current === true;
        const targetEnergy = runningRef.current ? 1.0 : 0.0;
        const targetTheme = themeRef.current === "light" ? 1.0 : 0.0;
        const targetReady = (themeRef.current === "light" ? lightReady : darkReady) ? 1.0 : 0.0;

        energy += (targetEnergy - energy) * (1.0 - Math.exp(-dt * 2.2));
        themeLight += (targetTheme - themeLight) * (1.0 - Math.exp(-dt * 7.0));
        readyAlpha += (targetReady - readyAlpha) * (1.0 - Math.exp(-dt * 6.0));

        const wakeDecay = Math.exp(-dt * 1.5);
        for (let i = 0; i < 4; i++) {
          wakes[i * 3 + 2] *= wakeDecay;
        }

        if (!reducedMotion) {
          // Grounded, majestic, weighty ocean rhythm
          animTime += dt * (0.72 + energy * 0.30);
          scroll += dt * (0.020 + energy * 0.019);
        }
        if (surgeAgeRef.current < 10) {
          surgeAgeRef.current += dt;
        }

        if (document.visibilityState === "visible" && !isOffscreen && readyAlpha > 0.002) {
          gl.clearColor(0, 0, 0, 0);
          gl.clear(gl.COLOR_BUFFER_BIT);
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, texLight);
          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, texDark);

          gl.uniform2f(locRes, width, height);
          gl.uniform1f(locTime, animTime);
          gl.uniform1f(locScroll, scroll);
          gl.uniform1f(locEnergy, energy);
          gl.uniform1f(locThemeLight, themeLight);
          gl.uniform1f(locSurgeAge, surgeAgeRef.current);
          gl.uniform1f(locReady, readyAlpha);
          gl.uniform3fv(locWakes, wakes);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
        }

        if (!reducedMotion || readyAlpha < 0.99) {
          rafId = window.requestAnimationFrame(renderFrame);
        }
      };

      rafId = window.requestAnimationFrame(renderFrame);

      return () => {
        disposed = true;
        window.cancelAnimationFrame(rafId);
        window.removeEventListener("pointermove", onPointerMove);
        window.removeEventListener("scroll", onScrollOrResize, true);
        ro.disconnect();
        if (texLight) gl.deleteTexture(texLight);
        if (texDark) gl.deleteTexture(texDark);
        gl.deleteVertexArray(vao);
        gl.deleteProgram(prog);
      };
    }, [pausedByScrollRef]);

    return (
      <canvas
        ref={glCanvasRef}
        aria-hidden="true"
        className="pointer-events-none select-none absolute inset-0 w-full h-full"
        style={{ zIndex: 0, willChange: "contents", contain: "strict" }}
      />
    );
  }
);
