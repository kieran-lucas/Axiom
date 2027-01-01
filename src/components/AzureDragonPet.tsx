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
  drawDragonVitalityArc,
  drawFractalBolt,
  drawJawChargeOrb,
  drawRevivalSpiritCore,
  populateFractalBolt,
  type FractalBolt,
} from "@/lib/dragonVfx2d";
import azureDragonUrl from "@/assets/azure-dragon.png";
import jadeDragonUrl from "@/assets/jade-dragon.png";

// ============================================================================
// 8 HANDCRAFTED AAA CAUSAL DRAGON SKILLS (BÁT ĐẠI LONG KỸ)
// Strict 3-Beat AAA Pacing: Anticipation -> Dragon-Anchored Execution -> Clean Recovery
// ============================================================================
export type DragonSkillId =
  | "aerial_duel"
  | "beam_clash"
  | "thunder_judgment"
  | "dimension_slash"
  | "domain_seal"
  | "dragon_cyclone"
  | "meteor_volley"
  | "pearl_convergence";

export interface DragonSkillMeta {
  id: DragonSkillId;
  numeral: string;
  name: string;
  subtitle: string;
  accent: string;
}

export const DRAGON_SKILLS: DragonSkillMeta[] = [
  {
    id: "aerial_duel",
    numeral: "Chiêu I",
    name: "Song Long Võ Đấu",
    subtitle: "Không chiến uốn lượn tự nhiên, tụ lực ở hàm phóng đòn & né tàn ảnh sắc gọn",
    accent: "#38BDF8",
  },
  {
    id: "beam_clash",
    numeral: "Chiêu II",
    name: "Song Long Đối Khí",
    subtitle: "Tụ cầu năng lượng ngay trong hàm rồi phun hai luồng Long Tức đụng độ giữa không",
    accent: "#0EA5E9",
  },
  {
    id: "thunder_judgment",
    numeral: "Chiêu III",
    name: "Thiên Lôi Giáng Thế",
    subtitle: "Rồng phóng tia dẫn sét từ sừng gọi mây giông, giáng 3 đạo thiên lôi nhắm thẳng đối thủ",
    accent: "#0284C7",
  },
  {
    id: "dimension_slash",
    numeral: "Chiêu IV",
    name: "Thập Tự Đoạn Không",
    subtitle: "Lao siêu thanh xuyên qua nhau, đường bay của rồng rạch trực tiếp vết kiếm xé không gian",
    accent: "#059669",
  },
  {
    id: "domain_seal",
    numeral: "Chiêu V",
    name: "Bát Quái Long Trận",
    subtitle: "Lượn vòng vẽ Pháp Trận khóa chặt quanh vị trí đối thủ trước khi bị phá trận bùng nổ",
    accent: "#06B6D4",
  },
  {
    id: "dragon_cyclone",
    numeral: "Chiêu VI",
    name: "Cuồng Phong Vòi Rồng",
    subtitle: "Hai rồng cuộn thân tạo lốc xoáy quanh chính mình rồi hất mạnh hợp nhất giữa không trung",
    accent: "#10B981",
  },
  {
    id: "meteor_volley",
    numeral: "Chiêu VII",
    name: "Thiên Thạch Truy Kích",
    subtitle: "Mở khe nứt năng lượng ngay trên đỉnh đầu rồng, phóng sao băng đuổi theo quỹ đạo đối thủ",
    accent: "#22D3EE",
  },
  {
    id: "pearl_convergence",
    numeral: "Chiêu VIII",
    name: "Song Long Tranh Châu",
    subtitle: "Xoay vòng Âm Dương quanh Long Châu giữa hai rồng, dẫn tia năng lượng từ hàm hội tụ",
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
// ENGINE CONSTANTS & POOLED TYPES
// ============================================================================
const SEGMENTS = DRAGON_SEGMENTS;
const HEAD_RIGID_SEGS = DRAGON_HEAD_RIGID_SEGS;
const NECK_BLEND_SEGS = 5;
const WHISKER_NODES = 12;

const PARTICLE_POOL = 200;
const SHOCKWAVE_POOL = 16;
const BOLT_POOL = 22;
const PROJECTILE_POOL = 24;
const FLARE_POOL = 14;
const WIND_ARC_POOL = 12;
const WIND_RIBBON_POOL = 24;
const METEOR_POOL = 12;
const SLASH_POOL = 8;
const ROAMING_CYCLONE_POOL = 4;
const DRAGON_MAX_HP = 300;
const REVIVE_DURATION = 5.0;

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
  jawCharge: number; // 0..1 visible anticipation orb right inside dragon's jaw!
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
  // Real Combat Vitality: Healthy -> Bị Thương -> Trọng Thương -> Tử Vong -> 5s Hồi Sinh!
  hp: number;
  maxHp: number;
  hpShowTimer: number;
  hurtCooldown: number;
  woundSmokeAcc: number;
  alive: boolean;
  deadElapsed: number;
  spiritX: number;
  spiritY: number;
  reviveGlow: number;
  reviveSealAlpha: number;
  reviveSealX: number;
  reviveSealY: number;
  ghosts: GhostSnapshot[];
}

type ParticleKind = "cloud" | "spark" | "crystal" | "petal" | "shard" | "blood_spark" | "dark_smoke";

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
  owner: "azure" | "jade";
}

interface DimensionSlash {
  active: boolean;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  age: number;
  life: number;
  carving: boolean;
  shattered: boolean;
  owner: "azure" | "jade";
  tone: VfxTone;
}

interface RoamingCyclone {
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

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/** Exact physical dragon jaw / mouth world coordinates! */
function getJaw(rig: DragonRig, scale: number): { x: number; y: number } {
  return {
    x: rig.x + Math.cos(rig.angle) * 10 * scale,
    y: rig.y + Math.sin(rig.angle) * 10 * scale,
  };
}

/** Exact physical dragon crown / antlers world coordinates! */
function getAntlers(rig: DragonRig, scale: number): { x: number; y: number } {
  const n = rig.spine[4];
  const upX = Math.sin(n.angle) * rig.bellySign;
  const upY = -Math.cos(n.angle) * rig.bellySign;
  return {
    x: n.x + upX * 26 * scale,
    y: n.y + upY * 26 * scale,
  };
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
    speed: 360,
    bellySign: initBelly,
    bellyTarget: initBelly,
    hitFlash: 0,
    chargeGlow: 0,
    jawCharge: 0,
    swayPhase: tone === "azure" ? 0 : Math.PI,
    behavior: tone === "azure" ? "hunt" : "loop_dance",
    behaviorTimer: 2.6,
    dodgeCooldown: 0,
    fireCooldown: tone === "azure" ? 1.0 : 1.7,
    ghostTimer: 0,
    dodgeAngle: initAngle,
    loopDir: tone === "azure" ? 1 : -1,
    loopAnchorX: startX,
    loopAnchorY: startY,
    loopRadius: 155,
    loopTheta: 0,
    breathActive: 0,
    breathLen: 280,
    hp: DRAGON_MAX_HP,
    maxHp: DRAGON_MAX_HP,
    hpShowTimer: 0,
    hurtCooldown: 0,
    woundSmokeAcc: 0,
    alive: true,
    deadElapsed: 0,
    spiritX: startX,
    spiritY: startY,
    reviveGlow: 0,
    reviveSealAlpha: 0,
    reviveSealX: startX,
    reviveSealY: startY,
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
  "aerial_duel",
  "dimension_slash",
  "beam_clash",
  "thunder_judgment",
  "domain_seal",
  "dragon_cyclone",
  "meteor_volley",
  "pearl_convergence",
];

function phaseDuration(p: DragonSkillId): number {
  switch (p) {
    case "aerial_duel":
      return 11.0;
    case "beam_clash":
      return 9.2;
    case "thunder_judgment":
      return 9.6;
    case "dimension_slash":
      return 8.8;
    case "domain_seal":
      return 9.4;
    case "dragon_cyclone":
      return 9.6;
    case "meteor_volley":
      return 9.2;
    case "pearl_convergence":
      return 9.5;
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
    let currentPhase: DragonSkillId = "aerial_duel";
    let phaseDur = phaseDuration(currentPhase);
    let lastPerf = 0;
    let particleAcc = 0;
    let clashCooldown = 0;

    // Living atmospheric storm state (brooding storm clouds, wind gusts & crackling thunder!)
    let stormCloudLevel = 0.62;
    let ambientWindAcc = 0;
    let ambientThunderTimer = 1.6;
    let stormWindDir = -0.18;
    let skyFlash = 0;
    let skyFlashX = vw * 0.5;
    let skyFlashTone: VfxTone = "azure";
    let camShake = 0;

    // Per-skill causal choreography state (100% physically anchored to dragons!)
    let skillCaster: "azure" | "jade" = "azure";
    let beamWinner: "azure" | "jade" = "azure";
    let beamEndBoomFired = false;
    let beamPulseTimer = 0;

    // Thunder Judgment (3 deliberate leader-bolt -> telegraph -> strike beats)
    let thunderLeaderFired = false;
    let thunderStep = 0;
    let thunderTelegraphActive = false;
    let thunderTelegraphTimer = 0;
    let thunderTargetX = vw * 0.5;
    let thunderTargetY = vh * 0.4;
    let thunderDodged = false;

    // Dimension Slash (3 physical dash-carved cuts + synchronized shatter!)
    let slashStep = 0;
    let slashShatteredAll = false;
    let azDashTargetX = vw * 0.8;
    let azDashTargetY = vh * 0.5;
    let jdDashTargetX = vw * 0.2;
    let jdDashTargetY = vh * 0.5;
    let azSlashIdx = -1;
    let jdSlashIdx = -1;

    // Domain Seal (physically centered on the trapped rival dragon!)
    let sealCenterX = vw * 0.5;
    let sealCenterY = vh * 0.44;
    let sealShotStep = 0;
    let sealBroken = false;

    // Dragon Cyclone (2 tornadoes born on each dragon's body -> slung -> fused!)
    let cycAzX = vw * 0.25;
    let cycAzY = vh * 0.42;
    let cycJdX = vw * 0.75;
    let cycJdY = vh * 0.42;
    let cycReleased = false;
    let cycMerged = false;
    let cycMergeX = vw * 0.5;
    let cycMergeY = vh * 0.42;

    // Meteor Volley (rift directly above roaring caster's head!)
    let meteorCount = 0;
    let meteorTimer = 0;

    // Pearl Convergence (manifested at exact midpoint between both dragons!)
    let pearlX = vw * 0.52;
    let pearlY = vh * 0.38;
    let pearlPulseStep = 0;
    let pearlClimaxFired = false;

    const dragonLen = () => Math.max(390, Math.min(500, vw * 0.29));
    const initLen = dragonLen();
    const initSeg = initLen / (SEGMENTS - 1);

    const azure = createRig("azure", AZURE_SPINE_Y, vw * 0.16, vh * 0.28, 0.15, initSeg);
    const jade = createRig("jade", JADE_SPINE_Y, vw * 0.84, vh * 0.42, Math.PI - 0.15, initSeg);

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
    const windRibbons: WindRibbon[] = Array.from({ length: WIND_RIBBON_POOL }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      len: 170,
      curve: 24,
      halfWidth: 5.5,
      age: 0,
      life: 0.4,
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
      owner: "azure",
    }));
    const slashes: DimensionSlash[] = Array.from({ length: SLASH_POOL }, () => ({
      active: false,
      x0: 0,
      y0: 0,
      x1: 0,
      y1: 0,
      age: 0,
      life: 1.8,
      carving: false,
      shattered: false,
      owner: "azure",
      tone: "azure",
    }));
    const roamingCyclones: RoamingCyclone[] = Array.from({ length: ROAMING_CYCLONE_POOL }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      age: 0,
      life: 3.2,
      scale: 1,
      tilt: 0,
      tone: "jade",
    }));

    // ------------------------------------------------------------------------
    // POOLED VFX SPAWNERS (CALLED ONLY FROM CAUSAL DRAGON EVENTS!)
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
          p.vrot = (Math.random() - 0.5) * 4.4;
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
          fl.life = 0.28 + Math.random() * 0.12;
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
          wr.curve = (Math.random() - 0.5) * 44;
          wr.halfWidth = halfWidth;
          wr.age = 0;
          wr.life = 0.32 + Math.random() * 0.18;
          wr.tone = tone;
          return;
        }
      }
    };

    /** Localized directional wind slipstream emitted directly off a dragon or vortex! */
    const emitDragonSlipstream = (
      x: number,
      y: number,
      dirAngle: number,
      count: number,
      scale: number,
      tone: VfxTone
    ) => {
      for (let k = 0; k < count; k++) {
        const perp = dirAngle + Math.PI * 0.5;
        const side = (k % 2 === 0 ? 1 : -1) * (18 + Math.random() * 28) * scale;
        spawnWindRibbon(
          x + Math.cos(perp) * side,
          y + Math.sin(perp) * side,
          dirAngle + (Math.random() - 0.5) * 0.16,
          (620 + Math.random() * 260) * scale,
          (120 + Math.random() * 90) * scale,
          (4.0 + Math.random() * 2.8) * scale,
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

    /** Single photographic Lichtenberg Sky-Thunderbolt aimed at an exact causal target! */
    const spawnSkyThunderAt = (
      tx: number,
      ty: number,
      scale: number,
      tone: VfxTone,
      intensity = 1.0
    ) => {
      const topX = Math.max(60, Math.min(vw - 60, tx + (Math.random() - 0.5) * 110 * scale));
      spawnLightning(topX, -14, tx, ty, 3.6 * scale * intensity, tone, true);
      skyFlash = Math.max(skyFlash, Math.min(1, 0.88 * intensity));
      skyFlashX = topX;
      skyFlashTone = tone;
      camShake = Math.max(camShake, 4.8 * scale * intensity);

      spawnFlare(tx, ty, 54 * scale * intensity, tone);
      spawnShockwave(tx, ty, 190 * scale * intensity, 0.65, tone);

      for (let k = 0; k < 10; k++) {
        const a = Math.random() * Math.PI * 2;
        const spd = (130 + Math.random() * 220) * scale;
        spawnParticle(
          tx,
          ty,
          Math.cos(a) * spd,
          Math.sin(a) * spd,
          k < 3 ? 28 * scale : (3.6 + Math.random() * 3.8) * scale,
          0.45 + Math.random() * 0.35,
          k < 3 ? "cloud" : "shard",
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
          pr.spin = kind === "wind_blade" ? 14 : kind === "frost_ring" ? 9 : 0;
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

    const spawnMeteor = (
      startX: number,
      startY: number,
      dirAngle: number,
      speed: number,
      radius: number,
      targetY: number,
      owner: "azure" | "jade"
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
          m.tone = owner;
          m.owner = owner;
          return;
        }
      }
    };

    const startCarvedSlash = (rig: DragonRig): number => {
      for (let i = 0; i < SLASH_POOL; i++) {
        const sl = slashes[i];
        if (!sl.active) {
          sl.active = true;
          sl.x0 = rig.x;
          sl.y0 = rig.y;
          sl.x1 = rig.x;
          sl.y1 = rig.y;
          sl.age = 0;
          sl.life = 2.2;
          sl.carving = true;
          sl.shattered = false;
          sl.owner = rig.tone;
          sl.tone = rig.tone;
          return i;
        }
      }
      return -1;
    };

    const spawnRoamingCyclone = (
      x: number,
      y: number,
      vx: number,
      vy: number,
      scale: number,
      tone: VfxTone,
      life = 3.2
    ) => {
      for (let i = 0; i < ROAMING_CYCLONE_POOL; i++) {
        const cy = roamingCyclones[i];
        if (!cy.active) {
          cy.active = true;
          cy.x = x;
          cy.y = y;
          cy.vx = vx;
          cy.vy = vy;
          cy.age = 0;
          cy.life = life;
          cy.scale = scale;
          cy.tilt = Math.max(-0.2, Math.min(0.2, vx / 820));
          cy.tone = tone;
          return;
        }
      }
    };

    /** Real Combat Damage -> Bị Thương (<=60%) -> Trọng Thương (<=30%) -> Tử Vong (0%) -> 5s Hồi Sinh! */
    const damageDragon = (
      victim: DragonRig,
      attacker: DragonRig,
      amount: number,
      hitX: number,
      hitY: number,
      scale: number
    ) => {
      if (!victim.alive || victim.reviveGlow > 0.35 || victim.hurtCooldown > 0 || amount <= 0) return;
      const prevHp = victim.hp;
      victim.hp = Math.max(0, victim.hp - amount);
      victim.hurtCooldown = 0.45;
      victim.hitFlash = Math.min(1, 0.65 + amount * 0.012);
      victim.hpShowTimer = 3.4;

      const sparkCount = Math.min(14, 4 + Math.round(amount * 0.35));
      for (let k = 0; k < sparkCount; k++) {
        const a = Math.random() * Math.PI * 2;
        const spd = (110 + Math.random() * 220) * scale;
        spawnParticle(
          hitX,
          hitY,
          Math.cos(a) * spd,
          Math.sin(a) * spd,
          k < 3 ? (20 + Math.random() * 16) * scale : (3.2 + Math.random() * 3.8) * scale,
          k < 3 ? 0.65 + Math.random() * 0.35 : 0.45 + Math.random() * 0.35,
          k < 3 ? "dark_smoke" : "blood_spark",
          victim.tone
        );
      }

      const criticalHp = victim.maxHp * 0.3;
      if (prevHp > criticalHp && victim.hp <= criticalHp && victim.hp > 0) {
        spawnShockwave(victim.x, victim.y, 160 * scale, 0.58, victim.tone);
        spawnFlare(victim.x, victim.y, 44 * scale, "clash");
        if (currentPhase === "aerial_duel") {
          assignDuelBehavior(victim, attacker, "flee");
        }
      }

      if (victim.hp <= 0) {
        victim.alive = false;
        victim.deadElapsed = 0;
        victim.breathActive = 0;
        victim.jawCharge = 0;
        victim.chargeGlow = 0;
        victim.spiritX = Math.max(vw * 0.18, Math.min(vw * 0.82, victim.x));
        victim.spiritY = Math.max(vh * 0.24, Math.min(vh * 0.62, victim.y));

        spawnSkyThunderAt(victim.x, victim.y, scale * 1.25, attacker.tone, 1.25);
        triggerCleanClash(victim.x, victim.y, scale, 1.5);
        for (let k = 0; k < 22; k++) {
          const a = Math.random() * Math.PI * 2;
          const spd = (80 + Math.random() * 260) * scale;
          spawnParticle(
            victim.x,
            victim.y,
            Math.cos(a) * spd,
            Math.sin(a) * spd - 35,
            k < 6 ? (28 + Math.random() * 20) * scale : (4.0 + Math.random() * 4.2) * scale,
            0.85 + Math.random() * 0.75,
            k < 6 ? "dark_smoke" : k < 15 ? "blood_spark" : victim.tone === "jade" ? "petal" : "crystal",
            victim.tone
          );
        }
      }
    };

    /** Imperial Resurrection after exact 5.0 seconds: Sky-Thunder + Sacred Seal + Rebirth Tornado! */
    const resurrectDragon = (rig: DragonRig, rival: DragonRig, scale: number, segLen: number) => {
      rig.alive = true;
      rig.hp = rig.maxHp;
      rig.deadElapsed = 0;
      rig.reviveGlow = 1.0;
      rig.hitFlash = 1.0;
      rig.hpShowTimer = 2.4;
      rig.reviveSealAlpha = 1.0;
      rig.reviveSealX = rig.spiritX;
      rig.reviveSealY = rig.spiritY;

      const aim = Math.atan2(rival.y - rig.spiritY, rival.x - rig.spiritX);
      rig.x = rig.spiritX;
      rig.y = rig.spiritY;
      rig.angle = aim;
      rig.speed = 680 * scale;
      rig.bellyTarget = Math.cos(aim) >= 0 ? 1 : -1;
      rig.bellySign = rig.bellyTarget;
      for (let i = 0; i < SEGMENTS; i++) {
        rig.spine[i].x = rig.x - Math.cos(aim) * segLen * i;
        rig.spine[i].y = rig.y - Math.sin(aim) * segLen * i;
        rig.spine[i].angle = aim;
      }

      spawnSkyThunderAt(rig.spiritX, rig.spiritY, scale * 1.2, rig.tone, 1.2);
      spawnRoamingCyclone(
        rig.spiritX,
        rig.spiritY,
        Math.cos(aim) * 110 * scale,
        Math.sin(aim) * 60 * scale,
        scale * 1.22,
        rig.tone,
        2.8
      );
      emitDragonSlipstream(rig.spiritX, rig.spiritY, aim, 6, scale, rig.tone);
      assignDuelBehavior(rig, rival, "ambush");
      if (currentPhase !== "aerial_duel") {
        setPhase("aerial_duel", false);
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

    const triggerCleanClash = (cx: number, cy: number, scale: number, intensity = 1.0) => {
      spawnFlare(cx, cy, 52 * scale * intensity, "clash");
      spawnShockwave(cx, cy, 210 * scale * intensity, 0.78, "azure");
      spawnShockwave(cx, cy, 165 * scale * intensity, 0.66, "jade");
      camShake = Math.max(camShake, 4.2 * scale * intensity);
      for (let k = 0; k < 2; k++) {
        const a = Math.random() * Math.PI * 2;
        const r = (75 + Math.random() * 85) * scale * intensity;
        spawnLightning(
          cx,
          cy,
          cx + Math.cos(a) * r,
          cy + Math.sin(a) * r,
          2.0 * scale,
          k === 0 ? "azure" : "jade",
          false
        );
      }
      const cnt = Math.round(14 * intensity);
      for (let k = 0; k < cnt; k++) {
        const a = Math.random() * Math.PI * 2;
        const spd = (110 + Math.random() * 230) * scale;
        spawnParticle(
          cx,
          cy,
          Math.cos(a) * spd,
          Math.sin(a) * spd,
          k < 4 ? 26 * scale : (4.0 + Math.random() * 4.2) * scale,
          0.62 + Math.random() * 0.55,
          k < 4 ? "cloud" : k % 2 === 0 ? "crystal" : "petal",
          k % 2 === 0 ? "azure" : "jade"
        );
      }
    };

    /** Fires a deliberate, readable volley STRICTLY out of shooter's exact jaw! */
    const fireFromJaw = (
      shooter: DragonRig,
      target: DragonRig,
      scale: number,
      style: "spread" | "homing" | "arc"
    ) => {
      const jaw = getJaw(shooter, scale);
      const aim = Math.atan2(target.y - jaw.y, target.x - jaw.x);
      spawnFlare(jaw.x, jaw.y, 26 * scale, shooter.tone);

      if (style === "arc") {
        spawnLightning(jaw.x, jaw.y, target.x, target.y, 2.3 * scale, shooter.tone, false);
        damageDragon(target, shooter, 14, target.x, target.y, scale);
        spawnFlare(target.x, target.y, 34 * scale, shooter.tone);
        return;
      }

      if (style === "spread") {
        emitDragonSlipstream(jaw.x, jaw.y, aim, 2, scale, shooter.tone);
        const spd = (shooter.tone === "jade" ? 640 : 610) * scale;
        const kind: Projectile["kind"] = shooter.tone === "jade" ? "wind_blade" : "ice_lance";
        for (const offset of [-0.2, 0, 0.2]) {
          const a = aim + offset;
          spawnProjectile(
            jaw.x,
            jaw.y,
            Math.cos(a) * spd,
            Math.sin(a) * spd,
            (shooter.tone === "jade" ? 21 : 19) * scale,
            kind,
            shooter.tone,
            0.25
          );
        }
        return;
      }

      const spd = 540 * scale;
      spawnProjectile(
        jaw.x,
        jaw.y,
        Math.cos(aim) * spd,
        Math.sin(aim) * spd,
        (shooter.tone === "jade" ? 20 : 19) * scale,
        shooter.tone === "jade" ? "jade_orb" : "frost_ring",
        shooter.tone,
        2.2
      );
    };

    const assignDuelBehavior = (rig: DragonRig, rival: DragonRig, prefer?: AgentBehavior) => {
      const next: AgentBehavior =
        prefer ??
        (["hunt", "loop_dance", "flee", "ambush", "strafe_breath"][
          Math.floor(Math.random() * 5)
        ] as AgentBehavior);
      rig.behavior = next;
      rig.breathActive = 0;
      if (next === "loop_dance") {
        rig.behaviorTimer = 2.4 + Math.random() * 1.2;
        rig.loopDir = Math.random() < 0.5 ? 1 : -1;
        rig.loopRadius = Math.max(135, Math.min(210, vh * 0.2));
        const wideX = vw * (0.2 + Math.random() * 0.6);
        const wideY = vh * (0.2 + Math.random() * 0.44);
        rig.loopAnchorX = Math.max(vw * 0.18, Math.min(vw * 0.82, wideX * 0.55 + rival.x * 0.45));
        rig.loopAnchorY = Math.max(vh * 0.18, Math.min(vh * 0.64, wideY * 0.55 + rival.y * 0.45));
        rig.loopTheta = Math.atan2(rig.y - rig.loopAnchorY, rig.x - rig.loopAnchorX);
      } else if (next === "flee") {
        rig.behaviorTimer = 2.0 + Math.random() * 1.0;
      } else if (next === "ambush") {
        rig.behaviorTimer = 1.6 + Math.random() * 0.7;
        spawnWindArc(rig.x, rig.y, rig.angle, 44, rig.tone);
        emitDragonSlipstream(rig.x, rig.y, rig.angle, 2, 1, rig.tone);
        captureGhost(rig);
      } else if (next === "strafe_breath") {
        rig.behaviorTimer = 2.3 + Math.random() * 0.7;
      } else {
        rig.behaviorTimer = 2.4 + Math.random() * 1.1;
      }
    };

    const forceDodgeAwayFrom = (rig: DragonRig, dangerX: number, dangerY: number, scale: number) => {
      const away = Math.atan2(rig.y - dangerY, rig.x - dangerX);
      const perpA = away + Math.PI * 0.35;
      const perpB = away - Math.PI * 0.35;
      const ax = rig.x + Math.cos(perpA) * 180;
      const ay = rig.y + Math.sin(perpA) * 180;
      const insideA = ax > vw * 0.12 && ax < vw * 0.88 && ay > vh * 0.12 && ay < vh * 0.76;
      rig.dodgeAngle = insideA ? perpA : perpB;
      rig.behavior = "dodge";
      rig.behaviorTimer = 0.48;
      rig.dodgeCooldown = 1.1;
      rig.breathActive = 0;
      captureGhost(rig);
      spawnWindArc(rig.x, rig.y, rig.dodgeAngle, 46 * scale, rig.tone);
      emitDragonSlipstream(rig.x, rig.y, rig.dodgeAngle, 2, scale, rig.tone);
    };

    /** Clean, ZERO-SPAM phase initialization: dragons glide into Beat 1 Anticipation! */
    const setPhase = (next: DragonSkillId, withSound = false) => {
      currentPhase = next;
      phaseDur = phaseDuration(next);
      phaseTime = 0;

      // Reset all per-skill causal flags cleanly (ZERO random spawn-dump on transition!)
      skillCaster = Math.random() < 0.5 ? "azure" : "jade";
      beamWinner = Math.random() < 0.5 ? "azure" : "jade";
      beamEndBoomFired = false;
      beamPulseTimer = 0;

      thunderLeaderFired = false;
      thunderStep = 0;
      thunderTelegraphActive = false;
      thunderTelegraphTimer = 0;
      thunderDodged = false;

      slashStep = 0;
      slashShatteredAll = false;
      azSlashIdx = -1;
      jdSlashIdx = -1;

      sealShotStep = 0;
      sealBroken = false;
      const trappedInit = skillCaster === "azure" ? jade : azure;
      sealCenterX = Math.max(vw * 0.28, Math.min(vw * 0.74, trappedInit.x));
      sealCenterY = Math.max(vh * 0.28, Math.min(vh * 0.58, trappedInit.y));

      cycReleased = false;
      cycMerged = false;
      cycAzX = azure.x;
      cycAzY = azure.y;
      cycJdX = jade.x;
      cycJdY = jade.y;

      meteorCount = 0;
      meteorTimer = 0;

      pearlX = Math.max(vw * 0.3, Math.min(vw * 0.72, (azure.x + jade.x) * 0.5));
      pearlY = Math.max(vh * 0.24, Math.min(vh * 0.52, (azure.y + jade.y) * 0.5));
      pearlPulseStep = 0;
      pearlClimaxFired = false;

      azure.breathActive = 0;
      jade.breathActive = 0;
      azure.jawCharge = 0;
      jade.jawCharge = 0;

      const idx = PHASE_ORDER.indexOf(next);
      if (idx >= 0) phaseIdx = idx;

      if (next === "aerial_duel") {
        assignDuelBehavior(azure, jade, "loop_dance");
        assignDuelBehavior(jade, azure, "hunt");
      }

      if (withSound) {
        if (next === "beam_clash") playUiSound("dragon_breath");
        else if (next === "pearl_convergence" || next === "dragon_cyclone")
          playUiSound("dragon_vortex");
        else if (next === "thunder_judgment") playUiSound("dragon_lightning");
        else if (next === "meteor_volley") playUiSound("dragon_meteor");
        else if (next === "dimension_slash") playUiSound("dragon_slash");
        else if (next === "domain_seal") playUiSound("dragon_domain");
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

    /** Reactive Dodge Sensor: detects enemy projectiles & meteors aimed at this dragon! */
    const checkIncomingDodge = (rig: DragonRig, rival: DragonRig, scale: number) => {
      if (rig.dodgeCooldown > 0 || rig.behavior === "dodge") return;
      for (let i = 0; i < PROJECTILE_POOL; i++) {
        const pr = projectiles[i];
        if (!pr.active || pr.owner === rig.tone) continue;
        const dx = rig.x - pr.x;
        const dy = rig.y - pr.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 200 * scale || dist < 24) continue;
        const pSpd = Math.hypot(pr.vx, pr.vy) || 1;
        if ((dx * pr.vx + dy * pr.vy) / (dist * pSpd) > 0.72) {
          forceDodgeAwayFrom(rig, pr.x, pr.y, scale);
          if (Math.random() < 0.45 && currentPhase === "aerial_duel") {
            fireFromJaw(rig, rival, scale, "homing");
          }
          return;
        }
      }
      for (let i = 0; i < METEOR_POOL; i++) {
        const m = meteors[i];
        if (!m.active || m.owner === rig.tone) continue;
        const dx = rig.x - m.x;
        const dy = rig.y - m.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 210 * scale || dist < 24) continue;
        const mSpd = Math.hypot(m.vx, m.vy) || 1;
        if ((dx * m.vx + dy * m.vy) / (dist * mSpd) > 0.72) {
          forceDodgeAwayFrom(rig, m.x, m.y, scale);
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

      if (forcedAimAngle !== undefined && dist < 110 * scale) {
        rig.x += dx * Math.min(1, dt * 5.2);
        rig.y += dy * Math.min(1, dt * 5.2);
        rig.angle = wrapAngle(
          rig.angle + wrapAngle(forcedAimAngle - rig.angle) * Math.min(1, dt * 7.8)
        );
        rig.speed += (135 - rig.speed) * Math.min(1, dt * 5);
      } else {
        const wantAng = Math.atan2(dy, dx);
        const diff = wrapAngle(wantAng - rig.angle);
        const maxTurn = turnRate * dt;
        rig.angle = wrapAngle(rig.angle + Math.max(-maxTurn, Math.min(maxTurn, diff)));
        const spd = desiredSpeed * (dist < 105 ? 0.72 + (dist / 105) * 0.28 : 1);
        rig.speed += (spd - rig.speed) * Math.min(1, dt * 6.8);
        rig.x += Math.cos(rig.angle) * rig.speed * dt;
        rig.y += Math.sin(rig.angle) * rig.speed * dt;

        if (rig.x < 40) rig.x = 40;
        if (rig.x > vw - 40) rig.x = vw - 40;
        if (rig.y < 48) rig.y = 48;
        if (rig.y > vh - 70) rig.y = vh - 70;
      }

      // Refresh-rate-independent 3D banking roll (zero 120Hz/144Hz trap!)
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
          ? 1.45
          : rig.behavior === "ambush"
            ? 1.3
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
          const hoverBoost = forcedAimAngle !== undefined ? 1.65 : 1.0;
          const sway =
            Math.sin(globalTime * 7.2 + rig.swayPhase - i * 0.28) *
            (0.3 + bodyFrac * bodyFrac * 1.4) *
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
            Math.sin(globalTime * 7.2 + rig.swayPhase - k * 0.45 + phaseOff) *
            (1.1 + frac * 3.5) *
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

    /** Clean, readable martial-arts AI for Chiêu I (`aerial_duel`) — ZERO spam! */
    const runDuelAgent = (
      rig: DragonRig,
      rival: DragonRig,
      dt: number,
      segLen: number,
      scale: number
    ) => {
      checkIncomingDodge(rig, rival, scale);
      rig.behaviorTimer -= dt;

      if (rig.behavior === "dodge") {
        rig.chargeGlow = 0.48;
        rig.jawCharge = 0;
        const tx = rig.x + Math.cos(rig.dodgeAngle) * 260;
        const ty = rig.y + Math.sin(rig.dodgeAngle) * 260;
        steerDragon(rig, tx, ty, 760 * scale, 9.5, dt, segLen, scale);
        if (rig.behaviorTimer <= 0) {
          assignDuelBehavior(rig, rival, Math.random() < 0.6 ? "ambush" : "loop_dance");
        }
        return;
      }

      if (rig.behavior === "flee") {
        rig.chargeGlow = 0.15;
        rig.jawCharge = 0;
        rig.breathActive = 0;
        const awayAng = Math.atan2(rig.y - rival.y, rig.x - rival.x);
        const zig = Math.sin(globalTime * 4.8 + rig.swayPhase) * 0.72;
        let fleeX = rig.x + Math.cos(awayAng + zig) * 320;
        let fleeY = rig.y + Math.sin(awayAng + zig) * 240;
        if (rig.x < vw * 0.16 || rig.x > vw * 0.84 || rig.y < vh * 0.16 || rig.y > vh * 0.74) {
          fleeX = rig.x < vw * 0.5 ? vw * 0.82 : vw * 0.18;
          fleeY = vh * 0.38 + Math.sin(globalTime * 3.8 + rig.swayPhase) * (vh * 0.22);
        }
        steerDragon(rig, fleeX, fleeY, 560 * scale, 5.8, dt, segLen, scale);
        if (rig.behaviorTimer <= 0) {
          assignDuelBehavior(rig, rival, "ambush");
          fireFromJaw(rig, rival, scale, "spread");
        }
        return;
      }

      if (rig.behavior === "ambush") {
        rig.chargeGlow = 0.65;
        rig.jawCharge = rig.fireCooldown < 0.3 ? (0.3 - rig.fireCooldown) / 0.3 : 0;
        const leadX = rival.x + Math.cos(rival.angle) * 70;
        const leadY = rival.y + Math.sin(rival.angle) * 70;
        const speedMul = rig.hp / rig.maxHp <= 0.3 ? 0.84 : 1.0;
        steerDragon(rig, leadX, leadY, 700 * scale * speedMul, 6.6, dt, segLen, scale);
        if (rig.fireCooldown <= 0) {
          rig.fireCooldown = 1.65;
          rig.jawCharge = 0;
          if (Math.random() < 0.32) {
            const aim = Math.atan2(rival.y - rig.y, rival.x - rig.x);
            const jaw = getJaw(rig, scale);
            spawnRoamingCyclone(
              jaw.x,
              jaw.y,
              Math.cos(aim) * 210 * scale,
              Math.sin(aim) * 140 * scale,
              scale * 1.05,
              rig.tone,
              3.0
            );
            emitDragonSlipstream(jaw.x, jaw.y, aim, 3, scale, rig.tone);
          } else {
            fireFromJaw(rig, rival, scale, "spread");
          }
        }
        if (rig.behaviorTimer <= 0) {
          assignDuelBehavior(rig, rival, Math.random() < 0.55 ? "loop_dance" : "strafe_breath");
        }
        return;
      }

      if (rig.behavior === "loop_dance") {
        rig.chargeGlow = 0.32;
        rig.jawCharge = rig.fireCooldown < 0.3 ? (0.3 - rig.fireCooldown) / 0.3 : 0;
        rig.loopTheta += rig.loopDir * 3.3 * dt;
        rig.loopAnchorX += (rival.x - rig.loopAnchorX) * dt * 0.4;
        rig.loopAnchorY += (rival.y - rig.loopAnchorY) * dt * 0.4;
        const twist = 1 + Math.sin(rig.loopTheta * 2) * 0.22;
        const tx = rig.loopAnchorX + Math.cos(rig.loopTheta) * (rig.loopRadius * 1.32 * twist);
        const ty = rig.loopAnchorY + Math.sin(rig.loopTheta) * (rig.loopRadius * 0.85);
        steerDragon(rig, tx, ty, 560 * scale, 7.0, dt, segLen, scale);
        if (rig.fireCooldown <= 0) {
          rig.fireCooldown = 1.95;
          rig.jawCharge = 0;
          fireFromJaw(rig, rival, scale, "homing");
        }
        if (rig.behaviorTimer <= 0) assignDuelBehavior(rig, rival);
        return;
      }

      if (rig.behavior === "strafe_breath") {
        const aimToRival = Math.atan2(rival.y - rig.y, rival.x - rig.x);
        const sweepAng = aimToRival + Math.sin(globalTime * 2.8 + rig.swayPhase) * 0.3;
        const tx = rival.x - Math.cos(sweepAng) * 225 * scale;
        const ty = rival.y - Math.sin(sweepAng) * 155 * scale;
        steerDragon(rig, tx, ty, 450 * scale, 6.0, dt, segLen, scale);

        const diffAim = Math.abs(wrapAngle(aimToRival - rig.angle));
        // Clean Anticipation -> Sweeping Jaw Breath!
        if (rig.behaviorTimer > 1.75) {
          rig.jawCharge = Math.min(1, (2.4 - rig.behaviorTimer) * 2.2);
          rig.breathActive = 0;
        } else {
          rig.jawCharge = 0;
          const firing = diffAim < 1.0 && rig.behaviorTimer > 0.35;
          rig.breathActive += ((firing ? 1 : 0) - rig.breathActive) * Math.min(1, dt * 8);
          rig.breathLen = (310 + Math.sin(globalTime * 12) * 25) * scale;
          if (rig.breathActive > 0.45) {
            const distR = Math.hypot(rival.x - rig.x, rival.y - rig.y);
            if (distR < rig.breathLen + 55 && diffAim < 0.45) {
              if (rival.hitFlash < 0.2) {
                damageDragon(rival, rig, 16, rival.x, rival.y, scale);
                spawnFlare(rival.x, rival.y, 38 * scale, rig.tone);
              }
              if (rival.alive && rival.behavior !== "flee" && rival.behavior !== "dodge") {
                assignDuelBehavior(rival, rig, "flee");
              }
            }
          }
        }
        rig.chargeGlow = 0.3 + Math.max(rig.jawCharge, rig.breathActive) * 0.65;
        if (rig.behaviorTimer <= 0) {
          rig.breathActive = 0;
          rig.jawCharge = 0;
          assignDuelBehavior(rig, rival, "loop_dance");
        }
        return;
      }

      // Default `hunt`
      rig.chargeGlow = 0.3;
      rig.jawCharge = rig.fireCooldown < 0.3 ? (0.3 - rig.fireCooldown) / 0.3 : 0;
      const flank = Math.sin(globalTime * 3.0 + rig.swayPhase) * 140 * scale;
      const perpAng = Math.atan2(rival.y - rig.y, rival.x - rig.x) + Math.PI * 0.5;
      steerDragon(
        rig,
        rival.x + Math.cos(perpAng) * flank,
        rival.y + Math.sin(perpAng) * flank,
        540 * scale,
        5.5,
        dt,
        segLen,
        scale
      );
      if (rig.fireCooldown <= 0) {
        rig.fireCooldown = 1.9;
        rig.jawCharge = 0;
        fireFromJaw(rig, rival, scale, Math.random() < 0.6 ? "spread" : "homing");
      }
      if (rig.behaviorTimer <= 0) assignDuelBehavior(rig, rival);
    };

    // ========================================================================
    // MAIN 120FPS RENDER & CAUSAL SIMULATION LOOP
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

      // Reset per-frame GPU overlay descriptors & keep vibrant storm atmosphere alive!
      let stormCloudTarget = 0.58;
      let stormGaleRate = 6.5;
      let beamFirePower = 0;
      let beamReach = 0;
      let beamClashX = vw * 0.5;
      let beamClashY = vh * 0.32;
      let domainAlpha = 0;
      let domainRadius = Math.min(vw * 0.28, vh * 0.32);
      let cycAzAlpha = 0;
      let cycAzScale = 1;
      let cycJdAlpha = 0;
      let cycJdScale = 1;
      let cycMegaAlpha = 0;
      let riftAlpha = 0;
      let riftX = 0;
      let riftY = 0;
      let riftTone: VfxTone = "azure";
      let pearlVisible = 0;

      // Update vitality timers, wound smoke/sparks, death dissolution & exact 5.0s revival countdown!
      const updateVitality = (rig: DragonRig, rival: DragonRig) => {
        rig.hpShowTimer = Math.max(0, rig.hpShowTimer - dt);
        rig.hurtCooldown = Math.max(0, rig.hurtCooldown - dt);
        rig.reviveGlow = Math.max(0, rig.reviveGlow - dt * 1.15);
        rig.reviveSealAlpha = Math.max(0, rig.reviveSealAlpha - dt * 1.1);

        if (!rig.alive) {
          rig.deadElapsed += dt;
          if (rig.deadElapsed < 1.5) {
            rig.x += Math.cos(rig.angle) * 45 * dt;
            rig.y += 42 * dt;
            rig.spine[0].x = rig.x;
            rig.spine[0].y = rig.y;
            for (let i = 1; i < SEGMENTS; i++) {
              const prev = rig.spine[i - 1];
              const cur = rig.spine[i];
              const ang = Math.atan2(prev.y - cur.y, prev.x - cur.x);
              cur.x = prev.x - Math.cos(ang) * segLen;
              cur.y = prev.y - Math.sin(ang) * segLen + 8 * dt;
              cur.angle = ang;
            }
            if (Math.random() < dt * 24) {
              const idx = Math.floor(Math.random() * SEGMENTS);
              const sn = rig.spine[idx];
              spawnParticle(
                sn.x,
                sn.y,
                (Math.random() - 0.5) * 30,
                -45 - Math.random() * 55,
                (3.2 + Math.random() * 3.5) * scale,
                0.75 + Math.random() * 0.45,
                Math.random() < 0.5 ? "blood_spark" : "spark",
                rig.tone
              );
            }
          } else {
            if (Math.random() < dt * 12) {
              const ang = Math.random() * Math.PI * 2;
              const rad = (52 + Math.random() * 48) * scale;
              spawnParticle(
                rig.spiritX + Math.cos(ang) * rad,
                rig.spiritY + Math.sin(ang) * rad,
                -Math.cos(ang) * 75 * scale,
                -Math.sin(ang) * 75 * scale,
                (2.4 + Math.random() * 2.4) * scale,
                0.55,
                "spark",
                rig.tone
              );
            }
          }
          if (rig.deadElapsed >= REVIVE_DURATION) {
            resurrectDragon(rig, rival, scale, segLen);
          }
          return;
        }

        const hpFrac = rig.hp / rig.maxHp;
        if (hpFrac <= 0.6) {
          const isCritical = hpFrac <= 0.3;
          rig.woundSmokeAcc += dt * (isCritical ? 24 : 9);
          while (rig.woundSmokeAcc >= 1) {
            rig.woundSmokeAcc -= 1;
            const idx = 8 + Math.floor(Math.random() * 24);
            const n = rig.spine[idx];
            const isSpark = Math.random() < (isCritical ? 0.58 : 0.45);
            spawnParticle(
              n.x + (Math.random() - 0.5) * 18 * scale,
              n.y + (Math.random() - 0.5) * 18 * scale,
              -Math.cos(n.angle) * 28 + (Math.random() - 0.5) * 45,
              -Math.sin(n.angle) * 28 + (isSpark ? 35 : -24),
              isSpark
                ? (2.6 + Math.random() * 3.0) * scale
                : (16 + Math.random() * 18) * scale,
              isSpark ? 0.48 + Math.random() * 0.34 : 0.72 + Math.random() * 0.42,
              isSpark ? "blood_spark" : "dark_smoke",
              rig.tone
            );
          }
        }
      };
      updateVitality(azure, jade);
      updateVitality(jade, azure);

      const bothAlive = azure.alive && jade.alive;

      // =====================================================================
      // 1) EXECUTE ACTIVE CAUSAL AAA SKILL (OR VICTORY STORM PATROL IF 1 FALLEN)
      // =====================================================================
      if (!bothAlive) {
        stormCloudTarget = 0.88;
        stormGaleRate = 12;
        const victor = azure.alive ? azure : jade;
        const fallen = azure.alive ? jade : azure;
        if (victor.alive) {
          victor.breathActive = 0;
          victor.jawCharge = 0;
          victor.chargeGlow = 0.42;
          const orb = globalTime * 1.45;
          const tx = vw * 0.52 + Math.cos(orb) * (vw * 0.32);
          const ty = vh * 0.24 + Math.sin(orb * 1.6) * (vh * 0.08);
          steerDragon(victor, tx, ty, 490 * scale, 5.2, dt, segLen, scale);
        }
        if (fallen.deadElapsed > 4.2 && Math.random() < dt * 3.5) {
          skyFlash = 0.45;
          skyFlashX = fallen.spiritX;
          skyFlashTone = fallen.tone;
        }
      } else if (currentPhase === "aerial_duel") {
        stormCloudTarget = 0.62;
        stormGaleRate = 8.5;
        runDuelAgent(azure, jade, dt, segLen, scale);
        runDuelAgent(jade, azure, dt, segLen, scale);
      } else if (currentPhase === "beam_clash") {
        // Chiêu II: Song Long Đối Khí — Beat 1: Jaw Charge -> Beat 2: Beams Grow Out of Jaws -> Beat 3: Clean Recovery
        azure.breathActive = 0;
        jade.breathActive = 0;
        const leftX = Math.max(vw * 0.23, 250);
        const rightX = Math.min(vw * 0.82, vw - 150);
        const hoverY = vh * 0.3 + Math.sin(globalTime * 2.2) * 18;
        const hoverY2 = vh * 0.3 + Math.sin(globalTime * 2.2 + 1.4) * 18;
        const aimAz = Math.atan2(jade.y - azure.y, jade.x - azure.x);
        const aimJd = Math.atan2(azure.y - jade.y, azure.x - jade.x);

        if (u < 0.78) {
          steerDragon(azure, leftX, hoverY, 640 * scale, 6.2, dt, segLen, scale, aimAz);
          steerDragon(jade, rightX, hoverY2, 640 * scale, 6.2, dt, segLen, scale, aimJd);
          const ready =
            Math.hypot(azure.x - leftX, azure.y - hoverY) < 165 &&
            Math.hypot(jade.x - rightX, jade.y - hoverY2) < 165;

          if (ready && u >= 0.08 && u < 0.28) {
            // Beat 1: Anticipation — Glowing suction orbs build STRICTLY inside both jaws!
            const ch = (u - 0.08) / 0.2;
            azure.jawCharge = ch;
            jade.jawCharge = ch;
            azure.chargeGlow = ch * 0.85;
            jade.chargeGlow = ch * 0.85;
            stormCloudTarget = 0.68 + ch * 0.2;
            stormGaleRate = 10;
          } else if (ready && u >= 0.28) {
            // Beat 2: Causal Release — Beams visibly shoot OUTWARD from jaws until meeting!
            azure.jawCharge = 0.75;
            jade.jawCharge = 0.75;
            beamReach = Math.min(1, (u - 0.28) / 0.07);
            beamFirePower = Math.sin(((u - 0.28) / 0.5) * Math.PI);
            azure.chargeGlow = 0.9;
            jade.chargeGlow = 0.9;
            stormCloudTarget = 0.88;
            stormGaleRate = 14;

            const aJaw = getJaw(azure, scale);
            const jJaw = getJaw(jade, scale);
            const pushDir = beamWinner === "azure" ? 1 : -1;
            const pushProg = u > 0.52 ? ((u - 0.52) / 0.26) * 0.32 * pushDir : 0;
            const ratio = Math.max(
              0.16,
              Math.min(0.84, 0.5 + Math.sin(globalTime * 4.2) * 0.06 + pushProg)
            );
            beamClashX = aJaw.x + (jJaw.x - aJaw.x) * ratio;
            beamClashY = aJaw.y + (jJaw.y - aJaw.y) * ratio;

            if (beamReach >= 0.95) {
              beamPulseTimer += dt;
              if (beamPulseTimer > 0.45) {
                beamPulseTimer = 0;
                const ang = Math.random() * Math.PI * 2;
                const r = (75 + Math.random() * 80) * scale;
                spawnLightning(
                  beamClashX,
                  beamClashY,
                  beamClashX + Math.cos(ang) * r,
                  beamClashY + Math.sin(ang) * r,
                  2.1 * scale,
                  Math.random() < 0.5 ? "azure" : "jade",
                  false
                );
                spawnShockwave(
                  beamClashX,
                  beamClashY,
                  165 * scale,
                  0.62,
                  Math.random() < 0.5 ? "azure" : "jade"
                );
              }
            }
          }
        } else {
          // Beat 3: Overpowering Climax Explosion -> Real Damage to Loser!
          azure.jawCharge = 0;
          jade.jawCharge = 0;
          stormCloudTarget = 0.64;
          if (!beamEndBoomFired) {
            beamEndBoomFired = true;
            const aJaw = getJaw(azure, scale);
            const jJaw = getJaw(jade, scale);
            const loser = beamWinner === "azure" ? jade : azure;
            const winner = beamWinner === "azure" ? azure : jade;
            const ex = beamWinner === "azure" ? jJaw.x : aJaw.x;
            const ey = beamWinner === "azure" ? jJaw.y : aJaw.y;
            spawnSkyThunderAt(ex, ey, scale * 1.1, winner.tone, 1.05);
            triggerCleanClash(ex, ey, scale, 1.4);
            damageDragon(loser, winner, 28, ex, ey, scale);
            if (loser.alive) {
              assignDuelBehavior(loser, winner, "flee");
              assignDuelBehavior(winner, loser, "loop_dance");
            }
          }
          if (azure.alive && jade.alive) {
            runDuelAgent(azure, jade, dt, segLen, scale);
            runDuelAgent(jade, azure, dt, segLen, scale);
          }
        }
      } else if (currentPhase === "thunder_judgment") {
        // Chiêu III: Thiên Lôi Giáng Thế — Leader Bolt UP from Caster's Antlers -> 3 Telegraphed Targeted Strikes!
        const caster = skillCaster === "azure" ? azure : jade;
        const target = skillCaster === "azure" ? jade : azure;
        caster.breathActive = 0;
        target.breathActive = 0;

        if (u < 0.22) {
          // Beat 1: Caster rises high beneath storm cloud ceiling & shoots leader bolt UP from antlers!
          stormCloudTarget = u * 3.8;
          caster.jawCharge = Math.min(1, u / 0.16);
          caster.chargeGlow = 0.85;
          const highX = vw * (skillCaster === "azure" ? 0.34 : 0.68);
          const highY = vh * 0.2;
          steerDragon(caster, highX, highY, 620 * scale, 6.4, dt, segLen, scale, -Math.PI * 0.5);
          // Target glides gracefully across lower arena unaware until leader bolt cracks!
          steerDragon(
            target,
            vw * 0.52 + Math.sin(globalTime * 1.4) * (vw * 0.28),
            vh * 0.56 + Math.cos(globalTime * 1.8) * (vh * 0.08),
            440 * scale,
            5.0,
            dt,
            segLen,
            scale
          );
          if (!thunderLeaderFired && u >= 0.15) {
            thunderLeaderFired = true;
            const ant = getAntlers(caster, scale);
            spawnLightning(ant.x, ant.y, ant.x, -14, 3.0 * scale, caster.tone, true);
            spawnFlare(ant.x, ant.y, 44 * scale, caster.tone);
            skyFlash = 0.72;
            skyFlashX = ant.x;
            skyFlashTone = caster.tone;
          }
        } else if (u < 0.82) {
          // Beat 2: 3 deliberate, spaced (at u = 0.26, 0.45, 0.64) targeted strikes at RIVAL's live position!
          stormCloudTarget = 0.92;
          caster.jawCharge = 0.45;
          caster.chargeGlow = 0.75;
          // Caster majestically circles high above watching its strikes land
          const cx = vw * 0.52 + Math.cos(globalTime * 1.5) * (vw * 0.28);
          const cy = vh * 0.19 + Math.sin(globalTime * 2.2) * (vh * 0.05);
          steerDragon(caster, cx, cy, 500 * scale, 5.4, dt, segLen, scale);

          const triggers = [0.24, 0.44, 0.64];
          if (thunderStep < triggers.length && u >= triggers[thunderStep] && !thunderTelegraphActive) {
            thunderStep++;
            thunderTelegraphActive = true;
            thunderTelegraphTimer = 0.44;
            thunderTargetX = target.x + Math.cos(target.angle) * 55;
            thunderTargetY = target.y + Math.sin(target.angle) * 40;
            thunderDodged = false;
            // Subtle sky glow right over strike column so viewer anticipates the strike!
            skyFlash = 0.45;
            skyFlashX = thunderTargetX;
            skyFlashTone = caster.tone;
            spawnFlare(thunderTargetX, thunderTargetY, 26 * scale, caster.tone);
          }

          if (thunderTelegraphActive) {
            thunderTelegraphTimer -= dt;
            // Target senses the static lock 0.18s before impact & triggers dramatic barrel-dodge!
            if (!thunderDodged && thunderTelegraphTimer <= 0.18) {
              thunderDodged = true;
              forceDodgeAwayFrom(target, thunderTargetX, thunderTargetY, scale);
            }
            if (thunderTelegraphTimer <= 0) {
              thunderTelegraphActive = false;
              spawnSkyThunderAt(thunderTargetX, thunderTargetY, scale * 1.08, caster.tone, 1.05);
              const d = Math.hypot(target.x - thunderTargetX, target.y - thunderTargetY);
              if (d < 130 * scale) {
                damageDragon(target, caster, 22, target.x, target.y, scale);
              } else if (d < 230 * scale) {
                damageDragon(target, caster, 10, target.x, target.y, scale);
              }
            }
          }

          if (target.behavior === "dodge") {
            runDuelAgent(target, caster, dt, segLen, scale);
          } else {
            steerDragon(
              target,
              vw * 0.52 - Math.sin(globalTime * 1.9) * (vw * 0.34),
              vh * 0.54 + Math.cos(globalTime * 2.4) * (vh * 0.14),
              540 * scale,
              6.0,
              dt,
              segLen,
              scale
            );
          }
        } else {
          // Beat 3: Clean recovery
          stormCloudTarget = 0.62;
          caster.jawCharge = 0;
          caster.chargeGlow = 0.2;
          runDuelAgent(azure, jade, dt, segLen, scale);
          runDuelAgent(jade, azure, dt, segLen, scale);
        }
      } else if (currentPhase === "dimension_slash") {
        // Chiêu IV: Thập Tự Đoạn Không — Dragon Flight Path PHYSICALLY Carves the Dimension Slash Scar!
        stormCloudTarget = 0.66;
        stormGaleRate = 12;
        azure.breathActive = 0;
        jade.breathActive = 0;

        if (u < 0.18) {
          // Beat 1: Silent coil tension at opposite flanks (zero clutter!)
          const ch = u / 0.18;
          azure.jawCharge = ch;
          jade.jawCharge = ch;
          azure.chargeGlow = ch * 0.85;
          jade.chargeGlow = ch * 0.85;
          const aimA = Math.atan2(jade.y - azure.y, jade.x - azure.x);
          const aimJ = Math.atan2(azure.y - jade.y, azure.x - jade.x);
          steerDragon(azure, vw * 0.16, vh * 0.24, 620 * scale, 6.6, dt, segLen, scale, aimA);
          steerDragon(jade, vw * 0.84, vh * 0.64, 620 * scale, 6.6, dt, segLen, scale, aimJ);
        } else if (u < 0.76) {
          // Beat 2: 3 physical supersonic crossing dashes (at u = 0.18, 0.38, 0.56)
          azure.jawCharge = 0;
          jade.jawCharge = 0;
          azure.chargeGlow = 0.85;
          jade.chargeGlow = 0.85;

          const dashBeats = [0.18, 0.38, 0.56];
          if (slashStep < dashBeats.length && u >= dashBeats[slashStep]) {
            slashStep++;
            // Finish previous carving scars so they stay frozen in space where dragons flew!
            if (azSlashIdx >= 0) slashes[azSlashIdx].carving = false;
            if (jdSlashIdx >= 0) slashes[jdSlashIdx].carving = false;

            // Aim each dragon straight THROUGH the rival's live position across to opposite side!
            const aimA = Math.atan2(jade.y - azure.y, jade.x - azure.x);
            const aimJ = Math.atan2(azure.y - jade.y, azure.x - jade.x);
            const dashDist = Math.min(vw * 0.72, 920);
            azDashTargetX = Math.max(vw * 0.12, Math.min(vw * 0.88, azure.x + Math.cos(aimA) * dashDist));
            azDashTargetY = Math.max(vh * 0.14, Math.min(vh * 0.74, azure.y + Math.sin(aimA) * dashDist));
            jdDashTargetX = Math.max(vw * 0.12, Math.min(vw * 0.88, jade.x + Math.cos(aimJ) * dashDist));
            jdDashTargetY = Math.max(vh * 0.14, Math.min(vh * 0.74, jade.y + Math.sin(aimJ) * dashDist));

            azSlashIdx = startCarvedSlash(azure);
            jdSlashIdx = startCarvedSlash(jade);
            emitDragonSlipstream(azure.x, azure.y, aimA, 3, scale, "azure");
            emitDragonSlipstream(jade.x, jade.y, aimJ, 3, scale, "jade");
            captureGhost(azure);
            captureGhost(jade);
          }

          // While dashing, update the slash scar's endpoint LIVE to the dragon's EXACT current position!
          azure.ghostTimer -= dt;
          jade.ghostTimer -= dt;
          if (azure.ghostTimer <= 0) {
            azure.ghostTimer = 0.07;
            captureGhost(azure);
          }
          if (jade.ghostTimer <= 0) {
            jade.ghostTimer = 0.07;
            captureGhost(jade);
          }
          steerDragon(azure, azDashTargetX, azDashTargetY, 960 * scale, 9.8, dt, segLen, scale);
          steerDragon(jade, jdDashTargetX, jdDashTargetY, 960 * scale, 9.8, dt, segLen, scale);

          if (azSlashIdx >= 0 && slashes[azSlashIdx].active && slashes[azSlashIdx].carving) {
            slashes[azSlashIdx].x1 = azure.x;
            slashes[azSlashIdx].y1 = azure.y;
            if (Math.hypot(azure.x - azDashTargetX, azure.y - azDashTargetY) < 75) {
              slashes[azSlashIdx].carving = false;
            }
          }
          if (jdSlashIdx >= 0 && slashes[jdSlashIdx].active && slashes[jdSlashIdx].carving) {
            slashes[jdSlashIdx].x1 = jade.x;
            slashes[jdSlashIdx].y1 = jade.y;
            if (Math.hypot(jade.x - jdDashTargetX, jade.y - jdDashTargetY) < 75) {
              slashes[jdSlashIdx].carving = false;
            }
          }
        } else {
          // Beat 3: Synchronized Dimension-Tear Shatter + Graceful Outward Glide!
          if (!slashShatteredAll) {
            slashShatteredAll = true;
            for (let i = 0; i < SLASH_POOL; i++) {
              const sl = slashes[i];
              if (!sl.active) continue;
              sl.carving = false;
              if (!sl.shattered) {
                sl.shattered = true;
                sl.age = sl.life * 0.72;
                const mx = (sl.x0 + sl.x1) * 0.5;
                const my = (sl.y0 + sl.y1) * 0.5;
                spawnFlare(mx, my, 46 * scale, sl.tone);
                spawnShockwave(mx, my, 175 * scale, 0.58, sl.tone);
                spawnLightning(sl.x0, sl.y0, sl.x1, sl.y1, 2.2 * scale, sl.tone, false);
                camShake = Math.max(camShake, 4.0 * scale);
                const victim = sl.owner === "azure" ? jade : azure;
                const attacker = sl.owner === "azure" ? azure : jade;
                damageDragon(victim, attacker, 9, victim.x, victim.y, scale);
              }
            }
          }
          azure.chargeGlow = 0.2;
          jade.chargeGlow = 0.2;
          runDuelAgent(azure, jade, dt, segLen, scale);
          runDuelAgent(jade, azure, dt, segLen, scale);
        }
      } else if (currentPhase === "domain_seal") {
        // Chiêu V: Bát Quái Long Trận — Caster Physically Orbits & Locks the Seal ON the Rival's Position!
        const caster = skillCaster === "azure" ? azure : jade;
        const trapped = skillCaster === "azure" ? jade : azure;
        caster.breathActive = 0;
        trapped.breathActive = 0;
        stormCloudTarget = 0.65;
        stormGaleRate = 9;

        if (u < 0.76) {
          // Track trapped dragon smoothly while keeping seal cleanly centered on the trapped rival!
          if (u < 0.22) {
            sealCenterX += (Math.max(vw * 0.28, Math.min(vw * 0.74, trapped.x)) - sealCenterX) * Math.min(1, dt * 4);
            sealCenterY += (Math.max(vh * 0.28, Math.min(vh * 0.58, trapped.y)) - sealCenterY) * Math.min(1, dt * 4);
          }
          domainAlpha = u < 0.2 ? u / 0.2 : 1.0;
          domainRadius = Math.min(vw * 0.25, vh * 0.3) * (u < 0.2 ? 0.35 + 0.65 * (u / 0.2) : 1.0);

          // Caster physically orbits the seal perimeter tracing its glowing outer ring!
          const orbA = globalTime * 2.5;
          caster.chargeGlow = 0.72;
          steerDragon(
            caster,
            sealCenterX + Math.cos(orbA) * (domainRadius * 1.04),
            sealCenterY + Math.sin(orbA) * (domainRadius * 0.88),
            620 * scale,
            6.8,
            dt,
            segLen,
            scale
          );

          // Trapped rival weaves tightly INSIDE the seal & starts charging breakout power after u=0.55!
          const trapA = -globalTime * 3.1;
          const trapR = domainRadius * 0.36;
          trapped.jawCharge = u > 0.55 ? (u - 0.55) / 0.21 : 0;
          trapped.chargeGlow = u > 0.55 ? 0.9 : 0.3;
          steerDragon(
            trapped,
            sealCenterX + Math.cos(trapA) * trapR,
            sealCenterY + Math.sin(trapA) * trapR * 0.78,
            460 * scale,
            6.4,
            dt,
            segLen,
            scale
          );

          // 3 deliberate inward strikes strictly FROM caster's jaw across the seal into trapped rival!
          const shotBeats = [0.28, 0.45, 0.62];
          if (sealShotStep < shotBeats.length && u >= shotBeats[sealShotStep]) {
            sealShotStep++;
            fireFromJaw(caster, trapped, scale, sealShotStep === 2 ? "arc" : "spread");
          }
        } else {
          // Beat 3: Trapped Dragon Shatters the Magic Seal Outward from its Exact Body!
          domainAlpha = Math.max(0, 1 - (u - 0.76) / 0.08);
          trapped.jawCharge = 0;
          if (!sealBroken) {
            sealBroken = true;
            spawnSkyThunderAt(trapped.x, trapped.y, scale * 1.05, trapped.tone, 1.0);
            triggerCleanClash(trapped.x, trapped.y, scale, 1.45);
            damageDragon(caster, trapped, 20, caster.x, caster.y, scale);
            emitDragonSlipstream(trapped.x, trapped.y, trapped.angle, 4, scale, trapped.tone);
            if (caster.alive) {
              assignDuelBehavior(trapped, caster, "ambush");
              assignDuelBehavior(caster, trapped, "flee");
            }
          }
          runDuelAgent(azure, jade, dt, segLen, scale);
          runDuelAgent(jade, azure, dt, segLen, scale);
        }
      } else if (currentPhase === "dragon_cyclone") {
        // Chiêu VI: Cuồng Phong Vòi Rồng — Each Tornado Grows Directly on Each Dragon's Spinning Body -> Slung -> Fused!
        azure.breathActive = 0;
        jade.breathActive = 0;

        if (u < 0.38) {
          // Beat 1: Both dragons whip into tight vertical coils -> tornadoes physically grow AROUND their bodies!
          const grow = Math.min(1, u / 0.34);
          stormCloudTarget = 0.65 + grow * 0.25;
          stormGaleRate = 13;
          const leftAnchorX = vw * 0.26;
          const rightAnchorX = vw * 0.76;
          const anchorY = vh * 0.44;
          const coilA = globalTime * 4.8;
          steerDragon(
            azure,
            leftAnchorX + Math.cos(coilA) * (95 * scale),
            anchorY + Math.sin(coilA) * (72 * scale),
            640 * scale,
            8.2,
            dt,
            segLen,
            scale
          );
          steerDragon(
            jade,
            rightAnchorX + Math.cos(-coilA + Math.PI) * (95 * scale),
            anchorY + Math.sin(-coilA + Math.PI) * (72 * scale),
            640 * scale,
            8.2,
            dt,
            segLen,
            scale
          );
          // Bind each tornado strictly to the spinning dragon's real position!
          cycAzX += (azure.x - cycAzX) * Math.min(1, dt * 8);
          cycAzY += (azure.y - cycAzY) * Math.min(1, dt * 8);
          cycJdX += (jade.x - cycJdX) * Math.min(1, dt * 8);
          cycJdY += (jade.y - cycJdY) * Math.min(1, dt * 8);
          cycAzAlpha = grow * 0.94;
          cycJdAlpha = grow * 0.94;
          cycAzScale = 0.35 + grow * 0.95;
          cycJdScale = 0.35 + grow * 0.95;
          azure.chargeGlow = grow * 0.75;
          jade.chargeGlow = grow * 0.75;
        } else if (u < 0.7) {
          // Beat 2: Both dragons fling forward -> tornadoes physically travel toward each other and collide!
          stormCloudTarget = 0.72;
          if (!cycReleased) {
            cycReleased = true;
            emitDragonSlipstream(azure.x, azure.y, 0, 3, scale, "azure");
            emitDragonSlipstream(jade.x, jade.y, Math.PI, 3, scale, "jade");
          }
          const tMove = (u - 0.38) / 0.32;
          const ease = tMove * tMove * (3 - 2 * tMove);
          const meetX = (cycAzX + cycJdX) * 0.5;
          const meetY = (cycAzY + cycJdY) * 0.5;
          cycAzX += (meetX - cycAzX) * Math.min(1, dt * (2.6 + ease * 5.0));
          cycAzY += (meetY - cycAzY) * Math.min(1, dt * (2.6 + ease * 5.0));
          cycJdX += (meetX - cycJdX) * Math.min(1, dt * (2.6 + ease * 5.0));
          cycJdY += (meetY - cycJdY) * Math.min(1, dt * (2.6 + ease * 5.0));
          cycAzAlpha = 0.95;
          cycJdAlpha = 0.95;
          cycAzScale = 1.32;
          cycJdScale = 1.32;
          cycMergeX = meetX;
          cycMergeY = meetY;

          // Both dragons swoop wide around the converging super-tornadoes!
          const swoopA = globalTime * 2.6;
          steerDragon(
            azure,
            meetX + Math.cos(swoopA) * (240 * scale),
            meetY + Math.sin(swoopA) * (150 * scale),
            580 * scale,
            6.0,
            dt,
            segLen,
            scale
          );
          steerDragon(
            jade,
            meetX + Math.cos(swoopA + Math.PI) * (240 * scale),
            meetY + Math.sin(swoopA + Math.PI) * (150 * scale),
            580 * scale,
            6.0,
            dt,
            segLen,
            scale
          );
        } else {
          // Beat 3: Physical Fusion into One Grand Dual-Element Hurricane -> Smooth Dissipation!
          const fadeOut = Math.sin(Math.min(1, (u - 0.7) / 0.3) * Math.PI);
          stormCloudTarget = fadeOut * 0.65;
          cycMegaAlpha = fadeOut * 0.96;
          if (!cycMerged) {
            cycMerged = true;
            spawnSkyThunderAt(cycMergeX, cycMergeY, scale * 1.12, "clash", 1.1);
            triggerCleanClash(cycMergeX, cycMergeY, scale, 1.3);
            const closer =
              Math.hypot(azure.x - cycMergeX, azure.y - cycMergeY) <
              Math.hypot(jade.x - cycMergeX, jade.y - cycMergeY)
                ? azure
                : jade;
            damageDragon(closer, closer === azure ? jade : azure, 24, closer.x, closer.y, scale);
          }
          runDuelAgent(azure, jade, dt, segLen, scale);
          runDuelAgent(jade, azure, dt, segLen, scale);
        }
      } else if (currentPhase === "meteor_volley") {
        // Chiêu VII: Thiên Thạch Truy Kích — Rift Opens Directly Above Caster's Head -> 5 Aimed Comets!
        const caster = skillCaster === "azure" ? azure : jade;
        const target = skillCaster === "azure" ? jade : azure;
        caster.breathActive = 0;
        target.breathActive = 0;

        if (u < 0.8) {
          stormCloudTarget = 0.55;
          const hoverX = vw * (skillCaster === "azure" ? 0.24 : 0.78) + Math.sin(globalTime * 1.4) * 70;
          const hoverY = vh * 0.22 + Math.cos(globalTime * 2.0) * 18;
          const aimTarget = Math.atan2(target.y - caster.y, target.x - caster.x);
          steerDragon(caster, hoverX, hoverY, 580 * scale, 6.0, dt, segLen, scale, aimTarget);

          // Glowing Celestial Rift physically hovers right above the roaring caster's head!
          riftX = caster.x;
          riftY = Math.max(42, caster.y - 46 * scale);
          riftTone = caster.tone;
          riftAlpha = u < 0.18 ? u / 0.18 : u > 0.72 ? (0.8 - u) / 0.08 : 1.0;
          caster.chargeGlow = 0.8 * riftAlpha;
          caster.jawCharge = u < 0.2 ? u / 0.2 : 0.35;

          // Target weaves aggressively across lower arena dodging incoming comets!
          checkIncomingDodge(target, caster, scale);
          if (target.behavior === "dodge") {
            runDuelAgent(target, caster, dt, segLen, scale);
          } else {
            steerDragon(
              target,
              vw * 0.52 + Math.sin(globalTime * 2.0) * (vw * 0.34),
              vh * 0.58 + Math.cos(globalTime * 2.5) * (vh * 0.11),
              560 * scale,
              6.2,
              dt,
              segLen,
              scale
            );
          }

          // 5 crisp, well-spaced comets physically launched FROM (riftX, riftY) toward rival!
          if (u >= 0.2 && meteorCount < 5) {
            meteorTimer += dt;
            if (meteorTimer >= 0.82 || meteorCount === 0) {
              meteorTimer = 0;
              meteorCount++;
              const leadX = target.x + Math.cos(target.angle) * 85;
              const leadY = target.y + Math.sin(target.angle) * 45;
              const ang = Math.atan2(leadY - riftY, leadX - riftX);
              spawnFlare(riftX, riftY, 38 * scale, caster.tone);
              spawnMeteor(
                riftX,
                riftY,
                ang,
                840 * scale,
                14 * scale,
                Math.min(vh * 0.8, Math.max(vh * 0.45, leadY + 35)),
                caster.tone
              );
            }
          }
        } else {
          // Beat 3: Clean Rift Closure & Recovery
          stormCloudTarget = 0.6;
          caster.jawCharge = 0;
          caster.chargeGlow = 0.2;
          runDuelAgent(azure, jade, dt, segLen, scale);
          runDuelAgent(jade, azure, dt, segLen, scale);
        }
      } else {
        // Chiêu VIII: `pearl_convergence` — Song Long Tranh Châu (Midpoint Manifestation + Jaw-to-Pearl Channels!)
        azure.breathActive = 0;
        jade.breathActive = 0;
        stormCloudTarget = 0.64;
        stormGaleRate = 9;
        pearlVisible = Math.sin(u * Math.PI);
        pearlX += (vw * 0.52 - pearlX) * dt * 0.35;
        pearlY += (vh * 0.38 - pearlY) * dt * 0.35;

        if (u < 0.82) {
          azure.chargeGlow = 0.65 * pearlVisible;
          jade.chargeGlow = 0.65 * pearlVisible;
          const breathe = 1 + Math.sin(globalTime * 2.6) * 0.16;
          const rx = Math.max(190, Math.min(280, vw * 0.18)) * breathe;
          const ry = Math.max(125, Math.min(185, vh * 0.17)) * breathe;
          const orbitAng = globalTime * 2.35;
          steerDragon(
            azure,
            pearlX + Math.cos(orbitAng) * rx,
            pearlY + Math.sin(orbitAng) * ry,
            560 * scale,
            6.0,
            dt,
            segLen,
            scale
          );
          steerDragon(
            jade,
            pearlX + Math.cos(orbitAng + Math.PI) * rx,
            pearlY + Math.sin(orbitAng + Math.PI) * ry,
            560 * scale,
            6.0,
            dt,
            segLen,
            scale
          );

          // 3 clean rhythmic jaw-to-pearl harmonic energy channels!
          const pulseBeats = [0.24, 0.46, 0.68];
          if (pearlPulseStep < pulseBeats.length && u >= pulseBeats[pearlPulseStep]) {
            pearlPulseStep++;
            const aJ = getJaw(azure, scale);
            const jJ = getJaw(jade, scale);
            spawnLightning(aJ.x, aJ.y, pearlX, pearlY, 2.2 * scale, "azure", false);
            spawnLightning(jJ.x, jJ.y, pearlX, pearlY, 2.2 * scale, "jade", false);
            spawnShockwave(pearlX, pearlY, 230 * scale, 0.82, "clash");
            spawnFlare(pearlX, pearlY, 46 * scale, "clash");
          }
        } else {
          if (!pearlClimaxFired) {
            pearlClimaxFired = true;
            spawnSkyThunderAt(pearlX, pearlY, scale * 1.05, "clash", 1.0);
            triggerCleanClash(pearlX, pearlY, scale, 1.25);
            const victim = Math.random() < 0.5 ? azure : jade;
            damageDragon(victim, victim === azure ? jade : azure, 18, victim.x, victim.y, scale);
          }
          runDuelAgent(azure, jade, dt, segLen, scale);
          runDuelAgent(jade, azure, dt, segLen, scale);
        }
      }

      // =====================================================================
      // 2) PHYSICAL COLLISIONS, PROJECTILES, METEORS & CLEAN PARTICLE DECAY
      // =====================================================================
      const headDist = Math.hypot(azure.x - jade.x, azure.y - jade.y);
      if (
        bothAlive &&
        headDist < 125 * scale &&
        clashCooldown <= 0 &&
        currentPhase !== "beam_clash" &&
        currentPhase !== "domain_seal"
      ) {
        clashCooldown = 1.2;
        const cx = (azure.x + jade.x) * 0.5;
        const cy = (azure.y + jade.y) * 0.5;
        triggerCleanClash(cx, cy, scale, 1.0);
        const azWins = azure.speed >= jade.speed;
        damageDragon(azWins ? jade : azure, azWins ? azure : jade, 14, cx, cy, scale);
        damageDragon(azWins ? azure : jade, azWins ? jade : azure, 7, cx, cy, scale);
        if (currentPhase === "aerial_duel" && azure.alive && jade.alive) {
          if (azWins) {
            assignDuelBehavior(jade, azure, "flee");
            assignDuelBehavior(azure, jade, "hunt");
          } else {
            assignDuelBehavior(azure, jade, "flee");
            assignDuelBehavior(jade, azure, "hunt");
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
            spawnFlare(mx, my, 32 * scale, "clash");
            spawnShockwave(mx, my, 95 * scale, 0.45, "clash");
            break;
          }
        }
        if (intercepted) continue;

        const hitDist = target.alive
          ? Math.min(
              Math.hypot(pr.x - target.x, pr.y - target.y),
              Math.hypot(pr.x - target.spine[14].x, pr.y - target.spine[14].y)
            )
          : 9999;
        if (hitDist < 58 * scale) {
          pr.active = false;
          const shooter = pr.owner === "azure" ? azure : jade;
          damageDragon(target, shooter, 12, pr.x, pr.y, scale);
          spawnFlare(pr.x, pr.y, 38 * scale, pr.owner);
          spawnShockwave(pr.x, pr.y, 125 * scale, 0.54, pr.owner);
          for (let s = 0; s < 6; s++) {
            const a = Math.random() * Math.PI * 2;
            const spd = (90 + Math.random() * 170) * scale;
            spawnParticle(
              pr.x,
              pr.y,
              Math.cos(a) * spd,
              Math.sin(a) * spd,
              (4 + Math.random() * 3.8) * scale,
              0.5 + Math.random() * 0.35,
              pr.owner === "jade" ? "petal" : "crystal",
              pr.owner
            );
          }
        }
      }

      // Advance Celestial Meteors (detonate ONLY on hitting rival OR reaching predicted ground arc!)
      for (let i = 0; i < METEOR_POOL; i++) {
        const m = meteors[i];
        if (!m.active) continue;
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        if (Math.random() < dt * 20) {
          spawnParticle(
            m.x,
            m.y,
            -m.vx * 0.12 + (Math.random() - 0.5) * 55,
            -m.vy * 0.12 + (Math.random() - 0.5) * 55,
            (3.2 + Math.random() * 3.4) * scale,
            0.38 + Math.random() * 0.28,
            m.tone === "jade" ? "petal" : "crystal",
            m.tone
          );
        }
        const rival = m.owner === "azure" ? jade : azure;
        const hitRival = rival.alive && Math.hypot(m.x - rival.x, m.y - rival.y) < 76 * scale;
        const outOfBounds = m.x < -120 || m.x > vw + 120 || m.y < -120 || m.y > vh + 80;
        if (outOfBounds || hitRival || (m.vy > 0 && m.y >= m.targetY)) {
          m.active = false;
          if (!outOfBounds) {
            const shooter = m.owner === "azure" ? azure : jade;
            if (hitRival) {
              damageDragon(rival, shooter, 18, m.x, m.y, scale);
            } else if (rival.alive && Math.hypot(m.x - rival.x, m.y - rival.y) < 160 * scale) {
              damageDragon(rival, shooter, 8, rival.x, rival.y, scale);
            }
            spawnFlare(m.x, m.y, 48 * scale, m.tone);
            spawnShockwave(m.x, m.y, 175 * scale, 0.62, m.tone);
            camShake = Math.max(camShake, 3.0 * scale);
            for (let s = 0; s < 8; s++) {
              const a = Math.random() * Math.PI * 2;
              const spd = (100 + Math.random() * 210) * scale;
              spawnParticle(
                m.x,
                m.y,
                Math.cos(a) * spd,
                Math.sin(a) * spd,
                s < 2 ? 24 * scale : (3.8 + Math.random() * 3.8) * scale,
                0.5 + Math.random() * 0.4,
                s < 2 ? "cloud" : m.tone === "jade" ? "petal" : "shard",
                m.tone
              );
            }
          }
        }
      }

      // Advance physically-carved Dimension-Slash Scars
      for (let i = 0; i < SLASH_POOL; i++) {
        const sl = slashes[i];
        if (!sl.active) continue;
        if (!sl.carving) {
          sl.age += dt;
          if (sl.age >= sl.life) sl.active = false;
        }
      }

      // Living storm atmosphere: brooding clouds, sweeping calligraphic gale gusts & periodic distant thunder!
      stormCloudLevel += (stormCloudTarget - stormCloudLevel) * Math.min(1, dt * 2.2);
      skyFlash = Math.max(0, skyFlash - dt * 3.0);
      camShake *= Math.pow(0.0005, dt);
      if (camShake < 0.15) camShake = 0;

      stormWindDir = -0.18 + Math.sin(globalTime * 0.45) * 0.14;
      ambientWindAcc += dt * stormGaleRate;
      while (ambientWindAcc >= 1) {
        ambientWindAcc -= 1;
        spawnWindRibbon(
          -40 + Math.random() * vw * 0.9,
          vh * 0.08 + Math.random() * vh * 0.72,
          stormWindDir + (Math.random() - 0.5) * 0.18,
          (640 + Math.random() * 340) * scale,
          (140 + Math.random() * 130) * scale,
          (3.8 + Math.random() * 3.2) * scale,
          Math.random() < 0.5 ? "azure" : "jade"
        );
      }

      ambientThunderTimer -= dt;
      if (ambientThunderTimer <= 0) {
        ambientThunderTimer = 2.6 + Math.random() * 2.0;
        if (currentPhase !== "thunder_judgment") {
          const sx = vw * (0.16 + Math.random() * 0.68);
          const sy = vh * (0.22 + Math.random() * 0.28);
          const tone: VfxTone = Math.random() < 0.5 ? "azure" : "jade";
          spawnLightning(sx, -14, sx + (Math.random() - 0.5) * 140, sy, 2.5 * scale, tone, true);
          skyFlash = Math.max(skyFlash, 0.58);
          skyFlashX = sx;
          skyFlashTone = tone;
        }
      }

      for (let i = 0; i < ROAMING_CYCLONE_POOL; i++) {
        const cy = roamingCyclones[i];
        if (!cy.active) continue;
        cy.age += dt;
        if (cy.age >= cy.life) {
          cy.active = false;
          continue;
        }
        cy.x += cy.vx * dt;
        cy.y += cy.vy * dt;
        cy.vx *= 0.985;
        cy.vy *= 0.985;
        if (Math.random() < dt * 12) {
          const a = Math.random() * Math.PI * 2;
          spawnParticle(
            cy.x + Math.cos(a) * 32 * cy.scale,
            cy.y + (Math.random() - 0.3) * 120 * cy.scale,
            -Math.sin(a) * 110 * cy.scale,
            -105 * cy.scale,
            4.2 * cy.scale,
            0.52,
            cy.tone === "jade" ? "petal" : "crystal",
            cy.tone
          );
        }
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

      // Subtle, elegant dragon wake trail (20/s — living dragons only!)
      particleAcc += dt * 20;
      while (particleAcc >= 1) {
        particleAcc -= 1;
        const rig = Math.random() < 0.5 ? azure : jade;
        if (!rig.alive) continue;
        const idx = 10 + Math.floor(Math.random() * (SEGMENTS - 14));
        const n = rig.spine[idx];
        const spread = (Math.random() - 0.5) * 30 * scale;
        const r = Math.random();
        const kind: ParticleKind =
          r < 0.35 ? "cloud" : r < 0.65 ? "spark" : rig.tone === "azure" ? "crystal" : "petal";
        spawnParticle(
          n.x + spread,
          n.y + spread,
          -Math.cos(n.angle) * (18 + Math.random() * 28),
          -Math.sin(n.angle) * (18 + Math.random() * 28) + (kind === "petal" || kind === "crystal" ? 14 : -4),
          kind === "cloud"
            ? (22 + Math.random() * 22) * scale
            : kind === "spark"
              ? (1.7 + Math.random() * 2.0) * scale
              : (4.0 + Math.random() * 3.6) * scale,
          kind === "cloud" ? 0.9 + Math.random() * 0.45 : 0.65 + Math.random() * 0.5,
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

      const isDark = themeRef.current === "dark";
      const shakeX = camShake > 0 ? (Math.random() - 0.5) * 2 * camShake : 0;
      const shakeY = camShake > 0 ? (Math.random() - 0.5) * 2 * camShake : 0;
      const strobeFlash =
        skyFlash > 0.02
          ? skyFlash * (0.55 + Math.abs(Math.sin(skyFlash * Math.PI * 2.5)) * 0.45)
          : 0;

      // =====================================================================
      // PASS A: WEBGL2 VOLUMETRIC SHADERS + SPINE-SKINNED DRAGONS
      // =====================================================================
      glEngine.clear(glCanvas.width, glCanvas.height);

      // A1) Atmospheric Storm Clouds (ONLY visible when storm/thunder skills actively call them!)
      if (stormCloudLevel > 0.02 || strobeFlash > 0.02) {
        glEngine.drawStormCloud(
          vw,
          vh,
          globalTime,
          stormCloudLevel,
          strobeFlash,
          skyFlashX,
          skyFlashTone,
          isDark
        );
      }

      // A2) GPU Sacred Magic Seal (domain_seal OR Imperial Resurrection Burst Seal!)
      if (domainAlpha > 0.02) {
        glEngine.drawDomainSeal(
          vw,
          vh,
          sealCenterX + shakeX,
          sealCenterY + shakeY,
          domainRadius,
          domainAlpha * 0.92,
          globalTime,
          skillCaster === "azure" ? "azure" : "jade",
          isDark
        );
      }
      for (const rig of [azure, jade]) {
        if (rig.reviveSealAlpha > 0.02) {
          const growR = (80 + (1 - rig.reviveSealAlpha) * 150) * scale;
          glEngine.drawDomainSeal(
            vw,
            vh,
            rig.reviveSealX + shakeX,
            rig.reviveSealY + shakeY,
            growR,
            rig.reviveSealAlpha * 0.95,
            globalTime * 1.8,
            rig.tone,
            isDark
          );
        }
      }

      // A3) GPU Volumetric Shockwaves
      for (let i = 0; i < SHOCKWAVE_POOL; i++) {
        const sw = shockwaves[i];
        if (!sw.active) continue;
        glEngine.drawShockwave(
          vw,
          vh,
          sw.x + shakeX,
          sw.y + shakeY,
          sw.maxRadius,
          sw.age / sw.life,
          0.92,
          globalTime + i * 0.9,
          sw.tone,
          isDark
        );
      }

      // A4) GPU Dragon-Anchored Tornadoes (`dragon_cyclone` + dragon-hurled & rebirth cyclones!)
      for (let i = 0; i < ROAMING_CYCLONE_POOL; i++) {
        const cy = roamingCyclones[i];
        if (!cy.active) continue;
        const fade = Math.sin((cy.age / cy.life) * Math.PI);
        glEngine.drawTornado(
          vw,
          vh,
          cy.x + shakeX,
          cy.y + shakeY,
          104 * cy.scale,
          152 * cy.scale,
          cy.tilt,
          globalTime + i * 1.7,
          fade * 0.94,
          cy.tone,
          isDark
        );
      }
      if (cycAzAlpha > 0.02) {
        glEngine.drawTornado(
          vw,
          vh,
          cycAzX + shakeX,
          cycAzY + shakeY,
          120 * cycAzScale * scale,
          178 * cycAzScale * scale,
          0.08,
          globalTime * 1.2,
          cycAzAlpha,
          "azure",
          isDark
        );
      }
      if (cycJdAlpha > 0.02) {
        glEngine.drawTornado(
          vw,
          vh,
          cycJdX + shakeX,
          cycJdY + shakeY,
          120 * cycJdScale * scale,
          178 * cycJdScale * scale,
          -0.08,
          globalTime * 1.2 + 2.2,
          cycJdAlpha,
          "jade",
          isDark
        );
      }
      if (cycMegaAlpha > 0.02) {
        glEngine.drawTornado(
          vw,
          vh,
          cycMergeX + shakeX,
          cycMergeY + shakeY,
          195 * scale,
          265 * scale,
          Math.sin(globalTime * 2.2) * 0.07,
          globalTime * 1.4,
          cycMegaAlpha,
          "clash",
          isDark
        );
      }

      // A5) Celestial Rift Above Roaring Caster (`meteor_volley`) & Celestial Pearl (`pearl_convergence`)
      if (riftAlpha > 0.02) {
        glEngine.drawDomainSeal(
          vw,
          vh,
          riftX + shakeX,
          riftY + shakeY,
          76 * scale,
          riftAlpha * 0.85,
          globalTime * 2.0,
          riftTone,
          isDark
        );
        glEngine.drawClashCore(
          vw,
          vh,
          riftX + shakeX,
          riftY + shakeY,
          56 * scale,
          riftAlpha * 0.9,
          globalTime,
          riftTone,
          isDark
        );
      }
      if (pearlVisible > 0.02) {
        glEngine.drawClashCore(
          vw,
          vh,
          pearlX + shakeX,
          pearlY + shakeY,
          96 * scale,
          pearlVisible * 0.95,
          globalTime,
          "clash",
          isDark
        );
      }

      // A6) Moving Volumetric Plasma Strafe-Breaths (strictly from dragon's jaw!)
      const drawStrafeBeamGl = (rig: DragonRig) => {
        if (rig.breathActive <= 0.03) return;
        const j = getJaw(rig, scale);
        const jx = j.x + shakeX;
        const jy = j.y + shakeY;
        const ex = jx + Math.cos(rig.angle) * rig.breathLen;
        const ey = jy + Math.sin(rig.angle) * rig.breathLen;
        glEngine.drawPlasmaBeam(
          vw,
          vh,
          jx,
          jy,
          ex,
          ey,
          42 * scale,
          rig.breathActive * 0.95,
          globalTime,
          rig.tone,
          isDark,
          true
        );
      };
      drawStrafeBeamGl(jade);
      drawStrafeBeamGl(azure);

      // A7) Song Long Đối Khí Opposing Volumetric Plasma Beams (growing strictly from jaws!)
      if (currentPhase === "beam_clash" && beamFirePower > 0.02 && beamReach > 0.02) {
        const aJ = getJaw(azure, scale);
        const jJ = getJaw(jade, scale);
        const ax1 = aJ.x + (beamClashX - aJ.x) * beamReach;
        const ay1 = aJ.y + (beamClashY - aJ.y) * beamReach;
        const jx1 = jJ.x + (beamClashX - jJ.x) * beamReach;
        const jy1 = jJ.y + (beamClashY - jJ.y) * beamReach;
        glEngine.drawPlasmaBeam(
          vw,
          vh,
          aJ.x + shakeX,
          aJ.y + shakeY,
          ax1 + shakeX,
          ay1 + shakeY,
          50 * scale,
          beamFirePower,
          globalTime,
          "azure",
          isDark,
          false
        );
        glEngine.drawPlasmaBeam(
          vw,
          vh,
          jJ.x + shakeX,
          jJ.y + shakeY,
          jx1 + shakeX,
          jy1 + shakeY,
          50 * scale,
          beamFirePower,
          globalTime,
          "jade",
          isDark,
          false
        );
        if (beamReach > 0.85) {
          glEngine.drawClashCore(
            vw,
            vh,
            beamClashX + shakeX,
            beamClashY + shakeY,
            (84 + beamFirePower * 38 + Math.sin(globalTime * 26) * 7) * scale,
            beamFirePower * ((beamReach - 0.85) / 0.15),
            globalTime,
            "clash",
            isDark
          );
        }
      }

      // A8) WebGL2 Speed-Afterimage Ghosts + Both Painted Spine-Skinned Dragons (with Wound Fissures & Ash Dissolve!)
      const renderRig = (rig: DragonRig) => {
        if (!rig.alive && rig.deadElapsed >= 1.55) return;
        const hpFrac = rig.hp / rig.maxHp;
        const woundLevel = !rig.alive
          ? 1.0
          : hpFrac >= 0.65
            ? 0.0
            : Math.min(1.0, (0.65 - hpFrac) / 0.55);
        const dissolveLevel = !rig.alive
          ? Math.min(1.0, rig.deadElapsed / 1.48)
          : rig.reviveGlow > 0.65
            ? (rig.reviveGlow - 0.65) / 0.35
            : 0.0;

        if (rig.alive) {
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
              shakeY,
              0,
              0
            );
          }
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
          rig.alive ? 0.97 : Math.max(0, 1 - rig.deadElapsed / 1.55),
          rig.chargeGlow,
          Math.max(rig.hitFlash, rig.reviveGlow * 0.65),
          false,
          strobeFlash,
          shakeX,
          shakeY,
          woundLevel,
          dissolveLevel
        );
      };
      renderRig(jade);
      renderRig(azure);

      // =====================================================================
      // PASS B: CANVAS 2D CRISP CALLIGRAPHY, JAW CHARGES, SLASHES & LIGHTNING
      // =====================================================================
      fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      fxCtx.clearRect(0, 0, vw, vh);

      // B0) Atmospheric Thunder Illumination Glow (only on active sky-thunder flash!)
      if (strobeFlash > 0.02) {
        const flashAlpha = Math.min(isDark ? 0.22 : 0.16, strobeFlash * 0.22);
        const fGrad = fxCtx.createRadialGradient(
          skyFlashX,
          vh * 0.06,
          12,
          skyFlashX,
          vh * 0.16,
          Math.max(vw, vh) * 0.62
        );
        if (skyFlashTone === "jade") {
          fGrad.addColorStop(0, `rgba(209, 250, 229, ${(flashAlpha * 1.35).toFixed(3)})`);
          fGrad.addColorStop(0.45, `rgba(52, 211, 153, ${(flashAlpha * 0.48).toFixed(3)})`);
          fGrad.addColorStop(1, "rgba(16, 185, 129, 0)");
        } else {
          fGrad.addColorStop(0, `rgba(224, 242, 254, ${(flashAlpha * 1.35).toFixed(3)})`);
          fGrad.addColorStop(0.45, `rgba(56, 189, 248, ${(flashAlpha * 0.48).toFixed(3)})`);
          fGrad.addColorStop(1, "rgba(14, 165, 233, 0)");
        }
        fxCtx.fillStyle = fGrad;
        fxCtx.fillRect(0, 0, vw, vh);
      }

      fxCtx.save();
      if (camShake > 0) fxCtx.translate(shakeX, shakeY);

      // B1) Localized Calligraphic Slipstream Wind-Ribbons (ONLY from real dashes/releases!)
      for (let i = 0; i < WIND_RIBBON_POOL; i++) {
        const wr = windRibbons[i];
        if (!wr.active) continue;
        const fade = Math.sin((wr.age / wr.life) * Math.PI) * 0.78;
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

      // B2) Dragon Whiskers, Eye Bloom, Jaw-Charge Orbs, Diegetic Vitality & 5s Spirit Core!
      const drawDragonOverlays = (rig: DragonRig) => {
        if (!rig.alive) {
          if (rig.deadElapsed >= 0.85) {
            drawRevivalSpiritCore(
              fxCtx,
              rig.spiritX,
              rig.spiritY,
              Math.min(1, rig.deadElapsed / REVIVE_DURATION),
              Math.max(0, REVIVE_DURATION - rig.deadElapsed),
              scale,
              globalTime,
              rig.tone,
              isDark
            );
          }
          return;
        }
        const isAz = rig.tone === "azure";
        const dH = dLen * 0.21;

        // Subtle single flowing elemental ribbon hugging the dragon's spine
        fxCtx.beginPath();
        for (let i = 8; i < SEGMENTS; i++) {
          const n = rig.spine[i];
          const nx = -Math.sin(n.angle);
          const ny = Math.cos(n.angle);
          const off =
            Math.sin(globalTime * 7.2 + rig.swayPhase - i * 0.29) * (dH * 0.26) + dH * 0.08;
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
          g.addColorStop(0.3, isDark ? "rgba(56, 189, 248, 0.45)" : "rgba(2, 132, 199, 0.36)");
          g.addColorStop(1, "rgba(186, 230, 253, 0)");
        } else {
          g.addColorStop(0, "rgba(52, 211, 153, 0)");
          g.addColorStop(0.3, isDark ? "rgba(52, 211, 153, 0.45)" : "rgba(5, 150, 105, 0.36)");
          g.addColorStop(1, "rgba(167, 243, 208, 0)");
        }
        fxCtx.strokeStyle = g;
        fxCtx.lineWidth = 2.6 * scale;
        fxCtx.lineCap = "round";
        fxCtx.stroke();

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
        const rad = (9 + rig.chargeGlow * 8) * scale;
        const eg = fxCtx.createRadialGradient(ex, ey, 0, ex, ey, rad);
        eg.addColorStop(0, "rgba(255, 255, 255, 0.88)");
        eg.addColorStop(0.42, isAz ? "rgba(56, 189, 248, 0.45)" : "rgba(52, 211, 153, 0.48)");
        eg.addColorStop(1, "rgba(56, 189, 248, 0)");
        fxCtx.fillStyle = eg;
        fxCtx.beginPath();
        fxCtx.arc(ex, ey, rad, 0, Math.PI * 2);
        fxCtx.fill();

        // Anticipation Jaw-Charge Orb strictly inside the dragon's jaw!
        if (rig.jawCharge > 0.03) {
          const j = getJaw(rig, scale);
          drawJawChargeOrb(fxCtx, j.x, j.y, rig.jawCharge, scale, globalTime, rig.tone, isDark);
        }

        // Ultra-sleek diegetic Vitality Arc (visible ONLY when wounded or recently struck!)
        const hpFrac = rig.hp / rig.maxHp;
        const hpVis = hpFrac <= 0.6 ? 1.0 : Math.min(1, rig.hpShowTimer / 0.8);
        if (hpVis > 0.02) {
          drawDragonVitalityArc(
            fxCtx,
            rig.spine[3].x,
            rig.spine[3].y,
            hpFrac,
            hpVis,
            scale,
            rig.tone,
            isDark
          );
        }
      };
      drawDragonOverlays(jade);
      drawDragonOverlays(azure);

      // B2.5) Thunder Telegraph Ionization Ring at Exact Impending Strike Target
      if (thunderTelegraphActive) {
        const prog = 1 - Math.max(0, thunderTelegraphTimer / 0.44);
        const r = (48 - prog * 26) * scale;
        fxCtx.save();
        fxCtx.globalAlpha = 0.75 * (0.4 + prog * 0.6);
        fxCtx.beginPath();
        fxCtx.arc(thunderTargetX, thunderTargetY, Math.max(6, r), 0, Math.PI * 2);
        fxCtx.strokeStyle =
          skillCaster === "jade" ? (isDark ? "#6EE7B7" : "#047857") : isDark ? "#7DD3FC" : "#0369A1";
        fxCtx.lineWidth = 2.2 * scale;
        fxCtx.setLineDash([7 * scale, 5 * scale]);
        fxCtx.stroke();
        fxCtx.restore();
      }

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

      // B4) Painted Multi-Lobe Cloud Puffs, Crystals, Petals & Impact Shards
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
          const sz = p.size * (0.85 + lifeT * 0.9) * 2.0;
          fxCtx.save();
          fxCtx.translate(p.x, p.y);
          fxCtx.rotate(p.rot * 0.3);
          fxCtx.globalAlpha = fade * (isDark ? 0.56 : 0.68);
          fxCtx.drawImage(sprite, -sz * 0.5, -sz * 0.5, sz, sz);
          fxCtx.restore();
        } else if (p.kind === "crystal") {
          drawCrystalStar(fxCtx, p.x, p.y, p.size, p.rot, p.tone, isDark, fade * 0.9);
        } else if (p.kind === "petal") {
          drawElementalPetal(fxCtx, p.x, p.y, p.size, p.rot, p.tone, isDark, fade * 0.9);
        } else if (p.kind === "shard") {
          fxCtx.save();
          fxCtx.translate(p.x, p.y);
          fxCtx.rotate(Math.atan2(p.vy, p.vx));
          fxCtx.globalAlpha = fade * 0.92;
          fxCtx.fillStyle =
            p.tone === "jade" ? (isDark ? "#A7F3D0" : "#059669") : isDark ? "#E0F2FE" : "#0284C7";
          fxCtx.beginPath();
          fxCtx.moveTo(p.size * 2.0, 0);
          fxCtx.lineTo(0, -p.size * 0.34);
          fxCtx.lineTo(-p.size * 1.1, 0);
          fxCtx.lineTo(0, p.size * 0.34);
          fxCtx.closePath();
          fxCtx.fill();
          fxCtx.restore();
        } else if (p.kind === "dark_smoke") {
          const rad = p.size * (0.75 + lifeT * 0.9);
          const sg = fxCtx.createRadialGradient(p.x, p.y, 0, p.x, p.y, rad);
          sg.addColorStop(
            0,
            isDark
              ? `rgba(30, 18, 28, ${(0.55 * fade).toFixed(3)})`
              : `rgba(55, 32, 42, ${(0.38 * fade).toFixed(3)})`
          );
          sg.addColorStop(0.55, `rgba(190, 24, 60, ${(0.18 * fade).toFixed(3)})`);
          sg.addColorStop(1, "rgba(15, 10, 18, 0)");
          fxCtx.fillStyle = sg;
          fxCtx.beginPath();
          fxCtx.arc(p.x, p.y, rad, 0, Math.PI * 2);
          fxCtx.fill();
        } else if (p.kind === "blood_spark") {
          fxCtx.save();
          fxCtx.translate(p.x, p.y);
          fxCtx.rotate(Math.atan2(p.vy, p.vx));
          fxCtx.globalAlpha = fade * 0.96;
          fxCtx.fillStyle = isDark ? "#FB7185" : "#E11D48";
          fxCtx.beginPath();
          fxCtx.moveTo(p.size * 1.9, 0);
          fxCtx.lineTo(0, -p.size * 0.42);
          fxCtx.lineTo(-p.size * 1.0, 0);
          fxCtx.lineTo(0, p.size * 0.42);
          fxCtx.closePath();
          fxCtx.fill();
          fxCtx.fillStyle = "#FFF1F2";
          fxCtx.beginPath();
          fxCtx.arc(0, 0, p.size * 0.35, 0, Math.PI * 2);
          fxCtx.fill();
          fxCtx.restore();
        } else {
          fxCtx.fillStyle =
            p.tone === "jade"
              ? isDark
                ? `rgba(167, 243, 208, ${(0.9 * fade).toFixed(3)})`
                : `rgba(4, 120, 87, ${(0.82 * fade).toFixed(3)})`
              : isDark
                ? `rgba(224, 242, 254, ${(0.9 * fade).toFixed(3)})`
                : `rgba(3, 105, 161, ${(0.82 * fade).toFixed(3)})`;
          fxCtx.beginPath();
          fxCtx.arc(p.x, p.y, p.size * (1 - lifeT * 0.3), 0, Math.PI * 2);
          fxCtx.fill();
        }
      }

      // B5) Elemental Projectiles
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

      // B6) Blazing Aimed Celestial Meteors (strictly from caster's rift!)
      for (let i = 0; i < METEOR_POOL; i++) {
        const m = meteors[i];
        if (!m.active) continue;
        drawCelestialMeteor(fxCtx, m.x, m.y, m.vx, m.vy, m.radius, m.tone, isDark, 0.96);
      }

      // B7) Physically-Carved Dimension-Slash Scars (strictly along dragon dash trajectories!)
      for (let i = 0; i < SLASH_POOL; i++) {
        const sl = slashes[i];
        if (!sl.active) continue;
        drawDimensionSlash(
          fxCtx,
          sl.x0,
          sl.y0,
          sl.x1,
          sl.y1,
          sl.carving ? 0.25 : sl.age / sl.life,
          scale,
          sl.tone,
          isDark,
          1.0
        );
      }

      // B8) Ufotable 8-Spike Impact Flares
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

      // B9) Recursive Midpoint-Displacement Lichtenberg Fractal Thunderbolts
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
      setPhase("aerial_duel", false);
      rafId = window.requestAnimationFrame(tick);
    };

    const onSummon: SummonListener = (opts) => {
      if (!enabledRef.current || prefersReduced()) return;
      if (!glEngine || !glEngine.ready) return;
      const s = dragonLen() / 480;
      const seg = dragonLen() / (SEGMENTS - 1);
      if (!azure.alive) resurrectDragon(azure, jade, s, seg);
      if (!jade.alive) resurrectDragon(jade, azure, s, seg);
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
