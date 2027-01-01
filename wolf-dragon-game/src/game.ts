// ============================================================================
// SILVERFANG: LUNA DRAGON — CORE 120FPS AAA ACTION BRAWLER ENGINE
// Handsome Silver-Grey Wolf Martial Artist (5-Hit Escalating Combo + Lunar Rush
// + Shadow-Step Dash) & Summonable WebGL2 Spine-Skinned Imperial Silver Dragon!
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
  playDash,
  playDragonBreath,
  playEnemyKo,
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
  boss: { name: string; hp: number; maxHp: number } | null;
  gameOver: boolean;
  ultBannerVisible: boolean;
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
  kind: "spark" | "dust" | "slash" | "ember";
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
}

interface Shockwave {
  x: number;
  y: number;
  maxR: number;
  age: number;
  life: number;
  crimson: boolean;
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
  age: number;
  life: number;
  damage: number;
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
  stateTimer: number;
  attackCooldown: number;
  hitByAttackId: number;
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

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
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
  private stars: Array<{ x: number; y: number; r: number; phase: number }> = [];

  private keys = new Set<string>();
  private rafId = 0;
  private lastTime = 0;
  private time = 0;
  private hitStop = 0;
  private camShake = 0;
  private moonPulse = 0;
  private skyFlash = 0;
  private nextAttackId = 1;
  private nextEnemyId = 1;

  // Player Wolf Hero State
  private wolf = {
    x: 340,
    y: 560,
    vx: 0,
    vy: 0,
    facing: 1 as 1 | -1,
    hp: 100,
    maxHp: 100,
    soul: 100, // Starts 100% READY so player can immediately summon Silver Dragon!
    grounded: true,
    jumpsLeft: 2,
    dashTimer: 0,
    dashCooldown: 0,
    invulnTimer: 0,
    hitFlash: 0,
    attackTimer: 0,
    attackDur: 0,
    attackId: 0,
    comboStep: 0, // 1..5
    comboWindow: 0,
    queuedPunch: false,
    flurryTicksLeft: 0,
    flurryTickTimer: 0,
    rushCooldown: 0,
    isRushAttack: false,
    howlLockTimer: 0,
    runCycle: 0,
    squashX: 1,
    squashY: 1,
  };

  private dragon: SilverDragonState;
  private enemies: Enemy[] = [];
  private afterimages: WolfAfterimage[] = [];
  private punchArcs: PunchArcVfx[] = [];
  private particles: Particle[] = [];
  private texts: FloatingText[] = [];
  private shockwaves: Shockwave[] = [];
  private bolts: LightningBolt[] = [];
  private lances: SilverLance[] = [];

  private wave = 1;
  private waveDelay = 0;
  private score = 0;
  private kills = 0;
  private combo = 0;
  private maxCombo = 0;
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

    for (let i = 0; i < 65; i++) {
      this.stars.push({
        x: Math.random(),
        y: Math.random() * 0.58,
        r: 0.8 + Math.random() * 1.8,
        phase: Math.random() * Math.PI * 2,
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
    const ghosts = Array.from({ length: 3 }, () => ({
      active: false,
      age: 0,
      life: 0.28,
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
    this.groundY = Math.round(this.vh * 0.8);
    if (this.wolf.grounded) this.wolf.y = this.groundY;
  };

  public reset = () => {
    this.gameOver = false;
    this.wave = 1;
    this.waveDelay = 0;
    this.score = 0;
    this.kills = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.comboTimer = 0;
    this.hitStop = 0;
    this.camShake = 0;
    this.moonPulse = 0;
    this.skyFlash = 0;
    this.sealAlpha = 0;

    this.wolf.x = Math.max(180, this.vw * 0.28);
    this.wolf.y = this.groundY;
    this.wolf.vx = 0;
    this.wolf.vy = 0;
    this.wolf.facing = 1;
    this.wolf.hp = 100;
    this.wolf.maxHp = 100;
    this.wolf.soul = 100; // Ready on frame 1!
    this.wolf.grounded = true;
    this.wolf.jumpsLeft = 2;
    this.wolf.dashTimer = 0;
    this.wolf.dashCooldown = 0;
    this.wolf.invulnTimer = 0;
    this.wolf.hitFlash = 0;
    this.wolf.attackTimer = 0;
    this.wolf.comboStep = 0;
    this.wolf.comboWindow = 0;
    this.wolf.queuedPunch = false;
    this.wolf.flurryTicksLeft = 0;
    this.wolf.rushCooldown = 0;
    this.wolf.isRushAttack = false;
    this.wolf.howlLockTimer = 0;

    this.dragon = this.createDragonState();
    this.enemies = [];
    this.afterimages = [];
    this.punchArcs = [];
    this.particles = [];
    this.texts = [];
    this.shockwaves = [];
    this.bolts = [];
    this.lances = [];

    this.spawnWave(1);
    this.emitHud();
  };

  public start() {
    this.lastTime = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(0.04, Math.max(0.001, (now - this.lastTime) / 1000));
      this.lastTime = now;
      this.update(dt);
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

      if (this.gameOver) {
        if (k === "enter" || k === " ") this.reset();
        return;
      }
      if (!fresh) return;

      if (k === "w" || k === "arrowup" || k === " ") this.tryJump();
      else if (k === "j" || k === "z") this.triggerPunchCombo();
      else if (k === "l" || k === "x") this.triggerLunarRush();
      else if (k === "shift" || k === "k" || k === "c") this.triggerDash();
      else if (k === "r" || k === "q") this.triggerDragonSummon();
      else if (k === "f") this.toggleFullscreen();
    });

    window.addEventListener("keyup", (e) => {
      this.keys.delete(e.key.toLowerCase());
    });

    this.canvas.addEventListener("pointerdown", (e) => {
      if (this.gameOver) return;
      if (e.button === 0) {
        // Face toward click side if clearly opposite
        if (Math.abs(e.clientX - this.wolf.x) > 48 && this.wolf.attackTimer <= 0.08) {
          this.wolf.facing = e.clientX >= this.wolf.x ? 1 : -1;
        }
        this.triggerPunchCombo();
      } else if (e.button === 2) {
        if (Math.abs(e.clientX - this.wolf.x) > 48) {
          this.wolf.facing = e.clientX >= this.wolf.x ? 1 : -1;
        }
        this.triggerLunarRush();
      }
    });
    this.canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  }

  public toggleFullscreen() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }

  private tryJump() {
    if (this.wolf.howlLockTimer > 0 || this.wolf.jumpsLeft <= 0) return;
    this.wolf.vy = this.wolf.jumpsLeft === 2 ? -670 : -590;
    this.wolf.grounded = false;
    this.wolf.jumpsLeft--;
    this.wolf.squashX = 0.84;
    this.wolf.squashY = 1.22;
    playWhoosh(1.25);
    this.spawnDustBurst(this.wolf.x, this.wolf.y, 7);
  }

  private triggerDash() {
    if (this.wolf.howlLockTimer > 0 || this.wolf.dashCooldown > 0) return;
    this.wolf.dashTimer = 0.2;
    this.wolf.dashCooldown = 0.48;
    this.wolf.invulnTimer = Math.max(this.wolf.invulnTimer, 0.28);
    this.wolf.attackTimer = 0;
    this.wolf.vx = this.wolf.facing * 980;
    this.wolf.vy = Math.min(0, this.wolf.vy * 0.2);
    this.wolf.squashX = 1.24;
    this.wolf.squashY = 0.86;
    playDash();
    this.spawnAfterimage();
    this.spawnDustBurst(this.wolf.x, this.wolf.y, 8);
  }

  /** 5-Hit Escalating Melee Combo ("Đấm nhau liên hoàn"!) */
  public triggerPunchCombo() {
    if (this.gameOver || this.wolf.howlLockTimer > 0) return;
    if (this.wolf.attackTimer > 0.09) {
      this.wolf.queuedPunch = true;
      return;
    }
    this.executeComboStep();
  }

  private executeComboStep() {
    const w = this.wolf;
    w.queuedPunch = false;
    w.isRushAttack = false;
    w.comboStep = w.comboWindow > 0 ? (w.comboStep % 5) + 1 : 1;
    w.attackId = this.nextAttackId++;
    this.comboMoveName = COMBO_NAMES[w.comboStep - 1];

    const durMap = [0.22, 0.24, 0.36, 0.3, 0.42];
    w.attackDur = durMap[w.comboStep - 1];
    w.attackTimer = w.attackDur;
    w.comboWindow = w.attackDur + 0.48;

    // Auto-face nearest close enemy if within brawl range so combos feel magnetic!
    const near = this.findNearestEnemy(260);
    if (near && Math.abs(near.x - w.x) > 16) {
      w.facing = near.x >= w.x ? 1 : -1;
    }

    // Crisp forward martial-arts step lunge!
    const lungeSpd = w.comboStep === 5 ? 520 : w.comboStep === 4 ? 260 : 320;
    w.vx = w.facing * lungeSpd;
    if (w.comboStep === 4 && w.grounded) {
      w.vy = -420;
      w.grounded = false;
    }
    w.squashX = w.comboStep === 4 ? 0.88 : 1.18;
    w.squashY = w.comboStep === 4 ? 1.18 : 0.88;

    playWhoosh(0.85 + w.comboStep * 0.14);
    this.spawnAfterimage();

    // Hit 3 = Bạo Vũ Liên Hoàn (4 blistering rapid flurry fists!)
    if (w.comboStep === 3) {
      w.flurryTicksLeft = 3;
      w.flurryTickTimer = 0.075;
    } else {
      w.flurryTicksLeft = 0;
    }

    // Visual punch crescent right in front of the wolf's extended fist — tailored per combo step!
    const fistX = w.x + w.facing * (w.comboStep === 5 ? 116 : 98);
    const fistY = w.y - (w.comboStep === 4 ? 132 : w.comboStep === 2 ? 104 : 96);
    const arcAng =
      w.comboStep === 4
        ? w.facing === 1
          ? -1.08
          : -2.06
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
      radius: w.comboStep === 5 ? 104 : w.comboStep === 4 ? 84 : w.comboStep === 2 ? 70 : 62,
      age: 0,
      life: w.comboStep >= 4 ? 0.26 : 0.17,
      heavy: w.comboStep >= 4,
    });

    // Step 3 (Bạo Vũ Liên Hoàn) immediately launches twin rapid phantom punch arcs!
    if (w.comboStep === 3) {
      this.punchArcs.push({
        x: fistX + w.facing * 24,
        y: fistY - 22,
        angle: arcAng + 0.18,
        radius: 52,
        age: 0,
        life: 0.14,
        heavy: false,
      });
    }

    // Step 4 (Uppercut) spawns rising lunar crescent embers
    if (w.comboStep === 4) {
      for (let i = 0; i < 8; i++) {
        this.particles.push({
          x: fistX + (Math.random() - 0.5) * 40,
          y: fistY + 25,
          vx: w.facing * (40 + Math.random() * 140),
          vy: -280 - Math.random() * 340,
          size: 3.5 + Math.random() * 3.5,
          age: 0,
          life: 0.34 + Math.random() * 0.2,
          color: i % 2 === 0 ? "#e0f2fe" : "#7dd3fc",
          kind: "slash",
        });
      }
    }

    // Step 5 (Moon-Breaker Finisher) unleashes shockwave + radial silver burst!
    if (w.comboStep === 5) {
      this.shockwaves.push({ x: fistX + w.facing * 26, y: fistY, maxR: 220, age: 0, life: 0.48, crimson: false });
      this.camShake = Math.max(this.camShake, 10.5);
      this.skyFlash = Math.max(this.skyFlash, 0.32);
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2 + Math.random() * 0.2;
        const spd = 220 + Math.random() * 380;
        this.particles.push({
          x: fistX + w.facing * 18,
          y: fistY,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          size: 4 + Math.random() * 4.5,
          age: 0,
          life: 0.38 + Math.random() * 0.24,
          color: i % 2 === 0 ? "#ffffff" : "#7dd3fc",
          kind: "slash",
        });
      }
    }

    // Resolve melee hitbox immediately on strike snap!
    this.resolveWolfMeleeHit(w.comboStep);

    // If Silver Dragon is currently in Guardian Orbit, it fires a synchronized Silver Lance!
    if (this.dragon.active && this.dragon.phase === "guardian") {
      this.fireDragonGuardianLance();
    }
  }

  /** Special Heavy Dash Punch (`L` or Right Click — Lang Trảo Xung Kích) */
  public triggerLunarRush() {
    const w = this.wolf;
    if (this.gameOver || w.howlLockTimer > 0 || w.rushCooldown > 0) return;
    w.rushCooldown = 1.35;
    w.isRushAttack = true;
    w.attackId = this.nextAttackId++;
    w.attackDur = 0.34;
    w.attackTimer = 0.34;
    w.invulnTimer = Math.max(w.invulnTimer, 0.3);
    w.vx = w.facing * 1080;
    w.vy = 0;
    w.squashX = 1.28;
    w.squashY = 0.84;
    this.comboMoveName = "LANG TRẢO XUNG KÍCH";
    playDash();
    playWhoosh(0.72);
    this.spawnAfterimage();
    this.shockwaves.push({ x: w.x, y: w.y - 88, maxR: 140, age: 0, life: 0.36, crimson: false });
  }

  /** ULTIMATE: TRIỆU HỒI NGÂN LONG (`R` / `Q` / HUD button!) */
  public triggerDragonSummon() {
    if (this.gameOver || this.dragon.active || this.wolf.soul < 100) return;
    this.wolf.soul = 0;
    this.wolf.howlLockTimer = 0.92;
    this.wolf.invulnTimer = 2.0;
    this.wolf.attackTimer = 0;
    this.wolf.vx = 0;
    this.comboMoveName = "NGÂN LONG GIÁNG THẾ";

    // Summon starts with Heroic Wolf Howl + Silver Magic Seal under the Wolf!
    this.sealX = this.wolf.x;
    this.sealY = this.wolf.y - 14;
    this.sealAlpha = 1.0;
    this.moonPulse = 1.0;
    this.skyFlash = 0.85;
    this.camShake = 12;

    playWolfHowlSummon();
    this.shockwaves.push({ x: this.wolf.x, y: this.wolf.y - 80, maxR: 280, age: 0, life: 0.72, crimson: false });

    // Initialize Silver Dragon high near the Full Moon descending down!
    const moonX = this.vw * 0.5;
    const moonY = -90;
    const dLen = Math.max(460, Math.min(620, this.vw * 0.38));
    const segLen = dLen / (DRAGON_SEGMENTS - 1);
    const initAng = Math.atan2(this.wolf.y - 220 - moonY, this.wolf.x - moonX);

    const d = this.dragon;
    d.active = true;
    d.phase = "howl";
    d.elapsed = 0;
    d.phaseElapsed = 0;
    d.x = moonX;
    d.y = moonY;
    d.angle = initAng;
    d.speed = 640;
    d.bellyTarget = Math.cos(initAng) >= 0 ? 1 : -1;
    d.bellySign = d.bellyTarget;
    d.charge = 1.0;
    d.breathPower = 0;
    d.breathHitTimer = 0;
    d.thunderFired = false;
    d.sweepHitId = this.nextAttackId++;
    for (let i = 0; i < DRAGON_SEGMENTS; i++) {
      d.spine[i].x = d.x - Math.cos(initAng) * segLen * i;
      d.spine[i].y = d.y - Math.sin(initAng) * segLen * i;
      d.spine[i].angle = initAng;
    }

    this.emitHud();
  }

  private fireDragonGuardianLance() {
    const target = this.findNearestEnemy(900);
    const d = this.dragon;
    const aim = target
      ? Math.atan2(target.y - 80 - d.y, target.x - d.x)
      : this.wolf.facing === 1
        ? 0.25
        : Math.PI - 0.25;
    const spd = 920;
    this.lances.push({
      x: d.x + Math.cos(d.angle) * 20,
      y: d.y + Math.sin(d.angle) * 20,
      vx: Math.cos(aim) * spd,
      vy: Math.sin(aim) * spd,
      age: 0,
      life: 1.2,
      damage: 22,
    });
  }

  private resolveWolfMeleeHit(step: number) {
    const w = this.wolf;
    const rangeX = step === 5 ? 215 : step === 4 ? 175 : 165;
    const dmgTable = [16, 20, 11, 26, 46];
    const dmg = dmgTable[Math.min(4, Math.max(0, step - 1))];
    let landed = false;

    for (const en of this.enemies) {
      if (en.dead) continue;
      const dx = en.x - w.x;
      const dy = Math.abs(en.y - w.y);
      if (dx * w.facing > -35 && Math.abs(dx) < rangeX && dy < 145) {
        const kbX = w.facing * (step === 5 ? 640 : step === 4 ? 140 : 210);
        const kbY = step === 4 ? -580 : step === 5 ? -290 : -110;
        this.damageEnemy(en, dmg, kbX, kbY, step >= 4 ? 0.5 : 0.28, false);
        landed = true;
      }
    }

    if (landed) {
      playPunchHit(step);
      this.hitStop = Math.max(this.hitStop, step === 5 ? 0.072 : step === 4 ? 0.048 : 0.026);
      this.camShake = Math.max(this.camShake, step === 5 ? 11 : step === 4 ? 6.5 : 3.5);
    }
  }

  private damageEnemy(
    en: Enemy,
    amount: number,
    kbX: number,
    kbY: number,
    stun: number,
    fromDragon: boolean
  ) {
    if (en.dead) return;
    en.hp = Math.max(0, en.hp - amount);
    en.hitFlash = 1.0;
    en.stunTimer = Math.max(en.stunTimer, en.kind === "boss" ? stun * 0.48 : stun);
    const kbMul = en.kind === "boss" ? 0.32 : en.kind === "brute" ? 0.62 : 1.0;
    en.vx = kbX * kbMul;
    en.vy = Math.min(en.vy, kbY * kbMul);
    if (en.kind !== "boss") {
      en.attackState = "chase";
    }

    this.combo++;
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;
    this.comboTimer = 3.0;
    this.score += amount * (1 + Math.min(5, Math.floor(this.combo / 8)));
    if (!fromDragon && !this.dragon.active) {
      this.wolf.soul = Math.min(100, this.wolf.soul + (amount >= 30 ? 11 : 6));
    }

    // Crisp impact sparks & floating damage text!
    const hx = en.x + (Math.random() - 0.5) * 28;
    const hy = en.y - 95 * en.scale + (Math.random() - 0.5) * 24;
    this.texts.push({
      x: hx,
      y: hy,
      vy: -95,
      text: fromDragon ? `★ ${amount}` : amount >= 35 ? `${amount}!` : `${amount}`,
      color: fromDragon ? "#e0f2fe" : amount >= 35 ? "#7dd3fc" : "#ffffff",
      size: fromDragon ? 24 : amount >= 35 ? 25 : 18,
      age: 0,
      life: 0.72,
    });
    for (let i = 0; i < (fromDragon ? 10 : 7); i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 140 + Math.random() * 340;
      this.particles.push({
        x: hx,
        y: hy,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 40,
        size: 3 + Math.random() * 4.5,
        age: 0,
        life: 0.32 + Math.random() * 0.25,
        color: fromDragon ? "#e0f2fe" : i % 2 === 0 ? "#bae6fd" : "#ffffff",
        kind: i % 3 === 0 ? "slash" : "spark",
      });
    }

    if (en.hp <= 0) {
      en.dead = true;
      en.deathTimer = 0.55;
      this.kills++;
      this.score += en.kind === "boss" ? 1200 : en.kind === "brute" ? 320 : 150;
      if (!fromDragon && !this.dragon.active) {
        this.wolf.soul = Math.min(100, this.wolf.soul + (en.kind === "boss" ? 40 : 12));
      }
      playEnemyKo();
      this.shockwaves.push({
        x: en.x,
        y: en.y - 80 * en.scale,
        maxR: en.kind === "boss" ? 240 : 130,
        age: 0,
        life: 0.45,
        crimson: true,
      });
    }
  }

  private spawnWave(waveNum: number) {
    this.wave = waveNum;
    const isBossWave = waveNum % 3 === 0;
    const count = isBossWave ? 3 : Math.min(7, 3 + waveNum);

    for (let i = 0; i < count; i++) {
      const fromRight = i % 2 === 0;
      const sx = fromRight ? this.vw + 70 + i * 95 : -70 - i * 95;
      const isBrute = !isBossWave && i === count - 1 && waveNum >= 2;
      const maxHp = isBrute ? 150 + waveNum * 25 : 75 + waveNum * 16;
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
        stateTimer: 0,
        attackCooldown: 0.8 + Math.random() * 0.9,
        hitByAttackId: 0,
        dead: false,
        deathTimer: 0,
      });
    }

    if (isBossWave) {
      const bossHp = 380 + waveNum * 75;
      this.enemies.push({
        id: this.nextEnemyId++,
        kind: "boss",
        name: waveNum === 3 ? "HẮC ÁM MA VƯƠNG" : `MA TƯỚNG ĐỢT ${waveNum}`,
        x: this.vw + 130,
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
        stateTimer: 0,
        attackCooldown: 1.2,
        hitByAttackId: 0,
        dead: false,
        deathTimer: 0,
      });
    }

    // Smooth heal reward between waves!
    if (waveNum > 1) {
      this.wolf.hp = Math.min(this.wolf.maxHp, this.wolf.hp + 25);
      this.texts.push({
        x: this.wolf.x,
        y: this.wolf.y - 160,
        vy: -55,
        text: `ĐỢT ${waveNum} · +25 HP`,
        color: "#7dd3fc",
        size: 20,
        age: 0,
        life: 1.35,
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

  private spawnAfterimage() {
    const w = this.wolf;
    const pose = w.howlLockTimer > 0 ? "howl" : w.attackTimer > 0 ? "punch" : "idle";
    this.afterimages.push({
      x: w.x,
      y: w.y,
      facing: w.facing,
      pose,
      scaleX: w.squashX,
      scaleY: w.squashY,
      rot: w.dashTimer > 0 ? w.facing * 0.14 : 0,
      age: 0,
      life: 0.24,
    });
  }

  private spawnDustBurst(x: number, y: number, cnt: number) {
    for (let i = 0; i < cnt; i++) {
      this.particles.push({
        x: x + (Math.random() - 0.5) * 40,
        y: y - 4,
        vx: (Math.random() - 0.5) * 180,
        vy: -25 - Math.random() * 80,
        size: 6 + Math.random() * 10,
        age: 0,
        life: 0.35 + Math.random() * 0.25,
        color: "rgba(186, 214, 255, 0.5)",
        kind: "dust",
      });
    }
  }

  private spawnSkyThunder(tx: number, ty: number) {
    const topX = tx + (Math.random() - 0.5) * 110;
    const main = buildFractalBolt(topX, -12, tx, ty, 5);
    const branches: Array<Array<{ x: number; y: number }>> = [];
    for (let k = 0; k < 3; k++) {
      const origin = main[Math.floor(main.length * (0.2 + k * 0.25))];
      const ang = Math.PI * 0.5 + (k % 2 === 0 ? 1 : -1) * (0.35 + Math.random() * 0.4);
      const len = 75 + Math.random() * 85;
      branches.push(buildFractalBolt(origin.x, origin.y, origin.x + Math.cos(ang) * len, origin.y + Math.sin(ang) * len, 3));
    }
    this.bolts.push({ pts: main, branches, age: 0, life: 0.34, width: 3.4 });
    this.skyFlash = Math.max(this.skyFlash, 0.65);
    this.camShake = Math.max(this.camShake, 7);
    this.shockwaves.push({ x: tx, y: ty, maxR: 165, age: 0, life: 0.5, crimson: false });
  }

  private update(dt: number) {
    this.time += dt;
    this.camShake *= Math.pow(0.0002, dt);
    if (this.camShake < 0.2) this.camShake = 0;
    this.skyFlash = Math.max(0, this.skyFlash - dt * 2.8);
    this.moonPulse = Math.max(0, this.moonPulse - dt * 0.65);
    this.sealAlpha = Math.max(0, this.sealAlpha - dt * (this.dragon.phase === "howl" ? 0.15 : 1.1));

    // AAA Hit-Stop micro-freeze on visceral heavy impacts!
    if (this.hitStop > 0) {
      this.hitStop -= dt;
      return;
    }

    if (this.gameOver) return;

    this.updateWolf(dt);
    this.updateDragon(dt);
    this.updateEnemies(dt);
    this.updateVfx(dt);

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
      if (this.comboTimer <= 0) this.combo = 0;
    }

    this.hudSyncTimer += dt;
    if (this.hudSyncTimer >= 0.06) {
      this.hudSyncTimer = 0;
      this.emitHud();
    }
  }

  private updateWolf(dt: number) {
    const w = this.wolf;
    w.dashCooldown = Math.max(0, w.dashCooldown - dt);
    w.rushCooldown = Math.max(0, w.rushCooldown - dt);
    w.invulnTimer = Math.max(0, w.invulnTimer - dt);
    w.hitFlash = Math.max(0, w.hitFlash - dt * 4);
    w.comboWindow = Math.max(0, w.comboWindow - dt);
    w.howlLockTimer = Math.max(0, w.howlLockTimer - dt);
    w.squashX += (1 - w.squashX) * Math.min(1, dt * 15);
    w.squashY += (1 - w.squashY) * Math.min(1, dt * 15);

    // Passive slow Dragon Soul trickle while fighting
    if (!this.dragon.active && this.enemies.some((e) => !e.dead)) {
      w.soul = Math.min(100, w.soul + dt * 2.2);
    }

    // Rapid Flurry Barrage ticks on Combo Step 3!
    if (w.flurryTicksLeft > 0 && w.attackTimer > 0) {
      w.flurryTickTimer -= dt;
      if (w.flurryTickTimer <= 0) {
        w.flurryTicksLeft--;
        w.flurryTickTimer = 0.072;
        const fx = w.x + w.facing * (85 + Math.random() * 28);
        const fy = w.y - (75 + Math.random() * 44);
        this.punchArcs.push({
          x: fx,
          y: fy,
          angle: (w.facing === 1 ? 0 : Math.PI) + (Math.random() - 0.5) * 0.45,
          radius: 54,
          age: 0,
          life: 0.14,
          heavy: false,
        });
        this.resolveWolfMeleeHit(3);
      }
    }

    if (w.attackTimer > 0) {
      w.attackTimer -= dt;
      if (w.isRushAttack) {
        // Piercing Lunar Rush Punch hitbox along dash line!
        if (Math.random() < dt * 28) this.spawnAfterimage();
        for (const en of this.enemies) {
          if (en.dead || en.hitByAttackId === w.attackId) continue;
          if (Math.abs(en.x - w.x) < 115 && Math.abs(en.y - w.y) < 120) {
            en.hitByAttackId = w.attackId;
            this.damageEnemy(en, 34, w.facing * 520, -240, 0.48, false);
            playPunchHit(5);
            this.hitStop = Math.max(this.hitStop, 0.045);
            this.camShake = Math.max(this.camShake, 7);
          }
        }
      }
      if (w.attackTimer <= 0) {
        w.isRushAttack = false;
        if (w.queuedPunch) {
          this.executeComboStep();
        }
      }
    }

    if (w.dashTimer > 0) {
      w.dashTimer -= dt;
      if (Math.random() < dt * 32) this.spawnAfterimage();
    } else if (w.howlLockTimer <= 0) {
      const moveL = this.keys.has("a") || this.keys.has("arrowleft");
      const moveR = this.keys.has("d") || this.keys.has("arrowright");
      const dir = (moveR ? 1 : 0) - (moveL ? 1 : 0);

      if (w.attackTimer <= 0.06) {
        if (dir !== 0) {
          w.facing = dir > 0 ? 1 : -1;
          w.vx += (dir * 450 - w.vx) * Math.min(1, dt * 16);
          if (w.grounded) w.runCycle += dt * 14;
        } else {
          w.vx *= Math.pow(0.0005, dt);
        }
      } else {
        w.vx *= Math.pow(0.02, dt);
      }
    }

    // Gravity & Ground clamp
    if (!w.grounded) {
      w.vy += 1780 * dt;
    }
    w.x += w.vx * dt;
    w.y += w.vy * dt;

    if (w.y >= this.groundY) {
      if (!w.grounded) {
        w.squashX = 1.16;
        w.squashY = 0.86;
        this.spawnDustBurst(w.x, this.groundY, 5);
      }
      w.y = this.groundY;
      w.vy = 0;
      w.grounded = true;
      w.jumpsLeft = 2;
    }

    w.x = Math.max(64, Math.min(this.vw - 64, w.x));
  }

  /** WebGL2 Spine-Skinned Imperial Silver Dragon AI & Devastating Summon Phases! */
  private updateDragon(dt: number) {
    const d = this.dragon;
    if (!d.active) return;

    d.elapsed += dt;
    d.phaseElapsed += dt;
    const dLen = Math.max(460, Math.min(600, this.vw * 0.36));
    const segLen = dLen / (DRAGON_SEGMENTS - 1);

    let tx = this.wolf.x;
    let ty = this.wolf.y - 220;
    let desiredSpd = 600;
    let forcedAim: number | undefined;
    d.breathPower = 0;

    if (d.phase === "howl") {
      // Descend from the glowing Full Moon behind the howling Wolf!
      tx = this.wolf.x - this.wolf.facing * 120;
      ty = Math.max(130, this.wolf.y - 260);
      desiredSpd = 760;
      if (d.phaseElapsed >= 0.92) {
        d.phase = "breath";
        d.phaseElapsed = 0;
        playDragonBreath();
        this.camShake = 11;
      }
    } else if (d.phase === "breath") {
      // Stage 2A: Aim toward the side with more living enemies (fallback to wolf facing)!
      let rightCnt = 0;
      let leftCnt = 0;
      for (const en of this.enemies) {
        if (en.dead) continue;
        if (en.x >= this.wolf.x) rightCnt++;
        else leftCnt++;
      }
      const breathDir: 1 | -1 = rightCnt === leftCnt ? this.wolf.facing : rightCnt > leftCnt ? 1 : -1;
      const anchorX = Math.max(150, Math.min(this.vw - 150, this.wolf.x - breathDir * 130));
      const anchorY = Math.max(145, this.groundY - 195);
      tx = anchorX;
      ty = anchorY;
      const sweepPitch = 0.14 + Math.sin(d.phaseElapsed * 3.8) * 0.05;
      forcedAim = breathDir === 1 ? sweepPitch : Math.PI - sweepPitch;
      desiredSpd = 660;
      d.breathPower = Math.sin(Math.min(1, d.phaseElapsed / 1.6) * Math.PI);
      d.charge = 1.0;

      // Burn all enemies caught in the Silver Plasma Beam + emit scorch sparks!
      d.breathHitTimer -= dt;
      if (d.breathHitTimer <= 0 && d.breathPower > 0.25) {
        d.breathHitTimer = 0.19;
        for (const en of this.enemies) {
          if (en.dead) continue;
          const dx = (en.x - d.x) * breathDir;
          if (dx > -40 && dx < this.vw * 0.82) {
            this.damageEnemy(en, 24, breathDir * 320, -145, 0.35, true);
          }
        }
      }
      if (d.phaseElapsed >= 1.6) {
        d.phase = "thunder";
        d.phaseElapsed = 0;
        d.thunderFired = false;
      }
    } else if (d.phase === "thunder") {
      // Stage 2B: Soar overhead & rain Silver Lichtenberg Thunderbolts onto EVERY enemy!
      tx = this.vw * 0.5 + Math.sin(this.time * 2.8) * (this.vw * 0.32);
      ty = Math.max(115, this.vh * 0.18);
      desiredSpd = 680;
      d.charge = 0.9;
      if (!d.thunderFired && d.phaseElapsed >= 0.22) {
        d.thunderFired = true;
        playThunderStrike();
        let struck = 0;
        for (const en of this.enemies) {
          if (en.dead) continue;
          this.spawnSkyThunder(en.x, en.y - 40);
          this.damageEnemy(en, 42, (en.x >= this.wolf.x ? 1 : -1) * 280, -340, 0.55, true);
          struck++;
        }
        if (struck === 0) {
          this.spawnSkyThunder(this.wolf.x + this.wolf.facing * 260, this.groundY - 20);
        }
      }
      if (d.phaseElapsed >= 0.95) {
        d.phase = "sweep";
        d.phaseElapsed = 0;
        d.sweepHitId = this.nextAttackId++;
        playWhoosh(0.65);
      }
    } else if (d.phase === "sweep") {
      // Stage 2C: Blistering low-altitude Silver Dragon Dive sweeping across the whole stage!
      tx = this.wolf.facing === 1 ? this.vw - 110 : 110;
      ty = this.groundY - 125;
      desiredSpd = 980;
      d.charge = 0.95;
      d.ghostTimer -= dt;
      if (d.ghostTimer <= 0) {
        d.ghostTimer = 0.075;
        this.captureDragonGhost();
      }
      for (const en of this.enemies) {
        if (en.dead || en.hitByAttackId === d.sweepHitId) continue;
        if (Math.hypot(en.x - d.x, en.y - 80 - d.y) < 155) {
          en.hitByAttackId = d.sweepHitId;
          this.damageEnemy(en, 48, this.wolf.facing * 520, -420, 0.6, true);
          playPunchHit(5);
        }
      }
      if (d.phaseElapsed >= 1.0) {
        d.phase = "guardian";
        d.phaseElapsed = 0;
      }
    } else if (d.phase === "guardian") {
      // Stage 3: Majestic Figure-8 Guardian Orbit behind the Wolf assisting every punch!
      const orb = this.time * 2.1;
      tx = Math.max(120, Math.min(this.vw - 120, this.wolf.x - this.wolf.facing * 120 + Math.cos(orb) * 210));
      ty = Math.max(115, this.groundY - 240 + Math.sin(orb * 2) * 75);
      desiredSpd = 560;
      d.charge = 0.45;
      if (d.phaseElapsed >= 6.8) {
        d.phase = "ascend";
        d.phaseElapsed = 0;
      }
    } else if (d.phase === "ascend") {
      tx = this.vw * 0.5;
      ty = -260;
      desiredSpd = 820;
      if (d.phaseElapsed >= 1.1) {
        d.active = false;
        d.phase = "idle";
      }
    }

    // Steer Silver Dragon smoothly with rigid skull + articulated 56-segment serpentine spine
    const dx = tx - d.x;
    const dy = ty - d.y;
    const dist = Math.hypot(dx, dy);
    if (forcedAim !== undefined && dist < 95) {
      d.x += dx * Math.min(1, dt * 6);
      d.y += dy * Math.min(1, dt * 6);
      d.angle = wrapAngle(d.angle + wrapAngle(forcedAim - d.angle) * Math.min(1, dt * 8));
    } else {
      const want = Math.atan2(dy, dx);
      const diff = wrapAngle(want - d.angle);
      const maxTurn = 6.8 * dt;
      d.angle = wrapAngle(d.angle + Math.max(-maxTurn, Math.min(maxTurn, diff)));
      d.speed += (desiredSpd - d.speed) * Math.min(1, dt * 7);
      d.x += Math.cos(d.angle) * d.speed * dt;
      d.y += Math.sin(d.angle) * d.speed * dt;
    }

    // 120Hz-safe smooth 3D roll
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
        const sway = Math.sin(this.time * 7.6 - i * 0.28) * (0.35 + bodyFrac * bodyFrac * 1.45) * dt * 16;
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

    // Sparkling silver stardust trail behind the Silver Dragon
    if (Math.random() < dt * 26) {
      const idx = 8 + Math.floor(Math.random() * (DRAGON_SEGMENTS - 12));
      const sn = d.spine[idx];
      this.particles.push({
        x: sn.x + (Math.random() - 0.5) * 32,
        y: sn.y + (Math.random() - 0.5) * 32,
        vx: -Math.cos(sn.angle) * 40,
        vy: -18 + Math.random() * 30,
        size: 2.2 + Math.random() * 3.0,
        age: 0,
        life: 0.55 + Math.random() * 0.35,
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
        g.life = 0.26;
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
      en.hitFlash = Math.max(0, en.hitFlash - dt * 4.5);

      if (en.dead) {
        en.deathTimer -= dt;
        en.vy += 1500 * dt;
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
        const reach = en.kind === "boss" ? 135 : 108;

        if (en.attackState === "chase") {
          const moveSpd = en.kind === "boss" ? 165 : en.kind === "brute" ? 140 : 215;
          if (absDx > reach) {
            en.vx += (en.facing * moveSpd - en.vx) * Math.min(1, dt * 8);
          } else {
            en.vx *= 0.82;
            if (en.attackCooldown <= 0) {
              // Readable telegraph wind-up!
              en.attackState = "windup";
              en.stateTimer = en.kind === "boss" ? 0.56 : 0.44;
            }
          }
        } else if (en.attackState === "windup") {
          en.vx *= 0.82;
          en.stateTimer -= dt;
          if (en.stateTimer <= 0) {
            en.attackState = "strike";
            en.stateTimer = 0.16;
            en.vx = en.facing * (en.kind === "boss" ? 390 : 310);
            this.punchArcs.push({
              x: en.x + en.facing * (72 * en.scale),
              y: en.y - 88 * en.scale,
              angle: en.facing === 1 ? 0 : Math.PI,
              radius: 56 * en.scale,
              age: 0,
              life: 0.2,
              heavy: en.kind === "boss",
              crimson: true,
            });
            // Check player hit
            if (
              w.invulnTimer <= 0 &&
              Math.abs(w.x - en.x) < reach + 34 &&
              Math.abs(w.y - en.y) < 110
            ) {
              const dmg = en.kind === "boss" ? 18 : en.kind === "brute" ? 13 : 9;
              w.hp = Math.max(0, w.hp - dmg);
              w.invulnTimer = 0.65;
              w.hitFlash = 1.0;
              w.vx = en.facing * 360;
              w.vy = -210;
              w.grounded = false;
              this.combo = 0;
              this.camShake = Math.max(this.camShake, 8);
              playPlayerHurt();
              this.texts.push({
                x: w.x,
                y: w.y - 140,
                vy: -80,
                text: `-${dmg}`,
                color: "#fb7185",
                size: 20,
                age: 0,
                life: 0.7,
              });
              if (w.hp <= 0) {
                this.gameOver = true;
                this.emitHud();
              }
            }
          }
        } else if (en.attackState === "strike") {
          en.stateTimer -= dt;
          if (en.stateTimer <= 0) {
            en.attackState = "recover";
            en.stateTimer = en.kind === "boss" ? 0.55 : 0.45;
            en.attackCooldown = en.kind === "boss" ? 1.15 : 1.05;
          }
        } else {
          en.vx *= 0.85;
          en.stateTimer -= dt;
          if (en.stateTimer <= 0) en.attackState = "chase";
        }
      }

      // Gravity & bounds
      en.vy += 1700 * dt;
      en.x += en.vx * dt;
      en.y += en.vy * dt;
      if (en.y >= this.groundY) {
        en.y = this.groundY;
        en.vy = 0;
        if (en.stunTimer > 0) en.vx *= Math.pow(0.01, dt);
      }
      en.x = Math.max(-140, Math.min(this.vw + 140, en.x));
    }
  }

  private updateVfx(dt: number) {
    for (let i = this.afterimages.length - 1; i >= 0; i--) {
      this.afterimages[i].age += dt;
      if (this.afterimages[i].age >= this.afterimages[i].life) this.afterimages.splice(i, 1);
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
      p.vx *= 0.94;
      p.vy *= 0.94;
      if (p.age >= p.life) this.particles.splice(i, 1);
    }
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i];
      t.age += dt;
      t.y += t.vy * dt;
      t.vy *= 0.92;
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
      l.x += l.vx * dt;
      l.y += l.vy * dt;
      let hit = false;
      for (const en of this.enemies) {
        if (en.dead) continue;
        if (Math.hypot(en.x - l.x, en.y - 85 * en.scale - l.y) < 70 * en.scale) {
          this.damageEnemy(en, l.damage, (l.vx >= 0 ? 1 : -1) * 200, -140, 0.25, true);
          playPunchHit(2);
          hit = true;
          break;
        }
      }
      if (hit || l.age >= l.life || l.x < -80 || l.x > this.vw + 80 || l.y > this.groundY + 20) {
        this.lances.splice(i, 1);
      }
    }
  }

  private render() {
    const ctx = this.ctx;
    const vw = this.vw;
    const vh = this.vh;
    const sx = this.camShake > 0 ? (Math.random() - 0.5) * 2 * this.camShake : 0;
    const sy = this.camShake > 0 ? (Math.random() - 0.5) * 2 * this.camShake : 0;

    // ------------------------------------------------------------------------
    // PASS 1: CANVAS 2D — MOONLIT CLIFF ARENA, SHADOWS, WOLF HERO, ENEMIES & VFX
    // ------------------------------------------------------------------------
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.drawArenaBackground(ctx, vw, vh);

    ctx.save();
    ctx.translate(sx, sy);

    // Dynamic ground shadows under characters
    this.drawShadow(ctx, this.wolf.x, this.groundY, 58, 13, 1 - Math.min(0.65, (this.groundY - this.wolf.y) / 360));
    for (const en of this.enemies) {
      this.drawShadow(ctx, en.x, this.groundY, 54 * en.scale, 12 * en.scale, en.dead ? en.deathTimer * 1.4 : 1);
    }

    // Rising Silver Lunar Summon Pillar behind the howling Wolf!
    if (this.wolf.howlLockTimer > 0 || this.sealAlpha > 0.15) {
      const pAlpha = Math.min(1, Math.max(this.wolf.howlLockTimer * 1.1, this.sealAlpha * 0.75));
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const pillar = ctx.createLinearGradient(this.sealX - 95, 0, this.sealX + 95, 0);
      pillar.addColorStop(0, "rgba(125, 211, 252, 0)");
      pillar.addColorStop(0.35, `rgba(125, 211, 252, ${(0.18 * pAlpha).toFixed(3)})`);
      pillar.addColorStop(0.5, `rgba(240, 249, 255, ${(0.42 * pAlpha).toFixed(3)})`);
      pillar.addColorStop(0.65, `rgba(125, 211, 252, ${(0.18 * pAlpha).toFixed(3)})`);
      pillar.addColorStop(1, "rgba(125, 211, 252, 0)");
      ctx.fillStyle = pillar;
      ctx.fillRect(this.sealX - 95, 0, 190, this.groundY + 6);
      ctx.restore();
    }

    // Wolf Silver Afterimages
    for (const af of this.afterimages) {
      const a = (1 - af.age / af.life) * 0.44;
      this.drawWolfSprite(ctx, af.x, af.y, af.facing, af.pose, af.scaleX, af.scaleY, af.rot, a, true);
    }

    // Enemies
    for (const en of this.enemies) {
      this.drawEnemy(ctx, en);
    }

    // Handsome Grey Wolf Hero!
    const w = this.wolf;
    const pose: "idle" | "punch" | "howl" =
      w.howlLockTimer > 0 ? "howl" : w.attackTimer > 0 ? "punch" : "idle";
    const bob = w.grounded && Math.abs(w.vx) < 25 && pose === "idle" ? Math.sin(this.time * 4.5) * 3.5 : 0;
    const runBob = w.grounded && Math.abs(w.vx) >= 25 && pose === "idle" ? Math.abs(Math.sin(w.runCycle)) * -8 : 0;
    const tilt =
      w.dashTimer > 0
        ? w.facing * 0.16
        : pose === "punch"
          ? w.facing * (w.comboStep === 4 ? -0.14 : 0.1)
          : Math.abs(w.vx) > 40
            ? (w.vx / 450) * 0.08
            : 0;
    this.drawWolfSprite(ctx, w.x, w.y + bob + runBob, w.facing, pose, w.squashX, w.squashY, tilt, 1.0, false);

    // Melee Crescent Punch Arcs
    for (const arc of this.punchArcs) {
      const t = arc.age / arc.life;
      const a = 1 - t;
      ctx.save();
      ctx.translate(arc.x, arc.y);
      ctx.rotate(arc.angle);
      ctx.globalAlpha = a * 0.94;
      const r = arc.radius * (0.82 + t * 0.35);
      ctx.beginPath();
      ctx.arc(-r * 0.35, 0, r, -1.05, 1.05);
      ctx.arc(-r * 0.56, 0, r * (arc.heavy ? 0.64 : 0.75), 0.96, -0.96, true);
      ctx.closePath();
      ctx.fillStyle = arc.crimson ? "#fb7185" : arc.heavy ? "#bae6fd" : "#e0f2fe";
      ctx.fill();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = arc.heavy ? 2.5 : 1.4;
      ctx.stroke();
      ctx.restore();
    }

    // Silver Dragon Guardian Lances
    for (const l of this.lances) {
      ctx.save();
      ctx.translate(l.x, l.y);
      ctx.rotate(Math.atan2(l.vy, l.vx));
      const g = ctx.createLinearGradient(-44, 0, 24, 0);
      g.addColorStop(0, "rgba(186, 230, 253, 0)");
      g.addColorStop(0.55, "rgba(186, 230, 253, 0.92)");
      g.addColorStop(1, "#ffffff");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(26, 0);
      ctx.lineTo(-4, -8);
      ctx.lineTo(-46, 0);
      ctx.lineTo(-4, 8);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Particles
    for (const p of this.particles) {
      const a = 1 - p.age / p.life;
      ctx.save();
      ctx.globalAlpha = a;
      if (p.kind === "slash") {
        ctx.translate(p.x, p.y);
        ctx.rotate(Math.atan2(p.vy, p.vx));
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.moveTo(p.size * 2.6, 0);
        ctx.lineTo(0, -p.size * 0.35);
        ctx.lineTo(-p.size * 1.4, 0);
        ctx.lineTo(0, p.size * 0.35);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (p.kind === "dust" ? 0.8 + (1 - a) * 0.8 : a), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Silver Lichtenberg Sky-Thunderbolts
    for (const b of this.bolts) {
      const t = b.age / b.life;
      const fl = (1 - t) * (0.7 + Math.abs(Math.sin(this.time * 80)) * 0.3);
      const drawChain = (pts: Array<{ x: number; y: number }>, mul: number) => {
        if (pts.length < 2) return;
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k].x, pts[k].y);
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.strokeStyle = `rgba(125, 211, 252, ${(0.32 * fl).toFixed(3)})`;
        ctx.lineWidth = b.width * 5.8 * mul;
        ctx.stroke();
        ctx.strokeStyle = `rgba(186, 230, 253, ${(0.88 * fl).toFixed(3)})`;
        ctx.lineWidth = b.width * 2.4 * mul;
        ctx.stroke();
        ctx.strokeStyle = `rgba(255, 255, 255, ${(0.98 * fl).toFixed(3)})`;
        ctx.lineWidth = b.width * 1.0 * mul;
        ctx.stroke();
      };
      for (const br of b.branches) drawChain(br, 0.52);
      drawChain(b.pts, 1.0);
    }

    // Floating Damage Numbers
    for (const ft of this.texts) {
      const a = 1 - ft.age / ft.life;
      ctx.save();
      ctx.globalAlpha = Math.min(1, a * 1.35);
      ctx.font = `900 ${ft.size}px "Be Vietnam Pro", system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.lineWidth = 4;
      ctx.strokeStyle = "rgba(5, 10, 22, 0.85)";
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }

    ctx.restore();

    // Subtle atmospheric sky lightning flash
    if (this.skyFlash > 0.02) {
      ctx.fillStyle = `rgba(224, 242, 254, ${(this.skyFlash * 0.22).toFixed(3)})`;
      ctx.fillRect(0, 0, vw, vh);
    }

    // ------------------------------------------------------------------------
    // PASS 2: WEBGL2 — SILVER SUMMON SEAL, SILVER DRAGON SPINE, PLASMA BEAM & SHOCKWAVES
    // ------------------------------------------------------------------------
    if (this.gl) {
      this.gl.clear(this.glCanvas.width, this.glCanvas.height);

      if (this.sealAlpha > 0.02) {
        this.gl.drawSeal(vw, vh, this.sealX + sx, this.sealY + sy, 210, 68, this.sealAlpha * 0.94, this.time);
      }

      for (const sw of this.shockwaves) {
        this.gl.drawShockwave(
          vw,
          vh,
          sw.x + sx,
          sw.y + sy,
          sw.maxR,
          sw.age / sw.life,
          0.95,
          this.time,
          sw.crimson
        );
      }

      if (this.dragon.active) {
        const d = this.dragon;
        const dLen = Math.max(460, Math.min(600, vw * 0.36));

        // Volumetric Silver Lunar Plasma Breath!
        if (d.breathPower > 0.02) {
          const jx = d.x + Math.cos(d.angle) * 14 + sx;
          const jy = d.y + Math.sin(d.angle) * 14 + sy;
          const bLen = vw * 0.78;
          this.gl.drawBeam(
            vw,
            vh,
            jx,
            jy,
            jx + Math.cos(d.angle) * bLen,
            jy + Math.sin(d.angle) * bLen,
            72,
            d.breathPower,
            this.time
          );
        }

        // Speed-afterimage ghosts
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
            (1 - g.age / g.life) * 0.35,
            0,
            true
          );
        }

        // Live 56-Segment Spine-Skinned Imperial Silver Dragon!
        this.gl.drawSilverDragon(
          vw,
          vh,
          d.spine,
          d.angle,
          d.bellySign,
          dLen,
          this.time,
          0.98,
          d.charge,
          false
        );
      }
    }
  }

  private drawArenaBackground(ctx: CanvasRenderingContext2D, vw: number, vh: number) {
    // Deep indigo-slate lunar night sky
    const sky = ctx.createLinearGradient(0, 0, 0, this.groundY);
    sky.addColorStop(0, "#050914");
    sky.addColorStop(0.5, "#0b152a");
    sky.addColorStop(1, "#152544");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, vw, vh);

    // Twinkling stars
    for (const s of this.stars) {
      const tw = 0.45 + Math.sin(this.time * 2.2 + s.phase) * 0.45;
      ctx.fillStyle = `rgba(226, 238, 255, ${tw.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(s.x * vw, s.y * vh, s.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Colossal Glowing Silver Full Moon (flares when Wolf summons Silver Dragon!)
    const moonX = vw * 0.5;
    const moonY = vh * 0.27;
    const moonR = Math.min(vw, vh) * (0.145 + this.moonPulse * 0.025);
    const halo = ctx.createRadialGradient(moonX, moonY, moonR * 0.5, moonX, moonY, moonR * 3.4);
    halo.addColorStop(0, `rgba(224, 242, 254, ${(0.34 + this.moonPulse * 0.35).toFixed(3)})`);
    halo.addColorStop(0.42, `rgba(125, 211, 252, ${(0.12 + this.moonPulse * 0.16).toFixed(3)})`);
    halo.addColorStop(1, "rgba(15, 23, 42, 0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(moonX, moonY, moonR * 3.4, 0, Math.PI * 2);
    ctx.fill();

    const moonGrad = ctx.createRadialGradient(
      moonX - moonR * 0.25,
      moonY - moonR * 0.25,
      moonR * 0.1,
      moonX,
      moonY,
      moonR
    );
    moonGrad.addColorStop(0, "#ffffff");
    moonGrad.addColorStop(0.68, "#dbeafe");
    moonGrad.addColorStop(1, "#94a3b8");
    ctx.fillStyle = moonGrad;
    ctx.beginPath();
    ctx.arc(moonX, moonY, moonR, 0, Math.PI * 2);
    ctx.fill();

    // Distant Layered Mountain Silhouettes
    ctx.fillStyle = "#0a1324";
    ctx.beginPath();
    ctx.moveTo(0, this.groundY);
    ctx.lineTo(0, this.groundY - 120);
    ctx.lineTo(vw * 0.16, this.groundY - 220);
    ctx.lineTo(vw * 0.32, this.groundY - 135);
    ctx.lineTo(vw * 0.48, this.groundY - 190);
    ctx.lineTo(vw * 0.68, this.groundY - 250);
    ctx.lineTo(vw * 0.86, this.groundY - 155);
    ctx.lineTo(vw, this.groundY - 210);
    ctx.lineTo(vw, this.groundY);
    ctx.closePath();
    ctx.fill();

    // Soft Lunar Valley Mist along horizon
    const mist = ctx.createLinearGradient(0, this.groundY - 130, 0, this.groundY + 12);
    mist.addColorStop(0, "rgba(148, 197, 255, 0)");
    mist.addColorStop(1, "rgba(186, 224, 255, 0.16)");
    ctx.fillStyle = mist;
    ctx.fillRect(0, this.groundY - 130, vw, 142);

    // Moonlit Stone Combat Floor
    const floor = ctx.createLinearGradient(0, this.groundY, 0, vh);
    floor.addColorStop(0, "#1c2a44");
    floor.addColorStop(0.12, "#111a2e");
    floor.addColorStop(1, "#060912");
    ctx.fillStyle = floor;
    ctx.fillRect(0, this.groundY, vw, vh - this.groundY);

    // Crisp rim-lit moonlight horizon edge on stone floor
    ctx.fillStyle = "rgba(186, 230, 253, 0.45)";
    ctx.fillRect(0, this.groundY, vw, 2);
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
    ctx.globalAlpha = Math.max(0, alpha * 0.52);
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
    ghost: boolean
  ) {
    const img =
      pose === "howl" ? this.imgWolfHowl : pose === "punch" ? this.imgWolfPunch : this.imgWolfIdle;
    if (!img.complete || img.naturalWidth === 0) return;

    // Matched torso proportions across idle/punch/howl so punches snap forward without torso jitter!
    const targetH = pose === "howl" ? 210 : pose === "punch" ? 186 : 198;
    const drawW = (img.naturalWidth / img.naturalHeight) * targetH;
    const drawH = targetH;
    const pivotX = pose === "punch" ? 0.37 : 0.48;

    // Fast GPU-friendly additive silver aura halo (zero slow Canvas2D drop-shadow blur!)
    if (!ghost && (this.dragon.active || this.wolf.howlLockTimer > 0 || this.wolf.soul >= 100)) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const boost = this.wolf.howlLockTimer > 0 ? 0.42 : this.dragon.active ? 0.28 : 0.14;
      const ag = ctx.createRadialGradient(x, y - 98, 12, x, y - 98, 118);
      ag.addColorStop(0, `rgba(224, 242, 254, ${boost.toFixed(3)})`);
      ag.addColorStop(0.55, `rgba(125, 211, 252, ${(boost * 0.45).toFixed(3)})`);
      ag.addColorStop(1, "rgba(56, 189, 248, 0)");
      ctx.fillStyle = ag;
      ctx.beginPath();
      ctx.arc(x, y - 98, 118, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(facing * scaleX, scaleY);
    ctx.globalAlpha = ghost ? alpha * 0.65 : alpha;
    if (ghost) {
      ctx.globalCompositeOperation = "lighter";
    } else if (this.wolf.hitFlash > 0.12) {
      ctx.filter = "brightness(1.85) saturate(1.2)";
    }
    ctx.drawImage(img, -drawW * pivotX, -drawH + 8, drawW, drawH);
    ctx.restore();
  }

  private drawEnemy(ctx: CanvasRenderingContext2D, en: Enemy) {
    if (!this.imgEnemy.complete || this.imgEnemy.naturalWidth === 0) return;
    const targetH = 192 * en.scale;
    const drawW = (this.imgEnemy.naturalWidth / this.imgEnemy.naturalHeight) * targetH;
    const drawH = targetH;

    // Fast readable crimson wind-up telegraph aura (zero drop-shadow perf hit!)
    if (!en.dead && en.attackState === "windup") {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const tg = ctx.createRadialGradient(en.x, en.y - 96 * en.scale, 10, en.x, en.y - 96 * en.scale, 105 * en.scale);
      tg.addColorStop(0, "rgba(251, 113, 133, 0.48)");
      tg.addColorStop(0.55, "rgba(244, 63, 94, 0.22)");
      tg.addColorStop(1, "rgba(244, 63, 94, 0)");
      ctx.fillStyle = tg;
      ctx.beginPath();
      ctx.arc(en.x, en.y - 96 * en.scale, 105 * en.scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    ctx.translate(en.x, en.y);
    // Enemy sprite natively faces LEFT, so flip when facing RIGHT (+1)
    ctx.scale(en.facing === -1 ? 1 : -1, 1);
    if (en.dead) {
      ctx.globalAlpha = Math.max(0, en.deathTimer / 0.55);
      ctx.rotate(0.45 * (1 - en.deathTimer / 0.55));
    }
    if (en.hitFlash > 0.1) {
      ctx.filter = "brightness(2.05) contrast(1.08)";
    }
    ctx.drawImage(this.imgEnemy, -drawW * 0.5, -drawH + 10, drawW, drawH);
    ctx.restore();

    // Compact enemy HP bar above head (non-bosses)
    if (!en.dead && en.kind !== "boss" && en.hp < en.maxHp) {
      const bw = 64 * en.scale;
      const bx = en.x - bw * 0.5;
      const by = en.y - drawH - 8;
      ctx.fillStyle = "rgba(5, 10, 20, 0.8)";
      ctx.fillRect(bx - 1, by - 1, bw + 2, 7);
      ctx.fillStyle = "#f43f5e";
      ctx.fillRect(bx, by, bw * (en.hp / en.maxHp), 5);
    }
  }

  private emitHud() {
    const boss = this.enemies.find((e) => e.kind === "boss" && !e.dead) ?? null;
    const totalDragonDur = 11.4;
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
      boss: boss ? { name: boss.name, hp: Math.round(boss.hp), maxHp: boss.maxHp } : null,
      gameOver: this.gameOver,
      ultBannerVisible: this.dragon.active && this.dragon.elapsed < 1.55,
    });
  }
}
