import { type DBSchema, type IDBPDatabase, type IDBPTransaction, openDB, type StoreNames } from "idb";
import type { Athlete } from "../domain/athlete/types";
import type { CareerState } from "../domain/career/types";
import type { MatchResult } from "../domain/match/types";
import type { LeagueSeason } from "../domain/team/league";
import type { TeamDefinition } from "../domain/team/types";
import type { ReplayData } from "../simulation/replay/format";

export const DB_NAME = "zero-g-academy";
/** IndexedDB のスキーマバージョン。ストア追加・変換時に上げ、MIGRATIONS に処理を追加する。 */
export const SCHEMA_VERSION = 2;
/** 保存するリプレイの上限件数 */
export const REPLAY_LIMIT = 20;
/** 試合記録の保存上限件数 */
export const MATCH_RECORD_LIMIT = 300;

export type MatchContext =
  | { kind: "friendly" }
  | { kind: "career"; careerId: string; playerKey: string }
  | { kind: "league"; seasonId: string; fixtureId: string };

/** 試合記録（イベント列・判断ログを除いた要約）。 */
export type MatchRecord = Readonly<{
  id: string;
  createdAt: string;
  context: MatchContext;
  blueName: string;
  redName: string;
  result: Omit<MatchResult, "events" | "decisions">;
  hasReplay: boolean;
}>;

export type StoredReplay = Readonly<{
  id: string;
  createdAt: string;
  title: string;
  replay: ReplayData;
}>;

export type SettingsRecord = Readonly<{ key: string; value: unknown }>;

export interface AcademyDB extends DBSchema {
  careers: { key: string; value: CareerState; indexes: { byUpdated: string } };
  athletes: { key: string; value: Athlete };
  teams: { key: string; value: TeamDefinition };
  leagueSeasons: { key: string; value: LeagueSeason };
  matches: { key: string; value: MatchRecord; indexes: { byCreated: string } };
  replays: { key: string; value: StoredReplay; indexes: { byCreated: string } };
  settings: { key: string; value: SettingsRecord };
}

type Migration = (
  db: IDBPDatabase<AcademyDB>,
  tx: IDBPTransaction<AcademyDB, StoreNames<AcademyDB>[], "versionchange">,
) => void;

/** バージョンごとのマイグレーション（oldVersion < v のものを順に適用）。 */
const MIGRATIONS: Readonly<Record<number, Migration>> = {
  1: (db) => {
    db.createObjectStore("careers", { keyPath: "id" }).createIndex("byUpdated", "updatedAt");
    db.createObjectStore("athletes", { keyPath: "id" });
    db.createObjectStore("teams", { keyPath: "id" });
    db.createObjectStore("leagueSeasons", { keyPath: "id" });
    db.createObjectStore("matches", { keyPath: "id" }).createIndex("byCreated", "createdAt");
    db.createObjectStore("settings", { keyPath: "key" });
  },
  2: (db) => {
    // v2: リプレイを試合記録から分離して件数上限で管理
    db.createObjectStore("replays", { keyPath: "id" }).createIndex("byCreated", "createdAt");
  },
};

let dbPromise: Promise<IDBPDatabase<AcademyDB>> | null = null;

export function openAcademyDB(name = DB_NAME): Promise<IDBPDatabase<AcademyDB>> {
  if (name !== DB_NAME) return open(name);
  dbPromise ??= open(name);
  return dbPromise;
}

function open(name: string): Promise<IDBPDatabase<AcademyDB>> {
  return openDB<AcademyDB>(name, SCHEMA_VERSION, {
    upgrade(db, oldVersion, _newVersion, tx) {
      for (let v = oldVersion + 1; v <= SCHEMA_VERSION; v++) MIGRATIONS[v]?.(db, tx);
    },
    blocked() {
      // 古いタブが開いている
      console.warn("データベースの更新が他のタブにより保留されています");
    },
  });
}

/** テスト用：接続キャッシュを破棄する。 */
export function resetDBConnection(): void {
  dbPromise = null;
}
