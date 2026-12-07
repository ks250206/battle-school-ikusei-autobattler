import { CAREER_NPCS, rivalSchoolByName } from "../../data/careerNpcs";
import { Rng } from "../../shared/rng";
import { generateNpcAthlete } from "../athlete/generate";
import type { Aptitude, Athlete, Role } from "../athlete/types";
import { buildMatchConfig, buildMatchTeam } from "../match/config";
import type { MatchConfig, MatchResult } from "../match/types";
import { DEFAULT_TACTICS, type Tactics } from "../team/tactics";
import type { TeamDefinition } from "../team/types";
import { careerTeammateLevel, toRegisteredAthlete } from "./career";
import { MATCH_TURNS } from "./calendar";
import type { CareerMatchOutcomeInput, CareerState, PendingCareerMatch } from "./types";

export const CAREER_PLAYER_ID = "career_player";

const FILLER: readonly [Aptitude, Role][] = [
  ["mover", "runner"],
  ["marksman", "attacker"],
  ["allrounder", "defender"],
  ["marksman", "defender"],
  ["mover", "runner"],
  ["marksman", "attacker"],
];

const RIVAL_ROSTER: readonly [Aptitude, Role][] = [
  ["mover", "runner"],
  ["mover", "runner"],
  ["marksman", "attacker"],
  ["marksman", "attacker"],
  ["allrounder", "defender"],
  ["allrounder", "defender"],
  ["allrounder", "supporter"],
  ["tactician", "scout"],
];

/**
 * 対抗校の戦術（定期試合ごとに巡回）。どれも既定戦術に対して極端に有利・不利にならない組み合わせ。
 * （以前は3戦ごとに攻撃比重65の包囲型が続き、その試合だけ勝率9割になっていた）
 */
const RIVAL_TACTICS: readonly Partial<Tactics>[] = [
  { attackBias: 50, gatePriority: 60, formation: "center" },
  {
    attackBias: 45,
    gatePriority: 45,
    formation: "flank",
    modes: { even: "attrition", ahead: "defensive", behind: "balanced", endgame: "gateRush" },
  },
  {
    attackBias: 60,
    gatePriority: 70,
    formation: "center",
    modes: { even: "balanced", ahead: "balanced", behind: "gateRush", endgame: "gateRush" },
  },
];

/** 定期試合のターンに対応する相手チームの戦術設定。 */
export function rivalTacticsForTurn(turn: number): Tactics {
  const index = Math.max(0, MATCH_TURNS.indexOf(turn));
  return {
    ...DEFAULT_TACTICS,
    ...RIVAL_TACTICS[index % RIVAL_TACTICS.length]!,
  };
}

export type CareerMatchSetup = Readonly<{
  config: MatchConfig;
  athletes: readonly Athlete[];
  playerKey: string;
}>;

/** 育成中の定期試合の編成（本人＋同期7人 vs 対抗校）。 */
export function buildCareerMatch(state: CareerState, pm: PendingCareerMatch, simVersion: string): CareerMatchSetup {
  const index = Math.max(0, MATCH_TURNS.indexOf(pm.turn));
  const level = careerTeammateLevel(index);
  const rng = Rng.fromLabel(state.seed, `career:team:${pm.turn}`);
  const player: Athlete = { ...toRegisteredAthlete(state, state.updatedAt), id: CAREER_PLAYER_ID, origin: "career" };
  const mates: Athlete[] = [];
  for (const npc of CAREER_NPCS.filter((n) => n.teammate)) {
    // 友情が高いほど同期も成長している
    const bonus = Math.round(((state.friendship[npc.id] ?? 0) - 30) / 10);
    const skills: string[] = [];
    if (npc.id === "mina" && state.athlete.skillIds.includes("synergy")) skills.push("synergy");
    if (npc.id === "sou" && state.flags.includes("tacticsClub") && index >= 4) skills.push("think3d");
    mates.push(
      generateNpcAthlete(rng, {
        id: `mate_${npc.id}`,
        name: npc.name,
        aptitude: npc.aptitude,
        level: level + bonus,
        role: npc.role,
        skills,
      }),
    );
  }
  let i = 0;
  while (mates.length < 7) {
    const [apt, role] = FILLER[i % FILLER.length]!;
    mates.push(generateNpcAthlete(rng, { id: `mate_${i + 1}`, aptitude: apt, level, role }));
    i++;
  }
  const academyAthletes = [player, ...mates];
  const captain = academyAthletes.reduce((best, a) => (a.stats.leadership > best.stats.leadership ? a : best), player);
  const academy: TeamDefinition = {
    id: "career_academy",
    name: "ゼロG・アカデミー",
    short: "ZGA",
    members: academyAthletes.map((a, slot) => ({ athleteId: a.id, role: a.preferredRole, slot })),
    captainId: captain.id,
    tactics: DEFAULT_TACTICS,
    origin: "npc",
    updatedAt: state.updatedAt,
  };

  const school = rivalSchoolByName(pm.opponentName);
  const rivalRng = Rng.fromLabel(state.seed, `career:rival:${pm.turn}`);
  const rivals = RIVAL_ROSTER.map(([apt, role], k) => {
    // 最終大会ではライバル「レオン・ヴァイス」が敵エースアタッカーとして登場（約束の回収）
    if (pm.final && k === 2) {
      const leonBoost = state.flags.includes("leonPromise") ? 5 : 3;
      return generateNpcAthlete(rivalRng, {
        id: `rival_leon_${pm.turn}`,
        name: "レオン・ヴァイス",
        aptitude: "marksman",
        level: pm.opponentLevel + leonBoost,
        role: "attacker",
        skills: ["precisionShot", "quickDraw"],
      });
    }
    // 通常の対抗校ではスロット2に各校エース名を反映
    const aceName = !pm.final && k === 2 ? school?.aceName : undefined;
    return generateNpcAthlete(rivalRng, {
      id: `rival_${pm.turn}_${k + 1}`,
      name: aceName,
      aptitude: apt,
      level: aceName ? pm.opponentLevel + 2 : pm.opponentLevel,
      role,
      skills: pm.final && k === 7 ? ["tacticalInnovation"] : [],
    });
  });
  const rivalTeam: TeamDefinition = {
    id: `rival_${pm.turn}`,
    name: pm.opponentName,
    short: pm.opponentShort,
    members: rivals.map((a, slot) => ({ athleteId: a.id, role: a.preferredRole, slot })),
    captainId: pm.final ? rivals[2]!.id : rivals[7]!.id,
    tactics: rivalTacticsForTurn(pm.turn),
    origin: "npc",
    updatedAt: state.updatedAt,
  };
  const all = [...academyAthletes, ...rivals];
  const lookup = (id: string) => all.find((a) => a.id === id);
  const config = buildMatchConfig({
    matchId: pm.matchId,
    seed: pm.seed,
    mapId: pm.mapId,
    simVersion,
    blue: buildMatchTeam("blue", academy, lookup),
    red: buildMatchTeam("red", rivalTeam, lookup),
  });
  return { config, athletes: all, playerKey: `blue:${CAREER_PLAYER_ID}` };
}

/** 試合結果から育成に渡す本人の成績を抽出する。 */
export function careerOutcomeFromResult(result: MatchResult, playerKey: string): CareerMatchOutcomeInput {
  const me = result.athleteStats.find((s) => s.key === playerKey);
  const outcome = result.winner === null ? "draw" : result.winner === "blue" ? "win" : "loss";
  return {
    matchId: result.matchId,
    outcome,
    reason: result.detail,
    hits: me?.hits ?? 0,
    firstLocks: me?.firstLocks ?? 0,
    gateInvolvement: me?.gateInvolvement ?? 0,
    disabled: me ? me.disabledAtSec !== null : false,
    panelSec: me?.panelSec ?? 0,
  };
}
