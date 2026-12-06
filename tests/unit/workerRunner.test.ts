import { describe, expect, it } from "vite-plus/test";
import { runMatchHeadless } from "../../src/simulation/headless";
import type { WorkerToMain } from "../../src/simulation/worker/protocol";
import { type Scheduler, WorkerMatchRunner } from "../../src/simulation/worker/runner";
import { npcConfig } from "./fixtures";

/** 仮想時計のスケジューラ。run() で予約済みのタスクを時刻順に実行する。 */
class FakeScheduler implements Scheduler {
  time = 0;
  private queue: { at: number; fn: () => void; id: number }[] = [];
  private seq = 0;
  now(): number {
    return this.time;
  }
  setTimeout(fn: () => void, ms: number): unknown {
    const id = ++this.seq;
    this.queue.push({ at: this.time + ms, fn, id });
    return id;
  }
  clearTimeout(handle: unknown): void {
    this.queue = this.queue.filter((q) => q.id !== handle);
  }
  run(maxTasks = 100_000): void {
    for (let i = 0; i < maxTasks && this.queue.length > 0; i++) {
      this.queue.sort((a, b) => a.at - b.at || a.id - b.id);
      const next = this.queue.shift()!;
      this.time = Math.max(this.time, next.at);
      next.fn();
    }
  }
  advance(ms: number): void {
    const until = this.time + ms;
    for (;;) {
      this.queue.sort((a, b) => a.at - b.at || a.id - b.id);
      const next = this.queue[0];
      if (!next || next.at > until) break;
      this.queue.shift();
      this.time = next.at;
      next.fn();
    }
    this.time = until;
  }
}

function collect() {
  const messages: WorkerToMain[] = [];
  return { messages, post: (m: WorkerToMain) => messages.push(m) };
}

describe("WorkerMatchRunner", () => {
  it("高速実行の結果はヘッドレス実行と一致する", async () => {
    const cfg = npcConfig("npc_orion", "npc_sirius", { seed: 9, durationSec: 30 });
    const sched = new FakeScheduler();
    const { messages, post } = collect();
    const runner = new WorkerMatchRunner(post, sched);
    await runner.handle({ type: "INIT", matchId: cfg.matchId, config: cfg });
    expect(messages[0]?.type).toBe("READY");
    await runner.handle({ type: "RUN_FAST", matchId: cfg.matchId });
    sched.run();
    const result = messages.find((m) => m.type === "RESULT");
    expect(result).toBeDefined();
    const headless = await runMatchHeadless(cfg);
    if (result?.type !== "RESULT") throw new Error("unreachable");
    expect(result.result.winner).toBe(headless.result.winner);
    expect(result.result.endTick).toBe(headless.result.endTick);
    expect(result.result.events.length).toBe(headless.result.events.length);
    expect(messages.some((m) => m.type === "PROGRESS")).toBe(true);
    // スナップショットは途切れず連番で届く
    let expected = 1;
    for (const m of messages) {
      if (m.type !== "SNAPSHOT") continue;
      expect(m.startFrame).toBe(expected);
      expected += m.frames.length / (5 + 16 * 12);
    }
  });

  it("ライブ再生は倍速に応じて進み、一時停止中は進まない", async () => {
    const cfg = npcConfig("npc_orion", "npc_orion", { seed: 4, durationSec: 60 });
    const sched = new FakeScheduler();
    const { messages, post } = collect();
    const runner = new WorkerMatchRunner(post, sched);
    await runner.handle({ type: "INIT", matchId: cfg.matchId, config: cfg });
    await runner.handle({ type: "START", matchId: cfg.matchId, speed: 2 });
    sched.advance(1000);
    const lastTick = () => messages.filter((m) => m.type === "SNAPSHOT").at(-1)?.tick ?? 0;
    const t1 = lastTick();
    expect(t1).toBeGreaterThanOrEqual(110);
    expect(t1).toBeLessThanOrEqual(121);
    await runner.handle({ type: "PAUSE", matchId: cfg.matchId });
    sched.advance(2000);
    expect(lastTick()).toBe(t1);
    await runner.handle({ type: "RESUME", matchId: cfg.matchId });
    await runner.handle({ type: "SET_SPEED", matchId: cfg.matchId, speed: 0.5 });
    sched.advance(1000);
    const t2 = lastTick();
    expect(t2 - t1).toBeGreaterThanOrEqual(25);
    expect(t2 - t1).toBeLessThanOrEqual(33);
    await runner.handle({ type: "CANCEL", matchId: cfg.matchId });
    sched.advance(1000);
    expect(lastTick()).toBe(t2);
  });

  it("別の試合IDへのメッセージは無視する", async () => {
    const cfg = npcConfig("npc_orion", "npc_orion", { seed: 4, durationSec: 10 });
    const sched = new FakeScheduler();
    const { messages, post } = collect();
    const runner = new WorkerMatchRunner(post, sched);
    await runner.handle({ type: "INIT", matchId: cfg.matchId, config: cfg });
    await runner.handle({ type: "RUN_FAST", matchId: "other" });
    sched.run();
    expect(messages.some((m) => m.type === "RESULT")).toBe(false);
    expect(runner.state).toBe("idle");
    runner.dispose();
  });

  it("中断すると以降のメッセージを送らず、結果も返さない", async () => {
    const cfg = npcConfig("npc_orion", "npc_vega", { seed: 2, durationSec: 60 });
    const sched = new FakeScheduler();
    const { messages, post } = collect();
    const runner = new WorkerMatchRunner(post, sched);
    await runner.handle({ type: "INIT", matchId: cfg.matchId, config: cfg });
    await runner.handle({ type: "RUN_FAST", matchId: cfg.matchId });
    sched.run(1); // 最初の高速チャンクだけ実行
    expect(messages.some((m) => m.type === "PROGRESS")).toBe(true);
    await runner.handle({ type: "CANCEL", matchId: cfg.matchId });
    const count = messages.length;
    sched.run();
    expect(messages.length).toBe(count);
    expect(messages.some((m) => m.type === "RESULT")).toBe(false);
    expect(runner.state).toBe("idle");
  });

  it("初期化に失敗するとERRORを返し、試合IDを添える", async () => {
    const cfg = npcConfig("npc_orion", "npc_vega", { seed: 2, durationSec: 10 });
    const broken = { ...cfg, mapId: "no_such_map" };
    const sched = new FakeScheduler();
    const { messages, post } = collect();
    const runner = new WorkerMatchRunner(post, sched);
    await runner.handle({ type: "INIT", matchId: cfg.matchId, config: broken });
    const err = messages.find((m) => m.type === "ERROR");
    expect(err).toBeDefined();
    expect(err?.matchId).toBe(cfg.matchId);
    expect(messages.some((m) => m.type === "READY")).toBe(false);
    runner.dispose();
  });
});
