import { describe, expect, it } from "vite-plus/test";
import { CAREER_EVENTS } from "../../src/data/careerEvents";
import { CAREER_NPCS } from "../../src/data/careerNpcs";
import { SKILLS } from "../../src/data/skills";
import { EXP_TYPES } from "../../src/domain/athlete/skills";
import { STAT_KEYS, statTotal } from "../../src/domain/athlete/stats";
import {
  applyCareerCommand,
  buildGraduationEpilogue,
  buildPreMatchBriefing,
  computeEpithet,
  createCareer,
  normalizeCareer,
  toRegisteredAthlete,
} from "../../src/domain/career/career";
import { FINAL_TURN, MATCH_TURNS } from "../../src/domain/career/calendar";
import { buildCareerMatch, careerOutcomeFromResult } from "../../src/domain/career/careerMatch";
import { choiceAvailable, conditionMet } from "../../src/domain/career/events";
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

  it("50件以上のマルチビートエピソードと6人のNPCが整合している", () => {
    expect(CAREER_NPCS.length).toBeGreaterThanOrEqual(6);
    expect(CAREER_EVENTS.length).toBeGreaterThanOrEqual(50);
    const multiBeatCount = CAREER_EVENTS.filter((e) => (e.beats?.length ?? 0) >= 2).length;
    expect(multiBeatCount).toBeGreaterThanOrEqual(45);
    const npcIds = new Set(CAREER_NPCS.map((n) => n.id));
    for (const e of CAREER_EVENTS) {
      if (e.speaker) expect(npcIds.has(e.speaker)).toBe(true);
      if (e.beats) {
        expect(e.beats.length).toBeGreaterThan(0);
        for (const b of e.beats) {
          if (b.speaker && b.speaker !== "player") expect(npcIds.has(b.speaker)).toBe(true);
          expect(b.text.length).toBeGreaterThan(0);
        }
      }
    }
  });

  it("最終大会の編成にライバルのレオン・ヴァイスが登場し、試合前ブリーフィングと卒業エピローグを生成できる", () => {
    const { state } = autoplay(77);
    const withPromise: CareerState = {
      ...state,
      turn: FINAL_TURN,
      flags: [...state.flags, "leonPromise"],
    };
    const finalMatch = {
      matchId: "career_test_final",
      turn: FINAL_TURN,
      label: "3年目 12月 最終大会",
      opponentName: "最終大会決勝・選抜連合",
      opponentShort: "ALL",
      opponentLevel: 55,
      mapId: "lattice",
      seed: 123,
      final: true,
    };
    const setup = buildCareerMatch(withPromise, finalMatch, SIM_VERSION);
    expect(setup.config.teams.red.members.some((m) => m.athlete.name === "レオン・ヴァイス")).toBe(true);
    const briefing = buildPreMatchBriefing(withPromise, finalMatch);
    expect(briefing.beats.some((b) => b.speaker === "leon")).toBe(true);
    const epilogue = buildGraduationEpilogue(state);
    expect(epilogue.epithet).toBe(computeEpithet(state));
    expect(epilogue.farewellQuote.length).toBeGreaterThan(0);
    expect(toRegisteredAthlete(state, NOW).profile.epithet).toBe(epilogue.epithet);
  });

  it("tacticsClubや試合結果・役割条件が正しく評価される", () => {
    const base = newCareer(11);
    const souHolo = CAREER_EVENTS.find((e) => e.id === "souHoloSim")!;
    expect(conditionMet({ ...base, turn: 8 }, souHolo.condition, { lastAction: null, lastNpc: null })).toBe(false);
    expect(
      conditionMet({ ...base, turn: 8, flags: ["tacticsClub"] }, souHolo.condition, {
        lastAction: null,
        lastNpc: null,
      }),
    ).toBe(true);

    const firstWin = CAREER_EVENTS.find((e) => e.id === "matchFirstWin")!;
    const afterWin: CareerState = {
      ...base,
      turn: 5,
      matches: [
        {
          turn: 4,
          matchId: "m1",
          label: "夏季対抗戦",
          opponentName: "ルナ工科学院",
          outcome: "win",
          reason: "gate",
          hits: 3,
          firstLocks: 2,
          gateInvolvement: 1,
          disabled: false,
          expGained: { technique: 10, physical: 10, tactics: 10, mental: 10 },
          evaluationGained: 10,
        },
      ],
    };
    expect(conditionMet(afterWin, firstWin.condition, { lastAction: null, lastNpc: null })).toBe(true);
  });

  it("旧セーブデータの正規化と最終大会の勝・分・敗の分岐が正しく動く", () => {
    const base = newCareer(21);
    const legacy: CareerState = {
      ...base,
      turn: 33,
      friendship: { kirishima: 0, mina: 50, sou: 40, leon: 30 },
      flags: [],
      matches: [
        {
          turn: FINAL_TURN,
          matchId: "legacy_final",
          label: "3年目 12月 最終大会",
          opponentName: "最終大会決勝・選抜連合",
          outcome: "win",
          reason: "gate",
          hits: 4,
          firstLocks: 2,
          gateInvolvement: 1,
          disabled: false,
          expGained: { technique: 20, physical: 15, tactics: 15, mental: 15 },
          evaluationGained: 20,
        },
      ],
    };
    const norm = normalizeCareer(legacy);
    expect(norm.friendship.kirishima).toBe(0); // 保存済みの0は維持
    expect(norm.friendship.ren).toBe(15); // 欠落していた新NPCは初期値で補完
    expect(norm.friendship.haruka).toBe(15);
    expect(norm.flags).toContain("finalChampion");
    expect(computeEpithet(norm)).toMatch(/王者|覇者|頂/);

    // 最終大会引き分けは finalDraw を付与し finalAftermathDraw が成立する
    const drawState: CareerState = {
      ...base,
      turn: FINAL_TURN,
      phase: "match",
      pendingMatch: {
        matchId: "draw_final",
        turn: FINAL_TURN,
        label: "最終大会",
        opponentName: "最終大会決勝・選抜連合",
        opponentShort: "ALL",
        opponentLevel: 55,
        mapId: "lattice",
        seed: 9,
        final: true,
      },
    };
    const afterDraw = apply(drawState, {
      type: "completeMatch",
      matchId: "draw_final",
      result: {
        matchId: "draw_final",
        outcome: "draw",
        reason: "timeout",
        hits: 2,
        firstLocks: 1,
        gateInvolvement: 0,
        disabled: false,
        panelSec: 1,
      },
    });
    expect(afterDraw.flags).toContain("finalDraw");
    expect(afterDraw.flags).not.toContain("finalRunnerUp");
    const drawEvent = CAREER_EVENTS.find((e) => e.id === "finalAftermathDraw")!;
    expect(conditionMet(afterDraw, drawEvent.condition, { lastAction: null, lastNpc: null })).toBe(true);
  });
});
