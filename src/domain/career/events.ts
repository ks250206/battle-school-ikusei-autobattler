import type { Rng } from "../../shared/rng";
import type { ExpType } from "../athlete/skills";
import type { StatKey } from "../athlete/stats";
import type { Aptitude, Personality, Role } from "../athlete/types";
import { monthOfTurn, yearOfTurn } from "./calendar";
import type { ActionId, CareerState } from "./types";

export type EventLocation =
  | "zeroGHall"
  | "shootingRange"
  | "observationDeck"
  | "cafeteria"
  | "tacticsRoom"
  | "corridor"
  | "lockerRoom"
  | "auditorium"
  | "infirmary"
  | "workshop";

export type EventTime = "morning" | "afternoon" | "evening" | "night";

export type EventExpression = "neutral" | "smile" | "serious" | "surprised" | "smirk";

/** ADV形式の1コマ（話者・表情・台詞）。 */
export type DialogueBeat = Readonly<{
  /** NPC id / "player" / 省略時はナレーション */
  speaker?: string;
  expression?: EventExpression;
  text: string;
}>;

/** イベント効果（データ駆動）。 */
export type CareerEffect =
  | { readonly type: "exp"; readonly exp: Readonly<Partial<Record<ExpType, number>>> }
  | { readonly type: "energy"; readonly value: number }
  | { readonly type: "condition"; readonly value: number }
  | { readonly type: "stat"; readonly stat: StatKey; readonly value: number }
  | { readonly type: "friendship"; readonly npcId: string; readonly value: number }
  | { readonly type: "flag"; readonly flag: string }
  | { readonly type: "skill"; readonly skillId: string }
  | { readonly type: "evaluation"; readonly value: number }
  | { readonly type: "injury"; readonly turns: number }
  | { readonly type: "role"; readonly role: Role }
  | { readonly type: "personality"; readonly stat: keyof Personality; readonly value: number };

export type EventCondition = Readonly<{
  turns?: readonly number[];
  minTurn?: number;
  maxTurn?: number;
  months?: readonly number[];
  years?: readonly number[];
  flags?: readonly string[];
  notFlags?: readonly string[];
  friendship?: Readonly<{ npcId: string; min?: number; max?: number }>;
  minEnergy?: number;
  maxEnergy?: number;
  minCondition?: number;
  maxCondition?: number;
  /** 直前の行動がいずれか */
  afterActions?: readonly ActionId[];
  /** 直前の交流相手 */
  withNpc?: string;
  minStats?: Readonly<Partial<Record<StatKey, number>>>;
  notSkills?: readonly string[];
  minEvaluation?: number;
  /** 選手の役割・素質・性格条件 */
  roles?: readonly Role[];
  aptitudes?: readonly Aptitude[];
  minPersonality?: Readonly<Partial<Personality>>;
  maxPersonality?: Readonly<Partial<Personality>>;
  /** 試合結果連動条件 */
  lastMatchOutcome?: "win" | "draw" | "loss";
  /** 直前の試合が直近何ターン以内だったか（例: 1 = 直前のターンが試合） */
  afterMatchWithinTurns?: number;
  minWins?: number;
  minWinStreak?: number;
  lastMatchHero?: boolean;
  lastMatchDisabled?: boolean;
}>;

export type EventOutcome = Readonly<{
  weight: number;
  text: string;
  /** 選択後の結末掛け合い（省略時は text のみ） */
  beats?: readonly DialogueBeat[];
  effects: readonly CareerEffect[];
}>;

export type EventChoice = Readonly<{
  id: string;
  label: string;
  /** 選択前に示すリスク・リターン */
  hint: string;
  requires?: EventCondition;
  outcomes: readonly EventOutcome[];
}>;

export type CareerEventDef = Readonly<{
  id: string;
  title: string;
  kind: "fixed" | "random";
  /** 登場人物（CareerNpc の id） */
  speaker?: string;
  /** 場面背景と時間帯（省略時はデフォルト推定） */
  location?: EventLocation;
  time?: EventTime;
  /** 物語カテゴリ（バッジ表示用） */
  category?: "story" | "character" | "match" | "training" | "campus";
  /** 要約・導入文（後方互換・ログ用） */
  text: string;
  /** 複数コマの掛け合い劇 */
  beats?: readonly DialogueBeat[];
  condition: EventCondition;
  /** ランダムイベントの重み */
  weight: number;
  /** 最大発生回数 */
  maxOccurrences: number;
  /** 再発までの最小ターン数 */
  cooldownTurns: number;
  choices: readonly EventChoice[];
}>;

export type EventContext = Readonly<{ lastAction: ActionId | null; lastNpc: string | null }>;

function currentWinStreak(state: CareerState): number {
  let streak = 0;
  for (let i = state.matches.length - 1; i >= 0; i--) {
    if (state.matches[i]!.outcome === "win") streak++;
    else break;
  }
  return streak;
}

export function conditionMet(state: CareerState, c: EventCondition, ctx: EventContext): boolean {
  const t = state.turn;
  if (c.turns && !c.turns.includes(t)) return false;
  if (c.minTurn !== undefined && t < c.minTurn) return false;
  if (c.maxTurn !== undefined && t > c.maxTurn) return false;
  if (c.months && !c.months.includes(monthOfTurn(t))) return false;
  if (c.years && !c.years.includes(yearOfTurn(t))) return false;
  if (c.flags && !c.flags.every((f) => state.flags.includes(f))) return false;
  if (c.notFlags && c.notFlags.some((f) => state.flags.includes(f))) return false;
  if (c.friendship) {
    const v = state.friendship[c.friendship.npcId] ?? 0;
    if (c.friendship.min !== undefined && v < c.friendship.min) return false;
    if (c.friendship.max !== undefined && v > c.friendship.max) return false;
  }
  if (c.minEnergy !== undefined && state.energy < c.minEnergy) return false;
  if (c.maxEnergy !== undefined && state.energy > c.maxEnergy) return false;
  if (c.minCondition !== undefined && state.condition < c.minCondition) return false;
  if (c.maxCondition !== undefined && state.condition > c.maxCondition) return false;
  if (c.afterActions && (!ctx.lastAction || !c.afterActions.includes(ctx.lastAction))) return false;
  if (c.withNpc && ctx.lastNpc !== c.withNpc) return false;
  if (c.minStats) {
    for (const [k, v] of Object.entries(c.minStats)) {
      if (state.athlete.stats[k as StatKey] < (v ?? 0)) return false;
    }
  }
  if (c.notSkills && c.notSkills.some((s) => state.athlete.skillIds.includes(s))) return false;
  if (c.minEvaluation !== undefined && state.evaluation < c.minEvaluation) return false;
  if (c.roles && !c.roles.includes(state.athlete.preferredRole)) return false;
  if (c.aptitudes && !c.aptitudes.includes(state.athlete.aptitude)) return false;
  if (c.minPersonality) {
    for (const [k, v] of Object.entries(c.minPersonality)) {
      if (state.athlete.personality[k as keyof Personality] < (v ?? 0)) return false;
    }
  }
  if (c.maxPersonality) {
    for (const [k, v] of Object.entries(c.maxPersonality)) {
      if (state.athlete.personality[k as keyof Personality] > (v ?? 100)) return false;
    }
  }
  const lastMatch = state.matches[state.matches.length - 1];
  if (c.lastMatchOutcome && (!lastMatch || lastMatch.outcome !== c.lastMatchOutcome)) return false;
  if (c.afterMatchWithinTurns !== undefined) {
    if (!lastMatch || t - lastMatch.turn > c.afterMatchWithinTurns || t <= lastMatch.turn) return false;
  }
  if (c.minWins !== undefined) {
    const wins = state.matches.filter((m) => m.outcome === "win").length;
    if (wins < c.minWins) return false;
  }
  if (c.minWinStreak !== undefined && currentWinStreak(state) < c.minWinStreak) return false;
  if (c.lastMatchHero) {
    if (!lastMatch || (lastMatch.gateInvolvement < 1 && lastMatch.firstLocks < 2)) return false;
  }
  if (c.lastMatchDisabled && (!lastMatch || !lastMatch.disabled)) return false;
  return true;
}

/** 発生上限・再発制限を満たすか。 */
export function eventAvailable(state: CareerState, def: CareerEventDef): boolean {
  const h = state.eventHistory[def.id];
  if (!h) return true;
  if (h.count >= def.maxOccurrences) return false;
  return state.turn - h.lastTurn >= def.cooldownTurns;
}

/** 現在の状態で発生するイベント（固定は全て、ランダムは確率で最大1件）。 */
export function rollEvents(
  state: CareerState,
  defs: readonly CareerEventDef[],
  ctx: EventContext,
  rng: Rng,
  randomChance: number,
): CareerEventDef[] {
  const out: CareerEventDef[] = [];
  for (const d of defs) {
    if (d.kind === "fixed" && eventAvailable(state, d) && conditionMet(state, d.condition, ctx)) out.push(d);
  }
  const candidates = defs.filter(
    (d) => d.kind === "random" && eventAvailable(state, d) && conditionMet(state, d.condition, ctx),
  );
  if (candidates.length > 0 && rng.chance(randomChance)) {
    out.push(rng.weighted(candidates, (d) => d.weight));
  }
  return out;
}

export function choiceAvailable(state: CareerState, choice: EventChoice): boolean {
  return !choice.requires || conditionMet(state, choice.requires, { lastAction: null, lastNpc: null });
}

/** イベントのデフォルト背景を推定する。 */
export function resolveEventLocation(def: CareerEventDef): EventLocation {
  if (def.location) return def.location;
  if (def.speaker === "kirishima") return "zeroGHall";
  if (def.speaker === "leon") return "shootingRange";
  if (def.speaker === "sou") return "tacticsRoom";
  if (def.speaker === "mina") return "cafeteria";
  if (def.speaker === "ren") return "workshop";
  if (def.speaker === "haruka") return "corridor";
  return "observationDeck";
}
