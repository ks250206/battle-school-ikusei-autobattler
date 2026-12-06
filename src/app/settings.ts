import { DEFAULT_RENDER_OPTIONS, type RenderOptions } from "../rendering/matchRenderer";
import { repository } from "../storage/repository";
import { createStore } from "./store";

export type AppSettings = Readonly<{
  render: RenderOptions;
  defaultSpeed: number;
  /** 試合観戦の既定（watch=観戦 / result=結果のみ） */
  defaultMatchMode: "watch" | "result";
}>;

export const DEFAULT_SETTINGS: AppSettings = {
  render: DEFAULT_RENDER_OPTIONS,
  defaultSpeed: 1,
  defaultMatchMode: "watch",
};

const SETTINGS_KEY = "app";

export const settingsStore = createStore<AppSettings>(DEFAULT_SETTINGS);

function sanitize(raw: unknown): AppSettings {
  if (typeof raw !== "object" || raw === null) return DEFAULT_SETTINGS;
  const r = raw as Partial<AppSettings>;
  const render = { ...DEFAULT_RENDER_OPTIONS, ...(r.render ?? {}) };
  render.resolutionScale = Math.min(1, Math.max(0.5, Number(render.resolutionScale) || 1));
  render.cameraSensitivity = Math.min(2, Math.max(0.3, Number(render.cameraSensitivity) || 1));
  return {
    render,
    defaultSpeed: [0.5, 1, 2, 4].includes(r.defaultSpeed as number) ? (r.defaultSpeed as number) : 1,
    defaultMatchMode: r.defaultMatchMode === "result" ? "result" : "watch",
  };
}

export async function loadSettings(): Promise<void> {
  try {
    const saved = await repository.getSetting<unknown>(SETTINGS_KEY);
    settingsStore.set(sanitize(saved));
  } catch {
    // 読み込めない場合は既定値で続行
  }
  applyDocumentSettings();
}

export async function updateSettings(patch: (s: AppSettings) => AppSettings): Promise<void> {
  const next = sanitize(patch(settingsStore.get()));
  settingsStore.set(next);
  applyDocumentSettings();
  await repository.setSetting(SETTINGS_KEY, next);
}

function applyDocumentSettings(): void {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("reduce-motion", settingsStore.get().render.reduceMotion);
}
