/**
 * バランス調整用の総合計測。
 *   pnpm run balance:suite -- [section,...] [seeds]
 * section: pace | stats | tactics | roles | allround | modes | matrix | career | grads （省略時はすべて）
 *
 * 目安（調整目標）：
 * - pace     : 平均試合時間 80〜140秒、時間切れ 10〜25%、引き分け 5%未満、陣営差なし
 * - stats    : 能力+10で勝率 65〜85%、+20で 85%以上（能力が結果に効くが、番狂わせも残る）
 * - tactics  : 戦術で勝率が動く（全て50%ではない）が、単一の戦術が80%超で支配しない
 * - roles    : 役割分担した編成が全員アタッカー等の偏った編成に勝ち越す
 * - allround : 万能型だけの編成が専門型の編成を支配しない（勝率65%未満）
 * - career   : 定期試合の勝率は序盤低め→終盤5〜6割、卒業ランクはB〜A中心、Sは上手な育成のみ
 */
import { CAREER_EVENTS } from "../src/data/careerEvents";
import { MAP_IDS } from "../src/data/maps";
import { NPC_ATHLETES, NPC_TEAMS } from "../src/data/npcTeams";
import { SKILLS } from "../src/data/skills";
import { generateNpcAthlete } from "../src/domain/athlete/generate";
import { overallRating, STAT_KEYS, type StatKey } from "../src/domain/athlete/stats";
import type { Aptitude, Athlete, Role } from "../src/domain/athlete/types";
import { applyCareerCommand, createCareer, graduationRank, toRegisteredAthlete } from "../src/domain/career/career";
import { buildCareerMatch, careerOutcomeFromResult } from "../src/domain/career/careerMatch";
import { choiceAvailable } from "../src/domain/career/events";
import { canBuySkill, STAT_EXP_TYPE, statCost } from "../src/domain/career/growth";
import type { ActionId, CareerCommand, CareerState } from "../src/domain/career/types";
import { buildMatchConfig, buildMatchTeam } from "../src/domain/match/config";
import type { EndReason, MatchResult, TeamId } from "../src/domain/match/types";
import { DEFAULT_TACTICS, FORMATIONS, type Tactics, TACTIC_MODES, type TacticMode } from "../src/domain/team/tactics";
import type { TeamDefinition } from "../src/domain/team/types";
import { Rng } from "../src/shared/rng";
import { SIM_VERSION } from "../src/simulation/engine/match";
import { runMatchHeadless } from "../src/simulation/headless";

const args = process.argv.slice(2).filter((a) => a !== "--");
const sections = new Set((args[0] ?? "pace,stats,tactics,roles,allround,modes,matrix,career,grads").split(","));
const SEEDS = Number(args[1] ?? 8);
const NOW = "2026-12-06T00:00:00.000Z";

type Bundle = { team: TeamDefinition; athletes: Athlete[] };

const BALANCED: readonly [Aptitude, Role][] = [
  ["mover", "runner"],
  ["allrounder", "supporter"],
  ["allrounder", "supporter"],
  ["marksman", "attacker"],
  ["marksman", "attacker"],
  ["leader", "defender"],
  ["allrounder", "defender"],
  ["tactician", "scout"],
];

function makeTeam(
  id: string,
  level: number,
  opts: { roster?: readonly [Aptitude, Role][]; tactics?: Partial<Tactics>; roles?: Role[]; label?: string } = {},
): Bundle {
  const roster = opts.roster ?? BALANCED;
  const rng = Rng.fromLabel(777, `suite:${opts.label ?? id}:${level}`);
  const athletes = roster.map(([apt, role], i) =>
    generateNpcAthlete(rng, { id: `${id}_${i}`, aptitude: apt, level, role }),
  );
  const team: TeamDefinition = {
    id,
    name: id,
    short: id.slice(0, 3),
    members: roster.map(([, role], i) => ({ athleteId: athletes[i]!.id, role: opts.roles?.[i] ?? role, slot: i })),
    captainId: athletes[5]!.id,
    tactics: { ...DEFAULT_TACTICS, ...(opts.tactics ?? {}) },
    origin: "npc",
    updatedAt: NOW,
  };
  return { team, athletes };
}

async function play(blue: Bundle, red: Bundle, seed: number, mapId: string): Promise<MatchResult> {
  const pool = new Map<string, Athlete>();
  for (const a of [...blue.athletes, ...red.athletes]) pool.set(a.id, a);
  const lookup = (id: string) => pool.get(id);
  const cfg = buildMatchConfig({
    matchId: `suite_${blue.team.id}_${red.team.id}_${seed}_${mapId}`,
    seed,
    mapId,
    simVersion: SIM_VERSION,
    blue: buildMatchTeam("blue", blue.team, lookup),
    red: buildMatchTeam("red", red.team, lookup),
  });
  return (await runMatchHeadless(cfg)).result;
}

type Tally = {
  n: number;
  aWins: number;
  bWins: number;
  draws: number;
  side: Record<TeamId, number>;
  reasons: Record<EndReason, number>;
  durations: number[];
  diag: Diag;
};

type Diag = {
  locks: Record<string, number>;
  activations: number;
  opens: number;
  crossings: number;
  firstDisable: number[];
  disabled: number;
  shots: number;
  hits: number;
};

const newDiag = (): Diag => ({
  locks: {},
  activations: 0,
  opens: 0,
  crossings: 0,
  firstDisable: [],
  disabled: 0,
  shots: 0,
  hits: 0,
});

function addDiag(d: Diag, r: MatchResult): void {
  let first = -1;
  for (const e of r.events) {
    if (e.type === "lock") d.locks[e.limb] = (d.locks[e.limb] ?? 0) + 1;
    else if (e.type === "activationStarted") d.activations++;
    else if (e.type === "gateOpened") d.opens++;
    else if (e.type === "gateCrossed") d.crossings++;
    else if (e.type === "disabled") {
      d.disabled++;
      if (first < 0) first = e.tick / 60;
    }
  }
  if (first >= 0) d.firstDisable.push(first);
  for (const s of r.athleteStats) {
    d.shots += s.shots;
    d.hits += s.hits;
  }
}

function printDiag(d: Diag, n: number): void {
  const totalLocks = Object.values(d.locks).reduce((s, v) => s + v, 0);
  const share = (k: string) => pct(d.locks[k] ?? 0, totalLocks);
  const fd = d.firstDisable.slice().sort((a, b) => a - b);
  console.log(
    `  ロック内訳 胴体${share("torso")} 腕${pct((d.locks.leftArm ?? 0) + (d.locks.rightArm ?? 0), totalLocks)} 脚${pct((d.locks.leftLeg ?? 0) + (d.locks.rightLeg ?? 0), totalLocks)}` +
      `  命中率${pct(d.hits, d.shots)}  1試合の行動不能${(d.disabled / n).toFixed(1)}人  最初の行動不能 中央${fd[Math.floor(fd.length / 2)]?.toFixed(0)}s` +
      `  起動開始${(d.activations / n).toFixed(1)}回→開門${pct(d.opens, d.activations)}→通過${pct(d.crossings, d.opens)}`,
  );
}

/** A と B を陣営入替・複数シード・全マップで対戦させる。 */
async function versus(a: Bundle, b: Bundle, seeds = SEEDS, swap = true): Promise<Tally> {
  const t: Tally = {
    n: 0,
    aWins: 0,
    bWins: 0,
    draws: 0,
    side: { blue: 0, red: 0 },
    reasons: { gate: 0, elimination: 0, timeout: 0, simultaneous: 0 },
    durations: [],
    diag: newDiag(),
  };
  for (const mapId of MAP_IDS) {
    for (let s = 1; s <= seeds; s++) {
      for (const sw of swap ? [false, true] : [false]) {
        const r = await play(sw ? b : a, sw ? a : b, s * 101 + (sw ? 7 : 0), mapId);
        t.n++;
        t.reasons[r.reason]++;
        t.durations.push(r.durationSec);
        addDiag(t.diag, r);
        if (r.winner === null) t.draws++;
        else {
          t.side[r.winner]++;
          const aSide: TeamId = sw ? "red" : "blue";
          if (r.winner === aSide) t.aWins++;
          else t.bWins++;
        }
      }
    }
  }
  return t;
}

const pct = (x: number, n: number) => `${((100 * x) / Math.max(1, n)).toFixed(0)}%`;
const winRate = (t: Tally) => (t.aWins + t.draws / 2) / Math.max(1, t.n);
function summarize(label: string, t: Tally): void {
  const d = t.durations.slice().sort((x, y) => x - y);
  const avg = d.reduce((s, v) => s + v, 0) / Math.max(1, d.length);
  console.log(
    `${label.padEnd(34)} A勝率 ${pct(t.aWins + t.draws / 2, t.n).padStart(4)}  (${t.aWins}-${t.draws}-${t.bWins})  ` +
      `平均${avg.toFixed(0)}s 中央${d[Math.floor(d.length / 2)]?.toFixed(0)}s  ` +
      `ゲート${pct(t.reasons.gate, t.n)} 全滅${pct(t.reasons.elimination, t.n)} 時間切れ${pct(t.reasons.timeout, t.n)} ` +
      `同時${pct(t.reasons.simultaneous, t.n)}  ▲${t.side.blue}/■${t.side.red}`,
  );
}

// ---------------------------------------------------------------------------
async function sectionPace() {
  console.log("\n== pace：同等チームのミラー戦（試合時間・決着理由・陣営差） ==");
  const total: Tally = {
    n: 0,
    aWins: 0,
    bWins: 0,
    draws: 0,
    side: { blue: 0, red: 0 },
    reasons: { gate: 0, elimination: 0, timeout: 0, simultaneous: 0 },
    durations: [],
    diag: newDiag(),
  };
  for (const bundle of NPC_TEAMS) {
    const b: Bundle = { team: bundle.team, athletes: [...bundle.athletes] };
    const t = await versus(b, b, SEEDS, false);
    summarize(`${bundle.team.name} ミラー`, t);
    total.n += t.n;
    total.draws += t.draws;
    total.side.blue += t.side.blue;
    total.side.red += t.side.red;
    for (const k of Object.keys(t.reasons) as EndReason[]) total.reasons[k] += t.reasons[k];
    total.durations.push(...t.durations);
    for (const [k, v] of Object.entries(t.diag.locks)) total.diag.locks[k] = (total.diag.locks[k] ?? 0) + v;
    total.diag.activations += t.diag.activations;
    total.diag.opens += t.diag.opens;
    total.diag.crossings += t.diag.crossings;
    total.diag.firstDisable.push(...t.diag.firstDisable);
    total.diag.disabled += t.diag.disabled;
    total.diag.shots += t.diag.shots;
    total.diag.hits += t.diag.hits;
  }
  total.aWins = total.side.blue;
  total.bWins = total.side.red;
  summarize("全体（A=▲陣営）", total);
  printDiag(total.diag, total.n);
}

async function sectionStats() {
  console.log("\n== stats：能力差と勝率（同じ編成・戦術） ==");
  const base = makeTeam("base", 45);
  for (const delta of [5, 10, 20]) {
    const strong = makeTeam(`plus${delta}`, 45 + delta);
    summarize(`Lv45+${delta} vs Lv45`, await versus(strong, base));
  }
}

async function sectionTactics() {
  console.log("\n== tactics：戦術の違い（同じ選手、既定戦術との対戦） ==");
  const base = makeTeam("default", 48, { label: "tac" });
  const variants: [string, Partial<Tactics>][] = [];
  for (const m of TACTIC_MODES) {
    if (m === "balanced") continue;
    variants.push([
      `基本=${m}`,
      {
        baseMode: m,
        modes: { even: m, ahead: m, behind: m, endgame: m } as Record<string, TacticMode> as Tactics["modes"],
      },
    ]);
  }
  for (const f of FORMATIONS) if (f !== "center") variants.push([`隊形=${f}`, { formation: f }]);
  variants.push(["攻撃比重90・ゲート優先90", { attackBias: 90, gatePriority: 90 }]);
  variants.push(["攻撃比重15・ゲート優先20", { attackBias: 15, gatePriority: 20 }]);
  const rng = Rng.fromLabel(5, "random-tactics");
  for (let i = 0; i < 3; i++) {
    const rm = () => rng.pick(TACTIC_MODES);
    variants.push([
      `ランダム戦術${i + 1}`,
      {
        attackBias: rng.int(0, 100),
        gatePriority: rng.int(0, 100),
        spread: rng.int(0, 100),
        coordination: rng.int(0, 100),
        riskTolerance: rng.int(0, 100),
        formation: rng.pick(FORMATIONS),
        baseMode: rm(),
        modes: { even: rm(), ahead: rm(), behind: rm(), endgame: rm() },
      },
    ]);
  }
  for (const [label, tactics] of variants) {
    const v = makeTeam("variant", 48, { label: "tac", tactics });
    summarize(label, await versus(v, base));
  }
}

async function sectionRoles() {
  console.log("\n== roles：役割分担（同じ選手、標準の役割分担との対戦） ==");
  const base = makeTeam("roles", 48, { label: "roles" });
  const all = (r: Role) => Array.from({ length: 8 }, () => r);
  for (const [label, roles] of [
    ["全員アタッカー", all("attacker")],
    ["全員ランナー", all("runner")],
    ["全員ディフェンダー", all("defender")],
    [
      "ランナー・サポーターなし",
      ["attacker", "attacker", "scout", "attacker", "attacker", "defender", "defender", "scout"],
    ],
  ] as [string, Role[]][]) {
    summarize(label, await versus(makeTeam("roleVariant", 48, { label: "roles", roles }), base));
  }
}

async function sectionAllround() {
  console.log("\n== allround：万能型のみ vs 専門型の標準編成（同レベル） ==");
  const roles = BALANCED.map(([, r]) => r);
  const allround = makeTeam("allround", 48, { roster: roles.map((r) => ["allrounder", r] as [Aptitude, Role]) });
  const special = makeTeam("special", 48);
  summarize("万能型8人 vs 標準編成", await versus(allround, special));
}

async function sectionModes() {
  console.log("\n== modes：戦術モード総当たり（全状況で同じモード、行=Aの勝率） ==");
  const modes = TACTIC_MODES;
  const teamFor = (m: TacticMode) =>
    makeTeam(`mode_${m}`, 48, {
      label: "tac",
      tactics: { baseMode: m, modes: { even: m, ahead: m, behind: m, endgame: m } },
    });
  const rate: number[][] = modes.map(() => modes.map(() => 0.5));
  for (let i = 0; i < modes.length; i++) {
    for (let j = i + 1; j < modes.length; j++) {
      const t = await versus(teamFor(modes[i]!), teamFor(modes[j]!), Math.max(2, Math.round(SEEDS / 2)));
      rate[i]![j] = winRate(t);
      rate[j]![i] = 1 - winRate(t);
    }
  }
  console.log(`${"".padEnd(12)}${modes.map((m) => m.slice(0, 7).padEnd(9)).join("")} 平均`);
  modes.forEach((m, i) => {
    const row = rate[i]!;
    const avg = row.reduce((s, v, k) => (k === i ? s : s + v), 0) / (modes.length - 1);
    console.log(
      `${m.padEnd(12)}${row.map((v, k) => (k === i ? "   -     " : `${(v * 100).toFixed(0)}%`.padStart(6) + "   ")).join("")} ${(avg * 100).toFixed(0)}%`,
    );
  });
}

async function sectionMatrix() {
  console.log("\n== matrix：NPCチーム総当たり（行=Aの勝率） ==");
  const teams = NPC_TEAMS.map((b) => ({
    name: b.team.name.slice(0, 5),
    lv: b.level,
    bundle: { team: b.team, athletes: [...b.athletes] },
  }));
  const rate: number[][] = teams.map(() => teams.map(() => 0.5));
  const durations: number[] = [];
  for (let i = 0; i < teams.length; i++) {
    for (let j = i + 1; j < teams.length; j++) {
      const t = await versus(teams[i]!.bundle, teams[j]!.bundle, Math.max(2, Math.round(SEEDS / 2)));
      rate[i]![j] = winRate(t);
      rate[j]![i] = 1 - winRate(t);
      durations.push(...t.durations);
    }
  }
  console.log(`${"".padEnd(14)}${teams.map((t) => t.name.padEnd(7)).join("")} 平均`);
  teams.forEach((t, i) => {
    const row = rate[i]!;
    const avg = row.reduce((s, v, k) => (k === i ? s : s + v), 0) / (teams.length - 1);
    console.log(
      `${`${t.name}(${t.lv})`.padEnd(12)}${row.map((v, k) => (k === i ? "  -    " : `${(v * 100).toFixed(0)}%`.padStart(5) + "  ")).join("")} ${(avg * 100).toFixed(0)}%`,
    );
  });
  const d = durations.sort((a, b) => a - b);
  console.log(
    `試合時間 平均${(d.reduce((s, v) => s + v, 0) / d.length).toFixed(0)}s 中央${d[Math.floor(d.length / 2)]!.toFixed(0)}s  30秒未満${pct(d.filter((x) => x < 30).length, d.length)}`,
  );
}

// ---------------------------------------------------------------------------
type Policy = "balanced" | "focused" | "lazy";

function careerAct(s: CareerState, policy: Policy, rng: Rng): CareerCommand {
  const apt = s.athlete.aptitude;
  const focus: Record<Aptitude, ActionId[]> = {
    marksman: ["shooting", "shooting", "mental", "jointDrill"],
    mover: ["zeroG", "zeroG", "shooting", "jointDrill"],
    tactician: ["tacticsStudy", "tacticsStudy", "jointDrill", "mental"],
    allrounder: ["shooting", "zeroG", "tacticsStudy", "jointDrill", "mental"],
    leader: ["mental", "tacticsStudy", "jointDrill", "shooting"],
  };
  const restAt = policy === "lazy" ? 70 : 40;
  if (s.energy < restAt) return { type: "act", action: "rest" };
  if (policy === "lazy" && rng.chance(0.4)) return { type: "act", action: "socialize", npcId: "mina" };
  if (s.turn % 6 === 5)
    return { type: "act", action: "socialize", npcId: rng.pick(["mina", "sou", "kirishima", "leon"]) };
  const list = policy === "focused" ? focus[apt] : focus.allrounder;
  return { type: "act", action: list[s.turn % list.length]! };
}

function spendExp(s: CareerState, policy: Policy): CareerState {
  const apply = (cmd: CareerCommand) => {
    const r = applyCareerCommand(s, cmd, { now: NOW });
    if (r.ok) s = r.state;
    return r.ok;
  };
  if (policy !== "lazy") {
    // 有用なスキルを優先して購入
    for (const sk of SKILLS) if (!sk.negative && canBuySkill(s, sk.id).ok) apply({ type: "buySkill", skillId: sk.id });
  }
  // 安い能力から順に購入
  for (let guard = 0; guard < 200; guard++) {
    const cands = STAT_KEYS.filter(
      (k) => s.exp[STAT_EXP_TYPE[k]] >= statCost(s.athlete.stats[k]) && s.athlete.stats[k] < 100,
    );
    if (cands.length === 0) break;
    cands.sort(
      (x, y) => statCost(s.athlete.stats[x]) - statCost(s.athlete.stats[y]) || s.athlete.stats[x] - s.athlete.stats[y],
    );
    if (!apply({ type: "buyStat", stat: cands[0] as StatKey })) break;
  }
  return s;
}

async function runCareer(seed: number, aptitude: Aptitude, policy: Policy) {
  const rng = Rng.fromLabel(seed, "policy");
  let s = createCareer({
    id: `suite_${seed}_${aptitude}_${policy}`,
    seed,
    name: "計測",
    aptitude,
    appearance: { hue: 200, visor: "round", build: "standard" },
    dominantHand: "right",
    personality: { aggression: 50, caution: 50, cooperation: 50, autonomy: 50 },
    now: NOW,
  });
  const initialOverall = overallRating(s.athlete.stats);
  const matchResults: ("win" | "draw" | "loss")[] = [];
  for (let guard = 0; guard < 600 && s.phase !== "graduation"; guard++) {
    let cmd: CareerCommand;
    if (s.phase === "action") {
      s = spendExp(s, policy);
      cmd = careerAct(s, policy, rng);
    } else if (s.phase === "event") {
      const ev = CAREER_EVENTS.find((e) => e.id === s.pendingEvents[0]!.eventId)!;
      const choices = ev.choices.filter((c) => choiceAvailable(s, c));
      cmd = { type: "chooseEvent", eventId: ev.id, choiceId: rng.pick(choices).id };
    } else {
      const pm = s.pendingMatch!;
      const setup = buildCareerMatch(s, pm, SIM_VERSION);
      const { result } = await runMatchHeadless(setup.config);
      const outcome = careerOutcomeFromResult(result, setup.playerKey);
      matchResults.push(outcome.outcome);
      cmd = { type: "completeMatch", matchId: pm.matchId, result: outcome };
    }
    const r = applyCareerCommand(s, cmd, { now: NOW });
    if (!r.ok) throw new Error(`${cmd.type}: ${r.error}`);
    s = r.state;
  }
  s = spendExp(s, policy);
  return {
    state: s,
    initialOverall,
    finalOverall: overallRating(s.athlete.stats),
    rank: graduationRank(s),
    matchResults,
    athlete: toRegisteredAthlete(s, NOW),
  };
}

const careerCache: Awaited<ReturnType<typeof runCareer>>[] = [];

async function sectionCareer() {
  console.log("\n== career：育成1周（実際の試合で定期試合を行う） ==");
  const aptitudes: Aptitude[] = ["marksman", "mover", "tactician", "allrounder", "leader"];
  const n = Math.max(2, Math.round(SEEDS / 2));
  for (const policy of ["focused", "balanced", "lazy"] as Policy[]) {
    const ranks: Record<string, number> = {};
    const finals: number[] = [];
    const gains: number[] = [];
    const winsByIndex = Array.from({ length: 9 }, () => 0);
    const drawsByIndex = Array.from({ length: 9 }, () => 0);
    let count = 0;
    const evals: number[] = [];
    const skillCounts: number[] = [];
    const scores: number[] = [];
    for (let i = 0; i < n; i++) {
      for (const apt of aptitudes) {
        const r = await runCareer(1000 + i, apt, policy);
        if (policy !== "lazy") careerCache.push(r);
        count++;
        ranks[r.rank] = (ranks[r.rank] ?? 0) + 1;
        finals.push(r.finalOverall);
        evals.push(r.state.evaluation);
        skillCounts.push(r.state.athlete.skillIds.length);
        scores.push(r.finalOverall + r.state.evaluation / 10 + r.state.athlete.skillIds.length * 1.5);
        gains.push(r.finalOverall - r.initialOverall);
        r.matchResults.forEach((o, j) => {
          if (o === "win") winsByIndex[j]!++;
          if (o === "draw") drawsByIndex[j]!++;
        });
      }
    }
    finals.sort((a, b) => a - b);
    const avg = finals.reduce((s, v) => s + v, 0) / finals.length;
    const gain = gains.reduce((s, v) => s + v, 0) / gains.length;
    console.log(
      `方針=${policy.padEnd(8)} ${count}周  卒業総合 平均${avg.toFixed(1)} (最小${finals[0]} 最大${finals.at(-1)})  成長+${gain.toFixed(1)}  ` +
        `ランク ${["S", "A", "B", "C", "D"].map((k) => `${k}:${ranks[k] ?? 0}`).join(" ")}`,
    );
    const mean = (xs: number[]) => xs.reduce((s, v) => s + v, 0) / xs.length;
    scores.sort((a, b) => a - b);
    console.log(
      `  評価 平均${mean(evals).toFixed(0)}  特殊能力 平均${mean(skillCounts).toFixed(1)}個  ランク点 平均${mean(scores).toFixed(1)} (最小${scores[0]!.toFixed(1)} 最大${scores.at(-1)!.toFixed(1)})`,
    );
    console.log(
      `  定期試合の勝率（1〜9戦目）: ${winsByIndex.map((w, j) => pct(w + drawsByIndex[j]! / 2, count)).join(" ")}`,
    );
  }
}

async function sectionGrads() {
  console.log("\n== grads：卒業生8人のチーム vs NPCチーム ==");
  if (careerCache.length < 8) {
    console.log("（career セクションの結果が必要です）");
    return;
  }
  const rolesFor = (a: Athlete): Role => a.preferredRole;
  const grads = careerCache
    .slice()
    .sort((a, b) => b.finalOverall - a.finalOverall)
    .slice(0, 8)
    .map((r, i) => ({ ...r.athlete, id: `grad_suite_${i}` }));
  const gradTeam: Bundle = {
    team: {
      id: "grads",
      name: "卒業生選抜",
      short: "GRD",
      members: grads.map((a, i) => ({ athleteId: a.id, role: rolesFor(a), slot: i })),
      captainId: grads.reduce((b, a) => (a.stats.leadership > b.stats.leadership ? a : b)).id,
      tactics: DEFAULT_TACTICS,
      origin: "user",
      updatedAt: NOW,
    },
    athletes: grads,
  };
  console.log(`卒業生選抜の平均総合 ${(grads.reduce((s, a) => s + overallRating(a.stats), 0) / 8).toFixed(1)}`);
  console.log(
    `  能力平均 ${STAT_KEYS.map((k) => `${k}:${(grads.reduce((s, a) => s + a.stats[k], 0) / 8).toFixed(0)}`).join(" ")}`,
  );
  const all = careerCache.map((r) => r.athlete);
  console.log(
    `  全卒業生の能力平均 ${STAT_KEYS.map((k) => `${k}:${(all.reduce((s, a) => s + a.stats[k], 0) / all.length).toFixed(0)}`).join(" ")}  射撃精度90以上 ${all.filter((a) => a.stats.aim >= 90).length}/${all.length}`,
  );
  for (const b of NPC_TEAMS) {
    const npc: Bundle = { team: b.team, athletes: b.athletes.filter((a) => NPC_ATHLETES.includes(a)) };
    summarize(`卒業生選抜 vs ${b.team.name}(Lv${b.level})`, await versus(gradTeam, npc, Math.max(2, SEEDS / 2)));
  }
}

const started = performance.now();
if (sections.has("pace")) await sectionPace();
if (sections.has("stats")) await sectionStats();
if (sections.has("tactics")) await sectionTactics();
if (sections.has("roles")) await sectionRoles();
if (sections.has("allround")) await sectionAllround();
if (sections.has("modes")) await sectionModes();
if (sections.has("matrix")) await sectionMatrix();
if (sections.has("career") || sections.has("grads")) await sectionCareer();
if (sections.has("grads")) await sectionGrads();
console.log(`\n計測時間 ${((performance.now() - started) / 1000).toFixed(0)}秒`);
