import type { Stats } from "./stats";

export type DominantHand = "left" | "right";

/** 性格（行動傾向）。0〜100。能力とは独立。 */
export type Personality = Readonly<{
  aggression: number;
  caution: number;
  cooperation: number;
  autonomy: number;
}>;

export const PERSONALITY_LABELS: Readonly<Record<keyof Personality, string>> = {
  aggression: "積極性",
  caution: "慎重性",
  cooperation: "協調性",
  autonomy: "自律性",
};

export type Aptitude = "marksman" | "mover" | "tactician" | "allrounder" | "leader";

export const APTITUDE_LABELS: Readonly<Record<Aptitude, string>> = {
  marksman: "射撃型",
  mover: "機動型",
  tactician: "戦術型",
  allrounder: "万能型",
  leader: "指揮型",
};

export type Appearance = Readonly<{
  /** スーツの色相（0〜360）。陣営色とは別の個人色。 */
  hue: number;
  /** バイザー形状。 */
  visor: "round" | "slit" | "wide";
  /** 体格 */
  build: "slim" | "standard" | "sturdy";
}>;

export type Role = "runner" | "attacker" | "defender" | "supporter" | "scout";

export const ROLES: readonly Role[] = ["runner", "attacker", "defender", "supporter", "scout"];

export const ROLE_LABELS: Readonly<Record<Role, { name: string; purpose: string; mark: string }>> = {
  runner: { name: "ランナー", purpose: "ゲートへ接近し、通過経路を確保", mark: "RN" },
  attacker: { name: "アタッカー", purpose: "敵の進行を妨害し、部位ロックを狙う", mark: "AT" },
  defender: { name: "ディフェンダー", purpose: "自陣ゲートと重要アンカーを守る", mark: "DF" },
  supporter: { name: "サポーター", purpose: "味方の援護、ゲートパネルの共同操作", mark: "SP" },
  scout: { name: "スカウト", purpose: "未観測方向の索敵と情報共有", mark: "SC" },
};

/** 選手（登録済み・NPC）。育成中の状態とは分離された不変スナップショット。 */
export type Athlete = Readonly<{
  id: string;
  name: string;
  stats: Stats;
  skillIds: readonly string[];
  personality: Personality;
  dominantHand: DominantHand;
  aptitude: Aptitude;
  appearance: Appearance;
  /** 育成周回ID。NPCは null。 */
  careerId: string | null;
  origin: "career" | "npc";
  /** 推奨役割（育成で発見した役割など）。 */
  preferredRole: Role;
  /** 登録日時（ISO文字列）。NPCは固定値。 */
  registeredAt: string;
  /** 育成の要約（卒業時の評価など）。 */
  profile: Readonly<{
    graduationRank?: string;
    epithet?: string;
    evaluation?: number;
    matchRecord?: Readonly<{ wins: number; draws: number; losses: number }>;
    note?: string;
  }>;
}>;
