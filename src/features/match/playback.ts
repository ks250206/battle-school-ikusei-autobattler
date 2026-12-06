import type { MatchConfig, MatchEvent, TeamId } from "../../domain/match/types";
import { TEAM_IDS } from "../../domain/match/types";
import type { RenderAthleteMeta } from "../../rendering/matchRenderer";
import { secToTicks } from "../../domain/match/rules";
import type { MatchSession } from "../../simulation/worker/client";
import type { ReplayData } from "../../simulation/replay/format";

/** 観戦画面に渡す再生ソース（ライブ Worker / 保存済みリプレイ）。 */
export interface PlaybackSource {
  readonly kind: "live" | "replay";
  readonly config: MatchConfig;
  frames(): Int16Array;
  frameCount(): number;
  events(): readonly MatchEvent[];
  /** 受信済みの最新ティック */
  latestTick(): number;
  /** 全フレームが揃っているか */
  complete(): boolean;
  setPaused(paused: boolean): void;
  setSpeed(speed: number): void;
}

export function liveSource(session: MatchSession): PlaybackSource {
  let paused = false;
  return {
    kind: "live",
    config: session.config,
    frames: () => session.frames.frames,
    frameCount: () => session.frames.frameCount,
    events: () => session.events,
    latestTick: () => session.latestTick,
    complete: () => session.result !== null,
    setPaused(p) {
      if (p === paused || session.result) return;
      paused = p;
      if (p) session.pause();
      else session.resume();
    },
    setSpeed(s) {
      session.setSpeed(s);
    },
  };
}

export function replaySource(replay: ReplayData): PlaybackSource {
  const stride = 5 + replay.athleteIds.length * 12;
  const last = replay.frameCount > 0 ? replay.frames[(replay.frameCount - 1) * stride]! : 0;
  return {
    kind: "replay",
    config: replay.config,
    frames: () => replay.frames,
    frameCount: () => replay.frameCount,
    events: () => replay.events,
    latestTick: () => last,
    complete: () => true,
    setPaused: () => {},
    setSpeed: () => {},
  };
}

export function athleteMeta(config: MatchConfig): RenderAthleteMeta[] {
  const out: RenderAthleteMeta[] = [];
  for (const team of TEAM_IDS) {
    const t = config.teams[team];
    const members = t.members.slice().sort((a, b) => a.number - b.number);
    for (const m of members) {
      out.push({
        idx: out.length,
        key: `${team}:${m.athlete.id}`,
        team,
        number: m.number,
        name: m.athlete.name,
        isCaptain: m.athlete.id === t.captainId,
      });
    }
  }
  return out;
}

export function durationTicks(config: MatchConfig): number {
  return secToTicks(config.durationSec);
}

export function formatClock(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function teamName(config: MatchConfig, team: TeamId): string {
  return config.teams[team].name;
}
