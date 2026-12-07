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
  /** 卒業時に最高友情だった場合の送別メッセージ */
  farewellQuote: string;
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
    farewellQuote:
      "「……よくついてきたな。最初の頃とは目つきが違う。プロの世界はもっと理不尽だが、お前なら壁を蹴って越えられる。胸を張って行け」",
  },
  {
    id: "mina",
    name: "白瀬 ミナ",
    title: "同期・サポーター",
    description: "面倒見の良い同期。パネル操作の連携が得意で、チームの潤滑油。",
    teammate: true,
    aptitude: "allrounder",
    role: "supporter",
    initialFriendship: 35,
    farewellQuote:
      "「三年間、本当にあっという間だったね！ 隣で背中を預けられたこと、ずっと忘れないよ。プロリーグのコートで、また同じチームでも敵でも会おうね！」",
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
    farewellQuote:
      "「お前の動きは、俺の予測モデルを何度も書き換えてくれた。……最高のサンプルであり、最高の相棒だったよ。次の舞台でも、面白い試合を見せてくれ」",
  },
  {
    id: "leon",
    name: "レオン・ヴァイス",
    title: "ライバル・特進クラスエース",
    description: "隣の特進クラスのエース。射撃で負けたことがないと豪語する誇り高き好敵手。",
    teammate: false,
    aptitude: "marksman",
    role: "attacker",
    initialFriendship: 10,
    farewellQuote:
      "「フン、卒業しても決着は終わっていないぞ。俺はプロの頂点で待っている。――お前が来るまで、誰にもその座は渡さない」",
  },
  {
    id: "ren",
    name: "神崎 レン",
    title: "工学科・スーツ技師",
    description: "新型機動スーツとセンサーの調整を手がける工学科の天才肌。好奇心旺盛。",
    teammate: false,
    aptitude: "mover",
    role: "supporter",
    initialFriendship: 15,
    farewellQuote:
      "「あんたのスーツ調整、めちゃくちゃ楽しかったぜ！ 卒業後もメンテが必要になったら呼びな。世界一軽いギアを組んでやるよ！」",
  },
  {
    id: "haruka",
    name: "橘 ハルカ",
    title: "上級生・アカデミー主将",
    description: "冷静沈着なエース兼生徒会長。三次元の戦場全体を見渡す統率力を持つ。",
    teammate: false,
    aptitude: "leader",
    role: "defender",
    initialFriendship: 15,
    farewellQuote:
      "「ゼロG・アカデミーの旗を託せる後輩に出会えて良かった。あなたが示した姿勢は、きっと次の新入生たちにも受け継がれます。卒業おめでとう」",
  },
];

export function careerNpc(id: string): CareerNpc | undefined {
  return CAREER_NPCS.find((n) => n.id === id);
}

export type RivalSchool = Readonly<{
  name: string;
  short: string;
  motto: string;
  aceName: string;
  tacticalNote: string;
}>;

/** 定期試合の対戦校（年次で強くなる）。 */
export const RIVAL_SCHOOLS: readonly RivalSchool[] = [
  {
    name: "ルナ工科学院",
    short: "LUN",
    motto: "精密軌道・鉄壁の理論派",
    aceName: "月城 ケイ",
    tacticalNote: "中央制圧と手堅いパネル防衛を好む。射線の通し合いで焦らないことが重要だ。",
  },
  {
    name: "セレス航宙高校",
    short: "CER",
    motto: "縦横無尽の立体機動",
    aceName: "天宮 リク",
    tacticalNote: "側方からの回り込みと高速な壁キックが得意。死角からの奇襲に警戒しろ。",
  },
  {
    name: "ヘリオス学園",
    short: "HEL",
    motto: "一撃必殺の攻撃重視",
    aceName: "日向 アキラ",
    tacticalNote: "序盤から強気にゲートへ圧力をかけてくる。先手を取られると苦しい。",
  },
  {
    name: "ガニメデ高専",
    short: "GAN",
    motto: "重厚な消耗戦と連携網",
    aceName: "氷室 ゲン",
    tacticalNote: "堅実な部位ロックで戦力を削ってくる消耗戦型。孤立だけは避けたい。",
  },
  {
    name: "タイタン学舎",
    short: "TIT",
    motto: "難攻不落のゲート守護",
    aceName: "大河 ユウト",
    tacticalNote: "ディフェンダーの連携が厚い。フェイントと二正面の同時起動で揺さぶろう。",
  },
  {
    name: "エウロパ国際",
    short: "EUR",
    motto: "華麗なる多角連携",
    aceName: "エレン・ノヴァ",
    tacticalNote: "全ポジションが高水準に噛み合う強豪。パネル操作時の護衛が勝敗を分ける。",
  },
  {
    name: "フォボス商船",
    short: "PHO",
    motto: "奇策と高速ゲート突破",
    aceName: "黒須 レイ",
    tacticalNote: "変則的な移動ルートで一気にゲート開放を狙う。終盤の集中力が試される。",
  },
  {
    name: "カリスト学園",
    short: "CAL",
    motto: "静寂の狙撃集団",
    aceName: "白銀 シオン",
    tacticalNote: "長距離射撃の精度が高い。障害物の影を繋いで距離を詰めるのが定石だ。",
  },
];

export function rivalSchoolByName(name: string): RivalSchool | undefined {
  return RIVAL_SCHOOLS.find((s) => s.name === name);
}
