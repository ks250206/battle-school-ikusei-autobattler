import { RULES, ticksToSec } from "../../domain/match/rules";
import {
  type AthleteMatchStats,
  LIMB_LABELS,
  type Limb,
  type MatchResult,
  otherTeam,
  type TeamId,
  TEAM_IDS,
  type TeamMatchStats,
} from "../../domain/match/types";
import { TACTIC_MODE_LABELS, type TacticMode } from "../../domain/team/tactics";
import type { MatchSimulation } from "../engine/match";
import { TASK_LABELS } from "../engine/state";
import { VOXEL_COUNT } from "./voxels";

export function buildAthleteStats(sim: MatchSimulation): AthleteMatchStats[] {
  return sim.athletes.map((a) => {
    const c = a.counters;
    let visited = 0;
    for (let i = 0; i < VOXEL_COUNT; i++) visited += c.voxels[i]!;
    const locksTaken = {} as Record<Limb, boolean>;
    for (const limb of ["leftArm", "rightArm", "leftLeg", "rightLeg", "torso"] as const) {
      locksTaken[limb] = a.isLocked(limb);
    }
    return {
      key: a.id,
      athleteId: a.athlete.id,
      teamId: a.team,
      name: a.athlete.name,
      number: a.number,
      role: a.role,
      shots: c.shots,
      hits: c.hits,
      firstLocks: c.firstLocks,
      torsoLocks: c.torsoLocks,
      limbLocks: { ...c.limbLocks },
      friendlyBlocks: c.friendlyBlocks,
      distance: Math.round(c.distance * 10) / 10,
      activeSec: Math.round(ticksToSec(c.activeTicks) * 10) / 10,
      panelSec: Math.round(ticksToSec(c.panelTicks) * 10) / 10,
      gateInvolvement: c.gateInvolvement,
      crossings: c.crossings,
      disabledAtSec: c.disabledTick === null ? null : Math.round(ticksToSec(c.disabledTick) * 10) / 10,
      locksTaken,
      supportLocks: c.supportLocks,
      kicks: c.kicks,
      voxelsVisited: visited,
      actionCounts: { ...c.actionCounts },
    };
  });
}

export function buildTeamStats(
  sim: MatchSimulation,
  stats: readonly AthleteMatchStats[],
): Record<TeamId, TeamMatchStats> {
  const out = {} as Record<TeamId, TeamMatchStats>;
  for (const t of TEAM_IDS) {
    const team = sim.teams[t];
    const enemy = sim.teams[otherTeam(t)];
    let controlled = 0;
    let contested = 0;
    for (let i = 0; i < VOXEL_COUNT; i++) {
      const own = team.presence[i]!;
      const opp = enemy.presence[i]!;
      if (own + opp === 0) continue;
      contested++;
      if (own > opp) controlled++;
    }
    const mine = stats.filter((s) => s.teamId === t);
    out[t] = {
      teamId: t,
      maxActivationSec: Math.round(ticksToSec(team.maxProgressTicks) * 100) / 100,
      activeAtEnd: mine.filter((s) => !s.locksTaken.torso).length,
      gateOpens: team.gateOpens,
      shots: mine.reduce((s, x) => s + x.shots, 0),
      hits: mine.reduce((s, x) => s + x.hits, 0),
      spaceControl: contested === 0 ? 0 : Math.round((controlled / contested) * 1000) / 1000,
      reassignments: team.reassignments,
    };
  }
  return out;
}

/**
 * 勝因・敗因をイベントから要約する。統計上の関連を因果として断定しない言い回しにする。
 */
export function summarizeMatch(sim: MatchSimulation, r: Omit<MatchResult, "summary">): Record<TeamId, string[]> {
  const out: Record<TeamId, string[]> = { blue: [], red: [] };
  const name = (id: string | null) => (id ? (sim.athletes.find((a) => a.id === id)?.athlete.name ?? id) : "不在");
  for (const t of TEAM_IDS) {
    const lines = out[t];
    const enemy = otherTeam(t);
    const ts = r.teamStats[t];
    const es = r.teamStats[enemy];
    const won = r.winner === t;
    const lost = r.winner === enemy;
    if (r.reason === "gate" && won) {
      const opened = [...r.events].reverse().find((e) => e.type === "gateOpened" && e.teamId === t);
      if (opened && opened.type === "gateOpened") {
        lines.push(`${name(opened.operatorIds[0])}と${name(opened.operatorIds[1])}が同時操作で開門し、${r.detail}。`);
      } else lines.push(`${r.detail}。`);
    } else if (r.reason === "gate" && lost) {
      lines.push("自陣ゲートの開門を許し、通過を止められなかった。");
      const ownDefLocks = r.athleteStats
        .filter((s) => s.teamId === t && s.role === "defender")
        .reduce((s, x) => s + x.firstLocks, 0);
      if (ownDefLocks === 0)
        lines.push("ディフェンダーが一度もロックを奪えていない。迎撃位置と射線を見直す余地がある。");
    } else if (r.reason === "elimination") {
      lines.push(won ? "相手全員の胴体をロックした。" : "全員が胴体ロックされた。");
    } else if (r.reason === "timeout") {
      if (won) lines.push(`時間切れ判定で勝利（${r.detail}）。`);
      else if (lost) lines.push(`時間切れ判定で敗北（${r.detail}）。`);
      else lines.push("時間切れで引き分け。");
    } else if (r.reason === "simultaneous") {
      lines.push("両陣営が同時に勝利条件を満たし引き分け。");
    }

    // 再割当の遅れ
    const assignments = r.events.filter((e) => e.type === "assignment" && e.teamId === t);
    for (const e of assignments) {
      if (e.type !== "assignment" || !e.previousId) continue;
      if (e.reason === "担当が胴体ロック" || e.reason === "担当の腕がロック") {
        const lockEv = [...r.events]
          .reverse()
          .find((x) => x.type === "lock" && x.targetId === e.previousId && x.tick <= e.tick);
        const delay = lockEv ? ticksToSec(e.tick - lockEv.tick) : 0;
        lines.push(
          `${TASK_LABELS[e.task]}担当の${name(e.previousId)}がロックされ、${e.athleteId ? `${name(e.athleteId)}へ${delay.toFixed(1)}秒後に再割当` : "代わりの担当がいなかった"}。`,
        );
        break;
      }
    }

    // 射撃
    const accOwn = ts.shots > 0 ? ts.hits / ts.shots : 0;
    const accEnemy = es.shots > 0 ? es.hits / es.shots : 0;
    if (ts.shots >= 5 && accOwn > accEnemy + 0.08)
      lines.push(`命中率で上回った（${pct(accOwn)} 対 ${pct(accEnemy)}）。`);
    else if (es.shots >= 5 && accEnemy > accOwn + 0.08)
      lines.push(`命中率で下回った（${pct(accOwn)} 対 ${pct(accEnemy)}）。`);

    // 起動進捗
    if (ts.maxActivationSec > 0 && ts.gateOpens === 0) {
      lines.push(`敵ゲートの起動は最大${ts.maxActivationSec.toFixed(1)}秒まで進んだが開門には至らなかった。`);
    }
    if (ts.gateOpens > 0 && !(won && r.reason === "gate")) lines.push(`開門${ts.gateOpens}回、通過には至らなかった。`);
    const interrupts = r.events.filter((e) => e.type === "activationInterrupted" && e.teamId === t).length;
    if (interrupts >= 2) lines.push(`パネル同時操作が${interrupts}回中断された。`);

    // 空間占有
    if (ts.spaceControl - es.spaceControl > 0.2) lines.push(`空間占有率で優位（${pct(ts.spaceControl)}）。`);
    else if (es.spaceControl - ts.spaceControl > 0.2) lines.push(`空間占有率で劣勢（${pct(ts.spaceControl)}）。`);

    // 最も早く無力化された選手
    const early = r.athleteStats
      .filter((s) => s.teamId === t && s.disabledAtSec !== null && s.disabledAtSec < 30)
      .sort((x, y) => (x.disabledAtSec ?? 0) - (y.disabledAtSec ?? 0))[0];
    if (early)
      lines.push(
        `${early.name}が開始${early.disabledAtSec}秒で胴体ロックされた。序盤の移動経路の危険が高かった可能性がある。`,
      );

    // 部位ロックの傾向
    const taken = r.athleteStats.filter((s) => s.teamId === t);
    const limbTaken = (["leftArm", "rightArm", "leftLeg", "rightLeg"] as const).map(
      (l) => [l, taken.filter((s) => s.locksTaken[l]).length] as const,
    );
    const worst = limbTaken.sort((x, y) => y[1] - x[1])[0];
    if (worst && worst[1] >= 3)
      lines.push(
        `${LIMB_LABELS[worst[0]]}のロックを${worst[1]}人が受けた。姿勢と遮蔽の取り方に偏りがあるかもしれない。`,
      );

    // モード変更
    const modes = r.events.filter((e) => e.type === "modeChanged" && e.teamId === t);
    if (modes.length > 0) {
      const last = modes[modes.length - 1]!;
      if (last.type === "modeChanged")
        lines.push(`最終的な戦術モード：${TACTIC_MODE_LABELS[last.mode as TacticMode]?.name ?? last.mode}。`);
    }
    if (lines.length === 1 && r.endTick < RULES.tickRate * 10)
      lines.push("試合が短時間で終わったため分析材料が少ない。");
  }
  return out;
}

function pct(v: number): string {
  return `${Math.round(v * 100)}%`;
}
