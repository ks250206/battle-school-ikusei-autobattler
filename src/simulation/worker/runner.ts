import { RULES } from "../../domain/match/rules";
import { MatchSimulation } from "../engine/match";
import { initPhysics } from "../physics/rapierWorld";
import type { MainToWorker, WorkerToMain } from "./protocol";

export type PostFn = (msg: WorkerToMain, transfer?: Transferable[]) => void;

export type Scheduler = Readonly<{
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}>;

export const defaultScheduler: Scheduler = {
  now: () => performance.now(),
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
};

/** RUN_FAST で一度に進めるティック数（この単位でイベントループに制御を戻す） */
export const FAST_CHUNK_TICKS = 600;
const LIVE_INTERVAL_MS = 16;
const MAX_LIVE_STEPS_PER_SLICE = 240;

/**
 * Worker 内で1試合を実行する。描画と分離し、ライブ（実時間×倍速）と高速実行に対応する。
 * DOM・Worker API に直接依存しないためテスト可能。
 */
export class WorkerMatchRunner {
  private sim: MatchSimulation | null = null;
  private matchId = "";
  private mode: "idle" | "live" | "fast" | "paused" | "done" = "idle";
  private speed = 1;
  private timer: unknown = null;
  private liveAnchorTime = 0;
  private liveAnchorTick = 0;
  private sentFrames = 0;
  private readonly post: PostFn;
  private readonly scheduler: Scheduler;

  constructor(post: PostFn, scheduler: Scheduler = defaultScheduler) {
    this.post = post;
    this.scheduler = scheduler;
  }

  async handle(msg: MainToWorker): Promise<void> {
    try {
      if (msg.type === "INIT") {
        this.dispose();
        this.matchId = msg.matchId;
        await initPhysics();
        if (this.matchId !== msg.matchId) return; // 初期化中に別の試合へ切り替わった
        this.sim = new MatchSimulation(msg.config, { recordFrames: true });
        this.mode = "idle";
        this.sentFrames = this.sim.frames!.frameCount;
        const frames = this.sim.frames!.sliceFrom(0);
        this.post(
          { type: "READY", matchId: this.matchId, tick: 0, athleteIds: this.sim.athletes.map((a) => a.id), frames },
          [frames.buffer],
        );
        return;
      }
      if (msg.matchId !== this.matchId || !this.sim) return; // 古い試合のメッセージは破棄
      switch (msg.type) {
        case "START":
          this.speed = msg.speed;
          this.startLive();
          break;
        case "PAUSE":
          if (this.mode === "live") {
            this.mode = "paused";
            this.clearTimer();
          }
          break;
        case "RESUME":
          if (this.mode === "paused") this.startLive();
          break;
        case "SET_SPEED":
          this.speed = msg.speed;
          if (this.mode === "live") this.resetLiveAnchor();
          break;
        case "RUN_FAST":
          this.clearTimer();
          this.mode = "fast";
          this.scheduleFast();
          break;
        case "CANCEL":
          this.dispose();
          break;
      }
    } catch (e) {
      this.post({
        type: "ERROR",
        matchId: this.matchId,
        tick: this.sim?.tick ?? 0,
        message: e instanceof Error ? e.message : String(e),
      });
      this.dispose();
    }
  }

  private startLive(): void {
    if (!this.sim || this.mode === "done") return;
    this.mode = "live";
    this.resetLiveAnchor();
    this.clearTimer();
    this.timer = this.scheduler.setTimeout(() => this.liveSlice(), 0);
  }

  private resetLiveAnchor(): void {
    this.liveAnchorTime = this.scheduler.now();
    this.liveAnchorTick = this.sim?.tick ?? 0;
  }

  private liveSlice(): void {
    const sim = this.sim;
    if (!sim || this.mode !== "live") return;
    try {
      const elapsed = (this.scheduler.now() - this.liveAnchorTime) / 1000;
      const target = this.liveAnchorTick + Math.floor(elapsed * RULES.tickRate * this.speed);
      let steps = 0;
      while (sim.tick < target && steps < MAX_LIVE_STEPS_PER_SLICE && !sim.finished) {
        sim.step();
        steps++;
      }
      this.flush();
      if (sim.finished) {
        this.finish();
        return;
      }
      this.timer = this.scheduler.setTimeout(() => this.liveSlice(), LIVE_INTERVAL_MS);
    } catch (e) {
      this.fail(e);
    }
  }

  private scheduleFast(): void {
    this.timer = this.scheduler.setTimeout(() => this.fastSlice(), 0);
  }

  private fastSlice(): void {
    const sim = this.sim;
    if (!sim || this.mode !== "fast") return;
    try {
      for (let i = 0; i < FAST_CHUNK_TICKS && !sim.finished; i++) sim.step();
      this.flush();
      this.post({ type: "PROGRESS", matchId: this.matchId, tick: sim.tick, totalTicks: sim.durationTicks });
      if (sim.finished) {
        this.finish();
        return;
      }
      this.scheduleFast();
    } catch (e) {
      this.fail(e);
    }
  }

  private flush(): void {
    const sim = this.sim;
    if (!sim) return;
    const events = sim.drainEvents();
    if (events.length > 0) this.post({ type: "EVENTS", matchId: this.matchId, tick: sim.tick, events });
    const total = sim.frames!.frameCount;
    if (total > this.sentFrames) {
      const frames = sim.frames!.sliceFrom(this.sentFrames);
      this.post({ type: "SNAPSHOT", matchId: this.matchId, tick: sim.tick, startFrame: this.sentFrames, frames }, [
        frames.buffer,
      ]);
      this.sentFrames = total;
    }
  }

  private finish(): void {
    const sim = this.sim!;
    this.mode = "done";
    this.clearTimer();
    this.post({ type: "RESULT", matchId: this.matchId, tick: sim.tick, result: sim.result() });
    sim.free();
    this.sim = null;
  }

  private fail(e: unknown): void {
    this.post({
      type: "ERROR",
      matchId: this.matchId,
      tick: this.sim?.tick ?? 0,
      message: e instanceof Error ? e.message : String(e),
    });
    this.dispose();
  }

  private clearTimer(): void {
    if (this.timer !== null) {
      this.scheduler.clearTimeout(this.timer);
      this.timer = null;
    }
  }

  dispose(): void {
    this.clearTimer();
    this.sim?.free();
    this.sim = null;
    this.mode = "idle";
  }

  get state(): string {
    return this.mode;
  }
}
