/**
 * 競技「ゼロGアリーナ」のルール定数（仮パラメータ）。
 * プレイテストで調整するため、ここに集約する。
 */
export const RULES = {
  teamSize: 8,
  /** コート全長（X）・幅（Y）・高さ（Z） */
  court: { x: 60, y: 40, z: 40 },
  durationSec: 180,
  tickRate: 60,
  /** AI評価は6ティックごと（10Hz） */
  aiInterval: 6,
  /** スナップショットは3ティックごと（20Hz） */
  snapshotInterval: 3,

  /** ゲート開口部（正方形）の半幅 */
  gateHalfSize: 3,
  /** ゲート奥のポケット深さ */
  gatePocketDepth: 3,
  /** 起動に必要な同時操作時間 */
  activationSec: 3,
  /** 開門時間 */
  openSec: 8,
  /** パネル接触圏 */
  panelRange: 1.0,
  /** パネル操作時の相対速度上限 */
  panelMaxSpeed: 0.5,

  /** 射撃 */
  shotRange: 35,
  shotIntervalMin: 0.8,
  shotIntervalMax: 1.2,

  /** 物理 */
  bodyRadius: 0.5,
  athleteMass: 75,
  restitution: 0.15,
  maxSpeed: 12,
  kickSpeedMin: 3,
  kickSpeedMax: 8,
  /** 腕・脚が届く距離（体表から） */
  reach: 0.4,
} as const;

export const TICK_DT = 1 / RULES.tickRate;
export const MATCH_TICKS = RULES.durationSec * RULES.tickRate;

export function ticksToSec(ticks: number): number {
  return ticks / RULES.tickRate;
}

export function secToTicks(sec: number): number {
  return Math.round(sec * RULES.tickRate);
}
