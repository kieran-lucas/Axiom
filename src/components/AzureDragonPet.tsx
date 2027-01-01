import React, { useEffect, useRef } from "react";
import { useAppData, useTimer, useUiShell } from "@/context/AxiomContext";
import { playUiSound } from "@/lib/aaaFx";
import azureDragonUrl from "@/assets/azure-dragon.png";
import jadeDragonUrl from "@/assets/jade-dragon.png";

// ============================================================================
// 5 CONTINUOUS TWIN-DRAGON COMBAT PHASES (SONG LONG ĐẠI CHIẾN)
// Thủy Long (Azure Water-Ice Dragon) vs Bích Long (Jade Emerald Wind Dragon)
// ============================================================================
export type DragonSkillId =
  | "beam_clash"
  | "dogfight"
  | "pearl_clash"
  | "storm_barrage"
  | "dive_clash";

export interface DragonSkillMeta {
  id: DragonSkillId;
  numeral: string;
  name: string;
  subtitle: string;
  accent: string;
}

export const DRAGON_SKILLS: DragonSkillMeta[] = [
  {
    id: "beam_clash",
    numeral: "Chiêu I",
    name: "Song Long Đối Khí",
    subtitle: "Thủy Long & Bích Long đối đầu phun Long Tức Băng – Phong va chạm giữa trời",
    accent: "#38BDF8",
  },
  {
    id: "dogfight",
    numeral: "Chiêu II",
    name: "Song Long Quần Thảo",
    subtitle: "Quần thảo tốc độ cao, giao kích Lôi Đình lam & Thanh Phong Trảm ngọc bích",
    accent: "#10B981",
  },
  {
    id: "pearl_clash",
    numeral: "Chiêu III",
    name: "Song Long Tranh Châu",
    subtitle: "Lượn vòng Âm Dương 360° quanh Long Châu rực sáng & nổ sóng chấn động",
    accent: "#22D3EE",
  },
  {
    id: "storm_barrage",
    numeral: "Chiêu IV",
    name: "Lôi Phong Đại Chiến",
    subtitle: "Thủy Long giáng Thiên Lôi từ trên cao, Bích Long phản công lưỡi kiếm Cuồng Phong",
    accent: "#34D399",
  },
  {
    id: "dive_clash",
    numeral: "Chiêu V",
    name: "Phá Vân Đối Kích",
    subtitle: "Lao trực diện từ hai cực trời va chạm bùng nổ mưa Băng Tinh & Lá Ngọc",
    accent: "#60A5FA",
  },
];

// ============================================================================
// IMPERIAL DUEL CHANNEL (Trigger any combat phase on demand with zero re-renders)
// ============================================================================
export interface SummonDragonOpts {
  skill?: DragonSkillId | "random";
  energized?: boolean;
  withSound?: boolean;
}

type SummonListener = (opts?: SummonDragonOpts) => void;
const summonListeners = new Set<SummonListener>();

export function summonAzureDragon(opts?: SummonDragonOpts) {
  summonListeners.forEach((fn) => fn(opts));
}

// ============================================================================
// WEBGL2 DUAL-DRAGON SPINE-SKINNING & CONTINUOUS AERIAL COMBAT ENGINE
// ============================================================================
const SEGMENTS = 58;
const HEAD_RIGID_SEGS = 9;
const NECK_BLEND_SEGS = 5;
const WHISKER_NODES = 12;
const PARTICLE_POOL = 160;
const SHOCKWAVE_POOL = 10;
const BOLT_POOL = 14;
const PROJECTILE_POOL = 20;

const AZURE_SPINE_Y = 0.5738;
const JADE_SPINE_Y = 0.5604;

type ElementTone = "azure" | "jade" | "clash";

interface SpineNode {
  x: number;
  y: number;
  angle: number;
}

interface WhiskerNode {
  x: number;
  y: number;
}

interface DragonRig {
  tone: "azure" | "jade";
  spineYNorm: number;
  spine: SpineNode[];
  whiskerA: WhiskerNode[];
  whiskerB: WhiskerNode[];
  x: number;
  y: number;
  angle: number;
  speed: number;
  bellySign: number; // Smoothly rolls between +1 (rightward upright) and -1 (leftward upright)
  hitFlash: number;
  chargeGlow: number;
  swayPhase: number;
}

type ParticleKind = "cloud" | "spark" | "crystal" | "petal" | "shard";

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
  tone: ElementTone;
}

interface ShockwaveRing {
  active: boolean;
  x: number;
  y: number;
  maxRadius: number;
  age: number;
  life: number;
  thickness: number;
  tone: ElementTone;
}

interface LightningBolt {
  active: boolean;
  age: number;
  life: number;
  points: Array<{ x: number; y: number }>;
  branches: Array<Array<{ x: number; y: number }>>;
  width: number;
  tone: ElementTone;
}

interface Projectile {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  spin: number;
  size: number;
  age: number;
  life: number;
  kind: "wind_blade" | "ice_lance" | "jade_orb";
  owner: "azure" | "jade";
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
uniform float u_dark;
uniform vec3 u_elemColor;
uniform float u_chargeGlow;
uniform float u_hitFlash;
out vec4 outColor;
void main() {
  vec4 c = texture(u_tex, v_uv);
  if (c.a < 0.004) discard;

  float wave = sin(v_uv.x * 16.0 + u_time * 6.5) * 0.5 + 0.5;
  float shimmer = pow(wave, 4.5) * 0.13;
  float headCharge = smoothstep(0.70, 0.96, v_uv.x) * u_chargeGlow * 0.52;

  vec3 tint = u_elemColor * (shimmer + u_dark * 0.065 + headCharge);
  vec3 impact = vec3(0.95, 1.0, 1.0) * (u_hitFlash * 0.65);

  vec3 rgb = min(c.rgb + (tint + impact) * c.a, vec3(c.a));
  outColor = vec4(rgb * u_alpha, c.a * u_alpha);
}
`;

interface GlDualState {
  gl: WebGL2RenderingContext;
  program: WebGLProgram;
  vao: WebGLVertexArrayObject;
  vbo: WebGLBuffer;
  azureTex: WebGLTexture;
  jadeTex: WebGLTexture;
  azureW: number;
  azureH: number;
  jadeW: number;
  jadeH: number;
  azureReady: boolean;
  jadeReady: boolean;
  uRes: WebGLUniformLocation | null;
  uAlpha: WebGLUniformLocation | null;
  uTime: WebGLUniformLocation | null;
  uDark: WebGLUniformLocation | null;
  uElemColor: WebGLUniformLocation | null;
  uChargeGlow: WebGLUniformLocation | null;
  uHitFlash: WebGLUniformLocation | null;
  vertexData: Float32Array;
}

function initWebGlDualDragons(
  canvas: HTMLCanvasElement,
  onBothReady: () => void
): { state: GlDualState | null; dispose: () => void } {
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
  const azureTex = gl.createTexture();
  const jadeTex = gl.createTexture();
  if (!vao || !vbo || !azureTex || !jadeTex) return { state: null, dispose: () => {} };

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

  const state: GlDualState = {
    gl,
    program,
    vao,
    vbo,
    azureTex,
    jadeTex,
    azureW: 1440,
    azureH: 296,
    jadeW: 1440,
    jadeH: 326,
    azureReady: false,
    jadeReady: false,
    uRes: gl.getUniformLocation(program, "u_resolution"),
    uAlpha: gl.getUniformLocation(program, "u_alpha"),
    uTime: gl.getUniformLocation(program, "u_time"),
    uDark: gl.getUniformLocation(program, "u_dark"),
    uElemColor: gl.getUniformLocation(program, "u_elemColor"),
    uChargeGlow: gl.getUniformLocation(program, "u_chargeGlow"),
    uHitFlash: gl.getUniformLocation(program, "u_hitFlash"),
    vertexData,
  };

  let disposed = false;

  const uploadTexture = (tex: WebGLTexture, img: HTMLImageElement) => {
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
  };

  const checkReady = () => {
    if (!disposed && state.azureReady && state.jadeReady) {
      onBothReady();
    }
  };

  const imgAzure = new Image();
  imgAzure.decoding = "async";
  imgAzure.onload = () => {
    if (disposed) return;
    state.azureW = imgAzure.naturalWidth || 1440;
    state.azureH = imgAzure.naturalHeight || 296;
    uploadTexture(azureTex, imgAzure);
    state.azureReady = true;
    checkReady();
  };
  imgAzure.src = azureDragonUrl;

  const imgJade = new Image();
  imgJade.decoding = "async";
  imgJade.onload = () => {
    if (disposed) return;
    state.jadeW = imgJade.naturalWidth || 1440;
    state.jadeH = imgJade.naturalHeight || 326;
    uploadTexture(jadeTex, imgJade);
    state.jadeReady = true;
    checkReady();
  };
  imgJade.src = jadeDragonUrl;

  const dispose = () => {
    disposed = true;
    gl.deleteTexture(azureTex);
    gl.deleteTexture(jadeTex);
    gl.deleteBuffer(vbo);
    gl.deleteVertexArray(vao);
    gl.deleteProgram(program);
  };

  return { state, dispose };
}

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function createRig(
  tone: "azure" | "jade",
  spineYNorm: number,
  startX: number,
  startY: number,
  initAngle: number,
  segLen: number
): DragonRig {
  const spine: SpineNode[] = Array.from({ length: SEGMENTS }, (_, i) => ({
    x: startX - Math.cos(initAngle) * segLen * i,
    y: startY - Math.sin(initAngle) * segLen * i,
    angle: initAngle,
  }));
  const whiskerA: WhiskerNode[] = Array.from({ length: WHISKER_NODES }, (_, k) => ({
    x: startX - Math.cos(initAngle) * k * 8,
    y: startY - Math.sin(initAngle) * k * 8,
  }));
  const whiskerB: WhiskerNode[] = Array.from({ length: WHISKER_NODES }, (_, k) => ({
    x: startX - Math.cos(initAngle) * k * 8,
    y: startY - Math.sin(initAngle) * k * 8,
  }));
  return {
    tone,
    spineYNorm,
    spine,
    whiskerA,
    whiskerB,
    x: startX,
    y: startY,
    angle: initAngle,
    speed: 320,
    bellySign: Math.cos(initAngle) >= 0 ? 1 : -1,
    hitFlash: 0,
    chargeGlow: 0,
    swayPhase: tone === "azure" ? 0 : Math.PI,
  };
}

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
    pts.push({ x: x0 + dx * t + nx * off, y: y0 + dy * t + ny * off });
  }
  pts.push({ x: x1, y: y1 });
  return pts;
}

function drawCrystalStar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  rot: number,
  tone: ElementTone,
  isDark: boolean,
  alpha: number
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.globalAlpha *= alpha;
  ctx.strokeStyle =
    tone === "jade"
      ? isDark
        ? "#A7F3D0"
        : "#059669"
      : isDark
        ? "#E0F2FE"
        : "#0284C7";
  ctx.lineWidth = Math.max(1, radius * 0.18);
  ctx.lineCap = "round";
  for (let k = 0; k < 3; k++) {
    const a = (k * Math.PI) / 3;
    ctx.beginPath();
    ctx.moveTo(-Math.cos(a) * radius, -Math.sin(a) * radius);
    ctx.lineTo(Math.cos(a) * radius, Math.sin(a) * radius);
    ctx.stroke();
  }
  ctx.fillStyle = "#FFFFFF";
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.28, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawElementalPetal(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  rot: number,
  tone: ElementTone,
  isDark: boolean,
  alpha: number
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.globalAlpha *= alpha;
  const grad = ctx.createLinearGradient(-size, 0, size, 0);
  if (tone === "jade") {
    grad.addColorStop(0, isDark ? "rgba(16, 185, 129, 0.92)" : "rgba(5, 150, 105, 0.88)");
    grad.addColorStop(0.55, "rgba(110, 231, 183, 0.95)");
    grad.addColorStop(1, "rgba(240, 253, 244, 0.96)");
  } else {
    grad.addColorStop(0, isDark ? "rgba(56, 189, 248, 0.92)" : "rgba(14, 165, 233, 0.88)");
    grad.addColorStop(0.55, "rgba(186, 230, 253, 0.95)");
    grad.addColorStop(1, "rgba(240, 249, 255, 0.96)");
  }
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(-size, 0);
  ctx.quadraticCurveTo(0, -size * 0.58, size, 0);
  ctx.quadraticCurveTo(0, size * 0.52, -size, 0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawBreathBeam(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  power: number,
  scale: number,
  elapsed: number,
  tone: "azure" | "jade"
) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy);
  if (len < 12 || power <= 0.02) return;
  const ang = Math.atan2(dy, dx);
  const spread = (24 + power * 28) * scale;

  ctx.save();
  ctx.translate(x0, y0);
  ctx.rotate(ang);
  ctx.globalAlpha = Math.min(1, power * 1.2) * 0.93;

  const cone = ctx.createLinearGradient(0, 0, len, 0);
  if (tone === "azure") {
    cone.addColorStop(0, "rgba(224, 242, 254, 0.95)");
    cone.addColorStop(0.35, "rgba(56, 189, 248, 0.78)");
    cone.addColorStop(1, "rgba(14, 165, 233, 0.56)");
  } else {
    cone.addColorStop(0, "rgba(236, 253, 245, 0.95)");
    cone.addColorStop(0.35, "rgba(52, 211, 153, 0.78)");
    cone.addColorStop(1, "rgba(5, 150, 105, 0.56)");
  }

  ctx.fillStyle = cone;
  ctx.beginPath();
  ctx.moveTo(0, -5.5 * scale);
  ctx.quadraticCurveTo(len * 0.5, -spread * 0.65, len, -spread);
  ctx.lineTo(len, spread);
  ctx.quadraticCurveTo(len * 0.5, spread * 0.65, 0, 5.5 * scale);
  ctx.closePath();
  ctx.fill();

  // Pure incandescent core beam
  const core = ctx.createLinearGradient(0, 0, len, 0);
  core.addColorStop(0, "rgba(255, 255, 255, 0.98)");
  core.addColorStop(0.65, tone === "azure" ? "rgba(224, 242, 254, 0.88)" : "rgba(209, 250, 229, 0.88)");
  core.addColorStop(1, "rgba(255, 255, 255, 0.72)");
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.moveTo(0, -3 * scale);
  ctx.lineTo(len, -spread * 0.34);
  ctx.lineTo(len, spread * 0.34);
  ctx.lineTo(0, 3 * scale);
  ctx.closePath();
  ctx.fill();

  // Spiraling elemental plasma helixes shooting down the beam
  for (let h = 0; h < 2; h++) {
    ctx.beginPath();
    for (let s = 0; s <= 22; s++) {
      const st = s / 22;
      const bx = st * len;
      const by = Math.sin(st * 12 - elapsed * 26 + h * Math.PI) * (5 + st * spread * 0.62);
      if (s === 0) ctx.moveTo(bx, by);
      else ctx.lineTo(bx, by);
    }
    ctx.strokeStyle =
      h === 0
        ? "rgba(255, 255, 255, 0.86)"
        : tone === "azure"
          ? "rgba(125, 211, 252, 0.78)"
          : "rgba(110, 231, 183, 0.78)";
    ctx.lineWidth = (h === 0 ? 2.2 : 1.6) * scale;
    ctx.lineCap = "round";
    ctx.stroke();
  }

  ctx.restore();
}

const PHASE_ORDER: DragonSkillId[] = [
  "beam_clash",
  "dogfight",
  "pearl_clash",
  "storm_barrage",
  "dive_clash",
];

function phaseDuration(p: DragonSkillId): number {
  switch (p) {
    case "beam_clash":
      return 8.6;
    case "dogfight":
      return 9.2;
    case "pearl_clash":
      return 9.0;
    case "storm_barrage":
      return 8.8;
    case "dive_clash":
      return 8.4;
  }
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

  // Milestone trigger: Starting focus session unleashes Song Long Đối Khí!
  useEffect(() => {
    const cur = timer?.status ?? "idle";
    if (cur === "running" && prevTimerStatusRef.current !== "running") {
      if (enabledRef.current && !focusModeRef.current) {
        summonAzureDragon({ skill: "beam_clash", energized: true, withSound: false });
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

    let rafId = 0;
    let running = false;
    let globalTime = 0;
    let phaseTime = 0;
    let phaseIdx = 0;
    let currentPhase: DragonSkillId = "beam_clash";
    let phaseDur = phaseDuration(currentPhase);
    let lastPerf = 0;
    let particleAcc = 0;
    let lightningAcc = 0;
    let projectileAcc = 0;
    let clashCooldown = 0;
    let beamEndBoomFired = false;
    let pearlPulseTimer = 0;

    const dragonLen = () => Math.max(410, Math.min(540, vw * 0.315));
    const initLen = dragonLen();
    const initSeg = initLen / (SEGMENTS - 1);

    const azure = createRig("azure", AZURE_SPINE_Y, -120, vh * 0.25, 0, initSeg);
    const jade = createRig("jade", JADE_SPINE_Y, vw + 120, vh * 0.25, Math.PI, initSeg);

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
      tone: "azure",
    }));
    const shockwaves: ShockwaveRing[] = Array.from({ length: SHOCKWAVE_POOL }, () => ({
      active: false,
      x: 0,
      y: 0,
      maxRadius: 160,
      age: 0,
      life: 1,
      thickness: 3,
      tone: "clash",
    }));
    const bolts: LightningBolt[] = Array.from({ length: BOLT_POOL }, () => ({
      active: false,
      age: 0,
      life: 0.2,
      points: [],
      branches: [],
      width: 2,
      tone: "azure",
    }));
    const projectiles: Projectile[] = Array.from({ length: PROJECTILE_POOL }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      angle: 0,
      spin: 0,
      size: 16,
      age: 0,
      life: 1.5,
      kind: "wind_blade",
      owner: "jade",
    }));

    const spawnParticle = (
      x: number,
      y: number,
      vx: number,
      vy: number,
      size: number,
      life: number,
      kind: ParticleKind,
      tone: ElementTone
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
          p.vrot = (Math.random() - 0.5) * 4.2;
          p.age = 0;
          p.life = life;
          p.kind = kind;
          p.tone = tone;
          return;
        }
      }
    };

    const spawnShockwave = (
      x: number,
      y: number,
      maxRadius: number,
      life: number,
      thickness: number,
      tone: ElementTone
    ) => {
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
          sw.tone = tone;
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
      tone: ElementTone,
      withBranches: boolean
    ) => {
      for (let i = 0; i < BOLT_POOL; i++) {
        const b = bolts[i];
        if (!b.active) {
          b.active = true;
          b.age = 0;
          b.life = 0.14 + Math.random() * 0.14;
          b.width = width;
          b.tone = tone;
          b.points = buildJaggedPolyline(x0, y0, x1, y1, 8, jitter);
          b.branches = [];
          if (withBranches && b.points.length > 4) {
            const cnt = 1 + Math.floor(Math.random() * 2);
            for (let k = 0; k < cnt; k++) {
              const bp = b.points[2 + Math.floor(Math.random() * (b.points.length - 4))];
              const ang =
                Math.atan2(y1 - y0, x1 - x0) +
                (Math.random() < 0.5 ? 1 : -1) * (0.45 + Math.random() * 0.55);
              const blen = 34 + Math.random() * 54;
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

    const spawnProjectile = (
      x: number,
      y: number,
      vx: number,
      vy: number,
      size: number,
      kind: Projectile["kind"],
      owner: "azure" | "jade"
    ) => {
      for (let i = 0; i < PROJECTILE_POOL; i++) {
        const pr = projectiles[i];
        if (!pr.active) {
          pr.active = true;
          pr.x = x;
          pr.y = y;
          pr.vx = vx;
          pr.vy = vy;
          pr.angle = Math.atan2(vy, vx);
          pr.spin = kind === "wind_blade" ? 13 : 0;
          pr.size = size;
          pr.age = 0;
          pr.life = 1.65;
          pr.kind = kind;
          pr.owner = owner;
          return;
        }
      }
    };

    const triggerClashExplosion = (cx: number, cy: number, scale: number, intensity = 1.0) => {
      spawnShockwave(cx, cy, 210 * scale * intensity, 0.9, 3.6 * scale, "azure");
      spawnShockwave(cx, cy, 165 * scale * intensity, 0.78, 2.8 * scale, "jade");
      for (let k = 0; k < 4; k++) {
        const a = Math.random() * Math.PI * 2;
        const r = (75 + Math.random() * 95) * scale * intensity;
        spawnLightning(
          cx,
          cy,
          cx + Math.cos(a) * r,
          cy + Math.sin(a) * r,
          2.2 * scale,
          22 * scale,
          k % 2 === 0 ? "azure" : "jade",
          true
        );
      }
      const burstCount = Math.round(18 * intensity);
      for (let k = 0; k < burstCount; k++) {
        const a = Math.random() * Math.PI * 2;
        const spd = (95 + Math.random() * 230) * scale;
        const isAzure = k % 2 === 0;
        spawnParticle(
          cx,
          cy,
          Math.cos(a) * spd,
          Math.sin(a) * spd,
          (4.2 + Math.random() * 5.2) * scale,
          0.75 + Math.random() * 0.75,
          k % 3 === 0 ? "crystal" : k % 3 === 1 ? "petal" : "shard",
          isAzure ? "azure" : "jade"
        );
      }
    };

    const setPhase = (next: DragonSkillId, withSound = false) => {
      currentPhase = next;
      phaseDur = phaseDuration(next);
      phaseTime = 0;
      beamEndBoomFired = false;
      pearlPulseTimer = 0;
      const idx = PHASE_ORDER.indexOf(next);
      if (idx >= 0) phaseIdx = idx;
      if (withSound) {
        if (next === "beam_clash") playUiSound("dragon_breath");
        else if (next === "pearl_clash") playUiSound("dragon_vortex");
        else if (next === "storm_barrage") playUiSound("dragon_lightning");
        else if (next === "dive_clash") playUiSound("dragon_clash");
        else playUiSound("dragon_flux");
      }
    };

    let glState: GlDualState | null = null;
    const { state: createdGl, dispose: disposeGl } = initWebGlDualDragons(glCanvas, () => {
      if (enabledRef.current && !focusModeRef.current && !prefersReduced() && !running) {
        startContinuousDuel();
      }
    });
    glState = createdGl;

    if (!glState) {
      window.removeEventListener("resize", resize);
      return;
    }

    const clearBoth = () => {
      if (!glState) return;
      const gl = glState.gl;
      gl.viewport(0, 0, glCanvas.width, glCanvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      fxCtx.setTransform(1, 0, 0, 1, 0, 0);
      fxCtx.clearRect(0, 0, fxCanvas.width, fxCanvas.height);
    };

    const stopDuelLoop = () => {
      running = false;
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      clearBoth();
    };

    const steerDragon = (
      rig: DragonRig,
      tx: number,
      ty: number,
      desiredSpeed: number,
      turnRate: number,
      dt: number,
      segLen: number,
      scale: number,
      forcedAimAngle?: number
    ) => {
      const dx = tx - rig.x;
      const dy = ty - rig.y;
      const dist = Math.hypot(dx, dy);

      if (forcedAimAngle !== undefined && dist < 95 * scale) {
        // Hover-standoff pose (for Beam Clash!): gently hold position while locking fierce gaze on rival
        rig.x += dx * Math.min(1, dt * 4.5);
        rig.y += dy * Math.min(1, dt * 4.5);
        const diff = wrapAngle(forcedAimAngle - rig.angle);
        rig.angle = wrapAngle(rig.angle + diff * Math.min(1, dt * 6.5));
        rig.speed += (140 - rig.speed) * Math.min(1, dt * 5);
      } else {
        const wantAng = Math.atan2(dy, dx);
        const diff = wrapAngle(wantAng - rig.angle);
        const maxTurn = turnRate * dt;
        rig.angle = wrapAngle(rig.angle + Math.max(-maxTurn, Math.min(maxTurn, diff)));
        const spd = desiredSpeed * (dist < 140 ? 0.65 + (dist / 140) * 0.35 : 1);
        rig.speed += (spd - rig.speed) * Math.min(1, dt * 5);
        rig.x += Math.cos(rig.angle) * rig.speed * dt;
        rig.y += Math.sin(rig.angle) * rig.speed * dt;
      }

      // Smooth 3D banking roll when crossing horizontal direction (never snaps or turns upside down!)
      const wantBelly = Math.cos(rig.angle) >= 0 ? 1 : -1;
      rig.bellySign += (wantBelly - rig.bellySign) * Math.min(1, dt * 9.5);
      if (Math.abs(rig.bellySign) < 0.16) {
        rig.bellySign = rig.bellySign >= 0 ? 0.16 : -0.16;
      }

      // Decay flashes
      rig.hitFlash = Math.max(0, rig.hitFlash - dt * 2.4);

      // Update rigid-skull + articulated IK spine
      const cosH = Math.cos(rig.angle);
      const sinH = Math.sin(rig.angle);
      rig.spine[0].x = rig.x;
      rig.spine[0].y = rig.y;
      rig.spine[0].angle = rig.angle;

      for (let i = 1; i < SEGMENTS; i++) {
        const prev = rig.spine[i - 1];
        const cur = rig.spine[i];
        if (i <= HEAD_RIGID_SEGS) {
          cur.x = rig.x - cosH * segLen * i;
          cur.y = rig.y - sinH * segLen * i;
          cur.angle = rig.angle;
        } else {
          const vx = prev.x - cur.x;
          const vy = prev.y - cur.y;
          let ang = Math.atan2(vy, vx);
          if (i <= HEAD_RIGID_SEGS + NECK_BLEND_SEGS) {
            const blend = 1 - (i - HEAD_RIGID_SEGS) / (NECK_BLEND_SEGS + 1);
            ang = wrapAngle(ang + wrapAngle(rig.angle - ang) * blend * 0.48);
          }
          const bodyFrac = (i - HEAD_RIGID_SEGS) / (SEGMENTS - HEAD_RIGID_SEGS);
          // Even while hovering in Beam Clash, body undulates sinuously in mid-air!
          const hoverPush = forcedAimAngle !== undefined ? 1.85 : 1.0;
          const sway =
            Math.sin(globalTime * 6.8 + rig.swayPhase - i * 0.27) *
            (0.32 + bodyFrac * bodyFrac * 1.45) *
            hoverPush *
            scale *
            dt *
            16;
          // During hover standoff, keep body gently streaming backward behind head
          const pullBackX = forcedAimAngle !== undefined ? -cosH * segLen * 0.14 : 0;
          const pullBackY = forcedAimAngle !== undefined ? -sinH * segLen * 0.14 : 0;
          cur.x = prev.x - Math.cos(ang) * segLen - Math.sin(ang) * sway + pullBackX;
          cur.y = prev.y - Math.sin(ang) * segLen + Math.cos(ang) * sway + pullBackY;
          // Re-enforce exact segment spacing
          const rx = prev.x - cur.x;
          const ry = prev.y - cur.y;
          const rAng = Math.atan2(ry, rx);
          cur.x = prev.x - Math.cos(rAng) * segLen;
          cur.y = prev.y - Math.sin(rAng) * segLen;
          cur.angle = rAng;
        }
      }

      // Aerodynamic backward slipstream silk whiskers
      const dragonH = (segLen * (SEGMENTS - 1)) * 0.21;
      const headMid = rig.spine[2];
      const upX = Math.sin(headMid.angle) * rig.bellySign;
      const upY = -Math.cos(headMid.angle) * rig.bellySign;
      const updateWhisker = (
        chain: WhiskerNode[],
        ax: number,
        ay: number,
        phaseOff: number,
        segW: number,
        lift: number
      ) => {
        chain[0].x = ax;
        chain[0].y = ay;
        const backX = -cosH;
        const backY = -sinH;
        for (let k = 1; k < WHISKER_NODES; k++) {
          const p = chain[k - 1];
          const c = chain[k];
          const frac = k / WHISKER_NODES;
          const wave =
            Math.sin(globalTime * 6.8 + rig.swayPhase - k * 0.46 + phaseOff) *
            (1.1 + frac * 3.6) *
            scale;
          const txW = p.x + backX * segW + upX * (lift * 1.4 * scale + wave);
          const tyW = p.y + backY * segW + upY * (lift * 1.4 * scale + wave);
          const lx = c.x + (txW - c.x) * Math.min(1, dt * 16);
          const ly = c.y + (tyW - c.y) * Math.min(1, dt * 16);
          const ang = Math.atan2(ly - p.y, lx - p.x);
          c.x = p.x + Math.cos(ang) * segW;
          c.y = p.y + Math.sin(ang) * segW;
        }
      };
      updateWhisker(
        rig.whiskerA,
        headMid.x + upX * (dragonH * 0.045),
        headMid.y + upY * (dragonH * 0.045),
        0,
        8.6 * scale,
        1
      );
      updateWhisker(
        rig.whiskerB,
        headMid.x + upX * (dragonH * 0.01),
        headMid.y + upY * (dragonH * 0.01),
        2.1,
        7.8 * scale,
        -0.7
      );
    };

    const drawDragonWebGl = (
      rig: DragonRig,
      tex: WebGLTexture,
      texW: number,
      texH: number,
      dLen: number,
      isDark: boolean
    ) => {
      if (!glState) return;
      const gl = glState.gl;
      const dH = dLen * (texH / texW);
      const topExt = rig.spineYNorm * dH;
      const botExt = (1 - rig.spineYNorm) * dH;
      const cosH = Math.cos(rig.angle);
      const sinH = Math.sin(rig.angle);
      const vd = glState.vertexData;

      for (let i = 0; i < SEGMENTS; i++) {
        const n = rig.spine[i];
        let tx: number;
        let ty: number;
        if (i <= HEAD_RIGID_SEGS) {
          tx = cosH;
          ty = sinH;
        } else if (i < SEGMENTS - 1) {
          tx = rig.spine[i - 1].x - rig.spine[i + 1].x;
          ty = rig.spine[i - 1].y - rig.spine[i + 1].y;
          const l = Math.hypot(tx, ty) || 1;
          tx /= l;
          ty /= l;
        } else {
          tx = Math.cos(n.angle);
          ty = Math.sin(n.angle);
        }

        const bnx = -ty * rig.bellySign;
        const bny = tx * rig.bellySign;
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
      gl.uniform1f(glState.uAlpha, 0.95);
      gl.uniform1f(glState.uTime, globalTime);
      gl.uniform1f(glState.uDark, isDark ? 1.0 : 0.0);
      if (rig.tone === "azure") {
        gl.uniform3f(glState.uElemColor, 0.36, 0.84, 1.0);
      } else {
        gl.uniform3f(glState.uElemColor, 0.24, 0.96, 0.66);
      }
      gl.uniform1f(glState.uChargeGlow, rig.chargeGlow);
      gl.uniform1f(glState.uHitFlash, rig.hitFlash);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.bindVertexArray(glState.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, glState.vbo);
      gl.bufferSubData(glState.gl.ARRAY_BUFFER, 0, vd);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, SEGMENTS * 2);
      gl.bindVertexArray(null);
    };

    const tick = (now: number) => {
      if (!running || !glState) return;
      if (!enabledRef.current || focusModeRef.current || prefersReduced()) {
        stopDuelLoop();
        return;
      }

      const dt = Math.min(0.045, Math.max(0.001, (now - lastPerf) / 1000));
      lastPerf = now;

      if (document.visibilityState !== "visible") {
        rafId = window.requestAnimationFrame(tick);
        return;
      }

      globalTime += dt;
      phaseTime += dt;
      clashCooldown = Math.max(0, clashCooldown - dt);

      // Advance smoothly to next aerial combat phase when duration finishes
      if (phaseTime >= phaseDur) {
        phaseIdx = (phaseIdx + 1) % PHASE_ORDER.length;
        setPhase(PHASE_ORDER[phaseIdx], false);
      }

      const u = Math.min(1, phaseTime / phaseDur);
      const dLen = dragonLen();
      const scale = dLen / 500;
      const segLen = dLen / (SEGMENTS - 1);
      const skyCx = vw * 0.54;
      const skyCy = vh * 0.27;

      // =====================================================================
      // 1) CONTINUOUS COMBAT CHOREOGRAPHY FOR BOTH DRAGONS
      // =====================================================================
      let beamFirePower = 0;
      let beamChargePower = 0;
      let beamClashX = skyCx;
      let beamClashY = skyCy;
      let pearlVisible = 0;
      const pearlX = skyCx;
      const pearlY = vh * 0.28;

      if (currentPhase === "beam_clash") {
        // Face-to-face mid-air standoff across the upper sky!
        const leftX = Math.max(vw * 0.27, 290);
        const rightX = Math.min(vw * 0.81, vw - 160);
        const hoverY = vh * 0.24 + Math.sin(globalTime * 2.1) * 18;
        const hoverY2 = vh * 0.24 + Math.sin(globalTime * 2.1 + 1.4) * 18;

        const readyToBeam =
          Math.hypot(azure.x - leftX, azure.y - hoverY) < 160 &&
          Math.hypot(jade.x - rightX, jade.y - hoverY2) < 160;

        beamChargePower = readyToBeam && u > 0.14 && u < 0.88 ? Math.min(1, (u - 0.14) * 6) : 0;
        beamFirePower =
          readyToBeam && u > 0.26 && u < 0.86
            ? Math.sin(((u - 0.26) / 0.6) * Math.PI)
            : 0;

        azure.chargeGlow = Math.max(beamChargePower, beamFirePower);
        jade.chargeGlow = Math.max(beamChargePower, beamFirePower);

        const aimAzure = Math.atan2(jade.y - azure.y, jade.x - azure.x);
        const aimJade = Math.atan2(azure.y - jade.y, azure.x - jade.x);
        steerDragon(azure, leftX, hoverY, 460 * scale, 4.4, dt, segLen, scale, aimAzure);
        steerDragon(jade, rightX, hoverY2, 460 * scale, 4.4, dt, segLen, scale, aimJade);

        // Dynamic beam struggle midpoint wrestling back and forth!
        const tug = Math.sin(globalTime * 3.8) * 0.11 + Math.sin(globalTime * 7.2) * 0.04;
        beamClashX = azure.x + (jade.x - azure.x) * (0.5 + tug);
        beamClashY = azure.y + (jade.y - azure.y) * (0.5 + tug);

        if (beamFirePower > 0.18) {
          lightningAcc += dt * 11;
          while (lightningAcc >= 1) {
            lightningAcc -= 1;
            const ang = Math.random() * Math.PI * 2;
            const r = (55 + Math.random() * 85) * scale;
            spawnLightning(
              beamClashX,
              beamClashY,
              beamClashX + Math.cos(ang) * r,
              beamClashY + Math.sin(ang) * r,
              2.2 * scale,
              18 * scale,
              Math.random() < 0.5 ? "azure" : "jade",
              true
            );
          }
          pearlPulseTimer += dt;
          if (pearlPulseTimer > 0.55) {
            pearlPulseTimer = 0;
            spawnShockwave(
              beamClashX,
              beamClashY,
              145 * scale,
              0.68,
              2.8 * scale,
              Math.random() < 0.5 ? "azure" : "jade"
            );
          }
        }
        if (!beamEndBoomFired && u >= 0.84 && readyToBeam) {
          beamEndBoomFired = true;
          azure.hitFlash = 0.85;
          jade.hitFlash = 0.85;
          triggerClashExplosion(beamClashX, beamClashY, scale, 1.25);
        }
      } else if (currentPhase === "dogfight") {
        // High-speed figure-8 intertwining dogfight!
        azure.chargeGlow = 0.28;
        jade.chargeGlow = 0.28;
        const tA = globalTime * 0.92;
        const tJ = globalTime * 0.92 + Math.PI * 0.85;
        const ax = vw * 0.53 + Math.sin(tA) * (vw * 0.36);
        const ay = vh * 0.28 + Math.sin(tA * 2.0) * (vh * 0.16);
        const jx = vw * 0.53 + Math.sin(tJ) * (vw * 0.36);
        const jy = vh * 0.30 + Math.cos(tJ * 1.9) * (vh * 0.17);
        steerDragon(azure, ax, ay, 430 * scale, 3.8, dt, segLen, scale);
        steerDragon(jade, jx, jy, 440 * scale, 3.9, dt, segLen, scale);

        // Trade elemental projectiles mid-dogfight!
        projectileAcc += dt * 2.4;
        while (projectileAcc >= 1) {
          projectileAcc -= 1;
          const shooter = Math.random() < 0.5 ? azure : jade;
          const target = shooter === azure ? jade : azure;
          const ang = Math.atan2(target.y - shooter.y, target.x - shooter.x);
          const spd = 560 * scale;
          spawnProjectile(
            shooter.x + Math.cos(ang) * 20,
            shooter.y + Math.sin(ang) * 20,
            Math.cos(ang) * spd,
            Math.sin(ang) * spd,
            (shooter === jade ? 20 : 17) * scale,
            shooter === jade ? "wind_blade" : "ice_lance",
            shooter.tone
          );
        }
      } else if (currentPhase === "pearl_clash") {
        // Yin-Yang 180-degree double spiral orbiting the glowing Celestial Pearl!
        pearlVisible = Math.sin(u * Math.PI);
        azure.chargeGlow = 0.45 * pearlVisible;
        jade.chargeGlow = 0.45 * pearlVisible;
        const rx = Math.max(210, Math.min(310, vw * 0.19));
        const ry = Math.max(125, Math.min(185, vh * 0.165));
        const orbitAng = globalTime * 1.85;
        const ax = pearlX + Math.cos(orbitAng) * rx;
        const ay = pearlY + Math.sin(orbitAng) * ry;
        const jx = pearlX + Math.cos(orbitAng + Math.PI) * rx;
        const jy = pearlY + Math.sin(orbitAng + Math.PI) * ry;
        steerDragon(azure, ax, ay, 460 * scale, 4.6, dt, segLen, scale);
        steerDragon(jade, jx, jy, 460 * scale, 4.6, dt, segLen, scale);

        pearlPulseTimer += dt;
        if (pearlPulseTimer > 1.15 && pearlVisible > 0.35) {
          pearlPulseTimer = 0;
          spawnShockwave(pearlX, pearlY, 230 * scale, 1.0, 3.0 * scale, "azure");
          spawnShockwave(pearlX, pearlY, 175 * scale, 0.85, 2.4 * scale, "jade");
          spawnLightning(azure.x, azure.y, pearlX, pearlY, 2.0 * scale, 22 * scale, "azure", false);
          spawnLightning(jade.x, jade.y, pearlX, pearlY, 2.0 * scale, 22 * scale, "jade", false);
        }
      } else if (currentPhase === "storm_barrage") {
        // Azure commands high sky raining Azure Lightning; Jade weaves below firing Jade Wind Blades!
        azure.chargeGlow = 0.55;
        jade.chargeGlow = 0.55;
        const ax = vw * 0.53 + Math.sin(globalTime * 0.95) * (vw * 0.34);
        const ay = vh * 0.15 + Math.cos(globalTime * 2.1) * 26;
        const jx = vw * 0.53 - Math.sin(globalTime * 1.08) * (vw * 0.34);
        const jy = vh * 0.42 + Math.sin(globalTime * 2.4) * 30;
        steerDragon(azure, ax, ay, 410 * scale, 3.6, dt, segLen, scale);
        steerDragon(jade, jx, jy, 425 * scale, 3.8, dt, segLen, scale);

        lightningAcc += dt * 4.5;
        while (lightningAcc >= 1) {
          lightningAcc -= 1;
          spawnLightning(
            azure.x,
            azure.y,
            jade.x + (Math.random() - 0.5) * 90,
            jade.y + (Math.random() - 0.5) * 50,
            2.4 * scale,
            30 * scale,
            "azure",
            true
          );
          if (Math.random() < 0.45) {
            jade.hitFlash = 0.65;
            spawnShockwave(jade.x, jade.y, 110 * scale, 0.55, 2.2 * scale, "azure");
          }
        }
        projectileAcc += dt * 3.6;
        while (projectileAcc >= 1) {
          projectileAcc -= 1;
          const ang = Math.atan2(azure.y - jade.y, azure.x - jade.x) + (Math.random() - 0.5) * 0.22;
          const spd = 610 * scale;
          spawnProjectile(
            jade.x,
            jade.y,
            Math.cos(ang) * spd,
            Math.sin(ang) * spd,
            22 * scale,
            Math.random() < 0.68 ? "wind_blade" : "jade_orb",
            "jade"
          );
        }
      } else {
        // `dive_clash` — Phá Vân Đối Kích: pull wide then rocket head-on through center sky!
        azure.chargeGlow = 0.48;
        jade.chargeGlow = 0.48;
        const cycle = (phaseTime % 4.2) / 4.2;
        let ax: number;
        let ay: number;
        let jx: number;
        let jy: number;
        if (cycle < 0.42) {
          // Pull out wide to opposite flanks
          ax = vw * 0.16;
          ay = vh * 0.15;
          jx = vw * 0.88;
          jy = vh * 0.42;
        } else {
          // Full-speed criss-cross collision straight across center sky!
          ax = vw * 0.86;
          ay = vh * 0.41;
          jx = vw * 0.18;
          jy = vh * 0.16;
        }
        steerDragon(azure, ax, ay, 520 * scale, 4.4, dt, segLen, scale);
        steerDragon(jade, jx, jy, 520 * scale, 4.4, dt, segLen, scale);
      }

      // =====================================================================
      // 2) LIVE PROXIMITY CLASH DETECTION & PROJECTILE IMPACTS
      // =====================================================================
      const headDist = Math.hypot(azure.x - jade.x, azure.y - jade.y);
      if (headDist < 145 * scale && clashCooldown <= 0 && currentPhase !== "beam_clash") {
        clashCooldown = 1.15;
        azure.hitFlash = 0.9;
        jade.hitFlash = 0.9;
        triggerClashExplosion((azure.x + jade.x) * 0.5, (azure.y + jade.y) * 0.5, scale, 1.1);
      }

      // Update projectiles & check rival hits
      for (let i = 0; i < PROJECTILE_POOL; i++) {
        const pr = projectiles[i];
        if (!pr.active) continue;
        pr.age += dt;
        if (pr.age >= pr.life || pr.x < -100 || pr.x > vw + 100 || pr.y < -100 || pr.y > vh + 100) {
          pr.active = false;
          continue;
        }
        pr.x += pr.vx * dt;
        pr.y += pr.vy * dt;
        pr.angle += pr.spin * dt;

        const target = pr.owner === "azure" ? jade : azure;
        // Check hit against rival's head or chest
        const hitDist = Math.min(
          Math.hypot(pr.x - target.x, pr.y - target.y),
          Math.hypot(pr.x - target.spine[14].x, pr.y - target.spine[14].y)
        );
        if (hitDist < 68 * scale) {
          pr.active = false;
          target.hitFlash = 0.85;
          spawnShockwave(pr.x, pr.y, 115 * scale, 0.55, 2.5 * scale, pr.owner);
          for (let s = 0; s < 8; s++) {
            const a = Math.random() * Math.PI * 2;
            const spd = (80 + Math.random() * 170) * scale;
            spawnParticle(
              pr.x,
              pr.y,
              Math.cos(a) * spd,
              Math.sin(a) * spd,
              (3.8 + Math.random() * 4.2) * scale,
              0.55 + Math.random() * 0.45,
              pr.owner === "jade" ? "petal" : "crystal",
              pr.owner
            );
          }
        }
      }

      // Emit continuous elemental wake clouds, glacial frost crystals & emerald wind leaves
      particleAcc += dt * 42;
      while (particleAcc >= 1) {
        particleAcc -= 1;
        const rig = Math.random() < 0.5 ? azure : jade;
        const idx = 8 + Math.floor(Math.random() * (SEGMENTS - 12));
        const n = rig.spine[idx];
        if (n.x > -40 && n.x < vw + 40 && n.y > -40 && n.y < vh + 40) {
          const spread = (Math.random() - 0.5) * 44 * scale;
          const r = Math.random();
          const kind: ParticleKind =
            r < 0.34 ? "cloud" : r < 0.62 ? "spark" : rig.tone === "azure" ? "crystal" : "petal";
          spawnParticle(
            n.x + spread,
            n.y + spread,
            -Math.cos(n.angle) * (18 + Math.random() * 34) + (Math.random() - 0.5) * 20,
            -Math.sin(n.angle) * (18 + Math.random() * 34) + (kind === "petal" || kind === "crystal" ? 18 : -4),
            kind === "cloud"
              ? (16 + Math.random() * 20) * scale
              : kind === "spark"
                ? (1.8 + Math.random() * 2.5) * scale
                : (4.4 + Math.random() * 4.6) * scale,
            kind === "cloud" ? 0.95 + Math.random() * 0.5 : 0.75 + Math.random() * 0.65,
            kind,
            rig.tone
          );
        }
      }

      // Advance particles, shockwaves & lightning bolts
      for (let i = 0; i < PARTICLE_POOL; i++) {
        const p = particles[i];
        if (!p.active) continue;
        p.age += dt;
        if (p.age >= p.life) {
          p.active = false;
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vrot * dt;
        p.vx *= 0.968;
        p.vy *= 0.968;
      }
      for (let i = 0; i < SHOCKWAVE_POOL; i++) {
        const sw = shockwaves[i];
        if (!sw.active) continue;
        sw.age += dt;
        if (sw.age >= sw.life) sw.active = false;
      }
      for (let i = 0; i < BOLT_POOL; i++) {
        const b = bolts[i];
        if (!b.active) continue;
        b.age += dt;
        if (b.age >= b.life) b.active = false;
      }

      const isDark = themeRef.current === "dark";

      // =====================================================================
      // PASS A: RENDER BOTH SPINE-SKINNED DRAGONS IN WEBGL2 (2 DRAW CALLS!)
      // =====================================================================
      const gl = glState.gl;
      gl.viewport(0, 0, glCanvas.width, glCanvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      drawDragonWebGl(jade, glState.jadeTex, glState.jadeW, glState.jadeH, dLen, isDark);
      drawDragonWebGl(azure, glState.azureTex, glState.azureW, glState.azureH, dLen, isDark);

      // =====================================================================
      // PASS B: DUAL-ELEMENTAL VFX, BEAMS, WIND BLADES, LIGHTNING & WHISKERS
      // =====================================================================
      fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      fxCtx.clearRect(0, 0, vw, vh);

      // 1) Celestial Pearl (`pearl_clash`)
      if (pearlVisible > 0.02) {
        const pRad = (23 + Math.sin(globalTime * 7) * 3.5) * scale;
        fxCtx.save();
        fxCtx.globalAlpha = pearlVisible * 0.94;
        const halo = fxCtx.createRadialGradient(pearlX, pearlY, 0, pearlX, pearlY, pRad * 4.5);
        halo.addColorStop(0, "rgba(255, 255, 255, 0.98)");
        halo.addColorStop(0.24, "rgba(125, 211, 252, 0.72)");
        halo.addColorStop(0.55, "rgba(52, 211, 153, 0.34)");
        halo.addColorStop(1, "rgba(16, 185, 129, 0)");
        fxCtx.fillStyle = halo;
        fxCtx.beginPath();
        fxCtx.arc(pearlX, pearlY, pRad * 4.5, 0, Math.PI * 2);
        fxCtx.fill();

        for (let r = 0; r < 2; r++) {
          fxCtx.save();
          fxCtx.translate(pearlX, pearlY);
          fxCtx.rotate(globalTime * (r === 0 ? 2.1 : -1.6) + r * 1.2);
          fxCtx.scale(1, 0.42);
          fxCtx.beginPath();
          fxCtx.arc(0, 0, pRad * (2.3 + r * 0.75), 0, Math.PI * 2);
          fxCtx.strokeStyle = r === 0 ? "rgba(56, 189, 248, 0.72)" : "rgba(52, 211, 153, 0.72)";
          fxCtx.lineWidth = 1.8 * scale;
          fxCtx.stroke();
          fxCtx.restore();
        }

        const core = fxCtx.createRadialGradient(
          pearlX - pRad * 0.25,
          pearlY - pRad * 0.25,
          0,
          pearlX,
          pearlY,
          pRad
        );
        core.addColorStop(0, "#FFFFFF");
        core.addColorStop(0.5, "#CCFBF1");
        core.addColorStop(1, "#0EA5E9");
        fxCtx.fillStyle = core;
        fxCtx.beginPath();
        fxCtx.arc(pearlX, pearlY, pRad, 0, Math.PI * 2);
        fxCtx.fill();
        fxCtx.restore();
      }

      // 2) Flowing Aura Ribbons & Silk Whiskers for BOTH Dragons
      const drawDragonRibbonsAndWhiskers = (rig: DragonRig) => {
        const isAz = rig.tone === "azure";
        const dH = dLen * 0.21;

        // Dual flowing elemental ribbon wakes
        for (let sIdx = 0; sIdx < 2; sIdx++) {
          const side = sIdx === 0 ? 1 : -1;
          fxCtx.beginPath();
          for (let i = 8; i < SEGMENTS; i++) {
            const n = rig.spine[i];
            const nx = -Math.sin(n.angle);
            const ny = Math.cos(n.angle);
            const off =
              Math.sin(globalTime * 7.2 + rig.swayPhase - i * 0.3 + sIdx * 2.3) *
                (dH * 0.3) *
                side +
              side * dH * 0.12;
            const px = n.x + nx * off;
            const py = n.y + ny * off;
            if (i === 8) fxCtx.moveTo(px, py);
            else fxCtx.lineTo(px, py);
          }
          const g = fxCtx.createLinearGradient(
            rig.spine[8].x,
            rig.spine[8].y,
            rig.spine[SEGMENTS - 1].x,
            rig.spine[SEGMENTS - 1].y
          );
          if (isAz) {
            g.addColorStop(0, "rgba(56, 189, 248, 0)");
            g.addColorStop(0.28, isDark ? "rgba(56, 189, 248, 0.56)" : "rgba(14, 165, 233, 0.44)");
            g.addColorStop(0.75, "rgba(186, 230, 253, 0.42)");
            g.addColorStop(1, "rgba(186, 230, 253, 0)");
          } else {
            g.addColorStop(0, "rgba(52, 211, 153, 0)");
            g.addColorStop(0.28, isDark ? "rgba(52, 211, 153, 0.56)" : "rgba(5, 150, 105, 0.44)");
            g.addColorStop(0.75, "rgba(167, 243, 208, 0.42)");
            g.addColorStop(1, "rgba(167, 243, 208, 0)");
          }
          fxCtx.strokeStyle = g;
          fxCtx.lineWidth = (sIdx === 0 ? 3.2 : 2.1) * scale;
          fxCtx.lineCap = "round";
          fxCtx.stroke();
        }

        // Twin silk calligraphy whiskers
        const drawW = (chain: WhiskerNode[], op: number) => {
          fxCtx.save();
          fxCtx.globalAlpha = op;
          fxCtx.beginPath();
          fxCtx.moveTo(chain[0].x, chain[0].y);
          for (let k = 1; k < WHISKER_NODES - 1; k++) {
            fxCtx.quadraticCurveTo(
              chain[k].x,
              chain[k].y,
              (chain[k].x + chain[k + 1].x) * 0.5,
              (chain[k].y + chain[k + 1].y) * 0.5
            );
          }
          fxCtx.lineTo(chain[WHISKER_NODES - 1].x, chain[WHISKER_NODES - 1].y);
          fxCtx.lineCap = "round";
          fxCtx.strokeStyle = isAz
            ? isDark
              ? "rgba(56, 189, 248, 0.65)"
              : "rgba(2, 132, 199, 0.55)"
            : isDark
              ? "rgba(52, 211, 153, 0.65)"
              : "rgba(5, 150, 105, 0.55)";
          fxCtx.lineWidth = 2.0 * scale;
          fxCtx.stroke();
          fxCtx.strokeStyle = isAz ? "#F0F9FF" : "#F0FDF4";
          fxCtx.lineWidth = 0.95 * scale;
          fxCtx.stroke();
          fxCtx.restore();
        };
        drawW(rig.whiskerA, 0.92);
        drawW(rig.whiskerB, 0.76);

        // Glowing eye bloom
        const eyeNode = rig.spine[4];
        const upX = Math.sin(eyeNode.angle) * rig.bellySign;
        const upY = -Math.cos(eyeNode.angle) * rig.bellySign;
        const ex = eyeNode.x + upX * (dH * 0.125);
        const ey = eyeNode.y + upY * (dH * 0.125);
        const rad = (10 + rig.chargeGlow * 8) * scale;
        const eg = fxCtx.createRadialGradient(ex, ey, 0, ex, ey, rad);
        eg.addColorStop(0, "rgba(255, 255, 255, 0.88)");
        eg.addColorStop(0.4, isAz ? "rgba(56, 189, 248, 0.45)" : "rgba(52, 211, 153, 0.48)");
        eg.addColorStop(1, "rgba(56, 189, 248, 0)");
        fxCtx.fillStyle = eg;
        fxCtx.beginPath();
        fxCtx.arc(ex, ey, rad, 0, Math.PI * 2);
        fxCtx.fill();
      };

      drawDragonRibbonsAndWhiskers(jade);
      drawDragonRibbonsAndWhiskers(azure);

      // 3) Particles (clouds, crystals, jade wind petals, sparks, shards)
      for (let i = 0; i < PARTICLE_POOL; i++) {
        const p = particles[i];
        if (!p.active) continue;
        const lifeT = p.age / p.life;
        const fade = Math.sin(lifeT * Math.PI);
        if (p.kind === "cloud") {
          const rad = p.size * (0.72 + lifeT * 0.85);
          const grad = fxCtx.createRadialGradient(p.x, p.y, 0, p.x, p.y, rad);
          if (p.tone === "jade") {
            grad.addColorStop(0, isDark ? `rgba(167, 243, 208, ${(0.22 * fade).toFixed(3)})` : `rgba(240, 253, 244, ${(0.52 * fade).toFixed(3)})`);
            grad.addColorStop(0.55, `rgba(52, 211, 153, ${(0.16 * fade).toFixed(3)})`);
            grad.addColorStop(1, "rgba(16, 185, 129, 0)");
          } else {
            grad.addColorStop(0, isDark ? `rgba(186, 230, 253, ${(0.22 * fade).toFixed(3)})` : `rgba(255, 255, 255, ${(0.52 * fade).toFixed(3)})`);
            grad.addColorStop(0.55, `rgba(56, 189, 248, ${(0.16 * fade).toFixed(3)})`);
            grad.addColorStop(1, "rgba(14, 165, 233, 0)");
          }
          fxCtx.fillStyle = grad;
          fxCtx.beginPath();
          fxCtx.arc(p.x, p.y, rad, 0, Math.PI * 2);
          fxCtx.fill();
        } else if (p.kind === "crystal") {
          drawCrystalStar(fxCtx, p.x, p.y, p.size, p.rot, p.tone, isDark, fade * 0.92);
        } else if (p.kind === "petal") {
          drawElementalPetal(fxCtx, p.x, p.y, p.size, p.rot, p.tone, isDark, fade * 0.9);
        } else if (p.kind === "shard") {
          fxCtx.save();
          fxCtx.translate(p.x, p.y);
          fxCtx.rotate(Math.atan2(p.vy, p.vx));
          fxCtx.globalAlpha = fade * 0.92;
          fxCtx.fillStyle =
            p.tone === "jade"
              ? isDark
                ? "#A7F3D0"
                : "#10B981"
              : isDark
                ? "#E0F2FE"
                : "#0EA5E9";
          fxCtx.beginPath();
          fxCtx.moveTo(p.size * 1.9, 0);
          fxCtx.lineTo(0, -p.size * 0.36);
          fxCtx.lineTo(-p.size * 1.1, 0);
          fxCtx.lineTo(0, p.size * 0.36);
          fxCtx.closePath();
          fxCtx.fill();
          fxCtx.restore();
        } else {
          fxCtx.fillStyle =
            p.tone === "jade"
              ? isDark
                ? `rgba(167, 243, 208, ${(0.95 * fade).toFixed(3)})`
                : `rgba(5, 150, 105, ${(0.85 * fade).toFixed(3)})`
              : isDark
                ? `rgba(224, 242, 254, ${(0.95 * fade).toFixed(3)})`
                : `rgba(2, 132, 199, ${(0.85 * fade).toFixed(3)})`;
          fxCtx.beginPath();
          fxCtx.arc(p.x, p.y, p.size * (1 - lifeT * 0.3), 0, Math.PI * 2);
          fxCtx.fill();
        }
      }

      // 4) Spinning Emerald Wind-Blades, Ice Lances & Jade Plasma Orbs
      for (let i = 0; i < PROJECTILE_POOL; i++) {
        const pr = projectiles[i];
        if (!pr.active) continue;
        fxCtx.save();
        fxCtx.translate(pr.x, pr.y);
        fxCtx.rotate(pr.angle);
        if (pr.kind === "wind_blade") {
          // Razor crescent Emerald Wind-Blade (Thanh Phong Trảm)
          fxCtx.beginPath();
          fxCtx.arc(0, 0, pr.size, -1.15, 1.15);
          fxCtx.quadraticCurveTo(pr.size * 0.35, 0, Math.cos(-1.15) * pr.size, Math.sin(-1.15) * pr.size);
          fxCtx.closePath();
          fxCtx.fillStyle = isDark ? "rgba(52, 211, 153, 0.88)" : "rgba(5, 150, 105, 0.82)";
          fxCtx.fill();
          fxCtx.strokeStyle = "#ECFDF5";
          fxCtx.lineWidth = 1.6 * scale;
          fxCtx.stroke();
        } else if (pr.kind === "ice_lance") {
          // Piercing Glacial Ice-Lance
          fxCtx.beginPath();
          fxCtx.moveTo(pr.size * 1.4, 0);
          fxCtx.lineTo(-pr.size * 0.2, -pr.size * 0.34);
          fxCtx.lineTo(-pr.size * 1.1, 0);
          fxCtx.lineTo(-pr.size * 0.2, pr.size * 0.34);
          fxCtx.closePath();
          fxCtx.fillStyle = isDark ? "#BAE6FD" : "#0EA5E9";
          fxCtx.fill();
          fxCtx.strokeStyle = "#FFFFFF";
          fxCtx.lineWidth = 1.2 * scale;
          fxCtx.stroke();
        } else {
          // Blazing Jade Energy Orb
          const g = fxCtx.createRadialGradient(0, 0, 0, 0, 0, pr.size);
          g.addColorStop(0, "#FFFFFF");
          g.addColorStop(0.45, "#6EE7B7");
          g.addColorStop(1, "rgba(16, 185, 129, 0)");
          fxCtx.fillStyle = g;
          fxCtx.beginPath();
          fxCtx.arc(0, 0, pr.size, 0, Math.PI * 2);
          fxCtx.fill();
        }
        fxCtx.restore();
      }

      // 5) SONG LONG ĐỐI KHÍ — Dual Opposing Breath Beams & Central Plasma Clash Sphere!
      if (currentPhase === "beam_clash" && (beamChargePower > 0.02 || beamFirePower > 0.02)) {
        const aJawX = azure.x + Math.cos(azure.angle) * 6 * scale;
        const aJawY = azure.y + Math.sin(azure.angle) * 6 * scale;
        const jJawX = jade.x + Math.cos(jade.angle) * 6 * scale;
        const jJawY = jade.y + Math.sin(jade.angle) * 6 * scale;

        // Charging jaw orbs
        const drawChargeOrb = (x: number, y: number, tone: "azure" | "jade") => {
          const r = (12 + beamChargePower * 16 + beamFirePower * 8) * scale;
          const g = fxCtx.createRadialGradient(x, y, 0, x, y, r * 2.1);
          g.addColorStop(0, "rgba(255, 255, 255, 0.98)");
          g.addColorStop(0.35, tone === "azure" ? "rgba(125, 211, 252, 0.88)" : "rgba(110, 231, 183, 0.88)");
          g.addColorStop(1, tone === "azure" ? "rgba(14, 165, 233, 0)" : "rgba(5, 150, 105, 0)");
          fxCtx.fillStyle = g;
          fxCtx.beginPath();
          fxCtx.arc(x, y, r * 2.1, 0, Math.PI * 2);
          fxCtx.fill();
        };
        drawChargeOrb(aJawX, aJawY, "azure");
        drawChargeOrb(jJawX, jJawY, "jade");

        if (beamFirePower > 0.02) {
          drawBreathBeam(fxCtx, aJawX, aJawY, beamClashX, beamClashY, beamFirePower, scale, globalTime, "azure");
          drawBreathBeam(fxCtx, jJawX, jJawY, beamClashX, beamClashY, beamFirePower, scale, globalTime, "jade");

          // Blazing Azure × Emerald Central Collision Sphere!
          const cr = (34 + beamFirePower * 30 + Math.sin(globalTime * 28) * 6) * scale;
          const cg = fxCtx.createRadialGradient(beamClashX, beamClashY, 0, beamClashX, beamClashY, cr * 1.9);
          cg.addColorStop(0, "rgba(255, 255, 255, 1)");
          cg.addColorStop(0.28, "rgba(186, 230, 253, 0.92)");
          cg.addColorStop(0.55, "rgba(52, 211, 153, 0.56)");
          cg.addColorStop(1, "rgba(14, 165, 233, 0)");
          fxCtx.fillStyle = cg;
          fxCtx.beginPath();
          fxCtx.arc(beamClashX, beamClashY, cr * 1.9, 0, Math.PI * 2);
          fxCtx.fill();
        }
      }

      // 6) Expanding Shockwave Rings
      for (let i = 0; i < SHOCKWAVE_POOL; i++) {
        const sw = shockwaves[i];
        if (!sw.active) continue;
        const t = sw.age / sw.life;
        const ease = 1 - Math.pow(1 - t, 3);
        const rad = 16 + ease * sw.maxRadius;
        const alpha = (1 - t) * (1 - t) * (isDark ? 0.82 : 0.68);
        fxCtx.save();
        fxCtx.globalAlpha = alpha;
        fxCtx.beginPath();
        fxCtx.arc(sw.x, sw.y, rad, 0, Math.PI * 2);
        fxCtx.strokeStyle =
          sw.tone === "jade"
            ? isDark
              ? "#6EE7B7"
              : "#059669"
            : isDark
              ? "#7DD3FC"
              : "#0EA5E9";
        fxCtx.lineWidth = sw.thickness * (1 - t * 0.55);
        fxCtx.stroke();
        fxCtx.restore();
      }

      // 7) Forked Elemental Lightning Bolts (Azure & Emerald!)
      for (let i = 0; i < BOLT_POOL; i++) {
        const b = bolts[i];
        if (!b.active || b.points.length < 2) continue;
        const t = b.age / b.life;
        const flash = (1 - t) * (0.75 + Math.sin(globalTime * 70 + i) * 0.25);
        const strokeChain = (pts: Array<{ x: number; y: number }>, wMul: number) => {
          fxCtx.beginPath();
          fxCtx.moveTo(pts[0].x, pts[0].y);
          for (let k = 1; k < pts.length; k++) fxCtx.lineTo(pts[k].x, pts[k].y);
          fxCtx.lineCap = "round";
          fxCtx.lineJoin = "round";
          fxCtx.strokeStyle =
            b.tone === "jade"
              ? isDark
                ? `rgba(52, 211, 153, ${(0.76 * flash).toFixed(3)})`
                : `rgba(5, 150, 105, ${(0.66 * flash).toFixed(3)})`
              : isDark
                ? `rgba(56, 189, 248, ${(0.76 * flash).toFixed(3)})`
                : `rgba(2, 132, 199, ${(0.66 * flash).toFixed(3)})`;
          fxCtx.lineWidth = b.width * 3.1 * wMul;
          fxCtx.stroke();
          fxCtx.strokeStyle = `rgba(248, 252, 255, ${(0.96 * flash).toFixed(3)})`;
          fxCtx.lineWidth = b.width * 1.05 * wMul;
          fxCtx.stroke();
        };
        strokeChain(b.points, 1.0);
        for (const br of b.branches) strokeChain(br, 0.62);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    const startContinuousDuel = () => {
      if (running || !glState || !glState.azureReady || !glState.jadeReady) return;
      if (!enabledRef.current || focusModeRef.current || prefersReduced()) return;
      running = true;
      lastPerf = performance.now();
      setPhase("beam_clash", false);
      rafId = window.requestAnimationFrame(tick);
    };

    const onSummon: SummonListener = (opts) => {
      if (!enabledRef.current || prefersReduced()) return;
      if (!glState || !glState.azureReady || !glState.jadeReady) return;
      const nextSkill =
        !opts?.skill || opts.skill === "random"
          ? PHASE_ORDER[(phaseIdx + 1) % PHASE_ORDER.length]
          : opts.skill;
      setPhase(nextSkill, opts?.withSound ?? false);
      if (!running) {
        running = true;
        lastPerf = performance.now();
        rafId = window.requestAnimationFrame(tick);
      }
    };
    summonListeners.add(onSummon);

    if (enabled && !focusMode && !prefersReduced() && glState.azureReady && glState.jadeReady) {
      startContinuousDuel();
    }

    return () => {
      summonListeners.delete(onSummon);
      stopDuelLoop();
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
