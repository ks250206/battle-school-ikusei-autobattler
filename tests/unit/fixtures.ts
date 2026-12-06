import { getNpcTeam, NPC_ATHLETES } from "../../src/data/npcTeams";
import { buildMatchConfig, buildMatchTeam } from "../../src/domain/match/config";
import type { MatchConfig } from "../../src/domain/match/types";
import { SIM_VERSION } from "../../src/simulation/engine/match";

export const npcLookup = (id: string) => NPC_ATHLETES.find((a) => a.id === id);

export function npcConfig(
  blueId: string,
  redId: string,
  opts: { seed?: number; mapId?: string; durationSec?: number } = {},
): MatchConfig {
  return buildMatchConfig({
    matchId: `test_${blueId}_${redId}_${opts.seed ?? 1}`,
    seed: opts.seed ?? 1,
    mapId: opts.mapId ?? "lattice",
    simVersion: SIM_VERSION,
    blue: buildMatchTeam("blue", getNpcTeam(blueId).team, npcLookup),
    red: buildMatchTeam("red", getNpcTeam(redId).team, npcLookup),
    durationSec: opts.durationSec,
  });
}
