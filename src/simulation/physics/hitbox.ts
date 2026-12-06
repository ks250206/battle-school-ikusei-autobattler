import type { Limb } from "../../domain/match/types";
import { addScaled, cross, dot, type MutVec3, normalize, sub, type Vec3 } from "../../shared/vec3";

/** 射撃用の部位判定（物理本体とは分離した専用幾何判定）。 */
export type BodyFrame = Readonly<{ center: Vec3; facing: Vec3; up: Vec3 }>;

type Capsule = Readonly<{ limb: Limb; a: MutVec3; b: MutVec3; radius: number }>;

/**
 * 部位の大きさ。胴体ロックは即座に行動不能になるため、胴体が当たりやすすぎると
 * 段階的な機能低下が起きずに撃ち合いだけで決着する。バランス計測（scripts/balanceSuite.ts）で
 * ロックの内訳が胴体3〜4割程度になるよう調整している。
 */
export const HITBOX = {
  torsoHalf: 0.2,
  torsoRadius: 0.17,
  headOffset: 0.48,
  headRadius: 0.11,
  armRadius: 0.115,
  legRadius: 0.135,
} as const;

/** 部位カプセルを世界座標で返す。 */
export function limbCapsules(frame: BodyFrame): Capsule[] {
  const { center: c, facing: f, up: u } = frame;
  const r = normalize(cross(f, u), [0, 1, 0]);
  const p = (du: number, dr: number, df: number): MutVec3 => [
    c[0] + u[0] * du + r[0] * dr + f[0] * df,
    c[1] + u[1] * du + r[1] * dr + f[1] * df,
    c[2] + u[2] * du + r[2] * dr + f[2] * df,
  ];
  return [
    { limb: "torso", a: p(-HITBOX.torsoHalf, 0, 0), b: p(HITBOX.torsoHalf, 0, 0), radius: HITBOX.torsoRadius },
    { limb: "torso", a: p(HITBOX.headOffset, 0, 0), b: p(HITBOX.headOffset, 0, 0), radius: HITBOX.headRadius },
    { limb: "rightArm", a: p(0.28, 0.32, 0), b: p(-0.2, 0.4, 0.15), radius: HITBOX.armRadius },
    { limb: "leftArm", a: p(0.28, -0.32, 0), b: p(-0.2, -0.4, 0.15), radius: HITBOX.armRadius },
    { limb: "rightLeg", a: p(-0.3, 0.13, 0.05), b: p(-0.95, 0.18, 0.1), radius: HITBOX.legRadius },
    { limb: "leftLeg", a: p(-0.3, -0.13, 0.05), b: p(-0.95, -0.18, 0.1), radius: HITBOX.legRadius },
  ];
}

/** 半直線とカプセルの交差距離（iq の capIntersect）。交差なしは -1。 */
export function rayCapsule(ro: Vec3, rd: Vec3, pa: Vec3, pb: Vec3, ra: number): number {
  const ba = sub(pb, pa);
  const oa = sub(ro, pa);
  const baba = dot(ba, ba);
  if (baba < 1e-12) return raySphere(ro, rd, pa, ra);
  const bard = dot(ba, rd);
  const baoa = dot(ba, oa);
  const rdoa = dot(rd, oa);
  const oaoa = dot(oa, oa);
  const a = baba - bard * bard;
  const b = baba * rdoa - baoa * bard;
  const c = baba * oaoa - baoa * baoa - ra * ra * baba;
  const h = b * b - a * c;
  if (a > 1e-9 && h >= 0) {
    const t = (-b - Math.sqrt(h)) / a;
    const y = baoa + t * bard;
    if (y > 0 && y < baba && t >= 0) return t;
  }
  // 端の球
  const t1 = raySphere(ro, rd, pa, ra);
  const t2 = raySphere(ro, rd, pb, ra);
  if (t1 < 0) return t2;
  if (t2 < 0) return t1;
  return Math.min(t1, t2);
}

export function raySphere(ro: Vec3, rd: Vec3, center: Vec3, radius: number): number {
  const oc = sub(ro, center);
  const b = dot(oc, rd);
  const c = dot(oc, oc) - radius * radius;
  const h = b * b - c;
  if (h < 0) return -1;
  const sq = Math.sqrt(h);
  const t = -b - sq;
  if (t >= 0) return t;
  const t2 = -b + sq;
  return t2 >= 0 ? 0 : -1;
}

export type LimbHit = Readonly<{ limb: Limb; dist: number }>;

/** 半直線と選手の部位判定。最初に当たった部位。 */
export function rayAthlete(ro: Vec3, rd: Vec3, maxDist: number, frame: BodyFrame): LimbHit | null {
  // 粗い判定：中心からの距離
  const toC = sub(frame.center, ro);
  const along = dot(toC, rd);
  if (along < -1.2 || along > maxDist + 1.2) return null;
  const closest = addScaled(ro, rd, along);
  const dx = closest[0] - frame.center[0];
  const dy = closest[1] - frame.center[1];
  const dz = closest[2] - frame.center[2];
  if (dx * dx + dy * dy + dz * dz > 1.3 * 1.3) return null;
  let best: LimbHit | null = null;
  for (const cap of limbCapsules(frame)) {
    const t = rayCapsule(ro, rd, cap.a, cap.b, cap.radius);
    if (t >= 0 && t <= maxDist && (!best || t < best.dist)) best = { limb: cap.limb, dist: t };
  }
  return best;
}
