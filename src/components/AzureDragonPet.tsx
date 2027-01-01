import React, { useEffect, useRef } from "react";
import { useAppData, useTimer, useUiShell } from "@/context/AxiomContext";
import azureDragonUrl from "@/assets/azure-dragon.png";

// ============================================================================
// IMPERIAL EVENT CHANNEL (Summon Azure Dragon on demand with zero re-renders)
// ============================================================================
type SummonListener = (opts?: { energized?: boolean; route?: number }) => void;
const summonListeners = new Set<SummonListener>();

export function summonAzureDragon(opts?: { energized?: boolean; route?: number }) {
  summonListeners.forEach((fn) => fn(opts));
}

// ============================================================================
// REAL-TIME WEBGL2 SPINE-SKINNED EASTERN AZURE DRAGON (THỦY LONG / SEIRYŪ)
// Uses a 64-segment articulated IK spine ribbon to deform the hand-painted
// 1440x296 anime dragon texture on GPU at native refresh rate (120Hz/144Hz+),
// paired with physics-driven calligraphy whiskers & ethereal water-mist clouds.
// ============================================================================

const SEGMENTS = 64;
const HEAD_RIGID_SEGS = 10; // First ~16% stays rigidly aligned so sculpted head never distorts
const NECK_BLEND_SEGS = 6;
const WHISKER_NODES = 14;
const PARTICLE_POOL = 64;

/** Measured vertical centerline of the horizontal torso inside `azure-dragon.png` (1440x296). */
const SPINE_Y_NORM = 0.5738;

interface SpineNode {
  x: number;
  y: number;
  angle: number;
}

interface WhiskerNode {
  x: number;
  y: number;
}

interface MistParticle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  age: number;
  life: number;
  kind: "cloud" | "spark" | "droplet";
}

interface FlightPlan {
  dirX: 1 | -1;
  p0x: number;
  p0y: number;
  p1x: number;
  p1y: number;
  p2x: number;
  p2y: number;
  p3x: number;
  p3y: number;
  waveAmp: number;
  waveFreq: number;
  wavePhase: number;
  durationSec: number;
  energized: boolean;
}

const VERT_SRC = `#version 300 es
precision highp float;
in vec2 a_pos;
in vec2 a_uv;
uniform vec2 u_resolution;
out vec2 v_uv;
void main() {
  vec2 clip = (a_pos / u_resolution) * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
  v_uv = a_uv;
}
`;

const FRAG_SRC = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_tex;
uniform float u_alpha;
uniform float u_time;
uniform float u_energized;
uniform float u_dark;
out vec4 outColor;
void main() {
  vec4 c = texture(u_tex, v_uv);
  if (c.a < 0.004) discard;
  // Subtle living Water-Breathing shimmer gliding gracefully from head toward tail
  float shimmerWave = sin(v_uv.x * 16.0 + u_time * 5.2) * 0.5 + 0.5;
  float shimmer = pow(shimmerWave, 5.0) * (0.075 + u_energized * 0.11);
  // Slight celestial luminance boost in Dark Mode so sapphire scales radiate crisply
  float darkLift = u_dark * 0.07;
  vec3 tint = vec3(0.42, 0.85, 1.0) * (shimmer + darkLift) * c.a;
  vec3 rgb = min(c.rgb + tint, vec3(c.a));
  outColor = vec4(rgb * u_alpha, c.a * u_alpha);
}
`;

interface GlDragonState {
  gl: WebGL2RenderingContext;
  program: WebGLProgram;
  vao: WebGLVertexArrayObject;
  vbo: WebGLBuffer;
  texture: WebGLTexture;
  uRes: WebGLUniformLocation | null;
  uAlpha: WebGLUniformLocation | null;
  uTime: WebGLUniformLocation | null;
  uEnergized: WebGLUniformLocation | null;
  uDark: WebGLUniformLocation | null;
  vertexData: Float32Array;
  texWidth: number;
  texHeight: number;
  ready: boolean;
}

function initWebGlDragon(
  canvas: HTMLCanvasElement,
  onReady: () => void
): { state: GlDragonState | null; dispose: () => void } {
  const gl = canvas.getContext("webgl2", {
    alpha: true,
    premultipliedAlpha: true,
    antialias: true,
    powerPreference: "high-performance",
  });
  if (!gl) return { state: null, dispose: () => {} };

  const compile = (type: number, src: string) => {
    const sh = gl.createShader(type);
    if (!sh) return null;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  };

  const vs = compile(gl.VERTEX_SHADER, VERT_SRC);
  const fs = compile(gl.FRAGMENT_SHADER, FRAG_SRC);
  if (!vs || !fs) return { state: null, dispose: () => {} };

  const program = gl.createProgram();
  if (!program) return { state: null, dispose: () => {} };
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return { state: null, dispose: () => {} };
  }

  const vao = gl.createVertexArray();
  const vbo = gl.createBuffer();
  const texture = gl.createTexture();
  if (!vao || !vbo || !texture) return { state: null, dispose: () => {} };

  // 2 vertices per spine node (dorsal edge + belly edge), 4 floats each (x, y, u, v)
  const vertexData = new Float32Array(SEGMENTS * 2 * 4);

  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, vertexData.byteLength, gl.DYNAMIC_DRAW);

  const locPos = gl.getAttribLocation(program, "a_pos");
  const locUv = gl.getAttribLocation(program, "a_uv");
  gl.enableVertexAttribArray(locPos);
  gl.vertexAttribPointer(locPos, 2, gl.FLOAT, false, 16, 0);
  gl.enableVertexAttribArray(locUv);
  gl.vertexAttribPointer(locUv, 2, gl.FLOAT, false, 16, 8);
  gl.bindVertexArray(null);

  const state: GlDragonState = {
    gl,
    program,
    vao,
    vbo,
    texture,
    uRes: gl.getUniformLocation(program, "u_resolution"),
    uAlpha: gl.getUniformLocation(program, "u_alpha"),
    uTime: gl.getUniformLocation(program, "u_time"),
    uEnergized: gl.getUniformLocation(program, "u_energized"),
    uDark: gl.getUniformLocation(program, "u_dark"),
    vertexData,
    texWidth: 1440,
    texHeight: 296,
    ready: false,
  };

  let disposed = false;
  const img = new Image();
  img.decoding = "async";
  img.onload = () => {
    if (disposed) return;
    state.texWidth = img.naturalWidth || 1440;
    state.texHeight = img.naturalHeight || 296;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    state.ready = true;
    onReady();
  };
  img.src = azureDragonUrl;

  const dispose = () => {
    disposed = true;
    gl.deleteTexture(texture);
    gl.deleteBuffer(vbo);
    gl.deleteVertexArray(vao);
    gl.deleteProgram(program);
  };

  return { state, dispose };
}

function cubicBezier(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const u = 1 - t;
  return u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
}

function createFlightPlan(
  w: number,
  h: number,
  lastRoute: number,
  energized: boolean,
  forcedRoute?: number
): { plan: FlightPlan; routeIdx: number } {
  const routeCount = 5;
  let routeIdx =
    forcedRoute !== undefined ? forcedRoute % routeCount : Math.floor(Math.random() * routeCount);
  if (forcedRoute === undefined && routeIdx === lastRoute) {
    routeIdx = (routeIdx + 1 + Math.floor(Math.random() * (routeCount - 1))) % routeCount;
  }

  const entryMargin = 140;
  const exitMargin = Math.max(760, w * 0.44);
  const speedMul = energized ? 0.86 : 1.0;

  let plan: FlightPlan;
  switch (routeIdx) {
    case 0:
      // High Imperial Crescent (L -> R graceful arc across upper sky)
      plan = {
        dirX: 1,
        p0x: -entryMargin,
        p0y: h * 0.25,
        p1x: w * 0.3,
        p1y: h * 0.1,
        p2x: w * 0.68,
        p2y: h * 0.35,
        p3x: w + exitMargin,
        p3y: h * 0.17,
        waveAmp: Math.min(44, h * 0.046),
        waveFreq: 2.8,
        wavePhase: Math.random() * Math.PI * 2,
        durationSec: 10.0 * speedMul,
        energized,
      };
      break;
    case 1:
      // Reverse Cloud-Wave Swoop (R -> L along sweeping upper-mid S-curve)
      plan = {
        dirX: -1,
        p0x: w + entryMargin,
        p0y: h * 0.22,
        p1x: w * 0.72,
        p1y: h * 0.44,
        p2x: w * 0.28,
        p2y: h * 0.13,
        p3x: -exitMargin,
        p3y: h * 0.32,
        waveAmp: Math.min(42, h * 0.044),
        waveFreq: 3.0,
        wavePhase: Math.random() * Math.PI * 2,
        durationSec: 10.2 * speedMul,
        energized,
      };
      break;
    case 2:
      // Ascending Sovereign Rise (Bottom-Left rising heroically to Top-Right)
      plan = {
        dirX: 1,
        p0x: -entryMargin,
        p0y: h * 0.76,
        p1x: w * 0.28,
        p1y: h * 0.64,
        p2x: w * 0.62,
        p2y: h * 0.24,
        p3x: w + exitMargin,
        p3y: h * 0.13,
        waveAmp: Math.min(38, h * 0.04),
        waveFreq: 2.6,
        wavePhase: Math.random() * Math.PI * 2,
        durationSec: 10.4 * speedMul,
        energized,
      };
      break;
    case 3:
      // Glacial Cascade Dive (Top-Right sweeping low across horizon, lifting off Left)
      plan = {
        dirX: -1,
        p0x: w + entryMargin,
        p0y: h * 0.16,
        p1x: w * 0.68,
        p1y: h * 0.3,
        p2x: w * 0.34,
        p2y: h * 0.68,
        p3x: -exitMargin,
        p3y: h * 0.46,
        waveAmp: Math.min(38, h * 0.04),
        waveFreq: 2.7,
        wavePhase: Math.random() * Math.PI * 2,
        durationSec: 10.2 * speedMul,
        energized,
      };
      break;
    default:
      // Grand Sky Patrol (L -> R balanced majestic undulating traverse)
      plan = {
        dirX: 1,
        p0x: -entryMargin,
        p0y: h * 0.4,
        p1x: w * 0.34,
        p1y: h * 0.18,
        p2x: w * 0.66,
        p2y: h * 0.56,
        p3x: w + exitMargin,
        p3y: h * 0.32,
        waveAmp: Math.min(46, h * 0.048),
        waveFreq: 3.1,
        wavePhase: Math.random() * Math.PI * 2,
        durationSec: 10.5 * speedMul,
        energized,
      };
      break;
  }
  return { plan, routeIdx };
}

export const AzureDragonPet: React.FC = React.memo(() => {
  const { settings, resolvedTheme } = useAppData();
  const { timer } = useTimer();
  const { focusMode } = useUiShell();

  const enabled = settings.dragonCompanionEnabled ?? true;
  const glCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fxCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const themeRef = useRef(resolvedTheme);
  const enabledRef = useRef(enabled);
  const focusModeRef = useRef(focusMode);
  const prevTimerStatusRef = useRef(timer?.status ?? "idle");

  themeRef.current = resolvedTheme;
  enabledRef.current = enabled;
  focusModeRef.current = focusMode;

  // Awaken dragon with an energized surge when starting a focus session
  useEffect(() => {
    const cur = timer?.status ?? "idle";
    if (cur === "running" && prevTimerStatusRef.current !== "running") {
      if (enabledRef.current && !focusModeRef.current) {
        summonAzureDragon({ energized: true });
      }
    }
    prevTimerStatusRef.current = cur;
  }, [timer?.status]);

  useEffect(() => {
    const glCanvas = glCanvasRef.current;
    const fxCanvas = fxCanvasRef.current;
    if (!glCanvas || !fxCanvas) return;
    const fxCtx = fxCanvas.getContext("2d");
    if (!fxCtx) return;

    const prefersReduced = () =>
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    let vw = window.innerWidth;
    let vh = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      vw = window.innerWidth;
      vh = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      const pw = Math.max(1, Math.floor(vw * dpr));
      const ph = Math.max(1, Math.floor(vh * dpr));
      glCanvas.width = pw;
      glCanvas.height = ph;
      glCanvas.style.width = `${vw}px`;
      glCanvas.style.height = `${vh}px`;
      fxCanvas.width = pw;
      fxCanvas.height = ph;
      fxCanvas.style.width = `${vw}px`;
      fxCanvas.style.height = `${vh}px`;
    };
    resize();
    window.addEventListener("resize", resize, { passive: true });

    let pendingWelcome = false;
    const { state: glState, dispose: disposeGl } = initWebGlDragon(glCanvas, () => {
      if (pendingWelcome && enabledRef.current && !focusModeRef.current && !prefersReduced()) {
        pendingWelcome = false;
        scheduleNextFlight(800);
      }
    });

    if (!glState) {
      window.removeEventListener("resize", resize);
      return;
    }

    let rafId = 0;
    let restTimerId = 0;
    let flying = false;
    let flight: FlightPlan | null = null;
    let lastRoute = -1;
    let elapsed = 0;
    let lastPerf = 0;
    let particleAcc = 0;

    let pointerX = -9999;
    let pointerY = -9999;
    const onPointerMove = (e: PointerEvent) => {
      pointerX = e.clientX;
      pointerY = e.clientY;
    };

    const spine: SpineNode[] = Array.from({ length: SEGMENTS }, () => ({
      x: -800,
      y: -800,
      angle: 0,
    }));
    const whiskerUpper: WhiskerNode[] = Array.from({ length: WHISKER_NODES }, () => ({
      x: -800,
      y: -800,
    }));
    const whiskerLower: WhiskerNode[] = Array.from({ length: WHISKER_NODES }, () => ({
      x: -800,
      y: -800,
    }));
    const particles: MistParticle[] = Array.from({ length: PARTICLE_POOL }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      size: 6,
      age: 0,
      life: 1,
      kind: "cloud",
    }));

    const clearBoth = () => {
      const gl = glState.gl;
      gl.viewport(0, 0, glCanvas.width, glCanvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      fxCtx.setTransform(1, 0, 0, 1, 0, 0);
      fxCtx.clearRect(0, 0, fxCanvas.width, fxCanvas.height);
    };

    const stopFlightLoop = () => {
      flying = false;
      flight = null;
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      window.removeEventListener("pointermove", onPointerMove);
      clearBoth();
    };

    const scheduleNextFlight = (delayMs?: number) => {
      if (restTimerId) window.clearTimeout(restTimerId);
      if (!enabledRef.current || focusModeRef.current || prefersReduced()) return;
      const wait = delayMs ?? 25_000 + Math.random() * 22_000;
      restTimerId = window.setTimeout(() => {
        if (
          enabledRef.current &&
          !focusModeRef.current &&
          !prefersReduced() &&
          document.visibilityState === "visible" &&
          glState.ready
        ) {
          startFlight(false);
        } else {
          scheduleNextFlight(14_000);
        }
      }, wait);
    };

    const evalPathPos = (f: FlightPlan, u: number) => {
      const bx = cubicBezier(f.p0x, f.p1x, f.p2x, f.p3x, u);
      const by = cubicBezier(f.p0y, f.p1y, f.p2y, f.p3y, u);
      const primary = Math.sin(u * Math.PI * 2 * f.waveFreq + f.wavePhase) * f.waveAmp;
      const secondary =
        Math.sin(u * Math.PI * 2 * f.waveFreq * 1.85 + f.wavePhase * 0.65) * (f.waveAmp * 0.2);
      return { x: bx, y: by + primary + secondary };
    };

    const spawnParticle = (
      x: number,
      y: number,
      vx: number,
      vy: number,
      scale: number,
      energized: boolean
    ) => {
      for (let i = 0; i < PARTICLE_POOL; i++) {
        const p = particles[i];
        if (!p.active) {
          p.active = true;
          p.x = x;
          p.y = y;
          p.vx = vx;
          p.vy = vy;
          const r = Math.random();
          p.kind = r < 0.38 ? "cloud" : r < 0.72 ? "droplet" : "spark";
          p.size =
            p.kind === "cloud"
              ? (16 + Math.random() * 22) * scale
              : (1.6 + Math.random() * 2.8) * scale * (energized ? 1.2 : 1);
          p.age = 0;
          p.life =
            p.kind === "cloud" ? 1.05 + Math.random() * 0.65 : 0.65 + Math.random() * 0.65;
          return;
        }
      }
    };

    const startFlight = (energized: boolean, forcedRoute?: number) => {
      if (!enabledRef.current || prefersReduced() || !glState.ready) return;
      if (restTimerId) {
        window.clearTimeout(restTimerId);
        restTimerId = 0;
      }

      const { plan, routeIdx } = createFlightPlan(vw, vh, lastRoute, energized, forcedRoute);
      lastRoute = routeIdx;
      flight = plan;
      elapsed = 0;
      particleAcc = 0;

      const dragonLen = Math.max(480, Math.min(660, vw * 0.38));
      const segLen = dragonLen / (SEGMENTS - 1);

      const pStart = evalPathPos(plan, 0);
      const pAhead = evalPathPos(plan, 0.008);
      const initAngle = Math.atan2(pAhead.y - pStart.y, pAhead.x - pStart.x);
      for (let i = 0; i < SEGMENTS; i++) {
        spine[i].x = pStart.x - Math.cos(initAngle) * segLen * i;
        spine[i].y = pStart.y - Math.sin(initAngle) * segLen * i;
        spine[i].angle = initAngle;
      }
      for (let k = 0; k < WHISKER_NODES; k++) {
        const wOff = k * 8.2 * (dragonLen / 560);
        whiskerUpper[k].x = pStart.x - Math.cos(initAngle) * wOff;
        whiskerUpper[k].y = pStart.y - Math.sin(initAngle) * wOff;
        whiskerLower[k].x = pStart.x - Math.cos(initAngle) * wOff;
        whiskerLower[k].y = pStart.y - Math.sin(initAngle) * wOff;
      }
      for (let i = 0; i < PARTICLE_POOL; i++) {
        particles[i].active = false;
      }

      if (!flying) {
        flying = true;
        lastPerf = performance.now();
        window.addEventListener("pointermove", onPointerMove, { passive: true });
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const tick = (now: number) => {
      if (!flying || !flight) return;
      if (!enabledRef.current || focusModeRef.current || prefersReduced()) {
        stopFlightLoop();
        return;
      }

      const dt = Math.min(0.05, Math.max(0.001, (now - lastPerf) / 1000));
      lastPerf = now;

      if (document.visibilityState !== "visible") {
        rafId = window.requestAnimationFrame(tick);
        return;
      }

      elapsed += dt;
      const u = elapsed / flight.durationSec;

      const dragonLen = Math.max(480, Math.min(660, vw * 0.38));
      const scale = dragonLen / 560;
      const dragonH = dragonLen * (glState.texHeight / glState.texWidth);
      const segLen = dragonLen / (SEGMENTS - 1);
      const topExt = SPINE_Y_NORM * dragonH;
      const botExt = (1 - SPINE_Y_NORM) * dragonH;
      const bellySign = flight.dirX;

      // 1) Move head smoothly along choreographed path
      const clampedU = Math.min(1, u);
      const nextPos = evalPathPos(flight, clampedU);
      let targetAngle = spine[0].angle;
      if (u < 1.0) {
        const dx = nextPos.x - spine[0].x;
        const dy = nextPos.y - spine[0].y;
        if (dx * dx + dy * dy > 0.001) {
          targetAngle = Math.atan2(dy, dx);
        }
        // Subtle intelligent pet gaze toward nearby cursor (never hijacks course)
        const pdx = pointerX - nextPos.x;
        const pdy = pointerY - nextPos.y;
        const pDist = Math.hypot(pdx, pdy);
        if (pDist < 280 && pDist > 24) {
          const toPtr = Math.atan2(pdy, pdx);
          let diff = toPtr - targetAngle;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          const pull = (1 - pDist / 280) * 0.14;
          targetAngle += Math.max(-0.16, Math.min(0.16, diff * pull));
        }
      }

      spine[0].x = nextPos.x;
      spine[0].y = nextPos.y;
      spine[0].angle = targetAngle;

      // 2) Articulated Spine IK with RIGID-SKULL ZONE (prevents any head distortion!)
      const cosHead = Math.cos(targetAngle);
      const sinHead = Math.sin(targetAngle);
      for (let i = 1; i < SEGMENTS; i++) {
        const prev = spine[i - 1];
        const cur = spine[i];
        if (i <= HEAD_RIGID_SEGS) {
          // Rigid sculpted skull + antlers + roaring jaw
          cur.x = spine[0].x - cosHead * segLen * i;
          cur.y = spine[0].y - sinHead * segLen * i;
          cur.angle = targetAngle;
        } else {
          const vx = prev.x - cur.x;
          const vy = prev.y - cur.y;
          let ang = Math.atan2(vy, vx);
          // Smooth neck angular transition out of rigid skull
          if (i <= HEAD_RIGID_SEGS + NECK_BLEND_SEGS) {
            const blend = 1 - (i - HEAD_RIGID_SEGS) / (NECK_BLEND_SEGS + 1);
            let diff = targetAngle - ang;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            ang += diff * blend * 0.52;
          }
          // Graceful serpentine tail undulation growing smoothly toward tail plume
          const bodyFrac = (i - HEAD_RIGID_SEGS) / (SEGMENTS - HEAD_RIGID_SEGS);
          const sway =
            Math.sin(elapsed * 6.4 - i * 0.24) *
            (0.28 + bodyFrac * bodyFrac * 1.45) *
            scale *
            dt *
            15;
          cur.x = prev.x - Math.cos(ang) * segLen - Math.sin(ang) * sway;
          cur.y = prev.y - Math.sin(ang) * segLen + Math.cos(ang) * sway;
          cur.angle = ang;
        }
      }

      // 3) Dynamic Physics Calligraphy Whiskers anchored precisely at dragon's nostrils (u ≈ 0.955)
      const headMid = spine[2]; // ~3% back from nose tip = exact snout bridge
      const dnxH = Math.sin(headMid.angle) * bellySign;
      const dnyH = -Math.cos(headMid.angle) * bellySign;
      const snoutAx = headMid.x + dnxH * (dragonH * 0.045);
      const snoutAy = headMid.y + dnyH * (dragonH * 0.045);
      const snoutBx = headMid.x + dnxH * (dragonH * 0.01);
      const snoutBy = headMid.y + dnyH * (dragonH * 0.01);

      const updateWhisker = (
        chain: WhiskerNode[],
        ax: number,
        ay: number,
        phaseOff: number,
        segW: number,
        liftSign: number
      ) => {
        chain[0].x = ax;
        chain[0].y = ay;
        const backX = -cosHead;
        const backY = -sinHead;
        const upX = sinHead * bellySign;
        const upY = -cosHead * bellySign;
        for (let k = 1; k < WHISKER_NODES; k++) {
          const p = chain[k - 1];
          const c = chain[k];
          // Blend aerodynamic backward slipstream + graceful sinusoidal calligraphy ribbon wave
          const frac = k / WHISKER_NODES;
          const wave = Math.sin(elapsed * 6.2 - k * 0.44 + phaseOff) * (1.2 + frac * 3.8) * scale;
          const targetX = p.x + backX * segW + upX * (liftSign * 1.4 * scale + wave);
          const targetY = p.y + backY * segW + upY * (liftSign * 1.4 * scale + wave);
          // Smooth inertia follow + exact segment length constraint (never bunches over nose!)
          const lx = c.x + (targetX - c.x) * Math.min(1, dt * 16);
          const ly = c.y + (targetY - c.y) * Math.min(1, dt * 16);
          const ang = Math.atan2(ly - p.y, lx - p.x);
          c.x = p.x + Math.cos(ang) * segW;
          c.y = p.y + Math.sin(ang) * segW;
        }
      };
      updateWhisker(whiskerUpper, snoutAx, snoutAy, 0.0, 9.2 * scale, 1);
      updateWhisker(whiskerLower, snoutBx, snoutBy, 2.2, 8.4 * scale, -0.7);

      // 4) Emit ethereal celestial mist clouds, water droplets & glowing cyan sparks
      if (u < 1.0) {
        particleAcc += dt * (flight.energized ? 36 : 24);
        while (particleAcc >= 1) {
          particleAcc -= 1;
          const idx = 8 + Math.floor(Math.random() * (SEGMENTS - 12));
          const n = spine[idx];
          if (n.x > -60 && n.x < vw + 60 && n.y > -60 && n.y < vh + 60) {
            const spread = (Math.random() - 0.5) * dragonH * 0.52;
            const nx = -Math.sin(n.angle);
            const ny = Math.cos(n.angle);
            spawnParticle(
              n.x + nx * spread,
              n.y + ny * spread,
              -Math.cos(n.angle) * (14 + Math.random() * 24) + (Math.random() - 0.5) * 14,
              -Math.sin(n.angle) * (14 + Math.random() * 24) - 5 + (Math.random() - 0.5) * 14,
              scale,
              flight.energized
            );
          }
        }
      }

      let anyParticleAlive = false;
      for (let i = 0; i < PARTICLE_POOL; i++) {
        const p = particles[i];
        if (!p.active) continue;
        p.age += dt;
        if (p.age >= p.life) {
          p.active = false;
          continue;
        }
        anyParticleAlive = true;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.965;
        p.vy *= 0.965;
      }

      const edgeFade = Math.min(1, u * 16) * Math.min(1, Math.max(0, (1 - u) * 16));
      const isDark = themeRef.current === "dark";
      const masterAlpha = (flight.energized ? 0.98 : 0.94) * edgeFade;

      // =====================================================================
      // PASS A: RENDER WEBGL2 SPINE-SKINNED MASTERPIECE DRAGON (1 DRAW CALL!)
      // =====================================================================
      const gl = glState.gl;
      gl.viewport(0, 0, glCanvas.width, glCanvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      if (u < 1.0 && masterAlpha > 0.005) {
        const vd = glState.vertexData;
        for (let i = 0; i < SEGMENTS; i++) {
          const n = spine[i];
          // Smooth tangent using neighboring spine nodes to prevent sharp inner-corner kinks
          let tx: number;
          let ty: number;
          if (i <= HEAD_RIGID_SEGS) {
            tx = cosHead;
            ty = sinHead;
          } else if (i < SEGMENTS - 1) {
            tx = spine[i - 1].x - spine[i + 1].x;
            ty = spine[i - 1].y - spine[i + 1].y;
            const len = Math.hypot(tx, ty) || 1;
            tx /= len;
            ty /= len;
          } else {
            tx = Math.cos(n.angle);
            ty = Math.sin(n.angle);
          }

          // bellyNormal ALWAYS earthward (+Y); dorsalNormal ALWAYS skyward (-Y)
          const bnx = -ty * bellySign;
          const bny = tx * bellySign;

          // Texture u=1.0 is nose tip (i=0), u=0.0 is tail plume tip (i=SEGMENTS-1)
          const texU = 1.0 - i / (SEGMENTS - 1);
          const base = i * 8;

          // Dorsal vertex (v = 0.0)
          vd[base + 0] = n.x - bnx * topExt;
          vd[base + 1] = n.y - bny * topExt;
          vd[base + 2] = texU;
          vd[base + 3] = 0.0;

          // Belly vertex (v = 1.0)
          vd[base + 4] = n.x + bnx * botExt;
          vd[base + 5] = n.y + bny * botExt;
          vd[base + 6] = texU;
          vd[base + 7] = 1.0;
        }

        gl.useProgram(glState.program);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.uniform2f(glState.uRes, vw, vh);
        gl.uniform1f(glState.uAlpha, masterAlpha);
        gl.uniform1f(glState.uTime, elapsed);
        gl.uniform1f(glState.uEnergized, flight.energized ? 1.0 : 0.0);
        gl.uniform1f(glState.uDark, isDark ? 1.0 : 0.0);

        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, glState.texture);
        gl.bindVertexArray(glState.vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, glState.vbo);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, vd);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, SEGMENTS * 2);
        gl.bindVertexArray(null);
      }

      // =====================================================================
      // PASS B: ETHEREAL MIST CLOUDS, LUMINOUS SPARKS, EYE BLOOM & WHISKERS
      // =====================================================================
      fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      fxCtx.clearRect(0, 0, vw, vh);

      // 1) Ethereal anime cloud wisps, water droplets & radiant sparks
      for (let i = 0; i < PARTICLE_POOL; i++) {
        const p = particles[i];
        if (!p.active) continue;
        const lifeT = p.age / p.life;
        const fade = Math.sin(lifeT * Math.PI); // Smooth ease-in and ease-out!
        if (p.kind === "cloud") {
          const rad = p.size * (0.7 + lifeT * 0.85);
          const grad = fxCtx.createRadialGradient(p.x, p.y, 0, p.x, p.y, rad);
          if (isDark) {
            grad.addColorStop(0, `rgba(186, 230, 253, ${(0.22 * fade).toFixed(3)})`);
            grad.addColorStop(0.55, `rgba(56, 189, 248, ${(0.1 * fade).toFixed(3)})`);
            grad.addColorStop(1, "rgba(56, 189, 248, 0)");
          } else {
            grad.addColorStop(0, `rgba(255, 255, 255, ${(0.52 * fade).toFixed(3)})`);
            grad.addColorStop(0.55, `rgba(125, 211, 252, ${(0.2 * fade).toFixed(3)})`);
            grad.addColorStop(1, "rgba(56, 189, 248, 0)");
          }
          fxCtx.fillStyle = grad;
          fxCtx.beginPath();
          fxCtx.arc(p.x, p.y, rad, 0, Math.PI * 2);
          fxCtx.fill();
        } else if (p.kind === "spark") {
          fxCtx.fillStyle = isDark
            ? `rgba(224, 242, 254, ${(0.92 * fade).toFixed(3)})`
            : `rgba(14, 165, 233, ${(0.82 * fade).toFixed(3)})`;
          fxCtx.beginPath();
          fxCtx.arc(p.x, p.y, p.size * (1 - lifeT * 0.35), 0, Math.PI * 2);
          fxCtx.fill();
        } else {
          fxCtx.fillStyle = isDark
            ? `rgba(125, 211, 252, ${(0.68 * fade).toFixed(3)})`
            : `rgba(56, 189, 248, ${(0.62 * fade).toFixed(3)})`;
          fxCtx.beginPath();
          fxCtx.arc(p.x, p.y, p.size * (1 - lifeT * 0.3), 0, Math.PI * 2);
          fxCtx.fill();
        }
      }

      // 2) Flowing Water-Current Aura Streams & Dynamic Calligraphy Whiskers
      if (u < 1.0 && masterAlpha > 0.02) {
        fxCtx.save();
        fxCtx.globalAlpha = masterAlpha;

        // Delicate luminous Water-Breathing ribbon wakes flanking the dragon
        const drawAuraStream = (side: number, width: number, alpha: number, phase: number) => {
          fxCtx.beginPath();
          for (let i = 10; i < SEGMENTS; i++) {
            const n = spine[i];
            const nx = -Math.sin(n.angle);
            const ny = Math.cos(n.angle);
            const offset =
              Math.sin(elapsed * 6.8 - i * 0.28 + phase) * (dragonH * 0.26) * side +
              side * dragonH * 0.14;
            const px = n.x + nx * offset;
            const py = n.y + ny * offset;
            if (i === 10) fxCtx.moveTo(px, py);
            else fxCtx.lineTo(px, py);
          }
          const g = fxCtx.createLinearGradient(
            spine[10].x,
            spine[10].y,
            spine[SEGMENTS - 1].x,
            spine[SEGMENTS - 1].y
          );
          g.addColorStop(0, `rgba(125, 211, 252, 0)`);
          g.addColorStop(0.28, `rgba(56, 189, 248, ${alpha})`);
          g.addColorStop(0.75, `rgba(186, 230, 253, ${alpha * 0.85})`);
          g.addColorStop(1, `rgba(186, 230, 253, 0)`);
          fxCtx.strokeStyle = g;
          fxCtx.lineWidth = width * scale;
          fxCtx.lineCap = "round";
          fxCtx.stroke();
        };
        drawAuraStream(1, 2.6, isDark ? 0.42 : 0.3, 0);
        drawAuraStream(-1, 2.0, isDark ? 0.34 : 0.24, 2.4);

        // Twin flowing calligraphy whiskers (râu rồng dài uyển chuyển như tranh thủy mặc)
        const drawWhisker = (chain: WhiskerNode[], opacity: number) => {
          fxCtx.save();
          fxCtx.globalAlpha *= opacity;
          fxCtx.beginPath();
          fxCtx.moveTo(chain[0].x, chain[0].y);
          for (let k = 1; k < WHISKER_NODES - 1; k++) {
            const mx = (chain[k].x + chain[k + 1].x) * 0.5;
            const my = (chain[k].y + chain[k + 1].y) * 0.5;
            fxCtx.quadraticCurveTo(chain[k].x, chain[k].y, mx, my);
          }
          fxCtx.lineTo(chain[WHISKER_NODES - 1].x, chain[WHISKER_NODES - 1].y);
          fxCtx.lineCap = "round";
          fxCtx.strokeStyle = isDark ? "rgba(56, 189, 248, 0.65)" : "rgba(2, 132, 199, 0.55)";
          fxCtx.lineWidth = 2.1 * scale;
          fxCtx.stroke();
          fxCtx.strokeStyle = "#F0F9FF";
          fxCtx.lineWidth = 1.0 * scale;
          fxCtx.stroke();
          fxCtx.restore();
        };
        drawWhisker(whiskerUpper, 0.94);
        drawWhisker(whiskerLower, 0.78);

        // Subtle piercing cyan eye spirit bloom aligned to painted eye (spine[5] ≈ u=0.915)
        const eyeNode = spine[5];
        const enx = Math.sin(eyeNode.angle) * bellySign;
        const eny = -Math.cos(eyeNode.angle) * bellySign;
        const ex = eyeNode.x + enx * (dragonH * 0.125);
        const ey = eyeNode.y + eny * (dragonH * 0.125);
        const eyeRad = (flight.energized ? 15 : 10) * scale;
        const eyeGrad = fxCtx.createRadialGradient(ex, ey, 0, ex, ey, eyeRad);
        eyeGrad.addColorStop(0, "rgba(224, 242, 254, 0.72)");
        eyeGrad.addColorStop(0.4, "rgba(56, 189, 248, 0.34)");
        eyeGrad.addColorStop(1, "rgba(56, 189, 248, 0)");
        fxCtx.fillStyle = eyeGrad;
        fxCtx.beginPath();
        fxCtx.arc(ex, ey, eyeRad, 0, Math.PI * 2);
        fxCtx.fill();

        fxCtx.restore();
      }

      if (u >= 1.0 && (!anyParticleAlive || u >= 1.12)) {
        stopFlightLoop();
        scheduleNextFlight();
        return;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    const onSummon: SummonListener = (opts) => {
      if (!enabledRef.current || prefersReduced()) return;
      if (!flying && glState.ready) {
        startFlight(opts?.energized ?? false, opts?.route);
      }
    };
    summonListeners.add(onSummon);

    // Graceful Welcome Glide shortly after opening Axiom (or enabling the pet)
    if (enabled && !focusMode && !prefersReduced()) {
      if (glState.ready) {
        scheduleNextFlight(1000);
      } else {
        pendingWelcome = true;
      }
    }

    return () => {
      summonListeners.delete(onSummon);
      if (restTimerId) window.clearTimeout(restTimerId);
      stopFlightLoop();
      disposeGl();
      window.removeEventListener("resize", resize);
    };
  }, [enabled, focusMode]);

  if (!enabled || focusMode) return null;

  return (
    <>
      <canvas
        ref={glCanvasRef}
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none z-30"
      />
      <canvas
        ref={fxCanvasRef}
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none z-30"
      />
    </>
  );
});
