import { RULES, secToTicks, TICK_DT } from "../../domain/match/rules";
import { clamp } from "../../shared/math";
import { angleBetween, distance, lerp, type MutVec3, sub } from "../../shared/vec3";
import type { AthleteRuntime, Observation, SimContext, TeamRuntime } from "../engine/state";

export const VIEW_RANGE = 50;
export const FOV_HALF_ANGLE = (100 * Math.PI) / 180;
export const PROXIMITY_SENSE = 6;
/** これより古い記憶は行動判断に使わない */
export const MEMORY_TTL_SEC = 8;

/** 選手の目の位置（射撃・観測の起点）。 */
export function eyePos(a: AthleteRuntime): MutVec3 {
  return [a.pos[0] + a.up[0] * 0.45, a.pos[1] + a.up[1] * 0.45, a.pos[2] + a.up[2] * 0.45];
}

/**
 * 観測：視界・射線（静的ジオメトリ）を満たす敵のみ、能力に応じた誤差付きで観測する。
 * 観測結果は反応遅延の後に行動判断へ反映される（pending）。
 * 遮蔽された敵の真の位置は読まない。
 */
export function perceive(ctx: SimContext, a: AthleteRuntime): void {
  if (a.disabled) return;
  const eye = eyePos(a);
  const reactionTicks = secToTicks(a.params.reactionSec * (1 + 0.3 * a.fatigue));
  for (const e of ctx.athletes) {
    if (e.team === a.team) continue;
    const d = distance(eye, e.pos);
    if (d > VIEW_RANGE) continue;
    const near = d <= PROXIMITY_SENSE || (a.mods.nearObserveRadius > 0 && d <= a.mods.nearObserveRadius);
    if (!near && angleBetween(a.facing, sub(e.pos, eye)) > FOV_HALF_ANGLE) continue;
    if (!ctx.geo.lineOfSight(eye, e.pos)) continue;
    const nearMult = a.mods.nearObserveRadius > 0 && d <= a.mods.nearObserveRadius ? a.mods.nearObserveMult : 1;
    const posSigma = d * a.params.obsPosNoise * nearMult;
    const velSigma = e.anchored || e.disabled ? 0.02 : a.params.obsVelNoise * nearMult;
    const obs: Observation = {
      idx: e.idx,
      pos: [
        e.pos[0] + a.rng.normal() * posSigma,
        e.pos[1] + a.rng.normal() * posSigma,
        e.pos[2] + a.rng.normal() * posSigma,
      ],
      vel: [
        e.vel[0] + a.rng.normal() * velSigma,
        e.vel[1] + a.rng.normal() * velSigma,
        e.vel[2] + a.rng.normal() * velSigma,
      ],
      tick: ctx.tick,
      disabled: e.disabled,
      locks: e.locks,
      anchored: e.anchored,
    };
    if (obs.anchored) {
      obs.vel = [0, 0, 0];
      // 静止した対象を観測し続けると推定が安定する（前回観測との平均化）
      const prev = a.memory[e.idx];
      if (prev && prev.anchored && ctx.tick - prev.tick < secToTicks(1.5) && distance(prev.pos, obs.pos) < 1.5) {
        obs.pos = lerp(prev.pos, obs.pos, 0.4);
      }
    }
    a.pending.push({ ...obs, availableAt: ctx.tick + reactionTicks });
  }
}

/** 反応遅延を経た観測を記憶へ反映する。 */
export function promotePending(ctx: SimContext, a: AthleteRuntime): void {
  if (a.pending.length === 0) return;
  const keep: typeof a.pending = [];
  for (const p of a.pending) {
    if (p.availableAt > ctx.tick) {
      keep.push(p);
      continue;
    }
    const cur = a.memory[p.idx];
    if (!cur || cur.tick < p.tick) {
      a.memory[p.idx] = {
        idx: p.idx,
        pos: p.pos,
        vel: p.vel,
        tick: p.tick,
        disabled: p.disabled,
        locks: p.locks,
        anchored: p.anchored,
      };
    }
  }
  a.pending = keep;
}

export function shareDelayTicks(ctx: SimContext, team: TeamRuntime): number {
  const cap = ctx.athletes[team.captainIdx]!;
  if (cap.disabled) return secToTicks(1.0);
  return secToTicks((0.6 - 0.45 * cap.params.leadership) * cap.mods.commandDelayMult);
}

/** 味方共有：各選手の記憶をチームボードへ送り、遅延後に全員へ配る。 */
export function exchangeTeamInfo(ctx: SimContext, team: TeamRuntime): void {
  const delay = shareDelayTicks(ctx, team);
  for (const idx of team.members) {
    const a = ctx.athletes[idx]!;
    if (a.disabled) continue;
    for (const obs of a.memory) {
      if (!obs) continue;
      if (a.sharedTick[obs.idx]! >= obs.tick) continue;
      a.sharedTick[obs.idx] = obs.tick;
      team.boardQueue.push({ ...obs, availableAt: ctx.tick + delay });
    }
  }
  const keep: typeof team.boardQueue = [];
  for (const q of team.boardQueue) {
    if (q.availableAt > ctx.tick) {
      keep.push(q);
      continue;
    }
    const cur = team.board[q.idx];
    if (!cur || cur.tick < q.tick) team.board[q.idx] = q;
  }
  team.boardQueue = keep;
  for (const idx of team.members) {
    const a = ctx.athletes[idx]!;
    if (a.disabled) continue;
    for (const obs of team.board) {
      if (!obs) continue;
      const cur = a.memory[obs.idx];
      if (!cur || cur.tick < obs.tick) {
        a.memory[obs.idx] = obs;
        a.sharedTick[obs.idx] = Math.max(a.sharedTick[obs.idx]!, obs.tick);
      }
    }
  }
}

/** 記憶から現在位置を推定（無重力なので等速直線外挿）。 */
export function estimatePos(obs: Observation, tick: number): MutVec3 {
  const dt = (tick - obs.tick) * TICK_DT;
  const hx = RULES.court.x / 2 - RULES.bodyRadius;
  const hy = RULES.court.y / 2 - RULES.bodyRadius;
  const hz = RULES.court.z / 2 - RULES.bodyRadius;
  return [
    clamp(obs.pos[0] + obs.vel[0] * dt, -hx, hx),
    clamp(obs.pos[1] + obs.vel[1] * dt, -hy, hy),
    clamp(obs.pos[2] + obs.vel[2] * dt, -hz, hz),
  ];
}

export type KnownEnemy = Readonly<{ idx: number; pos: MutVec3; age: number; obs: Observation }>;

/** 行動判断に使える既知の敵（記憶の鮮度内・行動可能と認識しているもの）。 */
export function knownEnemies(ctx: SimContext, a: AthleteRuntime, includeDisabled = false): KnownEnemy[] {
  const out: KnownEnemy[] = [];
  const ttl = secToTicks(MEMORY_TTL_SEC);
  for (const obs of a.memory) {
    if (!obs) continue;
    if (!includeDisabled && obs.disabled) continue;
    const age = ctx.tick - obs.tick;
    if (age > ttl) continue;
    out.push({ idx: obs.idx, pos: estimatePos(obs, ctx.tick), age, obs });
  }
  return out;
}
