import { CAREER_EVENTS } from "../../data/careerEvents";
import { CAREER_NPCS, careerNpc, RIVAL_SCHOOLS } from "../../data/careerNpcs";
import { MAP_IDS } from "../../data/maps";
import { SKILL_CATALOG } from "../../data/skills";
import { clamp } from "../../shared/math";
import { Rng } from "../../shared/rng";
import { generateInitialStats, APTITUDE_ROLE } from "../athlete/generate";
import { EXP_TYPES, type ExpPoints, type ExpType } from "../athlete/skills";
import { clampStat, overallRating, type StatKey } from "../athlete/stats";
import type { Appearance, Aptitude, Athlete, DominantHand, Personality } from "../athlete/types";
import { FINAL_TURN, isMatchTurn, MATCH_LABELS, monthOfTurn, turnLabel } from "./calendar";
import { type CareerEffect, choiceAvailable, type EventContext, rollEvents } from "./events";
import { addExp, canBuySkill, canBuyStat, STAT_EXP_TYPE, statCost } from "./growth";
import {
  actionDef,
  BASE_EXP_MAX,
  BASE_EXP_MIN,
  energyMult,
  INJURY_MULT,
  repetitionMult,
  SECONDARY_RATIO,
} from "./training";
import {
  CAREER_STATE_VERSION,
  CAREER_TURNS,
  CONDITION_LABELS,
  CONDITION_MULT,
  type ActionId,
  type CareerCommand,
  type CareerLogEntry,
  type CareerMatchOutcomeInput,
  type CareerMatchRecord,
  type CareerResult,
  type CareerState,
  type Condition,
  type PendingCareerMatch,
} from "./types";

/** ランダムイベントの発生確率（行動後） */
export const RANDOM_EVENT_CHANCE = 0.5;
const LOG_LIMIT = 200;

export type NewCareerInput = Readonly<{
  id: string;
  seed: number;
  name: string;
  aptitude: Aptitude;
  appearance: Appearance;
  dominantHand: DominantHand;
  personality: Personality;
  now: string;
}>;

const ZERO_EXP: ExpPoints = { technique: 0, physical: 0, tactics: 0, mental: 0 };

/** 初期能力のプレビュー（同じシード・素質なら同じ結果）。 */
export function previewInitialStats(seed: number, aptitude: Aptitude) {
  return generateInitialStats(Rng.fromLabel(seed, `career:init:${aptitude}`), aptitude);
}

export function createCareer(input: NewCareerInput): CareerState {
  const stats = previewInitialStats(input.seed, input.aptitude);
  const rng = Rng.fromLabel(input.seed, "career:main");
  const friendship: Record<string, number> = {};
  for (const n of CAREER_NPCS) friendship[n.id] = n.initialFriendship;
  const base: CareerState = {
    version: CAREER_STATE_VERSION,
    id: input.id,
    seed: input.seed >>> 0,
    createdAt: input.now,
    updatedAt: input.now,
    turn: 0,
    phase: "action",
    athlete: {
      name: input.name.trim() || "名無しの新入生",
      stats,
      skillIds: [],
      personality: input.personality,
      dominantHand: input.dominantHand,
      aptitude: input.aptitude,
      appearance: input.appearance,
      preferredRole: APTITUDE_ROLE[input.aptitude],
    },
    initialStats: stats,
    energy: 100,
    condition: 2,
    exp: ZERO_EXP,
    friendship,
    evaluation: 0,
    injuryTurns: 0,
    flags: [],
    eventHistory: {},
    recentActions: [],
    pendingEvents: [],
    pendingMatch: null,
    matches: [],
    processedMatchIds: [],
    log: [{ turn: 0, kind: "system", text: `${input.name.trim() || "新入生"}がゼロG・アカデミーに入学した。` }],
    rng: rng.state,
    purchases: {},
    registeredAthleteId: null,
  };
  return base;
}

type Draft = {
  -readonly [K in keyof CareerState]: CareerState[K];
};

function draftOf(state: CareerState): Draft {
  return { ...state };
}

function pushLog(d: Draft, kind: CareerLogEntry["kind"], text: string): void {
  const next = d.log.concat({ turn: d.turn, kind, text });
  d.log = next.length > LOG_LIMIT ? next.slice(next.length - LOG_LIMIT) : next;
}

function setCondition(d: Draft, delta: number): void {
  d.condition = clamp(d.condition + delta, 0, 4) as Condition;
}

function setEnergy(d: Draft, delta: number): void {
  d.energy = clamp(Math.round(d.energy + delta), 0, 100);
}

function addFriendship(d: Draft, npcId: string, delta: number): void {
  d.friendship = { ...d.friendship, [npcId]: clamp(Math.round((d.friendship[npcId] ?? 0) + delta), 0, 100) };
}

function expText(exp: Partial<Record<ExpType, number>>): string {
  const labels: Record<ExpType, string> = { technique: "技術", physical: "身体", tactics: "戦術", mental: "精神" };
  return EXP_TYPES.filter((t) => (exp[t] ?? 0) !== 0)
    .map((t) => `${labels[t]}${(exp[t] ?? 0) > 0 ? "+" : ""}${exp[t]}`)
    .join(" ");
}

function applyEffects(d: Draft, effects: readonly CareerEffect[], messages: string[]): void {
  for (const e of effects) {
    switch (e.type) {
      case "exp":
        d.exp = addExp(d.exp, e.exp);
        messages.push(`経験点 ${expText(e.exp)}`);
        break;
      case "energy":
        setEnergy(d, e.value);
        messages.push(`体力 ${e.value > 0 ? "+" : ""}${e.value}`);
        break;
      case "condition":
        setCondition(d, e.value);
        messages.push(`調子が${e.value > 0 ? "上がった" : "下がった"}（${CONDITION_LABELS[d.condition]}）`);
        break;
      case "stat": {
        const stats = { ...d.athlete.stats, [e.stat]: clampStat(d.athlete.stats[e.stat] + e.value) };
        d.athlete = { ...d.athlete, stats };
        messages.push(`能力 ${e.stat} ${e.value > 0 ? "+" : ""}${e.value}`);
        break;
      }
      case "friendship":
        addFriendship(d, e.npcId, e.value);
        messages.push(`${careerNpc(e.npcId)?.name ?? e.npcId}との友情 ${e.value > 0 ? "+" : ""}${e.value}`);
        break;
      case "flag":
        if (!d.flags.includes(e.flag)) d.flags = d.flags.concat(e.flag);
        break;
      case "skill":
        if (!d.athlete.skillIds.includes(e.skillId) && SKILL_CATALOG.has(e.skillId)) {
          d.athlete = { ...d.athlete, skillIds: d.athlete.skillIds.concat(e.skillId) };
          messages.push(`特殊能力「${SKILL_CATALOG.get(e.skillId)!.name}」を得た`);
        }
        break;
      case "evaluation":
        d.evaluation = Math.max(0, d.evaluation + e.value);
        messages.push(`評価 ${e.value > 0 ? "+" : ""}${e.value}`);
        break;
      case "injury":
        d.injuryTurns = Math.max(d.injuryTurns, e.turns);
        messages.push(`負傷（${e.turns}ターン練習効率低下）`);
        break;
      case "role":
        d.athlete = { ...d.athlete, preferredRole: e.role };
        break;
    }
  }
}

function rngOf(d: Draft): Rng {
  return new Rng(d.rng);
}

/** ターン終了処理：試合 → 次ターン。 */
function finishTurn(d: Draft, rng: Rng): void {
  if (d.pendingEvents.length > 0) {
    d.phase = "event";
    return;
  }
  if (isMatchTurn(d.turn) && !d.matches.some((m) => m.turn === d.turn)) {
    if (!d.pendingMatch) d.pendingMatch = scheduleMatch(d, rng);
    d.phase = "match";
    return;
  }
  advanceTurn(d, rng);
}

function scheduleMatch(d: Draft, rng: Rng): PendingCareerMatch {
  const index = Math.max(0, [0, 4, 8, 12, 16, 20, 24, 28, 32].indexOf(d.turn));
  const school = RIVAL_SCHOOLS[(index + (d.seed % RIVAL_SCHOOLS.length)) % RIVAL_SCHOOLS.length]!;
  const final = d.turn === FINAL_TURN;
  return {
    matchId: `career_${d.id}_t${d.turn}`,
    turn: d.turn,
    label: `${turnLabel(d.turn)} ${MATCH_LABELS[d.turn] ?? "定期試合"}`,
    opponentName: final ? "最終大会決勝・選抜連合" : school.name,
    opponentShort: final ? "ALL" : school.short,
    opponentLevel: careerOpponentLevel(index),
    mapId: MAP_IDS[index % MAP_IDS.length]!,
    seed: rng.nextUint32(),
    final,
  };
}

/** 定期試合の相手の強さ（年次で上がる）。 */
export function careerOpponentLevel(matchIndex: number): number {
  return Math.round(36 + matchIndex * 2.4);
}

/** 定期試合のチームメイトの強さ。 */
export function careerTeammateLevel(matchIndex: number): number {
  return Math.round(38 + matchIndex * 2);
}

function advanceTurn(d: Draft, rng: Rng): void {
  d.pendingMatch = null;
  d.turn += 1;
  if (d.injuryTurns > 0) d.injuryTurns -= 1;
  // 調子の揺らぎ
  if (rng.chance(0.15)) setCondition(d, rng.chance(0.5) ? 1 : -1);
  if (d.energy < 20 && rng.chance(0.4)) setCondition(d, -1);
  if (d.turn >= CAREER_TURNS) {
    d.phase = "graduation";
    pushLog(d, "system", "三年間の育成が終わった。残りの経験点を使ってから、卒業登録ができます。");
    return;
  }
  d.phase = "action";
  if (monthOfTurn(d.turn) === 4) pushLog(d, "system", `${turnLabel(d.turn)}：新学期が始まった。`);
}

function queueEvents(d: Draft, ctx: EventContext, rng: Rng): void {
  const events = rollEvents(d as CareerState, CAREER_EVENTS, ctx, rng, RANDOM_EVENT_CHANCE);
  if (events.length === 0) return;
  d.pendingEvents = d.pendingEvents.concat(events.map((e) => ({ eventId: e.id })));
  const history = { ...d.eventHistory };
  for (const e of events) {
    const h = history[e.id];
    history[e.id] = { count: (h?.count ?? 0) + 1, lastTurn: d.turn };
  }
  d.eventHistory = history;
}

function doAction(d: Draft, action: ActionId, npcId: string | undefined, rng: Rng, messages: string[]): string | null {
  const def = actionDef(action);
  if (action === "socialize") {
    if (!npcId || !careerNpc(npcId)) return "交流する相手を選んでください";
  }
  const energyBefore = d.energy;
  const injured = d.injuryTurns > 0;
  const mult =
    energyMult(energyBefore) *
    CONDITION_MULT[d.condition] *
    repetitionMult(d.recentActions, action) *
    (injured ? INJURY_MULT : 1) *
    (action === "jointDrill" ? 1 + ((d.friendship.mina ?? 0) + (d.friendship.sou ?? 0)) / 400 : 1);
  const gained: Partial<Record<ExpType, number>> = {};
  for (const t of def.primary) {
    gained[t] = Math.round(rng.int(BASE_EXP_MIN, BASE_EXP_MAX) * mult);
  }
  for (const t of def.secondary) {
    gained[t] = (gained[t] ?? 0) + Math.round(rng.int(BASE_EXP_MIN, BASE_EXP_MAX) * SECONDARY_RATIO * mult);
  }
  d.exp = addExp(d.exp, gained);
  setEnergy(d, def.energy);

  let text = `${def.name}`;
  if (action === "rest") {
    if (rng.chance(0.55)) setCondition(d, 1);
    text += `：体力が回復した（${CONDITION_LABELS[d.condition]}）`;
  } else if (action === "socialize") {
    const npc = careerNpc(npcId!)!;
    const fGain = rng.int(8, 12);
    addFriendship(d, npc.id, fGain);
    if (rng.chance(0.3)) setCondition(d, 1);
    text += `：${npc.name}と過ごした（友情 +${fGain}）`;
  } else {
    text += `：${expText(gained)}`;
    if (action === "jointDrill") {
      addFriendship(d, "mina", 3);
      addFriendship(d, "sou", 3);
    }
    if (action === "zeroG") addFriendship(d, "kirishima", 2);
  }
  messages.push(text);
  pushLog(d, "action", text);

  // 低体力での高負荷訓練は負傷リスク
  if (def.heavy && energyBefore < 30) {
    const p = (30 - energyBefore) / 50 + 0.05;
    if (rng.chance(p)) {
      const turns = rng.int(1, 2);
      d.injuryTurns = Math.max(d.injuryTurns, turns);
      const msg = `無理がたたって負傷した（${turns}ターン練習効率低下）`;
      messages.push(msg);
      pushLog(d, "action", msg);
    }
  }
  d.recentActions = d.recentActions.concat(action).slice(-6);
  return null;
}

/** 試合結果から報酬を計算する。 */
export function careerMatchReward(
  input: CareerMatchOutcomeInput,
  final: boolean,
): { exp: ExpPoints; evaluation: number } {
  const base = input.outcome === "win" ? 10 : input.outcome === "draw" ? 7 : 5;
  const exp: ExpPoints = {
    technique: base + input.hits * 2 + input.firstLocks * 3,
    physical: base + Math.min(10, Math.round(input.panelSec)),
    tactics: base + input.gateInvolvement * 6,
    mental: base + (input.disabled ? 0 : 6),
  };
  let evaluation =
    (input.outcome === "win" ? 8 : input.outcome === "draw" ? 4 : 1) + input.firstLocks + input.gateInvolvement * 2;
  if (final) evaluation *= 2;
  return { exp, evaluation };
}

function completeMatch(d: Draft, input: CareerMatchOutcomeInput, rng: Rng, messages: string[]): string | null {
  if (d.processedMatchIds.includes(input.matchId)) {
    // 冪等：同じ試合の報酬は二度付与しない
    messages.push("この試合の結果は確定済みです");
    return null;
  }
  const pm = d.pendingMatch;
  if (!pm || pm.matchId !== input.matchId) return "予定されていない試合です";
  const reward = careerMatchReward(input, pm.final);
  d.exp = addExp(d.exp, reward.exp);
  d.evaluation += reward.evaluation;
  if (input.outcome === "win" && rng.chance(0.5)) setCondition(d, 1);
  if (input.outcome === "loss" && rng.chance(0.3)) setCondition(d, -1);
  setEnergy(d, -10);
  const record: CareerMatchRecord = {
    turn: d.turn,
    matchId: input.matchId,
    label: pm.label,
    opponentName: pm.opponentName,
    outcome: input.outcome,
    reason: input.reason,
    hits: input.hits,
    firstLocks: input.firstLocks,
    gateInvolvement: input.gateInvolvement,
    disabled: input.disabled,
    expGained: reward.exp,
    evaluationGained: reward.evaluation,
  };
  d.matches = d.matches.concat(record);
  d.processedMatchIds = d.processedMatchIds.concat(input.matchId);
  const outcomeLabel = input.outcome === "win" ? "勝利" : input.outcome === "draw" ? "引き分け" : "敗北";
  const msg = `${pm.label} vs ${pm.opponentName}：${outcomeLabel}（評価 +${reward.evaluation}、経験点 ${expText(reward.exp)}）`;
  messages.push(msg);
  pushLog(d, "match", msg);
  advanceTurn(d, rng);
  return null;
}

/**
 * 育成コマンドを適用する（純粋関数）。検証→新状態＋メッセージ。
 * 不正なコマンドは状態を変えずにエラーを返す。
 */
export function applyCareerCommand(state: CareerState, cmd: CareerCommand, ctx: { now: string }): CareerResult {
  const d = draftOf(state);
  const rng = rngOf(d);
  const messages: string[] = [];
  let error: string | null = null;
  switch (cmd.type) {
    case "act": {
      if (d.phase !== "action") return { ok: false, error: "今は行動を選べません" };
      error = doAction(d, cmd.action, cmd.npcId, rng, messages);
      if (error) return { ok: false, error };
      queueEvents(d, { lastAction: cmd.action, lastNpc: cmd.npcId ?? null }, rng);
      finishTurn(d, rng);
      break;
    }
    case "chooseEvent": {
      if (d.phase !== "event") return { ok: false, error: "イベントはありません" };
      const pending = d.pendingEvents[0];
      if (!pending || pending.eventId !== cmd.eventId) return { ok: false, error: "イベントが一致しません" };
      const def = CAREER_EVENTS.find((e) => e.id === cmd.eventId);
      if (!def) return { ok: false, error: "不明なイベントです" };
      const choice = def.choices.find((c) => c.id === cmd.choiceId);
      if (!choice) return { ok: false, error: "不明な選択肢です" };
      if (!choiceAvailable(d as CareerState, choice)) return { ok: false, error: "この選択肢は選べません" };
      // 能力に応じて成功率が変わる選択肢（射撃勝負・救助・試作スーツ）
      const outcome = rng.weighted(choice.outcomes, (o) => outcomeWeight(d, def.id, choice.id, o, choice.outcomes));
      messages.push(outcome.text);
      applyEffects(d, outcome.effects, messages);
      if (def.id === "promotionReview" && choice.id === "accept") {
        const bonus = Math.min(20, Math.round(d.evaluation / 8));
        d.exp = addExp(d.exp, { technique: bonus, physical: bonus, tactics: bonus, mental: bonus });
        messages.push(`評価に応じた追加経験点 各+${bonus}`);
      }
      pushLog(d, "event", `【${def.title}】${choice.label} → ${outcome.text}`);
      d.pendingEvents = d.pendingEvents.slice(1);
      finishTurn(d, rng);
      break;
    }
    case "buyStat": {
      // 36ターン終了後も、選手名簿に登録するまでは残りの経験点を使える
      if (d.phase === "registered") return { ok: false, error: "選手名簿への登録後は購入できません" };
      const check = canBuyStat(d as CareerState, cmd.stat);
      if (!check.ok) return { ok: false, error: check.reason };
      const v = d.athlete.stats[cmd.stat];
      const type = STAT_EXP_TYPE[cmd.stat];
      d.exp = addExp(d.exp, { [type]: -statCost(v) });
      d.athlete = { ...d.athlete, stats: { ...d.athlete.stats, [cmd.stat]: v + 1 } };
      d.purchases = { ...d.purchases, [cmd.stat]: (d.purchases[cmd.stat] ?? 0) + 1 };
      break;
    }
    case "buySkill": {
      // 36ターン終了後も、選手名簿に登録するまでは残りの経験点を使える
      if (d.phase === "registered") return { ok: false, error: "選手名簿への登録後は購入できません" };
      const check = canBuySkill(d as CareerState, cmd.skillId);
      if (!check.ok) return { ok: false, error: check.reason };
      const skill = SKILL_CATALOG.get(cmd.skillId)!;
      const cost: Partial<Record<ExpType, number>> = {};
      for (const t of EXP_TYPES) cost[t] = -(skill.cost[t] ?? 0);
      d.exp = addExp(d.exp, cost);
      d.athlete = { ...d.athlete, skillIds: d.athlete.skillIds.concat(skill.id) };
      messages.push(`特殊能力「${skill.name}」を習得した`);
      pushLog(d, "growth", `特殊能力「${skill.name}」を習得した`);
      break;
    }
    case "completeMatch": {
      if (d.phase !== "match") {
        if (d.processedMatchIds.includes(cmd.matchId))
          return { ok: true, state, messages: ["この試合の結果は確定済みです"] };
        return { ok: false, error: "試合の予定がありません" };
      }
      error = completeMatch(d, cmd.result, rng, messages);
      if (error) return { ok: false, error };
      break;
    }
    case "graduate": {
      if (d.phase !== "graduation") return { ok: false, error: "まだ卒業できません" };
      d.phase = "registered";
      d.registeredAthleteId = registeredAthleteId(state);
      pushLog(d, "system", `${d.athlete.name}を選手名簿に登録した（${graduationRank(state)}ランク）`);
      messages.push("選手名簿に登録しました");
      break;
    }
  }
  d.rng = rng.state;
  d.updatedAt = ctx.now;
  return { ok: true, state: d as CareerState, messages };
}

function outcomeWeight(
  d: Draft,
  eventId: string,
  choiceId: string,
  o: { weight: number },
  all: readonly { weight: number }[],
): number {
  const stats = d.athlete.stats;
  const isSuccess = o === all[0];
  const skew = (stat: number) => (isSuccess ? o.weight * (0.5 + stat / 60) : o.weight);
  if (eventId === "leonDuel" && choiceId === "accept") return skew(stats.aim);
  if (eventId === "driftAccident" && choiceId === "rescue") return skew(stats.movement);
  if (eventId === "prototypeSuit" && choiceId === "try") return skew(stats.movement);
  return o.weight;
}

export function registeredAthleteId(state: CareerState): string {
  return `grad_${state.id}`;
}

/**
 * 卒業ランク。ランク点 = 総合 + 評価/10 + 特殊能力数×1.5。
 * 計測（scripts/balanceSuite.ts career）では、計画的な育成で平均75前後（A/B境界）、
 * 休養・交流中心で70前後（B）になるように閾値を置いている。
 */
export function graduationRank(state: CareerState): string {
  const score = overallRating(state.athlete.stats) + state.evaluation / 10 + state.athlete.skillIds.length * 1.5;
  if (score >= 84) return "S";
  if (score >= 75) return "A";
  if (score >= 66) return "B";
  if (score >= 57) return "C";
  return "D";
}

/** 卒業時の登録スナップショット。以後の試合で能力は変化しない。 */
export function toRegisteredAthlete(state: CareerState, now: string): Athlete {
  const record = state.matches.reduce(
    (acc, m) => ({
      wins: acc.wins + (m.outcome === "win" ? 1 : 0),
      draws: acc.draws + (m.outcome === "draw" ? 1 : 0),
      losses: acc.losses + (m.outcome === "loss" ? 1 : 0),
    }),
    { wins: 0, draws: 0, losses: 0 },
  );
  return {
    id: registeredAthleteId(state),
    name: state.athlete.name,
    stats: state.athlete.stats,
    skillIds: state.athlete.skillIds,
    personality: state.athlete.personality,
    dominantHand: state.athlete.dominantHand,
    aptitude: state.athlete.aptitude,
    appearance: state.athlete.appearance,
    careerId: state.id,
    origin: "career",
    preferredRole: state.athlete.preferredRole,
    registeredAt: now,
    profile: {
      graduationRank: graduationRank(state),
      evaluation: state.evaluation,
      matchRecord: record,
      note: `${state.matches.length}試合出場・特殊能力${state.athlete.skillIds.length}個`,
    },
  };
}

export function statKeyCost(state: CareerState, stat: StatKey): { type: ExpType; cost: number } {
  return { type: STAT_EXP_TYPE[stat], cost: statCost(state.athlete.stats[stat]) };
}
