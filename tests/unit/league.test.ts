import { describe, expect, it } from "vite-plus/test";
import { NPC_TEAMS } from "../../src/data/npcTeams";
import {
  createSeason,
  type FixtureResult,
  recordFixtureResult,
  roundRobin,
  seasonFinished,
  standings,
} from "../../src/domain/team/league";

const NOW = "2026-12-06T00:00:00.000Z";

function res(winner: FixtureResult["winner"], id = "m"): FixtureResult {
  return { matchId: id, winner, reason: winner ? "gate" : "timeout", detail: "", durationSec: 60 };
}

describe("リーグ", () => {
  it.each([4, 5, 6, 7, 8])("%iチームの総当たりは全組み合わせを1回ずつ含む", (n) => {
    const ids = Array.from({ length: n }, (_, i) => `t${i}`);
    const fx = roundRobin(ids, false);
    expect(fx).toHaveLength((n * (n - 1)) / 2);
    const pairs = new Set(fx.map((f) => [f.home, f.away].sort().join("-")));
    expect(pairs.size).toBe(fx.length);
    // 各ラウンドで同じチームが2回出ない
    const byRound = new Map<number, string[]>();
    for (const f of fx) byRound.set(f.round, [...(byRound.get(f.round) ?? []), f.home, f.away]);
    for (const teams of byRound.values()) expect(new Set(teams).size).toBe(teams.length);
  });

  it("ホーム&アウェイでは日程が2倍になる", () => {
    expect(roundRobin(["a", "b", "c", "d"], true)).toHaveLength(12);
  });

  it("勝ち点 3/1/0 で集計し、勝ち点→勝数→直接対決で順位を決める", () => {
    const teams = NPC_TEAMS.slice(0, 4).map((t) => t.team);
    let s = createSeason({ id: "s1", name: "test", teams, seed: 1, mapIds: ["lattice"], doubleRound: false, now: NOW });
    const [a, b, c, d] = teams.map((t) => t.id) as [string, string, string, string];
    const outcome = (home: string, away: string): FixtureResult["winner"] => {
      // a が全勝、b と c は勝ち点・勝数が並ぶが直接対決で b が上、d は全敗
      const winnerId =
        home === a || away === a
          ? a
          : (home === b && away === c) || (home === c && away === b)
            ? b
            : home === d
              ? away
              : home;
      return winnerId === home ? "home" : "away";
    };
    for (const f of s.fixtures) s = recordFixtureResult(s, f.id, res(outcome(f.home, f.away), f.id), NOW);
    expect(seasonFinished(s)).toBe(true);
    const table = standings(s);
    expect(table.map((r) => r.teamId)).toEqual([a, b, c, d]);
    expect(table[0]!.points).toBe(9);
    expect(table.map((r) => r.rank)).toEqual([1, 2, 3, 4]);
  });

  it("完全に並んだ場合は同順位になる", () => {
    const teams = NPC_TEAMS.slice(0, 4).map((t) => t.team);
    let s = createSeason({
      id: "s2",
      name: "draws",
      teams,
      seed: 2,
      mapIds: ["lattice"],
      doubleRound: false,
      now: NOW,
    });
    for (const f of s.fixtures) s = recordFixtureResult(s, f.id, res(null, f.id), NOW);
    const table = standings(s);
    expect(table.every((r) => r.rank === 1 && r.points === 3)).toBe(true);
  });

  it("結果の記録は冪等で、チーム数の範囲外は作成できない", () => {
    const teams = NPC_TEAMS.slice(0, 4).map((t) => t.team);
    const s = createSeason({ id: "s3", name: "x", teams, seed: 3, mapIds: ["lattice"], doubleRound: false, now: NOW });
    const f = s.fixtures[0]!;
    const once = recordFixtureResult(s, f.id, res("home"), NOW);
    const twice = recordFixtureResult(once, f.id, res("away"), NOW);
    expect(twice.fixtures[0]!.result!.winner).toBe("home");
    expect(() =>
      createSeason({
        id: "x",
        name: "x",
        teams: teams.slice(0, 3),
        seed: 1,
        mapIds: ["lattice"],
        doubleRound: false,
        now: NOW,
      }),
    ).toThrow();
  });
});
