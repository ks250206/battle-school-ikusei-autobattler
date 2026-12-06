import { Rng } from "../../shared/rng";
import type { EndReason } from "../match/types";
import type { TeamDefinition } from "./types";

export const LEAGUE_MIN_TEAMS = 4;
export const LEAGUE_MAX_TEAMS = 8;
export const POINTS = { win: 3, draw: 1, loss: 0 } as const;

export type FixtureResult = Readonly<{
  matchId: string;
  /** home / away / null（引き分け） */
  winner: "home" | "away" | null;
  reason: EndReason;
  detail: string;
  durationSec: number;
}>;

export type LeagueFixture = Readonly<{
  id: string;
  round: number;
  home: string;
  away: string;
  mapId: string;
  seed: number;
  result: FixtureResult | null;
}>;

export type LeagueSeason = Readonly<{
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  /** シーズン開始時に固定したチーム定義 */
  teams: readonly TeamDefinition[];
  fixtures: readonly LeagueFixture[];
  doubleRound: boolean;
}>;

export type StandingRow = {
  teamId: string;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  points: number;
  rank: number;
};

/** 円環法による総当たり日程。奇数チームは不戦（bye）を挟む。 */
export function roundRobin(
  teamIds: readonly string[],
  doubleRound: boolean,
): { round: number; home: string; away: string }[] {
  const ids = teamIds.slice();
  if (ids.length % 2 === 1) ids.push("__bye__");
  const n = ids.length;
  const rounds = n - 1;
  const out: { round: number; home: string; away: string }[] = [];
  const rot = ids.slice(1);
  for (let r = 0; r < rounds; r++) {
    const current = [ids[0]!, ...rot];
    for (let i = 0; i < n / 2; i++) {
      const a = current[i]!;
      const b = current[n - 1 - i]!;
      if (a === "__bye__" || b === "__bye__") continue;
      // 先攻後攻（陣営）を交互に
      const swap = (r + i) % 2 === 1;
      out.push({ round: r + 1, home: swap ? b : a, away: swap ? a : b });
    }
    rot.unshift(rot.pop()!);
  }
  if (doubleRound) {
    const first = out.slice();
    for (const f of first) out.push({ round: f.round + rounds, home: f.away, away: f.home });
  }
  return out;
}

export function createSeason(input: {
  id: string;
  name: string;
  teams: readonly TeamDefinition[];
  seed: number;
  mapIds: readonly string[];
  doubleRound: boolean;
  now: string;
}): LeagueSeason {
  if (input.teams.length < LEAGUE_MIN_TEAMS || input.teams.length > LEAGUE_MAX_TEAMS) {
    throw new Error(`リーグは${LEAGUE_MIN_TEAMS}〜${LEAGUE_MAX_TEAMS}チームで作成してください`);
  }
  const ids = input.teams.map((t) => t.id);
  if (new Set(ids).size !== ids.length) throw new Error("同じチームが重複しています");
  const rng = Rng.fromLabel(input.seed, `league:${input.id}`);
  const fixtures = roundRobin(ids, input.doubleRound).map((f, i) => ({
    id: `${input.id}_f${i + 1}`,
    round: f.round,
    home: f.home,
    away: f.away,
    mapId: input.mapIds[(f.round - 1) % input.mapIds.length]!,
    seed: rng.nextUint32(),
    result: null,
  }));
  return {
    id: input.id,
    name: input.name,
    createdAt: input.now,
    updatedAt: input.now,
    teams: input.teams,
    fixtures,
    doubleRound: input.doubleRound,
  };
}

export function recordFixtureResult(
  season: LeagueSeason,
  fixtureId: string,
  result: FixtureResult,
  now: string,
): LeagueSeason {
  const idx = season.fixtures.findIndex((f) => f.id === fixtureId);
  if (idx < 0) throw new Error("試合が見つかりません");
  if (season.fixtures[idx]!.result) return season; // 確定済み（冪等）
  const fixtures = season.fixtures.slice();
  fixtures[idx] = { ...fixtures[idx]!, result };
  return { ...season, fixtures, updatedAt: now };
}

export function nextFixture(season: LeagueSeason): LeagueFixture | null {
  return season.fixtures.find((f) => !f.result) ?? null;
}

export function seasonFinished(season: LeagueSeason): boolean {
  return season.fixtures.every((f) => f.result);
}

function tally(fixtures: readonly LeagueFixture[], teamIds: readonly string[]): Map<string, StandingRow> {
  const rows = new Map<string, StandingRow>();
  for (const id of teamIds) rows.set(id, { teamId: id, played: 0, wins: 0, draws: 0, losses: 0, points: 0, rank: 0 });
  for (const f of fixtures) {
    if (!f.result) continue;
    const home = rows.get(f.home);
    const away = rows.get(f.away);
    if (!home || !away) continue;
    home.played++;
    away.played++;
    if (f.result.winner === null) {
      home.draws++;
      away.draws++;
      home.points += POINTS.draw;
      away.points += POINTS.draw;
    } else {
      const w = f.result.winner === "home" ? home : away;
      const l = f.result.winner === "home" ? away : home;
      w.wins++;
      l.losses++;
      w.points += POINTS.win;
    }
  }
  return rows;
}

/**
 * 順位表。勝ち点 → 勝数 → 直接対決（同点チーム間の勝ち点）→ 同順位。
 */
export function standings(season: LeagueSeason): StandingRow[] {
  const ids = season.teams.map((t) => t.id);
  const rows = [...tally(season.fixtures, ids).values()];
  // 勝ち点・勝数でグループ化
  const key = (r: StandingRow) => `${r.points}:${r.wins}`;
  const groups = new Map<string, StandingRow[]>();
  for (const r of rows) {
    const k = key(r);
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  const h2h = new Map<string, number>();
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const gids = group.map((r) => r.teamId);
    const sub = season.fixtures.filter((f) => gids.includes(f.home) && gids.includes(f.away));
    for (const [id, r] of tally(sub, gids)) h2h.set(id, r.points);
  }
  rows.sort(
    (a, b) =>
      b.points - a.points ||
      b.wins - a.wins ||
      (h2h.get(b.teamId) ?? 0) - (h2h.get(a.teamId) ?? 0) ||
      ids.indexOf(a.teamId) - ids.indexOf(b.teamId),
  );
  let rank = 0;
  let prev: StandingRow | null = null;
  rows.forEach((r, i) => {
    const tied =
      prev !== null &&
      prev.points === r.points &&
      prev.wins === r.wins &&
      (h2h.get(prev.teamId) ?? 0) === (h2h.get(r.teamId) ?? 0);
    if (!tied) rank = i + 1;
    r.rank = rank;
    prev = r;
  });
  return rows;
}
