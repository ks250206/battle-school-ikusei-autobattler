import { useEffect, useMemo, useState } from "react";
import { useStore } from "../../app/store";
import { reportError, toast } from "../../app/toast";
import { Button, Card, Empty, PageHeader, Spinner, TeamMark } from "../../components/ui";
import { END_REASON_LABELS } from "../../domain/match/types";
import type { ReplayData } from "../../simulation/replay/format";
import type { MatchRecord } from "../../storage/db";
import { REPLAY_LIMIT } from "../../storage/db";
import { repository } from "../../storage/repository";
import { MatchViewer } from "./MatchViewer";
import { formatClock, replaySource } from "./playback";
import { replayStore } from "./replayStore";

export function ReplayPage({ replayId }: { replayId?: string }) {
  const memory = useStore(replayStore);
  const [loaded, setLoaded] = useState<ReplayData | null | "loading" | "missing">(replayId ? "loading" : null);
  useEffect(() => {
    if (!replayId) return;
    let alive = true;
    repository
      .getReplay(replayId)
      .then((r) => alive && setLoaded(r?.replay ?? "missing"))
      .catch((e: unknown) => {
        reportError(e);
        if (alive) setLoaded("missing");
      });
    return () => {
      alive = false;
    };
  }, [replayId]);
  const replay = replayId ? (typeof loaded === "object" ? loaded : null) : memory;
  const source = useMemo(() => (replay ? replaySource(replay) : null), [replay]);
  if (loaded === "loading") return <Spinner />;
  if (!replay || !source) {
    return (
      <div>
        <PageHeader title="リプレイ" back="#/replays" />
        <Empty>リプレイが見つかりません。</Empty>
      </div>
    );
  }
  const back = replayId ? "#/replays" : "#/match/result";
  return (
    <div className="flex h-[calc(100vh-5.5rem)] min-h-[560px] flex-col gap-2">
      <div className="flex items-center justify-between">
        <div>
          <a href={back} className="text-sm text-sky-300 hover:underline">
            ← 戻る
          </a>
          <h1 className="text-lg font-black">
            リプレイ：
            <TeamMark team="blue" /> {replay.config.teams.blue.name} vs <TeamMark team="red" />{" "}
            {replay.config.teams.red.name}
          </h1>
        </div>
        {replay.result && (
          <p className="text-sm text-slate-300">
            {END_REASON_LABELS[replay.result.reason]}・{replay.result.detail}
          </p>
        )}
      </div>
      <div className="min-h-0 flex-1">
        <MatchViewer source={source} />
      </div>
    </div>
  );
}

export function ReplaysPage() {
  const [replays, setReplays] = useState<{ id: string; createdAt: string; title: string }[] | null>(null);
  const [matches, setMatches] = useState<MatchRecord[]>([]);
  const reload = () => {
    Promise.all([repository.listReplays(), repository.listMatches(30)])
      .then(([r, m]) => {
        setReplays(r);
        setMatches(m);
      })
      .catch((e: unknown) => reportError(e));
  };
  useEffect(reload, []);
  const remove = async (id: string) => {
    try {
      await repository.deleteReplay(id);
      toast("リプレイを削除しました");
      reload();
    } catch (e) {
      reportError(e);
    }
  };
  return (
    <div className="space-y-4">
      <PageHeader
        title="リプレイ・試合記録"
        back="#/"
        subtitle={`リプレイは最大${REPLAY_LIMIT}件まで保存できます（超えると古いものから削除）。`}
      />
      <Card title="保存したリプレイ">
        {!replays ? (
          <Spinner />
        ) : replays.length === 0 ? (
          <Empty>保存したリプレイはありません。試合結果画面から保存できます。</Empty>
        ) : (
          <ul className="divide-y divide-slate-800">
            {replays.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div>
                  <p className="font-semibold">{r.title}</p>
                  <p className="text-xs text-slate-500">{new Date(r.createdAt).toLocaleString("ja-JP")}</p>
                </div>
                <div className="flex gap-2">
                  <a
                    className="rounded-md bg-sky-500 px-3 py-1 text-sm font-semibold text-slate-950"
                    href={`#/replay/${encodeURIComponent(r.id)}`}
                  >
                    ▶ 再生
                  </a>
                  <a
                    className="rounded-md border border-slate-600 px-3 py-1 text-sm"
                    href={`#/match/result/${encodeURIComponent(r.id)}`}
                  >
                    分析
                  </a>
                  <Button size="sm" variant="danger" onClick={() => void remove(r.id)}>
                    削除
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card title="最近の試合記録">
        {matches.length === 0 ? (
          <Empty>まだ試合記録がありません。</Empty>
        ) : (
          <ul className="divide-y divide-slate-800 text-sm">
            {matches.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                <span>
                  <TeamMark team="blue" /> {m.blueName} vs <TeamMark team="red" /> {m.redName}
                  <span className="ml-2 text-slate-400">
                    {m.result.winner === null
                      ? "引き分け"
                      : `${m.result.winner === "blue" ? m.blueName : m.redName} 勝利`}
                    ・{END_REASON_LABELS[m.result.reason]}・{formatClock(m.result.durationSec)}
                  </span>
                </span>
                <a className="text-sky-300 hover:underline" href={`#/match/result/${encodeURIComponent(m.id)}`}>
                  詳細
                </a>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
