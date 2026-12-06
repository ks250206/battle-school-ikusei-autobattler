import type { Role } from "../../domain/athlete/types";
import { secToTicks } from "../../domain/match/rules";
import { otherTeam, type TeamId } from "../../domain/match/types";
import type { Situation, TacticMode } from "../../domain/team/tactics";
import { clamp, clamp01 } from "../../shared/math";
import { distance } from "../../shared/vec3";
import type { GoalKind } from "../navigation/graph";
import { type AthleteRuntime, type SimContext, type Task, TASKS, type TeamRuntime } from "../engine/state";
import { costToGoal } from "./movement";
import { knownEnemies } from "./perception";

const ROLE_TASK_AFFINITY: Readonly<Record<Role, Readonly<Record<Task, number>>>> = {
  runner: { panelA: 0.55, panelB: 0.55, cross: 1.0 },
  attacker: { panelA: 0.35, panelB: 0.35, cross: 0.4 },
  defender: { panelA: 0.05, panelB: 0.05, cross: 0.05 },
  supporter: { panelA: 1.0, panelB: 1.0, cross: 0.45 },
  scout: { panelA: 0.5, panelB: 0.5, cross: 0.6 },
};

/** 自陣パネル・ゲートからこの距離以内に敵を認識すると警戒状態 */
export const ALERT_RADIUS = 12;
/** 自陣ゲートからこの距離以内に敵がこの人数以上いると警戒状態（押し込まれている） */
export const PRESSURE_RADIUS = 25;
export const PRESSURE_COUNT = 3;

export const TASK_FIELD: Readonly<Record<Task, GoalKind>> = {
  panelA: "panelA",
  panelB: "panelB",
  cross: "stage",
};

export function assignIntervalTicks(ctx: SimContext, team: TeamRuntime): number {
  const cap = ctx.athletes[team.captainIdx]!;
  if (cap.disabled) return secToTicks(2.0);
  return Math.max(6, secToTicks((1.2 - 0.8 * cap.params.leadership) * cap.mods.commandIntervalMult));
}

function activeCount(ctx: SimContext, team: TeamId): number {
  return ctx.teams[team].members.filter((i) => !ctx.athletes[i]!.disabled).length;
}

/** 状況判定（スコアボード相当の公開情報で判断）。 */
export function evaluateSituation(ctx: SimContext, team: TeamRuntime): Situation {
  const remaining = ctx.durationTicks - ctx.tick;
  if (remaining < secToTicks(40)) return "endgame";
  const own = activeCount(ctx, team.id);
  const enemy = activeCount(ctx, otherTeam(team.id));
  // 人数差と、時間切れ判定に使う最大起動進捗の差で判断する。
  // 自陣ゲートへの攻撃は一時的な脅威なので警戒（守備への帰還）で扱い、ここでは「劣勢」に数えない
  // （劣勢→攻撃的モードへの切替で守備が手薄になるのを防ぐ）。
  let score = own - enemy;
  const enemyTeam = ctx.teams[otherTeam(team.id)];
  if (team.maxProgressTicks > enemyTeam.maxProgressTicks) score += 1;
  else if (team.maxProgressTicks < enemyTeam.maxProgressTicks) score -= 1;
  if (score >= 2) return "ahead";
  if (score <= -2) return "behind";
  return "even";
}

function teamHasModeSwitch(ctx: SimContext, team: TeamRuntime): boolean {
  const cap = ctx.athletes[team.captainIdx]!;
  return !cap.disabled && cap.mods.modeSwitch;
}

/**
 * チーム協調：状況とモードを更新し、ゲート攻略の共有タスク（パネルA・パネルB・通過）を割り当てる。
 * 担当がロックされた場合は再割当する。キャプテンの統率力で更新間隔が変わる。
 */
export function coordinateTeam(ctx: SimContext, team: TeamRuntime): void {
  if (ctx.tick < team.nextAssignTick) return;
  team.nextAssignTick = ctx.tick + assignIntervalTicks(ctx, team);

  // 自陣パネルの脅威
  const ownGate = ctx.arena.gates[team.id];
  const ownGateRt = ctx.gates[team.id];
  // 起動進捗・開門は公開情報なので、敵を視認していなくても警戒できる
  team.gateUnderAttack = ownGateRt.progressTicks > 0 || ownGateRt.openTicksLeft > 0;
  team.alert = team.gateUnderAttack;
  const pressing = new Set<number>();
  for (const idx of team.members) {
    if (team.alert) break;
    const a = ctx.athletes[idx]!;
    if (a.disabled) continue;
    for (const e of knownEnemies(ctx, a)) {
      if (
        distance(e.pos, ownGate.panels.A.standPos) < ALERT_RADIUS ||
        distance(e.pos, ownGate.panels.B.standPos) < ALERT_RADIUS ||
        distance(e.pos, ownGate.center) < ALERT_RADIUS
      ) {
        team.alert = true;
        break;
      }
      if (distance(e.pos, ownGate.center) < PRESSURE_RADIUS) pressing.add(e.idx);
    }
    if (team.alert) break;
  }
  if (pressing.size >= PRESSURE_COUNT) team.alert = true;

  // 状況別モード。戦術革新を持つキャプテンなら即時、そうでなければ20秒に1回まで切り替える。
  const situation = evaluateSituation(ctx, team);
  team.situation = situation;
  const desired: TacticMode = team.tactics.modes[situation];
  const canSwitch = teamHasModeSwitch(ctx, team) || ctx.tick - team.modeChangedTick >= secToTicks(20);
  if (desired !== team.mode && canSwitch) {
    team.mode = desired;
    team.modeChangedTick = ctx.tick;
    ctx.recordModeChange(team.id, situation, desired);
  }

  assignTasks(ctx, team);
}

function wantsGateAttack(ctx: SimContext, team: TeamRuntime): boolean {
  const t = team.tactics;
  if (team.situation === "endgame") return true;
  if (team.mode === "gateRush" || team.mode === "aggressive") return true;
  if (team.mode === "defensive" || team.mode === "attrition") return t.gatePriority >= 55;
  // 試合開始直後は布陣を整えてから
  if (ctx.tick < secToTicks(3)) return t.gatePriority >= 50;
  return t.gatePriority >= 25;
}

function taskEligible(a: AthleteRuntime, task: Task): boolean {
  if (a.disabled) return false;
  if (task === "panelA" || task === "panelB") return a.usableArms > 0;
  return a.usableLegs > 0 || a.usableArms > 0;
}

function assignTasks(ctx: SimContext, team: TeamRuntime): void {
  const attack = wantsGateAttack(ctx, team);
  const enemyGate = ctx.gates[otherTeam(team.id)];
  const prev = { ...team.tasks };
  const next: Record<Task, number> = { panelA: -1, panelB: -1, cross: -1 };
  if (attack) {
    const candidates = team.members.map((i) => ctx.athletes[i]!).filter((a) => !a.disabled);
    const scores: { a: AthleteRuntime; task: Task; score: number }[] = [];
    for (const a of candidates) {
      for (const task of TASKS) {
        if (!taskEligible(a, task)) continue;
        // 開門中の起動者は通過できない
        if (task === "cross" && enemyGate.activators?.includes(a.idx)) continue;
        const eta = costToGoal(ctx, a, TASK_FIELD[task]);
        if (!Number.isFinite(eta)) continue;
        let s = ROLE_TASK_AFFINITY[a.role][task];
        s += (a.weights.gate / 100) * 0.5;
        s -= eta / 40;
        if (task === "cross") s += (a.athlete.stats.movement / 100) * 0.3;
        if (prev[task] === a.idx && a.taskComply) s += 0.6; // 継続性（指示に従っている場合のみ）
        // パネルA/Bの担当を飛行中に入れ替えない
        if (a.loco.type === "inFlight" && a.task && a.task !== task && task !== "cross" && a.task !== "cross") s -= 0.5;
        if (prev[task] === a.idx && !a.taskComply) s -= 0.3;
        // 戦術の連携度が低いと担当の固定が弱まる
        s += ((team.tactics.coordination - 50) / 100) * (prev[task] === a.idx ? 0.3 : 0);
        scores.push({ a, task, score: s });
      }
    }
    scores.sort((x, y) => y.score - x.score || x.a.idx - y.a.idx);
    const used = new Set<number>();
    for (const s of scores) {
      if (next[s.task] >= 0 || used.has(s.a.idx)) continue;
      next[s.task] = s.a.idx;
      used.add(s.a.idx);
    }
  }
  for (const task of TASKS) {
    if (next[task] !== prev[task]) {
      const prevIdx = prev[task];
      let reason = "初期割当";
      if (prevIdx >= 0) {
        const pa = ctx.athletes[prevIdx]!;
        if (pa.disabled) reason = "担当が胴体ロック";
        else if (!taskEligible(pa, task)) reason = "担当の腕がロック";
        else if (next[task] < 0) reason = "攻撃方針の変更";
        else reason = "到達予測で交代";
        team.reassignments++;
      } else if (next[task] < 0) continue;
      team.tasks[task] = next[task];
      team.taskSince[task] = ctx.tick;
      ctx.recordAssignment(team.id, task, next[task], prevIdx, reason);
    }
  }
  // 選手側の担当と遵守判定
  const cap = ctx.athletes[team.captainIdx]!;
  const ldr = cap.disabled ? 0 : cap.params.leadership;
  for (const idx of team.members) {
    const a = ctx.athletes[idx]!;
    const newTask = (TASKS.find((t) => team.tasks[t] === idx) ?? null) as Task | null;
    // 遵守は割当時に判定し、不遵守の選手だけ5秒ごとに再判定する（遵守した選手は担当中は維持）
    const reroll = newTask !== null && !a.taskComply && ctx.tick - a.complyRollTick >= secToTicks(5);
    if (newTask !== a.task || reroll) {
      const changed = newTask !== a.task;
      a.task = newTask;
      const autonomy = (a.personality.autonomy + a.mods.autonomyBias) / 100;
      const comply = clamp01(0.6 + 0.35 * (team.tactics.coordination / 100) + 0.3 * ldr - 0.45 * autonomy);
      const before = a.taskComply;
      a.taskComply = a.rng.chance(clamp(comply, 0.3, 1));
      a.complyRollTick = ctx.tick;
      if (changed || before !== a.taskComply) a.needsReeval = true;
    }
  }
}

/** 試合時間に対する現在の割合（0〜1）。 */
export function matchProgress(ctx: SimContext): number {
  return clamp01(ctx.tick / ctx.durationTicks);
}
