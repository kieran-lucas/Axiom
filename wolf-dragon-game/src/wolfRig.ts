// ============================================================================
// SILVERFANG — 18-BONE ARTICULATED ANIME MUSCULAR GREY WOLF RIG
// Real 2-Bone IK limbs, 14 choreographed martial-arts combat poses with smooth
// cross-fading, Verlet fluffy silver tail + waist sashes + wrist-wrap ribbons,
// glowing cyan eye-trail ribbon, and sculpted anime werewolf anatomy!
// ============================================================================

import { drawSculptedLimb, lerp, solve2BoneIK, VerletChain, type Vec2 } from "./skeleton";
import wolfHeadBattleUrl from "./assets/wolf-head-battle.png";
import wolfHeadHowlUrl from "./assets/wolf-head-howl.png";

const imgWolfHeadBattle = new Image();
imgWolfHeadBattle.src = wolfHeadBattleUrl;
const imgWolfHeadHowl = new Image();
imgWolfHeadHowl.src = wolfHeadHowlUrl;

export type WolfAnimState =
  | "title"
  | "idle"
  | "run"
  | "jumpRise"
  | "jumpFall"
  | "doubleFlip"
  | "dash"
  | "jab"
  | "cross"
  | "flurry"
  | "uppercut"
  | "finisher"
  | "airKick"
  | "airSlam"
  | "slamLand"
  | "rush"
  | "parry"
  | "howl"
  | "hurt";

export interface WolfPose {
  pelvisY: number;     // Offset from groundY (negative = up)
  pelvisX: number;
  torsoTilt: number;   // Radians (positive = lean forward)
  torsoTwist: number;  // -1..1 shoulder foreshortening
  headTilt: number;
  jawOpen: number;     // 0..1
  earBack: number;     // 0..1
  // Foot IK targets in local space (x forward, y down from groundY = 0)
  footLX: number;
  footLY: number;
  footRX: number;
  footRY: number;
  // Hand IK targets in local space relative to shoulder
  handLX: number;
  handLY: number;
  handRX: number;
  handRY: number;
  wholeRot: number;    // For double-jump somersault
}

const DEFAULT_POSE: WolfPose = {
  pelvisY: -86,
  pelvisX: 0,
  torsoTilt: 0.14,
  torsoTwist: 0.25,
  headTilt: 0.05,
  jawOpen: 0.1,
  earBack: 0.15,
  footLX: -34,
  footLY: 0,
  footRX: 34,
  footRY: 0,
  handLX: 44,
  handLY: -16,
  handRX: 18,
  handRY: -6,
  wholeRot: 0,
};

function copyPose(p: WolfPose): WolfPose {
  return { ...p };
}

function blendPose(cur: WolfPose, tgt: WolfPose, alpha: number) {
  cur.pelvisY = lerp(cur.pelvisY, tgt.pelvisY, alpha);
  cur.pelvisX = lerp(cur.pelvisX, tgt.pelvisX, alpha);
  cur.torsoTilt = lerp(cur.torsoTilt, tgt.torsoTilt, alpha);
  cur.torsoTwist = lerp(cur.torsoTwist, tgt.torsoTwist, alpha);
  cur.headTilt = lerp(cur.headTilt, tgt.headTilt, alpha);
  cur.jawOpen = lerp(cur.jawOpen, tgt.jawOpen, alpha);
  cur.earBack = lerp(cur.earBack, tgt.earBack, alpha);
  cur.footLX = lerp(cur.footLX, tgt.footLX, alpha);
  cur.footLY = lerp(cur.footLY, tgt.footLY, alpha);
  cur.footRX = lerp(cur.footRX, tgt.footRX, alpha);
  cur.footRY = lerp(cur.footRY, tgt.footRY, alpha);
  cur.handLX = lerp(cur.handLX, tgt.handLX, alpha);
  cur.handLY = lerp(cur.handLY, tgt.handLY, alpha);
  cur.handRX = lerp(cur.handRX, tgt.handRX, alpha);
  cur.handRY = lerp(cur.handRY, tgt.handRY, alpha);
  cur.wholeRot = lerp(cur.wholeRot, tgt.wholeRot, alpha);
}

export class SilverfangRig {
  public pose: WolfPose = copyPose(DEFAULT_POSE);
  public tail = new VerletChain(7, 15, 0, 0, 0.84, 140);
  public sashA = new VerletChain(6, 13, 0, 0, 0.86, 260);
  public sashB = new VerletChain(5, 11, 0, 0, 0.86, 280);
  public wrapL = new VerletChain(4, 9, 0, 0, 0.82, 160);
  public wrapR = new VerletChain(4, 9, 0, 0, 0.82, 160);
  public eyeTrail: Array<{ x: number; y: number; age: number }> = [];
  public fistLWorld: Vec2 = { x: 0, y: 0 };
  public fistRWorld: Vec2 = { x: 0, y: 0 };
  public eyeWorld: Vec2 = { x: 0, y: 0 };
  private initialized = false;

  public resetPhysics(wx: number, wy: number, facing: 1 | -1) {
    this.tail.reset(wx - facing * 18, wy - 86, -facing, -0.15);
    this.sashA.reset(wx - facing * 8, wy - 86, -facing * 0.7, 0.7);
    this.sashB.reset(wx - facing * 4, wy - 84, -facing * 0.4, 0.85);
    this.wrapL.reset(wx + facing * 38, wy - 120, -facing, 0.3);
    this.wrapR.reset(wx + facing * 20, wy - 114, -facing, 0.3);
    this.eyeTrail = [];
    this.initialized = true;
  }

  private computeTargetPose(
    state: WolfAnimState,
    time: number,
    runCycle: number,
    animProg: number
  ): WolfPose {
    const p = copyPose(DEFAULT_POSE);
    const breath = Math.sin(time * 3.8);

    switch (state) {
      case "title": {
        // Heroic calm moonlight stance — broad chest, wind ruffling fur!
        p.pelvisY = -92 + breath * 2.5;
        p.torsoTilt = 0.05;
        p.torsoTwist = 0.12;
        p.headTilt = -0.06 + Math.sin(time * 1.4) * 0.03;
        p.jawOpen = 0.04;
        p.earBack = 0.08;
        p.footLX = -28;
        p.footRX = 28;
        p.handLX = 22;
        p.handLY = 24 + breath * 3;
        p.handRX = -18;
        p.handRY = 26 - breath * 2;
        break;
      }
      case "idle": {
        // Martial-arts boxer guard stance — coiled springs ready to explode!
        p.pelvisY = -85 + breath * 3.2;
        p.torsoTilt = 0.16 + breath * 0.02;
        p.torsoTwist = 0.32;
        p.headTilt = 0.04;
        p.jawOpen = 0.12;
        p.earBack = 0.18;
        p.footLX = -36;
        p.footRX = 36;
        p.handLX = 48 + breath * 3;
        p.handLY = -16 + breath * 4;
        p.handRX = 18 - breath * 2;
        p.handRY = -6 + breath * 3;
        break;
      }
      case "run": {
        // Full 8-phase predatory sprint stride!
        const s = Math.sin(runCycle);
        const c = Math.cos(runCycle);
        const liftL = Math.max(0, c);
        const liftR = Math.max(0, -c);
        p.pelvisY = -82 - Math.abs(s) * 11;
        p.torsoTilt = 0.42 + s * 0.06;
        p.torsoTwist = s * 0.38;
        p.headTilt = -0.14;
        p.jawOpen = 0.22;
        p.earBack = 0.72;
        p.footLX = s * 52;
        p.footLY = -liftL * 34;
        p.footRX = -s * 52;
        p.footRY = -liftR * 34;
        p.handLX = -s * 42 + 12;
        p.handLY = 6 - Math.abs(s) * 14;
        p.handRX = s * 42 + 10;
        p.handRY = 8 - Math.abs(c) * 12;
        break;
      }
      case "jumpRise": {
        p.pelvisY = -94;
        p.torsoTilt = 0.2;
        p.headTilt = -0.15;
        p.earBack = 0.45;
        p.footLX = -24;
        p.footLY = -18;
        p.footRX = 30;
        p.footRY = -42;
        p.handLX = 42;
        p.handLY = -36;
        p.handRX = -18;
        p.handRY = 10;
        break;
      }
      case "jumpFall": {
        p.pelvisY = -90;
        p.torsoTilt = 0.26;
        p.headTilt = 0.16;
        p.earBack = 0.55;
        p.footLX = -30;
        p.footLY = -8;
        p.footRX = 26;
        p.footRY = -26;
        p.handLX = 46;
        p.handLY = -14;
        p.handRX = -26;
        p.handRY = -20;
        break;
      }
      case "doubleFlip": {
        p.pelvisY = -92;
        p.torsoTilt = 0.5;
        p.earBack = 0.85;
        p.footLX = -14;
        p.footLY = -44;
        p.footRX = 18;
        p.footRY = -42;
        p.handLX = 24;
        p.handLY = -16;
        p.handRX = -18;
        p.handRY = -12;
        p.wholeRot = animProg * Math.PI * 2;
        break;
      }
      case "dash": {
        // Low horizontal supersonic wolf lunge!
        p.pelvisY = -74;
        p.torsoTilt = 0.72;
        p.torsoTwist = 0.5;
        p.headTilt = -0.35;
        p.jawOpen = 0.35;
        p.earBack = 0.96;
        p.footLX = -62;
        p.footLY = -18;
        p.footRX = 24;
        p.footRY = -28;
        p.handLX = 56;
        p.handLY = 6;
        p.handRX = -44;
        p.handRY = 14;
        break;
      }
      case "jab": {
        // HIT 1 — NGÂN QUYỀN: Crisp snap lead-left straight punch!
        const snap = animProg < 0.22 ? animProg / 0.22 : Math.max(0, 1 - (animProg - 0.22) * 0.9);
        p.pelvisY = -82;
        p.pelvisX = snap * 14;
        p.torsoTilt = 0.24 + snap * 0.14;
        p.torsoTwist = 0.55 * snap;
        p.headTilt = -0.05;
        p.jawOpen = 0.38 * snap;
        p.earBack = 0.5;
        p.footLX = -44;
        p.footRX = 46;
        p.handLX = lerp(34, 96, snap);
        p.handLY = lerp(-12, -10, snap);
        p.handRX = lerp(18, -16, snap);
        p.handRY = -4;
        break;
      }
      case "cross": {
        // HIT 2 — TẢ HỒI XUNG QUYỀN: Full torso-twist rear right power hook!
        const snap = animProg < 0.2 ? animProg / 0.2 : Math.max(0, 1 - (animProg - 0.2) * 0.85);
        p.pelvisY = -78;
        p.pelvisX = snap * 22;
        p.torsoTilt = 0.36 + snap * 0.14;
        p.torsoTwist = -0.65 * snap;
        p.headTilt = -0.08;
        p.jawOpen = 0.58 * snap;
        p.earBack = 0.68;
        p.footLX = -48;
        p.footRX = 52;
        p.handLX = lerp(42, -26, snap);
        p.handLY = 4;
        p.handRX = lerp(-14, 102, snap);
        p.handRY = lerp(-2, -16, snap);
        break;
      }
      case "flurry": {
        // HIT 3 — BẠO VŨ LIÊN HOÀN: Blistering alternating supersonic rapid punches!
        const rapid = Math.sin(time * 58);
        p.pelvisY = -76;
        p.pelvisX = 16;
        p.torsoTilt = 0.42;
        p.torsoTwist = rapid * 0.55;
        p.headTilt = -0.14;
        p.jawOpen = 0.72;
        p.earBack = 0.75;
        p.footLX = -48;
        p.footRX = 50;
        p.handLX = 52 + rapid * 48;
        p.handLY = -12 + Math.cos(time * 58) * 16;
        p.handRX = 52 - rapid * 48;
        p.handRY = -12 - Math.cos(time * 58) * 16;
        break;
      }
      case "uppercut": {
        // HIT 4 — THĂNG LONG THƯỢNG CÂU: Rising Dragon Shoryuken!
        const rise = Math.min(1, animProg * 3.2);
        p.pelvisY = -92;
        p.pelvisX = 12 * rise;
        p.torsoTilt = -0.22 * rise;
        p.torsoTwist = -0.5 * rise;
        p.headTilt = -0.35 * rise;
        p.jawOpen = 0.8;
        p.earBack = 0.6;
        p.footLX = -26;
        p.footLY = -6;
        p.footRX = 34;
        p.footRY = -48 * rise; // High driven front knee!
        p.handLX = -20;
        p.handLY = 22;
        p.handRX = lerp(28, 46, rise);
        p.handRY = lerp(16, -98, rise); // Punching straight into the night sky!
        break;
      }
      case "finisher": {
        // HIT 5 — PHÁ NGUYỆT TRỌNG QUYỀN: Coiled pullback -> Explosive Moon-Breaker straight!
        if (animProg < 0.22) {
          const coil = animProg / 0.22;
          p.pelvisY = -74;
          p.pelvisX = -18 * coil;
          p.torsoTilt = -0.12 * coil;
          p.torsoTwist = 0.7 * coil;
          p.jawOpen = 0.45;
          p.earBack = 0.75;
          p.footLX = -50;
          p.footRX = 44;
          p.handLX = 52;
          p.handLY = -8;
          p.handRX = -46 * coil; // Rear fist coiled way back gathering lunar force!
          p.handRY = 4;
        } else {
          const punch = Math.min(1, (animProg - 0.22) / 0.16);
          p.pelvisY = -74;
          p.pelvisX = lerp(-16, 30, punch);
          p.torsoTilt = lerp(0.0, 0.56, punch);
          p.torsoTwist = lerp(0.6, -0.78, punch);
          p.headTilt = -0.22;
          p.jawOpen = 0.92;
          p.earBack = 0.95;
          p.footLX = -56;
          p.footRX = 56;
          p.handLX = -34;
          p.handLY = 14;
          p.handRX = lerp(-38, 108, punch); // Full devastating extension!
          p.handRY = -12;
        }
        break;
      }
      case "airKick": {
        // Aerial Spinning Lunar Slash Kick!
        const snap = Math.min(1, animProg * 3.5);
        p.pelvisY = -92;
        p.torsoTilt = -0.32 * snap;
        p.headTilt = 0.1;
        p.jawOpen = 0.65;
        p.earBack = 0.75;
        p.footLX = -36;
        p.footLY = -28;
        p.footRX = lerp(10, 88, snap);
        p.footRY = lerp(-14, -74, snap);
        p.handLX = -26;
        p.handLY = -8;
        p.handRX = 34;
        p.handRY = 18;
        break;
      }
      case "airSlam": {
        // Vertical Meteor Dive Plunge!
        p.pelvisY = -96;
        p.torsoTilt = 0.62;
        p.headTilt = 0.18;
        p.jawOpen = 0.75;
        p.earBack = 0.95;
        p.footLX = -38;
        p.footLY = -52;
        p.footRX = -10;
        p.footRY = -36;
        p.handLX = 38;
        p.handLY = 36;
        p.handRX = 46;
        p.handRY = 46;
        break;
      }
      case "slamLand": {
        // Iconic Three-Point Superhero Fist-Crater Impact Pose!
        p.pelvisY = -54;
        p.torsoTilt = 0.68;
        p.torsoTwist = -0.45;
        p.headTilt = -0.22;
        p.jawOpen = 0.65;
        p.earBack = 0.8;
        p.footLX = -56;
        p.footLY = 0;
        p.footRX = 40;
        p.footRY = 0;
        p.handLX = -32;
        p.handLY = -12;
        p.handRX = 54;
        p.handRY = 62; // Right fist slammed straight into cracked stone floor!
        break;
      }
      case "rush": {
        // Supersonic Piercing Lunar Rush Punch!
        p.pelvisY = -74;
        p.pelvisX = 24;
        p.torsoTilt = 0.68;
        p.torsoTwist = -0.7;
        p.headTilt = -0.32;
        p.jawOpen = 0.82;
        p.earBack = 1.0;
        p.footLX = -64;
        p.footLY = -14;
        p.footRX = 34;
        p.footRY = -18;
        p.handLX = -42;
        p.handLY = 12;
        p.handRX = 106;
        p.handRY = -6;
        break;
      }
      case "parry": {
        // Crossed-Forearm Lunar Guard Stance!
        p.pelvisY = -80;
        p.torsoTilt = 0.1;
        p.torsoTwist = 0.4;
        p.headTilt = 0.08;
        p.jawOpen = 0.25;
        p.earBack = 0.35;
        p.footLX = -42;
        p.footRX = 42;
        p.handLX = 46;
        p.handLY = -24;
        p.handRX = 38;
        p.handRY = -14;
        break;
      }
      case "howl": {
        // HEROIC SKYWARD MOON-HOWL CALLING THE IMPERIAL SILVER DRAGON!
        p.pelvisY = -92;
        p.torsoTilt = -0.34;
        p.torsoTwist = 0.05;
        p.headTilt = -1.02; // Snout raised straight up toward the Full Moon!
        p.jawOpen = 1.0;
        p.earBack = 0.85;
        p.footLX = -44;
        p.footRX = 44;
        p.handLX = -44;
        p.handLY = 18;
        p.handRX = 36;
        p.handRY = 22;
        break;
      }
      case "hurt": {
        p.pelvisY = -82;
        p.torsoTilt = -0.4;
        p.headTilt = -0.25;
        p.jawOpen = 0.7;
        p.earBack = 0.9;
        p.footLX = -30;
        p.footRX = 38;
        p.handLX = -22;
        p.handLY = -14;
        p.handRX = 20;
        p.handRY = 18;
        break;
      }
    }
    return p;
  }

  public update(
    dt: number,
    time: number,
    state: WolfAnimState,
    wx: number,
    wy: number,
    vx: number,
    vy: number,
    facing: 1 | -1,
    runCycle: number,
    animProg: number,
    groundY: number,
    dragonActive: boolean
  ) {
    if (!this.initialized) {
      this.resetPhysics(wx, wy, facing);
    }

    const target = this.computeTargetPose(state, time, runCycle, animProg);
    const blendRate =
      state === "jab" || state === "cross" || state === "flurry" || state === "finisher" || state === "dash"
        ? 34
        : state === "howl"
          ? 14
          : 22;
    blendPose(this.pose, target, Math.min(1, dt * blendRate));
    if (state === "doubleFlip") this.pose.wholeRot = target.wholeRot;
    else this.pose.wholeRot = lerp(this.pose.wholeRot, 0, Math.min(1, dt * 18));

    // Compute world attachment anchors for Verlet tail, sashes & wrist wraps
    const p = this.pose;
    const pelvX = wx + facing * p.pelvisX;
    const pelvY = wy + p.pelvisY;
    const windBase = -facing * (dragonActive ? 420 : 120) - vx * 1.15;
    const flutter = Math.sin(time * 9.5) * 140;

    this.tail.step(
      pelvX - facing * 14,
      pelvY + 6,
      dt,
      windBase * 1.15 + flutter * 0.6,
      -vy * 0.65 + (state === "howl" ? -360 : -110),
      groundY - 6
    );
    this.sashA.step(
      pelvX - facing * 6,
      pelvY + 4,
      dt,
      windBase * 1.4 + flutter,
      -vy * 0.5,
      groundY - 2
    );
    this.sashB.step(
      pelvX + facing * 4,
      pelvY + 6,
      dt,
      windBase * 1.15 - flutter * 0.7,
      -vy * 0.5,
      groundY - 2
    );

    // Track eye world position for anime cyan eye-ribbon trail!
    const shY = pelvY - Math.cos(p.torsoTilt) * 52;
    const shX = pelvX + facing * Math.sin(p.torsoTilt) * 52;
    const headX = shX + facing * Math.sin(p.torsoTilt) * 15;
    const headY = shY - Math.cos(p.torsoTilt) * 15;
    this.eyeWorld.x = headX + facing * Math.cos(p.headTilt) * 14;
    this.eyeWorld.y = headY + Math.sin(p.headTilt) * 14 - 8;

    const movingFast = Math.hypot(vx, vy) > 360 || state === "finisher" || state === "howl" || state === "rush" || dragonActive;
    if (movingFast) {
      this.eyeTrail.push({ x: this.eyeWorld.x, y: this.eyeWorld.y, age: 0 });
      if (this.eyeTrail.length > 14) this.eyeTrail.shift();
    }
    for (let i = this.eyeTrail.length - 1; i >= 0; i--) {
      this.eyeTrail[i].age += dt;
      if (this.eyeTrail[i].age > 0.24) this.eyeTrail.splice(i, 1);
    }

    // Update fist world positions & wrist-wrap cloth tails
    const shLX = shX + facing * (12 * p.torsoTwist + 6);
    const shRX = shX - facing * (12 * p.torsoTwist + 6);
    const ikL = solve2BoneIK(0, 0, p.handLX, p.handLY, 33, 32, 1);
    const ikR = solve2BoneIK(0, 0, p.handRX, p.handRY, 33, 32, 1);
    this.fistLWorld.x = shLX + facing * ikL.end.x;
    this.fistLWorld.y = shY + ikL.end.y;
    this.fistRWorld.x = shRX + facing * ikR.end.x;
    this.fistRWorld.y = shY + ikR.end.y;

    this.wrapL.step(this.fistLWorld.x, this.fistLWorld.y, dt, windBase * 0.9, -vy * 0.35);
    this.wrapR.step(this.fistRWorld.x, this.fistRWorld.y, dt, windBase * 0.9, -vy * 0.35);
  }

  public draw(
    ctx: CanvasRenderingContext2D,
    wx: number,
    wy: number,
    facing: 1 | -1,
    sqX: number,
    sqY: number,
    state: WolfAnimState,
    time: number,
    hitFlash: number,
    powered: boolean,
    ghostAlpha = 1.0,
    isGhost = false
  ) {
    const p = this.pose;
    const isHit = hitFlash > 0.14;

    // Color palette (Handsome Metallic Silver-Grey Fur + Dark Martial Trousers + Lunar Rim)
    const furRim = isHit ? "#ffffff" : powered ? "#e8f6ff" : "#dbe7f5";
    const furMid = isHit ? "#e0f2fe" : "#94a3b8";
    const furDark = isHit ? "#bae6fd" : "#475569";
    const furDeep = "#243045";
    const clothRim = isHit ? "#e0f2fe" : "#475569";
    const clothMid = isHit ? "#cbd5e1" : "#1e293b";
    const clothDark = "#0d1322";
    const wrapCol = isHit ? "#ffffff" : "#dbeafe";
    const ink = isGhost ? "rgba(186, 230, 253, 0.7)" : "#060b17";

    // 1. Draw Verlet Tail & Back Sash in World Space behind the Wolf!
    if (!isGhost) {
      this.drawVerletTail(ctx, furRim, furMid, furDark, ink);
      this.drawVerletRibbon(ctx, this.sashB, 8, "#0f172a", "#334155");
    }

    // 2. Transform into Character Local Space (Origin = ground contact under Wolf, +X = facing!)
    ctx.save();
    ctx.translate(wx, wy);
    if (p.wholeRot !== 0) {
      ctx.translate(0, p.pelvisY);
      ctx.rotate(facing * p.wholeRot);
      ctx.translate(0, -p.pelvisY);
    }
    ctx.scale(facing * sqX, sqY);
    if (isGhost) {
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = ghostAlpha;
    }

    const pelvX = p.pelvisX;
    const pelvY = p.pelvisY;
    const torsoLen = 54;
    const shX = pelvX + Math.sin(p.torsoTilt) * torsoLen;
    const shY = pelvY - Math.cos(p.torsoTilt) * torsoLen;

    const hipBackX = pelvX - 9;
    const hipFrontX = pelvX + 9;
    const shBackX = shX - 11 * (1 - Math.abs(p.torsoTwist) * 0.45);
    const shFrontX = shX + 11 * (1 - Math.abs(p.torsoTwist) * 0.45);

    // Solve 2-Bone IK for both legs (digitigrade wolf bend: knee bends forward -1 in Y-down local)
    const legBack = solve2BoneIK(hipBackX, pelvY + 4, p.footLX, p.footLY - 8, 45, 44, -1);
    const legFront = solve2BoneIK(hipFrontX, pelvY + 4, p.footRX, p.footRY - 8, 45, 44, -1);

    // Solve 2-Bone IK for both muscular arms (elbow bends back/down +1)
    const armBack = solve2BoneIK(shBackX, shY + 4, shBackX + p.handLX, shY + 4 + p.handLY, 33, 32, 1);
    const armFront = solve2BoneIK(shFrontX, shY + 4, shFrontX + p.handRX, shY + 4 + p.handRY, 33, 32, 1);

    // --- LAYER A: FAR ARM (Back Shoulder -> Forearm -> Wrapped Fist) ---
    this.drawArm(ctx, shBackX, shY + 4, armBack.joint, armBack.end, furDark, furMid, furRim, wrapCol, ink, powered && (state === "jab" || state === "flurry"));

    // --- LAYER B: FAR LEG (Dark Martial Gi Thigh -> Muscular Wolf Calf -> Clawed Paw) ---
    this.drawLeg(ctx, hipBackX, pelvY + 4, legBack.joint, legBack.end, clothDark, clothMid, clothRim, furDark, furMid, furRim, ink);

    // --- LAYER C: MUSCULAR SCULPTED TORSO + 6-PACK + SILVER NECK MANE ---
    this.drawTorso(ctx, pelvX, pelvY, shX, shY, p.torsoTilt, p.torsoTwist, furDeep, furDark, furMid, furRim, clothDark, clothMid, ink, powered);

    // --- LAYER D: NEAR LEG ---
    this.drawLeg(ctx, hipFrontX, pelvY + 4, legFront.joint, legFront.end, clothDark, clothMid, clothRim, furDark, furMid, furRim, ink);

    // --- LAYER E: HANDSOME AAA PAINTED GREY WOLF HEAD (mounted on articulated neck!) ---
    const headX = shX + Math.sin(p.torsoTilt) * 14;
    const headY = shY - Math.cos(p.torsoTilt) * 14;
    this.drawWolfHead(ctx, headX, headY, p.headTilt, p.jawOpen, p.earBack, state === "howl", furDeep, furDark, furMid, furRim, ink, powered);

    // --- LAYER F: NEAR ARM (Heroic Foreground Punching Arm!) ---
    const frontPowered =
      powered || state === "cross" || state === "uppercut" || state === "finisher" || state === "rush" || state === "flurry" || state === "airSlam";
    this.drawArm(ctx, shFrontX, shY + 4, armFront.joint, armFront.end, furDark, furMid, furRim, wrapCol, ink, frontPowered);

    // Hit 3 (Flurry) Extra Anime Smear Arms!
    if (state === "flurry" && !isGhost) {
      this.drawFlurrySmearArms(ctx, shFrontX, shY + 4, time);
    }

    ctx.restore();

    // 3. Draw Front Waist Sash, Fluttering Wrist Wrap Tails & Cyan Eye Trail in World Space!
    if (!isGhost) {
      this.drawVerletRibbon(ctx, this.sashA, 9, "#111827", "#475569");
      this.drawVerletRibbon(ctx, this.wrapL, 3.8, "#bae6fd", "#ffffff");
      this.drawVerletRibbon(ctx, this.wrapR, 3.8, "#bae6fd", "#ffffff");
      this.drawEyeTrail(ctx);
    }
  }

  private drawVerletTail(
    ctx: CanvasRenderingContext2D,
    furRim: string,
    furMid: string,
    furDark: string,
    ink: string
  ) {
    const pts = this.tail.nodes;
    if (pts.length < 3) return;
    const widths = [11, 16, 20, 21, 17, 11, 3];
    const leftSide: Vec2[] = [];
    const rightSide: Vec2[] = [];
    for (let i = 0; i < pts.length; i++) {
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(pts.length - 1, i + 1)];
      const dx = next.x - prev.x;
      const dy = next.y - prev.y;
      const l = Math.hypot(dx, dy) || 1;
      const nx = -dy / l;
      const ny = dx / l;
      const w = widths[Math.min(widths.length - 1, i)];
      leftSide.push({ x: pts[i].x + nx * w, y: pts[i].y + ny * w });
      rightSide.push({ x: pts[i].x - nx * w, y: pts[i].y - ny * w });
    }

    ctx.save();
    const g = ctx.createLinearGradient(pts[0].x, pts[0].y, pts[pts.length - 1].x, pts[pts.length - 1].y);
    g.addColorStop(0, furDark);
    g.addColorStop(0.55, furMid);
    g.addColorStop(1, furRim);

    ctx.beginPath();
    ctx.moveTo(leftSide[0].x, leftSide[0].y);
    for (let i = 1; i < leftSide.length; i++) ctx.lineTo(leftSide[i].x, leftSide[i].y);
    const tip = pts[pts.length - 1];
    ctx.lineTo(tip.x + (tip.x - pts[pts.length - 2].x) * 0.7, tip.y + (tip.y - pts[pts.length - 2].y) * 0.7);
    for (let i = rightSide.length - 1; i >= 0; i--) ctx.lineTo(rightSide[i].x, rightSide[i].y);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.1;
    ctx.lineJoin = "round";
    ctx.stroke();
    ctx.restore();
  }

  private drawVerletRibbon(ctx: CanvasRenderingContext2D, chain: VerletChain, baseW: number, cDark: string, cRim: string) {
    const pts = chain.nodes;
    if (pts.length < 2) return;
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (let i = 0; i < pts.length - 1; i++) {
      const frac = 1 - i / pts.length;
      ctx.beginPath();
      ctx.moveTo(pts[i].x, pts[i].y);
      ctx.lineTo(pts[i + 1].x, pts[i + 1].y);
      ctx.strokeStyle = cDark;
      ctx.lineWidth = Math.max(1.5, baseW * frac + 2);
      ctx.stroke();
      ctx.strokeStyle = cRim;
      ctx.lineWidth = Math.max(1, baseW * frac * 0.55);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawEyeTrail(ctx: CanvasRenderingContext2D) {
    if (this.eyeTrail.length < 2) return;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.lineCap = "round";
    for (let i = 1; i < this.eyeTrail.length; i++) {
      const a = (i / this.eyeTrail.length) * (1 - this.eyeTrail[i].age / 0.24);
      if (a <= 0.01) continue;
      ctx.beginPath();
      ctx.moveTo(this.eyeTrail[i - 1].x, this.eyeTrail[i - 1].y);
      ctx.lineTo(this.eyeTrail[i].x, this.eyeTrail[i].y);
      ctx.strokeStyle = `rgba(56, 189, 248, ${(a * 0.85).toFixed(3)})`;
      ctx.lineWidth = 4.2 * (i / this.eyeTrail.length);
      ctx.stroke();
      ctx.strokeStyle = `rgba(240, 249, 255, ${(a * 0.95).toFixed(3)})`;
      ctx.lineWidth = 1.6 * (i / this.eyeTrail.length);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawLeg(
    ctx: CanvasRenderingContext2D,
    hx: number,
    hy: number,
    knee: Vec2,
    ankle: Vec2,
    clothDark: string,
    clothMid: string,
    clothRim: string,
    furDark: string,
    furMid: string,
    furRim: string,
    ink: string
  ) {
    // Baggy ripped martial-arts gi thigh
    drawSculptedLimb(ctx, hx, hy, knee.x, knee.y, 16, 12.5, 4.5, clothDark, clothMid, clothRim, ink);
    // Ripped shin cuff transitioning to bare muscular grey wolf shin
    const midX = lerp(knee.x, ankle.x, 0.45);
    const midY = lerp(knee.y, ankle.y, 0.45);
    drawSculptedLimb(ctx, knee.x, knee.y, midX, midY, 13, 11.5, 2.2, clothDark, clothMid, clothRim, ink);
    drawSculptedLimb(ctx, midX, midY, ankle.x, ankle.y, 9.5, 6.5, 2.0, furDark, furMid, furRim, ink);

    // Muscular Clawed Wolf Paw planted cleanly on floor
    ctx.save();
    ctx.translate(ankle.x, ankle.y);
    ctx.fillStyle = furMid;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-8, -2);
    ctx.quadraticCurveTo(6, -6, 20, 4);
    ctx.lineTo(18, 9);
    ctx.lineTo(-9, 9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Sharp dark wolf claws
    ctx.fillStyle = "#090f1d";
    ctx.beginPath();
    ctx.moveTo(18, 4);
    ctx.lineTo(25, 8);
    ctx.lineTo(17, 9);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private drawArm(
    ctx: CanvasRenderingContext2D,
    sx: number,
    sy: number,
    elbow: Vec2,
    wrist: Vec2,
    furDark: string,
    furMid: string,
    furRim: string,
    wrapCol: string,
    ink: string,
    glowFist: boolean
  ) {
    // Muscular Deltoid & Bicep
    drawSculptedLimb(ctx, sx, sy, elbow.x, elbow.y, 13.5, 10.5, 4.2, furDark, furMid, furRim, ink);
    // Bandaged Martial Forearm
    drawSculptedLimb(ctx, elbow.x, elbow.y, wrist.x, wrist.y, 10.8, 8.2, 2.5, "#64748b", wrapCol, "#ffffff", ink);

    // Diagonal bandage wrap lines
    const dx = wrist.x - elbow.x;
    const dy = wrist.y - elbow.y;
    const ang = Math.atan2(dy, dx);
    const len = Math.hypot(dx, dy);
    ctx.save();
    ctx.translate(elbow.x, elbow.y);
    ctx.rotate(ang);
    ctx.strokeStyle = "rgba(30, 41, 59, 0.55)";
    ctx.lineWidth = 1.3;
    for (let t = 0.25; t <= 0.8; t += 0.22) {
      ctx.beginPath();
      ctx.moveTo(len * t - 2, -8);
      ctx.lineTo(len * t + 3, 8);
      ctx.stroke();
    }
    ctx.restore();

    // Clenched Clawed Martial Fist + Lunar Aura when striking!
    ctx.save();
    ctx.translate(wrist.x, wrist.y);
    ctx.rotate(ang);
    if (glowFist) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const fg = ctx.createRadialGradient(4, 0, 2, 4, 0, 32);
      fg.addColorStop(0, "rgba(255, 255, 255, 0.9)");
      fg.addColorStop(0.45, "rgba(56, 189, 248, 0.58)");
      fg.addColorStop(1, "rgba(56, 189, 248, 0)");
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.arc(4, 0, 32, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = furRim;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.roundRect(-5, -10, 21, 19, 6);
    ctx.fill();
    ctx.stroke();
    // Knuckle ridge detail
    ctx.strokeStyle = furDark;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(6, -8);
    ctx.lineTo(6, 7);
    ctx.moveTo(11, -7);
    ctx.lineTo(11, 6);
    ctx.stroke();
    ctx.restore();
  }

  private drawFlurrySmearArms(ctx: CanvasRenderingContext2D, sx: number, sy: number, time: number) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < 4; i++) {
      const ph = time * 42 + i * 1.55;
      const fx = sx + 68 + Math.sin(ph) * 44;
      const fy = sy - 16 + Math.cos(ph * 1.3) * 28;
      const g = ctx.createLinearGradient(sx + 10, sy, fx, fy);
      g.addColorStop(0, "rgba(56, 189, 248, 0)");
      g.addColorStop(0.55, "rgba(186, 230, 253, 0.45)");
      g.addColorStop(1, "rgba(255, 255, 255, 0.85)");
      ctx.strokeStyle = g;
      ctx.lineWidth = 14;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(sx + 14, sy + (i - 1.5) * 6);
      ctx.lineTo(fx, fy);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawTorso(
    ctx: CanvasRenderingContext2D,
    px: number,
    py: number,
    sx: number,
    sy: number,
    tilt: number,
    twist: number,
    furDeep: string,
    furDark: string,
    furMid: string,
    furRim: string,
    clothDark: string,
    clothMid: string,
    ink: string,
    powered: boolean
  ) {
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(tilt);

    // Broad V-Taper Muscular Torso
    const tg = ctx.createLinearGradient(-22, -56, 24, 0);
    tg.addColorStop(0, furDeep);
    tg.addColorStop(0.45, furMid);
    tg.addColorStop(0.86, furRim);
    tg.addColorStop(1, "#ffffff");

    ctx.beginPath();
    ctx.moveTo(-16, 4);
    ctx.quadraticCurveTo(-22, -24, -27, -52);
    ctx.quadraticCurveTo(0, -62, 27, -52);
    ctx.quadraticCurveTo(22, -24, 17, 4);
    ctx.closePath();
    ctx.fillStyle = tg;
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.2;
    ctx.stroke();

    // Sculpted Chest Pectorals & 6-Pack Abs Definition (shifts with torsoTwist!)
    const cx = 5 - twist * 8;
    ctx.strokeStyle = "rgba(30, 41, 59, 0.58)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    // Pecs
    ctx.moveTo(cx - 17, -38);
    ctx.quadraticCurveTo(cx - 7, -31, cx, -35);
    ctx.quadraticCurveTo(cx + 9, -31, cx + 17, -38);
    // Center linea alba & abs
    ctx.moveTo(cx, -34);
    ctx.lineTo(cx - 1, -7);
    ctx.moveTo(cx - 9, -25);
    ctx.lineTo(cx + 8, -25);
    ctx.moveTo(cx - 8, -17);
    ctx.lineTo(cx + 7, -17);
    ctx.stroke();

    // Subtle Glowing Cyan Lunar Chest Markings when powered by Silver Dragon!
    if (powered) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.strokeStyle = "rgba(125, 211, 252, 0.72)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cx - 14, -44);
      ctx.lineTo(cx, -35);
      ctx.lineTo(cx + 14, -44);
      ctx.stroke();
      ctx.restore();
    }

    // Black Martial-Arts Belt & Torn Waistband
    ctx.fillStyle = clothDark;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-20, -6, 40, 14, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = clothMid;
    ctx.beginPath();
    ctx.arc(4, 1, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Shaggy Layered Silver Wolf Neck Mane / Shoulder Ruff
    ctx.fillStyle = furRim;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-26, -50);
    ctx.lineTo(-33, -40);
    ctx.lineTo(-22, -42);
    ctx.lineTo(-26, -30);
    ctx.lineTo(-10, -40);
    ctx.lineTo(0, -32);
    ctx.lineTo(12, -41);
    ctx.lineTo(25, -35);
    ctx.lineTo(21, -46);
    ctx.lineTo(31, -48);
    ctx.lineTo(18, -58);
    ctx.lineTo(-18, -58);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.restore();
    // Silence unused vars check if needed
    void sx;
    void sy;
    void furDark;
  }

  /**
   * Handsome Sculpted Anime Silver-Grey Wolf Head (sharp brow, layered silver mane,
   * expressive ears, hinged snarling/howling jaw & glowing cyan eyes!).
   */
  private drawWolfHead(
    ctx: CanvasRenderingContext2D,
    hx: number,
    hy: number,
    headTilt: number,
    jawOpen: number,
    earBack: number,
    isHowl: boolean,
    furDeep: string,
    furDark: string,
    furMid: string,
    furRim: string,
    ink: string,
    powered: boolean
  ) {
    // Vanillaware / Spine2D AAA Hybrid: Mount hand-painted AAA Wolf Head directly onto our 18-bone rig!
    const headImg = isHowl ? imgWolfHeadHowl : imgWolfHeadBattle;
    if (headImg.complete && headImg.naturalWidth > 0) {
      ctx.save();
      ctx.translate(hx, hy);
      // Note: wolf-head-howl already tilts skyward natively, so apply gentle expressive neck pitch
      ctx.rotate(isHowl ? headTilt * 0.16 : headTilt * 0.85);
      const drawW = isHowl ? 84 : 88;
      const drawH = drawW * (headImg.naturalHeight / headImg.naturalWidth);
      const offX = isHowl ? -38 : -44;
      const offY = isHowl ? -drawH + 14 : -drawH + 18;
      ctx.drawImage(headImg, offX, offY, drawW, drawH);

      // Subtle live additive electric-cyan eye bloom pulse synced with HDR Bloom!
      if (!isHowl) {
        ctx.globalCompositeOperation = "lighter";
        const ex = offX + drawW * 0.67;
        const ey = offY + drawH * 0.56;
        const eg = ctx.createRadialGradient(ex, ey, 1, ex, ey, powered ? 20 : 12);
        eg.addColorStop(0, "rgba(255, 255, 255, 0.72)");
        eg.addColorStop(0.4, "rgba(56, 189, 248, 0.45)");
        eg.addColorStop(1, "rgba(56, 189, 248, 0)");
        ctx.fillStyle = eg;
        ctx.beginPath();
        ctx.arc(ex, ey, powered ? 20 : 12, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    ctx.save();
    ctx.translate(hx, hy);
    ctx.rotate(headTilt);

    // Back Ear
    const earRot = -0.35 - earBack * 0.55;
    ctx.save();
    ctx.translate(-4, -20);
    ctx.rotate(earRot + 0.14);
    ctx.fillStyle = furDark;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-5, 6);
    ctx.lineTo(3, -24);
    ctx.lineTo(11, 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Lower Hinged Jaw (opens wide during Roar / Howl / Moon-Breaker!)
    ctx.save();
    ctx.translate(6, -1);
    ctx.rotate(0.14 + jawOpen * 0.58);
    ctx.fillStyle = furRim;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-4, 0);
    ctx.lineTo(24, 1);
    ctx.quadraticCurveTo(18, 9, -2, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Lower Fangs when mouth open
    if (jawOpen > 0.25) {
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.moveTo(15, 0);
      ctx.lineTo(18, -6);
      ctx.lineTo(20, 0);
      ctx.fill();
    }
    ctx.restore();

    // Dark Mouth Cavity when roaring
    if (jawOpen > 0.2) {
      ctx.fillStyle = "#3b0a1a";
      ctx.beginPath();
      ctx.moveTo(6, -2);
      ctx.lineTo(28, -2);
      ctx.lineTo(24, 4 + jawOpen * 10);
      ctx.lineTo(6, 5);
      ctx.closePath();
      ctx.fill();
    }

    // Cranium, Cheek Fur Spikes & Sleek Handsome Wolf Snout
    const hg = ctx.createLinearGradient(-22, -26, 30, 8);
    hg.addColorStop(0, furDeep);
    hg.addColorStop(0.45, furMid);
    hg.addColorStop(0.88, furRim);
    hg.addColorStop(1, "#ffffff");

    ctx.beginPath();
    ctx.moveTo(-24, -10);
    ctx.lineTo(-30, -18); // Spiky back hair tuft
    ctx.lineTo(-18, -20);
    ctx.lineTo(-22, -28); // Crown mane spike
    ctx.lineTo(-6, -24);
    ctx.quadraticCurveTo(8, -24, 16, -15); // Sharp brow ridge
    ctx.lineTo(35, -9); // Sleek upper bridge of snout
    ctx.quadraticCurveTo(37, -2, 31, 0); // Nose tip & upper lip
    ctx.lineTo(10, 0);
    ctx.lineTo(2, 9);
    ctx.lineTo(-12, 8); // Swept silver cheek fur tufts
    ctx.lineTo(-22, 11);
    ctx.lineTo(-17, 2);
    ctx.lineTo(-28, 0);
    ctx.closePath();
    ctx.fillStyle = hg;
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.1;
    ctx.lineJoin = "round";
    ctx.stroke();

    // Bright White Cheek & Under-Muzzle Highlight Fur
    ctx.fillStyle = "#f1f7ff";
    ctx.beginPath();
    ctx.moveTo(10, -5);
    ctx.lineTo(30, -3);
    ctx.lineTo(10, -1);
    ctx.lineTo(-14, 6);
    ctx.lineTo(-8, -3);
    ctx.closePath();
    ctx.fill();

    // Upper Sharp Fangs
    if (jawOpen > 0.18) {
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.moveTo(22, -1);
      ctx.lineTo(25, 6);
      ctx.lineTo(27, -1);
      ctx.moveTo(15, -1);
      ctx.lineTo(17, 4);
      ctx.lineTo(19, -1);
      ctx.fill();
    }

    // Crisp Dark Wolf Nose
    ctx.fillStyle = "#090f1d";
    ctx.beginPath();
    ctx.ellipse(34, -7.5, 4.2, 2.8, 0.25, 0, Math.PI * 2);
    ctx.fill();

    // Front Pointed Wolf Ear with Inner Ear Highlight
    ctx.save();
    ctx.translate(-12, -18);
    ctx.rotate(earRot);
    ctx.fillStyle = furMid;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-6, 6);
    ctx.lineTo(0, -25);
    ctx.lineTo(10, 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#64748b";
    ctx.beginPath();
    ctx.moveTo(-2, 3);
    ctx.lineTo(1, -15);
    ctx.lineTo(5, 2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // ELECTRIC GLOWING CYAN ANIME WOLF EYE + LIGHTNING STREAK!
    ctx.save();
    ctx.fillStyle = "#090f1d";
    ctx.beginPath();
    ctx.moveTo(6, -14);
    ctx.lineTo(17, -12.5);
    ctx.lineTo(14, -8.5);
    ctx.lineTo(7, -10);
    ctx.closePath();
    ctx.fill();

    ctx.globalCompositeOperation = "lighter";
    const eg = ctx.createRadialGradient(12, -11, 1, 12, -11, powered ? 18 : 11);
    eg.addColorStop(0, "#ffffff");
    eg.addColorStop(0.35, "#38bdf8");
    eg.addColorStop(1, "rgba(56, 189, 248, 0)");
    ctx.fillStyle = eg;
    ctx.beginPath();
    ctx.arc(12, -11, powered ? 18 : 11, 0, Math.PI * 2);
    ctx.fill();

    // Crisp piercing cyan iris
    ctx.fillStyle = "#e0f2fe";
    ctx.beginPath();
    ctx.ellipse(12.5, -11, 3.6, 1.8, -0.15, 0, Math.PI * 2);
    ctx.fill();

    // Iconic Anime Glowing Eye-Aura Wisp trailing backward from eye!
    ctx.strokeStyle = "rgba(125, 211, 252, 0.85)";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(9, -11.5);
    ctx.quadraticCurveTo(-4, -14, -15, -10);
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }
}
