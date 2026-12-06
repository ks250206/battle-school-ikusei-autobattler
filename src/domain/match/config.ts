import type { Athlete } from "../athlete/types";
import { normalizePersonalWeights, sanitizeTactics } from "../team/tactics";
import type { TeamDefinition } from "../team/types";
import { RULES } from "./rules";
import type { MatchConfig, MatchTeam, TeamId } from "./types";

export function buildMatchTeam(
  teamId: TeamId,
  def: TeamDefinition,
  lookup: (id: string) => Athlete | undefined,
): MatchTeam {
  const members = def.members
    .slice()
    .sort((a, b) => a.slot - b.slot)
    .map((m, i) => {
      const athlete = lookup(m.athleteId);
      if (!athlete) throw new Error(`選手が見つかりません: ${m.athleteId}`);
      return {
        athlete,
        role: m.role,
        slot: m.slot,
        weights: normalizePersonalWeights(m.weights, m.role),
        number: i + 1,
      };
    });
  return {
    teamId,
    sourceTeamId: def.id,
    name: def.name,
    short: def.short,
    members,
    captainId: def.captainId,
    tactics: sanitizeTactics(def.tactics),
  };
}

export function buildMatchConfig(input: {
  matchId: string;
  seed: number;
  mapId: string;
  simVersion: string;
  blue: MatchTeam;
  red: MatchTeam;
  durationSec?: number;
}): MatchConfig {
  return {
    matchId: input.matchId,
    seed: input.seed >>> 0,
    mapId: input.mapId,
    simVersion: input.simVersion,
    teams: { blue: { ...input.blue, teamId: "blue" }, red: { ...input.red, teamId: "red" } },
    durationSec: input.durationSec ?? RULES.durationSec,
  };
}
