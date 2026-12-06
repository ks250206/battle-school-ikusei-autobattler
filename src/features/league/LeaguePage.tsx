import { useEffect, useRef, useState } from "react";
import { reportError, toast } from "../../app/toast";
import { Badge, Button, Card, cx, Empty, PageHeader, ProgressBar, Spinner } from "../../components/ui";
import { getMap } from "../../data/maps";
import { END_REASON_LABELS } from "../../domain/match/types";
import {
  type LeagueFixture,
  type LeagueSeason,
  nextFixture,
  seasonFinished,
  standings,
} from "../../domain/team/league";
import type { TeamDefinition } from "../../domain/team/types";
import { runMatchInWorker } from "../../simulation/worker/client";
import { repository } from "../../storage/repository";
import { formatClock } from "../match/playback";
import { configForTeams, finalizeMatch, type MatchRequest, startMatch } from "../match/matchFlow";

function fixtureMatchId(season: LeagueSeason, f: LeagueFixture): string {
  return `match_${season.id}_${f.id}`;
}

export function LeaguePage({ seasonId }: { seasonId: string }) {
  const [season, setSeason] = useState<LeagueSeason | null | "missing">(null);
  const [batch, setBatch] = useState<{ done: number; total: number; current: number } | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const reload = () =>
    repository
      .getSeason(seasonId)
      .then((s) => setSeason(s ?? "missing"))
      .catch((e: unknown) => {
        reportError(e);
        setSeason("missing");
      });
  useEffect(() => {
    void reload();
    return () => abortRef.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seasonId]);

  if (season === null) return <Spinner />;
  if (season === "missing")
    return (
      <div>
        <PageHeader title="リーグ" back="#/league" />
        <Empty>シーズンが見つかりません。</Empty>
      </div>
    );
  const s = season;
  const teamOf = (id: string): TeamDefinition | undefined => s.teams.find((t) => t.id === id);
  const nameOf = (id: string) => teamOf(id)?.name ?? "?";
  const table = standings(s);
  const next = nextFixture(s);
  const finished = seasonFinished(s);
  const rounds = [...new Set(s.fixtures.map((f) => f.round))].sort((a, b) => a - b);

  const requestFor = async (f: LeagueFixture, mode: "watch" | "result"): Promise<MatchRequest> => {
    const home = teamOf(f.home);
    const away = teamOf(f.away);
    if (!home || !away) throw new Error("チームが見つかりません");
    const config = await configForTeams({
      blue: home,
      red: away,
      mapId: f.mapId,
      seed: f.seed,
      matchId: fixtureMatchId(s, f),
    });
    return {
      config,
      context: { kind: "league", seasonId: s.id, fixtureId: f.id },
      title: `${s.name} 第${f.round}節`,
      returnTo: `#/league/${encodeURIComponent(s.id)}`,
      mode,
    };
  };

  const play = async (f: LeagueFixture, mode: "watch" | "result") => {
    try {
      startMatch(await requestFor(f, mode));
    } catch (e) {
      reportError(e, "試合を開始できません（参加選手が削除された可能性があります）");
    }
  };

  const simulateRest = async () => {
    const remaining = s.fixtures.filter((f) => !f.result);
    if (remaining.length === 0) return;
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setBatch({ done: 0, total: remaining.length, current: 0 });
    try {
      for (let i = 0; i < remaining.length; i++) {
        if (ctrl.signal.aborted) break;
        const f = remaining[i]!;
        const req = await requestFor(f, "result");
        const { result, replay } = await runMatchInWorker(
          req.config,
          (r) => setBatch({ done: i, total: remaining.length, current: r }),
          ctrl.signal,
        );
        await finalizeMatch(req, result, replay);
        setBatch({ done: i + 1, total: remaining.length, current: 0 });
      }
      toast("残りの試合を消化しました", "success");
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) reportError(e, "一括シミュレーションに失敗しました");
    } finally {
      abortRef.current = null;
      setBatch(null);
      await reload();
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title={s.name}
        subtitle={`${s.teams.length}チーム・${s.doubleRound ? "2回戦" : "1回戦"}総当たり・${s.fixtures.filter((f) => f.result).length}/${s.fixtures.length}試合消化`}
        back="#/league"
      />

      {finished ? (
        <Card className="border-amber-500/70">
          <p className="text-lg" data-testid="league-champion">
            🏆 優勝：<span className="font-black text-amber-300">{nameOf(table[0]!.teamId)}</span>
            {table.filter((r) => r.rank === 1).length > 1 && (
              <span className="ml-2 text-sm text-slate-400">（同順位あり）</span>
            )}
          </p>
        </Card>
      ) : (
        next && (
          <Card title={`次の試合：第${next.round}節`} className="border-sky-600/60">
            <p className="text-lg">
              <span className="text-sky-300">▲ {nameOf(next.home)}</span>
              <span className="mx-2 text-slate-500">vs</span>
              <span className="text-orange-300">■ {nameOf(next.away)}</span>
            </p>
            <p className="text-sm text-slate-400">
              マップ：{getMap(next.mapId).name}・シード {next.seed}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                variant="primary"
                onClick={() => void play(next, "watch")}
                disabled={!!batch}
                data-testid="league-watch"
              >
                観戦する
              </Button>
              <Button onClick={() => void play(next, "result")} disabled={!!batch} data-testid="league-result">
                結果のみ
              </Button>
              <Button
                variant="ghost"
                onClick={() => void simulateRest()}
                disabled={!!batch}
                data-testid="league-sim-rest"
              >
                残りを一括シミュレート
              </Button>
            </div>
            {batch && (
              <div className="mt-3 space-y-1" data-testid="league-batch">
                <p className="text-sm text-slate-300">
                  シミュレート中… {batch.done}/{batch.total}
                </p>
                <ProgressBar value={batch.done + batch.current} max={batch.total} label="一括シミュレーションの進捗" />
                <Button size="sm" variant="ghost" onClick={() => abortRef.current?.abort()}>
                  中断
                </Button>
              </div>
            )}
          </Card>
        )
      )}

      <div className="grid gap-4 xl:grid-cols-[1fr_1fr]">
        <Card title="順位表">
          <div className="overflow-x-auto">
            <table className="w-full text-sm" data-testid="league-standings">
              <thead className="text-left text-xs text-slate-400">
                <tr>
                  <th className="py-1 pr-2">順位</th>
                  <th className="py-1 pr-2">チーム</th>
                  <th className="py-1 pr-2 text-right">試合</th>
                  <th className="py-1 pr-2 text-right">勝</th>
                  <th className="py-1 pr-2 text-right">分</th>
                  <th className="py-1 pr-2 text-right">負</th>
                  <th className="py-1 text-right">勝点</th>
                </tr>
              </thead>
              <tbody>
                {table.map((r) => {
                  const t = teamOf(r.teamId);
                  return (
                    <tr
                      key={r.teamId}
                      className={cx("border-t border-slate-800", t?.origin === "user" && "bg-sky-500/10")}
                    >
                      <td className="py-1.5 pr-2 font-mono font-bold">{r.rank}</td>
                      <td className="py-1.5 pr-2">
                        {t?.name ?? "?"} {t?.origin === "user" && <Badge color="sky">マイ</Badge>}
                      </td>
                      <td className="py-1.5 pr-2 text-right font-mono">{r.played}</td>
                      <td className="py-1.5 pr-2 text-right font-mono">{r.wins}</td>
                      <td className="py-1.5 pr-2 text-right font-mono">{r.draws}</td>
                      <td className="py-1.5 pr-2 text-right font-mono">{r.losses}</td>
                      <td className="py-1.5 text-right font-mono font-black text-amber-300">{r.points}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>

        <Card title="日程・結果">
          <div className="max-h-[32rem] space-y-3 overflow-auto pr-1">
            {rounds.map((round) => (
              <div key={round}>
                <p className="mb-1 text-xs font-bold text-slate-400">第{round}節</p>
                <ul className="space-y-1">
                  {s.fixtures
                    .filter((f) => f.round === round)
                    .map((f) => (
                      <li
                        key={f.id}
                        className={cx(
                          "rounded-md border px-2 py-1.5 text-sm",
                          f.id === next?.id ? "border-sky-500" : "border-slate-800",
                        )}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span>
                            <span className={cx(f.result?.winner === "home" && "font-bold text-sky-300")}>
                              {nameOf(f.home)}
                            </span>
                            <span className="mx-1 text-slate-500">vs</span>
                            <span className={cx(f.result?.winner === "away" && "font-bold text-orange-300")}>
                              {nameOf(f.away)}
                            </span>
                          </span>
                          {f.result ? (
                            <span className="flex items-center gap-2 text-xs text-slate-400">
                              <Badge color={f.result.winner ? "amber" : "slate"}>
                                {f.result.winner
                                  ? `${nameOf(f.result.winner === "home" ? f.home : f.away)} 勝`
                                  : "引分"}
                              </Badge>
                              {END_REASON_LABELS[f.result.reason]}・{formatClock(f.result.durationSec)}
                              <a
                                className="text-sky-300 hover:underline"
                                href={`#/match/result/${encodeURIComponent(f.result.matchId)}`}
                              >
                                詳細
                              </a>
                            </span>
                          ) : (
                            <span className="text-xs text-slate-500">{getMap(f.mapId).name}</span>
                          )}
                        </div>
                      </li>
                    ))}
                </ul>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
