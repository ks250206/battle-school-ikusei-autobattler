import { Component, type ErrorInfo, type ReactNode, useEffect } from "react";
import { soundEngine } from "../audio/soundEngine";
import { cx } from "../components/ui";
import { CareerListPage } from "../features/career/CareerListPage";
import { CareerPage } from "../features/career/CareerPage";
import { NewCareerPage } from "../features/career/NewCareerPage";
import { HomePage } from "../features/home/HomePage";
import { LeagueListPage } from "../features/league/LeagueListPage";
import { LeaguePage } from "../features/league/LeaguePage";
import { MatchPlayPage } from "../features/match/MatchPlayPage";
import { MatchResultPage } from "../features/match/MatchResultPage";
import { MatchSetupPage } from "../features/match/MatchSetupPage";
import { ReplayPage, ReplaysPage } from "../features/match/ReplayPage";
import { AthleteDetailPage } from "../features/roster/AthleteDetailPage";
import { RosterPage } from "../features/roster/RosterPage";
import { SettingsPage } from "../features/settings/SettingsPage";
import { TeamEditorPage } from "../features/team/TeamEditorPage";
import { TeamListPage } from "../features/team/TeamListPage";
import { type Route, useRoute } from "./router";
import { settingsStore, updateSettings } from "./settings";
import { useStore } from "./store";
import { toastStore } from "./toast";

const NAV: readonly { href: string; label: string; match: string }[] = [
  { href: "#/", label: "ホーム", match: "" },
  { href: "#/career", label: "育成", match: "career" },
  { href: "#/roster", label: "選手図鑑", match: "roster" },
  { href: "#/teams", label: "チーム", match: "teams" },
  { href: "#/league", label: "リーグ", match: "league" },
  { href: "#/match/setup", label: "練習試合", match: "match" },
  { href: "#/settings", label: "設定", match: "settings" },
];

function renderRoute(route: Route): ReactNode {
  const [a, b, c] = route.segments;
  switch (a) {
    case undefined:
      return <HomePage />;
    case "career":
      if (b === "new") return <NewCareerPage />;
      if (b) return <CareerPage key={b} careerId={b} />;
      return <CareerListPage />;
    case "roster":
      return b ? <AthleteDetailPage key={b} athleteId={b} /> : <RosterPage />;
    case "teams":
      return b ? <TeamEditorPage key={b} teamId={b} /> : <TeamListPage />;
    case "league":
      return b ? <LeaguePage key={b} seasonId={b} /> : <LeagueListPage />;
    case "match":
      if (b === "setup") return <MatchSetupPage />;
      if (b === "play") return <MatchPlayPage />;
      if (b === "result") return <MatchResultPage key={c ?? "current"} matchId={c} />;
      return <MatchSetupPage />;
    case "replay":
      return <ReplayPage key={b ?? "memory"} replayId={b} />;
    case "replays":
      return <ReplaysPage />;
    case "settings":
      return <SettingsPage />;
    default:
      return (
        <div className="py-20 text-center">
          <p className="mb-4 text-lg">ページが見つかりません。</p>
          <a className="text-sky-300 underline" href="#/">
            ホームへ
          </a>
        </div>
      );
  }
}

export function App() {
  const route = useRoute();
  const settings = useStore(settingsStore);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [route.path]);
  useEffect(() => {
    const unlock = () => soundEngine.unlock();
    window.addEventListener("pointerdown", unlock, { passive: true });
    window.addEventListener("keydown", unlock, { passive: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);
  const top = route.segments[0] ?? "";
  // 画面に応じたBGM切替（試合観戦中はマウントされた MatchViewer 側が match BGM を開始する）
  useEffect(() => {
    if (top === "career" || top === "") soundEngine.setBgm("academy");
    else soundEngine.setBgm("none");
  }, [top]);
  const toggleMute = () => {
    soundEngine.unlock();
    void updateSettings((s) => ({ ...s, sound: { ...s.sound, muted: !s.sound.muted } }));
  };
  return (
    <div className="flex min-h-full flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:bg-slate-800 focus:p-2"
      >
        本文へ移動
      </a>
      <header className="sticky top-0 z-40 border-b border-slate-800 bg-slate-950/85 backdrop-blur">
        <nav className="mx-auto flex max-w-7xl items-center gap-1 overflow-x-auto px-3 py-2" aria-label="メイン">
          <a href="#/" className="mr-3 shrink-0 font-black tracking-wider text-sky-300">
            ZERO-G <span className="text-orange-300">ACADEMY</span>
          </a>
          {NAV.slice(1).map((n) => (
            <a
              key={n.href}
              href={n.href}
              className={cx(
                "shrink-0 rounded-md px-2.5 py-1 text-sm",
                top === n.match ? "bg-slate-800 text-white" : "text-slate-300 hover:bg-slate-800/70",
              )}
              aria-current={top === n.match ? "page" : undefined}
            >
              {n.label}
            </a>
          ))}
          <button
            type="button"
            onClick={toggleMute}
            aria-label={settings.sound.muted ? "サウンドをオンにする" : "サウンドをミュートする"}
            title={settings.sound.muted ? "サウンド：OFF" : "サウンド：ON"}
            className="ml-auto shrink-0 rounded-md border border-slate-700/80 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-slate-200 hover:border-sky-500 hover:text-white"
          >
            {settings.sound.muted ? "🔇 ミュート" : "🔊 音声ON"}
          </button>
        </nav>
      </header>
      <main id="main" className="mx-auto w-full max-w-7xl flex-1 px-3 py-4 md:px-5">
        <ErrorBoundary key={route.path}>{renderRoute(route)}</ErrorBoundary>
      </main>
      <Toasts />
    </div>
  );
}

function Toasts() {
  const toasts = useStore(toastStore);
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex max-w-sm flex-col gap-2" aria-live="polite">
      {toasts.map((t) => (
        <div
          key={t.id}
          role={t.kind === "error" ? "alert" : "status"}
          className={cx(
            "pointer-events-auto rounded-lg border px-4 py-2 text-sm shadow-xl",
            t.kind === "error" && "border-rose-500 bg-rose-950 text-rose-100",
            t.kind === "success" && "border-emerald-500 bg-emerald-950 text-emerald-100",
            t.kind === "info" && "border-slate-600 bg-slate-900 text-slate-100",
          )}
        >
          {t.text}
        </div>
      ))}
    </div>
  );
}

class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(error, info.componentStack);
  }
  override render() {
    if (this.state.error) {
      return (
        <div className="rounded-xl border border-rose-700 bg-rose-950/40 p-6">
          <p className="mb-2 font-bold text-rose-100">画面の表示中にエラーが発生しました。</p>
          <p className="mb-4 text-sm text-rose-200">{this.state.error.message}</p>
          <a href="#/" className="text-sky-300 underline">
            ホームへ戻る
          </a>
        </div>
      );
    }
    return this.props.children;
  }
}
