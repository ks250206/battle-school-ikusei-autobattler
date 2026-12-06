import type { ExpType } from "../athlete/skills";
import type { ActionId } from "./types";

export type ActionDef = Readonly<{
  id: ActionId;
  name: string;
  description: string;
  /** 主経験点と副経験点（副は主の割合） */
  primary: readonly ExpType[];
  secondary: readonly ExpType[];
  energy: number;
  /** 高負荷（低体力時に負傷リスク） */
  heavy: boolean;
}>;

/** 月ごとの行動。体力変化は仕様の初期値。 */
export const ACTIONS: readonly ActionDef[] = [
  {
    id: "shooting",
    name: "射撃訓練",
    description: "照準・連射の基礎を反復する",
    primary: ["technique"],
    secondary: ["mental"],
    energy: -18,
    heavy: true,
  },
  {
    id: "zeroG",
    name: "無重力運動",
    description: "壁蹴り・把持・姿勢制御を鍛える",
    primary: ["physical", "technique"],
    secondary: [],
    energy: -22,
    heavy: true,
  },
  {
    id: "tacticsStudy",
    name: "戦術研究",
    description: "試合記録の分析と三次元経路の研究",
    primary: ["tactics"],
    secondary: ["mental"],
    energy: -10,
    heavy: false,
  },
  {
    id: "jointDrill",
    name: "合同演習",
    description: "仲間とゲート攻略を練習する（友情で効率上昇）",
    primary: ["technique", "tactics"],
    secondary: ["physical"],
    energy: -24,
    heavy: true,
  },
  {
    id: "mental",
    name: "精神訓練",
    description: "重圧下での集中を養う",
    primary: ["mental"],
    secondary: ["tactics"],
    energy: -8,
    heavy: false,
  },
  {
    id: "socialize",
    name: "交流",
    description: "仲間・教官と過ごし、信頼を深める",
    primary: [],
    secondary: ["mental"],
    energy: -5,
    heavy: false,
  },
  {
    id: "rest",
    name: "休息",
    description: "体力を回復し、調子を整える",
    primary: [],
    secondary: [],
    energy: 35,
    heavy: false,
  },
];

export function actionDef(id: ActionId): ActionDef {
  const d = ACTIONS.find((a) => a.id === id);
  if (!d) throw new Error(`Unknown action ${id}`);
  return d;
}

/** 練習基礎経験点の範囲（仕様：12〜20） */
export const BASE_EXP_MIN = 12;
export const BASE_EXP_MAX = 20;
export const SECONDARY_RATIO = 0.45;

/** 同じ練習を直近で繰り返すと効率が逓減する（直近3回中の回数×10%、最大30%） */
export function repetitionMult(recent: readonly ActionId[], action: ActionId): number {
  const n = recent.slice(-3).filter((a) => a === action).length;
  return 1 - 0.1 * n;
}

export function energyMult(energy: number): number {
  if (energy >= 60) return 1;
  if (energy >= 30) return 0.9;
  return 0.75;
}

export const INJURY_MULT = 0.6;
