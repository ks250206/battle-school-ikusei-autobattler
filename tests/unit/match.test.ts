import { beforeAll, describe, expect, it } from "vite-plus/test";
import { RULES, secToTicks } from "../../src/domain/match/rules";
import type { MatchEvent, MatchResult } from "../../src/domain/match/types";
import { coordinateTeam } from "../../src/simulation/ai/coordinator";
import { eyePos, perceive } from "../../src/simulation/ai/perception";
import { MatchSimulation } from "../../src/simulation/engine/match";
import { runMatchHeadless } from "../../src/simulation/headless";
import { initPhysics } from "../../src/simulation/physics/rapierWorld";
import { decodeFrame } from "../../src/simulation/replay/format";
import { npcConfig } from "./fixtures";

beforeAll(async () => {
  await initPhysics();
});

function eventsOf<T extends MatchEvent["type"]>(r: MatchResult, type: T): Extract<MatchEvent, { type: T }>[] {
  return r.events.filter((e): e is Extract<MatchEvent, { type: T }> => e.type === type);
}

describe("決定性", () => {
  it("同じシード・同じ入力なら同じ結果になる", async () => {
    const cfg = npcConfig("npc_orion", "npc_vega", { seed: 7, durationSec: 60 });
    const a = await runMatchHeadless(cfg);
    const b = await runMatchHeadless(cfg);
    expect(a.hash).toBe(b.hash);
    expect(a.result.winner).toBe(b.result.winner);
    expect(a.result.events.length).toBe(b.result.events.length);
  });

  it("シードが違えば展開が変わる", async () => {
    const a = await runMatchHeadless(npcConfig("npc_orion", "npc_vega", { seed: 1, durationSec: 40 }));
    const b = await runMatchHeadless(npcConfig("npc_orion", "npc_vega", { seed: 2, durationSec: 40 }));
    expect(a.hash).not.toBe(b.hash);
  });

  it("リプレイ記録の有無で結果が変わらない", async () => {
    const cfg = npcConfig("npc_sirius", "npc_altair", { seed: 3, durationSec: 45 });
    const a = await runMatchHeadless(cfg, { recordReplay: true });
    const b = await runMatchHeadless(cfg, { recordReplay: false });
    expect(a.hash).toBe(b.hash);
    expect(a.replay).not.toBeNull();
    const last = decodeFrame(a.replay!.frames, a.replay!.frameCount - 1, 16);
    expect(last.tick).toBe(Math.round(a.result.durationSec * RULES.tickRate));
  });
});

describe("試合ルール", () => {
  it("時間切れは制限時間で終わり、判定理由を持つ", async () => {
    const { result } = await runMatchHeadless(npcConfig("npc_orion", "npc_orion", { seed: 11, durationSec: 4 }));
    expect(result.reason).toBe("timeout");
    expect(result.durationSec).toBeCloseTo(4, 1);
    expect(result.detail.length).toBeGreaterThan(0);
  });

  const seeds = [1, 2, 3, 4];
  const maps = ["lattice", "pillars", "bulwark"];
  const cases = seeds.flatMap((seed) => maps.map((mapId) => ({ seed, mapId })));

  it.each(cases)("ゲートの起動・開放・通過が規則どおり（seed=$seed map=$mapId）", async ({ seed, mapId }) => {
    const { result } = await runMatchHeadless(npcConfig("npc_orion", "npc_altair", { seed, mapId }));
    const activationTicks = secToTicks(RULES.activationSec);
    const openTicks = secToTicks(RULES.openSec);
    const opened = eventsOf(result, "gateOpened");
    for (const o of opened) {
      // 同じ2人が3秒間継続して操作した後にのみ開く
      const start = eventsOf(result, "activationStarted")
        .filter((s) => s.teamId === o.teamId && s.tick <= o.tick)
        .at(-1);
      expect(start).toBeDefined();
      expect(start!.operatorIds).toEqual(o.operatorIds);
      expect(o.tick - start!.tick).toBe(activationTicks - 1);
      const interrupted = eventsOf(result, "activationInterrupted").some(
        (i) => i.teamId === o.teamId && i.tick > start!.tick && i.tick < o.tick,
      );
      expect(interrupted).toBe(false);
    }
    for (const c of eventsOf(result, "gateCrossed")) {
      // 開放中のみ通過でき、起動者は通過者になれない
      const o = opened.filter((x) => x.teamId === c.teamId && x.tick < c.tick).at(-1);
      expect(o).toBeDefined();
      expect(c.tick - o!.tick).toBeLessThanOrEqual(openTicks);
      expect(o!.operatorIds).not.toContain(c.athleteId);
    }
    if (result.reason === "gate") {
      const crossed = eventsOf(result, "gateCrossed");
      expect(crossed.length).toBeGreaterThan(0);
      expect(result.winner).toBe(crossed.at(-1)!.teamId);
    }
    if (result.reason === "elimination") {
      const loser = result.winner === "blue" ? "red" : "blue";
      expect(result.teamStats[loser].activeAtEnd).toBe(0);
    }
    // 終了イベントは1回だけ
    expect(eventsOf(result, "matchEnded")).toHaveLength(1);
  });

  it("胴体ロックで行動不能になった選手はその後撃たない", async () => {
    const { result } = await runMatchHeadless(npcConfig("npc_vega", "npc_orion", { seed: 5 }));
    const disabledAt = new Map<string, number>();
    for (const d of eventsOf(result, "disabled")) disabledAt.set(d.athleteId, d.tick);
    for (const s of eventsOf(result, "shot")) {
      const t = disabledAt.get(s.shooterId);
      if (t !== undefined) expect(s.tick).toBeLessThanOrEqual(t);
    }
  });
});

describe("知覚", () => {
  it("障害物に遮られた敵は観測できない", () => {
    const sim = new MatchSimulation(npcConfig("npc_orion", "npc_orion", { seed: 1, durationSec: 10 }), {
      recordFrames: false,
    });
    try {
      const obstacle = sim.arena.boxes.find((b) => b.kind === "obstacle" && b.half[0] > 0.8)!;
      const observer = sim.athletes[0]!;
      const target = sim.athletes.find((x) => x.team !== observer.team)!;
      const c = obstacle.center;
      const offset = obstacle.half[0] + 2;
      observer.pos[0] = c[0] - offset;
      observer.pos[1] = c[1];
      observer.pos[2] = c[2] - 0.45;
      observer.up[0] = 0;
      observer.up[1] = 0;
      observer.up[2] = 1;
      observer.facing[0] = 1;
      observer.facing[1] = 0;
      observer.facing[2] = 0;
      target.pos[0] = c[0] + offset;
      target.pos[1] = c[1];
      target.pos[2] = c[2];
      observer.pending.length = 0;
      expect(sim.geo.lineOfSight(eyePos(observer), target.pos)).toBe(false);
      perceive(sim, observer);
      expect(observer.pending.some((p) => p.idx === target.idx)).toBe(false);

      // 遮蔽物の手前に出れば観測できる（反応遅延の後に記憶へ入る）
      target.pos[0] = observer.pos[0] - 3;
      target.pos[1] = observer.pos[1] + 1;
      expect(sim.geo.lineOfSight(eyePos(observer), target.pos)).toBe(true);
      perceive(sim, observer);
      const seen = observer.pending.find((p) => p.idx === target.idx);
      expect(seen).toBeDefined();
      expect(seen!.availableAt).toBeGreaterThan(sim.tick);
    } finally {
      sim.free();
    }
  });
});

describe("チーム協調", () => {
  it("パネル担当が行動不能になると再割当される", () => {
    const sim = new MatchSimulation(npcConfig("npc_altair", "npc_orion", { seed: 2, durationSec: 60 }), {
      recordFrames: false,
    });
    try {
      // 担当が決まるまで進める
      let guard = 0;
      while (sim.teams.blue.tasks.panelA < 0 && guard++ < 600) sim.step();
      const team = sim.teams.blue;
      const assigned = team.tasks.panelA;
      expect(assigned).toBeGreaterThanOrEqual(0);
      const before = team.reassignments;
      sim.athletes[assigned]!.locks |= 16; // 胴体ロック
      sim.athletes[assigned]!.loco = { type: "disabled" };
      team.nextAssignTick = sim.tick;
      coordinateTeam(sim, team);
      expect(team.tasks.panelA).not.toBe(assigned);
      expect(team.reassignments).toBeGreaterThan(before);
      const ev = sim.allEvents.filter((e) => e.type === "assignment" && e.task === "panelA").at(-1);
      expect(ev && ev.type === "assignment" ? ev.reason : "").toBe("担当が胴体ロック");
    } finally {
      sim.free();
    }
  });
});
