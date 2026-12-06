import { createStore } from "../../app/store";
import type { ReplayData } from "../../simulation/replay/format";

/** 直前の試合などメモリ上のリプレイ */
export const replayStore = createStore<ReplayData | null>(null);
