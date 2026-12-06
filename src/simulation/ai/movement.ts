import { RULES } from "../../domain/match/rules";
import { DEG } from "../../shared/math";
import {
  addScaled,
  anyPerpendicular,
  cross,
  distance,
  dot,
  type MutVec3,
  normalize,
  rotateAroundAxis,
  sub,
  type Vec3,
} from "../../shared/vec3";
import { computeEdgesFrom, type GoalKind, type NavEdge } from "../navigation/graph";
import type { AthleteRuntime, SimContext } from "../engine/state";

/** 現在のアンカーから到達できる辺（ノード上なら事前計算、任意の面なら都度計算してキャッシュ）。 */
export function localEdges(ctx: SimContext, a: AthleteRuntime): readonly NavEdge[] {
  const loco = a.loco;
  if (loco.type !== "anchored") return [];
  if (loco.nodeId !== null) return ctx.graph.adjacency[loco.nodeId]!;
  if (!loco.edges) loco.edges = computeEdgesFrom(ctx.geo, ctx.graph.nodes, loco.pos, loco.normal);
  return loco.edges;
}

/** 目標フィールドに対する現在地からの所要時間（秒）。 */
export function costToGoal(ctx: SimContext, a: AthleteRuntime, kind: GoalKind): number {
  const field = ctx.graph.fields[a.team][kind];
  const loco = a.loco;
  if (loco.type === "disabled") return Number.POSITIVE_INFINITY;
  if (loco.type === "inFlight") {
    if (loco.targetNode === null) return Number.POSITIVE_INFINITY;
    const remaining = distance(a.pos, ctx.graph.nodes[loco.targetNode]!.pos) / Math.max(1, Math.hypot(...a.vel));
    return remaining + field[loco.targetNode]!;
  }
  if (loco.nodeId !== null) return field[loco.nodeId]!;
  let best = Number.POSITIVE_INFINITY;
  for (const e of localEdges(ctx, a)) {
    const c = e.time + field[e.to]!;
    if (c < best) best = c;
  }
  return best;
}

/** 方向ベクトルに角度誤差（標準偏差 sigmaDeg）を与える。 */
export function perturbDirection(dir: Vec3, sigmaDeg: number, rng: { normal(): number }): MutVec3 {
  const d = normalize(dir);
  if (sigmaDeg <= 0) return d;
  const p1 = anyPerpendicular(d);
  const p2 = normalize(cross(d, p1));
  const a1 = rng.normal() * sigmaDeg * DEG;
  const a2 = rng.normal() * sigmaDeg * DEG;
  let out = rotateAroundAxis(d, p1, a1);
  out = rotateAroundAxis(out, p2, a2);
  return normalize(out);
}

export type KickResult = Readonly<{ velocity: MutVec3; speed: number }>;

/**
 * キックによる速度変更。接触中（アンカー）のみ可能。
 * 通常は脚、両脚ロック時は弱い腕の押し出し。速度・方向誤差は能力と部位状態で決まる。
 */
export function computeKick(a: AthleteRuntime, target: Vec3): KickResult | null {
  if (a.loco.type !== "anchored" || a.disabled) return null;
  const legs = a.usableLegs;
  const arms = a.usableArms;
  if (legs === 0 && arms === 0) return null;
  let speedMult = 1;
  let errMult = 1;
  if (legs === 1) {
    speedMult = 0.8;
    errMult = 1.5;
  } else if (legs === 0) {
    speedMult = 0.45;
    errMult = 2.2;
  }
  const fatigueMult = 1 - 0.25 * a.fatigue;
  const speed = Math.min(RULES.maxSpeed, Math.max(1.2, a.params.kickSpeed * speedMult * fatigueMult));
  const normal = a.loco.normal;
  let dir = perturbDirection(sub(target, a.pos), a.params.kickErrorDeg * errMult, a.rng);
  // 面から離れる方向にしか蹴り出せない
  const dn = dot(dir, normal);
  if (dn < 0.05) dir = normalize(addScaled(dir, normal, 0.05 - dn));
  return { velocity: [dir[0] * speed, dir[1] * speed, dir[2] * speed], speed };
}
