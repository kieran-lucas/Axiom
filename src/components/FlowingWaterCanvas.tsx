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
 * AAA Ufotable Kimetsu no Yaiba (Mizu no Kokyū) Live2D + WebGL2 Flow-Map Water Engine
 * - Drives bespoke hand-painted Hokusai/KnY transparent RGBA wave scrolls (Light & Dark)
 * - 1:1 aspect-locked infinite horizontal stream via zero-seam staggered alpha-over blending
 * - Real-time Gerstner fluid UV heaving & elastic forward crest-curl deformation
 * - Dual-phase Valve micro-flow advection inside the painted wave currents
 * - 2-layer parallax ocean depth (distant misty blue swell + crisp foreground KnY wave)
 * - Subtle luminance-masked sunlight/moonlight silk sheen (zero blinking, zero floating dots)
 */
const FRAG_SRC = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTexLight;
uniform sampler2D uTexDark;
uniform vec2 uRes;
uniform float uTime;         // Real elapsed time for organic wave breathing
uniform float uScroll;       // Smoothly integrated downstream travel distance
uniform float uEnergy;       // 0.0 = calm tranquil drift, 1.0 = active steady current
uniform float uThemeLight;   // 1.0 = light mode, 0.0 = dark mode (smoothly cross-faded)
uniform float uSurgeAge;     // Seconds since start/resume wave surge (> 5.0 = inactive)
uniform float uReady;        // 0.0 -> 1.0 smooth fade-in once textures upload

// Smooth premultiplied-safe alpha-over compositing
vec4 blendOver(vec4 dst, vec4 src) {
  float outA = src.a + dst.a * (1.0 - src.a);
  if (outA < 0.0001) return vec4(0.0);
  vec3 outCol = (src.rgb * src.a + dst.rgb * dst.a * (1.0 - src.a)) / outA;
  return vec4(outCol, outA);
}

// Sample both theme textures smoothly so Light <-> Dark transitions glide like silk
vec4 sampleArt(vec2 uv) {
  if (uv.y <= 0.001 || uv.y >= 0.999) return vec4(0.0);
  vec2 clamped = vec2(clamp(uv.x, 0.001, 0.999), clamp(uv.y, 0.001, 0.999));
  if (uThemeLight >= 0.995) {
    return texture(uTexLight, clamped);
  }
  if (uThemeLight <= 0.005) {
    return texture(uTexDark, clamped);
  }
  vec4 cL = texture(uTexLight, clamped);
  vec4 cD = texture(uTexDark, clamped);
  return mix(cD, cL, uThemeLight);
}

// Razor-sharp single-sample Live2D fluid ripple deformation (zero double-image ink ghosting!)
vec4 sampleFluidArt(vec2 uv, float timeVal, float energy) {
  float amp = mix(0.0022, 0.0044, energy);
  // Subtle organic liquid ripple flowing smoothly along the painted ink striations
  vec2 ripple = vec2(
    sin(uv.y * 13.0 - timeVal * 1.85 + uv.x * 6.0) * amp,
    cos(uv.x * 16.0 - timeVal * 1.55 - uv.y * 4.5) * amp * 0.85
  );
  return sampleArt(uv + ripple);
}

// Zero-seam infinite horizontal stream using staggered smooth edge-feathered alpha-over
vec4 sampleSeamlessWave(
  float xWorld,
  float yLocal,
  float scrollPos,
  float timeVal,
  float energy,
  float layerSeed,
  float screenX
) {
  // Live2D Gerstner organic wave heaving + forward crest curl
  float swellAmp = mix(0.020, 0.036, energy);
  float phaseA = xWorld * 5.2 - timeVal * 1.15 + layerSeed;
  float phaseB = xWorld * 8.6 - timeVal * 1.65 + layerSeed * 1.9;

  // Passing smooth tidal surge on Start/Resume
  float surgeDy = 0.0;
  float surgeDx = 0.0;
  if (uSurgeAge < 4.6) {
    float frontX = -0.15 + uSurgeAge * 0.48;
    float dx = (screenX - frontX) / 0.16;
    float env = exp(-dx * dx) * exp(-uSurgeAge * 0.72);
    surgeDy = -env * 0.075;
    surgeDx = -env * 0.028 * clamp(yLocal, 0.0, 1.0);
  }

  float dy = (sin(phaseA) * 0.68 + sin(phaseB) * 0.32) * swellAmp + surgeDy;
  // Upper wave crests flex & lean gracefully forward with the tide
  float crestFlex = smoothstep(0.08, 0.92, yLocal);
  float dx = (cos(phaseA) * 0.015 + cos(phaseB) * 0.007) * crestFlex * mix(0.75, 1.25, energy) + surgeDx;

  float yDef = yLocal + dy;
  float xDef = xWorld + dx;

  // Two staggered tiles (A and B offset by 0.5) so wrap edges always have alpha = 0.000!
  float uA = fract(xDef - scrollPos);
  float uB = fract(xDef - scrollPos + 0.5);

  float fadeA = smoothstep(0.0, 0.22, uA) * smoothstep(1.0, 0.78, uA);
  float fadeB = smoothstep(0.0, 0.22, uB) * smoothstep(1.0, 0.78, uB);

  // Slight organic height offset between overlapping wave crests so transitions look like depth layering
  float yA = yDef + 0.012 * sin(uA * 6.2831 + layerSeed);
  float yB = yDef - 0.012 * sin(uB * 6.2831 + layerSeed + 1.4);

  vec4 colB = sampleFluidArt(vec2(uB, yB), timeVal + layerSeed, energy);
  colB.a *= fadeB;

  vec4 colA = sampleFluidArt(vec2(uA, yA), timeVal + layerSeed + 1.7, energy);
  colA.a *= fadeA;

  return blendOver(colB, colA);
}

void main() {
  if (uReady <= 0.001) {
    fragColor = vec4(0.0);
    return;
  }

  vec2 uv = vUv;
  float screenAspect = uRes.x / max(uRes.y, 1.0);
  float texAspect = 2.615; // 1344 / 514 natural artwork aspect ratio

  // ---- LAYER 1: Distant Parallax Ocean Swell (higher, slower, misty atmospheric blue) ----
  float backBandH = 0.76;
  float backY = (uv.y - 0.14) / backBandH;
  float backXScale = (screenAspect / (texAspect * backBandH)) * 0.88;
  float backX = uv.x * backXScale + 0.37;

  vec4 backWave = vec4(0.0);
  if (backY > -0.08 && backY < 1.08) {
    backWave = sampleSeamlessWave(backX, backY, uScroll * 0.44, uTime * 0.72, uEnergy, 2.4, uv.x);
    // Atmospheric aerial perspective tint (softer, dreamier distant wave)
    vec3 mistTint = mix(vec3(0.09, 0.24, 0.42), vec3(0.70, 0.89, 0.99), uThemeLight);
    backWave.rgb = mix(backWave.rgb, mistTint, mix(0.46, 0.52, uThemeLight));
    backWave.a *= mix(0.42, 0.36, uThemeLight) * mix(0.86, 1.05, uEnergy);
  }

  // ---- LAYER 2: Primary Hero Ufotable KnY Wave Scroll (crisp, rich, flowing foreground) ----
  float frontBandH = 0.86;
  float frontY = (uv.y + 0.02) / frontBandH;
  float frontXScale = (screenAspect / (texAspect * frontBandH)) * 0.96;
  float frontX = uv.x * frontXScale;

  vec4 frontWave = vec4(0.0);
  if (frontY > -0.08 && frontY < 1.08) {
    frontWave = sampleSeamlessWave(frontX, frontY, uScroll, uTime, uEnergy, 0.0, uv.x);
    frontWave.a *= mix(0.84, 0.96, uEnergy);
  }

  vec4 combined = blendOver(backWave, frontWave);

  // ---- Subtle Optical Sunlight / Moonlight Sheen gliding strictly along painted wave crests ----
  float luma = dot(combined.rgb, vec3(0.299, 0.587, 0.114));
  float ridgeMask = smoothstep(0.48, 0.92, luma) * combined.a;
  float glintWave = pow(0.5 + 0.5 * sin(uv.x * 9.5 + uv.y * 4.0 - uTime * 1.35), 4.0);
  vec3 sheenCol = mix(vec3(0.52, 0.88, 1.0), vec3(1.0, 1.0, 1.0), uThemeLight);
  combined.rgb += sheenCol * ridgeMask * glintWave * mix(0.09, 0.18, uEnergy);

  // ---- Seamless Canvas Edge Feathering & Gentle Central Digit Legibility Clarity ----
  float edgeX = smoothstep(0.0, 0.055, uv.x) * smoothstep(1.0, 0.945, uv.x);
  float edgeBottom = smoothstep(0.0, 0.14, uv.y);
  float edgeTop = smoothstep(1.0, 0.88, uv.y);

  // Softly cushion behind the central clock digits & buttons while preserving bold dramatic waves on both flanks & base
  vec2 digitDist = (uv - vec2(0.5, 0.52)) * vec2(1.55, 2.15);
  float centerClarity = mix(
    mix(0.46, 0.38, uThemeLight), // dark / light clarity softness right behind numerals
    1.0,
    smoothstep(0.22, 0.82, length(digitDist))
  );

  // Overall opacity tuned for luxurious all-day study comfort without overpowering UI controls
  float masterAlpha = mix(
    mix(0.76, 0.90, uEnergy),   // dark mode
    mix(0.68, 0.84, uEnergy),   // light mode
    uThemeLight
  );

  float finalAlpha = clamp(combined.a * edgeX * edgeBottom * edgeTop * centerClarity * masterAlpha * uReady, 0.0, 0.96);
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

      gl.uniform1i(locTexLight, 0);
      gl.uniform1i(locTexDark, 1);

      let width = 1;
      let height = 1;

      const resize = () => {
        const rect = canvas.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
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
      let animTime = 4.0;
      let scroll = 0.08;
      let energy = runningRef.current ? 1.0 : 0.0;
      let themeLight = themeRef.current === "light" ? 1.0 : 0.0;
      let readyAlpha = 0.0;

      const renderFrame = (now: number) => {
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
        lastTs = now;

        const targetEnergy = runningRef.current ? 1.0 : 0.0;
        const targetTheme = themeRef.current === "light" ? 1.0 : 0.0;
        const targetReady = (themeRef.current === "light" ? lightReady : darkReady) ? 1.0 : 0.0;

        energy += (targetEnergy - energy) * (1.0 - Math.exp(-dt * 2.2));
        themeLight += (targetTheme - themeLight) * (1.0 - Math.exp(-dt * 6.5));
        readyAlpha += (targetReady - readyAlpha) * (1.0 - Math.exp(-dt * 5.0));

        if (!reducedMotion) {
          animTime += dt * (0.75 + energy * 0.55);
          // Calm, hypnotic downstream drift (slower when resting, livelier while studying)
          scroll += dt * (0.022 + energy * 0.036);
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
