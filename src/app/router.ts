import { useSyncExternalStore } from "react";

/**
 * ハッシュルーティング（GitHub Pages で直リンクが 404 にならない）。
 * 例: #/career/abc?tab=buy
 */
export type Route = Readonly<{ path: string; segments: readonly string[]; query: URLSearchParams }>;

function parse(hash: string): Route {
  const raw = hash.replace(/^#/, "") || "/";
  const [pathPart, queryPart] = raw.split("?");
  const path = (pathPart || "/").replace(/\/+$/, "") || "/";
  const segments = path.split("/").filter(Boolean).map(decodeURIComponent);
  return { path, segments, query: new URLSearchParams(queryPart ?? "") };
}

let current = parse(typeof location !== "undefined" ? location.hash : "");
const listeners = new Set<() => void>();

if (typeof window !== "undefined") {
  window.addEventListener("hashchange", () => {
    current = parse(location.hash);
    for (const l of listeners) l();
  });
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useRoute(): Route {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => current,
  );
}

export function navigate(to: string, opts: { replace?: boolean } = {}): void {
  const hash = to.startsWith("#") ? to : `#${to}`;
  if (opts.replace) {
    history.replaceState(null, "", hash);
    current = parse(hash);
    for (const l of listeners) l();
  } else {
    location.hash = hash;
  }
}

export function href(to: string): string {
  return to.startsWith("#") ? to : `#${to}`;
}
