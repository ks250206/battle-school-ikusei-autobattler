import { getNpcTeam, NPC_ATHLETES } from "../src/data/npcTeams";
import { buildMatchConfig, buildMatchTeam } from "../src/domain/match/config";
import { SIM_VERSION } from "../src/simulation/engine/match";
import { runMatchHeadless } from "../src/simulation/headless";

const lookup = (id: string) => NPC_ATHLETES.find((a) => a.id === id);
const blueId = process.argv[2] ?? "npc_orion";
const redId = process.argv[3] ?? "npc_orion";
const mapId = process.argv[4] ?? "lattice";
const seed = Number(process.argv[5] ?? 1);
const cfg = buildMatchConfig({
  matchId: "smoke",
  seed,
  mapId,
  simVersion: SIM_VERSION,
  blue: buildMatchTeam("blue", getNpcTeam(blueId).team, lookup),
  red: buildMatchTeam("red", getNpcTeam(redId).team, lookup),
});
const t0 = performance.now();
const { result } = await runMatchHeadless(cfg);
const ms = performance.now() - t0;
console.log("winner", result.winner, result.reason, result.detail, "t=", result.durationSec, "ms", ms.toFixed(0));
const counts: Record<string, number> = {};
for (const e of result.events) counts[e.type] = (counts[e.type] ?? 0) + 1;
console.log(counts);
for (const e of result.events.filter((e) => e.type !== "shot" && e.type !== "lock").slice(0, 40))
  console.log((e.tick / 60).toFixed(1), JSON.stringify(e));
console.log(result.teamStats);
for (const s of result.athleteStats)
  console.log(
    s.teamId,
    s.number,
    s.role,
    "shots",
    s.shots,
    "hits",
    s.hits,
    "locks",
    s.firstLocks,
    "dist",
    s.distance,
    "kicks",
    s.kicks,
    "panel",
    s.panelSec,
    "dis",
    s.disabledAtSec,
    JSON.stringify(s.actionCounts),
  );
console.log(result.summary);
