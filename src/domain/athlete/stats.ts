import { clamp } from "../../shared/math";

export const STAT_KEYS = [
  "aim",
  "spatial",
  "movement",
  "reaction",
  "tactics",
  "leadership",
  "stamina",
  "mental",
] as const;

export type StatKey = (typeof STAT_KEYS)[number];
export type Stats = Readonly<Record<StatKey, number>>;

export const STAT_MIN = 1;
export const STAT_MAX = 100;

export const STAT_LABELS: Readonly<Record<StatKey, { short: string; name: string; effect: string }>> = {
  aim: { short: "AIM", name: "射撃精度", effect: "照準の角度誤差、逆腕射撃補正" },
  spatial: { short: "SPA", name: "空間認識", effect: "観測誤差、位置・速度推定、アンカー候補の把握" },
  movement: { short: "MOV", name: "運動制御", effect: "キック速度、方向誤差、把持条件、姿勢旋回速度" },
  reaction: { short: "REF", name: "反応速度", effect: "観測から行動変更までの遅延、射撃間隔" },
  tactics: { short: "TAC", name: "戦術判断", effect: "評価できる行動候補数、予測精度、危険評価" },
  leadership: { short: "LDR", name: "統率力", effect: "味方への情報伝達と共同目標の維持" },
  stamina: { short: "STA", name: "持久力", effect: "試合中の疲労蓄積・回復" },
  mental: { short: "MEN", name: "精神力", effect: "劣勢時の判断・照準の安定" },
};

/** 能力正規化 s = (value - 1) / 99 */
export function norm(value: number): number {
  return clamp((value - 1) / 99, 0, 1);
}

export function clampStat(value: number): number {
  return clamp(Math.round(value), STAT_MIN, STAT_MAX);
}

export function makeStats(partial: Partial<Record<StatKey, number>>, fallback = 40): Stats {
  const out = {} as Record<StatKey, number>;
  for (const k of STAT_KEYS) out[k] = clampStat(partial[k] ?? fallback);
  return out;
}

export function statTotal(stats: Stats): number {
  let s = 0;
  for (const k of STAT_KEYS) s += stats[k];
  return s;
}

/** S〜G 相当のランク表示。 */
export function statRank(value: number): string {
  if (value >= 90) return "S";
  if (value >= 80) return "A";
  if (value >= 70) return "B";
  if (value >= 60) return "C";
  if (value >= 50) return "D";
  if (value >= 40) return "E";
  if (value >= 20) return "F";
  return "G";
}

export function rankColorClass(value: number): string {
  if (value >= 90) return "text-amber-300";
  if (value >= 80) return "text-rose-300";
  if (value >= 70) return "text-orange-300";
  if (value >= 60) return "text-yellow-200";
  if (value >= 50) return "text-lime-300";
  if (value >= 40) return "text-sky-300";
  return "text-slate-400";
}

/** 総合力（表示・NPC強度の目安）。 */
export function overallRating(stats: Stats): number {
  return Math.round(statTotal(stats) / STAT_KEYS.length);
}

export function isValidStats(value: unknown): value is Stats {
  if (typeof value !== "object" || value === null) return false;
  const rec = value as Record<string, unknown>;
  return STAT_KEYS.every((k) => {
    const v = rec[k];
    return typeof v === "number" && Number.isFinite(v) && v >= STAT_MIN && v <= STAT_MAX;
  });
}
