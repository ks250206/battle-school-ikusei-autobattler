import { aggregateSkillModifiers } from "../../domain/athlete/skills";
import { SKILL_CATALOG } from "../../data/skills";
import { RULES, secToTicks, ticksToSec } from "../../domain/match/rules";
import {
  attackSign,
  type EndReason,
  LIMB_BIT,
  type Limb,
  type MatchConfig,
  type MatchEvent,
  type MatchResult,
  otherTeam,
  type PanelId,
  type TeamId,
  TEAM_IDS,
} from "../../domain/match/types";
import type { Situation, TacticMode } from "../../domain/team/tactics";
import { DEG } from "../../shared/math";
import { Rng } from "../../shared/rng";
import {
  angleBetween,
  cross,
  distance,
  dot,
  type MutVec3,
  normalize,
  orthonormalize,
  rotateTowards,
  sub,
  type Vec3,
} from "../../shared/vec3";
import { decide } from "../ai/brain";
import { coordinateTeam } from "../ai/coordinator";
import { computeKick, perturbDirection } from "../ai/movement";
import { estimatePos, exchangeTeamInfo, eyePos, perceive, promotePending } from "../ai/perception";
import { buildAthleteStats, buildTeamStats, summarizeMatch } from "../analytics/summary";
import { VOXEL_COUNT, voxelIndex } from "../analytics/voxels";
import { buildNavGraph, type NavGraph } from "../navigation/graph";
import { type Arena, buildArena, spawnSlots } from "../physics/arena";
import { rayAthlete } from "../physics/hitbox";
import { PhysicsWorld } from "../physics/rapierWorld";
import { StaticGeometry } from "../physics/staticGeometry";
import { DIR_SCALE, FLAG, FrameBuffer, POS_SCALE, TASK_CODE } from "../replay/format";
import { deriveParams } from "./params";
import {
  AthleteRuntime,
  type GateRuntime,
  type ShotIntent,
  type SimContext,
  type Task,
  type TeamRuntime,
} from "./state";

export const SIM_VERSION = "0.2.0";

/** 試合内での選手キー（ミラー対戦でも一意）。 */
export function matchAthleteKey(team: TeamId, athleteId: string): string {
  return `${team}:${athleteId}`;
}

/** 試合内キーから元の選手IDを取り出す。 */
export function sourceAthleteId(key: string): string {
  const i = key.indexOf(":");
  return i >= 0 ? key.slice(i + 1) : key;
}

const MAX_DECISIONS = 4000;
const AIM_FACING_TOLERANCE = 15 * DEG;
/** 追従誤差の係数（秒）：角速度(度/秒) × この値 = 追加の照準誤差(度) */
const TRACKING_SEC = 0.07;
/** アンカーで1秒以上静止した射手の照準誤差倍率 */
const BRACED_AIM_MULT = 0.9;
/** 照準収束：連続射撃1回ごとの誤差縮小率と上限回数 */
const ZERO_IN_STEP = 0.08;
const ZERO_IN_MAX_STEPS = 3;
/** パネル操作中の腕をロックされたとき、逆の腕で掴み直すまでの時間（秒） */
const REGRIP_SEC = 1;

export type SimOptions = Readonly<{
  /** リプレイ用スナップショットを記録するか */
  recordFrames: boolean;
}>;

/**
 * 1試合のシミュレーション。DOM・描画に依存しない。
 * 固定ティック60Hz、AI評価10Hz、スナップショット20Hz。
 */
export class MatchSimulation implements SimContext {
  readonly config: MatchConfig;
  readonly arena: Arena;
  readonly geo: StaticGeometry;
  readonly graph: NavGraph;
  readonly athletes: AthleteRuntime[] = [];
  readonly teams: Record<TeamId, TeamRuntime>;
  readonly gates: Record<TeamId, GateRuntime>;
  readonly durationTicks: number;
  readonly frames: FrameBuffer | null;
  tick = 0;
  finished = false;
  winner: TeamId | null = null;
  endReason: EndReason = "timeout";
  endDetail = "";

  private readonly physics: PhysicsWorld;
  private readonly events: MatchEvent[] = [];
  private readonly decisions: MatchResult["decisions"][number][] = [];
  private firedThisTick = new Set<number>();
  private crossedBy: Record<TeamId, string | null> = { blue: null, red: null };
  private eventCursor = 0;

  constructor(config: MatchConfig, options: SimOptions = { recordFrames: true }) {
    this.config = config;
    this.arena = buildArena(config.mapId);
    this.geo = new StaticGeometry(this.arena.boxes);
    this.graph = buildNavGraph(this.arena);
    this.durationTicks = secToTicks(config.durationSec);
    this.physics = new PhysicsWorld(this.arena.boxes);
    const total = TEAM_IDS.reduce((s, t) => s + config.teams[t].members.length, 0);

    this.teams = {} as Record<TeamId, TeamRuntime>;
    this.gates = {} as Record<TeamId, GateRuntime>;
    for (const teamId of TEAM_IDS) {
      const team = config.teams[teamId];
      const slots = spawnSlots(teamId, team.tactics.formation);
      const members = team.members.slice().sort((x, y) => x.number - y.number);
      const idxs: number[] = [];
      let captainIdx = -1;
      for (const m of members) {
        const idx = this.athletes.length;
        const slot = slots[m.slot % slots.length]!;
        const mods = aggregateSkillModifiers(m.athlete.skillIds, SKILL_CATALOG);
        const enemyGate = this.arena.gates[otherTeam(teamId)].center;
        const facing = orthonormalize(sub(enemyGate, slot.pos), slot.normal);
        const a = new AthleteRuntime({
          idx,
          id: matchAthleteKey(teamId, m.athlete.id),
          team: teamId,
          number: m.number,
          role: m.role,
          athlete: m.athlete,
          params: deriveParams(m.athlete.stats, mods),
          mods,
          weights: m.weights,
          rng: Rng.fromLabel(config.seed, `athlete:${teamId}:${m.number}`),
          pos: [slot.pos[0], slot.pos[1], slot.pos[2]],
          normal: [slot.normal[0], slot.normal[1], slot.normal[2]],
          facing,
          athleteCount: total,
          voxelCount: VOXEL_COUNT,
        });
        this.physics.addAthlete(slot.pos);
        this.athletes.push(a);
        idxs.push(idx);
        if (m.athlete.id === team.captainId) captainIdx = idx;
      }
      this.teams[teamId] = {
        id: teamId,
        members: idxs,
        captainIdx: captainIdx >= 0 ? captainIdx : idxs[0]!,
        tactics: team.tactics,
        situation: "even",
        mode: team.tactics.baseMode,
        modeChangedTick: 0,
        tasks: { panelA: -1, panelB: -1, cross: -1 },
        taskSince: { panelA: 0, panelB: 0, cross: 0 },
        nextAssignTick: 0,
        board: Array.from({ length: total }, () => null),
        boardQueue: [],
        maxProgressTicks: 0,
        gateOpens: 0,
        reassignments: 0,
        alert: false,
        gateUnderAttack: false,
        presence: new Float64Array(VOXEL_COUNT),
      };
      this.gates[teamId] = {
        team: teamId,
        progressTicks: 0,
        operators: null,
        openTicksLeft: 0,
        activators: null,
      };
    }
    // 開始位置は公開情報：全員が相手の初期配置を記憶して試合を始める
    for (const a of this.athletes) {
      for (const e of this.athletes) {
        if (e.team === a.team) continue;
        a.memory[e.idx] = {
          idx: e.idx,
          pos: [...e.pos],
          vel: [0, 0, 0],
          tick: 0,
          disabled: false,
          locks: 0,
          anchored: true,
        };
        a.sharedTick[e.idx] = 0;
      }
    }
    this.frames = options.recordFrames ? new FrameBuffer(this.athletes.length, 512) : null;
    this.recordFrame();
  }

  // ---- SimContext の記録系 ----
  recordAssignment(team: TeamId, task: Task, athleteIdx: number, previousIdx: number, reason: string): void {
    this.events.push({
      type: "assignment",
      tick: this.tick,
      teamId: team,
      task,
      athleteId: athleteIdx >= 0 ? this.athletes[athleteIdx]!.id : null,
      previousId: previousIdx >= 0 ? this.athletes[previousIdx]!.id : null,
      reason,
    });
  }

  recordModeChange(team: TeamId, situation: Situation, mode: TacticMode): void {
    this.events.push({ type: "modeChanged", tick: this.tick, teamId: team, situation, mode });
  }

  recordDecision(a: AthleteRuntime, top: readonly { action: string; score: number }[]): void {
    if (this.decisions.length >= MAX_DECISIONS) return;
    this.decisions.push({
      tick: this.tick,
      athleteId: a.id,
      action: a.action,
      target:
        a.aimTargetIdx >= 0
          ? this.athletes[a.aimTargetIdx]!.id
          : a.pendingKick
            ? `node:${a.pendingKick.targetNode ?? "gate"}`
            : null,
      reasons: a.reasons.slice(0, 6),
      top,
    });
  }

  /** 新しいイベント（前回呼び出し以降）を取り出す。Worker のストリーミング用。 */
  drainEvents(): MatchEvent[] {
    const out = this.events.slice(this.eventCursor);
    this.eventCursor = this.events.length;
    return out;
  }

  get allEvents(): readonly MatchEvent[] {
    return this.events;
  }

  /** 1ティック進める。試合終了なら true。 */
  step(): boolean {
    if (this.finished) return true;
    this.tick++;
    const aiTick = (this.tick - 1) % RULES.aiInterval === 0;

    // 1. 観測更新
    if (aiTick) {
      for (const a of this.athletes) perceive(this, a);
      for (const a of this.athletes) promotePending(this, a);
      for (const t of TEAM_IDS) exchangeTeamInfo(this, this.teams[t]);
    }

    // 2. AI評価
    if (aiTick) {
      for (const t of TEAM_IDS) coordinateTeam(this, this.teams[t]);
      for (const a of this.athletes) decide(this, a);
    }

    // 3. 操作入力の検証と適用
    const shots = this.applyInputs();

    // 4. 物理更新
    for (const a of this.athletes) a.prevPos = [a.pos[0], a.pos[1], a.pos[2]];
    this.physics.step();
    this.postPhysics();

    // 5. 射撃解決（同一ティックの状態から一括確定）
    const locks = this.resolveShots(shots);

    // 6. ロック・ゲート評価
    this.applyLocks(locks);
    this.updateGates();

    // 7. 勝敗判定
    this.checkEnd();

    // 8. 記録
    this.updateCounters();
    if (this.tick % RULES.snapshotInterval === 0 || this.finished) this.recordFrame();
    return this.finished;
  }

  private applyInputs(): ShotIntent[] {
    const dt = 1 / RULES.tickRate;
    const shots: ShotIntent[] = [];
    this.firedThisTick.clear();
    for (const a of this.athletes) {
      if (a.disabled) continue;
      // 姿勢変更（有限角速度、並進には影響しない）
      a.facing = rotateTowards(a.facing, a.desiredFacing, a.params.turnRate * dt);
      if (a.loco.type === "anchored") {
        a.up = rotateTowards(a.up, a.loco.normal, a.params.turnRate * dt * 0.5);
      }
      a.up = orthonormalize(a.up, a.facing);
      if (a.cooldownTicks > 0) a.cooldownTicks--;

      // パネル操作の意図（接触圏・相対速度・腕の検証は updateGates で行う）
      a.operating =
        a.wantsOperate && a.loco.type === "anchored" && a.usableArms > 0 && this.tick >= a.regripTick
          ? a.wantsOperate
          : null;

      // キック
      if (a.pendingKick && a.loco.type === "anchored") {
        const cmd = a.pendingKick;
        a.pendingKick = null;
        const kick = computeKick(a, cmd.targetPoint);
        if (kick) {
          a.operating = null;
          this.physics.release(a.idx, kick.velocity);
          a.vel = kick.velocity;
          a.loco = {
            type: "inFlight",
            targetNode: cmd.targetNode,
            targetPoint: cmd.targetPoint,
            kickTick: this.tick,
            purpose: cmd.purpose,
          };
          a.fatigue = Math.min(1, a.fatigue + 0.035 * a.params.fatigueRate);
          a.counters.kicks++;
          if (cmd.purpose !== "CrossGate") a.action = "Kick";
        }
      }

      // 射撃
      if (a.aimTargetIdx >= 0 && a.cooldownTicks <= 0) {
        const arm = a.shootingArm();
        const obs = a.memory[a.aimTargetIdx];
        if (arm && obs && !obs.disabled) {
          const est = estimatePos(obs, this.tick);
          const eye = eyePos(a);
          const dir = sub(est, eye);
          const d = Math.hypot(dir[0], dir[1], dir[2]);
          if (d <= RULES.shotRange && angleBetween(a.facing, dir) <= AIM_FACING_TOLERANCE) {
            shots.push({ shooter: a.idx, target: a.aimTargetIdx, offHand: arm.offHand });
          }
        }
      }
    }
    return shots;
  }

  private postPhysics(): void {
    const reach = RULES.bodyRadius + RULES.reach;
    for (const a of this.athletes) {
      const p = this.physics.position(a.idx);
      a.pos = p;
      a.vel = this.physics.velocity(a.idx);
      if (a.loco.type !== "inFlight" || a.disabled) continue;
      if (a.usableArms + a.usableLegs === 0) continue;
      if (this.tick - a.loco.kickTick < 10) continue;
      const surf = this.geo.nearestSurface(p, reach, true);
      if (!surf) continue;
      const vn = dot(a.vel, surf.normal);
      const speed = Math.hypot(a.vel[0], a.vel[1], a.vel[2]);
      const nearTarget = a.loco.targetPoint ? distance(p, a.loco.targetPoint) < 1.6 : false;
      const approaching = vn < -0.3;
      const drifting = speed < 0.8;
      if (!(approaching || nearTarget || drifting)) continue;
      if (vn > 1.0) continue;
      if (-vn > a.params.maxGrabSpeed || speed > a.params.maxGrabSpeed * 1.3) continue; // 速すぎて把持失敗
      this.grab(a, surf.point, surf.normal);
    }
  }

  private grab(a: AthleteRuntime, surfacePoint: Vec3, normal: Vec3): void {
    const r = RULES.bodyRadius;
    let pos: MutVec3 = [
      surfacePoint[0] + normal[0] * r,
      surfacePoint[1] + normal[1] * r,
      surfacePoint[2] + normal[2] * r,
    ];
    let nodeId: number | null = null;
    // 近接・低速条件下のみノードへスナップ
    let bestD = 1.2;
    for (const nd of this.graph.nodes) {
      const d = distance(nd.pos, pos);
      if (d < bestD && dot(nd.normal, normal) > 0.9) {
        bestD = d;
        nodeId = nd.id;
      }
    }
    if (nodeId !== null) {
      const nd = this.graph.nodes[nodeId]!;
      pos = [nd.pos[0], nd.pos[1], nd.pos[2]];
      normal = nd.normal;
    }
    this.physics.anchor(a.idx, pos);
    a.pos = pos;
    a.vel = [0, 0, 0];
    a.loco = {
      type: "anchored",
      nodeId,
      pos,
      normal: [normal[0], normal[1], normal[2]],
      sinceTick: this.tick,
      edges: null,
    };
    a.needsReeval = true;
  }

  private resolveShots(shots: ShotIntent[]): { shooter: number; target: number; limb: Limb }[] {
    const locks: { shooter: number; target: number; limb: Limb }[] = [];
    for (const s of shots) {
      const a = this.athletes[s.shooter]!;
      const obs = a.memory[s.target]!;
      const est = estimatePos(obs, this.tick);
      const eye = eyePos(a);
      const aimDir = normalize(sub(est, eye));
      // 照準誤差：能力・飛行中・逆腕・疲労・劣勢の圧力
      let sigma = a.params.aimSigmaDeg;
      let motion = 1;
      if (a.loco.type === "inFlight") motion *= 2.0;
      if (s.offHand) motion *= 1.8;
      const turnResidual = angleBetween(a.facing, aimDir) / AIM_FACING_TOLERANCE;
      motion *= 1 + 0.3 * turnResidual;
      sigma *= 1 + (motion - 1) * a.mods.aimMotionMult;
      // 追従誤差：視線に対する相対角速度が大きいほど照準がぶれる
      const relVel = sub(obs.vel, a.vel);
      const dist = Math.max(1, distance(est, eye));
      const lateral = cross(relVel, aimDir);
      const omegaDeg = Math.hypot(lateral[0], lateral[1], lateral[2]) / dist / DEG;
      sigma += TRACKING_SEC * omegaDeg * a.mods.aimMotionMult;
      sigma *= 1 + 0.5 * a.fatigue;
      // 静止して体を固定している射手は照準が安定する
      if (a.loco.type === "anchored" && this.tick - a.loco.sinceTick >= secToTicks(1)) sigma *= BRACED_AIM_MULT;
      // 同じ静止目標を撃ち続けると照準が収束する
      if (a.lastShotTarget === s.target && obs.anchored && a.loco.type === "anchored") {
        a.zeroIn = Math.min(ZERO_IN_MAX_STEPS, a.zeroIn + 1);
      } else {
        a.zeroIn = 0;
      }
      a.lastShotTarget = s.target;
      sigma *= 1 - ZERO_IN_STEP * a.zeroIn;
      const team = this.teams[a.team];
      if (team.situation === "behind" || team.situation === "endgame") {
        sigma *= 1 + 0.4 * a.params.pressureSensitivity * (team.situation === "behind" ? 1 : 0.5);
      }
      const dir = perturbDirection(aimDir, sigma, a.rng);
      const wallHit = this.geo.raycast(eye, dir, RULES.shotRange);
      const maxD = wallHit ? wallHit.dist : RULES.shotRange;
      let hitIdx = -1;
      let hitLimb: Limb | null = null;
      let hitD = maxD;
      for (const o of this.athletes) {
        if (o.idx === a.idx) continue;
        const h = rayAthlete(eye, dir, hitD, { center: o.pos, facing: o.facing, up: o.up });
        if (h && h.dist < hitD) {
          hitD = h.dist;
          hitIdx = o.idx;
          hitLimb = h.limb;
        }
      }
      a.cooldownTicks = secToTicks(a.params.shotCooldownSec);
      a.fatigue = Math.min(1, a.fatigue + 0.006 * a.params.fatigueRate);
      a.counters.shots++;
      this.firedThisTick.add(a.idx);
      const to: Vec3 = [eye[0] + dir[0] * hitD, eye[1] + dir[1] * hitD, eye[2] + dir[2] * hitD];
      const target = hitIdx >= 0 ? this.athletes[hitIdx]! : null;
      const friendly = target !== null && target.team === a.team;
      this.events.push({
        type: "shot",
        tick: this.tick,
        shooterId: a.id,
        from: [round2(eye[0]), round2(eye[1]), round2(eye[2])],
        to: [round2(to[0]), round2(to[1]), round2(to[2])],
        hitId: target ? target.id : null,
        limb: hitLimb,
        friendly,
      });
      if (!target || !hitLimb) continue;
      if (friendly) {
        a.counters.friendlyBlocks++;
        continue;
      }
      a.counters.hits++;
      locks.push({ shooter: a.idx, target: target.idx, limb: hitLimb });
    }
    return locks;
  }

  private applyLocks(locks: { shooter: number; target: number; limb: Limb }[]): void {
    for (const l of locks) {
      const t = this.athletes[l.target]!;
      const bit = LIMB_BIT[l.limb];
      if ((t.locks & bit) !== 0) continue; // ロック済み部位は追加効果なし
      const wasDisabled = t.disabled;
      const panelArm = t.operating ? t.panelArm() : null;
      t.locks |= bit;
      // 操作中の腕がロックされると操作が途切れる（起動進捗はリセットされる）
      if (panelArm === l.limb) {
        t.operating = null;
        t.regripTick = this.tick + secToTicks(REGRIP_SEC);
      }
      if (wasDisabled) continue;
      const shooter = this.athletes[l.shooter]!;
      shooter.counters.firstLocks++;
      shooter.counters.limbLocks[l.limb]++;
      this.events.push({
        type: "lock",
        tick: this.tick,
        shooterId: shooter.id,
        targetId: t.id,
        limb: l.limb,
        targetInFlight: t.loco.type === "inFlight",
        distance: Math.round(distance(shooter.pos, t.pos) * 10) / 10,
      });
      // 援護：味方のゲート担当の近くの敵を止めた
      const team = this.teams[shooter.team];
      for (const task of ["panelA", "panelB", "cross"] as const) {
        const h = team.tasks[task];
        if (h >= 0 && h !== shooter.idx && distance(this.athletes[h]!.pos, t.pos) < 15) {
          shooter.counters.supportLocks++;
          break;
        }
      }
      t.needsReeval = true;
      if (l.limb === "torso") {
        shooter.counters.torsoLocks++;
        t.counters.disabledTick = this.tick;
        this.events.push({ type: "disabled", tick: this.tick, athleteId: t.id, byId: shooter.id });
        // 胴体ロック：射撃・操作・意思決定停止、残留速度で漂う
        if (t.loco.type === "anchored") this.physics.release(t.idx, [0, 0, 0]);
        t.loco = { type: "disabled" };
        t.operating = null;
        t.wantsOperate = null;
        t.pendingKick = null;
        t.aimTargetIdx = -1;
        t.action = "Disabled";
      } else if (t.loco.type === "anchored" && t.usableArms + t.usableLegs === 0) {
        // 保持できる部位がなくなった
        this.physics.release(t.idx, [0, 0, 0]);
        t.loco = { type: "inFlight", targetNode: null, targetPoint: null, kickTick: this.tick, purpose: "Recover" };
        t.operating = null;
      }
      if (t.operating && t.usableArms === 0) t.operating = null;
    }
  }

  private panelOperator(gateTeam: TeamId, pid: PanelId): number {
    const panel = this.arena.gates[gateTeam].panels[pid];
    const attacker = otherTeam(gateTeam);
    let found = -1;
    for (const idx of this.teams[attacker].members) {
      const a = this.athletes[idx]!;
      if (a.disabled || a.operating !== pid || a.usableArms === 0) continue;
      if (distance(a.pos, panel.point) > RULES.panelRange) continue;
      const speed = Math.hypot(a.vel[0], a.vel[1], a.vel[2]);
      if (speed > RULES.panelMaxSpeed) continue;
      found = idx;
      break;
    }
    return found;
  }

  private updateGates(): void {
    const activationTicks = secToTicks(RULES.activationSec);
    for (const gateTeam of TEAM_IDS) {
      const g = this.gates[gateTeam];
      const attacker = otherTeam(gateTeam);
      const geom = this.arena.gates[gateTeam];
      const attackerTeam = this.teams[attacker];
      if (g.openTicksLeft > 0) {
        // 通過判定：外側→内側に開口部を横切る、起動に関与していない活動可能選手
        for (const idx of attackerTeam.members) {
          const a = this.athletes[idx]!;
          if (a.disabled || g.activators?.includes(idx)) continue;
          const before = (a.prevPos[0] - geom.planeX) * geom.inward;
          const after = (a.pos[0] - geom.planeX) * geom.inward;
          if (before < 0 && after >= 0) {
            const t = before / (before - after);
            const y = a.prevPos[1] + (a.pos[1] - a.prevPos[1]) * t;
            const z = a.prevPos[2] + (a.pos[2] - a.prevPos[2]) * t;
            if (Math.abs(y) < geom.halfSize && Math.abs(z) < geom.halfSize) {
              this.crossedBy[attacker] = a.id;
              a.counters.crossings++;
              a.counters.gateInvolvement++;
              this.events.push({ type: "gateCrossed", tick: this.tick, teamId: attacker, athleteId: a.id });
              break;
            }
          }
        }
        g.openTicksLeft--;
        if (g.openTicksLeft === 0) {
          g.activators = null;
          this.geo.setMembraneSolid(gateTeam, true);
          this.physics.setMembraneSolid(gateTeam, true);
          this.events.push({ type: "gateClosed", tick: this.tick, teamId: attacker });
        }
        continue;
      }
      const opA = this.panelOperator(gateTeam, "A");
      const opB = this.panelOperator(gateTeam, "B");
      for (const op of [opA, opB]) if (op >= 0) this.athletes[op]!.counters.panelTicks++;
      if (opA >= 0 && opB >= 0 && opA !== opB) {
        const samePair = g.operators && g.operators[0] === opA && g.operators[1] === opB;
        if (!samePair) {
          if (g.progressTicks > 0) {
            this.events.push({
              type: "activationInterrupted",
              tick: this.tick,
              teamId: attacker,
              progressSec: ticksToSec(g.progressTicks),
            });
          }
          g.progressTicks = 0;
          g.operators = [opA, opB];
          this.events.push({
            type: "activationStarted",
            tick: this.tick,
            teamId: attacker,
            operatorIds: [this.athletes[opA]!.id, this.athletes[opB]!.id],
          });
        }
        g.progressTicks++;
        attackerTeam.maxProgressTicks = Math.max(
          attackerTeam.maxProgressTicks,
          Math.min(g.progressTicks, activationTicks),
        );
        if (g.progressTicks >= activationTicks) {
          g.openTicksLeft = secToTicks(RULES.openSec);
          g.activators = [opA, opB];
          g.progressTicks = 0;
          g.operators = null;
          attackerTeam.gateOpens++;
          for (const op of [opA, opB]) this.athletes[op]!.counters.gateInvolvement++;
          this.geo.setMembraneSolid(gateTeam, false);
          this.physics.setMembraneSolid(gateTeam, false);
          this.events.push({
            type: "gateOpened",
            tick: this.tick,
            teamId: attacker,
            operatorIds: [this.athletes[opA]!.id, this.athletes[opB]!.id],
          });
          // 通過担当に即時再評価させる
          for (const idx of attackerTeam.members) this.athletes[idx]!.needsReeval = true;
        }
      } else if (g.progressTicks > 0) {
        this.events.push({
          type: "activationInterrupted",
          tick: this.tick,
          teamId: attacker,
          progressSec: ticksToSec(g.progressTicks),
        });
        g.progressTicks = 0;
        g.operators = null;
      }
    }
  }

  private activeCount(team: TeamId): number {
    let n = 0;
    for (const idx of this.teams[team].members) if (!this.athletes[idx]!.disabled) n++;
    return n;
  }

  private checkEnd(): void {
    // ゲート開門・全員胴体ロックは同一ティック内で対称に評価する
    const win: Record<TeamId, EndReason | null> = { blue: null, red: null };
    for (const t of TEAM_IDS) {
      if (this.crossedBy[t]) win[t] = "gate";
      else if (this.activeCount(otherTeam(t)) === 0) win[t] = "elimination";
    }
    if (win.blue && win.red) {
      this.finish(null, "simultaneous", "両陣営が同一ティックで勝利条件を満たした");
      return;
    }
    for (const t of TEAM_IDS) {
      const reason = win[t];
      if (reason) {
        const detail =
          reason === "gate" ? `${this.nameOf(this.crossedBy[t]!)}がゲートを通過` : "相手全員の胴体をロック";
        this.finish(t, reason, detail);
        return;
      }
    }
    if (this.tick >= this.durationTicks) {
      const pb = this.teams.blue.maxProgressTicks;
      const pr = this.teams.red.maxProgressTicks;
      if (pb !== pr) {
        const w: TeamId = pb > pr ? "blue" : "red";
        this.finish(
          w,
          "timeout",
          `最大起動進捗 ${ticksToSec(Math.max(pb, pr)).toFixed(1)}秒 対 ${ticksToSec(Math.min(pb, pr)).toFixed(1)}秒`,
        );
        return;
      }
      const ab = this.activeCount("blue");
      const ar = this.activeCount("red");
      if (ab !== ar) {
        const w: TeamId = ab > ar ? "blue" : "red";
        this.finish(w, "timeout", `起動進捗が同じため胴体未ロック人数 ${Math.max(ab, ar)} 対 ${Math.min(ab, ar)}`);
        return;
      }
      this.finish(null, "timeout", "起動進捗・胴体未ロック人数とも同じで引き分け");
    }
  }

  private nameOf(id: string): string {
    return this.athletes.find((a) => a.id === id)?.athlete.name ?? id;
  }

  private finish(winner: TeamId | null, reason: EndReason, detail: string): void {
    this.finished = true;
    this.winner = winner;
    this.endReason = reason;
    this.endDetail = detail;
    this.events.push({ type: "matchEnded", tick: this.tick, winner, reason, detail });
  }

  private updateCounters(): void {
    for (const a of this.athletes) {
      const v = voxelIndex(a.pos);
      if (!a.disabled) {
        a.counters.activeTicks++;
        a.counters.distance += distance(a.pos, a.prevPos);
        a.counters.voxels[v] = 1;
        this.teams[a.team].presence[v]! += 1;
        if (a.loco.type === "anchored") a.fatigue = Math.max(0, a.fatigue - a.params.fatigueRecovery / RULES.tickRate);
      }
    }
  }

  private recordFrame(): void {
    if (!this.frames) return;
    const f = this.frames.allocFrame();
    f[0] = this.tick;
    f[1] = this.gates.blue.progressTicks;
    f[2] = this.gates.blue.openTicksLeft;
    f[3] = this.gates.red.progressTicks;
    f[4] = this.gates.red.openTicksLeft;
    for (const a of this.athletes) {
      const b = 5 + a.idx * 12;
      f[b] = Math.round(a.pos[0] * POS_SCALE);
      f[b + 1] = Math.round(a.pos[1] * POS_SCALE);
      f[b + 2] = Math.round(a.pos[2] * POS_SCALE);
      f[b + 3] = Math.round(a.facing[0] * DIR_SCALE);
      f[b + 4] = Math.round(a.facing[1] * DIR_SCALE);
      f[b + 5] = Math.round(a.facing[2] * DIR_SCALE);
      f[b + 6] = Math.round(a.up[0] * DIR_SCALE);
      f[b + 7] = Math.round(a.up[1] * DIR_SCALE);
      f[b + 8] = Math.round(a.up[2] * DIR_SCALE);
      const loco = a.disabled ? 2 : a.loco.type === "inFlight" ? 1 : 0;
      let flags = (a.locks & FLAG.lockMask) | (loco << FLAG.locoShift);
      if (a.operating) flags |= FLAG.operating;
      if (a.aimTargetIdx >= 0) flags |= FLAG.aiming;
      if (this.firedThisTick.has(a.idx)) flags |= FLAG.fired;
      f[b + 9] = flags;
      f[b + 10] = a.aimTargetIdx + 1;
      f[b + 11] = a.task ? TASK_CODE[a.task] : 0;
    }
  }

  /** 試合結果（終了後に呼ぶ）。 */
  result(): MatchResult {
    const athleteStats = buildAthleteStats(this);
    const teamStats = buildTeamStats(this, athleteStats);
    const base = {
      matchId: this.config.matchId,
      seed: this.config.seed,
      mapId: this.config.mapId,
      simVersion: this.config.simVersion,
      winner: this.winner,
      reason: this.endReason,
      detail: this.endDetail,
      endTick: this.tick,
      durationSec: ticksToSec(this.tick),
      events: this.events.slice(),
      athleteStats,
      teamStats,
      decisions: this.decisions.slice(),
    };
    return { ...base, summary: summarizeMatch(this, base) };
  }

  free(): void {
    this.physics.free();
  }

  /** 決定論の検証などに使う簡易状態ハッシュ。 */
  stateHash(): string {
    let h = 0;
    for (const a of this.athletes) {
      for (const v of a.pos) h = (Math.imul(h, 31) + Math.round(v * 1000)) | 0;
      h = (Math.imul(h, 31) + a.locks) | 0;
    }
    return (h >>> 0).toString(16);
  }

  /** 攻撃方向（デバッグ表示用） */
  attackDir(team: TeamId): number {
    return attackSign(team);
  }
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}
