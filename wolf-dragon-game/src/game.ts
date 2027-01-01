// ============================================================================
// SILVERFANG: LUNA DRAGON — AAA 120FPS ACTION BRAWLER ENGINE
// Fighting-Game Input Buffering, Spring Physics, Dynamic Camera Zoom/Lead,
// 5-Hit Ground + 3-Hit Air + Meteor Slam + Perfect Dodge Witch-Time + Parry,
// 6-Layer Moonlit Shrine Parallax Arena & 64-Segment WebGL2 Silver Dragon!
// ============================================================================

import wolfIdleUrl from "./assets/wolf-idle.png";
import wolfPunchUrl from "./assets/wolf-punch.png";
import wolfHowlUrl from "./assets/wolf-howl.png";
import silverDragonUrl from "./assets/silver-dragon.png";
import enemyShadowUrl from "./assets/enemy-shadow.png";
import {
  createSilverGlRenderer,
  DRAGON_HEAD_RIGID,
  DRAGON_SEGMENTS,
  type SilverGlRenderer,
  type SpineNode,
} from "./silverDragonGl";
import {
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
  playThunderStrike,
  playWhoosh,
  playWolfHowlSummon,
} from "./audio";

export interface HudSnapshot {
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
  rushCooldownFrac: number; // 0 = ready, 1 = full cooldown
  dashCooldownFrac: number;
  parryCooldownFrac: number;
  boss: { name: string; hp: number; maxHp: number } | null;
  gameOver: boolean;
  paused: boolean;
  ultBannerVisible: boolean;
  callout: { text: string; sub: string; tone: "silver" | "cyan" | "crimson" } | null;
  waveBanner: { title: string; sub: string; isBoss: boolean } | null;
}

interface WolfAfterimage {
  x: number;
  y: number;
  facing: 1 | -1;
  pose: "idle" | "punch" | "howl";
  scaleX: number;
  scaleY: number;
  rot: number;
  age: number;
  life: number;
  tint: "silver" | "cyan" | "gold";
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
  vertical?: boolean;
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
  kind: "spark" | "dust" | "slash" | "rubble" | "petal";
  rot?: number;
  vrot?: number;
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
  tint: 0 | 1 | 2; // 0 = silver, 1 = crimson, 2 = cyan-gold parry/perfect-dodge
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
  depth: number; // 0.4..1.2
}

interface Enemy {
  id: number;
  kind: "raider" | "brute" | "boss";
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
  dead: boolean;
  deathTimer: number;
}

interface SilverDragonState {
  active: boolean;
  phase: "idle" | "howl" | "descent" | "breath" | "thunder" | "sweep" | "guardian" | "ascend";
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

const AIR_COMBO_NAMES = [
  "KHÔNG TRUNG LIÊN KÍCH",
  "NGÂN NGUYỆT TRẢM",
  "TOÁI KHÔNG QUYỀN",
];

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
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private gl: SilverGlRenderer | null;
  private onHud: (snap: HudSnapshot) => void;

  private vw = window.innerWidth;
  private vh = window.innerHeight;
  private dpr = Math.min(window.devicePixelRatio || 1, 2);
  private groundY = 560;

  private imgWolfIdle = new Image();
  private imgWolfPunch = new Image();
  private imgWolfHowl = new Image();
  private imgEnemy = new Image();

  private stars: Array<{ x: number; y: number; r: number; phase: number; bright: boolean }> = [];
  private petals: AmbientPetal[] = [];
  private shootingStars: ShootingStar[] = [];
  private shootingStarTimer = 2.5;

  private keys = new Set<string>();
  private rafId = 0;
  private lastTime = 0;
  private time = 0;
  private paused = false;

  // Juice, Time-Scale & Dynamic AAA Fighting-Game Camera
  private hitStop = 0;
  private slowMoTimer = 0;
  private slowMoFactor = 1.0;
  private camShake = 0;
  private camKickX = 0;
  private camKickY = 0;
  private camLeadX = 0;
  private camZoom = 1.0;
  private camZoomTarget = 1.0;
  private camFocusX = 0;
  private camFocusY = 0;

  private moonPulse = 0;
  private skyFlash = 0;
  private speedLinesAlpha = 0;
  private stormIntensity = 0;
  private nextAttackId = 1;
  private nextEnemyId = 1;

  // Tactical Callout & Wave Banner Timers
  private callout: { text: string; sub: string; tone: "silver" | "cyan" | "crimson"; timer: number } | null = null;
  private waveBanner: { title: string; sub: string; isBoss: boolean; timer: number } | null = null;

  // Fighting-Game Input Buffers (in seconds)
  private buf = {
    punch: 0,
    jump: 0,
    dash: 0,
    rush: 0,
    parry: 0,
    summon: 0,
  };

  // Player Wolf Hero State (with real damped-spring squash & stretch!)
  private wolf = {
    x: 340,
    y: 560,
    vx: 0,
    vy: 0,
    facing: 1 as 1 | -1,
    hp: 100,
    maxHp: 100,
    soul: 100,
    grounded: true,
    coyoteTimer: 0,
    jumpsLeft: 2,
    dashTimer: 0,
    dashCooldown: 0,
    dashPerfectTriggered: false,
    parryTimer: 0,
    parryCooldown: 0,
    parrySuccessFlash: 0,
    invulnTimer: 0,
    hitFlash: 0,
    attackTimer: 0,
    attackDur: 0,
    attackId: 0,
    comboStep: 0, // 1..5 ground
    airComboStep: 0, // 1..3 air
    comboWindow: 0,
    flurryTicksLeft: 0,
    flurryTickTimer: 0,
    rushCooldown: 0,
    isRushAttack: false,
    isAirSlam: false,
    howlLockTimer: 0,
    runCycle: 0,
    footstepDustTimer: 0,
    // Harmonic Spring Squash & Stretch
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
  private gameOver = false;
  private sealAlpha = 0;
  private sealX = 0;
  private sealY = 0;
  private hudSyncTimer = 0;

  constructor(
    glCanvas: HTMLCanvasElement,
    canvas: HTMLCanvasElement,
    onHud: (snap: HudSnapshot) => void
  ) {
    this.glCanvas = glCanvas;
    this.canvas = canvas;
    const c = canvas.getContext("2d");
    if (!c) throw new Error("Canvas2D unavailable");
    this.ctx = c;
    this.onHud = onHud;
    this.gl = createSilverGlRenderer(glCanvas, silverDragonUrl);

    this.imgWolfIdle.src = wolfIdleUrl;
    this.imgWolfPunch.src = wolfPunchUrl;
    this.imgWolfHowl.src = wolfHowlUrl;
    this.imgEnemy.src = enemyShadowUrl;

    for (let i = 0; i < 88; i++) {
      this.stars.push({
        x: Math.random(),
        y: Math.random() * 0.62,
        r: 0.7 + Math.random() * 1.9,
        phase: Math.random() * Math.PI * 2,
        bright: Math.random() < 0.22,
      });
    }

    for (let i = 0; i < 34; i++) {
      this.petals.push({
        x: Math.random() * this.vw,
        y: Math.random() * this.vh,
        vx: -24 - Math.random() * 38,
        vy: 16 + Math.random() * 28,
        size: 2.2 + Math.random() * 3.8,
        phase: Math.random() * Math.PI * 2,
        depth: 0.45 + Math.random() * 0.85,
      });
    }

    this.dragon = this.createDragonState();
    this.resize();
    this.reset();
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
    this.canvas.width = pw;
    this.canvas.height = ph;
    this.groundY = Math.round(this.vh * 0.805);
    this.camFocusX = this.vw * 0.5;
    this.camFocusY = this.vh * 0.52;
    if (this.wolf.grounded) this.wolf.y = this.groundY;
  };

  public togglePause = () => {
    if (this.gameOver) return;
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

  public reset = () => {
    this.gameOver = false;
    this.paused = false;
    this.wave = 1;
    this.waveDelay = 0;
    this.score = 0;
    this.kills = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.prevTier = 0;
    this.comboTimer = 0;
    this.hitStop = 0;
    this.slowMoTimer = 0;
    this.slowMoFactor = 1.0;
    this.camShake = 0;
    this.camKickX = 0;
    this.camKickY = 0;
    this.camLeadX = 0;
    this.camZoom = 1.0;
    this.camZoomTarget = 1.0;
    this.moonPulse = 0;
    this.skyFlash = 0;
    this.speedLinesAlpha = 0;
    this.stormIntensity = 0.14;
    this.sealAlpha = 0;
    this.callout = null;

    this.buf = { punch: 0, jump: 0, dash: 0, rush: 0, parry: 0, summon: 0 };

    const w = this.wolf;
    w.x = Math.max(200, this.vw * 0.3);
    w.y = this.groundY;
    w.vx = 0;
    w.vy = 0;
    w.facing = 1;
    w.hp = 100;
    w.maxHp = 100;
    w.soul = 100; // Starts 100% READY so player can summon Silver Dragon immediately!
    w.grounded = true;
    w.coyoteTimer = 0;
    w.jumpsLeft = 2;
    w.dashTimer = 0;
    w.dashCooldown = 0;
    w.dashPerfectTriggered = false;
    w.parryTimer = 0;
    w.parryCooldown = 0;
    w.parrySuccessFlash = 0;
    w.invulnTimer = 0;
    w.hitFlash = 0;
    w.attackTimer = 0;
    w.comboStep = 0;
    w.airComboStep = 0;
    w.comboWindow = 0;
    w.flurryTicksLeft = 0;
    w.rushCooldown = 0;
    w.isRushAttack = false;
    w.isAirSlam = false;
    w.howlLockTimer = 0;
    w.sqX = 1;
    w.sqXv = 0;
    w.sqY = 1;
    w.sqYv = 0;

    this.dragon = this.createDragonState();
    this.enemies = [];
    this.afterimages = [];
    this.phantomFists = [];
    this.punchArcs = [];
    this.particles = [];
    this.texts = [];
    this.shockwaves = [];
    this.bolts = [];
    this.lances = [];
    this.bossRunes = [];

    this.spawnWave(1);
    this.emitHud();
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
    window.addEventListener("resize", this.resize);
    window.addEventListener("keydown", (e) => {
      const k = e.key.toLowerCase();
      if ([" ", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(k)) {
        e.preventDefault();
      }
      const fresh = !this.keys.has(k);
      this.keys.add(k);

      if (k === "escape" && fresh) {
        this.togglePause();
        return;
      }
      if (this.paused) return;

      if (this.gameOver) {
        if ((k === "enter" || k === " ") && fresh) this.reset();
        return;
      }
      if (!fresh) return;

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

    window.addEventListener("blur", () => {
      this.keys.clear();
    });

    this.canvas.addEventListener("pointerdown", (e) => {
      if (this.gameOver || this.paused) return;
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
    this.canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  }

  private impulseSquash(sx: number, sy: number) {
    this.wolf.sqX = sx;
    this.wolf.sqY = sy;
    this.wolf.sqXv = (sx - 1) * 5;
    this.wolf.sqYv = (sy - 1) * 5;
  }

  private showCallout(text: string, sub: string, tone: "silver" | "cyan" | "crimson", dur = 1.15) {
    this.callout = { text, sub, tone, timer: dur };
  }

  public triggerPunchCombo() {
    this.buf.punch = 0.16;
  }

  public triggerLunarRush() {
    this.buf.rush = 0.16;
  }

  public triggerParry() {
    this.buf.parry = 0.14;
  }

  public triggerDash() {
    this.buf.dash = 0.14;
  }

  public triggerDragonSummon() {
    this.buf.summon = 0.18;
  }

  private consumeBuffers() {
    const w = this.wolf;
    if (this.gameOver) return;

    // 1. Ultimate Summon has highest priority when Long Hồn = 100%!
    if (this.buf.summon > 0 && !this.dragon.active && w.soul >= 100) {
      this.buf.summon = 0;
      this.executeDragonSummon();
      return;
    }

    if (w.howlLockTimer > 0) return;

    // 2. Dash Cancel — can cancel ANY attack recovery instantly like Guilty Gear / Hades!
    if (this.buf.dash > 0 && w.dashCooldown <= 0 && w.dashTimer <= 0) {
      this.buf.dash = 0;
      this.executeDash();
      return;
    }

    // 3. Lunar Parry (`E`) — cancelable out of idle/run/late recovery!
    if (this.buf.parry > 0 && w.parryCooldown <= 0 && w.attackTimer <= 0.12 && !w.isAirSlam) {
      this.buf.parry = 0;
      this.executeParry();
      return;
    }

    // 4. Jump (supports Coyote Time + Double Jump!)
    if (this.buf.jump > 0 && (w.grounded || w.coyoteTimer > 0 || w.jumpsLeft > 0) && !w.isAirSlam) {
      this.buf.jump = 0;
      this.executeJump();
    }

    // 5. Lunar Rush Dash-Punch (`L` / Right Click)
    if (this.buf.rush > 0 && w.rushCooldown <= 0 && w.attackTimer <= 0.12 && !w.isAirSlam) {
      this.buf.rush = 0;
      this.executeLunarRush();
      return;
    }

    // 6. Melee Combo (`J` / Left Click) — Ground 5-Hit, Mid-Air 3-Hit, or `S + J` Meteor Air Slam!
    if (this.buf.punch > 0 && w.attackTimer <= 0.085 && w.dashTimer <= 0.05 && !w.isAirSlam) {
      this.buf.punch = 0;
      const holdDown = this.keys.has("s") || this.keys.has("arrowdown");
      if (!w.grounded && holdDown) {
        this.executeAirSlam();
      } else if (!w.grounded) {
        this.executeAirComboStep();
      } else {
        this.executeGroundComboStep();
      }
    }
  }

  private executeJump() {
    const w = this.wolf;
    const isFirst = w.grounded || w.coyoteTimer > 0;
    w.vy = isFirst ? -700 : -615;
    w.grounded = false;
    w.coyoteTimer = 0;
    w.jumpsLeft = isFirst ? 1 : Math.max(0, w.jumpsLeft - 1);
    w.attackTimer = Math.min(w.attackTimer, 0.04);
    this.impulseSquash(0.8, 1.26);
    playWhoosh(isFirst ? 1.18 : 1.42);
    this.spawnDustBurst(w.x, w.y, isFirst ? 8 : 11);
    if (!isFirst) {
      this.shockwaves.push({ x: w.x, y: w.y - 12, maxR: 88, age: 0, life: 0.28, tint: 0 });
    }
  }

  private executeDash() {
    const w = this.wolf;
    const moveL = this.keys.has("a") || this.keys.has("arrowleft");
    const moveR = this.keys.has("d") || this.keys.has("arrowright");
    if (moveR && !moveL) w.facing = 1;
    else if (moveL && !moveR) w.facing = -1;

    w.dashTimer = 0.2;
    w.dashCooldown = 0.45;
    w.dashPerfectTriggered = false;
    w.invulnTimer = Math.max(w.invulnTimer, 0.3);
    w.attackTimer = 0;
    w.flurryTicksLeft = 0;
    w.isRushAttack = false;
    w.isAirSlam = false;
    w.vx = w.facing * 1060;
    w.vy = Math.min(0, w.vy * 0.12);
    this.impulseSquash(1.32, 0.78);
    playDash();
    this.spawnAfterimage("silver");
    this.spawnDustBurst(w.x, w.y, 10);

    // Check immediate Perfect Dodge ("LƯỚT TRÁNH HOÀN HẢO" / Witch-Time!)
    this.checkPerfectDodge();
  }

  private checkPerfectDodge() {
    const w = this.wolf;
    if (w.dashPerfectTriggered) return;
    for (const en of this.enemies) {
      if (en.dead) continue;
      const threatening =
        en.attackState === "strike" ||
        (en.attackState === "windup" && en.stateTimer < 0.22);
      if (threatening && Math.abs(en.x - w.x) < 175 * en.scale && Math.abs(en.y - w.y) < 130) {
        this.triggerPerfectDodgeReward(en);
        return;
      }
    }
    for (const hr of this.bossRunes) {
      const almostErupting = hr.age >= hr.telegraphDur - 0.18 && hr.age < hr.telegraphDur + hr.eruptDur;
      if (almostErupting && Math.abs(hr.x - w.x) < hr.radius + 36) {
        this.triggerPerfectDodgeReward(null);
        return;
      }
    }
  }

  private triggerPerfectDodgeReward(en: Enemy | null) {
    const w = this.wolf;
    w.dashPerfectTriggered = true;
    w.invulnTimer = Math.max(w.invulnTimer, 0.7);
    if (!this.dragon.active) w.soul = Math.min(100, w.soul + 25);
    this.slowMoTimer = 0.42;
    this.slowMoFactor = 0.25;
    this.camZoomTarget = 1.08;
    this.skyFlash = Math.max(this.skyFlash, 0.45);
    this.speedLinesAlpha = 0.78;
    playPerfectDodge();
    this.spawnAfterimage("cyan");
    this.shockwaves.push({ x: w.x, y: w.y - 95, maxR: 220, age: 0, life: 0.46, tint: 2 });
    this.showCallout("LƯỚT TRÁNH HOÀN HẢO", "+25% LONG HỒN · THỜI GIAN CHẬM", "cyan", 1.25);
    if (en) {
      en.stunTimer = Math.max(en.stunTimer, 0.65);
    }
  }

  private executeParry() {
    const w = this.wolf;
    w.parryTimer = 0.26;
    w.parryCooldown = 0.65;
    w.vx *= 0.25;
    this.impulseSquash(0.92, 1.1);
    playWhoosh(1.55);
    this.shockwaves.push({ x: w.x + w.facing * 24, y: w.y - 95, maxR: 115, age: 0, life: 0.24, tint: 2 });
  }

  private triggerPerfectParry(attacker: Enemy | null) {
    const w = this.wolf;
    w.parryTimer = 0;
    w.parryCooldown = 0.12; // Reset cooldown immediately on successful parry!
    w.parrySuccessFlash = 0.35;
    w.invulnTimer = Math.max(w.invulnTimer, 0.75);
    w.hp = Math.min(w.maxHp, w.hp + 10);
    if (!this.dragon.active) w.soul = Math.min(100, w.soul + 22);

    this.hitStop = 0.085;
    this.slowMoTimer = 0.22;
    this.slowMoFactor = 0.35;
    this.camZoomTarget = 1.09;
    this.camShake = Math.max(this.camShake, 10);
    this.skyFlash = 0.62;
    this.speedLinesAlpha = 0.92;
    playParryClang();
    this.shockwaves.push({ x: w.x + w.facing * 42, y: w.y - 98, maxR: 260, age: 0, life: 0.48, tint: 2 });
    this.showCallout("PHẢN ĐÒN HOÀN HẢO", "+10 HP · +22% LONG HỒN · PHÁ THẾ", "cyan", 1.3);

    // Counter-stun and knock back all nearby attackers!
    for (const en of this.enemies) {
      if (en.dead) continue;
      if (Math.abs(en.x - w.x) < 220) {
        const dir = en.x >= w.x ? 1 : -1;
        this.damageEnemy(en, attacker && en.id === attacker.id ? 32 : 18, dir * 420, -210, 1.55, false, true);
      }
    }
  }

  /** 5-Hit Escalating Ground Martial-Arts Combo ("Đấm nhau liên hoàn") */
  private executeGroundComboStep() {
    const w = this.wolf;
    w.isRushAttack = false;
    w.airComboStep = 0;
    w.comboStep = w.comboWindow > 0 ? (w.comboStep % 5) + 1 : 1;
    w.attackId = this.nextAttackId++;
    this.comboMoveName = COMBO_NAMES[w.comboStep - 1];

    const durMap = [0.21, 0.23, 0.38, 0.29, 0.44];
    w.attackDur = durMap[w.comboStep - 1];
    w.attackTimer = w.attackDur;
    w.comboWindow = w.attackDur + 0.56;

    // Magnetic fighting-game target tracking within brawl range
    const near = this.findNearestEnemy(290);
    if (near && Math.abs(near.x - w.x) > 14) {
      w.facing = near.x >= w.x ? 1 : -1;
    }

    // Crisp martial-arts step lunge + directional camera anticipation
    const lungeSpd = w.comboStep === 5 ? 580 : w.comboStep === 4 ? 270 : w.comboStep === 2 ? 390 : 320;
    w.vx = w.facing * lungeSpd;
    if (w.comboStep === 4 && w.grounded) {
      w.vy = -465;
      w.grounded = false;
      w.jumpsLeft = 1;
    }
    this.impulseSquash(w.comboStep === 4 ? 0.82 : 1.24, w.comboStep === 4 ? 1.26 : 0.82);

    playWhoosh(0.84 + w.comboStep * 0.14);
    this.spawnAfterimage(w.comboStep >= 4 ? "cyan" : "silver");
    this.spawnDustBurst(w.x - w.facing * 24, w.y, w.comboStep === 5 ? 10 : 5);

    // Hit 3: Bạo Vũ Liên Hoàn — 4 extra blistering phantom-fist hits!
    if (w.comboStep === 3) {
      w.flurryTicksLeft = 4;
      w.flurryTickTimer = 0.068;
      this.spawnPhantomFistBurst(3);
    } else {
      w.flurryTicksLeft = 0;
    }

    // Bespoke Fist Crescent VFX per Combo Step
    const fistX = w.x + w.facing * (w.comboStep === 5 ? 122 : 102);
    const fistY = w.y - (w.comboStep === 4 ? 136 : w.comboStep === 2 ? 106 : 96);
    const arcAng =
      w.comboStep === 4
        ? w.facing === 1
          ? -1.06
          : -2.08
        : w.comboStep === 2
          ? w.facing === 1
            ? -0.25
            : Math.PI + 0.25
          : w.facing === 1
            ? 0
            : Math.PI;
    this.punchArcs.push({
      x: fistX,
      y: fistY,
      angle: arcAng,
      radius: w.comboStep === 5 ? 116 : w.comboStep === 4 ? 90 : w.comboStep === 2 ? 74 : 64,
      age: 0,
      life: w.comboStep >= 4 ? 0.27 : 0.18,
      heavy: w.comboStep >= 4,
      vertical: w.comboStep === 4,
    });

    if (w.comboStep === 4) {
      for (let i = 0; i < 10; i++) {
        this.particles.push({
          x: fistX + (Math.random() - 0.5) * 44,
          y: fistY + 26,
          vx: w.facing * (50 + Math.random() * 150),
          vy: -320 - Math.random() * 380,
          size: 3.5 + Math.random() * 4,
          age: 0,
          life: 0.36 + Math.random() * 0.22,
          color: i % 2 === 0 ? "#e0f2fe" : "#38bdf8",
          kind: "slash",
        });
      }
    }

    if (w.comboStep === 5) {
      this.shockwaves.push({ x: fistX + w.facing * 26, y: fistY, maxR: 250, age: 0, life: 0.5, tint: 0 });
      this.camZoomTarget = 1.07;
      this.camKickX = w.facing * 18;
      this.camShake = Math.max(this.camShake, 12);
      this.skyFlash = Math.max(this.skyFlash, 0.36);
      this.speedLinesAlpha = 0.85;
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2 + Math.random() * 0.18;
        const spd = 240 + Math.random() * 420;
        this.particles.push({
          x: fistX + w.facing * 20,
          y: fistY,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          size: 4 + Math.random() * 5,
          age: 0,
          life: 0.4 + Math.random() * 0.26,
          color: i % 2 === 0 ? "#ffffff" : "#7dd3fc",
          kind: "slash",
        });
      }
    }

    this.resolveWolfMeleeHit(w.comboStep, false);

    // Synchronized Silver Dragon Guardian Assist!
    if (this.dragon.active && this.dragon.phase === "guardian") {
      this.fireDragonGuardianLance();
    }
  }

  /** 3-Hit Aerial Juggle Combo (`J` while airborne!) */
  private executeAirComboStep() {
    const w = this.wolf;
    w.airComboStep = (w.airComboStep % 3) + 1;
    w.comboStep = w.airComboStep === 3 ? 5 : 2;
    w.attackId = this.nextAttackId++;
    w.attackDur = w.airComboStep === 3 ? 0.3 : 0.2;
    w.attackTimer = w.attackDur;
    w.comboWindow = 0.5;
    this.comboMoveName = AIR_COMBO_NAMES[w.airComboStep - 1];

    // DMC5-style air-hang suspend on aerial strikes!
    w.vy = Math.min(w.vy, -195);
    w.vx = w.facing * 240;
    this.impulseSquash(1.2, 0.85);
    playWhoosh(1.25 + w.airComboStep * 0.12);
    this.spawnAfterimage("cyan");

    const fx = w.x + w.facing * 98;
    const fy = w.y - 98;
    this.punchArcs.push({
      x: fx,
      y: fy,
      angle: w.facing === 1 ? (w.airComboStep === 3 ? 0.35 : -0.15) : Math.PI - (w.airComboStep === 3 ? 0.35 : -0.15),
      radius: w.airComboStep === 3 ? 96 : 70,
      age: 0,
      life: 0.2,
      heavy: w.airComboStep === 3,
    });
    if (w.airComboStep === 3) {
      this.shockwaves.push({ x: fx, y: fy, maxR: 165, age: 0, life: 0.36, tint: 0 });
    }
    this.resolveWolfMeleeHit(w.airComboStep === 3 ? 5 : 2, true);
    if (this.dragon.active && this.dragon.phase === "guardian") {
      this.fireDragonGuardianLance();
    }
  }

  /** Meteor Dive Slam (`S + J` in Mid-Air — Thiên Lang Trụy Kích!) */
  private executeAirSlam() {
    const w = this.wolf;
    w.isAirSlam = true;
    w.attackId = this.nextAttackId++;
    w.attackTimer = 0.65;
    w.vx = w.facing * 280;
    w.vy = 1380;
    this.comboMoveName = "THIÊN LANG TRỤY KÍCH";
    this.impulseSquash(0.76, 1.38);
    playWhoosh(0.65);
    this.spawnAfterimage("cyan");
  }

  private detonateAirSlamImpact() {
    const w = this.wolf;
    w.isAirSlam = false;
    w.attackTimer = 0.14;
    this.impulseSquash(1.38, 0.72);
    playAirSlam();
    this.camShake = Math.max(this.camShake, 15);
    this.camKickY = 18;
    this.camZoomTarget = 1.07;
    this.skyFlash = Math.max(this.skyFlash, 0.35);
    this.speedLinesAlpha = 0.75;
    this.shockwaves.push({ x: w.x, y: this.groundY - 12, maxR: 280, age: 0, life: 0.54, tint: 0 });
    this.spawnRubbleBurst(w.x, this.groundY, 16);

    let hits = 0;
    for (const en of this.enemies) {
      if (en.dead) continue;
      if (Math.abs(en.x - w.x) < 255) {
        const dir = en.x >= w.x ? 1 : -1;
        this.damageEnemy(en, 44, dir * 420, -560, 0.68, false, true);
        hits++;
      }
    }
    if (hits > 0) this.hitStop = 0.068;
  }

  private spawnPhantomFistBurst(count: number) {
    const w = this.wolf;
    for (let i = 0; i < count; i++) {
      const spread = (Math.random() - 0.5) * 76;
      const spd = 620 + Math.random() * 260;
      const ang = (w.facing === 1 ? 0 : Math.PI) + (Math.random() - 0.5) * 0.28;
      this.phantomFists.push({
        x: w.x + w.facing * (45 + Math.random() * 32),
        y: w.y - 98 + spread,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        angle: ang,
        age: 0,
        life: 0.17 + Math.random() * 0.07,
      });
    }
  }

  /** Special Heavy Dash Punch (`L` or Right Click — Lang Trảo Xung Kích) */
  private executeLunarRush() {
    const w = this.wolf;
    w.rushCooldown = 1.25;
    w.isRushAttack = true;
    w.attackId = this.nextAttackId++;
    w.attackDur = 0.32;
    w.attackTimer = 0.32;
    w.invulnTimer = Math.max(w.invulnTimer, 0.32);
    w.vx = w.facing * 1160;
    w.vy = 0;
    this.impulseSquash(1.34, 0.78);
    this.comboMoveName = "LANG TRẢO XUNG KÍCH";
    this.camKickX = w.facing * 14;
    playDash();
    playWhoosh(0.7);
    this.spawnAfterimage("cyan");
    this.shockwaves.push({ x: w.x, y: w.y - 90, maxR: 155, age: 0, life: 0.36, tint: 0 });
  }

  /** ULTIMATE: TRIỆU HỒI NGÂN LONG (`R` / `Q` / HUD button!) */
  private executeDragonSummon() {
    const w = this.wolf;
    w.soul = 0;
    w.howlLockTimer = 0.94;
    w.invulnTimer = 2.2;
    w.attackTimer = 0;
    w.flurryTicksLeft = 0;
    w.isAirSlam = false;
    w.vx = 0;
    this.comboMoveName = "NGÂN LONG GIÁNG THẾ";

    this.sealX = w.x;
    this.sealY = w.y - 12;
    this.sealAlpha = 1.0;
    this.moonPulse = 1.0;
    this.skyFlash = 0.92;
    this.speedLinesAlpha = 0.95;
    this.camShake = 14;
    this.camZoomTarget = 1.095;

    playWolfHowlSummon();
    this.shockwaves.push({ x: w.x, y: w.y - 84, maxR: 320, age: 0, life: 0.78, tint: 0 });
    this.shockwaves.push({ x: w.x, y: w.y - 84, maxR: 210, age: 0.08, life: 0.62, tint: 2 });

    // Initialize 64-Segment Silver Dragon plunging gracefully from the Full Moon!
    const moonX = this.vw * 0.5;
    const moonY = -110;
    const dLen = Math.max(490, Math.min(640, this.vw * 0.39));
    const segLen = dLen / (DRAGON_SEGMENTS - 1);
    const initAng = Math.atan2(w.y - 230 - moonY, w.x - moonX);

    const d = this.dragon;
    d.active = true;
    d.phase = "howl";
    d.elapsed = 0;
    d.phaseElapsed = 0;
    d.x = moonX;
    d.y = moonY;
    d.angle = initAng;
    d.speed = 700;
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
    const target = this.findNearestEnemy(960);
    const d = this.dragon;
    d.guardianLunge = 1.0;
    const aim = target
      ? Math.atan2(target.y - 85 - d.y, target.x - d.x)
      : this.wolf.facing === 1
        ? 0.22
        : Math.PI - 0.22;
    const spd = 980;
    playDragonLance();
    this.lances.push({
      x: d.x + Math.cos(d.angle) * 24,
      y: d.y + Math.sin(d.angle) * 24,
      vx: Math.cos(aim) * spd,
      vy: Math.sin(aim) * spd,
      trail: [{ x: d.x, y: d.y }],
      age: 0,
      life: 1.25,
      damage: 24,
    });
  }

  private resolveWolfMeleeHit(step: number, aerial: boolean) {
    const w = this.wolf;
    const rangeX = step === 5 ? 228 : step === 4 ? 186 : 174;
    const dmgTable = [16, 21, 11, 28, 48];
    const dmg = dmgTable[Math.min(4, Math.max(0, step - 1))];
    let landed = false;

    for (const en of this.enemies) {
      if (en.dead) continue;
      const dx = en.x - w.x;
      const dy = Math.abs(en.y - w.y);
      if (dx * w.facing > -40 && Math.abs(dx) < rangeX && dy < (aerial ? 175 : 150)) {
        const kbX = w.facing * (step === 5 ? 720 : step === 4 ? 155 : 220);
        const kbY = aerial ? -360 : step === 4 ? -630 : step === 5 ? -320 : -120;
        this.damageEnemy(en, dmg, kbX, kbY, step >= 4 ? 0.56 : 0.3, false, step >= 4);
        landed = true;
      }
    }

    if (landed) {
      playPunchHit(step);
      this.hitStop = Math.max(this.hitStop, step === 5 ? 0.078 : step === 4 ? 0.05 : 0.025);
      this.camKickX += w.facing * (step === 5 ? 16 : step === 4 ? 8 : 5);
      this.camShake = Math.max(this.camShake, step === 5 ? 12 : step === 4 ? 7 : 3.8);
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
    en.squashX = 0.78;
    en.squashY = 1.24;
    en.stunTimer = Math.max(en.stunTimer, en.kind === "boss" ? stun * 0.48 : stun);
    const kbMul = en.kind === "boss" ? 0.32 : en.kind === "brute" ? 0.62 : 1.0;
    en.vx = kbX * kbMul;
    en.vy = Math.min(en.vy, kbY * kbMul);
    if (en.kind !== "boss") {
      en.attackState = "chase";
    }

    this.combo++;
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;
    this.comboTimer = 3.2;
    const tier = comboTier(this.combo);
    if (tier > this.prevTier && tier >= 4) {
      playComboTierUp();
    }
    this.prevTier = tier;

    this.score += amount * (1 + Math.min(6, Math.floor(this.combo / 7)));
    if (!fromDragon && !this.dragon.active) {
      this.wolf.soul = Math.min(100, this.wolf.soul + (amount >= 30 ? 12 : 6.5));
    }

    const hx = en.x + (Math.random() - 0.5) * 32;
    const hy = en.y - 98 * en.scale + (Math.random() - 0.5) * 26;
    this.texts.push({
      x: hx,
      y: hy,
      vy: -105,
      text: fromDragon ? `★ ${amount}` : isCrit ? `${amount}!` : `${amount}`,
      color: fromDragon ? "#e0f2fe" : isCrit ? "#7dd3fc" : "#f8fafc",
      size: fromDragon ? 26 : isCrit ? 27 : 19,
      age: 0,
      life: 0.76,
      crit: isCrit || fromDragon,
    });
    for (let i = 0; i < (fromDragon || isCrit ? 12 : 7); i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 160 + Math.random() * 380;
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
      this.score += en.kind === "boss" ? 1500 : en.kind === "brute" ? 360 : 160;
      if (!fromDragon && !this.dragon.active) {
        this.wolf.soul = Math.min(100, this.wolf.soul + (en.kind === "boss" ? 45 : 14));
      }
      playEnemyKo();
      if (en.kind === "boss") {
        this.slowMoTimer = 0.55;
        this.slowMoFactor = 0.24;
        this.camZoomTarget = 1.1;
        this.speedLinesAlpha = 0.96;
        this.skyFlash = 0.85;
        this.showCallout("TRẢM MA VƯƠNG!", "+1,500 ĐIỂM · ĐỘT PHÁ ĐỢT BOSS", "crimson", 1.8);
      }
      this.shockwaves.push({
        x: en.x,
        y: en.y - 84 * en.scale,
        maxR: en.kind === "boss" ? 310 : 145,
        age: 0,
        life: 0.48,
        tint: 1,
      });
    }
  }

  private spawnWave(waveNum: number) {
    this.wave = waveNum;
    const isBossWave = waveNum % 3 === 0;
    const count = isBossWave ? 3 : Math.min(7, 3 + waveNum);

    this.waveBanner = {
      title: isBossWave ? `ĐỢT ${waveNum} · HẮC ÁM MA VƯƠNG` : `ĐỢT ${waveNum}`,
      sub: isBossWave
        ? "BOSS ĐẠI CHIẾN — CẢNH GIÁC PHÁP TRẬN ĐỎ & ĐÒN ĐẬP ĐẤT"
        : waveNum === 1
          ? "NGUYỆT QUANG THÁNH ĐIỆN · KHỞI CHIẾN"
          : "LÀN SÓNG ÁM ẢNH ĐANG TRÀN TỚI",
      isBoss: isBossWave,
      timer: 2.35,
    };

    for (let i = 0; i < count; i++) {
      const fromRight = i % 2 === 0;
      const sx = fromRight ? this.vw + 70 + i * 95 : -70 - i * 95;
      const isBrute = !isBossWave && i === count - 1 && waveNum >= 2;
      const maxHp = isBrute ? 160 + waveNum * 28 : 78 + waveNum * 18;
      this.enemies.push({
        id: this.nextEnemyId++,
        kind: isBrute ? "brute" : "raider",
        name: isBrute ? "Ám Giáp Quỷ" : "Ám Ảnh Chiến Binh",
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
        dead: false,
        deathTimer: 0,
      });
    }

    if (isBossWave) {
      const bossHp = 420 + waveNum * 85;
      playBossRoar();
      this.camShake = Math.max(this.camShake, 10);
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
        scale: 1.46,
        hitFlash: 0,
        stunTimer: 0,
        attackState: "chase",
        attackPattern: "slash",
        stateTimer: 0,
        stateDur: 0.56,
        attackCooldown: 1.15,
        hitByAttackId: 0,
        stridePhase: 0,
        squashX: 1,
        squashY: 1,
        dead: false,
        deathTimer: 0,
      });
    }

    if (waveNum > 1) {
      this.wolf.hp = Math.min(this.wolf.maxHp, this.wolf.hp + 28);
      this.texts.push({
        x: this.wolf.x,
        y: this.wolf.y - 165,
        vy: -55,
        text: `ĐỢT ${waveNum} · +28 HP`,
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

  private spawnAfterimage(tint: "silver" | "cyan" | "gold" = "silver") {
    const w = this.wolf;
    const pose = w.howlLockTimer > 0 ? "howl" : w.attackTimer > 0 ? "punch" : "idle";
    this.afterimages.push({
      x: w.x,
      y: w.y,
      facing: w.facing,
      pose,
      scaleX: w.sqX,
      scaleY: w.sqY,
      rot: w.dashTimer > 0 ? w.facing * 0.16 : 0,
      age: 0,
      life: tint === "cyan" ? 0.3 : 0.23,
      tint,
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
        color: "rgba(186, 224, 255, 0.48)",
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
        size: 4 + Math.random() * 6,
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
      const len = 80 + Math.random() * 95;
      branches.push(buildFractalBolt(origin.x, origin.y, origin.x + Math.cos(ang) * len, origin.y + Math.sin(ang) * len, 3));
    }
    this.bolts.push({ pts: main, branches, age: 0, life: 0.38, width: 3.6 });
    this.skyFlash = Math.max(this.skyFlash, 0.72);
    this.camShake = Math.max(this.camShake, 8.5);
    this.shockwaves.push({ x: tx, y: ty, maxR: 185, age: 0, life: 0.52, tint: 0 });
    this.spawnRubbleBurst(tx, this.groundY, 5);
  }

  private update(realDt: number) {
    // Decrement input buffers in real-time so inputs during hit-stop / slow-mo are NEVER dropped!
    this.buf.punch = Math.max(0, this.buf.punch - realDt);
    this.buf.jump = Math.max(0, this.buf.jump - realDt);
    this.buf.dash = Math.max(0, this.buf.dash - realDt);
    this.buf.rush = Math.max(0, this.buf.rush - realDt);
    this.buf.parry = Math.max(0, this.buf.parry - realDt);
    this.buf.summon = Math.max(0, this.buf.summon - realDt);

    // Smooth camera & screen-FX decay in real time
    this.camShake *= Math.pow(0.00018, realDt);
    if (this.camShake < 0.15) this.camShake = 0;
    this.camKickX *= Math.pow(0.0006, realDt);
    this.camKickY *= Math.pow(0.0006, realDt);
    this.camZoom += (this.camZoomTarget - this.camZoom) * Math.min(1, realDt * 9);
    this.camZoomTarget += (1.0 - this.camZoomTarget) * Math.min(1, realDt * 4.5);

    this.skyFlash = Math.max(0, this.skyFlash - realDt * 2.6);
    this.speedLinesAlpha = Math.max(0, this.speedLinesAlpha - realDt * 2.4);
    this.moonPulse = Math.max(0, this.moonPulse - realDt * 0.62);

    const wantStorm = this.dragon.active ? 0.92 : this.enemies.some((e) => e.kind === "boss" && !e.dead) ? 0.45 : 0.16;
    this.stormIntensity += (wantStorm - this.stormIntensity) * Math.min(1, realDt * 2.5);

    if (this.callout) {
      this.callout.timer -= realDt;
      if (this.callout.timer <= 0) this.callout = null;
    }
    if (this.waveBanner) {
      this.waveBanner.timer -= realDt;
      if (this.waveBanner.timer <= 0) this.waveBanner = null;
    }

    // Slow-Motion Witch-Time decay
    if (this.slowMoTimer > 0) {
      this.slowMoTimer -= realDt;
      if (this.slowMoTimer <= 0) this.slowMoFactor = 1.0;
    } else {
      this.slowMoFactor += (1.0 - this.slowMoFactor) * Math.min(1, realDt * 12);
    }

    // Visceral fighting-game Hit-Stop freeze frames
    if (this.hitStop > 0) {
      this.hitStop -= realDt;
      return;
    }

    const dt = realDt * this.slowMoFactor;
    this.time += dt;
    this.sealAlpha = Math.max(0, this.sealAlpha - dt * (this.dragon.phase === "howl" ? 0.14 : 1.05));

    // Ambient Petals & Shooting Stars always flow gently
    this.updateAtmosphere(dt);

    if (this.gameOver) return;

    this.consumeBuffers();
    this.updateWolf(dt);
    this.updateDragon(dt);
    this.updateEnemies(dt);
    this.updateBossRunes(dt);
    this.updateVfx(dt);

    // Smooth camera focus & subtle lead following Wolf & Combat Center
    const desiredLead = (this.vw * 0.5 - this.wolf.x) * 0.065;
    this.camLeadX += (desiredLead - this.camLeadX) * Math.min(1, realDt * 5.5);
    const focusXTarget = this.wolf.x * 0.45 + this.vw * 0.5 * 0.55;
    const focusYTarget = this.groundY - 125;
    this.camFocusX += (focusXTarget - this.camFocusX) * Math.min(1, realDt * 6);
    this.camFocusY += (focusYTarget - this.camFocusY) * Math.min(1, realDt * 6);

    // Wave progression
    const living = this.enemies.some((e) => !e.dead);
    if (!living && this.enemies.length === 0) {
      this.waveDelay += dt;
      if (this.waveDelay >= 1.15) {
        this.waveDelay = 0;
        this.spawnWave(this.wave + 1);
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
    const windMul = this.dragon.active ? 2.6 : 1.0;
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
      this.shootingStarTimer = 3.2 + Math.random() * 5.2;
      this.shootingStars.push({
        x: this.vw * (0.25 + Math.random() * 0.7),
        y: this.vh * (0.04 + Math.random() * 0.25),
        vx: -480 - Math.random() * 260,
        vy: 150 + Math.random() * 110,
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
    w.comboWindow = Math.max(0, w.comboWindow - dt);
    w.howlLockTimer = Math.max(0, w.howlLockTimer - dt);
    w.coyoteTimer = Math.max(0, w.coyoteTimer - dt);

    // Damped Harmonic Spring Squash & Stretch
    const k = 285;
    const damp = 21;
    w.sqXv += ((1 - w.sqX) * k - w.sqXv * damp) * dt;
    w.sqYv += ((1 - w.sqY) * k - w.sqYv * damp) * dt;
    w.sqX += w.sqXv * dt;
    w.sqY += w.sqYv * dt;

    // Passive Dragon Soul trickle while fighting
    if (!this.dragon.active && this.enemies.some((e) => !e.dead)) {
      w.soul = Math.min(100, w.soul + dt * 2.4);
    }

    // Flurry Barrage Rapid Ticks on Hit 3!
    if (w.flurryTicksLeft > 0 && w.attackTimer > 0) {
      w.flurryTickTimer -= dt;
      if (w.flurryTickTimer <= 0) {
        w.flurryTicksLeft--;
        w.flurryTickTimer = 0.068;
        this.spawnPhantomFistBurst(2);
        const fx = w.x + w.facing * (88 + Math.random() * 34);
        const fy = w.y - (74 + Math.random() * 48);
        this.punchArcs.push({
          x: fx,
          y: fy,
          angle: (w.facing === 1 ? 0 : Math.PI) + (Math.random() - 0.5) * 0.48,
          radius: 56,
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
        if (Math.random() < dt * 36) this.spawnAfterimage("cyan");
        for (const en of this.enemies) {
          if (en.dead || en.hitByAttackId === w.attackId) continue;
          if (Math.abs(en.x - w.x) < 126 && Math.abs(en.y - w.y) < 125) {
            en.hitByAttackId = w.attackId;
            this.damageEnemy(en, 36, w.facing * 560, -260, 0.52, false, true);
            playPunchHit(5);
            this.hitStop = Math.max(this.hitStop, 0.048);
            this.camShake = Math.max(this.camShake, 8);
          }
        }
      }
      if (w.isAirSlam && Math.random() < dt * 38) {
        this.spawnAfterimage("cyan");
      }
      if (w.attackTimer <= 0) {
        w.isRushAttack = false;
      }
    }

    if (w.dashTimer > 0) {
      w.dashTimer -= dt;
      if (Math.random() < dt * 38) this.spawnAfterimage(w.dashPerfectTriggered ? "cyan" : "silver");
      this.checkPerfectDodge();
    } else if (w.howlLockTimer <= 0 && !w.isAirSlam) {
      const moveL = this.keys.has("a") || this.keys.has("arrowleft");
      const moveR = this.keys.has("d") || this.keys.has("arrowright");
      const dir = (moveR ? 1 : 0) - (moveL ? 1 : 0);

      if (w.attackTimer <= 0.06 && w.parryTimer <= 0) {
        if (dir !== 0) {
          const prevFacing = w.facing;
          w.facing = dir > 0 ? 1 : -1;
          // Crisp skid dust on instant turn-around at high speed!
          if (prevFacing !== w.facing && w.grounded && Math.abs(w.vx) > 260) {
            this.spawnDustBurst(w.x, this.groundY, 6);
          }
          w.vx += (dir * 485 - w.vx) * Math.min(1, dt * 18);
          if (w.grounded) {
            w.runCycle += dt * 15;
            w.footstepDustTimer -= dt;
            if (w.footstepDustTimer <= 0) {
              w.footstepDustTimer = 0.22;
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
      w.vy += (w.isAirSlam ? 2600 : 1820) * dt;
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

  /** 64-Segment WebGL2 Imperial Silver Dragon AI & Choreographed Phases */
  private updateDragon(dt: number) {
    const d = this.dragon;
    if (!d.active) return;

    d.elapsed += dt;
    d.phaseElapsed += dt;
    d.guardianLunge = Math.max(0, d.guardianLunge - dt * 3.5);
    const dLen = Math.max(490, Math.min(640, this.vw * 0.39));
    const segLen = dLen / (DRAGON_SEGMENTS - 1);

    let tx = this.wolf.x;
    let ty = this.wolf.y - 220;
    let desiredSpd = 640;
    let forcedAim: number | undefined;
    d.breathPower = 0;

    if (d.phase === "howl") {
      // Sweeping S-Curve Descent from Full Moon behind the howling Wolf with speed-afterimages!
      tx = this.wolf.x - this.wolf.facing * 135 + Math.sin(d.phaseElapsed * 6.5) * 90;
      ty = Math.max(125, this.wolf.y - 265);
      desiredSpd = 820;
      d.ghostTimer -= dt;
      if (d.ghostTimer <= 0) {
        d.ghostTimer = 0.07;
        this.captureDragonGhost();
      }
      if (d.phaseElapsed >= 0.94) {
        d.phase = "breath";
        d.phaseElapsed = 0;
        playDragonBreath();
        this.camShake = 12;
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
      const anchorX = Math.max(150, Math.min(this.vw - 150, this.wolf.x - breathDir * 135));
      const anchorY = Math.max(145, this.groundY - 200);
      tx = anchorX;
      ty = anchorY + Math.sin(d.phaseElapsed * 9) * 14;
      const sweepPitch = 0.14 + Math.sin(d.phaseElapsed * 4.2) * 0.055;
      forcedAim = breathDir === 1 ? sweepPitch : Math.PI - sweepPitch;
      desiredSpd = 680;
      d.breathPower = Math.sin(Math.min(1, d.phaseElapsed / 1.65) * Math.PI);
      d.charge = 1.0;

      // Burn enemies & emit beam-impact shockwaves + silver embers!
      d.breathHitTimer -= dt;
      if (d.breathHitTimer <= 0 && d.breathPower > 0.25) {
        d.breathHitTimer = 0.18;
        this.camShake = Math.max(this.camShake, 5.5);
        for (const en of this.enemies) {
          if (en.dead) continue;
          const dx = (en.x - d.x) * breathDir;
          if (dx > -40 && dx < this.vw * 0.85) {
            this.damageEnemy(en, 25, breathDir * 340, -155, 0.36, true, true);
            this.shockwaves.push({ x: en.x, y: en.y - 86 * en.scale, maxR: 92, age: 0, life: 0.26, tint: 0 });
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
      d.charge = 0.95;
      if (!d.thunderFired && d.phaseElapsed >= 0.22) {
        d.thunderFired = true;
        playThunderStrike();
        let struck = 0;
        for (const en of this.enemies) {
          if (en.dead) continue;
          this.spawnSkyThunder(en.x, en.y - 40);
          this.damageEnemy(en, 46, (en.x >= this.wolf.x ? 1 : -1) * 310, -370, 0.58, true, true);
          struck++;
        }
        if (struck === 0) {
          this.spawnSkyThunder(this.wolf.x + this.wolf.facing * 260, this.groundY - 16);
        }
      }
      if (d.phaseElapsed >= 0.96) {
        d.phase = "sweep";
        d.phaseElapsed = 0;
        d.sweepHitId = this.nextAttackId++;
        playWhoosh(0.62);
      }
    } else if (d.phase === "sweep") {
      tx = this.wolf.facing === 1 ? this.vw - 105 : 105;
      ty = this.groundY - 126 + Math.sin(d.phaseElapsed * 12) * 38;
      desiredSpd = 1040;
      d.charge = 1.0;
      d.ghostTimer -= dt;
      if (d.ghostTimer <= 0) {
        d.ghostTimer = 0.06;
        this.captureDragonGhost();
      }
      for (const en of this.enemies) {
        if (en.dead || en.hitByAttackId === d.sweepHitId) continue;
        if (Math.hypot(en.x - d.x, en.y - 82 - d.y) < 165) {
          en.hitByAttackId = d.sweepHitId;
          this.damageEnemy(en, 52, this.wolf.facing * 560, -450, 0.65, true, true);
          playPunchHit(5);
          this.shockwaves.push({ x: en.x, y: en.y - 80, maxR: 150, age: 0, life: 0.36, tint: 0 });
        }
      }
      if (d.phaseElapsed >= 1.0) {
        d.phase = "guardian";
        d.phaseElapsed = 0;
      }
    } else if (d.phase === "guardian") {
      // Majestic Figure-8 Guardian Orbit — lunges head forward when firing lances!
      const orb = this.time * 2.15;
      const lungeFwd = d.guardianLunge * this.wolf.facing * 95;
      tx = Math.max(120, Math.min(this.vw - 120, this.wolf.x - this.wolf.facing * 115 + Math.cos(orb) * 215 + lungeFwd));
      ty = Math.max(110, this.groundY - 245 + Math.sin(orb * 2) * 76 + d.guardianLunge * 35);
      desiredSpd = 610;
      d.charge = 0.48 + d.guardianLunge * 0.45;
      if (d.phaseElapsed >= 8.0) {
        d.phase = "ascend";
        d.phaseElapsed = 0;
      }
    } else if (d.phase === "ascend") {
      tx = this.vw * 0.5;
      ty = -280;
      desiredSpd = 880;
      if (d.phaseElapsed >= 1.1) {
        d.active = false;
        d.phase = "idle";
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
      const maxTurn = 7.4 * dt;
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
        const sway = Math.sin(this.time * 8.2 - i * 0.25) * (0.34 + bodyFrac * bodyFrac * 1.5) * dt * 16;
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

    if (Math.random() < dt * 34) {
      const idx = 8 + Math.floor(Math.random() * (DRAGON_SEGMENTS - 12));
      const sn = d.spine[idx];
      this.particles.push({
        x: sn.x + (Math.random() - 0.5) * 34,
        y: sn.y + (Math.random() - 0.5) * 34,
        vx: -Math.cos(sn.angle) * 45,
        vy: -20 + Math.random() * 34,
        size: 2.2 + Math.random() * 3.4,
        age: 0,
        life: 0.58 + Math.random() * 0.36,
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
        g.life = 0.32;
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
        const reach = en.kind === "boss" ? 148 : en.kind === "brute" ? 124 : 112;

        if (en.attackState === "chase") {
          const moveSpd = en.kind === "boss" ? 175 : en.kind === "brute" ? 145 : 225;
          if (en.kind === "boss" && en.attackCooldown <= 0 && absDx > 240 && Math.random() < dt * 1.4) {
            // Boss Shadow Rune Eruption attack from afar!
            en.attackPattern = "runes";
            en.attackState = "windup";
            en.stateDur = 0.62;
            en.stateTimer = 0.62;
            playBossRoar();
          } else if (absDx > reach) {
            en.vx += (en.facing * moveSpd - en.vx) * Math.min(1, dt * 8.5);
            en.stridePhase += dt * (en.kind === "boss" ? 7 : 10);
          } else {
            en.vx *= 0.8;
            if (en.attackCooldown <= 0) {
              en.attackPattern =
                en.kind === "boss"
                  ? Math.random() < 0.45
                    ? "slam"
                    : "slash"
                  : en.kind === "brute"
                    ? "slam"
                    : "slash";
              en.attackState = "windup";
              en.stateDur = en.attackPattern === "slam" ? 0.64 : en.kind === "boss" ? 0.52 : 0.45;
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
              // Spawn 3 telegraphed crimson shadow rune pillars around Wolf!
              const offsets = [-170, 0, 170];
              for (const off of offsets) {
                const rx = Math.max(90, Math.min(this.vw - 90, w.x + off + (Math.random() - 0.5) * 40));
                this.bossRunes.push({ x: rx, radius: 74, age: 0, telegraphDur: 0.82, eruptDur: 0.34, damagedPlayer: false });
              }
            } else if (en.attackPattern === "slam") {
              en.vx = en.facing * 240;
              this.camShake = Math.max(this.camShake, 9);
              this.shockwaves.push({ x: en.x + en.facing * 44, y: this.groundY - 10, maxR: 215 * en.scale, age: 0, life: 0.45, tint: 1 });
              this.spawnRubbleBurst(en.x + en.facing * 44, this.groundY, 10);
              this.tryDamageWolf(en, en.kind === "boss" ? 20 : 14, 185 * en.scale);
            } else {
              en.vx = en.facing * (en.kind === "boss" ? 440 : 340);
              this.punchArcs.push({
                x: en.x + en.facing * (76 * en.scale),
                y: en.y - 90 * en.scale,
                angle: en.facing === 1 ? 0 : Math.PI,
                radius: 62 * en.scale,
                age: 0,
                life: 0.21,
                heavy: en.kind === "boss",
                crimson: true,
              });
              this.tryDamageWolf(en, en.kind === "boss" ? 17 : 9, reach + 38);
            }
          }
        } else if (en.attackState === "strike") {
          en.stateTimer -= dt;
          if (en.stateTimer <= 0) {
            en.attackState = "recover";
            en.stateTimer = en.kind === "boss" ? 0.55 : 0.44;
            en.attackCooldown = en.kind === "boss" ? 1.1 : 1.0;
          }
        } else {
          en.vx *= 0.84;
          en.stateTimer -= dt;
          if (en.stateTimer <= 0) en.attackState = "chase";
        }
      }

      // Gravity, Ground-Bounce & Wall-Bounce Physics!
      en.vy += 1720 * dt;
      en.x += en.vx * dt;
      en.y += en.vy * dt;

      if (en.y >= this.groundY) {
        if (en.vy > 480 && en.stunTimer > 0) {
          // Crisp anime ground-bounce when slammed hard!
          en.y = this.groundY;
          en.vy = -en.vy * 0.32;
          this.spawnDustBurst(en.x, this.groundY, 6);
        } else {
          en.y = this.groundY;
          en.vy = 0;
          if (en.stunTimer > 0) en.vx *= Math.pow(0.01, dt);
        }
      }

      // Wall-Bounce inside arena bounds when launched hard!
      if (en.stunTimer > 0 && Math.abs(en.vx) > 360) {
        if (en.x < 68) {
          en.x = 68;
          en.vx = Math.abs(en.vx) * 0.62;
          en.vy = Math.min(en.vy, -240);
          this.shockwaves.push({ x: 64, y: en.y - 90, maxR: 110, age: 0, life: 0.32, tint: 0 });
          this.camShake = Math.max(this.camShake, 6);
        } else if (en.x > this.vw - 68) {
          en.x = this.vw - 68;
          en.vx = -Math.abs(en.vx) * 0.62;
          en.vy = Math.min(en.vy, -240);
          this.shockwaves.push({ x: this.vw - 64, y: en.y - 90, maxR: 110, age: 0, life: 0.32, tint: 0 });
          this.camShake = Math.max(this.camShake, 6);
        }
      } else {
        en.x = Math.max(-140, Math.min(this.vw + 140, en.x));
      }
    }
  }

  private tryDamageWolf(en: Enemy, dmg: number, hitRange: number) {
    const w = this.wolf;
    if (Math.abs(w.x - en.x) >= hitRange || Math.abs(w.y - en.y) >= 120) return;

    // 1. Check Lunar Parry (`E`)!
    if (w.parryTimer > 0) {
      this.triggerPerfectParry(en);
      return;
    }

    // 2. Check Invulnerability / Dash Perfect Dodge!
    if (w.invulnTimer > 0) {
      if (w.dashTimer > 0 && !w.dashPerfectTriggered) {
        this.triggerPerfectDodgeReward(en);
      }
      return;
    }

    w.hp = Math.max(0, w.hp - dmg);
    w.invulnTimer = 0.68;
    w.hitFlash = 1.0;
    w.vx = en.facing * 380;
    w.vy = -225;
    w.grounded = false;
    this.impulseSquash(0.8, 1.24);
    this.combo = 0;
    this.prevTier = 0;
    this.camShake = Math.max(this.camShake, 9);
    this.camKickX = en.facing * 12;
    playPlayerHurt();
    this.texts.push({
      x: w.x,
      y: w.y - 144,
      vy: -85,
      text: `-${dmg}`,
      color: "#fb7185",
      size: 21,
      age: 0,
      life: 0.72,
    });
    if (w.hp <= 0) {
      this.gameOver = true;
      this.emitHud();
    }
  }

  private updateBossRunes(dt: number) {
    const w = this.wolf;
    for (let i = this.bossRunes.length - 1; i >= 0; i--) {
      const r = this.bossRunes[i];
      r.age += dt;
      if (r.age >= r.telegraphDur && !r.damagedPlayer) {
        if (Math.abs(w.x - r.x) < r.radius + 18 && w.y > this.groundY - 170) {
          r.damagedPlayer = true;
          if (w.parryTimer > 0) {
            this.triggerPerfectParry(null);
          } else if (w.invulnTimer <= 0) {
            w.hp = Math.max(0, w.hp - 15);
            w.invulnTimer = 0.65;
            w.hitFlash = 1.0;
            w.vy = -340;
            w.grounded = false;
            this.combo = 0;
            this.camShake = Math.max(this.camShake, 10);
            playPlayerHurt();
            this.texts.push({ x: w.x, y: w.y - 150, vy: -85, text: "-15", color: "#fb7185", size: 22, age: 0, life: 0.75 });
            if (w.hp <= 0) {
              this.gameOver = true;
              this.emitHud();
            }
          }
        }
      }
      if (r.age >= r.telegraphDur + r.eruptDur) {
        this.bossRunes.splice(i, 1);
      }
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
      // Gentle homing curve toward nearest enemy!
      const tgt = this.findNearestEnemy(700);
      if (tgt) {
        const want = Math.atan2(tgt.y - 88 * tgt.scale - l.y, tgt.x - l.x);
        const cur = Math.atan2(l.vy, l.vx);
        const spd = Math.hypot(l.vx, l.vy);
        const next = wrapAngle(cur + wrapAngle(want - cur) * Math.min(1, dt * 4.2));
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
        if (Math.hypot(en.x - l.x, en.y - 86 * en.scale - l.y) < 74 * en.scale) {
          this.damageEnemy(en, l.damage, (l.vx >= 0 ? 1 : -1) * 210, -150, 0.26, true);
          this.shockwaves.push({ x: l.x, y: l.y, maxR: 78, age: 0, life: 0.24, tint: 0 });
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
    // PASS 1: CANVAS 2D — 6-LAYER MOONLIT TEMPLE ARENA, REFLECTIONS, HERO & VFX
    // ------------------------------------------------------------------------
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.drawArenaBackground(ctx, vw, vh, camOffX);

    ctx.save();
    ctx.translate(camPivotX + camOffX, camPivotY + camOffY);
    ctx.scale(zoom, zoom);
    ctx.translate(-camPivotX, -camPivotY);

    // Subtle Wet-Stone Courtyard Reflections of Characters (AAA visual craft!)
    this.drawGroundReflections(ctx);

    // Boss Shadow Rune Hazards on Stone Floor
    this.drawBossRunes(ctx);

    // Dynamic Ground Shadows
    this.drawShadow(ctx, this.wolf.x, this.groundY, 62, 13, 1 - Math.min(0.65, (this.groundY - this.wolf.y) / 360));
    for (const en of this.enemies) {
      this.drawShadow(ctx, en.x, this.groundY, 56 * en.scale, 12 * en.scale, en.dead ? en.deathTimer * 1.4 : 1);
    }

    // Rising Silver Moonlight Pillar when howling / summoning
    if (this.wolf.howlLockTimer > 0 || this.sealAlpha > 0.14) {
      const pAlpha = Math.min(1, Math.max(this.wolf.howlLockTimer * 1.15, this.sealAlpha * 0.78));
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const pillar = ctx.createLinearGradient(this.sealX - 110, 0, this.sealX + 110, 0);
      pillar.addColorStop(0, "rgba(125, 211, 252, 0)");
      pillar.addColorStop(0.32, `rgba(125, 211, 252, ${(0.2 * pAlpha).toFixed(3)})`);
      pillar.addColorStop(0.5, `rgba(240, 249, 255, ${(0.48 * pAlpha).toFixed(3)})`);
      pillar.addColorStop(0.68, `rgba(125, 211, 252, ${(0.2 * pAlpha).toFixed(3)})`);
      pillar.addColorStop(1, "rgba(125, 211, 252, 0)");
      ctx.fillStyle = pillar;
      ctx.fillRect(this.sealX - 110, -40, 220, this.groundY + 46);
      ctx.restore();
    }

    // Wolf Afterimages
    for (const af of this.afterimages) {
      const a = (1 - af.age / af.life) * (af.tint === "cyan" ? 0.56 : 0.42);
      this.drawWolfSprite(ctx, af.x, af.y, af.facing, af.pose, af.scaleX, af.scaleY, af.rot, a, true, af.tint);
    }

    // Enemies
    for (const en of this.enemies) {
      this.drawEnemy(ctx, en);
    }

    // Handsome Grey Wolf Hero with rich spring & kinetic choreography!
    const w = this.wolf;
    const pose: "idle" | "punch" | "howl" =
      w.howlLockTimer > 0 ? "howl" : w.attackTimer > 0 ? "punch" : "idle";
    const idleBob = w.grounded && Math.abs(w.vx) < 25 && pose === "idle" ? Math.sin(this.time * 4.4) * 3.2 : 0;
    const runBob = w.grounded && Math.abs(w.vx) >= 25 && pose === "idle" ? Math.abs(Math.sin(w.runCycle)) * -9.5 : 0;
    const tilt =
      w.isAirSlam
        ? w.facing * 0.42
        : w.dashTimer > 0
          ? w.facing * 0.19
          : pose === "punch"
            ? w.facing * (w.comboStep === 4 ? -0.17 : w.comboStep === 5 ? 0.15 : 0.1)
            : Math.abs(w.vx) > 40
              ? (w.vx / 485) * 0.1
              : 0;
    this.drawWolfSprite(ctx, w.x, w.y + idleBob + runBob, w.facing, pose, w.sqX, w.sqY, tilt, 1.0, false, "silver");

    // Lunar Parry Hexagonal Silver Shield (`E`)
    if (w.parryTimer > 0 || w.parrySuccessFlash > 0) {
      this.drawParryBarrier(ctx, w.x + w.facing * 32, w.y - 98, w.parrySuccessFlash > 0 ? 1.0 : w.parryTimer / 0.26);
    }

    // Phantom Ora-Ora Rapid Fists (Hit 3)
    for (const pf of this.phantomFists) {
      const a = 1 - pf.age / pf.life;
      ctx.save();
      ctx.translate(pf.x, pf.y);
      ctx.rotate(pf.angle);
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = a * 0.86;
      const g = ctx.createLinearGradient(-56, 0, 26, 0);
      g.addColorStop(0, "rgba(125, 211, 252, 0)");
      g.addColorStop(0.65, "rgba(186, 230, 253, 0.85)");
      g.addColorStop(1, "#ffffff");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(-8, 0, 42, 13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(18, 0, 11 * (0.7 + a * 0.4), 0, Math.PI * 2);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.restore();
    }

    // Melee Crescent Punch Arcs
    for (const arc of this.punchArcs) {
      const t = arc.age / arc.life;
      const a = 1 - t;
      ctx.save();
      ctx.translate(arc.x, arc.y);
      ctx.rotate(arc.angle);
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = a * 0.95;
      const r = arc.radius * (0.8 + t * 0.38);
      ctx.beginPath();
      ctx.arc(-r * 0.34, 0, r, -1.12, 1.12);
      ctx.arc(-r * 0.57, 0, r * (arc.heavy ? 0.6 : 0.74), 1.0, -1.0, true);
      ctx.closePath();
      const grad = ctx.createRadialGradient(-r * 0.1, 0, r * 0.2, 0, 0, r);
      if (arc.crimson) {
        grad.addColorStop(0, "#fda4af");
        grad.addColorStop(0.65, "#f43f5e");
        grad.addColorStop(1, "#ffffff");
      } else {
        grad.addColorStop(0, "rgba(56, 189, 248, 0.3)");
        grad.addColorStop(0.6, arc.heavy ? "#7dd3fc" : "#bae6fd");
        grad.addColorStop(1, "#ffffff");
      }
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = arc.heavy ? 2.6 : 1.5;
      ctx.stroke();
      ctx.restore();
    }

    // Silver Dragon Homing Spirit Lances with Ribbon Trails
    for (const l of this.lances) {
      if (l.trail.length >= 2) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.beginPath();
        ctx.moveTo(l.trail[0].x, l.trail[0].y);
        for (let k = 1; k < l.trail.length; k++) ctx.lineTo(l.trail[k].x, l.trail[k].y);
        ctx.strokeStyle = "rgba(186, 230, 253, 0.55)";
        ctx.lineWidth = 6;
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
      g.addColorStop(0.55, "rgba(186, 230, 253, 0.94)");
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

    // Particles (Sparks, Slashes, Dust & Stone Rubble)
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
        ctx.moveTo(p.size * 2.8, 0);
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
        ctx.strokeStyle = `rgba(125, 211, 252, ${(0.34 * fl).toFixed(3)})`;
        ctx.lineWidth = b.width * 6.0 * mul;
        ctx.stroke();
        ctx.strokeStyle = `rgba(186, 230, 253, ${(0.9 * fl).toFixed(3)})`;
        ctx.lineWidth = b.width * 2.4 * mul;
        ctx.stroke();
        ctx.strokeStyle = `rgba(255, 255, 255, ${(0.98 * fl).toFixed(3)})`;
        ctx.lineWidth = b.width * 1.0 * mul;
        ctx.stroke();
      };
      for (const br of b.branches) drawChain(br, 0.54);
      drawChain(b.pts, 1.0);
    }

    // Floating Damage Numbers (Chakra Petch AAA Action Display Font!)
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
      ctx.strokeStyle = "rgba(4, 9, 20, 0.88)";
      ctx.strokeText(ft.text, 0, 0);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, 0, 0);
      ctx.restore();
    }

    ctx.restore();

    // Foreground Drifting Lunar Silver Petals (depth-of-field parallax)
    this.drawAmbientPetals(ctx);

    // Anime Radial Impact Speed-Lines (on Hit 5 Finisher, Parry, Witch-Time & Dragon Summon!)
    if (this.speedLinesAlpha > 0.02) {
      this.drawAnimeSpeedLines(ctx, vw, vh, this.speedLinesAlpha);
    }

    // Atmospheric Lightning / Witch-Time Tint & Cinematic Vignette
    if (this.slowMoTimer > 0) {
      ctx.fillStyle = "rgba(56, 189, 248, 0.08)";
      ctx.fillRect(0, 0, vw, vh);
    }
    if (this.skyFlash > 0.02) {
      ctx.fillStyle = `rgba(224, 242, 254, ${(this.skyFlash * 0.24).toFixed(3)})`;
      ctx.fillRect(0, 0, vw, vh);
    }
    const vig = ctx.createRadialGradient(vw * 0.5, vh * 0.5, Math.min(vw, vh) * 0.36, vw * 0.5, vh * 0.5, Math.max(vw, vh) * 0.78);
    vig.addColorStop(0, "rgba(0, 0, 0, 0)");
    vig.addColorStop(1, "rgba(2, 6, 16, 0.46)");
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, vw, vh);

    // ------------------------------------------------------------------------
    // PASS 2: WEBGL2 — VOLUMETRIC LUNAR TEMPEST, SEAL, 64-SEG SILVER DRAGON & BEAM
    // ------------------------------------------------------------------------
    if (this.gl) {
      this.gl.clear(this.glCanvas.width, this.glCanvas.height);
      this.gl.setCamera({ x: camOffX, y: camOffY, zoom, cx: camPivotX, cy: camPivotY });

      // Volumetric Drifting Lunar Storm Veil
      this.gl.drawTempestMist(vw, vh, this.stormIntensity, this.skyFlash, this.time);

      if (this.sealAlpha > 0.02) {
        this.gl.drawSeal(vw, vh, this.sealX, this.sealY, 230, 72, this.sealAlpha * 0.96, this.time);
      }

      for (const sw of this.shockwaves) {
        this.gl.drawShockwave(vw, vh, sw.x, sw.y, sw.maxR, sw.age / sw.life, 0.96, this.time, sw.tint);
      }

      if (this.dragon.active) {
        const d = this.dragon;
        const dLen = Math.max(490, Math.min(640, vw * 0.39));

        if (d.breathPower > 0.02) {
          const jx = d.x + Math.cos(d.angle) * 16;
          const jy = d.y + Math.sin(d.angle) * 16;
          const bLen = vw * 0.85;
          this.gl.drawBeam(
            vw,
            vh,
            jx,
            jy,
            jx + Math.cos(d.angle) * bLen,
            jy + Math.sin(d.angle) * bLen,
            78,
            d.breathPower,
            this.time
          );
        }

        for (const g of d.ghosts) {
          if (!g.active) continue;
          this.gl.drawSilverDragon(
            vw,
            vh,
            g.spine,
            g.angle,
            g.bellySign,
            dLen,
            this.time,
            (1 - g.age / g.life) * 0.38,
            0,
            true
          );
        }

        this.gl.drawSilverDragon(
          vw,
          vh,
          d.spine,
          d.angle,
          d.bellySign,
          dLen,
          this.time,
          0.99,
          d.charge,
          false
        );
      }
    }
  }

  private drawArenaBackground(ctx: CanvasRenderingContext2D, vw: number, vh: number, camOffX: number) {
    // Layer 0: Deep Lunar Night Sky + Flowing Aurora Veil
    const sky = ctx.createLinearGradient(0, 0, 0, this.groundY);
    sky.addColorStop(0, "#040812");
    sky.addColorStop(0.45, "#091429");
    sky.addColorStop(1, "#142648");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, vw, vh);

    // Subtle Lunar Aurora Borealis Curtain
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const aurShift = Math.sin(this.time * 0.35) * 90;
    const aur = ctx.createLinearGradient(vw * 0.15 + aurShift, 0, vw * 0.85 + aurShift, vh * 0.45);
    aur.addColorStop(0, "rgba(56, 189, 248, 0)");
    aur.addColorStop(0.4, "rgba(56, 189, 248, 0.08)");
    aur.addColorStop(0.65, "rgba(186, 230, 253, 0.07)");
    aur.addColorStop(1, "rgba(129, 140, 248, 0)");
    ctx.fillStyle = aur;
    ctx.beginPath();
    ctx.moveTo(0, vh * 0.08);
    ctx.bezierCurveTo(vw * 0.3, vh * 0.24 + Math.sin(this.time * 0.6) * 28, vw * 0.7, vh * 0.04, vw, vh * 0.22);
    ctx.lineTo(vw, vh * 0.46);
    ctx.bezierCurveTo(vw * 0.65, vh * 0.28, vw * 0.35, vh * 0.42, 0, vh * 0.3);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Twinkling Multi-Depth Starfield
    for (const s of this.stars) {
      const tw = 0.38 + Math.sin(this.time * (s.bright ? 3.2 : 1.9) + s.phase) * 0.52;
      ctx.fillStyle = s.bright
        ? `rgba(224, 242, 254, ${Math.min(1, tw + 0.15).toFixed(2)})`
        : `rgba(196, 218, 255, ${tw.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(s.x * vw + camOffX * 0.06, s.y * vh, s.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Periodic Shooting Stars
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

    // Layer 1: Colossal Detailed Silver Full Moon + Corona + God Rays
    const moonX = vw * 0.5 + camOffX * 0.12;
    const moonY = vh * 0.26;
    const moonR = Math.min(vw, vh) * (0.148 + this.moonPulse * 0.028);

    const halo = ctx.createRadialGradient(moonX, moonY, moonR * 0.5, moonX, moonY, moonR * 3.8);
    halo.addColorStop(0, `rgba(224, 242, 254, ${(0.36 + this.moonPulse * 0.36).toFixed(3)})`);
    halo.addColorStop(0.38, `rgba(125, 211, 252, ${(0.14 + this.moonPulse * 0.18).toFixed(3)})`);
    halo.addColorStop(1, "rgba(15, 23, 42, 0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(moonX, moonY, moonR * 3.8, 0, Math.PI * 2);
    ctx.fill();

    // Subtle Eclipse Corona Ring around Moon
    ctx.save();
    ctx.strokeStyle = `rgba(224, 242, 254, ${(0.16 + this.moonPulse * 0.45).toFixed(3)})`;
    ctx.lineWidth = 1.6 + this.moonPulse * 2.5;
    ctx.beginPath();
    ctx.arc(moonX, moonY, moonR * (1.22 + Math.sin(this.time * 1.4) * 0.02), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    const moonGrad = ctx.createRadialGradient(moonX - moonR * 0.24, moonY - moonR * 0.24, moonR * 0.1, moonX, moonY, moonR);
    moonGrad.addColorStop(0, "#ffffff");
    moonGrad.addColorStop(0.65, "#e0f2fe");
    moonGrad.addColorStop(1, "#94a3b8");
    ctx.fillStyle = moonGrad;
    ctx.beginPath();
    ctx.arc(moonX, moonY, moonR, 0, Math.PI * 2);
    ctx.fill();

    // Subtle Lunar Maria Craters clipped to Full Moon disc
    ctx.save();
    ctx.beginPath();
    ctx.arc(moonX, moonY, moonR, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = "rgba(100, 116, 139, 0.18)";
    ctx.beginPath();
    ctx.arc(moonX - moonR * 0.28, moonY - moonR * 0.12, moonR * 0.34, 0, Math.PI * 2);
    ctx.arc(moonX + moonR * 0.26, moonY + moonR * 0.18, moonR * 0.26, 0, Math.PI * 2);
    ctx.arc(moonX + moonR * 0.12, moonY - moonR * 0.34, moonR * 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Layer 2: Far Misty Alpine Mountains (Parallax 0.22)
    const p2 = camOffX * 0.22;
    ctx.fillStyle = "#0b162c";
    ctx.beginPath();
    ctx.moveTo(-80, this.groundY);
    ctx.lineTo(-80, this.groundY - 130);
    ctx.lineTo(vw * 0.14 + p2, this.groundY - 260);
    ctx.lineTo(vw * 0.3 + p2, this.groundY - 155);
    ctx.lineTo(vw * 0.49 + p2, this.groundY - 235);
    ctx.lineTo(vw * 0.71 + p2, this.groundY - 285);
    ctx.lineTo(vw * 0.88 + p2, this.groundY - 175);
    ctx.lineTo(vw + 80, this.groundY - 225);
    ctx.lineTo(vw + 80, this.groundY);
    ctx.closePath();
    ctx.fill();

    // Layer 3: Midground Ruined Moon-Shrine Torii Gate & Stone Pillars (Parallax 0.42)
    const p3 = camOffX * 0.42;
    const toriiX = vw * 0.5 + p3;
    const toriiH = Math.min(235, vh * 0.31);
    const toriiW = toriiH * 1.08;
    ctx.fillStyle = "#070f1f";
    // Left & Right Torii Pillars
    ctx.fillRect(toriiX - toriiW * 0.34, this.groundY - toriiH, 16, toriiH);
    ctx.fillRect(toriiX + toriiW * 0.34 - 16, this.groundY - toriiH, 16, toriiH);
    // Curved Top Kasagi Roof Beam
    ctx.beginPath();
    ctx.moveTo(toriiX - toriiW * 0.58, this.groundY - toriiH + 4);
    ctx.quadraticCurveTo(toriiX, this.groundY - toriiH + 20, toriiX + toriiW * 0.58, this.groundY - toriiH + 4);
    ctx.lineTo(toriiX + toriiW * 0.52, this.groundY - toriiH + 22);
    ctx.quadraticCurveTo(toriiX, this.groundY - toriiH + 34, toriiX - toriiW * 0.52, this.groundY - toriiH + 22);
    ctx.closePath();
    ctx.fill();
    // Secondary Crossbeam (Nuki)
    ctx.fillRect(toriiX - toriiW * 0.44, this.groundY - toriiH + 48, toriiW * 0.88, 11);
    ctx.fillRect(toriiX - 7, this.groundY - toriiH + 24, 14, 28);

    // Flanking Ancient Stone Lanterns with Flickering Spectral Silver-Cyan Flames!
    const lanterns = [vw * 0.16 + p3, vw * 0.84 + p3];
    for (let i = 0; i < lanterns.length; i++) {
      const lx = lanterns[i];
      const ly = this.groundY;
      ctx.fillStyle = "#070e1d";
      ctx.fillRect(lx - 8, ly - 98, 16, 98);
      ctx.fillRect(lx - 18, ly - 108, 36, 10);
      ctx.beginPath();
      ctx.moveTo(lx - 26, ly - 122);
      ctx.lineTo(lx, ly - 140);
      ctx.lineTo(lx + 26, ly - 122);
      ctx.closePath();
      ctx.fill();
      // Spectral lantern glow
      const flick = 0.72 + Math.sin(this.time * 7.5 + i * 2.1) * 0.22;
      const lg = ctx.createRadialGradient(lx, ly - 115, 2, lx, ly - 115, 52);
      lg.addColorStop(0, `rgba(224, 242, 254, ${(0.88 * flick).toFixed(2)})`);
      lg.addColorStop(0.35, `rgba(56, 189, 248, ${(0.34 * flick).toFixed(2)})`);
      lg.addColorStop(1, "rgba(56, 189, 248, 0)");
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.arc(lx, ly - 115, 52, 0, Math.PI * 2);
      ctx.fill();
    }

    // Soft Valley Horizon Mist
    const mist = ctx.createLinearGradient(0, this.groundY - 145, 0, this.groundY + 14);
    mist.addColorStop(0, "rgba(148, 197, 255, 0)");
    mist.addColorStop(1, "rgba(186, 224, 255, 0.2)");
    ctx.fillStyle = mist;
    ctx.fillRect(0, this.groundY - 145, vw, 159);

    // Layer 4: Polished Moonlit Stone Sanctuary Floor + Perspective Slab Lines
    const floor = ctx.createLinearGradient(0, this.groundY, 0, vh);
    floor.addColorStop(0, "#1d2d4a");
    floor.addColorStop(0.14, "#111b30");
    floor.addColorStop(1, "#050912");
    ctx.fillStyle = floor;
    ctx.fillRect(0, this.groundY, vw, vh - this.groundY);

    // Subtle Moon Reflection Pool on Stone Floor
    const mRef = ctx.createRadialGradient(moonX, this.groundY + 46, 12, moonX, this.groundY + 55, moonR * 2.5);
    mRef.addColorStop(0, `rgba(186, 230, 253, ${(0.18 + this.moonPulse * 0.14).toFixed(3)})`);
    mRef.addColorStop(1, "rgba(56, 189, 248, 0)");
    ctx.fillStyle = mRef;
    ctx.fillRect(0, this.groundY, vw, vh - this.groundY);

    // Perspective Stone Courtyard Paving Joints
    ctx.save();
    ctx.strokeStyle = "rgba(186, 224, 255, 0.085)";
    ctx.lineWidth = 1;
    const vpX = vw * 0.5 + camOffX * 0.55;
    for (let i = -8; i <= 8; i++) {
      ctx.beginPath();
      ctx.moveTo(vpX + i * 95, this.groundY);
      ctx.lineTo(vpX + i * 240, vh);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(0, this.groundY + 34);
    ctx.lineTo(vw, this.groundY + 34);
    ctx.moveTo(0, this.groundY + 84);
    ctx.lineTo(vw, this.groundY + 84);
    ctx.stroke();
    ctx.restore();

    // Razor-sharp Moonlit Rim Horizon Edge
    ctx.fillStyle = "rgba(224, 242, 254, 0.52)";
    ctx.fillRect(0, this.groundY, vw, 2);
  }

  private drawGroundReflections(ctx: CanvasRenderingContext2D) {
    // Inverted faint reflection of Wolf & Enemies on the polished moonlit courtyard!
    const w = this.wolf;
    const pose = w.howlLockTimer > 0 ? "howl" : w.attackTimer > 0 ? "punch" : "idle";
    const img = pose === "howl" ? this.imgWolfHowl : pose === "punch" ? this.imgWolfPunch : this.imgWolfIdle;
    if (img.complete && img.naturalWidth > 0) {
      const targetH = pose === "howl" ? 210 : pose === "punch" ? 186 : 198;
      const drawW = (img.naturalWidth / img.naturalHeight) * targetH;
      const pivotX = pose === "punch" ? 0.37 : 0.48;
      const airFade = Math.max(0, 1 - (this.groundY - w.y) / 220);
      if (airFade > 0.05) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(-200, this.groundY + 2, this.vw + 400, this.vh - this.groundY);
        ctx.clip();
        ctx.translate(w.x, this.groundY + (this.groundY - w.y) * 0.35 + 4);
        ctx.scale(w.facing * w.sqX, -0.34 * w.sqY);
        ctx.globalAlpha = 0.14 * airFade;
        ctx.drawImage(img, -drawW * pivotX, -targetH + 8, drawW, targetH);
        ctx.restore();
      }
    }
  }

  private drawBossRunes(ctx: CanvasRenderingContext2D) {
    for (const r of this.bossRunes) {
      if (r.age < r.telegraphDur) {
        const p = r.age / r.telegraphDur;
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.strokeStyle = `rgba(244, 63, 94, ${(0.45 + p * 0.5).toFixed(2)})`;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.ellipse(r.x, this.groundY + 4, r.radius, r.radius * 0.24, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = `rgba(244, 63, 94, ${(0.12 + p * 0.28).toFixed(2)})`;
        ctx.beginPath();
        ctx.ellipse(r.x, this.groundY + 4, r.radius * p, r.radius * 0.24 * p, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else {
        const ep = (r.age - r.telegraphDur) / r.eruptDur;
        const a = 1 - ep;
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const g = ctx.createLinearGradient(r.x - r.radius, 0, r.x + r.radius, 0);
        g.addColorStop(0, "rgba(244, 63, 94, 0)");
        g.addColorStop(0.35, `rgba(244, 63, 94, ${(0.55 * a).toFixed(2)})`);
        g.addColorStop(0.5, `rgba(255, 228, 230, ${(0.9 * a).toFixed(2)})`);
        g.addColorStop(0.65, `rgba(244, 63, 94, ${(0.55 * a).toFixed(2)})`);
        g.addColorStop(1, "rgba(244, 63, 94, 0)");
        ctx.fillStyle = g;
        ctx.fillRect(r.x - r.radius, this.groundY - 460, r.radius * 2, 468);
        ctx.restore();
      }
    }
  }

  private drawParryBarrier(ctx: CanvasRenderingContext2D, x: number, y: number, alpha: number) {
    ctx.save();
    ctx.translate(x, y);
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = Math.min(1, alpha);
    const r = 68;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + this.time * 2.4;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = "rgba(56, 189, 248, 0.22)";
    ctx.fill();
    ctx.strokeStyle = "#e0f2fe";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
  }

  private drawAmbientPetals(ctx: CanvasRenderingContext2D) {
    ctx.save();
    for (const p of this.petals) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.phase);
      ctx.fillStyle = p.depth > 0.9 ? "rgba(224, 242, 254, 0.65)" : "rgba(186, 230, 253, 0.35)";
      ctx.beginPath();
      ctx.ellipse(0, 0, p.size, p.size * 0.45, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  private drawAnimeSpeedLines(ctx: CanvasRenderingContext2D, vw: number, vh: number, alpha: number) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.strokeStyle = `rgba(224, 242, 254, ${(alpha * 0.35).toFixed(3)})`;
    const cx = vw * 0.5;
    const cy = vh * 0.5;
    const maxR = Math.hypot(cx, cy) * 1.1;
    const innerR = Math.min(vw, vh) * 0.34;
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

  private drawShadow(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    rx: number,
    ry: number,
    alpha: number
  ) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, alpha * 0.56);
    ctx.fillStyle = "#020617";
    ctx.beginPath();
    ctx.ellipse(x, y + 4, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawWolfSprite(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    facing: 1 | -1,
    pose: "idle" | "punch" | "howl",
    scaleX: number,
    scaleY: number,
    rot: number,
    alpha: number,
    ghost: boolean,
    tint: "silver" | "cyan" | "gold"
  ) {
    const img =
      pose === "howl" ? this.imgWolfHowl : pose === "punch" ? this.imgWolfPunch : this.imgWolfIdle;
    if (!img.complete || img.naturalWidth === 0) return;

    const targetH = pose === "howl" ? 210 : pose === "punch" ? 186 : 198;
    const drawW = (img.naturalWidth / img.naturalHeight) * targetH;
    const drawH = targetH;
    const pivotX = pose === "punch" ? 0.37 : 0.48;

    if (!ghost && (this.dragon.active || this.wolf.howlLockTimer > 0 || this.wolf.soul >= 100)) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const boost = this.wolf.howlLockTimer > 0 ? 0.46 : this.dragon.active ? 0.3 : 0.16;
      const ag = ctx.createRadialGradient(x, y - 98, 12, x, y - 98, 124);
      ag.addColorStop(0, `rgba(224, 242, 254, ${boost.toFixed(3)})`);
      ag.addColorStop(0.55, `rgba(56, 189, 248, ${(boost * 0.45).toFixed(3)})`);
      ag.addColorStop(1, "rgba(56, 189, 248, 0)");
      ctx.fillStyle = ag;
      ctx.beginPath();
      ctx.arc(x, y - 98, 124, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(facing * scaleX, scaleY);
    ctx.globalAlpha = ghost ? alpha * 0.7 : alpha;
    if (ghost) {
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = alpha * (tint === "cyan" ? 0.78 : 0.52);
    } else if (this.wolf.hitFlash > 0.12) {
      ctx.filter = "brightness(1.88) saturate(1.25)";
    }
    ctx.drawImage(img, -drawW * pivotX, -drawH + 8, drawW, drawH);
    ctx.restore();
  }

  private drawEnemy(ctx: CanvasRenderingContext2D, en: Enemy) {
    if (!this.imgEnemy.complete || this.imgEnemy.naturalWidth === 0) return;
    const targetH = 192 * en.scale;
    const drawW = (this.imgEnemy.naturalWidth / this.imgEnemy.naturalHeight) * targetH;
    const drawH = targetH;
    const walkBob = !en.dead && Math.abs(en.vx) > 25 && en.y >= this.groundY - 2 ? Math.abs(Math.sin(en.stridePhase)) * -6 : 0;

    // Readable Crimson Wind-up Telegraph Aura + Sekiro-style Glint Star (`✦`)!
    if (!en.dead && en.attackState === "windup") {
      const windFrac = 1 - Math.max(0, en.stateTimer / Math.max(0.01, en.stateDur));
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const tg = ctx.createRadialGradient(en.x, en.y - 96 * en.scale, 10, en.x, en.y - 96 * en.scale, 112 * en.scale);
      tg.addColorStop(0, `rgba(251, 113, 133, ${(0.35 + windFrac * 0.35).toFixed(2)})`);
      tg.addColorStop(0.55, "rgba(244, 63, 94, 0.2)");
      tg.addColorStop(1, "rgba(244, 63, 94, 0)");
      ctx.fillStyle = tg;
      ctx.beginPath();
      ctx.arc(en.x, en.y - 96 * en.scale, 112 * en.scale, 0, Math.PI * 2);
      ctx.fill();

      // Sharp 4-point crimson parry/dodge timing flash star!
      const gx = en.x + en.facing * 26 * en.scale;
      const gy = en.y - 146 * en.scale;
      const sr = (14 + windFrac * 24) * en.scale;
      ctx.fillStyle = windFrac > 0.65 ? "#ffffff" : "#fda4af";
      ctx.beginPath();
      ctx.moveTo(gx, gy - sr);
      ctx.lineTo(gx + sr * 0.2, gy - sr * 0.2);
      ctx.lineTo(gx + sr, gy);
      ctx.lineTo(gx + sr * 0.2, gy + sr * 0.2);
      ctx.lineTo(gx, gy + sr);
      ctx.lineTo(gx - sr * 0.2, gy + sr * 0.2);
      ctx.lineTo(gx - sr, gy);
      ctx.lineTo(gx - sr * 0.2, gy - sr * 0.2);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    ctx.translate(en.x, en.y + walkBob);
    ctx.scale((en.facing === -1 ? 1 : -1) * en.squashX, en.squashY);
    if (en.dead) {
      ctx.globalAlpha = Math.max(0, en.deathTimer / 0.62);
      ctx.rotate(0.48 * (1 - en.deathTimer / 0.62));
    }
    if (en.hitFlash > 0.1) {
      ctx.filter = "brightness(2.05) contrast(1.08)";
    }
    ctx.drawImage(this.imgEnemy, -drawW * 0.5, -drawH + 10, drawW, drawH);
    ctx.restore();

    if (!en.dead && en.kind !== "boss" && en.hp < en.maxHp) {
      const bw = 66 * en.scale;
      const bx = en.x - bw * 0.5;
      const by = en.y - drawH - 10;
      ctx.fillStyle = "rgba(4, 9, 20, 0.85)";
      ctx.fillRect(bx - 1, by - 1, bw + 2, 7);
      ctx.fillStyle = "#f43f5e";
      ctx.fillRect(bx, by, bw * (en.hp / en.maxHp), 5);
    }
  }

  private emitHud() {
    const boss = this.enemies.find((e) => e.kind === "boss" && !e.dead) ?? null;
    const totalDragonDur = 12.6;
    this.onHud({
      hp: Math.round(this.wolf.hp),
      maxHp: this.wolf.maxHp,
      soul: Math.round(this.wolf.soul),
      wave: this.wave,
      score: Math.round(this.score),
      kills: this.kills,
      combo: this.combo,
      maxCombo: this.maxCombo,
      comboMoveName: this.comboMoveName,
      dragonActive: this.dragon.active,
      dragonTimeLeft: this.dragon.active ? Math.max(0, totalDragonDur - this.dragon.elapsed) : 0,
      rushCooldownFrac: Math.min(1, this.wolf.rushCooldown / 1.25),
      dashCooldownFrac: Math.min(1, this.wolf.dashCooldown / 0.45),
      parryCooldownFrac: Math.min(1, this.wolf.parryCooldown / 0.65),
      boss: boss ? { name: boss.name, hp: Math.round(boss.hp), maxHp: boss.maxHp } : null,
      gameOver: this.gameOver,
      paused: this.paused,
      ultBannerVisible: this.dragon.active && this.dragon.elapsed < 1.65,
      callout: this.callout
        ? { text: this.callout.text, sub: this.callout.sub, tone: this.callout.tone }
        : null,
      waveBanner: this.waveBanner
        ? { title: this.waveBanner.title, sub: this.waveBanner.sub, isBoss: this.waveBanner.isBoss }
        : null,
    });
  }
}
