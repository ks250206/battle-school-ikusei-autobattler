import type { TeamId } from "../domain/match/types";

/** 陣営色。色だけに頼らず形状（▲/■）とラベルでも区別する。 */
export const TEAM_COLORS: Readonly<Record<TeamId, { main: number; css: string; dim: number; shape: string }>> = {
  blue: { main: 0x38bdf8, css: "#38bdf8", dim: 0x0c4a6e, shape: "▲" },
  red: { main: 0xfb923c, css: "#fb923c", dim: 0x7c2d12, shape: "■" },
};

export const LOCKED_LIMB_COLOR = 0x475569;
export const DISABLED_COLOR = 0x334155;
export const ARENA_LINE_COLOR = 0x64748b;
export const OBSTACLE_COLOR = 0x1e293b;
export const OBSTACLE_EDGE_COLOR = 0x94a3b8;

/* ---- 演出（VFX）用の色。発光系は線形空間で 1 を超える値にしてブルームを効かせる ---- */

/** 部位ロックの深紅のエネルギーリング */
export const LOCK_RING_COLOR = 0xf43f5e;
/** 敵への命中火花（白〜シアン） */
export const HIT_SPARK_COLOR = 0xcffafe;
/** 味方への誤射（ブロック）火花 */
export const FRIENDLY_SPARK_COLOR = 0xf472b6;
/** 障害物・壁への跳弾火花 */
export const RICOCHET_SPARK_COLOR = 0x94a3b8;
/** ゲート起動・開門の金色 */
export const GATE_GOLD_COLOR = 0xfacc15;
/** 開門中のゲート色（HUD と同系統） */
export const GATE_OPEN_COLOR = 0x4ade80;
/** バイザーやホロ表示のシアン */
export const HOLO_CYAN_COLOR = 0x67e8f9;
/** 宇宙背景（クリアカラー） */
export const SPACE_COLOR = 0x020617;
/** スーツの装甲（白系） */
export const ARMOR_COLOR = 0xe2e8f0;
