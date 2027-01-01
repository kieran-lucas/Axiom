import React, { useEffect, useRef } from "react";
import { useAppData, useTimer, useUiShell } from "@/context/AxiomContext";
import { playUiSound } from "@/lib/aaaFx";
import azureDragonUrl from "@/assets/azure-dragon.png";

// ============================================================================
// 5 SIGNATURE AZURE DRAGON SKILLS (NGŨ THỨC THỦY LONG)
// ============================================================================
export type DragonSkillId = "flux" | "breath" | "lightning" | "vortex" | "blossom";

export interface DragonSkillMeta {
  id: DragonSkillId;
  numeral: string;
  name: string;
  subtitle: string;
  accent: string;
}

export const DRAGON_SKILLS: DragonSkillMeta[] = [
  {
    id: "flux",
    numeral: "Thức I",
    name: "Sinh Sinh Lưu Chuyển",
    subtitle: "Xoáy thủy lưu 3 tầng & sóng xung kích lam ngọc",
    accent: "#0EA5E9",
  },
  {
    id: "breath",
    numeral: "Thức II",
    name: "Long Tức Băng Hà",
    subtitle: "Tụ năng lượng hàm rồng & phun luồng băng quang",
    accent: "#38BDF8",
  },
  {
    id: "lightning",
    numeral: "Thức III",
    name: "Thương Long Lôi Đình",
    subtitle: "Thiên lôi xanh lam phân nhánh dọc sống lưng & sừng rồng",
    accent: "#60A5FA",
  },
  {
    id: "vortex",
    numeral: "Thức IV",
    name: "Thiên Long Cuộn Vân",
    subtitle: "Vòng lượn 360° quanh Long Châu rực sáng giữa mây trời",
    accent: "#22D3EE",
  },
  {
    id: "blossom",
    numeral: "Thức V",
    name: "Băng Tinh Long Vũ",
    subtitle: "Mưa tinh thể băng lục giác & cánh hoa sương phát sáng",
    accent: "#7DD3FC",
  },
];

// ============================================================================
// IMPERIAL EVENT CHANNEL (Cast any Dragon Skill on demand with zero re-renders)
// ============================================================================
export interface SummonDragonOpts {
  skill?: DragonSkillId | "random";
  energized?: boolean;
  route?: number;
  withSound?: boolean;
}

type SummonListener = (opts?: SummonDragonOpts) => void;
const summonListeners = new Set<SummonListener>();

export function summonAzureDragon(opts?: SummonDragonOpts) {
  summonListeners.forEach((fn) => fn(opts));
}

// ============================================================================
// REAL-TIME WEBGL2 SPINE-SKINNED EASTERN AZURE DRAGON + 5 CINEMATIC SKILLS
// ============================================================================
const SEGMENTS = 64;
const HEAD_RIGID_SEGS = 10;
const NECK_BLEND_SEGS = 6;
const WHISKER_NODES = 14;
const PARTICLE_POOL = 128;
const SHOCKWAVE_POOL = 6;
const BOLT_POOL = 12;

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

type ParticleKind = "cloud" | "spark" | "droplet" | "crystal" | "petal" | "shard";

interface FxParticle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rot: number;
  vrot: number;
  age: number;
  life: number;
  kind: ParticleKind;
}

interface ShockwaveRing {
  active: boolean;
  x: number;
  y: number;
  maxRadius: number;
  age: number;
  life: number;
  thickness: number;
}

interface LightningBolt {
  active: boolean;
  age: number;
  life: number;
  points: Array<{ x: number; y: number }>;
  branches: Array<Array<{ x: number; y: number }>>;
  width: number;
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
  skill: DragonSkillId;
  /** Optional 360-degree imperial loop center & radii for `vortex` skill */
  loopMode: boolean;
  loopCx: number;
  loopCy: number;
  loopRx: number;
  loopRy: number;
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
uniform float u_skillCode;
uniform float u_skillPower;
out vec4 outColor;
void main() {
  vec4 c = texture(u_tex, v_uv);
  if (c.a < 0.004) discard;

  // Base Water-Breathing shimmer wave traveling head -> tail
  float waveSpeed = 5.2 + u_skillPower * 3.5;
  float shimmerWave = sin(v_uv.x * 16.0 + u_time * waveSpeed) * 0.5 + 0.5;
  float shimmer = pow(shimmerWave, 4.5) * (0.08 + u_energized * 0.11 + u_skillPower * 0.12);

  vec3 extraTint = vec3(0.42, 0.85, 1.0) * (shimmer + u_dark * 0.07);

  // Skill 2 (Breath): concentrated luminous ice-white energy charging in head/neck (v_uv.x > 0.74)
  if (abs(u_skillCode - 2.0) < 0.1 && u_skillPower > 0.01) {
    float headMask = smoothstep(0.72, 0.96, v_uv.x);
    extraTint += vec3(0.65, 0.95, 1.0) * headMask * u_skillPower * 0.42;
  }
  // Skill 3 (Lightning): electric crackle pulses coursing rapidly along sapphire armor
  if (abs(u_skillCode - 3.0) < 0.1 && u_skillPower > 0.01) {
    float arc = pow(sin(v_uv.x * 38.0 - u_time * 24.0) * 0.5 + 0.5, 6.0);
    extraTint += vec3(0.55, 0.88, 1.0) * arc * u_skillPower * 0.48;
  }
  // Skill 4 (Vortex): celestial pearl golden-ice-cyan halo along spine
  if (abs(u_skillCode - 4.0) < 0.1 && u_skillPower > 0.01) {
    float spineGlow = 1.0 - abs(v_uv.y - 0.55) * 1.8;
    extraTint += vec3(0.45, 0.94, 1.0) * max(0.0, spineGlow) * u_skillPower * 0.28;
  }

  vec3 rgb = min(c.rgb + extraTint * c.a, vec3(c.a));
  outColor = vec4(rgb * u_alpha, c.a * u_alpha);
}
`;

function skillToCode(s: DragonSkillId): number {
  switch (s) {
    case "flux":
      return 1;
    case "breath":
      return 2;
    case "lightning":
      return 3;
    case "vortex":
      return 4;
    case "blossom":
      return 5;
  }
}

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
  uSkillCode: WebGLUniformLocation | null;
  uSkillPower: WebGLUniformLocation | null;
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
    uSkillCode: gl.getUniformLocation(program, "u_skillCode"),
    uSkillPower: gl.getUniformLocation(program, "u_skillPower"),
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

function pickNextSkill(lastSkill: DragonSkillId | null, requested?: DragonSkillId | "random"): DragonSkillId {
  if (requested && requested !== "random") return requested;
  const ids = DRAGON_SKILLS.map((s) => s.id);
  const pool = lastSkill ? ids.filter((id) => id !== lastSkill) : ids;
  return pool[Math.floor(Math.random() * pool.length)];
}

function createFlightPlan(
  w: number,
  h: number,
  lastRoute: number,
  skill: DragonSkillId,
  energized: boolean,
  forcedRoute?: number
): { plan: FlightPlan; routeIdx: number } {
  const entryMargin = 140;
  const exitMargin = Math.max(780, w * 0.44);

  // Special grand 360-degree Imperial Coil choreography for `vortex`
  if (skill === "vortex") {
    const dirX: 1 | -1 = Math.random() < 0.55 ? 1 : -1;
    const loopRx = Math.max(195, Math.min(275, w * 0.165));
    const loopRy = Math.max(165, Math.min(225, h * 0.21));
    return {
      routeIdx: 4,
      plan: {
        dirX,
        p0x: dirX === 1 ? -entryMargin : w + entryMargin,
        p0y: h * 0.34,
        p1x: dirX === 1 ? w * 0.28 : w * 0.72,
        p1y: h * 0.28,
        p2x: dirX === 1 ? w * 0.72 : w * 0.28,
        p2y: h * 0.26,
        p3x: dirX === 1 ? w + exitMargin : -exitMargin,
        p3y: h * 0.22,
        waveAmp: Math.min(22, h * 0.022),
        waveFreq: 2.2,
        wavePhase: 0,
        durationSec: energized ? 10.6 : 11.4,
        energized,
        skill,
        loopMode: true,
        loopCx: w * 0.54,
        loopCy: h * 0.36,
        loopRx,
        loopRy,
      },
    };
  }

  // Breath skill gets a clean proud upper-sky sweeping trajectory so the beam illuminates across screen!
  if (skill === "breath") {
    const dirX: 1 | -1 = Math.random() < 0.55 ? 1 : -1;
    return {
      routeIdx: dirX === 1 ? 0 : 1,
      plan: {
        dirX,
        p0x: dirX === 1 ? -entryMargin : w + entryMargin,
        p0y: h * 0.22,
        p1x: dirX === 1 ? w * 0.32 : w * 0.68,
        p1y: h * 0.18,
        p2x: dirX === 1 ? w * 0.68 : w * 0.32,
        p2y: h * 0.25,
        p3x: dirX === 1 ? w + exitMargin : -exitMargin,
        p3y: h * 0.18,
        waveAmp: Math.min(26, h * 0.026),
        waveFreq: 2.4,
        wavePhase: Math.random() * Math.PI * 2,
        durationSec: energized ? 9.8 : 10.6,
        energized,
        skill,
        loopMode: false,
        loopCx: w * 0.5,
        loopCy: h * 0.35,
        loopRx: 0,
        loopRy: 0,
      },
    };
  }

  const routeCount = 5;
  let routeIdx =
    forcedRoute !== undefined ? forcedRoute % routeCount : Math.floor(Math.random() * routeCount);
  if (forcedRoute === undefined && routeIdx === lastRoute) {
    routeIdx = (routeIdx + 1 + Math.floor(Math.random() * (routeCount - 1))) % routeCount;
  }

  const speedMul = energized ? 0.88 : 1.0;
  let plan: FlightPlan;
  switch (routeIdx) {
    case 0:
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
        skill,
        loopMode: false,
        loopCx: 0,
        loopCy: 0,
        loopRx: 0,
        loopRy: 0,
      };
      break;
    case 1:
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
        skill,
        loopMode: false,
        loopCx: 0,
        loopCy: 0,
        loopRx: 0,
        loopRy: 0,
      };
      break;
    case 2:
      plan = {
        dirX: 1,
        p0x: -entryMargin,
        p0y: h * 0.74,
        p1x: w * 0.28,
        p1y: h * 0.62,
        p2x: w * 0.62,
        p2y: h * 0.24,
        p3x: w + exitMargin,
        p3y: h * 0.14,
        waveAmp: Math.min(38, h * 0.04),
        waveFreq: 2.6,
        wavePhase: Math.random() * Math.PI * 2,
        durationSec: 10.4 * speedMul,
        energized,
        skill,
        loopMode: false,
        loopCx: 0,
        loopCy: 0,
        loopRx: 0,
        loopRy: 0,
      };
      break;
    case 3:
      plan = {
        dirX: -1,
        p0x: w + entryMargin,
        p0y: h * 0.16,
        p1x: w * 0.68,
        p1y: h * 0.3,
        p2x: w * 0.34,
        p2y: h * 0.66,
        p3x: -exitMargin,
        p3y: h * 0.44,
        waveAmp: Math.min(38, h * 0.04),
        waveFreq: 2.7,
        wavePhase: Math.random() * Math.PI * 2,
        durationSec: 10.2 * speedMul,
        energized,
        skill,
        loopMode: false,
        loopCx: 0,
        loopCy: 0,
        loopRx: 0,
        loopRy: 0,
      };
      break;
    default:
      plan = {
        dirX: 1,
        p0x: -entryMargin,
        p0y: h * 0.38,
        p1x: w * 0.34,
        p1y: h * 0.17,
        p2x: w * 0.66,
        p2y: h * 0.54,
        p3x: w + exitMargin,
        p3y: h * 0.3,
        waveAmp: Math.min(46, h * 0.048),
        waveFreq: 3.1,
        wavePhase: Math.random() * Math.PI * 2,
        durationSec: 10.5 * speedMul,
        energized,
        skill,
        loopMode: false,
        loopCx: 0,
        loopCy: 0,
        loopRx: 0,
        loopRy: 0,
      };
      break;
  }
  return { plan, routeIdx };
}

/** Generates a jagged recursive-style procedural lightning polyline between two points. */
function buildJaggedPolyline(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  steps: number,
  jitter: number
): Array<{ x: number; y: number }> {
  const pts: Array<{ x: number; y: number }> = [{ x: x0, y: y0 }];
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const amp = Math.sin(t * Math.PI) * jitter;
    const off = (Math.random() - 0.5) * 2 * amp;
    pts.push({
      x: x0 + dx * t + nx * off,
      y: y0 + dy * t + ny * off,
    });
  }
  pts.push({ x: x1, y: y1 });
  return pts;
}

/** Draws a crisp 6-pointed translucent glacial snowflake/crystal star. */
function drawCrystalStar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  rot: number,
  isDark: boolean,
  alpha: number
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.globalAlpha *= alpha;
  ctx.strokeStyle = isDark ? "#E0F2FE" : "#0284C7";
  ctx.lineWidth = Math.max(1, radius * 0.17);
  ctx.lineCap = "round";
  for (let k = 0; k < 3; k++) {
    const a = (k * Math.PI) / 3;
    const ca = Math.cos(a) * radius;
    const sa = Math.sin(a) * radius;
    ctx.beginPath();
    ctx.moveTo(-ca, -sa);
    ctx.lineTo(ca, sa);
    ctx.stroke();
  }
  // Sparkling center diamond
  ctx.fillStyle = "#FFFFFF";
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.28, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Draws a delicate translucent glacial petal (inspired by Ref #1). */
function drawGlacialPetal(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  rot: number,
  isDark: boolean,
  alpha: number
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.globalAlpha *= alpha;
  const grad = ctx.createLinearGradient(-size, 0, size, 0);
  if (isDark) {
    grad.addColorStop(0, "rgba(56, 189, 248, 0.9)");
    grad.addColorStop(0.55, "rgba(186, 230, 253, 0.95)");
    grad.addColorStop(1, "rgba(255, 255, 255, 0.95)");
  } else {
    grad.addColorStop(0, "rgba(14, 165, 233, 0.85)");
    grad.addColorStop(0.55, "rgba(125, 211, 252, 0.92)");
    grad.addColorStop(1, "rgba(240, 249, 255, 0.96)");
  }
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(-size, 0);
  ctx.quadraticCurveTo(0, -size * 0.62, size, 0);
  ctx.quadraticCurveTo(0, size * 0.55, -size, 0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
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

  // Milestone trigger: Starting a focus session unleashes Sinh Sinh Lưu Chuyển (`flux`)!
  useEffect(() => {
    const cur = timer?.status ?? "idle";
    if (cur === "running" && prevTimerStatusRef.current !== "running") {
      if (enabledRef.current && !focusModeRef.current) {
        summonAzureDragon({ skill: "flux", energized: true, withSound: false });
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
    let lastSkill: DragonSkillId | null = null;
    let elapsed = 0;
    let lastPerf = 0;
    let particleAcc = 0;
    let lightningAcc = 0;
    let fluxBurstFired = false;
    let vortexBurstFired = false;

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
    const particles: FxParticle[] = Array.from({ length: PARTICLE_POOL }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      size: 6,
      rot: 0,
      vrot: 0,
      age: 0,
      life: 1,
      kind: "cloud",
    }));
    const shockwaves: ShockwaveRing[] = Array.from({ length: SHOCKWAVE_POOL }, () => ({
      active: false,
      x: 0,
      y: 0,
      maxRadius: 160,
      age: 0,
      life: 1,
      thickness: 3,
    }));
    const bolts: LightningBolt[] = Array.from({ length: BOLT_POOL }, () => ({
      active: false,
      age: 0,
      life: 0.2,
      points: [],
      branches: [],
      width: 2,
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
          startFlight({ skill: "random", energized: false, withSound: false });
        } else {
          scheduleNextFlight(14_000);
        }
      }, wait);
    };

    const evalPathPos = (f: FlightPlan, u: number) => {
      if (f.loopMode) {
        // Grand smooth 360-degree Imperial Coil around the Celestial Pearl (u = 0.22..0.72)
        const baseX = cubicBezier(f.p0x, f.p1x, f.p2x, f.p3x, u);
        const baseY = cubicBezier(f.p0y, f.p1y, f.p2y, f.p3y, u);
        const loopStart = 0.22;
        const loopEnd = 0.72;
        if (u > loopStart && u < loopEnd) {
          const lt = (u - loopStart) / (loopEnd - loopStart);
          // Smooth bell blend into circular orbit and cleanly out again
          const env = Math.sin(lt * Math.PI);
          const smoothEnv = env * env * (3 - 2 * env);
          // Complete 1 majestic upward-sweeping loop in direction of travel
          const theta = lt * Math.PI * 2;
          const orbX = f.loopCx - Math.sin(theta) * f.loopRx * f.dirX;
          const orbY = f.loopCy + (Math.cos(theta) - 1) * f.loopRy * 0.65;
          return {
            x: baseX * (1 - smoothEnv) + orbX * smoothEnv,
            y: baseY * (1 - smoothEnv) + orbY * smoothEnv,
          };
        }
        const wave = Math.sin(u * Math.PI * 2 * f.waveFreq) * f.waveAmp;
        return { x: baseX, y: baseY + wave };
      }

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
      size: number,
      life: number,
      kind: ParticleKind
    ) => {
      for (let i = 0; i < PARTICLE_POOL; i++) {
        const p = particles[i];
        if (!p.active) {
          p.active = true;
          p.x = x;
          p.y = y;
          p.vx = vx;
          p.vy = vy;
          p.size = size;
          p.rot = Math.random() * Math.PI * 2;
          p.vrot = (Math.random() - 0.5) * 3.8;
          p.age = 0;
          p.life = life;
          p.kind = kind;
          return;
        }
      }
    };

    const spawnShockwave = (x: number, y: number, maxRadius: number, life: number, thickness: number) => {
      for (let i = 0; i < SHOCKWAVE_POOL; i++) {
        const sw = shockwaves[i];
        if (!sw.active) {
          sw.active = true;
          sw.x = x;
          sw.y = y;
          sw.maxRadius = maxRadius;
          sw.age = 0;
          sw.life = life;
          sw.thickness = thickness;
          return;
        }
      }
    };

    const spawnLightning = (
      x0: number,
      y0: number,
      x1: number,
      y1: number,
      width: number,
      jitter: number,
      withBranches: boolean
    ) => {
      for (let i = 0; i < BOLT_POOL; i++) {
        const b = bolts[i];
        if (!b.active) {
          b.active = true;
          b.age = 0;
          b.life = 0.14 + Math.random() * 0.14;
          b.width = width;
          b.points = buildJaggedPolyline(x0, y0, x1, y1, 8, jitter);
          b.branches = [];
          if (withBranches && b.points.length > 4) {
            const branchCount = 1 + Math.floor(Math.random() * 2);
            for (let k = 0; k < branchCount; k++) {
              const pIdx = 2 + Math.floor(Math.random() * (b.points.length - 4));
              const bp = b.points[pIdx];
              const ang = Math.atan2(y1 - y0, x1 - x0) + (Math.random() < 0.5 ? 1 : -1) * (0.45 + Math.random() * 0.55);
              const blen = 36 + Math.random() * 58;
              b.branches.push(
                buildJaggedPolyline(
                  bp.x,
                  bp.y,
                  bp.x + Math.cos(ang) * blen,
                  bp.y + Math.sin(ang) * blen,
                  4,
                  10
                )
              );
            }
          }
          return;
        }
      }
    };

    const startFlight = (opts?: SummonDragonOpts) => {
      if (!enabledRef.current || prefersReduced() || !glState.ready) return;
      if (restTimerId) {
        window.clearTimeout(restTimerId);
        restTimerId = 0;
      }

      const skill = pickNextSkill(lastSkill, opts?.skill);
      lastSkill = skill;
      const energized = opts?.energized ?? true;
      const { plan, routeIdx } = createFlightPlan(vw, vh, lastRoute, skill, energized, opts?.route);
      lastRoute = routeIdx;
      flight = plan;
      elapsed = 0;
      particleAcc = 0;
      lightningAcc = 0;
      fluxBurstFired = false;
      vortexBurstFired = false;

      if (opts?.withSound) {
        playUiSound(`dragon_${skill}`);
      }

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
      for (let i = 0; i < PARTICLE_POOL; i++) particles[i].active = false;
      for (let i = 0; i < SHOCKWAVE_POOL; i++) shockwaves[i].active = false;
      for (let i = 0; i < BOLT_POOL; i++) bolts[i].active = false;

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
      const skill = flight.skill;

      // Active intensity envelope for skill VFX (peaks gracefully while dragon is clearly on-screen!)
      const skillPower =
        u > 0.14 && u < 0.84 ? Math.sin(((u - 0.14) / 0.7) * Math.PI) : 0;

      // 1) Head motion
      const clampedU = Math.min(1, u);
      const nextPos = evalPathPos(flight, clampedU);
      let targetAngle = spine[0].angle;
      if (u < 1.0) {
        const dx = nextPos.x - spine[0].x;
        const dy = nextPos.y - spine[0].y;
        if (dx * dx + dy * dy > 0.001) {
          targetAngle = Math.atan2(dy, dx);
        }
        // Subtle living pet gaze toward nearby cursor (disabled during breath beam so aim stays majestic)
        if (skill !== "breath") {
          const pdx = pointerX - nextPos.x;
          const pdy = pointerY - nextPos.y;
          const pDist = Math.hypot(pdx, pdy);
          if (pDist < 260 && pDist > 24) {
            const toPtr = Math.atan2(pdy, pdx);
            let diff = toPtr - targetAngle;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            const pull = (1 - pDist / 260) * 0.12;
            targetAngle += Math.max(-0.15, Math.min(0.15, diff * pull));
          }
        }
      }

      spine[0].x = nextPos.x;
      spine[0].y = nextPos.y;
      spine[0].angle = targetAngle;

      // 2) Articulated Spine IK with RIGID-SKULL ZONE
      const cosHead = Math.cos(targetAngle);
      const sinHead = Math.sin(targetAngle);
      for (let i = 1; i < SEGMENTS; i++) {
        const prev = spine[i - 1];
        const cur = spine[i];
        if (i <= HEAD_RIGID_SEGS) {
          cur.x = spine[0].x - cosHead * segLen * i;
          cur.y = spine[0].y - sinHead * segLen * i;
          cur.angle = targetAngle;
        } else {
          const vx = prev.x - cur.x;
          const vy = prev.y - cur.y;
          let ang = Math.atan2(vy, vx);
          if (i <= HEAD_RIGID_SEGS + NECK_BLEND_SEGS) {
            const blend = 1 - (i - HEAD_RIGID_SEGS) / (NECK_BLEND_SEGS + 1);
            let diff = targetAngle - ang;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            ang += diff * blend * 0.52;
          }
          const bodyFrac = (i - HEAD_RIGID_SEGS) / (SEGMENTS - HEAD_RIGID_SEGS);
          const swayBoost = skill === "flux" ? 1.25 : 1.0;
          const sway =
            Math.sin(elapsed * 6.4 - i * 0.24) *
            (0.28 + bodyFrac * bodyFrac * 1.45) *
            swayBoost *
            scale *
            dt *
            15;
          cur.x = prev.x - Math.cos(ang) * segLen - Math.sin(ang) * sway;
          cur.y = prev.y - Math.sin(ang) * segLen + Math.cos(ang) * sway;
          cur.angle = ang;
        }
      }

      // 3) Aerodynamic backward slipstream calligraphy whiskers
      const headMid = spine[2];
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
          const frac = k / WHISKER_NODES;
          const wave = Math.sin(elapsed * 6.2 - k * 0.44 + phaseOff) * (1.2 + frac * 3.8) * scale;
          const targetX = p.x + backX * segW + upX * (liftSign * 1.4 * scale + wave);
          const targetY = p.y + backY * segW + upY * (liftSign * 1.4 * scale + wave);
          const lx = c.x + (targetX - c.x) * Math.min(1, dt * 16);
          const ly = c.y + (targetY - c.y) * Math.min(1, dt * 16);
          const ang = Math.atan2(ly - p.y, lx - p.x);
          c.x = p.x + Math.cos(ang) * segW;
          c.y = p.y + Math.sin(ang) * segW;
        }
      };
      updateWhisker(whiskerUpper, snoutAx, snoutAy, 0.0, 9.2 * scale, 1);
      updateWhisker(whiskerLower, snoutBx, snoutBy, 2.2, 8.4 * scale, -0.7);

      // 4) SKILL-SPECIFIC PARTICLE, SHOCKWAVE & LIGHTNING EMISSION
      const jawX = spine[1].x - dnxH * (dragonH * 0.06);
      const jawY = spine[1].y - dnyH * (dragonH * 0.06);
      const breathPhase =
        skill === "breath" && u > 0.24 && u < 0.72 ? (u - 0.24) / 0.48 : 0;

      if (u < 1.0) {
        const emitRate =
          skill === "blossom"
            ? 56
            : skill === "flux"
              ? 46
              : skill === "breath" && breathPhase > 0.16
                ? 58
                : 28;
        particleAcc += dt * emitRate;
        while (particleAcc >= 1) {
          particleAcc -= 1;

          if (skill === "breath" && breathPhase > 0.16 && breathPhase < 0.92 && Math.random() < 0.65) {
            // Ice shards & frost bursts ejected down the Dragon Breath beam!
            const beamAng = targetAngle + (Math.random() - 0.5) * 0.3;
            const spd = (240 + Math.random() * 290) * scale;
            const distStart = (18 + Math.random() * 70) * scale;
            spawnParticle(
              jawX + Math.cos(beamAng) * distStart,
              jawY + Math.sin(beamAng) * distStart,
              Math.cos(beamAng) * spd,
              Math.sin(beamAng) * spd,
              (3.5 + Math.random() * 5.2) * scale,
              0.45 + Math.random() * 0.45,
              Math.random() < 0.48 ? "crystal" : "shard"
            );
          } else {
            const idx = 6 + Math.floor(Math.random() * (SEGMENTS - 10));
            const n = spine[idx];
            if (n.x > -60 && n.x < vw + 60 && n.y > -60 && n.y < vh + 60) {
              const spread = (Math.random() - 0.5) * dragonH * 0.58;
              const nx = -Math.sin(n.angle);
              const ny = Math.cos(n.angle);
              if (skill === "blossom") {
                // Cascading glacial snowflakes & luminous blue petals drifting softly downward
                const isCrystal = Math.random() < 0.45;
                spawnParticle(
                  n.x + nx * spread,
                  n.y + ny * spread,
                  -Math.cos(n.angle) * (10 + Math.random() * 24) + (Math.random() - 0.5) * 26,
                  22 + Math.random() * 44,
                  (isCrystal ? 5.5 + Math.random() * 6.5 : 4.5 + Math.random() * 5.5) * scale,
                  1.5 + Math.random() * 1.15,
                  isCrystal ? "crystal" : "petal"
                );
              } else {
                const r = Math.random();
                const kind: ParticleKind =
                  r < 0.38 ? "cloud" : r < 0.72 ? "droplet" : "spark";
                spawnParticle(
                  n.x + nx * spread,
                  n.y + ny * spread,
                  -Math.cos(n.angle) * (14 + Math.random() * 26) + (Math.random() - 0.5) * 16,
                  -Math.sin(n.angle) * (14 + Math.random() * 26) - 5 + (Math.random() - 0.5) * 16,
                  kind === "cloud"
                    ? (18 + Math.random() * 24) * scale
                    : (1.8 + Math.random() * 3.0) * scale,
                  kind === "cloud" ? 1.1 + Math.random() * 0.7 : 0.65 + Math.random() * 0.65,
                  kind
                );
              }
            }
          }
        }

        // Skill 1 (`flux`): Majestic Water-Breathing shockwave rings mid-glide!
        if (skill === "flux" && !fluxBurstFired && u >= 0.4) {
          fluxBurstFired = true;
          spawnShockwave(spine[8].x, spine[8].y, 260 * scale, 1.05, 3.5 * scale);
          spawnShockwave(spine[16].x, spine[16].y, 180 * scale, 0.85, 2.2 * scale);
        }

        // Skill 4 (`vortex`): Celestial Pearl pulse rings at apex of 360° coil!
        if (skill === "vortex" && !vortexBurstFired && u >= 0.46) {
          vortexBurstFired = true;
          spawnShockwave(flight.loopCx, flight.loopCy - flight.loopRy * 0.65, 280 * scale, 1.25, 3.2 * scale);
        }

        // Skill 3 (`lightning`): Forking procedural azure thunderbolts along body & into sky!
        if (skill === "lightning" && u > 0.14 && u < 0.86) {
          lightningAcc += dt * 13;
          while (lightningAcc >= 1) {
            lightningAcc -= 1;
            // Bolt arcing along the dragon's own dorsal ridge (antlers -> torso -> tail)
            const aIdx = Math.floor(Math.random() * 22);
            const bIdx = Math.min(SEGMENTS - 3, aIdx + 12 + Math.floor(Math.random() * 18));
            spawnLightning(
              spine[aIdx].x,
              spine[aIdx].y,
              spine[bIdx].x,
              spine[bIdx].y,
              2.1 * scale,
              20 * scale,
              false
            );
            // Dramatic sky-branching thunderbolt bursting outward from antlers/shoulders
            if (Math.random() < 0.55) {
              const srcNode = spine[Math.random() < 0.55 ? 6 : 18];
              const skyAng = (Math.random() - 0.5) * Math.PI * 2;
              const reach = (110 + Math.random() * 145) * scale;
              spawnLightning(
                srcNode.x,
                srcNode.y,
                srcNode.x + Math.cos(skyAng) * reach,
                srcNode.y + Math.sin(skyAng) * reach,
                2.5 * scale,
                28 * scale,
                true
              );
            }
          }
        }
      }

      // Advance particles, shockwaves, and lightning bolts
      let anyEffectAlive = false;
      for (let i = 0; i < PARTICLE_POOL; i++) {
        const p = particles[i];
        if (!p.active) continue;
        p.age += dt;
        if (p.age >= p.life) {
          p.active = false;
          continue;
        }
        anyEffectAlive = true;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vrot * dt;
        if (p.kind === "petal" || p.kind === "crystal") {
          p.x += Math.sin(elapsed * 3.2 + p.rot) * 18 * dt;
          p.vx *= 0.985;
        } else {
          p.vx *= 0.965;
          p.vy *= 0.965;
        }
      }
      for (let i = 0; i < SHOCKWAVE_POOL; i++) {
        const sw = shockwaves[i];
        if (!sw.active) continue;
        sw.age += dt;
        if (sw.age >= sw.life) {
          sw.active = false;
          continue;
        }
        anyEffectAlive = true;
      }
      for (let i = 0; i < BOLT_POOL; i++) {
        const b = bolts[i];
        if (!b.active) continue;
        b.age += dt;
        if (b.age >= b.life) {
          b.active = false;
          continue;
        }
        anyEffectAlive = true;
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

          const bnx = -ty * bellySign;
          const bny = tx * bellySign;
          const texU = 1.0 - i / (SEGMENTS - 1);
          const base = i * 8;

          vd[base + 0] = n.x - bnx * topExt;
          vd[base + 1] = n.y - bny * topExt;
          vd[base + 2] = texU;
          vd[base + 3] = 0.0;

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
        gl.uniform1f(glState.uSkillCode, skillToCode(skill));
        gl.uniform1f(glState.uSkillPower, skillPower);

        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, glState.texture);
        gl.bindVertexArray(glState.vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, glState.vbo);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, vd);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, SEGMENTS * 2);
        gl.bindVertexArray(null);
      }

      // =====================================================================
      // PASS B: 5-SKILL CINEMATIC VFX OVERLAY + WHISKERS + CLOUDS
      // =====================================================================
      fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      fxCtx.clearRect(0, 0, vw, vh);

      // 1) Skill 4 (`vortex`): Radiant Celestial Dragon Pearl (Long Châu) at loop center
      if (skill === "vortex" && u > 0.18 && u < 0.82) {
        const pearlFade = Math.sin(((u - 0.18) / 0.64) * Math.PI);
        const px = flight.loopCx;
        const py = flight.loopCy - flight.loopRy * 0.65;
        const pRad = (24 + Math.sin(elapsed * 7) * 3.5) * scale;

        fxCtx.save();
        fxCtx.globalAlpha = pearlFade * 0.92;
        // Wide celestial aurora halo
        const halo = fxCtx.createRadialGradient(px, py, 0, px, py, pRad * 4.4);
        halo.addColorStop(0, "rgba(255, 255, 255, 0.95)");
        halo.addColorStop(0.2, "rgba(125, 211, 252, 0.72)");
        halo.addColorStop(0.55, "rgba(14, 165, 233, 0.25)");
        halo.addColorStop(1, "rgba(14, 165, 233, 0)");
        fxCtx.fillStyle = halo;
        fxCtx.beginPath();
        fxCtx.arc(px, py, pRad * 4.4, 0, Math.PI * 2);
        fxCtx.fill();

        // Spinning orbital celestial rings around the Dragon Pearl
        for (let r = 0; r < 2; r++) {
          fxCtx.save();
          fxCtx.translate(px, py);
          fxCtx.rotate(elapsed * (r === 0 ? 1.8 : -1.3) + r * 1.1);
          fxCtx.scale(1, 0.42);
          fxCtx.beginPath();
          fxCtx.arc(0, 0, pRad * (2.2 + r * 0.7), 0, Math.PI * 2);
          fxCtx.strokeStyle = isDark ? "rgba(186, 230, 253, 0.65)" : "rgba(2, 132, 199, 0.52)";
          fxCtx.lineWidth = 1.6 * scale;
          fxCtx.stroke();
          fxCtx.restore();
        }

        // Pure crystal pearl core
        const core = fxCtx.createRadialGradient(
          px - pRad * 0.25,
          py - pRad * 0.25,
          0,
          px,
          py,
          pRad
        );
        core.addColorStop(0, "#FFFFFF");
        core.addColorStop(0.5, "#BAE6FD");
        core.addColorStop(1, "#0EA5E9");
        fxCtx.fillStyle = core;
        fxCtx.beginPath();
        fxCtx.arc(px, py, pRad, 0, Math.PI * 2);
        fxCtx.fill();
        fxCtx.restore();
      }

      // 2) Particles (anime clouds, ice crystals, petals, breath shards, sparks)
      for (let i = 0; i < PARTICLE_POOL; i++) {
        const p = particles[i];
        if (!p.active) continue;
        const lifeT = p.age / p.life;
        const fade = Math.sin(lifeT * Math.PI);
        if (p.kind === "cloud") {
          const rad = p.size * (0.72 + lifeT * 0.9);
          const grad = fxCtx.createRadialGradient(p.x, p.y, 0, p.x, p.y, rad);
          if (isDark) {
            grad.addColorStop(0, `rgba(186, 230, 253, ${(0.24 * fade).toFixed(3)})`);
            grad.addColorStop(0.55, `rgba(56, 189, 248, ${(0.11 * fade).toFixed(3)})`);
            grad.addColorStop(1, "rgba(56, 189, 248, 0)");
          } else {
            grad.addColorStop(0, `rgba(255, 255, 255, ${(0.56 * fade).toFixed(3)})`);
            grad.addColorStop(0.55, `rgba(125, 211, 252, ${(0.22 * fade).toFixed(3)})`);
            grad.addColorStop(1, "rgba(56, 189, 248, 0)");
          }
          fxCtx.fillStyle = grad;
          fxCtx.beginPath();
          fxCtx.arc(p.x, p.y, rad, 0, Math.PI * 2);
          fxCtx.fill();
        } else if (p.kind === "crystal") {
          drawCrystalStar(fxCtx, p.x, p.y, p.size, p.rot, isDark, fade * 0.92);
        } else if (p.kind === "petal") {
          drawGlacialPetal(fxCtx, p.x, p.y, p.size, p.rot, isDark, fade * 0.88);
        } else if (p.kind === "shard") {
          fxCtx.save();
          fxCtx.translate(p.x, p.y);
          fxCtx.rotate(Math.atan2(p.vy, p.vx));
          fxCtx.globalAlpha *= fade * 0.9;
          fxCtx.fillStyle = isDark ? "#E0F2FE" : "#38BDF8";
          fxCtx.beginPath();
          fxCtx.moveTo(p.size * 1.9, 0);
          fxCtx.lineTo(0, -p.size * 0.35);
          fxCtx.lineTo(-p.size * 1.2, 0);
          fxCtx.lineTo(0, p.size * 0.35);
          fxCtx.closePath();
          fxCtx.fill();
          fxCtx.restore();
        } else if (p.kind === "spark") {
          fxCtx.fillStyle = isDark
            ? `rgba(224, 242, 254, ${(0.95 * fade).toFixed(3)})`
            : `rgba(2, 132, 199, ${(0.85 * fade).toFixed(3)})`;
          fxCtx.beginPath();
          fxCtx.arc(p.x, p.y, p.size * (1 - lifeT * 0.35), 0, Math.PI * 2);
          fxCtx.fill();
        } else {
          fxCtx.fillStyle = isDark
            ? `rgba(125, 211, 252, ${(0.72 * fade).toFixed(3)})`
            : `rgba(14, 165, 233, ${(0.64 * fade).toFixed(3)})`;
          fxCtx.beginPath();
          fxCtx.arc(p.x, p.y, p.size * (1 - lifeT * 0.3), 0, Math.PI * 2);
          fxCtx.fill();
        }
      }

      // 3) Expanding Water-Breathing Shockwave Rings (`flux` & `vortex`)
      for (let i = 0; i < SHOCKWAVE_POOL; i++) {
        const sw = shockwaves[i];
        if (!sw.active) continue;
        const t = sw.age / sw.life;
        const ease = 1 - Math.pow(1 - t, 3);
        const rad = 16 + ease * sw.maxRadius;
        const alpha = (1 - t) * (1 - t) * (isDark ? 0.78 : 0.65);

        fxCtx.save();
        fxCtx.globalAlpha = alpha;
        fxCtx.beginPath();
        fxCtx.arc(sw.x, sw.y, rad, 0, Math.PI * 2);
        fxCtx.strokeStyle = isDark ? "#7DD3FC" : "#0EA5E9";
        fxCtx.lineWidth = sw.thickness * (1 - t * 0.6);
        fxCtx.stroke();

        // Inner concentric ripple
        fxCtx.beginPath();
        fxCtx.arc(sw.x, sw.y, rad * 0.78, 0, Math.PI * 2);
        fxCtx.strokeStyle = "#E0F2FE";
        fxCtx.lineWidth = Math.max(1, sw.thickness * 0.45 * (1 - t * 0.6));
        fxCtx.stroke();
        fxCtx.restore();
      }

      // 4) Skill 2 (`breath`): Charging Jaw Orb -> Sweeping Glacial Azure Dragon Breath Beam!
      if (skill === "breath" && breathPhase > 0 && u < 1.0) {
        const charge = Math.min(1, breathPhase / 0.18);
        const fire =
          breathPhase > 0.15
            ? Math.sin(Math.min(1, (breathPhase - 0.15) / 0.85) * Math.PI)
            : 0;

        fxCtx.save();
        // Charging compressed glacial diamond orb inside roaring jaws
        const orbRad = (10 + charge * 15 + fire * 8 + Math.sin(elapsed * 28) * 2.5) * scale;
        const orbGrad = fxCtx.createRadialGradient(jawX, jawY, 0, jawX, jawY, orbRad * 2.2);
        orbGrad.addColorStop(0, "rgba(255, 255, 255, 0.98)");
        orbGrad.addColorStop(0.32, "rgba(186, 230, 253, 0.9)");
        orbGrad.addColorStop(0.65, "rgba(14, 165, 233, 0.48)");
        orbGrad.addColorStop(1, "rgba(14, 165, 233, 0)");
        fxCtx.fillStyle = orbGrad;
        fxCtx.beginPath();
        fxCtx.arc(jawX, jawY, orbRad * 2.2, 0, Math.PI * 2);
        fxCtx.fill();

        // Sweeping volumetric Glacial Dragon Breath Beam!
        if (fire > 0.02) {
          const beamLen = (340 + fire * 290) * scale;
          const halfSpread = (42 + fire * 48) * scale;
          fxCtx.save();
          fxCtx.translate(jawX, jawY);
          fxCtx.rotate(targetAngle);
          fxCtx.globalAlpha = Math.min(1, fire * 1.25) * 0.92;

          // Outer royal cerulean mist cone
          const coneGrad = fxCtx.createLinearGradient(0, 0, beamLen, 0);
          coneGrad.addColorStop(0, "rgba(224, 242, 254, 0.92)");
          coneGrad.addColorStop(0.25, "rgba(56, 189, 248, 0.72)");
          coneGrad.addColorStop(0.7, "rgba(14, 165, 233, 0.34)");
          coneGrad.addColorStop(1, "rgba(14, 165, 233, 0)");
          fxCtx.fillStyle = coneGrad;
          fxCtx.beginPath();
          fxCtx.moveTo(0, -6 * scale);
          fxCtx.quadraticCurveTo(beamLen * 0.45, -halfSpread * 0.72, beamLen, -halfSpread);
          fxCtx.lineTo(beamLen, halfSpread);
          fxCtx.quadraticCurveTo(beamLen * 0.45, halfSpread * 0.72, 0, 6 * scale);
          fxCtx.closePath();
          fxCtx.fill();

          // Brilliant pure ice-white central energy core
          const coreGrad = fxCtx.createLinearGradient(0, 0, beamLen * 0.86, 0);
          coreGrad.addColorStop(0, "rgba(255, 255, 255, 0.98)");
          coreGrad.addColorStop(0.4, "rgba(224, 242, 254, 0.82)");
          coreGrad.addColorStop(1, "rgba(125, 211, 252, 0)");
          fxCtx.fillStyle = coreGrad;
          fxCtx.beginPath();
          fxCtx.moveTo(0, -3.2 * scale);
          fxCtx.quadraticCurveTo(beamLen * 0.4, -halfSpread * 0.25, beamLen * 0.86, -halfSpread * 0.32);
          fxCtx.lineTo(beamLen * 0.86, halfSpread * 0.32);
          fxCtx.quadraticCurveTo(beamLen * 0.4, halfSpread * 0.25, 0, 3.2 * scale);
          fxCtx.closePath();
          fxCtx.fill();

          // Twin spiraling ice-plasma helix strands shooting down the beam!
          for (let h = 0; h < 2; h++) {
            fxCtx.beginPath();
            for (let s = 0; s <= 24; s++) {
              const st = s / 24;
              const bx = st * beamLen * 0.92;
              const by =
                Math.sin(st * 13 - elapsed * 24 + h * Math.PI) * (6 + st * halfSpread * 0.58);
              if (s === 0) fxCtx.moveTo(bx, by);
              else fxCtx.lineTo(bx, by);
            }
            fxCtx.strokeStyle = h === 0 ? "rgba(255, 255, 255, 0.82)" : "rgba(125, 211, 252, 0.72)";
            fxCtx.lineWidth = (h === 0 ? 2.2 : 1.6) * scale;
            fxCtx.lineCap = "round";
            fxCtx.stroke();
          }

          fxCtx.restore();
        }
        fxCtx.restore();
      }

      // 5) Skill 3 (`lightning`): Glowing Forked Azure Thunderbolts!
      for (let i = 0; i < BOLT_POOL; i++) {
        const b = bolts[i];
        if (!b.active || b.points.length < 2) continue;
        const t = b.age / b.life;
        const flash = (1 - t) * (0.75 + Math.sin(elapsed * 70 + i) * 0.25);

        const strokeChain = (pts: Array<{ x: number; y: number }>, wMul: number) => {
          fxCtx.beginPath();
          fxCtx.moveTo(pts[0].x, pts[0].y);
          for (let k = 1; k < pts.length; k++) fxCtx.lineTo(pts[k].x, pts[k].y);
          fxCtx.lineCap = "round";
          fxCtx.lineJoin = "round";

          // Outer electric azure aura glow
          fxCtx.strokeStyle = isDark
            ? `rgba(56, 189, 248, ${(0.72 * flash).toFixed(3)})`
            : `rgba(2, 132, 199, ${(0.62 * flash).toFixed(3)})`;
          fxCtx.lineWidth = b.width * 3.1 * wMul;
          fxCtx.stroke();

          // Crisp luminous ice-white bolt core
          fxCtx.strokeStyle = `rgba(240, 249, 255, ${(0.96 * flash).toFixed(3)})`;
          fxCtx.lineWidth = b.width * 1.05 * wMul;
          fxCtx.stroke();
        };

        strokeChain(b.points, 1.0);
        for (const br of b.branches) {
          strokeChain(br, 0.62);
        }
      }

      // 6) Flowing Water-Current Aura Ribbons, 3D Flux Helices, Whiskers & Eye Bloom
      if (u < 1.0 && masterAlpha > 0.02) {
        fxCtx.save();
        fxCtx.globalAlpha = masterAlpha;

        const drawAuraStream = (
          side: number,
          width: number,
          alpha: number,
          phase: number,
          freq: number,
          ampMul: number,
          brightCore: boolean
        ) => {
          fxCtx.beginPath();
          for (let i = 8; i < SEGMENTS; i++) {
            const n = spine[i];
            const nx = -Math.sin(n.angle);
            const ny = Math.cos(n.angle);
            const offset =
              Math.sin(elapsed * 7.5 - i * freq + phase) * (dragonH * ampMul) * side +
              side * dragonH * 0.12;
            const px = n.x + nx * offset;
            const py = n.y + ny * offset;
            if (i === 8) fxCtx.moveTo(px, py);
            else fxCtx.lineTo(px, py);
          }
          const g = fxCtx.createLinearGradient(
            spine[8].x,
            spine[8].y,
            spine[SEGMENTS - 1].x,
            spine[SEGMENTS - 1].y
          );
          g.addColorStop(0, "rgba(125, 211, 252, 0)");
          g.addColorStop(0.22, `rgba(14, 165, 233, ${alpha})`);
          g.addColorStop(0.65, `rgba(186, 230, 253, ${alpha * 0.95})`);
          g.addColorStop(1, "rgba(224, 242, 254, 0)");
          fxCtx.strokeStyle = g;
          fxCtx.lineWidth = width * scale;
          fxCtx.lineCap = "round";
          fxCtx.stroke();

          if (brightCore) {
            fxCtx.strokeStyle = `rgba(255, 255, 255, ${(alpha * 0.72).toFixed(3)})`;
            fxCtx.lineWidth = width * 0.42 * scale;
            fxCtx.stroke();
          }
        };

        if (skill === "flux") {
          // Skill 1 (`flux`): Triple interlocking Seisei Ruten Water-Breathing helices!
          drawAuraStream(1, 5.2, isDark ? 0.78 : 0.64, 0.0, 0.34, 0.48, true);
          drawAuraStream(-1, 4.4, isDark ? 0.72 : 0.56, 2.1, 0.34, 0.44, true);
          drawAuraStream(1, 3.0, isDark ? 0.58 : 0.45, 4.2, 0.42, 0.32, false);
        } else if (skill === "blossom") {
          // Skill 5 (`blossom`): Ethereal glacial aurora silk veil
          drawAuraStream(1, 4.2, isDark ? 0.48 : 0.36, 0.0, 0.24, 0.36, false);
          drawAuraStream(-1, 3.2, isDark ? 0.4 : 0.3, 2.6, 0.24, 0.32, false);
        } else {
          drawAuraStream(1, 2.8, isDark ? 0.46 : 0.34, 0.0, 0.28, 0.28, false);
          drawAuraStream(-1, 2.1, isDark ? 0.36 : 0.26, 2.4, 0.28, 0.24, false);
        }

        // Twin flowing silk calligraphy whiskers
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

        // Piercing luminous cyan eye spirit bloom
        const eyeNode = spine[5];
        const enx = Math.sin(eyeNode.angle) * bellySign;
        const eny = -Math.cos(eyeNode.angle) * bellySign;
        const ex = eyeNode.x + enx * (dragonH * 0.125);
        const ey = eyeNode.y + eny * (dragonH * 0.125);
        const eyeRad = (10 + skillPower * 7 + (flight.energized ? 4 : 0)) * scale;
        const eyeGrad = fxCtx.createRadialGradient(ex, ey, 0, ex, ey, eyeRad);
        eyeGrad.addColorStop(0, "rgba(255, 255, 255, 0.85)");
        eyeGrad.addColorStop(0.38, "rgba(56, 189, 248, 0.42)");
        eyeGrad.addColorStop(1, "rgba(56, 189, 248, 0)");
        fxCtx.fillStyle = eyeGrad;
        fxCtx.beginPath();
        fxCtx.arc(ex, ey, eyeRad, 0, Math.PI * 2);
        fxCtx.fill();

        fxCtx.restore();
      }

      if (u >= 1.0 && (!anyEffectAlive || u >= 1.16)) {
        stopFlightLoop();
        scheduleNextFlight();
        return;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    const onSummon: SummonListener = (opts) => {
      if (!enabledRef.current || prefersReduced()) return;
      if (!glState.ready) return;
      // Allow explicit skill cast to smoothly launch immediately (even interrupting an ambient patrol!)
      if (!flying || (opts?.skill && opts.skill !== "random")) {
        startFlight(opts);
      }
    };
    summonListeners.add(onSummon);

    // Graceful Welcome Glide shortly after opening Axiom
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
