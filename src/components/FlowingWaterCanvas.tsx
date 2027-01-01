import React, { useEffect, useRef } from "react";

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
 * Physically-inspired AAA Flowing Water Surface Shader (WebGL2)
 * - Correct 3D foreshortened water plane (closer wider ripples below, distant swells above)
 * - Multi-directional trochoidal river swells + domain-advected capillary ripples flowing left -> right
 * - Analytical central-difference 3D surface normals
 * - Translucent subsurface scattering (SSS), dual-layer optical caustics & Fresnel sky/moonlight speculars
 * - Gentle concentric surface wake on timer start
 * - Full-bleed edge-to-edge water stage feathering seamlessly into Light & Dark modes
 */
const FRAG_SRC = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform vec2 uRes;
uniform float uFlowTime;     // Smoothly integrated downstream flow phase
uniform float uEnergy;       // 0.0 = calm tranquil river, 1.0 = active steady current
uniform float uThemeLight;   // 1.0 = light mode, 0.0 = dark mode
uniform float uRippleAge;    // Seconds since start-timer wake (> 6.0 = inactive)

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
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

// Sharp-crested trochoidal wave octave (produces lifelike liquid ridges instead of flat sine stripes)
float trochoidWave(vec2 p, vec2 dir, float freq, float phase, float sharpness) {
  float x = dot(p, dir) * freq - phase;
  float s = sin(x) * 0.5 + 0.5;
  return pow(s, sharpness);
}

// Multi-directional flowing water heightfield (steady downstream current left -> right)
float waterHeight(vec2 p, float t, float energy) {
  // Natural organic advection carried along the stream
  vec2 warp = vec2(
    vnoise(p * 0.36 - vec2(t * 0.34, t * 0.04)),
    vnoise(p * 0.36 + vec2(19.7 - t * 0.26, 7.3 + t * 0.05))
  ) - 0.5;
  vec2 q = p + warp * 0.78;

  float h = 0.0;
  // Primary crossing river swells
  h += trochoidWave(q, normalize(vec2( 0.96,  0.27)), 1.48, t * 1.38, 1.85) * 0.33;
  h += trochoidWave(q, normalize(vec2( 0.94, -0.33)), 1.88, t * 1.64, 1.95) * 0.27;
  h += trochoidWave(q, normalize(vec2( 0.85,  0.52)), 2.72, t * 2.12, 1.70) * 0.17;
  h += trochoidWave(q, normalize(vec2( 0.87, -0.49)), 3.25, t * 2.46, 1.75) * 0.14;

  // Fine silky surface capillary ripples
  float cap = mix(0.72, 1.18, energy);
  h += trochoidWave(q + warp * 0.35, normalize(vec2( 0.98,  0.18)), 5.60, t * 3.35, 1.50) * 0.062 * cap;
  h += trochoidWave(q - warp * 0.30, normalize(vec2( 0.90, -0.43)), 7.40, t * 4.05, 1.45) * 0.046 * cap;
  h += (vnoise(q * 3.4 - vec2(t * 1.25, 0.0)) - 0.5) * 0.055 * cap;

  // Expanding tactile surface wake when starting a study session
  if (uRippleAge < 5.5) {
    float d = length(p * vec2(0.55, 1.0));
    float radius = uRippleAge * 2.2;
    float env = exp(-pow((d - radius) * 2.0, 2.0)) * exp(-uRippleAge * 0.82);
    h += sin((d - radius) * 13.0) * env * 0.18;
  }

  return h * mix(0.78, 1.12, energy);
}

// Crisp cellular Voronoi optical caustics (mimics real sunlight focused through curved wave lenses)
float voronoiCaustic(vec2 p, float t) {
  vec2 n = floor(p);
  vec2 f = fract(p);
  float minD1 = 8.0;
  float minD2 = 8.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = hash22(n + g);
      o = 0.5 + 0.42 * sin(t * 0.85 + 6.2831 * o);
      vec2 r = g + o - f;
      float d = dot(r, r);
      if (d < minD1) {
        minD2 = minD1;
        minD1 = d;
      } else if (d < minD2) {
        minD2 = d;
      }
    }
  }
  float edge = sqrt(minD2) - sqrt(minD1);
  return smoothstep(0.24, 0.0, edge);
}

void main() {
  vec2 uv = vUv;
  float aspect = uRes.x / max(uRes.y, 1.0);

  // Correct 3D foreshortened plane projection:
  // uv.y = 0 (bottom) -> closer, wider ripples; uv.y = 1 (top) -> farther, compressed horizon swells
  vec2 centered = uv - vec2(0.5, 0.46);
  float depth = mix(0.76, 1.98, pow(clamp(uv.y, 0.0, 1.0), 1.15));
  vec2 worldP = vec2(centered.x * aspect * depth * 2.85, centered.y * depth * 3.15);

  // Surface height & analytical 3D normal
  float eps = 0.030;
  float hC = waterHeight(worldP, uFlowTime, uEnergy);
  float hX = waterHeight(worldP + vec2(eps, 0.0), uFlowTime, uEnergy);
  float hY = waterHeight(worldP + vec2(0.0, eps), uFlowTime, uEnergy);

  float slopeScale = mix(1.75, 2.38, uEnergy);
  vec3 N = normalize(vec3((hC - hX) / eps * slopeScale, (hC - hY) / eps * slopeScale, 1.0));

  // Slightly tilted camera looking gracefully across the water
  vec3 V = normalize(vec3(-centered.x * 0.28, -0.48 - centered.y * 0.28, 1.0));

  // Overhead skylight + warm-cool horizon specular reflection
  vec3 L1 = normalize(vec3(-0.30, 0.54, 0.78));
  vec3 L2 = normalize(vec3( 0.56, 0.36, 0.74));
  vec3 H1 = normalize(L1 + V);
  vec3 H2 = normalize(L2 + V);

  float NdotV = max(dot(N, V), 0.0);
  float fresnel = pow(1.0 - NdotV, 3.8);
  float diff = clamp(dot(N, L1) * 0.5 + 0.5, 0.0, 1.0);
  float specBroad = pow(max(dot(N, H1), 0.0), 28.0);
  float specCrisp = pow(max(dot(N, H1), 0.0), 128.0);
  float specRim = pow(max(dot(N, H2), 0.0), 48.0);

  // Translucent subsurface glow on sunlit wave crests
  float crest = smoothstep(0.30, 0.85, hC);
  float sss = pow(clamp(dot(V, normalize(-L1 + N * 0.55)), 0.0, 1.0), 2.5) * crest;

  // Dual-layer advected optical caustics projected beneath the water surface
  vec2 causP = worldP * 1.15 + N.xy * 0.42;
  float caus1 = voronoiCaustic(causP - vec2(uFlowTime * 0.52, uFlowTime * 0.05), uFlowTime);
  float caus2 = voronoiCaustic(causP * 1.48 - vec2(uFlowTime * 0.68, -uFlowTime * 0.07), uFlowTime * 1.15);
  float caus = clamp(caus1 * 0.65 + caus2 * 0.45, 0.0, 1.0);

  // ---- LIGHT MODE: Sunlit crystal-clear alpine/glacial river over #F2F8FD ----
  vec3 lDeep  = vec3(0.58, 0.84, 0.98);   // translucent cerulean wave trough
  vec3 lMid   = vec3(0.76, 0.925, 0.995); // bright sunlit shallow sky-water
  vec3 lAqua  = vec3(0.28, 0.74, 0.965);  // subsurface translucent turquoise-azure swell
  vec3 lSpec  = vec3(1.00, 1.00, 1.00);   // crisp liquid sunlight reflection
  vec3 lCaus  = vec3(0.18, 0.70, 0.96);   // refracted aqua sunlight caustic filament

  vec3 lightCol = mix(lDeep, lMid, diff);
  lightCol = mix(lightCol, lAqua, crest * 0.34 + sss * 0.32);
  lightCol = mix(lightCol, lCaus, caus * (0.22 + 0.14 * uEnergy));
  lightCol += vec3(0.95, 0.99, 1.0) * pow(caus, 2.2) * (0.26 + 0.16 * uEnergy);
  lightCol += lSpec * (specBroad * 0.34 + specCrisp * 0.82 + specRim * 0.16 + fresnel * 0.32);

  // ---- DARK MODE: Deep moonlit Pacific sapphire current over #0F1722 ----
  vec3 dDeep  = vec3(0.048, 0.095, 0.165);
  vec3 dMid   = vec3(0.068, 0.185, 0.315);
  vec3 dAqua  = vec3(0.115, 0.440, 0.660);
  vec3 dSpec  = vec3(0.780, 0.955, 1.000);
  vec3 dCaus  = vec3(0.260, 0.780, 0.980);

  vec3 darkCol = mix(dDeep, dMid, diff);
  darkCol = mix(darkCol, dAqua, crest * 0.44 + sss * 0.44);
  darkCol += dCaus * caus * (0.20 + 0.16 * uEnergy);
  darkCol += dSpec * (specBroad * 0.28 + specCrisp * 0.64 + specRim * 0.15 + fresnel * 0.28);

  vec3 col = mix(darkCol, lightCol, uThemeLight);

  // Seamless organic vertical & lateral feathering (reaches pure 0.0 alpha inside bounds -> zero seams!)
  float edgeY = smoothstep(0.0, 0.26, uv.y) * smoothstep(1.0, 0.72, uv.y);
  float edgeX = smoothstep(0.0, 0.06, uv.x) * smoothstep(1.0, 0.94, uv.x);
  float riverBand = exp(-pow((uv.y - 0.48) * 1.9, 2.0));
  float mask = edgeX * edgeY * mix(0.42, 1.0, riverBand);

  // Subtle optical clearing behind the central digits so numbers stay razor-sharp
  vec2 digitDist = (uv - vec2(0.5, 0.50)) * vec2(1.75, 2.40);
  float centerSoften = mix(0.78, 1.0, smoothstep(0.16, 0.68, length(digitDist)));

  float baseAlpha = mix(
    mix(0.46, 0.68, uEnergy),   // dark mode
    mix(0.32, 0.52, uEnergy),   // light mode
    uThemeLight
  );

  float detailLift = specCrisp * 0.50 + specBroad * 0.22 + caus * 0.20 + fresnel * 0.16 + sss * 0.12;
  float alpha = clamp((baseAlpha + detailLift) * mask * centerSoften, 0.0, 0.90);

  fragColor = vec4(col, alpha);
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

export const FlowingWaterCanvas: React.FC<FlowingWaterCanvasProps> = React.memo(
  ({ running, theme, pulseTrigger = 0 }) => {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const runningRef = useRef(running);
    const themeRef = useRef(theme);
    const rippleAgeRef = useRef(99);
    const prevPulseRef = useRef(pulseTrigger);

    runningRef.current = running;
    themeRef.current = theme;

    useEffect(() => {
      if (pulseTrigger !== prevPulseRef.current) {
        prevPulseRef.current = pulseTrigger;
        rippleAgeRef.current = 0;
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

      const locRes = gl.getUniformLocation(prog, "uRes");
      const locFlowTime = gl.getUniformLocation(prog, "uFlowTime");
      const locEnergy = gl.getUniformLocation(prog, "uEnergy");
      const locThemeLight = gl.getUniformLocation(prog, "uThemeLight");
      const locRippleAge = gl.getUniformLocation(prog, "uRippleAge");

      let width = 1;
      let height = 1;

      const resize = () => {
        const rect = canvas.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
        width = Math.max(1, Math.round(rect.width * dpr));
        height = Math.max(1, Math.round(rect.height * dpr));
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
          gl.viewport(0, 0, width, height);
        }
      };

      resize();
      const ro = new ResizeObserver(resize);
      ro.observe(canvas);

      let rafId = 0;
      let lastTs = performance.now();
      let flowTime = 14.0;
      let energy = runningRef.current ? 1.0 : 0.0;
      let themeLight = themeRef.current === "light" ? 1.0 : 0.0;

      const renderFrame = (now: number) => {
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
        lastTs = now;

        const targetEnergy = runningRef.current ? 1.0 : 0.0;
        const targetTheme = themeRef.current === "light" ? 1.0 : 0.0;

        // Smooth critically damped ease between gentle idle river & active flowing current
        energy += (targetEnergy - energy) * (1.0 - Math.exp(-dt * 2.2));
        themeLight += (targetTheme - themeLight) * (1.0 - Math.exp(-dt * 6.0));

        // Continuous, steady forward current (never pauses abruptly, speeds smoothly while studying)
        const speed = reducedMotion ? 0.0 : 0.28 + energy * 0.44;
        flowTime += dt * speed;
        if (rippleAgeRef.current < 10) {
          rippleAgeRef.current += dt;
        }

        if (document.visibilityState === "visible") {
          gl.clearColor(0, 0, 0, 0);
          gl.clear(gl.COLOR_BUFFER_BIT);
          gl.uniform2f(locRes, width, height);
          gl.uniform1f(locFlowTime, flowTime);
          gl.uniform1f(locEnergy, energy);
          gl.uniform1f(locThemeLight, themeLight);
          gl.uniform1f(locRippleAge, rippleAgeRef.current);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
        }

        if (!reducedMotion) {
          rafId = window.requestAnimationFrame(renderFrame);
        }
      };

      rafId = window.requestAnimationFrame(renderFrame);

      return () => {
        window.cancelAnimationFrame(rafId);
        ro.disconnect();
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
