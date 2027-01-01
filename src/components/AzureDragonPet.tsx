import React, { useEffect, useRef } from "react";
import { useAppData, useTimer, useUiShell } from "@/context/AxiomContext";
import { playUiSound } from "@/lib/aaaFx";
import azureDragonUrl from "@/assets/azure-dragon.png";
import jadeDragonUrl from "@/assets/jade-dragon.png";

// ============================================================================
// 5 ANIME AERIAL COMBAT MODES (SONG LONG HỖN CHIẾN)
// Thủy Long (Azure Water-Ice) vs Bích Long (Jade Emerald Wind-Storm)
// ============================================================================
export type DragonSkillId =
  | "chaos_dance"
  | "beam_clash"
  | "chase_counter"
  | "pearl_clash"
  | "storm_barrage";

export interface DragonSkillMeta {
  id: DragonSkillId;
  numeral: string;
  name: string;
  subtitle: string;
  accent: string;
}

export const DRAGON_SKILLS: DragonSkillMeta[] = [
  {
    id: "chaos_dance",
    numeral: "Chiêu I",
    name: "Hỗn Chiến Loạn Vũ",
    subtitle: "Nhảy múa xoay vòng toàn màn hình, tự né chiêu, bỏ chạy rồi bất ngờ phản công",
    accent: "#38BDF8",
  },
  {
    id: "beam_clash",
    numeral: "Chiêu II",
    name: "Song Long Đối Khí",
    subtitle: "Phun Long Tức Băng – Phong đẩy nhau ác liệt tới khi 1 bên áp đảo hất văng đối thủ",
    accent: "#0EA5E9",
  },
  {
    id: "chase_counter",
    numeral: "Chiêu III",
    name: "Hồi Mã Phản Kích",
    subtitle: "Rượt đuổi tốc độ siêu cao, lạng lách né đạn, tạo Tàn Ảnh quay đầu phản đòn",
    accent: "#10B981",
  },
  {
    id: "pearl_clash",
    numeral: "Chiêu IV",
    name: "Song Long Tranh Châu",
    subtitle: "Xoay vòng Âm Dương 360° siêu tốc quanh Long Châu kèm lôi điện & sóng chấn động",
    accent: "#22D3EE",
  },
  {
    id: "storm_barrage",
    numeral: "Chiêu V",
    name: "Lôi Phong Mưa Chiêu",
    subtitle: "Đấu pháo toàn màn hình: Thiên Lôi, Băng Thương, Thanh Phong Trảm & Lốc Ngọc Bích",
    accent: "#34D399",
  },
];

// ============================================================================
// IMPERIAL DUEL CHANNEL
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
// REACTIVE DUAL-DRAGON ANIME COMBAT ENGINE (WEBGL2 + CANVAS 2D VFX)
// ============================================================================
const SEGMENTS = 56;
const HEAD_RIGID_SEGS = 9;
const NECK_BLEND_SEGS = 5;
const WHISKER_NODES = 12;

const PARTICLE_POOL = 220;
const SHOCKWAVE_POOL = 18;
const BOLT_POOL = 28;
const PROJECTILE_POOL = 36;
const FLARE_POOL = 14;
const WIND_ARC_POOL = 16;
const CYCLONE_POOL = 6;
const WIND_STREAK_POOL = 36;

const AZURE_SPINE_Y = 0.5738;
const JADE_SPINE_Y = 0.5604;

type ElementTone = "azure" | "jade" | "clash";
type AgentBehavior =
  | "hunt"
  | "flee"
  | "ambush"
  | "dodge"
  | "loop_dance"
  | "strafe_breath"
  | "standoff";

interface SpineNode {
  x: number;
  y: number;
  angle: number;
}

interface WhiskerNode {
  x: number;
  y: number;
}

interface GhostSnapshot {
  active: boolean;
  age: number;
  life: number;
  bellySign: number;
  angle: number;
  spine: SpineNode[];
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
  bellySign: number;
  bellyTarget: 1 | -1;
  hitFlash: number;
  chargeGlow: number;
  swayPhase: number;
  // Individual reactive Anime Combat AI state
  behavior: AgentBehavior;
  behaviorTimer: number;
  dodgeCooldown: number;
  fireCooldown: number;
  ghostTimer: number;
  dodgeAngle: number;
  loopDir: 1 | -1;
  loopAnchorX: number;
  loopAnchorY: number;
  loopRadius: number;
  loopTheta: number;
  breathActive: number; // 0..1 sweeping moving breath while flying!
  breathLen: number;
  ghosts: GhostSnapshot[];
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
  master: boolean;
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
  homing: number;
  kind: "wind_blade" | "ice_lance" | "jade_orb" | "frost_ring";
  owner: "azure" | "jade";
}

interface ClashFlare {
  active: boolean;
  x: number;
  y: number;
  size: number;
  rot: number;
  age: number;
  life: number;
  tone: ElementTone;
}

interface WindShearArc {
  active: boolean;
  x: number;
  y: number;
  angle: number;
  radius: number;
  age: number;
  life: number;
  tone: ElementTone;
}

interface CycloneVortex {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  scale: number;
  tilt: number;
  tone: ElementTone;
}

interface WindStreak {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  len: number;
  curve: number;
  thickness: number;
  age: number;
  life: number;
  tone: ElementTone;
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
uniform float u_ghostMode;
out vec4 outColor;
void main() {
  vec4 c = texture(u_tex, v_uv);
  if (c.a < 0.004) discard;

  if (u_ghostMode > 0.5) {
    // Luminous elemental anime speed-afterimage silhouette
    vec3 ghostRgb = mix(c.rgb, u_elemColor * c.a, 0.78);
    outColor = vec4(ghostRgb * u_alpha, c.a * u_alpha);
    return;
  }

  float wave = sin(v_uv.x * 16.0 + u_time * 7.2) * 0.5 + 0.5;
  float shimmer = pow(wave, 4.5) * 0.14;
  float headCharge = smoothstep(0.70, 0.96, v_uv.x) * u_chargeGlow * 0.55;

  vec3 tint = u_elemColor * (shimmer + u_dark * 0.065 + headCharge);
  vec3 impact = vec3(0.96, 1.0, 1.0) * (u_hitFlash * 0.68);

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
  uGhostMode: WebGLUniformLocation | null;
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
    uGhostMode: gl.getUniformLocation(program, "u_ghostMode"),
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
    if (!disposed && state.azureReady && state.jadeReady) onBothReady();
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
  const ghosts: GhostSnapshot[] = Array.from({ length: 3 }, () => ({
    active: false,
    age: 0,
    life: 0.28,
    bellySign: 1,
    angle: 0,
    spine: Array.from({ length: SEGMENTS }, () => ({ x: 0, y: 0, angle: 0 })),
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
    speed: 380,
    bellySign: Math.cos(initAngle) >= 0 ? 1 : -1,
    bellyTarget: Math.cos(initAngle) >= 0 ? 1 : -1,
    hitFlash: 0,
    chargeGlow: 0,
    swayPhase: tone === "azure" ? 0 : Math.PI,
    behavior: tone === "azure" ? "hunt" : "loop_dance",
    behaviorTimer: 2.2,
    dodgeCooldown: 0,
    fireCooldown: tone === "azure" ? 0.35 : 0.55,
    ghostTimer: 0,
    dodgeAngle: initAngle,
    loopDir: tone === "azure" ? 1 : -1,
    loopAnchorX: startX,
    loopAnchorY: startY,
    loopRadius: 140,
    loopTheta: 0,
    breathActive: 0,
    breathLen: 260,
    ghosts,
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
    tone === "jade" ? (isDark ? "#A7F3D0" : "#059669") : isDark ? "#E0F2FE" : "#0284C7";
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

function drawAnimeCyclone(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  tilt: number,
  tone: ElementTone,
  elapsed: number,
  isDark: boolean,
  alpha: number
) {
  const height = 165 * scale;
  const topW = 62 * scale;
  const botW = 14 * scale;
  const isJade = tone === "jade";
  const isClash = tone === "clash";

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  ctx.globalAlpha *= alpha;

  // 1) Volumetric translucent swirling storm funnel core
  const funnelGrad = ctx.createLinearGradient(0, -height * 0.55, 0, height * 0.52);
  if (isClash) {
    funnelGrad.addColorStop(0, isDark ? "rgba(56, 189, 248, 0.24)" : "rgba(14, 165, 233, 0.16)");
    funnelGrad.addColorStop(0.5, isDark ? "rgba(52, 211, 153, 0.28)" : "rgba(16, 185, 129, 0.20)");
    funnelGrad.addColorStop(1, "rgba(255, 255, 255, 0.04)");
  } else if (isJade) {
    funnelGrad.addColorStop(0, isDark ? "rgba(52, 211, 153, 0.22)" : "rgba(5, 150, 105, 0.15)");
    funnelGrad.addColorStop(0.55, isDark ? "rgba(167, 243, 208, 0.24)" : "rgba(16, 185, 129, 0.18)");
    funnelGrad.addColorStop(1, "rgba(236, 253, 245, 0.04)");
  } else {
    funnelGrad.addColorStop(0, isDark ? "rgba(56, 189, 248, 0.22)" : "rgba(2, 132, 199, 0.15)");
    funnelGrad.addColorStop(0.55, isDark ? "rgba(186, 230, 253, 0.24)" : "rgba(14, 165, 233, 0.18)");
    funnelGrad.addColorStop(1, "rgba(240, 249, 255, 0.04)");
  }
  const swayTop = Math.sin(elapsed * 9.5) * 10 * scale;
  ctx.fillStyle = funnelGrad;
  ctx.beginPath();
  ctx.moveTo(-topW + swayTop, -height * 0.52);
  ctx.quadraticCurveTo(-topW * 0.38, 0, -botW, height * 0.5);
  ctx.lineTo(botW, height * 0.5);
  ctx.quadraticCurveTo(topW * 0.38, 0, topW + swayTop, -height * 0.52);
  ctx.closePath();
  ctx.fill();

  // 2) Swirling base vortex mist & glowing eye ring
  const baseGrad = ctx.createRadialGradient(0, height * 0.48, 2, 0, height * 0.48, topW * 0.65);
  baseGrad.addColorStop(
    0,
    isJade
      ? isDark
        ? "rgba(167, 243, 208, 0.45)"
        : "rgba(16, 185, 129, 0.32)"
      : isDark
        ? "rgba(186, 230, 253, 0.45)"
        : "rgba(14, 165, 233, 0.32)"
  );
  baseGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.save();
  ctx.translate(0, height * 0.48);
  ctx.scale(1, 0.36);
  ctx.fillStyle = baseGrad;
  ctx.beginPath();
  ctx.arc(0, 0, topW * 0.65, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 3) 7 dynamic calligraphic anime wind ribbons spiraling rapidly up the cone!
  for (let r = 0; r < 7; r++) {
    const frac = r / 6; // 0 = bottom tight tip, 1 = wide top storm crown
    const ry = height * (0.48 - frac * 0.98);
    const rx = botW + (topW - botW) * Math.pow(frac, 1.15);
    const wob = Math.sin(elapsed * 14 + r * 1.15) * (4 + frac * 8) * scale;
    const spinPhase = elapsed * (11.5 - frac * 3.2) + r * 1.9;
    const arcStart = spinPhase % (Math.PI * 2);
    const arcSweep = 2.1 + (r % 3) * 0.55;

    ctx.beginPath();
    const steps = 16;
    for (let s = 0; s <= steps; s++) {
      const st = s / steps;
      const a = arcStart + st * arcSweep;
      const lift = st * 18 * scale;
      const px = wob + Math.cos(a) * rx;
      const py = ry - lift + Math.sin(a) * rx * 0.28;
      if (s === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.lineCap = "round";
    const ribbonJade = isClash ? r % 2 === 1 : isJade;
    ctx.strokeStyle = ribbonJade
      ? isDark
        ? "rgba(52, 211, 153, 0.85)"
        : "rgba(5, 150, 105, 0.78)"
      : isDark
        ? "rgba(56, 189, 248, 0.85)"
        : "rgba(2, 132, 199, 0.78)";
    ctx.lineWidth = (3.8 - frac * 0.8) * scale;
    ctx.stroke();

    ctx.strokeStyle = ribbonJade ? "rgba(236, 253, 245, 0.92)" : "rgba(240, 249, 255, 0.92)";
    ctx.lineWidth = (1.35 - frac * 0.2) * scale;
    ctx.stroke();
  }

  // 4) Swirling rising storm debris shards/petals orbiting outside the funnel
  for (let d = 0; d < 4; d++) {
    const orbit = (elapsed * 5.8 + d * 1.57) % (Math.PI * 2);
    const hFrac = ((elapsed * 0.85 + d * 0.25) % 1);
    const dy = height * (0.44 - hFrac * 0.92);
    const dr = (botW + (topW - botW) * hFrac) * 1.24;
    const dx = Math.cos(orbit) * dr;
    const dyOff = Math.sin(orbit) * dr * 0.26;
    drawElementalPetal(
      ctx,
      dx,
      dy + dyOff,
      (4.2 + hFrac * 2.6) * scale,
      orbit + Math.PI * 0.5,
      isClash ? (d % 2 === 0 ? "azure" : "jade") : tone,
      isDark,
      Math.sin(hFrac * Math.PI) * 0.88
    );
  }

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
  tone: "azure" | "jade",
  fadeTail = false
) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy);
  if (len < 12 || power <= 0.02) return;
  const ang = Math.atan2(dy, dx);
  const spread = (22 + power * 28) * scale;

  ctx.save();
  ctx.translate(x0, y0);
  ctx.rotate(ang);
  ctx.globalAlpha = Math.min(1, power * 1.2) * 0.92;

  const cone = ctx.createLinearGradient(0, 0, len, 0);
  if (tone === "azure") {
    cone.addColorStop(0, "rgba(224, 242, 254, 0.95)");
    cone.addColorStop(0.35, "rgba(56, 189, 248, 0.78)");
    cone.addColorStop(1, fadeTail ? "rgba(14, 165, 233, 0)" : "rgba(14, 165, 233, 0.56)");
  } else {
    cone.addColorStop(0, "rgba(236, 253, 245, 0.95)");
    cone.addColorStop(0.35, "rgba(52, 211, 153, 0.78)");
    cone.addColorStop(1, fadeTail ? "rgba(5, 150, 105, 0)" : "rgba(5, 150, 105, 0.56)");
  }

  ctx.fillStyle = cone;
  ctx.beginPath();
  ctx.moveTo(0, -5 * scale);
  ctx.quadraticCurveTo(len * 0.5, -spread * 0.65, len, -spread);
  ctx.lineTo(len, spread);
  ctx.quadraticCurveTo(len * 0.5, spread * 0.65, 0, 5 * scale);
  ctx.closePath();
  ctx.fill();

  const core = ctx.createLinearGradient(0, 0, len, 0);
  core.addColorStop(0, "rgba(255, 255, 255, 0.98)");
  core.addColorStop(
    0.65,
    tone === "azure" ? "rgba(224, 242, 254, 0.88)" : "rgba(209, 250, 229, 0.88)"
  );
  core.addColorStop(1, fadeTail ? "rgba(255, 255, 255, 0)" : "rgba(255, 255, 255, 0.72)");
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.moveTo(0, -2.8 * scale);
  ctx.lineTo(len, -spread * 0.34);
  ctx.lineTo(len, spread * 0.34);
  ctx.lineTo(0, 2.8 * scale);
  ctx.closePath();
  ctx.fill();

  for (let h = 0; h < 2; h++) {
    ctx.beginPath();
    for (let s = 0; s <= 20; s++) {
      const st = s / 20;
      const bx = st * len * (fadeTail ? 0.92 : 1.0);
      const by = Math.sin(st * 12 - elapsed * 26 + h * Math.PI) * (5 + st * spread * 0.6);
      if (s === 0) ctx.moveTo(bx, by);
      else ctx.lineTo(bx, by);
    }
    ctx.strokeStyle =
      h === 0
        ? "rgba(255, 255, 255, 0.86)"
        : tone === "azure"
          ? "rgba(125, 211, 252, 0.76)"
          : "rgba(110, 231, 183, 0.76)";
    ctx.lineWidth = (h === 0 ? 2.1 : 1.5) * scale;
    ctx.lineCap = "round";
    ctx.stroke();
  }

  ctx.restore();
}

const PHASE_ORDER: DragonSkillId[] = [
  "chaos_dance",
  "chase_counter",
  "beam_clash",
  "storm_barrage",
  "pearl_clash",
];

function phaseDuration(p: DragonSkillId): number {
  switch (p) {
    case "chaos_dance":
      return 12.5;
    case "beam_clash":
      return 8.5;
    case "chase_counter":
      return 11.0;
    case "pearl_clash":
      return 9.2;
    case "storm_barrage":
      return 10.2;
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
    let currentPhase: DragonSkillId = "chaos_dance";
    let phaseDur = phaseDuration(currentPhase);
    let lastPerf = 0;
    let particleAcc = 0;
    let clashCooldown = 0;
    let beamWinner: "azure" | "jade" = "azure";
    let beamEndBoomFired = false;
    let pearlPulseTimer = 0;
    let chaseAttacker: "azure" | "jade" = "azure";
    let chaseFlipFired = false;
    let stormThunderTimer = 0;
    let windStreakAcc = 0;
    let stormIntensity = 0.45;
    let stormDirAngle = -0.22;
    let skyFlash = 0;
    let skyFlashX = vw * 0.5;
    let skyFlashTone: ElementTone = "azure";
    let camShake = 0;

    const dragonLen = () => Math.max(390, Math.min(510, vw * 0.295));
    const initLen = dragonLen();
    const initSeg = initLen / (SEGMENTS - 1);

    const azure = createRig("azure", AZURE_SPINE_Y, vw * 0.14, vh * 0.22, 0.25, initSeg);
    const jade = createRig("jade", JADE_SPINE_Y, vw * 0.86, vh * 0.42, Math.PI - 0.25, initSeg);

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
      master: false,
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
      life: 1.8,
      homing: 0,
      kind: "wind_blade",
      owner: "jade",
    }));
    const flares: ClashFlare[] = Array.from({ length: FLARE_POOL }, () => ({
      active: false,
      x: 0,
      y: 0,
      size: 40,
      rot: 0,
      age: 0,
      life: 0.35,
      tone: "clash",
    }));
    const windArcs: WindShearArc[] = Array.from({ length: WIND_ARC_POOL }, () => ({
      active: false,
      x: 0,
      y: 0,
      angle: 0,
      radius: 40,
      age: 0,
      life: 0.35,
      tone: "azure",
    }));
    const cyclones: CycloneVortex[] = Array.from({ length: CYCLONE_POOL }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      age: 0,
      life: 2.2,
      scale: 1,
      tilt: 0,
      tone: "jade",
    }));
    const windStreaks: WindStreak[] = Array.from({ length: WIND_STREAK_POOL }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      len: 120,
      curve: 18,
      thickness: 2,
      age: 0,
      life: 0.5,
      tone: "azure",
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
          p.vrot = (Math.random() - 0.5) * 4.8;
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

    const spawnFlare = (x: number, y: number, size: number, tone: ElementTone) => {
      for (let i = 0; i < FLARE_POOL; i++) {
        const fl = flares[i];
        if (!fl.active) {
          fl.active = true;
          fl.x = x;
          fl.y = y;
          fl.size = size;
          fl.rot = Math.random() * Math.PI;
          fl.age = 0;
          fl.life = 0.28 + Math.random() * 0.14;
          fl.tone = tone;
          return;
        }
      }
    };

    const spawnWindArc = (x: number, y: number, angle: number, radius: number, tone: ElementTone) => {
      for (let i = 0; i < WIND_ARC_POOL; i++) {
        const wa = windArcs[i];
        if (!wa.active) {
          wa.active = true;
          wa.x = x;
          wa.y = y;
          wa.angle = angle;
          wa.radius = radius;
          wa.age = 0;
          wa.life = 0.34;
          wa.tone = tone;
          return;
        }
      }
    };

    const spawnCyclone = (
      x: number,
      y: number,
      vx: number,
      vy: number,
      scale: number,
      tone: ElementTone,
      life = 2.8
    ) => {
      for (let i = 0; i < CYCLONE_POOL; i++) {
        const cy = cyclones[i];
        if (!cy.active) {
          cy.active = true;
          cy.x = x;
          cy.y = y;
          cy.vx = vx;
          cy.vy = vy;
          cy.age = 0;
          cy.life = life;
          cy.scale = scale;
          cy.tilt = Math.max(-0.24, Math.min(0.24, vx / 900));
          cy.tone = tone;
          stormIntensity = Math.min(1, stormIntensity + 0.35);
          return;
        }
      }
    };

    const spawnWindStreak = (
      x: number,
      y: number,
      angle: number,
      speed: number,
      len: number,
      tone: ElementTone
    ) => {
      for (let i = 0; i < WIND_STREAK_POOL; i++) {
        const ws = windStreaks[i];
        if (!ws.active) {
          ws.active = true;
          ws.x = x;
          ws.y = y;
          ws.vx = Math.cos(angle) * speed;
          ws.vy = Math.sin(angle) * speed;
          ws.len = len;
          ws.curve = (Math.random() - 0.5) * 46;
          ws.thickness = 1.4 + Math.random() * 2.1;
          ws.age = 0;
          ws.life = 0.34 + Math.random() * 0.28;
          ws.tone = tone;
          return;
        }
      }
    };

    const burstGaleStreaks = (
      cx: number,
      cy: number,
      dirAngle: number,
      count: number,
      scale: number,
      tone: ElementTone,
      radial = false
    ) => {
      stormIntensity = Math.min(1, stormIntensity + 0.32);
      stormDirAngle = dirAngle;
      for (let k = 0; k < count; k++) {
        const a = radial
          ? (k / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.25
          : dirAngle + (Math.random() - 0.5) * 0.38;
        const offR = (20 + Math.random() * 140) * scale;
        const sx = cx + (Math.random() - 0.5) * offR * 2;
        const sy = cy + (Math.random() - 0.5) * offR * 1.5;
        spawnWindStreak(
          sx,
          sy,
          a,
          (760 + Math.random() * 520) * scale,
          (120 + Math.random() * 150) * scale,
          tone
        );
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
      withBranches: boolean,
      master = false
    ) => {
      for (let i = 0; i < BOLT_POOL; i++) {
        const b = bolts[i];
        if (!b.active) {
          b.active = true;
          b.age = 0;
          b.life = master ? 0.32 + Math.random() * 0.14 : 0.16 + Math.random() * 0.14;
          b.width = width;
          b.tone = tone;
          b.master = master;
          b.points = buildJaggedPolyline(x0, y0, x1, y1, master ? 11 : 8, jitter);
          b.branches = [];
          if (withBranches && b.points.length > 4) {
            const cnt = master ? 3 + Math.floor(Math.random() * 3) : 1 + Math.floor(Math.random() * 2);
            for (let k = 0; k < cnt; k++) {
              const bp = b.points[2 + Math.floor(Math.random() * (b.points.length - 4))];
              const ang =
                Math.atan2(y1 - y0, x1 - x0) +
                (Math.random() < 0.5 ? 1 : -1) * (0.38 + Math.random() * 0.62);
              const blen = (master ? 68 : 36) + Math.random() * (master ? 95 : 54);
              b.branches.push(
                buildJaggedPolyline(
                  bp.x,
                  bp.y,
                  bp.x + Math.cos(ang) * blen,
                  bp.y + Math.sin(ang) * blen,
                  master ? 5 : 4,
                  master ? 18 : 10
                )
              );
            }
          }
          return;
        }
      }
    };

    /** Blazing sky-splitting anime thunderbolt crashing from the heavens + flash + micro-shake! */
    const spawnSkyThunder = (
      tx: number,
      ty: number,
      scale: number,
      tone: ElementTone,
      intensity = 1.0
    ) => {
      const topX = Math.max(40, Math.min(vw - 40, tx + (Math.random() - 0.5) * 220 * scale));
      spawnLightning(
        topX,
        -12,
        tx,
        ty,
        3.5 * scale * intensity,
        42 * scale,
        tone,
        true,
        true
      );
      // Secondary jagged companion bolt streaking beside the main column
      spawnLightning(
        topX + (Math.random() - 0.5) * 85 * scale,
        -10,
        tx + (Math.random() - 0.5) * 110 * scale,
        ty + (Math.random() - 0.5) * 45 * scale,
        1.8 * scale,
        34 * scale,
        tone === "clash" ? (Math.random() < 0.5 ? "azure" : "jade") : tone,
        true,
        false
      );
      skyFlash = Math.max(skyFlash, Math.min(1, 0.85 * intensity));
      skyFlashX = tx;
      skyFlashTone = tone;
      camShake = Math.max(camShake, 5.2 * scale * intensity);
      stormIntensity = Math.min(1, stormIntensity + 0.38);

      spawnFlare(tx, ty, 52 * scale * intensity, tone);
      spawnShockwave(tx, ty, 175 * scale * intensity, 0.65, 3.0 * scale, tone);
      for (let k = 0; k < 10; k++) {
        const a = Math.random() * Math.PI * 2;
        const spd = (140 + Math.random() * 260) * scale;
        spawnParticle(
          tx,
          ty,
          Math.cos(a) * spd,
          Math.sin(a) * spd,
          (3.6 + Math.random() * 4.2) * scale,
          0.45 + Math.random() * 0.45,
          "shard",
          tone
        );
      }
    };

    const spawnProjectile = (
      x: number,
      y: number,
      vx: number,
      vy: number,
      size: number,
      kind: Projectile["kind"],
      owner: "azure" | "jade",
      homing = 0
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
          pr.spin = kind === "wind_blade" ? 15 : kind === "frost_ring" ? 9 : 0;
          pr.size = size;
          pr.age = 0;
          pr.life = 2.0;
          pr.homing = homing;
          pr.kind = kind;
          pr.owner = owner;
          return;
        }
      }
    };

    const captureGhost = (rig: DragonRig) => {
      for (let g = 0; g < rig.ghosts.length; g++) {
        const snap = rig.ghosts[g];
        if (!snap.active) {
          snap.active = true;
          snap.age = 0;
          snap.life = 0.28;
          snap.bellySign = rig.bellySign;
          snap.angle = rig.angle;
          for (let i = 0; i < SEGMENTS; i++) {
            snap.spine[i].x = rig.spine[i].x;
            snap.spine[i].y = rig.spine[i].y;
            snap.spine[i].angle = rig.spine[i].angle;
          }
          return;
        }
      }
    };

    const triggerClashExplosion = (cx: number, cy: number, scale: number, intensity = 1.0) => {
      spawnSkyThunder(cx, cy, scale, "clash", intensity);
      burstGaleStreaks(cx, cy, 0, 12, scale, "clash", true);
      spawnShockwave(cx, cy, 220 * scale * intensity, 0.85, 3.8 * scale, "azure");
      spawnShockwave(cx, cy, 168 * scale * intensity, 0.72, 3.0 * scale, "jade");
      for (let k = 0; k < 5; k++) {
        const a = Math.random() * Math.PI * 2;
        const r = (85 + Math.random() * 125) * scale * intensity;
        spawnLightning(
          cx,
          cy,
          cx + Math.cos(a) * r,
          cy + Math.sin(a) * r,
          2.4 * scale,
          26 * scale,
          k % 2 === 0 ? "azure" : "jade",
          true
        );
      }
      const cnt = Math.round(22 * intensity);
      for (let k = 0; k < cnt; k++) {
        const a = Math.random() * Math.PI * 2;
        const spd = (120 + Math.random() * 280) * scale;
        spawnParticle(
          cx,
          cy,
          Math.cos(a) * spd,
          Math.sin(a) * spd,
          (4.0 + Math.random() * 5.2) * scale,
          0.7 + Math.random() * 0.75,
          k % 3 === 0 ? "crystal" : k % 3 === 1 ? "petal" : "shard",
          k % 2 === 0 ? "azure" : "jade"
        );
      }
    };

    const fireDragonSkillVolley = (
      shooter: DragonRig,
      target: DragonRig,
      scale: number,
      burstStyle: "spread" | "homing" | "lightning" | "cyclone"
    ) => {
      const aim = Math.atan2(target.y - shooter.y, target.x - shooter.x);
      const sx = shooter.x + Math.cos(shooter.angle) * 16 * scale;
      const sy = shooter.y + Math.sin(shooter.angle) * 16 * scale;
      spawnFlare(sx, sy, 28 * scale, shooter.tone);

      if (burstStyle === "lightning") {
        // Sky-splitting Thiên Lôi + chain bolt arcing straight toward rival!
        const strikeX = target.x + (Math.random() - 0.5) * 65;
        const strikeY = target.y + (Math.random() - 0.5) * 55;
        spawnSkyThunder(strikeX, strikeY, scale * 0.92, shooter.tone, 0.95);
        spawnLightning(sx, sy, strikeX, strikeY, 2.7 * scale, 32 * scale, shooter.tone, true, true);
        if (Math.random() < 0.45) {
          target.hitFlash = 0.78;
        }
        return;
      }

      if (burstStyle === "cyclone") {
        // Roaring anime tornado vortex + howling gale gusts sweeping across battleground!
        spawnCyclone(
          sx + Math.cos(aim) * 35 * scale,
          sy + Math.sin(aim) * 20 * scale,
          Math.cos(aim) * 200 * scale,
          Math.sin(aim) * 150 * scale,
          scale * (1.05 + Math.random() * 0.35),
          shooter.tone,
          3.1
        );
        burstGaleStreaks(sx, sy, aim, 8, scale, shooter.tone, false);
        return;
      }

      if (burstStyle === "spread") {
        // 3-way anime fan barrage + sharp directional wind-gale slash!
        burstGaleStreaks(sx, sy, aim, 5, scale, shooter.tone, false);
        const spd = (shooter.tone === "jade" ? 650 : 620) * scale;
        const kind: Projectile["kind"] = shooter.tone === "jade" ? "wind_blade" : "ice_lance";
        for (const offset of [-0.24, 0, 0.24]) {
          const a = aim + offset;
          spawnProjectile(
            sx,
            sy,
            Math.cos(a) * spd,
            Math.sin(a) * spd,
            (shooter.tone === "jade" ? 21 : 18) * scale,
            kind,
            shooter.tone,
            0.35
          );
        }
        return;
      }

      // Seeking anime energy orb / frost ring
      const spd = 550 * scale;
      spawnProjectile(
        sx,
        sy,
        Math.cos(aim) * spd,
        Math.sin(aim) * spd,
        (shooter.tone === "jade" ? 20 : 19) * scale,
        shooter.tone === "jade" ? "jade_orb" : "frost_ring",
        shooter.tone,
        2.4
      );
    };

    const assignWildBehavior = (rig: DragonRig, rival: DragonRig, prefer?: AgentBehavior) => {
      const next: AgentBehavior =
        prefer ??
        (["hunt", "loop_dance", "flee", "ambush", "strafe_breath"][
          Math.floor(Math.random() * 5)
        ] as AgentBehavior);
      rig.behavior = next;
      rig.breathActive = 0;
      if (next === "loop_dance") {
        rig.behaviorTimer = 2.0 + Math.random() * 1.3;
        rig.loopDir = Math.random() < 0.5 ? 1 : -1;
        rig.loopRadius = Math.max(125, Math.min(205, vh * 0.19));
        // Roam freely across ALL 4 quadrants of the full screen (not just left side!)
        const wideX = vw * (0.18 + Math.random() * 0.64);
        const wideY = vh * (0.18 + Math.random() * 0.48);
        rig.loopAnchorX = Math.max(vw * 0.18, Math.min(vw * 0.82, wideX * 0.55 + rival.x * 0.45));
        rig.loopAnchorY = Math.max(vh * 0.18, Math.min(vh * 0.66, wideY * 0.55 + rival.y * 0.45));
        rig.loopTheta = Math.atan2(rig.y - rig.loopAnchorY, rig.x - rig.loopAnchorX);
      } else if (next === "flee") {
        rig.behaviorTimer = 1.8 + Math.random() * 1.1;
      } else if (next === "ambush") {
        rig.behaviorTimer = 1.65 + Math.random() * 0.85;
        spawnWindArc(rig.x, rig.y, rig.angle, 48, rig.tone);
        burstGaleStreaks(rig.x, rig.y, rig.angle, 6, 1, rig.tone, false);
        captureGhost(rig);
      } else if (next === "strafe_breath") {
        rig.behaviorTimer = 2.35 + Math.random() * 0.75;
      } else {
        rig.behaviorTimer = 2.0 + Math.random() * 1.2;
      }
    };

    const setPhase = (next: DragonSkillId, withSound = false) => {
      currentPhase = next;
      phaseDur = phaseDuration(next);
      phaseTime = 0;
      beamEndBoomFired = false;
      pearlPulseTimer = 0;
      beamWinner = Math.random() < 0.5 ? "azure" : "jade";
      chaseAttacker = Math.random() < 0.5 ? "azure" : "jade";
      chaseFlipFired = false;

      const idx = PHASE_ORDER.indexOf(next);
      if (idx >= 0) phaseIdx = idx;
      stormThunderTimer = 0;

      const s = dragonLen() / 480;
      const midX = (azure.x + jade.x) * 0.5;
      const midY = (azure.y + jade.y) * 0.5;

      if (next === "chaos_dance") {
        assignWildBehavior(azure, jade, "loop_dance");
        assignWildBehavior(jade, azure, "hunt");
        spawnSkyThunder(midX, midY, s * 0.95, "clash", 0.9);
        burstGaleStreaks(midX, midY, 0, 10, s, "clash", true);
      } else if (next === "chase_counter") {
        const hunter = chaseAttacker === "azure" ? azure : jade;
        const prey = chaseAttacker === "azure" ? jade : azure;
        assignWildBehavior(hunter, prey, "hunt");
        assignWildBehavior(prey, hunter, "flee");
        burstGaleStreaks(prey.x, prey.y, Math.atan2(prey.y - hunter.y, prey.x - hunter.x), 12, s, prey.tone, false);
        spawnCyclone(midX, midY, (Math.random() - 0.5) * 140 * s, -20 * s, s * 1.2, prey.tone, 3.0);
      } else if (next === "storm_barrage") {
        azure.breathActive = 0;
        jade.breathActive = 0;
        spawnSkyThunder(vw * 0.34, vh * 0.32, s * 1.12, "azure", 1.1);
        spawnSkyThunder(vw * 0.68, vh * 0.42, s * 1.12, "jade", 1.05);
        spawnCyclone(vw * 0.28, vh * 0.44, 130 * s, -12 * s, s * 1.25, "azure", 3.5);
        spawnCyclone(vw * 0.72, vh * 0.46, -130 * s, 14 * s, s * 1.25, "jade", 3.5);
        burstGaleStreaks(vw * 0.5, vh * 0.38, -0.2, 16, s, "clash", false);
      } else if (next === "pearl_clash") {
        azure.breathActive = 0;
        jade.breathActive = 0;
        spawnSkyThunder(vw * 0.53, vh * 0.34, s * 1.05, "clash", 1.0);
        burstGaleStreaks(vw * 0.53, vh * 0.34, 0, 12, s, "clash", true);
      } else {
        // beam_clash
        azure.breathActive = 0;
        jade.breathActive = 0;
        spawnSkyThunder(vw * 0.53, vh * 0.26, s * 1.05, "clash", 0.98);
        burstGaleStreaks(vw * 0.53, vh * 0.26, 0, 12, s, "clash", true);
      }

      if (withSound) {
        if (next === "beam_clash") playUiSound("dragon_breath");
        else if (next === "pearl_clash") playUiSound("dragon_vortex");
        else if (next === "storm_barrage") playUiSound("dragon_lightning");
        else if (next === "chase_counter") playUiSound("dragon_clash");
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

    /** Reactive Dodge Sensor: detects imminent enemy projectiles & triggers anime barrel-dodge + afterimage! */
    const checkIncomingDodge = (rig: DragonRig, rival: DragonRig, scale: number) => {
      if (rig.dodgeCooldown > 0 || rig.behavior === "dodge" || currentPhase === "beam_clash") return;
      for (let i = 0; i < PROJECTILE_POOL; i++) {
        const pr = projectiles[i];
        if (!pr.active || pr.owner === rig.tone) continue;
        const dx = rig.x - pr.x;
        const dy = rig.y - pr.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 205 * scale || dist < 24) continue;
        // Check if projectile is actually headed toward our dragon's head!
        const pSpd = Math.hypot(pr.vx, pr.vy) || 1;
        const dot = (dx * pr.vx + dy * pr.vy) / (dist * pSpd);
        if (dot > 0.72) {
          // DODGE!! Snap sharply perpendicular to projectile trajectory with anime afterimage & wind shear!
          const projAng = Math.atan2(pr.vy, pr.vx);
          // Pick side that keeps dragon cleanly inside screen bounds
          const leftAng = projAng - Math.PI * 0.56;
          const rightAng = projAng + Math.PI * 0.56;
          const lx = rig.x + Math.cos(leftAng) * 140;
          const ly = rig.y + Math.sin(leftAng) * 140;
          const leftInside = lx > vw * 0.1 && lx < vw * 0.9 && ly > vh * 0.1 && ly < vh * 0.78;
          rig.dodgeAngle = leftInside ? leftAng : rightAng;
          rig.behavior = "dodge";
          rig.behaviorTimer = 0.46;
          rig.dodgeCooldown = 1.25;
          rig.breathActive = 0;
          captureGhost(rig);
          spawnWindArc(rig.x, rig.y, rig.dodgeAngle, 44 * scale, rig.tone);
          // Counter-fire a quick retaliatory shot mid-dodge!
          if (Math.random() < 0.65) {
            fireDragonSkillVolley(rig, rival, scale, Math.random() < 0.5 ? "homing" : "lightning");
          }
          return;
        }
      }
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
      // Soft arena wall cushion so wild chaotic flights NEVER leave viewport unseen
      const padX = Math.max(95, vw * 0.075);
      const padTop = Math.max(76, vh * 0.09);
      const padBot = Math.max(130, vh * 0.19);
      const clampedTx = Math.max(padX, Math.min(vw - padX, tx));
      const clampedTy = Math.max(padTop, Math.min(vh - padBot, ty));

      const dx = clampedTx - rig.x;
      const dy = clampedTy - rig.y;
      const dist = Math.hypot(dx, dy);

      if (forcedAimAngle !== undefined && dist < 100 * scale) {
        rig.x += dx * Math.min(1, dt * 4.8);
        rig.y += dy * Math.min(1, dt * 4.8);
        rig.angle = wrapAngle(rig.angle + wrapAngle(forcedAimAngle - rig.angle) * Math.min(1, dt * 7.2));
        rig.speed += (140 - rig.speed) * Math.min(1, dt * 5);
      } else {
        const wantAng = Math.atan2(dy, dx);
        const diff = wrapAngle(wantAng - rig.angle);
        const maxTurn = turnRate * dt;
        rig.angle = wrapAngle(rig.angle + Math.max(-maxTurn, Math.min(maxTurn, diff)));
        const spd = desiredSpeed * (dist < 110 ? 0.72 + (dist / 110) * 0.28 : 1);
        rig.speed += (spd - rig.speed) * Math.min(1, dt * 6.5);
        rig.x += Math.cos(rig.angle) * rig.speed * dt;
        rig.y += Math.sin(rig.angle) * rig.speed * dt;

        // Hard soft-bounce clamp if extreme speed hits outer edge
        if (rig.x < 40) rig.x = 40;
        if (rig.x > vw - 40) rig.x = vw - 40;
        if (rig.y < 48) rig.y = 48;
        if (rig.y > vh - 70) rig.y = vh - 70;
      }

      // Smooth, refresh-rate-independent 3D banking roll (fixes 120Hz/144Hz zero-crossing trap!)
      const cosA = Math.cos(rig.angle);
      if (cosA > 0.22) rig.bellyTarget = 1;
      else if (cosA < -0.22) rig.bellyTarget = -1;
      const bellyDiff = rig.bellyTarget - rig.bellySign;
      const bellyStep = Math.min(Math.abs(bellyDiff), dt * 13.0);
      rig.bellySign += Math.sign(bellyDiff) * bellyStep;

      rig.hitFlash = Math.max(0, rig.hitFlash - dt * 2.5);
      rig.dodgeCooldown = Math.max(0, rig.dodgeCooldown - dt);
      rig.fireCooldown = Math.max(0, rig.fireCooldown - dt);

      // Spawn speed-afterimage ghosts during dodge / ambush bursts
      if (rig.behavior === "dodge" || rig.behavior === "ambush") {
        rig.ghostTimer -= dt;
        if (rig.ghostTimer <= 0) {
          rig.ghostTimer = 0.085;
          captureGhost(rig);
        }
      }
      for (let g = 0; g < rig.ghosts.length; g++) {
        const sn = rig.ghosts[g];
        if (!sn.active) continue;
        sn.age += dt;
        if (sn.age >= sn.life) sn.active = false;
      }

      // Update rigid-skull + fluid articulated serpentine spine
      const cosH = Math.cos(rig.angle);
      const sinH = Math.sin(rig.angle);
      rig.spine[0].x = rig.x;
      rig.spine[0].y = rig.y;
      rig.spine[0].angle = rig.angle;

      const wildWhip =
        rig.behavior === "flee" || rig.behavior === "dodge" || rig.behavior === "loop_dance"
          ? 1.55
          : rig.behavior === "ambush"
            ? 1.35
            : 1.0;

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
          const hoverBoost = forcedAimAngle !== undefined ? 1.8 : 1.0;
          const sway =
            Math.sin(globalTime * 7.6 + rig.swayPhase - i * 0.29) *
            (0.32 + bodyFrac * bodyFrac * 1.5) *
            wildWhip *
            hoverBoost *
            scale *
            dt *
            16;
          const pullBackX = forcedAimAngle !== undefined ? -cosH * segLen * 0.14 : 0;
          const pullBackY = forcedAimAngle !== undefined ? -sinH * segLen * 0.14 : 0;
          cur.x = prev.x - Math.cos(ang) * segLen - Math.sin(ang) * sway + pullBackX;
          cur.y = prev.y - Math.sin(ang) * segLen + Math.cos(ang) * sway + pullBackY;
          const rx = prev.x - cur.x;
          const ry = prev.y - cur.y;
          const rAng = Math.atan2(ry, rx);
          cur.x = prev.x - Math.cos(rAng) * segLen;
          cur.y = prev.y - Math.sin(rAng) * segLen;
          cur.angle = rAng;
        }
      }

      // Backward slipstream silk whiskers
      const dH = segLen * (SEGMENTS - 1) * 0.21;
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
            Math.sin(globalTime * 7.4 + rig.swayPhase - k * 0.46 + phaseOff) *
            (1.2 + frac * 3.8) *
            scale;
          const txW = p.x + backX * segW + upX * (lift * 1.4 * scale + wave);
          const tyW = p.y + backY * segW + upY * (lift * 1.4 * scale + wave);
          const lx = c.x + (txW - c.x) * Math.min(1, dt * 18);
          const ly = c.y + (tyW - c.y) * Math.min(1, dt * 18);
          const ang = Math.atan2(ly - p.y, lx - p.x);
          c.x = p.x + Math.cos(ang) * segW;
          c.y = p.y + Math.sin(ang) * segW;
        }
      };
      updateWhisker(
        rig.whiskerA,
        headMid.x + upX * (dH * 0.045),
        headMid.y + upY * (dH * 0.045),
        0,
        8.4 * scale,
        1
      );
      updateWhisker(
        rig.whiskerB,
        headMid.x + upX * (dH * 0.01),
        headMid.y + upY * (dH * 0.01),
        2.1,
        7.6 * scale,
        -0.7
      );
    };

    /** Autonomous Reactive Agent Tick for `chaos_dance` & `chase_counter`! */
    const runReactiveAgent = (
      rig: DragonRig,
      rival: DragonRig,
      dt: number,
      segLen: number,
      scale: number
    ) => {
      checkIncomingDodge(rig, rival, scale);
      rig.behaviorTimer -= dt;

      if (rig.behavior === "dodge") {
        // High-G burst perpendicular dodge!
        rig.chargeGlow = 0.55;
        const tx = rig.x + Math.cos(rig.dodgeAngle) * 260;
        const ty = rig.y + Math.sin(rig.dodgeAngle) * 260;
        steerDragon(rig, tx, ty, 760 * scale, 9.5, dt, segLen, scale);
        if (rig.behaviorTimer <= 0) {
          // Immediately snap into Ambush Counter or Loop Dance after dodging!
          assignWildBehavior(rig, rival, Math.random() < 0.6 ? "ambush" : "loop_dance");
        }
        return;
      }

      if (rig.behavior === "flee") {
        // Frantic evasive fleeing away from rival with wild zig-zag weaving!
        rig.chargeGlow = 0.2;
        rig.breathActive = 0;
        const awayAng = Math.atan2(rig.y - rival.y, rig.x - rival.x);
        const zig = Math.sin(globalTime * 5.8 + rig.swayPhase) * 0.85;
        let fleeX = rig.x + Math.cos(awayAng + zig) * 320;
        let fleeY = rig.y + Math.sin(awayAng + zig) * 260;
        // If cornered near screen edge, curve aggressively toward opposite quadrant!
        if (rig.x < vw * 0.16 || rig.x > vw * 0.84 || rig.y < vh * 0.16 || rig.y > vh * 0.74) {
          fleeX = rig.x < vw * 0.5 ? vw * 0.82 : vw * 0.18;
          fleeY = vh * 0.36 + Math.sin(globalTime * 4.2 + rig.swayPhase) * (vh * 0.26);
        }
        steerDragon(rig, fleeX, fleeY, 590 * scale, 6.2, dt, segLen, scale);

        // Occasional desperate defensive rear-shot / cyclone while fleeing!
        if (rig.fireCooldown <= 0) {
          rig.fireCooldown = 1.15;
          fireDragonSkillVolley(rig, rival, scale, Math.random() < 0.45 ? "cyclone" : "homing");
        }

        if (rig.behaviorTimer <= 0) {
          // DRAMATIC ANIME TURNAROUND — Fleeing dragon flips into Hồi Mã Thương Ambush Counter!
          assignWildBehavior(rig, rival, "ambush");
          fireDragonSkillVolley(rig, rival, scale, "spread");
        }
        return;
      }

      if (rig.behavior === "ambush") {
        // Blistering counter-attack charge straight at rival with afterimage trail!
        rig.chargeGlow = 0.78;
        const leadX = rival.x + Math.cos(rival.angle) * 75;
        const leadY = rival.y + Math.sin(rival.angle) * 75;
        steerDragon(rig, leadX, leadY, 720 * scale, 6.8, dt, segLen, scale);

        if (rig.fireCooldown <= 0) {
          rig.fireCooldown = 0.72;
          fireDragonSkillVolley(
            rig,
            rival,
            scale,
            Math.random() < 0.5 ? "spread" : "lightning"
          );
        }
        if (rig.behaviorTimer <= 0) {
          assignWildBehavior(rig, rival, Math.random() < 0.55 ? "loop_dance" : "strafe_breath");
        }
        return;
      }

      if (rig.behavior === "loop_dance") {
        // Wild acrobatic 360° anime spinning aerial loop with ribbon-twist modulation!
        rig.chargeGlow = 0.42;
        rig.loopTheta += rig.loopDir * 3.8 * dt;
        // Shift anchor smoothly toward battle action so loops feel dynamic and alive
        rig.loopAnchorX += (rival.x - rig.loopAnchorX) * dt * 0.46;
        rig.loopAnchorY += (rival.y - rig.loopAnchorY) * dt * 0.46;
        const ribbonTwist = 1 + Math.sin(rig.loopTheta * 2) * 0.26;
        const tx = rig.loopAnchorX + Math.cos(rig.loopTheta) * (rig.loopRadius * 1.35 * ribbonTwist);
        const ty = rig.loopAnchorY + Math.sin(rig.loopTheta) * (rig.loopRadius * 0.88);
        steerDragon(rig, tx, ty, 610 * scale, 7.6, dt, segLen, scale);

        if (rig.fireCooldown <= 0) {
          rig.fireCooldown = 0.9;
          fireDragonSkillVolley(
            rig,
            rival,
            scale,
            Math.random() < 0.5 ? "homing" : "spread"
          );
        }
        if (rig.behaviorTimer <= 0) {
          assignWildBehavior(rig, rival);
        }
        return;
      }

      if (rig.behavior === "strafe_breath") {
        // Sweeping moving Dragon Breath while banking across the rival!
        const aimToRival = Math.atan2(rival.y - rig.y, rival.x - rig.x);
        const sweepAng = aimToRival + Math.sin(globalTime * 3.2 + rig.swayPhase) * 0.34;
        const tx = rival.x - Math.cos(sweepAng) * 210 * scale;
        const ty = rival.y - Math.sin(sweepAng) * 150 * scale;
        steerDragon(rig, tx, ty, 470 * scale, 6.2, dt, segLen, scale);

        const diffAim = Math.abs(wrapAngle(aimToRival - rig.angle));
        const firing = diffAim < 1.15 && rig.behaviorTimer > 0.25;
        rig.breathActive += ((firing ? 1 : 0) - rig.breathActive) * Math.min(1, dt * 9);
        rig.chargeGlow = 0.35 + rig.breathActive * 0.65;
        rig.breathLen = (320 + Math.sin(globalTime * 14) * 35) * scale;

        // If rival gets swept by our moving breath, rival flashes hit & flees!
        if (rig.breathActive > 0.4) {
          stormIntensity = Math.min(1, stormIntensity + dt * 1.6);
          if (Math.random() < dt * 10) {
            spawnWindStreak(
              rig.x + Math.cos(rig.angle) * 35 * scale,
              rig.y + Math.sin(rig.angle) * 35 * scale,
              rig.angle + (Math.random() - 0.5) * 0.3,
              920 * scale,
              150 * scale,
              rig.tone
            );
          }
          const distR = Math.hypot(rival.x - rig.x, rival.y - rig.y);
          if (distR < rig.breathLen + 65 && diffAim < 0.52) {
            if (rival.hitFlash < 0.25) {
              rival.hitFlash = 0.78;
              spawnFlare(rival.x, rival.y, 40 * scale, rig.tone);
            }
            if (rival.behavior !== "flee" && rival.behavior !== "dodge") {
              assignWildBehavior(rival, rig, "flee");
            }
          }
        }
        if (rig.behaviorTimer <= 0) {
          rig.breathActive = 0;
          assignWildBehavior(rig, rival, "loop_dance");
        }
        return;
      }

      // Default `hunt`: fierce weaving pursuit
      rig.chargeGlow = 0.38;
      const flank = Math.sin(globalTime * 3.4 + rig.swayPhase) * 130 * scale;
      const perpAng = Math.atan2(rival.y - rig.y, rival.x - rig.x) + Math.PI * 0.5;
      const tx = rival.x + Math.cos(perpAng) * flank;
      const ty = rival.y + Math.sin(perpAng) * flank;
      steerDragon(rig, tx, ty, 560 * scale, 5.6, dt, segLen, scale);

      if (rig.fireCooldown <= 0) {
        rig.fireCooldown = 0.88;
        const r = Math.random();
        fireDragonSkillVolley(
          rig,
          rival,
          scale,
          r < 0.35 ? "spread" : r < 0.65 ? "homing" : r < 0.88 ? "lightning" : "cyclone"
        );
      }
      if (rig.behaviorTimer <= 0) {
        assignWildBehavior(rig, rival);
      }
    };

    const drawSpineWebGl = (
      spine: SpineNode[],
      headAngle: number,
      bellySign: number,
      spineYNorm: number,
      tone: "azure" | "jade",
      tex: WebGLTexture,
      texW: number,
      texH: number,
      dLen: number,
      isDark: boolean,
      alpha: number,
      chargeGlow: number,
      hitFlash: number,
      ghostMode: boolean,
      shakeX = 0,
      shakeY = 0
    ) => {
      if (!glState) return;
      const gl = glState.gl;
      const dH = dLen * (texH / texW);
      const topExt = spineYNorm * dH;
      const botExt = (1 - spineYNorm) * dH;
      const cosH = Math.cos(headAngle);
      const sinH = Math.sin(headAngle);
      const vd = glState.vertexData;
      // Read-only visual thickness floor during the brief ~45ms flip crossing (never mutates rig.bellySign!)
      const safeBelly =
        Math.abs(bellySign) < 0.34 ? (bellySign >= 0 ? 0.34 : -0.34) : bellySign;

      for (let i = 0; i < SEGMENTS; i++) {
        const n = spine[i];
        let tx: number;
        let ty: number;
        if (i <= HEAD_RIGID_SEGS) {
          tx = cosH;
          ty = sinH;
        } else if (i < SEGMENTS - 1) {
          tx = spine[i - 1].x - spine[i + 1].x;
          ty = spine[i - 1].y - spine[i + 1].y;
          const l = Math.hypot(tx, ty) || 1;
          tx /= l;
          ty /= l;
        } else {
          tx = Math.cos(n.angle);
          ty = Math.sin(n.angle);
        }

        const bnx = -ty * safeBelly;
        const bny = tx * safeBelly;
        const texU = 1.0 - i / (SEGMENTS - 1);
        const base = i * 8;

        vd[base + 0] = n.x - bnx * topExt + shakeX;
        vd[base + 1] = n.y - bny * topExt + shakeY;
        vd[base + 2] = texU;
        vd[base + 3] = 0.0;

        vd[base + 4] = n.x + bnx * botExt + shakeX;
        vd[base + 5] = n.y + bny * botExt + shakeY;
        vd[base + 6] = texU;
        vd[base + 7] = 1.0;
      }

      gl.useProgram(glState.program);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform2f(glState.uRes, vw, vh);
      gl.uniform1f(glState.uAlpha, alpha);
      gl.uniform1f(glState.uTime, globalTime);
      gl.uniform1f(glState.uDark, isDark ? 1.0 : 0.0);
      if (tone === "azure") {
        gl.uniform3f(glState.uElemColor, 0.36, 0.84, 1.0);
      } else {
        gl.uniform3f(glState.uElemColor, 0.24, 0.96, 0.66);
      }
      gl.uniform1f(glState.uChargeGlow, chargeGlow);
      gl.uniform1f(glState.uHitFlash, hitFlash);
      gl.uniform1f(glState.uGhostMode, ghostMode ? 1.0 : 0.0);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.bindVertexArray(glState.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, glState.vbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, vd);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, SEGMENTS * 2);
      gl.bindVertexArray(null);
    };

    const tick = (now: number) => {
      if (!running || !glState) return;
      if (!enabledRef.current || focusModeRef.current || prefersReduced()) {
        stopDuelLoop();
        return;
      }

      const dt = Math.min(0.04, Math.max(0.001, (now - lastPerf) / 1000));
      lastPerf = now;

      if (document.visibilityState !== "visible") {
        rafId = window.requestAnimationFrame(tick);
        return;
      }

      globalTime += dt;
      phaseTime += dt;
      clashCooldown = Math.max(0, clashCooldown - dt);

      if (phaseTime >= phaseDur) {
        phaseIdx = (phaseIdx + 1) % PHASE_ORDER.length;
        setPhase(PHASE_ORDER[phaseIdx], false);
      }

      const u = Math.min(1, phaseTime / phaseDur);
      const dLen = dragonLen();
      const scale = dLen / 480;
      const segLen = dLen / (SEGMENTS - 1);

      // =====================================================================
      // 1) EXECUTE ACTIVE ANIME COMBAT PHASE
      // =====================================================================
      let beamFirePower = 0;
      let beamChargePower = 0;
      let beamClashX = vw * 0.53;
      let beamClashY = vh * 0.28;
      let pearlVisible = 0;
      const pearlX = vw * 0.53 + Math.sin(globalTime * 0.9) * (vw * 0.09);
      const pearlY = vh * 0.34 + Math.cos(globalTime * 1.1) * (vh * 0.07);

      if (currentPhase === "chaos_dance") {
        runReactiveAgent(azure, jade, dt, segLen, scale);
        runReactiveAgent(jade, azure, dt, segLen, scale);
        // Periodic chaotic sky-thunder & storm cyclone matching the wild duel
        stormThunderTimer += dt;
        if (stormThunderTimer > 2.35) {
          stormThunderTimer = 0;
          const striker = Math.random() < 0.5 ? azure : jade;
          const victim = striker === azure ? jade : azure;
          if (Math.random() < 0.62) {
            spawnSkyThunder(
              victim.x + (Math.random() - 0.5) * 90,
              victim.y + (Math.random() - 0.5) * 60,
              scale,
              striker.tone,
              0.92
            );
          } else {
            spawnCyclone(
              (azure.x + jade.x) * 0.5,
              (azure.y + jade.y) * 0.5,
              (Math.random() - 0.5) * 180 * scale,
              (Math.random() - 0.5) * 80 * scale,
              scale * 1.15,
              striker.tone,
              3.2
            );
          }
        }
      } else if (currentPhase === "chase_counter") {
        stormIntensity = Math.max(stormIntensity, 0.72);
        // First half: intense chase & desperate dodging; second half: dramatic reversal counter-attack!
        if (!chaseFlipFired && u >= 0.48) {
          chaseFlipFired = true;
          const oldPrey = chaseAttacker === "azure" ? jade : azure;
          const oldHunter = chaseAttacker === "azure" ? azure : jade;
          assignWildBehavior(oldPrey, oldHunter, "ambush");
          assignWildBehavior(oldHunter, oldPrey, "flee");
          fireDragonSkillVolley(oldPrey, oldHunter, scale, "spread");
          spawnSkyThunder(oldPrey.x, oldPrey.y, scale * 1.05, oldPrey.tone, 1.05);
          spawnCyclone(
            (oldPrey.x + oldHunter.x) * 0.5,
            (oldPrey.y + oldHunter.y) * 0.5,
            Math.cos(Math.atan2(oldHunter.y - oldPrey.y, oldHunter.x - oldPrey.x)) * 180 * scale,
            Math.sin(Math.atan2(oldHunter.y - oldPrey.y, oldHunter.x - oldPrey.x)) * 120 * scale,
            scale * 1.25,
            oldPrey.tone,
            3.2
          );
          burstGaleStreaks(oldPrey.x, oldPrey.y, oldPrey.angle, 10, scale, oldPrey.tone, false);
        }
        runReactiveAgent(azure, jade, dt, segLen, scale);
        runReactiveAgent(jade, azure, dt, segLen, scale);
      } else if (currentPhase === "beam_clash") {
        azure.breathActive = 0;
        jade.breathActive = 0;
        const leftX = Math.max(vw * 0.24, 260);
        const rightX = Math.min(vw * 0.82, vw - 150);
        const hoverY = vh * 0.26 + Math.sin(globalTime * 2.5) * 22;
        const hoverY2 = vh * 0.26 + Math.sin(globalTime * 2.5 + 1.5) * 22;

        const readyToBeam =
          Math.hypot(azure.x - leftX, azure.y - hoverY) < 175 &&
          Math.hypot(jade.x - rightX, jade.y - hoverY2) < 175;

        beamChargePower = readyToBeam && u > 0.12 && u < 0.84 ? Math.min(1, (u - 0.12) * 7) : 0;
        beamFirePower =
          readyToBeam && u > 0.23 && u < 0.84 ? Math.sin(((u - 0.23) / 0.61) * Math.PI) : 0;
        azure.chargeGlow = Math.max(beamChargePower, beamFirePower);
        jade.chargeGlow = Math.max(beamChargePower, beamFirePower);

        const aimAz = Math.atan2(jade.y - azure.y, jade.x - azure.x);
        const aimJd = Math.atan2(azure.y - jade.y, azure.x - jade.x);
        steerDragon(azure, leftX, hoverY, 660 * scale, 6.2, dt, segLen, scale, aimAz);
        steerDragon(jade, rightX, hoverY2, 660 * scale, 6.2, dt, segLen, scale, aimJd);

        // One dragon gradually overpowers the clash!
        const pushDir = beamWinner === "azure" ? 1 : -1;
        const pushProgress = u > 0.55 ? ((u - 0.55) / 0.3) * 0.32 * pushDir : 0;
        const tug = Math.sin(globalTime * 4.6) * 0.08 + pushProgress;
        const ratio = Math.max(0.14, Math.min(0.86, 0.5 + tug));
        beamClashX = azure.x + (jade.x - azure.x) * ratio;
        beamClashY = azure.y + (jade.y - azure.y) * ratio;

        if (beamFirePower > 0.18) {
          stormIntensity = Math.max(stormIntensity, 0.85);
          pearlPulseTimer += dt;
          if (pearlPulseTimer > 0.24) {
            pearlPulseTimer = 0;
            const ang = Math.random() * Math.PI * 2;
            const r = (75 + Math.random() * 110) * scale;
            spawnLightning(
              beamClashX,
              beamClashY,
              beamClashX + Math.cos(ang) * r,
              beamClashY + Math.sin(ang) * r,
              2.3 * scale,
              22 * scale,
              Math.random() < 0.5 ? "azure" : "jade",
              true
            );
            burstGaleStreaks(beamClashX, beamClashY, 0, 5, scale, "clash", true);
            if (Math.random() < 0.48) {
              spawnShockwave(
                beamClashX,
                beamClashY,
                165 * scale,
                0.62,
                2.8 * scale,
                Math.random() < 0.5 ? "azure" : "jade"
              );
            }
          }
          // Blazing Sky-Thunder repeatedly hammering the beam collision core!
          stormThunderTimer += dt;
          if (stormThunderTimer > 0.95) {
            stormThunderTimer = 0;
            spawnSkyThunder(
              beamClashX + (Math.random() - 0.5) * 60,
              beamClashY,
              scale * 1.05,
              Math.random() < 0.5 ? "azure" : "jade",
              0.95
            );
          }
        }
        if (!beamEndBoomFired && u >= 0.82 && readyToBeam) {
          beamEndBoomFired = true;
          const loser = beamWinner === "azure" ? jade : azure;
          const winner = beamWinner === "azure" ? azure : jade;
          loser.hitFlash = 1.0;
          winner.hitFlash = 0.5;
          triggerClashExplosion(beamClashX, beamClashY, scale, 1.45);
          // Twin storm tornadoes spun off by the beam-clash explosion!
          spawnCyclone(beamClashX - 65 * scale, beamClashY + 25 * scale, -140 * scale, 18 * scale, scale * 1.25, "azure", 3.4);
          spawnCyclone(beamClashX + 65 * scale, beamClashY + 25 * scale, 140 * scale, -15 * scale, scale * 1.25, "jade", 3.4);
          // Knocked-back loser immediately flees while winner hunts!
          assignWildBehavior(loser, winner, "flee");
          assignWildBehavior(winner, loser, "hunt");
        }
      } else if (currentPhase === "pearl_clash") {
        azure.breathActive = 0;
        jade.breathActive = 0;
        pearlVisible = Math.sin(u * Math.PI);
        stormIntensity = Math.max(stormIntensity, 0.82 * pearlVisible);
        azure.chargeGlow = 0.52 * pearlVisible;
        jade.chargeGlow = 0.52 * pearlVisible;
        // High-speed chaotic breathing radius Yin-Yang 360° spiral!
        const breathe = 1 + Math.sin(globalTime * 3.2) * 0.24;
        const rx = Math.max(195, Math.min(310, vw * 0.19)) * breathe;
        const ry = Math.max(125, Math.min(200, vh * 0.18)) * breathe;
        const orbitAng = globalTime * 2.45;
        steerDragon(
          azure,
          pearlX + Math.cos(orbitAng) * rx,
          pearlY + Math.sin(orbitAng) * ry,
          560 * scale,
          5.8,
          dt,
          segLen,
          scale
        );
        steerDragon(
          jade,
          pearlX + Math.cos(orbitAng + Math.PI) * rx,
          pearlY + Math.sin(orbitAng + Math.PI) * ry,
          560 * scale,
          5.8,
          dt,
          segLen,
          scale
        );

        pearlPulseTimer += dt;
        if (pearlPulseTimer > 0.85 && pearlVisible > 0.3) {
          pearlPulseTimer = 0;
          spawnSkyThunder(pearlX, pearlY, scale * 1.0, Math.random() < 0.5 ? "azure" : "jade", 0.92);
          burstGaleStreaks(pearlX, pearlY, 0, 8, scale, "clash", true);
          spawnShockwave(pearlX, pearlY, 250 * scale, 0.9, 3.2 * scale, "azure");
          spawnShockwave(pearlX, pearlY, 190 * scale, 0.78, 2.5 * scale, "jade");
          spawnLightning(azure.x, azure.y, pearlX, pearlY, 2.2 * scale, 24 * scale, "azure", true);
          spawnLightning(jade.x, jade.y, pearlX, pearlY, 2.2 * scale, 24 * scale, "jade", true);
          fireDragonSkillVolley(azure, jade, scale, "homing");
          fireDragonSkillVolley(jade, azure, scale, "spread");
        }
      } else {
        // `storm_barrage` — Full Thiên Lôi Cuồng Bão: relentless sky thunder, hurricane wind & twin tornadoes!
        azure.breathActive = 0;
        jade.breathActive = 0;
        stormIntensity = 1.0;
        stormDirAngle = Math.sin(globalTime * 1.3) * 0.35 - 0.18;
        checkIncomingDodge(azure, jade, scale);
        checkIncomingDodge(jade, azure, scale);

        stormThunderTimer += dt;
        if (stormThunderTimer > 0.78) {
          stormThunderTimer = 0;
          const strikeTone: ElementTone = Math.random() < 0.5 ? "azure" : "jade";
          const sx = vw * (0.14 + Math.random() * 0.72);
          const sy = vh * (0.24 + Math.random() * 0.44);
          spawnSkyThunder(sx, sy, scale * 1.08, strikeTone, 1.0);
          if (Math.random() < 0.52) {
            spawnCyclone(
              sx,
              sy,
              (Math.random() < 0.5 ? 1 : -1) * (120 + Math.random() * 90) * scale,
              (Math.random() - 0.5) * 45 * scale,
              scale * (1.1 + Math.random() * 0.35),
              strikeTone,
              3.2
            );
          }
        }

        if (azure.behavior === "dodge") {
          runReactiveAgent(azure, jade, dt, segLen, scale);
        } else {
          azure.chargeGlow = 0.65;
          const ax = vw * 0.52 + Math.sin(globalTime * 1.25) * (vw * 0.38);
          const ay = vh * 0.18 + Math.sin(globalTime * 2.9) * (vh * 0.09);
          steerDragon(azure, ax, ay, 530 * scale, 5.2, dt, segLen, scale);
          if (azure.fireCooldown <= 0) {
            azure.fireCooldown = 0.54;
            const r = Math.random();
            fireDragonSkillVolley(
              azure,
              jade,
              scale,
              r < 0.42 ? "lightning" : r < 0.74 ? "spread" : r < 0.9 ? "homing" : "cyclone"
            );
          }
        }

        if (jade.behavior === "dodge") {
          runReactiveAgent(jade, azure, dt, segLen, scale);
        } else {
          jade.chargeGlow = 0.65;
          const jx = vw * 0.52 - Math.sin(globalTime * 1.38) * (vw * 0.38);
          const jy = vh * 0.54 + Math.cos(globalTime * 3.1) * (vh * 0.13);
          steerDragon(jade, jx, jy, 550 * scale, 5.4, dt, segLen, scale);
          if (jade.fireCooldown <= 0) {
            jade.fireCooldown = 0.5;
            const r = Math.random();
            fireDragonSkillVolley(
              jade,
              azure,
              scale,
              r < 0.44 ? "spread" : r < 0.72 ? "cyclone" : r < 0.88 ? "lightning" : "homing"
            );
          }
        }
      }

      // =====================================================================
      // 2) LIVE CLASHES, PROJECTILE INTERCEPTIONS & CYCLONES
      // =====================================================================
      const headDist = Math.hypot(azure.x - jade.x, azure.y - jade.y);
      if (headDist < 135 * scale && clashCooldown <= 0 && currentPhase !== "beam_clash") {
        clashCooldown = 0.95;
        azure.hitFlash = 0.95;
        jade.hitFlash = 0.95;
        triggerClashExplosion((azure.x + jade.x) * 0.5, (azure.y + jade.y) * 0.5, scale, 1.15);
        // After a violent collision, one dragon recoils into a flee/loop while the other pursues!
        if (currentPhase === "chaos_dance") {
          if (Math.random() < 0.5) {
            assignWildBehavior(azure, jade, "flee");
            assignWildBehavior(jade, azure, "hunt");
          } else {
            assignWildBehavior(jade, azure, "flee");
            assignWildBehavior(azure, jade, "hunt");
          }
        }
      }

      // Update projectiles (homing + mid-air projectile-vs-projectile clash + dragon hits!)
      for (let i = 0; i < PROJECTILE_POOL; i++) {
        const pr = projectiles[i];
        if (!pr.active) continue;
        pr.age += dt;
        if (pr.age >= pr.life || pr.x < -100 || pr.x > vw + 100 || pr.y < -100 || pr.y > vh + 100) {
          pr.active = false;
          continue;
        }
        const target = pr.owner === "azure" ? jade : azure;
        if (pr.homing > 0) {
          const curAng = Math.atan2(pr.vy, pr.vx);
          const wantAng = Math.atan2(target.y - pr.y, target.x - pr.x);
          const spd = Math.hypot(pr.vx, pr.vy);
          const nextAng = wrapAngle(curAng + Math.max(-pr.homing * dt, Math.min(pr.homing * dt, wrapAngle(wantAng - curAng))));
          pr.vx = Math.cos(nextAng) * spd;
          pr.vy = Math.sin(nextAng) * spd;
        }
        pr.x += pr.vx * dt;
        pr.y += pr.vy * dt;
        pr.angle = pr.spin !== 0 ? pr.angle + pr.spin * dt : Math.atan2(pr.vy, pr.vx);

        // Mid-air projectile-vs-projectile clash (Ice Lance slicing Emerald Wind-Blade!)
        let intercepted = false;
        for (let j = i + 1; j < PROJECTILE_POOL; j++) {
          const other = projectiles[j];
          if (!other.active || other.owner === pr.owner) continue;
          if (Math.hypot(pr.x - other.x, pr.y - other.y) < (pr.size + other.size) * 1.15) {
            pr.active = false;
            other.active = false;
            intercepted = true;
            const mx = (pr.x + other.x) * 0.5;
            const my = (pr.y + other.y) * 0.5;
            spawnFlare(mx, my, 32 * scale, "clash");
            spawnShockwave(mx, my, 85 * scale, 0.42, 2.0 * scale, "clash");
            for (let s = 0; s < 6; s++) {
              const a = Math.random() * Math.PI * 2;
              const spd = (90 + Math.random() * 170) * scale;
              spawnParticle(mx, my, Math.cos(a) * spd, Math.sin(a) * spd, 4 * scale, 0.48, "shard", s % 2 === 0 ? "azure" : "jade");
            }
            break;
          }
        }
        if (intercepted) continue;

        // Hit rival head or chest
        const hitDist = Math.min(
          Math.hypot(pr.x - target.x, pr.y - target.y),
          Math.hypot(pr.x - target.spine[14].x, pr.y - target.spine[14].y)
        );
        if (hitDist < 62 * scale) {
          pr.active = false;
          target.hitFlash = 0.88;
          spawnFlare(pr.x, pr.y, 34 * scale, pr.owner);
          spawnShockwave(pr.x, pr.y, 115 * scale, 0.52, 2.4 * scale, pr.owner);
          for (let s = 0; s < 8; s++) {
            const a = Math.random() * Math.PI * 2;
            const spd = (90 + Math.random() * 190) * scale;
            spawnParticle(
              pr.x,
              pr.y,
              Math.cos(a) * spd,
              Math.sin(a) * spd,
              (4 + Math.random() * 4.4) * scale,
              0.55 + Math.random() * 0.45,
              pr.owner === "jade" ? "petal" : "crystal",
              pr.owner
            );
          }
        }
      }

      // Update drifting cyclones & ambient storm gale wind-streaks
      stormIntensity = Math.max(0.24, stormIntensity - dt * 0.18);
      skyFlash = Math.max(0, skyFlash - dt * 3.4);
      camShake *= Math.pow(0.0005, dt);
      if (camShake < 0.15) camShake = 0;

      windStreakAcc += dt * (8 + stormIntensity * 34);
      while (windStreakAcc >= 1) {
        windStreakAcc -= 1;
        const fromLeft = Math.cos(stormDirAngle) >= 0;
        const sx = fromLeft ? -80 + Math.random() * vw * 0.85 : vw * 0.15 + Math.random() * (vw * 0.85 + 80);
        const sy = Math.random() * vh * 0.86;
        spawnWindStreak(
          sx,
          sy,
          stormDirAngle + (Math.random() - 0.5) * 0.22,
          (720 + stormIntensity * 620 + Math.random() * 280) * scale,
          (110 + stormIntensity * 140 + Math.random() * 90) * scale,
          Math.random() < 0.5 ? "azure" : "jade"
        );
      }

      for (let i = 0; i < WIND_STREAK_POOL; i++) {
        const ws = windStreaks[i];
        if (!ws.active) continue;
        ws.age += dt;
        if (ws.age >= ws.life) {
          ws.active = false;
          continue;
        }
        ws.x += ws.vx * dt;
        ws.y += ws.vy * dt;
      }

      for (let i = 0; i < CYCLONE_POOL; i++) {
        const cy = cyclones[i];
        if (!cy.active) continue;
        cy.age += dt;
        if (cy.age >= cy.life) {
          cy.active = false;
          continue;
        }
        cy.x += cy.vx * dt;
        cy.y += cy.vy * dt;
        cy.vx *= 0.988;
        cy.vy *= 0.988;
      }

      // Emit rich anime wake particles
      particleAcc += dt * 48;
      while (particleAcc >= 1) {
        particleAcc -= 1;
        const rig = Math.random() < 0.5 ? azure : jade;
        const idx = 7 + Math.floor(Math.random() * (SEGMENTS - 11));
        const n = rig.spine[idx];
        const spread = (Math.random() - 0.5) * 44 * scale;
        const r = Math.random();
        const kind: ParticleKind =
          r < 0.3 ? "cloud" : r < 0.6 ? "spark" : rig.tone === "azure" ? "crystal" : "petal";
        spawnParticle(
          n.x + spread,
          n.y + spread,
          -Math.cos(n.angle) * (20 + Math.random() * 38) + (Math.random() - 0.5) * 24,
          -Math.sin(n.angle) * (20 + Math.random() * 38) + (kind === "petal" || kind === "crystal" ? 20 : -5),
          kind === "cloud"
            ? (16 + Math.random() * 20) * scale
            : kind === "spark"
              ? (1.8 + Math.random() * 2.5) * scale
              : (4.4 + Math.random() * 4.6) * scale,
          kind === "cloud" ? 0.9 + Math.random() * 0.5 : 0.72 + Math.random() * 0.65,
          kind,
          rig.tone
        );
      }

      // Advance VFX pools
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
      for (let i = 0; i < FLARE_POOL; i++) {
        const fl = flares[i];
        if (!fl.active) continue;
        fl.age += dt;
        if (fl.age >= fl.life) fl.active = false;
      }
      for (let i = 0; i < WIND_ARC_POOL; i++) {
        const wa = windArcs[i];
        if (!wa.active) continue;
        wa.age += dt;
        if (wa.age >= wa.life) wa.active = false;
      }

      const isDark = themeRef.current === "dark";
      const shakeX = camShake > 0 ? (Math.random() - 0.5) * 2 * camShake : 0;
      const shakeY = camShake > 0 ? (Math.random() - 0.5) * 2 * camShake : 0;

      // =====================================================================
      // PASS A: WEBGL2 AFTERIMAGE GHOSTS + BOTH LIVE SPINE-SKINNED DRAGONS
      // =====================================================================
      const gl = glState.gl;
      gl.viewport(0, 0, glCanvas.width, glCanvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      const renderRigWithGhosts = (
        rig: DragonRig,
        tex: WebGLTexture,
        tw: number,
        th: number
      ) => {
        for (let g = 0; g < rig.ghosts.length; g++) {
          const sn = rig.ghosts[g];
          if (!sn.active) continue;
          const ga = (1 - sn.age / sn.life) * 0.34;
          drawSpineWebGl(
            sn.spine,
            sn.angle,
            sn.bellySign,
            rig.spineYNorm,
            rig.tone,
            tex,
            tw,
            th,
            dLen,
            isDark,
            ga,
            0,
            0,
            true,
            shakeX,
            shakeY
          );
        }
        drawSpineWebGl(
          rig.spine,
          rig.angle,
          rig.bellySign,
          rig.spineYNorm,
          rig.tone,
          tex,
          tw,
          th,
          dLen,
          isDark,
          0.96,
          rig.chargeGlow,
          rig.hitFlash,
          false,
          shakeX,
          shakeY
        );
      };

      renderRigWithGhosts(jade, glState.jadeTex, glState.jadeW, glState.jadeH);
      renderRigWithGhosts(azure, glState.azureTex, glState.azureW, glState.azureH);

      // =====================================================================
      // PASS B: ANIME STORM, GALE WIND, TORNADOES, BEAMS, FLARES & SKY THUNDER
      // =====================================================================
      fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      fxCtx.clearRect(0, 0, vw, vh);

      // 0) Double-Pulse Atmospheric Thunder Sky-Flash (luminous storm sky flash!)
      if (skyFlash > 0.02) {
        const pulse = Math.abs(Math.sin(skyFlash * Math.PI * 2.5));
        const flashAlpha = Math.min(isDark ? 0.24 : 0.2, skyFlash * (0.55 + pulse * 0.45) * 0.26);
        const fGrad = fxCtx.createRadialGradient(
          skyFlashX,
          vh * 0.14,
          10,
          skyFlashX,
          vh * 0.22,
          Math.max(vw, vh) * 0.78
        );
        if (skyFlashTone === "jade") {
          fGrad.addColorStop(0, `rgba(209, 250, 229, ${(flashAlpha * 1.35).toFixed(3)})`);
          fGrad.addColorStop(0.45, `rgba(52, 211, 153, ${(flashAlpha * 0.55).toFixed(3)})`);
          fGrad.addColorStop(1, "rgba(16, 185, 129, 0)");
        } else {
          fGrad.addColorStop(0, `rgba(224, 242, 254, ${(flashAlpha * 1.35).toFixed(3)})`);
          fGrad.addColorStop(0.45, `rgba(56, 189, 248, ${(flashAlpha * 0.55).toFixed(3)})`);
          fGrad.addColorStop(1, "rgba(14, 165, 233, 0)");
        }
        fxCtx.fillStyle = fGrad;
        fxCtx.fillRect(0, 0, vw, vh);
      }

      fxCtx.save();
      if (camShake > 0) {
        fxCtx.translate(shakeX, shakeY);
      }

      // 0.5) Howling Anime Gale Storm Wind-Streaks (Gió Bão Cuồng Phong)
      for (let i = 0; i < WIND_STREAK_POOL; i++) {
        const ws = windStreaks[i];
        if (!ws.active) continue;
        const t = ws.age / ws.life;
        const fade = Math.sin(t * Math.PI) * (0.34 + stormIntensity * 0.44);
        const spd = Math.hypot(ws.vx, ws.vy) || 1;
        const dx = ws.vx / spd;
        const dy = ws.vy / spd;
        const nx = -dy;
        const ny = dx;
        const x1 = ws.x;
        const y1 = ws.y;
        const x0 = ws.x - dx * ws.len;
        const y0 = ws.y - dy * ws.len;
        const cxW = (x0 + x1) * 0.5 + nx * ws.curve;
        const cyW = (y0 + y1) * 0.5 + ny * ws.curve;

        const wg = fxCtx.createLinearGradient(x0, y0, x1, y1);
        if (ws.tone === "jade") {
          wg.addColorStop(0, "rgba(52, 211, 153, 0)");
          wg.addColorStop(0.6, isDark ? `rgba(110, 231, 183, ${(fade * 0.85).toFixed(3)})` : `rgba(5, 150, 105, ${(fade * 0.68).toFixed(3)})`);
          wg.addColorStop(1, `rgba(240, 253, 244, ${(fade * 0.95).toFixed(3)})`);
        } else {
          wg.addColorStop(0, "rgba(56, 189, 248, 0)");
          wg.addColorStop(0.6, isDark ? `rgba(125, 211, 252, ${(fade * 0.85).toFixed(3)})` : `rgba(2, 132, 199, ${(fade * 0.68).toFixed(3)})`);
          wg.addColorStop(1, `rgba(240, 249, 255, ${(fade * 0.95).toFixed(3)})`);
        }
        fxCtx.beginPath();
        fxCtx.moveTo(x0, y0);
        fxCtx.quadraticCurveTo(cxW, cyW, x1, y1);
        fxCtx.strokeStyle = wg;
        fxCtx.lineWidth = ws.thickness * scale;
        fxCtx.lineCap = "round";
        fxCtx.stroke();
      }

      // 1) Anime Calligraphy Storm Tornadoes (Cuồng Phong Lốc Xoáy)
      for (let i = 0; i < CYCLONE_POOL; i++) {
        const cy = cyclones[i];
        if (!cy.active) continue;
        const t = cy.age / cy.life;
        const fade = Math.sin(t * Math.PI);
        drawAnimeCyclone(
          fxCtx,
          cy.x,
          cy.y,
          cy.scale,
          cy.tilt,
          cy.tone,
          globalTime + i * 1.7,
          isDark,
          fade * 0.92
        );
      }

      // 2) Celestial Pearl + Giant Dual-Element Vòi Rồng (`pearl_clash`)
      if (pearlVisible > 0.02) {
        drawAnimeCyclone(
          fxCtx,
          pearlX,
          pearlY + 18 * scale,
          scale * 1.45,
          Math.sin(globalTime * 2.2) * 0.1,
          "clash",
          globalTime,
          isDark,
          pearlVisible * 0.72
        );
        const pRad = (23 + Math.sin(globalTime * 8) * 3.5) * scale;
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
          fxCtx.rotate(globalTime * (r === 0 ? 2.5 : -1.9) + r * 1.2);
          fxCtx.scale(1, 0.42);
          fxCtx.beginPath();
          fxCtx.arc(0, 0, pRad * (2.3 + r * 0.75), 0, Math.PI * 2);
          fxCtx.strokeStyle = r === 0 ? "rgba(56, 189, 248, 0.74)" : "rgba(52, 211, 153, 0.74)";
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

      // 3) Aura Ribbons, Silk Whiskers, Eye Bloom & Moving Strafe Breath!
      const drawDragonOverlays = (rig: DragonRig) => {
        const isAz = rig.tone === "azure";
        const dH = dLen * 0.21;

        for (let sIdx = 0; sIdx < 2; sIdx++) {
          const side = sIdx === 0 ? 1 : -1;
          fxCtx.beginPath();
          for (let i = 8; i < SEGMENTS; i++) {
            const n = rig.spine[i];
            const nx = -Math.sin(n.angle);
            const ny = Math.cos(n.angle);
            const off =
              Math.sin(globalTime * 7.6 + rig.swayPhase - i * 0.3 + sIdx * 2.3) *
                (dH * 0.32) *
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
            g.addColorStop(0.28, isDark ? "rgba(56, 189, 248, 0.58)" : "rgba(14, 165, 233, 0.46)");
            g.addColorStop(0.75, "rgba(186, 230, 253, 0.44)");
            g.addColorStop(1, "rgba(186, 230, 253, 0)");
          } else {
            g.addColorStop(0, "rgba(52, 211, 153, 0)");
            g.addColorStop(0.28, isDark ? "rgba(52, 211, 153, 0.58)" : "rgba(5, 150, 105, 0.46)");
            g.addColorStop(0.75, "rgba(167, 243, 208, 0.44)");
            g.addColorStop(1, "rgba(167, 243, 208, 0)");
          }
          fxCtx.strokeStyle = g;
          fxCtx.lineWidth = (sIdx === 0 ? 3.2 : 2.1) * scale;
          fxCtx.lineCap = "round";
          fxCtx.stroke();
        }

        // Moving sweeping Dragon Breath during `strafe_breath`!
        if (rig.breathActive > 0.03) {
          const jx = rig.x + Math.cos(rig.angle) * 6 * scale;
          const jy = rig.y + Math.sin(rig.angle) * 6 * scale;
          const ex = jx + Math.cos(rig.angle) * rig.breathLen;
          const ey = jy + Math.sin(rig.angle) * rig.breathLen;
          drawBreathBeam(fxCtx, jx, jy, ex, ey, rig.breathActive, scale * 0.9, globalTime, rig.tone, true);
        }

        // Silk whiskers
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

        // Eye bloom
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

      drawDragonOverlays(jade);
      drawDragonOverlays(azure);

      // 4) Anime Dodge Wind-Shear Arcs (crisp motion arcs when dodging/reversing!)
      for (let i = 0; i < WIND_ARC_POOL; i++) {
        const wa = windArcs[i];
        if (!wa.active) continue;
        const t = wa.age / wa.life;
        const a = (1 - t) * 0.85;
        fxCtx.save();
        fxCtx.translate(wa.x, wa.y);
        fxCtx.rotate(wa.angle);
        fxCtx.globalAlpha = a;
        fxCtx.beginPath();
        fxCtx.arc(-wa.radius * 0.35, 0, wa.radius * (0.85 + t * 0.65), -0.95, 0.95);
        fxCtx.strokeStyle = wa.tone === "jade" ? "#6EE7B7" : "#BAE6FD";
        fxCtx.lineWidth = (3.4 * (1 - t)) * scale;
        fxCtx.lineCap = "round";
        fxCtx.stroke();
        fxCtx.restore();
      }

      // 5) Particles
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
            p.tone === "jade" ? (isDark ? "#A7F3D0" : "#10B981") : isDark ? "#E0F2FE" : "#0EA5E9";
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

      // 6) Projectiles (Wind Blades, Ice Lances, Frost Rings, Jade Orbs)
      for (let i = 0; i < PROJECTILE_POOL; i++) {
        const pr = projectiles[i];
        if (!pr.active) continue;
        fxCtx.save();
        fxCtx.translate(pr.x, pr.y);
        fxCtx.rotate(pr.angle);
        if (pr.kind === "wind_blade") {
          fxCtx.beginPath();
          fxCtx.arc(0, 0, pr.size, -1.2, 1.2);
          fxCtx.quadraticCurveTo(pr.size * 0.32, 0, Math.cos(-1.2) * pr.size, Math.sin(-1.2) * pr.size);
          fxCtx.closePath();
          fxCtx.fillStyle = isDark ? "rgba(52, 211, 153, 0.9)" : "rgba(5, 150, 105, 0.85)";
          fxCtx.fill();
          fxCtx.strokeStyle = "#ECFDF5";
          fxCtx.lineWidth = 1.6 * scale;
          fxCtx.stroke();
        } else if (pr.kind === "ice_lance") {
          fxCtx.beginPath();
          fxCtx.moveTo(pr.size * 1.45, 0);
          fxCtx.lineTo(-pr.size * 0.2, -pr.size * 0.34);
          fxCtx.lineTo(-pr.size * 1.15, 0);
          fxCtx.lineTo(-pr.size * 0.2, pr.size * 0.34);
          fxCtx.closePath();
          fxCtx.fillStyle = isDark ? "#BAE6FD" : "#0EA5E9";
          fxCtx.fill();
          fxCtx.strokeStyle = "#FFFFFF";
          fxCtx.lineWidth = 1.25 * scale;
          fxCtx.stroke();
        } else if (pr.kind === "frost_ring") {
          fxCtx.beginPath();
          fxCtx.arc(0, 0, pr.size * 0.72, 0, Math.PI * 2);
          fxCtx.strokeStyle = isDark ? "#7DD3FC" : "#0284C7";
          fxCtx.lineWidth = 2.6 * scale;
          fxCtx.stroke();
          drawCrystalStar(fxCtx, 0, 0, pr.size * 0.65, 0, "azure", isDark, 0.95);
        } else {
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

      // 7) Song Long Đối Khí Opposing Beams
      if (currentPhase === "beam_clash" && (beamChargePower > 0.02 || beamFirePower > 0.02)) {
        const aJawX = azure.x + Math.cos(azure.angle) * 6 * scale;
        const aJawY = azure.y + Math.sin(azure.angle) * 6 * scale;
        const jJawX = jade.x + Math.cos(jade.angle) * 6 * scale;
        const jJawY = jade.y + Math.sin(jade.angle) * 6 * scale;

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

      // 8) Anime 4-Point Clash Impact Star-Flares (✦)
      for (let i = 0; i < FLARE_POOL; i++) {
        const fl = flares[i];
        if (!fl.active) continue;
        const t = fl.age / fl.life;
        const s = fl.size * (0.4 + Math.sin(t * Math.PI) * 0.95);
        const alpha = (1 - t) * 0.95;
        fxCtx.save();
        fxCtx.translate(fl.x, fl.y);
        fxCtx.rotate(fl.rot + t * 0.8);
        fxCtx.globalAlpha = alpha;
        fxCtx.fillStyle =
          fl.tone === "jade" ? "#6EE7B7" : fl.tone === "azure" ? "#7DD3FC" : "#FFFFFF";
        fxCtx.beginPath();
        for (let k = 0; k < 8; k++) {
          const r = k % 2 === 0 ? s : s * 0.16;
          const a = (k * Math.PI) / 4;
          if (k === 0) fxCtx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else fxCtx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        fxCtx.closePath();
        fxCtx.fill();
        fxCtx.restore();
      }

      // 9) Shockwaves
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
            : sw.tone === "clash"
              ? "#E0F2FE"
              : isDark
                ? "#7DD3FC"
                : "#0EA5E9";
        fxCtx.lineWidth = sw.thickness * (1 - t * 0.55);
        fxCtx.stroke();
        fxCtx.restore();
      }

      // 10) Forked Sky-Splitting Master Thunderbolts & Plasma Arcs
      for (let i = 0; i < BOLT_POOL; i++) {
        const b = bolts[i];
        if (!b.active || b.points.length < 2) continue;
        const t = b.age / b.life;
        const strobe = b.master ? 0.65 + Math.abs(Math.sin(globalTime * 88 + i * 2.1)) * 0.35 : 0.75 + Math.sin(globalTime * 70 + i) * 0.25;
        const flash = (1 - t) * strobe;
        const strokeChain = (pts: Array<{ x: number; y: number }>, wMul: number) => {
          fxCtx.beginPath();
          fxCtx.moveTo(pts[0].x, pts[0].y);
          for (let k = 1; k < pts.length; k++) fxCtx.lineTo(pts[k].x, pts[k].y);
          fxCtx.lineCap = "round";
          fxCtx.lineJoin = "round";
          // Wide atmospheric corona halo for Master Sky Thunderbolts
          if (b.master && wMul > 0.8) {
            fxCtx.strokeStyle =
              b.tone === "jade"
                ? `rgba(52, 211, 153, ${(0.28 * flash).toFixed(3)})`
                : `rgba(56, 189, 248, ${(0.28 * flash).toFixed(3)})`;
            fxCtx.lineWidth = b.width * 7.2 * wMul;
            fxCtx.stroke();
          }
          fxCtx.strokeStyle =
            b.tone === "jade"
              ? isDark
                ? `rgba(52, 211, 153, ${(0.84 * flash).toFixed(3)})`
                : `rgba(5, 150, 105, ${(0.76 * flash).toFixed(3)})`
              : isDark
                ? `rgba(56, 189, 248, ${(0.84 * flash).toFixed(3)})`
                : `rgba(2, 132, 199, ${(0.76 * flash).toFixed(3)})`;
          fxCtx.lineWidth = b.width * 3.2 * wMul;
          fxCtx.stroke();
          fxCtx.strokeStyle = `rgba(255, 255, 255, ${(0.98 * flash).toFixed(3)})`;
          fxCtx.lineWidth = b.width * (b.master ? 1.25 : 1.05) * wMul;
          fxCtx.stroke();
        };
        strokeChain(b.points, 1.0);
        for (const br of b.branches) strokeChain(br, 0.58);
      }

      fxCtx.restore();

      rafId = window.requestAnimationFrame(tick);
    };

    const startContinuousDuel = () => {
      if (running || !glState || !glState.azureReady || !glState.jadeReady) return;
      if (!enabledRef.current || focusModeRef.current || prefersReduced()) return;
      running = true;
      lastPerf = performance.now();
      setPhase("chaos_dance", false);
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
