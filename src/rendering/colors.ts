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
