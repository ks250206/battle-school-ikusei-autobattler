/**
 * ヘッドレス・バランス検証。
 *   pnpm run balance -- [teamA] [teamB] [seeds] [maps(comma)]
 * 例: pnpm run balance -- npc_orion npc_orion 10 lattice,pillars,bulwark
 */
import { MAP_IDS } from "../src/data/maps";
import { getNpcTeam, NPC_ATHLETES } from "../src/data/npcTeams";
import { runBalance } from "../src/simulation/analytics/balance";

const args = process.argv.slice(2).filter((a) => a !== "--");
const teamA = getNpcTeam(args[0] ?? "npc_orion").team;
const teamB = getNpcTeam(args[1] ?? "npc_orion").team;
const seedCount = Number(args[2] ?? 6);
const maps = (args[3] ?? MAP_IDS.join(",")).split(",");
const lookup = (id: string) => NPC_ATHLETES.find((a) => a.id === id);

const started = performance.now();
const report = await runBalance({
  teamA,
  teamB,
  lookup,
  seeds: Array.from({ length: seedCount }, (_, i) => i + 1),
  maps,
  onProgress: (done, total, r) => {
    process.stdout.write(
      `\r${done}/${total} ${r.mapId} seed=${r.seed} winner=${r.winner ?? "draw"} ${r.reason} ${r.durationSec.toFixed(0)}s   `,
    );
  },
});
const elapsed = (performance.now() - started) / 1000;
process.stdout.write("\n");
console.log(`${teamA.name} vs ${teamB.name}`);
console.log(JSON.stringify(report, null, 2));
console.log(
  `elapsed ${elapsed.toFixed(1)}s, ${((report.matches * report.avgDurationSec) / elapsed).toFixed(1)}x realtime`,
);
