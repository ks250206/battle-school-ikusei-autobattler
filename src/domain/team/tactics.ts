import { clamp } from "../../shared/math";
import type { Role } from "../athlete/types";

/** 状況別モード */
export type Situation = "even" | "ahead" | "behind" | "endgame";
export const SITUATIONS: readonly Situation[] = ["even", "ahead", "behind", "endgame"];
export const SITUATION_LABELS: Readonly<Record<Situation, string>> = {
  even: "互角",
  ahead: "優勢",
  behind: "劣勢",
  endgame: "終盤",
};

/** 基本戦術・状況別モードで選べる方針 */
export type TacticMode = "balanced" | "aggressive" | "defensive" | "gateRush" | "attrition";
export const TACTIC_MODES: readonly TacticMode[] = ["balanced", "aggressive", "defensive", "gateRush", "attrition"];
export const TACTIC_MODE_LABELS: Readonly<Record<TacticMode, { name: string; description: string }>> = {
  balanced: { name: "バランス", description: "攻守の比重を設定どおりに保つ" },
  aggressive: { name: "前進圧力", description: "前線を押し上げ、射撃機会と前進を重視する" },
  defensive: { name: "守備固め", description: "自陣ゲート周辺の遮蔽と迎撃を重視する" },
  gateRush: { name: "ゲート突撃", description: "パネル担当と通過担当を最優先で前進させる" },
  attrition: { name: "消耗戦", description: "遮蔽から射撃し、胴体ロック数での優位を狙う" },
};

export type FormationTemplate = "center" | "flank" | "encircle" | "defensive";
export const FORMATIONS: readonly FormationTemplate[] = ["center", "flank", "encircle", "defensive"];
export const FORMATION_LABELS: Readonly<Record<FormationTemplate, string>> = {
  center: "中央集中",
  flank: "側方展開",
  encircle: "包囲",
  defensive: "守備重視",
};

/** チーム戦術。数値は0〜100。 */
export type Tactics = Readonly<{
  /** 攻撃(100)・防御(0)の比重 */
  attackBias: number;
  /** ゲート攻略優先度 */
  gatePriority: number;
  /** 分散度 */
  spread: number;
  /** 連携度 */
  coordination: number;
  /** リスク許容度 */
  riskTolerance: number;
  formation: FormationTemplate;
  baseMode: TacticMode;
  modes: Readonly<Record<Situation, TacticMode>>;
}>;

/** 個人の重み。各0〜100。全ゼロは既定値に戻す。 */
export type PersonalWeights = Readonly<{
  gate: number;
  shoot: number;
  support: number;
  defend: number;
  coop: number;
}>;

export const PERSONAL_WEIGHT_LABELS: Readonly<Record<keyof PersonalWeights, string>> = {
  gate: "ゲート",
  shoot: "射撃",
  support: "援護",
  defend: "防衛",
  coop: "連携",
};

export const DEFAULT_TACTICS: Tactics = {
  attackBias: 55,
  gatePriority: 60,
  spread: 50,
  coordination: 60,
  riskTolerance: 45,
  formation: "center",
  baseMode: "balanced",
  modes: { even: "balanced", ahead: "defensive", behind: "aggressive", endgame: "gateRush" },
};

export const ROLE_DEFAULT_WEIGHTS: Readonly<Record<Role, PersonalWeights>> = {
  runner: { gate: 90, shoot: 30, support: 30, defend: 10, coop: 60 },
  attacker: { gate: 40, shoot: 85, support: 40, defend: 25, coop: 50 },
  defender: { gate: 15, shoot: 65, support: 40, defend: 90, coop: 50 },
  supporter: { gate: 65, shoot: 45, support: 85, defend: 30, coop: 80 },
  scout: { gate: 45, shoot: 50, support: 35, defend: 20, coop: 50 },
};

export function normalizePersonalWeights(w: PersonalWeights | undefined, role: Role): PersonalWeights {
  if (!w) return ROLE_DEFAULT_WEIGHTS[role];
  const vals = [w.gate, w.shoot, w.support, w.defend, w.coop];
  if (vals.every((v) => v <= 0)) return ROLE_DEFAULT_WEIGHTS[role];
  return {
    gate: clamp(w.gate, 0, 100),
    shoot: clamp(w.shoot, 0, 100),
    support: clamp(w.support, 0, 100),
    defend: clamp(w.defend, 0, 100),
    coop: clamp(w.coop, 0, 100),
  };
}

export function sanitizeTactics(t: Partial<Tactics> | undefined): Tactics {
  const base = { ...DEFAULT_TACTICS, ...(t ?? {}) };
  const pick = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T =>
    allowed.includes(v as T) ? (v as T) : fallback;
  const modes = (base.modes ?? DEFAULT_TACTICS.modes) as Record<string, unknown>;
  return {
    attackBias: clamp(Number(base.attackBias) || 0, 0, 100),
    gatePriority: clamp(Number(base.gatePriority) || 0, 0, 100),
    spread: clamp(Number(base.spread) || 0, 0, 100),
    coordination: clamp(Number(base.coordination) || 0, 0, 100),
    riskTolerance: clamp(Number(base.riskTolerance) || 0, 0, 100),
    formation: pick(base.formation, FORMATIONS, "center"),
    baseMode: pick(base.baseMode, TACTIC_MODES, "balanced"),
    modes: {
      even: pick(modes.even, TACTIC_MODES, DEFAULT_TACTICS.modes.even),
      ahead: pick(modes.ahead, TACTIC_MODES, DEFAULT_TACTICS.modes.ahead),
      behind: pick(modes.behind, TACTIC_MODES, DEFAULT_TACTICS.modes.behind),
      endgame: pick(modes.endgame, TACTIC_MODES, DEFAULT_TACTICS.modes.endgame),
    },
  };
}
