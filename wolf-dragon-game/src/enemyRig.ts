// ============================================================================
// SILVERFANG — 3 DISTINCT ARTICULATED SHADOW DEMON ARCHETYPE RIGS
// 1. Ám Ảnh Kiếm Quỷ (Agile Dual-Blade Assassin)
// 2. Thiết Giáp Ma Quỷ (Armored Great-Cleaver Juggernaut)
// 3. HẮC ÁM MA VƯƠNG (Winged Abyssal Demon Lord Boss w/ Crimson Greatsword)
// ============================================================================

import { drawSculptedLimb, solve2BoneIK } from "./skeleton";
import demonHeadUrl from "./assets/demon-head.png";

const imgDemonHead = new Image();
imgDemonHead.src = demonHeadUrl;

export type EnemyKind = "raider" | "brute" | "boss";

export interface EnemyRenderParams {
  kind: EnemyKind;
  x: number;
  y: number;
  vx: number;
  facing: 1 | -1;
  scale: number;
  stridePhase: number;
  attackState: "chase" | "windup" | "strike" | "recover";
  attackPattern: "slash" | "slam" | "runes";
  windFrac: number; // 0..1 progress through windup
  stunTimer: number;
  hitFlash: number;
  squashX: number;
  squashY: number;
  enraged: boolean;
  dead: boolean;
  deathTimer: number;
  time: number;
}

export function drawArticulatedEnemy(ctx: CanvasRenderingContext2D, e: EnemyRenderParams) {
  const isBoss = e.kind === "boss";
  const isBrute = e.kind === "brute";
  const isHit = e.hitFlash > 0.12;

  const armRim = isHit ? "#ffffff" : isBoss ? "#fda4af" : isBrute ? "#94a3b8" : "#64748b";
  const armMid = isHit ? "#ffe4e6" : isBoss ? "#2e1026" : isBrute ? "#1e293b" : "#181d2c";
  const armDark = isHit ? "#fda4af" : "#0a0c14";
  const runeGlow = e.enraged ? "#ff2e63" : "#f43f5e";
  const ink = "#04060c";

  // Procedural posture from state!
  const walking = !e.dead && e.stunTimer <= 0 && e.attackState === "chase" && Math.abs(e.vx) > 20;
  const s = walking ? Math.sin(e.stridePhase) : 0;
  const c = walking ? Math.cos(e.stridePhase) : 0;

  let pelvY = isBoss ? -102 : isBrute ? -88 : -82;
  let torsoTilt = isBrute ? 0.22 : 0.28;
  let handLX = 32;
  let handLY = -6;
  let handRX = 48;
  let handRY = -14;
  let bladeAng = 0.2;

  if (walking) {
    pelvY -= Math.abs(s) * (isBrute ? 6 : 9);
    torsoTilt += s * 0.05;
  }

  if (e.stunTimer > 0) {
    torsoTilt = -0.36;
    handLX = -18;
    handLY = -22;
    handRX = 12;
    handRY = 16;
  } else if (e.attackState === "windup") {
    const wf = Math.min(1, e.windFrac);
    if (e.attackPattern === "slam") {
      // Raise massive cleaver/greatsword high overhead!
      torsoTilt = -0.28 * wf;
      handLX = -10;
      handLY = -64 * wf;
      handRX = 6;
      handRY = -72 * wf;
      bladeAng = -1.75;
    } else if (e.attackPattern === "runes") {
      // Boss spreads arms summoning crimson shadow pillars!
      torsoTilt = -0.18;
      handLX = -44;
      handLY = -32;
      handRX = 48;
      handRY = -36;
      bladeAng = -1.2;
    } else {
      // Coiled back slash anticipation
      torsoTilt = -0.16 * wf;
      handLX = -34 * wf;
      handLY = -16;
      handRX = -26 * wf;
      handRY = -28;
      bladeAng = -2.2;
    }
  } else if (e.attackState === "strike") {
    if (e.attackPattern === "slam") {
      torsoTilt = 0.62;
      handLX = 56;
      handLY = 46;
      handRX = 62;
      handRY = 52;
      bladeAng = 0.95;
    } else {
      torsoTilt = 0.5;
      handLX = 74;
      handLY = -10;
      handRX = 82;
      handRY = -4;
      bladeAng = 0.15;
    }
  }

  // Readable Crimson Wind-up Telegraph Aura + 4-Point Parry Glint Star `✦`!
  if (!e.dead && e.attackState === "windup") {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const tg = ctx.createRadialGradient(e.x, e.y - 96 * e.scale, 10, e.x, e.y - 96 * e.scale, 118 * e.scale);
    tg.addColorStop(0, `rgba(251, 113, 133, ${(0.34 + e.windFrac * 0.36).toFixed(2)})`);
    tg.addColorStop(0.55, "rgba(244, 63, 94, 0.2)");
    tg.addColorStop(1, "rgba(244, 63, 94, 0)");
    ctx.fillStyle = tg;
    ctx.beginPath();
    ctx.arc(e.x, e.y - 96 * e.scale, 118 * e.scale, 0, Math.PI * 2);
    ctx.fill();

    // Sharp Sekiro/Hades Parry Timing Glint Star!
    const gx = e.x + e.facing * 22 * e.scale;
    const gy = e.y - 152 * e.scale;
    const sr = (15 + e.windFrac * 26) * e.scale;
    ctx.fillStyle = e.windFrac > 0.62 ? "#ffffff" : "#fda4af";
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

  ctx.save();
  ctx.translate(e.x, e.y);
  if (e.dead) {
    ctx.globalAlpha = Math.max(0, e.deathTimer / 0.62);
    ctx.rotate(-e.facing * 0.55 * (1 - e.deathTimer / 0.62));
  }
  ctx.scale(e.facing * e.scale * e.squashX, e.scale * e.squashY);

  // Boss Enraged Crimson Aura + Flapping Tattered Spectral Wings!
  if (isBoss) {
    drawBossWings(ctx, 0, pelvY - 46, e.time, e.enraged, runeGlow);
  }

  const torsoLen = isBoss ? 64 : isBrute ? 58 : 50;
  const shX = Math.sin(torsoTilt) * torsoLen;
  const shY = pelvY - Math.cos(torsoTilt) * torsoLen;

  const footLX = walking ? s * 42 : -32;
  const footLY = walking ? -Math.max(0, c) * 24 : 0;
  const footRX = walking ? -s * 42 : 32;
  const footRY = walking ? -Math.max(0, -c) * 24 : 0;

  const legL = solve2BoneIK(-9, pelvY + 6, footLX, footLY - 8, 44, 42, -1);
  const legR = solve2BoneIK(9, pelvY + 6, footRX, footRY - 8, 44, 42, -1);
  const armL = solve2BoneIK(shX - 10, shY + 6, shX - 10 + handLX, shY + 6 + handLY, 32, 31, 1);
  const armR = solve2BoneIK(shX + 10, shY + 6, shX + 10 + handRX, shY + 6 + handRY, 32, 31, 1);

  // Far Arm + Back Dagger (Assassin)
  drawSculptedLimb(ctx, shX - 10, shY + 6, armL.joint.x, armL.joint.y, isBrute ? 15 : 11, 9, 3, armDark, armMid, armRim, ink);
  drawSculptedLimb(ctx, armL.joint.x, armL.joint.y, armL.end.x, armL.end.y, 10, 7.5, 2, armDark, armMid, armRim, ink);
  if (e.kind === "raider") {
    drawCrimsonBlade(ctx, armL.end.x, armL.end.y, bladeAng + 0.15, 44, 7, runeGlow);
  }

  // Far Leg
  drawSculptedLimb(ctx, -9, pelvY + 6, legL.joint.x, legL.joint.y, isBrute ? 15 : 12, 10, 3, armDark, armMid, armRim, ink);
  drawSculptedLimb(ctx, legL.joint.x, legL.joint.y, legL.end.x, legL.end.y, 10, 7, 2, armDark, armMid, armRim, ink);

  // Armored Demon Torso + Spiked Pauldrons + Glowing Crimson Runes
  ctx.save();
  ctx.translate(0, pelvY);
  ctx.rotate(torsoTilt);
  const wTop = isBoss ? 34 : isBrute ? 33 : 22;
  const wBot = isBoss ? 20 : isBrute ? 22 : 14;
  ctx.fillStyle = armMid;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(-wBot, 6);
  ctx.lineTo(-wTop, -torsoLen);
  ctx.lineTo(wTop, -torsoLen);
  ctx.lineTo(wBot, 6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Glowing Crimson Rune Core on Chestplate
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.strokeStyle = runeGlow;
  ctx.lineWidth = isBoss ? 2.8 : 2;
  ctx.beginPath();
  ctx.moveTo(-wTop * 0.45, -torsoLen + 14);
  ctx.lineTo(0, -torsoLen + 30);
  ctx.lineTo(wTop * 0.45, -torsoLen + 14);
  ctx.moveTo(0, -torsoLen + 30);
  ctx.lineTo(0, -10);
  ctx.stroke();
  ctx.restore();

  // Spiked Obsidian Shoulder Pauldron
  ctx.fillStyle = armDark;
  ctx.strokeStyle = armRim;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-wTop - 10, -torsoLen + 8);
  ctx.lineTo(-wTop - 18, -torsoLen - 14);
  ctx.lineTo(-wTop + 12, -torsoLen - 4);
  ctx.lineTo(-wTop + 10, -torsoLen + 14);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Tattered War Tasset Skirt
  ctx.fillStyle = "#160d1c";
  ctx.strokeStyle = ink;
  ctx.beginPath();
  ctx.moveTo(-wBot - 4, 2);
  ctx.lineTo(wBot + 4, 2);
  ctx.lineTo(wBot + 10, 34);
  ctx.lineTo(2, 24);
  ctx.lineTo(-6, 36);
  ctx.lineTo(-wBot - 8, 28);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Near Leg
  drawSculptedLimb(ctx, 9, pelvY + 6, legR.joint.x, legR.joint.y, isBrute ? 15 : 12, 10, 3, armDark, armMid, armRim, ink);
  drawSculptedLimb(ctx, legR.joint.x, legR.joint.y, legR.end.x, legR.end.y, 10, 7, 2, armDark, armMid, armRim, ink);

  // Horned Demon Head — mounts AAA Hand-Painted Demon Skull on Boss & Juggernaut!
  const hx = shX + Math.sin(torsoTilt) * 14;
  const hy = shY - Math.cos(torsoTilt) * 14;
  if ((isBoss || isBrute) && imgDemonHead.complete && imgDemonHead.naturalWidth > 0) {
    ctx.save();
    ctx.translate(hx, hy);
    ctx.scale(-1, 1); // demon-head.png natively faces LEFT -> flip into right-facing local space!
    const dw = isBoss ? 86 : 74;
    const dh = dw * (imgDemonHead.naturalHeight / imgDemonHead.naturalWidth);
    ctx.drawImage(imgDemonHead, -dw * 0.52, -dh + 18, dw, dh);
    ctx.restore();
  } else {
    ctx.save();
    ctx.translate(hx, hy);
    // Swept Demon Horns
    ctx.fillStyle = "#090b12";
    ctx.strokeStyle = armRim;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-4, -14);
    ctx.quadraticCurveTo(-24, -36, -18, -38);
    ctx.quadraticCurveTo(-10, -28, 4, -14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(4, -15);
    ctx.quadraticCurveTo(18, -36, 22, -36);
    ctx.quadraticCurveTo(12, -26, 12, -12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Armored Skull / Helm
    ctx.fillStyle = armMid;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-14, -14);
    ctx.lineTo(14, -16);
    ctx.lineTo(18, -2);
    ctx.lineTo(12, 10);
    ctx.lineTo(-10, 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Burning Crimson Demon Eyes
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const eg = ctx.createRadialGradient(9, -4, 1, 9, -4, 14);
    eg.addColorStop(0, "#ffffff");
    eg.addColorStop(0.35, runeGlow);
    eg.addColorStop(1, "rgba(244, 63, 94, 0)");
    ctx.fillStyle = eg;
    ctx.beginPath();
    ctx.arc(9, -4, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffe4e6";
    ctx.beginPath();
    ctx.moveTo(4, -6);
    ctx.lineTo(14, -4.5);
    ctx.lineTo(11, -1.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.restore();
  }

  // Near Arm + Primary Weapon (Dual Blade / Great-Cleaver / Boss Greatsword!)
  drawSculptedLimb(ctx, shX + 10, shY + 6, armR.joint.x, armR.joint.y, isBrute ? 16 : 12, 10, 3.5, armDark, armMid, armRim, ink);
  drawSculptedLimb(ctx, armR.joint.x, armR.joint.y, armR.end.x, armR.end.y, 11, 8, 2.5, armDark, armMid, armRim, ink);

  if (isBoss) {
    drawCrimsonBlade(ctx, armR.end.x, armR.end.y, bladeAng, 112, 16, runeGlow);
  } else if (isBrute) {
    drawCrimsonBlade(ctx, armR.end.x, armR.end.y, bladeAng, 86, 20, runeGlow);
  } else {
    drawCrimsonBlade(ctx, armR.end.x, armR.end.y, bladeAng, 52, 8, runeGlow);
  }

  ctx.restore();
}

function drawBossWings(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  time: number,
  enraged: boolean,
  glow: string
) {
  const flap = Math.sin(time * (enraged ? 6.5 : 3.6)) * 0.24;
  ctx.save();
  ctx.translate(x - 10, y);
  for (const dir of [-1, 1]) {
    ctx.save();
    ctx.rotate(dir * (0.45 + flap) - 0.55);
    const wg = ctx.createLinearGradient(0, 0, -110, -70);
    wg.addColorStop(0, "rgba(28, 8, 24, 0.92)");
    wg.addColorStop(0.65, enraged ? "rgba(190, 18, 60, 0.65)" : "rgba(120, 16, 48, 0.5)");
    wg.addColorStop(1, "rgba(244, 63, 94, 0)");
    ctx.fillStyle = wg;
    ctx.strokeStyle = glow;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(-55, -82, -118, -62);
    ctx.lineTo(-92, -22);
    ctx.lineTo(-104, 10);
    ctx.lineTo(-54, 14);
    ctx.lineTo(-42, 34);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

function drawCrimsonBlade(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  len: number,
  width: number,
  glow: string
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  // Outer crimson energy edge
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.strokeStyle = glow;
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.moveTo(6, -width * 0.45);
  ctx.lineTo(len, 0);
  ctx.lineTo(6, width * 0.45);
  ctx.stroke();
  ctx.restore();

  // Obsidian Blade Core
  const bg = ctx.createLinearGradient(0, -width * 0.5, len, width * 0.5);
  bg.addColorStop(0, "#1e1b2e");
  bg.addColorStop(0.65, "#4c0519");
  bg.addColorStop(1, "#fda4af");
  ctx.fillStyle = bg;
  ctx.strokeStyle = "#ffe4e6";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-8, -3);
  ctx.lineTo(6, -width * 0.55);
  ctx.lineTo(len, 0);
  ctx.lineTo(6, width * 0.55);
  ctx.lineTo(-8, 3);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}
