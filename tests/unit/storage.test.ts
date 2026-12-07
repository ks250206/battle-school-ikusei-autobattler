import "fake-indexeddb/auto";
import { openDB } from "idb";
import { describe, expect, it } from "vite-plus/test";
import { NPC_TEAMS } from "../../src/data/npcTeams";
import { applyCareerCommand, createCareer, toRegisteredAthlete } from "../../src/domain/career/career";
import type { CareerState } from "../../src/domain/career/types";
import type { TeamDefinition } from "../../src/domain/team/types";
import { openAcademyDB, REPLAY_LIMIT, SCHEMA_VERSION } from "../../src/storage/db";
import { envelopeToJson, Repository, StorageError } from "../../src/storage/repository";

const NOW = "2026-12-06T00:00:00.000Z";
let dbSeq = 0;

function freshRepo(): { repo: Repository; name: string } {
  const name = `test-db-${++dbSeq}-${Math.random()}`;
  return { repo: new Repository(() => openAcademyDB(name)), name };
}

function career(seed = 1): CareerState {
  return createCareer({
    id: `career_${seed}`,
    seed,
    name: "保存 テスト",
    aptitude: "mover",
    appearance: { hue: 120, visor: "slit", build: "slim" },
    dominantHand: "left",
    personality: { aggression: 60, caution: 40, cooperation: 70, autonomy: 30 },
    now: NOW,
  });
}

function graduatedAthlete(seed = 1) {
  return toRegisteredAthlete({ ...career(seed), phase: "registered" }, NOW);
}

describe("保存（IndexedDB）", () => {
  it("育成の自動保存から復帰できる", async () => {
    const { repo } = freshRepo();
    let c = career();
    const r = applyCareerCommand(c, { type: "act", action: "shooting" }, { now: NOW });
    if (!r.ok) throw new Error(r.error);
    c = r.state;
    await repo.saveCareer(c);
    const loaded = await repo.getCareer(c.id);
    expect(loaded).toEqual(c);
    // 復帰した状態から続けても同じ結果になる
    const a = applyCareerCommand(c, { type: "act", action: "rest" }, { now: NOW });
    const b = applyCareerCommand(loaded!, { type: "act", action: "rest" }, { now: NOW });
    expect(a).toEqual(b);
  });

  it("卒業登録は冪等（同じ選手を二重登録しない）", async () => {
    const { repo } = freshRepo();
    const c = { ...career(), phase: "registered" as const };
    const athlete = toRegisteredAthlete(c, NOW);
    await repo.graduate(c, athlete);
    await repo.graduate(c, { ...athlete, name: "上書きされない" });
    const list = await repo.listAthletes();
    expect(list).toHaveLength(1);
    expect(list[0]!.name).toBe(athlete.name);
  });

  it("チーム保存は参照整合性を検査する", async () => {
    const { repo } = freshRepo();
    const base = NPC_TEAMS[0]!.team;
    const team: TeamDefinition = { ...base, id: "user_team", origin: "user" };
    await repo.saveTeam(team);
    expect((await repo.listTeams()).map((t) => t.id)).toEqual(["user_team"]);
    const broken: TeamDefinition = {
      ...team,
      id: "broken",
      members: team.members.map((m, i) => (i === 0 ? { ...m, athleteId: "nobody" } : m)),
    };
    await expect(repo.saveTeam(broken)).rejects.toBeInstanceOf(StorageError);
    await expect(repo.saveTeam(base)).rejects.toBeInstanceOf(StorageError);
  });

  it("リプレイは上限件数を超えると古いものから削除される", async () => {
    const { repo } = freshRepo();
    for (let i = 0; i < REPLAY_LIMIT + 3; i++) {
      await repo.saveReplay({
        id: `r${i}`,
        createdAt: `2026-12-06T00:00:${String(i).padStart(2, "0")}.000Z`,
        title: `replay ${i}`,
        replay: {
          version: 1,
          config: {} as never,
          athleteIds: [],
          snapshotInterval: 3,
          frames: new Int16Array(4),
          frameCount: 0,
          events: [],
          result: null,
        },
      });
    }
    const list = await repo.listReplays();
    expect(list).toHaveLength(REPLAY_LIMIT);
    expect(list.some((r) => r.id === "r0")).toBe(false);
    expect(list[0]!.id).toBe(`r${REPLAY_LIMIT + 2}`);
  });

  it("エクスポートしたデータを別のDBへ復元できる", async () => {
    const { repo } = freshRepo();
    const athlete = graduatedAthlete(3);
    await repo.graduate({ ...career(3), phase: "registered" }, athlete);
    await repo.saveCareer(career(4));
    await repo.setSetting("display", { quality: "low" });
    await repo.saveReplay({
      id: "rep",
      createdAt: NOW,
      title: "t",
      replay: {
        version: 1,
        config: {} as never,
        athleteIds: [],
        snapshotInterval: 3,
        frames: Int16Array.from([1, -2, 3]),
        frameCount: 0,
        events: [],
        result: null,
      },
    });
    const json = envelopeToJson(await repo.exportAll(true, NOW));
    const other = freshRepo().repo;
    const summary = await other.importJson(json, "replace");
    expect(summary.athletes).toBe(1);
    expect(summary.careers).toBe(2);
    expect(await other.getAthlete(athlete.id)).toEqual(athlete);
    expect(await other.getSetting("display")).toEqual({ quality: "low" });
    const rep = await other.getReplay("rep");
    expect(rep!.replay.frames).toBeInstanceOf(Int16Array);
    expect(Array.from(rep!.replay.frames)).toEqual([1, -2, 3]);
  });

  it("破損・不正な入力は拒否し、何も書き込まない", async () => {
    const { repo } = freshRepo();
    await expect(repo.importJson("{not json", "merge")).rejects.toThrow("JSON");
    await expect(repo.importJson(JSON.stringify({ format: "other" }), "merge")).rejects.toThrow();
    const athlete = graduatedAthlete(5);
    const bad = {
      format: "zero-g-academy-save",
      schemaVersion: SCHEMA_VERSION,
      athletes: [athlete, { ...athlete, stats: { ...athlete.stats, aim: 999 } }],
    };
    await expect(repo.importJson(JSON.stringify(bad), "merge")).rejects.toThrow();
    const dup = { format: "zero-g-academy-save", schemaVersion: SCHEMA_VERSION, athletes: [athlete, athlete] };
    await expect(repo.importJson(JSON.stringify(dup), "merge")).rejects.toThrow("重複");
    const future = { format: "zero-g-academy-save", schemaVersion: SCHEMA_VERSION + 1 };
    await expect(repo.importJson(JSON.stringify(future), "merge")).rejects.toThrow("新しいバージョン");
    const badEpithet = {
      format: "zero-g-academy-save",
      schemaVersion: SCHEMA_VERSION,
      athletes: [{ ...athlete, profile: { ...athlete.profile, epithet: { bad: true } } }],
    };
    await expect(repo.importJson(JSON.stringify(badEpithet), "merge")).rejects.toThrow("称号");
    expect(await repo.listAthletes()).toHaveLength(0);
  });

  it("旧スキーマ(v1)のDBを開くとマイグレーションされる", async () => {
    const name = `legacy-${Math.random()}`;
    const v1 = await openDB(name, 1, {
      upgrade(db) {
        db.createObjectStore("careers", { keyPath: "id" }).createIndex("byUpdated", "updatedAt");
        db.createObjectStore("athletes", { keyPath: "id" });
        db.createObjectStore("teams", { keyPath: "id" });
        db.createObjectStore("leagueSeasons", { keyPath: "id" });
        db.createObjectStore("matches", { keyPath: "id" }).createIndex("byCreated", "createdAt");
        db.createObjectStore("settings", { keyPath: "key" });
      },
    });
    const athlete = graduatedAthlete(8);
    await v1.put("athletes", athlete);
    v1.close();
    const repo = new Repository(() => openAcademyDB(name));
    expect(await repo.getAthlete(athlete.id)).toEqual(athlete);
    expect(await repo.listReplays()).toEqual([]);
  });
});
