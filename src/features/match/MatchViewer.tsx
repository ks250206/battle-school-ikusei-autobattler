import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { settingsStore, updateSettings } from "../../app/settings";
import { useStore } from "../../app/store";
import { setViewerBgm } from "../../audio/bgm";
import { soundEngine } from "../../audio/soundEngine";
import { SchoolEmblem } from "../../components/NpcPortrait";
import { Button, cx, TeamMark, Toggle } from "../../components/ui";
import { getMap } from "../../data/maps";
import { RULES } from "../../domain/match/rules";
import { LIMB_BIT, type Limb, type MatchEvent, TEAM_IDS, TEAM_LABELS, type TeamId } from "../../domain/match/types";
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
const CAMERA_ORDER: readonly CameraMode[] = ["director", "orbit", "follow", "gateBlue", "gateRed", "tactical"];

const DIRECTOR_LABELS_JA: Readonly<Record<string, string>> = {
  "GATE CROSSING": "ゲート突破フォーカス",
  "GATE OPEN FOCUS": "ゲート開放フォーカス",
  "GATE ACTIVATION": "パネル同時起動フォーカス",
  KNOCKOUT: "無力化ヒット",
  "COMBAT FOCUS": "交戦エリア追尾",
  BROADCAST: "全体中継カメラ",
};

type BannerTone = "gold" | "emerald" | "amber" | "rose" | "sky";
type BroadcastBanner = Readonly<{
  id: string;
  tag: string;
  title: string;
  sub?: string;
  tone: BannerTone;
}>;

type HudAthlete = { locks: number; loco: number; operating: boolean; task: number };
type Hud = {
  tick: number;
  gates: Record<TeamId, { progress: number; open: number }>;
  athletes: HudAthlete[];
  feed: { tick: number; text: string; tone: string }[];
  latest: number;
  complete: boolean;
  directorLabel: string | null;
  slowMo: boolean;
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
  const play = useRef({ tick: 0, speed: initialSpeed, paused: false, seeking: false, seekVersion: 0 });
  const [paused, setPaused] = useState(false);
  const [speed, setSpeedState] = useState(initialSpeed);
  const [camera, setCamera] = useState<CameraMode>("director");
  const [selected, setSelected] = useState<number | null>(null);
  const [webgl] = useState(() => isWebGLAvailable());
  const [renderError, setRenderError] = useState<string | null>(null);
  const [banner, setBanner] = useState<BroadcastBanner | null>(null);
  const [showVsIntro, setShowVsIntro] = useState(() => !settingsStore.get().render.reduceMotion);
  const [hud, setHud] = useState<Hud>(() => ({
    tick: 0,
    gates: { blue: { progress: 0, open: 0 }, red: { progress: 0, open: 0 } },
    athletes: meta.map(() => ({ locks: 0, loco: 0, operating: false, task: 0 })),
    feed: [],
    latest: 0,
    complete: false,
    directorLabel: null,
    slowMo: false,
  }));

  // 冒頭VSマッチアップ演出（操作を一切ブロックしない2.5秒オーバーレイ）
  useEffect(() => {
    if (!showVsIntro) return;
    const id = window.setTimeout(() => setShowVsIntro(false), 2500);
    return () => window.clearTimeout(id);
  }, [showVsIntro]);

  // 試合BGM開始＆離脱時解除（親のルートBGMより常に優先）
  useEffect(() => {
    setViewerBgm("match");
    return () => {
      setViewerBgm(null);
    };
  }, []);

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
      renderer.setCameraMode("director");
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

  // 再生ループ（3D補間・決着スローモーション・SE同期・実況バナー）
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let lastHud = 0;
    let prevTick = 0;
    let lastSeekVersion = play.current.seekVersion;
    let endExtraTicks = 0;
    let lastBannerAt = -999;
    let prevLoco: number[] = [];
    let lastClimax = false;
    let bannerTimer: number | null = null;
    const interp = createInterpFrame(meta.length);
    const frameSource = { frames: () => source.frames(), frameCount: () => source.frameCount() };

    const triggerBanner = (next: BroadcastBanner) => {
      setBanner(next);
      if (bannerTimer !== null) window.clearTimeout(bannerTimer);
      bannerTimer = window.setTimeout(() => setBanner(null), 2800);
    };

    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const p = play.current;
      const latest = source.latestTick();
      const complete = source.complete();
      const maxTick = complete ? latest : Math.max(0, latest - RULES.snapshotInterval);
      const events = source.events();
      const timeScale = rendererRef.current?.getRecommendedTimeScale(events, p.tick) ?? 1;

      // 明示的なシーク時はカメラ・音声カーソル・バナー・発進検知を即座にリセットする
      if (p.seekVersion !== lastSeekVersion) {
        lastSeekVersion = p.seekVersion;
        p.tick = Math.max(0, Math.min(p.tick, maxTick));
        prevTick = p.tick;
        prevLoco = [];
        endExtraTicks = 0;
        if (bannerTimer !== null) {
          window.clearTimeout(bannerTimer);
          bannerTimer = null;
        }
        setBanner(null);
        rendererRef.current?.notifySeek();
      } else if (!p.paused && !p.seeking) {
        p.tick = Math.min(maxTick, p.tick + dt * RULES.tickRate * p.speed * timeScale);
      }
      p.tick = Math.max(0, Math.min(p.tick, maxTick));

      // 試合決着直後はゲート突破パーティクルが再生し切るまで短い余韻ティックを進める（フレーム姿勢は最終値で固定）
      if (complete && p.tick >= maxTick && !p.paused && !p.seeking && !settingsStore.get().render.reduceMotion) {
        endExtraTicks = Math.min(45, endExtraTicks + dt * RULES.tickRate * Math.min(1, timeScale + 0.35));
      } else if (p.tick < maxTick) {
        endExtraTicks = 0;
      }

      // 巻き戻しや大ジャンプ時は音声・バナーの追跡基準をリセット
      if (p.tick < prevTick || p.tick - prevTick > RULES.tickRate * 2) {
        prevTick = p.tick;
      } else if (!p.paused && !p.seeking && p.tick > prevTick) {
        let topBanner: { priority: number; banner: BroadcastBanner } | null = null;
        for (let i = events.length - 1; i >= 0; i--) {
          const e = events[i]!;
          if (e.tick > p.tick) continue;
          if (e.tick <= prevTick) break;
          playEventAudio(e, meta, keyToIdx);
          const candidate = bannerForEvent(e, nameOf);
          if (candidate && (!topBanner || candidate.priority > topBanner.priority)) {
            topBanner = candidate;
          }
        }
        if (topBanner && (topBanner.priority >= 8 || now - lastBannerAt > 2400)) {
          lastBannerAt = now;
          triggerBanner(topBanner.banner);
        }
        prevTick = p.tick;
      }

      rendererRef.current?.render(frameSource, p.tick + endExtraTicks, events, keyToIdx);

      if (now - lastHud > 150) {
        lastHud = now;
        if (sampleFrames(source.frames(), source.frameCount(), meta.length, p.tick, interp)) {
          // 壁キック発進SEの検知
          if (!p.paused && !p.seeking && prevLoco.length === interp.athletes.length) {
            for (let i = 0; i < interp.athletes.length; i++) {
              if (prevLoco[i] === 0 && interp.athletes[i]!.loco === 1) {
                soundEngine.playSfx("wallKick", {
                  pan: Math.max(-0.8, Math.min(0.8, interp.athletes[i]!.pos[0] / 35)),
                });
                break;
              }
            }
          }
          prevLoco = interp.athletes.map((a) => a.loco);

          // ゲート開放中はクライマックスBGMへ切替
          const climax = interp.gates.blue.open > 0 || interp.gates.red.open > 0;
          if (climax !== lastClimax) {
            lastClimax = climax;
            setViewerBgm(climax ? "matchClimax" : "match");
          }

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
            directorLabel: rendererRef.current?.getDirectorTargetLabel() ?? null,
            slowMo: timeScale < 0.9,
          });
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      if (bannerTimer !== null) window.clearTimeout(bannerTimer);
    };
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
    play.current.seekVersion += 1;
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
  const mapName = getMap(source.config.mapId).name;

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
          className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-1.5 p-2 text-xs sm:gap-2 sm:text-sm"
          data-testid="scoreboard"
        >
          <TeamPanel
            team="blue"
            name={source.config.teams.blue.name}
            short={source.config.teams.blue.short}
            active={active("blue")}
            gate={hud.gates.red}
          />
          <div className="shrink-0 rounded-lg border border-slate-700/70 bg-slate-950/85 px-2 py-1 text-center backdrop-blur-xs sm:px-3">
            <div className="font-mono text-lg font-black tabular-nums sm:text-2xl" data-testid="match-clock">
              {formatClock(remaining)}
            </div>
            <div className="flex items-center justify-center gap-1 text-[10px] text-slate-400">
              <span>{source.kind === "live" ? (hud.complete ? "試合終了" : "ライブ") : "リプレイ"}</span>
              {hud.slowMo && (
                <span className="rounded bg-amber-400 px-1 font-mono font-black text-slate-950">SLOW-MO</span>
              )}
            </div>
          </div>
          <TeamPanel
            team="red"
            name={source.config.teams.red.name}
            short={source.config.teams.red.short}
            active={active("red")}
            gate={hud.gates.blue}
          />
        </div>

        {/* 自動中継カメラ・キャプション */}
        {camera === "director" && hud.directorLabel && !ended && (
          <div className="pointer-events-none absolute left-3 top-[5.25rem] flex items-center gap-1.5 rounded-full border border-sky-500/40 bg-slate-950/80 px-2.5 py-0.5 text-[11px] font-semibold text-sky-200 backdrop-blur-xs">
            <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-rose-500" />
            <span>LIVE</span>
            <span className="text-slate-400">|</span>
            <span>{DIRECTOR_LABELS_JA[hud.directorLabel] ?? hud.directorLabel}</span>
          </div>
        )}

        {/* スポーツ中継風 速報バナー（決着時のゲート突破バナーもそのまま表示） */}
        {banner && (
          <div key={banner.id} className="pointer-events-none absolute inset-x-0 top-20 z-20 flex justify-center px-4">
            <div
              className={cx(
                "anim-banner-in rounded-xl border px-5 py-2 text-center shadow-2xl backdrop-blur-md",
                banner.tone === "gold" && "border-amber-300 bg-amber-950/85 text-amber-100 shadow-amber-500/30",
                banner.tone === "emerald" &&
                  "border-emerald-300 bg-emerald-950/85 text-emerald-100 shadow-emerald-500/30",
                banner.tone === "amber" && "border-amber-400/80 bg-slate-950/85 text-amber-200",
                banner.tone === "rose" && "border-rose-400/80 bg-rose-950/85 text-rose-100",
                banner.tone === "sky" && "border-sky-400/80 bg-slate-950/85 text-sky-100",
              )}
            >
              <p className="font-mono text-[10px] font-black tracking-[0.25em] opacity-85">{banner.tag}</p>
              <p className="text-base font-black tracking-tight sm:text-lg">{banner.title}</p>
              {banner.sub && <p className="text-xs opacity-90">{banner.sub}</p>}
            </div>
          </div>
        )}

        {/* 試合開始VSマッチアップ導入（非ブロッキング・自動消去） */}
        {showVsIntro && !ended && hud.tick < 3 * RULES.tickRate && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
            <div className="anim-vs-reveal rounded-2xl border border-sky-500/50 bg-slate-950/85 px-6 py-4 text-center shadow-2xl backdrop-blur-md">
              <p className="font-mono text-[10px] font-bold tracking-[0.3em] text-sky-300">
                ZERO-G ARENA LIVE ・ {mapName}
              </p>
              <div className="mt-2 flex items-center justify-center gap-4 sm:gap-6">
                <div className="flex items-center gap-2">
                  <SchoolEmblem short={source.config.teams.blue.short} team="blue" size={44} />
                  <span className="text-base font-black text-sky-200 sm:text-lg">{source.config.teams.blue.name}</span>
                </div>
                <span className="font-mono text-2xl font-black italic text-amber-300">VS</span>
                <div className="flex items-center gap-2">
                  <span className="text-base font-black text-orange-200 sm:text-lg">
                    {source.config.teams.red.name}
                  </span>
                  <SchoolEmblem short={source.config.teams.red.short} team="red" size={44} />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 試合終了カード（下部のシークバー・再生コントロールを塞がない非ブロッキング配置） */}
        {ended && onShowResult && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center pb-24">
            <div className="pointer-events-auto anim-fade-up rounded-2xl border border-amber-400/60 bg-slate-900/95 p-5 text-center shadow-2xl backdrop-blur-sm">
              <p className="font-mono text-xs font-bold tracking-[0.3em] text-amber-300">GAME SET</p>
              <p className="mb-3 mt-1 text-2xl font-black">試合終了</p>
              <Button variant="primary" onClick={onShowResult} data-testid="show-result">
                結果・分析を見る
              </Button>
            </div>
          </div>
        )}

        {/* 操作バー */}
        <div className="absolute inset-x-0 bottom-0 z-10 space-y-2 bg-gradient-to-t from-slate-950/95 to-transparent p-2">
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
            <Toggle
              label="発光"
              checked={r.bloom !== false}
              onChange={(v) => void updateSettings((s) => ({ ...s, render: { ...s.render, bloom: v } }))}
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

function playEventAudio(e: MatchEvent, meta: readonly RenderAthleteMeta[], keyToIdx: ReadonlyMap<string, number>) {
  switch (e.type) {
    case "shot": {
      const idx = keyToIdx.get(e.shooterId) ?? 0;
      const team = meta[idx]?.team ?? "blue";
      const pan = Math.max(-0.85, Math.min(0.85, e.from[0] / 35));
      soundEngine.playSfx(team === "blue" ? "laserBlue" : "laserRed", {
        pan,
        gain: e.hitId ? 0.9 : 0.45,
      });
      break;
    }
    case "lock":
      soundEngine.playSfx("limbLock");
      break;
    case "disabled":
      soundEngine.playSfx("torsoDisable");
      break;
    case "activationStarted":
      soundEngine.playSfx("panelStart");
      break;
    case "gateOpened":
      soundEngine.playSfx("gateOpen");
      break;
    case "gateCrossed":
      soundEngine.playSfx("gateCross");
      break;
    case "matchEnded":
      soundEngine.playSfx(e.winner === "blue" ? "matchWin" : e.winner === "red" ? "matchLoss" : "uiConfirm");
      break;
  }
}

function bannerForEvent(
  e: MatchEvent,
  nameOf: (k: string | null) => string,
): { priority: number; banner: BroadcastBanner } | null {
  switch (e.type) {
    case "gateCrossed":
      return {
        priority: 10,
        banner: {
          id: `cross-${e.tick}`,
          tag: "GATE CROSSED!",
          title: `${nameOf(e.athleteId)} がゲート突破！`,
          tone: "gold",
        },
      };
    case "gateOpened":
      return {
        priority: 9,
        banner: {
          id: `open-${e.tick}`,
          tag: "GATE OPEN!",
          title: `${TEAM_LABELS[e.teamId].mark} 敵ゲート開放！`,
          sub: `${nameOf(e.operatorIds[0])} ・ ${nameOf(e.operatorIds[1])}`,
          tone: "emerald",
        },
      };
    case "activationStarted":
      return {
        priority: 6,
        banner: {
          id: `act-${e.tick}`,
          tag: "GATE ACTIVATING",
          title: `${TEAM_LABELS[e.teamId].mark} 同時パネル起動開始！`,
          sub: `${nameOf(e.operatorIds[0])} ・ ${nameOf(e.operatorIds[1])}`,
          tone: "amber",
        },
      };
    case "disabled":
      return {
        priority: 5,
        banner: {
          id: `dis-${e.tick}-${e.athleteId}`,
          tag: "TORSO LOCKED",
          title: `${nameOf(e.athleteId)} 行動不能！`,
          sub: `HIT BY ${nameOf(e.byId)}`,
          tone: "rose",
        },
      };
    case "lock":
      if (e.targetInFlight && e.distance >= 12) {
        return {
          priority: 2,
          banner: {
            id: `lock-${e.tick}-${e.targetId}`,
            tag: "AERIAL SNIPE",
            title: `${nameOf(e.shooterId)} 空中ロック！`,
            sub: `→ ${nameOf(e.targetId)} (${e.distance.toFixed(0)}m)`,
            tone: "sky",
          },
        };
      }
      return null;
    default:
      return null;
  }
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
  short,
  active,
  gate,
}: {
  team: TeamId;
  name: string;
  short: string;
  active: number;
  /** 攻撃対象（相手）ゲートの状態 */
  gate: { progress: number; open: number };
}) {
  const activation = RULES.activationSec * RULES.tickRate;
  const open = gate.open > 0;
  return (
    <div
      className={cx(
        "flex min-w-0 flex-1 max-w-[42%] items-center gap-1.5 rounded-lg border border-slate-700/60 bg-slate-950/85 px-2 py-1 backdrop-blur-xs sm:max-w-xs sm:gap-2 sm:px-2.5 sm:py-1.5",
        team === "red" && "flex-row-reverse text-right",
      )}
    >
      <SchoolEmblem short={short} team={team} size={32} className="hidden shrink-0 min-[460px]:block" />
      <div className="min-w-0 flex-1">
        <div className="truncate font-bold">
          <TeamMark team={team} /> {name}
        </div>
        <div className="text-[11px] text-slate-300 sm:text-xs" data-testid={`active-${team}`}>
          活動 <span className="font-mono text-sm font-black text-slate-50 sm:text-base">{active}</span>/8
        </div>
        <div className="mt-0.5 truncate text-[10px] sm:text-[11px]">
          {open ? (
            <span className="font-bold text-emerald-300">
              敵ゲート開放中 {(gate.open / RULES.tickRate).toFixed(1)}s
            </span>
          ) : gate.progress > 0 ? (
            <span className="text-amber-200">
              起動中 {(gate.progress / RULES.tickRate).toFixed(1)}/{(activation / RULES.tickRate).toFixed(0)}s
            </span>
          ) : (
            <span className="text-slate-500">敵ゲート：閉</span>
          )}
        </div>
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
