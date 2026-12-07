import { useCallback, useEffect, useState } from "react";
import { reportError, toast } from "../../app/toast";
import {
  Badge,
  Button,
  Card,
  cx,
  Empty,
  LinkButton,
  Modal,
  PageHeader,
  ProgressBar,
  Spinner,
  StatRow,
} from "../../components/ui";
import { CAREER_EVENTS } from "../../data/careerEvents";
import { CAREER_NPCS, careerNpc } from "../../data/careerNpcs";
import { getMap } from "../../data/maps";
import { SKILLS } from "../../data/skills";
import { EXP_LABELS, EXP_TYPES } from "../../domain/athlete/skills";
import { overallRating, STAT_KEYS, STAT_LABELS, statTotal } from "../../domain/athlete/stats";
import { APTITUDE_LABELS, ROLE_LABELS } from "../../domain/athlete/types";
import { applyCareerCommand, graduationRank, toRegisteredAthlete } from "../../domain/career/career";
import { isMatchTurn, MATCH_TURNS, monthOfTurn, turnLabel, yearOfTurn } from "../../domain/career/calendar";
import { buildCareerMatch } from "../../domain/career/careerMatch";
import { choiceAvailable } from "../../domain/career/events";
import { canBuySkill, hasAffordablePurchase, STAT_EXP_TYPE, statCost } from "../../domain/career/growth";
import { ACTIONS, repetitionMult } from "../../domain/career/training";
import {
  type ActionId,
  CAREER_TURNS,
  type CareerCommand,
  type CareerState,
  CONDITION_LABELS,
} from "../../domain/career/types";
import { SIM_VERSION } from "../../simulation/engine/match";
import { repository } from "../../storage/repository";
import { startMatch } from "../match/matchFlow";
import { AthletePortrait } from "../roster/AthletePortrait";

const CONDITION_COLORS = ["text-violet-300", "text-sky-300", "text-slate-200", "text-orange-300", "text-rose-300"];

export function CareerPage({ careerId }: { careerId: string }) {
  const [state, setState] = useState<CareerState | null | "missing">(null);
  const [messages, setMessages] = useState<readonly string[]>([]);
  const [tab, setTab] = useState<"action" | "growth" | "record">("action");
  const [socialOpen, setSocialOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  /** 確定したコマンド数（E2E・支援技術向けの状態変化の目印） */
  const [rev, setRev] = useState(0);

  useEffect(() => {
    repository
      .getCareer(careerId)
      .then((c) => setState(c ?? "missing"))
      .catch((e: unknown) => {
        reportError(e);
        setState("missing");
      });
  }, [careerId]);

  const run = useCallback(
    async (cmd: CareerCommand) => {
      if (!state || state === "missing" || busy) return;
      const r = applyCareerCommand(state, cmd, { now: new Date().toISOString() });
      if (!r.ok) {
        toast(r.error, "error");
        return;
      }
      setBusy(true);
      try {
        await repository.saveCareer(r.state); // 自動保存
        setState(r.state);
        setRev((v) => v + 1);
        if (cmd.type === "act" || cmd.type === "chooseEvent" || r.messages.length > 0) setMessages(r.messages);
      } catch (e) {
        reportError(e, "自動保存に失敗しました");
      } finally {
        setBusy(false);
      }
    },
    [state, busy],
  );

  if (state === null) return <Spinner />;
  if (state === "missing")
    return (
      <div>
        <PageHeader title="育成" back="#/career" />
        <Empty>育成データが見つかりません。</Empty>
      </div>
    );

  const s = state;
  const event = s.phase === "event" ? CAREER_EVENTS.find((e) => e.id === s.pendingEvents[0]?.eventId) : undefined;

  const playMatch = (mode: "watch" | "result") => {
    if (!s.pendingMatch) return;
    try {
      const setup = buildCareerMatch(s, s.pendingMatch, SIM_VERSION);
      startMatch({
        config: setup.config,
        context: { kind: "career", careerId: s.id, playerKey: setup.playerKey },
        title: s.pendingMatch.label,
        returnTo: `#/career/${encodeURIComponent(s.id)}`,
        mode,
      });
    } catch (e) {
      reportError(e, "試合を開始できません");
    }
  };

  const register = async () => {
    const r = applyCareerCommand(s, { type: "graduate" }, { now: new Date().toISOString() });
    if (!r.ok) {
      toast(r.error, "error");
      return;
    }
    try {
      const athlete = toRegisteredAthlete(r.state, new Date().toISOString());
      await repository.graduate(r.state, athlete);
      setState(r.state);
      toast(`${athlete.name}を選手名簿に登録しました`, "success");
    } catch (e) {
      reportError(e, "選手登録に失敗しました");
    }
  };

  const nextMatchTurn = MATCH_TURNS.find((t) => t >= s.turn && !s.matches.some((m) => m.turn === t));

  return (
    <div
      className="space-y-4"
      data-testid="career-page"
      data-phase={s.phase}
      data-turn={s.turn}
      data-rev={rev}
      aria-busy={busy}
    >
      <PageHeader
        title={`${s.athlete.name} の育成`}
        subtitle={`${APTITUDE_LABELS[s.athlete.aptitude]}・役割 ${ROLE_LABELS[s.athlete.preferredRole].name}・利き腕 ${s.athlete.dominantHand === "right" ? "右" : "左"}`}
        back="#/career"
      />
      <div className="grid gap-4 lg:grid-cols-[19rem_1fr]">
        {/* 状態 */}
        <div className="max-lg:contents lg:space-y-4">
          <Card className="max-lg:order-1">
            <div className="flex items-center gap-3">
              <AthletePortrait appearance={s.athlete.appearance} size={64} />
              <div>
                <p className="text-2xl font-black" data-testid="career-date">
                  {turnLabel(s.turn)}
                </p>
                <p className="text-sm text-slate-400">
                  ターン {Math.min(s.turn + 1, CAREER_TURNS)}/{CAREER_TURNS}
                  {nextMatchTurn !== undefined && s.turn < CAREER_TURNS && (
                    <span className="ml-2">
                      次の試合：{monthOfTurn(nextMatchTurn)}月{nextMatchTurn === s.turn ? "（今月）" : ""}
                    </span>
                  )}
                </p>
              </div>
            </div>
            <div className="mt-3 space-y-2 text-sm">
              <div>
                <div className="flex justify-between">
                  <span className="text-slate-300">体力</span>
                  <span className="font-mono" data-testid="career-energy">
                    {s.energy}/100
                  </span>
                </div>
                <ProgressBar
                  value={s.energy}
                  color={s.energy < 30 ? "bg-rose-500" : s.energy < 60 ? "bg-amber-400" : "bg-emerald-400"}
                  label="体力"
                />
              </div>
              <div className="flex justify-between">
                <span className="text-slate-300">調子</span>
                <span className={cx("font-bold", CONDITION_COLORS[s.condition])}>{CONDITION_LABELS[s.condition]}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-300">評価</span>
                <span className="font-mono">{s.evaluation}</span>
              </div>
              {s.injuryTurns > 0 && <Badge color="rose">負傷中（残り{s.injuryTurns}ターン・練習効率低下）</Badge>}
            </div>
          </Card>
          <Card title="経験点" className="max-lg:order-3">
            <div className="grid grid-cols-2 gap-2 text-sm" data-testid="career-exp">
              {EXP_TYPES.map((t) => (
                <div key={t} className="flex justify-between rounded bg-slate-800/70 px-2 py-1">
                  <span className="text-slate-300">{EXP_LABELS[t]}</span>
                  <span className="font-mono font-bold">{s.exp[t]}</span>
                </div>
              ))}
            </div>
          </Card>
          <Card title="仲間・教官" className="max-lg:order-3">
            <ul className="space-y-2 text-sm">
              {CAREER_NPCS.map((n) => (
                <li key={n.id}>
                  <div className="flex justify-between">
                    <span>
                      {n.name} <span className="text-xs text-slate-500">{n.title}</span>
                    </span>
                    <span className="font-mono">{s.friendship[n.id] ?? 0}</span>
                  </div>
                  <ProgressBar value={s.friendship[n.id] ?? 0} color="bg-pink-400" label={`${n.name}との友情`} />
                </li>
              ))}
            </ul>
          </Card>
        </div>

        <div className="space-y-4 max-lg:order-2">
          {messages.length > 0 && (
            <Card className="border-sky-700/60" title="出来事">
              <ul className="space-y-0.5 text-sm text-sky-100" data-testid="career-messages">
                {messages.map((m, i) => (
                  <li key={i}>・{m}</li>
                ))}
              </ul>
            </Card>
          )}

          {s.phase === "match" && s.pendingMatch && (
            <Card className="border-amber-600/70" title={`定期試合：${s.pendingMatch.label}`}>
              <p className="text-sm text-slate-300">
                対戦相手：<span className="font-bold">{s.pendingMatch.opponentName}</span>（推定レベル{" "}
                {s.pendingMatch.opponentLevel}）・マップ：
                {getMap(s.pendingMatch.mapId).name}
              </p>
              <p className="mt-1 text-xs text-slate-400">
                あなたは
                ▲ゼロG・アカデミーの一員として出場します。試合の結果に応じて経験点と評価を得ます（敗北しても育成は続きます）。
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button variant="primary" onClick={() => playMatch("watch")} data-testid="career-match-watch">
                  試合を観戦する
                </Button>
                <Button onClick={() => playMatch("result")} data-testid="career-match-result">
                  結果のみ
                </Button>
              </div>
            </Card>
          )}

          {(s.phase === "graduation" || s.phase === "registered") && (
            <Card className="border-emerald-600/70" title="卒業">
              <p className="text-sm text-slate-300">
                総合 {overallRating(s.athlete.stats)}（入学時 {Math.round(statTotal(s.initialStats) / 8)}）・評価{" "}
                {s.evaluation}・特殊能力 {s.athlete.skillIds.length}個・卒業ランク{" "}
                <span className="text-xl font-black text-amber-300">{graduationRank(s)}</span>
              </p>
              <p className="mt-1 text-xs text-slate-400">
                登録した選手の能力は固定され、卒業後の試合で上がることはありません。チーム編成・リーグで使用できます。
              </p>
              {s.phase === "graduation" && hasAffordablePurchase(s) && (
                <div
                  className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-amber-600/60 bg-amber-950/30 p-2 text-sm text-amber-200"
                  data-testid="career-leftover-exp"
                >
                  <span>
                    まだ使える経験点があります。登録前なら能力・特殊能力の取得に使えます（卒業ランクにも反映）。
                  </span>
                  <Button size="sm" onClick={() => setTab("growth")} data-testid="career-goto-growth">
                    能力取得へ
                  </Button>
                </div>
              )}
              <div className="mt-3 flex gap-2">
                {s.phase === "graduation" ? (
                  <Button variant="primary" onClick={() => void register()} data-testid="career-register">
                    選手名簿に登録する
                  </Button>
                ) : (
                  <>
                    <LinkButton href={`#/roster/${encodeURIComponent(s.registeredAthleteId ?? "")}`} variant="primary">
                      選手図鑑で見る
                    </LinkButton>
                    <LinkButton href="#/teams/new">チームを編成する</LinkButton>
                  </>
                )}
              </div>
            </Card>
          )}

          <div className="flex gap-2" role="tablist">
            {(
              [
                ["action", "行動"],
                ["growth", "能力取得"],
                ["record", "記録"],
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

          {tab === "action" && (
            <Card title={s.phase === "action" ? "今月の行動" : "行動"}>
              {s.phase !== "action" && (
                <p className="mb-2 text-sm text-slate-400">イベント・試合を処理すると次の行動を選べます。</p>
              )}
              <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {ACTIONS.map((a) => {
                  const rep = repetitionMult(s.recentActions, a.id);
                  return (
                    <button
                      key={a.id}
                      type="button"
                      disabled={s.phase !== "action" || busy}
                      onClick={() =>
                        a.id === "socialize" ? setSocialOpen(true) : void run({ type: "act", action: a.id })
                      }
                      className="rounded-lg border border-slate-700 bg-slate-800/70 p-3 text-left transition-colors hover:border-sky-500 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
                      data-testid={`action-${a.id}`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold">{a.name}</span>
                        <span className={cx("font-mono text-sm", a.energy > 0 ? "text-emerald-300" : "text-rose-300")}>
                          体力{a.energy > 0 ? "+" : ""}
                          {a.energy}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-400">{a.description}</p>
                      <p className="mt-1 text-xs text-slate-300">
                        {a.primary.length > 0 && `主：${a.primary.map((t) => EXP_LABELS[t]).join("・")}`}
                        {a.secondary.length > 0 && ` 副：${a.secondary.map((t) => EXP_LABELS[t]).join("・")}`}
                        {a.id === "rest" && "調子が上がりやすい"}
                        {a.id === "socialize" && "友情・イベント"}
                      </p>
                      {rep < 1 && (
                        <p className="mt-0.5 text-[11px] text-amber-300">連続選択で効率 {Math.round(rep * 100)}%</p>
                      )}
                      {a.heavy && s.energy < 30 && (
                        <p className="mt-0.5 text-[11px] text-rose-300">低体力：負傷の危険</p>
                      )}
                    </button>
                  );
                })}
              </div>
              {isMatchTurn(s.turn) && s.phase === "action" && (
                <p className="mt-2 text-xs text-amber-200">今月は行動の後に定期試合があります。</p>
              )}
            </Card>
          )}

          {tab === "growth" && <GrowthPanel state={s} busy={busy} onCommand={(c) => void run(c)} />}

          {tab === "record" && (
            <div className="space-y-4">
              <Card title="試合成績">
                {s.matches.length === 0 ? (
                  <Empty>まだ試合に出場していません。</Empty>
                ) : (
                  <ul className="divide-y divide-slate-800 text-sm">
                    {s.matches.map((m) => (
                      <li key={m.matchId} className="flex flex-wrap justify-between gap-2 py-1.5">
                        <span>
                          {m.label} vs {m.opponentName}
                        </span>
                        <span>
                          <Badge color={m.outcome === "win" ? "emerald" : m.outcome === "draw" ? "slate" : "rose"}>
                            {m.outcome === "win" ? "勝" : m.outcome === "draw" ? "分" : "負"}
                          </Badge>
                          <span className="ml-2 text-xs text-slate-400">
                            命中{m.hits}・ロック{m.firstLocks}・ゲート関与{m.gateInvolvement}・評価+{m.evaluationGained}
                          </span>
                          <a
                            className="ml-2 text-xs text-sky-300 hover:underline"
                            href={`#/match/result/${encodeURIComponent(m.matchId)}`}
                          >
                            詳細
                          </a>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
              <Card title="育成ログ">
                <ul className="max-h-96 space-y-0.5 overflow-auto text-sm text-slate-300">
                  {s.log
                    .slice()
                    .reverse()
                    .map((l, i) => (
                      <li key={i}>
                        <span className="mr-2 text-xs text-slate-500">
                          {yearOfTurn(Math.min(l.turn, CAREER_TURNS - 1))}年
                          {monthOfTurn(Math.min(l.turn, CAREER_TURNS - 1))}月
                        </span>
                        {l.text}
                      </li>
                    ))}
                </ul>
              </Card>
            </div>
          )}
        </div>
      </div>

      <Modal open={socialOpen} title="誰と過ごす？" onClose={() => setSocialOpen(false)}>
        <div className="space-y-2">
          {CAREER_NPCS.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => {
                setSocialOpen(false);
                void run({ type: "act", action: "socialize" as ActionId, npcId: n.id });
              }}
              className="w-full rounded-lg border border-slate-700 bg-slate-800 p-3 text-left hover:border-sky-500"
            >
              <div className="flex justify-between">
                <span className="font-bold">{n.name}</span>
                <span className="text-sm text-slate-400">友情 {s.friendship[n.id] ?? 0}</span>
              </div>
              <p className="text-xs text-slate-400">{n.description}</p>
            </button>
          ))}
          <Button variant="ghost" onClick={() => setSocialOpen(false)}>
            やめる
          </Button>
        </div>
      </Modal>

      <Modal open={!!event} title={event ? `イベント：${event.title}` : ""}>
        {event && (
          <div data-testid="career-event">
            {event.speaker && <p className="mb-1 text-sm font-bold text-sky-300">{careerNpc(event.speaker)?.name}</p>}
            <p className="mb-4 text-slate-200">{event.text}</p>
            <div className="space-y-2">
              {event.choices.map((c) => {
                const ok = choiceAvailable(s, c);
                return (
                  <button
                    key={c.id}
                    type="button"
                    disabled={!ok || busy}
                    onClick={() => void run({ type: "chooseEvent", eventId: event.id, choiceId: c.id })}
                    className="w-full rounded-lg border border-slate-600 bg-slate-800 p-3 text-left hover:border-amber-400 disabled:opacity-40"
                    data-testid={`event-choice-${c.id}`}
                  >
                    <p className="font-bold">{c.label}</p>
                    <p className="text-xs text-amber-200">{c.hint}</p>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

function GrowthPanel({
  state: s,
  busy,
  onCommand,
}: {
  state: CareerState;
  busy: boolean;
  onCommand: (c: CareerCommand) => void;
}) {
  // 36ターン終了後（卒業フェーズ）も、選手名簿に登録するまでは購入できる
  const closed = s.phase === "registered";
  return (
    <div className="space-y-4">
      <Card title="能力（1ポイントの必要経験点 = 3 + 現在値÷15、60以上は +（現在値−60）÷5）">
        <div className="space-y-2">
          {STAT_KEYS.map((k) => {
            const type = STAT_EXP_TYPE[k];
            const cost = statCost(s.athlete.stats[k]);
            const can = !closed && s.exp[type] >= cost && s.athlete.stats[k] < 100;
            return (
              <div key={k} className="grid grid-cols-[1fr_auto] items-center gap-2">
                <div title={STAT_LABELS[k].effect}>
                  <StatRow
                    label={STAT_LABELS[k].name}
                    short={STAT_LABELS[k].short}
                    value={s.athlete.stats[k]}
                    delta={s.purchases[k]}
                  />
                  <p className="pl-1 text-[11px] text-slate-500">{STAT_LABELS[k].effect}</p>
                </div>
                <Button
                  size="sm"
                  disabled={!can || busy}
                  onClick={() => onCommand({ type: "buyStat", stat: k })}
                  data-testid={`buy-${k}`}
                >
                  +1（{EXP_LABELS[type]}
                  {cost}）
                </Button>
              </div>
            );
          })}
        </div>
      </Card>
      <Card title="特殊能力">
        <div className="grid gap-2 md:grid-cols-2">
          {SKILLS.filter((sk) => !sk.negative || s.athlete.skillIds.includes(sk.id)).map((sk) => {
            const owned = s.athlete.skillIds.includes(sk.id);
            const check = canBuySkill(s, sk.id);
            const cost = EXP_TYPES.filter((t) => (sk.cost[t] ?? 0) > 0)
              .map((t) => `${EXP_LABELS[t]}${sk.cost[t]}`)
              .join("・");
            const req = [
              ...Object.entries(sk.requirements.stats ?? {}).map(
                ([k, v]) => `${STAT_LABELS[k as keyof typeof STAT_LABELS].name}${v}以上`,
              ),
              ...(sk.requirements.flags ?? []).map(() => "イベントで解放"),
            ];
            return (
              <div
                key={sk.id}
                className={cx(
                  "rounded-lg border p-3",
                  owned
                    ? "border-emerald-600 bg-emerald-950/30"
                    : sk.negative
                      ? "border-rose-700"
                      : "border-slate-700 bg-slate-800/50",
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold">
                    {sk.name}
                    {sk.negative && <Badge color="rose">負特性</Badge>}
                  </span>
                  {owned ? (
                    <Badge color="emerald">習得済み</Badge>
                  ) : (
                    <Button
                      size="sm"
                      disabled={closed || !check.ok || busy}
                      onClick={() => onCommand({ type: "buySkill", skillId: sk.id })}
                      title={check.ok ? undefined : check.reason}
                    >
                      習得
                    </Button>
                  )}
                </div>
                <p className="mt-1 text-xs text-slate-300">{sk.description}</p>
                {!owned && (
                  <p className="mt-1 text-[11px] text-slate-500">
                    費用：{cost || "—"}
                    {req.length > 0 && `／条件：${req.join("・")}`}
                    {!check.ok && <span className="ml-1 text-amber-300">（{check.reason}）</span>}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}
