// ============================================================================
// SILVERFANG: LUNA DRAGON — AAA 2.5D ACTION BRAWLER ENGINE
// Architecture:
// - Live-Engine Title Screen w/ Gliding Silver Dragon Patrol
// - 18-Bone Articulated Skeletal Wolf Hero (SilverfangRig) + Verlet Cloth/Tail
// - 3 Distinct Articulated Demon Archetypes + Multi-Phase Enraging Boss
// - Multi-Pass WebGL2 HDR Bloom + Dynamic 2D Point Lights + Shockwave Refraction
// - Frame-Data Combat (Startup/Active/Recovery), Input Buffer, Witch-Time & Parry
// - Physical Homing Soul Orbs + Hades-Style Post-Boss Relic Upgrades!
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
  ensureAdaptiveMusic,
  playAirSlam,
  playBossRoar,
  playComboTierUp,
  playDash,
  playDragonBreath,
  playDragonLance,
  playEnemyKo,
  playParryClang,
  playPerfectDodge,
  playPlayerHurt,
  playPunchHit,
  playSoulOrb,
  playThunderStrike,
  playWhoosh,
  playWolfHowlSummon,
  setBgmIntensity,
} from "./audio";

export type RelicId = "might" | "haste" | "dragon";
type EnemyKind = "raider" | "brute" | "boss";

export interface HudSnapshot {
  mode: "title" | "playing" | "relic" | "gameover";
  hp: number;
  maxHp: number;
  soul: number;
  wave: number;
  score: number;
  kills: number;
  combo: number;
  maxCombo: number;
  comboMoveName: string;
  dragonActive: boolean;
  dragonTimeLeft: number;
  rushCooldownFrac: number;
  dashCooldownFrac: number;
  parryCooldownFrac: number;
  boss: { name: string; hp: number; maxHp: number; enraged: boolean } | null;
  paused: boolean;
  ultBannerVisible: boolean;
  callout: { text: string; sub: string; tone: "silver" | "cyan" | "crimson" } | null;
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

interface LightningBolt {
  pts: Array<{ x: number; y: number }>;
  branches: Array<Array<{ x: number; y: number }>>;
  age: number;
  life: number;
  width: number;
}

interface SilverLance {
  x: number;
  y: number;
  vx: number;
  vy: number;
  trail: Array<{ x: number; y: number }>;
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
  scale: number;
  hitFlash: number;
  stunTimer: number;
  attackState: "chase" | "windup" | "strike" | "recover";
  attackPattern: "slash" | "slam" | "runes";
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

interface SilverDragonState {
  active: boolean;
  phase: "idle" | "titlePatrol" | "howl" | "breath" | "thunder" | "sweep" | "guardian" | "ascend";
  elapsed: number;
  phaseElapsed: number;
  x: number;
  y: number;
  angle: number;
  speed: number;
  bellySign: number;
  bellyTarget: 1 | -1;
  charge: number;
  breathPower: number;
  breathHitTimer: number;
  thunderFired: boolean;
  sweepHitId: number;
  guardianLunge: number;
  spine: SpineNode[];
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

function buildFractalBolt(x0: number, y0: number, x1: number, y1: number, depth: number): Array<{ x: number; y: number }> {
  const out: Array<{ x: number; y: number }> = [{ x: x0, y: y0 }];
  const sub = (ax: number, ay: number, bx: number, by: number, disp: number, d: number) => {
    if (d <= 0) {
      out.push({ x: bx, y: by });
      return;
    }
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const off = ((Math.random() + Math.random()) * 0.5 - 0.5) * 2 * disp;
    const mx = (ax + bx) * 0.5 + nx * off;
    const my = (ay + by) * 0.5 + ny * off;
    sub(ax, ay, mx, my, disp * 0.55, d - 1);
    sub(mx, my, bx, by, disp * 0.55, d - 1);
  };
  sub(x0, y0, x1, y1, Math.hypot(x1 - x0, y1 - y0) * 0.16, depth);
  return out;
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

  private mode: "title" | "playing" | "relic" | "gameover" = "title";
  private paused = false;
  private keys = new Set<string>();
  private rafId = 0;
  private lastTime = 0;
  private time = 0;

  // AAA Juice, Time-Scale, Dynamic Camera & Post-FX Signals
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
  private speedLinesAlpha = 0;
  private stormIntensity = 0.22;
  private nextAttackId = 1;
  private nextEnemyId = 1;

  // Live Battle Dynamic Point Lights (fed directly to WebGL2 POST_FRAG!)
  private transientLights: Array<DynamicLight & { age: number; life: number }> = [];

  private callout: { text: string; sub: string; tone: "silver" | "cyan" | "crimson"; timer: number } | null = null;
  private waveBanner: { title: string; sub: string; isBoss: boolean; timer: number } | null = null;

  // Permanent Run Relics (Hades-style upgrades after Boss Waves!)
  private relics = { might: 0, haste: 0, dragon: 0 };

  // Fighting-Game Input Buffers
  private buf = { punch: 0, jump: 0, dash: 0, rush: 0, parry: 0, summon: 0 };

  private wolf = {
    x: 420,
    y: 620,
    vx: 0,
    vy: 0,
    facing: 1 as 1 | -1,
    hp: 100,
    maxHp: 100,
    soul: 100,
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
  private bolts: LightningBolt[] = [];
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
      // Offscreen high-res 2D canvas fed directly into our WebGL2 HDR Bloom & Post-Process Compositor!
      fallback2DCanvas.style.display = "none";
      this.sceneCanvas = document.createElement("canvas");
    } else {
      // Graceful fallback if WebGL2 unavailable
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
    const ghosts = Array.from({ length: 6 }, () => ({
      active: false,
      age: 0,
      life: 0.34,
      angle: 0,
      bellySign: 1,
      spine: Array.from({ length: DRAGON_SEGMENTS }, () => ({ x: 0, y: 0, angle: 0 })),
    }));
    return {
      active: false,
      phase: "idle",
      elapsed: 0,
      phaseElapsed: 0,
      x: 0,
      y: -300,
      angle: 0,
      speed: 520,
      bellySign: 1,
      bellyTarget: 1,
      charge: 0,
      breathPower: 0,
      breathHitTimer: 0,
      thunderFired: false,
      sweepHitId: 0,
      guardianLunge: 0,
      spine,
      ghosts,
      ghostTimer: 0,
    };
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

  /** Launches live animated Sanctuary Title Screen w/ patrolling Silver Dragon! */
  private enterTitleScene() {
    this.mode = "title";
    this.paused = false;
    setBgmIntensity("title");
    this.wolf.x = this.vw * 0.34;
    this.wolf.y = this.groundY;
    this.wolf.vx = 0;
    this.wolf.vy = 0;
    this.wolf.facing = 1;
    this.wolf.grounded = true;
    this.eyeTrail = [];

    // Put Imperial Silver Dragon into majestic live sky patrol above the Full Moon!
    const d = this.dragon;
    d.active = true;
    d.phase = "titlePatrol";
    d.elapsed = 0;
    d.phaseElapsed = 0;
    d.x = this.vw * 0.65;
    d.y = this.vh * 0.28;
    d.angle = Math.PI;
    d.bellyTarget = -1;
    d.bellySign = -1;
    d.charge = 0.42;
    const dLen = Math.max(460, Math.min(600, this.vw * 0.36));
    const segLen = dLen / (DRAGON_SEGMENTS - 1);
    for (let i = 0; i < DRAGON_SEGMENTS; i++) {
      d.spine[i].x = d.x + segLen * i;
      d.spine[i].y = d.y;
      d.spine[i].angle = Math.PI;
    }

    this.camZoom = 1.04;
    this.camZoomTarget = 1.04;
    this.emitHud();
  }

  public startNewGame = () => {
    ensureAdaptiveMusic();
    setBgmIntensity("combat");
    this.mode = "playing";
    this.paused = false;
    this.wave = 1;
    this.waveDelay = 0;
    this.score = 0;
    this.kills = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.prevTier = 0;
    this.comboTimer = 0;
    this.relics = { might: 0, haste: 0, dragon: 0 };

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
    this.moonPulse = 0.35;
    this.skyFlash = 0.2;
    this.speedLinesAlpha = 0;
    this.sealAlpha = 0;
    this.callout = null;
    this.buf = { punch: 0, jump: 0, dash: 0, rush: 0, parry: 0, summon: 0 };

    const w = this.wolf;
    w.x = Math.max(200, this.vw * 0.32);
    w.y = this.groundY;
    w.vx = 0;
    w.vy = 0;
    w.facing = 1;
    w.hp = 100;
    w.maxHp = 100;
    w.soul = 100; // Ready on Frame 1!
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

    // Gracefully ascend title patrol dragon into the sky!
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
    this.lances = [];
    this.bossRunes = [];
    this.transientLights = [];

    playWhoosh(0.8);
    this.spawnWave(1);
    this.emitHud();
  };

  public selectRelic = (id: RelicId) => {
    if (this.mode !== "relic") return;
    if (id === "might") {
      this.relics.might++;
      this.wolf.hp = this.wolf.maxHp;
      this.showCallout("NGÂN QUYỀN CUỒNG BẠO", "+25% SÁT THƯƠNG · HỒI ĐẦY HP", "silver", 1.7);
    } else if (id === "haste") {
      this.relics.haste++;
      this.wolf.hp = Math.min(this.wolf.maxHp, this.wolf.hp + 45);
      this.showCallout("THẦN TỐC NGUYỆT ẢNH", "-30% HỒI CHIÊU · +15% TỐC ĐỘ", "cyan", 1.7);
    } else {
      this.relics.dragon++;
      this.wolf.maxHp += 30;
      this.wolf.hp = Math.min(this.wolf.maxHp, this.wolf.hp + 60);
      this.wolf.soul = 100;
      this.showCallout("LONG HỒN BẤT DIỆT", "+30 MAX HP · LONG HỒN 100%", "cyan", 1.7);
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
      if (!this.paused) {
        this.update(realDt);
      }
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
      if ([" ", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(k)) {
        e.preventDefault();
      }
      const fresh = !this.keys.has(k);
      this.keys.add(k);
      if (!fresh) return;

      if (this.mode === "title") {
        if (k === "enter" || k === " " || k === "j") this.startNewGame();
        else if (k === "f") this.toggleFullscreen();
        return;
      }
      if (this.mode === "relic") {
        if (k === "1") this.selectRelic("might");
        else if (k === "2") this.selectRelic("haste");
        else if (k === "3") this.selectRelic("dragon");
        return;
      }
      if (this.mode === "gameover") {
        if (k === "enter" || k === " ") this.startNewGame();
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
      else if (k === "r" || k === "q") this.buf.summon = 0.18;
      else if (k === "f") this.toggleFullscreen();
    });

    window.addEventListener("keyup", (e) => {
      this.keys.delete(e.key.toLowerCase());
    });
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

  private impulseSquash(sx: number, sy: number) {
    this.wolf.sqX = sx;
    this.wolf.sqY = sy;
    this.wolf.sqXv = (sx - 1) * 5;
    this.wolf.sqYv = (sy - 1) * 5;
  }

  private showCallout(text: string, sub: string, tone: "silver" | "cyan" | "crimson", dur = 1.2) {
    this.callout = { text, sub, tone, timer: dur };
  }

  public triggerPunchCombo = () => {
    ensureAdaptiveMusic();
    this.buf.punch = 0.16;
  };
  public triggerLunarRush = () => {
    ensureAdaptiveMusic();
    this.buf.rush = 0.16;
  };
  public triggerParry = () => {
    ensureAdaptiveMusic();
    this.buf.parry = 0.14;
  };
  public triggerDash = () => {
    ensureAdaptiveMusic();
    this.buf.dash = 0.14;
  };
  public triggerDragonSummon = () => {
    ensureAdaptiveMusic();
    this.buf.summon = 0.18;
  };

  private getDmgMul() {
    return 1 + this.relics.might * 0.25;
  }
  private getCdMul() {
    return Math.pow(0.7, this.relics.haste);
  }
  private getSoulMul() {
    return 1 + this.relics.dragon * 0.4;
  }

  private consumeBuffers() {
    const w = this.wolf;
    if (this.mode !== "playing") return;

    if (this.buf.summon > 0 && !this.dragon.active && w.soul >= 100) {
      this.buf.summon = 0;
      this.executeDragonSummon();
      return;
    }
    if (w.howlLockTimer > 0) return;

    // Instant Dash Cancel out of any recovery!
    if (this.buf.dash > 0 && w.dashCooldown <= 0 && w.dashTimer <= 0) {
      this.buf.dash = 0;
      this.executeDash();
      return;
    }
    if (this.buf.parry > 0 && w.parryCooldown <= 0 && w.attackTimer <= 0.12 && !w.isAirSlam) {
      this.buf.parry = 0;
      this.executeParry();
      return;
    }
    if (this.buf.jump > 0 && (w.grounded || w.coyoteTimer > 0 || w.jumpsLeft > 0) && !w.isAirSlam) {
      this.buf.jump = 0;
      this.executeJump();
    }
    if (this.buf.rush > 0 && w.rushCooldown <= 0 && w.attackTimer <= 0.12 && !w.isAirSlam) {
      this.buf.rush = 0;
      this.executeLunarRush();
      return;
    }
    if (this.buf.punch > 0 && w.attackTimer <= 0.085 && w.dashTimer <= 0.05 && !w.isAirSlam) {
      this.buf.punch = 0;
      const holdDown = this.keys.has("s") || this.keys.has("arrowdown");
      if (!w.grounded && holdDown) this.executeAirSlam();
      else if (!w.grounded) this.executeAirComboStep();
      else this.executeGroundComboStep();
    }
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
    w.dashCooldown = 0.45 * this.getCdMul();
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
        en.attackState === "strike" || (en.attackState === "windup" && en.stateTimer < 0.23);
      if (threatening && Math.abs(en.x - w.x) < 180 * en.scale && Math.abs(en.y - w.y) < 130) {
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
    if (!this.dragon.active) w.soul = Math.min(100, w.soul + 25 * this.getSoulMul());
    this.slowMoTimer = 0.44;
    this.slowMoFactor = 0.24;
    this.camZoomTarget = 1.09;
    this.chroma = 0.009;
    this.skyFlash = Math.max(this.skyFlash, 0.45);
    this.speedLinesAlpha = 0.82;
    playPerfectDodge();
    this.spawnAfterimage();
    this.addLight(w.x, w.y - 95, 340, 0.35, 0.92, 1.0, 1.1, 0.45);
    this.shockwaves.push({ x: w.x, y: w.y - 95, maxR: 250, age: 0, life: 0.48, tint: 2, refract: true });
    this.showCallout("LƯỚT TRÁNH HOÀN HẢO", "+25% LONG HỒN · THỜI GIAN CHẬM", "cyan", 1.28);
    if (en) en.stunTimer = Math.max(en.stunTimer, 0.7);
  }

  private executeParry() {
    const w = this.wolf;
    w.parryTimer = 0.26;
    w.parryCooldown = 0.62 * this.getCdMul();
    w.vx *= 0.25;
    this.impulseSquash(0.92, 1.1);
    playWhoosh(1.55);
    this.shockwaves.push({ x: w.x + w.facing * 26, y: w.y - 96, maxR: 118, age: 0, life: 0.24, tint: 2, refract: false });
  }

  private triggerPerfectParry(attacker: Enemy | null) {
    const w = this.wolf;
    w.parryTimer = 0;
    w.parryCooldown = 0.1;
    w.parrySuccessFlash = 0.36;
    w.invulnTimer = Math.max(w.invulnTimer, 0.75);
    w.hp = Math.min(w.maxHp, w.hp + 12);
    if (!this.dragon.active) w.soul = Math.min(100, w.soul + 24 * this.getSoulMul());

    this.hitStop = 0.088;
    this.slowMoTimer = 0.24;
    this.slowMoFactor = 0.34;
    this.camZoomTarget = 1.1;
    this.camShake = Math.max(this.camShake, 11);
    this.chroma = 0.011;
    this.skyFlash = 0.65;
    this.speedLinesAlpha = 0.94;
    playParryClang();
    this.addLight(w.x + w.facing * 40, w.y - 98, 400, 0.45, 0.95, 1.0, 1.35, 0.45);
    this.shockwaves.push({ x: w.x + w.facing * 42, y: w.y - 98, maxR: 280, age: 0, life: 0.5, tint: 2, refract: true });
    this.showCallout("PHẢN ĐÒN HOÀN HẢO", "+12 HP · +24% LONG HỒN · PHÁ THẾ", "cyan", 1.35);

    for (const en of this.enemies) {
      if (en.dead) continue;
      if (Math.abs(en.x - w.x) < 235) {
        const dir = en.x >= w.x ? 1 : -1;
        this.damageEnemy(en, Math.round((attacker && en.id === attacker.id ? 34 : 20) * this.getDmgMul()), dir * 430, -215, 1.6, false, true);
      }
    }
  }

  /** 5-Hit Choreographed Ground Martial-Arts Combo! */
  private executeGroundComboStep() {
    const w = this.wolf;
    w.isRushAttack = false;
    w.airComboStep = 0;
    w.comboStep = w.comboWindow > 0 ? (w.comboStep % 5) + 1 : 1;
    w.attackId = this.nextAttackId++;
    this.comboMoveName = COMBO_NAMES[w.comboStep - 1];

    const durMap = [0.22, 0.24, 0.42, 0.31, 0.48];
    w.attackDur = durMap[w.comboStep - 1];
    w.attackTimer = w.attackDur;
    w.comboWindow = w.attackDur + 0.58;

    const near = this.findNearestEnemy(300);
    if (near && Math.abs(near.x - w.x) > 14) {
      w.facing = near.x >= w.x ? 1 : -1;
    }

    if (w.comboStep === 5) {
      // Real fighting-game anticipation pullback (0.10s coil -> explosive detonation!)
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
        ? w.facing === 1
          ? -1.06
          : -2.08
        : w.comboStep === 2
          ? w.facing === 1
            ? -0.22
            : Math.PI + 0.22
          : w.facing === 1
            ? 0
            : Math.PI;
    this.punchArcs.push({
      x: fistX,
      y: fistY,
      angle: arcAng,
      radius: w.comboStep === 4 ? 94 : w.comboStep === 2 ? 76 : 64,
      age: 0,
      life: w.comboStep === 4 ? 0.28 : 0.18,
      heavy: w.comboStep === 4,
    });
    this.addLight(fistX, fistY, 210, 0.42, 0.85, 1.0, 0.72, 0.18);

    if (w.comboStep === 4) {
      for (let i = 0; i < 12; i++) {
        this.particles.push({
          x: fistX + (Math.random() - 0.5) * 44,
          y: fistY + 26,
          vx: w.facing * (50 + Math.random() * 160),
          vy: -340 - Math.random() * 400,
          size: 3.5 + Math.random() * 4.2,
          age: 0,
          life: 0.36 + Math.random() * 0.22,
          color: i % 2 === 0 ? "#e0f2fe" : "#38bdf8",
          kind: "slash",
        });
      }
    }

    this.resolveWolfMeleeHit(w.comboStep, false);
    if (this.dragon.active && this.dragon.phase === "guardian") {
      this.fireDragonGuardianLance();
    }
  }

  /** Fires on active frame of Hit 5 (Moon-Breaker Finisher) right after pullback coil! */
  private detonateMoonBreakerFinisher() {
    const w = this.wolf;
    w.finisherPendingHit = false;
    w.vx = w.facing * 640;
    this.impulseSquash(1.34, 0.76);
    this.spawnAfterimage();
    this.spawnDustBurst(w.x - w.facing * 32, w.y, 12);

    const fistX = w.x + w.facing * 124;
    const fistY = w.y - 102;
    this.punchArcs.push({
      x: fistX,
      y: fistY,
      angle: w.facing === 1 ? 0 : Math.PI,
      radius: 122,
      age: 0,
      life: 0.3,
      heavy: true,
    });
    this.shockwaves.push({ x: fistX + w.facing * 24, y: fistY, maxR: 280, age: 0, life: 0.54, tint: 0, refract: true });
    this.addLight(fistX, fistY, 420, 0.52, 0.9, 1.0, 1.35, 0.36);
    this.camZoomTarget = 1.08;
    this.camKickX = w.facing * 20;
    this.camShake = Math.max(this.camShake, 13);
    this.chroma = 0.0095;
    this.skyFlash = Math.max(this.skyFlash, 0.38);
    this.speedLinesAlpha = 0.88;

    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2 + Math.random() * 0.16;
      const spd = 250 + Math.random() * 440;
      this.particles.push({
        x: fistX + w.facing * 18,
        y: fistY,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 4 + Math.random() * 5,
        age: 0,
        life: 0.42 + Math.random() * 0.28,
        color: i % 2 === 0 ? "#ffffff" : "#7dd3fc",
        kind: "slash",
      });
    }

    this.resolveWolfMeleeHit(5, false);
    if (this.dragon.active && this.dragon.phase === "guardian") {
      this.fireDragonGuardianLance();
    }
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
    this.punchArcs.push({
      x: fx,
      y: fy,
      angle: w.facing === 1 ? (w.airComboStep === 3 ? 0.35 : -0.15) : Math.PI - (w.airComboStep === 3 ? 0.35 : -0.15),
      radius: w.airComboStep === 3 ? 98 : 72,
      age: 0,
      life: 0.21,
      heavy: w.airComboStep === 3,
    });
    this.addLight(fx, fy, 220, 0.45, 0.86, 1.0, 0.78, 0.2);
    if (w.airComboStep === 3) {
      this.shockwaves.push({ x: fx, y: fy, maxR: 185, age: 0, life: 0.38, tint: 0, refract: true });
    }
    this.resolveWolfMeleeHit(w.airComboStep === 3 ? 5 : 2, true);
    if (this.dragon.active && this.dragon.phase === "guardian") {
      this.fireDragonGuardianLance();
    }
  }

  private executeAirSlam() {
    const w = this.wolf;
    w.isAirSlam = true;
    w.attackId = this.nextAttackId++;
    w.attackTimer = 0.65;
    w.vx = w.facing * 280;
    w.vy = 1420;
    this.comboMoveName = "THIÊN LANG TRỤY KÍCH";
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
      if (Math.abs(en.x - w.x) < 265) {
        const dir = en.x >= w.x ? 1 : -1;
        this.damageEnemy(en, Math.round(46 * this.getDmgMul()), dir * 430, -580, 0.7, false, true);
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
      this.phantomFists.push({
        x: w.x + w.facing * (48 + Math.random() * 32),
        y: w.y - 100 + spread,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        angle: ang,
        age: 0,
        life: 0.17 + Math.random() * 0.07,
      });
    }
  }

  private executeLunarRush() {
    const w = this.wolf;
    w.rushCooldown = 1.25 * this.getCdMul();
    w.isRushAttack = true;
    w.attackId = this.nextAttackId++;
    w.attackDur = 0.32;
    w.attackTimer = 0.32;
    w.invulnTimer = Math.max(w.invulnTimer, 0.32);
    w.vx = w.facing * 1200;
    w.vy = 0;
    this.impulseSquash(1.34, 0.78);
    this.comboMoveName = "LANG TRẢO XUNG KÍCH";
    this.camKickX = w.facing * 15;
    this.chroma = 0.006;
    this.addLight(w.x, w.y - 95, 290, 0.45, 0.88, 1.0, 1.0, 0.28);
    playDash();
    playWhoosh(0.68);
    this.spawnAfterimage();
    this.shockwaves.push({ x: w.x, y: w.y - 90, maxR: 170, age: 0, life: 0.38, tint: 0, refract: true });
  }

  private executeDragonSummon() {
    const w = this.wolf;
    w.soul = 0;
    w.howlLockTimer = 0.96;
    w.invulnTimer = 2.3;
    w.attackTimer = 0;
    w.finisherPendingHit = false;
    w.flurryTicksLeft = 0;
    w.isAirSlam = false;
    w.vx = 0;
    this.comboMoveName = "NGÂN LONG GIÁNG THẾ";
    setBgmIntensity("dragon");

    this.sealX = w.x;
    this.sealY = w.y - 12;
    this.sealAlpha = 1.0;
    this.moonPulse = 1.0;
    this.skyFlash = 0.95;
    this.speedLinesAlpha = 0.96;
    this.chroma = 0.012;
    this.camShake = 15;
    this.camZoomTarget = 1.1;

    playWolfHowlSummon();
    this.addLight(w.x, w.y - 110, 520, 0.52, 0.88, 1.0, 1.45, 0.9);
    this.shockwaves.push({ x: w.x, y: w.y - 84, maxR: 340, age: 0, life: 0.8, tint: 0, refract: true });
    this.shockwaves.push({ x: w.x, y: w.y - 84, maxR: 220, age: 0.08, life: 0.64, tint: 2, refract: false });

    const moonX = this.vw * 0.5;
    const moonY = -110;
    const dLen = Math.max(500, Math.min(660, this.vw * 0.4));
    const segLen = dLen / (DRAGON_SEGMENTS - 1);
    const initAng = Math.atan2(w.y - 240 - moonY, w.x - moonX);

    const d = this.dragon;
    d.active = true;
    d.phase = "howl";
    d.elapsed = 0;
    d.phaseElapsed = 0;
    d.x = moonX;
    d.y = moonY;
    d.angle = initAng;
    d.speed = 740;
    d.bellyTarget = Math.cos(initAng) >= 0 ? 1 : -1;
    d.bellySign = d.bellyTarget;
    d.charge = 1.0;
    d.breathPower = 0;
    d.breathHitTimer = 0;
    d.thunderFired = false;
    d.sweepHitId = this.nextAttackId++;
    d.guardianLunge = 0;
    for (let i = 0; i < DRAGON_SEGMENTS; i++) {
      d.spine[i].x = d.x - Math.cos(initAng) * segLen * i;
      d.spine[i].y = d.y - Math.sin(initAng) * segLen * i;
      d.spine[i].angle = initAng;
    }

    this.emitHud();
  }

  private fireDragonGuardianLance() {
    const target = this.findNearestEnemy(980);
    const d = this.dragon;
    d.guardianLunge = 1.0;
    const aim = target
      ? Math.atan2(target.y - 88 - d.y, target.x - d.x)
      : this.wolf.facing === 1
        ? 0.22
        : Math.PI - 0.22;
    const spd = 1020;
    playDragonLance();
    this.lances.push({
      x: d.x + Math.cos(d.angle) * 24,
      y: d.y + Math.sin(d.angle) * 24,
      vx: Math.cos(aim) * spd,
      vy: Math.sin(aim) * spd,
      trail: [{ x: d.x, y: d.y }],
      age: 0,
      life: 1.25,
      damage: Math.round(25 * this.getDmgMul()),
    });
  }

  private resolveWolfMeleeHit(step: number, aerial: boolean) {
    const w = this.wolf;
    const rangeX = step === 5 ? 236 : step === 4 ? 190 : 178;
    const dmgTable = [16, 22, 11, 29, 52];
    const dmg = Math.round(dmgTable[Math.min(4, Math.max(0, step - 1))] * this.getDmgMul());
    let landed = false;

    for (const en of this.enemies) {
      if (en.dead) continue;
      const dx = en.x - w.x;
      const dy = Math.abs(en.y - w.y);
      if (dx * w.facing > -40 && Math.abs(dx) < rangeX && dy < (aerial ? 180 : 155)) {
        const kbX = w.facing * (step === 5 ? 760 : step === 4 ? 160 : 225);
        const kbY = aerial ? -370 : step === 4 ? -645 : step === 5 ? -340 : -125;
        this.damageEnemy(en, dmg, kbX, kbY, step >= 4 ? 0.58 : 0.3, false, step >= 4);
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

  private damageEnemy(
    en: Enemy,
    amount: number,
    kbX: number,
    kbY: number,
    stun: number,
    fromDragon: boolean,
    isCrit = false
  ) {
    if (en.dead) return;
    en.hp = Math.max(0, en.hp - amount);
    en.hitFlash = 1.0;
    en.squashX = 0.76;
    en.squashY = 1.26;
    en.stunTimer = Math.max(en.stunTimer, en.kind === "boss" ? stun * 0.45 : stun);
    const kbMul = en.kind === "boss" ? 0.3 : en.kind === "brute" ? 0.6 : 1.0;
    en.vx = kbX * kbMul;
    en.vy = Math.min(en.vy, kbY * kbMul);
    if (en.kind !== "boss") en.attackState = "chase";

    // Boss Phase 2 Enrage at 50% HP!
    if (en.kind === "boss" && !en.enraged && en.hp > 0 && en.hp <= en.maxHp * 0.5) {
      en.enraged = true;
      playBossRoar();
      this.camShake = Math.max(this.camShake, 14);
      this.chroma = 0.01;
      this.addLight(en.x, en.y - 120, 440, 1.0, 0.16, 0.32, 1.4, 0.6);
      this.shockwaves.push({ x: en.x, y: en.y - 110, maxR: 320, age: 0, life: 0.6, tint: 1, refract: true });
      this.showCallout("MA VƯƠNG CUỒNG NỘ!", "GIAI ĐOẠN 2 · ĐÒN ĐÁNH NHANH & MẠNH HƠN", "crimson", 1.7);
    }

    this.combo++;
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;
    this.comboTimer = 3.3;
    const tier = comboTier(this.combo);
    if (tier > this.prevTier && tier >= 4) playComboTierUp();
    this.prevTier = tier;

    this.score += amount * (1 + Math.min(6, Math.floor(this.combo / 7)));
    if (!fromDragon && !this.dragon.active) {
      this.wolf.soul = Math.min(100, this.wolf.soul + (amount >= 30 ? 11 : 6) * this.getSoulMul());
    }

    const hx = en.x + (Math.random() - 0.5) * 32;
    const hy = en.y - 98 * en.scale + (Math.random() - 0.5) * 26;
    this.texts.push({
      x: hx,
      y: hy,
      vy: -108,
      text: fromDragon ? `★ ${amount}` : isCrit ? `${amount}!` : `${amount}`,
      color: fromDragon ? "#e0f2fe" : isCrit ? "#7dd3fc" : "#f8fafc",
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
        color: fromDragon ? "#e0f2fe" : i % 2 === 0 ? "#bae6fd" : "#ffffff",
        kind: i % 3 === 0 ? "slash" : "spark",
      });
    }

    if (en.hp <= 0) {
      en.dead = true;
      en.deathTimer = 0.62;
      this.kills++;
      this.score += en.kind === "boss" ? 1600 : en.kind === "brute" ? 380 : 165;
      playEnemyKo();
      this.addLight(en.x, en.y - 90, 320, 1.0, 0.25, 0.42, 1.0, 0.4);

      // Erupt physical Homing Lunar Soul Wisps!
      const orbCount = en.kind === "boss" ? 6 : en.kind === "brute" ? 3 : 2;
      for (let k = 0; k < orbCount; k++) {
        this.soulOrbs.push({
          x: en.x,
          y: en.y - 80 * en.scale,
          vx: (Math.random() - 0.5) * 320,
          vy: -240 - Math.random() * 240,
          age: 0,
          soulValue: (en.kind === "boss" ? 8 : 5) * this.getSoulMul(),
        });
      }

      if (en.kind === "boss") {
        this.slowMoTimer = 0.6;
        this.slowMoFactor = 0.22;
        this.camZoomTarget = 1.11;
        this.chroma = 0.012;
        this.speedLinesAlpha = 0.96;
        this.skyFlash = 0.88;
        this.showCallout("TRẢM MA VƯƠNG!", "+1,600 ĐIỂM · CHỌN ẤN KÝ NÂNG CẤP", "crimson", 1.85);
      }
      this.shockwaves.push({
        x: en.x,
        y: en.y - 84 * en.scale,
        maxR: en.kind === "boss" ? 340 : 155,
        age: 0,
        life: 0.5,
        tint: 1,
        refract: en.kind === "boss",
      });
    }
  }

  private spawnWave(waveNum: number) {
    this.wave = waveNum;
    const isBossWave = waveNum % 3 === 0;
    const count = isBossWave ? 2 : Math.min(7, 3 + waveNum);
    if (!this.dragon.active) setBgmIntensity(isBossWave ? "boss" : "combat");

    this.waveBanner = {
      title: isBossWave ? `ĐỢT ${waveNum} · HẮC ÁM MA VƯƠNG` : `ĐỢT ${waveNum}`,
      sub: isBossWave
        ? "BOSS ĐẠI CHIẾN — CANH TIA ĐỎ ✦ ĐỂ PHẢN ĐÒN [E] HOẶC LƯỚT NÉ [SHIFT]"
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
      const maxHp = isBrute ? 165 + waveNum * 28 : 80 + waveNum * 18;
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
        scale: isBrute ? 1.18 : 0.96,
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
      const bossHp = 440 + waveNum * 95;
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
        scale: 1.44,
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
      this.texts.push({
        x: this.wolf.x,
        y: this.wolf.y - 175,
        vy: -55,
        text: `ĐỢT ${waveNum} · +25 HP`,
        color: "#7dd3fc",
        size: 21,
        age: 0,
        life: 1.4,
        crit: true,
      });
    }
  }

  private findNearestEnemy(maxDist: number): Enemy | null {
    let best: Enemy | null = null;
    let bestD = maxDist;
    for (const en of this.enemies) {
      if (en.dead) continue;
      const d = Math.hypot(en.x - this.wolf.x, en.y - this.wolf.y);
      if (d < bestD) {
        bestD = d;
        best = en;
      }
    }
    return best;
  }

  private computeWolfPoseInfo(): {
    pose: WolfSpritePose;
    targetH: number;
    pivotX: number;
    rot: number;
    shearX: number;
    breathAmp: number;
    waveAmp: number;
  } {
    const w = this.wolf;
    if (this.mode === "title") {
      return { pose: "idle", targetH: 234, pivotX: 0.48, rot: 0, shearX: 0, breathAmp: 4.5, waveAmp: 2.2 };
    }
    if (w.howlLockTimer > 0) {
      return { pose: "howl", targetH: 248, pivotX: 0.48, rot: -0.05 * w.facing, shearX: -8, breathAmp: 5.5, waveAmp: 3.6 };
    }
    if (w.hurtTimer > 0) {
      return { pose: "idle", targetH: 224, pivotX: 0.48, rot: -0.18 * w.facing, shearX: -14, breathAmp: 0, waveAmp: 0 };
    }
    if (w.isAirSlam) {
      return { pose: "run", targetH: 214, pivotX: 0.48, rot: 0.56 * w.facing, shearX: 16, breathAmp: 0, waveAmp: 2.5 };
    }
    if (w.slamLandTimer > 0) {
      return { pose: "punch", targetH: 200, pivotX: 0.38, rot: 0.28 * w.facing, shearX: 16, breathAmp: 0, waveAmp: 1.5 };
    }
    if (w.parryTimer > 0 || w.parrySuccessFlash > 0) {
      return { pose: "idle", targetH: 224, pivotX: 0.48, rot: -0.08 * w.facing, shearX: -8, breathAmp: 2, waveAmp: 1.2 };
    }
    if (w.dashTimer > 0) {
      return { pose: "run", targetH: 214, pivotX: 0.46, rot: 0.14 * w.facing, shearX: 24, breathAmp: 0, waveAmp: 3.0 };
    }
    if (w.attackTimer > 0) {
      const prog = 1 - Math.max(0, w.attackTimer / Math.max(0.01, w.attackDur));
      if (w.isRushAttack) {
        return { pose: "punch", targetH: 218, pivotX: 0.36, rot: 0.1 * w.facing, shearX: 26, breathAmp: 0, waveAmp: 2.8 };
      }
      if (!w.grounded && w.airComboStep > 0) {
        return {
          pose: w.airComboStep === 2 ? "run" : "punch",
          targetH: 218,
          pivotX: 0.4,
          rot: (w.airComboStep === 3 ? 0.22 : -0.18) * w.facing,
          shearX: 18,
          breathAmp: 0,
          waveAmp: 2.0,
        };
      }
      // 5 Distinct Anime Choreography Variations on REAL anime sprites!
      if (w.comboStep === 5 && w.finisherPendingHit) {
        // Coiled anticipation pullback!
        return { pose: "idle", targetH: 220, pivotX: 0.5, rot: -0.16 * w.facing, shearX: -18, breathAmp: 0, waveAmp: 3.2 };
      }
      if (w.comboStep === 5) {
        // Moon-Breaker Heavy Explosive Extension!
        return { pose: "punch", targetH: 236, pivotX: 0.34, rot: 0.08 * w.facing, shearX: 26, breathAmp: 0, waveAmp: 3.2 };
      }
      if (w.comboStep === 4) {
        // Rising Dragon Uppercut (soaring upward tilt!)
        return { pose: "punch", targetH: 224, pivotX: 0.39, rot: -0.46 * w.facing, shearX: 14, breathAmp: 0, waveAmp: 2.5 };
      }
      if (w.comboStep === 3) {
        // Blistering Flurry Barrage high-frequency kinetic punch!
        const jit = Math.sin(this.time * 68) * 0.07;
        return { pose: "punch", targetH: 216, pivotX: 0.37, rot: jit * w.facing, shearX: 18 + Math.cos(this.time * 68) * 6, breathAmp: 0, waveAmp: 3.0 };
      }
      if (w.comboStep === 2) {
        // Low-stance heavy power cross!
        return { pose: "punch", targetH: 216, pivotX: 0.36, rot: 0.14 * w.facing, shearX: 22 * (1 - prog * 0.4), breathAmp: 0, waveAmp: 2.0 };
      }
      // Hit 1: Crisp straight lead jab
      return { pose: "punch", targetH: 214, pivotX: 0.38, rot: 0.04 * w.facing, shearX: 14 * (1 - prog * 0.4), breathAmp: 0, waveAmp: 1.4 };
    }
    if (!w.grounded) {
      if (w.doubleFlipTimer > 0) {
        const flipProg = 1 - w.doubleFlipTimer / 0.34;
        return { pose: "run", targetH: 212, pivotX: 0.48, rot: flipProg * Math.PI * 2 * w.facing, shearX: 8, breathAmp: 0, waveAmp: 2.0 };
      }
      return {
        pose: "run",
        targetH: 216,
        pivotX: 0.48,
        rot: (w.vy < 0 ? -0.14 : 0.12) * w.facing,
        shearX: 10,
        breathAmp: 0,
        waveAmp: 2.2,
      };
    }
    if (Math.abs(w.vx) > 38) {
      // Predatory anime sprint using real wolf-run.png + stride shear bounce!
      const stride = Math.sin(w.runCycle);
      return {
        pose: "run",
        targetH: 214,
        pivotX: 0.46,
        rot: (0.04 + stride * 0.04) * w.facing,
        shearX: 12 + stride * 5,
        breathAmp: 0,
        waveAmp: 2.8,
      };
    }
    return { pose: "idle", targetH: 228, pivotX: 0.48, rot: 0, shearX: 0, breathAmp: 4.2, waveAmp: 1.8 };
  }

  private spawnAfterimage() {
    const info = this.computeWolfPoseInfo();
    this.afterimages.push({
      x: this.wolf.x,
      y: this.wolf.y,
      facing: this.wolf.facing,
      pose: info.pose,
      sqX: this.wolf.sqX,
      sqY: this.wolf.sqY,
      rot: info.rot,
      shearX: info.shearX,
      age: 0,
      life: 0.24,
    });
  }

  private spawnDustBurst(x: number, y: number, cnt: number) {
    for (let i = 0; i < cnt; i++) {
      this.particles.push({
        x: x + (Math.random() - 0.5) * 44,
        y: y - 4,
        vx: (Math.random() - 0.5) * 200,
        vy: -28 - Math.random() * 90,
        size: 5 + Math.random() * 10,
        age: 0,
        life: 0.36 + Math.random() * 0.28,
        color: "rgba(186, 224, 255, 0.45)",
        kind: "dust",
      });
    }
  }

  private spawnRubbleBurst(x: number, y: number, cnt: number) {
    for (let i = 0; i < cnt; i++) {
      this.particles.push({
        x: x + (Math.random() - 0.5) * 76,
        y: y - 4,
        vx: (Math.random() - 0.5) * 420,
        vy: -240 - Math.random() * 380,
        size: 4 + Math.random() * 6.5,
        age: 0,
        life: 0.72 + Math.random() * 0.4,
        color: i % 2 === 0 ? "#475569" : "#94a3b8",
        kind: "rubble",
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 14,
      });
    }
  }

  private spawnSkyThunder(tx: number, ty: number) {
    const topX = tx + (Math.random() - 0.5) * 130;
    const main = buildFractalBolt(topX, -14, tx, ty, 5);
    const branches: Array<Array<{ x: number; y: number }>> = [];
    for (let k = 0; k < 4; k++) {
      const origin = main[Math.floor(main.length * (0.16 + k * 0.21))];
      const ang = Math.PI * 0.5 + (k % 2 === 0 ? 1 : -1) * (0.32 + Math.random() * 0.44);
      const len = 85 + Math.random() * 95;
      branches.push(buildFractalBolt(origin.x, origin.y, origin.x + Math.cos(ang) * len, origin.y + Math.sin(ang) * len, 3));
    }
    this.bolts.push({ pts: main, branches, age: 0, life: 0.4, width: 3.8 });
    this.skyFlash = Math.max(this.skyFlash, 0.75);
    this.chroma = Math.max(this.chroma, 0.008);
    this.camShake = Math.max(this.camShake, 9.5);
    this.addLight(tx, ty, 440, 0.65, 0.92, 1.0, 1.4, 0.42);
    this.shockwaves.push({ x: tx, y: ty, maxR: 205, age: 0, life: 0.54, tint: 0, refract: true });
    this.spawnRubbleBurst(tx, this.groundY, 5);
  }

  private update(realDt: number) {
    this.buf.punch = Math.max(0, this.buf.punch - realDt);
    this.buf.jump = Math.max(0, this.buf.jump - realDt);
    this.buf.dash = Math.max(0, this.buf.dash - realDt);
    this.buf.rush = Math.max(0, this.buf.rush - realDt);
    this.buf.parry = Math.max(0, this.buf.parry - realDt);
    this.buf.summon = Math.max(0, this.buf.summon - realDt);

    this.camShake *= Math.pow(0.00018, realDt);
    if (this.camShake < 0.15) this.camShake = 0;
    this.camKickX *= Math.pow(0.0005, realDt);
    this.camKickY *= Math.pow(0.0005, realDt);
    this.camZoom += (this.camZoomTarget - this.camZoom) * Math.min(1, realDt * 8.5);
    const baseZoom = this.mode === "title" ? 1.04 : 1.0;
    this.camZoomTarget += (baseZoom - this.camZoomTarget) * Math.min(1, realDt * 4.2);

    this.chroma *= Math.pow(0.0008, realDt);
    if (this.chroma < 0.0003) this.chroma = 0;
    const wantLetterbox = this.dragon.active && (this.dragon.phase === "howl" || this.dragon.phase === "breath") ? 0.068 : 0;
    this.letterbox += (wantLetterbox - this.letterbox) * Math.min(1, realDt * 6.5);

    this.skyFlash = Math.max(0, this.skyFlash - realDt * 2.5);
    this.speedLinesAlpha = Math.max(0, this.speedLinesAlpha - realDt * 2.4);
    this.moonPulse = Math.max(0, this.moonPulse - realDt * 0.6);

    const wantStorm =
      this.dragon.active && this.dragon.phase !== "titlePatrol"
        ? 0.92
        : this.enemies.some((e) => e.kind === "boss" && !e.dead)
          ? 0.5
          : 0.2;
    this.stormIntensity += (wantStorm - this.stormIntensity) * Math.min(1, realDt * 2.4);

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
    this.sealAlpha = Math.max(0, this.sealAlpha - dt * (this.dragon.phase === "howl" ? 0.14 : 1.05));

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

    this.consumeBuffers();
    this.updateWolf(dt);
    this.updateDragon(dt);
    this.updateEnemies(dt);
    this.updateBossRunes(dt);
    this.updateVfx(dt);

    // Track luminous anime cyan eye-trail during high-speed dashes, combos & Dragon power!
    const fast = Math.hypot(this.wolf.vx, this.wolf.vy) > 360 || this.wolf.attackTimer > 0 || this.wolf.howlLockTimer > 0 || (this.dragon.active && this.dragon.phase !== "titlePatrol");
    if (fast) {
      this.eyeTrail.push({
        x: this.wolf.x + this.wolf.facing * 26,
        y: this.wolf.y - 166,
        age: 0,
      });
      if (this.eyeTrail.length > 14) this.eyeTrail.shift();
    }
    for (let i = this.eyeTrail.length - 1; i >= 0; i--) {
      this.eyeTrail[i].age += dt;
      if (this.eyeTrail[i].age > 0.24) this.eyeTrail.splice(i, 1);
    }

    const desiredLead = (this.vw * 0.5 - this.wolf.x) * 0.068;
    this.camLeadX += (desiredLead - this.camLeadX) * Math.min(1, realDt * 5.5);
    const focusXTarget = this.wolf.x * 0.45 + this.vw * 0.5 * 0.55;
    const focusYTarget = this.groundY - 135;
    this.camFocusX += (focusXTarget - this.camFocusX) * Math.min(1, realDt * 6);
    this.camFocusY += (focusYTarget - this.camFocusY) * Math.min(1, realDt * 6);

    // Wave progression + Post-Boss Hades-Style Relic Upgrade Choice!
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
      if (p.y > this.vh + 20) {
        p.y = -20;
        p.x = Math.random() * this.vw * 1.15;
      }
    }
    this.shootingStarTimer -= dt;
    if (this.shootingStarTimer <= 0) {
      this.shootingStarTimer = 3.0 + Math.random() * 5.0;
      this.shootingStars.push({
        x: this.vw * (0.25 + Math.random() * 0.7),
        y: this.vh * (0.04 + Math.random() * 0.24),
        vx: -500 - Math.random() * 260,
        vy: 155 + Math.random() * 110,
        age: 0,
        life: 0.65 + Math.random() * 0.35,
      });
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
    w.invulnTimer = Math.max(0, w.invulnTimer - dt);
    w.hitFlash = Math.max(0, w.hitFlash - dt * 4.2);
    w.hurtTimer = Math.max(0, w.hurtTimer - dt);
    w.doubleFlipTimer = Math.max(0, w.doubleFlipTimer - dt);
    w.slamLandTimer = Math.max(0, w.slamLandTimer - dt);
    w.comboWindow = Math.max(0, w.comboWindow - dt);
    w.howlLockTimer = Math.max(0, w.howlLockTimer - dt);
    w.coyoteTimer = Math.max(0, w.coyoteTimer - dt);

    const k = 285;
    const damp = 21;
    w.sqXv += ((1 - w.sqX) * k - w.sqXv * damp) * dt;
    w.sqYv += ((1 - w.sqY) * k - w.sqYv * damp) * dt;
    w.sqX += w.sqXv * dt;
    w.sqY += w.sqYv * dt;

    if (!this.dragon.active && this.enemies.some((e) => !e.dead)) {
      w.soul = Math.min(100, w.soul + dt * 2.5 * this.getSoulMul());
    }

    // Active frame trigger for Hit 5 Moon-Breaker after 22% pullback coil!
    if (w.finisherPendingHit && w.attackTimer > 0) {
      const prog = 1 - w.attackTimer / Math.max(0.01, w.attackDur);
      if (prog >= 0.22) {
        this.detonateMoonBreakerFinisher();
      }
    }

    if (w.flurryTicksLeft > 0 && w.attackTimer > 0) {
      w.flurryTickTimer -= dt;
      if (w.flurryTickTimer <= 0) {
        w.flurryTicksLeft--;
        w.flurryTickTimer = 0.068;
        this.spawnPhantomFistBurst(2);
        const fx = w.x + w.facing * (90 + Math.random() * 34);
        const fy = w.y - (78 + Math.random() * 48);
        this.punchArcs.push({
          x: fx,
          y: fy,
          angle: (w.facing === 1 ? 0 : Math.PI) + (Math.random() - 0.5) * 0.48,
          radius: 58,
          age: 0,
          life: 0.14,
          heavy: false,
        });
        this.resolveWolfMeleeHit(3, false);
      }
    }

    if (w.attackTimer > 0) {
      w.attackTimer -= dt;
      if (w.isRushAttack) {
        if (Math.random() < dt * 38) this.spawnAfterimage();
        for (const en of this.enemies) {
          if (en.dead || en.hitByAttackId === w.attackId) continue;
          if (Math.abs(en.x - w.x) < 128 && Math.abs(en.y - w.y) < 126) {
            en.hitByAttackId = w.attackId;
            this.damageEnemy(en, Math.round(38 * this.getDmgMul()), w.facing * 580, -270, 0.54, false, true);
            playPunchHit(5);
            this.hitStop = Math.max(this.hitStop, 0.05);
            this.camShake = Math.max(this.camShake, 8.5);
          }
        }
      }
      if (w.isAirSlam && Math.random() < dt * 40) this.spawnAfterimage();
      if (w.attackTimer <= 0) {
        w.isRushAttack = false;
        w.finisherPendingHit = false;
      }
    }

    if (w.dashTimer > 0) {
      w.dashTimer -= dt;
      if (Math.random() < dt * 40) this.spawnAfterimage();
      this.checkPerfectDodge();
    } else if (w.howlLockTimer <= 0 && !w.isAirSlam) {
      const moveL = this.keys.has("a") || this.keys.has("arrowleft");
      const moveR = this.keys.has("d") || this.keys.has("arrowright");
      const dir = (moveR ? 1 : 0) - (moveL ? 1 : 0);
      const runSpd = 500 * (1 + this.relics.haste * 0.14);

      if (w.attackTimer <= 0.06 && w.parryTimer <= 0 && w.slamLandTimer <= 0.12) {
        if (dir !== 0) {
          const prevFacing = w.facing;
          w.facing = dir > 0 ? 1 : -1;
          if (prevFacing !== w.facing && w.grounded && Math.abs(w.vx) > 260) {
            this.spawnDustBurst(w.x, this.groundY, 7);
          }
          w.vx += (dir * runSpd - w.vx) * Math.min(1, dt * 18);
          if (w.grounded) {
            w.runCycle += dt * 15.5;
            w.footstepDustTimer -= dt;
            if (w.footstepDustTimer <= 0) {
              w.footstepDustTimer = 0.2;
              this.spawnDustBurst(w.x - w.facing * 20, this.groundY, 2);
            }
          }
        } else {
          w.vx *= Math.pow(0.0003, dt);
        }
      } else {
        w.vx *= Math.pow(0.015, dt);
      }
    }

    if (!w.grounded) {
      w.vy += (w.isAirSlam ? 2650 : 1840) * dt;
    }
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
      if (w.isAirSlam) {
        this.detonateAirSlamImpact();
      } else if (wasAirborne) {
        this.impulseSquash(1.22, 0.8);
        this.spawnDustBurst(w.x, this.groundY, 7);
      }
    }

    w.x = Math.max(66, Math.min(this.vw - 66, w.x));
  }

  private updateDragon(dt: number) {
    const d = this.dragon;
    if (!d.active) return;

    d.elapsed += dt;
    d.phaseElapsed += dt;
    d.guardianLunge = Math.max(0, d.guardianLunge - dt * 3.5);
    const dLen =
      d.phase === "titlePatrol"
        ? Math.max(430, Math.min(560, this.vw * 0.34))
        : Math.max(500, Math.min(660, this.vw * 0.4));
    const segLen = dLen / (DRAGON_SEGMENTS - 1);

    let tx = this.wolf.x;
    let ty = this.wolf.y - 230;
    let desiredSpd = 640;
    let forcedAim: number | undefined;
    d.breathPower = 0;

    if (d.phase === "titlePatrol") {
      // Majestic figure-8 atmospheric patrol above the Full Moon on Title Screen!
      const t = this.time * 0.55;
      tx = this.vw * 0.5 + Math.cos(t) * (this.vw * 0.34);
      ty = this.vh * 0.28 + Math.sin(t * 2) * (this.vh * 0.11);
      desiredSpd = 340;
      d.charge = 0.38;
    } else if (d.phase === "howl") {
      tx = this.wolf.x - this.wolf.facing * 140 + Math.sin(d.phaseElapsed * 6.5) * 95;
      ty = Math.max(125, this.wolf.y - 270);
      desiredSpd = 840;
      d.ghostTimer -= dt;
      if (d.ghostTimer <= 0) {
        d.ghostTimer = 0.068;
        this.captureDragonGhost();
      }
      if (d.phaseElapsed >= 0.96) {
        d.phase = "breath";
        d.phaseElapsed = 0;
        playDragonBreath();
        this.camShake = 13;
      }
    } else if (d.phase === "breath") {
      let rightCnt = 0;
      let leftCnt = 0;
      for (const en of this.enemies) {
        if (en.dead) continue;
        if (en.x >= this.wolf.x) rightCnt++;
        else leftCnt++;
      }
      const breathDir: 1 | -1 = rightCnt === leftCnt ? this.wolf.facing : rightCnt > leftCnt ? 1 : -1;
      tx = Math.max(150, Math.min(this.vw - 150, this.wolf.x - breathDir * 140));
      ty = Math.max(145, this.groundY - 205) + Math.sin(d.phaseElapsed * 9) * 14;
      const sweepPitch = 0.14 + Math.sin(d.phaseElapsed * 4.2) * 0.055;
      forcedAim = breathDir === 1 ? sweepPitch : Math.PI - sweepPitch;
      desiredSpd = 680;
      d.breathPower = Math.sin(Math.min(1, d.phaseElapsed / 1.65) * Math.PI);
      d.charge = 1.0;

      d.breathHitTimer -= dt;
      if (d.breathHitTimer <= 0 && d.breathPower > 0.25) {
        d.breathHitTimer = 0.18;
        this.camShake = Math.max(this.camShake, 6);
        this.chroma = Math.max(this.chroma, 0.0055);
        for (const en of this.enemies) {
          if (en.dead) continue;
          const dx = (en.x - d.x) * breathDir;
          if (dx > -40 && dx < this.vw * 0.85) {
            this.damageEnemy(en, Math.round(26 * this.getDmgMul()), breathDir * 350, -160, 0.36, true, true);
            this.shockwaves.push({ x: en.x, y: en.y - 86 * en.scale, maxR: 96, age: 0, life: 0.26, tint: 0, refract: false });
          }
        }
      }
      if (d.phaseElapsed >= 1.65) {
        d.phase = "thunder";
        d.phaseElapsed = 0;
        d.thunderFired = false;
      }
    } else if (d.phase === "thunder") {
      tx = this.vw * 0.5 + Math.sin(this.time * 3.1) * (this.vw * 0.34);
      ty = Math.max(110, this.vh * 0.17);
      desiredSpd = 720;
      d.charge = 0.96;
      if (!d.thunderFired && d.phaseElapsed >= 0.22) {
        d.thunderFired = true;
        playThunderStrike();
        let struck = 0;
        for (const en of this.enemies) {
          if (en.dead) continue;
          this.spawnSkyThunder(en.x, en.y - 40);
          this.damageEnemy(en, Math.round(48 * this.getDmgMul()), (en.x >= this.wolf.x ? 1 : -1) * 320, -380, 0.6, true, true);
          struck++;
        }
        if (struck === 0) this.spawnSkyThunder(this.wolf.x + this.wolf.facing * 260, this.groundY - 16);
      }
      if (d.phaseElapsed >= 0.96) {
        d.phase = "sweep";
        d.phaseElapsed = 0;
        d.sweepHitId = this.nextAttackId++;
        playWhoosh(0.6);
      }
    } else if (d.phase === "sweep") {
      tx = this.wolf.facing === 1 ? this.vw - 105 : 105;
      ty = this.groundY - 128 + Math.sin(d.phaseElapsed * 12) * 38;
      desiredSpd = 1060;
      d.charge = 1.0;
      d.ghostTimer -= dt;
      if (d.ghostTimer <= 0) {
        d.ghostTimer = 0.058;
        this.captureDragonGhost();
      }
      for (const en of this.enemies) {
        if (en.dead || en.hitByAttackId === d.sweepHitId) continue;
        if (Math.hypot(en.x - d.x, en.y - 82 - d.y) < 170) {
          en.hitByAttackId = d.sweepHitId;
          this.damageEnemy(en, Math.round(54 * this.getDmgMul()), this.wolf.facing * 580, -460, 0.66, true, true);
          playPunchHit(5);
          this.shockwaves.push({ x: en.x, y: en.y - 80, maxR: 165, age: 0, life: 0.36, tint: 0, refract: true });
        }
      }
      if (d.phaseElapsed >= 1.0) {
        d.phase = "guardian";
        d.phaseElapsed = 0;
      }
    } else if (d.phase === "guardian") {
      const orb = this.time * 2.15;
      const lungeFwd = d.guardianLunge * this.wolf.facing * 98;
      tx = Math.max(120, Math.min(this.vw - 120, this.wolf.x - this.wolf.facing * 115 + Math.cos(orb) * 215 + lungeFwd));
      ty = Math.max(110, this.groundY - 255 + Math.sin(orb * 2) * 76 + d.guardianLunge * 35);
      desiredSpd = 610;
      d.charge = 0.5 + d.guardianLunge * 0.45;
      if (d.phaseElapsed >= 8.0) {
        d.phase = "ascend";
        d.phaseElapsed = 0;
      }
    } else if (d.phase === "ascend") {
      tx = this.vw * 0.5;
      ty = -300;
      desiredSpd = 900;
      if (d.phaseElapsed >= 1.05) {
        d.active = false;
        d.phase = "idle";
        if (this.mode === "playing") {
          setBgmIntensity(this.enemies.some((e) => e.kind === "boss" && !e.dead) ? "boss" : "combat");
        }
      }
    }

    const dx = tx - d.x;
    const dy = ty - d.y;
    const dist = Math.hypot(dx, dy);
    if (forcedAim !== undefined && dist < 105) {
      d.x += dx * Math.min(1, dt * 6.5);
      d.y += dy * Math.min(1, dt * 6.5);
      d.angle = wrapAngle(d.angle + wrapAngle(forcedAim - d.angle) * Math.min(1, dt * 8.5));
    } else {
      const want = Math.atan2(dy, dx);
      const diff = wrapAngle(want - d.angle);
      const maxTurn = (d.phase === "titlePatrol" ? 2.6 : 7.4) * dt;
      d.angle = wrapAngle(d.angle + Math.max(-maxTurn, Math.min(maxTurn, diff)));
      d.speed += (desiredSpd - d.speed) * Math.min(1, dt * 7.5);
      d.x += Math.cos(d.angle) * d.speed * dt;
      d.y += Math.sin(d.angle) * d.speed * dt;
    }

    const cosA = Math.cos(d.angle);
    if (cosA > 0.22) d.bellyTarget = 1;
    else if (cosA < -0.22) d.bellyTarget = -1;
    const bDiff = d.bellyTarget - d.bellySign;
    d.bellySign += Math.sign(bDiff) * Math.min(Math.abs(bDiff), dt * 13);

    const cosH = Math.cos(d.angle);
    const sinH = Math.sin(d.angle);
    d.spine[0].x = d.x;
    d.spine[0].y = d.y;
    d.spine[0].angle = d.angle;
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
        const ang = Math.atan2(vy, vx);
        const bodyFrac = (i - DRAGON_HEAD_RIGID) / (DRAGON_SEGMENTS - DRAGON_HEAD_RIGID);
        const sway = Math.sin(this.time * (d.phase === "titlePatrol" ? 4.4 : 8.2) - i * 0.24) * (0.34 + bodyFrac * bodyFrac * 1.5) * dt * 16;
        cur.x = prev.x - Math.cos(ang) * segLen - Math.sin(ang) * sway;
        cur.y = prev.y - Math.sin(ang) * segLen + Math.cos(ang) * sway;
        const rAng = Math.atan2(prev.y - cur.y, prev.x - cur.x);
        cur.x = prev.x - Math.cos(rAng) * segLen;
        cur.y = prev.y - Math.sin(rAng) * segLen;
        cur.angle = rAng;
      }
    }

    for (const g of d.ghosts) {
      if (!g.active) continue;
      g.age += dt;
      if (g.age >= g.life) g.active = false;
    }

    if (Math.random() < dt * (d.phase === "titlePatrol" ? 14 : 34)) {
      const idx = 8 + Math.floor(Math.random() * (DRAGON_SEGMENTS - 12));
      const sn = d.spine[idx];
      this.particles.push({
        x: sn.x + (Math.random() - 0.5) * 34,
        y: sn.y + (Math.random() - 0.5) * 34,
        vx: -Math.cos(sn.angle) * 45,
        vy: -20 + Math.random() * 34,
        size: 2.2 + Math.random() * 3.4,
        age: 0,
        life: 0.6 + Math.random() * 0.36,
        color: Math.random() < 0.5 ? "#e0f2fe" : "#ffffff",
        kind: "spark",
      });
    }
  }

  private captureDragonGhost() {
    const d = this.dragon;
    for (const g of d.ghosts) {
      if (!g.active) {
        g.active = true;
        g.age = 0;
        g.life = 0.34;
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

  private updateEnemies(dt: number) {
    const w = this.wolf;
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const en = this.enemies[i];
      en.hitFlash = Math.max(0, en.hitFlash - dt * 4.6);
      en.squashX += (1 - en.squashX) * Math.min(1, dt * 14);
      en.squashY += (1 - en.squashY) * Math.min(1, dt * 14);

      if (en.dead) {
        en.deathTimer -= dt;
        en.vy += 1550 * dt;
        en.x += en.vx * dt;
        en.y = Math.min(this.groundY, en.y + en.vy * dt);
        en.vx *= 0.94;
        if (en.deathTimer <= 0) this.enemies.splice(i, 1);
        continue;
      }

      en.attackCooldown = Math.max(0, en.attackCooldown - dt);
      if (en.stunTimer > 0) {
        en.stunTimer -= dt;
      } else {
        const dx = w.x - en.x;
        const absDx = Math.abs(dx);
        en.facing = dx >= 0 ? 1 : -1;
        const reach = en.kind === "boss" ? 152 : en.kind === "brute" ? 128 : 114;
        const enrageSpd = en.enraged ? 1.28 : 1.0;

        if (en.attackState === "chase") {
          const moveSpd = (en.kind === "boss" ? 182 : en.kind === "brute" ? 148 : 230) * enrageSpd;
          if (en.kind === "boss" && en.attackCooldown <= 0 && absDx > 240 && Math.random() < dt * (en.enraged ? 2.1 : 1.4)) {
            if (en.enraged && Math.random() < 0.48) {
              // Boss Phase 2 Shadow Teleport Behind Wolf!
              this.shockwaves.push({ x: en.x, y: en.y - 100, maxR: 130, age: 0, life: 0.3, tint: 1, refract: false });
              en.x = Math.max(100, Math.min(this.vw - 100, w.x - w.facing * 135));
              en.facing = w.x >= en.x ? 1 : -1;
              this.shockwaves.push({ x: en.x, y: en.y - 100, maxR: 150, age: 0, life: 0.35, tint: 1, refract: true });
              en.attackPattern = "slash";
              en.attackState = "windup";
              en.stateDur = 0.44;
              en.stateTimer = 0.44;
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
              en.attackPattern =
                en.kind === "boss"
                  ? Math.random() < 0.46
                    ? "slam"
                    : "slash"
                  : en.kind === "brute"
                    ? "slam"
                    : "slash";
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
            if (en.attackPattern === "runes") {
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
              this.punchArcs.push({
                x: sx,
                y: sy,
                angle: en.facing === 1 ? 0 : Math.PI,
                radius: 66 * en.scale,
                age: 0,
                life: 0.22,
                heavy: en.kind === "boss",
                crimson: true,
              });
              this.addLight(sx, sy, 210, 1.0, 0.2, 0.36, 0.8, 0.2);
              this.tryDamageWolf(en, en.kind === "boss" ? 17 : 9, reach + 38);
            }
          }
        } else if (en.attackState === "strike") {
          en.stateTimer -= dt;
          if (en.stateTimer <= 0) {
            en.attackState = "recover";
            en.stateTimer = (en.kind === "boss" ? 0.52 : 0.42) / enrageSpd;
            en.attackCooldown = (en.kind === "boss" ? 1.05 : 0.98) / enrageSpd;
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

  private tryDamageWolf(en: Enemy, dmg: number, hitRange: number) {
    const w = this.wolf;
    if (Math.abs(w.x - en.x) >= hitRange || Math.abs(w.y - en.y) >= 122) return;
    if (w.parryTimer > 0) {
      this.triggerPerfectParry(en);
      return;
    }
    if (w.invulnTimer > 0) {
      if (w.dashTimer > 0 && !w.dashPerfectTriggered) this.triggerPerfectDodgeReward(en);
      return;
    }

    w.hp = Math.max(0, w.hp - dmg);
    w.invulnTimer = 0.68;
    w.hitFlash = 1.0;
    w.hurtTimer = 0.28;
    w.vx = en.facing * 390;
    w.vy = -230;
    w.grounded = false;
    this.impulseSquash(0.8, 1.24);
    this.combo = 0;
    this.prevTier = 0;
    this.chroma = 0.009;
    this.camShake = Math.max(this.camShake, 9.5);
    this.camKickX = en.facing * 14;
    playPlayerHurt();
    this.texts.push({ x: w.x, y: w.y - 150, vy: -85, text: `-${dmg}`, color: "#fb7185", size: 22, age: 0, life: 0.72 });
    if (w.hp <= 0) {
      this.mode = "gameover";
      setBgmIntensity("title");
      this.emitHud();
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
          if (w.parryTimer > 0) {
            this.triggerPerfectParry(null);
          } else if (w.invulnTimer <= 0) {
            w.hp = Math.max(0, w.hp - 15);
            w.invulnTimer = 0.65;
            w.hitFlash = 1.0;
            w.hurtTimer = 0.28;
            w.vy = -345;
            w.grounded = false;
            this.combo = 0;
            this.chroma = 0.009;
            this.camShake = Math.max(this.camShake, 10);
            playPlayerHurt();
            this.texts.push({ x: w.x, y: w.y - 150, vy: -85, text: "-15", color: "#fb7185", size: 22, age: 0, life: 0.75 });
            if (w.hp <= 0) {
              this.mode = "gameover";
              setBgmIntensity("title");
              this.emitHud();
            }
          }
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
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === "rubble") {
        p.vy += 1550 * dt;
        if (p.rot !== undefined && p.vrot !== undefined) p.rot += p.vrot * dt;
        if (p.y >= this.groundY) {
          p.y = this.groundY;
          p.vy = -p.vy * 0.42;
          p.vx *= 0.72;
        }
      } else {
        p.vx *= 0.94;
        p.vy *= 0.94;
      }
      if (p.age >= p.life) this.particles.splice(i, 1);
    }
    // Homing Lunar Soul Wisps swoop magnetically into Silverfang!
    for (let i = this.soulOrbs.length - 1; i >= 0; i--) {
      const o = this.soulOrbs[i];
      o.age += dt;
      if (o.age < 0.28) {
        o.vy += 680 * dt;
        o.x += o.vx * dt;
        o.y += o.vy * dt;
      } else {
        const tx = this.wolf.x;
        const ty = this.wolf.y - 102;
        const dx = tx - o.x;
        const dy = ty - o.y;
        const d = Math.hypot(dx, dy) || 1;
        const pull = 860 + o.age * 700;
        o.vx += ((dx / d) * pull - o.vx) * Math.min(1, dt * 11);
        o.vy += ((dy / d) * pull - o.vy) * Math.min(1, dt * 11);
        o.x += o.vx * dt;
        o.y += o.vy * dt;
        if (d < 34) {
          if (!this.dragon.active) this.wolf.soul = Math.min(100, this.wolf.soul + o.soulValue);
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
          this.damageEnemy(en, l.damage, (l.vx >= 0 ? 1 : -1) * 215, -150, 0.28, true);
          this.shockwaves.push({ x: l.x, y: l.y, maxR: 84, age: 0, life: 0.24, tint: 0, refract: false });
          playPunchHit(2);
          hit = true;
          break;
        }
      }
      if (hit || l.age >= l.life || l.x < -90 || l.x > this.vw + 90 || l.y > this.groundY + 25) {
        this.lances.splice(i, 1);
      }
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

    // ------------------------------------------------------------------------
    // PASS 1: RENDER AAA PAINTED SANCTUARY + ARTICULATED SKELETAL RIGS TO SCENE
    // ------------------------------------------------------------------------
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.drawPaintedSanctuaryBackdrop(ctx, vw, vh, camOffX, camOffY, zoom);

    ctx.save();
    ctx.translate(camPivotX + camOffX, camPivotY + camOffY);
    ctx.scale(zoom, zoom);
    ctx.translate(-camPivotX, -camPivotY);

    // Boss Shadow Rune Hazards on Stone Courtyard
    this.drawBossRunes(ctx);

    // Ground Contact Shadows
    this.drawShadow(ctx, this.wolf.x, this.groundY, 62, 13, 1 - Math.min(0.65, (this.groundY - this.wolf.y) / 360));
    for (const en of this.enemies) {
      this.drawShadow(ctx, en.x, this.groundY, 56 * en.scale, 12 * en.scale, en.dead ? en.deathTimer * 1.4 : 1);
    }

    // Subtle Wet-Stone Courtyard Mirror Reflection of REAL Anime Wolf!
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

    // Rising Silver Moonlight Pillar when summoning Silver Dragon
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

    // Luminous Anime Wolf Afterimages (100% real anime art!)
    for (const af of this.afterimages) {
      const a = (1 - af.age / af.life) * 0.44;
      drawLive2DAnimeSprite(ctx, this.assets.getWolfImage(af.pose), {
        x: af.x,
        y: af.y,
        facing: af.facing,
        targetH: af.pose === "howl" ? 248 : af.pose === "idle" ? 228 : 216,
        pivotX: af.pose === "punch" ? 0.37 : 0.48,
        footLiftY: 8,
        scaleX: af.sqX,
        scaleY: af.sqY,
        rot: af.rot,
        breathAmp: 0,
        shearX: af.shearX,
        waveAmp: 0,
        waveFreq: 5,
        time: this.time,
        alpha: a,
        hitFlash: 0,
        ghost: true,
      });
    }

    // 100% Real Hand-Painted Anime Demons & Winged-Aura Boss!
    for (const en of this.enemies) {
      const windFrac = en.attackState === "windup" ? 1 - Math.max(0, en.stateTimer / Math.max(0.01, en.stateDur)) : 0;
      const walkBob = !en.dead && Math.abs(en.vx) > 25 && en.y >= this.groundY - 2 ? -Math.abs(Math.sin(en.stridePhase)) * 7 : 0;

      // Boss / Brute / Windup Anime Energy Aura & Sekiro Parry Glint `✦`!
      if (!en.dead) {
        if (en.kind === "boss") {
          drawAnimeAuraHalo(ctx, en.x, en.y - 125 * en.scale, 138 * en.scale, this.time, en.enraged ? "enraged" : "crimson");
        } else if (en.kind === "brute") {
          drawAnimeAuraHalo(ctx, en.x, en.y - 105 * en.scale, 96 * en.scale, this.time, "crimson");
        }
        if (en.attackState === "windup") {
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          const gx = en.x + en.facing * 24 * en.scale;
          const gy = en.y - 156 * en.scale;
          const sr = (16 + windFrac * 28) * en.scale;
          ctx.fillStyle = windFrac > 0.62 ? "#ffffff" : "#fda4af";
          ctx.beginPath();
          ctx.moveTo(gx, gy - sr);
          ctx.lineTo(gx + sr * 0.18, gy - sr * 0.18);
          ctx.lineTo(gx + sr, gy);
          ctx.lineTo(gx + sr * 0.18, gy + sr * 0.18);
          ctx.lineTo(gx, gy + sr);
          ctx.lineTo(gx - sr * 0.18, gy + sr * 0.18);
          ctx.lineTo(gx - sr, gy);
          ctx.lineTo(gx - sr * 0.18, gy - sr * 0.18);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }

      const enShear =
        en.attackState === "windup"
          ? -18 * windFrac
          : en.attackState === "strike"
            ? 26
            : Math.abs(en.vx) > 25
              ? 10
              : 0;
      const enRot = en.dead
        ? -en.facing * 0.52 * (1 - en.deathTimer / 0.62)
        : en.stunTimer > 0
          ? -en.facing * 0.16
          : en.attackState === "windup"
            ? -en.facing * 0.12 * windFrac
            : en.attackState === "strike"
              ? en.facing * 0.14
              : 0;

      // enemy-shadow.png natively faces LEFT, so pass facing = -en.facing!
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
        shearX: -enShear, // Inverted because sprite faces left locally
        waveAmp: en.kind === "boss" ? 3.2 : 1.5,
        waveFreq: 5.5,
        time: this.time + en.id * 0.7,
        alpha: en.dead ? Math.max(0, en.deathTimer / 0.62) : 1.0,
        hitFlash: en.hitFlash,
        ghost: false,
      });

      if (!en.dead && en.kind !== "boss" && en.hp < en.maxHp) {
        const bw = 68 * en.scale;
        const bx = en.x - bw * 0.5;
        const by = en.y - 216 * en.scale;
        ctx.fillStyle = "rgba(4, 9, 20, 0.85)";
        ctx.fillRect(bx - 1, by - 1, bw + 2, 7);
        ctx.fillStyle = "#f43f5e";
        ctx.fillRect(bx, by, bw * (en.hp / en.maxHp), 5);
      }
    }

    // 100% Real Hand-Painted Handsome Anime Grey Wolf Hero w/ Live2D Mesh Motion!
    const powered =
      (this.dragon.active && this.dragon.phase !== "titlePatrol") ||
      this.wolf.howlLockTimer > 0 ||
      this.wolf.soul >= 100;
    if (powered) {
      drawAnimeAuraHalo(ctx, this.wolf.x, this.wolf.y - 112, 134, this.time, this.dragon.active && this.dragon.phase !== "titlePatrol" ? "cyan" : "silver");
    }

    // Hit 3 (Bạo Vũ Liên Hoàn): 3 Luminous Anime Multi-Punch Fan Echoes behind Wolf!
    if (this.wolf.attackTimer > 0 && this.wolf.comboStep === 3 && !this.wolf.isRushAttack) {
      for (const angOff of [-0.17, 0.16]) {
        drawLive2DAnimeSprite(ctx, this.assets.wolfPunch, {
          x: this.wolf.x + this.wolf.facing * 24,
          y: this.wolf.y,
          facing: this.wolf.facing,
          targetH: 218,
          pivotX: 0.36,
          footLiftY: 8,
          scaleX: this.wolf.sqX,
          scaleY: this.wolf.sqY,
          rot: angOff * this.wolf.facing,
          breathAmp: 0,
          shearX: 22,
          waveAmp: 0,
          waveFreq: 8,
          time: this.time,
          alpha: 0.42,
          hitFlash: 0,
          ghost: true,
        });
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

    // Luminous Anime Cyan Eye-Trail Ribbon!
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

    // Lunar Parry Hexagonal Barrier
    if (this.wolf.parryTimer > 0 || this.wolf.parrySuccessFlash > 0) {
      this.drawParryBarrier(ctx, this.wolf.x + this.wolf.facing * 36, this.wolf.y - 100, this.wolf.parrySuccessFlash > 0 ? 1.0 : this.wolf.parryTimer / 0.26);
    }

    // Homing Lunar Soul Wisps
    for (const o of this.soulOrbs) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const og = ctx.createRadialGradient(o.x, o.y, 1, o.x, o.y, 18);
      og.addColorStop(0, "#ffffff");
      og.addColorStop(0.35, "#38bdf8");
      og.addColorStop(1, "rgba(56, 189, 248, 0)");
      ctx.fillStyle = og;
      ctx.beginPath();
      ctx.arc(o.x, o.y, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Phantom Ora-Ora Rapid Fists
    for (const pf of this.phantomFists) {
      const a = 1 - pf.age / pf.life;
      ctx.save();
      ctx.translate(pf.x, pf.y);
      ctx.rotate(pf.angle);
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = a * 0.9;
      const g = ctx.createLinearGradient(-60, 0, 28, 0);
      g.addColorStop(0, "rgba(56, 189, 248, 0)");
      g.addColorStop(0.65, "rgba(186, 230, 253, 0.9)");
      g.addColorStop(1, "#ffffff");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(-8, 0, 44, 14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(20, 0, 11 * (0.7 + a * 0.4), 0, Math.PI * 2);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.restore();
    }

    // Melee Crescent Slash Arcs
    for (const arc of this.punchArcs) {
      const t = arc.age / arc.life;
      const a = 1 - t;
      ctx.save();
      ctx.translate(arc.x, arc.y);
      ctx.rotate(arc.angle);
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = a * 0.96;
      const r = arc.radius * (0.8 + t * 0.4);
      ctx.beginPath();
      ctx.arc(-r * 0.34, 0, r, -1.14, 1.14);
      ctx.arc(-r * 0.57, 0, r * (arc.heavy ? 0.58 : 0.74), 1.0, -1.0, true);
      ctx.closePath();
      const grad = ctx.createRadialGradient(-r * 0.1, 0, r * 0.2, 0, 0, r);
      if (arc.crimson) {
        grad.addColorStop(0, "#fda4af");
        grad.addColorStop(0.62, "#f43f5e");
        grad.addColorStop(1, "#ffffff");
      } else {
        grad.addColorStop(0, "rgba(56, 189, 248, 0.35)");
        grad.addColorStop(0.58, arc.heavy ? "#7dd3fc" : "#bae6fd");
        grad.addColorStop(1, "#ffffff");
      }
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = arc.heavy ? 2.8 : 1.6;
      ctx.stroke();
      ctx.restore();
    }

    // Silver Dragon Homing Spirit Lances
    for (const l of this.lances) {
      if (l.trail.length >= 2) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.beginPath();
        ctx.moveTo(l.trail[0].x, l.trail[0].y);
        for (let k = 1; k < l.trail.length; k++) ctx.lineTo(l.trail[k].x, l.trail[k].y);
        ctx.strokeStyle = "rgba(186, 230, 253, 0.6)";
        ctx.lineWidth = 6.5;
        ctx.lineCap = "round";
        ctx.stroke();
        ctx.restore();
      }
      ctx.save();
      ctx.translate(l.x, l.y);
      ctx.rotate(Math.atan2(l.vy, l.vx));
      ctx.globalCompositeOperation = "lighter";
      const g = ctx.createLinearGradient(-48, 0, 28, 0);
      g.addColorStop(0, "rgba(186, 230, 253, 0)");
      g.addColorStop(0.55, "rgba(186, 230, 253, 0.96)");
      g.addColorStop(1, "#ffffff");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(28, 0);
      ctx.lineTo(-4, -9);
      ctx.lineTo(-48, 0);
      ctx.lineTo(-4, 9);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Sparks, Slashes, Dust & Physical Stone Rubble
    for (const p of this.particles) {
      const a = 1 - p.age / p.life;
      ctx.save();
      ctx.globalAlpha = a;
      if (p.kind === "slash") {
        ctx.globalCompositeOperation = "lighter";
        ctx.translate(p.x, p.y);
        ctx.rotate(Math.atan2(p.vy, p.vx));
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.moveTo(p.size * 2.9, 0);
        ctx.lineTo(0, -p.size * 0.36);
        ctx.lineTo(-p.size * 1.6, 0);
        ctx.lineTo(0, p.size * 0.36);
        ctx.closePath();
        ctx.fill();
      } else if (p.kind === "rubble") {
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot ?? 0);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size * 0.5, -p.size * 0.5, p.size, p.size * 0.8);
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (p.kind === "dust" ? 0.8 + (1 - a) * 0.85 : a), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Silver Lichtenberg Sky-Thunderbolts
    for (const b of this.bolts) {
      const t = b.age / b.life;
      const fl = (1 - t) * (0.72 + Math.abs(Math.sin(this.time * 85)) * 0.28);
      const drawChain = (pts: Array<{ x: number; y: number }>, mul: number) => {
        if (pts.length < 2) return;
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k].x, pts[k].y);
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.strokeStyle = `rgba(56, 189, 248, ${(0.38 * fl).toFixed(3)})`;
        ctx.lineWidth = b.width * 6.2 * mul;
        ctx.stroke();
        ctx.strokeStyle = `rgba(186, 230, 253, ${(0.92 * fl).toFixed(3)})`;
        ctx.lineWidth = b.width * 2.5 * mul;
        ctx.stroke();
        ctx.strokeStyle = `rgba(255, 255, 255, ${(0.99 * fl).toFixed(3)})`;
        ctx.lineWidth = b.width * 1.1 * mul;
        ctx.stroke();
      };
      for (const br of b.branches) drawChain(br, 0.54);
      drawChain(b.pts, 1.0);
    }

    // Floating Damage Numbers
    for (const ft of this.texts) {
      const t = ft.age / ft.life;
      const a = Math.min(1, (1 - t) * 1.4);
      const pop = t < 0.14 ? 1 + (0.14 - t) * 2.2 : 1;
      ctx.save();
      ctx.translate(ft.x, ft.y);
      ctx.scale(pop, pop);
      ctx.globalAlpha = a;
      ctx.font = `700 ${ft.crit ? "italic " : ""}${ft.size}px "Chakra Petch", "Be Vietnam Pro", sans-serif`;
      ctx.textAlign = "center";
      ctx.lineWidth = 4.5;
      ctx.strokeStyle = "rgba(4, 9, 20, 0.9)";
      ctx.strokeText(ft.text, 0, 0);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, 0, 0);
      ctx.restore();
    }

    ctx.restore();

    // Foreground Drifting Lunar Petals & Anime Impact Speedlines
    this.drawAmbientPetals(ctx);
    if (this.speedLinesAlpha > 0.02) {
      this.drawAnimeSpeedLines(ctx, vw, vh, this.speedLinesAlpha);
    }
    if (this.skyFlash > 0.02) {
      ctx.fillStyle = `rgba(224, 242, 254, ${(this.skyFlash * 0.2).toFixed(3)})`;
      ctx.fillRect(0, 0, vw, vh);
    }

    // ------------------------------------------------------------------------
    // PASS 2 & 3: WEBGL2 COMPOSITOR — GPU DRAGON, STORM, HDR BLOOM, DYNAMIC
    // POINT LIGHTS, SHOCKWAVE REFRACTION, CHROMATIC ABERRATION & LETTERBOX!
    // ------------------------------------------------------------------------
    if (this.gl) {
      const cam = { x: camOffX, y: camOffY, zoom, cx: camPivotX, cy: camPivotY };
      this.gl.beginScene(this.glCanvas.width, this.glCanvas.height, this.sceneCanvas, cam);

      // GPU Volumetric Storm Clouds & Moonlight God-Rays
      this.gl.drawTempestMist(vw, vh, this.stormIntensity, this.skyFlash, this.time);

      if (this.sealAlpha > 0.02) {
        this.gl.drawSeal(vw, vh, this.sealX, this.sealY, 240, 74, this.sealAlpha * 0.96, this.time);
      }

      for (const sw of this.shockwaves) {
        this.gl.drawShockwave(vw, vh, sw.x, sw.y, sw.maxR, sw.age / sw.life, 0.96, this.time, sw.tint);
      }

      if (this.dragon.active) {
        const d = this.dragon;
        const dLen =
          d.phase === "titlePatrol"
            ? Math.max(430, Math.min(560, vw * 0.34))
            : Math.max(500, Math.min(660, vw * 0.4));

        if (d.breathPower > 0.02) {
          const jx = d.x + Math.cos(d.angle) * 16;
          const jy = d.y + Math.sin(d.angle) * 16;
          const bLen = vw * 0.86;
          this.gl.drawBeam(vw, vh, jx, jy, jx + Math.cos(d.angle) * bLen, jy + Math.sin(d.angle) * bLen, 82, d.breathPower, this.time);
        }

        for (const g of d.ghosts) {
          if (!g.active) continue;
          this.gl.drawSilverDragon(vw, vh, g.spine, g.angle, g.bellySign, dLen, this.time, (1 - g.age / g.life) * 0.4, 0, true);
        }

        this.gl.drawSilverDragon(
          vw,
          vh,
          d.spine,
          d.angle,
          d.bellySign,
          dLen,
          this.time,
          d.phase === "titlePatrol" ? 0.9 : 0.99,
          d.charge,
          false
        );
      }

      // Assemble Live Dynamic 2D Battle Point Lights (max 6)
      const lights: DynamicLight[] = [];
      // 1. Wolf Ambient Silver Aura Light
      lights.push({
        x: this.wolf.x,
        y: this.wolf.y - 100,
        radius: powered ? 290 : 190,
        r: 0.4,
        g: 0.82,
        b: 1.0,
        intensity: powered ? 0.55 : 0.25,
      });
      // 2. Active Silver Dragon Radiant Moonlight
      if (this.dragon.active) {
        lights.push({
          x: this.dragon.x,
          y: this.dragon.y,
          radius: this.dragon.breathPower > 0.1 ? 520 : 340,
          r: 0.55,
          g: 0.9,
          b: 1.0,
          intensity: this.dragon.breathPower > 0.1 ? 1.1 : 0.52,
        });
      }
      // 3. Transient Combat Impact Lights (punches, parries, lightning, slams)
      for (const tl of this.transientLights) {
        if (lights.length >= 6) break;
        const fade = 1 - tl.age / tl.life;
        lights.push({ ...tl, intensity: tl.intensity * fade * fade });
      }

      // Assemble Active Physical Screen-Refraction Shockwaves (max 3)
      const distortions: DistortionWave[] = [];
      for (const sw of this.shockwaves) {
        if (!sw.refract || distortions.length >= 3) continue;
        const p = sw.age / sw.life;
        const sx = (sw.x - camPivotX) * zoom + camPivotX + camOffX;
        const sy = (sw.y - camPivotY) * zoom + camPivotY + camOffY;
        distortions.push({
          x: sx / Math.max(1, vw),
          y: sy / Math.max(1, vh),
          radius: (sw.maxR * (0.12 + p * 0.88)) / Math.max(1, vh),
          strength: (1 - p) * 0.032,
        });
      }

      this.gl.finishAndPresent(vw, vh, {
        time: this.time,
        bloomStrength: 0.56 + this.moonPulse * 0.22 + (this.dragon.breathPower > 0.1 ? 0.2 : 0),
        chroma: this.chroma,
        letterbox: this.letterbox,
        slowMoTint: this.slowMoTimer > 0 ? 1.0 : 0.0,
        vignette: 0.42,
        lights,
        distortions,
      });
    }
  }

  private drawPaintedSanctuaryBackdrop(
    ctx: CanvasRenderingContext2D,
    vw: number,
    vh: number,
    camOffX: number,
    camOffY: number,
    zoom: number
  ) {
    ctx.fillStyle = "#040812";
    ctx.fillRect(0, 0, vw, vh);

    if (this.bgImg.complete && this.bgImg.naturalWidth > 0) {
      // Cover-fit painted AAA concept-art sanctuary with subtle overscan + smooth camera parallax!
      const overscan = 1.07 + (zoom - 1) * 0.55;
      const scale = Math.max(vw / this.bgImg.naturalWidth, vh / this.bgImg.naturalHeight) * overscan;
      const dw = this.bgImg.naturalWidth * scale;
      const dh = this.bgImg.naturalHeight * scale;
      const dx = (vw - dw) * 0.5 + camOffX * 0.35;
      const dy = (vh - dh) * 0.5 + camOffY * 0.35;
      ctx.drawImage(this.bgImg, dx, dy, dw, dh);

      // Subtle atmospheric dim behind fighters for crystal-clear combat silhouette contrast
      ctx.fillStyle = "rgba(4, 10, 22, 0.16)";
      ctx.fillRect(0, 0, vw, vh);

      // Dynamic Moonlight Pulse Bloom synced with painted Full Moon (top-center ~23%)
      if (this.moonPulse > 0.02) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const mx = vw * 0.5 + camOffX * 0.18;
        const my = vh * 0.23 + camOffY * 0.18;
        const mg = ctx.createRadialGradient(mx, my, 20, mx, my, Math.min(vw, vh) * 0.48);
        mg.addColorStop(0, `rgba(240, 249, 255, ${(this.moonPulse * 0.55).toFixed(3)})`);
        mg.addColorStop(0.45, `rgba(125, 211, 252, ${(this.moonPulse * 0.25).toFixed(3)})`);
        mg.addColorStop(1, "rgba(56, 189, 248, 0)");
        ctx.fillStyle = mg;
        ctx.beginPath();
        ctx.arc(mx, my, Math.min(vw, vh) * 0.48, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // Subtle twinkling stars & periodic shooting stars in upper sky
    for (const s of this.stars) {
      const tw = 0.25 + Math.sin(this.time * (s.bright ? 3.2 : 1.9) + s.phase) * 0.42;
      ctx.fillStyle = `rgba(224, 242, 254, ${Math.max(0, tw).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(s.x * vw + camOffX * 0.08, s.y * vh, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const st of this.shootingStars) {
      const a = Math.sin((st.age / st.life) * Math.PI);
      ctx.save();
      ctx.globalAlpha = a * 0.85;
      const sg = ctx.createLinearGradient(st.x, st.y, st.x - st.vx * 0.14, st.y - st.vy * 0.14);
      sg.addColorStop(0, "#ffffff");
      sg.addColorStop(1, "rgba(186, 230, 253, 0)");
      ctx.strokeStyle = sg;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(st.x, st.y);
      ctx.lineTo(st.x - st.vx * 0.14, st.y - st.vy * 0.14);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawBossRunes(ctx: CanvasRenderingContext2D) {
    for (const r of this.bossRunes) {
      if (r.age < r.telegraphDur) {
        const p = r.age / r.telegraphDur;
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.strokeStyle = `rgba(244, 63, 94, ${(0.45 + p * 0.5).toFixed(2)})`;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.ellipse(r.x, this.groundY + 4, r.radius, r.radius * 0.22, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = `rgba(244, 63, 94, ${(0.12 + p * 0.3).toFixed(2)})`;
        ctx.beginPath();
        ctx.ellipse(r.x, this.groundY + 4, r.radius * p, r.radius * 0.22 * p, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else {
        const ep = (r.age - r.telegraphDur) / r.eruptDur;
        const a = 1 - ep;
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const g = ctx.createLinearGradient(r.x - r.radius, 0, r.x + r.radius, 0);
        g.addColorStop(0, "rgba(244, 63, 94, 0)");
        g.addColorStop(0.35, `rgba(244, 63, 94, ${(0.6 * a).toFixed(2)})`);
        g.addColorStop(0.5, `rgba(255, 228, 230, ${(0.95 * a).toFixed(2)})`);
        g.addColorStop(0.65, `rgba(244, 63, 94, ${(0.6 * a).toFixed(2)})`);
        g.addColorStop(1, "rgba(244, 63, 94, 0)");
        ctx.fillStyle = g;
        ctx.fillRect(r.x - r.radius, this.groundY - 480, r.radius * 2, 488);
        ctx.restore();
      }
    }
  }

  private drawParryBarrier(ctx: CanvasRenderingContext2D, x: number, y: number, alpha: number) {
    ctx.save();
    ctx.translate(x, y);
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = Math.min(1, alpha);
    const r = 70;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + this.time * 2.5;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = "rgba(56, 189, 248, 0.25)";
    ctx.fill();
    ctx.strokeStyle = "#e0f2fe";
    ctx.lineWidth = 3.2;
    ctx.stroke();
    ctx.restore();
  }

  private drawAmbientPetals(ctx: CanvasRenderingContext2D) {
    ctx.save();
    for (const p of this.petals) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.phase);
      ctx.fillStyle = p.depth > 0.9 ? "rgba(224, 242, 254, 0.72)" : "rgba(186, 230, 253, 0.36)";
      ctx.beginPath();
      ctx.ellipse(0, 0, p.size, p.size * 0.44, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  private drawAnimeSpeedLines(ctx: CanvasRenderingContext2D, vw: number, vh: number, alpha: number) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.strokeStyle = `rgba(224, 242, 254, ${(alpha * 0.38).toFixed(3)})`;
    const cx = vw * 0.5;
    const cy = vh * 0.5;
    const maxR = Math.hypot(cx, cy) * 1.1;
    const innerR = Math.min(vw, vh) * 0.35;
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2 + Math.sin(this.time * 40 + i) * 0.04;
      const r0 = innerR + ((i * 37) % 90);
      ctx.lineWidth = i % 3 === 0 ? 2.6 : 1.2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      ctx.lineTo(cx + Math.cos(a) * maxR, cy + Math.sin(a) * maxR);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawShadow(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, alpha: number) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, alpha * 0.62);
    ctx.fillStyle = "#020617";
    ctx.beginPath();
    ctx.ellipse(x, y + 4, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private emitHud() {
    const boss = this.enemies.find((e) => e.kind === "boss" && !e.dead) ?? null;
    const totalDragonDur = 12.6;
    const cdMul = this.getCdMul();
    const dragonCombat = this.dragon.active && this.dragon.phase !== "titlePatrol";
    this.onHud({
      mode: this.mode,
      hp: Math.round(this.wolf.hp),
      maxHp: this.wolf.maxHp,
      soul: Math.round(this.wolf.soul),
      wave: this.wave,
      score: Math.round(this.score),
      kills: this.kills,
      combo: this.combo,
      maxCombo: this.maxCombo,
      comboMoveName: this.comboMoveName,
      dragonActive: dragonCombat,
      dragonTimeLeft: dragonCombat ? Math.max(0, totalDragonDur - this.dragon.elapsed) : 0,
      rushCooldownFrac: Math.min(1, this.wolf.rushCooldown / (1.25 * cdMul)),
      dashCooldownFrac: Math.min(1, this.wolf.dashCooldown / (0.45 * cdMul)),
      parryCooldownFrac: Math.min(1, this.wolf.parryCooldown / (0.62 * cdMul)),
      boss: boss ? { name: boss.name, hp: Math.round(boss.hp), maxHp: boss.maxHp, enraged: boss.enraged } : null,
      paused: this.paused,
      ultBannerVisible: dragonCombat && this.dragon.elapsed < 1.65,
      callout: this.callout ? { text: this.callout.text, sub: this.callout.sub, tone: this.callout.tone } : null,
      waveBanner: this.waveBanner ? { title: this.waveBanner.title, sub: this.waveBanner.sub, isBoss: this.waveBanner.isBoss } : null,
      relics: { ...this.relics },
    });
  }
}
