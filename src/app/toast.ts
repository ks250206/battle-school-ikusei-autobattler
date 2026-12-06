import { createStore } from "./store";

export type Toast = Readonly<{ id: number; kind: "info" | "error" | "success"; text: string }>;

export const toastStore = createStore<readonly Toast[]>([]);
let seq = 0;

export function toast(text: string, kind: Toast["kind"] = "info", ms = 4000): void {
  const id = ++seq;
  toastStore.set((list) => [...list, { id, kind, text }]);
  setTimeout(() => toastStore.set((list) => list.filter((t) => t.id !== id)), ms);
}

/** 保存失敗などをユーザーに通知する。 */
export function reportError(e: unknown, fallback = "エラーが発生しました"): void {
  const msg = e instanceof Error && e.message ? e.message : fallback;
  console.error(e);
  toast(msg, "error", 7000);
}
