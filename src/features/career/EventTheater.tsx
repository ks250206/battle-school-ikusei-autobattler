import { useEffect, useMemo, useRef, useState } from "react";
import { NpcPortrait, type NpcExpression } from "../../components/NpcPortrait";
import { LOCATION_LABELS, SceneBackdrop, type SceneLocation, type SceneTime } from "../../components/SceneBackdrop";
import { Badge, cx } from "../../components/ui";
import { careerNpc } from "../../data/careerNpcs";
import {
  type CareerEventDef,
  choiceAvailable,
  type DialogueBeat,
  resolveEventLocation,
} from "../../domain/career/events";
import type { CareerActionFeedback, CareerState } from "../../domain/career/types";
import { AthletePortrait } from "../roster/AthletePortrait";

const CATEGORY_META: Readonly<
  Record<
    NonNullable<CareerEventDef["category"]>,
    { label: string; color: "sky" | "amber" | "emerald" | "violet" | "rose" }
  >
> = {
  story: { label: "メインストーリー", color: "amber" },
  character: { label: "キャラクター交流", color: "sky" },
  match: { label: "試合エピソード", color: "emerald" },
  training: { label: "特訓・成長", color: "violet" },
  campus: { label: "軌道学園生活", color: "sky" },
};

const TIME_LABELS: Readonly<Record<SceneTime, string>> = {
  morning: "朝",
  afternoon: "昼",
  evening: "放課後",
  night: "夜",
};

/**
 * ADV風のイベント演出モーダル。
 * 注意: E2E互換のため、`[data-testid="career-event"]` 内の `<button>` は選択肢ボタンのみとする。
 * コマ送り・文字送りスキップは会話エリアのクリックで行う。
 */
export function EventTheaterModal({
  event,
  state,
  busy,
  reduceMotion,
  previousOutcome,
  onChoose,
}: {
  event: CareerEventDef | undefined;
  state: CareerState;
  busy: boolean;
  reduceMotion: boolean;
  previousOutcome?: CareerActionFeedback["eventOutcome"];
  onChoose: (choiceId: string) => void;
}) {
  if (!event) return null;
  return (
    <EventTheaterContent
      key={event.id}
      event={event}
      state={state}
      busy={busy}
      reduceMotion={reduceMotion}
      previousOutcome={previousOutcome}
      onChoose={onChoose}
    />
  );
}

function EventTheaterContent({
  event,
  state,
  busy,
  reduceMotion,
  previousOutcome,
  onChoose,
}: {
  event: CareerEventDef;
  state: CareerState;
  busy: boolean;
  reduceMotion: boolean;
  previousOutcome?: CareerActionFeedback["eventOutcome"];
  onChoose: (choiceId: string) => void;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const beats: readonly DialogueBeat[] = useMemo(() => {
    if (event.beats && event.beats.length > 0) return event.beats;
    return [{ speaker: event.speaker, expression: "neutral", text: event.text }];
  }, [event]);

  const [beatIndex, setBeatIndex] = useState(0);
  const [charCount, setCharCount] = useState(() => (reduceMotion ? 10_000 : 0));

  useEffect(() => {
    dialogRef.current?.focus();
  }, []);

  const activeBeat = beats[Math.min(beatIndex, Math.max(0, beats.length - 1))];
  const fullText = activeBeat?.text ?? "";
  const isTyping = !reduceMotion && charCount < fullText.length;

  // タイプライター進行
  useEffect(() => {
    if (reduceMotion || !activeBeat || charCount >= fullText.length) return;
    const id = window.setTimeout(() => {
      setCharCount((c) => Math.min(fullText.length, c + 2));
    }, 18);
    return () => window.clearTimeout(id);
  }, [activeBeat, charCount, fullText.length, reduceMotion]);

  // 複数コマがある場合は読み終わってから自動で次コマへ穏やかに進行
  useEffect(() => {
    if (reduceMotion || isTyping || beatIndex >= beats.length - 1) return;
    const id = window.setTimeout(() => {
      setBeatIndex((i) => Math.min(beats.length - 1, i + 1));
      setCharCount(0);
    }, 2200);
    return () => window.clearTimeout(id);
  }, [isTyping, beatIndex, beats.length, reduceMotion]);

  if (!activeBeat) return null;

  const location = resolveEventLocation(event) as SceneLocation;
  const time = (event.time ?? "afternoon") as SceneTime;
  const cat = event.category ? CATEGORY_META[event.category] : undefined;
  const speakerId = activeBeat.speaker;
  const npc = speakerId && speakerId !== "player" ? careerNpc(speakerId) : undefined;
  const speakerName = speakerId === "player" ? state.athlete.name : npc?.name;
  const speakerRole = speakerId === "player" ? "育成選手" : npc?.title;
  const shownText = reduceMotion ? fullText : fullText.slice(0, charCount);
  const hasMoreBeats = beatIndex < beats.length - 1;
  const prevBeats = beats.slice(0, beatIndex);

  const advanceDialogue = () => {
    if (isTyping) {
      setCharCount(fullText.length);
    } else if (hasMoreBeats) {
      setBeatIndex((i) => i + 1);
      setCharCount(reduceMotion ? 10_000 : 0);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-sm md:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`イベント：${event.title}`}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="anim-fade-up max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-sky-700/60 bg-slate-900 shadow-2xl shadow-sky-950/60 outline-none"
        data-testid="career-event"
      >
        {/* 連続イベント時に直前イベントの結末を読み落とさないよう表示 */}
        {previousOutcome && (
          <div className="border-b border-emerald-700/50 bg-emerald-950/50 px-4 py-2 text-xs text-emerald-100">
            <span className="font-bold text-emerald-300">直前の結末【{previousOutcome.title}】</span>{" "}
            <span>{previousOutcome.text}</span>
            {previousOutcome.effects.length > 0 && (
              <span className="ml-2 text-amber-200">（{previousOutcome.effects.join("・")}）</span>
            )}
          </div>
        )}
        {/* シーン背景ヘッダー */}
        <div className="relative h-40 w-full overflow-hidden border-b border-slate-700/80 sm:h-44">
          <SceneBackdrop location={location} time={time} className="h-full w-full" />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/35 to-transparent" />
          <div className="absolute left-3 top-3 flex flex-wrap items-center gap-1.5">
            {cat && <Badge color={cat.color}>{cat.label}</Badge>}
            <span className="rounded-full border border-slate-600/80 bg-slate-950/75 px-2.5 py-0.5 text-[11px] font-medium text-slate-200 backdrop-blur-xs">
              {LOCATION_LABELS[location]} ・ {TIME_LABELS[time]}
            </span>
          </div>
          {beats.length > 1 && (
            <div className="absolute right-3 top-3 flex items-center gap-1 rounded-full bg-slate-950/70 px-2.5 py-1">
              {beats.map((_, idx) => (
                <span
                  key={idx}
                  className={cx(
                    "h-1.5 rounded-full transition-all",
                    idx === beatIndex ? "w-4 bg-sky-400" : idx < beatIndex ? "w-1.5 bg-sky-600" : "w-1.5 bg-slate-600",
                  )}
                />
              ))}
            </div>
          )}
          <div className="absolute inset-x-4 bottom-3">
            <h2 className="text-xl font-black tracking-tight text-white drop-shadow sm:text-2xl">{event.title}</h2>
          </div>
        </div>

        {/* 会話エリア */}
        <div className="space-y-3 p-4 sm:p-5">
          {prevBeats.length > 0 && (
            <div className="max-h-24 space-y-1 overflow-y-auto rounded-lg border border-slate-800 bg-slate-950/50 px-3 py-2 text-xs text-slate-400">
              {prevBeats.map((b, i) => {
                const who = b.speaker === "player" ? state.athlete.name : b.speaker ? careerNpc(b.speaker)?.name : null;
                return (
                  <p key={i} className="leading-relaxed">
                    {who && <span className="mr-1.5 font-bold text-slate-300">{who}</span>}
                    {b.text}
                  </p>
                );
              })}
            </div>
          )}

          <div
            role={isTyping || hasMoreBeats ? "button" : undefined}
            tabIndex={isTyping || hasMoreBeats ? 0 : undefined}
            aria-label={isTyping ? "全文を表示" : hasMoreBeats ? "次の台詞へ進む" : undefined}
            onClick={advanceDialogue}
            onKeyDown={(e) => {
              if ((isTyping || hasMoreBeats) && (e.key === "Enter" || e.key === " ")) {
                e.preventDefault();
                advanceDialogue();
              }
            }}
            className={cx(
              "group relative flex items-start gap-3.5 rounded-xl border border-slate-700/80 bg-slate-950/80 p-3.5 transition-colors",
              (isTyping || hasMoreBeats) && "cursor-pointer hover:border-sky-500/70",
            )}
          >
            {speakerId === "player" ? (
              <AthletePortrait appearance={state.athlete.appearance} size={76} className="ring-1 ring-sky-400/50" />
            ) : speakerId ? (
              <NpcPortrait
                npcId={speakerId}
                expression={(activeBeat.expression ?? "neutral") as NpcExpression}
                size={76}
                className="ring-1 ring-sky-400/40"
              />
            ) : null}
            <div className="min-w-0 flex-1">
              {speakerName && (
                <div className="mb-1 flex flex-wrap items-baseline gap-2">
                  <span className="text-sm font-black text-sky-300">{speakerName}</span>
                  {speakerRole && <span className="text-[11px] text-slate-400">{speakerRole}</span>}
                </div>
              )}
              <p className="min-h-[3.2rem] text-sm leading-relaxed text-slate-100 sm:text-[15px]">
                {shownText}
                {isTyping && <span className="ml-0.5 inline-block h-4 w-1.5 animate-pulse bg-sky-400 align-middle" />}
              </p>
              {(isTyping || hasMoreBeats) && (
                <p className="mt-1 text-right text-[11px] font-medium text-sky-300/80 group-hover:text-sky-200">
                  {isTyping ? "クリックで全文表示 ▸" : `クリックで次の台詞へ (${beatIndex + 1}/${beats.length}) ▸`}
                </p>
              )}
            </div>
          </div>

          {/* 選択肢 */}
          <div className="space-y-2 pt-1">
            <p className="text-xs font-bold tracking-wider text-slate-400">選択</p>
            {event.choices.map((c) => {
              const ok = choiceAvailable(state, c);
              return (
                <button
                  key={c.id}
                  type="button"
                  disabled={!ok || busy}
                  onClick={() => onChoose(c.id)}
                  className="w-full rounded-xl border border-slate-600/90 bg-slate-800/85 px-4 py-3 text-left transition-all hover:border-amber-400 hover:bg-slate-800 hover:shadow-lg hover:shadow-amber-500/10 disabled:cursor-not-allowed disabled:opacity-40"
                  data-testid={`event-choice-${c.id}`}
                >
                  <p className="font-bold text-slate-50">{c.label}</p>
                  <p className="mt-0.5 text-xs text-amber-200/95">{c.hint}</p>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

/** 選択後の結末掛け合い＆効果を表示するインライン・エピローグカード。 */
export function EventOutcomeCard({
  outcome,
  athleteName,
  onDismiss,
}: {
  outcome: NonNullable<CareerActionFeedback["eventOutcome"]>;
  athleteName: string;
  onDismiss?: () => void;
}) {
  const loc = (outcome.location ?? "observationDeck") as SceneLocation;
  const time = (outcome.time ?? "afternoon") as SceneTime;
  const beats =
    outcome.beats && outcome.beats.length > 0 ? outcome.beats : [{ speaker: outcome.speaker, text: outcome.text }];
  const leadSpeaker = beats.find((b) => b.speaker && b.speaker !== "player")?.speaker ?? outcome.speaker;
  const leadExpr = (beats.find((b) => b.speaker === leadSpeaker)?.expression ?? "smile") as NpcExpression;

  return (
    <div className="anim-fade-up overflow-hidden rounded-xl border border-sky-600/60 bg-slate-900/90 shadow-lg">
      <div className="relative h-16 w-full overflow-hidden border-b border-slate-800">
        <SceneBackdrop location={loc} time={time} className="h-full w-full opacity-75" />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-slate-950/90 via-slate-950/55 to-slate-950/85" />
        <div className="absolute inset-0 flex items-center justify-between px-3.5">
          <div>
            <p className="text-[11px] font-bold text-sky-300">イベント結果：{outcome.title}</p>
            <p className="text-xs text-slate-300">選択「{outcome.choiceLabel}」</p>
          </div>
          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              className="rounded-md border border-slate-600/70 bg-slate-900/70 px-2 py-0.5 text-xs text-slate-300 hover:border-slate-400 hover:text-white"
            >
              閉じる
            </button>
          )}
        </div>
      </div>
      <div className="flex items-start gap-3 p-3.5">
        {leadSpeaker && leadSpeaker !== "player" && (
          <NpcPortrait npcId={leadSpeaker} expression={leadExpr} size={60} className="ring-1 ring-sky-500/40" />
        )}
        <div className="min-w-0 flex-1 space-y-1.5">
          {beats.map((b, i) => {
            const who = b.speaker === "player" ? athleteName : b.speaker ? careerNpc(b.speaker)?.name : null;
            return (
              <p key={i} className="text-sm leading-relaxed text-slate-100">
                {who && <span className="mr-1.5 font-bold text-sky-300">{who}</span>}
                {b.text}
              </p>
            );
          })}
          {outcome.effects.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1" data-testid="career-messages">
              {outcome.effects.map((ef, i) => (
                <Badge
                  key={i}
                  color={ef.includes("負傷") || ef.includes("下がった") || ef.includes("-") ? "rose" : "emerald"}
                >
                  {ef}
                </Badge>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
