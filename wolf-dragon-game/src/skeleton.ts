// ============================================================================
// SILVERFANG AAA ENGINE — 2D SKELETAL KINEMATICS, 2-BONE IK & VERLET PHYSICS
// Real-time articulated animation primitives inspired by Spine2D / Vanillaware.
// ============================================================================

export interface Vec2 {
  x: number;
  y: number;
}

export interface IKResult {
  joint: Vec2;
  end: Vec2;
}

/**
 * Analytical 2-Bone Inverse Kinematics solver (Law of Cosines).
 * bendDir: +1 or -1 controls elbow/knee bend side in local facing-right space.
 */
export function solve2BoneIK(
  rootX: number,
  rootY: number,
  targetX: number,
  targetY: number,
  len1: number,
  len2: number,
  bendDir: 1 | -1
): IKResult {
  const dx = targetX - rootX;
  const dy = targetY - rootY;
  const rawDist = Math.hypot(dx, dy);
  const maxReach = Math.max(0.01, len1 + len2 - 0.5);
  const minReach = Math.abs(len1 - len2) + 0.5;
  const dist = Math.max(minReach, Math.min(maxReach, rawDist));

  const baseAng = Math.atan2(dy, dx);
  const cosA = (len1 * len1 + dist * dist - len2 * len2) / (2 * len1 * dist);
  const clampedCos = Math.max(-1, Math.min(1, cosA));
  const angA = Math.acos(clampedCos);
  const upperAng = baseAng + bendDir * angA;

  const jx = rootX + Math.cos(upperAng) * len1;
  const jy = rootY + Math.sin(upperAng) * len1;

  // Reach actual end point along clamped distance
  const scale = rawDist > 0.001 ? dist / rawDist : 1;
  const ex = rootX + dx * scale;
  const ey = rootY + dy * scale;

  return {
    joint: { x: jx, y: jy },
    end: { x: ex, y: ey },
  };
}

export interface VerletNode {
  x: number;
  y: number;
  ox: number;
  oy: number;
}

/**
 * Multi-segment Verlet chain for secondary motion (Wolf tail, waist sashes, hand wraps, demon capes).
 */
export class VerletChain {
  public nodes: VerletNode[];
  public segLen: number;
  public damping: number;
  public gravity: number;

  constructor(count: number, segLen: number, x = 0, y = 0, damping = 0.88, gravity = 320) {
    this.segLen = segLen;
    this.damping = damping;
    this.gravity = gravity;
    this.nodes = Array.from({ length: count }, (_, i) => ({
      x: x - i * segLen,
      y,
      ox: x - i * segLen,
      oy: y,
    }));
  }

  public reset(x: number, y: number, dirX = -1, dirY = 0) {
    for (let i = 0; i < this.nodes.length; i++) {
      const nx = x + dirX * i * this.segLen;
      const ny = y + dirY * i * this.segLen;
      this.nodes[i].x = nx;
      this.nodes[i].y = ny;
      this.nodes[i].ox = nx;
      this.nodes[i].oy = ny;
    }
  }

  public step(
    anchorX: number,
    anchorY: number,
    dt: number,
    windX: number,
    windY: number,
    floorY?: number
  ) {
    const dt2 = dt * dt;
    this.nodes[0].x = anchorX;
    this.nodes[0].y = anchorY;
    this.nodes[0].ox = anchorX;
    this.nodes[0].oy = anchorY;

    for (let i = 1; i < this.nodes.length; i++) {
      const n = this.nodes[i];
      const vx = (n.x - n.ox) * this.damping;
      const vy = (n.y - n.oy) * this.damping;
      n.ox = n.x;
      n.oy = n.y;
      n.x += vx + windX * dt2;
      n.y += vy + (this.gravity + windY) * dt2;
      if (floorY !== undefined && n.y > floorY) {
        n.y = floorY;
      }
    }

    // Distance constraints (3 relaxation iterations for silky inextensible fabric/tail)
    for (let iter = 0; iter < 3; iter++) {
      this.nodes[0].x = anchorX;
      this.nodes[0].y = anchorY;
      for (let i = 1; i < this.nodes.length; i++) {
        const prev = this.nodes[i - 1];
        const cur = this.nodes[i];
        const dx = cur.x - prev.x;
        const dy = cur.y - prev.y;
        const d = Math.hypot(dx, dy) || 0.0001;
        const diff = (d - this.segLen) / d;
        if (i === 1) {
          cur.x -= dx * diff;
          cur.y -= dy * diff;
        } else {
          prev.x += dx * diff * 0.22;
          prev.y += dy * diff * 0.22;
          cur.x -= dx * diff * 0.78;
          cur.y -= dy * diff * 0.78;
        }
      }
    }
  }
}

/**
 * Draws a tapered, anatomically sculpted anime cel-shaded limb between two points
 * with moonlight rim highlight + crisp ink outline (Guilty Gear / Solo Leveling aesthetic).
 */
export function drawSculptedLimb(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  r0: number,
  r1: number,
  bulge: number,
  cShadow: string,
  cMid: string,
  cRim: string,
  outline = "#09101f"
) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy);
  if (len < 1) return;
  const ang = Math.atan2(dy, dx);

  ctx.save();
  ctx.translate(x0, y0);
  ctx.rotate(ang);

  const midX = len * 0.44;
  const rMidTop = (r0 + r1) * 0.5 + bulge;
  const rMidBot = (r0 + r1) * 0.5 + bulge * 0.45;

  const grad = ctx.createLinearGradient(0, -rMidTop, 0, rMidBot);
  grad.addColorStop(0, cRim);
  grad.addColorStop(0.28, cMid);
  grad.addColorStop(0.76, cShadow);
  grad.addColorStop(1, "#121a2d");

  ctx.beginPath();
  ctx.moveTo(0, -r0);
  ctx.quadraticCurveTo(midX, -rMidTop, len, -r1);
  ctx.arc(len, 0, r1, -Math.PI * 0.5, Math.PI * 0.5);
  ctx.quadraticCurveTo(midX, rMidBot, 0, r0);
  ctx.arc(0, 0, r0, Math.PI * 0.5, -Math.PI * 0.5);
  ctx.closePath();

  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = outline;
  ctx.lineWidth = 2.1;
  ctx.lineJoin = "round";
  ctx.stroke();

  // Crisp top moonlight specular rim edge
  ctx.beginPath();
  ctx.moveTo(len * 0.08, -r0 * 0.72);
  ctx.quadraticCurveTo(midX, -rMidTop * 0.76, len * 0.88, -r1 * 0.65);
  ctx.strokeStyle = "rgba(224, 242, 254, 0.36)";
  ctx.lineWidth = 1.4;
  ctx.stroke();

  ctx.restore();
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
