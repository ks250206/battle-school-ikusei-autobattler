import { describe, expect, it } from "vite-plus/test";
import { MAPS } from "../../data/maps";
import { RULES } from "../../domain/match/rules";
import { TEAM_IDS } from "../../domain/match/types";
import { FORMATIONS } from "../../domain/team/tactics";
import { distance } from "../../shared/vec3";
import { buildArena, spawnSlots } from "../physics/arena";
import { StaticGeometry } from "../physics/staticGeometry";
import { buildNavGraph, computeEdgesFrom } from "./graph";

describe.each(MAPS.map((m) => [m.id]))("map %s", (mapId) => {
  const arena = buildArena(mapId);
  const geo = new StaticGeometry(arena.boxes);
  const graph = buildNavGraph(arena, geo);

  it("障害物は6〜10個で中心反転対称", () => {
    const obstacles = arena.boxes.filter((b) => b.kind === "obstacle");
    expect(obstacles.length).toBeGreaterThanOrEqual(6);
    expect(obstacles.length).toBeLessThanOrEqual(10);
    for (const o of obstacles) {
      const mirror = obstacles.find(
        (p) =>
          Math.abs(p.center[0] + o.center[0]) < 1e-9 &&
          Math.abs(p.center[1] + o.center[1]) < 1e-9 &&
          Math.abs(p.center[2] + o.center[2]) < 1e-9,
      );
      expect(mirror).toBeDefined();
    }
  });

  it("ノードは静的ジオメトリと重ならない", () => {
    expect(graph.nodes.length).toBeGreaterThan(100);
    for (const nd of graph.nodes) {
      expect(geo.pointInside(nd.pos, RULES.bodyRadius - 0.06)).toBe(false);
    }
  });

  it("各ゲートに2系統以上の通過準備ノードがある", () => {
    for (const team of TEAM_IDS) {
      const staging = graph.staging[team];
      expect(staging.length).toBeGreaterThanOrEqual(2);
      // 異なる障害物/面から最低2系統
      const boxes = new Set(staging.map((id) => graph.nodes[id]!.boxIndex));
      expect(boxes.size).toBeGreaterThanOrEqual(2);
    }
  });

  it("開始スロットから敵パネル・通過準備・自陣守備へ到達できる", () => {
    for (const team of TEAM_IDS) {
      for (const formation of FORMATIONS) {
        const slots = spawnSlots(team, formation);
        for (const s of slots) {
          expect(geo.pointInside(s.pos, RULES.bodyRadius - 0.06)).toBe(false);
          const edges = computeEdgesFrom(geo, graph.nodes, s.pos, s.normal);
          expect(edges.length).toBeGreaterThan(3);
          const f = graph.fields[team];
          for (const kind of ["panelA", "panelB", "stage", "defend"] as const) {
            const best = Math.min(...edges.map((e) => e.time + f[kind][e.to]!));
            expect(Number.isFinite(best)).toBe(true);
          }
        }
        for (let i = 0; i < slots.length; i++) {
          for (let j = i + 1; j < slots.length; j++) {
            expect(distance(slots[i]!.pos, slots[j]!.pos)).toBeGreaterThan(1.5);
          }
        }
      }
    }
  });

  it("目標フィールドは陣営間で対称", () => {
    const blue = graph.fields.blue.panelA;
    const red = graph.fields.red.panelA;
    const finiteBlue = Array.from(blue).filter(Number.isFinite).length;
    const finiteRed = Array.from(red).filter(Number.isFinite).length;
    expect(finiteBlue).toBe(finiteRed);
  });
});
