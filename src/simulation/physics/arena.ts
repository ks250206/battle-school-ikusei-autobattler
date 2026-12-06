import { getMap, type MapDef } from "../../data/maps";
import { RULES } from "../../domain/match/rules";
import type { PanelId, TeamId } from "../../domain/match/types";
import type { FormationTemplate } from "../../domain/team/tactics";
import type { Vec3 } from "../../shared/vec3";

export type BoxKind = "wall" | "endWall" | "pocket" | "membrane" | "obstacle";

export type ArenaBox = Readonly<{
  id: string;
  kind: BoxKind;
  center: Vec3;
  half: Vec3;
  /** membrane / pocket の場合、どちらの陣営のゲートか */
  gateTeam: TeamId | null;
  /** 把持・アンカーノード配置が可能か */
  anchorable: boolean;
}>;

export type PanelGeometry = Readonly<{
  id: PanelId;
  /** 壁面上のパネル中心 */
  point: Vec3;
  /** コート内側を向く法線 */
  normal: Vec3;
  /** パネル操作時の選手中心位置 */
  standPos: Vec3;
}>;

export type GateGeometry = Readonly<{
  /** このゲートを守る陣営 */
  teamId: TeamId;
  /** ゲート面のX座標（±30） */
  planeX: number;
  /** コートからポケットへ向かうX方向 */
  inward: 1 | -1;
  center: Vec3;
  /** 通過時の到達目標（ポケット内部） */
  target: Vec3;
  halfSize: number;
  panels: Readonly<Record<PanelId, PanelGeometry>>;
}>;

export type Arena = Readonly<{
  map: MapDef;
  boxes: readonly ArenaBox[];
  gates: Readonly<Record<TeamId, GateGeometry>>;
  halfExtents: Vec3;
}>;

const HX = RULES.court.x / 2;
const HY = RULES.court.y / 2;
const HZ = RULES.court.z / 2;
const G = RULES.gateHalfSize;
const POCKET = RULES.gatePocketDepth;
const T = 1; // 壁の厚さ

function box(
  id: string,
  kind: BoxKind,
  center: Vec3,
  half: Vec3,
  anchorable: boolean,
  gateTeam: TeamId | null = null,
): ArenaBox {
  return { id, kind, center, half, anchorable, gateTeam };
}

function endWallBoxes(sign: 1 | -1, team: TeamId): ArenaBox[] {
  const cx = sign * (HX + T / 2);
  const outer = Math.max(HY, HZ) + T;
  const span = (outer - G) / 2;
  const mid = G + span;
  return [
    box(`end_${team}_ypos`, "endWall", [cx, mid, 0], [T / 2, span, outer], true),
    box(`end_${team}_yneg`, "endWall", [cx, -mid, 0], [T / 2, span, outer], true),
    box(`end_${team}_zpos`, "endWall", [cx, 0, mid], [T / 2, G, span], true),
    box(`end_${team}_zneg`, "endWall", [cx, 0, -mid], [T / 2, G, span], true),
  ];
}

function pocketBoxes(sign: 1 | -1, team: TeamId): ArenaBox[] {
  const depthCenter = sign * (HX + (POCKET + T) / 2);
  const halfDepth = (POCKET + T) / 2;
  return [
    box(`pocket_${team}_back`, "pocket", [sign * (HX + POCKET + T / 2), 0, 0], [T / 2, G + T, G + T], false, team),
    box(`pocket_${team}_ypos`, "pocket", [depthCenter, G + T / 2, 0], [halfDepth, T / 2, G + T], false, team),
    box(`pocket_${team}_yneg`, "pocket", [depthCenter, -(G + T / 2), 0], [halfDepth, T / 2, G + T], false, team),
    box(`pocket_${team}_zpos`, "pocket", [depthCenter, 0, G + T / 2], [halfDepth, G, T / 2], false, team),
    box(`pocket_${team}_zneg`, "pocket", [depthCenter, 0, -(G + T / 2)], [halfDepth, G, T / 2], false, team),
    // 開口部の膜（閉門時のみ有効）
    box(`membrane_${team}`, "membrane", [sign * (HX + 0.1), 0, 0], [0.1, G, G], false, team),
  ];
}

function gateGeometry(team: TeamId): GateGeometry {
  // blue は -X 側、red は +X 側のゲートを守る
  const sign: 1 | -1 = team === "blue" ? -1 : 1;
  const planeX = sign * HX;
  const normal: Vec3 = [-sign, 0, 0];
  // red の A=(30,10,6), B=(30,-10,-6)。blue はその点対称。
  const a: Vec3 = [planeX, sign * 10, sign * 6];
  const b: Vec3 = [planeX, -sign * 10, -sign * 6];
  const r = RULES.bodyRadius;
  const panel = (id: PanelId, p: Vec3): PanelGeometry => ({
    id,
    point: p,
    normal,
    standPos: [p[0] + normal[0] * r, p[1], p[2]],
  });
  return {
    teamId: team,
    planeX,
    inward: sign,
    center: [planeX, 0, 0],
    target: [planeX + sign * (POCKET / 2), 0, 0],
    halfSize: G,
    panels: { A: panel("A", a), B: panel("B", b) },
  };
}

function obstacleBoxes(map: MapDef): ArenaBox[] {
  const out: ArenaBox[] = [];
  map.selfSymmetric.forEach((o, i) => out.push(box(`obs_c${i}`, "obstacle", o.center, o.half, true)));
  map.mirrored.forEach((o, i) => {
    out.push(box(`obs_${i}a`, "obstacle", o.center, o.half, true));
    out.push(box(`obs_${i}b`, "obstacle", [-o.center[0], -o.center[1], -o.center[2]], o.half, true));
  });
  return out;
}

const arenaCache = new Map<string, Arena>();

export function buildArena(mapOrId: MapDef | string): Arena {
  const map = typeof mapOrId === "string" ? getMap(mapOrId) : mapOrId;
  const cached = arenaCache.get(map.id);
  if (cached && cached.map === map) return cached;
  const ext = HX + POCKET + T * 2;
  const boxes: ArenaBox[] = [
    box("wall_ypos", "wall", [0, HY + T / 2, 0], [ext, T / 2, HZ + T], true),
    box("wall_yneg", "wall", [0, -(HY + T / 2), 0], [ext, T / 2, HZ + T], true),
    box("wall_zpos", "wall", [0, 0, HZ + T / 2], [ext, HY + T, T / 2], true),
    box("wall_zneg", "wall", [0, 0, -(HZ + T / 2)], [ext, HY + T, T / 2], true),
    ...endWallBoxes(1, "red"),
    ...endWallBoxes(-1, "blue"),
    ...pocketBoxes(1, "red"),
    ...pocketBoxes(-1, "blue"),
    ...obstacleBoxes(map),
  ];
  const arena: Arena = {
    map,
    boxes,
    gates: { blue: gateGeometry("blue"), red: gateGeometry("red") },
    halfExtents: [HX, HY, HZ],
  };
  arenaCache.set(map.id, arena);
  return arena;
}

/** 陣営ローカル(y,z)で定義した開始スロット。red は (y,z) を反転する。 */
const FORMATION_SLOTS: Readonly<Record<FormationTemplate, readonly (readonly [number, number])[]>> = {
  center: [
    [5, 5],
    [-5, 5],
    [5, -5],
    [-5, -5],
    [0, 9],
    [0, -9],
    [9, 0],
    [-9, 0],
  ],
  flank: [
    [14, 10],
    [-14, -10],
    [14, -10],
    [-14, 10],
    [6, 15],
    [-6, -15],
    [15, 0],
    [-15, 0],
  ],
  encircle: [
    [12, 0],
    [-12, 0],
    [0, 12],
    [0, -12],
    [8.5, -8.5],
    [-8.5, 8.5],
    [8.5, 8.5],
    [-8.5, -8.5],
  ],
  defensive: [
    [10, 2],
    [-10, -2],
    [5, 9],
    [-5, -9],
    [13, 9],
    [-13, -9],
    [0, 6],
    [0, -6],
  ],
};

export type SpawnSlot = Readonly<{ pos: Vec3; normal: Vec3 }>;

export function spawnSlots(team: TeamId, formation: FormationTemplate): SpawnSlot[] {
  const sign = team === "blue" ? -1 : 1;
  const x = sign * (HX - RULES.bodyRadius);
  const normal: Vec3 = [-sign, 0, 0];
  return FORMATION_SLOTS[formation].map(([y, z]) => ({
    pos: [x, team === "blue" ? y : -y, team === "blue" ? z : -z] as Vec3,
    normal,
  }));
}

export function formationSlotsLocal(formation: FormationTemplate): readonly (readonly [number, number])[] {
  return FORMATION_SLOTS[formation];
}
