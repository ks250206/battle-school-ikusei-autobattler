import { SKILL_CATALOG } from "../../data/skills";
import { EXP_TYPES, type ExpPoints, type ExpType, type SkillDef } from "../athlete/skills";
import { STAT_KEYS, STAT_MAX, type StatKey } from "../athlete/stats";
import type { CareerState } from "./types";

/**
 * 能力ごとに必要な経験点タイプ。各タイプに2能力ずつ割り当てる
 * （技術経験点の使い道が射撃精度だけだと、射撃精度ばかりが上限まで伸びてしまうため）。
 */
export const STAT_EXP_TYPE: Readonly<Record<StatKey, ExpType>> = {
  aim: "technique",
  spatial: "tactics",
  movement: "physical",
  reaction: "technique",
  tactics: "tactics",
  leadership: "mental",
  stamina: "physical",
  mental: "mental",
};

/** 高水準補正が始まる能力値 */
export const STAT_COST_SOFT_CAP = 60;

/**
 * 能力1ポイントの必要経験点 = 3 + floor(現在値 / 15) + 高水準補正 floor((現在値 - 60) / 5)（60以上）。
 * 照準誤差などは能力値に対して効果が大きいため、高水準ほど伸ばしにくくして一点特化の偏りを抑える。
 */
export function statCost(current: number): number {
  return 3 + Math.floor(current / 15) + Math.max(0, Math.floor((current - STAT_COST_SOFT_CAP) / 5));
}

export type PurchaseCheck = { ok: true } | { ok: false; reason: string };

export function canBuyStat(state: CareerState, stat: StatKey): PurchaseCheck {
  const v = state.athlete.stats[stat];
  if (v >= STAT_MAX) return { ok: false, reason: "上限に達しています" };
  const type = STAT_EXP_TYPE[stat];
  const cost = statCost(v);
  if (state.exp[type] < cost) return { ok: false, reason: `経験点が不足しています（必要 ${cost}）` };
  return { ok: true };
}

export function skillCostTotal(skill: SkillDef): number {
  return EXP_TYPES.reduce((s, t) => s + (skill.cost[t] ?? 0), 0);
}

/** 育成中に購入できるか（イベントのフラグで解放されるスキルを含む）。 */
export function canBuySkill(state: CareerState, skillId: string): PurchaseCheck {
  const skill = SKILL_CATALOG.get(skillId);
  if (!skill) return { ok: false, reason: "不明な特殊能力です" };
  if (skill.negative) return { ok: false, reason: "負特性は購入できません" };
  if (state.athlete.skillIds.includes(skillId)) return { ok: false, reason: "取得済みです" };
  const flags = skill.requirements.flags ?? [];
  if (!skill.purchasable && flags.length === 0) return { ok: false, reason: "イベントでのみ取得できます" };
  for (const f of flags)
    if (!state.flags.includes(f)) return { ok: false, reason: "まだ取得条件を満たしていません（イベントで解放）" };
  for (const [k, need] of Object.entries(skill.requirements.stats ?? {})) {
    if (state.athlete.stats[k as StatKey] < (need ?? 0)) return { ok: false, reason: "能力が条件に達していません" };
  }
  for (const s of skill.requirements.skills ?? []) {
    if (!state.athlete.skillIds.includes(s)) return { ok: false, reason: "前提となる特殊能力が必要です" };
  }
  for (const ex of skill.exclusive) {
    if (state.athlete.skillIds.includes(ex)) return { ok: false, reason: "排他の特殊能力を所持しています" };
  }
  for (const t of EXP_TYPES) {
    if (state.exp[t] < (skill.cost[t] ?? 0)) return { ok: false, reason: "経験点が不足しています" };
  }
  return { ok: true };
}

export function addExp(exp: ExpPoints, delta: Partial<Record<ExpType, number>>, mult = 1): ExpPoints {
  const out = { ...exp } as Record<ExpType, number>;
  for (const t of EXP_TYPES) out[t] = Math.max(0, Math.round(out[t] + (delta[t] ?? 0) * mult));
  return out;
}

/** 今の経験点で購入できる能力・特殊能力があるか（卒業登録前の使い残し確認用）。 */
export function hasAffordablePurchase(state: CareerState): boolean {
  if (STAT_KEYS.some((k) => canBuyStat(state, k).ok)) return true;
  for (const id of SKILL_CATALOG.keys()) if (canBuySkill(state, id).ok) return true;
  return false;
}
