import { CAREER_TURNS } from "./types";

/** ターン（0〜35）→ 学年（1〜3）。 */
export function yearOfTurn(turn: number): number {
  return Math.min(3, Math.floor(turn / 12) + 1);
}

/** ターン → 月（4月始まり）。 */
export function monthOfTurn(turn: number): number {
  return ((3 + (turn % 12)) % 12) + 1;
}

export function turnLabel(turn: number): string {
  if (turn >= CAREER_TURNS) return "卒業";
  return `${yearOfTurn(turn)}年目 ${monthOfTurn(turn)}月`;
}

/** 定期試合のあるターン（4・8・12月）。 */
export const MATCH_TURNS: readonly number[] = [0, 4, 8, 12, 16, 20, 24, 28, 32];
export const FINAL_TURN = 32;

export const MATCH_LABELS: Readonly<Record<number, string>> = {
  0: "新入生歓迎演習",
  4: "夏季対抗戦",
  8: "冬季対抗戦",
  12: "春季対抗戦",
  16: "夏季対抗戦",
  20: "冬季対抗戦",
  24: "春季対抗戦",
  28: "選抜大会予選",
  32: "最終大会",
};

export function isMatchTurn(turn: number): boolean {
  return MATCH_TURNS.includes(turn);
}
