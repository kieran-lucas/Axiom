// ============================================================================
// SILVERFANG: LUNA DRAGON — AAA FIGHTING-BRAWLER & AXIOM SILVER DRAGON ENGINE
// Inherits 100% of Axiom's Azure/Jade Dragon Architecture:
//   - 56-seg smooth neck-blended spine + anti-kink angular clamp + pullBack hover
//   - 12-node physics whiskers, Volumetric FBM Tornadoes, Rolling Thunderclouds,
//     Bát Quái Seal, Jaw-Charge Orb, Dimension Slashes, Meteors & Fractal Bolts!
// Plus True Fighting-Game Combat Architecture (SF6 / Guilty Gear / Sekiro):
//   - Best-of-3 1v1 BOSS DUEL Mode + Wave Survival Mode
//   - Guard / Posture Break (PHÁ THẾ), Counter Hit, Punish Counter, Hold Guard & Just Parry
//   - 3-Bar EX/Super Gauge (0..300%): EX Roman Cancel + Quick Dragon Tornado [U] & Overdrive [R]
// ============================================================================

import arenaBgUrl from "./assets/arena-moon-shrine.jpg";
import silverDragonUrl from "./assets/silver-dragon.png";
import {
  createAaaGlCompositor,
  DRAGON_HEAD_RIGID,
  DRAGON_SEGMENTS,
  type AaaGlCompositor,
  type DistortionWave,
  type DynamicLight,
  type SpineNode,
} from "./aaaRendererGl";
import {
  AnimeAssetBank,
  drawAnimeAuraHalo,
  drawLive2DAnimeSprite,
  type WolfSpritePose,
} from "./animeSpriteRenderer";
import {
  drawAnimeImpactFlare,
  drawCalligraphicWindRibbon,
  drawCelestialMeteor,
  drawDimensionSlash,
  drawDragonWhiskers,
  drawFractalBolt,
  drawJawChargeOrb,
  populateFractalBolt,
  type FractalBolt,
  type Pt,
  type VfxTone,
} from "./dragonVfx2d";
import {
  ensureAdaptiveMusic,
  playAirSlam,
  playBossRoar,
  playComboTierUp,
  playDash,
  playDragonBreath,
  playDragonLance,
  playEnemyKo,
  playGuardBlock,
  playGuardCrush,
  playParryClang,
  playPerfectDodge,
  playPlayerHurt,
  playPunchHit,
  playRomanCancel,
  playRoundAnnounce,
  playSoulOrb,
  playThunderStrike,
  playWhoosh,
  playWolfHowlSummon,
  setBgmIntensity,
} from "./audio";

export type RelicId = "might" | "haste" | "dragon";
export type GameVariant = "duel" | "survival";
type EnemyKind = "raider" | "brute" | "boss";

export interface HudSnapshot {
  mode: "title" | "playing" | "relic" | "gameover" | "victory";
  variant: GameVariant;
  hp: number;
  maxHp: number;
  posture: number; // 0..100 player guard stress
  soul: number;    // 0..300 (3-Bar Fighting-Game EX/Super Gauge!)
  wave: number;
  duelRound: number;
  playerWins: number;
  bossWins: number;
  score: number;
  kills: number;
  combo: number;
  maxCombo: number;
  comboMoveName: string;
  dragonActive: boolean;
  dragonTimeLeft: number;
  dragonSkillName: string;
  rushCooldownFrac: number;
  dashCooldownFrac: number;
  parryCooldownFrac: number;
  boss: { name: string; hp: number; maxHp: number; posture: number; enraged: boolean; guardBroken: boolean } | null;
  paused: boolean;
  ultBannerVisible: boolean;
  ultBannerSub: string;
  ultBannerTitle: string;
  callout: { text: string; sub: string; tone: "silver" | "cyan" | "crimson" | "gold" } | null;
  waveBanner: { title: string; sub: string; isBoss: boolean } | null;
  relics: { might: number; haste: number; dragon: number };
}

interface WolfAfterimage {
  x: number;
  y: number;
  facing: 1 | -1;
  pose: WolfSpritePose;
  sqX: number;
  sqY: number;
  rot: number;
  shearX: number;
  age: number;
  life: number;
}

interface PhantomFist {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  age: number;
  life: number;
}

interface PunchArcVfx {
  x: number;
  y: number;
  angle: number;
  radius: number;
  age: number;
  life: number;
  heavy: boolean;
  crimson?: boolean;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  age: number;
  life: number;
  color: string;
  kind: "spark" | "dust" | "slash" | "rubble";
  rot?: number;
  vrot?: number;
}

interface SoulOrb {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  soulValue: number;
}

interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  size: number;
  age: number;
  life: number;
  crit?: boolean;
}

interface Shockwave {
  x: number;
  y: number;
  maxR: number;
  age: number;
  life: number;
  tint: 0 | 1 | 2;
  refract: boolean;
}

interface ImpactFlare {
  x: number;
  y: number;
  size: number;
  rot: number;
  age: number;
  life: number;
  tone: VfxTone;
}

interface WindRibbon {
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

interface RoamingTornado {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  scale: number;
  tilt: number;
  crimson: boolean;
  hitTimer: number;
}

interface DimSlash {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  age: number;
  life: number;
  carving: boolean;
  tone: VfxTone;
  hitApplied: boolean;
}

interface SkyMeteor {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  targetY: number;
}

interface SilverLance {
  x: number;
  y: number;
  vx: number;
  vy: number;
  trail: Pt[];
  age: number;
  life: number;
  damage: number;
}

interface BossRuneHazard {
  x: number;
  radius: number;
  age: number;
  telegraphDur: number;
  eruptDur: number;
  damagedPlayer: boolean;
}

interface ShootingStar {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
}

interface AmbientPetal {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  phase: number;
  depth: number;
}

interface Enemy {
  id: number;
  kind: EnemyKind;
  name: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  hp: number;
  maxHp: number;
  posture: number;      // 0..100 Guard Break meter (Sekiro / SF6!)
  guardBrokenTimer: number;
  blockingTimer: number;
  blockCooldown: number;
  scale: number;
  hitFlash: number;
  stunTimer: number;
  attackState: "chase" | "windup" | "strike" | "recover" | "backdash";
  attackPattern: "slash" | "slam" | "runes" | "cyclone";
  stateTimer: number;
  stateDur: number;
  attackCooldown: number;
  hitByAttackId: number;
  stridePhase: number;
  squashX: number;
  squashY: number;
  enraged: boolean;
  dead: boolean;
  deathTimer: number;
}

// Inherited from Axiom AzureDragonPet!
const NECK_BLEND_SEGS = 5;
const WHISKER_NODES = 12;

interface SilverDragonState {
  active: boolean;
  overdrive: boolean;
  phase:
    | "idle"
    | "titlePatrol"
    | "howl"
    | "jawCharge"
    | "breath"
    | "cyclone"
    | "slash"
    | "thunder"
    | "guardian"
    | "ascend";
  elapsed: number;
  phaseElapsed: number;
  x: number;
  y: number;
  angle: number;
  speed: number;
  bellySign: number;
  bellyTarget: 1 | -1;
  charge: number;
  jawCharge: number; // Axiom Beat-1 anticipation suction orb!
  breathPower: number;
  breathHitTimer: number;
  skillTriggered: boolean;
  slashIdx: number;
  meteorTimer: number;
  loopTheta: number;
  guardianLunge: number;
  spine: SpineNode[];
  whiskerA: Pt[];
  whiskerB: Pt[];
  ghosts: Array<{ active: boolean; age: number; life: number; angle: number; bellySign: number; spine: SpineNode[] }>;
  ghostTimer: number;
}

const COMBO_NAMES = [
  "NGÂN QUYỀN",
  "TẢ HỒI XUNG QUYỀN",
  "BẠO VŨ LIÊN HOÀN",
  "THĂNG LONG THƯỢNG CÂU",
  "PHÁ NGUYỆT TRỌNG QUYỀN",
];

const AIR_COMBO_NAMES = ["KHÔNG TRUNG LIÊN KÍCH", "NGÂN NGUYỆT TRẢM", "TOÁI KHÔNG QUYỀN"];

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function comboTier(c: number): number {
  if (c >= 35) return 6;
  if (c >= 24) return 5;
  if (c >= 16) return 4;
  if (c >= 10) return 3;
  if (c >= 6) return 2;
  if (c >= 3) return 1;
  return 0;
}

export class SilverfangGame {
  private glCanvas: HTMLCanvasElement;
  private sceneCanvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private gl: AaaGlCompositor | null;
  private onHud: (snap: HudSnapshot) => void;

  private vw = window.innerWidth;
  private vh = window.innerHeight;
  private dpr = Math.min(window.devicePixelRatio || 1, 2);
  private groundY = 620;

  private bgImg = new Image();
  private assets = new AnimeAssetBank();
  private eyeTrail: Array<{ x: number; y: number; age: number }> = [];
  private stars: Array<{ x: number; y: number; r: number; phase: number; bright: boolean }> = [];
  private petals: AmbientPetal[] = [];
  private shootingStars: ShootingStar[] = [];
  private shootingStarTimer = 2.6;

  private mode: "title" | "playing" | "relic" | "gameover" | "victory" = "title";
  private variant: GameVariant = "duel";
  private paused = false;
  private keys = new Set<string>();
  private rafId = 0;
  private lastTime = 0;
  private time = 0;

  // Duel Mode Round State (Best of 3!)
  private duelRound = 1;
  private playerWins = 0;
  private bossWins = 0;
  private roundIntroTimer = 0;
  private roundEndTimer = 0;

  // AAA Juice, Time-Scale, Dynamic Camera & Post-FX
  private hitStop = 0;
  private slowMoTimer = 0;
  private slowMoFactor = 1.0;
  private camShake = 0;
  private camKickX = 0;
  private camKickY = 0;
  private camLeadX = 0;
  private camZoom = 1.03;
  private camZoomTarget = 1.03;
  private camFocusX = 0;
  private camFocusY = 0;
  private chroma = 0;
  private letterbox = 0;
  private moonPulse = 0;
  private skyFlash = 0;
  private skyFlashX = 640;
  private speedLinesAlpha = 0;
  private stormCloudLevel = 0.3;
  private nextAttackId = 1;
  private nextEnemyId = 1;

  private transientLights: Array<DynamicLight & { age: number; life: number }> = [];
  private callout: { text: string; sub: string; tone: "silver" | "cyan" | "crimson" | "gold"; timer: number } | null = null;
  private waveBanner: { title: string; sub: string; isBoss: boolean; timer: number } | null = null;
  private relics = { might: 0, haste: 0, dragon: 0 };

  // Fighting-Game Input Buffers
  private buf = { punch: 0, jump: 0, dash: 0, rush: 0, parry: 0, ex: 0, summon: 0 };

  private wolf = {
    x: 420,
    y: 620,
    vx: 0,
    vy: 0,
    facing: 1 as 1 | -1,
    hp: 100,
    maxHp: 100,
    posture: 0, // 0..100
    soul: 150,  // 0..300 (3-Bar Fighting-Game EX/Super Gauge! Starts at 1.5 bars!)
    grounded: true,
    coyoteTimer: 0,
    jumpsLeft: 2,
    doubleFlipTimer: 0,
    dashTimer: 0,
    dashCooldown: 0,
    dashPerfectTriggered: false,
    parryTimer: 0,
    parryCooldown: 0,
    parrySuccessFlash: 0,
    holdingGuard: false,
    invulnTimer: 0,
    hitFlash: 0,
    hurtTimer: 0,
    attackTimer: 0,
    attackDur: 0,
    attackId: 0,
    finisherPendingHit: false,
    comboStep: 0,
    airComboStep: 0,
    comboWindow: 0,
    flurryTicksLeft: 0,
    flurryTickTimer: 0,
    rushCooldown: 0,
    isRushAttack: false,
    isAirSlam: false,
    slamLandTimer: 0,
    howlLockTimer: 0,
    runCycle: 0,
    footstepDustTimer: 0,
    sqX: 1,
    sqXv: 0,
    sqY: 1,
    sqYv: 0,
  };

  private dragon: SilverDragonState;
  private enemies: Enemy[] = [];
  private afterimages: WolfAfterimage[] = [];
  private phantomFists: PhantomFist[] = [];
  private punchArcs: PunchArcVfx[] = [];
  private particles: Particle[] = [];
  private soulOrbs: SoulOrb[] = [];
  private texts: FloatingText[] = [];
  private shockwaves: Shockwave[] = [];
  private bolts: FractalBolt[] = [];
  private flares: ImpactFlare[] = [];
  private windRibbons: WindRibbon[] = [];
  private tornadoes: RoamingTornado[] = [];
  private dimSlashes: DimSlash[] = [];
  private meteors: SkyMeteor[] = [];
  private lances: SilverLance[] = [];
  private bossRunes: BossRuneHazard[] = [];

  private wave = 1;
  private waveDelay = 0;
  private score = 0;
  private kills = 0;
  private combo = 0;
  private maxCombo = 0;
  private prevTier = 0;
  private comboTimer = 0;
  private comboMoveName = "NGÂN QUYỀN";
  private sealAlpha = 0;
  private sealX = 0;
  private sealY = 0;
  private hudSyncTimer = 0;

  constructor(
    glCanvas: HTMLCanvasElement,
    fallback2DCanvas: HTMLCanvasElement,
    onHud: (snap: HudSnapshot) => void
  ) {
    this.glCanvas = glCanvas;
    this.onHud = onHud;
    this.gl = createAaaGlCompositor(glCanvas, silverDragonUrl);

    if (this.gl) {
      fallback2DCanvas.style.display = "none";
      this.sceneCanvas = document.createElement("canvas");
    } else {
      glCanvas.style.display = "none";
      this.sceneCanvas = fallback2DCanvas;
    }

    const c = this.sceneCanvas.getContext("2d");
    if (!c) throw new Error("Canvas2D unavailable");
    this.ctx = c;
    this.bgImg.src = arenaBgUrl;

    for (let i = 0; i < 64; i++) {
      this.stars.push({
        x: Math.random(),
        y: Math.random() * 0.48,
        r: 0.7 + Math.random() * 1.7,
        phase: Math.random() * Math.PI * 2,
        bright: Math.random() < 0.25,
      });
    }
    for (let i = 0; i < 38; i++) {
      this.petals.push({
        x: Math.random() * this.vw,
        y: Math.random() * this.vh,
        vx: -26 - Math.random() * 40,
        vy: 15 + Math.random() * 28,
        size: 2.3 + Math.random() * 3.8,
        phase: Math.random() * Math.PI * 2,
        depth: 0.45 + Math.random() * 0.9,
      });
    }

    this.dragon = this.createDragonState();
    this.resize();
    this.enterTitleScene();
    this.bindInputs();
  }

  private createDragonState(): SilverDragonState {
    const spine: SpineNode[] = Array.from({ length: DRAGON_SEGMENTS }, () => ({
      x: 0,
      y: -300,
      angle: 0,
    }));
    const whiskerA: Pt[] = Array.from({ length: WHISKER_NODES }, () => ({ x: 0, y: -300 }));
    const whiskerB: Pt[] = Array.from({ length: WHISKER_NODES }, () => ({ x: 0, y: -300 }));
    const ghosts = Array.from({ length: 4 }, () => ({
      active: false,
      age: 0,
      life: 0.3,
      angle: 0,
      bellySign: 1,
      spine: Array.from({ length: DRAGON_SEGMENTS }, () => ({ x: 0, y: 0, angle: 0 })),
    }));
    return {
      active: false,
      overdrive: false,
      phase: "idle",
      elapsed: 0,
      phaseElapsed: 0,
      x: 0,
      y: -300,
      angle: 0,
      speed: 440,
      bellySign: 1,
      bellyTarget: 1,
      charge: 0,
      jawCharge: 0,
      breathPower: 0,
      breathHitTimer: 0,
      skillTriggered: false,
      slashIdx: -1,
      meteorTimer: 0,
      loopTheta: 0,
      guardianLunge: 0,
      spine,
      whiskerA,
      whiskerB,
      ghosts,
      ghostTimer: 0,
    };
  }

  private dragonLen(): number {
    return Math.max(430, Math.min(540, this.vw * 0.31));
  }

  public resize = () => {
    this.vw = window.innerWidth;
    this.vh = window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pw = Math.max(1, Math.floor(this.vw * this.dpr));
    const ph = Math.max(1, Math.floor(this.vh * this.dpr));
    this.glCanvas.width = pw;
    this.glCanvas.height = ph;
    this.sceneCanvas.width = pw;
    this.sceneCanvas.height = ph;
    this.groundY = Math.round(this.vh * 0.875);
    this.camFocusX = this.vw * 0.5;
    this.camFocusY = this.vh * 0.54;
    if (this.wolf.grounded) this.wolf.y = this.groundY;
  };

  private initDragonSpineAt(x: number, y: number, angle: number) {
    const d = this.dragon;
    const segLen = this.dragonLen() / (DRAGON_SEGMENTS - 1);
    d.x = x;
    d.y = y;
    d.angle = angle;
    d.bellyTarget = Math.cos(angle) >= 0 ? 1 : -1;
    d.bellySign = d.bellyTarget;
    for (let i = 0; i < DRAGON_SEGMENTS; i++) {
      d.spine[i].x = x - Math.cos(angle) * segLen * i;
      d.spine[i].y = y - Math.sin(angle) * segLen * i;
      d.spine[i].angle = angle;
    }
    for (let k = 0; k < WHISKER_NODES; k++) {
      d.whiskerA[k].x = x - Math.cos(angle) * k * 8;
      d.whiskerA[k].y = y - Math.sin(angle) * k * 8;
      d.whiskerB[k].x = x - Math.cos(angle) * k * 8;
      d.whiskerB[k].y = y - Math.sin(angle) * k * 8;
    }
  }

  private enterTitleScene() {
    this.mode = "title";
    this.paused = false;
    setBgmIntensity("title");
    this.wolf.x = this.vw * 0.32;
    this.wolf.y = this.groundY;
    this.wolf.vx = 0;
    this.wolf.vy = 0;
    this.wolf.facing = 1;
    this.wolf.grounded = true;
    this.eyeTrail = [];

    this.dragon.active = true;
    this.dragon.phase = "titlePatrol";
    this.dragon.elapsed = 0;
    this.dragon.phaseElapsed = 0;
    this.dragon.charge = 0.36;
    this.dragon.jawCharge = 0;
    this.initDragonSpineAt(this.vw * 0.65, this.vh * 0.27, Math.PI);

    this.camZoom = 1.03;
    this.camZoomTarget = 1.03;
    this.emitHud();
  }

  public startNewGame = (variant: GameVariant = this.variant) => {
    ensureAdaptiveMusic();
    this.variant = variant;
    this.mode = "playing";
    this.paused = false;
    this.wave = 1;
    this.waveDelay = 0;
    this.duelRound = 1;
    this.playerWins = 0;
    this.bossWins = 0;
    this.roundEndTimer = 0;
    this.score = 0;
    this.kills = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.prevTier = 0;
    this.comboTimer = 0;
    this.relics = { might: 0, haste: 0, dragon: 0 };

    this.clearCombatArena(true);
    if (variant === "duel") {
      setBgmIntensity("boss");
      this.startDuelRound(1);
    } else {
      setBgmIntensity("combat");
      this.spawnWave(1);
    }
    this.emitHud();
  };

  private clearCombatArena(resetSoul: boolean) {
    this.hitStop = 0;
    this.slowMoTimer = 0;
    this.slowMoFactor = 1.0;
    this.camShake = 0;
    this.camKickX = 0;
    this.camKickY = 0;
    this.camLeadX = 0;
    this.camZoomTarget = 1.0;
    this.chroma = 0;
    this.letterbox = 0;
    this.moonPulse = 0.3;
    this.skyFlash = 0.16;
    this.speedLinesAlpha = 0;
    this.sealAlpha = 0;
    this.callout = null;
    this.buf = { punch: 0, jump: 0, dash: 0, rush: 0, parry: 0, ex: 0, summon: 0 };

    const w = this.wolf;
    w.x = Math.max(200, this.vw * 0.28);
    w.y = this.groundY;
    w.vx = 0;
    w.vy = 0;
    w.facing = 1;
    w.hp = w.maxHp;
    w.posture = 0;
    if (resetSoul) w.soul = 150; // 1.5 EX/Super Bars ready on Frame 1!
    else w.soul = Math.max(w.soul, 120);
    w.grounded = true;
    w.coyoteTimer = 0;
    w.jumpsLeft = 2;
    w.doubleFlipTimer = 0;
    w.dashTimer = 0;
    w.dashCooldown = 0;
    w.dashPerfectTriggered = false;
    w.parryTimer = 0;
    w.parryCooldown = 0;
    w.parrySuccessFlash = 0;
    w.holdingGuard = false;
    w.invulnTimer = 0;
    w.hitFlash = 0;
    w.hurtTimer = 0;
    w.attackTimer = 0;
    w.finisherPendingHit = false;
    w.comboStep = 0;
    w.airComboStep = 0;
    w.comboWindow = 0;
    w.flurryTicksLeft = 0;
    w.rushCooldown = 0;
    w.isRushAttack = false;
    w.isAirSlam = false;
    w.slamLandTimer = 0;
    w.howlLockTimer = 0;
    w.sqX = 1;
    w.sqXv = 0;
    w.sqY = 1;
    w.sqYv = 0;
    this.eyeTrail = [];

    if (this.dragon.active && this.dragon.phase === "titlePatrol") {
      this.dragon.phase = "ascend";
      this.dragon.phaseElapsed = 0;
    } else {
      this.dragon = this.createDragonState();
    }

    this.enemies = [];
    this.afterimages = [];
    this.phantomFists = [];
    this.punchArcs = [];
    this.particles = [];
    this.soulOrbs = [];
    this.texts = [];
    this.shockwaves = [];
    this.bolts = [];
    this.flares = [];
    this.windRibbons = [];
    this.tornadoes = [];
    this.dimSlashes = [];
    this.meteors = [];
    this.lances = [];
    this.bossRunes = [];
    this.transientLights = [];
  }

  /** Best-of-3 1v1 Fighting-Game Duel Round Setup (`HIỆP 1 — SẴN SÀNG... CHIẾN!`) */
  private startDuelRound(roundNum: number) {
    this.duelRound = roundNum;
    this.roundIntroTimer = 1.35;
    this.roundEndTimer = 0;
    this.clearCombatArena(roundNum === 1);

    const bossHp = 540 + (roundNum - 1) * 90;
    this.enemies.push({
      id: this.nextEnemyId++,
      kind: "boss",
      name: roundNum === 3 ? "HẮC ÁM MA VƯƠNG · TOÀN LỰC" : "HẮC ÁM MA VƯƠNG",
      x: this.vw * 0.72,
      y: this.groundY,
      vx: 0,
      vy: 0,
      facing: -1,
      hp: bossHp,
      maxHp: bossHp,
      posture: 0,
      guardBrokenTimer: 0,
      blockingTimer: 0,
      blockCooldown: 0.9,
      scale: 1.48,
      hitFlash: 0,
      stunTimer: 0,
      attackState: "chase",
      attackPattern: "slash",
      stateTimer: 0,
      stateDur: 0.5,
      attackCooldown: 0.9,
      hitByAttackId: 0,
      stridePhase: 0,
      squashX: 1,
      squashY: 1,
      enraged: roundNum === 3,
      dead: false,
      deathTimer: 0,
    });

    this.waveBanner = {
      title: roundNum === 3 ? "HIỆP QUYẾT ĐỊNH" : `HIỆP ${roundNum}`,
      sub: "ĐỐI KHÁNG 1v1 · SẴN SÀNG — CHIẾN!",
      isBoss: true,
      timer: 1.65,
    };
    playRoundAnnounce(false);
    setTimeout(() => {
      if (this.mode === "playing" && this.variant === "duel") playRoundAnnounce(true);
    }, 850);
  }

  public selectRelic = (id: RelicId) => {
    if (this.mode !== "relic") return;
    if (id === "might") {
      this.relics.might++;
      this.wolf.hp = this.wolf.maxHp;
      this.showCallout("NGÂN QUYỀN CUỒNG BẠO", "+25% SÁT THƯƠNG · HỒI ĐẦY HP", "silver", 1.7);
    } else if (id === "haste") {
      this.relics.haste++;
      this.wolf.hp = Math.min(this.wolf.maxHp, this.wolf.hp + 45);
      this.showCallout("THẦN TỐC NGUYỆT ẢNH", "-30% HỒI CHIÊU · +14% TỐC CHẠY", "cyan", 1.7);
    } else {
      this.relics.dragon++;
      this.wolf.maxHp += 30;
      this.wolf.hp = Math.min(this.wolf.maxHp, this.wolf.hp + 60);
      this.wolf.soul = Math.min(300, this.wolf.soul + 150);
      this.showCallout("LONG HỒN BẤT DIỆT", "+30 MAX HP · +150% LONG HỒN", "cyan", 1.7);
    }
    playComboTierUp();
    this.mode = "playing";
    this.spawnWave(this.wave + 1);
    this.emitHud();
  };

  public togglePause = () => {
    if (this.mode !== "playing") return;
    this.paused = !this.paused;
    this.emitHud();
  };

  public toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  public start() {
    this.lastTime = performance.now();
    const loop = (now: number) => {
      const realDt = Math.min(0.036, Math.max(0.001, (now - this.lastTime) / 1000));
      this.lastTime = now;
      if (!this.paused) this.update(realDt);
      this.render();
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  public destroy() {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener("resize", this.resize);
  }

  private bindInputs() {
    const targetCanvas = this.gl ? this.glCanvas : this.sceneCanvas;
    window.addEventListener("resize", this.resize);
    window.addEventListener("keydown", (e) => {
      ensureAdaptiveMusic();
      const k = e.key.toLowerCase();
      if ([" ", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(k)) e.preventDefault();
      const fresh = !this.keys.has(k);
      this.keys.add(k);
      if (!fresh) return;

      if (this.mode === "title") {
        if (k === "enter" || k === " " || k === "1") this.startNewGame("duel");
        else if (k === "2") this.startNewGame("survival");
        else if (k === "f") this.toggleFullscreen();
        return;
      }
      if (this.mode === "relic") {
        if (k === "1") this.selectRelic("might");
        else if (k === "2") this.selectRelic("haste");
        else if (k === "3") this.selectRelic("dragon");
        return;
      }
      if (this.mode === "gameover" || this.mode === "victory") {
        if (k === "enter" || k === " ") this.startNewGame(this.variant);
        return;
      }
      if (k === "escape") {
        this.togglePause();
        return;
      }
      if (this.paused) return;

      if (k === "w" || k === "arrowup" || k === " ") this.buf.jump = 0.14;
      else if (k === "j" || k === "z") this.buf.punch = 0.16;
      else if (k === "l" || k === "x") this.buf.rush = 0.16;
      else if (k === "shift" || k === "k" || k === "c") this.buf.dash = 0.14;
      else if (k === "e") this.buf.parry = 0.14;
      else if (k === "u") this.buf.ex = 0.16;
      else if (k === "r" || k === "q") this.buf.summon = 0.18;
      else if (k === "f") this.toggleFullscreen();
    });

    window.addEventListener("keyup", (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener("blur", () => this.keys.clear());

    targetCanvas.addEventListener("pointerdown", (e) => {
      ensureAdaptiveMusic();
      if (this.mode !== "playing" || this.paused) return;
      if (e.button === 0) {
        if (Math.abs(e.clientX - this.wolf.x) > 54 && this.wolf.attackTimer <= 0.08) {
          this.wolf.facing = e.clientX >= this.wolf.x ? 1 : -1;
        }
        this.buf.punch = 0.16;
      } else if (e.button === 2) {
        if (Math.abs(e.clientX - this.wolf.x) > 54) {
          this.wolf.facing = e.clientX >= this.wolf.x ? 1 : -1;
        }
        this.buf.rush = 0.16;
      }
    });
    targetCanvas.addEventListener("contextmenu", (e) => e.preventDefault());
  }

  private addLight(x: number, y: number, radius: number, r: number, g: number, b: number, intensity: number, life: number) {
    this.transientLights.push({ x, y, radius, r, g, b, intensity, age: 0, life });
  }

  private spawnFlare(x: number, y: number, size: number, tone: VfxTone) {
    this.flares.push({ x, y, size, rot: Math.random() * Math.PI, age: 0, life: 0.32, tone });
  }

  private emitDragonSlipstream(x: number, y: number, dirAngle: number, count: number, tone: VfxTone) {
    for (let k = 0; k < count; k++) {
      const perp = dirAngle + Math.PI * 0.5;
      const side = (k % 2 === 0 ? 1 : -1) * (18 + Math.random() * 28);
      const spd = 620 + Math.random() * 260;
      const a = dirAngle + (Math.random() - 0.5) * 0.16;
      this.windRibbons.push({
        x: x + Math.cos(perp) * side,
        y: y + Math.sin(perp) * side,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        len: 120 + Math.random() * 90,
        curve: (Math.random() - 0.5) * 44,
        halfWidth: 4.2 + Math.random() * 2.8,
        age: 0,
        life: 0.34 + Math.random() * 0.16,
        tone,
      });
    }
  }

  private impulseSquash(sx: number, sy: number) {
    this.wolf.sqX = sx;
    this.wolf.sqY = sy;
    this.wolf.sqXv = (sx - 1) * 5;
    this.wolf.sqYv = (sy - 1) * 5;
  }

  private showCallout(text: string, sub: string, tone: "silver" | "cyan" | "crimson" | "gold", dur = 1.2) {
    this.callout = { text, sub, tone, timer: dur };
  }

  public triggerPunchCombo = () => { ensureAdaptiveMusic(); this.buf.punch = 0.16; };
  public triggerLunarRush = () => { ensureAdaptiveMusic(); this.buf.rush = 0.16; };
  public triggerParry = () => { ensureAdaptiveMusic(); this.buf.parry = 0.14; };
  public triggerDash = () => { ensureAdaptiveMusic(); this.buf.dash = 0.14; };
  public triggerExAssist = () => { ensureAdaptiveMusic(); this.buf.ex = 0.16; };
  public triggerDragonSummon = () => { ensureAdaptiveMusic(); this.buf.summon = 0.18; };

  private getDmgMul() { return 1 + this.relics.might * 0.25; }
  private getCdMul() { return Math.pow(0.7, this.relics.haste); }
  private getSoulMul() { return 1 + this.relics.dragon * 0.4; }

  private consumeBuffers() {
    const w = this.wolf;
    if (this.mode !== "playing" || this.roundIntroTimer > 0.25 || this.roundEndTimer > 0) return;

    // 1. Ultimate Silver Dragon Summon (`R` — >=100% Long Hồn; >=200% = OVERDRIVE!)
    if (this.buf.summon > 0 && !this.dragon.active && w.soul >= 100) {
      this.buf.summon = 0;
      this.executeDragonSummon();
      return;
    }

    // 2. EX Roman Cancel + Silver Dragon Quick-Tornado Assist (`U` — costs 35% Long Hồn!)
    // Can cancel ANY animation recovery like Guilty Gear Roman Cancel!
    if (this.buf.ex > 0 && w.soul >= 35 && w.howlLockTimer <= 0) {
      this.buf.ex = 0;
      this.executeExRomanCancel();
      return;
    }

    if (w.howlLockTimer > 0) return;

    // 3. Instant Dash Cancel (`Shift`/`K`)
    if (this.buf.dash > 0 && w.dashCooldown <= 0 && w.dashTimer <= 0) {
      this.buf.dash = 0;
      this.executeDash();
      return;
    }

    // 4. Just Parry (`E`)
    if (this.buf.parry > 0 && w.parryCooldown <= 0 && w.attackTimer <= 0.12 && !w.isAirSlam) {
      this.buf.parry = 0;
      this.executeParry();
      return;
    }

    // 5. Command Normal: `W + J` on ground -> Instant Shoryuken Launcher Uppercut!
    const holdUp = this.keys.has("w") || this.keys.has("arrowup");
    if (this.buf.punch > 0 && holdUp && w.grounded && w.attackTimer <= 0.085) {
      this.buf.punch = 0;
      this.buf.jump = 0;
      this.executeCommandUppercut();
      return;
    }

    // 6. Jump (Coyote Time + Double Jump!)
    if (this.buf.jump > 0 && (w.grounded || w.coyoteTimer > 0 || w.jumpsLeft > 0) && !w.isAirSlam) {
      this.buf.jump = 0;
      this.executeJump();
    }

    // 7. Guard-Breaker Lunar Rush (`L` / Right Click)
    if (this.buf.rush > 0 && w.rushCooldown <= 0 && w.attackTimer <= 0.12 && !w.isAirSlam) {
      this.buf.rush = 0;
      this.executeLunarRush();
      return;
    }

    // 8. Ground 5-Hit / Air 3-Hit / `S + J` Overhead Meteor Slam
    if (this.buf.punch > 0 && w.attackTimer <= 0.085 && w.dashTimer <= 0.05 && !w.isAirSlam) {
      this.buf.punch = 0;
      const holdDown = this.keys.has("s") || this.keys.has("arrowdown");
      if (!w.grounded && holdDown) this.executeAirSlam();
      else if (!w.grounded) this.executeAirComboStep();
      else this.executeGroundComboStep();
    }
  }

  /** Guilty Gear Roman Cancel + Instant WebGL2 Silver Tornado Guard-Breaker (`U`, costs 35% Long Hồn)! */
  private executeExRomanCancel() {
    const w = this.wolf;
    w.soul = Math.max(0, w.soul - 35);
    w.attackTimer = 0;
    w.finisherPendingHit = false;
    w.flurryTicksLeft = 0;
    w.isRushAttack = false;
    w.isAirSlam = false;
    w.invulnTimer = Math.max(w.invulnTimer, 0.35);

    this.slowMoTimer = 0.24;
    this.slowMoFactor = 0.36;
    this.camZoomTarget = 1.075;
    this.chroma = 0.009;
    this.speedLinesAlpha = 0.72;
    playRomanCancel();
    this.addLight(w.x, w.y - 105, 380, 0.96, 0.8, 0.28, 1.15, 0.4);
    this.shockwaves.push({ x: w.x, y: w.y - 100, maxR: 255, age: 0, life: 0.46, tint: 2, refract: true });
    this.showCallout("EX · NGÂN LONG HỦY CHIÊU!", "PHÁ GIÁP · LỐC XOÁY NỐI COMBO", "gold", 1.15);

    // Pop nearby enemies slightly upward & spawn a sweeping Axiom Volumetric WebGL2 Silver Tornado!
    for (const en of this.enemies) {
      if (en.dead) continue;
      if (Math.abs(en.x - w.x) < 220) {
        this.damageEnemy(en, Math.round(18 * this.getDmgMul()), w.facing * 180, -420, 0.65, true, false, true, 32);
      }
    }
    this.tornadoes.push({
      x: w.x + w.facing * 105,
      y: this.groundY - 125,
      vx: w.facing * 310,
      vy: 0,
      age: 0,
      life: 2.2,
      scale: 1.08,
      tilt: w.facing * 0.14,
      crimson: false,
      hitTimer: 0,
    });
    this.emitDragonSlipstream(w.x, w.y - 105, w.facing === 1 ? 0 : Math.PI, 4, "silver");
  }

  private executeCommandUppercut() {
    const w = this.wolf;
    w.comboStep = 4;
    w.attackId = this.nextAttackId++;
    w.attackDur = 0.32;
    w.attackTimer = 0.32;
    w.comboWindow = 0.6;
    this.comboMoveName = "THĂNG LONG THƯỢNG CÂU [HẤT TUNG]";
    w.vy = -515;
    w.vx = w.facing * 240;
    w.grounded = false;
    w.jumpsLeft = 1;
    this.impulseSquash(0.78, 1.28);
    playWhoosh(1.38);
    this.spawnAfterimage();
    const fx = w.x + w.facing * 96;
    const fy = w.y - 140;
    this.punchArcs.push({ x: fx, y: fy, angle: w.facing === 1 ? -1.06 : -2.08, radius: 98, age: 0, life: 0.28, heavy: true });
    this.addLight(fx, fy, 240, 0.45, 0.88, 1.0, 0.9, 0.24);
    this.resolveWolfMeleeHit(4, false, false);
  }

  private executeJump() {
    const w = this.wolf;
    const isFirst = w.grounded || w.coyoteTimer > 0;
    w.vy = isFirst ? -710 : -625;
    w.grounded = false;
    w.coyoteTimer = 0;
    w.jumpsLeft = isFirst ? 1 : Math.max(0, w.jumpsLeft - 1);
    if (!isFirst) w.doubleFlipTimer = 0.34;
    w.attackTimer = Math.min(w.attackTimer, 0.04);
    this.impulseSquash(0.8, 1.24);
    playWhoosh(isFirst ? 1.18 : 1.44);
    this.spawnDustBurst(w.x, w.y, isFirst ? 8 : 11);
    if (!isFirst) {
      this.shockwaves.push({ x: w.x, y: w.y - 12, maxR: 92, age: 0, life: 0.28, tint: 0, refract: false });
    }
  }

  private executeDash() {
    const w = this.wolf;
    const moveL = this.keys.has("a") || this.keys.has("arrowleft");
    const moveR = this.keys.has("d") || this.keys.has("arrowright");
    if (moveR && !moveL) w.facing = 1;
    else if (moveL && !moveR) w.facing = -1;

    w.dashTimer = 0.2;
    w.dashCooldown = 0.44 * this.getCdMul();
    w.dashPerfectTriggered = false;
    w.invulnTimer = Math.max(w.invulnTimer, 0.3);
    w.attackTimer = 0;
    w.finisherPendingHit = false;
    w.flurryTicksLeft = 0;
    w.isRushAttack = false;
    w.isAirSlam = false;
    w.vx = w.facing * 1080;
    w.vy = Math.min(0, w.vy * 0.12);
    this.impulseSquash(1.3, 0.8);
    playDash();
    this.spawnAfterimage();
    this.spawnDustBurst(w.x, w.y, 10);
    this.checkPerfectDodge();
  }

  private checkPerfectDodge() {
    const w = this.wolf;
    if (w.dashPerfectTriggered) return;
    for (const en of this.enemies) {
      if (en.dead) continue;
      const threatening =
        en.attackState === "strike" || (en.attackState === "windup" && en.stateTimer < 0.24);
      if (threatening && Math.abs(en.x - w.x) < 185 * en.scale && Math.abs(en.y - w.y) < 130) {
        this.triggerPerfectDodgeReward(en);
        return;
      }
    }
    for (const hr of this.bossRunes) {
      if (hr.age >= hr.telegraphDur - 0.2 && hr.age < hr.telegraphDur + hr.eruptDur && Math.abs(hr.x - w.x) < hr.radius + 38) {
        this.triggerPerfectDodgeReward(null);
        return;
      }
    }
  }

  private triggerPerfectDodgeReward(en: Enemy | null) {
    const w = this.wolf;
    w.dashPerfectTriggered = true;
    w.invulnTimer = Math.max(w.invulnTimer, 0.72);
    w.soul = Math.min(300, w.soul + 32 * this.getSoulMul());
    this.slowMoTimer = 0.44;
    this.slowMoFactor = 0.24;
    this.camZoomTarget = 1.09;
    this.chroma = 0.009;
    this.skyFlash = Math.max(this.skyFlash, 0.45);
    this.speedLinesAlpha = 0.82;
    playPerfectDodge();
    this.addLight(w.x, w.y - 95, 340, 0.35, 0.92, 1.0, 1.1, 0.45);
    this.shockwaves.push({ x: w.x, y: w.y - 95, maxR: 255, age: 0, life: 0.48, tint: 2, refract: true });
    this.showCallout("LƯỚT TRÁNH HOÀN HẢO!", "+32% LONG HỒN · THỜI GIAN CHẬM", "cyan", 1.28);
    if (en) en.stunTimer = Math.max(en.stunTimer, 0.75);
  }

  private executeParry() {
    const w = this.wolf;
    w.parryTimer = 0.26;
    w.parryCooldown = 0.58 * this.getCdMul();
    w.vx *= 0.25;
    this.impulseSquash(0.92, 1.1);
    playWhoosh(1.55);
    this.shockwaves.push({ x: w.x + w.facing * 26, y: w.y - 96, maxR: 118, age: 0, life: 0.24, tint: 2, refract: false });
  }

  private triggerPerfectParry(attacker: Enemy | null) {
    const w = this.wolf;
    w.parryTimer = 0;
    w.parryCooldown = 0.08;
    w.parrySuccessFlash = 0.38;
    w.invulnTimer = Math.max(w.invulnTimer, 0.78);
    w.hp = Math.min(w.maxHp, w.hp + 12);
    w.posture = Math.max(0, w.posture - 35);
    w.soul = Math.min(300, w.soul + 38 * this.getSoulMul());

    this.hitStop = 0.092;
    this.slowMoTimer = 0.26;
    this.slowMoFactor = 0.32;
    this.camZoomTarget = 1.1;
    this.camShake = Math.max(this.camShake, 11);
    this.chroma = 0.011;
    this.skyFlash = 0.65;
    this.speedLinesAlpha = 0.94;
    playParryClang();
    this.spawnFlare(w.x + w.facing * 42, w.y - 98, 62, "cyan");
    this.addLight(w.x + w.facing * 40, w.y - 98, 420, 0.95, 0.85, 0.35, 1.35, 0.48);
    this.shockwaves.push({ x: w.x + w.facing * 42, y: w.y - 98, maxR: 285, age: 0, life: 0.5, tint: 2, refract: true });
    this.showCallout("PHẢN ĐÒN HOÀN HẢO!", "+12 HP · +38% LONG HỒN · PHÁ THẾ", "gold", 1.38);

    for (const en of this.enemies) {
      if (en.dead) continue;
      if (Math.abs(en.x - w.x) < 245) {
        const dir = en.x >= w.x ? 1 : -1;
        this.damageEnemy(en, Math.round((attacker && en.id === attacker.id ? 34 : 20) * this.getDmgMul()), dir * 430, -215, 1.55, false, true, true, 56);
      }
    }
  }

  private executeGroundComboStep() {
    const w = this.wolf;
    w.isRushAttack = false;
    w.airComboStep = 0;
    w.comboStep = w.comboWindow > 0 ? (w.comboStep % 5) + 1 : 1;
    w.attackId = this.nextAttackId++;
    this.comboMoveName = COMBO_NAMES[w.comboStep - 1];

    const durMap = [0.21, 0.23, 0.42, 0.31, 0.48];
    w.attackDur = durMap[w.comboStep - 1];
    w.attackTimer = w.attackDur;
    w.comboWindow = w.attackDur + 0.58;

    const near = this.findNearestEnemy(310);
    if (near && Math.abs(near.x - w.x) > 14) w.facing = near.x >= w.x ? 1 : -1;

    if (w.comboStep === 5) {
      w.finisherPendingHit = true;
      w.vx = -w.facing * 120;
      this.impulseSquash(0.86, 1.16);
      playWhoosh(0.75);
      this.addLight(w.x - w.facing * 26, w.y - 102, 220, 0.45, 0.85, 1.0, 0.85, 0.24);
      return;
    }

    const lungeSpd = w.comboStep === 4 ? 280 : w.comboStep === 2 ? 410 : 330;
    w.vx = w.facing * lungeSpd;
    if (w.comboStep === 4 && w.grounded) {
      w.vy = -485;
      w.grounded = false;
      w.jumpsLeft = 1;
    }
    this.impulseSquash(w.comboStep === 4 ? 0.8 : 1.24, w.comboStep === 4 ? 1.26 : 0.82);

    playWhoosh(0.84 + w.comboStep * 0.14);
    this.spawnAfterimage();
    this.spawnDustBurst(w.x - w.facing * 22, w.y, 6);

    if (w.comboStep === 3) {
      w.flurryTicksLeft = 4;
      w.flurryTickTimer = 0.068;
      this.spawnPhantomFistBurst(3);
    } else {
      w.flurryTicksLeft = 0;
    }

    const fistX = w.x + w.facing * 102;
    const fistY = w.y - (w.comboStep === 4 ? 138 : w.comboStep === 2 ? 108 : 100);
    const arcAng =
      w.comboStep === 4
        ? w.facing === 1 ? -1.06 : -2.08
        : w.comboStep === 2
          ? w.facing === 1 ? -0.22 : Math.PI + 0.22
          : w.facing === 1 ? 0 : Math.PI;
    this.punchArcs.push({ x: fistX, y: fistY, angle: arcAng, radius: w.comboStep === 4 ? 94 : w.comboStep === 2 ? 76 : 64, age: 0, life: w.comboStep === 4 ? 0.28 : 0.18, heavy: w.comboStep === 4 });
    this.addLight(fistX, fistY, 210, 0.42, 0.85, 1.0, 0.72, 0.18);

    this.resolveWolfMeleeHit(w.comboStep, false, false);
    if (this.dragon.active && this.dragon.phase === "guardian") this.fireDragonGuardianLance();
  }

  private detonateMoonBreakerFinisher() {
    const w = this.wolf;
    w.finisherPendingHit = false;
    w.vx = w.facing * 650;
    this.impulseSquash(1.34, 0.76);
    this.spawnAfterimage();
    this.spawnDustBurst(w.x - w.facing * 32, w.y, 12);

    const fistX = w.x + w.facing * 124;
    const fistY = w.y - 102;
    this.punchArcs.push({ x: fistX, y: fistY, angle: w.facing === 1 ? 0 : Math.PI, radius: 122, age: 0, life: 0.3, heavy: true });
    this.shockwaves.push({ x: fistX + w.facing * 24, y: fistY, maxR: 280, age: 0, life: 0.54, tint: 0, refract: true });
    this.spawnFlare(fistX, fistY, 58, "silver");
    this.addLight(fistX, fistY, 420, 0.52, 0.9, 1.0, 1.35, 0.36);
    this.camZoomTarget = 1.08;
    this.camKickX = w.facing * 20;
    this.camShake = Math.max(this.camShake, 13);
    this.chroma = 0.0095;
    this.skyFlash = Math.max(this.skyFlash, 0.38);
    this.speedLinesAlpha = 0.88;

    // Hit 5 is a Guard-Breaker!
    this.resolveWolfMeleeHit(5, false, true);
    if (this.dragon.active && this.dragon.phase === "guardian") this.fireDragonGuardianLance();
  }

  private executeAirComboStep() {
    const w = this.wolf;
    w.airComboStep = (w.airComboStep % 3) + 1;
    w.comboStep = w.airComboStep === 3 ? 5 : 2;
    w.attackId = this.nextAttackId++;
    w.attackDur = w.airComboStep === 3 ? 0.3 : 0.21;
    w.attackTimer = w.attackDur;
    w.comboWindow = 0.5;
    this.comboMoveName = AIR_COMBO_NAMES[w.airComboStep - 1];

    w.vy = Math.min(w.vy, -205);
    w.vx = w.facing * 250;
    this.impulseSquash(1.2, 0.85);
    playWhoosh(1.25 + w.airComboStep * 0.12);
    this.spawnAfterimage();

    const fx = w.x + w.facing * 100;
    const fy = w.y - 100;
    this.punchArcs.push({ x: fx, y: fy, angle: w.facing === 1 ? (w.airComboStep === 3 ? 0.35 : -0.15) : Math.PI - (w.airComboStep === 3 ? 0.35 : -0.15), radius: w.airComboStep === 3 ? 98 : 72, age: 0, life: 0.21, heavy: w.airComboStep === 3 });
    this.addLight(fx, fy, 220, 0.45, 0.86, 1.0, 0.78, 0.2);
    if (w.airComboStep === 3) this.shockwaves.push({ x: fx, y: fy, maxR: 185, age: 0, life: 0.38, tint: 0, refract: true });
    this.resolveWolfMeleeHit(w.airComboStep === 3 ? 5 : 2, true, w.airComboStep === 3);
    if (this.dragon.active && this.dragon.phase === "guardian") this.fireDragonGuardianLance();
  }

  private executeAirSlam() {
    const w = this.wolf;
    w.isAirSlam = true;
    w.attackId = this.nextAttackId++;
    w.attackTimer = 0.65;
    w.vx = w.facing * 280;
    w.vy = 1420;
    this.comboMoveName = "THIÊN LANG TRỤY KÍCH [PHÁ GIÁP]";
    this.impulseSquash(0.76, 1.38);
    playWhoosh(0.64);
    this.spawnAfterimage();
  }

  private detonateAirSlamImpact() {
    const w = this.wolf;
    w.isAirSlam = false;
    w.attackTimer = 0.14;
    w.slamLandTimer = 0.28;
    this.impulseSquash(1.38, 0.72);
    playAirSlam();
    this.camShake = Math.max(this.camShake, 16);
    this.camKickY = 20;
    this.camZoomTarget = 1.08;
    this.chroma = 0.01;
    this.skyFlash = Math.max(this.skyFlash, 0.38);
    this.speedLinesAlpha = 0.8;
    this.addLight(w.x, this.groundY - 24, 420, 0.48, 0.9, 1.0, 1.3, 0.4);
    this.shockwaves.push({ x: w.x, y: this.groundY - 12, maxR: 300, age: 0, life: 0.56, tint: 0, refract: true });
    this.spawnRubbleBurst(w.x, this.groundY, 18);

    let hits = 0;
    for (const en of this.enemies) {
      if (en.dead) continue;
      if (Math.abs(en.x - w.x) < 270) {
        const dir = en.x >= w.x ? 1 : -1;
        // Overhead Air Slam SHATTERS guards!
        this.damageEnemy(en, Math.round(46 * this.getDmgMul()), dir * 430, -580, 0.7, false, true, true, 48);
        hits++;
      }
    }
    if (hits > 0) this.hitStop = 0.072;
  }

  private spawnPhantomFistBurst(count: number) {
    const w = this.wolf;
    for (let i = 0; i < count; i++) {
      const spread = (Math.random() - 0.5) * 78;
      const spd = 650 + Math.random() * 270;
      const ang = (w.facing === 1 ? 0 : Math.PI) + (Math.random() - 0.5) * 0.28;
      this.phantomFists.push({ x: w.x + w.facing * (48 + Math.random() * 32), y: w.y - 100 + spread, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, angle: ang, age: 0, life: 0.17 + Math.random() * 0.07 });
    }
  }

  private executeLunarRush() {
    const w = this.wolf;
    w.rushCooldown = 1.22 * this.getCdMul();
    w.isRushAttack = true;
    w.attackId = this.nextAttackId++;
    w.attackDur = 0.32;
    w.attackTimer = 0.32;
    w.invulnTimer = Math.max(w.invulnTimer, 0.32);
    w.vx = w.facing * 1200;
    w.vy = 0;
    this.impulseSquash(1.34, 0.78);
    this.comboMoveName = "LANG TRẢO XUNG KÍCH [PHÁ GIÁP]";
    this.camKickX = w.facing * 15;
    this.chroma = 0.006;
    this.addLight(w.x, w.y - 95, 290, 0.45, 0.88, 1.0, 1.0, 0.28);
    playDash();
    playWhoosh(0.68);
    this.spawnAfterimage();
    this.shockwaves.push({ x: w.x, y: w.y - 90, maxR: 170, age: 0, life: 0.38, tint: 2, refract: true });
  }

  /** ULTIMATE: TRIỆU HỒI NGÂN LONG (`R` — >=100% Standard / >=200% OVERDRIVE!) */
  private executeDragonSummon() {
    const w = this.wolf;
    const isOverdrive = w.soul >= 200;
    w.soul = Math.max(0, w.soul - (isOverdrive ? 200 : 100));
    w.howlLockTimer = 0.92;
    w.invulnTimer = 2.4;
    w.attackTimer = 0;
    w.finisherPendingHit = false;
    w.flurryTicksLeft = 0;
    w.isAirSlam = false;
    w.vx = 0;
    this.comboMoveName = isOverdrive ? "OVERDRIVE · NGÂN LONG ĐẠI DIỆT" : "NGÂN LONG GIÁNG THẾ";
    setBgmIntensity("dragon");

    this.sealX = w.x;
    this.sealY = w.y - 12;
    this.sealAlpha = 1.0;
    this.moonPulse = 1.0;
    this.skyFlash = 0.95;
    this.skyFlashX = w.x;
    this.speedLinesAlpha = 0.96;
    this.chroma = 0.012;
    this.camShake = 15;
    this.camZoomTarget = 1.1;

    playWolfHowlSummon();
    this.addLight(w.x, w.y - 110, 520, 0.52, 0.88, 1.0, 1.45, 0.95);
    this.shockwaves.push({ x: w.x, y: w.y - 84, maxR: 340, age: 0, life: 0.8, tint: 0, refract: true });

    // Initialize Silver Dragon gracefully entering from high left/right sky arc (WIDE smooth Axiom entry — zero kink!)
    const enterFromLeft = w.x > this.vw * 0.5;
    const startX = enterFromLeft ? -110 : this.vw + 110;
    const startY = this.vh * 0.16;
    const initAng = enterFromLeft ? 0.28 : Math.PI - 0.28;

    const d = this.dragon;
    d.active = true;
    d.overdrive = isOverdrive;
    d.phase = "howl";
    d.elapsed = 0;
    d.phaseElapsed = 0;
    d.speed = 620;
    d.charge = 1.0;
    d.jawCharge = 0;
    d.breathPower = 0;
    d.breathHitTimer = 0;
    d.skillTriggered = false;
    d.slashIdx = -1;
    d.meteorTimer = 0;
    d.loopTheta = 0;
    d.guardianLunge = 0;
    this.initDragonSpineAt(startX, startY, initAng);
    this.emitHud();
  }

  private fireDragonGuardianLance() {
    const target = this.findNearestEnemy(980);
    const d = this.dragon;
    d.guardianLunge = 1.0;
    const jawX = d.x + Math.cos(d.angle) * 14;
    const jawY = d.y + Math.sin(d.angle) * 14;
    const aim = target ? Math.atan2(target.y - 88 - jawY, target.x - jawX) : this.wolf.facing === 1 ? 0.22 : Math.PI - 0.22;
    const spd = 1040;
    playDragonLance();
    this.spawnFlare(jawX, jawY, 26, "silver");
    this.lances.push({
      x: jawX,
      y: jawY,
      vx: Math.cos(aim) * spd,
      vy: Math.sin(aim) * spd,
      trail: [{ x: jawX, y: jawY }],
      age: 0,
      life: 1.25,
      damage: Math.round(26 * this.getDmgMul()),
    });
  }

  private resolveWolfMeleeHit(step: number, aerial: boolean, guardBreaker: boolean) {
    const w = this.wolf;
    const rangeX = step === 5 ? 236 : step === 4 ? 192 : 178;
    const dmgTable = [16, 22, 11, 29, 54];
    const postureTable = [10, 14, 7, 22, 46];
    const dmg = Math.round(dmgTable[Math.min(4, Math.max(0, step - 1))] * this.getDmgMul());
    const postDmg = postureTable[Math.min(4, Math.max(0, step - 1))];
    let landed = false;

    for (const en of this.enemies) {
      if (en.dead) continue;
      const dx = en.x - w.x;
      const dy = Math.abs(en.y - w.y);
      if (dx * w.facing > -40 && Math.abs(dx) < rangeX && dy < (aerial ? 182 : 158)) {
        const kbX = w.facing * (step === 5 ? 760 : step === 4 ? 160 : 225);
        const kbY = aerial ? -370 : step === 4 ? -645 : step === 5 ? -340 : -125;
        this.damageEnemy(en, dmg, kbX, kbY, step >= 4 ? 0.58 : 0.3, false, step >= 4, guardBreaker, postDmg);
        landed = true;
      }
    }

    if (landed) {
      playPunchHit(step);
      this.hitStop = Math.max(this.hitStop, step === 5 ? 0.082 : step === 4 ? 0.052 : 0.025);
      this.camKickX += w.facing * (step === 5 ? 18 : step === 4 ? 9 : 5);
      this.camShake = Math.max(this.camShake, step === 5 ? 13 : step === 4 ? 7 : 4);
    }
  }

  /**
   * FULL FIGHTING-GAME HIT RESOLUTION:
   * Checks Active Enemy Guard (BLOCK vs GUARD-BREAKER), COUNTER HIT (during windup),
   * PUNISH COUNTER (during recover), POSTURE CRUSH (PHÁ THẾ 1.75×!), & Boss Enrage!
   */
  private damageEnemy(
    en: Enemy,
    amount: number,
    kbX: number,
    kbY: number,
    stun: number,
    fromDragon: boolean,
    isCrit = false,
    guardBreaker = false,
    postureDamage = 14
  ) {
    if (en.dead) return;

    // 1. Check Enemy Active Guard (Brutes & Duel Boss can BLOCK light jabs!)
    if (!fromDragon && !guardBreaker && en.blockingTimer > 0 && en.guardBrokenTimer <= 0 && en.stunTimer <= 0) {
      const chip = Math.max(2, Math.round(amount * 0.2));
      en.hp = Math.max(1, en.hp - chip);
      en.posture = Math.min(100, en.posture + postureDamage * 0.85);
      en.vx = (kbX >= 0 ? 1 : -1) * 140;
      playGuardBlock();
      this.spawnFlare(en.x - en.facing * 24, en.y - 115 * en.scale, 30, "silver");
      this.texts.push({ x: en.x, y: en.y - 165 * en.scale, vy: -75, text: "ĐỠ ĐÒN!", color: "#cbd5e1", size: 17, age: 0, life: 0.62 });
      if (en.posture >= 100) this.triggerEnemyGuardCrush(en);
      return;
    }

    // 2. Fighting-Game COUNTER HIT (during windup) & PUNISH COUNTER (during recover)!
    let finalDmg = amount;
    let finalPosture = postureDamage;
    let bonusLaunch = 1.0;

    if (!fromDragon && en.guardBrokenTimer > 0) {
      finalDmg = Math.round(finalDmg * 1.75);
      isCrit = true;
    } else if (!fromDragon && en.attackState === "windup") {
      // COUNTER HIT!
      finalDmg = Math.round(finalDmg * 1.32);
      finalPosture = Math.round(finalPosture * 1.6);
      bonusLaunch = 1.25;
      isCrit = true;
      this.hitStop = Math.max(this.hitStop, 0.062);
      this.spawnFlare(en.x, en.y - 110 * en.scale, 52, "cyan");
      this.showCallout("COUNTER HIT!", "+32% SÁT THƯƠNG · NGẮT ĐÒN ĐỊCH", "gold", 0.95);
    } else if (!fromDragon && en.attackState === "recover") {
      // PUNISH COUNTER!
      finalDmg = Math.round(finalDmg * 1.25);
      finalPosture = Math.round(finalPosture * 2.0);
      bonusLaunch = 1.3;
      isCrit = true;
      this.showCallout("PUNISH COUNTER!", "TRỪNG PHẠT HỞ SƯỜN · PHÁ THẾ X2", "cyan", 1.0);
    }

    // Guard-Breaker smashing a blocking enemy shatters double posture!
    if (guardBreaker && en.blockingTimer > 0) {
      en.blockingTimer = 0;
      finalPosture *= 2.1;
      this.showCallout("PHÁ GIÁP!", "XUYÊN THỦNG PHÒNG THỦ ĐỊCH", "gold", 0.95);
    }

    en.hp = Math.max(0, en.hp - finalDmg);
    en.hitFlash = 1.0;
    en.squashX = 0.78;
    en.squashY = 1.24;

    if (en.guardBrokenTimer <= 0 && (en.kind === "boss" || en.kind === "brute")) {
      en.posture = Math.min(100, en.posture + finalPosture);
      if (en.posture >= 100 && en.hp > 0) {
        this.triggerEnemyGuardCrush(en);
      }
    }

    const kbMul = en.kind === "boss" && en.guardBrokenTimer <= 0 ? 0.3 : en.kind === "brute" ? 0.62 : 1.0;
    en.stunTimer = Math.max(en.stunTimer, en.kind === "boss" && en.guardBrokenTimer <= 0 ? stun * 0.42 : stun);
    en.vx = kbX * kbMul;
    en.vy = Math.min(en.vy, kbY * kbMul * bonusLaunch);
    if (en.kind !== "boss" || en.guardBrokenTimer > 0) en.attackState = "chase";

    // Boss Phase 2 Enrage at 50% HP!
    if (en.kind === "boss" && !en.enraged && en.hp > 0 && en.hp <= en.maxHp * 0.5) {
      en.enraged = true;
      playBossRoar();
      this.camShake = Math.max(this.camShake, 14);
      this.chroma = 0.01;
      this.addLight(en.x, en.y - 120, 440, 1.0, 0.16, 0.32, 1.4, 0.6);
      this.shockwaves.push({ x: en.x, y: en.y - 110, maxR: 320, age: 0, life: 0.6, tint: 1, refract: true });
      this.showCallout("MA VƯƠNG CUỒNG NỘ!", "GIAI ĐOẠN 2 · DỊCH CHUYỂN & BÃO HẮC ÁM", "crimson", 1.7);
    }

    this.combo++;
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;
    this.comboTimer = 3.3;
    const tier = comboTier(this.combo);
    if (tier > this.prevTier && tier >= 4) playComboTierUp();
    this.prevTier = tier;

    this.score += finalDmg * (1 + Math.min(6, Math.floor(this.combo / 7)));
    if (!fromDragon) {
      this.wolf.soul = Math.min(300, this.wolf.soul + (finalDmg >= 30 ? 12 : 7) * this.getSoulMul());
    }

    const hx = en.x + (Math.random() - 0.5) * 32;
    const hy = en.y - 102 * en.scale + (Math.random() - 0.5) * 26;
    this.texts.push({
      x: hx,
      y: hy,
      vy: -110,
      text: fromDragon ? `★ ${finalDmg}` : isCrit ? `${finalDmg}!` : `${finalDmg}`,
      color: fromDragon ? "#e0f2fe" : isCrit ? "#fde047" : "#f8fafc",
      size: fromDragon ? 26 : isCrit ? 28 : 19,
      age: 0,
      life: 0.78,
      crit: isCrit || fromDragon,
    });
    for (let i = 0; i < (fromDragon || isCrit ? 12 : 7); i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 165 + Math.random() * 390;
      this.particles.push({
        x: hx,
        y: hy,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 45,
        size: 3 + Math.random() * 4.8,
        age: 0,
        life: 0.34 + Math.random() * 0.28,
        color: fromDragon ? "#e0f2fe" : isCrit ? "#fde047" : "#bae6fd",
        kind: i % 3 === 0 ? "slash" : "spark",
      });
    }

    if (en.hp <= 0) {
      en.dead = true;
      en.deathTimer = 0.65;
      this.kills++;
      this.score += en.kind === "boss" ? 1800 : en.kind === "brute" ? 380 : 165;
      playEnemyKo();
      this.addLight(en.x, en.y - 90, 360, 1.0, 0.25, 0.42, 1.2, 0.48);

      const orbCount = en.kind === "boss" ? 6 : en.kind === "brute" ? 3 : 2;
      for (let k = 0; k < orbCount; k++) {
        this.soulOrbs.push({ x: en.x, y: en.y - 80 * en.scale, vx: (Math.random() - 0.5) * 320, vy: -240 - Math.random() * 240, age: 0, soulValue: (en.kind === "boss" ? 12 : 7) * this.getSoulMul() });
      }

      if (en.kind === "boss") {
        this.slowMoTimer = 0.72;
        this.slowMoFactor = 0.2;
        this.camZoomTarget = 1.12;
        this.chroma = 0.013;
        this.speedLinesAlpha = 0.98;
        this.skyFlash = 0.9;
        if (this.variant === "duel") {
          this.playerWins++;
          this.roundEndTimer = 2.0;
          const isPerfect = this.wolf.hp >= this.wolf.maxHp;
          this.showCallout(isPerfect ? "HOÀN HẢO · K.O.!" : "K.O.!", this.playerWins >= 2 ? "SILVERFANG ĐĂNG QUANG VÔ ĐỊCH!" : `TỈ SỐ ${this.playerWins} – ${this.bossWins}`, "gold", 2.0);
        } else {
          this.showCallout("TRẢM MA VƯƠNG!", "+1,800 ĐIỂM · CHỌN ẤN KÝ NÂNG CẤP", "crimson", 1.85);
        }
      }
      this.shockwaves.push({ x: en.x, y: en.y - 84 * en.scale, maxR: en.kind === "boss" ? 350 : 155, age: 0, life: 0.52, tint: 1, refract: en.kind === "boss" });
    }
  }

  private triggerEnemyGuardCrush(en: Enemy) {
    en.posture = 0;
    en.blockingTimer = 0;
    en.guardBrokenTimer = 2.65;
    en.stunTimer = 2.65;
    en.attackState = "chase";
    playGuardCrush();
    this.hitStop = 0.095;
    this.slowMoTimer = 0.3;
    this.slowMoFactor = 0.3;
    this.camZoomTarget = 1.09;
    this.chroma = 0.011;
    this.spawnFlare(en.x, en.y - 115 * en.scale, 68, "cyan");
    this.shockwaves.push({ x: en.x, y: en.y - 115 * en.scale, maxR: 280, age: 0, life: 0.52, tint: 2, refract: true });
    this.showCallout("PHÁ THẾ · GUARD CRUSH!", "SÁT THƯƠNG CHÍ MẠNG 1.75× TRONG 2.6s!", "gold", 1.5);
  }

  private spawnWave(waveNum: number) {
    this.wave = waveNum;
    const isBossWave = waveNum % 3 === 0;
    const count = isBossWave ? 2 : Math.min(7, 3 + waveNum);
    if (!this.dragon.active) setBgmIntensity(isBossWave ? "boss" : "combat");

    this.waveBanner = {
      title: isBossWave ? `ĐỢT ${waveNum} · HẮC ÁM MA VƯƠNG` : `ĐỢT ${waveNum}`,
      sub: isBossWave
        ? "BOSS ĐẠI CHIẾN — DÙNG LANG TRẢO [L] HOẶC EX [U] ĐỂ PHÁ THẾ"
        : waveNum === 1
          ? "NGUYỆT QUANG THÁNH ĐIỆN · KHỞI CHIẾN"
          : "LÀN SÓNG ÁM ẢNH ĐANG TRÀN TỚI",
      isBoss: isBossWave,
      timer: 2.4,
    };

    for (let i = 0; i < count; i++) {
      const fromRight = i % 2 === 0;
      const sx = fromRight ? this.vw + 70 + i * 95 : -70 - i * 95;
      const isBrute = !isBossWave && i === count - 1 && waveNum >= 2;
      const maxHp = isBrute ? 175 + waveNum * 28 : 80 + waveNum * 18;
      this.enemies.push({
        id: this.nextEnemyId++,
        kind: isBrute ? "brute" : "raider",
        name: isBrute ? "Thiết Giáp Ma Quỷ" : "Ám Ảnh Kiếm Quỷ",
        x: sx,
        y: this.groundY,
        vx: 0,
        vy: 0,
        facing: fromRight ? -1 : 1,
        hp: maxHp,
        maxHp,
        posture: 0,
        guardBrokenTimer: 0,
        blockingTimer: 0,
        blockCooldown: 1.5,
        scale: isBrute ? 1.2 : 0.96,
        hitFlash: 0,
        stunTimer: 0,
        attackState: "chase",
        attackPattern: isBrute ? "slam" : "slash",
        stateTimer: 0,
        stateDur: 0.44,
        attackCooldown: 0.75 + Math.random() * 0.9,
        hitByAttackId: 0,
        stridePhase: Math.random() * Math.PI * 2,
        squashX: 1,
        squashY: 1,
        enraged: false,
        dead: false,
        deathTimer: 0,
      });
    }

    if (isBossWave) {
      const bossHp = 480 + waveNum * 95;
      playBossRoar();
      this.camShake = Math.max(this.camShake, 11);
      this.enemies.push({
        id: this.nextEnemyId++,
        kind: "boss",
        name: waveNum === 3 ? "HẮC ÁM MA VƯƠNG" : `MA TƯỚNG ĐỢT ${waveNum}`,
        x: this.vw + 135,
        y: this.groundY,
        vx: 0,
        vy: 0,
        facing: -1,
        hp: bossHp,
        maxHp: bossHp,
        posture: 0,
        guardBrokenTimer: 0,
        blockingTimer: 0,
        blockCooldown: 1.2,
        scale: 1.48,
        hitFlash: 0,
        stunTimer: 0,
        attackState: "chase",
        attackPattern: "slash",
        stateTimer: 0,
        stateDur: 0.56,
        attackCooldown: 1.1,
        hitByAttackId: 0,
        stridePhase: 0,
        squashX: 1,
        squashY: 1,
        enraged: false,
        dead: false,
        deathTimer: 0,
      });
    }

    if (waveNum > 1) {
      this.wolf.hp = Math.min(this.wolf.maxHp, this.wolf.hp + 25);
      this.texts.push({ x: this.wolf.x, y: this.wolf.y - 175, vy: -55, text: `ĐỢT ${waveNum} · +25 HP`, color: "#7dd3fc", size: 21, age: 0, life: 1.4, crit: true });
    }
  }

  private findNearestEnemy(maxDist: number): Enemy | null {
    let best: Enemy | null = null;
    let bestD = maxDist;
    for (const en of this.enemies) {
      if (en.dead) continue;
      const d = Math.hypot(en.x - this.wolf.x, en.y - this.wolf.y);
      if (d < bestD) { bestD = d; best = en; }
    }
    return best;
  }

  private computeWolfPoseInfo() {
    const w = this.wolf;
    if (this.mode === "title") {
      return { pose: "idle" as WolfSpritePose, targetH: 234, pivotX: 0.48, rot: 0, shearX: 0, breathAmp: 4.5, waveAmp: 2.2 };
    }
    if (w.howlLockTimer > 0) {
      return { pose: "howl" as WolfSpritePose, targetH: 248, pivotX: 0.48, rot: -0.05 * w.facing, shearX: -8, breathAmp: 5.5, waveAmp: 3.6 };
    }
    if (w.hurtTimer > 0) {
      return { pose: "idle" as WolfSpritePose, targetH: 224, pivotX: 0.48, rot: -0.18 * w.facing, shearX: -14, breathAmp: 0, waveAmp: 0 };
    }
    if (w.isAirSlam) {
      return { pose: "run" as WolfSpritePose, targetH: 214, pivotX: 0.48, rot: 0.56 * w.facing, shearX: 16, breathAmp: 0, waveAmp: 2.5 };
    }
    if (w.slamLandTimer > 0) {
      return { pose: "punch" as WolfSpritePose, targetH: 200, pivotX: 0.38, rot: 0.28 * w.facing, shearX: 16, breathAmp: 0, waveAmp: 1.5 };
    }
    if (w.parryTimer > 0 || w.parrySuccessFlash > 0 || w.holdingGuard) {
      return { pose: "idle" as WolfSpritePose, targetH: 224, pivotX: 0.48, rot: -0.08 * w.facing, shearX: -8, breathAmp: 2, waveAmp: 1.2 };
    }
    if (w.dashTimer > 0) {
      return { pose: "run" as WolfSpritePose, targetH: 214, pivotX: 0.46, rot: 0.14 * w.facing, shearX: 24, breathAmp: 0, waveAmp: 3.0 };
    }
    if (w.attackTimer > 0) {
      const prog = 1 - Math.max(0, w.attackTimer / Math.max(0.01, w.attackDur));
      if (w.isRushAttack) return { pose: "punch" as WolfSpritePose, targetH: 218, pivotX: 0.36, rot: 0.1 * w.facing, shearX: 26, breathAmp: 0, waveAmp: 2.8 };
      if (!w.grounded && w.airComboStep > 0) {
        return { pose: (w.airComboStep === 2 ? "run" : "punch") as WolfSpritePose, targetH: 218, pivotX: 0.4, rot: (w.airComboStep === 3 ? 0.22 : -0.18) * w.facing, shearX: 18, breathAmp: 0, waveAmp: 2.0 };
      }
      if (w.comboStep === 5 && w.finisherPendingHit) return { pose: "idle" as WolfSpritePose, targetH: 220, pivotX: 0.5, rot: -0.16 * w.facing, shearX: -18, breathAmp: 0, waveAmp: 3.2 };
      if (w.comboStep === 5) return { pose: "punch" as WolfSpritePose, targetH: 236, pivotX: 0.34, rot: 0.08 * w.facing, shearX: 26, breathAmp: 0, waveAmp: 3.2 };
      if (w.comboStep === 4) return { pose: "punch" as WolfSpritePose, targetH: 224, pivotX: 0.39, rot: -0.46 * w.facing, shearX: 14, breathAmp: 0, waveAmp: 2.5 };
      if (w.comboStep === 3) {
        const jit = Math.sin(this.time * 68) * 0.07;
        return { pose: "punch" as WolfSpritePose, targetH: 216, pivotX: 0.37, rot: jit * w.facing, shearX: 18 + Math.cos(this.time * 68) * 6, breathAmp: 0, waveAmp: 3.0 };
      }
      if (w.comboStep === 2) return { pose: "punch" as WolfSpritePose, targetH: 216, pivotX: 0.36, rot: 0.14 * w.facing, shearX: 22 * (1 - prog * 0.4), breathAmp: 0, waveAmp: 2.0 };
      return { pose: "punch" as WolfSpritePose, targetH: 214, pivotX: 0.38, rot: 0.04 * w.facing, shearX: 14 * (1 - prog * 0.4), breathAmp: 0, waveAmp: 1.4 };
    }
    if (!w.grounded) {
      if (w.doubleFlipTimer > 0) {
        const flipProg = 1 - w.doubleFlipTimer / 0.34;
        return { pose: "run" as WolfSpritePose, targetH: 212, pivotX: 0.48, rot: flipProg * Math.PI * 2 * w.facing, shearX: 8, breathAmp: 0, waveAmp: 2.0 };
      }
      return { pose: "run" as WolfSpritePose, targetH: 216, pivotX: 0.48, rot: (w.vy < 0 ? -0.14 : 0.12) * w.facing, shearX: 10, breathAmp: 0, waveAmp: 2.2 };
    }
    if (Math.abs(w.vx) > 38) {
      const stride = Math.sin(w.runCycle);
      return { pose: "run" as WolfSpritePose, targetH: 214, pivotX: 0.46, rot: (0.04 + stride * 0.04) * w.facing, shearX: 12 + stride * 5, breathAmp: 0, waveAmp: 2.8 };
    }
    return { pose: "idle" as WolfSpritePose, targetH: 228, pivotX: 0.48, rot: 0, shearX: 0, breathAmp: 4.2, waveAmp: 1.8 };
  }

  private spawnAfterimage() {
    const info = this.computeWolfPoseInfo();
    this.afterimages.push({ x: this.wolf.x, y: this.wolf.y, facing: this.wolf.facing, pose: info.pose, sqX: this.wolf.sqX, sqY: this.wolf.sqY, rot: info.rot, shearX: info.shearX, age: 0, life: 0.24 });
  }

  private spawnDustBurst(x: number, y: number, cnt: number) {
    for (let i = 0; i < cnt; i++) {
      this.particles.push({ x: x + (Math.random() - 0.5) * 44, y: y - 4, vx: (Math.random() - 0.5) * 200, vy: -28 - Math.random() * 90, size: 5 + Math.random() * 10, age: 0, life: 0.36 + Math.random() * 0.28, color: "rgba(186, 224, 255, 0.45)", kind: "dust" });
    }
  }

  private spawnRubbleBurst(x: number, y: number, cnt: number) {
    for (let i = 0; i < cnt; i++) {
      this.particles.push({ x: x + (Math.random() - 0.5) * 76, y: y - 4, vx: (Math.random() - 0.5) * 420, vy: -240 - Math.random() * 380, size: 4 + Math.random() * 6.5, age: 0, life: 0.72 + Math.random() * 0.4, color: i % 2 === 0 ? "#475569" : "#94a3b8", kind: "rubble", rot: Math.random() * Math.PI * 2, vrot: (Math.random() - 0.5) * 14 });
    }
  }

  private spawnSkyThunder(tx: number, ty: number, tone: VfxTone = "silver") {
    const topX = Math.max(60, Math.min(this.vw - 60, tx + (Math.random() - 0.5) * 120));
    const bolt: FractalBolt = { active: false, age: 0, life: 0.38, main: [], branches: [], width: 3.8, tone, master: true, seed: 0 };
    populateFractalBolt(bolt, topX, -14, tx, ty, 3.8, tone, true);
    this.bolts.push(bolt);
    this.skyFlash = Math.max(this.skyFlash, 0.82);
    this.skyFlashX = topX;
    this.chroma = Math.max(this.chroma, 0.0085);
    this.camShake = Math.max(this.camShake, 10);
    this.spawnFlare(tx, ty, 62, tone);
    this.addLight(tx, ty, 450, 0.65, 0.92, 1.0, 1.45, 0.44);
    this.shockwaves.push({ x: tx, y: ty, maxR: 215, age: 0, life: 0.55, tint: tone === "crimson" ? 1 : 0, refract: true });
    this.spawnRubbleBurst(tx, this.groundY, 5);
  }

  private update(realDt: number) {
    this.buf.punch = Math.max(0, this.buf.punch - realDt);
    this.buf.jump = Math.max(0, this.buf.jump - realDt);
    this.buf.dash = Math.max(0, this.buf.dash - realDt);
    this.buf.rush = Math.max(0, this.buf.rush - realDt);
    this.buf.parry = Math.max(0, this.buf.parry - realDt);
    this.buf.ex = Math.max(0, this.buf.ex - realDt);
    this.buf.summon = Math.max(0, this.buf.summon - realDt);

    this.camShake *= Math.pow(0.00018, realDt);
    if (this.camShake < 0.15) this.camShake = 0;
    this.camKickX *= Math.pow(0.0005, realDt);
    this.camKickY *= Math.pow(0.0005, realDt);
    this.camZoom += (this.camZoomTarget - this.camZoom) * Math.min(1, realDt * 8.5);
    const baseZoom = this.mode === "title" ? 1.03 : 1.0;
    this.camZoomTarget += (baseZoom - this.camZoomTarget) * Math.min(1, realDt * 4.2);

    this.chroma *= Math.pow(0.0008, realDt);
    if (this.chroma < 0.0003) this.chroma = 0;
    const wantLetterbox =
      this.dragon.active && (this.dragon.phase === "howl" || this.dragon.phase === "jawCharge" || this.dragon.phase === "breath")
        ? 0.064
        : 0;
    this.letterbox += (wantLetterbox - this.letterbox) * Math.min(1, realDt * 6.5);

    this.skyFlash = Math.max(0, this.skyFlash - realDt * 2.4);
    this.speedLinesAlpha = Math.max(0, this.speedLinesAlpha - realDt * 2.4);
    this.moonPulse = Math.max(0, this.moonPulse - realDt * 0.6);

    const wantStorm =
      this.dragon.active && this.dragon.phase !== "titlePatrol"
        ? 0.96
        : this.enemies.some((e) => e.kind === "boss" && !e.dead)
          ? 0.56
          : 0.24;
    this.stormCloudLevel += (wantStorm - this.stormCloudLevel) * Math.min(1, realDt * 2.2);

    if (this.callout) {
      this.callout.timer -= realDt;
      if (this.callout.timer <= 0) this.callout = null;
    }
    if (this.waveBanner) {
      this.waveBanner.timer -= realDt;
      if (this.waveBanner.timer <= 0) this.waveBanner = null;
    }

    if (this.slowMoTimer > 0) {
      this.slowMoTimer -= realDt;
      if (this.slowMoTimer <= 0) this.slowMoFactor = 1.0;
    } else {
      this.slowMoFactor += (1.0 - this.slowMoFactor) * Math.min(1, realDt * 12);
    }

    if (this.hitStop > 0) {
      this.hitStop -= realDt;
      return;
    }

    const dt = realDt * this.slowMoFactor;
    this.time += dt;
    this.sealAlpha = Math.max(0, this.sealAlpha - dt * (this.dragon.phase === "howl" ? 0.14 : 0.95));
    this.updateAtmosphere(dt);

    for (let i = this.transientLights.length - 1; i >= 0; i--) {
      this.transientLights[i].age += realDt;
      if (this.transientLights[i].age >= this.transientLights[i].life) this.transientLights.splice(i, 1);
    }

    if (this.mode === "title") {
      this.updateDragon(dt);
      return;
    }
    if (this.mode !== "playing") return;

    if (this.roundIntroTimer > 0) {
      this.roundIntroTimer -= realDt;
    }
    if (this.roundEndTimer > 0) {
      this.roundEndTimer -= realDt;
      if (this.roundEndTimer <= 0) {
        if (this.playerWins >= 2) {
          this.mode = "victory";
          setBgmIntensity("title");
          this.emitHud();
          return;
        } else if (this.bossWins >= 2) {
          this.mode = "gameover";
          setBgmIntensity("title");
          this.emitHud();
          return;
        } else {
          this.startDuelRound(this.duelRound + 1);
        }
      }
    }

    this.consumeBuffers();
    this.updateWolf(dt);
    this.updateDragon(dt);
    this.updateEnemies(dt);
    this.updateBossRunes(dt);
    this.updateVfx(dt);

    const fast = Math.hypot(this.wolf.vx, this.wolf.vy) > 360 || this.wolf.attackTimer > 0 || this.wolf.howlLockTimer > 0 || (this.dragon.active && this.dragon.phase !== "titlePatrol");
    if (fast) {
      this.eyeTrail.push({ x: this.wolf.x + this.wolf.facing * 26, y: this.wolf.y - 166, age: 0 });
      if (this.eyeTrail.length > 14) this.eyeTrail.shift();
    }
    for (let i = this.eyeTrail.length - 1; i >= 0; i--) {
      this.eyeTrail[i].age += dt;
      if (this.eyeTrail[i].age > 0.24) this.eyeTrail.splice(i, 1);
    }

    const desiredLead = (this.vw * 0.5 - this.wolf.x) * 0.068;
    this.camLeadX += (desiredLead - this.camLeadX) * Math.min(1, realDt * 5.5);
    this.camFocusX += (this.wolf.x * 0.45 + this.vw * 0.5 * 0.55 - this.camFocusX) * Math.min(1, realDt * 6);
    this.camFocusY += (this.groundY - 135 - this.camFocusY) * Math.min(1, realDt * 6);

    // Survival Wave Progression
    if (this.variant === "survival") {
      const living = this.enemies.some((e) => !e.dead);
      if (!living && this.enemies.length === 0) {
        this.waveDelay += dt;
        if (this.waveDelay >= 1.15) {
          this.waveDelay = 0;
          if (this.wave % 3 === 0) {
            this.mode = "relic";
            this.emitHud();
          } else {
            this.spawnWave(this.wave + 1);
          }
        }
      }
    }

    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.combo = 0;
        this.prevTier = 0;
      }
    }

    this.hudSyncTimer += realDt;
    if (this.hudSyncTimer >= 0.045) {
      this.hudSyncTimer = 0;
      this.emitHud();
    }
  }

  private updateAtmosphere(dt: number) {
    const windMul = this.dragon.active && this.dragon.phase !== "titlePatrol" ? 2.6 : 1.0;
    for (const p of this.petals) {
      p.phase += dt * 2.4;
      p.x += (p.vx * windMul + Math.sin(p.phase) * 18) * p.depth * dt;
      p.y += (p.vy + Math.cos(p.phase * 0.8) * 9) * p.depth * dt;
      if (p.x < -30) p.x = this.vw + 30;
      if (p.y > this.vh + 20) { p.y = -20; p.x = Math.random() * this.vw * 1.15; }
    }
    this.shootingStarTimer -= dt;
    if (this.shootingStarTimer <= 0) {
      this.shootingStarTimer = 3.0 + Math.random() * 5.0;
      this.shootingStars.push({ x: this.vw * (0.25 + Math.random() * 0.7), y: this.vh * (0.04 + Math.random() * 0.24), vx: -500 - Math.random() * 260, vy: 155 + Math.random() * 110, age: 0, life: 0.65 + Math.random() * 0.35 });
    }
    for (let i = this.shootingStars.length - 1; i >= 0; i--) {
      const st = this.shootingStars[i];
      st.age += dt;
      st.x += st.vx * dt;
      st.y += st.vy * dt;
      if (st.age >= st.life) this.shootingStars.splice(i, 1);
    }
  }

  private updateWolf(dt: number) {
    const w = this.wolf;
    w.dashCooldown = Math.max(0, w.dashCooldown - dt);
    w.rushCooldown = Math.max(0, w.rushCooldown - dt);
    w.parryCooldown = Math.max(0, w.parryCooldown - dt);
    w.parryTimer = Math.max(0, w.parryTimer - dt);
    w.parrySuccessFlash = Math.max(0, w.parrySuccessFlash - dt);
    w.holdingGuard = this.keys.has("e") && w.attackTimer <= 0 && w.dashTimer <= 0 && w.grounded && w.howlLockTimer <= 0;
    w.invulnTimer = Math.max(0, w.invulnTimer - dt);
    w.hitFlash = Math.max(0, w.hitFlash - dt * 4.2);
    w.hurtTimer = Math.max(0, w.hurtTimer - dt);
    w.doubleFlipTimer = Math.max(0, w.doubleFlipTimer - dt);
    w.slamLandTimer = Math.max(0, w.slamLandTimer - dt);
    w.comboWindow = Math.max(0, w.comboWindow - dt);
    w.howlLockTimer = Math.max(0, w.howlLockTimer - dt);
    w.coyoteTimer = Math.max(0, w.coyoteTimer - dt);
    w.posture = Math.max(0, w.posture - dt * 16);

    const k = 285;
    const damp = 21;
    w.sqXv += ((1 - w.sqX) * k - w.sqXv * damp) * dt;
    w.sqYv += ((1 - w.sqY) * k - w.sqYv * damp) * dt;
    w.sqX += w.sqXv * dt;
    w.sqY += w.sqYv * dt;

    if (this.enemies.some((e) => !e.dead)) {
      w.soul = Math.min(300, w.soul + dt * 3.0 * this.getSoulMul());
    }

    if (w.finisherPendingHit && w.attackTimer > 0) {
      const prog = 1 - w.attackTimer / Math.max(0.01, w.attackDur);
      if (prog >= 0.22) this.detonateMoonBreakerFinisher();
    }

    if (w.flurryTicksLeft > 0 && w.attackTimer > 0) {
      w.flurryTickTimer -= dt;
      if (w.flurryTickTimer <= 0) {
        w.flurryTicksLeft--;
        w.flurryTickTimer = 0.068;
        this.spawnPhantomFistBurst(2);
        const fx = w.x + w.facing * (90 + Math.random() * 34);
        const fy = w.y - (78 + Math.random() * 48);
        this.punchArcs.push({ x: fx, y: fy, angle: (w.facing === 1 ? 0 : Math.PI) + (Math.random() - 0.5) * 0.48, radius: 58, age: 0, life: 0.14, heavy: false });
        this.resolveWolfMeleeHit(3, false, false);
      }
    }

    if (w.attackTimer > 0) {
      w.attackTimer -= dt;
      if (w.isRushAttack) {
        if (Math.random() < dt * 38) this.spawnAfterimage();
        for (const en of this.enemies) {
          if (en.dead || en.hitByAttackId === w.attackId) continue;
          if (Math.abs(en.x - w.x) < 130 && Math.abs(en.y - w.y) < 126) {
            en.hitByAttackId = w.attackId;
            // Lang Trảo Xung Kích is a dedicated Guard-Breaker!
            this.damageEnemy(en, Math.round(38 * this.getDmgMul()), w.facing * 580, -270, 0.54, false, true, true, 42);
            playPunchHit(5);
            this.hitStop = Math.max(this.hitStop, 0.05);
            this.camShake = Math.max(this.camShake, 8.5);
          }
        }
      }
      if (w.isAirSlam && Math.random() < dt * 40) this.spawnAfterimage();
      if (w.attackTimer <= 0) { w.isRushAttack = false; w.finisherPendingHit = false; }
    }

    if (w.dashTimer > 0) {
      w.dashTimer -= dt;
      if (Math.random() < dt * 40) this.spawnAfterimage();
      this.checkPerfectDodge();
    } else if (w.howlLockTimer <= 0 && !w.isAirSlam && this.roundIntroTimer <= 0.25) {
      const moveL = this.keys.has("a") || this.keys.has("arrowleft");
      const moveR = this.keys.has("d") || this.keys.has("arrowright");
      const dir = (moveR ? 1 : 0) - (moveL ? 1 : 0);
      const runSpd = 505 * (1 + this.relics.haste * 0.14);

      if (w.attackTimer <= 0.06 && w.parryTimer <= 0 && !w.holdingGuard && w.slamLandTimer <= 0.12) {
        if (dir !== 0) {
          const prevFacing = w.facing;
          w.facing = dir > 0 ? 1 : -1;
          if (prevFacing !== w.facing && w.grounded && Math.abs(w.vx) > 260) this.spawnDustBurst(w.x, this.groundY, 7);
          w.vx += (dir * runSpd - w.vx) * Math.min(1, dt * 18);
          if (w.grounded) {
            w.runCycle += dt * 15.5;
            w.footstepDustTimer -= dt;
            if (w.footstepDustTimer <= 0) { w.footstepDustTimer = 0.2; this.spawnDustBurst(w.x - w.facing * 20, this.groundY, 2); }
          }
        } else {
          w.vx *= Math.pow(0.0003, dt);
        }
      } else {
        w.vx *= Math.pow(0.015, dt);
      }
    }

    if (!w.grounded) w.vy += (w.isAirSlam ? 2650 : 1840) * dt;
    w.x += w.vx * dt;
    w.y += w.vy * dt;

    if (w.y >= this.groundY) {
      const wasAirborne = !w.grounded;
      w.y = this.groundY;
      w.vy = 0;
      w.grounded = true;
      w.coyoteTimer = 0.11;
      w.jumpsLeft = 2;
      w.doubleFlipTimer = 0;
      w.airComboStep = 0;
      if (w.isAirSlam) this.detonateAirSlamImpact();
      else if (wasAirborne) { this.impulseSquash(1.22, 0.8); this.spawnDustBurst(w.x, this.groundY, 7); }
    }
    w.x = Math.max(66, Math.min(this.vw - 66, w.x));
  }

  // ==========================================================================
  // EXACT AXIOM AZURE/JADE DRAGON STEERING + ANTI-KINK SPINE + WHISKERS SOLVER
  // ==========================================================================
  private steerSilverDragon(
    tx: number,
    ty: number,
    desiredSpeed: number,
    turnRate: number,
    dt: number,
    forcedAimAngle?: number
  ) {
    const d = this.dragon;
    const dLen = this.dragonLen();
    const segLen = dLen / (DRAGON_SEGMENTS - 1);
    const scale = dLen / 460;

    const padX = Math.max(95, this.vw * 0.08);
    const padTop = Math.max(76, this.vh * 0.09);
    const padBot = Math.max(175, this.vh * 0.24);
    const clampedTx = d.phase === "ascend" ? tx : Math.max(padX, Math.min(this.vw - padX, tx));
    const clampedTy = d.phase === "ascend" ? ty : Math.max(padTop, Math.min(this.vh - padBot, ty));

    const dx = clampedTx - d.x;
    const dy = clampedTy - d.y;
    const dist = Math.hypot(dx, dy);

    if (forcedAimAngle !== undefined && dist < 120 * scale) {
      d.x += dx * Math.min(1, dt * 5.2);
      d.y += dy * Math.min(1, dt * 5.2);
      d.angle = wrapAngle(d.angle + wrapAngle(forcedAimAngle - d.angle) * Math.min(1, dt * 7.5));
      d.speed += (140 - d.speed) * Math.min(1, dt * 5);
    } else {
      const wantAng = Math.atan2(dy, dx);
      const diff = wrapAngle(wantAng - d.angle);
      const maxTurn = turnRate * dt;
      d.angle = wrapAngle(d.angle + Math.max(-maxTurn, Math.min(maxTurn, diff)));
      const spd = desiredSpeed * (dist < 105 ? 0.72 + (dist / 105) * 0.28 : 1);
      d.speed += (spd - d.speed) * Math.min(1, dt * 6.8);
      d.x += Math.cos(d.angle) * d.speed * dt;
      d.y += Math.sin(d.angle) * d.speed * dt;
    }

    // 120Hz-safe smooth 3D roll (exact Axiom formula)
    const cosA = Math.cos(d.angle);
    if (cosA > 0.22) d.bellyTarget = 1;
    else if (cosA < -0.22) d.bellyTarget = -1;
    const bellyDiff = d.bellyTarget - d.bellySign;
    d.bellySign += Math.sign(bellyDiff) * Math.min(Math.abs(bellyDiff), dt * 13.0);

    const cosH = Math.cos(d.angle);
    const sinH = Math.sin(d.angle);
    d.spine[0].x = d.x;
    d.spine[0].y = d.y;
    d.spine[0].angle = d.angle;

    // Exact Axiom Rigid Head + NECK_BLEND_SEGS + PullBack Hover + Anti-Kink Max Segment Bend!
    const maxSegBend = 0.2; // Guarantees smooth graceful serpentine curve — NEVER kinks/folds!
    for (let i = 1; i < DRAGON_SEGMENTS; i++) {
      const prev = d.spine[i - 1];
      const cur = d.spine[i];
      if (i <= DRAGON_HEAD_RIGID) {
        cur.x = d.x - cosH * segLen * i;
        cur.y = d.y - sinH * segLen * i;
        cur.angle = d.angle;
      } else {
        const vx = prev.x - cur.x;
        const vy = prev.y - cur.y;
        let ang = Math.atan2(vy, vx);
        // Axiom gradual 5-segment neck blend!
        if (i <= DRAGON_HEAD_RIGID + NECK_BLEND_SEGS) {
          const blend = 1 - (i - DRAGON_HEAD_RIGID) / (NECK_BLEND_SEGS + 1);
          ang = wrapAngle(ang + wrapAngle(d.angle - ang) * blend * 0.52);
        }
        // Anti-kink angular clamp relative to previous spine link
        const rel = wrapAngle(ang - prev.angle);
        if (Math.abs(rel) > maxSegBend) {
          ang = wrapAngle(prev.angle + Math.sign(rel) * maxSegBend);
        }

        const bodyFrac = (i - DRAGON_HEAD_RIGID) / (DRAGON_SEGMENTS - DRAGON_HEAD_RIGID);
        const hoverBoost = forcedAimAngle !== undefined ? 1.6 : 1.0;
        const sway =
          Math.sin(this.time * (d.phase === "titlePatrol" ? 4.6 : 7.2) - i * 0.27) *
          (0.32 + bodyFrac * bodyFrac * 1.38) *
          hoverBoost *
          scale *
          dt *
          16;
        // Axiom pullBack prevents accordion bunching when hovering to breathe!
        const pullBackX = forcedAimAngle !== undefined ? -cosH * segLen * 0.16 : 0;
        const pullBackY = forcedAimAngle !== undefined ? -sinH * segLen * 0.16 : 0;
        cur.x = prev.x - Math.cos(ang) * segLen - Math.sin(ang) * sway + pullBackX;
        cur.y = prev.y - Math.sin(ang) * segLen + Math.cos(ang) * sway + pullBackY;

        const rAng = Math.atan2(prev.y - cur.y, prev.x - cur.x);
        const clampedR = wrapAngle(prev.angle + Math.max(-maxSegBend, Math.min(maxSegBend, wrapAngle(rAng - prev.angle))));
        cur.x = prev.x - Math.cos(clampedR) * segLen;
        cur.y = prev.y - Math.sin(clampedR) * segLen;
        cur.angle = clampedR;
      }
    }

    // Exact Axiom 12-Node Flowing Dragon Whiskers!
    const dH = dLen * 0.23;
    const headMid = d.spine[2];
    const upX = Math.sin(headMid.angle) * d.bellySign;
    const upY = -Math.cos(headMid.angle) * d.bellySign;
    const updateWhisker = (chain: Pt[], ax: number, ay: number, phaseOff: number, segW: number, lift: number) => {
      chain[0].x = ax;
      chain[0].y = ay;
      for (let k = 1; k < WHISKER_NODES; k++) {
        const p = chain[k - 1];
        const c = chain[k];
        const frac = k / WHISKER_NODES;
        const wave = Math.sin(this.time * 7.2 - k * 0.45 + phaseOff) * (1.1 + frac * 3.5) * scale;
        const txW = p.x - cosH * segW + upX * (lift * 1.4 * scale + wave);
        const tyW = p.y - sinH * segW + upY * (lift * 1.4 * scale + wave);
        const lx = c.x + (txW - c.x) * Math.min(1, dt * 18);
        const ly = c.y + (tyW - c.y) * Math.min(1, dt * 18);
        const ang = Math.atan2(ly - p.y, lx - p.x);
        c.x = p.x + Math.cos(ang) * segW;
        c.y = p.y + Math.sin(ang) * segW;
      }
    };
    updateWhisker(d.whiskerA, headMid.x + upX * (dH * 0.045), headMid.y + upY * (dH * 0.045), 0, 8.2 * scale, 1);
    updateWhisker(d.whiskerB, headMid.x + upX * (dH * 0.01), headMid.y + upY * (dH * 0.01), 2.1, 7.4 * scale, -0.7);
  }

  /** Axiom 3-Beat Causal Silver Dragon Choreography! */
  private updateDragon(dt: number) {
    const d = this.dragon;
    if (!d.active) return;

    d.elapsed += dt;
    d.phaseElapsed += dt;
    d.guardianLunge = Math.max(0, d.guardianLunge - dt * 3.5);
    d.breathPower = 0;
    d.jawCharge = 0;

    if (d.phase === "titlePatrol") {
      // Wide majestic figure-8 patrol high across the moonlit sanctuary sky (zero cramped turns!)
      const t = this.time * 0.48;
      const tx = this.vw * 0.5 + Math.cos(t) * (this.vw * 0.36);
      const ty = this.vh * 0.25 + Math.sin(t * 2) * (this.vh * 0.1);
      this.steerSilverDragon(tx, ty, 330, 2.8, dt);
      d.charge = 0.34;
    } else if (d.phase === "howl") {
      // Swoop smoothly behind the howling Wolf into a commanding hover vantage
      const dir = this.wolf.facing;
      const tx = Math.max(180, Math.min(this.vw - 180, this.wolf.x - dir * 165));
      const ty = Math.max(135, this.groundY - 260);
      this.steerSilverDragon(tx, ty, 740, 5.4, dt);
      d.charge = 0.9;
      d.ghostTimer -= dt;
      if (d.ghostTimer <= 0) { d.ghostTimer = 0.085; this.captureDragonGhost(); }
      if (d.phaseElapsed >= 0.92) {
        d.phase = "jawCharge";
        d.phaseElapsed = 0;
      }
    } else if (d.phase === "jawCharge") {
      // Axiom Beat 1: Visible Jaw-Charge Suction Orb gathering silver plasma inside the Dragon's mouth!
      const breathDir = this.getDensestEnemySide();
      const tx = Math.max(180, Math.min(this.vw - 180, this.wolf.x - breathDir * 175));
      const ty = Math.max(145, this.groundY - 225);
      const aim = breathDir === 1 ? 0.18 : Math.PI - 0.18;
      this.steerSilverDragon(tx, ty, 460, 5.0, dt, aim);
      d.jawCharge = Math.min(1, d.phaseElapsed / 0.55);
      d.charge = 1.0;
      if (d.phaseElapsed >= 0.55) {
        d.phase = "breath";
        d.phaseElapsed = 0;
        playDragonBreath();
        this.camShake = 13;
      }
    } else if (d.phase === "breath") {
      // Axiom Beat 2: Volumetric Helical Silver Lunar Plasma Breath!
      const breathDir = this.getDensestEnemySide();
      const tx = Math.max(180, Math.min(this.vw - 180, this.wolf.x - breathDir * 175));
      const ty = Math.max(145, this.groundY - 225) + Math.sin(d.phaseElapsed * 7) * 12;
      const aim = breathDir === 1 ? 0.16 + Math.sin(d.phaseElapsed * 3.8) * 0.05 : Math.PI - (0.16 + Math.sin(d.phaseElapsed * 3.8) * 0.05);
      this.steerSilverDragon(tx, ty, 440, 5.0, dt, aim);
      d.breathPower = Math.sin(Math.min(1, d.phaseElapsed / 1.55) * Math.PI);
      d.charge = 1.0;

      d.breathHitTimer -= dt;
      if (d.breathHitTimer <= 0 && d.breathPower > 0.25) {
        d.breathHitTimer = 0.19;
        this.camShake = Math.max(this.camShake, 5.5);
        this.chroma = Math.max(this.chroma, 0.005);
        for (const en of this.enemies) {
          if (en.dead) continue;
          if ((en.x - d.x) * breathDir > -40) {
            this.damageEnemy(en, Math.round(25 * this.getDmgMul()), breathDir * 340, -155, 0.36, true, true, true, 18);
            this.shockwaves.push({ x: en.x, y: en.y - 86 * en.scale, maxR: 96, age: 0, life: 0.26, tint: 0, refract: false });
          }
        }
      }
      if (d.phaseElapsed >= 1.55) {
        d.phase = "cyclone";
        d.phaseElapsed = 0;
        d.skillTriggered = false;
      }
    } else if (d.phase === "cyclone") {
      // Axiom Chiêu VI: Cuồng Phong Ngân Long — dragon sweeps & slings Volumetric WebGL2 Silver Tornado(es)!
      const dir = this.getDensestEnemySide();
      const tx = dir === 1 ? this.vw * 0.78 : this.vw * 0.22;
      const ty = this.vh * 0.36;
      this.steerSilverDragon(tx, ty, 720, 5.8, dt);
      d.charge = 0.95;
      if (!d.skillTriggered && d.phaseElapsed >= 0.32) {
        d.skillTriggered = true;
        playWhoosh(0.55);
        this.emitDragonSlipstream(d.x, d.y, d.angle, 5, "silver");
        this.tornadoes.push({ x: d.x, y: this.groundY - 140, vx: dir * 240, vy: 0, age: 0, life: 2.8, scale: 1.25, tilt: dir * 0.14, crimson: false, hitTimer: 0 });
        if (d.overdrive) {
          this.tornadoes.push({ x: this.vw - d.x, y: this.groundY - 140, vx: -dir * 240, vy: 0, age: 0, life: 2.8, scale: 1.25, tilt: -dir * 0.14, crimson: false, hitTimer: 0 });
        }
      }
      if (d.phaseElapsed >= 1.05) {
        d.phase = "slash";
        d.phaseElapsed = 0;
        d.skillTriggered = false;
        d.slashIdx = -1;
      }
    } else if (d.phase === "slash") {
      // Axiom Chiêu IV: Thập Tự Đoạn Không — supersonic dash physically carving a Dimension-Slash Scar!
      const crossToLeft = d.x > this.vw * 0.5;
      const tx = crossToLeft ? this.vw * 0.12 : this.vw * 0.88;
      const ty = this.groundY - 155;
      this.steerSilverDragon(tx, ty, 980, 6.2, dt);
      d.charge = 1.0;
      d.ghostTimer -= dt;
      if (d.ghostTimer <= 0) { d.ghostTimer = 0.065; this.captureDragonGhost(); }

      if (!d.skillTriggered && d.phaseElapsed >= 0.08) {
        d.skillTriggered = true;
        playDash();
        this.emitDragonSlipstream(d.x, d.y, d.angle, 5, "silver");
        this.dimSlashes.push({ x0: d.x, y0: d.y, x1: d.x, y1: d.y, age: 0, life: 1.35, carving: true, tone: "silver", hitApplied: false });
        d.slashIdx = this.dimSlashes.length - 1;
      }
      if (d.slashIdx >= 0 && this.dimSlashes[d.slashIdx]?.carving) {
        this.dimSlashes[d.slashIdx].x1 = d.x;
        this.dimSlashes[d.slashIdx].y1 = d.y;
      }
      if (d.phaseElapsed >= 0.92) {
        if (d.slashIdx >= 0 && this.dimSlashes[d.slashIdx]) {
          this.dimSlashes[d.slashIdx].carving = false;
        }
        d.phase = "thunder";
        d.phaseElapsed = 0;
        d.skillTriggered = false;
      }
    } else if (d.phase === "thunder") {
      // Axiom Chiêu III: Thiên Lôi Giáng Thế — soars under GPU Thunderclouds & strikes every enemy + Meteors in Overdrive!
      const tx = this.vw * 0.5 + Math.sin(this.time * 2.2) * (this.vw * 0.34);
      const ty = Math.max(105, this.vh * 0.16);
      this.steerSilverDragon(tx, ty, 640, 4.8, dt);
      d.charge = 0.95;
      if (!d.skillTriggered && d.phaseElapsed >= 0.25) {
        d.skillTriggered = true;
        playThunderStrike();
        let struck = 0;
        for (const en of this.enemies) {
          if (en.dead) continue;
          this.spawnSkyThunder(en.x, en.y - 45, "silver");
          this.damageEnemy(en, Math.round((d.overdrive ? 62 : 44) * this.getDmgMul()), (en.x >= this.wolf.x ? 1 : -1) * 320, -380, 0.62, true, true, true, 32);
          struck++;
        }
        if (struck === 0) this.spawnSkyThunder(this.wolf.x + this.wolf.facing * 260, this.groundY - 16, "silver");
      }
      if (d.phaseElapsed >= 0.95) {
        d.phase = "guardian";
        d.phaseElapsed = 0;
        d.loopTheta = Math.atan2(d.y - this.vh * 0.32, d.x - this.vw * 0.5);
        d.meteorTimer = 0.6;
      }
    } else if (d.phase === "guardian") {
      // Wide, ultra-graceful Axiom elliptical patrol high overhead (NEVER cramped/kinked!) + Meteors + Guardian Lances!
      d.loopTheta += 1.45 * dt;
      const rx = Math.max(260, this.vw * 0.34);
      const ry = Math.max(95, this.vh * 0.12);
      const tx = this.vw * 0.5 + Math.cos(d.loopTheta) * rx;
      const ty = this.vh * 0.25 + Math.sin(d.loopTheta * 2) * ry;
      this.steerSilverDragon(tx, ty, 490, 4.2, dt);
      d.charge = 0.5 + d.guardianLunge * 0.45;

      // Overdrive periodically drops Celestial Silver Meteors from a rift right above the Dragon's head!
      if (d.overdrive) {
        d.meteorTimer -= dt;
        if (d.meteorTimer <= 0) {
          d.meteorTimer = 1.25;
          const tgt = this.findNearestEnemy(1200);
          const txM = tgt ? tgt.x : this.wolf.x + this.wolf.facing * 260;
          const sx = d.x;
          const sy = Math.max(40, d.y - 34);
          const ang = Math.atan2(this.groundY - 24 - sy, txM - sx);
          this.meteors.push({ x: sx, y: sy, vx: Math.cos(ang) * 780, vy: Math.sin(ang) * 780, radius: 16, targetY: this.groundY - 12 });
          this.spawnFlare(sx, sy, 32, "silver");
        }
      }

      if (d.phaseElapsed >= (d.overdrive ? 9.5 : 7.5)) {
        d.phase = "ascend";
        d.phaseElapsed = 0;
      }
    } else if (d.phase === "ascend") {
      this.steerSilverDragon(this.vw * 0.5, -340, 820, 4.6, dt);
      if (d.phaseElapsed >= 1.15) {
        d.active = false;
        d.phase = "idle";
        if (this.mode === "playing") {
          setBgmIntensity(this.enemies.some((e) => e.kind === "boss" && !e.dead) ? "boss" : "combat");
        }
      }
    }

    for (const g of d.ghosts) {
      if (!g.active) continue;
      g.age += dt;
      if (g.age >= g.life) g.active = false;
    }

    if (Math.random() < dt * (d.phase === "titlePatrol" ? 12 : 28)) {
      const idx = 8 + Math.floor(Math.random() * (DRAGON_SEGMENTS - 12));
      const sn = d.spine[idx];
      this.particles.push({ x: sn.x + (Math.random() - 0.5) * 30, y: sn.y + (Math.random() - 0.5) * 30, vx: -Math.cos(sn.angle) * 42, vy: -18 + Math.random() * 32, size: 2.2 + Math.random() * 3.2, age: 0, life: 0.58 + Math.random() * 0.34, color: Math.random() < 0.5 ? "#e0f2fe" : "#ffffff", kind: "spark" });
    }
  }

  private getDensestEnemySide(): 1 | -1 {
    let r = 0;
    let l = 0;
    for (const en of this.enemies) {
      if (en.dead) continue;
      if (en.x >= this.wolf.x) r++;
      else l++;
    }
    return r === l ? this.wolf.facing : r > l ? 1 : -1;
  }

  private captureDragonGhost() {
    const d = this.dragon;
    for (const g of d.ghosts) {
      if (!g.active) {
        g.active = true;
        g.age = 0;
        g.life = 0.3;
        g.angle = d.angle;
        g.bellySign = d.bellySign;
        for (let i = 0; i < DRAGON_SEGMENTS; i++) {
          g.spine[i].x = d.spine[i].x;
          g.spine[i].y = d.spine[i].y;
          g.spine[i].angle = d.spine[i].angle;
        }
        return;
      }
    }
  }

  /** Intelligent Fighting-Game Enemy & 1v1 Duel Boss AI (Blocks, Back-Dashes, Punishes, Enrages!) */
  private updateEnemies(dt: number) {
    const w = this.wolf;
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const en = this.enemies[i];
      en.hitFlash = Math.max(0, en.hitFlash - dt * 4.6);
      en.squashX += (1 - en.squashX) * Math.min(1, dt * 14);
      en.squashY += (1 - en.squashY) * Math.min(1, dt * 14);
      en.blockingTimer = Math.max(0, en.blockingTimer - dt);
      en.blockCooldown = Math.max(0, en.blockCooldown - dt);
      if (en.guardBrokenTimer > 0) {
        en.guardBrokenTimer -= dt;
      } else {
        en.posture = Math.max(0, en.posture - dt * 5.5);
      }

      if (en.dead) {
        en.deathTimer -= dt;
        en.vy += 1550 * dt;
        en.x += en.vx * dt;
        en.y = Math.min(this.groundY, en.y + en.vy * dt);
        en.vx *= 0.94;
        if (en.deathTimer <= 0) this.enemies.splice(i, 1);
        continue;
      }

      if (this.roundIntroTimer > 0 || this.roundEndTimer > 0) {
        en.vx *= 0.85;
        continue;
      }

      en.attackCooldown = Math.max(0, en.attackCooldown - dt);
      if (en.stunTimer > 0) {
        en.stunTimer -= dt;
      } else {
        const dx = w.x - en.x;
        const absDx = Math.abs(dx);
        en.facing = dx >= 0 ? 1 : -1;
        const reach = en.kind === "boss" ? 156 : en.kind === "brute" ? 130 : 114;
        const enrageSpd = en.enraged ? 1.28 : 1.0;

        // Reactive Fighting-Game Guard & Back-Dash!
        if (
          (en.kind === "boss" || en.kind === "brute") &&
          en.attackState === "chase" &&
          en.blockCooldown <= 0 &&
          w.attackTimer > 0 &&
          absDx < 205 &&
          Math.random() < (en.kind === "boss" ? 0.28 : 0.16)
        ) {
          if (en.kind === "boss" && Math.random() < 0.35) {
            en.attackState = "backdash";
            en.stateTimer = 0.28;
            en.vx = -en.facing * 720;
            en.blockCooldown = 1.6;
          } else {
            en.blockingTimer = 0.65;
            en.blockCooldown = en.kind === "boss" ? 1.8 : 2.5;
          }
        }

        if (en.attackState === "backdash") {
          en.stateTimer -= dt;
          en.vx *= 0.92;
          if (en.stateTimer <= 0) {
            en.attackState = "chase";
            en.attackCooldown = 0.22; // Ready to whiff-punish!
          }
        } else if (en.blockingTimer > 0) {
          en.vx *= 0.78;
        } else if (en.attackState === "chase") {
          const moveSpd = (en.kind === "boss" ? 195 : en.kind === "brute" ? 148 : 230) * enrageSpd;
          if (en.kind === "boss" && en.attackCooldown <= 0 && absDx > 240 && Math.random() < dt * (en.enraged ? 2.4 : 1.5)) {
            const roll = Math.random();
            if (en.enraged && roll < 0.38) {
              this.shockwaves.push({ x: en.x, y: en.y - 100, maxR: 130, age: 0, life: 0.3, tint: 1, refract: false });
              en.x = Math.max(100, Math.min(this.vw - 100, w.x - w.facing * 140));
              en.facing = w.x >= en.x ? 1 : -1;
              this.shockwaves.push({ x: en.x, y: en.y - 100, maxR: 155, age: 0, life: 0.35, tint: 1, refract: true });
              en.attackPattern = "slash";
              en.attackState = "windup";
              en.stateDur = 0.44;
              en.stateTimer = 0.44;
            } else if (roll < 0.7) {
              en.attackPattern = "cyclone";
              en.attackState = "windup";
              en.stateDur = 0.56;
              en.stateTimer = 0.56;
              playBossRoar();
            } else {
              en.attackPattern = "runes";
              en.attackState = "windup";
              en.stateDur = 0.58;
              en.stateTimer = 0.58;
              playBossRoar();
            }
          } else if (absDx > reach) {
            en.vx += (en.facing * moveSpd - en.vx) * Math.min(1, dt * 8.5);
            en.stridePhase += dt * (en.kind === "boss" ? 7.5 : 10.5) * enrageSpd;
          } else {
            en.vx *= 0.8;
            if (en.attackCooldown <= 0) {
              en.attackPattern = en.kind === "boss" ? (Math.random() < 0.45 ? "slam" : "slash") : en.kind === "brute" ? "slam" : "slash";
              en.attackState = "windup";
              en.stateDur = (en.attackPattern === "slam" ? 0.62 : en.kind === "boss" ? 0.5 : 0.45) / enrageSpd;
              en.stateTimer = en.stateDur;
              en.squashX = 1.14;
              en.squashY = 0.88;
            }
          }
        } else if (en.attackState === "windup") {
          en.vx *= 0.8;
          en.stateTimer -= dt;
          if (en.stateTimer <= 0) {
            en.attackState = "strike";
            en.stateTimer = 0.16;
            if (en.attackPattern === "cyclone") {
              // Boss hurls a Crimson Volumetric FBM Demon Tornado!
              this.tornadoes.push({ x: en.x + en.facing * 95, y: this.groundY - 130, vx: en.facing * 270, vy: 0, age: 0, life: 2.3, scale: 1.1, tilt: en.facing * 0.15, crimson: true, hitTimer: 0 });
            } else if (en.attackPattern === "runes") {
              const offsets = en.enraged ? [-220, -75, 75, 220] : [-170, 0, 170];
              for (const off of offsets) {
                const rx = Math.max(90, Math.min(this.vw - 90, w.x + off + (Math.random() - 0.5) * 36));
                this.bossRunes.push({ x: rx, radius: 74, age: 0, telegraphDur: 0.78, eruptDur: 0.34, damagedPlayer: false });
              }
            } else if (en.attackPattern === "slam") {
              en.vx = en.facing * 240;
              this.camShake = Math.max(this.camShake, 10);
              this.addLight(en.x + en.facing * 44, this.groundY - 20, 320, 1.0, 0.18, 0.34, 1.15, 0.38);
              this.shockwaves.push({ x: en.x + en.facing * 44, y: this.groundY - 10, maxR: 225 * en.scale, age: 0, life: 0.46, tint: 1, refract: true });
              this.spawnRubbleBurst(en.x + en.facing * 44, this.groundY, 11);
              this.tryDamageWolf(en, en.kind === "boss" ? 20 : 14, 190 * en.scale);
            } else {
              en.vx = en.facing * (en.kind === "boss" ? 460 : 350);
              const sx = en.x + en.facing * (76 * en.scale);
              const sy = en.y - 92 * en.scale;
              this.punchArcs.push({ x: sx, y: sy, angle: en.facing === 1 ? 0 : Math.PI, radius: 66 * en.scale, age: 0, life: 0.22, heavy: en.kind === "boss", crimson: true });
              this.addLight(sx, sy, 210, 1.0, 0.2, 0.36, 0.8, 0.2);
              this.tryDamageWolf(en, en.kind === "boss" ? 17 : 9, reach + 38);
            }
          }
        } else if (en.attackState === "strike") {
          en.stateTimer -= dt;
          if (en.stateTimer <= 0) {
            en.attackState = "recover";
            en.stateTimer = (en.kind === "boss" ? 0.56 : 0.44) / enrageSpd;
            en.attackCooldown = (en.kind === "boss" ? 1.02 : 0.96) / enrageSpd;
          }
        } else {
          en.vx *= 0.84;
          en.stateTimer -= dt;
          if (en.stateTimer <= 0) en.attackState = "chase";
        }
      }

      en.vy += 1720 * dt;
      en.x += en.vx * dt;
      en.y += en.vy * dt;
      if (en.y >= this.groundY) {
        if (en.vy > 480 && en.stunTimer > 0) {
          en.y = this.groundY;
          en.vy = -en.vy * 0.32;
          this.spawnDustBurst(en.x, this.groundY, 6);
        } else {
          en.y = this.groundY;
          en.vy = 0;
          if (en.stunTimer > 0) en.vx *= Math.pow(0.01, dt);
        }
      }
      if (en.stunTimer > 0 && Math.abs(en.vx) > 360) {
        if (en.x < 68) {
          en.x = 68;
          en.vx = Math.abs(en.vx) * 0.62;
          en.vy = Math.min(en.vy, -240);
          this.shockwaves.push({ x: 64, y: en.y - 90, maxR: 118, age: 0, life: 0.32, tint: 0, refract: false });
          this.camShake = Math.max(this.camShake, 6);
        } else if (en.x > this.vw - 68) {
          en.x = this.vw - 68;
          en.vx = -Math.abs(en.vx) * 0.62;
          en.vy = Math.min(en.vy, -240);
          this.shockwaves.push({ x: this.vw - 64, y: en.y - 90, maxR: 118, age: 0, life: 0.32, tint: 0, refract: false });
          this.camShake = Math.max(this.camShake, 6);
        }
      } else {
        en.x = Math.max(-140, Math.min(this.vw + 140, en.x));
      }
    }
  }

  private tryDamageWolf(en: Enemy | null, dmg: number, hitRange: number, srcX?: number) {
    const w = this.wolf;
    const ax = en ? en.x : (srcX ?? w.x);
    if (en && (Math.abs(w.x - en.x) >= hitRange || Math.abs(w.y - en.y) >= 122)) return;

    if (w.parryTimer > 0) {
      this.triggerPerfectParry(en);
      return;
    }
    if (w.invulnTimer > 0) {
      if (w.dashTimer > 0 && !w.dashPerfectTriggered) this.triggerPerfectDodgeReward(en);
      return;
    }
    // Hold `E` Standard Guard (80% dmg reduction, adds Posture stress!)
    if (w.holdingGuard && w.posture < 92) {
      const chip = Math.max(1, Math.round(dmg * 0.2));
      w.hp = Math.max(1, w.hp - chip);
      w.posture = Math.min(100, w.posture + 24);
      w.invulnTimer = 0.24;
      w.vx = (w.x >= ax ? 1 : -1) * 180;
      playGuardBlock();
      this.spawnFlare(w.x + w.facing * 26, w.y - 108, 32, "silver");
      this.texts.push({ x: w.x, y: w.y - 160, vy: -70, text: `ĐỠ -${chip}`, color: "#93c5fd", size: 17, age: 0, life: 0.6 });
      return;
    }

    w.hp = Math.max(0, w.hp - dmg);
    w.invulnTimer = 0.68;
    w.hitFlash = 1.0;
    w.hurtTimer = 0.28;
    w.vx = (w.x >= ax ? 1 : -1) * 390;
    w.vy = -230;
    w.grounded = false;
    this.impulseSquash(0.8, 1.24);
    this.combo = 0;
    this.prevTier = 0;
    this.chroma = 0.009;
    this.camShake = Math.max(this.camShake, 9.5);
    playPlayerHurt();
    this.texts.push({ x: w.x, y: w.y - 150, vy: -85, text: `-${dmg}`, color: "#fb7185", size: 22, age: 0, life: 0.72 });

    if (w.hp <= 0) {
      if (this.variant === "duel") {
        this.bossWins++;
        this.roundEndTimer = 2.0;
        this.slowMoTimer = 0.65;
        this.slowMoFactor = 0.22;
        this.showCallout("K.O.!", this.bossWins >= 2 ? "HẮC ÁM MA VƯƠNG CHIẾN THẮNG!" : `TỈ SỐ ${this.playerWins} – ${this.bossWins}`, "crimson", 2.0);
      } else {
        this.mode = "gameover";
        setBgmIntensity("title");
        this.emitHud();
      }
    }
  }

  private updateBossRunes(dt: number) {
    const w = this.wolf;
    for (let i = this.bossRunes.length - 1; i >= 0; i--) {
      const r = this.bossRunes[i];
      r.age += dt;
      if (r.age >= r.telegraphDur && !r.damagedPlayer) {
        if (Math.abs(w.x - r.x) < r.radius + 18 && w.y > this.groundY - 175) {
          r.damagedPlayer = true;
          this.tryDamageWolf(null, 15, 999, r.x);
        }
      }
      if (r.age >= r.telegraphDur + r.eruptDur) this.bossRunes.splice(i, 1);
    }
  }

  private updateVfx(dt: number) {
    for (let i = this.afterimages.length - 1; i >= 0; i--) {
      this.afterimages[i].age += dt;
      if (this.afterimages[i].age >= this.afterimages[i].life) this.afterimages.splice(i, 1);
    }
    for (let i = this.phantomFists.length - 1; i >= 0; i--) {
      const pf = this.phantomFists[i];
      pf.age += dt;
      pf.x += pf.vx * dt;
      pf.y += pf.vy * dt;
      if (pf.age >= pf.life) this.phantomFists.splice(i, 1);
    }
    for (let i = this.punchArcs.length - 1; i >= 0; i--) {
      this.punchArcs[i].age += dt;
      if (this.punchArcs[i].age >= this.punchArcs[i].life) this.punchArcs.splice(i, 1);
    }
    for (let i = this.flares.length - 1; i >= 0; i--) {
      this.flares[i].age += dt;
      if (this.flares[i].age >= this.flares[i].life) this.flares.splice(i, 1);
    }
    for (let i = this.windRibbons.length - 1; i >= 0; i--) {
      const wr = this.windRibbons[i];
      wr.age += dt;
      wr.x += wr.vx * dt;
      wr.y += wr.vy * dt;
      if (wr.age >= wr.life) this.windRibbons.splice(i, 1);
    }
    // Volumetric WebGL2 Tornadoes (Silver Tornadoes juggle enemies; Crimson Boss Tornadoes threaten Wolf!)
    for (let i = this.tornadoes.length - 1; i >= 0; i--) {
      const tn = this.tornadoes[i];
      tn.age += dt;
      tn.x += tn.vx * dt;
      tn.hitTimer -= dt;
      if (tn.hitTimer <= 0 && tn.age < tn.life * 0.85) {
        tn.hitTimer = 0.24;
        if (tn.crimson) {
          if (Math.abs(this.wolf.x - tn.x) < 78 * tn.scale && Math.abs(this.wolf.y - this.groundY) < 190) {
            this.tryDamageWolf(null, 11, 999, tn.x);
          }
        } else {
          for (const en of this.enemies) {
            if (en.dead) continue;
            if (Math.abs(en.x - tn.x) < 105 * tn.scale) {
              this.damageEnemy(en, Math.round(14 * this.getDmgMul()), (tn.vx >= 0 ? 1 : -1) * 180, -340, 0.36, true, false, true, 14);
            }
          }
        }
      }
      if (tn.age >= tn.life) this.tornadoes.splice(i, 1);
    }
    // Dimension Slashes shatter & damage enemies caught along the cut!
    for (let i = this.dimSlashes.length - 1; i >= 0; i--) {
      const sl = this.dimSlashes[i];
      if (!sl.carving) {
        sl.age += dt;
        if (!sl.hitApplied && sl.age >= 0.22) {
          sl.hitApplied = true;
          playThunderStrike();
          this.camShake = Math.max(this.camShake, 11);
          const mx = (sl.x0 + sl.x1) * 0.5;
          const my = (sl.y0 + sl.y1) * 0.5;
          this.shockwaves.push({ x: mx, y: my, maxR: 260, age: 0, life: 0.48, tint: 0, refract: true });
          for (const en of this.enemies) {
            if (en.dead) continue;
            this.damageEnemy(en, Math.round(56 * this.getDmgMul()), (en.x >= mx ? 1 : -1) * 440, -360, 0.65, true, true, true, 36);
          }
        }
      }
      if (sl.age >= sl.life) this.dimSlashes.splice(i, 1);
    }
    // Celestial Silver Meteors
    for (let i = this.meteors.length - 1; i >= 0; i--) {
      const m = this.meteors[i];
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      if (m.y >= m.targetY) {
        playAirSlam();
        this.spawnFlare(m.x, m.targetY, 54, "silver");
        this.shockwaves.push({ x: m.x, y: m.targetY, maxR: 185, age: 0, life: 0.46, tint: 0, refract: true });
        this.spawnRubbleBurst(m.x, this.groundY, 8);
        for (const en of this.enemies) {
          if (!en.dead && Math.abs(en.x - m.x) < 165) {
            this.damageEnemy(en, Math.round(38 * this.getDmgMul()), (en.x >= m.x ? 1 : -1) * 320, -420, 0.55, true, true, true, 26);
          }
        }
        this.meteors.splice(i, 1);
      }
    }
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === "rubble") {
        p.vy += 1550 * dt;
        if (p.rot !== undefined && p.vrot !== undefined) p.rot += p.vrot * dt;
        if (p.y >= this.groundY) { p.y = this.groundY; p.vy = -p.vy * 0.42; p.vx *= 0.72; }
      } else {
        p.vx *= 0.94;
        p.vy *= 0.94;
      }
      if (p.age >= p.life) this.particles.splice(i, 1);
    }
    for (let i = this.soulOrbs.length - 1; i >= 0; i--) {
      const o = this.soulOrbs[i];
      o.age += dt;
      if (o.age < 0.28) {
        o.vy += 680 * dt;
        o.x += o.vx * dt;
        o.y += o.vy * dt;
      } else {
        const dx = this.wolf.x - o.x;
        const dy = this.wolf.y - 102 - o.y;
        const d = Math.hypot(dx, dy) || 1;
        const pull = 860 + o.age * 700;
        o.vx += ((dx / d) * pull - o.vx) * Math.min(1, dt * 11);
        o.vy += ((dy / d) * pull - o.vy) * Math.min(1, dt * 11);
        o.x += o.vx * dt;
        o.y += o.vy * dt;
        if (d < 34) {
          this.wolf.soul = Math.min(300, this.wolf.soul + o.soulValue);
          playSoulOrb();
          this.soulOrbs.splice(i, 1);
        }
      }
    }
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i];
      t.age += dt;
      t.y += t.vy * dt;
      t.vy *= 0.91;
      if (t.age >= t.life) this.texts.splice(i, 1);
    }
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      this.shockwaves[i].age += dt;
      if (this.shockwaves[i].age >= this.shockwaves[i].life) this.shockwaves.splice(i, 1);
    }
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      this.bolts[i].age += dt;
      if (this.bolts[i].age >= this.bolts[i].life) this.bolts.splice(i, 1);
    }
    for (let i = this.lances.length - 1; i >= 0; i--) {
      const l = this.lances[i];
      l.age += dt;
      const tgt = this.findNearestEnemy(760);
      if (tgt) {
        const want = Math.atan2(tgt.y - 88 * tgt.scale - l.y, tgt.x - l.x);
        const cur = Math.atan2(l.vy, l.vx);
        const spd = Math.hypot(l.vx, l.vy);
        const next = wrapAngle(cur + wrapAngle(want - cur) * Math.min(1, dt * 4.5));
        l.vx = Math.cos(next) * spd;
        l.vy = Math.sin(next) * spd;
      }
      l.x += l.vx * dt;
      l.y += l.vy * dt;
      l.trail.push({ x: l.x, y: l.y });
      if (l.trail.length > 9) l.trail.shift();

      let hit = false;
      for (const en of this.enemies) {
        if (en.dead) continue;
        if (Math.hypot(en.x - l.x, en.y - 86 * en.scale - l.y) < 76 * en.scale) {
          this.damageEnemy(en, l.damage, (l.vx >= 0 ? 1 : -1) * 215, -150, 0.28, true, false, false, 12);
          this.shockwaves.push({ x: l.x, y: l.y, maxR: 84, age: 0, life: 0.24, tint: 0, refract: false });
          playPunchHit(2);
          hit = true;
          break;
        }
      }
      if (hit || l.age >= l.life || l.x < -90 || l.x > this.vw + 90 || l.y > this.groundY + 25) this.lances.splice(i, 1);
    }
  }

  private render() {
    const ctx = this.ctx;
    const vw = this.vw;
    const vh = this.vh;
    const shakeX = this.camShake > 0 ? (Math.random() - 0.5) * 2 * this.camShake : 0;
    const shakeY = this.camShake > 0 ? (Math.random() - 0.5) * 2 * this.camShake : 0;
    const camOffX = this.camLeadX + this.camKickX + shakeX;
    const camOffY = this.camKickY + shakeY;
    const camPivotX = this.camFocusX;
    const camPivotY = this.camFocusY;
    const zoom = this.camZoom;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.drawPaintedSanctuaryBackdrop(ctx, vw, vh, camOffX, camOffY, zoom);

    ctx.save();
    ctx.translate(camPivotX + camOffX, camPivotY + camOffY);
    ctx.scale(zoom, zoom);
    ctx.translate(-camPivotX, -camPivotY);

    this.drawBossRunes(ctx);
    this.drawShadow(ctx, this.wolf.x, this.groundY, 62, 13, 1 - Math.min(0.65, (this.groundY - this.wolf.y) / 360));
    for (const en of this.enemies) {
      this.drawShadow(ctx, en.x, this.groundY, 56 * en.scale, 12 * en.scale, en.dead ? en.deathTimer * 1.4 : 1);
    }

    const wInfo = this.computeWolfPoseInfo();
    const wImg = this.assets.getWolfImage(wInfo.pose);
    const runBounce = this.wolf.grounded && wInfo.pose === "run" ? -Math.abs(Math.sin(this.wolf.runCycle)) * 8 : 0;
    const airFade = Math.max(0, 1 - (this.groundY - this.wolf.y) / 210);
    if (airFade > 0.05 && wImg.complete && wImg.naturalWidth > 0) {
      const refW = (wImg.naturalWidth / wImg.naturalHeight) * wInfo.targetH;
      ctx.save();
      ctx.beginPath();
      ctx.rect(-200, this.groundY + 2, vw + 400, vh - this.groundY + 120);
      ctx.clip();
      ctx.translate(this.wolf.x, this.groundY + (this.groundY - this.wolf.y) * 0.35 + 4);
      ctx.scale(this.wolf.facing * this.wolf.sqX, -0.34 * this.wolf.sqY);
      ctx.globalAlpha = 0.16 * airFade;
      ctx.drawImage(wImg, -refW * wInfo.pivotX, -wInfo.targetH + 8, refW, wInfo.targetH);
      ctx.restore();
    }

    if (this.wolf.howlLockTimer > 0 || this.sealAlpha > 0.14) {
      const pAlpha = Math.min(1, Math.max(this.wolf.howlLockTimer * 1.15, this.sealAlpha * 0.78));
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const pillar = ctx.createLinearGradient(this.sealX - 115, 0, this.sealX + 115, 0);
      pillar.addColorStop(0, "rgba(125, 211, 252, 0)");
      pillar.addColorStop(0.32, `rgba(56, 189, 248, ${(0.24 * pAlpha).toFixed(3)})`);
      pillar.addColorStop(0.5, `rgba(240, 249, 255, ${(0.56 * pAlpha).toFixed(3)})`);
      pillar.addColorStop(0.68, `rgba(56, 189, 248, ${(0.24 * pAlpha).toFixed(3)})`);
      pillar.addColorStop(1, "rgba(125, 211, 252, 0)");
      ctx.fillStyle = pillar;
      ctx.fillRect(this.sealX - 115, -40, 230, this.groundY + 46);
      ctx.restore();
    }

    // Afterimages
    for (const af of this.afterimages) {
      const a = (1 - af.age / af.life) * 0.44;
      drawLive2DAnimeSprite(ctx, this.assets.getWolfImage(af.pose), { x: af.x, y: af.y, facing: af.facing, targetH: af.pose === "howl" ? 248 : af.pose === "idle" ? 228 : 216, pivotX: af.pose === "punch" ? 0.37 : 0.48, footLiftY: 8, scaleX: af.sqX, scaleY: af.sqY, rot: af.rot, breathAmp: 0, shearX: af.shearX, waveAmp: 0, waveFreq: 5, time: this.time, alpha: a, hitFlash: 0, ghost: true });
    }

    // Enemies (100% Real Hand-Painted Anime Art + Guard Shield + Guard-Broken Dizzy Aura!)
    for (const en of this.enemies) {
      const windFrac = en.attackState === "windup" ? 1 - Math.max(0, en.stateTimer / Math.max(0.01, en.stateDur)) : 0;
      const walkBob = !en.dead && Math.abs(en.vx) > 25 && en.y >= this.groundY - 2 ? -Math.abs(Math.sin(en.stridePhase)) * 7 : 0;

      if (!en.dead) {
        if (en.kind === "boss") drawAnimeAuraHalo(ctx, en.x, en.y - 125 * en.scale, 138 * en.scale, this.time, en.enraged ? "enraged" : "crimson");
        else if (en.kind === "brute") drawAnimeAuraHalo(ctx, en.x, en.y - 105 * en.scale, 96 * en.scale, this.time, "crimson");

        if (en.attackState === "windup") {
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          const gx = en.x + en.facing * 24 * en.scale;
          const gy = en.y - 156 * en.scale;
          const sr = (16 + windFrac * 28) * en.scale;
          ctx.fillStyle = windFrac > 0.62 ? "#ffffff" : "#fda4af";
          ctx.beginPath();
          ctx.moveTo(gx, gy - sr); ctx.lineTo(gx + sr * 0.18, gy - sr * 0.18); ctx.lineTo(gx + sr, gy); ctx.lineTo(gx + sr * 0.18, gy + sr * 0.18); ctx.lineTo(gx, gy + sr); ctx.lineTo(gx - sr * 0.18, gy + sr * 0.18); ctx.lineTo(gx - sr, gy); ctx.lineTo(gx - sr * 0.18, gy - sr * 0.18);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }

      const enShear = en.attackState === "windup" ? -18 * windFrac : en.attackState === "strike" ? 26 : Math.abs(en.vx) > 25 ? 10 : 0;
      const enRot = en.dead
        ? -en.facing * 0.52 * (1 - en.deathTimer / 0.65)
        : en.guardBrokenTimer > 0
          ? Math.sin(this.time * 16) * 0.08
          : en.stunTimer > 0
            ? -en.facing * 0.16
            : en.attackState === "windup"
              ? -en.facing * 0.12 * windFrac
              : en.attackState === "strike"
                ? en.facing * 0.14
                : 0;

      drawLive2DAnimeSprite(ctx, this.assets.enemyShadow, {
        x: en.x,
        y: en.y + walkBob,
        facing: en.facing === 1 ? -1 : 1,
        targetH: 218 * en.scale,
        pivotX: 0.5,
        footLiftY: 10,
        scaleX: en.squashX,
        scaleY: en.squashY,
        rot: enRot,
        breathAmp: en.dead ? 0 : 3.8 * en.scale,
        shearX: -enShear,
        waveAmp: en.kind === "boss" ? 3.2 : 1.5,
        waveFreq: 5.5,
        time: this.time + en.id * 0.7,
        alpha: en.dead ? Math.max(0, en.deathTimer / 0.65) : 1.0,
        hitFlash: en.hitFlash,
        ghost: false,
      });

      // Enemy Active Guard Hex Barrier (`ĐỠ ĐÒN`)
      if (!en.dead && en.blockingTimer > 0) {
        this.drawGuardShield(ctx, en.x + en.facing * 42 * en.scale, en.y - 115 * en.scale, 58 * en.scale, 0.82, "#fb7185");
      }
      // Enemy Guard-Broken Stagger Ring (`PHÁ THẾ!`)
      if (!en.dead && en.guardBrokenTimer > 0) {
        ctx.save();
        ctx.strokeStyle = "#fde047";
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.ellipse(en.x, en.y - 215 * en.scale, 34, 10, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      if (!en.dead && en.kind !== "boss" && (en.hp < en.maxHp || en.posture > 0)) {
        const bw = 68 * en.scale;
        const bx = en.x - bw * 0.5;
        const by = en.y - 218 * en.scale;
        ctx.fillStyle = "rgba(4, 9, 20, 0.85)";
        ctx.fillRect(bx - 1, by - 1, bw + 2, en.kind === "brute" ? 11 : 7);
        ctx.fillStyle = "#f43f5e";
        ctx.fillRect(bx, by, bw * (en.hp / en.maxHp), 5);
        if (en.kind === "brute") {
          ctx.fillStyle = "#fbbf24";
          ctx.fillRect(bx, by + 6, bw * (en.posture / 100), 3);
        }
      }
    }

    // 100% Real Hand-Painted Handsome Anime Grey Wolf Hero!
    const powered = (this.dragon.active && this.dragon.phase !== "titlePatrol") || this.wolf.howlLockTimer > 0 || this.wolf.soul >= 100;
    if (powered) {
      drawAnimeAuraHalo(ctx, this.wolf.x, this.wolf.y - 112, 134, this.time, this.dragon.active && this.dragon.phase !== "titlePatrol" ? "cyan" : "silver");
    }
    if (this.wolf.attackTimer > 0 && this.wolf.comboStep === 3 && !this.wolf.isRushAttack) {
      for (const angOff of [-0.17, 0.16]) {
        drawLive2DAnimeSprite(ctx, this.assets.wolfPunch, { x: this.wolf.x + this.wolf.facing * 24, y: this.wolf.y, facing: this.wolf.facing, targetH: 218, pivotX: 0.36, footLiftY: 8, scaleX: this.wolf.sqX, scaleY: this.wolf.sqY, rot: angOff * this.wolf.facing, breathAmp: 0, shearX: 22, waveAmp: 0, waveFreq: 8, time: this.time, alpha: 0.42, hitFlash: 0, ghost: true });
      }
    }
    drawLive2DAnimeSprite(ctx, wImg, {
      x: this.wolf.x,
      y: this.wolf.y + runBounce,
      facing: this.wolf.facing,
      targetH: wInfo.targetH,
      pivotX: wInfo.pivotX,
      footLiftY: 8,
      scaleX: this.wolf.sqX,
      scaleY: this.wolf.sqY,
      rot: wInfo.rot,
      breathAmp: wInfo.breathAmp,
      shearX: wInfo.shearX,
      waveAmp: wInfo.waveAmp,
      waveFreq: 6.2,
      time: this.time,
      alpha: 1.0,
      hitFlash: this.wolf.hitFlash,
      ghost: false,
    });

    // Player Just-Parry / Hold-Guard Lunar Barrier (`E`)
    if (this.wolf.parryTimer > 0 || this.wolf.parrySuccessFlash > 0 || this.wolf.holdingGuard) {
      const strong = this.wolf.parryTimer > 0 || this.wolf.parrySuccessFlash > 0;
      this.drawGuardShield(ctx, this.wolf.x + this.wolf.facing * 38, this.wolf.y - 102, strong ? 72 : 56, strong ? 0.92 : 0.45, strong ? "#38bdf8" : "#93c5fd");
    }

    // Eye Trail
    if (this.eyeTrail.length >= 2) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.lineCap = "round";
      for (let i = 1; i < this.eyeTrail.length; i++) {
        const a = (i / this.eyeTrail.length) * (1 - this.eyeTrail[i].age / 0.24);
        if (a <= 0.01) continue;
        ctx.beginPath();
        ctx.moveTo(this.eyeTrail[i - 1].x, this.eyeTrail[i - 1].y);
        ctx.lineTo(this.eyeTrail[i].x, this.eyeTrail[i].y);
        ctx.strokeStyle = `rgba(56, 189, 248, ${(a * 0.78).toFixed(3)})`;
        ctx.lineWidth = 4.0 * (i / this.eyeTrail.length);
        ctx.stroke();
        ctx.strokeStyle = `rgba(240, 249, 255, ${(a * 0.92).toFixed(3)})`;
        ctx.lineWidth = 1.5 * (i / this.eyeTrail.length);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Axiom Dragon High-Craft 2D Effects: Flowing Whiskers, Jaw-Charge Orb, Wind Ribbons, Dimension Slashes, Meteors, Flares, Bolts!
    if (this.dragon.active) {
      drawDragonWhiskers(ctx, this.dragon.whiskerA, this.dragon.whiskerB, this.dragon.phase === "titlePatrol" ? 0.78 : 0.95);
      if (this.dragon.jawCharge > 0.02) {
        const jx = this.dragon.x + Math.cos(this.dragon.angle) * 14;
        const jy = this.dragon.y + Math.sin(this.dragon.angle) * 14;
        drawJawChargeOrb(ctx, jx, jy, this.dragon.jawCharge, 1.1, this.time);
      }
    }
    for (const wr of this.windRibbons) {
      drawCalligraphicWindRibbon(ctx, wr.x, wr.y, wr.vx, wr.vy, wr.len, wr.curve, wr.halfWidth, wr.tone, 1 - wr.age / wr.life);
    }
    for (const sl of this.dimSlashes) {
      drawDimensionSlash(ctx, sl.x0, sl.y0, sl.x1, sl.y1, sl.carving ? 0.2 : sl.age / sl.life, 1.15, sl.tone);
    }
    for (const m of this.meteors) {
      drawCelestialMeteor(ctx, m.x, m.y, m.vx, m.vy, m.radius, 0.98);
    }
    for (const fl of this.flares) {
      drawAnimeImpactFlare(ctx, fl.x, fl.y, fl.size * (0.75 + (fl.age / fl.life) * 0.5), fl.rot, fl.tone, 1 - fl.age / fl.life);
    }
    for (const b of this.bolts) {
      drawFractalBolt(ctx, b, this.time);
    }

    // Soul Orbs, Phantom Fists, Crescent Punch Arcs, Homing Lances, Particles, Floating Text
    for (const o of this.soulOrbs) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const og = ctx.createRadialGradient(o.x, o.y, 1, o.x, o.y, 18);
      og.addColorStop(0, "#ffffff"); og.addColorStop(0.35, "#38bdf8"); og.addColorStop(1, "rgba(56, 189, 248, 0)");
      ctx.fillStyle = og;
      ctx.beginPath(); ctx.arc(o.x, o.y, 18, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    for (const pf of this.phantomFists) {
      const a = 1 - pf.age / pf.life;
      ctx.save();
      ctx.translate(pf.x, pf.y); ctx.rotate(pf.angle);
      ctx.globalCompositeOperation = "lighter"; ctx.globalAlpha = a * 0.9;
      const g = ctx.createLinearGradient(-60, 0, 28, 0);
      g.addColorStop(0, "rgba(56, 189, 248, 0)"); g.addColorStop(0.65, "rgba(186, 230, 253, 0.9)"); g.addColorStop(1, "#ffffff");
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(-8, 0, 44, 14, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(20, 0, 11 * (0.7 + a * 0.4), 0, Math.PI * 2); ctx.fillStyle = "#ffffff"; ctx.fill();
      ctx.restore();
    }
    for (const arc of this.punchArcs) {
      const t = arc.age / arc.life;
      ctx.save();
      ctx.translate(arc.x, arc.y); ctx.rotate(arc.angle);
      ctx.globalCompositeOperation = "lighter"; ctx.globalAlpha = (1 - t) * 0.96;
      const r = arc.radius * (0.8 + t * 0.4);
      ctx.beginPath();
      ctx.arc(-r * 0.34, 0, r, -1.14, 1.14);
      ctx.arc(-r * 0.57, 0, r * (arc.heavy ? 0.58 : 0.74), 1.0, -1.0, true);
      ctx.closePath();
      const grad = ctx.createRadialGradient(-r * 0.1, 0, r * 0.2, 0, 0, r);
      if (arc.crimson) { grad.addColorStop(0, "#fda4af"); grad.addColorStop(0.62, "#f43f5e"); grad.addColorStop(1, "#ffffff"); }
      else { grad.addColorStop(0, "rgba(56, 189, 248, 0.35)"); grad.addColorStop(0.58, arc.heavy ? "#7dd3fc" : "#bae6fd"); grad.addColorStop(1, "#ffffff"); }
      ctx.fillStyle = grad; ctx.fill();
      ctx.strokeStyle = "#ffffff"; ctx.lineWidth = arc.heavy ? 2.8 : 1.6; ctx.stroke();
      ctx.restore();
    }
    for (const l of this.lances) {
      if (l.trail.length >= 2) {
        ctx.save(); ctx.globalCompositeOperation = "lighter";
        ctx.beginPath(); ctx.moveTo(l.trail[0].x, l.trail[0].y);
        for (let k = 1; k < l.trail.length; k++) ctx.lineTo(l.trail[k].x, l.trail[k].y);
        ctx.strokeStyle = "rgba(186, 230, 253, 0.6)"; ctx.lineWidth = 6.5; ctx.lineCap = "round"; ctx.stroke();
        ctx.restore();
      }
      ctx.save(); ctx.translate(l.x, l.y); ctx.rotate(Math.atan2(l.vy, l.vx)); ctx.globalCompositeOperation = "lighter";
      const g = ctx.createLinearGradient(-48, 0, 28, 0);
      g.addColorStop(0, "rgba(186, 230, 253, 0)"); g.addColorStop(0.55, "rgba(186, 230, 253, 0.96)"); g.addColorStop(1, "#ffffff");
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(28, 0); ctx.lineTo(-4, -9); ctx.lineTo(-48, 0); ctx.lineTo(-4, 9); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    for (const p of this.particles) {
      const a = 1 - p.age / p.life;
      ctx.save(); ctx.globalAlpha = a;
      if (p.kind === "slash") {
        ctx.globalCompositeOperation = "lighter"; ctx.translate(p.x, p.y); ctx.rotate(Math.atan2(p.vy, p.vx)); ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.moveTo(p.size * 2.9, 0); ctx.lineTo(0, -p.size * 0.36); ctx.lineTo(-p.size * 1.6, 0); ctx.lineTo(0, p.size * 0.36); ctx.closePath(); ctx.fill();
      } else if (p.kind === "rubble") {
        ctx.translate(p.x, p.y); ctx.rotate(p.rot ?? 0); ctx.fillStyle = p.color; ctx.fillRect(-p.size * 0.5, -p.size * 0.5, p.size, p.size * 0.8);
      } else {
        ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (p.kind === "dust" ? 0.8 + (1 - a) * 0.85 : a), 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }
    for (const ft of this.texts) {
      const t = ft.age / ft.life;
      const pop = t < 0.14 ? 1 + (0.14 - t) * 2.2 : 1;
      ctx.save(); ctx.translate(ft.x, ft.y); ctx.scale(pop, pop); ctx.globalAlpha = Math.min(1, (1 - t) * 1.4);
      ctx.font = `700 ${ft.crit ? "italic " : ""}${ft.size}px "Chakra Petch", "Be Vietnam Pro", sans-serif`;
      ctx.textAlign = "center"; ctx.lineWidth = 4.5; ctx.strokeStyle = "rgba(4, 9, 20, 0.9)"; ctx.strokeText(ft.text, 0, 0);
      ctx.fillStyle = ft.color; ctx.fillText(ft.text, 0, 0);
      ctx.restore();
    }

    ctx.restore();
    this.drawAmbientPetals(ctx);
    if (this.speedLinesAlpha > 0.02) this.drawAnimeSpeedLines(ctx, vw, vh, this.speedLinesAlpha);
    if (this.skyFlash > 0.02) {
      ctx.fillStyle = `rgba(224, 242, 254, ${(this.skyFlash * 0.18).toFixed(3)})`;
      ctx.fillRect(0, 0, vw, vh);
    }

    // ------------------------------------------------------------------------
    // PASS 2 & 3: WEBGL2 AXIOM DRAGON + VOLUMETRIC TORNADOES + THUNDERCLOUDS +
    // HDR BLOOM + DYNAMIC 2D POINT LIGHTS + SHOCKWAVE REFRACTION!
    // ------------------------------------------------------------------------
    if (this.gl) {
      const cam = { x: camOffX, y: camOffY, zoom, cx: camPivotX, cy: camPivotY };
      this.gl.beginScene(this.glCanvas.width, this.glCanvas.height, this.sceneCanvas, cam);

      // Axiom Rolling GPU Thundercloud Bank w/ Internal Sheet-Lightning!
      this.gl.drawStormCloud(vw, vh, this.stormCloudLevel, this.skyFlash, this.skyFlashX, this.time);

      // Axiom Bát Quái Silver Dragon Magic Seal
      if (this.sealAlpha > 0.02) {
        this.gl.drawSeal(vw, vh, this.sealX, this.sealY, 245, 76, this.sealAlpha * 0.96, this.time);
      }

      // Axiom Volumetric FBM Tornado Funnels (Silver Dragon & Boss Demon!)
      for (const tn of this.tornadoes) {
        const lifeT = tn.age / tn.life;
        const fade = lifeT < 0.15 ? lifeT / 0.15 : lifeT > 0.78 ? (1 - lifeT) / 0.22 : 1;
        this.gl.drawTornado(vw, vh, tn.x, tn.y, 118 * tn.scale, 185 * tn.scale, tn.tilt, fade * 0.94, this.time, tn.crimson);
      }

      for (const sw of this.shockwaves) {
        this.gl.drawShockwave(vw, vh, sw.x, sw.y, sw.maxR, sw.age / sw.life, 0.96, this.time, sw.tint);
      }

      if (this.dragon.active) {
        const d = this.dragon;
        const dLen = this.dragonLen();
        if (d.breathPower > 0.02) {
          const jx = d.x + Math.cos(d.angle) * 14;
          const jy = d.y + Math.sin(d.angle) * 14;
          const bLen = vw * 0.86;
          this.gl.drawBeam(vw, vh, jx, jy, jx + Math.cos(d.angle) * bLen, jy + Math.sin(d.angle) * bLen, 84, d.breathPower, this.time);
        }
        for (const g of d.ghosts) {
          if (!g.active) continue;
          this.gl.drawSilverDragon(vw, vh, g.spine, g.angle, g.bellySign, dLen, this.time, (1 - g.age / g.life) * 0.36, 0, true, 0);
        }
        this.gl.drawSilverDragon(vw, vh, d.spine, d.angle, d.bellySign, dLen, this.time, d.phase === "titlePatrol" ? 0.9 : 0.99, d.charge, false, this.skyFlash);
      }

      const lights: DynamicLight[] = [
        { x: this.wolf.x, y: this.wolf.y - 105, radius: powered ? 290 : 190, r: 0.4, g: 0.82, b: 1.0, intensity: powered ? 0.55 : 0.25 },
      ];
      if (this.dragon.active) {
        lights.push({ x: this.dragon.x, y: this.dragon.y, radius: this.dragon.breathPower > 0.1 ? 520 : 340, r: 0.55, g: 0.9, b: 1.0, intensity: this.dragon.breathPower > 0.1 ? 1.15 : 0.52 });
      }
      for (const tl of this.transientLights) {
        if (lights.length >= 6) break;
        const fade = 1 - tl.age / tl.life;
        lights.push({ ...tl, intensity: tl.intensity * fade * fade });
      }

      const distortions: DistortionWave[] = [];
      for (const sw of this.shockwaves) {
        if (!sw.refract || distortions.length >= 3) continue;
        const p = sw.age / sw.life;
        const sx = (sw.x - camPivotX) * zoom + camPivotX + camOffX;
        const sy = (sw.y - camPivotY) * zoom + camPivotY + camOffY;
        distortions.push({ x: sx / Math.max(1, vw), y: sy / Math.max(1, vh), radius: (sw.maxR * (0.12 + p * 0.88)) / Math.max(1, vh), strength: (1 - p) * 0.032 });
      }

      this.gl.finishAndPresent(vw, vh, {
        time: this.time,
        bloomStrength: 0.54 + this.moonPulse * 0.22 + (this.dragon.breathPower > 0.1 ? 0.2 : 0),
        chroma: this.chroma,
        letterbox: this.letterbox,
        slowMoTint: this.slowMoTimer > 0 ? 1.0 : 0.0,
        vignette: 0.42,
        lights,
        distortions,
      });
    }
  }

  private drawPaintedSanctuaryBackdrop(ctx: CanvasRenderingContext2D, vw: number, vh: number, camOffX: number, camOffY: number, zoom: number) {
    ctx.fillStyle = "#040812";
    ctx.fillRect(0, 0, vw, vh);
    if (this.bgImg.complete && this.bgImg.naturalWidth > 0) {
      const overscan = 1.07 + (zoom - 1) * 0.55;
      const scale = Math.max(vw / this.bgImg.naturalWidth, vh / this.bgImg.naturalHeight) * overscan;
      const dw = this.bgImg.naturalWidth * scale;
      const dh = this.bgImg.naturalHeight * scale;
      ctx.drawImage(this.bgImg, (vw - dw) * 0.5 + camOffX * 0.35, (vh - dh) * 0.5 + camOffY * 0.35, dw, dh);
      ctx.fillStyle = "rgba(4, 10, 22, 0.16)";
      ctx.fillRect(0, 0, vw, vh);
      if (this.moonPulse > 0.02) {
        ctx.save(); ctx.globalCompositeOperation = "lighter";
        const mx = vw * 0.5 + camOffX * 0.18;
        const my = vh * 0.23 + camOffY * 0.18;
        const mg = ctx.createRadialGradient(mx, my, 20, mx, my, Math.min(vw, vh) * 0.48);
        mg.addColorStop(0, `rgba(240, 249, 255, ${(this.moonPulse * 0.55).toFixed(3)})`);
        mg.addColorStop(0.45, `rgba(125, 211, 252, ${(this.moonPulse * 0.25).toFixed(3)})`);
        mg.addColorStop(1, "rgba(56, 189, 248, 0)");
        ctx.fillStyle = mg; ctx.beginPath(); ctx.arc(mx, my, Math.min(vw, vh) * 0.48, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
    }
    for (const s of this.stars) {
      const tw = 0.25 + Math.sin(this.time * (s.bright ? 3.2 : 1.9) + s.phase) * 0.42;
      ctx.fillStyle = `rgba(224, 242, 254, ${Math.max(0, tw).toFixed(2)})`;
      ctx.beginPath(); ctx.arc(s.x * vw + camOffX * 0.08, s.y * vh, s.r, 0, Math.PI * 2); ctx.fill();
    }
    for (const st of this.shootingStars) {
      const a = Math.sin((st.age / st.life) * Math.PI);
      ctx.save(); ctx.globalAlpha = a * 0.85;
      const sg = ctx.createLinearGradient(st.x, st.y, st.x - st.vx * 0.14, st.y - st.vy * 0.14);
      sg.addColorStop(0, "#ffffff"); sg.addColorStop(1, "rgba(186, 230, 253, 0)");
      ctx.strokeStyle = sg; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(st.x, st.y); ctx.lineTo(st.x - st.vx * 0.14, st.y - st.vy * 0.14); ctx.stroke();
      ctx.restore();
    }
  }

  private drawBossRunes(ctx: CanvasRenderingContext2D) {
    for (const r of this.bossRunes) {
      if (r.age < r.telegraphDur) {
        const p = r.age / r.telegraphDur;
        ctx.save(); ctx.globalCompositeOperation = "lighter";
        ctx.strokeStyle = `rgba(244, 63, 94, ${(0.45 + p * 0.5).toFixed(2)})`; ctx.lineWidth = 2.6;
        ctx.beginPath(); ctx.ellipse(r.x, this.groundY + 4, r.radius, r.radius * 0.22, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = `rgba(244, 63, 94, ${(0.12 + p * 0.3).toFixed(2)})`;
        ctx.beginPath(); ctx.ellipse(r.x, this.groundY + 4, r.radius * p, r.radius * 0.22 * p, 0, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      } else {
        const a = 1 - (r.age - r.telegraphDur) / r.eruptDur;
        ctx.save(); ctx.globalCompositeOperation = "lighter";
        const g = ctx.createLinearGradient(r.x - r.radius, 0, r.x + r.radius, 0);
        g.addColorStop(0, "rgba(244, 63, 94, 0)"); g.addColorStop(0.35, `rgba(244, 63, 94, ${(0.6 * a).toFixed(2)})`); g.addColorStop(0.5, `rgba(255, 228, 230, ${(0.95 * a).toFixed(2)})`); g.addColorStop(0.65, `rgba(244, 63, 94, ${(0.6 * a).toFixed(2)})`); g.addColorStop(1, "rgba(244, 63, 94, 0)");
        ctx.fillStyle = g; ctx.fillRect(r.x - r.radius, this.groundY - 480, r.radius * 2, 488);
        ctx.restore();
      }
    }
  }

  private drawGuardShield(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, alpha: number, color: string) {
    ctx.save();
    ctx.translate(x, y);
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = Math.min(1, alpha);
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + this.time * 2.2;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = color === "#fb7185" ? "rgba(244, 63, 94, 0.2)" : "rgba(56, 189, 248, 0.22)";
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
  }

  private drawAmbientPetals(ctx: CanvasRenderingContext2D) {
    ctx.save();
    for (const p of this.petals) {
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.phase);
      ctx.fillStyle = p.depth > 0.9 ? "rgba(224, 242, 254, 0.72)" : "rgba(186, 230, 253, 0.36)";
      ctx.beginPath(); ctx.ellipse(0, 0, p.size, p.size * 0.44, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  private drawAnimeSpeedLines(ctx: CanvasRenderingContext2D, vw: number, vh: number, alpha: number) {
    ctx.save(); ctx.globalCompositeOperation = "lighter";
    ctx.strokeStyle = `rgba(224, 242, 254, ${(alpha * 0.38).toFixed(3)})`;
    const cx = vw * 0.5; const cy = vh * 0.5;
    const maxR = Math.hypot(cx, cy) * 1.1; const innerR = Math.min(vw, vh) * 0.35;
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2 + Math.sin(this.time * 40 + i) * 0.04;
      const r0 = innerR + ((i * 37) % 90);
      ctx.lineWidth = i % 3 === 0 ? 2.6 : 1.2;
      ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); ctx.lineTo(cx + Math.cos(a) * maxR, cy + Math.sin(a) * maxR); ctx.stroke();
    }
    ctx.restore();
  }

  private drawShadow(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, alpha: number) {
    ctx.save(); ctx.globalAlpha = Math.max(0, alpha * 0.62); ctx.fillStyle = "#020617";
    ctx.beginPath(); ctx.ellipse(x, y + 4, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  private emitHud() {
    const boss = this.enemies.find((e) => e.kind === "boss" && !e.dead) ?? null;
    const totalDragonDur = this.dragon.overdrive ? 15.6 : 13.6;
    const cdMul = this.getCdMul();
    const dragonCombat = this.dragon.active && this.dragon.phase !== "titlePatrol";
    const skillNameMap: Record<SilverDragonState["phase"], string> = {
      idle: "",
      titlePatrol: "",
      howl: "NGÂN LONG GIÁNG THẾ",
      jawCharge: "TỤ KHÍ NGÂN NGUYỆT",
      breath: "NGÂN NGUYỆT LONG TỨC",
      cyclone: "CUỒNG PHONG VÒI RỒNG",
      slash: "THẬP TỰ ĐOẠN KHÔNG",
      thunder: "THIÊN LÔI GIÁNG THẾ",
      guardian: "NGÂN LONG HỘ VỆ",
      ascend: "NGÂN LONG HỒI THIÊN",
    };

    this.onHud({
      mode: this.mode,
      variant: this.variant,
      hp: Math.round(this.wolf.hp),
      maxHp: this.wolf.maxHp,
      posture: Math.round(this.wolf.posture),
      soul: Math.round(this.wolf.soul),
      wave: this.wave,
      duelRound: this.duelRound,
      playerWins: this.playerWins,
      bossWins: this.bossWins,
      score: Math.round(this.score),
      kills: this.kills,
      combo: this.combo,
      maxCombo: this.maxCombo,
      comboMoveName: this.comboMoveName,
      dragonActive: dragonCombat,
      dragonTimeLeft: dragonCombat ? Math.max(0, totalDragonDur - this.dragon.elapsed) : 0,
      dragonSkillName: skillNameMap[this.dragon.phase] ?? "",
      rushCooldownFrac: Math.min(1, this.wolf.rushCooldown / (1.22 * cdMul)),
      dashCooldownFrac: Math.min(1, this.wolf.dashCooldown / (0.44 * cdMul)),
      parryCooldownFrac: Math.min(1, this.wolf.parryCooldown / (0.58 * cdMul)),
      boss: boss
        ? {
            name: boss.name,
            hp: Math.round(boss.hp),
            maxHp: boss.maxHp,
            posture: Math.round(boss.posture),
            enraged: boss.enraged,
            guardBroken: boss.guardBrokenTimer > 0,
          }
        : null,
      paused: this.paused,
      ultBannerVisible: dragonCombat && this.dragon.elapsed < 1.65,
      ultBannerSub: this.dragon.overdrive ? "OVERDRIVE 2 TẦNG · BÁT ĐẠI NGÂN LONG KỸ" : "TUYỆT KỸ TRIỆU HỒI · HOÀNG GIA NGÂN LONG",
      ultBannerTitle: this.dragon.overdrive ? "NGÂN LONG ĐẠI DIỆT" : "NGÂN LONG GIÁNG THẾ",
      callout: this.callout ? { text: this.callout.text, sub: this.callout.sub, tone: this.callout.tone } : null,
      waveBanner: this.waveBanner ? { title: this.waveBanner.title, sub: this.waveBanner.sub, isBoss: this.waveBanner.isBoss } : null,
      relics: { ...this.relics },
    });
  }
}
