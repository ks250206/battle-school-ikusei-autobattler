import { SKILL_CATALOG } from "../data/skills";
import { isValidStats } from "../domain/athlete/stats";
import { ROLES, type Athlete } from "../domain/athlete/types";
import { normalizeCareer } from "../domain/career/career";
import { CAREER_TURNS, type CareerState } from "../domain/career/types";
import type { LeagueSeason } from "../domain/team/league";
import { sanitizeTactics } from "../domain/team/tactics";
import { type TeamDefinition, validateTeam } from "../domain/team/types";

/** 外部入力（インポート・保存データ）の実行時検証。 */
export type ValidationResult<T> = { ok: true; value: T } | { ok: false; error: string };

const MAX_STRING = 200;

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function isStr(v: unknown, max = MAX_STRING): v is string {
  return typeof v === "string" && v.length > 0 && v.length <= max;
}

function isNum(v: unknown, min: number, max: number): v is number {
  return typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
}

function isPersonality(v: unknown): boolean {
  return isObj(v) && ["aggression", "caution", "cooperation", "autonomy"].every((k) => isNum(v[k], 0, 100));
}

export function validateAthlete(v: unknown): ValidationResult<Athlete> {
  if (!isObj(v)) return { ok: false, error: "選手データが不正です" };
  if (!isStr(v.id, 80)) return { ok: false, error: "選手IDが不正です" };
  if (!isStr(v.name, 40)) return { ok: false, error: `選手名が不正です（${String(v.id)}）` };
  if (!isValidStats(v.stats)) return { ok: false, error: `能力値が範囲外です（${v.name}）` };
  if (!Array.isArray(v.skillIds) || !v.skillIds.every((s) => typeof s === "string" && SKILL_CATALOG.has(s)))
    return { ok: false, error: `特殊能力が不正です（${v.name}）` };
  if (new Set(v.skillIds).size !== v.skillIds.length)
    return { ok: false, error: `特殊能力が重複しています（${v.name}）` };
  if (!isPersonality(v.personality)) return { ok: false, error: `性格が不正です（${v.name}）` };
  if (v.dominantHand !== "left" && v.dominantHand !== "right") return { ok: false, error: "利き腕が不正です" };
  if (!["marksman", "mover", "tactician", "allrounder", "leader"].includes(v.aptitude as string))
    return { ok: false, error: "素質タイプが不正です" };
  if (!ROLES.includes(v.preferredRole as never)) return { ok: false, error: "役割が不正です" };
  if (!isObj(v.appearance) || !isNum(v.appearance.hue, 0, 360)) return { ok: false, error: "外観が不正です" };
  if (v.origin !== "career" && v.origin !== "npc") return { ok: false, error: "選手の出自が不正です" };
  if (!isObj(v.profile)) return { ok: false, error: "プロフィールが不正です" };
  if (v.profile.epithet !== undefined && !isStr(v.profile.epithet, 60))
    return { ok: false, error: `称号が不正です（${v.name}）` };
  return { ok: true, value: v as unknown as Athlete };
}

export function validateTeamDefinition(
  v: unknown,
  knownAthletes?: ReadonlySet<string>,
): ValidationResult<TeamDefinition> {
  if (!isObj(v)) return { ok: false, error: "チームデータが不正です" };
  if (!isStr(v.id, 80)) return { ok: false, error: "チームIDが不正です" };
  if (!isStr(v.name, 40)) return { ok: false, error: "チーム名が不正です" };
  if (!isStr(v.short, 6)) return { ok: false, error: "チーム略称が不正です" };
  if (!Array.isArray(v.members)) return { ok: false, error: "メンバーが不正です" };
  for (const m of v.members) {
    if (!isObj(m) || !isStr(m.athleteId, 80) || !ROLES.includes(m.role as never) || !Number.isInteger(m.slot))
      return { ok: false, error: `メンバー定義が不正です（${v.name}）` };
  }
  if (!isStr(v.captainId, 80)) return { ok: false, error: "キャプテンが不正です" };
  const team = { ...(v as unknown as TeamDefinition), tactics: sanitizeTactics(v.tactics as never) };
  const errors = validateTeam(team, knownAthletes);
  if (errors.length > 0) return { ok: false, error: `チーム「${v.name}」の編成が不正です` };
  return { ok: true, value: team };
}

export function validateCareer(v: unknown): ValidationResult<CareerState> {
  if (!isObj(v)) return { ok: false, error: "育成データが不正です" };
  if (!isStr(v.id, 80)) return { ok: false, error: "育成IDが不正です" };
  if (!isNum(v.turn, 0, CAREER_TURNS)) return { ok: false, error: "育成ターンが不正です" };
  if (!isNum(v.energy, 0, 100)) return { ok: false, error: "体力が範囲外です" };
  if (!isNum(v.condition, 0, 4)) return { ok: false, error: "調子が範囲外です" };
  if (!isObj(v.athlete) || !isValidStats(v.athlete.stats)) return { ok: false, error: "育成中の能力が不正です" };
  if (
    !isObj(v.exp) ||
    !["technique", "physical", "tactics", "mental"].every((k) => isNum((v.exp as Record<string, unknown>)[k], 0, 1e6))
  )
    return { ok: false, error: "経験点が不正です" };
  if (!Array.isArray(v.rng) || v.rng.length !== 4) return { ok: false, error: "乱数状態が不正です" };
  if (!["action", "event", "match", "graduation", "registered"].includes(v.phase as string))
    return { ok: false, error: "育成フェーズが不正です" };
  return { ok: true, value: normalizeCareer(v as unknown as CareerState) };
}

export function validateSeason(v: unknown): ValidationResult<LeagueSeason> {
  if (!isObj(v)) return { ok: false, error: "リーグデータが不正です" };
  if (!isStr(v.id, 80) || !isStr(v.name, 60)) return { ok: false, error: "リーグ名が不正です" };
  if (!Array.isArray(v.teams) || v.teams.length < 4 || v.teams.length > 8)
    return { ok: false, error: "リーグのチーム数が不正です" };
  if (!Array.isArray(v.fixtures)) return { ok: false, error: "日程が不正です" };
  const ids = new Set((v.teams as { id?: unknown }[]).map((t) => t.id));
  for (const f of v.fixtures) {
    if (!isObj(f) || !ids.has(f.home) || !ids.has(f.away)) return { ok: false, error: "日程のチーム参照が不正です" };
  }
  return { ok: true, value: v as unknown as LeagueSeason };
}

/** 配列内のID重複を検出する。 */
export function findDuplicateId(items: readonly { id: string }[]): string | null {
  const seen = new Set<string>();
  for (const it of items) {
    if (seen.has(it.id)) return it.id;
    seen.add(it.id);
  }
  return null;
}
