import React, { useEffect, useRef } from "react";
import { useAppData, useTimer, useUiShell } from "@/context/AxiomContext";
import { playUiSound } from "@/lib/aaaFx";
import {
  createDragonGlEngine,
  DRAGON_HEAD_RIGID_SEGS,
  DRAGON_SEGMENTS,
  type DragonGlEngine,
  type SpinePoint,
  type VfxTone,
} from "@/lib/dragonVfxGl";
import {
  createVfxSpriteAtlas,
  drawAnimeImpactFlare,
  drawCalligraphicWindRibbon,
  drawCelestialMeteor,
  drawDimensionSlash,
  drawFractalBolt,
  populateFractalBolt,
  type FractalBolt,
} from "@/lib/dragonVfx2d";
import azureDragonUrl from "@/assets/azure-dragon.png";
import jadeDragonUrl from "@/assets/jade-dragon.png";

// ============================================================================
// 10 IMPERIAL DUAL-DRAGON ANIME COMBAT SKILLS (THẬP ĐẠI LONG KỸ)
// Thủy Long (Azure Water-Ice) vs Bích Long (Jade Emerald Wind-Storm)
// ============================================================================
export type DragonSkillId =
  | "chaos_dance"
  | "beam_clash"
  | "chase_counter"
  | "pearl_clash"
  | "storm_barrage"
  | "meteor_cataclysm"
  | "domain_seal"
  | "cross_slash"
  | "twin_cyclone"
  | "eclipse_finale";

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
    subtitle: "Nhảy múa xoay vòng toàn màn hình, tự né chiêu, bỏ chạy rồi phản công",
    accent: "#38BDF8",
  },
  {
    id: "beam_clash",
    numeral: "Chiêu II",
    name: "Song Long Đối Khí",
    subtitle: "Phun Long Tức Băng – Phong đẩy nhau ác liệt tới khi 1 bên áp đảo",
    accent: "#0EA5E9",
  },
  {
    id: "chase_counter",
    numeral: "Chiêu III",
    name: "Hồi Mã Phản Kích",
    subtitle: "Rượt đuổi tốc độ cao, lạng lách né đạn, tạo Tàn Ảnh quay đầu phản đòn",
    accent: "#10B981",
  },
  {
    id: "pearl_clash",
    numeral: "Chiêu IV",
    name: "Song Long Tranh Châu",
    subtitle: "Xoay vòng Âm Dương 360° siêu tốc quanh Long Châu kèm vòi rồng",
    accent: "#22D3EE",
  },
  {
    id: "storm_barrage",
    numeral: "Chiêu V",
    name: "Lôi Phong Mưa Chiêu",
    subtitle: "Bão sấm chớp toàn màn hình: Thiên Lôi, Băng Thương, Phong Trảm & Lốc",
    accent: "#34D399",
  },
  {
    id: "meteor_cataclysm",
    numeral: "Chiêu VI",
    name: "Thiên Thạch Băng Phong",
    subtitle: "Triệu hồi mưa sao băng Băng – Ngọc lao chéo bầu trời nổ sóng xung kích",
    accent: "#0284C7",
  },
  {
    id: "domain_seal",
    numeral: "Chiêu VII",
    name: "Bát Quái Long Trận",
    subtitle: "Khai mở Pháp Trận Song Long xoay khổng lồ kèm 8 trụ Thiên Lôi giáng hạ",
    accent: "#06B6D4",
  },
  {
    id: "cross_slash",
    numeral: "Chiêu VIII",
    name: "Thập Tự Đoạn Không",
    subtitle: "Lướt tàn ảnh siêu thanh rạch vết kiếm xé không gian rồi vỡ tan thành sét",
    accent: "#059669",
  },
  {
    id: "twin_cyclone",
    numeral: "Chiêu IX",
    name: "Song Long Cuồng Bão",
    subtitle: "Hai siêu lốc xoáy Băng – Ngọc lao vào nhau hợp nhất thành Siêu Vòi Rồng",
    accent: "#14B8A6",
  },
  {
    id: "eclipse_finale",
    numeral: "Chiêu X",
    name: "Thần Long Phá Thiên",
    subtitle: "Tuyệt kỹ tối thượng: Song Pháp Trận tụ lực, lao trực diện phá tan bầu trời",
    accent: "#38BDF8",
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
// ENGINE CONSTANTS & POOLED TYPES
// ============================================================================
const SEGMENTS = DRAGON_SEGMENTS;
const HEAD_RIGID_SEGS = DRAGON_HEAD_RIGID_SEGS;
const NECK_BLEND_SEGS = 5;
const WHISKER_NODES = 12;

const PARTICLE_POOL = 200;
const SHOCKWAVE_POOL = 16;
const BOLT_POOL = 22;
const PROJECTILE_POOL = 34;
const FLARE_POOL = 14;
const WIND_ARC_POOL = 14;
const CYCLONE_POOL = 6;
const WIND_RIBBON_POOL = 24;
const METEOR_POOL = 20;
const SLASH_POOL = 14;

const AZURE_SPINE_Y = 0.5738;
const JADE_SPINE_Y = 0.5604;

type AgentBehavior =
  | "hunt"
  | "flee"
  | "ambush"
  | "dodge"
  | "loop_dance"
  | "strafe_breath";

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
  spine: SpinePoint[];
}

interface DragonRig {
  tone: "azure" | "jade";
  spineYNorm: number;
  spine: SpinePoint[];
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
  breathActive: number;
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
  tone: VfxTone;
}

interface ShockwaveRing {
  active: boolean;
  x: number;
  y: number;
  maxRadius: number;
  age: number;
  life: number;
  tone: VfxTone;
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
  tone: VfxTone;
}

interface WindShearArc {
  active: boolean;
  x: number;
  y: number;
  angle: number;
  radius: number;
  age: number;
  life: number;
  tone: VfxTone;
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
  tone: VfxTone;
}

interface WindRibbon {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  len: number;
  curve: number;
  halfWidth: number;
  age: number;
  life: number;
  tone: VfxTone;
}

interface CelestialMeteor {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  targetY: number;
  tone: "azure" | "jade";
}

interface DimensionSlash {
  active: boolean;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  age: number;
  life: number;
  shattered: boolean;
  tone: VfxTone;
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
  const spine: SpinePoint[] = Array.from({ length: SEGMENTS }, (_, i) => ({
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
  const initBelly: 1 | -1 = Math.cos(initAngle) >= 0 ? 1 : -1;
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
    bellySign: initBelly,
    bellyTarget: initBelly,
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
    loopRadius: 145,
    loopTheta: 0,
    breathActive: 0,
    breathLen: 290,
    ghosts,
  };
}

function drawCrystalStar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  rot: number,
  tone: VfxTone,
  isDark: boolean,
  alpha: number
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.globalAlpha *= alpha;
  ctx.strokeStyle =
    tone === "jade" ? (isDark ? "#A7F3D0" : "#047857") : isDark ? "#E0F2FE" : "#0369A1";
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
  ctx.arc(0, 0, radius * 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawElementalPetal(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  rot: number,
  tone: VfxTone,
  isDark: boolean,
  alpha: number
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.globalAlpha *= alpha;
  const grad = ctx.createLinearGradient(-size, 0, size, 0);
  if (tone === "jade") {
    grad.addColorStop(0, isDark ? "rgba(16, 185, 129, 0.94)" : "rgba(4, 120, 87, 0.9)");
    grad.addColorStop(0.55, "rgba(110, 231, 183, 0.96)");
    grad.addColorStop(1, "rgba(240, 253, 244, 0.98)");
  } else {
    grad.addColorStop(0, isDark ? "rgba(56, 189, 248, 0.94)" : "rgba(3, 105, 161, 0.9)");
    grad.addColorStop(0.55, "rgba(186, 230, 253, 0.96)");
    grad.addColorStop(1, "rgba(240, 249, 255, 0.98)");
  }
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(-size, 0);
  ctx.quadraticCurveTo(0, -size * 0.56, size, 0);
  ctx.quadraticCurveTo(0, size * 0.5, -size, 0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

const PHASE_ORDER: DragonSkillId[] = [
  "chaos_dance",
  "domain_seal",
  "cross_slash",
  "meteor_cataclysm",
  "beam_clash",
  "twin_cyclone",
  "chase_counter",
  "storm_barrage",
  "pearl_clash",
  "eclipse_finale",
];

function phaseDuration(p: DragonSkillId): number {
  switch (p) {
    case "chaos_dance":
      return 11.5;
    case "beam_clash":
      return 8.5;
    case "chase_counter":
      return 10.0;
    case "pearl_clash":
      return 9.2;
    case "storm_barrage":
      return 10.0;
    case "meteor_cataclysm":
      return 9.8;
    case "domain_seal":
      return 9.6;
    case "cross_slash":
      return 8.8;
    case "twin_cyclone":
      return 9.5;
    case "eclipse_finale":
      return 9.0;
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

    const vfxAtlas = createVfxSpriteAtlas();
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
    let windRibbonAcc = 0;
    let stormIntensity = 0.55;
    let stormDirAngle = -0.2;
    let skyFlash = 0;
    let skyFlashX = vw * 0.5;
    let skyFlashTone: VfxTone = "azure";
    let camShake = 0;
    let skillTimer = 0;
    let skillBurstFired = false;
    let slashStep = 0;

    const dragonLen = () => Math.max(390, Math.min(510, vw * 0.295));
    const initLen = dragonLen();
    const initSeg = initLen / (SEGMENTS - 1);

    const azure = createRig("azure", AZURE_SPINE_Y, vw * 0.16, vh * 0.26, 0.2, initSeg);
    const jade = createRig("jade", JADE_SPINE_Y, vw * 0.84, vh * 0.44, Math.PI - 0.2, initSeg);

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
      maxRadius: 180,
      age: 0,
      life: 0.7,
      tone: "clash",
    }));
    const bolts: FractalBolt[] = Array.from({ length: BOLT_POOL }, () => ({
      active: false,
      age: 0,
      life: 0.28,
      main: [],
      branches: [],
      width: 2.5,
      tone: "azure",
      master: false,
      seed: 0,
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
      size: 46,
      rot: 0,
      age: 0,
      life: 0.34,
      tone: "clash",
    }));
    const windArcs: WindShearArc[] = Array.from({ length: WIND_ARC_POOL }, () => ({
      active: false,
      x: 0,
      y: 0,
      angle: 0,
      radius: 44,
      age: 0,
      life: 0.34,
      tone: "azure",
    }));
    const cyclones: CycloneVortex[] = Array.from({ length: CYCLONE_POOL }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      age: 0,
      life: 3.0,
      scale: 1,
      tilt: 0,
      tone: "jade",
    }));
    const windRibbons: WindRibbon[] = Array.from({ length: WIND_RIBBON_POOL }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      len: 180,
      curve: 24,
      halfWidth: 6,
      age: 0,
      life: 0.45,
      tone: "azure",
    }));
    const meteors: CelestialMeteor[] = Array.from({ length: METEOR_POOL }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      radius: 14,
      targetY: 500,
      tone: "azure",
    }));
    const slashes: DimensionSlash[] = Array.from({ length: SLASH_POOL }, () => ({
      active: false,
      x0: 0,
      y0: 0,
      x1: 0,
      y1: 0,
      age: 0,
      life: 0.72,
      shattered: false,
      tone: "azure",
    }));

    // ------------------------------------------------------------------------
    // POOLED VFX SPAWNERS
    // ------------------------------------------------------------------------
    const spawnParticle = (
      x: number,
      y: number,
      vx: number,
      vy: number,
      size: number,
      life: number,
      kind: ParticleKind,
      tone: VfxTone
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
          p.vrot = (Math.random() - 0.5) * 4.6;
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
      tone: VfxTone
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
          sw.tone = tone;
          return;
        }
      }
    };

    const spawnFlare = (x: number, y: number, size: number, tone: VfxTone) => {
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

    const spawnWindArc = (
      x: number,
      y: number,
      angle: number,
      radius: number,
      tone: VfxTone
    ) => {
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
      tone: VfxTone,
      life = 3.2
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
          cy.tilt = Math.max(-0.22, Math.min(0.22, vx / 820));
          cy.tone = tone;
          stormIntensity = Math.min(1, stormIntensity + 0.36);
          return;
        }
      }
    };

    const spawnWindRibbon = (
      x: number,
      y: number,
      angle: number,
      speed: number,
      len: number,
      halfWidth: number,
      tone: VfxTone
    ) => {
      for (let i = 0; i < WIND_RIBBON_POOL; i++) {
        const wr = windRibbons[i];
        if (!wr.active) {
          wr.active = true;
          wr.x = x;
          wr.y = y;
          wr.vx = Math.cos(angle) * speed;
          wr.vy = Math.sin(angle) * speed;
          wr.len = len;
          wr.curve = (Math.random() - 0.5) * 64;
          wr.halfWidth = halfWidth;
          wr.age = 0;
          wr.life = 0.34 + Math.random() * 0.24;
          wr.tone = tone;
          return;
        }
      }
    };

    const burstGaleRibbons = (
      cx: number,
      cy: number,
      dirAngle: number,
      count: number,
      scale: number,
      tone: VfxTone,
      radial = false
    ) => {
      stormIntensity = Math.min(1, stormIntensity + 0.32);
      stormDirAngle = dirAngle;
      for (let k = 0; k < count; k++) {
        const a = radial
          ? (k / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.28
          : dirAngle + (Math.random() - 0.5) * 0.36;
        const spread = (30 + Math.random() * 145) * scale;
        spawnWindRibbon(
          cx + (Math.random() - 0.5) * spread * 2,
          cy + (Math.random() - 0.5) * spread * 1.4,
          a,
          (780 + Math.random() * 520) * scale,
          (155 + Math.random() * 155) * scale,
          (4.6 + Math.random() * 4.4) * scale,
          tone === "clash" ? (k % 2 === 0 ? "azure" : "jade") : tone
        );
      }
    };

    const spawnLightning = (
      x0: number,
      y0: number,
      x1: number,
      y1: number,
      width: number,
      tone: VfxTone,
      master = false
    ) => {
      for (let i = 0; i < BOLT_POOL; i++) {
        const b = bolts[i];
        if (!b.active) {
          populateFractalBolt(b, x0, y0, x1, y1, width, tone, master);
          return;
        }
      }
    };

    /** Blazing Lichtenberg Sky-Thunderbolt ripping OUT of the WebGL2 storm cloud bank! */
    const spawnSkyThunder = (
      tx: number,
      ty: number,
      scale: number,
      tone: VfxTone,
      intensity = 1.0
    ) => {
      const topX = Math.max(60, Math.min(vw - 60, tx + (Math.random() - 0.5) * 200 * scale));
      const cloudOriginY = -14;
      // Primary master Lichtenberg thunderbolt (32 fractal micro-segments + 2 tiers of sub-forks!)
      spawnLightning(topX, cloudOriginY, tx, ty, 3.6 * scale * intensity, tone, true);
      // Companion side arc tearing from the same thunderhead cell
      spawnLightning(
        topX + (Math.random() - 0.5) * 75 * scale,
        cloudOriginY,
        tx + (Math.random() - 0.5) * 115 * scale,
        ty + (Math.random() - 0.5) * 50 * scale,
        1.85 * scale,
        tone === "clash" ? (Math.random() < 0.5 ? "azure" : "jade") : tone,
        false
      );

      skyFlash = Math.max(skyFlash, Math.min(1, 0.92 * intensity));
      skyFlashX = topX;
      skyFlashTone = tone;
      camShake = Math.max(camShake, 5.4 * scale * intensity);
      stormIntensity = Math.min(1, stormIntensity + 0.42);

      spawnFlare(tx, ty, 58 * scale * intensity, tone);
      spawnShockwave(tx, ty, 195 * scale * intensity, 0.68, tone);

      for (let k = 0; k < 12; k++) {
        const a = Math.random() * Math.PI * 2;
        const spd = (150 + Math.random() * 280) * scale;
        spawnParticle(
          tx,
          ty,
          Math.cos(a) * spd,
          Math.sin(a) * spd,
          (3.8 + Math.random() * 4.4) * scale,
          0.46 + Math.random() * 0.42,
          k < 4 ? "cloud" : "shard",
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

    const spawnMeteor = (
      startX: number,
      startY: number,
      dirAngle: number,
      speed: number,
      radius: number,
      targetY: number,
      tone: "azure" | "jade"
    ) => {
      for (let i = 0; i < METEOR_POOL; i++) {
        const m = meteors[i];
        if (!m.active) {
          m.active = true;
          m.x = startX;
          m.y = startY;
          m.vx = Math.cos(dirAngle) * speed;
          m.vy = Math.sin(dirAngle) * speed;
          m.radius = radius;
          m.targetY = targetY;
          m.tone = tone;
          return;
        }
      }
    };

    const spawnSlash = (
      x0: number,
      y0: number,
      x1: number,
      y1: number,
      tone: VfxTone,
      life = 0.72
    ) => {
      for (let i = 0; i < SLASH_POOL; i++) {
        const sl = slashes[i];
        if (!sl.active) {
          sl.active = true;
          sl.x0 = x0;
          sl.y0 = y0;
          sl.x1 = x1;
          sl.y1 = y1;
          sl.age = 0;
          sl.life = life;
          sl.shattered = false;
          sl.tone = tone;
          return;
        }
      }
    };

    const triggerClashExplosion = (cx: number, cy: number, scale: number, intensity = 1.0) => {
      spawnSkyThunder(cx, cy, scale, "clash", intensity);
      burstGaleRibbons(cx, cy, 0, 8, scale, "clash", true);
      spawnShockwave(cx, cy, 240 * scale * intensity, 0.85, "azure");
      spawnShockwave(cx, cy, 185 * scale * intensity, 0.72, "jade");
      for (let k = 0; k < 4; k++) {
        const a = Math.random() * Math.PI * 2;
        const r = (95 + Math.random() * 130) * scale * intensity;
        spawnLightning(
          cx,
          cy,
          cx + Math.cos(a) * r,
          cy + Math.sin(a) * r,
          2.2 * scale,
          k % 2 === 0 ? "azure" : "jade",
          false
        );
      }
      const cnt = Math.round(20 * intensity);
      for (let k = 0; k < cnt; k++) {
        const a = Math.random() * Math.PI * 2;
        const spd = (120 + Math.random() * 270) * scale;
        spawnParticle(
          cx,
          cy,
          Math.cos(a) * spd,
          Math.sin(a) * spd,
          k % 4 === 0 ? (28 + Math.random() * 26) * scale : (4.0 + Math.random() * 5.0) * scale,
          0.7 + Math.random() * 0.7,
          k % 4 === 0 ? "cloud" : k % 3 === 0 ? "crystal" : k % 3 === 1 ? "petal" : "shard",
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
      spawnFlare(sx, sy, 32 * scale, shooter.tone);

      if (burstStyle === "lightning") {
        const strikeX = target.x + (Math.random() - 0.5) * 60;
        const strikeY = target.y + (Math.random() - 0.5) * 50;
        spawnSkyThunder(strikeX, strikeY, scale * 0.94, shooter.tone, 0.95);
        spawnLightning(sx, sy, strikeX, strikeY, 2.6 * scale, shooter.tone, true);
        if (Math.random() < 0.45) target.hitFlash = 0.78;
        return;
      }

      if (burstStyle === "cyclone") {
        spawnCyclone(
          sx + Math.cos(aim) * 42 * scale,
          sy + Math.sin(aim) * 24 * scale,
          Math.cos(aim) * 195 * scale,
          Math.sin(aim) * 135 * scale,
          scale * (1.08 + Math.random() * 0.34),
          shooter.tone,
          3.4
        );
        burstGaleRibbons(sx, sy, aim, 6, scale, shooter.tone, false);
        return;
      }

      if (burstStyle === "spread") {
        burstGaleRibbons(sx, sy, aim, 4, scale, shooter.tone, false);
        const spd = (shooter.tone === "jade" ? 650 : 620) * scale;
        const kind: Projectile["kind"] = shooter.tone === "jade" ? "wind_blade" : "ice_lance";
        for (const offset of [-0.24, 0, 0.24]) {
          const a = aim + offset;
          spawnProjectile(
            sx,
            sy,
            Math.cos(a) * spd,
            Math.sin(a) * spd,
            (shooter.tone === "jade" ? 22 : 19) * scale,
            kind,
            shooter.tone,
            0.35
          );
        }
        return;
      }

      const spd = 550 * scale;
      spawnProjectile(
        sx,
        sy,
        Math.cos(aim) * spd,
        Math.sin(aim) * spd,
        (shooter.tone === "jade" ? 21 : 20) * scale,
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
        burstGaleRibbons(rig.x, rig.y, rig.angle, 5, 1, rig.tone, false);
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
      stormThunderTimer = 0;
      beamWinner = Math.random() < 0.5 ? "azure" : "jade";
      chaseAttacker = Math.random() < 0.5 ? "azure" : "jade";
      chaseFlipFired = false;

      const idx = PHASE_ORDER.indexOf(next);
      if (idx >= 0) phaseIdx = idx;
      stormThunderTimer = 0;
      skillTimer = 0;
      skillBurstFired = false;
      slashStep = 0;

      const s = dragonLen() / 480;
      const midX = (azure.x + jade.x) * 0.5;
      const midY = (azure.y + jade.y) * 0.5;

      if (next === "chaos_dance") {
        assignWildBehavior(azure, jade, "loop_dance");
        assignWildBehavior(jade, azure, "hunt");
        spawnSkyThunder(midX, midY, s * 0.96, "clash", 0.92);
        spawnCyclone(vw * 0.34, vh * 0.44, 110 * s, -8 * s, s * 1.18, "jade", 3.4);
        burstGaleRibbons(midX, midY, 0, 7, s, "clash", true);
      } else if (next === "chase_counter") {
        const hunter = chaseAttacker === "azure" ? azure : jade;
        const prey = chaseAttacker === "azure" ? jade : azure;
        assignWildBehavior(hunter, prey, "hunt");
        assignWildBehavior(prey, hunter, "flee");
        burstGaleRibbons(
          prey.x,
          prey.y,
          Math.atan2(prey.y - hunter.y, prey.x - hunter.x),
          9,
          s,
          prey.tone,
          false
        );
        spawnCyclone(midX, midY, (Math.random() - 0.5) * 140 * s, -18 * s, s * 1.25, prey.tone, 3.2);
      } else if (next === "storm_barrage") {
        azure.breathActive = 0;
        jade.breathActive = 0;
        spawnSkyThunder(vw * 0.34, vh * 0.34, s * 1.12, "azure", 1.1);
        spawnSkyThunder(vw * 0.68, vh * 0.44, s * 1.12, "jade", 1.05);
        spawnCyclone(vw * 0.28, vh * 0.46, 125 * s, -10 * s, s * 1.28, "azure", 3.8);
        spawnCyclone(vw * 0.72, vh * 0.48, -125 * s, 12 * s, s * 1.28, "jade", 3.8);
        burstGaleRibbons(vw * 0.5, vh * 0.38, -0.2, 11, s, "clash", false);
      } else if (next === "meteor_cataclysm") {
        azure.breathActive = 0;
        jade.breathActive = 0;
        stormIntensity = 0.92;
        spawnSkyThunder(vw * 0.52, vh * 0.26, s * 1.05, "clash", 0.95);
        for (let k = 0; k < 4; k++) {
          const isAz = k % 2 === 0;
          spawnMeteor(
            vw * (isAz ? 0.08 + k * 0.14 : 0.92 - k * 0.14),
            -30,
            isAz ? 0.92 : Math.PI - 0.92,
            (860 + Math.random() * 240) * s,
            (13 + Math.random() * 6) * s,
            vh * (0.42 + Math.random() * 0.34),
            isAz ? "azure" : "jade"
          );
        }
      } else if (next === "domain_seal") {
        azure.breathActive = 0;
        jade.breathActive = 0;
        stormIntensity = 0.85;
        spawnSkyThunder(vw * 0.53, vh * 0.42, s * 1.1, "clash", 1.0);
        spawnShockwave(vw * 0.53, vh * 0.42, 320 * s, 0.95, "clash");
        burstGaleRibbons(vw * 0.53, vh * 0.42, 0, 10, s, "clash", true);
      } else if (next === "cross_slash") {
        azure.breathActive = 0;
        jade.breathActive = 0;
        stormIntensity = 0.88;
        spawnSlash(vw * 0.14, vh * 0.16, vw * 0.88, vh * 0.72, "azure", 0.78);
        spawnSlash(vw * 0.88, vh * 0.16, vw * 0.14, vh * 0.72, "jade", 0.78);
        burstGaleRibbons(vw * 0.52, vh * 0.44, 0, 10, s, "clash", true);
      } else if (next === "twin_cyclone") {
        azure.breathActive = 0;
        jade.breathActive = 0;
        stormIntensity = 1.0;
        spawnSkyThunder(vw * 0.28, vh * 0.42, s * 1.05, "azure", 1.0);
        spawnSkyThunder(vw * 0.76, vh * 0.42, s * 1.05, "jade", 1.0);
        burstGaleRibbons(vw * 0.52, vh * 0.42, 0, 12, s, "clash", true);
      } else if (next === "eclipse_finale") {
        azure.breathActive = 0;
        jade.breathActive = 0;
        stormIntensity = 1.0;
        spawnSkyThunder(vw * 0.2, vh * 0.24, s * 1.05, "azure", 0.95);
        spawnSkyThunder(vw * 0.84, vh * 0.24, s * 1.05, "jade", 0.95);
        burstGaleRibbons(vw * 0.52, vh * 0.36, 0, 10, s, "clash", true);
      } else if (next === "pearl_clash") {
        azure.breathActive = 0;
        jade.breathActive = 0;
        spawnSkyThunder(vw * 0.53, vh * 0.34, s * 1.05, "clash", 1.0);
        burstGaleRibbons(vw * 0.53, vh * 0.34, 0, 9, s, "clash", true);
      } else {
        azure.breathActive = 0;
        jade.breathActive = 0;
        spawnSkyThunder(vw * 0.53, vh * 0.28, s * 1.05, "clash", 0.98);
        burstGaleRibbons(vw * 0.53, vh * 0.28, 0, 9, s, "clash", true);
      }

      if (withSound) {
        if (next === "beam_clash") playUiSound("dragon_breath");
        else if (next === "pearl_clash" || next === "twin_cyclone") playUiSound("dragon_vortex");
        else if (next === "storm_barrage") playUiSound("dragon_lightning");
        else if (next === "meteor_cataclysm") playUiSound("dragon_meteor");
        else if (next === "cross_slash") playUiSound("dragon_slash");
        else if (next === "domain_seal") playUiSound("dragon_domain");
        else if (next === "eclipse_finale" || next === "chase_counter") playUiSound("dragon_clash");
        else playUiSound("dragon_flux");
      }
    };

    let glEngine: DragonGlEngine | null = null;
    glEngine = createDragonGlEngine(glCanvas, azureDragonUrl, jadeDragonUrl, () => {
      if (enabledRef.current && !focusModeRef.current && !prefersReduced() && !running) {
        startContinuousDuel();
      }
    });
    if (!glEngine) {
      window.removeEventListener("resize", resize);
      return;
    }

    const clearBoth = () => {
      glEngine?.clear(glCanvas.width, glCanvas.height);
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

    /** Reactive Dodge Sensor: detects imminent enemy projectiles & snaps into barrel-dodge + afterimages! */
    const checkIncomingDodge = (rig: DragonRig, rival: DragonRig, scale: number) => {
      if (rig.dodgeCooldown > 0 || rig.behavior === "dodge" || currentPhase === "beam_clash") return;
      for (let i = 0; i < PROJECTILE_POOL; i++) {
        const pr = projectiles[i];
        if (!pr.active || pr.owner === rig.tone) continue;
        const dx = rig.x - pr.x;
        const dy = rig.y - pr.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 205 * scale || dist < 24) continue;
        const pSpd = Math.hypot(pr.vx, pr.vy) || 1;
        const dot = (dx * pr.vx + dy * pr.vy) / (dist * pSpd);
        if (dot > 0.72) {
          const projAng = Math.atan2(pr.vy, pr.vx);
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
          spawnWindArc(rig.x, rig.y, rig.dodgeAngle, 46 * scale, rig.tone);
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
        rig.angle = wrapAngle(
          rig.angle + wrapAngle(forcedAimAngle - rig.angle) * Math.min(1, dt * 7.2)
        );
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

        if (rig.x < 40) rig.x = 40;
        if (rig.x > vw - 40) rig.x = vw - 40;
        if (rig.y < 48) rig.y = 48;
        if (rig.y > vh - 70) rig.y = vh - 70;
      }

      // Refresh-rate-independent 3D banking roll (never trapped on 120Hz/144Hz/240Hz!)
      const cosA = Math.cos(rig.angle);
      if (cosA > 0.22) rig.bellyTarget = 1;
      else if (cosA < -0.22) rig.bellyTarget = -1;
      const bellyDiff = rig.bellyTarget - rig.bellySign;
      const bellyStep = Math.min(Math.abs(bellyDiff), dt * 13.0);
      rig.bellySign += Math.sign(bellyDiff) * bellyStep;

      rig.hitFlash = Math.max(0, rig.hitFlash - dt * 2.5);
      rig.dodgeCooldown = Math.max(0, rig.dodgeCooldown - dt);
      rig.fireCooldown = Math.max(0, rig.fireCooldown - dt);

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
        rig.chargeGlow = 0.55;
        const tx = rig.x + Math.cos(rig.dodgeAngle) * 260;
        const ty = rig.y + Math.sin(rig.dodgeAngle) * 260;
        steerDragon(rig, tx, ty, 760 * scale, 9.5, dt, segLen, scale);
        if (rig.behaviorTimer <= 0) {
          assignWildBehavior(rig, rival, Math.random() < 0.6 ? "ambush" : "loop_dance");
        }
        return;
      }

      if (rig.behavior === "flee") {
        rig.chargeGlow = 0.2;
        rig.breathActive = 0;
        const awayAng = Math.atan2(rig.y - rival.y, rig.x - rival.x);
        const zig = Math.sin(globalTime * 5.8 + rig.swayPhase) * 0.85;
        let fleeX = rig.x + Math.cos(awayAng + zig) * 320;
        let fleeY = rig.y + Math.sin(awayAng + zig) * 260;
        if (rig.x < vw * 0.16 || rig.x > vw * 0.84 || rig.y < vh * 0.16 || rig.y > vh * 0.74) {
          fleeX = rig.x < vw * 0.5 ? vw * 0.82 : vw * 0.18;
          fleeY = vh * 0.36 + Math.sin(globalTime * 4.2 + rig.swayPhase) * (vh * 0.26);
        }
        steerDragon(rig, fleeX, fleeY, 590 * scale, 6.2, dt, segLen, scale);

        if (rig.fireCooldown <= 0) {
          rig.fireCooldown = 1.15;
          fireDragonSkillVolley(rig, rival, scale, Math.random() < 0.5 ? "cyclone" : "homing");
        }
        if (rig.behaviorTimer <= 0) {
          assignWildBehavior(rig, rival, "ambush");
          fireDragonSkillVolley(rig, rival, scale, "spread");
        }
        return;
      }

      if (rig.behavior === "ambush") {
        rig.chargeGlow = 0.78;
        const leadX = rival.x + Math.cos(rival.angle) * 75;
        const leadY = rival.y + Math.sin(rival.angle) * 75;
        steerDragon(rig, leadX, leadY, 720 * scale, 6.8, dt, segLen, scale);

        if (rig.fireCooldown <= 0) {
          rig.fireCooldown = 0.72;
          fireDragonSkillVolley(rig, rival, scale, Math.random() < 0.5 ? "spread" : "lightning");
        }
        if (rig.behaviorTimer <= 0) {
          assignWildBehavior(rig, rival, Math.random() < 0.55 ? "loop_dance" : "strafe_breath");
        }
        return;
      }

      if (rig.behavior === "loop_dance") {
        rig.chargeGlow = 0.42;
        rig.loopTheta += rig.loopDir * 3.8 * dt;
        rig.loopAnchorX += (rival.x - rig.loopAnchorX) * dt * 0.46;
        rig.loopAnchorY += (rival.y - rig.loopAnchorY) * dt * 0.46;
        const ribbonTwist = 1 + Math.sin(rig.loopTheta * 2) * 0.26;
        const tx = rig.loopAnchorX + Math.cos(rig.loopTheta) * (rig.loopRadius * 1.35 * ribbonTwist);
        const ty = rig.loopAnchorY + Math.sin(rig.loopTheta) * (rig.loopRadius * 0.88);
        steerDragon(rig, tx, ty, 610 * scale, 7.6, dt, segLen, scale);

        if (rig.fireCooldown <= 0) {
          rig.fireCooldown = 0.9;
          fireDragonSkillVolley(rig, rival, scale, Math.random() < 0.5 ? "homing" : "spread");
        }
        if (rig.behaviorTimer <= 0) {
          assignWildBehavior(rig, rival);
        }
        return;
      }

      if (rig.behavior === "strafe_breath") {
        const aimToRival = Math.atan2(rival.y - rig.y, rival.x - rig.x);
        const sweepAng = aimToRival + Math.sin(globalTime * 3.2 + rig.swayPhase) * 0.34;
        const tx = rival.x - Math.cos(sweepAng) * 210 * scale;
        const ty = rival.y - Math.sin(sweepAng) * 150 * scale;
        steerDragon(rig, tx, ty, 470 * scale, 6.2, dt, segLen, scale);

        const diffAim = Math.abs(wrapAngle(aimToRival - rig.angle));
        const firing = diffAim < 1.15 && rig.behaviorTimer > 0.25;
        rig.breathActive += ((firing ? 1 : 0) - rig.breathActive) * Math.min(1, dt * 9);
        rig.chargeGlow = 0.35 + rig.breathActive * 0.65;
        rig.breathLen = (335 + Math.sin(globalTime * 14) * 35) * scale;

        if (rig.breathActive > 0.4) {
          stormIntensity = Math.min(1, stormIntensity + dt * 1.5);
          if (Math.random() < dt * 7) {
            spawnWindRibbon(
              rig.x + Math.cos(rig.angle) * 40 * scale,
              rig.y + Math.sin(rig.angle) * 40 * scale,
              rig.angle + (Math.random() - 0.5) * 0.26,
              960 * scale,
              190 * scale,
              6.5 * scale,
              rig.tone
            );
          }
          const distR = Math.hypot(rival.x - rig.x, rival.y - rig.y);
          if (distR < rig.breathLen + 65 && diffAim < 0.52) {
            if (rival.hitFlash < 0.25) {
              rival.hitFlash = 0.78;
              spawnFlare(rival.x, rival.y, 44 * scale, rig.tone);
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

      // Default `hunt`
      rig.chargeGlow = 0.38;
      const flank = Math.sin(globalTime * 3.4 + rig.swayPhase) * 135 * scale;
      const perpAng = Math.atan2(rival.y - rig.y, rival.x - rig.x) + Math.PI * 0.5;
      const tx = rival.x + Math.cos(perpAng) * flank;
      const ty = rival.y + Math.sin(perpAng) * flank;
      steerDragon(rig, tx, ty, 565 * scale, 5.7, dt, segLen, scale);

      if (rig.fireCooldown <= 0) {
        rig.fireCooldown = 0.88;
        const r = Math.random();
        fireDragonSkillVolley(
          rig,
          rival,
          scale,
          r < 0.32 ? "spread" : r < 0.58 ? "homing" : r < 0.82 ? "lightning" : "cyclone"
        );
      }
      if (rig.behaviorTimer <= 0) {
        assignWildBehavior(rig, rival);
      }
    };

    // ========================================================================
    // MAIN 120FPS RENDER & SIMULATION LOOP
    // ========================================================================
    const tick = (now: number) => {
      if (!running || !glEngine) return;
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

      // 1) ACTIVE ANIME COMBAT PHASE
      let beamFirePower = 0;
      let beamChargePower = 0;
      let beamClashX = vw * 0.53;
      let beamClashY = vh * 0.28;
      let pearlVisible = 0;
      let domainAlpha = 0;
      let domainRadius = Math.min(vw, vh) * 0.33;
      let domainX = vw * 0.53;
      let domainY = vh * 0.43;
      let twinSuperAlpha = 0;
      let twinLeftX = vw * 0.24;
      let twinRightX = vw * 0.80;
      let twinMegaAlpha = 0;
      let eclipseChargeAlpha = 0;
      const pearlX = vw * 0.53 + Math.sin(globalTime * 0.9) * (vw * 0.09);
      const pearlY = vh * 0.35 + Math.cos(globalTime * 1.1) * (vh * 0.07);

      if (currentPhase === "chaos_dance") {
        runReactiveAgent(azure, jade, dt, segLen, scale);
        runReactiveAgent(jade, azure, dt, segLen, scale);
        stormThunderTimer += dt;
        if (stormThunderTimer > 2.2) {
          stormThunderTimer = 0;
          const striker = Math.random() < 0.5 ? azure : jade;
          const victim = striker === azure ? jade : azure;
          if (Math.random() < 0.6) {
            spawnSkyThunder(
              victim.x + (Math.random() - 0.5) * 90,
              victim.y + (Math.random() - 0.5) * 60,
              scale,
              striker.tone,
              0.94
            );
          } else {
            spawnCyclone(
              (azure.x + jade.x) * 0.5,
              (azure.y + jade.y) * 0.5,
              (Math.random() - 0.5) * 170 * scale,
              (Math.random() - 0.5) * 60 * scale,
              scale * 1.18,
              striker.tone,
              3.4
            );
          }
        }
      } else if (currentPhase === "chase_counter") {
        stormIntensity = Math.max(stormIntensity, 0.72);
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
            Math.cos(Math.atan2(oldHunter.y - oldPrey.y, oldHunter.x - oldPrey.x)) * 175 * scale,
            Math.sin(Math.atan2(oldHunter.y - oldPrey.y, oldHunter.x - oldPrey.x)) * 100 * scale,
            scale * 1.28,
            oldPrey.tone,
            3.4
          );
          burstGaleRibbons(oldPrey.x, oldPrey.y, oldPrey.angle, 8, scale, oldPrey.tone, false);
        }
        runReactiveAgent(azure, jade, dt, segLen, scale);
        runReactiveAgent(jade, azure, dt, segLen, scale);
      } else if (currentPhase === "beam_clash") {
        azure.breathActive = 0;
        jade.breathActive = 0;
        const leftX = Math.max(vw * 0.24, 260);
        const rightX = Math.min(vw * 0.82, vw - 150);
        const hoverY = vh * 0.27 + Math.sin(globalTime * 2.5) * 22;
        const hoverY2 = vh * 0.27 + Math.sin(globalTime * 2.5 + 1.5) * 22;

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

        const pushDir = beamWinner === "azure" ? 1 : -1;
        const pushProgress = u > 0.55 ? ((u - 0.55) / 0.3) * 0.32 * pushDir : 0;
        const tug = Math.sin(globalTime * 4.6) * 0.08 + pushProgress;
        const ratio = Math.max(0.14, Math.min(0.86, 0.5 + tug));
        beamClashX = azure.x + (jade.x - azure.x) * ratio;
        beamClashY = azure.y + (jade.y - azure.y) * ratio;

        if (beamFirePower > 0.18) {
          stormIntensity = Math.max(stormIntensity, 0.86);
          pearlPulseTimer += dt;
          if (pearlPulseTimer > 0.28) {
            pearlPulseTimer = 0;
            const ang = Math.random() * Math.PI * 2;
            const r = (85 + Math.random() * 115) * scale;
            spawnLightning(
              beamClashX,
              beamClashY,
              beamClashX + Math.cos(ang) * r,
              beamClashY + Math.sin(ang) * r,
              2.3 * scale,
              Math.random() < 0.5 ? "azure" : "jade",
              false
            );
            burstGaleRibbons(beamClashX, beamClashY, 0, 4, scale, "clash", true);
            if (Math.random() < 0.5) {
              spawnShockwave(
                beamClashX,
                beamClashY,
                185 * scale,
                0.65,
                Math.random() < 0.5 ? "azure" : "jade"
              );
            }
          }
          stormThunderTimer += dt;
          if (stormThunderTimer > 0.95) {
            stormThunderTimer = 0;
            spawnSkyThunder(
              beamClashX + (Math.random() - 0.5) * 60,
              beamClashY,
              scale * 1.05,
              Math.random() < 0.5 ? "azure" : "jade",
              0.96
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
          spawnCyclone(
            beamClashX - 75 * scale,
            beamClashY + 25 * scale,
            -135 * scale,
            14 * scale,
            scale * 1.3,
            "azure",
            3.6
          );
          spawnCyclone(
            beamClashX + 75 * scale,
            beamClashY + 25 * scale,
            135 * scale,
            -12 * scale,
            scale * 1.3,
            "jade",
            3.6
          );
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
        if (pearlPulseTimer > 0.88 && pearlVisible > 0.3) {
          pearlPulseTimer = 0;
          spawnSkyThunder(pearlX, pearlY, scale * 1.0, Math.random() < 0.5 ? "azure" : "jade", 0.92);
          burstGaleRibbons(pearlX, pearlY, 0, 6, scale, "clash", true);
          spawnShockwave(pearlX, pearlY, 260 * scale, 0.9, "azure");
          spawnShockwave(pearlX, pearlY, 195 * scale, 0.78, "jade");
          spawnLightning(azure.x, azure.y, pearlX, pearlY, 2.2 * scale, "azure", false);
          spawnLightning(jade.x, jade.y, pearlX, pearlY, 2.2 * scale, "jade", false);
          fireDragonSkillVolley(azure, jade, scale, "homing");
          fireDragonSkillVolley(jade, azure, scale, "spread");
        }
      } else if (currentPhase === "storm_barrage") {
        // `storm_barrage` — Thiên Lôi Cuồng Bão
        azure.breathActive = 0;
        jade.breathActive = 0;
        stormIntensity = 1.0;
        stormDirAngle = Math.sin(globalTime * 1.3) * 0.35 - 0.18;
        checkIncomingDodge(azure, jade, scale);
        checkIncomingDodge(jade, azure, scale);

        stormThunderTimer += dt;
        if (stormThunderTimer > 0.82) {
          stormThunderTimer = 0;
          const strikeTone: VfxTone = Math.random() < 0.5 ? "azure" : "jade";
          const sx = vw * (0.16 + Math.random() * 0.68);
          const sy = vh * (0.26 + Math.random() * 0.42);
          spawnSkyThunder(sx, sy, scale * 1.08, strikeTone, 1.0);
          if (Math.random() < 0.52) {
            spawnCyclone(
              sx,
              sy,
              (Math.random() < 0.5 ? 1 : -1) * (115 + Math.random() * 85) * scale,
              (Math.random() - 0.5) * 40 * scale,
              scale * (1.15 + Math.random() * 0.35),
              strikeTone,
              3.5
            );
          }
        }

        if (azure.behavior === "dodge") {
          runReactiveAgent(azure, jade, dt, segLen, scale);
        } else {
          azure.chargeGlow = 0.65;
          const ax = vw * 0.52 + Math.sin(globalTime * 1.25) * (vw * 0.38);
          const ay = vh * 0.2 + Math.sin(globalTime * 2.9) * (vh * 0.09);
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
      } else if (currentPhase === "meteor_cataclysm") {
        // Chiêu VI: Thiên Thạch Băng Phong — diagonal blazing Ice Comets & Jade Storm-Meteors!
        azure.breathActive = 0;
        jade.breathActive = 0;
        stormIntensity = 0.94;
        stormDirAngle = 0.58;
        azure.chargeGlow = 0.68;
        jade.chargeGlow = 0.68;

        const ax = vw * 0.5 + Math.sin(globalTime * 1.45) * (vw * 0.38);
        const ay = vh * 0.22 + Math.cos(globalTime * 2.6) * (vh * 0.11);
        const jx = vw * 0.5 - Math.sin(globalTime * 1.62) * (vw * 0.38);
        const jy = vh * 0.48 + Math.sin(globalTime * 2.4) * (vh * 0.14);
        steerDragon(azure, ax, ay, 580 * scale, 6.0, dt, segLen, scale);
        steerDragon(jade, jx, jy, 580 * scale, 6.0, dt, segLen, scale);

        skillTimer += dt;
        if (skillTimer > 0.27) {
          skillTimer = 0;
          const isAz = Math.random() < 0.5;
          const sx = isAz
            ? vw * (0.04 + Math.random() * 0.68)
            : vw * (0.28 + Math.random() * 0.68);
          const ang = isAz ? 0.78 + Math.random() * 0.26 : Math.PI - (0.78 + Math.random() * 0.26);
          spawnMeteor(
            sx,
            -28,
            ang,
            (860 + Math.random() * 340) * scale,
            (11.5 + Math.random() * 7.5) * scale,
            vh * (0.36 + Math.random() * 0.42),
            isAz ? "azure" : "jade"
          );
        }
        stormThunderTimer += dt;
        if (stormThunderTimer > 1.35) {
          stormThunderTimer = 0;
          spawnSkyThunder(
            vw * (0.2 + Math.random() * 0.6),
            vh * (0.34 + Math.random() * 0.34),
            scale * 1.0,
            Math.random() < 0.5 ? "azure" : "jade",
            0.92
          );
        }
      } else if (currentPhase === "domain_seal") {
        // Chiêu VII: Bát Quái Long Trận — Colossal Rotating GPU Sacred Dragon Magic Array!
        azure.breathActive = 0;
        jade.breathActive = 0;
        domainAlpha = Math.sin(u * Math.PI);
        domainX = vw * 0.53;
        domainY = vh * 0.44;
        domainRadius = Math.min(vw * 0.34, vh * 0.39) * (0.85 + 0.15 * Math.sin(u * Math.PI));
        stormIntensity = Math.max(stormIntensity, 0.85 * domainAlpha);
        azure.chargeGlow = 0.72 * domainAlpha;
        jade.chargeGlow = 0.72 * domainAlpha;

        // Dragons sweep majestically around & slash through the glowing magic array!
        const angA = globalTime * 1.95;
        const diveMod = 1.05 + Math.sin(globalTime * 2.8) * 0.42;
        steerDragon(
          azure,
          domainX + Math.cos(angA) * domainRadius * diveMod,
          domainY + Math.sin(angA) * domainRadius * 0.82 * diveMod,
          600 * scale,
          6.2,
          dt,
          segLen,
          scale
        );
        steerDragon(
          jade,
          domainX + Math.cos(-angA * 1.08 + Math.PI) * domainRadius * diveMod,
          domainY + Math.sin(-angA * 1.08 + Math.PI) * domainRadius * 0.82 * diveMod,
          600 * scale,
          6.2,
          dt,
          segLen,
          scale
        );

        // Synchronized Sky-Thunder Pillars slamming onto the 8 rotating cardinal nodes of the Seal!
        skillTimer += dt;
        if (skillTimer > 0.72 && domainAlpha > 0.25) {
          skillTimer = 0;
          const nodeIdx = Math.floor(Math.random() * 8);
          const na = (nodeIdx * Math.PI) / 4 + globalTime * 0.35;
          const px = domainX + Math.cos(na) * domainRadius * 0.85;
          const py = domainY + Math.sin(na) * domainRadius * 0.86 * 0.85;
          const tone: VfxTone = nodeIdx % 2 === 0 ? "azure" : "jade";
          spawnSkyThunder(px, py, scale * 0.96, tone, 0.92);
          fireDragonSkillVolley(
            tone === "azure" ? azure : jade,
            tone === "azure" ? jade : azure,
            scale,
            "spread"
          );
        }
      } else if (currentPhase === "cross_slash") {
        // Chiêu VIII: Thập Tự Đoạn Không — Supersonic Afterimage Dimension-Cut Dashes!
        azure.breathActive = 0;
        jade.breathActive = 0;
        stormIntensity = 0.9;
        azure.chargeGlow = 0.82;
        jade.chargeGlow = 0.82;

        // Every 0.9s both dragons teleport-dash across opposite screen diagonals carving dimension tears!
        skillTimer += dt;
        if (skillTimer > 0.92) {
          skillTimer = 0;
          slashStep++;
          const m = slashStep % 4;
          const azPts: Array<[number, number, number, number]> = [
            [vw * 0.12, vh * 0.16, vw * 0.88, vh * 0.72],
            [vw * 0.88, vh * 0.24, vw * 0.14, vh * 0.66],
            [vw * 0.18, vh * 0.74, vw * 0.86, vh * 0.18],
            [vw * 0.84, vh * 0.72, vw * 0.16, vh * 0.2],
          ];
          const [ax0, ay0, ax1, ay1] = azPts[m];
          const [jx0, jy0, jx1, jy1] = azPts[(m + 2) % 4];
          spawnSlash(ax0, ay0, ax1, ay1, "azure", 0.76);
          spawnSlash(jx0, jy0, jx1, jy1, "jade", 0.76);
          burstGaleRibbons(vw * 0.52, vh * 0.44, Math.atan2(ay1 - ay0, ax1 - ax0), 6, scale, "azure", false);
          burstGaleRibbons(vw * 0.52, vh * 0.44, Math.atan2(jy1 - jy0, jx1 - jx0), 6, scale, "jade", false);
          captureGhost(azure);
          captureGhost(jade);
        }

        const corners: Array<[number, number]> = [
          [vw * 0.86, vh * 0.7],
          [vw * 0.14, vh * 0.66],
          [vw * 0.86, vh * 0.18],
          [vw * 0.14, vh * 0.22],
        ];
        const [txA, tyA] = corners[slashStep % 4];
        const [txJ, tyJ] = corners[(slashStep + 2) % 4];
        azure.ghostTimer -= dt;
        jade.ghostTimer -= dt;
        if (azure.ghostTimer <= 0) {
          azure.ghostTimer = 0.075;
          captureGhost(azure);
        }
        if (jade.ghostTimer <= 0) {
          jade.ghostTimer = 0.075;
          captureGhost(jade);
        }
        steerDragon(azure, txA, tyA, 880 * scale, 9.2, dt, segLen, scale);
        steerDragon(jade, txJ, tyJ, 880 * scale, 9.2, dt, segLen, scale);
      } else if (currentPhase === "twin_cyclone") {
        // Chiêu IX: Song Long Cuồng Bão — Two Giant Super-Tornadoes Converging & Merging!
        azure.breathActive = 0;
        jade.breathActive = 0;
        stormIntensity = 1.0;
        azure.chargeGlow = 0.7;
        jade.chargeGlow = 0.7;

        const mergeT = Math.min(1, u / 0.7);
        const easeMerge = mergeT * mergeT * (3 - 2 * mergeT);
        twinLeftX = vw * (0.2 + easeMerge * 0.32);
        twinRightX = vw * (0.84 - easeMerge * 0.32);
        twinSuperAlpha = u < 0.72 ? Math.min(1, u * 6) * (1 - Math.max(0, (u - 0.62) / 0.1)) : 0;
        twinMegaAlpha = u >= 0.66 ? Math.sin(Math.min(1, (u - 0.66) / 0.34) * Math.PI) : 0;

        const cycY = vh * 0.44;
        const orbA = globalTime * 3.6;
        const orbR = (u < 0.7 ? 125 : 220) * scale;
        steerDragon(
          azure,
          (u < 0.7 ? twinLeftX : vw * 0.52) + Math.cos(orbA) * orbR,
          cycY + Math.sin(orbA * 1.4) * (115 * scale),
          650 * scale,
          7.2,
          dt,
          segLen,
          scale
        );
        steerDragon(
          jade,
          (u < 0.7 ? twinRightX : vw * 0.52) + Math.cos(-orbA + Math.PI) * orbR,
          cycY + Math.sin(-orbA * 1.4) * (115 * scale),
          650 * scale,
          7.2,
          dt,
          segLen,
          scale
        );

        stormThunderTimer += dt;
        if (stormThunderTimer > 0.9) {
          stormThunderTimer = 0;
          const isAz = Math.random() < 0.5;
          spawnSkyThunder(
            u < 0.7 ? (isAz ? twinLeftX : twinRightX) : vw * 0.52,
            cycY,
            scale * 1.05,
            u < 0.7 ? (isAz ? "azure" : "jade") : "clash",
            0.98
          );
        }
        if (!skillBurstFired && u >= 0.7) {
          skillBurstFired = true;
          triggerClashExplosion(vw * 0.52, cycY, scale, 1.55);
          spawnSkyThunder(vw * 0.44, cycY - 30 * scale, scale * 1.15, "azure", 1.15);
          spawnSkyThunder(vw * 0.6, cycY + 20 * scale, scale * 1.15, "jade", 1.15);
          burstGaleRibbons(vw * 0.52, cycY, 0, 14, scale, "clash", true);
        }
      } else {
        // Chiêu X: `eclipse_finale` — Thần Long Phá Thiên (Ultimate Convergence Finale!)
        azure.breathActive = 0;
        jade.breathActive = 0;
        stormIntensity = 1.0;
        const cx = vw * 0.52;
        const cy = vh * 0.43;

        if (u < 0.36) {
          // Stage 1: Ascend to opposite upper corners with Twin Celestial Magic Seals charging!
          eclipseChargeAlpha = Math.sin((u / 0.36) * Math.PI);
          azure.chargeGlow = 0.95;
          jade.chargeGlow = 0.95;
          const aimAz = Math.atan2(cy - azure.y, cx - azure.x);
          const aimJd = Math.atan2(cy - jade.y, cx - jade.x);
          steerDragon(azure, vw * 0.18, vh * 0.22, 680 * scale, 6.8, dt, segLen, scale, aimAz);
          steerDragon(jade, vw * 0.86, vh * 0.22, 680 * scale, 6.8, dt, segLen, scale, aimJd);
          stormThunderTimer += dt;
          if (stormThunderTimer > 0.58) {
            stormThunderTimer = 0;
            spawnLightning(azure.x, azure.y, cx, cy, 2.4 * scale, "azure", false);
            spawnLightning(jade.x, jade.y, cx, cy, 2.4 * scale, "jade", false);
          }
        } else if (u < 0.62) {
          // Stage 2: Blistering 920 px/s Supersonic Afterimage Dive straight into the center!
          domainAlpha = (u - 0.36) / 0.26;
          domainX = cx;
          domainY = cy;
          domainRadius = Math.min(vw * 0.32, vh * 0.36) * (0.4 + 0.6 * domainAlpha);
          azure.chargeGlow = 1.0;
          jade.chargeGlow = 1.0;
          azure.ghostTimer -= dt;
          jade.ghostTimer -= dt;
          if (azure.ghostTimer <= 0) {
            azure.ghostTimer = 0.06;
            captureGhost(azure);
          }
          if (jade.ghostTimer <= 0) {
            jade.ghostTimer = 0.06;
            captureGhost(jade);
          }
          steerDragon(azure, cx, cy, 920 * scale, 8.5, dt, segLen, scale);
          steerDragon(jade, cx, cy, 920 * scale, 8.5, dt, segLen, scale);
        } else {
          // Stage 3: CATACLYSMIC SKY-SHATTERING COLLISION!
          domainAlpha = Math.max(0, 1 - (u - 0.62) / 0.38);
          domainX = cx;
          domainY = cy;
          domainRadius = Math.min(vw * 0.38, vh * 0.42);
          if (!skillBurstFired) {
            skillBurstFired = true;
            azure.hitFlash = 1.0;
            jade.hitFlash = 1.0;
            triggerClashExplosion(cx, cy, scale, 1.7);
            spawnSkyThunder(cx - 140 * scale, cy, scale * 1.15, "azure", 1.15);
            spawnSkyThunder(cx + 140 * scale, cy, scale * 1.15, "jade", 1.15);
            spawnSlash(vw * 0.12, vh * 0.14, vw * 0.9, vh * 0.74, "azure", 0.95);
            spawnSlash(vw * 0.9, vh * 0.14, vw * 0.12, vh * 0.74, "jade", 0.95);
            spawnCyclone(cx - 130 * scale, cy + 20 * scale, -145 * scale, 0, scale * 1.38, "azure", 3.6);
            spawnCyclone(cx + 130 * scale, cy + 20 * scale, 145 * scale, 0, scale * 1.38, "jade", 3.6);
            for (let m = 0; m < 6; m++) {
              const a = (m / 6) * Math.PI * 2 + 0.3;
              spawnMeteor(
                cx + Math.cos(a) * 30,
                cy + Math.sin(a) * 30,
                a,
                760 * scale,
                14 * scale,
                vh * 0.85,
                m % 2 === 0 ? "azure" : "jade"
              );
            }
          }
          // Victory outward spiral soar
          const outA = globalTime * 2.8;
          steerDragon(
            azure,
            cx + Math.cos(outA) * (vw * 0.35),
            cy + Math.sin(outA) * (vh * 0.25),
            640 * scale,
            6.0,
            dt,
            segLen,
            scale
          );
          steerDragon(
            jade,
            cx + Math.cos(outA + Math.PI) * (vw * 0.35),
            cy + Math.sin(outA + Math.PI) * (vh * 0.25),
            640 * scale,
            6.0,
            dt,
            segLen,
            scale
          );
        }
      }

      // 2) CLASHES, PROJECTILES, CYCLONES & STORM DECAY
      const headDist = Math.hypot(azure.x - jade.x, azure.y - jade.y);
      if (headDist < 135 * scale && clashCooldown <= 0 && currentPhase !== "beam_clash") {
        clashCooldown = 0.95;
        azure.hitFlash = 0.95;
        jade.hitFlash = 0.95;
        triggerClashExplosion((azure.x + jade.x) * 0.5, (azure.y + jade.y) * 0.5, scale, 1.15);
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

      for (let i = 0; i < PROJECTILE_POOL; i++) {
        const pr = projectiles[i];
        if (!pr.active) continue;
        pr.age += dt;
        if (
          pr.age >= pr.life ||
          pr.x < -100 ||
          pr.x > vw + 100 ||
          pr.y < -100 ||
          pr.y > vh + 100
        ) {
          pr.active = false;
          continue;
        }
        const target = pr.owner === "azure" ? jade : azure;
        if (pr.homing > 0) {
          const curAng = Math.atan2(pr.vy, pr.vx);
          const wantAng = Math.atan2(target.y - pr.y, target.x - pr.x);
          const spd = Math.hypot(pr.vx, pr.vy);
          const nextAng = wrapAngle(
            curAng +
              Math.max(-pr.homing * dt, Math.min(pr.homing * dt, wrapAngle(wantAng - curAng)))
          );
          pr.vx = Math.cos(nextAng) * spd;
          pr.vy = Math.sin(nextAng) * spd;
        }
        pr.x += pr.vx * dt;
        pr.y += pr.vy * dt;
        pr.angle = pr.spin !== 0 ? pr.angle + pr.spin * dt : Math.atan2(pr.vy, pr.vx);

        // Mid-air projectile-vs-projectile clash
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
            spawnFlare(mx, my, 36 * scale, "clash");
            spawnShockwave(mx, my, 105 * scale, 0.48, "clash");
            for (let s = 0; s < 6; s++) {
              const a = Math.random() * Math.PI * 2;
              const spd = (90 + Math.random() * 170) * scale;
              spawnParticle(
                mx,
                my,
                Math.cos(a) * spd,
                Math.sin(a) * spd,
                4.2 * scale,
                0.48,
                "shard",
                s % 2 === 0 ? "azure" : "jade"
              );
            }
            break;
          }
        }
        if (intercepted) continue;

        const hitDist = Math.min(
          Math.hypot(pr.x - target.x, pr.y - target.y),
          Math.hypot(pr.x - target.spine[14].x, pr.y - target.spine[14].y)
        );
        if (hitDist < 62 * scale) {
          pr.active = false;
          target.hitFlash = 0.88;
          spawnFlare(pr.x, pr.y, 40 * scale, pr.owner);
          spawnShockwave(pr.x, pr.y, 130 * scale, 0.56, pr.owner);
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

      stormIntensity = Math.max(0.24, stormIntensity - dt * 0.16);
      skyFlash = Math.max(0, skyFlash - dt * 3.1);
      camShake *= Math.pow(0.0005, dt);
      if (camShake < 0.15) camShake = 0;

      windRibbonAcc += dt * (4 + stormIntensity * 18);
      while (windRibbonAcc >= 1) {
        windRibbonAcc -= 1;
        const fromLeft = Math.cos(stormDirAngle) >= 0;
        const sx = fromLeft
          ? -60 + Math.random() * vw * 0.85
          : vw * 0.15 + Math.random() * (vw * 0.85 + 60);
        const sy = vh * 0.08 + Math.random() * vh * 0.76;
        spawnWindRibbon(
          sx,
          sy,
          stormDirAngle + (Math.random() - 0.5) * 0.24,
          (700 + stormIntensity * 560 + Math.random() * 260) * scale,
          (150 + stormIntensity * 150 + Math.random() * 90) * scale,
          (4.0 + stormIntensity * 4.5 + Math.random() * 2.5) * scale,
          Math.random() < 0.5 ? "azure" : "jade"
        );
      }

      for (let i = 0; i < WIND_RIBBON_POOL; i++) {
        const wr = windRibbons[i];
        if (!wr.active) continue;
        wr.age += dt;
        if (wr.age >= wr.life) {
          wr.active = false;
          continue;
        }
        wr.x += wr.vx * dt;
        wr.y += wr.vy * dt;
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
        // Orbiting cyclone storm petals sucked upward!
        if (Math.random() < dt * 16) {
          const ang = Math.random() * Math.PI * 2;
          const r = (24 + Math.random() * 44) * cy.scale;
          spawnParticle(
            cy.x + Math.cos(ang) * r,
            cy.y + (Math.random() - 0.35) * 140 * cy.scale,
            -Math.sin(ang) * 120 * cy.scale,
            -110 * cy.scale,
            (4.2 + Math.random() * 4.0) * cy.scale,
            0.55 + Math.random() * 0.4,
            cy.tone === "jade" ? "petal" : "crystal",
            cy.tone
          );
        }
      }

      particleAcc += dt * 44;
      while (particleAcc >= 1) {
        particleAcc -= 1;
        const rig = Math.random() < 0.5 ? azure : jade;
        const idx = 7 + Math.floor(Math.random() * (SEGMENTS - 11));
        const n = rig.spine[idx];
        const spread = (Math.random() - 0.5) * 44 * scale;
        const r = Math.random();
        const kind: ParticleKind =
          r < 0.34 ? "cloud" : r < 0.62 ? "spark" : rig.tone === "azure" ? "crystal" : "petal";
        spawnParticle(
          n.x + spread,
          n.y + spread,
          -Math.cos(n.angle) * (20 + Math.random() * 38) + (Math.random() - 0.5) * 24,
          -Math.sin(n.angle) * (20 + Math.random() * 38) +
            (kind === "petal" || kind === "crystal" ? 20 : -5),
          kind === "cloud"
            ? (26 + Math.random() * 28) * scale
            : kind === "spark"
              ? (1.8 + Math.random() * 2.5) * scale
              : (4.4 + Math.random() * 4.6) * scale,
          kind === "cloud" ? 1.0 + Math.random() * 0.55 : 0.72 + Math.random() * 0.65,
          kind,
          rig.tone
        );
      }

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

      // Advance Celestial Meteors (impact detonation -> shockwave + flare + shards!)
      for (let i = 0; i < METEOR_POOL; i++) {
        const m = meteors[i];
        if (!m.active) continue;
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        if (Math.random() < dt * 26) {
          spawnParticle(
            m.x,
            m.y,
            -m.vx * 0.14 + (Math.random() - 0.5) * 70,
            -m.vy * 0.14 + (Math.random() - 0.5) * 70,
            (3.4 + Math.random() * 4.0) * scale,
            0.42 + Math.random() * 0.35,
            m.tone === "jade" ? "petal" : "crystal",
            m.tone
          );
        }
        const outOfBounds = m.x < -120 || m.x > vw + 120 || m.y < -120 || m.y > vh + 80;
        if (outOfBounds || (m.vy > 0 && m.y >= m.targetY)) {
          m.active = false;
          if (!outOfBounds) {
            spawnFlare(m.x, m.y, 48 * scale, m.tone);
            spawnShockwave(m.x, m.y, 170 * scale, 0.62, m.tone);
            camShake = Math.max(camShake, 3.2 * scale);
            for (let s = 0; s < 10; s++) {
              const a = Math.random() * Math.PI * 2;
              const spd = (110 + Math.random() * 240) * scale;
              spawnParticle(
                m.x,
                m.y,
                Math.cos(a) * spd,
                Math.sin(a) * spd,
                s < 3 ? 24 * scale : (4 + Math.random() * 4.5) * scale,
                0.55 + Math.random() * 0.45,
                s < 3 ? "cloud" : m.tone === "jade" ? "petal" : "shard",
                m.tone
              );
            }
          }
        }
      }

      // Advance Dimension-Slash Scars (shatter dramatically at 72% life!)
      for (let i = 0; i < SLASH_POOL; i++) {
        const sl = slashes[i];
        if (!sl.active) continue;
        sl.age += dt;
        const p = sl.age / sl.life;
        if (!sl.shattered && p >= 0.72) {
          sl.shattered = true;
          const mx = (sl.x0 + sl.x1) * 0.5;
          const my = (sl.y0 + sl.y1) * 0.5;
          spawnFlare(mx, my, 52 * scale, sl.tone);
          spawnShockwave(mx, my, 185 * scale, 0.58, sl.tone);
          spawnLightning(sl.x0, sl.y0, sl.x1, sl.y1, 2.5 * scale, sl.tone, false);
          camShake = Math.max(camShake, 4.2 * scale);
        }
        if (sl.age >= sl.life) sl.active = false;
      }

      const isDark = themeRef.current === "dark";
      const shakeX = camShake > 0 ? (Math.random() - 0.5) * 2 * camShake : 0;
      const shakeY = camShake > 0 ? (Math.random() - 0.5) * 2 * camShake : 0;
      const strobeFlash =
        skyFlash > 0.02 ? skyFlash * (0.55 + Math.abs(Math.sin(skyFlash * Math.PI * 2.5)) * 0.45) : 0;

      // =====================================================================
      // PASS A: WEBGL2 GPU VOLUMETRIC SHADERS + SPINE-SKINNED DRAGONS
      // =====================================================================
      glEngine.clear(glCanvas.width, glCanvas.height);

      // A1) Rolling Top-Edge Atmospheric Thundercloud Bank with Sheet-Lightning!
      glEngine.drawStormCloud(
        vw,
        vh,
        globalTime,
        Math.min(1, Math.max(0.18, stormIntensity * 0.92)),
        strobeFlash,
        skyFlashX,
        skyFlashTone,
        isDark
      );

      // A2) GPU Sacred Celestial Dragon Magic Arrays (`domain_seal` & `eclipse_finale`)
      if (domainAlpha > 0.02) {
        glEngine.drawDomainSeal(
          vw,
          vh,
          domainX + shakeX,
          domainY + shakeY,
          domainRadius,
          domainAlpha * 0.94,
          globalTime,
          "clash",
          isDark
        );
      }
      if (eclipseChargeAlpha > 0.02) {
        glEngine.drawDomainSeal(
          vw,
          vh,
          azure.x + shakeX,
          azure.y + shakeY,
          155 * scale,
          eclipseChargeAlpha * 0.9,
          globalTime * 1.4,
          "azure",
          isDark
        );
        glEngine.drawDomainSeal(
          vw,
          vh,
          jade.x + shakeX,
          jade.y + shakeY,
          155 * scale,
          eclipseChargeAlpha * 0.9,
          -globalTime * 1.4,
          "jade",
          isDark
        );
      }

      // A2.5) GPU Converging Super-Cell Tornadoes (`twin_cyclone`)
      if (twinSuperAlpha > 0.02) {
        glEngine.drawTornado(
          vw,
          vh,
          twinLeftX + shakeX,
          vh * 0.45 + shakeY,
          155 * scale,
          230 * scale,
          0.1,
          globalTime * 1.25,
          twinSuperAlpha * 0.96,
          "azure",
          isDark
        );
        glEngine.drawTornado(
          vw,
          vh,
          twinRightX + shakeX,
          vh * 0.45 + shakeY,
          155 * scale,
          230 * scale,
          -0.1,
          globalTime * 1.25 + 2.4,
          twinSuperAlpha * 0.96,
          "jade",
          isDark
        );
      }
      if (twinMegaAlpha > 0.02) {
        glEngine.drawTornado(
          vw,
          vh,
          vw * 0.52 + shakeX,
          vh * 0.44 + shakeY,
          220 * scale,
          290 * scale,
          Math.sin(globalTime * 2.4) * 0.08,
          globalTime * 1.45,
          twinMegaAlpha * 0.98,
          "clash",
          isDark
        );
        glEngine.drawClashCore(
          vw,
          vh,
          vw * 0.52 + shakeX,
          vh * 0.44 + shakeY,
          135 * scale,
          twinMegaAlpha * 0.92,
          globalTime,
          "clash",
          isDark
        );
      }

      // A3) GPU Noise-Eroded Volumetric Shockwave Wavefronts
      for (let i = 0; i < SHOCKWAVE_POOL; i++) {
        const sw = shockwaves[i];
        if (!sw.active) continue;
        const prog = sw.age / sw.life;
        glEngine.drawShockwave(
          vw,
          vh,
          sw.x + shakeX,
          sw.y + shakeY,
          sw.maxRadius,
          prog,
          0.95,
          globalTime + i * 0.9,
          sw.tone,
          isDark
        );
      }

      // A3) GPU Volumetric Domain-Warped FBM Tornadoes (zero wireframe arcs!)
      for (let i = 0; i < CYCLONE_POOL; i++) {
        const cy = cyclones[i];
        if (!cy.active) continue;
        const fade = Math.sin((cy.age / cy.life) * Math.PI);
        glEngine.drawTornado(
          vw,
          vh,
          cy.x + shakeX,
          cy.y + shakeY,
          108 * cy.scale,
          155 * cy.scale,
          cy.tilt,
          globalTime + i * 1.9,
          fade * 0.94,
          cy.tone,
          isDark
        );
      }

      // A4) Giant Dual-Element Vòi Rồng & Celestial Pearl Glow (`pearl_clash`)
      if (pearlVisible > 0.02) {
        glEngine.drawTornado(
          vw,
          vh,
          pearlX + shakeX,
          pearlY + 26 * scale + shakeY,
          145 * scale,
          195 * scale,
          Math.sin(globalTime * 2.1) * 0.1,
          globalTime,
          pearlVisible * 0.78,
          "clash",
          isDark
        );
        glEngine.drawClashCore(
          vw,
          vh,
          pearlX + shakeX,
          pearlY + shakeY,
          105 * scale,
          pearlVisible * 0.92,
          globalTime,
          "clash",
          isDark
        );
      }

      // A5) Moving Sweeping Volumetric Plasma Strafe-Breaths
      const drawStrafeBeamGl = (rig: DragonRig) => {
        if (rig.breathActive <= 0.03) return;
        const jx = rig.x + Math.cos(rig.angle) * 6 * scale + shakeX;
        const jy = rig.y + Math.sin(rig.angle) * 6 * scale + shakeY;
        const ex = jx + Math.cos(rig.angle) * rig.breathLen;
        const ey = jy + Math.sin(rig.angle) * rig.breathLen;
        glEngine.drawPlasmaBeam(
          vw,
          vh,
          jx,
          jy,
          ex,
          ey,
          44 * scale,
          rig.breathActive * 0.96,
          globalTime,
          rig.tone,
          isDark,
          true
        );
      };
      drawStrafeBeamGl(jade);
      drawStrafeBeamGl(azure);

      // A6) Song Long Đối Khí Opposing Volumetric Plasma Beams + Clash Core
      if (currentPhase === "beam_clash" && (beamChargePower > 0.02 || beamFirePower > 0.02)) {
        const aJawX = azure.x + Math.cos(azure.angle) * 6 * scale + shakeX;
        const aJawY = azure.y + Math.sin(azure.angle) * 6 * scale + shakeY;
        const jJawX = jade.x + Math.cos(jade.angle) * 6 * scale + shakeX;
        const jJawY = jade.y + Math.sin(jade.angle) * 6 * scale + shakeY;
        glEngine.drawClashCore(
          vw,
          vh,
          aJawX,
          aJawY,
          (42 + beamChargePower * 28) * scale,
          Math.max(beamChargePower, beamFirePower),
          globalTime,
          "azure",
          isDark
        );
        glEngine.drawClashCore(
          vw,
          vh,
          jJawX,
          jJawY,
          (42 + beamChargePower * 28) * scale,
          Math.max(beamChargePower, beamFirePower),
          globalTime,
          "jade",
          isDark
        );
        if (beamFirePower > 0.02) {
          glEngine.drawPlasmaBeam(
            vw,
            vh,
            aJawX,
            aJawY,
            beamClashX + shakeX,
            beamClashY + shakeY,
            52 * scale,
            beamFirePower,
            globalTime,
            "azure",
            isDark,
            false
          );
          glEngine.drawPlasmaBeam(
            vw,
            vh,
            jJawX,
            jJawY,
            beamClashX + shakeX,
            beamClashY + shakeY,
            52 * scale,
            beamFirePower,
            globalTime,
            "jade",
            isDark,
            false
          );
          glEngine.drawClashCore(
            vw,
            vh,
            beamClashX + shakeX,
            beamClashY + shakeY,
            (88 + beamFirePower * 44 + Math.sin(globalTime * 28) * 8) * scale,
            beamFirePower,
            globalTime,
            "clash",
            isDark
          );
        }
      }

      // A7) WebGL2 Speed-Afterimage Ghosts + Both Painted Spine-Skinned Dragons
      const renderRig = (rig: DragonRig) => {
        for (let g = 0; g < rig.ghosts.length; g++) {
          const sn = rig.ghosts[g];
          if (!sn.active) continue;
          const ga = (1 - sn.age / sn.life) * 0.34;
          glEngine.drawDragonSpine(
            vw,
            vh,
            sn.spine,
            sn.angle,
            sn.bellySign,
            rig.spineYNorm,
            rig.tone,
            dLen,
            globalTime,
            isDark,
            ga,
            0,
            0,
            true,
            0,
            shakeX,
            shakeY
          );
        }
        glEngine.drawDragonSpine(
          vw,
          vh,
          rig.spine,
          rig.angle,
          rig.bellySign,
          rig.spineYNorm,
          rig.tone,
          dLen,
          globalTime,
          isDark,
          0.97,
          rig.chargeGlow,
          rig.hitFlash,
          false,
          strobeFlash,
          shakeX,
          shakeY
        );
      };
      renderRig(jade);
      renderRig(azure);

      // =====================================================================
      // PASS B: CANVAS 2D CALLIGRAPHIC WIND, PAINTED CLOUDS & FRACTAL THUNDER
      // =====================================================================
      fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      fxCtx.clearRect(0, 0, vw, vh);

      // B0) Atmospheric Thunder Sky Illumination Glow (radiating from storm cloud strike point)
      if (strobeFlash > 0.02) {
        const flashAlpha = Math.min(isDark ? 0.24 : 0.18, strobeFlash * 0.25);
        const fGrad = fxCtx.createRadialGradient(
          skyFlashX,
          vh * 0.08,
          12,
          skyFlashX,
          vh * 0.18,
          Math.max(vw, vh) * 0.68
        );
        if (skyFlashTone === "jade") {
          fGrad.addColorStop(0, `rgba(209, 250, 229, ${(flashAlpha * 1.35).toFixed(3)})`);
          fGrad.addColorStop(0.45, `rgba(52, 211, 153, ${(flashAlpha * 0.5).toFixed(3)})`);
          fGrad.addColorStop(1, "rgba(16, 185, 129, 0)");
        } else {
          fGrad.addColorStop(0, `rgba(224, 242, 254, ${(flashAlpha * 1.35).toFixed(3)})`);
          fGrad.addColorStop(0.45, `rgba(56, 189, 248, ${(flashAlpha * 0.5).toFixed(3)})`);
          fGrad.addColorStop(1, "rgba(14, 165, 233, 0)");
        }
        fxCtx.fillStyle = fGrad;
        fxCtx.fillRect(0, 0, vw, vh);
      }

      fxCtx.save();
      if (camShake > 0) {
        fxCtx.translate(shakeX, shakeY);
      }

      // B1) Ufotable Sculpted Calligraphic Wind-Ribbons (tapered crescent strokes!)
      for (let i = 0; i < WIND_RIBBON_POOL; i++) {
        const wr = windRibbons[i];
        if (!wr.active) continue;
        const fade = Math.sin((wr.age / wr.life) * Math.PI) * (0.42 + stormIntensity * 0.42);
        drawCalligraphicWindRibbon(
          fxCtx,
          wr.x,
          wr.y,
          wr.vx,
          wr.vy,
          wr.len,
          wr.curve,
          wr.halfWidth,
          wr.tone,
          isDark,
          fade
        );
      }

      // B2) Dragon Silk Whiskers, Aura Ribbons & Eye Bloom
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
                (dH * 0.3) *
                side +
              side * dH * 0.11;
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
            g.addColorStop(0.28, isDark ? "rgba(56, 189, 248, 0.54)" : "rgba(2, 132, 199, 0.44)");
            g.addColorStop(0.75, "rgba(186, 230, 253, 0.42)");
            g.addColorStop(1, "rgba(186, 230, 253, 0)");
          } else {
            g.addColorStop(0, "rgba(52, 211, 153, 0)");
            g.addColorStop(0.28, isDark ? "rgba(52, 211, 153, 0.54)" : "rgba(5, 150, 105, 0.44)");
            g.addColorStop(0.75, "rgba(167, 243, 208, 0.42)");
            g.addColorStop(1, "rgba(167, 243, 208, 0)");
          }
          fxCtx.strokeStyle = g;
          fxCtx.lineWidth = (sIdx === 0 ? 3.0 : 1.9) * scale;
          fxCtx.lineCap = "round";
          fxCtx.stroke();
        }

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

        const eyeNode = rig.spine[4];
        const upX = Math.sin(eyeNode.angle) * rig.bellySign;
        const upY = -Math.cos(eyeNode.angle) * rig.bellySign;
        const ex = eyeNode.x + upX * (dH * 0.125);
        const ey = eyeNode.y + upY * (dH * 0.125);
        const rad = (10 + rig.chargeGlow * 8) * scale;
        const eg = fxCtx.createRadialGradient(ex, ey, 0, ex, ey, rad);
        eg.addColorStop(0, "rgba(255, 255, 255, 0.9)");
        eg.addColorStop(0.42, isAz ? "rgba(56, 189, 248, 0.48)" : "rgba(52, 211, 153, 0.5)");
        eg.addColorStop(1, "rgba(56, 189, 248, 0)");
        fxCtx.fillStyle = eg;
        fxCtx.beginPath();
        fxCtx.arc(ex, ey, rad, 0, Math.PI * 2);
        fxCtx.fill();
      };
      drawDragonOverlays(jade);
      drawDragonOverlays(azure);

      // B3) Anime Dodge Wind-Shear Crescents
      for (let i = 0; i < WIND_ARC_POOL; i++) {
        const wa = windArcs[i];
        if (!wa.active) continue;
        const t = wa.age / wa.life;
        const rad = wa.radius * (0.85 + t * 0.7);
        fxCtx.save();
        fxCtx.translate(wa.x, wa.y);
        fxCtx.rotate(wa.angle);
        fxCtx.globalAlpha = (1 - t) * 0.88;
        fxCtx.beginPath();
        fxCtx.arc(-wa.radius * 0.35, 0, rad, -0.95, 0.95);
        fxCtx.arc(-wa.radius * 0.45, 0, rad * 0.86, 0.9, -0.9, true);
        fxCtx.closePath();
        fxCtx.fillStyle =
          wa.tone === "jade" ? (isDark ? "#6EE7B7" : "#059669") : isDark ? "#BAE6FD" : "#0284C7";
        fxCtx.fill();
        fxCtx.restore();
      }

      // B4) Painted Volumetric Cloud Puffs, Crystals, Petals & Impact Shards
      for (let i = 0; i < PARTICLE_POOL; i++) {
        const p = particles[i];
        if (!p.active) continue;
        const lifeT = p.age / p.life;
        const fade = Math.sin(lifeT * Math.PI);
        if (p.kind === "cloud") {
          const sprite =
            p.tone === "jade"
              ? isDark
                ? vfxAtlas.cloudJadeDark
                : vfxAtlas.cloudJadeLight
              : isDark
                ? vfxAtlas.cloudAzureDark
                : vfxAtlas.cloudAzureLight;
          const sz = p.size * (0.85 + lifeT * 0.95) * 2.0;
          fxCtx.save();
          fxCtx.translate(p.x, p.y);
          fxCtx.rotate(p.rot * 0.3);
          fxCtx.globalAlpha = fade * (isDark ? 0.62 : 0.74);
          fxCtx.drawImage(sprite, -sz * 0.5, -sz * 0.5, sz, sz);
          fxCtx.restore();
        } else if (p.kind === "crystal") {
          drawCrystalStar(fxCtx, p.x, p.y, p.size, p.rot, p.tone, isDark, fade * 0.92);
        } else if (p.kind === "petal") {
          drawElementalPetal(fxCtx, p.x, p.y, p.size, p.rot, p.tone, isDark, fade * 0.92);
        } else if (p.kind === "shard") {
          fxCtx.save();
          fxCtx.translate(p.x, p.y);
          fxCtx.rotate(Math.atan2(p.vy, p.vx));
          fxCtx.globalAlpha = fade * 0.94;
          fxCtx.fillStyle =
            p.tone === "jade" ? (isDark ? "#A7F3D0" : "#059669") : isDark ? "#E0F2FE" : "#0284C7";
          fxCtx.beginPath();
          fxCtx.moveTo(p.size * 2.1, 0);
          fxCtx.lineTo(0, -p.size * 0.34);
          fxCtx.lineTo(-p.size * 1.1, 0);
          fxCtx.lineTo(0, p.size * 0.34);
          fxCtx.closePath();
          fxCtx.fill();
          fxCtx.restore();
        } else {
          fxCtx.fillStyle =
            p.tone === "jade"
              ? isDark
                ? `rgba(167, 243, 208, ${(0.95 * fade).toFixed(3)})`
                : `rgba(4, 120, 87, ${(0.88 * fade).toFixed(3)})`
              : isDark
                ? `rgba(224, 242, 254, ${(0.95 * fade).toFixed(3)})`
                : `rgba(3, 105, 161, ${(0.88 * fade).toFixed(3)})`;
          fxCtx.beginPath();
          fxCtx.arc(p.x, p.y, p.size * (1 - lifeT * 0.3), 0, Math.PI * 2);
          fxCtx.fill();
        }
      }

      // B5) Elemental Projectiles (Sculpted Wind Blades, Crystalline Ice Lances, Orbs)
      for (let i = 0; i < PROJECTILE_POOL; i++) {
        const pr = projectiles[i];
        if (!pr.active) continue;
        fxCtx.save();
        fxCtx.translate(pr.x, pr.y);
        fxCtx.rotate(pr.angle);
        if (pr.kind === "wind_blade") {
          const wg = fxCtx.createRadialGradient(0, 0, pr.size * 0.2, 0, 0, pr.size * 1.15);
          wg.addColorStop(0, "rgba(255, 255, 255, 0.96)");
          wg.addColorStop(0.55, isDark ? "rgba(52, 211, 153, 0.92)" : "rgba(5, 150, 105, 0.9)");
          wg.addColorStop(1, "rgba(4, 120, 87, 0.72)");
          fxCtx.beginPath();
          fxCtx.arc(0, 0, pr.size, -1.25, 1.25);
          fxCtx.quadraticCurveTo(
            pr.size * 0.3,
            0,
            Math.cos(-1.25) * pr.size,
            Math.sin(-1.25) * pr.size
          );
          fxCtx.closePath();
          fxCtx.fillStyle = wg;
          fxCtx.fill();
          fxCtx.strokeStyle = "#FFFFFF";
          fxCtx.lineWidth = 1.4 * scale;
          fxCtx.stroke();
        } else if (pr.kind === "ice_lance") {
          fxCtx.beginPath();
          fxCtx.moveTo(pr.size * 1.6, 0);
          fxCtx.lineTo(-pr.size * 0.15, -pr.size * 0.36);
          fxCtx.lineTo(-pr.size * 1.25, 0);
          fxCtx.lineTo(-pr.size * 0.15, pr.size * 0.36);
          fxCtx.closePath();
          fxCtx.fillStyle = isDark ? "#7DD3FC" : "#0284C7";
          fxCtx.fill();
          fxCtx.strokeStyle = "#FFFFFF";
          fxCtx.lineWidth = 1.35 * scale;
          fxCtx.stroke();
        } else if (pr.kind === "frost_ring") {
          fxCtx.beginPath();
          fxCtx.arc(0, 0, pr.size * 0.76, 0, Math.PI * 2);
          fxCtx.strokeStyle = isDark ? "#7DD3FC" : "#0369A1";
          fxCtx.lineWidth = 2.8 * scale;
          fxCtx.stroke();
          drawCrystalStar(fxCtx, 0, 0, pr.size * 0.68, 0, "azure", isDark, 0.96);
        } else {
          const g = fxCtx.createRadialGradient(0, 0, 0, 0, 0, pr.size * 1.25);
          g.addColorStop(0, "#FFFFFF");
          g.addColorStop(0.4, isDark ? "#6EE7B7" : "#10B981");
          g.addColorStop(0.75, "rgba(4, 120, 87, 0.45)");
          g.addColorStop(1, "rgba(16, 185, 129, 0)");
          fxCtx.fillStyle = g;
          fxCtx.beginPath();
          fxCtx.arc(0, 0, pr.size * 1.25, 0, Math.PI * 2);
          fxCtx.fill();
        }
        fxCtx.restore();
      }

      // B5.5) Blazing Celestial Ice-Comets & Emerald Storm-Meteors (`meteor_cataclysm` & `eclipse_finale`)
      for (let i = 0; i < METEOR_POOL; i++) {
        const m = meteors[i];
        if (!m.active) continue;
        drawCelestialMeteor(fxCtx, m.x, m.y, m.vx, m.vy, m.radius, m.tone, isDark, 0.96);
      }

      // B5.8) Ufotable Anime Dimension-Slash Scars (`cross_slash` & `eclipse_finale`)
      for (let i = 0; i < SLASH_POOL; i++) {
        const sl = slashes[i];
        if (!sl.active) continue;
        drawDimensionSlash(
          fxCtx,
          sl.x0,
          sl.y0,
          sl.x1,
          sl.y1,
          sl.age / sl.life,
          scale,
          sl.tone,
          isDark
        );
      }

      // B6) Ufotable Dual-Layer 8-Spike Impact Star-Flares
      for (let i = 0; i < FLARE_POOL; i++) {
        const fl = flares[i];
        if (!fl.active) continue;
        const t = fl.age / fl.life;
        const sz = fl.size * (0.45 + Math.sin(t * Math.PI) * 0.95);
        drawAnimeImpactFlare(
          fxCtx,
          fl.x,
          fl.y,
          sz,
          fl.rot + t * 0.8,
          fl.tone,
          isDark,
          (1 - t) * 0.96
        );
      }

      // B7) Blazing Recursive Midpoint-Displacement Lichtenberg Fractal Thunderbolts!
      for (let i = 0; i < BOLT_POOL; i++) {
        const b = bolts[i];
        if (!b.active) continue;
        drawFractalBolt(fxCtx, b, globalTime, isDark);
      }

      fxCtx.restore();
      rafId = window.requestAnimationFrame(tick);
    };

    const startContinuousDuel = () => {
      if (running || !glEngine || !glEngine.ready) return;
      if (!enabledRef.current || focusModeRef.current || prefersReduced()) return;
      running = true;
      lastPerf = performance.now();
      setPhase("chaos_dance", false);
      rafId = window.requestAnimationFrame(tick);
    };

    const onSummon: SummonListener = (opts) => {
      if (!enabledRef.current || prefersReduced()) return;
      if (!glEngine || !glEngine.ready) return;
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

    if (enabled && !focusMode && !prefersReduced() && glEngine.ready) {
      startContinuousDuel();
    }

    return () => {
      summonListeners.delete(onSummon);
      stopDuelLoop();
      glEngine?.dispose();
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
