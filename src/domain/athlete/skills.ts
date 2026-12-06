import type { StatKey } from "./stats";

export type ExpType = "technique" | "physical" | "tactics" | "mental";

export const EXP_TYPES: readonly ExpType[] = ["technique", "physical", "tactics", "mental"];

export const EXP_LABELS: Readonly<Record<ExpType, string>> = {
  technique: "技術",
  physical: "身体",
  tactics: "戦術",
  mental: "精神",
};

export type ExpPoints = Readonly<Record<ExpType, number>>;

export type SkillCategory = "perception" | "shooting" | "movement" | "team" | "mental" | "negative";

/**
 * 実装効果。シミュレーションは SkillModifiers に集約して参照する。
 * 同じ効果を二重計上しないよう、同種効果は乗算ではなく最も強い値を採用する。
 */
export type SkillEffect =
  | { readonly kind: "velocityNoise"; readonly mult: number }
  | { readonly kind: "extraCandidates"; readonly count: number }
  | { readonly kind: "aimMotionPenalty"; readonly mult: number }
  | { readonly kind: "turnRate"; readonly mult: number }
  | { readonly kind: "nearObservation"; readonly radius: number; readonly mult: number }
  | { readonly kind: "synergy"; readonly bonus: number }
  | { readonly kind: "pressureResist"; readonly mult: number }
  | { readonly kind: "modeSwitch" }
  | { readonly kind: "command"; readonly delayMult: number; readonly intervalMult: number }
  | { readonly kind: "autonomyBias"; readonly value: number }
  | { readonly kind: "rashness"; readonly value: number }
  | { readonly kind: "cooldown"; readonly mult: number }
  | { readonly kind: "fatigue"; readonly mult: number }
  | { readonly kind: "kickSpeed"; readonly mult: number }
  | { readonly kind: "grip"; readonly bonus: number };

export type SkillDef = Readonly<{
  id: string;
  name: string;
  /** 実際の効果（UI表示用） */
  description: string;
  category: SkillCategory;
  negative: boolean;
  /** 能力購入画面で購入できるか（false はイベントでのみ取得） */
  purchasable: boolean;
  cost: Partial<Record<ExpType, number>>;
  requirements: Readonly<{
    stats?: Partial<Record<StatKey, number>>;
    skills?: readonly string[];
    /** 育成中のフラグ（イベントで立つヒント等） */
    flags?: readonly string[];
  }>;
  /** 同時に所持できないスキル */
  exclusive: readonly string[];
  effects: readonly SkillEffect[];
}>;

export type SkillModifiers = Readonly<{
  velocityNoiseMult: number;
  extraCandidates: number;
  aimMotionMult: number;
  turnRateMult: number;
  nearObserveRadius: number;
  nearObserveMult: number;
  synergy: number;
  pressureMult: number;
  modeSwitch: boolean;
  commandDelayMult: number;
  commandIntervalMult: number;
  autonomyBias: number;
  rashness: number;
  cooldownMult: number;
  fatigueMult: number;
  kickSpeedMult: number;
  gripBonus: number;
}>;

export const DEFAULT_SKILL_MODIFIERS: SkillModifiers = {
  velocityNoiseMult: 1,
  extraCandidates: 0,
  aimMotionMult: 1,
  turnRateMult: 1,
  nearObserveRadius: 0,
  nearObserveMult: 1,
  synergy: 0,
  pressureMult: 1,
  modeSwitch: false,
  commandDelayMult: 1,
  commandIntervalMult: 1,
  autonomyBias: 0,
  rashness: 0,
  cooldownMult: 1,
  fatigueMult: 1,
  kickSpeedMult: 1,
  gripBonus: 0,
};

/** スキルID群から効果を集約する。未知のIDは無視する。 */
export function aggregateSkillModifiers(
  skillIds: readonly string[],
  catalog: ReadonlyMap<string, SkillDef>,
): SkillModifiers {
  const m: { -readonly [K in keyof SkillModifiers]: SkillModifiers[K] } = {
    ...DEFAULT_SKILL_MODIFIERS,
  };
  for (const id of skillIds) {
    const def = catalog.get(id);
    if (!def) continue;
    for (const e of def.effects) {
      switch (e.kind) {
        case "velocityNoise":
          m.velocityNoiseMult = Math.min(m.velocityNoiseMult, e.mult);
          break;
        case "extraCandidates":
          m.extraCandidates = Math.max(m.extraCandidates, e.count);
          break;
        case "aimMotionPenalty":
          m.aimMotionMult = Math.min(m.aimMotionMult, e.mult);
          break;
        case "turnRate":
          m.turnRateMult = Math.max(m.turnRateMult, e.mult);
          break;
        case "nearObservation":
          m.nearObserveRadius = Math.max(m.nearObserveRadius, e.radius);
          m.nearObserveMult = Math.min(m.nearObserveMult, e.mult);
          break;
        case "synergy":
          m.synergy = Math.max(m.synergy, e.bonus);
          break;
        case "pressureResist":
          m.pressureMult = Math.min(m.pressureMult, e.mult);
          break;
        case "modeSwitch":
          m.modeSwitch = true;
          break;
        case "command":
          m.commandDelayMult = Math.min(m.commandDelayMult, e.delayMult);
          m.commandIntervalMult = Math.min(m.commandIntervalMult, e.intervalMult);
          break;
        case "autonomyBias":
          m.autonomyBias = Math.max(m.autonomyBias, e.value);
          break;
        case "rashness":
          m.rashness = Math.max(m.rashness, e.value);
          break;
        case "cooldown":
          m.cooldownMult = Math.min(m.cooldownMult, e.mult);
          break;
        case "fatigue":
          m.fatigueMult = Math.min(m.fatigueMult, e.mult);
          break;
        case "kickSpeed":
          m.kickSpeedMult = Math.max(m.kickSpeedMult, e.mult);
          break;
        case "grip":
          m.gripBonus = Math.max(m.gripBonus, e.bonus);
          break;
      }
    }
  }
  return m;
}
