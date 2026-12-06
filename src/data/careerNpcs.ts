import type { Aptitude, Role } from "../domain/athlete/types";

/** 育成中に登場する固定NPC。友情・信頼は 0〜100。 */
export type CareerNpc = Readonly<{
  id: string;
  name: string;
  title: string;
  description: string;
  /** 合同演習・定期試合でチームメイトになるか */
  teammate: boolean;
  aptitude: Aptitude;
  role: Role;
  initialFriendship: number;
}>;

export const CAREER_NPCS: readonly CareerNpc[] = [
  {
    id: "kirishima",
    name: "霧島 教官",
    title: "無重力機動 担当教官",
    description: "元プロのランナー。厳しいが、信頼した生徒には特別な訓練をつける。",
    teammate: false,
    aptitude: "mover",
    role: "runner",
    initialFriendship: 20,
  },
  {
    id: "mina",
    name: "白瀬 ミナ",
    title: "同期・サポーター",
    description: "面倒見の良い同期。パネル操作の連携が得意。",
    teammate: true,
    aptitude: "allrounder",
    role: "supporter",
    initialFriendship: 35,
  },
  {
    id: "sou",
    name: "九条 ソウ",
    title: "同期・戦術家",
    description: "口数は少ないが戦況を読む目は確か。戦術研究会の部長。",
    teammate: true,
    aptitude: "tactician",
    role: "scout",
    initialFriendship: 25,
  },
  {
    id: "leon",
    name: "レオン・ヴァイス",
    title: "ライバル",
    description: "隣のクラスのエース。射撃で負けたことがないと豪語する。",
    teammate: false,
    aptitude: "marksman",
    role: "attacker",
    initialFriendship: 10,
  },
];

export function careerNpc(id: string): CareerNpc | undefined {
  return CAREER_NPCS.find((n) => n.id === id);
}

/** 定期試合の対戦校（年次で強くなる）。 */
export const RIVAL_SCHOOLS: readonly { name: string; short: string }[] = [
  { name: "ルナ工科学院", short: "LUN" },
  { name: "セレス航宙高校", short: "CER" },
  { name: "ヘリオス学園", short: "HEL" },
  { name: "ガニメデ高専", short: "GAN" },
  { name: "タイタン学舎", short: "TIT" },
  { name: "エウロパ国際", short: "EUR" },
  { name: "フォボス商船", short: "PHO" },
  { name: "カリスト学園", short: "CAL" },
];
