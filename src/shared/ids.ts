import type { Rng } from "./rng";

const ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyz";

/** シード付き乱数からIDを生成（再現性が必要な箇所用）。 */
export function rngId(rng: Rng, prefix: string, len = 10): string {
  let s = "";
  for (let i = 0; i < len; i++) s += ALPHABET[rng.int(0, ALPHABET.length - 1)];
  return `${prefix}_${s}`;
}

/** UI 起点のID生成（ロジックの再現性に関与しない）。 */
export function uniqueId(prefix: string): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
  }
  return `${prefix}_${Date.now().toString(36)}${Math.floor(Math.random() * 1e9).toString(36)}`;
}
