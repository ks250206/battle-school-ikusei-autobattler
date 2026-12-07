import * as THREE from "three";
import { beforeAll, describe, expect, it } from "vite-plus/test";
import { getNpcTeam, NPC_ATHLETES } from "../data/npcTeams";
import { buildMatchConfig, buildMatchTeam } from "../domain/match/config";
import type { MatchEvent, TeamId } from "../domain/match/types";
import { SIM_VERSION } from "../simulation/engine/match";
import { runMatchHeadless } from "../simulation/headless";
import { buildArena } from "../simulation/physics/arena";
import type { ReplayData } from "../simulation/replay/format";
import { AutoDirector, recommendedTimeScale, SLOW_MOTION_SCALE } from "./director";
import { createInterpFrame, sampleFrames } from "./interpolate";
import { eventsUpperBound, MatchVfx } from "./vfx";

const npcLookup = (id: string) => NPC_ATHLETES.find((a) => a.id === id);

async function replayFor(seed: number): Promise<ReplayData> {
  const config = buildMatchConfig({
    matchId: `render_test_${seed}`,
    seed,
    mapId: "lattice",
    simVersion: SIM_VERSION,
    blue: buildMatchTeam("blue", getNpcTeam("npc_orion").team, npcLookup),
    red: buildMatchTeam("red", getNpcTeam("npc_altair").team, npcLookup),
  });
  const { replay } = await runMatchHeadless(config, { recordReplay: true });
  return replay!;
}

function teamsOf(replay: ReplayData): TeamId[] {
  return replay.athleteIds.map((k) => (k.startsWith("red:") ? "red" : "blue"));
}

describe("recommendedTimeScale", () => {
  const events: MatchEvent[] = [
    { type: "disabled", tick: 100, athleteId: "blue:a", byId: "red:b" },
    { type: "gateCrossed", tick: 600, teamId: "blue", athleteId: "blue:a" },
    { type: "matchEnded", tick: 600, winner: "blue", reason: "gate", detail: "" },
  ];

  it("ゲート通過・試合終了の前後だけスローを推奨する", () => {
    expect(recommendedTimeScale(events, 100, false)).toBe(1);
    expect(recommendedTimeScale(events, 560, false)).toBe(1);
    expect(recommendedTimeScale(events, 575, false)).toBe(SLOW_MOTION_SCALE);
    expect(recommendedTimeScale(events, 600, false)).toBe(SLOW_MOTION_SCALE);
    expect(recommendedTimeScale(events, 655, false)).toBe(SLOW_MOTION_SCALE);
    expect(recommendedTimeScale(events, 700, false)).toBe(1);
  });

  it("動きを減らす設定では常に等速", () => {
    expect(recommendedTimeScale(events, 600, true)).toBe(1);
    expect(recommendedTimeScale([], 600, false)).toBe(1);
  });

  it("eventsUpperBound はティックを超える最初の添字を返す", () => {
    expect(eventsUpperBound(events, 0)).toBe(0);
    expect(eventsUpperBound(events, 100)).toBe(1);
    expect(eventsUpperBound(events, 599)).toBe(1);
    expect(eventsUpperBound(events, 600)).toBe(3);
  });
});

describe("自動中継とVFX（実際のリプレイ）", () => {
  let replay: ReplayData;
  let keyToIdx: Map<string, number>;

  beforeAll(async () => {
    // ゲート通過（なければ開門）が起きる試合を探す（シミュレーションは決定的なので毎回同じ結果）
    let fallback: ReplayData | null = null;
    for (let seed = 1; seed <= 12; seed++) {
      const r = await replayFor(seed);
      if (r.events.some((e) => e.type === "gateCrossed")) {
        replay = r;
        break;
      }
      if (!fallback && r.events.some((e) => e.type === "gateOpened")) fallback = r;
      replay = fallback ?? r;
    }
    keyToIdx = new Map(replay.athleteIds.map((k, i) => [k, i]));
  });

  it("試合全体を通して有限の構図を返し、開門・通過では対応するショットに切り替わる", () => {
    const arena = buildArena(replay.config.mapId);
    const teams = teamsOf(replay);
    const director = new AutoDirector(arena, teams);
    const frame = createInterpFrame(teams.length);
    const endTick = replay.frames[(replay.frameCount - 1) * (5 + teams.length * 12)]!;
    const opened = replay.events.find((e) => e.type === "gateOpened");
    const crossed = replay.events.find((e) => e.type === "gateCrossed");
    const labels = new Set<string>();
    let openLabel: string | null = null;
    let crossLabel: string | null = null;
    for (let tick = 0; tick <= endTick; tick += 1) {
      const has = sampleFrames(replay.frames, replay.frameCount, teams.length, tick, frame);
      director.update({
        frame,
        hasFrame: has,
        events: replay.events,
        displayTick: tick,
        keyToIdx,
        dtSec: 1 / 60,
        reduceMotion: false,
        aspect: 16 / 9,
      });
      expect(Number.isFinite(director.position.x + director.position.y + director.position.z)).toBe(true);
      expect(Number.isFinite(director.target.x + director.target.y + director.target.z)).toBe(true);
      labels.add(director.label ?? "");
      if (opened && tick === opened.tick + 30) openLabel = director.label;
      if (crossed && tick === Math.min(crossed.tick, endTick)) crossLabel = director.label;
    }
    expect(labels.has("BROADCAST")).toBe(true);
    if (opened) expect(["GATE OPEN FOCUS", "GATE CROSSING"]).toContain(openLabel);
    if (crossed) expect(crossLabel).toBe("GATE CROSSING");

    // 巻き戻し（シーク）しても破綻しない
    director.update({
      frame,
      hasFrame: sampleFrames(replay.frames, replay.frameCount, teams.length, 120, frame),
      events: replay.events,
      displayTick: 120,
      keyToIdx,
      dtSec: 1 / 60,
      reduceMotion: true,
      aspect: 1,
    });
    expect(director.position.toArray().every(Number.isFinite)).toBe(true);
  });

  it("VFX は表示ティックだけで決まり、前後どちらへシークしても同じ結果になる", () => {
    const arena = buildArena(replay.config.mapId);
    const teams = teamsOf(replay);
    const vfx = new MatchVfx(arena, teams);
    const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 400);
    camera.position.set(-58, -46, 30);
    const frame = createInterpFrame(teams.length);
    const snapshot = (tick: number) => {
      const has = sampleFrames(replay.frames, replay.frameCount, teams.length, tick, frame);
      vfx.update({
        frames: replay.frames,
        frameCount: replay.frameCount,
        interp: frame,
        hasFrame: has,
        events: replay.events,
        displayTick: tick,
        keyToIdx,
        showShots: true,
        reduceMotion: false,
        camera,
      });
      const parts: number[] = [];
      vfx.group.traverse((o) => {
        if (o instanceof THREE.InstancedMesh) {
          parts.push(o.count);
          for (let i = 0; i < o.count * 16; i++) parts.push(Math.round(o.instanceMatrix.array[i]! * 1000));
        } else if (o instanceof THREE.Points) {
          parts.push(o.geometry.drawRange.count);
        }
      });
      return parts.join(",");
    };
    const shot = replay.events.find((e) => e.type === "shot" && e.hitId !== null)!;
    const probe = shot.tick + 4;
    const forward = snapshot(probe);
    expect(forward).not.toBe(snapshot(0));
    // 先へ進めてから戻っても同じ
    snapshot(probe + 900);
    expect(snapshot(probe)).toBe(forward);
    snapshot(Math.max(0, probe - 600));
    expect(snapshot(probe)).toBe(forward);
    vfx.dispose();
  });
});
