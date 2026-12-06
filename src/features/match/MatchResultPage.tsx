import { useEffect, useMemo, useState } from "react";
import { navigate } from "../../app/router";
import { useStore } from "../../app/store";
import { reportError, toast } from "../../app/toast";
import { Badge, Button, Card, cx, Empty, PageHeader, Select, Spinner, TeamMark } from "../../components/ui";
import { getMap } from "../../data/maps";
import { ROLE_LABELS } from "../../domain/athlete/types";
import { RULES } from "../../domain/match/rules";
import {
  type AthleteMatchStats,
  END_REASON_LABELS,
  LIMB_LABELS,
  LIMBS,
  type MatchResult,
  TEAM_IDS,
  type TeamId,
} from "../../domain/match/types";
import { ACTION_LABELS, type ActionKind } from "../../simulation/engine/state";
import type { ReplayData } from "../../simulation/replay/format";
import type { MatchRecord } from "../../storage/db";
import { repository } from "../../storage/repository";
import { describeEvent, eventTone } from "./eventText";
import { matchFlowStore, saveReplayOf } from "./matchFlow";
import { formatClock } from "./playback";
import { replayStore } from "./replayStore";

type Loaded = {
  result: Omit<MatchResult, "events" | "decisions"> & Partial<Pick<MatchResult, "events" | "decisions">>;
  replay: ReplayData | null;
  blueName: string;
  redName: string;
  returnTo: string | null;
  messages: readonly string[];
  canSaveReplay: boolean;
  replaySaved: boolean;
};

export function MatchResultPage({ matchId }: { matchId?: string }) {
  const flow = useStore(matchFlowStore);
  const [stored, setStored] = useState<
    { record: MatchRecord; replay: ReplayData | null } | null | "loading" | "missing"
  >(matchId ? "loading" : null);

  useEffect(() => {
    if (!matchId) return;
    let alive = true;
    (async () => {
      const record = await repository.getMatch(matchId);
      if (!record) {
        if (alive) setStored("missing");
        return;
      }
      const rep = record.hasReplay ? await repository.getReplay(matchId) : undefined;
      if (alive) setStored({ record, replay: rep?.replay ?? null });
    })().catch((e: unknown) => {
      reportError(e);
      if (alive) setStored("missing");
    });
    return () => {
      alive = false;
    };
  }, [matchId]);

  const loaded: Loaded | null = useMemo(() => {
    if (!matchId) {
      const c = flow.completed;
      if (!c) return null;
      return {
        result: c.result,
        replay: c.replay,
        blueName: c.request.config.teams.blue.name,
        redName: c.request.config.teams.red.name,
        returnTo: c.request.returnTo,
        messages: c.messages,
        canSaveReplay: true,
        replaySaved: c.replaySaved,
      };
    }
    if (stored === null || stored === "loading" || stored === "missing") return null;
    const full = stored.replay?.result ?? null;
    return {
      result: full ?? stored.record.result,
      replay: stored.replay,
      blueName: stored.record.blueName,
      redName: stored.record.redName,
      returnTo: null,
      messages: [],
      canSaveReplay: false,
      replaySaved: stored.record.hasReplay,
    };
  }, [matchId, flow.completed, stored]);

  if (stored === "loading") return <Spinner />;
  if (!loaded) {
    return (
      <div>
        <PageHeader title="試合結果" back="#/" />
        <Empty>表示できる試合結果がありません。</Empty>
      </div>
    );
  }
  return <ResultView data={loaded} />;
}

function ResultView({ data }: { data: Loaded }) {
  const { result } = data;
  const names: Record<TeamId, string> = { blue: data.blueName, red: data.redName };
  const nameByKey = useMemo(
    () => new Map(result.athleteStats.map((s) => [s.key, `${s.teamId === "blue" ? "▲" : "■"}${s.number} ${s.name}`])),
    [result],
  );
  const nameOf = (k: string | null) => (k ? (nameByKey.get(k) ?? k) : "—");
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState<"stats" | "events" | "ai">("stats");

  const watchReplay = () => {
    if (!data.replay) return;
    replayStore.set(data.replay);
    navigate("/replay");
  };
  const saveReplay = async () => {
    const c = matchFlowStore.get().completed;
    if (!c) return;
    setSaving(true);
    try {
      const { removed } = await saveReplayOf(c);
      toast(
        removed > 0 ? `リプレイを保存しました（上限のため古いもの${removed}件を削除）` : "リプレイを保存しました",
        "success",
      );
    } catch (e) {
      reportError(e, "リプレイの保存に失敗しました");
    } finally {
      setSaving(false);
    }
  };

  const winnerText = result.winner ? `${names[result.winner]} の勝利` : "引き分け";
  return (
    <div className="space-y-4">
      <PageHeader
        title="試合結果・分析"
        subtitle={`マップ：${getMap(result.mapId).name}・シード ${result.seed}・試合時間 ${formatClock(result.durationSec)}・シミュレーション v${result.simVersion}`}
        actions={
          <>
            {data.replay && (
              <Button onClick={watchReplay} data-testid="watch-replay">
                ▶ リプレイ
              </Button>
            )}
            {data.canSaveReplay && data.replay && (
              <Button onClick={() => void saveReplay()} disabled={saving || data.replaySaved}>
                {data.replaySaved ? "リプレイ保存済み" : "リプレイを保存"}
              </Button>
            )}
            {data.returnTo && (
              <Button variant="primary" onClick={() => navigate(data.returnTo!)} data-testid="result-continue">
                次へ進む
              </Button>
            )}
          </>
        }
      />
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-3xl font-black" data-testid="result-winner">
              {result.winner && <TeamMark team={result.winner} className="mr-2" />}
              {winnerText}
            </p>
            <p className="mt-1 text-slate-300">
              <Badge color="amber">{END_REASON_LABELS[result.reason]}</Badge>{" "}
              <span className="ml-1">{result.detail}</span>
            </p>
          </div>
          <div className="grid grid-cols-3 gap-x-4 gap-y-1 text-sm">
            <span />
            <span className="text-center font-bold text-sky-300">▲</span>
            <span className="text-center font-bold text-orange-300">■</span>
            <TeamRow label="活動可能（終了時）" values={TEAM_IDS.map((t) => result.teamStats[t].activeAtEnd)} />
            <TeamRow
              label="最大起動進捗"
              values={TEAM_IDS.map((t) => `${result.teamStats[t].maxActivationSec.toFixed(1)}s`)}
            />
            <TeamRow label="ゲート開放" values={TEAM_IDS.map((t) => result.teamStats[t].gateOpens)} />
            <TeamRow
              label="命中率"
              values={TEAM_IDS.map((t) => pct(result.teamStats[t].hits, result.teamStats[t].shots))}
            />
            <TeamRow
              label="空間占有率"
              values={TEAM_IDS.map((t) => `${Math.round(result.teamStats[t].spaceControl * 100)}%`)}
            />
            <TeamRow label="担当再割当" values={TEAM_IDS.map((t) => result.teamStats[t].reassignments)} />
          </div>
        </div>
        {data.messages.length > 0 && (
          <ul className="mt-3 space-y-1 rounded-lg bg-emerald-950/40 p-3 text-sm text-emerald-100">
            {data.messages.map((m, i) => (
              <li key={i}>✓ {m}</li>
            ))}
          </ul>
        )}
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        {TEAM_IDS.map((t) => (
          <Card
            key={t}
            title={
              <span>
                <TeamMark team={t} /> {names[t]} —{" "}
                {result.winner === t ? "勝った理由" : result.winner ? "負けた理由" : "試合の分析"}
              </span>
            }
          >
            <ul className="list-disc space-y-1 pl-5 text-sm text-slate-200" data-testid={`summary-${t}`}>
              {result.summary[t].map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ul>
            <p className="mt-2 text-[11px] text-slate-500">
              ※イベントと指標からの要約で、統計上の関連を因果として断定するものではありません。
            </p>
          </Card>
        ))}
      </div>

      <div className="flex gap-2" role="tablist">
        {(
          [
            ["stats", "選手指標"],
            ["events", "イベント"],
            ["ai", "AIの判断"],
          ] as const
        ).map(([k, label]) => (
          <Button
            key={k}
            size="sm"
            variant={tab === k ? "primary" : "secondary"}
            onClick={() => setTab(k)}
            role="tab"
            aria-selected={tab === k}
          >
            {label}
          </Button>
        ))}
      </div>

      {tab === "stats" && (
        <>
          {TEAM_IDS.map((t) => (
            <Card
              key={t}
              title={
                <span>
                  <TeamMark team={t} /> {names[t]}
                </span>
              }
            >
              <AthleteTable stats={result.athleteStats.filter((s) => s.teamId === t)} />
            </Card>
          ))}
          <div className="grid gap-4 md:grid-cols-2">
            <Card title="部位別ロック（受けた側）">
              <LimbTable stats={result.athleteStats} />
            </Card>
            <Card title="行動選択の頻度">
              <ActionFrequency stats={result.athleteStats} />
            </Card>
          </div>
        </>
      )}
      {tab === "events" && (
        <Card title="主要イベント">
          {result.events ? (
            <ul className="max-h-[480px] space-y-0.5 overflow-auto text-sm">
              {result.events.map((e, i) => {
                const text = describeEvent(e, nameOf);
                if (!text) return null;
                const tone = eventTone(e);
                return (
                  <li
                    key={i}
                    className={cx(
                      tone === "gate" ? "text-amber-200" : tone === "lock" ? "text-rose-200" : "text-slate-300",
                    )}
                  >
                    <span className="mr-2 font-mono text-slate-500">{formatClock(e.tick / RULES.tickRate)}</span>
                    {text}
                  </li>
                );
              })}
            </ul>
          ) : (
            <Empty>この試合はイベント列を保存していません（リプレイ保存時のみ）。</Empty>
          )}
        </Card>
      )}
      {tab === "ai" && <DecisionLog result={result} nameOf={nameOf} />}
    </div>
  );
}

function TeamRow({ label, values }: { label: string; values: (string | number)[] }) {
  return (
    <>
      <span className="text-slate-400">{label}</span>
      {values.map((v, i) => (
        <span key={i} className="text-center font-mono tabular-nums">
          {v}
        </span>
      ))}
    </>
  );
}

function pct(a: number, b: number): string {
  return b > 0 ? `${Math.round((a / b) * 100)}%` : "—";
}

function AthleteTable({ stats }: { stats: readonly AthleteMatchStats[] }) {
  const cols: { label: string; title: string; get: (s: AthleteMatchStats) => string | number }[] = [
    { label: "射撃", title: "射撃数", get: (s) => s.shots },
    { label: "命中", title: "命中数", get: (s) => s.hits },
    { label: "命中率", title: "命中率", get: (s) => pct(s.hits, s.shots) },
    { label: "初回ロック", title: "初回ロック命中数", get: (s) => s.firstLocks },
    { label: "胴体", title: "胴体ロック数", get: (s) => s.torsoLocks },
    { label: "援護", title: "味方を狙う敵へのロック", get: (s) => s.supportLocks },
    { label: "移動", title: "移動距離(m)", get: (s) => Math.round(s.distance) },
    {
      label: "平均速度",
      title: "平均速度(m/s)",
      get: (s) => (s.activeSec > 0 ? (s.distance / s.activeSec).toFixed(1) : "—"),
    },
    { label: "パネル", title: "パネル操作時間(秒)", get: (s) => s.panelSec.toFixed(1) },
    { label: "ゲート関与", title: "ゲート攻略関与", get: (s) => s.gateInvolvement },
    {
      label: "無力化",
      title: "無力化時刻",
      get: (s) => (s.disabledAtSec === null ? "—" : formatClock(s.disabledAtSec)),
    },
  ];
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="text-xs text-slate-400">
          <tr>
            <th className="py-1 pr-2">#</th>
            <th className="py-1 pr-2">選手</th>
            <th className="py-1 pr-2">役割</th>
            {cols.map((c) => (
              <th key={c.label} className="py-1 pr-2 text-right" title={c.title}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {stats.map((s) => (
            <tr key={s.key} className={cx("border-t border-slate-800", s.disabledAtSec !== null && "text-slate-400")}>
              <td className="py-1 pr-2 font-mono">{s.number}</td>
              <td className="py-1 pr-2 whitespace-nowrap">{s.name}</td>
              <td className="py-1 pr-2 whitespace-nowrap text-xs">{ROLE_LABELS[s.role].name}</td>
              {cols.map((c) => (
                <td key={c.label} className="py-1 pr-2 text-right font-mono tabular-nums">
                  {c.get(s)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function LimbTable({ stats }: { stats: readonly AthleteMatchStats[] }) {
  return (
    <table className="w-full text-sm">
      <thead className="text-xs text-slate-400">
        <tr>
          <th className="text-left">部位</th>
          <th className="text-right">▲が与えた</th>
          <th className="text-right">■が与えた</th>
        </tr>
      </thead>
      <tbody>
        {LIMBS.map((limb) => (
          <tr key={limb} className="border-t border-slate-800">
            <td className="py-1">{LIMB_LABELS[limb]}</td>
            {TEAM_IDS.map((t) => (
              <td key={t} className="text-right font-mono">
                {stats.filter((s) => s.teamId === t).reduce((acc, s) => acc + s.limbLocks[limb], 0)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ActionFrequency({ stats }: { stats: readonly AthleteMatchStats[] }) {
  const rows = TEAM_IDS.map((t) => {
    const acc: Record<string, number> = {};
    for (const s of stats.filter((x) => x.teamId === t))
      for (const [k, v] of Object.entries(s.actionCounts)) acc[k] = (acc[k] ?? 0) + v;
    return acc;
  });
  const keys = [...new Set(rows.flatMap((r) => Object.keys(r)))].sort(
    (a, b) => (rows[0]![b] ?? 0) + (rows[1]![b] ?? 0) - ((rows[0]![a] ?? 0) + (rows[1]![a] ?? 0)),
  );
  const max = Math.max(1, ...rows.flatMap((r) => Object.values(r)));
  return (
    <ul className="space-y-1 text-xs">
      {keys.map((k) => (
        <li key={k} className="grid grid-cols-[6rem_1fr] items-center gap-2">
          <span className="text-slate-300">{ACTION_LABELS[k as ActionKind] ?? k}</span>
          <span className="space-y-0.5">
            {rows.map((r, i) => (
              <span key={i} className="flex items-center gap-1">
                <span
                  className={cx("h-2 rounded", i === 0 ? "bg-sky-500" : "bg-orange-400")}
                  style={{ width: `${((r[k] ?? 0) / max) * 100}%` }}
                />
                <span className="font-mono text-slate-400">{r[k] ?? 0}</span>
              </span>
            ))}
          </span>
        </li>
      ))}
    </ul>
  );
}

function DecisionLog({ result, nameOf }: { result: Loaded["result"]; nameOf: (k: string | null) => string }) {
  const [who, setWho] = useState<string>(result.athleteStats[0]?.key ?? "");
  if (!result.decisions) return <Empty>この試合はAIの判断ログを保存していません（リプレイ保存時のみ）。</Empty>;
  const list = result.decisions.filter((d) => d.athleteId === who);
  return (
    <Card title="AIの選択理由">
      <Select
        label="選手"
        value={who}
        onChange={setWho}
        options={result.athleteStats.map((s) => ({ value: s.key, label: nameOf(s.key) }))}
        className="mb-3 max-w-xs"
      />
      {list.length === 0 ? (
        <Empty>記録された判断はありません。</Empty>
      ) : (
        <ul className="max-h-[480px] space-y-1 overflow-auto text-sm">
          {list.map((d, i) => (
            <li key={i} className="rounded bg-slate-800/60 p-2">
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="font-mono text-slate-500">{formatClock(d.tick / RULES.tickRate)}</span>
                <Badge color="sky">{ACTION_LABELS[d.action as ActionKind] ?? d.action}</Badge>
                {d.target && !d.target.startsWith("node:") && (
                  <span className="text-slate-300">→ {nameOf(d.target)}</span>
                )}
              </div>
              {d.reasons.length > 0 && <p className="mt-1 text-xs text-slate-300">{d.reasons.join(" / ")}</p>}
              {d.top.length > 0 && (
                <p className="mt-0.5 text-[11px] text-slate-500">
                  候補：
                  {d.top
                    .map((t) => `${ACTION_LABELS[t.action as ActionKind] ?? t.action} ${t.score.toFixed(2)}`)
                    .join("・")}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
