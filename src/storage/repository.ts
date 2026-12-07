import type { IDBPDatabase } from "idb";
import { NPC_ATHLETES, NPC_TEAMS } from "../data/npcTeams";
import type { Athlete } from "../domain/athlete/types";
import { normalizeCareer } from "../domain/career/career";
import type { CareerState } from "../domain/career/types";
import type { LeagueSeason } from "../domain/team/league";
import type { TeamDefinition } from "../domain/team/types";
import {
  type AcademyDB,
  MATCH_RECORD_LIMIT,
  type MatchRecord,
  openAcademyDB,
  REPLAY_LIMIT,
  SCHEMA_VERSION,
  type StoredReplay,
} from "./db";
import { findDuplicateId, validateAthlete, validateCareer, validateSeason, validateTeamDefinition } from "./validate";

export const EXPORT_FORMAT = "zero-g-academy-save";
/** インポートの最大サイズ（バイト） */
export const MAX_IMPORT_BYTES = 30 * 1024 * 1024;

export type SaveEnvelope = Readonly<{
  format: typeof EXPORT_FORMAT;
  schemaVersion: number;
  exportedAt: string;
  careers: readonly CareerState[];
  athletes: readonly Athlete[];
  teams: readonly TeamDefinition[];
  leagueSeasons: readonly LeagueSeason[];
  matches: readonly MatchRecord[];
  replays?: readonly StoredReplay[];
  settings: Readonly<Record<string, unknown>>;
}>;

export type ImportSummary = Readonly<{
  careers: number;
  athletes: number;
  teams: number;
  leagueSeasons: number;
  matches: number;
  replays: number;
}>;

/** 保存失敗をユーザーに通知するためのエラー。 */
export class StorageError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "StorageError";
  }
}

function wrap<T>(label: string, p: Promise<T>): Promise<T> {
  return p.catch((e: unknown) => {
    const quota = e instanceof DOMException && e.name === "QuotaExceededError";
    throw new StorageError(
      quota
        ? `${label}：保存容量が不足しています。リプレイを削除するかバックアップを取ってください`
        : `${label}に失敗しました`,
      {
        cause: e,
      },
    );
  });
}

/** NPC（組み込み）データかどうか。保存・削除の対象外。 */
const NPC_ATHLETE_IDS = new Set(NPC_ATHLETES.map((a) => a.id));
const NPC_TEAM_IDS = new Set(NPC_TEAMS.map((t) => t.team.id));

export class Repository {
  private readonly getDB: () => Promise<IDBPDatabase<AcademyDB>>;

  constructor(getDB: () => Promise<IDBPDatabase<AcademyDB>> = () => openAcademyDB()) {
    this.getDB = getDB;
  }

  // ---- 育成 ----
  async listCareers(): Promise<CareerState[]> {
    const db = await this.getDB();
    const all = (await db.getAll("careers")).map(normalizeCareer);
    return all.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
  async getCareer(id: string): Promise<CareerState | undefined> {
    const raw = await (await this.getDB()).get("careers", id);
    return raw ? normalizeCareer(raw) : undefined;
  }
  async saveCareer(c: CareerState): Promise<void> {
    await wrap(
      "育成データの保存",
      this.getDB().then((db) => db.put("careers", c)),
    );
  }
  async deleteCareer(id: string): Promise<void> {
    await wrap(
      "育成データの削除",
      this.getDB().then((db) => db.delete("careers", id)),
    );
  }

  /**
   * 卒業登録：育成状態の更新と選手の登録を同一トランザクションで行う（二重登録防止）。
   */
  async graduate(career: CareerState, athlete: Athlete): Promise<void> {
    const db = await this.getDB();
    await wrap(
      "卒業登録",
      (async () => {
        const tx = db.transaction(["careers", "athletes"], "readwrite");
        const existing = await tx.objectStore("athletes").get(athlete.id);
        if (!existing) await tx.objectStore("athletes").put(athlete);
        await tx.objectStore("careers").put(career);
        await tx.done;
      })(),
    );
  }

  // ---- 選手 ----
  async listAthletes(): Promise<Athlete[]> {
    const db = await this.getDB();
    return (await db.getAll("athletes")).sort((a, b) => b.registeredAt.localeCompare(a.registeredAt));
  }
  /** 登録選手＋NPC選手 */
  async allAthletes(): Promise<Athlete[]> {
    return [...(await this.listAthletes()), ...NPC_ATHLETES];
  }
  async getAthlete(id: string): Promise<Athlete | undefined> {
    const npc = NPC_ATHLETES.find((a) => a.id === id);
    if (npc) return npc;
    return (await this.getDB()).get("athletes", id);
  }
  async deleteAthlete(id: string): Promise<void> {
    if (NPC_ATHLETE_IDS.has(id)) throw new StorageError("NPC選手は削除できません");
    const teams = await this.listTeams();
    const using = teams.filter((t) => t.members.some((m) => m.athleteId === id));
    if (using.length > 0) throw new StorageError(`チーム「${using[0]!.name}」で使用中のため削除できません`);
    await wrap(
      "選手の削除",
      this.getDB().then((db) => db.delete("athletes", id)),
    );
  }

  // ---- チーム ----
  async listTeams(): Promise<TeamDefinition[]> {
    const db = await this.getDB();
    return (await db.getAll("teams")).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
  async allTeams(): Promise<TeamDefinition[]> {
    return [...(await this.listTeams()), ...NPC_TEAMS.map((t) => t.team)];
  }
  async getTeam(id: string): Promise<TeamDefinition | undefined> {
    const npc = NPC_TEAMS.find((t) => t.team.id === id);
    if (npc) return npc.team;
    return (await this.getDB()).get("teams", id);
  }
  async saveTeam(t: TeamDefinition): Promise<void> {
    if (NPC_TEAM_IDS.has(t.id)) throw new StorageError("NPCチームは上書きできません");
    const known = new Set((await this.allAthletes()).map((a) => a.id));
    const v = validateTeamDefinition(t, known);
    if (!v.ok) throw new StorageError(v.error);
    await wrap(
      "チームの保存",
      this.getDB().then((db) => db.put("teams", v.value)),
    );
  }
  async deleteTeam(id: string): Promise<void> {
    await wrap(
      "チームの削除",
      this.getDB().then((db) => db.delete("teams", id)),
    );
  }

  // ---- リーグ ----
  async listSeasons(): Promise<LeagueSeason[]> {
    const db = await this.getDB();
    return (await db.getAll("leagueSeasons")).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
  async getSeason(id: string): Promise<LeagueSeason | undefined> {
    return (await this.getDB()).get("leagueSeasons", id);
  }
  async saveSeason(s: LeagueSeason): Promise<void> {
    await wrap(
      "リーグの保存",
      this.getDB().then((db) => db.put("leagueSeasons", s)),
    );
  }
  async deleteSeason(id: string): Promise<void> {
    await wrap(
      "リーグの削除",
      this.getDB().then((db) => db.delete("leagueSeasons", id)),
    );
  }

  // ---- 試合記録・リプレイ ----
  async saveMatch(record: MatchRecord): Promise<void> {
    const db = await this.getDB();
    await wrap(
      "試合記録の保存",
      (async () => {
        await db.put("matches", record);
        const count = await db.count("matches");
        if (count > MATCH_RECORD_LIMIT) {
          const keys = await db.getAllKeysFromIndex("matches", "byCreated", null, count - MATCH_RECORD_LIMIT);
          const tx = db.transaction("matches", "readwrite");
          for (const k of keys) await tx.store.delete(k);
          await tx.done;
        }
      })(),
    );
  }
  async listMatches(limit = 50): Promise<MatchRecord[]> {
    const db = await this.getDB();
    const all = await db.getAllFromIndex("matches", "byCreated");
    return all.reverse().slice(0, limit);
  }
  async getMatch(id: string): Promise<MatchRecord | undefined> {
    return (await this.getDB()).get("matches", id);
  }

  /** リプレイを保存（上限を超えた古いものから削除）。 */
  async saveReplay(r: StoredReplay): Promise<{ removed: number }> {
    const db = await this.getDB();
    return wrap(
      "リプレイの保存",
      (async () => {
        const tx = db.transaction(["replays", "matches"], "readwrite");
        await tx.objectStore("replays").put(r);
        const m = await tx.objectStore("matches").get(r.id);
        if (m) await tx.objectStore("matches").put({ ...m, hasReplay: true });
        const keys = await tx.objectStore("replays").index("byCreated").getAllKeys();
        const excess = keys.length - REPLAY_LIMIT;
        let removed = 0;
        for (let i = 0; i < excess; i++) {
          const k = keys[i]!;
          if (k === r.id) continue;
          await tx.objectStore("replays").delete(k);
          const mk = await tx.objectStore("matches").get(k);
          if (mk) await tx.objectStore("matches").put({ ...mk, hasReplay: false });
          removed++;
        }
        await tx.done;
        return { removed };
      })(),
    );
  }
  async listReplays(): Promise<Omit<StoredReplay, "replay">[]> {
    const db = await this.getDB();
    const all = await db.getAllFromIndex("replays", "byCreated");
    return all.reverse().map(({ id, createdAt, title }) => ({ id, createdAt, title }));
  }
  async getReplay(id: string): Promise<StoredReplay | undefined> {
    return (await this.getDB()).get("replays", id);
  }
  async deleteReplay(id: string): Promise<void> {
    const db = await this.getDB();
    await wrap(
      "リプレイの削除",
      (async () => {
        const tx = db.transaction(["replays", "matches"], "readwrite");
        await tx.objectStore("replays").delete(id);
        const m = await tx.objectStore("matches").get(id);
        if (m) await tx.objectStore("matches").put({ ...m, hasReplay: false });
        await tx.done;
      })(),
    );
  }

  // ---- 設定 ----
  async getSetting<T>(key: string): Promise<T | undefined> {
    const rec = await (await this.getDB()).get("settings", key);
    return rec?.value as T | undefined;
  }
  async setSetting(key: string, value: unknown): Promise<void> {
    await wrap(
      "設定の保存",
      this.getDB().then((db) => db.put("settings", { key, value })),
    );
  }

  // ---- バックアップ ----
  async exportAll(includeReplays: boolean, now: string): Promise<SaveEnvelope> {
    const db = await this.getDB();
    const settingsRecs = await db.getAll("settings");
    return {
      format: EXPORT_FORMAT,
      schemaVersion: SCHEMA_VERSION,
      exportedAt: now,
      careers: await db.getAll("careers"),
      athletes: await db.getAll("athletes"),
      teams: await db.getAll("teams"),
      leagueSeasons: await db.getAll("leagueSeasons"),
      matches: await db.getAll("matches"),
      replays: includeReplays ? await db.getAll("replays") : undefined,
      settings: Object.fromEntries(settingsRecs.map((r) => [r.key, r.value])),
    };
  }

  /** JSON文字列を検証して取り込む。検証に失敗した場合は何も書き込まない。 */
  async importJson(text: string, mode: "merge" | "replace"): Promise<ImportSummary> {
    if (text.length > MAX_IMPORT_BYTES) throw new StorageError("ファイルが大きすぎます");
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new StorageError("JSONとして読み込めません");
    }
    const env = parseEnvelope(parsed);
    const db = await this.getDB();
    await wrap(
      "インポート",
      (async () => {
        const stores = ["careers", "athletes", "teams", "leagueSeasons", "matches", "replays", "settings"] as const;
        const tx = db.transaction([...stores], "readwrite");
        if (mode === "replace") for (const s of stores) await tx.objectStore(s).clear();
        for (const c of env.careers) await tx.objectStore("careers").put(c);
        for (const a of env.athletes) await tx.objectStore("athletes").put(a);
        for (const t of env.teams) await tx.objectStore("teams").put(t);
        for (const s of env.leagueSeasons) await tx.objectStore("leagueSeasons").put(s);
        for (const m of env.matches) await tx.objectStore("matches").put(m);
        for (const r of env.replays ?? []) await tx.objectStore("replays").put(r);
        for (const [key, value] of Object.entries(env.settings)) await tx.objectStore("settings").put({ key, value });
        await tx.done;
      })(),
    );
    return {
      careers: env.careers.length,
      athletes: env.athletes.length,
      teams: env.teams.length,
      leagueSeasons: env.leagueSeasons.length,
      matches: env.matches.length,
      replays: env.replays?.length ?? 0,
    };
  }

  async clearAll(): Promise<void> {
    const db = await this.getDB();
    const stores = ["careers", "athletes", "teams", "leagueSeasons", "matches", "replays", "settings"] as const;
    const tx = db.transaction([...stores], "readwrite");
    for (const s of stores) await tx.objectStore(s).clear();
    await tx.done;
  }
}

/** エクスポートデータの検証（型・範囲・ID重複・参照整合性・スキーマ移行）。 */
export function parseEnvelope(raw: unknown): SaveEnvelope {
  if (typeof raw !== "object" || raw === null) throw new StorageError("バックアップ形式ではありません");
  const env = raw as Record<string, unknown>;
  if (env.format !== EXPORT_FORMAT) throw new StorageError("ZERO-G ACADEMY のバックアップではありません");
  const version = env.schemaVersion;
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1)
    throw new StorageError("スキーマバージョンが不正です");
  if (version > SCHEMA_VERSION) throw new StorageError("新しいバージョンのアプリで作成されたバックアップです");
  const arr = (k: string): unknown[] => {
    const v = env[k];
    if (v === undefined) return [];
    if (!Array.isArray(v)) throw new StorageError(`${k} が配列ではありません`);
    return v;
  };
  const athletes = arr("athletes").map((a) => {
    const r = validateAthlete(a);
    if (!r.ok) throw new StorageError(r.error);
    return r.value;
  });
  const dupA = findDuplicateId(athletes);
  if (dupA) throw new StorageError(`選手IDが重複しています（${dupA}）`);
  if (athletes.some((a) => NPC_ATHLETE_IDS.has(a.id))) throw new StorageError("NPC選手と同じIDの選手が含まれています");
  const known = new Set([...athletes.map((a) => a.id), ...NPC_ATHLETE_IDS]);
  const teams = arr("teams").map((t) => {
    const r = validateTeamDefinition(t, known);
    if (!r.ok) throw new StorageError(r.error);
    return r.value;
  });
  const dupT = findDuplicateId(teams);
  if (dupT) throw new StorageError(`チームIDが重複しています（${dupT}）`);
  const careers = arr("careers").map((c) => {
    const r = validateCareer(c);
    if (!r.ok) throw new StorageError(r.error);
    return r.value;
  });
  const dupC = findDuplicateId(careers);
  if (dupC) throw new StorageError(`育成IDが重複しています（${dupC}）`);
  const leagueSeasons = arr("leagueSeasons").map((s) => {
    const r = validateSeason(s);
    if (!r.ok) throw new StorageError(r.error);
    return r.value;
  });
  const matches = arr("matches").filter(
    (m): m is MatchRecord => typeof m === "object" && m !== null && typeof (m as { id?: unknown }).id === "string",
  );
  const replays =
    env.replays === undefined
      ? undefined
      : arr("replays").filter(
          (r): r is StoredReplay =>
            typeof r === "object" && r !== null && typeof (r as { id?: unknown }).id === "string" && "replay" in r,
        );
  const settings =
    typeof env.settings === "object" && env.settings !== null ? (env.settings as Record<string, unknown>) : {};
  // スキーマ移行：v1 のバックアップにはリプレイがない（そのまま取り込める）
  return {
    format: EXPORT_FORMAT,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: typeof env.exportedAt === "string" ? env.exportedAt : "",
    careers,
    athletes,
    teams,
    leagueSeasons,
    matches,
    replays: replays?.map(reviveReplay),
    settings,
  };
}

/** JSON化された Int16Array を復元する。 */
function reviveReplay(r: StoredReplay): StoredReplay {
  const frames = r.replay.frames as unknown;
  if (frames instanceof Int16Array) return r;
  const values = Array.isArray(frames) ? frames : Object.values(frames as Record<string, number>);
  return { ...r, replay: { ...r.replay, frames: Int16Array.from(values as number[]) } };
}

/** エクスポート用のJSON文字列（Int16Array を配列化）。 */
export function envelopeToJson(env: SaveEnvelope): string {
  return JSON.stringify(env, (_k, v: unknown) => (v instanceof Int16Array ? Array.from(v) : v));
}

export const repository = new Repository();
