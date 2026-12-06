import { clamp } from "../../shared/math";
import type { Rng } from "../../shared/rng";
import { clampStat, STAT_KEYS, type StatKey, type Stats } from "./stats";
import type { Appearance, Aptitude, Athlete, Personality, Role } from "./types";

/** 素質タイプごとの能力傾向（加算値） */
export const APTITUDE_BIAS: Readonly<Record<Aptitude, Partial<Record<StatKey, number>>>> = {
  marksman: { aim: 10, reaction: 5, mental: 3, movement: -4, leadership: -4 },
  mover: { movement: 10, stamina: 6, spatial: 3, aim: -4, tactics: -3 },
  tactician: { tactics: 10, spatial: 6, leadership: 3, aim: -4, stamina: -4 },
  allrounder: {},
  leader: { leadership: 10, mental: 5, tactics: 3, reaction: -3, aim: -3 },
};

export const APTITUDE_ROLE: Readonly<Record<Aptitude, Role>> = {
  marksman: "attacker",
  mover: "runner",
  tactician: "scout",
  allrounder: "supporter",
  leader: "defender",
};

/** 初期能力の合計範囲（極端なリセマラ優位を防ぐ） */
export const INITIAL_TOTAL_MIN = 300;
export const INITIAL_TOTAL_MAX = 340;

export function generateStats(rng: Rng, aptitude: Aptitude, center: number, spread = 6): Stats {
  const bias = APTITUDE_BIAS[aptitude];
  const out = {} as Record<StatKey, number>;
  for (const k of STAT_KEYS) {
    out[k] = clampStat(center + (bias[k] ?? 0) + rng.normal() * spread);
  }
  return out;
}

/**
 * 育成開始時の初期能力：30〜50 を中心に生成し、合計を INITIAL_TOTAL_MIN〜MAX に収める。
 */
export function generateInitialStats(rng: Rng, aptitude: Aptitude): Stats {
  const raw = generateStats(rng, aptitude, 40, 5);
  const out = {} as Record<StatKey, number>;
  for (const k of STAT_KEYS) out[k] = clamp(raw[k], 30, 50);
  let total = STAT_KEYS.reduce((s, k) => s + out[k], 0);
  // 合計を範囲内に調整（決定的な順序で1ずつ増減）
  let guard = 0;
  while ((total < INITIAL_TOTAL_MIN || total > INITIAL_TOTAL_MAX) && guard < 1000) {
    const k = STAT_KEYS[guard % STAT_KEYS.length]!;
    if (total < INITIAL_TOTAL_MIN && out[k] < 50) {
      out[k]++;
      total++;
    } else if (total > INITIAL_TOTAL_MAX && out[k] > 30) {
      out[k]--;
      total--;
    }
    guard++;
  }
  return out;
}

export function generatePersonality(rng: Rng): Personality {
  const p = () => Math.round(clamp(50 + rng.normal() * 18, 5, 95));
  return { aggression: p(), caution: p(), cooperation: p(), autonomy: p() };
}

export function generateAppearance(rng: Rng): Appearance {
  return {
    hue: rng.int(0, 359),
    visor: rng.pick(["round", "slit", "wide"] as const),
    build: rng.pick(["slim", "standard", "sturdy"] as const),
  };
}

const FAMILY = [
  "天城",
  "霧島",
  "朝霧",
  "星野",
  "鳴海",
  "七瀬",
  "水無瀬",
  "久遠",
  "東雲",
  "白鷺",
  "葛城",
  "神楽",
  "有栖",
  "柊",
  "黒瀬",
  "真宮",
  "氷室",
  "九条",
  "早瀬",
  "結城",
  "篠宮",
  "相葉",
  "秋津",
  "藤堂",
  "宇佐美",
  "橘",
  "風間",
  "鷹野",
  "灰谷",
  "雪村",
];
const GIVEN = [
  "蒼",
  "凛",
  "湊",
  "澪",
  "颯",
  "陽向",
  "紬",
  "律",
  "朔",
  "灯",
  "汐",
  "迅",
  "環",
  "晴",
  "碧",
  "楓",
  "透",
  "遥",
  "響",
  "光",
  "昴",
  "雫",
  "怜",
  "暁",
  "航",
  "詩",
  "衛",
  "葵",
  "瑠衣",
  "司",
];
const FOREIGN = [
  "レオ・ハルトマン",
  "ミナ・オコンクォ",
  "イヴァン・ソコロフ",
  "アイシャ・ラーマン",
  "ノア・ベネット",
  "ルカ・ファブリ",
  "エマ・リンドクヴィスト",
  "カイ・ナカムラ=ロス",
  "サラ・アルメイダ",
  "ユーリ・ペトロワ",
  "オスカー・ヴァルガス",
  "ニーナ・ケスラー",
];

export function generateName(rng: Rng): string {
  if (rng.chance(0.2)) return rng.pick(FOREIGN);
  return `${rng.pick(FAMILY)} ${rng.pick(GIVEN)}`;
}

export type NpcSpec = Readonly<{
  id: string;
  name?: string;
  aptitude: Aptitude;
  level: number;
  skills?: readonly string[];
  role?: Role;
  dominantHand?: "left" | "right";
}>;

export function generateNpcAthlete(rng: Rng, spec: NpcSpec): Athlete {
  return {
    id: spec.id,
    name: spec.name ?? generateName(rng),
    stats: generateStats(rng, spec.aptitude, spec.level, 6),
    skillIds: spec.skills ?? [],
    personality: generatePersonality(rng),
    dominantHand: spec.dominantHand ?? (rng.chance(0.15) ? "left" : "right"),
    aptitude: spec.aptitude,
    appearance: generateAppearance(rng),
    careerId: null,
    origin: "npc",
    preferredRole: spec.role ?? APTITUDE_ROLE[spec.aptitude],
    registeredAt: "2026-04-01T00:00:00.000Z",
    profile: { note: "NPC選手" },
  };
}
