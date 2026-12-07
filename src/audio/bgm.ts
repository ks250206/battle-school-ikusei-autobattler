import { type BgmTrack, soundEngine } from "./soundEngine";

let routeTrack: BgmTrack = "none";
let viewerTrack: BgmTrack | null = null;

function syncBgm(): void {
  soundEngine.setBgm(viewerTrack ?? routeTrack);
}

/** ルート単位の既定 BGM を設定する（観戦ビューが稼働中なら観戦側を優先）。 */
export function setRouteBgm(track: BgmTrack): void {
  routeTrack = track;
  syncBgm();
}

/** 観戦ビュー専用の BGM を設定／解除する。 */
export function setViewerBgm(track: BgmTrack | null): void {
  viewerTrack = track;
  syncBgm();
}
