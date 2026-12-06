import { generateNpcAthlete } from "../domain/athlete/generate";
import type { Aptitude, Athlete, Role } from "../domain/athlete/types";
import { DEFAULT_TACTICS, type Tactics } from "../domain/team/tactics";
import type { TeamDefinition } from "../domain/team/types";
import { Rng } from "../shared/rng";

type NpcTeamSpec = Readonly<{
  id: string;
  name: string;
  short: string;
  level: number;
  description: string;
  tactics: Partial<Tactics>;
  /** 8人分の（素質, 役割, スキル） */
  roster: readonly (readonly [Aptitude, Role, readonly string[]])[];
  captain: number;
}>;

const BALANCED_ROSTER: NpcTeamSpec["roster"] = [
  ["mover", "runner", []],
  ["allrounder", "supporter", []],
  ["allrounder", "supporter", []],
  ["marksman", "attacker", []],
  ["marksman", "attacker", []],
  ["leader", "defender", []],
  ["allrounder", "defender", []],
  ["tactician", "scout", []],
];

const SPECS: readonly NpcTeamSpec[] = [
  {
    id: "npc_academy",
    name: "アカデミー選抜",
    short: "ACA",
    level: 44,
    description: "同期の練習生で組んだ選抜チーム。最初の練習試合用。",
    tactics: {},
    roster: BALANCED_ROSTER,
    captain: 5,
  },
  {
    id: "npc_orion",
    name: "オリオン士官学校",
    short: "ORN",
    level: 49,
    description: "攻守のバランスが取れた伝統校。",
    tactics: { attackBias: 55, gatePriority: 60, formation: "center" },
    roster: BALANCED_ROSTER,
    captain: 5,
  },
  {
    id: "npc_vega",
    name: "ヴェガ工科学院",
    short: "VEG",
    level: 52,
    description: "射撃特化。遮蔽から撃ち合い、胴体ロック数で勝つ。",
    tactics: {
      attackBias: 45,
      gatePriority: 35,
      riskTolerance: 35,
      baseMode: "attrition",
      formation: "flank",
      modes: { even: "attrition", ahead: "defensive", behind: "aggressive", endgame: "gateRush" },
    },
    roster: [
      ["marksman", "attacker", ["precisionShot"]],
      ["marksman", "attacker", ["quickDraw"]],
      ["marksman", "attacker", []],
      ["marksman", "defender", []],
      ["allrounder", "supporter", []],
      ["mover", "runner", []],
      ["leader", "defender", ["composure"]],
      ["tactician", "scout", ["inertiaPrediction"]],
    ],
    captain: 6,
  },
  {
    id: "npc_sirius",
    name: "シリウス防衛学校",
    short: "SIR",
    level: 50,
    description: "鉄壁の守備から終盤に一気にゲートを狙う。",
    tactics: {
      attackBias: 30,
      gatePriority: 50,
      riskTolerance: 30,
      baseMode: "defensive",
      formation: "defensive",
      modes: { even: "defensive", ahead: "defensive", behind: "balanced", endgame: "gateRush" },
    },
    roster: [
      ["leader", "defender", ["composure"]],
      ["allrounder", "defender", []],
      ["marksman", "defender", []],
      ["marksman", "attacker", []],
      ["allrounder", "supporter", []],
      ["allrounder", "supporter", []],
      ["mover", "runner", ["stickyGrip"]],
      ["tactician", "scout", []],
    ],
    captain: 0,
  },
  {
    id: "npc_altair",
    name: "アルタイル機動学園",
    short: "ALT",
    level: 60,
    description: "高速キックと同時侵攻でゲートを狙い、劣勢・終盤は総攻撃に出る。",
    tactics: {
      attackBias: 65,
      gatePriority: 85,
      riskTolerance: 60,
      baseMode: "balanced",
      formation: "encircle",
      modes: { even: "balanced", ahead: "balanced", behind: "gateRush", endgame: "gateRush" },
    },
    roster: [
      ["mover", "runner", ["powerKick"]],
      ["mover", "runner", ["acrobatics"]],
      ["mover", "supporter", []],
      ["allrounder", "supporter", ["stickyGrip"]],
      ["marksman", "attacker", []],
      ["marksman", "attacker", []],
      ["leader", "defender", []],
      ["tactician", "scout", ["think3d"]],
    ],
    captain: 6,
  },
  {
    id: "npc_polaris",
    name: "ポラリス戦術院",
    short: "POL",
    level: 64,
    description: "指揮官を中心に状況別モードを使い分ける強豪。",
    tactics: {
      attackBias: 55,
      gatePriority: 65,
      coordination: 85,
      riskTolerance: 50,
      baseMode: "balanced",
      formation: "flank",
      modes: { even: "balanced", ahead: "attrition", behind: "aggressive", endgame: "gateRush" },
    },
    roster: [
      ["leader", "defender", ["tacticalInnovation", "geniusCommander"]],
      ["tactician", "scout", ["spaceControl", "inertiaPrediction"]],
      ["marksman", "attacker", ["precisionShot"]],
      ["marksman", "attacker", []],
      ["mover", "runner", ["think3d"]],
      ["allrounder", "supporter", ["synergy"]],
      ["allrounder", "supporter", ["synergy"]],
      ["allrounder", "defender", []],
    ],
    captain: 0,
  },
];

export type NpcTeamBundle = Readonly<{
  team: TeamDefinition;
  athletes: readonly Athlete[];
  description: string;
  level: number;
}>;

function buildTeam(spec: NpcTeamSpec): NpcTeamBundle {
  const rng = Rng.fromLabel(20261206, `npc:${spec.id}`);
  const athletes = spec.roster.map(([aptitude, role, skills], i) =>
    generateNpcAthlete(rng, { id: `${spec.id}_${i + 1}`, aptitude, level: spec.level, skills, role }),
  );
  const team: TeamDefinition = {
    id: spec.id,
    name: spec.name,
    short: spec.short,
    members: spec.roster.map(([, role], i) => ({ athleteId: athletes[i]!.id, role, slot: i })),
    captainId: athletes[spec.captain]!.id,
    tactics: {
      ...DEFAULT_TACTICS,
      ...spec.tactics,
      modes: { ...DEFAULT_TACTICS.modes, ...(spec.tactics.modes ?? {}) },
    },
    origin: "npc",
    updatedAt: "2026-04-01T00:00:00.000Z",
  };
  return { team, athletes, description: spec.description, level: spec.level };
}

export const NPC_TEAMS: readonly NpcTeamBundle[] = SPECS.map(buildTeam);

export const NPC_ATHLETES: readonly Athlete[] = NPC_TEAMS.flatMap((t) => t.athletes);

export function getNpcTeam(id: string): NpcTeamBundle {
  const t = NPC_TEAMS.find((x) => x.team.id === id);
  if (!t) throw new Error(`Unknown NPC team ${id}`);
  return t;
}
