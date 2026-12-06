/// <reference lib="webworker" />
import type { MainToWorker, WorkerToMain } from "./protocol";
import { WorkerMatchRunner } from "./runner";

const ctx = self as unknown as DedicatedWorkerGlobalScope;

const runner = new WorkerMatchRunner((msg: WorkerToMain, transfer?: Transferable[]) => {
  ctx.postMessage(msg, transfer ?? []);
});

ctx.onmessage = (e: MessageEvent<MainToWorker>) => {
  void runner.handle(e.data);
};
