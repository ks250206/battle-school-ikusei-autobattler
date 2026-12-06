import { RULES } from "../../domain/match/rules";
import { attackSign, type PanelId, type TeamId, TEAM_IDS } from "../../domain/match/types";
import { distance, dot, type MutVec3, type Vec3 } from "../../shared/vec3";
import type { Arena, ArenaBox } from "../physics/arena";
import { StaticGeometry } from "../physics/staticGeometry";

export type NavNode = Readonly<{
  id: number;
  pos: Vec3;
  normal: Vec3;
  boxIndex: number;
  kind: ArenaBox["kind"];
  /** ゲートパネルのノード（ゲートを守る陣営とパネルID） */
  panel: Readonly<{ gateTeam: TeamId; panel: PanelId }> | null;
}>;

export type NavEdge = Readonly<{ to: number; dist: number; time: number }>;

export type GoalField = Float32Array;

export type GoalKind = "panelA" | "panelB" | "stage" | "defend" | "mid" | "forward";
export const GOAL_KINDS: readonly GoalKind[] = ["panelA", "panelB", "stage", "defend", "mid", "forward"];

export type NavGraph = Readonly<{
  nodes: readonly NavNode[];
  adjacency: readonly (readonly NavEdge[])[];
  /** ノード間の視線（半径0） n×n */
  visibility: Uint8Array;
  /** 各ゲート（守備陣営）へ通過キックできるノード */
  staging: Readonly<Record<TeamId, readonly number[]>>;
  /** 攻撃陣営ごとの目標までの所要時間（秒） */
  fields: Readonly<Record<TeamId, Readonly<Record<GoalKind, GoalField>>>>;
  panelNodes: Readonly<Record<TeamId, Readonly<Record<PanelId, number>>>>;
}>;

/** 経路計画用の公称キック速度・把持時間 */
export const NOMINAL_KICK_SPEED = 5.5;
export const GRAB_OVERHEAD_SEC = 0.5;
export const MAX_EDGE_DIST = 42;
export const MIN_DEPART_DOT = 0.15;
export const STAGING_MAX_DIST = 26;

const WALL_SPACING = 8;
const OBSTACLE_SPACING = 4;

function facePoints(b: ArenaBox, axis: number, sign: 1 | -1): MutVec3[] {
  const tangents = [0, 1, 2].filter((k) => k !== axis);
  const spacing = b.kind === "obstacle" ? OBSTACLE_SPACING : WALL_SPACING;
  const inset = b.kind === "obstacle" ? 1 : 2.5;
  const values = tangents.map((k) => {
    const lo = b.center[k]! - b.half[k]! + inset;
    const hi = b.center[k]! + b.half[k]! - inset;
    if (hi <= lo) return [b.center[k]!];
    const count = Math.max(1, Math.round((hi - lo) / spacing) + 1);
    if (count === 1) return [(lo + hi) / 2];
    return Array.from({ length: count }, (_, i) => lo + ((hi - lo) * i) / (count - 1));
  });
  const out: MutVec3[] = [];
  const t0 = tangents[0]!;
  const t1 = tangents[1]!;
  for (const a of values[0]!) {
    for (const c of values[1]!) {
      const p: MutVec3 = [0, 0, 0];
      p[axis] = b.center[axis]! + sign * b.half[axis]!;
      p[t0] = a;
      p[t1] = c;
      out.push(p);
    }
  }
  return out;
}

function insideCourt(p: Vec3, margin: number): boolean {
  return (
    Math.abs(p[0]) <= RULES.court.x / 2 - margin + 1e-6 &&
    Math.abs(p[1]) <= RULES.court.y / 2 - margin + 1e-6 &&
    Math.abs(p[2]) <= RULES.court.z / 2 - margin + 1e-6
  );
}

export function edgeTime(dist: number): number {
  return dist / NOMINAL_KICK_SPEED + GRAB_OVERHEAD_SEC;
}

/** pos（法線 normal の面上）から到達できるノードを列挙する。 */
export function computeEdgesFrom(
  geo: StaticGeometry,
  nodes: readonly NavNode[],
  pos: Vec3,
  normal: Vec3,
  exclude = -1,
): NavEdge[] {
  const out: NavEdge[] = [];
  const r = RULES.bodyRadius;
  for (const m of nodes) {
    if (m.id === exclude) continue;
    const d = distance(pos, m.pos);
    if (d < 1.5 || d > MAX_EDGE_DIST) continue;
    const dir: Vec3 = [(m.pos[0] - pos[0]) / d, (m.pos[1] - pos[1]) / d, (m.pos[2] - pos[2]) / d];
    if (dot(dir, normal) < MIN_DEPART_DOT) continue;
    if (dot(dir, m.normal) > -MIN_DEPART_DOT) continue;
    if (!geo.segmentClear(pos, m.pos, r, r)) continue;
    out.push({ to: m.id, dist: d, time: edgeTime(d) });
  }
  return out;
}

function dijkstra(
  nodes: readonly NavNode[],
  reverse: readonly (readonly NavEdge[])[],
  goals: readonly number[],
): GoalField {
  const n = nodes.length;
  const cost = new Float32Array(n).fill(Number.POSITIVE_INFINITY);
  const done = new Uint8Array(n);
  for (const g of goals) cost[g] = 0;
  // ノード数が数百なので O(n^2) の単純実装で十分
  for (let iter = 0; iter < n; iter++) {
    let u = -1;
    let best = Number.POSITIVE_INFINITY;
    for (let i = 0; i < n; i++) {
      if (!done[i] && cost[i]! < best) {
        best = cost[i]!;
        u = i;
      }
    }
    if (u < 0) break;
    done[u] = 1;
    for (const e of reverse[u]!) {
      const c = best + e.time;
      if (c < cost[e.to]!) cost[e.to] = c;
    }
  }
  return cost;
}

const graphCache = new Map<string, NavGraph>();

export function buildNavGraph(arena: Arena, geo?: StaticGeometry): NavGraph {
  const cached = graphCache.get(arena.map.id);
  if (cached) return cached;
  const g = geo ?? new StaticGeometry(arena.boxes);
  const r = RULES.bodyRadius;
  const nodes: NavNode[] = [];

  const addNode = (pos: Vec3, normal: Vec3, boxIndex: number, kind: ArenaBox["kind"], panel: NavNode["panel"]) => {
    nodes.push({ id: nodes.length, pos, normal, boxIndex, kind, panel });
  };

  // パネルノード（先に追加して固定IDの近くに置く）
  for (const team of TEAM_IDS) {
    const gate = arena.gates[team];
    for (const pid of ["A", "B"] as const) {
      const p = gate.panels[pid];
      const boxIndex = arena.boxes.findIndex(
        (b) => b.kind === "endWall" && g.pointInside([p.point[0] - p.normal[0] * 0.2, p.point[1], p.point[2]], 0),
      );
      addNode(p.standPos, p.normal, boxIndex, "endWall", { gateTeam: team, panel: pid });
    }
  }
  const panelPositions = nodes.map((nd) => nd.pos);

  arena.boxes.forEach((b, bi) => {
    if (!b.anchorable) return;
    for (let axis = 0; axis < 3; axis++) {
      for (const sign of [1, -1] as const) {
        const normal: MutVec3 = [0, 0, 0];
        normal[axis] = sign;
        for (const sp of facePoints(b, axis, sign)) {
          const pos: MutVec3 = [sp[0] + normal[0] * r, sp[1] + normal[1] * r, sp[2] + normal[2] * r];
          if (!insideCourt(pos, r)) continue;
          if (g.pointInside(pos, r - 0.05)) continue;
          if (panelPositions.some((pp) => distance(pp, pos) < 2.5)) continue;
          // ゲート開口部の前は除外
          if (
            b.kind === "endWall" &&
            Math.abs(pos[1]) < RULES.gateHalfSize + r &&
            Math.abs(pos[2]) < RULES.gateHalfSize + r
          )
            continue;
          addNode(pos, normal, bi, b.kind, null);
        }
      }
    }
  });

  const n = nodes.length;
  const adjacency: NavEdge[][] = nodes.map((nd) => computeEdgesFrom(g, nodes, nd.pos, nd.normal, nd.id));
  const reverse: NavEdge[][] = nodes.map(() => []);
  adjacency.forEach((edges, from) => {
    for (const e of edges) reverse[e.to]!.push({ to: from, dist: e.dist, time: e.time });
  });

  const visibility = new Uint8Array(n * n);
  for (let i = 0; i < n; i++) {
    visibility[i * n + i] = 1;
    for (let j = i + 1; j < n; j++) {
      const a = nodes[i]!.pos;
      const b = nodes[j]!.pos;
      const vis = g.segmentClear(a, b, 0, 0.3) ? 1 : 0;
      visibility[i * n + j] = vis;
      visibility[j * n + i] = vis;
    }
  }

  const staging = {} as Record<TeamId, number[]>;
  const panelNodes = {} as Record<TeamId, Record<PanelId, number>>;
  for (const team of TEAM_IDS) {
    const gate = arena.gates[team];
    staging[team] = nodes
      .filter((nd) => {
        const d = distance(nd.pos, gate.target);
        if (d > STAGING_MAX_DIST || d < 3) return false;
        const dir: Vec3 = [
          (gate.target[0] - nd.pos[0]) / d,
          (gate.target[1] - nd.pos[1]) / d,
          (gate.target[2] - nd.pos[2]) / d,
        ];
        if (dot(dir, nd.normal) < MIN_DEPART_DOT) return false;
        return g.segmentClear(nd.pos, gate.target, r, r, true);
      })
      .map((nd) => nd.id);
    const pa = nodes.find((nd) => nd.panel?.gateTeam === team && nd.panel.panel === "A")!;
    const pb = nodes.find((nd) => nd.panel?.gateTeam === team && nd.panel.panel === "B")!;
    panelNodes[team] = { A: pa.id, B: pb.id };
  }

  const fields = {} as Record<TeamId, Record<GoalKind, GoalField>>;
  for (const team of TEAM_IDS) {
    const enemy: TeamId = team === "blue" ? "red" : "blue";
    const sign = attackSign(team);
    const ownGate = arena.gates[team];
    const ownPanels = [panelNodes[team].A, panelNodes[team].B];
    // 守備位置：自陣ゲート付近で両パネルを見通せるノード（少なければ片方でも可）
    const nearGate = nodes.filter((nd) => !nd.panel && distance(nd.pos, ownGate.center) <= 18);
    let defendGoals = nearGate
      .filter((nd) => ownPanels.every((pid) => visibility[nd.id * n + pid] === 1))
      .map((nd) => nd.id);
    if (defendGoals.length < 6) {
      defendGoals = nearGate
        .filter((nd) => ownPanels.some((pid) => visibility[nd.id * n + pid] === 1))
        .map((nd) => nd.id);
    }
    const midGoals = nodes.filter((nd) => Math.abs(nd.pos[0]) <= 9).map((nd) => nd.id);
    const forwardGoals = nodes.filter((nd) => nd.pos[0] * sign >= 10 && !nd.panel).map((nd) => nd.id);
    fields[team] = {
      panelA: dijkstra(nodes, reverse, [panelNodes[enemy].A]),
      panelB: dijkstra(nodes, reverse, [panelNodes[enemy].B]),
      stage: dijkstra(nodes, reverse, staging[enemy]),
      defend: dijkstra(nodes, reverse, defendGoals),
      mid: dijkstra(nodes, reverse, midGoals),
      forward: dijkstra(nodes, reverse, forwardGoals),
    };
  }

  const graph: NavGraph = { nodes, adjacency, visibility, staging, fields, panelNodes };
  graphCache.set(arena.map.id, graph);
  return graph;
}

/** 位置に最も近いノード（視線の有無は問わない）。 */
export function nearestNode(graph: NavGraph, p: Vec3): number {
  let best = 0;
  let bestD = Number.POSITIVE_INFINITY;
  for (const nd of graph.nodes) {
    const dx = nd.pos[0] - p[0];
    const dy = nd.pos[1] - p[1];
    const dz = nd.pos[2] - p[2];
    const d = dx * dx + dy * dy + dz * dz;
    if (d < bestD) {
      bestD = d;
      best = nd.id;
    }
  }
  return best;
}
