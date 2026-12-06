import { useEffect, useMemo, useRef, useState } from "react";
import { navigate } from "../../app/router";
import { settingsStore } from "../../app/settings";
import { useStore } from "../../app/store";
import { reportError } from "../../app/toast";
import { Button, Card, Empty, PageHeader, ProgressBar, TeamMark } from "../../components/ui";
import { getMap } from "../../data/maps";
import { MatchSession } from "../../simulation/worker/client";
import { finalizeMatch, matchFlowStore, type MatchRequest } from "./matchFlow";
import { MatchViewer } from "./MatchViewer";
import { liveSource } from "./playback";

export function MatchPlayPage() {
  const { request } = useStore(matchFlowStore);
  if (!request) {
    return (
      <div>
        <PageHeader title="試合" back="#/" />
        <Empty>進行中の試合はありません。ホームから試合を開始してください。</Empty>
      </div>
    );
  }
  return <MatchRunner key={request.config.matchId} request={request} />;
}

function MatchRunner({ request }: { request: MatchRequest }) {
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [mode, setMode] = useState(request.mode);
  const [finalized, setFinalized] = useState(false);
  const modeRef = useRef(mode);
  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);
  const [initialSpeed] = useState(() => settingsStore.get().defaultSpeed);

  const [session, setSession] = useState<MatchSession | null>(null);
  useEffect(() => {
    const s: MatchSession = new MatchSession(request.config, {
      onReady: () => {
        setReady(true);
        if (modeRef.current === "result") s.runFast();
        else s.start(initialSpeed);
      },
      onProgress: (tick, total) => setProgress(tick / total),
      onResult: (result) => {
        setProgress(1);
        const replay = s.toReplay()!;
        finalizeMatch(request, result, replay)
          .then((completed) => {
            matchFlowStore.set((st) => ({ ...st, completed }));
            setFinalized(true);
            if (modeRef.current === "result") navigate("/match/result");
          })
          .catch((e: unknown) => {
            reportError(e, "試合結果の保存に失敗しました");
            matchFlowStore.set((st) => ({
              ...st,
              completed: { request, result, replay, replaySaved: false, messages: [] },
            }));
            setFinalized(true);
          });
      },
      onError: (msg) => setError(msg),
    });
    setSession(s);
    return () => s.dispose();
  }, [request, initialSpeed]);

  const source = useMemo(() => (session ? liveSource(session) : null), [session]);

  const fastForward = () => {
    session?.runFast();
  };
  const resultOnly = () => {
    setMode("result");
    session?.runFast();
  };

  const title = (
    <span>
      <TeamMark team="blue" /> {request.config.teams.blue.name} <span className="text-slate-500">vs</span>{" "}
      <TeamMark team="red" /> {request.config.teams.red.name}
    </span>
  );

  if (error) {
    return (
      <div>
        <PageHeader title="試合エラー" back={request.returnTo} />
        <Card>
          <p className="mb-3 text-rose-200">試合の実行中にエラーが発生しました：{error}</p>
          <Button onClick={() => navigate(request.returnTo)}>戻る</Button>
        </Card>
      </div>
    );
  }

  if (mode === "result") {
    return (
      <div className="mx-auto max-w-xl">
        <PageHeader title={request.title} subtitle={title} />
        <Card title="試合を計算中（結果のみ）">
          <ProgressBar value={progress * 100} label="計算の進捗" />
          <p className="mt-2 text-sm text-slate-400" data-testid="fast-progress">
            {Math.round(progress * 100)}%
          </p>
          {progress >= 1 && !finalized && <p className="mt-2 text-sm text-slate-400">結果を保存しています…</p>}
          {finalized && (
            <Button
              variant="primary"
              className="mt-3"
              onClick={() => navigate("/match/result")}
              data-testid="goto-result"
            >
              結果を見る
            </Button>
          )}
        </Card>
      </div>
    );
  }

  return (
    <div className="flex h-[calc(100vh-5.5rem)] min-h-[560px] flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-black">{request.title}</h1>
          <p className="text-sm text-slate-400">
            {title}・マップ：{getMap(request.config.mapId).name}・シード {request.config.seed}
          </p>
        </div>
        <div className="flex gap-2">
          {!finalized && (
            <Button size="sm" onClick={resultOnly} data-testid="result-only">
              結果だけ見る
            </Button>
          )}
          {finalized && (
            <Button size="sm" variant="primary" onClick={() => navigate("/match/result")} data-testid="goto-result">
              結果・分析へ
            </Button>
          )}
        </div>
      </div>
      {!ready && <p className="text-sm text-slate-400">物理エンジンとAIを準備しています…</p>}
      <div className="min-h-0 flex-1">
        {source && (
          <MatchViewer
            source={source}
            initialSpeed={initialSpeed}
            onFastForward={fastForward}
            onShowResult={finalized ? () => navigate("/match/result") : undefined}
          />
        )}
      </div>
    </div>
  );
}
