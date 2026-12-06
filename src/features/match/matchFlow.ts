import { navigate } from "../../app/router";
import { createStore } from "../../app/store";
import { applyCareerCommand } from "../../domain/career/career";
import { careerOutcomeFromResult } from "../../domain/career/careerMatch";
import { buildMatchConfig, buildMatchTeam } from "../../domain/match/config";
import type { MatchConfig, MatchResult } from "../../domain/match/types";
import { type LeagueSeason, recordFixtureResult } from "../../domain/team/league";
import type { TeamDefinition } from "../../domain/team/types";
import { uniqueId } from "../../shared/ids";
import { SIM_VERSION } from "../../simulation/engine/match";
import type { ReplayData } from "../../simulation/replay/format";
import type { MatchContext, MatchRecord } from "../../storage/db";
import { repository } from "../../storage/repository";

export type MatchRequest = Readonly<{
  config: MatchConfig;
  context: MatchContext;
  title: string;
  /** 試合後に戻る画面 */
  returnTo: string;
  mode: "watch" | "result";
}>;

export type CompletedMatch = Readonly<{
  request: MatchRequest;
  result: MatchResult;
  replay: ReplayData;
  replaySaved: boolean;
  /** 育成・リーグへの反映結果メッセージ */
  messages: readonly string[];
}>;

export type MatchFlowState = Readonly<{ request: MatchRequest | null; completed: CompletedMatch | null }>;

export const matchFlowStore = createStore<MatchFlowState>({ request: null, completed: null });

export function startMatch(request: MatchRequest): void {
  matchFlowStore.set({ request, completed: null });
  navigate("/match/play");
}

/** 2チームの定義から試合設定を組み立てる（登録選手・NPCを参照）。 */
export async function configForTeams(input: {
  blue: TeamDefinition;
  red: TeamDefinition;
  mapId: string;
  seed: number;
  matchId?: string;
}): Promise<MatchConfig> {
  const athletes = await repository.allAthletes();
  const lookup = (id: string) => athletes.find((a) => a.id === id);
  return buildMatchConfig({
    matchId: input.matchId ?? uniqueId("match"),
    seed: input.seed,
    mapId: input.mapId,
    simVersion: SIM_VERSION,
    blue: buildMatchTeam("blue", input.blue, lookup),
    red: buildMatchTeam("red", input.red, lookup),
  });
}

const finalized = new Map<string, Promise<CompletedMatch>>();

/**
 * 試合終了処理：記録の保存と、育成・リーグへの結果反映。
 * 同じ試合IDで二重に呼ばれても一度だけ処理する（報酬の二重付与防止）。
 */
export function finalizeMatch(request: MatchRequest, result: MatchResult, replay: ReplayData): Promise<CompletedMatch> {
  const existing = finalized.get(result.matchId);
  if (existing) return existing;
  const p = doFinalize(request, result, replay);
  finalized.set(result.matchId, p);
  p.catch(() => finalized.delete(result.matchId));
  return p;
}

async function doFinalize(request: MatchRequest, result: MatchResult, replay: ReplayData): Promise<CompletedMatch> {
  const messages: string[] = [];
  const now = new Date().toISOString();
  const { events: _events, decisions: _decisions, ...summary } = result;
  const record: MatchRecord = {
    id: result.matchId,
    createdAt: now,
    context: request.context,
    blueName: request.config.teams.blue.name,
    redName: request.config.teams.red.name,
    result: summary,
    hasReplay: false,
  };
  await repository.saveMatch(record);

  const ctx = request.context;
  if (ctx.kind === "career") {
    const career = await repository.getCareer(ctx.careerId);
    if (career) {
      const outcome = careerOutcomeFromResult(result, ctx.playerKey);
      const r = applyCareerCommand(
        career,
        { type: "completeMatch", matchId: result.matchId, result: outcome },
        { now },
      );
      if (r.ok) {
        await repository.saveCareer(r.state);
        messages.push(...r.messages);
      } else {
        messages.push(r.error);
      }
    }
  } else if (ctx.kind === "league") {
    const season = await repository.getSeason(ctx.seasonId);
    if (season) {
      const next = applyLeagueResult(season, ctx.fixtureId, result, now);
      await repository.saveSeason(next);
      messages.push("リーグの結果を記録しました");
    }
  }
  const completed: CompletedMatch = { request, result, replay, replaySaved: false, messages };
  return completed;
}

/** リーグ：ホーム＝▲(blue)、アウェイ＝■(red) として結果を記録する。 */
export function applyLeagueResult(
  season: LeagueSeason,
  fixtureId: string,
  result: MatchResult,
  now: string,
): LeagueSeason {
  return recordFixtureResult(
    season,
    fixtureId,
    {
      matchId: result.matchId,
      winner: result.winner === null ? null : result.winner === "blue" ? "home" : "away",
      reason: result.reason,
      detail: result.detail,
      durationSec: result.durationSec,
    },
    now,
  );
}

export async function saveReplayOf(completed: CompletedMatch): Promise<{ removed: number }> {
  const r = completed.request;
  const res = await repository.saveReplay({
    id: completed.result.matchId,
    createdAt: new Date().toISOString(),
    title: `${r.config.teams.blue.name} vs ${r.config.teams.red.name}（${r.title}）`,
    replay: completed.replay,
  });
  matchFlowStore.set((s) =>
    s.completed?.result.matchId === completed.result.matchId
      ? { ...s, completed: { ...s.completed, replaySaved: true } }
      : s,
  );
  return res;
}
