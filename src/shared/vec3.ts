/** 不変の3次元ベクトル。シミュレーション・描画・データで共通に使う。 */
export type Vec3 = readonly [number, number, number];
/** 内部計算用の可変ベクトル。 */
export type MutVec3 = [number, number, number];

export const ZERO: Vec3 = [0, 0, 0];

export function v3(x: number, y: number, z: number): MutVec3 {
  return [x, y, z];
}

export function add(a: Vec3, b: Vec3): MutVec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

export function sub(a: Vec3, b: Vec3): MutVec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

export function scale(a: Vec3, s: number): MutVec3 {
  return [a[0] * s, a[1] * s, a[2] * s];
}

/** a + b * s */
export function addScaled(a: Vec3, b: Vec3, s: number): MutVec3 {
  return [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
}

export function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export function cross(a: Vec3, b: Vec3): MutVec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

export function lengthSq(a: Vec3): number {
  return a[0] * a[0] + a[1] * a[1] + a[2] * a[2];
}

export function length(a: Vec3): number {
  return Math.sqrt(lengthSq(a));
}

export function distance(a: Vec3, b: Vec3): number {
  const dx = a[0] - b[0];
  const dy = a[1] - b[1];
  const dz = a[2] - b[2];
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

export function distanceSq(a: Vec3, b: Vec3): number {
  const dx = a[0] - b[0];
  const dy = a[1] - b[1];
  const dz = a[2] - b[2];
  return dx * dx + dy * dy + dz * dz;
}

/** 正規化。長さがほぼ0なら fallback を返す。 */
export function normalize(a: Vec3, fallback: Vec3 = [1, 0, 0]): MutVec3 {
  const l = length(a);
  if (l < 1e-9) return [fallback[0], fallback[1], fallback[2]];
  return [a[0] / l, a[1] / l, a[2] / l];
}

export function lerp(a: Vec3, b: Vec3, t: number): MutVec3 {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

export function negate(a: Vec3): MutVec3 {
  return [-a[0], -a[1], -a[2]];
}

export function clone(a: Vec3): MutVec3 {
  return [a[0], a[1], a[2]];
}

export function equals(a: Vec3, b: Vec3, eps = 1e-9): boolean {
  return Math.abs(a[0] - b[0]) <= eps && Math.abs(a[1] - b[1]) <= eps && Math.abs(a[2] - b[2]) <= eps;
}

/** 2つの単位ベクトルのなす角（ラジアン）。 */
export function angleBetween(a: Vec3, b: Vec3): number {
  const la = length(a);
  const lb = length(b);
  if (la < 1e-9 || lb < 1e-9) return 0;
  const c = Math.min(1, Math.max(-1, dot(a, b) / (la * lb)));
  return Math.acos(c);
}

/** a に直交する任意の単位ベクトル。 */
export function anyPerpendicular(a: Vec3): MutVec3 {
  const ax = Math.abs(a[0]);
  const ay = Math.abs(a[1]);
  const az = Math.abs(a[2]);
  const other: Vec3 = ax <= ay && ax <= az ? [1, 0, 0] : ay <= az ? [0, 1, 0] : [0, 0, 1];
  return normalize(cross(a, other));
}

/** 軸 axis（単位）まわりに v を angle ラジアン回転（ロドリゲスの回転公式）。 */
export function rotateAroundAxis(v: Vec3, axis: Vec3, angle: number): MutVec3 {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const k = axis;
  const kxv = cross(k, v);
  const kdv = dot(k, v);
  return [
    v[0] * c + kxv[0] * s + k[0] * kdv * (1 - c),
    v[1] * c + kxv[1] * s + k[1] * kdv * (1 - c),
    v[2] * c + kxv[2] * s + k[2] * kdv * (1 - c),
  ];
}

/**
 * 単位ベクトル from を to の方向へ最大 maxAngle ラジアンだけ回す。
 * 有限角速度の姿勢変更モデルで使う。
 */
export function rotateTowards(from: Vec3, to: Vec3, maxAngle: number): MutVec3 {
  const f = normalize(from);
  const t = normalize(to, f);
  const ang = angleBetween(f, t);
  if (ang <= maxAngle || ang < 1e-6) return t;
  let axis = cross(f, t);
  if (length(axis) < 1e-9) axis = anyPerpendicular(f);
  return normalize(rotateAroundAxis(f, normalize(axis), maxAngle));
}

/** v から n 方向の成分を除いて正規化（直交化）。 */
export function orthonormalize(v: Vec3, n: Vec3): MutVec3 {
  const p = addScaled(v, n, -dot(v, n));
  if (lengthSq(p) < 1e-9) return anyPerpendicular(n);
  return normalize(p);
}

export function round3(a: Vec3, digits = 3): MutVec3 {
  const m = 10 ** digits;
  return [Math.round(a[0] * m) / m, Math.round(a[1] * m) / m, Math.round(a[2] * m) / m];
}
