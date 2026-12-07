import { CAREER_EVENTS } from "../../data/careerEvents";
import { CAREER_NPCS, careerNpc, RIVAL_SCHOOLS, rivalSchoolByName } from "../../data/careerNpcs";
import { MAP_IDS } from "../../data/maps";
import { SKILL_CATALOG } from "../../data/skills";
import { clamp } from "../../shared/math";
import { Rng } from "../../shared/rng";
import { APTITUDE_ROLE, generateInitialStats } from "../athlete/generate";
import { EXP_TYPES, type ExpPoints, type ExpType } from "../athlete/skills";
import { clampStat, overallRating, STAT_LABELS, type StatKey } from "../athlete/stats";
import {
  type Appearance,
  type Aptitude,
  type Athlete,
  type DominantHand,
  PERSONALITY_LABELS,
  type Personality,
} from "../athlete/types";
import { FINAL_TURN, isMatchTurn, MATCH_LABELS, monthOfTurn, turnLabel } from "./calendar";
import {
  type CareerEffect,
  choiceAvailable,
  type DialogueBeat,
  type EventContext,
  type EventLocation,
  type EventTime,
  resolveEventLocation,
  rollEvents,
} from "./events";
import { rivalTacticsForTurn } from "./careerMatch";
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
  type CareerActionFeedback,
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
export const RANDOM_EVENT_CHANCE = 0.58;
const LOG_LIMIT = 240;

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
        messages.push(`${STAT_LABELS[e.stat].name} ${e.value > 0 ? "+" : ""}${e.value}`);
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
      case "personality": {
        const cur = d.athlete.personality[e.stat];
        const nextVal = clamp(Math.round(cur + e.value), 0, 100);
        d.athlete = { ...d.athlete, personality: { ...d.athlete.personality, [e.stat]: nextVal } };
        messages.push(`性格「${PERSONALITY_LABELS[e.stat]}」${e.value > 0 ? "+" : ""}${e.value}`);
        break;
      }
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

function doAction(
  d: Draft,
  action: ActionId,
  npcId: string | undefined,
  rng: Rng,
  messages: string[],
): { error: string | null; feedback?: CareerActionFeedback } {
  const def = actionDef(action);
  if (action === "socialize") {
    if (!npcId || !careerNpc(npcId)) return { error: "交流する相手を選んでください" };
  }
  const energyBefore = d.energy;
  const conditionBefore = d.condition;
  const injured = d.injuryTurns > 0;
  const isTraining = action !== "rest" && action !== "socialize";
  // 絶好調・好調かつ非負傷時に大成功チャンス
  const greatChance =
    isTraining && !injured ? 0.08 + (d.condition >= 3 ? 0.08 : 0) + (d.condition === 4 ? 0.06 : 0) : 0;
  const greatSuccess = greatChance > 0 && rng.chance(greatChance);
  const mult =
    energyMult(energyBefore) *
    CONDITION_MULT[d.condition] *
    repetitionMult(d.recentActions, action) *
    (injured ? INJURY_MULT : 1) *
    (greatSuccess ? 1.35 : 1) *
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

  let text = greatSuccess ? `【大成功！】${def.name}` : `${def.name}`;
  let friendshipDelta: { npcId: string; value: number } | undefined;
  if (action === "rest") {
    if (rng.chance(0.55)) setCondition(d, 1);
    text += `：体力が回復した（${CONDITION_LABELS[d.condition]}）`;
  } else if (action === "socialize") {
    const npc = careerNpc(npcId!)!;
    const fGain = rng.int(8, 12);
    addFriendship(d, npc.id, fGain);
    friendshipDelta = { npcId: npc.id, value: fGain };
    if (rng.chance(0.3)) setCondition(d, 1);
    text += `：${npc.name}と過ごした（友情 +${fGain}）`;
  } else {
    text += `：${expText(gained)}`;
    if (action === "jointDrill") {
      addFriendship(d, "mina", 3);
      addFriendship(d, "sou", 3);
    }
    if (action === "zeroG") addFriendship(d, "kirishima", 2);
    if (action === "tacticsStudy") addFriendship(d, "sou", 1);
    if (action === "shooting") addFriendship(d, "leon", 1);
    if (action === "mental") addFriendship(d, "haruka", 1);
  }
  messages.push(text);
  pushLog(d, "action", text);

  // 低体力での高負荷訓練は負傷リスク
  let newlyInjured = false;
  if (def.heavy && energyBefore < 30) {
    const p = (30 - energyBefore) / 50 + 0.05;
    if (rng.chance(p)) {
      const turns = rng.int(1, 2);
      d.injuryTurns = Math.max(d.injuryTurns, turns);
      newlyInjured = true;
      const msg = `無理がたたって負傷した（${turns}ターン練習効率低下）`;
      messages.push(msg);
      pushLog(d, "action", msg);
    }
  }
  d.recentActions = d.recentActions.concat(action).slice(-6);
  return {
    error: null,
    feedback: {
      greatSuccess,
      expDelta: Object.keys(gained).length > 0 ? gained : undefined,
      energyDelta: d.energy - energyBefore,
      conditionDelta: d.condition - conditionBefore,
      injured: newlyInjured,
      friendshipDelta,
    },
  };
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
  if (pm.final) {
    const flag = input.outcome === "win" ? "finalChampion" : input.outcome === "draw" ? "finalDraw" : "finalRunnerUp";
    if (!d.flags.includes(flag)) d.flags = d.flags.concat(flag);
  }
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
  const d = draftOf(normalizeCareer(state));
  const rng = rngOf(d);
  const messages: string[] = [];
  let feedback: CareerActionFeedback | undefined;
  let error: string | null = null;
  switch (cmd.type) {
    case "act": {
      if (d.phase !== "action") return { ok: false, error: "今は行動を選べません" };
      const actRes = doAction(d, cmd.action, cmd.npcId, rng, messages);
      if (actRes.error) return { ok: false, error: actRes.error };
      feedback = actRes.feedback;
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
      // 能力に応じて成功率が変わる選択肢（射撃勝負・救助・試作スーツ等）
      const outcome = rng.weighted(choice.outcomes, (o) => outcomeWeight(d, def.id, choice.id, o, choice.outcomes));
      messages.push(outcome.text);
      const effectMsgs: string[] = [];
      applyEffects(d, outcome.effects, effectMsgs);
      if (def.id === "promotionReview" && choice.id === "accept") {
        const bonus = Math.min(20, Math.round(d.evaluation / 8));
        d.exp = addExp(d.exp, { technique: bonus, physical: bonus, tactics: bonus, mental: bonus });
        effectMsgs.push(`評価に応じた追加経験点 各+${bonus}`);
      }
      messages.push(...effectMsgs);
      feedback = {
        eventOutcome: {
          eventId: def.id,
          title: def.title,
          choiceLabel: choice.label,
          text: outcome.text,
          speaker: def.speaker,
          location: resolveEventLocation(def),
          time: def.time ?? "afternoon",
          beats: outcome.beats,
          effects: effectMsgs,
        },
      };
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
      const epithet = computeEpithet(state);
      pushLog(d, "system", `${d.athlete.name}を選手名簿に登録した（${graduationRank(state)}ランク／${epithet}）`);
      messages.push(`選手名簿に登録しました（称号：${epithet}）`);
      break;
    }
  }
  d.rng = rng.state;
  d.updatedAt = ctx.now;
  return { ok: true, state: d as CareerState, messages, feedback };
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
  if (eventId === "renSuitTuning" && choiceId === "overclock") return skew(stats.movement);
  if (eventId === "harukaSparring" && choiceId === "command") return skew(stats.leadership);
  if (eventId === "roleRunnerTrial" && choiceId === "sprint") return skew(stats.movement);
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

/** 旧バージョンの保存データを最新仕様へ安全に補完する（既存値は上書きしない）。 */
export function normalizeCareer(state: CareerState): CareerState {
  let friendship = state.friendship;
  let friendshipChanged = false;
  for (const npc of CAREER_NPCS) {
    if (!Object.hasOwn(friendship, npc.id)) {
      if (!friendshipChanged) {
        friendship = { ...friendship };
        friendshipChanged = true;
      }
      (friendship as Record<string, number>)[npc.id] = npc.initialFriendship;
    }
  }
  let flags = state.flags;
  const finalMatch = state.matches.find((m) => m.turn === FINAL_TURN);
  if (
    finalMatch &&
    !flags.includes("finalChampion") &&
    !flags.includes("finalRunnerUp") &&
    !flags.includes("finalDraw")
  ) {
    const derived =
      finalMatch.outcome === "win" ? "finalChampion" : finalMatch.outcome === "draw" ? "finalDraw" : "finalRunnerUp";
    flags = flags.concat(derived);
  }
  if (!friendshipChanged && flags === state.flags) return state;
  return { ...state, friendship, flags };
}

function finalOutcomeOf(state: CareerState): "win" | "draw" | "loss" | null {
  if (state.flags.includes("finalChampion")) return "win";
  if (state.flags.includes("finalDraw")) return "draw";
  if (state.flags.includes("finalRunnerUp")) return "loss";
  return state.matches.find((m) => m.turn === FINAL_TURN)?.outcome ?? null;
}

/** 育成の軌跡から二つ名（称号）を決定する。 */
export function computeEpithet(state: CareerState): string {
  const s = state.athlete.stats;
  const skills = new Set(state.athlete.skillIds);
  const wins = state.matches.filter((m) => m.outcome === "win").length;
  const totalGates = state.matches.reduce((a, m) => a + m.gateInvolvement, 0);
  const rank = graduationRank(state);
  const wonFinal = finalOutcomeOf(state) === "win";

  if (wonFinal && rank === "S") return "無重力の絶対王者";
  if (wonFinal && state.flags.includes("leonPromise")) return "約束の頂を制す者";
  if (skills.has("geniusCommander") && s.leadership >= 65) return "軌道上の指揮官";
  if (skills.has("synergy") && (state.friendship.mina ?? 0) >= 75) return "共鳴する双星";
  if (skills.has("maverick") && s.aim >= 65) return "孤高の異端エース";
  if (wonFinal) return "最終大会の覇者";
  if (wins >= 7) return "常勝のゼロG世代";
  if (totalGates >= 5 || (state.athlete.preferredRole === "runner" && s.movement >= 65)) return "無重力の閃光";
  if (s.aim >= 68 || skills.has("precisionShot")) return "零距離の精密狙撃手";
  if (s.tactics >= 68 || skills.has("tacticalInnovation")) return "三次元の盤面支配者";
  if (s.mental >= 68 || skills.has("composure")) return "不動の軌道守護者";
  if (s.spatial >= 68 || skills.has("spaceControl")) return "全天周の観測者";
  if (state.athlete.preferredRole === "defender") return "鉄壁の門番";
  if (state.athlete.preferredRole === "supporter") return "蒼穹の潤滑油";
  if (state.athlete.preferredRole === "scout") return "死角を貫く斥候";
  if (rank === "S" || rank === "A") return "アカデミーの星";
  return "軌道上の挑戦者";
}

export type PreMatchBriefing = Readonly<{
  location: EventLocation;
  time: EventTime;
  schoolMotto: string;
  aceName: string;
  beats: readonly DialogueBeat[];
}>;

/** 定期試合前のロッカールーム掛け合いを生成する。 */
export function buildPreMatchBriefing(state: CareerState, pm: PendingCareerMatch): PreMatchBriefing {
  if (pm.final) {
    const hasLeon = state.flags.includes("leonPromise");
    return {
      location: "lockerRoom",
      time: "evening",
      schoolMotto: "各校トップが集う頂上決戦",
      aceName: "レオン・ヴァイス",
      beats: [
        {
          speaker: "sou",
          expression: "serious",
          text: "「……相手は選抜連合。しかも特進クラスからレオン・ヴァイスがアタッカー筆頭で名を連ねている」",
        },
        ...(hasLeon
          ? [
              {
                speaker: "leon",
                expression: "smirk" as const,
                text: "「待っていたぞ。――約束通り決勝のコートだ。三年間のすべてをここでぶつけろ」",
              },
            ]
          : []),
        {
          speaker: "mina",
          expression: "smile",
          text: "「ここまで一緒にやってきたんだもん。絶対に勝って、最高の卒業にしよう！」",
        },
        {
          speaker: "kirishima",
          expression: "serious",
          text: "「余計な言葉はいらん。壁を蹴れ、仲間を信じろ。――出撃だ！」",
        },
      ],
    };
  }
  const school = rivalSchoolByName(pm.opponentName);
  const ace = school?.aceName ?? "エース選手";
  const tactics = rivalTacticsForTurn(pm.turn);
  const tacticsAdvice =
    tactics.formation === "flank"
      ? "今節は側方展開からの消耗戦を狙ってくる。死角からの回り込みと部位ロックに警戒しろ。"
      : tactics.gatePriority >= 65
        ? "今節は中央から強気にゲート突破を狙う布陣だ。パネル前の守備と先手争いが鍵になる。"
        : "今節は中央主体のバランス陣形だ。射線の通し合いと同時起動の呼吸で上回ろう。";
  const beats: DialogueBeat[] = [
    {
      speaker: "sou",
      expression: "neutral",
      text: `「対戦相手は${pm.opponentName}。注目はエースの${ace}だ。${tacticsAdvice}」`,
    },
    {
      speaker: "mina",
      expression: "smile",
      text:
        state.matches.length === 0
          ? "「いよいよ初めての公式演習だね！ 緊張するけど、合図したらすぐパネル合わせるよ！」"
          : "「準備はバッチリ！ 今の私たちならきっと押し切れるよ！」",
    },
  ];
  return {
    location: "lockerRoom",
    time: "afternoon",
    schoolMotto: school?.motto ?? "公式対抗戦",
    aceName: ace,
    beats,
  };
}

export type GraduationEpilogue = Readonly<{
  epithet: string;
  rank: string;
  closestNpcId: string;
  closestNpcName: string;
  closestNpcTitle: string;
  closestFriendship: number;
  farewellQuote: string;
  highlights: readonly string[];
}>;

/** 卒業式エピローグと3年間ハイライトを構築する。 */
export function buildGraduationEpilogue(state: CareerState): GraduationEpilogue {
  const rank = graduationRank(state);
  const epithet = computeEpithet(state);
  let bestNpc = CAREER_NPCS[0]!;
  let bestVal = -1;
  for (const npc of CAREER_NPCS) {
    const v = state.friendship[npc.id] ?? npc.initialFriendship;
    if (v > bestVal) {
      bestVal = v;
      bestNpc = npc;
    }
  }
  const wins = state.matches.filter((m) => m.outcome === "win").length;
  const totalHits = state.matches.reduce((a, m) => a + m.hits, 0);
  const totalGates = state.matches.reduce((a, m) => a + m.gateInvolvement, 0);
  const highlights: string[] = [
    `公式戦通算 ${wins}勝${state.matches.filter((m) => m.outcome === "loss").length}敗${state.matches.filter((m) => m.outcome === "draw").length}分`,
    `通算命中 ${totalHits}発・ゲート攻略関与 ${totalGates}回`,
  ];
  const fin = finalOutcomeOf(state);
  if (fin === "win") highlights.push("最終大会で選抜連合を撃破し優勝！");
  else if (fin === "draw") highlights.push("最終大会で選抜連合と互角の死闘を演じ引き分けた");
  if (state.flags.includes("leonPromise")) highlights.push("ライバル・レオンと決勝の約束を果たした");
  if (state.flags.includes("tacticsClub")) highlights.push("戦術研究会で三次元戦術の理論を磨いた");
  if (state.athlete.skillIds.includes("synergy")) highlights.push("白瀬ミナと「阿吽の呼吸」の連携を完成させた");
  else if (state.flags.includes("synergyHint")) highlights.push("白瀬ミナとの演習で「阿吽の呼吸」の兆しを掴んだ");
  if (state.flags.includes("renTuned")) highlights.push("神崎レンと共に特注スーツの限界調整に挑んだ");
  if (state.flags.includes("harukaBanner")) highlights.push("橘ハルカ主将からアカデミーの旗を託された");
  return {
    epithet,
    rank,
    closestNpcId: bestNpc.id,
    closestNpcName: bestNpc.name,
    closestNpcTitle: bestNpc.title,
    closestFriendship: bestVal,
    farewellQuote: bestNpc.farewellQuote,
    highlights,
  };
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
  const epithet = computeEpithet(state);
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
      epithet,
      evaluation: state.evaluation,
      matchRecord: record,
      note: `【${epithet}】${state.matches.length}試合出場・特殊能力${state.athlete.skillIds.length}個`,
    },
  };
}

export function statKeyCost(state: CareerState, stat: StatKey): { type: ExpType; cost: number } {
  return { type: STAT_EXP_TYPE[stat], cost: statCost(state.athlete.stats[stat]) };
}
