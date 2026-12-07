import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { settingsStore } from "../../app/settings";
import { useStore } from "../../app/store";
import { reportError, toast } from "../../app/toast";
import { soundEngine } from "../../audio/soundEngine";
import { NpcPortrait, SchoolEmblem, type NpcExpression } from "../../components/NpcPortrait";
import { SceneBackdrop } from "../../components/SceneBackdrop";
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
import { EXP_LABELS, EXP_TYPES, type ExpType } from "../../domain/athlete/skills";
import { overallRating, STAT_KEYS, STAT_LABELS, statTotal } from "../../domain/athlete/stats";
import { APTITUDE_LABELS, ROLE_LABELS } from "../../domain/athlete/types";
import { isMatchTurn, MATCH_TURNS, monthOfTurn, turnLabel, yearOfTurn } from "../../domain/career/calendar";
import {
  applyCareerCommand,
  buildGraduationEpilogue,
  buildPreMatchBriefing,
  graduationRank,
  toRegisteredAthlete,
} from "../../domain/career/career";
import { buildCareerMatch } from "../../domain/career/careerMatch";
import { canBuySkill, hasAffordablePurchase, STAT_EXP_TYPE, statCost } from "../../domain/career/growth";
import { ACTIONS, repetitionMult } from "../../domain/career/training";
import {
  type ActionId,
  CAREER_TURNS,
  type CareerActionFeedback,
  type CareerCommand,
  type CareerState,
  CONDITION_LABELS,
} from "../../domain/career/types";
import { SIM_VERSION } from "../../simulation/engine/match";
import { repository } from "../../storage/repository";
import { startMatch } from "../match/matchFlow";
import { AthletePortrait } from "../roster/AthletePortrait";
import { EventOutcomeCard, EventTheaterModal } from "./EventTheater";

const CONDITION_COLORS = ["text-violet-300", "text-sky-300", "text-slate-200", "text-orange-300", "text-rose-300"];

export function CareerPage({ careerId }: { careerId: string }) {
  const settings = useStore(settingsStore);
  const [state, setState] = useState<CareerState | null | "missing">(null);
  const [messages, setMessages] = useState<readonly string[]>([]);
  const [feedback, setFeedback] = useState<CareerActionFeedback | null>(null);
  const [expPop, setExpPop] = useState<{ key: number; deltas: Partial<Record<ExpType, number>> } | null>(null);
  const [tab, setTab] = useState<"action" | "growth" | "record">("action");
  const [socialOpen, setSocialOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  /** 確定したコマンド数（E2E・支援技術向けの状態変化の目印） */
  const [rev, setRev] = useState(0);
  const prevEventIdRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    repository
      .getCareer(careerId)
      .then((c) => setState(c ?? "missing"))
      .catch((e: unknown) => {
        reportError(e);
        setState("missing");
      });
  }, [careerId]);

  const currentEventId =
    state && state !== "missing" && state.phase === "event" ? state.pendingEvents[0]?.eventId : undefined;

  useEffect(() => {
    if (currentEventId && currentEventId !== prevEventIdRef.current) {
      soundEngine.playSfx("eventAppear");
    }
    prevEventIdRef.current = currentEventId;
  }, [currentEventId]);

  const run = useCallback(
    async (cmd: CareerCommand) => {
      if (!state || state === "missing" || busy) return;
      soundEngine.unlock();
      const r = applyCareerCommand(state, cmd, { now: new Date().toISOString() });
      if (!r.ok) {
        soundEngine.playSfx("uiCancel");
        toast(r.error, "error");
        return;
      }
      setBusy(true);
      try {
        await repository.saveCareer(r.state); // 自動保存
        setState(r.state);
        setRev((v) => v + 1);
        if (cmd.type === "act" || cmd.type === "chooseEvent" || r.messages.length > 0) setMessages(r.messages);
        if (cmd.type === "act" || cmd.type === "chooseEvent") {
          setFeedback(r.feedback ?? null);
          if (r.feedback?.expDelta) {
            setExpPop({ key: Date.now(), deltas: r.feedback.expDelta });
          }
        }
        // SE 再生
        if (cmd.type === "act") {
          if (r.feedback?.injured) soundEngine.playSfx("injury");
          else if (r.feedback?.greatSuccess) soundEngine.playSfx("trainGreat");
          else if (cmd.action === "socialize") soundEngine.playSfx("friendshipUp");
          else soundEngine.playSfx("trainComplete");
        } else if (cmd.type === "chooseEvent") {
          soundEngine.playSfx("choiceSelect");
        } else if (cmd.type === "buyStat") {
          soundEngine.playSfx("statUp");
        } else if (cmd.type === "buySkill") {
          soundEngine.playSfx("skillUnlock");
        }
      } catch (e) {
        reportError(e, "自動保存に失敗しました");
      } finally {
        setBusy(false);
      }
    },
    [state, busy],
  );

  const briefing = useMemo(() => {
    if (!state || state === "missing" || state.phase !== "match" || !state.pendingMatch) return null;
    return buildPreMatchBriefing(state, state.pendingMatch);
  }, [state]);

  const epilogue = useMemo(() => {
    if (!state || state === "missing") return null;
    if (state.phase !== "graduation" && state.phase !== "registered") return null;
    return buildGraduationEpilogue(state);
  }, [state]);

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
    soundEngine.unlock();
    soundEngine.playSfx("matchStart");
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
    soundEngine.unlock();
    const r = applyCareerCommand(s, { type: "graduate" }, { now: new Date().toISOString() });
    if (!r.ok) {
      toast(r.error, "error");
      return;
    }
    try {
      const athlete = toRegisteredAthlete(r.state, new Date().toISOString());
      await repository.graduate(r.state, athlete);
      setState(r.state);
      soundEngine.playSfx("graduationFanfare");
      toast(`${athlete.name}（${athlete.profile.epithet ?? ""}）を選手名簿に登録しました`, "success");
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
      <div className="grid gap-4 lg:grid-cols-[19.5rem_1fr]">
        {/* 左サイドバー：選手状態・経験点・仲間 */}
        <div className="max-lg:contents lg:space-y-4">
          <Card className={cx("max-lg:order-1", isMatchTurn(s.turn) && s.turn < CAREER_TURNS && "border-amber-500/60")}>
            <div className="flex items-center gap-3">
              <AthletePortrait appearance={s.athlete.appearance} size={68} />
              <div>
                <p key={s.turn} className="anim-calendar-tick text-2xl font-black" data-testid="career-date">
                  {turnLabel(s.turn)}
                </p>
                <p className="text-sm text-slate-400">
                  ターン {Math.min(s.turn + 1, CAREER_TURNS)}/{CAREER_TURNS}
                  {nextMatchTurn !== undefined && s.turn < CAREER_TURNS && (
                    <span className={cx("ml-2", nextMatchTurn === s.turn && "font-bold text-amber-300")}>
                      次の試合：{monthOfTurn(nextMatchTurn)}月{nextMatchTurn === s.turn ? "（今月！）" : ""}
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
              {EXP_TYPES.map((t) => {
                const delta = expPop?.deltas[t];
                return (
                  <div key={t} className="relative flex justify-between rounded bg-slate-800/70 px-2 py-1.5">
                    <span className="text-slate-300">{EXP_LABELS[t]}</span>
                    <span className="font-mono font-bold">{s.exp[t]}</span>
                    {delta !== undefined && delta > 0 && (
                      <span
                        key={`${expPop?.key}-${t}`}
                        className="anim-float-exp pointer-events-none absolute -top-3 right-1 rounded bg-amber-400/90 px-1.5 text-[11px] font-black text-slate-950 shadow"
                      >
                        +{delta}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </Card>

          <Card title="仲間・教官" className="max-lg:order-3">
            <ul className="space-y-2.5 text-sm">
              {CAREER_NPCS.map((n) => {
                const val = s.friendship[n.id] ?? 0;
                const expr: NpcExpression = val >= 70 ? "smile" : val >= 40 ? "neutral" : "serious";
                return (
                  <li key={n.id} className="flex items-center gap-2.5">
                    <NpcPortrait npcId={n.id} expression={expr} size={38} className="ring-1 ring-slate-700" />
                    <div className="min-w-0 flex-1">
                      <div className="flex justify-between gap-1">
                        <span className="truncate font-medium">
                          {n.name} <span className="text-[11px] text-slate-500">{n.title.split("・")[0]}</span>
                        </span>
                        <span className="font-mono text-xs text-slate-300">{val}</span>
                      </div>
                      <ProgressBar
                        value={val}
                        color={val >= 70 ? "bg-amber-400" : "bg-pink-400"}
                        label={`${n.name}との友情`}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          </Card>
        </div>

        {/* 右メインエリア */}
        <div className="space-y-4 max-lg:order-2">
          {/* イベント結末エピローグまたは訓練フィードバック */}
          {feedback?.eventOutcome ? (
            <EventOutcomeCard
              outcome={feedback.eventOutcome}
              athleteName={s.athlete.name}
              onDismiss={() => setFeedback(null)}
            />
          ) : messages.length > 0 ? (
            <Card
              className={cx(
                feedback?.greatSuccess
                  ? "anim-great-flash border-amber-400/80 bg-gradient-to-r from-amber-950/50 via-slate-900 to-slate-900"
                  : feedback?.injured
                    ? "border-rose-500/70 bg-rose-950/25"
                    : "border-sky-700/60",
              )}
              title={feedback?.greatSuccess ? "✨ 大成功！" : "出来事"}
            >
              <ul className="space-y-0.5 text-sm text-sky-100" data-testid="career-messages">
                {messages.map((m, i) => (
                  <li key={i} className={cx(feedback?.greatSuccess && i === 0 && "font-bold text-amber-200")}>
                    ・{m}
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}

          {/* 定期試合 ロッカールーム・ブリーフィング */}
          {s.phase === "match" && s.pendingMatch && briefing && (
            <div className="anim-fade-up overflow-hidden rounded-2xl border border-amber-500/70 bg-slate-900/95 shadow-xl shadow-amber-950/30">
              <div className="relative h-36 w-full overflow-hidden border-b border-slate-700/80">
                <SceneBackdrop location={briefing.location} time={briefing.time} className="h-full w-full" />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/50 to-slate-950/30" />
                <div className="absolute inset-0 flex flex-col justify-between p-4">
                  <div className="flex items-center justify-between">
                    <Badge color={s.pendingMatch.final ? "amber" : "sky"}>
                      {s.pendingMatch.final ? "★ 最終大会 頂上決戦" : `定期試合：${s.pendingMatch.label}`}
                    </Badge>
                    <span className="rounded bg-slate-950/70 px-2 py-0.5 text-xs text-slate-300">
                      マップ：{getMap(s.pendingMatch.mapId).name}
                    </span>
                  </div>
                  <div className="flex items-center justify-center gap-4 sm:gap-7">
                    <div className="flex items-center gap-2">
                      <SchoolEmblem short="ZGA" team="blue" size={44} />
                      <div className="text-left">
                        <p className="text-sm font-black text-sky-200">ゼロG・アカデミー</p>
                        <p className="text-[11px] text-slate-400">▲ あなた出場</p>
                      </div>
                    </div>
                    <span className="font-mono text-2xl font-black italic text-amber-300 drop-shadow">VS</span>
                    <div className="flex items-center gap-2">
                      <div className="text-right">
                        <p className="text-sm font-black text-orange-200">{s.pendingMatch.opponentName}</p>
                        <p className="text-[11px] text-slate-400">
                          Lv.{s.pendingMatch.opponentLevel} ・ エース：{briefing.aceName}
                        </p>
                      </div>
                      <SchoolEmblem short={s.pendingMatch.opponentShort} team="red" size={44} />
                    </div>
                  </div>
                </div>
              </div>
              <div className="space-y-3 p-4">
                <p className="text-xs font-medium text-amber-200/90">対戦校の特徴：{briefing.schoolMotto}</p>
                <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                  {briefing.beats.map((b, i) => (
                    <div key={i} className="flex items-start gap-2.5">
                      {b.speaker && (
                        <NpcPortrait
                          npcId={b.speaker}
                          expression={(b.expression ?? "neutral") as NpcExpression}
                          size={44}
                        />
                      )}
                      <div className="min-w-0 flex-1 text-xs leading-relaxed text-slate-200 sm:text-sm">
                        {b.speaker && (
                          <span className="mr-1.5 font-bold text-sky-300">{careerNpc(b.speaker)?.name}</span>
                        )}
                        {b.text}
                      </div>
                    </div>
                  ))}
                </div>
                <p className="text-xs text-slate-400">
                  試合の結果と活躍に応じて経験点と評価を得ます（敗北しても育成は続きます）。
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button variant="primary" onClick={() => playMatch("watch")} data-testid="career-match-watch">
                    ▶ 試合を観戦する（3D中継）
                  </Button>
                  <Button onClick={() => playMatch("result")} data-testid="career-match-result">
                    結果のみ
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* 卒業式・エピローグカード */}
          {(s.phase === "graduation" || s.phase === "registered") && epilogue && (
            <div className="anim-fade-up overflow-hidden rounded-2xl border border-emerald-500/70 bg-slate-900/95 shadow-xl shadow-emerald-950/30">
              <div className="relative h-36 w-full overflow-hidden border-b border-slate-700/80">
                <SceneBackdrop location="auditorium" time="morning" className="h-full w-full" />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/50 to-transparent" />
                <div className="absolute inset-x-4 bottom-3 flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold tracking-[0.2em] text-emerald-300">GRADUATION EPILOGUE</p>
                    <p className="text-2xl font-black text-white">
                      {s.athlete.name}
                      <span className="ml-2 text-base font-bold text-sky-300">「{epilogue.epithet}」</span>
                    </p>
                  </div>
                  <div className="rounded-xl border border-amber-400/70 bg-slate-950/85 px-3.5 py-1.5 text-center">
                    <p className="text-[10px] text-amber-200">卒業ランク</p>
                    <p className="font-mono text-3xl font-black text-amber-300">{graduationRank(s)}</p>
                  </div>
                </div>
              </div>
              <div className="space-y-3 p-4">
                <p className="text-sm text-slate-300">
                  総合 <span className="font-mono font-bold text-white">{overallRating(s.athlete.stats)}</span>（入学時{" "}
                  {Math.round(statTotal(s.initialStats) / 8)}）・評価{" "}
                  <span className="font-mono font-bold text-white">{s.evaluation}</span>・特殊能力{" "}
                  {s.athlete.skillIds.length}個
                </p>

                {/* 最も絆の深いNPCからの送別メッセージ */}
                <div className="flex items-start gap-3 rounded-xl border border-sky-700/50 bg-slate-950/70 p-3">
                  <NpcPortrait npcId={epilogue.closestNpcId} expression="smile" size={64} />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-sky-300">
                      {epilogue.closestNpcName}（{epilogue.closestNpcTitle}・友情 {epilogue.closestFriendship}）より
                    </p>
                    <p className="mt-1 text-sm leading-relaxed text-slate-100">{epilogue.farewellQuote}</p>
                  </div>
                </div>

                {/* 3年間のハイライト */}
                <div className="rounded-lg bg-slate-950/50 p-3">
                  <p className="mb-1 text-xs font-bold text-slate-400">三年間の軌跡</p>
                  <ul className="space-y-0.5 text-xs text-slate-200">
                    {epilogue.highlights.map((h, i) => (
                      <li key={i}>★ {h}</li>
                    ))}
                  </ul>
                </div>

                <p className="text-xs text-slate-400">
                  登録した選手の能力は固定され、卒業後の試合で上がることはありません。チーム編成・リーグで使用できます。
                </p>
                {s.phase === "graduation" && hasAffordablePurchase(s) && (
                  <div
                    className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-600/60 bg-amber-950/30 p-2 text-sm text-amber-200"
                    data-testid="career-leftover-exp"
                  >
                    <span>
                      まだ使える経験点があります。登録前なら能力・特殊能力の取得に使えます（卒業ランク・称号にも反映）。
                    </span>
                    <Button size="sm" onClick={() => setTab("growth")} data-testid="career-goto-growth">
                      能力取得へ
                    </Button>
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  {s.phase === "graduation" ? (
                    <Button variant="primary" onClick={() => void register()} data-testid="career-register">
                      選手名簿に登録する
                    </Button>
                  ) : (
                    <>
                      <LinkButton
                        href={`#/roster/${encodeURIComponent(s.registeredAthleteId ?? "")}`}
                        variant="primary"
                      >
                        選手図鑑で見る
                      </LinkButton>
                      <LinkButton href="#/teams/new">チームを編成する</LinkButton>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* タブ切替 */}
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
                onClick={() => {
                  soundEngine.playSfx("uiClick");
                  setTab(k);
                }}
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
                      className="rounded-xl border border-slate-700 bg-slate-800/70 p-3 text-left transition-all hover:-translate-y-0.5 hover:border-sky-400 hover:bg-slate-800 hover:shadow-md hover:shadow-sky-950/60 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:translate-y-0"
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
                        {a.id === "socialize" && "友情・専用エピソード"}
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

      {/* 交流相手選択モーダル（ポートレート付き） */}
      <Modal open={socialOpen} title="誰と過ごす？" onClose={() => setSocialOpen(false)}>
        <div className="space-y-2">
          {CAREER_NPCS.map((n) => {
            const val = s.friendship[n.id] ?? 0;
            return (
              <button
                key={n.id}
                type="button"
                onClick={() => {
                  setSocialOpen(false);
                  void run({ type: "act", action: "socialize" as ActionId, npcId: n.id });
                }}
                className="flex w-full items-center gap-3 rounded-xl border border-slate-700 bg-slate-800/90 p-2.5 text-left transition-colors hover:border-sky-400 hover:bg-slate-800"
              >
                <NpcPortrait npcId={n.id} expression={val >= 60 ? "smile" : "neutral"} size={52} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-100">
                      {n.name} <span className="text-xs font-normal text-slate-400">{n.title}</span>
                    </span>
                    <span className="font-mono text-xs font-bold text-pink-300">友情 {val}</span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-400">{n.description}</p>
                </div>
              </button>
            );
          })}
          <Button variant="ghost" onClick={() => setSocialOpen(false)}>
            やめる
          </Button>
        </div>
      </Modal>

      {/* ADVイベントシアターモーダル */}
      <EventTheaterModal
        event={event}
        state={s}
        busy={busy}
        reduceMotion={settings.render.reduceMotion}
        previousOutcome={feedback?.eventOutcome}
        onChoose={(choiceId) => {
          if (event) void run({ type: "chooseEvent", eventId: event.id, choiceId });
        }}
      />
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
                  "rounded-lg border p-3 transition-colors",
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
