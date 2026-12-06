import type { MatchConfig, MatchEvent, MatchResult } from "../../domain/match/types";
import { FrameBuffer, type ReplayData } from "../replay/format";
import type { MainToWorker, WorkerToMain } from "./protocol";

export type MatchSessionHandlers = Partial<{
  onReady(athleteIds: readonly string[]): void;
  onFrames(totalFrames: number, latestTick: number): void;
  onEvents(events: readonly MatchEvent[]): void;
  onProgress(tick: number, totalTicks: number): void;
  onResult(result: MatchResult): void;
  onError(message: string): void;
}>;

function createWorker(): Worker {
  return new Worker(new URL("./match.worker.ts", import.meta.url), { type: "module", name: "match-sim" });
}

/**
 * 1試合ぶんの Worker セッション。受信したスナップショットとイベントを蓄積し、
 * 試合終了後はそのままリプレイデータとして使える。
 */
export class MatchSession {
  readonly matchId: string;
  readonly config: MatchConfig;
  readonly frames: FrameBuffer;
  readonly events: MatchEvent[] = [];
  athleteIds: readonly string[] = [];
  result: MatchResult | null = null;
  latestTick = 0;
  error: string | null = null;
  private readonly worker: Worker;
  private readonly handlers: MatchSessionHandlers;
  private readonly ownsWorker: boolean;
  private disposed = false;

  constructor(config: MatchConfig, handlers: MatchSessionHandlers = {}, worker?: Worker) {
    this.config = config;
    this.matchId = config.matchId;
    this.handlers = handlers;
    const athleteCount = config.teams.blue.members.length + config.teams.red.members.length;
    this.frames = new FrameBuffer(athleteCount, 1024);
    this.ownsWorker = !worker;
    this.worker = worker ?? createWorker();
    this.worker.addEventListener("message", this.onMessage);
    this.worker.addEventListener("error", this.onWorkerError);
    this.send({ type: "INIT", matchId: this.matchId, config });
  }

  private send(msg: MainToWorker): void {
    if (this.disposed) return;
    this.worker.postMessage(msg);
  }

  private onWorkerError = (e: ErrorEvent) => {
    this.error = e.message || "Workerでエラーが発生しました";
    this.handlers.onError?.(this.error);
  };

  private onMessage = (e: MessageEvent<WorkerToMain>) => {
    const msg = e.data;
    if (msg.matchId !== this.matchId || this.disposed) return; // 古い試合のメッセージは破棄
    switch (msg.type) {
      case "READY":
        this.athleteIds = msg.athleteIds;
        this.frames.appendRaw(msg.frames);
        this.handlers.onReady?.(msg.athleteIds);
        this.handlers.onFrames?.(this.frames.frameCount, msg.tick);
        break;
      case "SNAPSHOT":
        if (msg.startFrame !== this.frames.frameCount) {
          // 欠落・重複は起きない設計だが、念のため整合しないものは捨てる
          if (msg.startFrame > this.frames.frameCount) {
            this.error = "スナップショットの欠落を検出しました";
            this.handlers.onError?.(this.error);
          }
          return;
        }
        this.frames.appendRaw(msg.frames);
        this.latestTick = msg.tick;
        this.handlers.onFrames?.(this.frames.frameCount, msg.tick);
        break;
      case "EVENTS":
        for (const ev of msg.events) this.events.push(ev);
        this.handlers.onEvents?.(msg.events);
        break;
      case "PROGRESS":
        this.handlers.onProgress?.(msg.tick, msg.totalTicks);
        break;
      case "RESULT":
        this.result = msg.result;
        this.latestTick = msg.tick;
        this.handlers.onResult?.(msg.result);
        break;
      case "ERROR":
        this.error = msg.message;
        this.handlers.onError?.(msg.message);
        break;
    }
  };

  start(speed: number): void {
    this.send({ type: "START", matchId: this.matchId, speed });
  }
  pause(): void {
    this.send({ type: "PAUSE", matchId: this.matchId });
  }
  resume(): void {
    this.send({ type: "RESUME", matchId: this.matchId });
  }
  setSpeed(speed: number): void {
    this.send({ type: "SET_SPEED", matchId: this.matchId, speed });
  }
  runFast(): void {
    this.send({ type: "RUN_FAST", matchId: this.matchId });
  }

  toReplay(): ReplayData | null {
    if (!this.result) return null;
    return {
      version: 1,
      config: this.config,
      athleteIds: this.athleteIds,
      snapshotInterval: 3,
      frames: this.frames.frames.slice(),
      frameCount: this.frames.frameCount,
      events: this.result.events,
      result: this.result,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.send({ type: "CANCEL", matchId: this.matchId });
    this.disposed = true;
    this.worker.removeEventListener("message", this.onMessage);
    this.worker.removeEventListener("error", this.onWorkerError);
    if (this.ownsWorker) this.worker.terminate();
  }
}

/** 描画なしで Worker 上で最後まで実行し、結果とリプレイを返す。 */
export function runMatchInWorker(
  config: MatchConfig,
  onProgress?: (ratio: number) => void,
  signal?: AbortSignal,
): Promise<{ result: MatchResult; replay: ReplayData }> {
  return new Promise((resolve, reject) => {
    const session = new MatchSession(config, {
      onReady: () => session.runFast(),
      onProgress: (tick, total) => onProgress?.(Math.min(1, tick / total)),
      onResult: () => {
        const replay = session.toReplay()!;
        const result = session.result!;
        session.dispose();
        resolve({ result, replay });
      },
      onError: (message) => {
        session.dispose();
        reject(new Error(message));
      },
    });
    signal?.addEventListener("abort", () => {
      session.dispose();
      reject(new DOMException("中断しました", "AbortError"));
    });
  });
}
