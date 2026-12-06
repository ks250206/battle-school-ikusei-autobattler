import type { Athlete } from "../../domain/athlete/types";
import { buildMatchConfig, buildMatchTeam } from "../../domain/match/config";
import type { EndReason, MatchResult, TeamId } from "../../domain/match/types";
import type { TeamDefinition } from "../../domain/team/types";
import { SIM_VERSION } from "../engine/match";
import { runMatchHeadless } from "../headless";

export type BalanceReport = {
  matches: number;
  /** チームA（入力の1番目）の勝ち・負け・引き分け */
  aWins: number;
  bWins: number;
  draws: number;
  /** 陣営別の勝利数（陣営偏りの確認） */
  sideWins: Record<TeamId, number>;
  reasons: Record<EndReason, number>;
  avgDurationSec: number;
  byMap: Record<string, { aWins: number; bWins: number; draws: number }>;
  actionFrequency: Record<string, number>;
  avgHitRate: number;
  avgDisabled: number;
};

/**
 * 同じ2チームを陣営入替・複数シード・複数マップで対戦させ、結果分布を集計する。
 */
export async function runBalance(input: {
  teamA: TeamDefinition;
  teamB: TeamDefinition;
  lookup: (id: string) => Athlete | undefined;
  seeds: readonly number[];
  maps: readonly string[];
  durationSec?: number;
  onProgress?: (done: number, total: number, last: MatchResult) => void;
}): Promise<BalanceReport> {
  const report: BalanceReport = {
    matches: 0,
    aWins: 0,
    bWins: 0,
    draws: 0,
    sideWins: { blue: 0, red: 0 },
    reasons: { gate: 0, elimination: 0, timeout: 0, simultaneous: 0 },
    avgDurationSec: 0,
    byMap: {},
    actionFrequency: {},
    avgHitRate: 0,
    avgDisabled: 0,
  };
  const total = input.seeds.length * input.maps.length * 2;
  let shots = 0;
  let hits = 0;
  let disabled = 0;
  for (const mapId of input.maps) {
    report.byMap[mapId] = { aWins: 0, bWins: 0, draws: 0 };
    for (const seed of input.seeds) {
      for (const swap of [false, true]) {
        const blueDef = swap ? input.teamB : input.teamA;
        const redDef = swap ? input.teamA : input.teamB;
        const config = buildMatchConfig({
          matchId: `balance_${mapId}_${seed}_${swap ? "s" : "n"}`,
          seed,
          mapId,
          simVersion: SIM_VERSION,
          blue: buildMatchTeam("blue", blueDef, input.lookup),
          red: buildMatchTeam("red", redDef, input.lookup),
          durationSec: input.durationSec,
        });
        const { result } = await runMatchHeadless(config);
        report.matches++;
        report.reasons[result.reason]++;
        report.avgDurationSec += result.durationSec;
        const aSide: TeamId = swap ? "red" : "blue";
        const m = report.byMap[mapId]!;
        if (result.winner === null) {
          report.draws++;
          m.draws++;
        } else {
          report.sideWins[result.winner]++;
          if (result.winner === aSide) {
            report.aWins++;
            m.aWins++;
          } else {
            report.bWins++;
            m.bWins++;
          }
        }
        for (const s of result.athleteStats) {
          shots += s.shots;
          hits += s.hits;
          if (s.locksTaken.torso) disabled++;
          for (const [k, v] of Object.entries(s.actionCounts)) {
            report.actionFrequency[k] = (report.actionFrequency[k] ?? 0) + v;
          }
        }
        input.onProgress?.(report.matches, total, result);
      }
    }
  }
  report.avgDurationSec = Math.round((report.avgDurationSec / Math.max(1, report.matches)) * 10) / 10;
  report.avgHitRate = shots > 0 ? Math.round((hits / shots) * 1000) / 1000 : 0;
  report.avgDisabled = Math.round((disabled / Math.max(1, report.matches)) * 10) / 10;
  const totalActions = Object.values(report.actionFrequency).reduce((s, v) => s + v, 0);
  for (const k of Object.keys(report.actionFrequency)) {
    report.actionFrequency[k] = Math.round((report.actionFrequency[k]! / Math.max(1, totalActions)) * 1000) / 1000;
  }
  return report;
}
