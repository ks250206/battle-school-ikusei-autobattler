import * as THREE from "three";
import { RULES } from "../domain/match/rules";
import { LIMB_BIT, type MatchEvent, otherTeam, TEAM_IDS, type TeamId } from "../domain/match/types";
import type { Arena } from "../simulation/physics/arena";
import type { InterpFrame } from "./interpolate";
import { eventsUpperBound } from "./vfx";

/* ------------------------------------------------------------------ */
/* スローモーションの推奨                                               */
/* ------------------------------------------------------------------ */

/** 決定的瞬間に推奨する再生倍率 */
export const SLOW_MOTION_SCALE = 0.28;
/** ゲート通過・試合終了の何ティック前からスローにするか */
const SLOWMO_LEAD_TICKS = 30;
/** 何ティック後までスローを続けるか */
const SLOWMO_TAIL_TICKS = 60;

/**
 * ゲート通過・試合終了の前後だけ SLOW_MOTION_SCALE、それ以外は 1 を返す。
 * 動きを減らす設定では常に 1。イベント列と表示ティックだけから決まる（決定的）。
 */
export function recommendedTimeScale(
  events: readonly MatchEvent[],
  displayTick: number,
  reduceMotion: boolean,
): number {
  if (reduceMotion || !Number.isFinite(displayTick)) return 1;
  const end = eventsUpperBound(events, displayTick + SLOWMO_LEAD_TICKS);
  for (let i = end - 1; i >= 0; i--) {
    const e = events[i]!;
    if (e.tick < displayTick - SLOWMO_TAIL_TICKS) break;
    if (e.type === "gateCrossed" || e.type === "matchEnded") return SLOW_MOTION_SCALE;
  }
  return 1;
}

/* ------------------------------------------------------------------ */
/* 自動中継ディレクター                                                 */
/* ------------------------------------------------------------------ */

export type DirectorShotKind = "broadcast" | "duel" | "knockout" | "activation" | "gateOpen" | "gateCross";

export const DIRECTOR_SHOT_LABELS: Readonly<Record<DirectorShotKind, string>> = {
  broadcast: "BROADCAST",
  duel: "COMBAT FOCUS",
  knockout: "KNOCKOUT",
  activation: "GATE ACTIVATION",
  gateOpen: "GATE OPEN FOCUS",
  gateCross: "GATE CROSSING",
};

const PRIORITY: Readonly<Record<DirectorShotKind, number>> = {
  broadcast: 0,
  duel: 40,
  knockout: 55,
  activation: 70,
  gateOpen: 90,
  gateCross: 100,
};

/** 最低限保持する秒数（実時間）。これより早く切り替えるのは上位の決定的瞬間のみ。 */
const MIN_HOLD_SEC: Readonly<Record<DirectorShotKind, number>> = {
  broadcast: 3,
  duel: 3,
  knockout: 2.6,
  activation: 3,
  gateOpen: 3.5,
  gateCross: 3.5,
};

/** 対象が有効でも、これを超えたら別のショットへ移る（Infinity は有効な限り保持）。 */
const MAX_HOLD_SEC: Readonly<Record<DirectorShotKind, number>> = {
  broadcast: Infinity,
  duel: 5,
  knockout: 3.2,
  activation: Infinity,
  gateOpen: Infinity,
  gateCross: Infinity,
};

/** この優先度以上は保持時間を無視して割り込む */
const PREEMPT_PRIORITY = 90;

const ACTIVATION_TICKS = RULES.activationSec * RULES.tickRate;
const CROSS_LEAD_TICKS = 40;
const CROSS_HOLD_TICKS = 160;
const KNOCKOUT_TICKS = 100;
const DUEL_TICKS = 75;
const HIT_TICKS = 40;
const LOOKBACK_TICKS = 200;
/** これ以上表示ティックが飛んだらシークとみなして即座にカットする */
const SEEK_JUMP_TICKS = 90;
const TASK_CROSS = 3;
const DEFAULT_FOV = 55;

type Shot = {
  kind: DirectorShotKind;
  priority: number;
  /** 同一性（同じ key なら同じショットとして被写体だけ更新） */
  key: string;
  athletes: number[];
  gate: TeamId | null;
};

export type DirectorInput = Readonly<{
  frame: InterpFrame;
  hasFrame: boolean;
  events: readonly MatchEvent[];
  displayTick: number;
  keyToIdx: ReadonlyMap<string, number>;
  /** 前フレームからの実時間（秒） */
  dtSec: number;
  reduceMotion: boolean;
  /** 画面の縦横比（幅/高さ） */
  aspect: number;
}>;

/**
 * 試合の見どころを採点して自動でカメラワークを決める。
 * - 最優先：ゲート通過（寄り）、開門（ゲートと走者を広角で）、起動開始（パネル操作者とゲート）
 * - 中位：胴体ロック（ノックアウトへのカット）、部位ロック・交戦（射手と標的）
 * - 基本：活動中の選手の重心を回り込む中継アングル
 * ショットは最低保持時間を守り、位置・注視点は指数減衰で滑らかに追従する。
 */
export class AutoDirector {
  /** 推奨カメラ位置・注視点・画角（update 後に読む） */
  readonly position = new THREE.Vector3(-58, -46, 30);
  readonly target = new THREE.Vector3(0, 0, 0);
  fov = DEFAULT_FOV;

  private readonly arena: Arena;
  private readonly teams: readonly TeamId[];
  private shot: Shot | null = null;
  private shotAge = 0;
  private needsSnap = true;
  private lastTick = Number.NaN;
  private orbitAngle = Math.atan2(-46, -58);
  private sideSign = 1;
  /** 1 なら高めのアングル（遮蔽物を越えて撮る） */
  private lift = 0;

  private readonly desiredPos = new THREE.Vector3();
  private readonly desiredTarget = new THREE.Vector3();
  private desiredFov = DEFAULT_FOV;
  private readonly tmpA = new THREE.Vector3();
  private readonly tmpB = new THREE.Vector3();
  private readonly tmpC = new THREE.Vector3();
  private readonly tmpD = new THREE.Vector3();
  private static readonly UP = new THREE.Vector3(0, 0, 1);

  constructor(arena: Arena, teams: readonly TeamId[]) {
    this.arena = arena;
    this.teams = teams;
  }

  /** 次の update で即座に構図へ移る（モード切替・シーク時）。 */
  reset(): void {
    this.shot = null;
    this.shotAge = 0;
    this.needsSnap = true;
    this.lastTick = Number.NaN;
  }

  get shotKind(): DirectorShotKind | null {
    return this.shot?.kind ?? null;
  }

  /** HUD 向けの現在ショット名 */
  get label(): string | null {
    return this.shot ? DIRECTOR_SHOT_LABELS[this.shot.kind] : null;
  }

  update(input: DirectorInput): void {
    const dt = Math.min(0.1, Math.max(0, Number.isFinite(input.dtSec) ? input.dtSec : 0));
    const tick = input.displayTick;
    const advanced = Number.isFinite(this.lastTick) && tick !== this.lastTick;
    if (Number.isFinite(this.lastTick) && Math.abs(tick - this.lastTick) > SEEK_JUMP_TICKS) {
      this.shot = null;
      this.needsSnap = true;
    }
    this.lastTick = tick;
    this.shotAge += dt;
    if (advanced && !input.reduceMotion) this.orbitAngle += dt * 0.05;

    const candidates = this.collect(input);
    const best = candidates.reduce((a, b) => (b.priority > a.priority ? b : a));
    const current = this.shot;
    const currentLive = current ? candidates.find((c) => c.key === current.key) : undefined;
    let next: Shot | null = null;
    if (!current) next = best;
    else if (best.key !== current.key) {
      const held = this.shotAge;
      if (best.priority >= PREEMPT_PRIORITY && best.priority > current.priority) next = best;
      else if (held >= MIN_HOLD_SEC[current.kind]) {
        if (!currentLive || best.priority > current.priority) next = best;
        else if (held >= MAX_HOLD_SEC[current.kind]) {
          const others = candidates.filter((c) => c.key !== current.key);
          next = others.reduce((a, b) => (b.priority > a.priority ? b : a), others[0]!);
        }
      }
    }
    if (current && currentLive && !next) {
      // 同じショットのまま被写体だけ最新化（走者の選び直し・操作者の入れ替わりなど）
      current.athletes = currentLive.athletes;
    }

    if (next) {
      this.shot = next;
      this.shotAge = 0;
      this.chooseSide(next, input);
      this.frame(next, input);
      // 遠い構図へは飛ばずにカットする（中継の切り替えと同じ）
      const far = this.position.distanceTo(this.desiredPos) > 22;
      if (!current || input.reduceMotion || far || next.priority >= PREEMPT_PRIORITY) this.needsSnap = true;
    } else if (this.shot) {
      this.frame(this.shot, input);
    }

    if (this.needsSnap) {
      this.position.copy(this.desiredPos);
      this.target.copy(this.desiredTarget);
      this.fov = this.desiredFov;
      this.needsSnap = false;
      return;
    }
    const kp = 1 - Math.exp(-dt * (input.reduceMotion ? 3 : 1.8));
    const kt = 1 - Math.exp(-dt * (input.reduceMotion ? 4 : 3.2));
    const kf = 1 - Math.exp(-dt * 2);
    this.position.lerp(this.desiredPos, kp);
    this.target.lerp(this.desiredTarget, kt);
    this.fov += (this.desiredFov - this.fov) * kf;
  }

  /* ---------------- 見どころの採点 ---------------- */

  private collect(input: DirectorInput): Shot[] {
    const { events, displayTick: tick, keyToIdx, frame } = input;
    const out: Shot[] = [
      { kind: "broadcast", priority: PRIORITY.broadcast, key: "broadcast", athletes: [], gate: null },
    ];
    const idx = (key: string | null): number => (key === null ? -1 : (keyToIdx.get(key) ?? -1));
    let crossFound = false;
    let koFound = false;
    let duelFound = false;
    const end = eventsUpperBound(events, tick + CROSS_LEAD_TICKS);
    for (let i = end - 1; i >= 0; i--) {
      const e = events[i]!;
      if (e.tick < tick - LOOKBACK_TICKS) break;
      const age = tick - e.tick;
      if (e.type === "gateCrossed" && !crossFound && age <= CROSS_HOLD_TICKS) {
        crossFound = true;
        const runner = idx(e.athleteId);
        out.push({
          kind: "gateCross",
          priority: PRIORITY.gateCross,
          key: `cross:${e.tick}`,
          athletes: runner >= 0 ? [runner] : [],
          gate: otherTeam(e.teamId),
        });
      }
      if (age < 0) continue; // 先読みはゲート通過のみ
      if (e.type === "disabled" && !koFound && age <= KNOCKOUT_TICKS) {
        koFound = true;
        const victim = idx(e.athleteId);
        const by = idx(e.byId);
        if (victim >= 0) {
          out.push({
            kind: "knockout",
            priority: PRIORITY.knockout,
            key: `ko:${e.athleteId}:${e.tick}`,
            athletes: by >= 0 ? [victim, by] : [victim],
            gate: null,
          });
        }
      } else if (e.type === "lock" && !duelFound && age <= DUEL_TICKS) {
        const s = idx(e.shooterId);
        const t = idx(e.targetId);
        if (s >= 0 && t >= 0) {
          duelFound = true;
          out.push({
            kind: "duel",
            priority: PRIORITY.duel,
            key: `duel:${e.shooterId}>${e.targetId}`,
            athletes: [s, t],
            gate: null,
          });
        }
      } else if (e.type === "shot" && !duelFound && age <= HIT_TICKS && e.hitId !== null && !e.friendly) {
        const s = idx(e.shooterId);
        const t = idx(e.hitId);
        if (s >= 0 && t >= 0) {
          duelFound = true;
          out.push({
            kind: "duel",
            priority: PRIORITY.duel - 10,
            key: `duel:${e.shooterId}>${e.hitId}`,
            athletes: [s, t],
            gate: null,
          });
        }
      }
    }

    if (input.hasFrame) {
      for (const g of TEAM_IDS) {
        const state = frame.gates[g];
        const attacker = otherTeam(g);
        if (state.open > 0) {
          const runner = this.pickRunner(frame, g, attacker);
          out.push({
            kind: "gateOpen",
            priority: PRIORITY.gateOpen,
            key: `open:${g}`,
            athletes: runner >= 0 ? [runner] : [],
            gate: g,
          });
        } else if (state.progress > 0) {
          out.push({
            kind: "activation",
            priority: PRIORITY.activation + Math.min(1, state.progress / ACTIVATION_TICKS) * 5,
            key: `act:${g}`,
            athletes: this.operators(frame, g, attacker),
            gate: g,
          });
        }
      }
    }
    return out;
  }

  private isActive(frame: InterpFrame, i: number): boolean {
    const a = frame.athletes[i];
    return !!a && (a.locks & LIMB_BIT.torso) === 0;
  }

  /** 開門中のゲートへ向かう走者（通過役を優先、なければ最寄りの攻撃側）。 */
  private pickRunner(frame: InterpFrame, gateTeam: TeamId, attacker: TeamId): number {
    const c = this.arena.gates[gateTeam].center;
    let best = -1;
    let bestScore = Infinity;
    for (let i = 0; i < frame.athletes.length; i++) {
      if (this.teams[i] !== attacker || !this.isActive(frame, i)) continue;
      const a = frame.athletes[i]!;
      const d = Math.hypot(a.pos[0] - c[0], a.pos[1] - c[1], a.pos[2] - c[2]);
      const score = d - (a.task === TASK_CROSS ? 1000 : 0);
      if (score < bestScore) {
        bestScore = score;
        best = i;
      }
    }
    return best;
  }

  /** ゲートのパネルを操作中の攻撃側選手。 */
  private operators(frame: InterpFrame, gateTeam: TeamId, attacker: TeamId): number[] {
    const gate = this.arena.gates[gateTeam];
    const out: number[] = [];
    for (let i = 0; i < frame.athletes.length; i++) {
      const a = frame.athletes[i]!;
      if (this.teams[i] !== attacker || !a.operating) continue;
      for (const pid of ["A", "B"] as const) {
        const p = gate.panels[pid].point;
        if (Math.hypot(a.pos[0] - p[0], a.pos[1] - p[1], a.pos[2] - p[2]) < 3.2) {
          out.push(i);
          break;
        }
      }
    }
    return out;
  }

  /* ---------------- 構図 ---------------- */

  private athletePos(frame: InterpFrame, i: number, out: THREE.Vector3): THREE.Vector3 {
    const a = frame.athletes[i];
    return a ? out.set(a.pos[0], a.pos[1], a.pos[2]) : out.set(0, 0, 0);
  }

  /** 被写体の脇のどちら側から撮るか（今のカメラに近い側を選び、ショット中は固定）。 */
  private chooseSide(shot: Shot, input: DirectorInput): void {
    const axis = this.tmpA;
    const ref = this.tmpB;
    if (shot.gate) {
      ref.set(this.arena.gates[shot.gate].center[0], 0, 0);
      axis.set(-this.arena.gates[shot.gate].inward, 0, 0);
    } else if (shot.athletes.length >= 2) {
      this.athletePos(input.frame, shot.athletes[0]!, ref);
      this.athletePos(input.frame, shot.athletes[1]!, axis).sub(ref);
    } else if (shot.athletes.length === 1) {
      // 単独の被写体：最寄りの側から（ゲート系以外では knockout の被写体1人の場合）
      this.athletePos(input.frame, shot.athletes[0]!, ref);
      axis.set(1, 0, 0);
    } else {
      this.sideSign = 1;
      this.lift = 0;
      return;
    }
    if (axis.lengthSq() < 1e-6) axis.set(1, 0, 0);
    const side = this.tmpC.crossVectors(axis.normalize(), AutoDirector.UP);
    if (side.lengthSq() < 1e-6) side.set(0, 1, 0);
    const preferred = side.dot(this.tmpD.subVectors(this.position, ref)) >= 0 ? 1 : -1;
    // 被写体が障害物に隠れない角度を選ぶ（ショット中は固定してちらつかせない）
    let bestScore = Infinity;
    let bestSide = preferred;
    let bestLift = 0;
    for (const lift of [0, 1]) {
      for (const sign of [preferred, -preferred]) {
        this.sideSign = sign;
        this.lift = lift;
        this.frame(shot, input);
        const score = this.occlusion(shot, input) * 2 + lift;
        if (score < bestScore) {
          bestScore = score;
          bestSide = sign;
          bestLift = lift;
        }
      }
    }
    this.sideSign = bestSide;
    this.lift = bestLift;
  }

  /** 現在の desiredPos から被写体（注視点・選手・ゲート）への視線が遮られている数。 */
  private occlusion(shot: Shot, input: DirectorInput): number {
    const from = this.desiredPos;
    let n = this.blocked(from, this.desiredTarget) ? 1 : 0;
    const p = this.tmpA;
    for (const i of shot.athletes) {
      if (this.blocked(from, this.athletePos(input.frame, i, p))) n++;
    }
    if (shot.gate) {
      const c = this.arena.gates[shot.gate].center;
      if (this.blocked(from, p.set(c[0], c[1], c[2]))) n++;
    }
    return n;
  }

  /** 線分（終端の手前 0.8m まで）が障害物と交差するか（スラブ法）。 */
  private blocked(from: THREE.Vector3, to: THREE.Vector3): boolean {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dz = to.z - from.z;
    const len = Math.hypot(dx, dy, dz);
    if (len < 1) return false;
    const end = (len - 0.8) / len;
    const p = [from.x, from.y, from.z];
    const d = [dx * end, dy * end, dz * end];
    const m = 0.15;
    for (const b of this.arena.boxes) {
      if (b.kind !== "obstacle") continue;
      let t0 = 0;
      let t1 = 1;
      let hit = true;
      for (let k = 0; k < 3 && hit; k++) {
        const lo = b.center[k]! - b.half[k]! - m;
        const hi = b.center[k]! + b.half[k]! + m;
        const pk = p[k]!;
        const dk = d[k]!;
        if (Math.abs(dk) < 1e-9) {
          if (pk < lo || pk > hi) hit = false;
          continue;
        }
        let ta = (lo - pk) / dk;
        let tb = (hi - pk) / dk;
        if (ta > tb) [ta, tb] = [tb, ta];
        t0 = Math.max(t0, ta);
        t1 = Math.min(t1, tb);
        if (t0 > t1) hit = false;
      }
      if (hit) return true;
    }
    return false;
  }

  private frame(shot: Shot, input: DirectorInput): void {
    const frame = input.frame;
    const pos = this.desiredPos;
    const tgt = this.desiredTarget;
    const a = this.tmpA;
    const b = this.tmpB;
    const side = this.tmpC;
    const up = AutoDirector.UP;
    switch (shot.kind) {
      case "duel": {
        this.athletePos(frame, shot.athletes[0]!, a);
        this.athletePos(frame, shot.athletes[1]!, b);
        const axis = this.tmpD.subVectors(b, a);
        const len = axis.length();
        if (len > 1e-4) axis.divideScalar(len);
        else axis.set(1, 0, 0);
        side.crossVectors(axis, up);
        if (side.lengthSq() < 1e-6) side.set(0, 1, 0);
        side.normalize().multiplyScalar(this.sideSign);
        const d = THREE.MathUtils.clamp(len * 0.8 + 6, 8, 30);
        tgt.copy(a).lerp(b, 0.55);
        pos
          .copy(a)
          .lerp(b, 0.5)
          .addScaledVector(side, d * 0.9)
          .addScaledVector(up, d * (0.32 + 0.5 * this.lift))
          .addScaledVector(axis, -d * 0.3);
        this.desiredFov = 50;
        break;
      }
      case "knockout": {
        this.athletePos(frame, shot.athletes[0]!, a);
        const axis = this.tmpD;
        if (shot.athletes.length > 1) axis.subVectors(a, this.athletePos(frame, shot.athletes[1]!, b));
        else axis.set(1, 0, 0);
        if (axis.lengthSq() < 1e-6) axis.set(1, 0, 0);
        axis.normalize();
        side.crossVectors(axis, up);
        if (side.lengthSq() < 1e-6) side.set(0, 1, 0);
        side.normalize().multiplyScalar(this.sideSign);
        const d = 7;
        tgt.copy(a);
        pos
          .copy(a)
          .addScaledVector(side, d * 0.85)
          .addScaledVector(up, 2.2 + 3.5 * this.lift)
          .addScaledVector(axis, -d * 0.35);
        this.desiredFov = 48;
        break;
      }
      case "activation": {
        const gate = this.arena.gates[shot.gate ?? "blue"];
        const inCourt = this.tmpD.set(-gate.inward, 0, 0);
        // パネルA/B・ゲート中心・操作者を包む球
        const pts: [number, number, number][] = [
          [gate.panels.A.point[0], gate.panels.A.point[1], gate.panels.A.point[2]],
          [gate.panels.B.point[0], gate.panels.B.point[1], gate.panels.B.point[2]],
          [gate.center[0], gate.center[1], gate.center[2]],
        ];
        for (const i of shot.athletes) {
          const p = frame.athletes[i]?.pos;
          if (p) pts.push([p[0], p[1], p[2]]);
        }
        const r = this.boundingSphere(pts, tgt);
        tgt.addScaledVector(inCourt, 1.5);
        const ratio = Math.min(1, frame.gates[shot.gate ?? "blue"].progress / ACTIVATION_TICKS);
        // 視線：コート側からゲートへ、やや横・上から
        const view = side
          .copy(inCourt)
          .negate()
          .add(a.set(0, 0.32 * this.sideSign, -0.3 - 0.45 * this.lift))
          .normalize();
        const d = Math.max(16, this.fitDistance(r, 52, input.aspect)) * (1 - 0.12 * ratio);
        pos.copy(tgt).addScaledVector(view, -d);
        this.desiredFov = 52;
        break;
      }
      case "gateOpen": {
        const gate = this.arena.gates[shot.gate ?? "blue"];
        const c = b.set(gate.center[0], gate.center[1], gate.center[2]);
        const inCourt = this.tmpD.set(-gate.inward, 0, 0);
        if (shot.athletes.length > 0) this.athletePos(frame, shot.athletes[0]!, a);
        else a.copy(c).addScaledVector(inCourt, 10);
        const toGate = side.subVectors(c, a);
        const len = Math.max(1, toGate.length());
        toGate.divideScalar(len);
        const lateral = this.tmpD.crossVectors(toGate, up);
        if (lateral.lengthSq() < 1e-6) lateral.set(0, 1, 0);
        lateral.normalize().multiplyScalar(this.sideSign);
        const d = THREE.MathUtils.clamp(len * 0.75 + 9, 12, 40);
        tgt.copy(a).lerp(c, 0.6);
        // 走者の斜め後ろ・やや下からのあおり
        pos
          .copy(a)
          .lerp(c, 0.45)
          .addScaledVector(lateral, d * 0.8)
          .addScaledVector(toGate, -d * 0.45)
          .addScaledVector(up, d * (-0.12 + 0.55 * this.lift));
        this.desiredFov = 50;
        break;
      }
      case "gateCross": {
        const gate = this.arena.gates[shot.gate ?? "blue"];
        const c = b.set(gate.center[0], gate.center[1], gate.center[2]);
        if (shot.athletes.length > 0) this.athletePos(frame, shot.athletes[0]!, a);
        else a.copy(c);
        tgt.copy(a).lerp(c, 0.5);
        pos.set(c.x - gate.inward * 7.5, c.y + this.sideSign * 4.5, c.z + 2.2 + 3.5 * this.lift);
        this.desiredFov = 44;
        break;
      }
      default: {
        // 中継：活動中の選手の重心を回り込む
        const pts: [number, number, number][] = [];
        for (let i = 0; i < frame.athletes.length; i++) {
          if (!input.hasFrame || !this.isActive(frame, i)) continue;
          const p = frame.athletes[i]!.pos;
          pts.push([p[0], p[1], p[2]]);
        }
        let r = 20;
        if (pts.length > 0) r = this.boundingSphere(pts, tgt);
        else tgt.set(0, 0, 0);
        const d = THREE.MathUtils.clamp(r * 1.3 + 22, 34, 72);
        const elev = 0.42;
        pos.set(
          tgt.x + Math.cos(this.orbitAngle) * Math.cos(elev) * d,
          tgt.y + Math.sin(this.orbitAngle) * Math.cos(elev) * d,
          tgt.z + Math.sin(elev) * d,
        );
        this.desiredFov = DEFAULT_FOV;
        break;
      }
    }
    // ゲート系はエンドウォールの外へ出さない
    if (shot.gate) {
      const lim = RULES.court.x / 2 - 2.5;
      pos.x = THREE.MathUtils.clamp(pos.x, -lim, lim);
    }
    this.avoidObstacles(pos, tgt);
    if (pos.lengthSq() > 150 * 150) pos.setLength(150);
  }

  /** 点群を包む球（中心を out に、半径を返す）。 */
  private boundingSphere(pts: readonly (readonly [number, number, number])[], out: THREE.Vector3): number {
    out.set(0, 0, 0);
    for (const p of pts) out.set(out.x + p[0], out.y + p[1], out.z + p[2]);
    out.divideScalar(Math.max(1, pts.length));
    let r = 0;
    for (const p of pts) r = Math.max(r, Math.hypot(p[0] - out.x, p[1] - out.y, p[2] - out.z));
    return Math.max(4, r);
  }

  /** 半径 r の球が画角に収まる距離。 */
  private fitDistance(r: number, fovDeg: number, aspect: number): number {
    const v = THREE.MathUtils.degToRad(fovDeg) / 2;
    const h = Math.atan(Math.tan(v) * Math.max(0.3, aspect || 1));
    return (r / Math.sin(Math.min(v, h))) * 1.05;
  }

  /** カメラが障害物の中に入ったら、注視点側へ寄せて外に出す。 */
  private avoidObstacles(pos: THREE.Vector3, tgt: THREE.Vector3): void {
    const step = this.tmpA.subVectors(tgt, pos);
    const dist = step.length();
    if (dist < 1e-3) return;
    step.divideScalar(dist);
    for (let k = 0; k < 16 && this.insideObstacle(pos); k++) pos.addScaledVector(step, Math.min(1.2, dist / 16));
  }

  private insideObstacle(p: THREE.Vector3): boolean {
    const m = 0.9;
    for (const b of this.arena.boxes) {
      if (b.kind !== "obstacle") continue;
      if (
        Math.abs(p.x - b.center[0]) < b.half[0] + m &&
        Math.abs(p.y - b.center[1]) < b.half[1] + m &&
        Math.abs(p.z - b.center[2]) < b.half[2] + m
      )
        return true;
    }
    return false;
  }
}
