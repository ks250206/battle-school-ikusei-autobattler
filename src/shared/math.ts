export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export const DEG = Math.PI / 180;

export function sum(values: readonly number[]): number {
  let s = 0;
  for (const v of values) s += v;
  return s;
}

export function mean(values: readonly number[]): number {
  return values.length === 0 ? 0 : sum(values) / values.length;
}

export function roundTo(v: number, digits: number): number {
  const m = 10 ** digits;
  return Math.round(v * m) / m;
}

/** 網羅性チェック用。 */
export function assertNever(x: never, msg = "Unexpected value"): never {
  throw new Error(`${msg}: ${JSON.stringify(x)}`);
}
