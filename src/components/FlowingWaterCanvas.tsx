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
 * - 3 true parallax depth planes (distant mist swell -> mid hero wave -> fast foreground rush)
 * - Elastic Gerstner wave heaving + secondary follow-through crest-whip curl
 * - Dynamic slope-driven real-time relighting (rising crests catch sunlight/moonlight &
 *   translucent turquoise subsurface glow; dipping troughs deepen into Prussian indigo!)
 * - Real-time optical underwater Voronoi caustics refracted inside the painted blue wave volume
 * - Anisotropic wind-swept sea-mist plumes drifting cleanly off breaking crests (zero polka dots)
 * - Subtle physical cursor wake & Start/Resume tidal surge
 */
const FRAG_SRC = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTexLight;
uniform sampler2D uTexDark;
uniform vec2 uRes;
uniform float uTime;         // Real-time organic fluid phase
uniform float uScroll;       // Smoothly integrated downstream river travel
uniform float uEnergy;       // 0.0 = serene flowing tide, 1.0 = vivid active current
uniform float uThemeLight;   // 1.0 = light mode, 0.0 = dark mode (smooth crossfade)
uniform float uSurgeAge;     // Seconds since start/resume wave surge
uniform float uReady;        // Smooth 0 -> 1 fade-in when active texture is uploaded
uniform vec2 uWakeUv;        // Smoothly damped cursor position in canvas UV space
uniform float uWakeStrength; // Smoothly decaying wake strength when moving across water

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

// Crisp optical Voronoi caustic filaments (light focused through moving water surface)
float opticalCaustic(vec2 p, float t) {
  vec2 n = floor(p);
  vec2 f = fract(p);
  float d1 = 8.0;
  float d2 = 8.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = hash22(n + g);
      o = 0.5 + 0.42 * sin(t * 0.95 + 6.2831 * o);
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
  return smoothstep(0.22, 0.0, sqrt(d2) - sqrt(d1));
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

// Single-sample razor-sharp Live2D liquid ripple (zero ghosting on hand-inked contours!)
vec4 sampleFluidArt(vec2 uv, float t, float energy) {
  float amp = mix(0.0032, 0.0058, energy);
  // Flowing internal water-curl deformation
  float wx = sin(uv.y * 14.5 - t * 2.15 + uv.x * 7.5) * amp
           + sin(uv.y * 24.0 - t * 3.10 - uv.x * 5.0) * (amp * 0.35);
  float wy = cos(uv.x * 17.0 - t * 1.80 - uv.y * 5.2) * (amp * 0.90)
           + cos(uv.x * 29.0 - t * 2.75 + uv.y * 4.0) * (amp * 0.28);
  return sampleArt(uv + vec2(wx, wy));
}

struct WaveSample {
  vec4 col;
  float lift;   // Dynamic vertical wave elevation (-1..+1) for real-time 3D relighting
  float slope;  // Dynamic wave slope for sunlit/moonlit rim reflections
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
  // Multi-harmonic Gerstner wave heaving + organic long swell modulation
  float swellEnv = 0.76 + 0.24 * sin(xWorld * 1.65 - t * 0.42 + layerSeed * 1.3);
  float swellAmp = mix(0.028, 0.048, energy) * mix(0.75, 1.15, layerDepth) * swellEnv;

  float p1 = xWorld * 5.1 - t * 1.35 + layerSeed;
  float p2 = xWorld * 8.9 - t * 1.95 + layerSeed * 1.85;
  float p3 = xWorld * 14.5 - t * 2.75 + layerSeed * 3.1;

  // Passing tidal surge when starting/resuming study timer
  float surgeDy = 0.0;
  float surgeDx = 0.0;
  if (uSurgeAge < 4.8) {
    float frontX = -0.14 + uSurgeAge * 0.52;
    float dx = (screenUv.x - frontX) / 0.15;
    float env = exp(-dx * dx) * exp(-uSurgeAge * 0.68);
    surgeDy = -env * 0.095 * mix(0.6, 1.15, layerDepth);
    surgeDx = -env * 0.036 * smoothstep(0.0, 1.0, yLocal);
  }

  // Subtle physical cursor water wake when moving pointer across the waves
  float wakeDy = 0.0;
  float wakeDx = 0.0;
  if (uWakeStrength > 0.005) {
    vec2 wd = (screenUv - uWakeUv) * vec2(2.6, 1.35);
    float dist = length(wd);
    float wakeEnv = exp(-dist * dist * 6.5) * uWakeStrength * mix(0.45, 1.1, layerDepth);
    float ring = sin(dist * 24.0 - t * 5.2);
    wakeDy = ring * wakeEnv * 0.026;
    wakeDx = (wd.x / max(dist, 0.08)) * ring * wakeEnv * 0.012;
  }

  float rawWave = sin(p1) * 0.62 + sin(p2) * 0.27 + sin(p3) * 0.11;
  float rawSlope = cos(p1) * 0.62 + cos(p2) * 0.27 * 1.7 + cos(p3) * 0.11 * 2.4;

  // Note: negative dy shifts texture upward visually (crest lifts higher!)
  float dy = -rawWave * swellAmp + surgeDy + wakeDy;

  // Secondary follow-through crest-whip: upper crests curl forward smoothly with slight phase lag!
  float crestFlex = smoothstep(0.06, 0.92, yLocal);
  float curlLag = cos(p1 - 0.35) * 0.022 + cos(p2 - 0.25) * 0.010;
  float dx = curlLag * crestFlex * mix(0.80, 1.32, energy) + surgeDx + wakeDx;

  float yDef = yLocal + dy;
  float xDef = xWorld + dx;

  // Zero-seam infinite staggered alpha-over scrolling (u=0 and u=1 always fade to alpha 0!)
  float uA = fract(xDef - scrollPos);
  float uB = fract(xDef - scrollPos + 0.5);

  float fadeA = smoothstep(0.0, 0.21, uA) * smoothstep(1.0, 0.79, uA);
  float fadeB = smoothstep(0.0, 0.21, uB) * smoothstep(1.0, 0.79, uB);

  float yA = yDef + 0.014 * sin(uA * 6.2831 + layerSeed);
  float yB = yDef - 0.014 * sin(uB * 6.2831 + layerSeed + 1.5);

  vec4 colB = sampleFluidArt(vec2(uB, yB), t + layerSeed, energy);
  colB.a *= fadeB;

  vec4 colA = sampleFluidArt(vec2(uA, yA), t + layerSeed + 1.8, energy);
  colA.a *= fadeA;

  WaveSample res;
  res.col = blendOver(colB, colA);
  res.lift = clamp(rawWave - surgeDy * 6.0, -1.0, 1.0);
  res.slope = clamp(rawSlope, -1.5, 1.5);
  return res;
}

// Dynamic 3D relighting + internal refracted water caustics applied strictly to painted water!
vec4 relightWaterLayer(vec4 base, float lift, float slope, vec2 uv, float t, float energy, float depthT) {
  if (base.a < 0.01) return base;
  vec3 col = base.rgb;

  // Distinguish painted blue water volume vs crisp white/ice seafoam crests
  float luma = dot(col, vec3(0.299, 0.587, 0.114));
  float maxC = max(col.r, max(col.g, col.b));
  float minC = min(col.r, min(col.g, col.b));
  float sat = (maxC - minC) / max(maxC, 0.001);

  float isWaterBody = smoothstep(0.12, 0.42, sat) * smoothstep(0.95, 0.55, luma);
  float isFoamCrest = smoothstep(0.56, 0.90, luma);

  // 1) Dynamic 3D wave elevation relighting:
  // Rising crests gain translucent sunlit turquoise SSS; dipping troughs deepen into Prussian indigo!
  float crestLight = smoothstep(-0.1, 1.0, lift);
  float troughShade = smoothstep(0.1, -1.0, lift);
  vec3 sssTint = mix(vec3(0.16, 0.72, 0.98), vec3(0.26, 0.84, 1.00), uThemeLight);
  vec3 troughTint = mix(vec3(0.03, 0.09, 0.22), vec3(0.08, 0.30, 0.56), uThemeLight);

  col = mix(col, col + sssTint * 0.26, crestLight * isWaterBody * mix(0.45, 0.78, energy));
  col = mix(col, mix(col, troughTint, 0.38), troughShade * isWaterBody * 0.55);

  // 2) Flowing optical Voronoi caustics refracting INSIDE the translucent painted water body
  vec2 causUv = vec2(
    uv.x * (5.2 + depthT * 2.2) - t * (0.52 + depthT * 0.28),
    uv.y * 4.4 + lift * 0.35 - t * 0.08
  );
  float caus = opticalCaustic(causUv, t * 1.15);
  vec3 causCol = mix(vec3(0.32, 0.86, 1.00), vec3(0.74, 0.96, 1.00), uThemeLight);
  col += causCol * caus * isWaterBody * mix(0.14, 0.28, energy) * mix(0.45, 1.0, depthT);

  // 3) Wet specular sunlight/moonlight sheen sweeping across sloped crests & foam edges
  float slopeGlint = smoothstep(-0.2, 1.1, slope) * (0.55 + 0.45 * crestLight);
  float sweep = pow(0.5 + 0.5 * sin(uv.x * 8.5 + uv.y * 3.5 - t * 1.45 - depthT * 1.8), 3.2);
  vec3 glintCol = mix(vec3(0.68, 0.94, 1.00), vec3(1.00, 1.00, 1.00), uThemeLight);
  col += glintCol * isFoamCrest * (0.06 + 0.14 * slopeGlint * sweep) * mix(0.72, 1.15, energy);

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

  // ---- LAYER 1: Distant Horizon Swell (misty atmospheric blue, slow parallax) ----
  float farBandH = 0.76;
  float farY = (uv.y - 0.16) / farBandH;
  float farX = uv.x * (screenAspect / (texAspect * farBandH)) * 0.82 + 0.41;

  vec4 farCol = vec4(0.0);
  if (farY > -0.09 && farY < 1.09) {
    WaveSample farS = sampleLivingWave(farX, farY, uScroll * 0.36, uTime * 0.68, uEnergy, 2.7, uv, 0.15);
    farCol = relightWaterLayer(farS.col, farS.lift, farS.slope, uv, uTime * 0.7, uEnergy, 0.15);
    vec3 mistTint = mix(vec3(0.08, 0.22, 0.40), vec3(0.72, 0.90, 0.995), uThemeLight);
    farCol.rgb = mix(farCol.rgb, mistTint, mix(0.46, 0.50, uThemeLight));
    farCol.a *= mix(0.42, 0.36, uThemeLight) * mix(0.88, 1.06, uEnergy);
  }

  // ---- LAYER 2: Primary Mid Hero Ufotable KnY Wave Scroll ----
  float midBandH = 0.84;
  float midY = (uv.y - 0.01) / midBandH;
  float midX = uv.x * (screenAspect / (texAspect * midBandH)) * 0.94;

  vec4 midCol = vec4(0.0);
  if (midY > -0.09 && midY < 1.09) {
    WaveSample midS = sampleLivingWave(midX, midY, uScroll * 0.86, uTime * 0.96, uEnergy, 0.0, uv, 0.65);
    midCol = relightWaterLayer(midS.col, midS.lift, midS.slope, uv, uTime, uEnergy, 0.65);
    midCol.a *= mix(0.84, 0.95, uEnergy);
  }

  // ---- LAYER 3: Fast Foreground Rolling Rush (deeper parallax depth along lower base!) ----
  float nearBandH = 0.58;
  float nearY = (uv.y + 0.09) / nearBandH;
  float nearX = uv.x * (screenAspect / (texAspect * nearBandH)) * 0.78 + 0.63;

  vec4 nearCol = vec4(0.0);
  if (nearY > -0.09 && nearY < 1.09) {
    WaveSample nearS = sampleLivingWave(nearX, nearY, uScroll * 1.48, uTime * 1.28, uEnergy, 5.1, uv, 1.0);
    nearCol = relightWaterLayer(nearS.col, nearS.lift, nearS.slope, uv, uTime * 1.2, uEnergy, 1.0);
    // Slightly richer deeper sapphire depth on foreground swell
    vec3 foreDeep = mix(vec3(0.04, 0.14, 0.28), vec3(0.05, 0.42, 0.76), uThemeLight);
    nearCol.rgb = mix(nearCol.rgb, foreDeep, 0.12);
    nearCol.a *= mix(0.62, 0.78, uEnergy) * smoothstep(0.66, 0.22, uv.y);
  }

  // Composite 3 parallax water planes back-to-front
  vec4 combined = blendOver(farCol, midCol);
  combined = blendOver(combined, nearCol);

  // ---- Anisotropic Wind-Swept Sea-Mist Plumes streaming horizontally off breaking crests ----
  // Stretched fluid vapor wisps (NOT round dots!), evoking living ocean wind & cool water mist
  vec2 mistUv = vec2(uv.x * 3.2 - uTime * (0.28 + uEnergy * 0.26), uv.y * 5.8 - uTime * 0.06);
  float m1 = fbm(mistUv);
  float m2 = fbm(mistUv * 1.85 + vec2(-uTime * 0.22, m1 * 1.2));
  float mistWisp = smoothstep(0.46, 0.82, m1 * 0.55 + m2 * 0.55);
  float mistBand = exp(-pow((uv.y - 0.54) * 3.0, 2.0)) * smoothstep(0.05, 0.55, combined.a);
  vec3 vaporCol = mix(vec3(0.56, 0.88, 1.00), vec3(0.95, 0.99, 1.00), uThemeLight);
  combined = blendOver(
    combined,
    vec4(vaporCol, mistWisp * mistBand * mix(0.16, 0.30, uEnergy))
  );

  // ---- Seamless Edge Feathering & Gentle Central Digit Clarity ----
  float edgeX = smoothstep(0.0, 0.05, uv.x) * smoothstep(1.0, 0.95, uv.x);
  float edgeBottom = smoothstep(0.0, 0.13, uv.y);
  float edgeTop = smoothstep(1.0, 0.88, uv.y);

  // Softly cushion behind the central numerals while preserving bold dramatic waves on flanks & lower arc
  vec2 digitDist = (uv - vec2(0.5, 0.53)) * vec2(1.55, 2.25);
  float centerClarity = mix(
    mix(0.52, 0.44, uThemeLight),
    1.0,
    smoothstep(0.20, 0.80, length(digitDist))
  );

  float masterAlpha = mix(
    mix(0.82, 0.94, uEnergy),
    mix(0.76, 0.90, uEnergy),
    uThemeLight
  );

  float finalAlpha = clamp(
    combined.a * edgeX * edgeBottom * edgeTop * centerClarity * masterAlpha * uReady,
    0.0,
    0.96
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

      const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const gl = canvas.getContext("webgl2", {
        alpha: true,
        antialias: false,
        depth: false,
        stencil: false,
        powerPreference: "low-power",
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
      const locWakeUv = gl.getUniformLocation(prog, "uWakeUv");
      const locWakeStrength = gl.getUniformLocation(prog, "uWakeStrength");

      gl.uniform1i(locTexLight, 0);
      gl.uniform1i(locTexDark, 1);

      let width = 1;
      let height = 1;
      let cachedRect = canvas.getBoundingClientRect();
      let rectDirty = false;

      const resize = () => {
        cachedRect = canvas.getBoundingClientRect();
        rectDirty = false;
        const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
        width = Math.max(1, Math.round(cachedRect.width * dpr));
        height = Math.max(1, Math.round(cachedRect.height * dpr));
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
          gl.viewport(0, 0, width, height);
        }
      };

      resize();
      const ro = new ResizeObserver(resize);
      ro.observe(canvas);

      const onScrollOrResize = () => {
        rectDirty = true;
      };
      window.addEventListener("scroll", onScrollOrResize, { passive: true, capture: true });

      // Zero-layout-thrash passive cursor wake listener
      let targetWakeX = 0.5;
      let targetWakeY = 0.5;
      let wakeX = 0.5;
      let wakeY = 0.5;
      let wakeStrength = 0.0;
      let lastClientX = -999;
      let lastClientY = -999;

      const onPointerMove = (e: PointerEvent) => {
        if (reducedMotion) return;
        if (rectDirty) {
          cachedRect = canvas.getBoundingClientRect();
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
          lastClientX < -500 ? 8 : Math.hypot(e.clientX - lastClientX, e.clientY - lastClientY);
        lastClientX = e.clientX;
        lastClientY = e.clientY;
        targetWakeX = (e.clientX - r.left) / r.width;
        targetWakeY = 1.0 - (e.clientY - r.top) / r.height;
        wakeStrength = Math.min(1.0, wakeStrength + Math.min(0.45, moveDist * 0.012));
      };

      window.addEventListener("pointermove", onPointerMove, { passive: true });

      let rafId = 0;
      let lastTs = performance.now();
      let animTime = 6.0;
      let scroll = 0.12;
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

        // Smooth fluid follow & organic decay of pointer water wake
        const wakeFollow = 1.0 - Math.exp(-dt * 7.5);
        wakeX += (targetWakeX - wakeX) * wakeFollow;
        wakeY += (targetWakeY - wakeY) * wakeFollow;
        wakeStrength *= Math.exp(-dt * 1.45);

        if (!reducedMotion) {
          animTime += dt * (0.95 + energy * 0.65);
          // Lively, serene ocean stream speed (unmistakably flowing time, never frantic)
          scroll += dt * (0.036 + energy * 0.044);
        }
        if (surgeAgeRef.current < 10) {
          surgeAgeRef.current += dt;
        }

        if (document.visibilityState === "visible" && readyAlpha > 0.002) {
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
          gl.uniform2f(locWakeUv, wakeX, wakeY);
          gl.uniform1f(locWakeStrength, wakeStrength);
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
