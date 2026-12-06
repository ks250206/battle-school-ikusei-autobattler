import type { MatchConfig, MatchResult } from "../domain/match/types";
import { MatchSimulation } from "./engine/match";
import { initPhysics } from "./physics/rapierWorld";
import type { ReplayData } from "./replay/format";

export type HeadlessOutput = Readonly<{ result: MatchResult; replay: ReplayData | null; hash: string }>;

/** 描画なしで試合を最後まで実行する（テスト・バッチ評価・結果のみ表示用）。 */
export async function runMatchHeadless(
  config: MatchConfig,
  options: { recordReplay?: boolean } = {},
): Promise<HeadlessOutput> {
  await initPhysics();
  const sim = new MatchSimulation(config, { recordFrames: options.recordReplay ?? false });
  try {
    while (!sim.step()) {
      // 進行のみ
    }
    const result = sim.result();
    const replay: ReplayData | null = sim.frames
      ? {
          version: 1,
          config,
          athleteIds: sim.athletes.map((a) => a.id),
          snapshotInterval: 3,
          frames: sim.frames.frames.slice(),
          frameCount: sim.frames.frameCount,
          events: result.events,
          result,
        }
      : null;
    return { result, replay, hash: sim.stateHash() };
  } finally {
    sim.free();
  }
}
