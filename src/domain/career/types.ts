import type { ExpPoints } from "../athlete/skills";
import type { Stats, StatKey } from "../athlete/stats";
import type { Appearance, Aptitude, DominantHand, Personality, Role } from "../athlete/types";
import type { RngState } from "../../shared/rng";

export const CAREER_TURNS = 36;
export const CAREER_STATE_VERSION = 1;

/** 調子：0=絶不調 1=不調 2=普通 3=好調 4=絶好調 */
export type Condition = 0 | 1 | 2 | 3 | 4;
export const CONDITION_LABELS = ["絶不調", "不調", "普通", "好調", "絶好調"] as const;
export const CONDITION_MULT = [0.75, 0.9, 1, 1.1, 1.2] as const;

export type TrainingId = "shooting" | "zeroG" | "tacticsStudy" | "jointDrill" | "mental";
export type ActionId = TrainingId | "socialize" | "rest";

/** 育成中の選手（登録スナップショットとは別）。 */
export type CareerAthlete = Readonly<{
  name: string;
  stats: Stats;
  skillIds: readonly string[];
  personality: Personality;
  dominantHand: DominantHand;
  aptitude: Aptitude;
  appearance: Appearance;
  preferredRole: Role;
}>;

export type CareerMatchRecord = Readonly<{
  turn: number;
  matchId: string;
  label: string;
  opponentName: string;
  outcome: "win" | "draw" | "loss";
  reason: string;
  /** 本人の試合内指標（報酬計算に使用） */
  hits: number;
  firstLocks: number;
  gateInvolvement: number;
  disabled: boolean;
  expGained: ExpPoints;
  evaluationGained: number;
}>;

/** 定期試合の予定（確定前）。 */
export type PendingCareerMatch = Readonly<{
  matchId: string;
  turn: number;
  label: string;
  opponentName: string;
  opponentShort: string;
  opponentLevel: number;
  mapId: string;
  seed: number;
  final: boolean;
}>;

export type PendingEvent = Readonly<{
  eventId: string;
  /** 選択肢なし（結果表示のみ）のイベントでは確認のみ */
}>;

export type CareerLogEntry = Readonly<{
  turn: number;
  kind: "action" | "event" | "match" | "growth" | "system";
  text: string;
}>;

export type CareerPhase = "action" | "event" | "match" | "graduation" | "registered";

export type CareerState = Readonly<{
  version: number;
  id: string;
  seed: number;
  createdAt: string;
  updatedAt: string;
  /** 0〜35。36で卒業。 */
  turn: number;
  phase: CareerPhase;
  athlete: CareerAthlete;
  /** 初期生成時の能力（記録用） */
  initialStats: Stats;
  energy: number;
  condition: Condition;
  exp: ExpPoints;
  friendship: Readonly<Record<string, number>>;
  evaluation: number;
  /** 残り負傷ターン（練習効率低下） */
  injuryTurns: number;
  flags: readonly string[];
  /** イベントごとの発生回数と最終発生ターン */
  eventHistory: Readonly<Record<string, { count: number; lastTurn: number }>>;
  /** 直近の行動（効率逓減の判定） */
  recentActions: readonly ActionId[];
  pendingEvents: readonly PendingEvent[];
  pendingMatch: PendingCareerMatch | null;
  matches: readonly CareerMatchRecord[];
  /** 確定済みの試合ID（報酬の冪等性） */
  processedMatchIds: readonly string[];
  log: readonly CareerLogEntry[];
  rng: RngState;
  /** 能力購入の累計（記録） */
  purchases: Readonly<Partial<Record<StatKey, number>>>;
  registeredAthleteId: string | null;
}>;

export type CareerCommand =
  | { type: "act"; action: ActionId; npcId?: string }
  | { type: "chooseEvent"; eventId: string; choiceId: string }
  | { type: "buyStat"; stat: StatKey }
  | { type: "buySkill"; skillId: string }
  | { type: "completeMatch"; matchId: string; result: CareerMatchOutcomeInput }
  | { type: "graduate" };

/** 試合結果から育成に渡す情報（MatchResult から抽出）。 */
export type CareerMatchOutcomeInput = Readonly<{
  matchId: string;
  outcome: "win" | "draw" | "loss";
  reason: string;
  hits: number;
  firstLocks: number;
  gateInvolvement: number;
  disabled: boolean;
  panelSec: number;
}>;

export type CareerActionFeedback = Readonly<{
  greatSuccess?: boolean;
  expDelta?: Readonly<Partial<Record<"technique" | "physical" | "tactics" | "mental", number>>>;
  energyDelta?: number;
  conditionDelta?: number;
  injured?: boolean;
  friendshipDelta?: Readonly<{ npcId: string; value: number }>;
  eventOutcome?: Readonly<{
    eventId: string;
    title: string;
    choiceLabel: string;
    text: string;
    speaker?: string;
    location?: string;
    time?: string;
    beats?: readonly { speaker?: string; expression?: string; text: string }[];
    effects: readonly string[];
  }>;
}>;

export type CareerResult =
  | { ok: true; state: CareerState; messages: readonly string[]; feedback?: CareerActionFeedback }
  | { ok: false; error: string };
