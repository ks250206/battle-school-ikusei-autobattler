import type { Athlete, Role } from "../athlete/types";
import type { PersonalWeights, Tactics } from "../team/tactics";

export type TeamId = "blue" | "red";
export const TEAM_IDS: readonly TeamId[] = ["blue", "red"];

export function otherTeam(t: TeamId): TeamId {
  return t === "blue" ? "red" : "blue";
}

/** 陣営の攻撃方向（+X または -X）。blue は -X 側ゲートを守り +X 側を攻める。 */
export function attackSign(t: TeamId): 1 | -1 {
  return t === "blue" ? 1 : -1;
}

export const TEAM_LABELS: Readonly<Record<TeamId, { name: string; mark: string }>> = {
  blue: { name: "ブルー", mark: "▲" },
  red: { name: "レッド", mark: "■" },
};

export type Limb = "leftArm" | "rightArm" | "leftLeg" | "rightLeg" | "torso";
export const LIMBS: readonly Limb[] = ["leftArm", "rightArm", "leftLeg", "rightLeg", "torso"];
export const LIMB_LABELS: Readonly<Record<Limb, string>> = {
  leftArm: "左腕",
  rightArm: "右腕",
  leftLeg: "左脚",
  rightLeg: "右脚",
  torso: "胴体",
};
export const LIMB_BIT: Readonly<Record<Limb, number>> = {
  leftArm: 1,
  rightArm: 2,
  leftLeg: 4,
  rightLeg: 8,
  torso: 16,
};

export type PanelId = "A" | "B";

/** 試合に投入する選手（育成記録ではなく試合用スナップショット） */
export type MatchAthlete = Readonly<{
  athlete: Athlete;
  role: Role;
  slot: number;
  weights: PersonalWeights;
  /** 試合内の背番号 1〜8 */
  number: number;
}>;

export type MatchTeam = Readonly<{
  teamId: TeamId;
  /** 保存チームID（NPC等） */
  sourceTeamId: string | null;
  name: string;
  short: string;
  members: readonly MatchAthlete[];
  captainId: string;
  tactics: Tactics;
}>;

export type MatchConfig = Readonly<{
  matchId: string;
  seed: number;
  mapId: string;
  simVersion: string;
  teams: Readonly<Record<TeamId, MatchTeam>>;
  /** 試合時間（秒）。テスト用に短縮可能。 */
  durationSec: number;
}>;

export type EndReason = "gate" | "elimination" | "timeout" | "simultaneous";

export type MatchEvent =
  | {
      type: "shot";
      tick: number;
      shooterId: string;
      from: readonly [number, number, number];
      to: readonly [number, number, number];
      hitId: string | null;
      limb: Limb | null;
      friendly: boolean;
    }
  | {
      type: "lock";
      tick: number;
      shooterId: string;
      targetId: string;
      limb: Limb;
      targetInFlight: boolean;
      distance: number;
    }
  | { type: "disabled"; tick: number; athleteId: string; byId: string }
  /* ゲート関連イベントの teamId は攻撃側（ゲートを起動・通過しようとする陣営） */
  | { type: "activationStarted"; tick: number; teamId: TeamId; operatorIds: readonly [string, string] }
  | { type: "activationInterrupted"; tick: number; teamId: TeamId; progressSec: number }
  | { type: "gateOpened"; tick: number; teamId: TeamId; operatorIds: readonly [string, string] }
  | { type: "gateClosed"; tick: number; teamId: TeamId }
  | { type: "gateCrossed"; tick: number; teamId: TeamId; athleteId: string }
  | {
      type: "assignment";
      tick: number;
      teamId: TeamId;
      task: "panelA" | "panelB" | "cross";
      athleteId: string | null;
      previousId: string | null;
      reason: string;
    }
  | { type: "modeChanged"; tick: number; teamId: TeamId; situation: string; mode: string }
  | { type: "matchEnded"; tick: number; winner: TeamId | null; reason: EndReason; detail: string };

export type AthleteMatchStats = {
  /** 試合内キー（イベントの athleteId と一致） */
  key: string;
  /** 元の選手ID */
  athleteId: string;
  teamId: TeamId;
  name: string;
  number: number;
  role: Role;
  shots: number;
  hits: number;
  firstLocks: number;
  torsoLocks: number;
  limbLocks: Record<Limb, number>;
  friendlyBlocks: number;
  distance: number;
  activeSec: number;
  panelSec: number;
  gateInvolvement: number;
  crossings: number;
  disabledAtSec: number | null;
  locksTaken: Record<Limb, boolean>;
  supportLocks: number;
  kicks: number;
  voxelsVisited: number;
  /** 行動選択の頻度 */
  actionCounts: Record<string, number>;
};

export type TeamMatchStats = {
  teamId: TeamId;
  maxActivationSec: number;
  activeAtEnd: number;
  gateOpens: number;
  shots: number;
  hits: number;
  /** 空間占有率（ボクセル単位で在圏時間が相手より長い割合） */
  spaceControl: number;
  reassignments: number;
};

export type DecisionTrace = Readonly<{
  tick: number;
  athleteId: string;
  action: string;
  target: string | null;
  reasons: readonly string[];
  top: readonly { action: string; score: number }[];
}>;

export type MatchResult = Readonly<{
  matchId: string;
  seed: number;
  mapId: string;
  simVersion: string;
  winner: TeamId | null;
  reason: EndReason;
  detail: string;
  endTick: number;
  durationSec: number;
  events: readonly MatchEvent[];
  athleteStats: readonly AthleteMatchStats[];
  teamStats: Readonly<Record<TeamId, TeamMatchStats>>;
  /** 勝因・敗因の要約（日本語） */
  summary: Readonly<Record<TeamId, readonly string[]>>;
  decisions: readonly DecisionTrace[];
}>;

export const END_REASON_LABELS: Readonly<Record<EndReason, string>> = {
  gate: "ゲート攻略",
  elimination: "全員胴体ロック",
  timeout: "時間切れ判定",
  simultaneous: "同時達成",
};
