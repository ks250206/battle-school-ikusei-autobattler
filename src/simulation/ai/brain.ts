import { RULES, secToTicks } from "../../domain/match/rules";
import { otherTeam } from "../../domain/match/types";
import type { TacticMode } from "../../domain/team/tactics";
import { clamp, clamp01, DEG } from "../../shared/math";
import {
  anyPerpendicular,
  distance,
  dot,
  lerp,
  type MutVec3,
  normalize,
  rotateAroundAxis,
  sub,
  type Vec3,
} from "../../shared/vec3";
import { type GoalKind, MIN_DEPART_DOT, type NavEdge, nearestNode } from "../navigation/graph";
import type { ActionKind, AthleteRuntime, SimContext, Task } from "../engine/state";
import { TASK_FIELD } from "./coordinator";
import { costToGoal, localEdges } from "./movement";
import { eyePos, type KnownEnemy, knownEnemies } from "./perception";

/** 最小継続時間（アンカー到着直後の再発進を抑制） */
export const MIN_DWELL_SEC = 0.5;

/** 警戒時に守備へ戻る選手の到達予測の上限（秒） */
const FALLBACK_SEC = { alert: 9, underAttack: 16, rush: 9 } as const;

type Goal = Readonly<{ kind: GoalKind; label: string; attack: boolean; task: Task | null }>;

type Weights = Readonly<{
  goal: number;
  cover: number;
  shot: number;
  support: number;
  time: number;
  spread: number;
  lambda: number;
}>;

type Candidate = {
  action: ActionKind;
  /** 移動先ノード（Hold系は null） */
  edge: NavEdge | null;
  targetPoint: MutVec3 | null;
  score: number;
  terms: { goal: number; cover: number; shot: number; support: number; time: number; spread: number; risk: number };
  reasons: string[];
};

const GOAL_LABELS: Readonly<Record<GoalKind, string>> = {
  panelA: "敵パネルA",
  panelB: "敵パネルB",
  stage: "通過準備位置",
  defend: "自陣守備",
  mid: "中盤",
  forward: "前線",
};

function chooseGoal(ctx: SimContext, a: AthleteRuntime): Goal {
  const team = ctx.teams[a.team];
  const mode = team.mode;
  if (a.task && a.taskComply) {
    return { kind: TASK_FIELD[a.task], label: GOAL_LABELS[TASK_FIELD[a.task]], attack: true, task: a.task };
  }
  const bias = team.tactics.attackBias;
  const def = (kind: GoalKind, attack: boolean): Goal => ({ kind, label: GOAL_LABELS[kind], attack, task: null });
  if (team.alert && (a.role === "defender" || mode === "defensive")) return def("defend", false);
  // 警戒時：自陣に近い非担当の選手は守備へ戻る。起動・開門中はより遠くからも戻る（ゲート突撃中は近い選手のみ）
  if (team.alert) {
    const reach = team.gateUnderAttack
      ? mode === "gateRush"
        ? FALLBACK_SEC.rush
        : FALLBACK_SEC.underAttack
      : mode === "gateRush"
        ? 0
        : FALLBACK_SEC.alert;
    if (reach > 0 && costToGoal(ctx, a, "defend") < reach) return def("defend", false);
  }
  switch (a.role) {
    case "defender":
      return mode === "gateRush" && bias >= 70 ? def("mid", true) : def("defend", false);
    case "runner":
      return mode === "defensive" ? def("mid", true) : def("stage", true);
    case "attacker":
      if (mode === "defensive") return def("defend", false);
      if (mode === "attrition") return def("mid", true);
      if (mode === "aggressive" || mode === "gateRush") return def("forward", true);
      return bias >= 50 ? def("forward", true) : def("mid", true);
    case "supporter":
      if (mode === "defensive" || (bias < 35 && team.situation !== "endgame")) return def("defend", false);
      return def(team.tasks.panelA >= 0 || team.tasks.panelB >= 0 ? "forward" : "mid", true);
    case "scout":
      return mode === "defensive" ? def("mid", true) : def("forward", true);
  }
}

const MODE_ADJUST: Readonly<Record<TacticMode, { goal: number; cover: number; shot: number; lambda: number }>> = {
  balanced: { goal: 1, cover: 1, shot: 1, lambda: 1 },
  aggressive: { goal: 1.15, cover: 0.85, shot: 1.2, lambda: 0.8 },
  defensive: { goal: 0.9, cover: 1.25, shot: 1.0, lambda: 1.25 },
  gateRush: { goal: 1.45, cover: 0.7, shot: 0.8, lambda: 0.5 },
  attrition: { goal: 0.6, cover: 1.35, shot: 1.3, lambda: 1.1 },
};

function computeWeights(ctx: SimContext, a: AthleteRuntime, goal: Goal): Weights {
  const team = ctx.teams[a.team];
  const t = team.tactics;
  const p = a.personality;
  const w = a.weights;
  const m = MODE_ADJUST[team.mode];
  const goalPref = goal.attack ? w.gate : w.defend;
  const biasMult = goal.attack ? 0.6 + (t.attackBias / 100) * 0.8 : 0.6 + ((100 - t.attackBias) / 100) * 0.8;
  const behind = team.situation === "behind";
  let lambda = (0.25 + 0.9 * (1 - t.riskTolerance / 100)) * (0.7 + 0.6 * (p.caution / 100)) * m.lambda;
  if (behind && a.mods.rashness > 0) lambda *= 1 - a.mods.rashness;
  const gatePriority = goal.task ? 0.6 + t.gatePriority / 100 : 1;
  return {
    goal: 0.9 * (0.4 + 0.8 * (goalPref / 100)) * biasMult * m.goal * gatePriority,
    cover: (0.3 + 0.45 * (p.caution / 100)) * m.cover,
    shot: (0.15 + 0.55 * (w.shoot / 100) + 0.2 * (p.aggression / 100)) * m.shot,
    support: (0.08 + 0.5 * (w.support / 100)) * (0.5 + 0.5 * (w.coop / 100)) * (0.6 + 0.8 * (p.cooperation / 100)),
    time: 0.15,
    spread: 0.08 + 0.35 * (t.spread / 100),
    lambda,
  };
}

type ThreatInfo = Readonly<{ enemies: KnownEnemy[]; nodes: number[]; priority: number[] }>;

function threatInfo(ctx: SimContext, a: AthleteRuntime): ThreatInfo {
  const enemies = knownEnemies(ctx, a);
  const ownGate = ctx.arena.gates[a.team];
  const nodes = enemies.map((e) => nearestNode(ctx.graph, e.pos));
  const priority = enemies.map((e) => {
    if (distance(e.pos, ownGate.panels.A.standPos) < 2 || distance(e.pos, ownGate.panels.B.standPos) < 2) return 1;
    if (distance(e.pos, ownGate.center) < 14) return 0.85;
    if (!e.obs.anchored) return 0.6;
    return 0.45;
  });
  return { enemies, nodes, priority };
}

function nodeExposure(ctx: SimContext, threats: ThreatInfo, node: number, pos: Vec3): number {
  if (threats.enemies.length === 0) return 0;
  const n = ctx.graph.nodes.length;
  let exp = 0;
  for (let i = 0; i < threats.enemies.length; i++) {
    const e = threats.enemies[i]!;
    if (distance(pos, e.pos) > RULES.shotRange) continue;
    if (ctx.graph.visibility[node * n + threats.nodes[i]!] === 1) exp += 1;
  }
  return clamp01(exp / Math.max(2, threats.enemies.length * 0.6));
}

function hereExposure(ctx: SimContext, a: AthleteRuntime, threats: ThreatInfo): number {
  if (threats.enemies.length === 0) return 0;
  let exp = 0;
  const eye = eyePos(a);
  for (const e of threats.enemies) {
    if (distance(eye, e.pos) > RULES.shotRange) continue;
    if (ctx.geo.lineOfSight(eye, e.pos)) exp += 1;
  }
  return clamp01(exp / Math.max(2, threats.enemies.length * 0.6));
}

function nodeShotValue(ctx: SimContext, threats: ThreatInfo, node: number, pos: Vec3): number {
  const n = ctx.graph.nodes.length;
  let v = 0;
  for (let i = 0; i < threats.enemies.length; i++) {
    const e = threats.enemies[i]!;
    const d = distance(pos, e.pos);
    if (d > RULES.shotRange - 3) continue;
    if (ctx.graph.visibility[node * n + threats.nodes[i]!] === 1)
      v += threats.priority[i]! * (1 - (d / RULES.shotRange) * 0.5);
  }
  return clamp01(v / 1.5);
}

function allyTaskHolders(ctx: SimContext, a: AthleteRuntime): AthleteRuntime[] {
  const team = ctx.teams[a.team];
  const out: AthleteRuntime[] = [];
  for (const task of ["panelA", "panelB", "cross"] as const) {
    const idx = team.tasks[task];
    if (idx >= 0 && idx !== a.idx && !ctx.athletes[idx]!.disabled) out.push(ctx.athletes[idx]!);
  }
  return out;
}

function supportValue(ctx: SimContext, holders: readonly AthleteRuntime[], node: number, pos: Vec3): number {
  const n = ctx.graph.nodes.length;
  let best = 0;
  for (const h of holders) {
    const d = distance(pos, h.pos);
    if (d > 18) continue;
    const hn = h.loco.type === "anchored" && h.loco.nodeId !== null ? h.loco.nodeId : nearestNode(ctx.graph, h.pos);
    const vis = ctx.graph.visibility[node * n + hn] === 1 ? 1 : 0.4;
    best = Math.max(best, vis * (1 - d / 18));
  }
  return best;
}

function crowdPenalty(ctx: SimContext, a: AthleteRuntime, pos: Vec3): number {
  let c = 0;
  for (const idx of ctx.teams[a.team].members) {
    if (idx === a.idx) continue;
    const o = ctx.athletes[idx]!;
    if (o.disabled) continue;
    const p = o.loco.type === "inFlight" && o.loco.targetPoint ? o.loco.targetPoint : o.pos;
    const d = distance(p, pos);
    if (d < 5) c += 1 - d / 5;
  }
  return clamp01(c);
}

function situationPressure(ctx: SimContext, a: AthleteRuntime): number {
  const team = ctx.teams[a.team];
  if (team.situation === "behind") return 1;
  if (team.situation === "endgame") return 0.5;
  return 0;
}

/** 射撃目標の選択（移動とは並行するアクションスロット）。 */
function selectShotTarget(ctx: SimContext, a: AthleteRuntime, threats: ThreatInfo, reasons: string[]): number {
  if (!a.shootingArm()) return -1;
  const eye = eyePos(a);
  let best = -1;
  let bestScore = 0.04;
  const sigma = a.params.aimSigmaDeg * DEG;
  const team = ctx.teams[a.team];
  for (let i = 0; i < threats.enemies.length; i++) {
    const e = threats.enemies[i]!;
    const d = distance(eye, e.pos);
    if (d > RULES.shotRange || d < 0.5) continue;
    if (e.age > secToTicks(2.5)) continue;
    if (!ctx.geo.lineOfSight(eye, e.pos)) continue;
    const angular = 0.32 / d;
    const hit = clamp01(angular / (sigma * 1.6 + 1e-3));
    const turn = Math.acos(clamp(dot(a.facing, normalize(sub(e.pos, eye))), -1, 1));
    let s = threats.priority[i]! * (0.3 + 0.7 * hit) * (1 - (turn / Math.PI) * 0.5);
    // 阿吽の呼吸：同じスキルを持つ味方と同じ目標を選びやすい
    if (a.mods.synergy > 0) {
      for (const idx of team.members) {
        const o = ctx.athletes[idx]!;
        if (o.idx !== a.idx && o.mods.synergy > 0 && o.aimTargetIdx === e.idx) s += a.mods.synergy;
      }
    }
    if (a.aimTargetIdx === e.idx) s += 0.08; // 照準の継続
    if (s > bestScore) {
      bestScore = s;
      best = e.idx;
    }
  }
  if (best >= 0) {
    const pi = threats.enemies.findIndex((e) => e.idx === best);
    if (pi >= 0 && threats.priority[pi]! >= 1) reasons.push("パネル操作者を優先");
    else if (pi >= 0 && threats.priority[pi]! >= 0.85) reasons.push("ゲート接近者を優先");
  }
  return best;
}

function updateDesiredFacing(ctx: SimContext, a: AthleteRuntime, threats: ThreatInfo): void {
  if (a.aimTargetIdx >= 0) {
    const obs = threats.enemies.find((e) => e.idx === a.aimTargetIdx);
    if (obs) {
      a.desiredFacing = normalize(sub(obs.pos, eyePos(a)), a.facing);
      return;
    }
  }
  if (threats.enemies.length > 0) {
    let nearest = threats.enemies[0]!;
    let nd = distance(a.pos, nearest.pos);
    for (const e of threats.enemies) {
      const d = distance(a.pos, e.pos);
      if (d < nd) {
        nd = d;
        nearest = e;
      }
    }
    a.desiredFacing = normalize(sub(nearest.pos, a.pos), a.facing);
    return;
  }
  // 索敵：敵ゲート方向を基準に走査する（スカウトは走査幅が広い）
  const enemyGate = ctx.arena.gates[otherTeam(a.team)].center;
  const base = normalize(sub(lerp([0, 0, 0], enemyGate, 0.6), a.pos), a.facing);
  a.scanPhase += 1;
  const amp = a.role === "scout" ? 70 : 35;
  const angle = Math.sin(a.scanPhase * 0.35 + a.idx) * amp * DEG;
  const axis = a.loco.type === "anchored" ? a.loco.normal : anyPerpendicular(base);
  const dir = Math.abs(dot(axis, base)) > 0.95 ? base : rotateAroundAxis(base, axis, angle);
  a.desiredFacing = normalize(dir);
}

function selectCandidateEdges(
  ctx: SimContext,
  a: AthleteRuntime,
  edges: readonly NavEdge[],
  kind: GoalKind,
): NavEdge[] {
  const field = ctx.graph.fields[a.team][kind];
  const count = a.params.candidateCount;
  const sorted = edges.slice().sort((x, y) => x.time + field[x.to]! - (y.time + field[y.to]!) || x.to - y.to);
  const nGoal = Math.ceil(count * 0.6);
  const picked = sorted.slice(0, nGoal);
  const rest = sorted.slice(nGoal);
  // 残りは無作為抽出（遮蔽・援護の候補）
  const nRandom = count - nGoal;
  for (let i = 0; i < nRandom && rest.length > 0; i++) {
    const j = a.rng.int(0, rest.length - 1);
    picked.push(rest[j]!);
    rest.splice(j, 1);
  }
  // 三次元思考：高度・側方に大きく変化する候補を追加
  if (a.mods.extraCandidates > 0 && rest.length > 0) {
    const lateral = rest
      .slice()
      .sort((x, y) => {
        const px = ctx.graph.nodes[x.to]!.pos;
        const py = ctx.graph.nodes[y.to]!.pos;
        return (
          Math.abs(py[1] - a.pos[1]) +
          Math.abs(py[2] - a.pos[2]) -
          (Math.abs(px[1] - a.pos[1]) + Math.abs(px[2] - a.pos[2]))
        );
      })
      .slice(0, a.mods.extraCandidates);
    picked.push(...lateral);
  }
  return picked;
}

function canCrossFromHere(ctx: SimContext, a: AthleteRuntime): MutVec3 | null {
  if (a.loco.type !== "anchored") return null;
  const gate = ctx.arena.gates[otherTeam(a.team)];
  const d = distance(a.pos, gate.target);
  if (d > 30) return null;
  const dir = normalize(sub(gate.target, a.pos));
  if (dot(dir, a.loco.normal) < MIN_DEPART_DOT) return null;
  if (!ctx.geo.segmentClear(a.pos, gate.target, RULES.bodyRadius, RULES.bodyRadius, true)) return null;
  return [gate.target[0], gate.target[1], gate.target[2]];
}

function labelForMove(goal: Goal, terms: Candidate["terms"], weights: Weights): ActionKind {
  const contributions: [ActionKind, number][] = [
    [goal.kind === "defend" ? "GuardGate" : "PlanTransit", weights.goal * (terms.goal - 0.5)],
    ["Evade", weights.cover * terms.cover - 0.3],
    ["Support", weights.support * terms.support],
    ["Aim", weights.shot * terms.shot - 0.2],
  ];
  contributions.sort((x, y) => y[1] - x[1]);
  return contributions[0]![0];
}

/**
 * Utility AI による行動選択。
 * U(a) = Σ(w_i × f_i(a)) - risk(a) × λ - switchCost(a) + skillBonus(a)
 */
export function decide(ctx: SimContext, a: AthleteRuntime): void {
  if (a.disabled) {
    a.action = "Disabled";
    a.aimTargetIdx = -1;
    a.pendingKick = null;
    a.wantsOperate = null;
    return;
  }
  const reasons: string[] = [];
  const threats = threatInfo(ctx, a);
  const goal = chooseGoal(ctx, a);
  if (a.task && !a.taskComply) reasons.push("指示より個人判断を優先");
  const weights = computeWeights(ctx, a, goal);

  a.aimTargetIdx = selectShotTarget(ctx, a, threats, reasons);
  updateDesiredFacing(ctx, a, threats);

  if (a.loco.type !== "anchored") {
    a.wantsOperate = null;
    const act: ActionKind = a.aimTargetIdx >= 0 ? "Aim" : "Coast";
    setAction(ctx, a, act, [...reasons, "慣性飛行中は進路変更不可"], []);
    return;
  }

  const pressure = situationPressure(ctx, a);
  const riskNoise = a.params.riskNoise * (1 + pressure * a.params.pressureSensitivity * 1.5);
  const team = ctx.teams[a.team];
  const enemyGate = ctx.gates[otherTeam(a.team)];
  const loco = a.loco;
  const candidates: Candidate[] = [];

  // ゲート通過（開門中、起動に関与していない選手のみ）
  if (enemyGate.openTicksLeft > 0 && !enemyGate.activators?.includes(a.idx)) {
    const target = canCrossFromHere(ctx, a);
    if (target) {
      const assigned = a.task === "cross";
      candidates.push({
        action: "CrossGate",
        edge: null,
        targetPoint: target,
        score: assigned ? 3 : 2.2,
        terms: { goal: 1, cover: 0, shot: 0, support: 0, time: 1, spread: 0, risk: 0 },
        reasons: ["開門中：通過経路あり"],
      });
    }
  }

  // パネル操作：担当パネルの接触圏にいる場合、留まる＝操作する
  a.wantsOperate = null;
  let atPanel: "A" | "B" | null = null;
  if ((a.task === "panelA" || a.task === "panelB") && a.taskComply) {
    const pid = a.task === "panelA" ? "A" : "B";
    const panel = ctx.arena.gates[otherTeam(a.team)].panels[pid];
    if (distance(a.pos, panel.point) <= RULES.panelRange && a.usableArms > 0) atPanel = pid;
  }

  // 現在地に留まる（観測・照準・防衛）
  const here = costToGoal(ctx, a, goal.kind);
  const hereNode = loco.nodeId ?? nearestNode(ctx.graph, a.pos);
  const hereExp = hereExposure(ctx, a, threats);
  const holders = allyTaskHolders(ctx, a);
  const holdTerms = {
    goal: !Number.isFinite(here) ? 0.5 : here < 0.6 ? 1 : 0.5,
    cover: 1 - hereExp,
    shot: nodeShotValue(ctx, threats, hereNode, a.pos),
    support: supportValue(ctx, holders, hereNode, a.pos),
    time: 1,
    spread: crowdPenalty(ctx, a, a.pos),
    risk: 0,
  };
  holdTerms.risk = clamp01(0.45 * hereExp + a.rng.normal() * riskNoise);
  const holdAction: ActionKind = atPanel
    ? "OperatePanel"
    : goal.kind === "defend" && here < 0.6
      ? "GuardGate"
      : a.aimTargetIdx >= 0
        ? "Aim"
        : "Observe";
  const partnerTask = atPanel === "A" ? "panelB" : "panelA";
  const holdReasons = atPanel
    ? [`パネル${atPanel}操作`, team.tasks[partnerTask] >= 0 ? "相方と同時操作を狙う" : "相方待ち"]
    : [holdTerms.goal >= 1 ? `${goal.label}に到着` : "待機・観測"];
  const isHolding =
    a.action === "Observe" || a.action === "Aim" || a.action === "GuardGate" || a.action === "OperatePanel";
  candidates.push({
    action: holdAction,
    edge: null,
    targetPoint: null,
    score: 0,
    terms: holdTerms,
    reasons: holdReasons,
  });
  const holdBonus = (isHolding ? 0.05 : 0) + (atPanel ? 0.6 : 0);

  // 移動候補
  const dwellOk = ctx.tick - loco.sinceTick >= secToTicks(MIN_DWELL_SEC) || a.needsReeval;
  const canMove = (a.usableLegs > 0 || a.usableArms > 0) && dwellOk;
  if (canMove) {
    const edges = localEdges(ctx, a);
    const field = ctx.graph.fields[a.team][goal.kind];
    for (const e of selectCandidateEdges(ctx, a, edges, goal.kind)) {
      const node = ctx.graph.nodes[e.to]!;
      const r = Number.isFinite(here) && Number.isFinite(field[e.to]!) ? (here - field[e.to]!) / e.time : 0;
      const mid = lerp(a.pos, node.pos, 0.5);
      const midNode = nearestNode(ctx.graph, mid);
      const destExp = nodeExposure(ctx, threats, e.to, node.pos);
      const flightExp = nodeExposure(ctx, threats, midNode, mid) * Math.min(1, e.time / 4);
      const risk = clamp01(0.55 * flightExp + 0.45 * destExp + a.rng.normal() * riskNoise);
      const terms = {
        goal: (clamp(r, -1, 1) + 1) / 2,
        cover: 1 - destExp,
        shot: nodeShotValue(ctx, threats, e.to, node.pos),
        support: supportValue(ctx, holders, e.to, node.pos),
        time: 1 - Math.min(1, e.time / 8),
        spread: crowdPenalty(ctx, a, node.pos),
        risk,
      };
      const cand: Candidate = {
        action: "PlanTransit",
        edge: e,
        targetPoint: [node.pos[0], node.pos[1], node.pos[2]],
        score: 0,
        terms,
        reasons: [],
      };
      cand.action = labelForMove(goal, terms, weights);
      candidates.push(cand);
    }
  }

  // 評価
  for (const c of candidates) {
    if (c.action === "CrossGate") continue;
    const t = c.terms;
    let u =
      weights.goal * t.goal +
      weights.cover * t.cover +
      weights.shot * t.shot +
      weights.support * t.support +
      weights.time * t.time -
      weights.spread * t.spread -
      t.risk * weights.lambda;
    if (c.edge) {
      u -= 0.04; // 発進のコミットコスト
      const lastNode = loco.nodeId;
      if (lastNode !== null && c.edge.to === lastNode) u -= 0.2;
    } else {
      u += holdBonus;
    }
    c.score = u;
  }
  candidates.sort((x, y) => y.score - x.score || (x.edge?.to ?? -1) - (y.edge?.to ?? -1));
  const best = candidates[0]!;
  const top = candidates.slice(0, 3).map((c) => ({ action: c.action, score: Math.round(c.score * 1000) / 1000 }));

  const r = [...reasons, `目標:${goal.label}`, ...best.reasons];
  if (best.terms.cover > 0.7 && best.edge) r.push("遮蔽を確保");
  if (best.terms.shot > 0.5) r.push("射線を確保");
  if (best.terms.support > 0.4) r.push("担当者を援護");
  if (best.terms.risk > 0.5) r.push("危険を許容");

  if (best.action === "OperatePanel" && atPanel) {
    a.wantsOperate = atPanel;
    a.pendingKick = null;
  } else if (best.targetPoint && (best.edge || best.action === "CrossGate")) {
    a.pendingKick = {
      targetNode: best.edge?.to ?? null,
      targetPoint: best.targetPoint,
      purpose: best.action,
    };
  } else {
    a.pendingKick = null;
  }
  a.needsReeval = false;
  setAction(ctx, a, best.action, r, top);
}

function setAction(
  ctx: SimContext,
  a: AthleteRuntime,
  action: ActionKind,
  reasons: string[],
  top: readonly { action: string; score: number }[],
): void {
  const key = `${action}:${a.aimTargetIdx}:${a.pendingKick?.targetNode ?? ""}`;
  a.reasons = reasons;
  if (action !== a.action) {
    a.action = action;
    a.actionSinceTick = ctx.tick;
  }
  a.counters.actionCounts[action] = (a.counters.actionCounts[action] ?? 0) + 1;
  if (key !== a.lastDecisionKey) {
    a.lastDecisionKey = key;
    ctx.recordDecision(a, top);
  }
}
