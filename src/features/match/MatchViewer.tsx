import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { settingsStore, updateSettings } from "../../app/settings";
import { useStore } from "../../app/store";
import { Button, cx, TeamMark, Toggle } from "../../components/ui";
import { RULES } from "../../domain/match/rules";
import { LIMB_BIT, type Limb, type MatchEvent, TEAM_IDS, type TeamId } from "../../domain/match/types";
import { createInterpFrame, sampleFrames } from "../../rendering/interpolate";
import {
  CAMERA_LABELS,
  type CameraMode,
  isWebGLAvailable,
  MatchRenderer,
  type RenderAthleteMeta,
} from "../../rendering/matchRenderer";
import { buildArena } from "../../simulation/physics/arena";
import { SPEED_OPTIONS } from "../../simulation/worker/protocol";
import { describeEvent, eventTone } from "./eventText";
import { athleteMeta, durationTicks, formatClock, type PlaybackSource } from "./playback";

const TASK_NAMES = ["", "パネルA", "パネルB", "通過"];
const LIMB_ORDER: readonly { limb: Limb; short: string }[] = [
  { limb: "leftArm", short: "左腕" },
  { limb: "rightArm", short: "右腕" },
  { limb: "leftLeg", short: "左脚" },
  { limb: "rightLeg", short: "右脚" },
  { limb: "torso", short: "胴" },
];
const CAMERA_ORDER: readonly CameraMode[] = ["orbit", "follow", "gateBlue", "gateRed", "tactical"];

type HudAthlete = { locks: number; loco: number; operating: boolean; task: number };
type Hud = {
  tick: number;
  gates: Record<TeamId, { progress: number; open: number }>;
  athletes: HudAthlete[];
  feed: { tick: number; text: string; tone: string }[];
  latest: number;
  complete: boolean;
};

export type MatchViewerProps = {
  source: PlaybackSource;
  /** 試合終了後に結果画面へ */
  onShowResult?: () => void;
  /** 高速実行に切り替え（ライブのみ） */
  onFastForward?: () => void;
  initialSpeed?: number;
};

/**
 * 観戦ビュー。描画フレームごとに React を再描画せず、HUD は低頻度で更新する。
 * シークは受信済みスナップショット（リプレイ）に対して行い、シミュレーションを巻き戻さない。
 */
export function MatchViewer({ source, onShowResult, onFastForward, initialSpeed = 1 }: MatchViewerProps) {
  const settings = useStore(settingsStore);
  const containerRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<MatchRenderer | null>(null);
  const meta = useMemo(() => athleteMeta(source.config), [source.config]);
  const keyToIdx = useMemo(() => new Map(meta.map((m) => [m.key, m.idx])), [meta]);
  const nameOf = useCallback(
    (key: string | null) => {
      if (!key) return "—";
      const m = meta[keyToIdx.get(key) ?? -1];
      return m ? `${m.team === "blue" ? "▲" : "■"}${m.number} ${m.name}` : key;
    },
    [meta, keyToIdx],
  );
  const total = durationTicks(source.config);
  const play = useRef({ tick: 0, speed: initialSpeed, paused: false, seeking: false });
  const [paused, setPaused] = useState(false);
  const [speed, setSpeedState] = useState(initialSpeed);
  const [camera, setCamera] = useState<CameraMode>("orbit");
  const [selected, setSelected] = useState<number | null>(null);
  const [webgl] = useState(() => isWebGLAvailable());
  const [renderError, setRenderError] = useState<string | null>(null);
  const [hud, setHud] = useState<Hud>(() => ({
    tick: 0,
    gates: { blue: { progress: 0, open: 0 }, red: { progress: 0, open: 0 } },
    athletes: meta.map(() => ({ locks: 0, loco: 0, operating: false, task: 0 })),
    feed: [],
    latest: 0,
    complete: false,
  }));

  // 描画初期化
  useEffect(() => {
    if (!webgl || !containerRef.current) return;
    let renderer: MatchRenderer;
    try {
      renderer = new MatchRenderer(
        containerRef.current,
        buildArena(source.config.mapId),
        meta,
        settingsStore.get().render,
      );
    } catch (e) {
      setRenderError(e instanceof Error ? e.message : "3D表示を初期化できません");
      return;
    }
    rendererRef.current = renderer;
    renderer.onPick((idx) => setSelected(idx));
    return () => {
      renderer.dispose();
      rendererRef.current = null;
    };
  }, [webgl, source, meta]);

  useEffect(() => {
    rendererRef.current?.setOptions(settings.render);
  }, [settings.render]);
  useEffect(() => {
    rendererRef.current?.setCameraMode(camera);
  }, [camera]);
  useEffect(() => {
    rendererRef.current?.select(selected);
  }, [selected]);

  // 再生ループ
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let lastHud = 0;
    const interp = createInterpFrame(meta.length);
    const frameSource = { frames: () => source.frames(), frameCount: () => source.frameCount() };
    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const p = play.current;
      const latest = source.latestTick();
      const complete = source.complete();
      const maxTick = complete ? latest : Math.max(0, latest - RULES.snapshotInterval);
      if (!p.paused && !p.seeking) p.tick = Math.min(maxTick, p.tick + dt * RULES.tickRate * p.speed);
      p.tick = Math.max(0, Math.min(p.tick, maxTick));
      const events = source.events();
      rendererRef.current?.render(frameSource, p.tick, events, keyToIdx);
      if (now - lastHud > 150) {
        lastHud = now;
        if (sampleFrames(source.frames(), source.frameCount(), meta.length, p.tick, interp)) {
          setHud({
            tick: p.tick,
            gates: { blue: { ...interp.gates.blue }, red: { ...interp.gates.red } },
            athletes: interp.athletes.map((a) => ({
              locks: a.locks,
              loco: a.loco,
              operating: a.operating,
              task: a.task,
            })),
            feed: buildFeed(events, p.tick, nameOf),
            latest,
            complete,
          });
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [source, meta, keyToIdx, nameOf]);

  const togglePause = useCallback(() => {
    const p = play.current;
    p.paused = !p.paused;
    setPaused(p.paused);
    source.setPaused(p.paused);
  }, [source]);

  const changeSpeed = useCallback(
    (s: number) => {
      play.current.speed = s;
      setSpeedState(s);
      source.setSpeed(s);
      void updateSettings((st) => ({ ...st, defaultSpeed: s }));
    },
    [source],
  );

  const seek = (tick: number) => {
    play.current.tick = tick;
    setHud((h) => ({ ...h, tick }));
  };

  // キーボード操作
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "SELECT" || target.tagName === "TEXTAREA"))
        return;
      if (e.key === " ") {
        e.preventDefault();
        togglePause();
      } else if (["1", "2", "3", "4"].includes(e.key)) {
        changeSpeed(SPEED_OPTIONS[Number(e.key) - 1]!);
      } else if (e.key === "c" || e.key === "C") {
        setCamera((c) => CAMERA_ORDER[(CAMERA_ORDER.indexOf(c) + 1) % CAMERA_ORDER.length]!);
      } else if (e.key === "Escape") {
        setSelected(null);
      } else if (e.key === "ArrowRight") {
        seek(Math.min(hud.latest, play.current.tick + 5 * RULES.tickRate));
      } else if (e.key === "ArrowLeft") {
        seek(Math.max(0, play.current.tick - 5 * RULES.tickRate));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [togglePause, changeSpeed, hud.latest]);

  const active = (team: TeamId) =>
    meta.filter((m) => m.team === team && (hud.athletes[m.idx]!.locks & LIMB_BIT.torso) === 0).length;
  const remaining = (total - hud.tick) / RULES.tickRate;
  const ended = hud.complete && hud.tick >= hud.latest - 0.5;
  const r = settings.render;

  return (
    <div className="flex h-full min-h-0 flex-col gap-2 lg:flex-row">
      <div className="relative min-h-[320px] flex-1 overflow-hidden rounded-xl border border-slate-700 bg-slate-950">
        {webgl && !renderError ? (
          <div ref={containerRef} className="absolute inset-0" data-testid="match-canvas" />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-slate-300">
            <div>
              <p className="mb-2 font-bold">3D表示を利用できません（WebGL非対応）</p>
              <p className="text-slate-400">
                {renderError ?? "右のパネルと下のイベントログで試合状況を確認できます。"}
              </p>
            </div>
          </div>
        )}
        {/* スコアボード */}
        <div
          className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-2 text-sm"
          data-testid="scoreboard"
        >
          <TeamPanel
            team="blue"
            name={source.config.teams.blue.name}
            active={active("blue")}
            gate={hud.gates.red}
            defending={false}
          />
          <div className="rounded-lg bg-slate-950/80 px-3 py-1 text-center">
            <div className="font-mono text-2xl font-black tabular-nums" data-testid="match-clock">
              {formatClock(remaining)}
            </div>
            <div className="text-[10px] text-slate-400">
              {source.kind === "live" ? (hud.complete ? "試合終了・リプレイ" : "ライブ") : "リプレイ"}
            </div>
          </div>
          <TeamPanel
            team="red"
            name={source.config.teams.red.name}
            active={active("red")}
            gate={hud.gates.blue}
            defending={false}
          />
        </div>
        {ended && onShowResult && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-950/60">
            <div className="rounded-xl border border-slate-600 bg-slate-900 p-6 text-center">
              <p className="mb-3 text-xl font-black">試合終了</p>
              <Button variant="primary" onClick={onShowResult} data-testid="show-result">
                結果・分析を見る
              </Button>
            </div>
          </div>
        )}
        {/* 操作バー */}
        <div className="absolute inset-x-0 bottom-0 space-y-2 bg-gradient-to-t from-slate-950/95 to-transparent p-2">
          <input
            type="range"
            aria-label="シーク"
            min={0}
            max={Math.max(1, hud.latest)}
            step={1}
            value={Math.min(hud.tick, hud.latest)}
            onPointerDown={() => (play.current.seeking = true)}
            onPointerUp={() => (play.current.seeking = false)}
            onChange={(e) => seek(Number(e.target.value))}
            className="w-full"
          />
          <div className="flex flex-wrap items-center gap-1.5">
            <Button size="sm" variant="primary" onClick={togglePause} aria-label={paused ? "再生" : "一時停止"}>
              {paused ? "▶ 再生" : "❚❚ 停止"}
            </Button>
            {SPEED_OPTIONS.map((s) => (
              <Button
                key={s}
                size="sm"
                variant={speed === s ? "primary" : "secondary"}
                onClick={() => changeSpeed(s)}
                aria-pressed={speed === s}
              >
                {s}×
              </Button>
            ))}
            {source.kind === "live" && !hud.complete && onFastForward && (
              <Button size="sm" onClick={onFastForward} data-testid="fast-forward">
                ⏩ 早送り（結果まで計算）
              </Button>
            )}
            <span className="mx-1 h-5 w-px bg-slate-700" />
            {CAMERA_ORDER.map((c) => (
              <Button
                key={c}
                size="sm"
                variant={camera === c ? "primary" : "ghost"}
                onClick={() => setCamera(c)}
                aria-pressed={camera === c}
              >
                {CAMERA_LABELS[c]}
              </Button>
            ))}
          </div>
        </div>
      </div>

      <aside className="flex w-full shrink-0 flex-col gap-2 overflow-y-auto lg:w-80">
        <div className="rounded-xl border border-slate-700 bg-slate-900/80 p-2 text-xs">
          <div className="mb-1 font-bold text-slate-300">表示</div>
          <div className="grid grid-cols-2 gap-1">
            <Toggle
              label="グリッド"
              checked={r.showGrid}
              onChange={(v) => void updateSettings((s) => ({ ...s, render: { ...s.render, showGrid: v } }))}
            />
            <Toggle
              label="進行ベクトル"
              checked={r.showVelocity}
              onChange={(v) => void updateSettings((s) => ({ ...s, render: { ...s.render, showVelocity: v } }))}
            />
            <Toggle
              label="射線"
              checked={r.showShots}
              onChange={(v) => void updateSettings((s) => ({ ...s, render: { ...s.render, showShots: v } }))}
            />
            <Toggle
              label="軌道・目標"
              checked={r.showTrajectory}
              onChange={(v) => void updateSettings((s) => ({ ...s, render: { ...s.render, showTrajectory: v } }))}
            />
            <Toggle
              label="名前"
              checked={r.showLabels}
              onChange={(v) => void updateSettings((s) => ({ ...s, render: { ...s.render, showLabels: v } }))}
            />
          </div>
        </div>
        {TEAM_IDS.map((team) => (
          <AthleteList key={team} team={team} meta={meta} hud={hud} selected={selected} onSelect={setSelected} />
        ))}
        <div className="rounded-xl border border-slate-700 bg-slate-900/80 p-2 text-xs" aria-live="polite">
          <div className="mb-1 font-bold text-slate-300">イベント</div>
          <ul className="space-y-0.5" data-testid="event-feed">
            {hud.feed.map((f, i) => (
              <li
                key={`${f.tick}-${i}`}
                className={cx(
                  f.tone === "gate" ? "text-amber-200" : f.tone === "lock" ? "text-rose-200" : "text-slate-300",
                )}
              >
                <span className="mr-1 font-mono text-slate-500">{formatClock(f.tick / RULES.tickRate)}</span>
                {f.text}
              </li>
            ))}
          </ul>
        </div>
        <p className="px-1 text-[11px] text-slate-500">
          操作：Space 停止/再生・1〜4 倍速・C カメラ切替・←→ 5秒シーク・選手クリックで選択
        </p>
      </aside>
    </div>
  );
}

function buildFeed(events: readonly MatchEvent[], tick: number, nameOf: (k: string | null) => string) {
  const out: { tick: number; text: string; tone: string }[] = [];
  for (let i = events.length - 1; i >= 0 && out.length < 8; i--) {
    const e = events[i]!;
    if (e.tick > tick) continue;
    const text = describeEvent(e, nameOf);
    if (text) out.push({ tick: e.tick, text, tone: eventTone(e) });
  }
  return out;
}

function TeamPanel({
  team,
  name,
  active,
  gate,
}: {
  team: TeamId;
  name: string;
  active: number;
  /** 攻撃対象（相手）ゲートの状態 */
  gate: { progress: number; open: number };
  defending: boolean;
}) {
  const activation = RULES.activationSec * RULES.tickRate;
  const open = gate.open > 0;
  return (
    <div className={cx("min-w-40 rounded-lg bg-slate-950/80 px-3 py-1", team === "red" && "text-right")}>
      <div className="truncate font-bold">
        <TeamMark team={team} /> {name}
      </div>
      <div className="text-xs text-slate-300" data-testid={`active-${team}`}>
        活動可能 <span className="font-mono text-base font-black text-slate-50">{active}</span>/8
      </div>
      <div className="mt-0.5 text-[11px]">
        {open ? (
          <span className="font-bold text-emerald-300">敵ゲート開放中 {(gate.open / RULES.tickRate).toFixed(1)}s</span>
        ) : gate.progress > 0 ? (
          <span className="text-amber-200">
            起動中 {(gate.progress / RULES.tickRate).toFixed(1)}/{(activation / RULES.tickRate).toFixed(0)}s
          </span>
        ) : (
          <span className="text-slate-500">敵ゲート：閉</span>
        )}
      </div>
    </div>
  );
}

function AthleteList({
  team,
  meta,
  hud,
  selected,
  onSelect,
}: {
  team: TeamId;
  meta: readonly RenderAthleteMeta[];
  hud: Hud;
  selected: number | null;
  onSelect: (i: number | null) => void;
}) {
  return (
    <div className="rounded-xl border border-slate-700 bg-slate-900/80 p-2 text-xs">
      <div className="mb-1 font-bold">
        <TeamMark team={team} /> 選手・部位状態
      </div>
      <ul className="space-y-0.5">
        {meta
          .filter((m) => m.team === team)
          .map((m) => {
            const a = hud.athletes[m.idx]!;
            const disabled = (a.locks & LIMB_BIT.torso) !== 0;
            return (
              <li key={m.key}>
                <button
                  type="button"
                  onClick={() => onSelect(selected === m.idx ? null : m.idx)}
                  className={cx(
                    "flex w-full items-center gap-1.5 rounded px-1 py-0.5 text-left hover:bg-slate-800",
                    selected === m.idx && "bg-slate-700",
                    disabled && "opacity-50",
                  )}
                  aria-pressed={selected === m.idx}
                >
                  <span className="w-5 font-mono font-bold">{m.number}</span>
                  <span className="flex-1 truncate">
                    {m.name}
                    {m.isCaptain && <span className="ml-1 text-amber-300">©</span>}
                  </span>
                  <span className="flex gap-0.5" aria-label="部位状態">
                    {LIMB_ORDER.map(({ limb, short }) => (
                      <span
                        key={limb}
                        title={`${short}${(a.locks & LIMB_BIT[limb]) !== 0 ? "：ロック" : "：正常"}`}
                        className={cx(
                          "inline-block h-3 rounded-sm",
                          limb === "torso" ? "w-3" : "w-2",
                          (a.locks & LIMB_BIT[limb]) !== 0
                            ? "bg-rose-500"
                            : team === "blue"
                              ? "bg-sky-500/70"
                              : "bg-orange-400/70",
                        )}
                      />
                    ))}
                  </span>
                  <span className="w-14 text-right text-[10px] text-slate-400">
                    {disabled
                      ? "行動不能"
                      : a.operating
                        ? "操作中"
                        : a.loco === 1
                          ? "飛行"
                          : TASK_NAMES[a.task] || "把持"}
                  </span>
                </button>
              </li>
            );
          })}
      </ul>
    </div>
  );
}
