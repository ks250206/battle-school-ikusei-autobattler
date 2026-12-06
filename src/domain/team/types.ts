import type { Role } from "../athlete/types";
import type { PersonalWeights, Tactics } from "./tactics";

export type TeamMember = Readonly<{
  athleteId: string;
  role: Role;
  /** 開始スロット 0〜7 */
  slot: number;
  /** 個人AI設定。未指定は役割の既定値。 */
  weights?: PersonalWeights;
}>;

/** 保存されるチーム定義（選手はIDで参照）。 */
export type TeamDefinition = Readonly<{
  id: string;
  name: string;
  /** 表示用の略称（3文字程度） */
  short: string;
  members: readonly TeamMember[];
  captainId: string;
  tactics: Tactics;
  origin: "user" | "npc";
  updatedAt: string;
}>;

export const TEAM_SIZE = 8;

export type TeamValidationError =
  | { type: "size"; count: number }
  | { type: "duplicateAthlete"; athleteId: string }
  | { type: "duplicateSlot"; slot: number }
  | { type: "invalidSlot"; slot: number }
  | { type: "captainNotMember" }
  | { type: "unknownAthlete"; athleteId: string };

export function validateTeam(
  team: Pick<TeamDefinition, "members" | "captainId">,
  knownAthleteIds?: ReadonlySet<string>,
): TeamValidationError[] {
  const errors: TeamValidationError[] = [];
  if (team.members.length !== TEAM_SIZE) errors.push({ type: "size", count: team.members.length });
  const ids = new Set<string>();
  const slots = new Set<number>();
  for (const m of team.members) {
    if (ids.has(m.athleteId)) errors.push({ type: "duplicateAthlete", athleteId: m.athleteId });
    ids.add(m.athleteId);
    if (!Number.isInteger(m.slot) || m.slot < 0 || m.slot >= TEAM_SIZE)
      errors.push({ type: "invalidSlot", slot: m.slot });
    else if (slots.has(m.slot)) errors.push({ type: "duplicateSlot", slot: m.slot });
    slots.add(m.slot);
    if (knownAthleteIds && !knownAthleteIds.has(m.athleteId))
      errors.push({ type: "unknownAthlete", athleteId: m.athleteId });
  }
  if (!ids.has(team.captainId)) errors.push({ type: "captainNotMember" });
  return errors;
}

export function describeTeamError(e: TeamValidationError): string {
  switch (e.type) {
    case "size":
      return `メンバーは8人必要です（現在${e.count}人）`;
    case "duplicateAthlete":
      return "同じ選手が重複しています";
    case "duplicateSlot":
      return `開始スロット${e.slot + 1}が重複しています`;
    case "invalidSlot":
      return `開始スロット${e.slot}は無効です`;
    case "captainNotMember":
      return "キャプテンをメンバーから指定してください";
    case "unknownAthlete":
      return "登録されていない選手が含まれています";
  }
}
