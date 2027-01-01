import React, { useEffect, useRef } from "react";
import knyWaveLightUrl from "@/assets/kny-wave-light.webp";
import knyWaveDarkUrl from "@/assets/kny-wave-dark.webp";

interface FlowingWaterCanvasProps {
  running: boolean;
  theme: "dark" | "light";
  pulseTrigger?: number;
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
 * AAA Living Ufotable Kimetsu no Yaiba (Mizu no Kokyū) WebGL2 Water Engine
 * - 3 visually distinct parallax depth planes (varied scales/crops so crests never look repeated!)
 * - 2D Curl-Noise liquid advection + living Uzumaki whirlpool swirl deformation + elastic crest whip
 * - Real-time 3D slope & elevation relighting (subsurface turquoise crest glow + deep Prussian troughs)
 * - Dual-scale refracted optical Voronoi caustics inside painted water volume
 * - Drifting volumetric sunlight / moonlight beams (god rays) casting moving sunlit patches on the waves
 * - Multi-point physical cursor wake trail + Start/Resume tidal surge
 * - Anisotropic wind-swept sea-mist plumes streaming off breaking crests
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
uniform vec3 uWakes[4]; // xy = UV position, z = decaying strength

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.55;
  for (int i = 0; i < 3; i++) {
    v += a * vnoise(p);
    p = p * 2.07 + vec2(13.4, 7.9);
    a *= 0.48;
  }
  return v;
}

// Divergence-free 2D curl noise for natural swirling liquid flow inside the waves
vec2 curlField(vec2 p, float t) {
  float e = 0.08;
  vec2 q = p - vec2(t * 0.32, 0.0);
  float n1 = vnoise(q + vec2(0.0, e));
  float n2 = vnoise(q - vec2(0.0, e));
  float n3 = vnoise(q + vec2(e, 0.0));
  float n4 = vnoise(q - vec2(e, 0.0));
  return vec2((n1 - n2), -(n3 - n4)) / (2.0 * e);
}

// Crisp optical Voronoi caustic network refracted beneath the wave surface
float opticalCaustic(vec2 p, float t) {
  vec2 n = floor(p);
  vec2 f = fract(p);
  float d1 = 8.0;
  float d2 = 8.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = hash22(n + g);
      o = 0.5 + 0.43 * sin(t * 1.05 + 6.2831 * o);
      vec2 r = g + o - f;
      float d = dot(r, r);
      if (d < d1) {
        d2 = d1;
        d1 = d;
      } else if (d < d2) {
        d2 = d;
      }
    }
  }
  return smoothstep(0.24, 0.0, sqrt(d2) - sqrt(d1));
}

vec4 blendOver(vec4 dst, vec4 src) {
  float outA = src.a + dst.a * (1.0 - src.a);
  if (outA < 0.0001) return vec4(0.0);
  vec3 outCol = (src.rgb * src.a + dst.rgb * dst.a * (1.0 - src.a)) / outA;
  return vec4(outCol, outA);
}

vec4 sampleArt(vec2 uv) {
  if (uv.y <= 0.002 || uv.y >= 0.998) return vec4(0.0);
  vec2 c = vec2(clamp(uv.x, 0.001, 0.999), clamp(uv.y, 0.002, 0.998));
  if (uThemeLight >= 0.995) return texture(uTexLight, c);
  if (uThemeLight <= 0.005) return texture(uTexDark, c);
  return mix(texture(uTexDark, c), texture(uTexLight, c), uThemeLight);
}

// Single-sample razor-sharp Live2D curl-noise + whirlpool swirl deformation (zero ink ghosting!)
vec4 sampleFluidArt(vec2 uv, float t, float energy) {
  float amp = mix(0.0044, 0.0076, energy);

  // 1) Divergence-free curl-noise swirl makes internal brush lines undulate like real liquid
  vec2 curl = curlField(uv * vec2(7.5, 4.2), t * 0.85) * (amp * 0.95);

  // 2) Rhythmic directional internal water ripples
  vec2 rip = vec2(
    sin(uv.y * 15.0 - t * 2.35 + uv.x * 8.0) * amp * 0.65,
    cos(uv.x * 18.0 - t * 2.00 - uv.y * 5.5) * amp * 0.60
  );

  // 3) Subtle living rotational twist centered on the painted uzumaki whirlpool eddy (uv ~ 0.27, 0.34)
  vec2 vOff = (uv - vec2(0.27, 0.34)) * vec2(2.2, 1.0);
  float vDist = length(vOff);
  float vMask = exp(-vDist * vDist * 14.0);
  float twistAngle = sin(t * 1.45) * 0.14 * mix(0.7, 1.25, energy) * vMask;
  float ca = cos(twistAngle);
  float sa = sin(twistAngle);
  vec2 twisted = vec2(vOff.x * ca - vOff.y * sa, vOff.x * sa + vOff.y * ca) / vec2(2.2, 1.0);
  vec2 vortexDelta = (twisted - (uv - vec2(0.27, 0.34)));

  return sampleArt(uv + curl + rip + vortexDelta);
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
  float layerDepth
) {
  // Multi-harmonic Gerstner wave heaving with organic rolling beat groups
  float swellEnv = 0.72 + 0.28 * sin(xWorld * 1.55 - t * 0.48 + layerSeed * 1.3);
  float swellAmp = mix(0.036, 0.058, energy) * mix(0.72, 1.18, layerDepth) * swellEnv;

  float p1 = xWorld * 5.0 - t * 1.48 + layerSeed;
  float p2 = xWorld * 8.8 - t * 2.15 + layerSeed * 1.85;
  float p3 = xWorld * 14.8 - t * 3.05 + layerSeed * 3.1;

  // Passing tidal surge when starting / resuming study timer
  float surgeDy = 0.0;
  float surgeDx = 0.0;
  if (uSurgeAge < 5.0) {
    float frontX = -0.14 + uSurgeAge * 0.54;
    float dx = (screenUv.x - frontX) / 0.15;
    float env = exp(-dx * dx) * exp(-uSurgeAge * 0.64);
    surgeDy = -env * 0.105 * mix(0.55, 1.2, layerDepth);
    surgeDx = -env * 0.042 * smoothstep(0.0, 1.0, yLocal);
  }

  // 4-point physical decaying cursor water wake trail
  float wakeDy = 0.0;
  float wakeDx = 0.0;
  for (int i = 0; i < 4; i++) {
    float ws = uWakes[i].z;
    if (ws > 0.004) {
      vec2 wd = (screenUv - uWakes[i].xy) * vec2(2.8, 1.45);
      float dist = length(wd);
      float wEnv = exp(-dist * dist * 7.2) * ws * mix(0.4, 1.15, layerDepth);
      float ring = sin(dist * 26.0 - t * 6.0);
      wakeDy += ring * wEnv * 0.022;
      wakeDx += (wd.x / max(dist, 0.08)) * ring * wEnv * 0.011;
    }
  }

  float rawWave = sin(p1) * 0.60 + sin(p2) * 0.28 + sin(p3) * 0.12;
  float rawSlope = cos(p1) * 0.60 + cos(p2) * 0.28 * 1.7 + cos(p3) * 0.12 * 2.4;

  float dy = -rawWave * swellAmp + surgeDy + wakeDy;

  // Elastic secondary follow-through crest-whip: tips of breaking Hokusai claws surge forward smoothly!
  float crestFlex = smoothstep(0.05, 0.94, yLocal);
  float curlLag = cos(p1 - 0.38) * 0.028 + cos(p2 - 0.26) * 0.013;
  float dx = curlLag * crestFlex * mix(0.82, 1.38, energy) + surgeDx + wakeDx;

  float yDef = yLocal + dy;
  float xDef = xWorld + dx;

  // Zero-seam infinite staggered alpha-over scrolling
  float uA = fract(xDef - scrollPos);
  float uB = fract(xDef - scrollPos + 0.5);

  float fadeA = smoothstep(0.0, 0.21, uA) * smoothstep(1.0, 0.79, uA);
  float fadeB = smoothstep(0.0, 0.21, uB) * smoothstep(1.0, 0.79, uB);

  float yA = yDef + 0.015 * sin(uA * 6.2831 + layerSeed);
  float yB = yDef - 0.015 * sin(uB * 6.2831 + layerSeed + 1.5);

  vec4 colB = sampleFluidArt(vec2(uB, yB), t + layerSeed, energy);
  colB.a *= fadeB;

  vec4 colA = sampleFluidArt(vec2(uA, yA), t + layerSeed + 1.8, energy);
  colA.a *= fadeA;

  WaveSample res;
  res.col = blendOver(colB, colA);
  res.lift = clamp(rawWave - surgeDy * 6.5, -1.0, 1.0);
  res.slope = clamp(rawSlope, -1.5, 1.5);
  return res;
}

// Dynamic 3D relighting + dual-scale refracted caustics + moving sunbeam illumination!
vec4 relightWaterLayer(
  vec4 base,
  float lift,
  float slope,
  vec2 uv,
  float t,
  float energy,
  float depthT,
  float sunShaft
) {
  if (base.a < 0.01) return base;
  vec3 col = base.rgb;

  float luma = dot(col, vec3(0.299, 0.587, 0.114));
  float maxC = max(col.r, max(col.g, col.b));
  float minC = min(col.r, min(col.g, col.b));
  float sat = (maxC - minC) / max(maxC, 0.001);

  float isWaterBody = smoothstep(0.11, 0.40, sat) * smoothstep(0.95, 0.54, luma);
  float isFoamCrest = smoothstep(0.54, 0.88, luma);

  // 1) Dynamic 3D wave elevation relighting + sunbeam turquoise transmission
  float crestLight = smoothstep(-0.12, 1.0, lift);
  float troughShade = smoothstep(0.12, -1.0, lift);
  vec3 sssTint = mix(vec3(0.14, 0.74, 1.00), vec3(0.20, 0.84, 1.00), uThemeLight);
  vec3 troughTint = mix(vec3(0.025, 0.08, 0.21), vec3(0.06, 0.26, 0.54), uThemeLight);

  float sssPower = (crestLight * mix(0.52, 0.85, energy) + sunShaft * 0.42);
  col = mix(col, col + sssTint * 0.30, clamp(sssPower, 0.0, 1.0) * isWaterBody);
  col = mix(col, mix(col, troughTint, 0.44), troughShade * isWaterBody * 0.58);

  // 2) Dual-scale flowing optical Voronoi caustics refracted inside the painted water volume
  vec2 cUv1 = vec2(uv.x * (5.4 + depthT * 2.4) - t * (0.58 + depthT * 0.30), uv.y * 4.5 + lift * 0.38 - t * 0.09);
  vec2 cUv2 = vec2(uv.x * (8.6 + depthT * 3.0) - t * (0.82 + depthT * 0.40), uv.y * 6.8 - lift * 0.25 + t * 0.07);
  float caus = clamp(opticalCaustic(cUv1, t * 1.2) * 0.68 + opticalCaustic(cUv2, t * 1.45) * 0.42, 0.0, 1.0);
  vec3 causCol = mix(vec3(0.36, 0.88, 1.00), vec3(0.76, 0.97, 1.00), uThemeLight);
  col += causCol * caus * isWaterBody * mix(0.18, 0.34, energy) * (0.55 + 0.55 * sunShaft) * mix(0.45, 1.0, depthT);

  // 3) Wet specular sunlight/moonlight sheen sweeping across breaking foam crests
  float slopeGlint = smoothstep(-0.15, 1.1, slope) * (0.50 + 0.50 * crestLight);
  float sweep = pow(0.5 + 0.5 * sin(uv.x * 9.0 + uv.y * 3.8 - t * 1.65 - depthT * 1.9), 3.0);
  vec3 glintCol = mix(vec3(0.72, 0.96, 1.00), vec3(1.00, 1.00, 1.00), uThemeLight);
  col += glintCol * isFoamCrest * (0.07 + 0.16 * slopeGlint * sweep + 0.12 * sunShaft) * mix(0.75, 1.2, energy);

  return vec4(clamp(col, 0.0, 1.0), base.a);
}

void main() {
  if (uReady <= 0.001) {
    fragColor = vec4(0.0);
    return;
  }

  vec2 uv = vUv;
  float screenAspect = uRes.x / max(uRes.y, 1.0);
  float texAspect = 2.615;

  // ---- Slanted Drifting Atmospheric Sunbeams / Moonbeams (God Rays) ----
  float rayCoord = uv.x * 4.4 - uv.y * 1.75 - uTime * 0.16;
  float rayA = pow(0.5 + 0.5 * sin(rayCoord * 2.1 + fbm(vec2(rayCoord * 0.7, uTime * 0.08)) * 1.4), 3.4);
  float rayB = pow(0.5 + 0.5 * sin(rayCoord * 3.5 + 2.4 - uTime * 0.11), 4.2);
  float sunShaft = clamp(rayA * 0.65 + rayB * 0.45, 0.0, 1.0) * smoothstep(0.05, 0.92, uv.y);

  // ---- LAYER 1: Distant Horizon Swell (higher, mistier, distinctly scaled) ----
  float farBandH = 0.60;
  float farY = (uv.y - 0.25) / farBandH;
  float farX = uv.x * (screenAspect / (texAspect * farBandH)) * 0.72 + 0.43;

  vec4 farCol = vec4(0.0);
  if (farY > -0.10 && farY < 1.10) {
    WaveSample farS = sampleLivingWave(farX, farY, uScroll * 0.34, uTime * 0.68, uEnergy, 2.7, uv, 0.15);
    farCol = relightWaterLayer(farS.col, farS.lift, farS.slope, uv, uTime * 0.7, uEnergy, 0.15, sunShaft);
    vec3 mistTint = mix(vec3(0.075, 0.18, 0.32), vec3(0.76, 0.91, 0.995), uThemeLight);
    farCol.rgb = mix(farCol.rgb, mistTint, mix(0.48, 0.54, uThemeLight));
    farCol.a *= mix(0.40, 0.34, uThemeLight) * mix(0.88, 1.06, uEnergy);
  }

  // ---- LAYER 2: Primary Mid Hero Ufotable KnY Wave Scroll ----
  float midBandH = 0.66;
  float midY = (uv.y - 0.14) / midBandH;
  float midX = uv.x * (screenAspect / (texAspect * midBandH)) * 0.92;

  vec4 midCol = vec4(0.0);
  if (midY > -0.10 && midY < 1.10) {
    WaveSample midS = sampleLivingWave(midX, midY, uScroll * 0.88, uTime * 0.98, uEnergy, 0.0, uv, 0.65);
    midCol = relightWaterLayer(midS.col, midS.lift, midS.slope, uv, uTime, uEnergy, 0.65, sunShaft);
    midCol.a *= mix(0.82, 0.94, uEnergy);
  }

  // ---- LAYER 3: Fast Foreground Rush (distinct scale/offset so zero duplicate crests!) ----
  float nearBandH = 0.46;
  float nearY = (uv.y - 0.06) / nearBandH;
  float nearX = uv.x * (screenAspect / (texAspect * nearBandH)) * 0.66 + 0.71;

  vec4 nearCol = vec4(0.0);
  if (nearY > -0.10 && nearY < 1.10) {
    WaveSample nearS = sampleLivingWave(nearX, nearY, uScroll * 1.54, uTime * 1.32, uEnergy, 5.4, uv, 1.0);
    nearCol = relightWaterLayer(nearS.col, nearS.lift, nearS.slope, uv, uTime * 1.25, uEnergy, 1.0, sunShaft);
    vec3 foreDeep = mix(vec3(0.045, 0.14, 0.27), vec3(0.06, 0.44, 0.78), uThemeLight);
    nearCol.rgb = mix(nearCol.rgb, foreDeep, 0.14);
    nearCol.a *= mix(0.60, 0.76, uEnergy) * smoothstep(0.62, 0.18, uv.y);
  }

  // ---- Continuous Calm Deep-Water Atmospheric Wash tying waves seamlessly to the UI below ----
  // Soft glacial azure tide directly beneath the waves that melts cleanly into --bg-canvas
  vec3 canvasRgb = mix(vec3(0.059, 0.090, 0.133), vec3(0.949, 0.973, 0.992), uThemeLight);
  vec3 tideWashRgb = mix(vec3(0.068, 0.155, 0.255), vec3(0.795, 0.918, 0.992), uThemeLight);
  float tideBand = smoothstep(0.0, 0.26, uv.y) * smoothstep(0.82, 0.28, uv.y);
  vec4 ambientTide = vec4(tideWashRgb, tideBand * mix(0.32, 0.36, uThemeLight));

  // Composite ambient aquatic tide + 3 parallax water planes back-to-front
  vec4 combined = blendOver(ambientTide, farCol);
  combined = blendOver(combined, midCol);
  combined = blendOver(combined, nearCol);

  // ---- Palette Harmonization: unify raw ink outlines into Axiom's exact glacial KnY palette ----
  // Softens stark dark ink lines slightly toward Axiom's cerulean-sapphire so waves feel native to the UI!
  vec3 inkHarmonize = mix(vec3(0.065, 0.135, 0.230), vec3(0.055, 0.345, 0.560), uThemeLight);
  float darkInkMask = smoothstep(0.36, 0.06, dot(combined.rgb, vec3(0.299, 0.587, 0.114)));
  combined.rgb = mix(combined.rgb, max(combined.rgb, inkHarmonize), darkInkMask * mix(0.22, 0.42, uThemeLight));

  // ---- Soft Volumetric Sunbeam / Moonbeam Atmospheric Veil over the water ----
  vec3 beamCol = mix(vec3(0.42, 0.82, 1.00), vec3(0.88, 0.96, 1.00), uThemeLight);
  float beamAlpha = sunShaft * smoothstep(0.10, 0.56, uv.y) * smoothstep(1.0, 0.72, uv.y) * mix(0.09, 0.13, uThemeLight) * mix(0.8, 1.15, uEnergy);
  combined = blendOver(combined, vec4(beamCol, beamAlpha));

  // ---- Anisotropic Wind-Swept Sea-Mist Plumes streaming horizontally off breaking crests ----
  vec2 mistUv = vec2(uv.x * 3.4 - uTime * (0.36 + uEnergy * 0.32), uv.y * 6.0 - uTime * 0.08);
  float m1 = fbm(mistUv);
  float m2 = fbm(mistUv * 1.9 + vec2(-uTime * 0.28, m1 * 1.3));
  float mistWisp = smoothstep(0.44, 0.80, m1 * 0.55 + m2 * 0.55);
  float mistBand = exp(-pow((uv.y - 0.50) * 3.2, 2.0)) * smoothstep(0.08, 0.52, combined.a);
  vec3 vaporCol = mix(vec3(0.60, 0.90, 1.00), vec3(0.96, 0.995, 1.00), uThemeLight);
  combined = blendOver(
    combined,
    vec4(vaporCol, mistWisp * mistBand * mix(0.16, 0.30, uEnergy))
  );

  // ---- Edge-to-Edge Seamless Integration (NO side pinching! Smooth bottom melt into canvas!) ----
  float edgeBottom = smoothstep(0.0, 0.24, uv.y);
  float edgeTop = smoothstep(1.0, 0.92, uv.y);

  // Gentle atmospheric color melt into --bg-canvas along the lower water edge
  float bottomMelt = smoothstep(0.0, 0.28, uv.y);
  combined.rgb = mix(canvasRgb, combined.rgb, 0.25 + 0.75 * bottomMelt);

  // Softly cushion behind the central numerals while framing full rich waves on both flanks & lower stage
  vec2 digitDist = (uv - vec2(0.5, 0.62)) * vec2(1.48, 2.20);
  float centerClarity = mix(
    mix(0.46, 0.34, uThemeLight),
    1.0,
    smoothstep(0.18, 0.78, length(digitDist))
  );

  float masterAlpha = mix(
    mix(0.76, 0.90, uEnergy),
    mix(0.66, 0.82, uEnergy),
    uThemeLight
  );

  float finalAlpha = clamp(
    combined.a * edgeBottom * edgeTop * centerClarity * masterAlpha * uReady,
    0.0,
    0.94
  );
  fragColor = vec4(combined.rgb, finalAlpha);
}
`;

interface SprayDroplet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  length: number;
  width: number;
  alpha: number;
}

interface SilkStream {
  yRatio: number;
  amp: number;
  freq: number;
  speed: number;
  seed: number;
  width: number;
  phase: number;
}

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

function spawnSprayDroplet(w: number, h: number, energy: number, burst = false): SprayDroplet {
  // Spawn naturally along the breaking crest zone across left & right ocean flanks
  const flank = Math.random();
  let x: number;
  if (burst) {
    x = Math.random() * w;
  } else if (flank < 0.44) {
    x = Math.random() * w * 0.38;
  } else if (flank < 0.88) {
    x = w * 0.62 + Math.random() * w * 0.38;
  } else {
    x = w * 0.34 + Math.random() * w * 0.32;
  }
  const y = h * (0.34 + Math.random() * 0.38);
  const wind = (62 + Math.random() * 88) * (0.78 + energy * 0.48) * (burst ? 1.35 : 1.0);
  const loft = -(24 + Math.random() * 44) * (0.75 + energy * 0.35) * (burst ? 1.4 : 1.0);
  return {
    x,
    y,
    vx: wind,
    vy: loft,
    life: 0,
    maxLife: 0.75 + Math.random() * 1.15,
    length: 4.5 + Math.random() * 7.5,
    width: 0.85 + Math.random() * 0.75,
    alpha: 0.22 + Math.random() * 0.34,
  };
}

export const FlowingWaterCanvas: React.FC<FlowingWaterCanvasProps> = React.memo(
  ({ running, theme, pulseTrigger = 0 }) => {
    const glCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const fxCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const runningRef = useRef(running);
    const themeRef = useRef(theme);
    const surgeAgeRef = useRef(99);
    const burstRequestRef = useRef(false);
    const prevPulseRef = useRef(pulseTrigger);

    runningRef.current = running;
    themeRef.current = theme;

    useEffect(() => {
      if (pulseTrigger !== prevPulseRef.current) {
        prevPulseRef.current = pulseTrigger;
        surgeAgeRef.current = 0;
        burstRequestRef.current = true;
      }
    }, [pulseTrigger]);

    useEffect(() => {
      const glCanvas = glCanvasRef.current;
      const fxCanvas = fxCanvasRef.current;
      if (!glCanvas || !fxCanvas) return;

      const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const gl = glCanvas.getContext("webgl2", {
        alpha: true,
        antialias: false,
        depth: false,
        stencil: false,
        powerPreference: "low-power",
        premultipliedAlpha: false,
      });
      const fxCtx = fxCanvas.getContext("2d", { alpha: true });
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
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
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
      let cssW = 1;
      let cssH = 1;
      let dpr = 1;
      let cachedRect = glCanvas.getBoundingClientRect();
      let rectDirty = false;

      const resize = () => {
        cachedRect = glCanvas.getBoundingClientRect();
        rectDirty = false;
        dpr = Math.min(window.devicePixelRatio || 1, 1.75);
        cssW = Math.max(1, cachedRect.width);
        cssH = Math.max(1, cachedRect.height);
        width = Math.max(1, Math.round(cssW * dpr));
        height = Math.max(1, Math.round(cssH * dpr));
        if (glCanvas.width !== width || glCanvas.height !== height) {
          glCanvas.width = width;
          glCanvas.height = height;
          gl.viewport(0, 0, width, height);
        }
        if (fxCanvas.width !== width || fxCanvas.height !== height) {
          fxCanvas.width = width;
          fxCanvas.height = height;
        }
      };

      resize();
      const ro = new ResizeObserver(resize);
      ro.observe(glCanvas);

      const onScrollOrResize = () => {
        rectDirty = true;
      };
      window.addEventListener("scroll", onScrollOrResize, { passive: true, capture: true });

      // 4-point decaying water wake trail ring buffer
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
        if (reducedMotion) return;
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
        wakes[idx + 2] = Math.min(1.0, wakes[idx + 2] + Math.min(0.55, moveDist * 0.015));
      };

      window.addEventListener("pointermove", onPointerMove, { passive: true });

      // Physics-simulated wind-carried ocean spray streaks + delicate calligraphic current silk
      const MAX_SPRAY = 58;
      const droplets: SprayDroplet[] = [];
      for (let i = 0; i < MAX_SPRAY; i++) {
        const d = spawnSprayDroplet(cssW, cssH, runningRef.current ? 1 : 0);
        d.life = Math.random() * d.maxLife;
        droplets.push(d);
      }

      const streams: SilkStream[] = [
        { yRatio: 0.44, amp: 0.036, freq: 0.0054, speed: 1.08, seed: 0.8, width: 2.1, phase: 0.05 },
        { yRatio: 0.58, amp: 0.042, freq: 0.0046, speed: 1.38, seed: 2.9, width: 2.5, phase: 0.42 },
        { yRatio: 0.70, amp: 0.032, freq: 0.0041, speed: 1.72, seed: 5.1, width: 1.9, phase: 0.76 },
      ];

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

        const targetEnergy = runningRef.current ? 1.0 : 0.0;
        const targetTheme = themeRef.current === "light" ? 1.0 : 0.0;
        const targetReady = (themeRef.current === "light" ? lightReady : darkReady) ? 1.0 : 0.0;

        energy += (targetEnergy - energy) * (1.0 - Math.exp(-dt * 2.4));
        themeLight += (targetTheme - themeLight) * (1.0 - Math.exp(-dt * 6.5));
        readyAlpha += (targetReady - readyAlpha) * (1.0 - Math.exp(-dt * 5.0));

        // Decay all 4 physical wake points smoothly
        const wakeDecay = Math.exp(-dt * 1.55);
        for (let i = 0; i < 4; i++) {
          wakes[i * 3 + 2] *= wakeDecay;
        }

        if (!reducedMotion) {
          animTime += dt * (1.05 + energy * 0.68);
          scroll += dt * (0.042 + energy * 0.048);
        }
        if (surgeAgeRef.current < 10) {
          surgeAgeRef.current += dt;
        }

        if (document.visibilityState === "visible" && readyAlpha > 0.002) {
          // ---- PASS 1: WebGL2 3-Plane Relit Living KnY Ocean Waves ----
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

          // ---- PASS 2: Wind-Driven Breaking Crest Spray Arcs & Delicate Water Silk ----
          if (fxCtx && !reducedMotion && cssW > 10 && cssH > 10) {
            const light = themeRef.current === "light";
            fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
            fxCtx.clearRect(0, 0, cssW, cssH);

            if (burstRequestRef.current) {
              burstRequestRef.current = false;
              for (let i = 0; i < 18 && i < droplets.length; i++) {
                droplets[i] = spawnSprayDroplet(cssW, cssH, 1.0, true);
              }
            }

            // 2A) Ultra-delicate silk water-current filaments weaving between the waves
            for (let si = 0; si < streams.length; si++) {
              const st = streams[si];
              const segSpan = cssW * 0.42;
              const cycleW = cssW + segSpan;
              const headX =
                ((animTime * (74 + si * 28) * (0.78 + energy * 0.42) + st.phase * cycleW) %
                  cycleW) -
                segSpan * 0.25;
              const tailX = headX - segSpan;
              const baseY = st.yRatio * cssH;
              const ampPx = st.amp * cssH * (0.85 + energy * 0.25);

              fxCtx.save();
              fxCtx.beginPath();
              const steps = 28;
              for (let k = 0; k <= steps; k++) {
                const u = k / steps;
                const x = tailX + segSpan * u;
                const ph = x * st.freq - animTime * st.speed + st.seed;
                const y =
                  baseY +
                  Math.sin(ph) * ampPx +
                  Math.sin(ph * 1.9 + st.seed) * ampPx * 0.28;
                if (k === 0) fxCtx.moveTo(x, y);
                else fxCtx.lineTo(x, y);
              }
              const sGrad = fxCtx.createLinearGradient(tailX, baseY, headX, baseY);
              const peakA = (light ? 0.44 : 0.38) * (0.75 + energy * 0.35) * readyAlpha;
              sGrad.addColorStop(0.0, "rgba(186, 230, 253, 0)");
              sGrad.addColorStop(
                0.35,
                light ? `rgba(56, 189, 248, ${(peakA * 0.65).toFixed(3)})` : `rgba(56, 189, 248, ${(peakA * 0.72).toFixed(3)})`
              );
              sGrad.addColorStop(
                0.78,
                light ? `rgba(255, 255, 255, ${peakA.toFixed(3)})` : `rgba(224, 242, 254, ${peakA.toFixed(3)})`
              );
              sGrad.addColorStop(1.0, "rgba(255, 255, 255, 0)");
              fxCtx.strokeStyle = sGrad;
              fxCtx.lineWidth = st.width;
              fxCtx.lineCap = "round";
              fxCtx.stroke();
              fxCtx.restore();
            }

            // 2B) Physics-driven fine breaking-crest spray streaks (velocity-aligned, gravity + wind)
            const activeCount = Math.round(32 + energy * (MAX_SPRAY - 32));
            const gravity = 78; // gentle realistic arc descent
            fxCtx.save();
            fxCtx.lineCap = "round";
            for (let i = 0; i < droplets.length; i++) {
              const d = droplets[i];
              d.life += dt;
              d.x += d.vx * dt;
              d.y += d.vy * dt;
              d.vy += gravity * dt;
              d.vx *= 1.0 - 0.14 * dt; // subtle air drag

              if (d.life >= d.maxLife || d.x > cssW + 20 || d.y > cssH + 10) {
                if (i < activeCount) {
                  droplets[i] = spawnSprayDroplet(cssW, cssH, energy);
                }
                continue;
              }
              if (i >= activeCount) continue;

              const progress = d.life / d.maxLife;
              const fade = Math.sin(progress * Math.PI);
              // Smooth vertical fade near top & bottom bounds so spray never clips at edges
              const yNorm = d.y / cssH;
              const edgeFade =
                Math.min(1, Math.max(0, yNorm / 0.14)) *
                Math.min(1, Math.max(0, (0.92 - yNorm) / 0.18));
              // Soften spray near the exact center digits so text stays crisp
              const cxDist = Math.abs(d.x / cssW - 0.5);
              const centerSoft = Math.min(1, Math.max(0.22, (cxDist - 0.1) * 3.5));
              const alpha =
                d.alpha * fade * edgeFade * centerSoft * readyAlpha * (0.75 + energy * 0.35);
              if (alpha < 0.02) continue;

              const speedMag = Math.hypot(d.vx, d.vy) || 1;
              const dirX = d.vx / speedMag;
              const dirY = d.vy / speedMag;
              const len = d.length * (0.65 + 0.45 * fade);

              const x0 = d.x - dirX * len;
              const y0 = d.y - dirY * len;

              const dGrad = fxCtx.createLinearGradient(x0, y0, d.x, d.y);
              if (light) {
                dGrad.addColorStop(0.0, "rgba(56, 189, 248, 0)");
                dGrad.addColorStop(0.5, `rgba(14, 165, 233, ${(alpha * 0.55).toFixed(3)})`);
                dGrad.addColorStop(1.0, `rgba(255, 255, 255, ${(alpha * 0.95).toFixed(3)})`);
              } else {
                dGrad.addColorStop(0.0, "rgba(56, 189, 248, 0)");
                dGrad.addColorStop(0.5, `rgba(125, 211, 252, ${(alpha * 0.62).toFixed(3)})`);
                dGrad.addColorStop(1.0, `rgba(240, 249, 255, ${(alpha * 0.95).toFixed(3)})`);
              }
              fxCtx.strokeStyle = dGrad;
              fxCtx.lineWidth = d.width;
              fxCtx.beginPath();
              fxCtx.moveTo(x0, y0);
              fxCtx.lineTo(d.x, d.y);
              fxCtx.stroke();
            }
            fxCtx.restore();
          }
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
    }, []);

    return (
      <>
        <canvas
          ref={glCanvasRef}
          aria-hidden="true"
          className="pointer-events-none select-none absolute inset-0 w-full h-full"
          style={{ zIndex: 0 }}
        />
        <canvas
          ref={fxCanvasRef}
          aria-hidden="true"
          className="pointer-events-none select-none absolute inset-0 w-full h-full"
          style={{ zIndex: 1 }}
        />
      </>
    );
  }
);
