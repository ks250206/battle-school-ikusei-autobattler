import { describe, expect, it } from "vite-plus/test";
import { CAREER_EVENTS } from "../../src/data/careerEvents";
import { SKILLS } from "../../src/data/skills";
import { EXP_TYPES } from "../../src/domain/athlete/skills";
import { STAT_KEYS, statTotal } from "../../src/domain/athlete/stats";
import { applyCareerCommand, createCareer, toRegisteredAthlete } from "../../src/domain/career/career";
import { MATCH_TURNS } from "../../src/domain/career/calendar";
import { buildCareerMatch, careerOutcomeFromResult } from "../../src/domain/career/careerMatch";
import { choiceAvailable } from "../../src/domain/career/events";
import { canBuySkill, statCost } from "../../src/domain/career/growth";
import { ACTIONS } from "../../src/domain/career/training";
import type { CareerCommand, CareerState } from "../../src/domain/career/types";
import { SIM_VERSION } from "../../src/simulation/engine/match";
import { runMatchHeadless } from "../../src/simulation/headless";

const NOW = "2026-12-06T00:00:00.000Z";

function newCareer(seed = 42): CareerState {
  return createCareer({
    id: `c${seed}`,
    seed,
    name: "テスト 太郎",
    aptitude: "allrounder",
    appearance: { hue: 200, visor: "round", build: "standard" },
    dominantHand: "right",
    personality: { aggression: 50, caution: 50, cooperation: 50, autonomy: 50 },
    now: NOW,
  });
}

function apply(state: CareerState, cmd: CareerCommand): CareerState {
  const r = applyCareerCommand(state, cmd, { now: NOW });
  if (!r.ok) throw new Error(`${cmd.type}: ${r.error}`);
  return r.state;
}

function assertInvariants(s: CareerState) {
  expect(s.energy).toBeGreaterThanOrEqual(0);
  expect(s.energy).toBeLessThanOrEqual(100);
  expect(s.condition).toBeGreaterThanOrEqual(0);
  expect(s.condition).toBeLessThanOrEqual(4);
  for (const t of EXP_TYPES) expect(s.exp[t]).toBeGreaterThanOrEqual(0);
  for (const k of STAT_KEYS) {
    expect(s.athlete.stats[k]).toBeGreaterThanOrEqual(1);
    expect(s.athlete.stats[k]).toBeLessThanOrEqual(100);
  }
  for (const v of Object.values(s.friendship)) {
    expect(v).toBeGreaterThanOrEqual(0);
    expect(v).toBeLessThanOrEqual(100);
  }
}

/** 自動プレイ：体力が低ければ休息、それ以外は練習を巡回。試合は勝敗を交互に与える。 */
function autoplay(seed: number): { state: CareerState; events: string[] } {
  let s = newCareer(seed);
  const events: string[] = [];
  const cycle = ["shooting", "zeroG", "tacticsStudy", "jointDrill", "mental", "socialize"] as const;
  let guard = 0;
  while (s.phase !== "graduation" && guard++ < 500) {
    assertInvariants(s);
    if (s.phase === "action") {
      // 経験点で能力を買う
      for (const k of STAT_KEYS) {
        const r = applyCareerCommand(s, { type: "buyStat", stat: k }, { now: NOW });
        if (r.ok) s = r.state;
      }
      const action = s.energy < 35 ? "rest" : cycle[s.turn % cycle.length]!;
      s = apply(s, { type: "act", action, npcId: action === "socialize" ? "mina" : undefined });
    } else if (s.phase === "event") {
      const ev = CAREER_EVENTS.find((e) => e.id === s.pendingEvents[0]!.eventId)!;
      events.push(ev.id);
      const choice = ev.choices.find((c) => choiceAvailable(s, c))!;
      s = apply(s, { type: "chooseEvent", eventId: ev.id, choiceId: choice.id });
    } else if (s.phase === "match") {
      const pm = s.pendingMatch!;
      s = apply(s, {
        type: "completeMatch",
        matchId: pm.matchId,
        result: {
          matchId: pm.matchId,
          outcome: s.matches.length % 2 === 0 ? "win" : "loss",
          reason: "test",
          hits: 3,
          firstLocks: 1,
          gateInvolvement: 1,
          disabled: false,
          panelSec: 4,
        },
      });
    }
  }
  return { state: s, events };
}

describe("育成モード", () => {
  it("36ターンを完走し、定期試合は9試合、卒業できる", () => {
    const { state, events } = autoplay(42);
    expect(state.phase).toBe("graduation");
    expect(state.turn).toBe(36);
    expect(state.matches.map((m) => m.turn)).toEqual(MATCH_TURNS);
    expect(events).toContain("enrollment");
    expect(events).toContain("graduationCeremony");
    // 成長している
    expect(statTotal(state.athlete.stats)).toBeGreaterThan(statTotal(state.initialStats) + 40);
    const graduated = apply(state, { type: "graduate" });
    expect(graduated.phase).toBe("registered");
    const athlete = toRegisteredAthlete(graduated, NOW);
    expect(athlete.origin).toBe("career");
    expect(athlete.stats).toEqual(graduated.athlete.stats);
    expect(athlete.profile.matchRecord?.wins).toBeGreaterThan(0);
  });

  it("36ターン終了後も登録前なら残りの経験点を使え、登録後は使えない", () => {
    const { state } = autoplay(43);
    expect(state.phase).toBe("graduation");
    let s: CareerState = { ...state, exp: { technique: 200, physical: 200, tactics: 200, mental: 200 } };
    const before = s.athlete.stats.aim;
    s = apply(s, { type: "buyStat", stat: "aim" });
    expect(s.athlete.stats.aim).toBe(before + 1);
    expect(s.phase).toBe("graduation");
    const graduated = apply(s, { type: "graduate" });
    const denied = applyCareerCommand(graduated, { type: "buyStat", stat: "aim" }, { now: NOW });
    expect(denied.ok).toBe(false);
    expect(toRegisteredAthlete(graduated, NOW).stats.aim).toBe(before + 1);
  });

  it("同じシード・同じ選択なら同じ結果になる", () => {
    const a = autoplay(7).state;
    const b = autoplay(7).state;
    expect(a.athlete.stats).toEqual(b.athlete.stats);
    expect(a.exp).toEqual(b.exp);
    expect(a.log.length).toBe(b.log.length);
  });

  it("イベントの再発制限を守る", () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const { state } = autoplay(seed);
      for (const def of CAREER_EVENTS) {
        const h = state.eventHistory[def.id];
        if (h) expect(h.count).toBeLessThanOrEqual(def.maxOccurrences);
      }
    }
  });

  it("試合報酬は同じ試合IDで二重に付与されない", () => {
    let s = newCareer(3);
    while (s.phase !== "match") {
      if (s.phase === "action") s = apply(s, { type: "act", action: "rest" });
      else {
        const ev = CAREER_EVENTS.find((e) => e.id === s.pendingEvents[0]!.eventId)!;
        s = apply(s, { type: "chooseEvent", eventId: ev.id, choiceId: ev.choices[0]!.id });
      }
    }
    const pm = s.pendingMatch!;
    const result = {
      matchId: pm.matchId,
      outcome: "win" as const,
      reason: "",
      hits: 2,
      firstLocks: 1,
      gateInvolvement: 0,
      disabled: false,
      panelSec: 0,
    };
    const once = apply(s, { type: "completeMatch", matchId: pm.matchId, result });
    const twice = applyCareerCommand(once, { type: "completeMatch", matchId: pm.matchId, result }, { now: NOW });
    expect(twice.ok).toBe(true);
    if (twice.ok) {
      expect(twice.state.exp).toEqual(once.exp);
      expect(twice.state.evaluation).toBe(once.evaluation);
      expect(twice.state.matches.length).toBe(1);
    }
  });

  it("能力購入は費用を消費し、不足時は拒否する", () => {
    let s = newCareer(9);
    const before = s.athlete.stats.aim;
    const denied = applyCareerCommand(s, { type: "buyStat", stat: "aim" }, { now: NOW });
    expect(denied.ok).toBe(false);
    s = { ...s, exp: { technique: 100, physical: 0, tactics: 0, mental: 0 } };
    s = apply(s, { type: "buyStat", stat: "aim" });
    expect(s.athlete.stats.aim).toBe(before + 1);
    expect(s.exp.technique).toBe(100 - statCost(before));
  });

  it("イベント限定スキルはフラグがないと購入できない", () => {
    let s = newCareer(10);
    s = { ...s, exp: { technique: 500, physical: 500, tactics: 500, mental: 500 } };
    expect(canBuySkill(s, "synergy").ok).toBe(false);
    s = { ...s, flags: ["synergyHint"] };
    expect(canBuySkill(s, "synergy").ok).toBe(true);
    expect(canBuySkill(s, "maverick").ok).toBe(false);
  });

  it("イベント20件以上・特殊能力10件以上・行動7種がデータ定義されている", () => {
    expect(CAREER_EVENTS.length).toBeGreaterThanOrEqual(20);
    expect(new Set(CAREER_EVENTS.map((e) => e.id)).size).toBe(CAREER_EVENTS.length);
    expect(SKILLS.length).toBeGreaterThanOrEqual(10);
    expect(ACTIONS.length).toBe(7);
    for (const e of CAREER_EVENTS) {
      expect(e.choices.length).toBeGreaterThan(0);
      for (const c of e.choices) expect(c.hint.length).toBeGreaterThan(0);
    }
  });

  it("定期試合の編成で実際に試合が成立する", async () => {
    let s = newCareer(5);
    while (s.phase !== "match") {
      if (s.phase === "action") s = apply(s, { type: "act", action: "shooting" });
      else {
        const ev = CAREER_EVENTS.find((e) => e.id === s.pendingEvents[0]!.eventId)!;
        s = apply(s, { type: "chooseEvent", eventId: ev.id, choiceId: ev.choices[0]!.id });
      }
    }
    const setup = buildCareerMatch(s, s.pendingMatch!, SIM_VERSION);
    expect(setup.config.teams.blue.members).toHaveLength(8);
    expect(setup.config.teams.red.members).toHaveLength(8);
    const { result } = await runMatchHeadless({ ...setup.config, durationSec: 30 });
    const outcome = careerOutcomeFromResult(result, setup.playerKey);
    expect(outcome.matchId).toBe(s.pendingMatch!.matchId);
    const next = apply(s, { type: "completeMatch", matchId: outcome.matchId, result: outcome });
    expect(next.turn).toBe(1);
    expect(next.matches).toHaveLength(1);
  });
});
