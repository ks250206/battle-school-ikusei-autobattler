import type { MatchConfig, MatchEvent, MatchResult } from "../../domain/match/types";

/** main → worker */
export type MainToWorker =
  | { type: "INIT"; matchId: string; config: MatchConfig }
  | { type: "START"; matchId: string; speed: number }
  | { type: "PAUSE"; matchId: string }
  | { type: "RESUME"; matchId: string }
  | { type: "SET_SPEED"; matchId: string; speed: number }
  | { type: "RUN_FAST"; matchId: string }
  | { type: "CANCEL"; matchId: string };

/** worker → main */
export type WorkerToMain =
  | { type: "READY"; matchId: string; tick: number; athleteIds: readonly string[]; frames: Int16Array }
  | { type: "SNAPSHOT"; matchId: string; tick: number; startFrame: number; frames: Int16Array }
  | { type: "EVENTS"; matchId: string; tick: number; events: readonly MatchEvent[] }
  | { type: "PROGRESS"; matchId: string; tick: number; totalTicks: number }
  | { type: "RESULT"; matchId: string; tick: number; result: MatchResult }
  | { type: "ERROR"; matchId: string; tick: number; message: string };

export const SPEED_OPTIONS = [0.5, 1, 2, 4] as const;
export type Speed = (typeof SPEED_OPTIONS)[number];
