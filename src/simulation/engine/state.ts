import type { SkillModifiers } from "../../domain/athlete/skills";
import type { Athlete, Personality, Role } from "../../domain/athlete/types";
import { LIMB_BIT, type Limb, type MatchConfig, type PanelId, type TeamId } from "../../domain/match/types";
import type { PersonalWeights, Situation, TacticMode, Tactics } from "../../domain/team/tactics";
import type { Rng } from "../../shared/rng";
import type { MutVec3 } from "../../shared/vec3";
import type { NavEdge, NavGraph } from "../navigation/graph";
import type { Arena } from "../physics/arena";
import type { StaticGeometry } from "../physics/staticGeometry";
import type { AthleteParams } from "./params";

export type ActionKind =
  | "Observe"
  | "Aim"
  | "PlanTransit"
  | "Kick"
  | "Coast"
  | "Evade"
  | "Support"
  | "GuardGate"
  | "OperatePanel"
  | "CrossGate"
  | "Recover"
  | "Disabled";

export const ACTION_LABELS: Readonly<Record<ActionKind, string>> = {
  Observe: "観測",
  Aim: "照準",
  PlanTransit: "移動計画",
  Kick: "発進",
  Coast: "慣性飛行",
  Evade: "回避",
  Support: "援護",
  GuardGate: "ゲート防衛",
  OperatePanel: "パネル操作",
  CrossGate: "ゲート通過",
  Recover: "姿勢回復",
  Disabled: "行動不能",
};

export type Task = "panelA" | "panelB" | "cross";
export const TASKS: readonly Task[] = ["panelA", "panelB", "cross"];
export const TASK_LABELS: Readonly<Record<Task, string>> = {
  panelA: "パネルA",
  panelB: "パネルB",
  cross: "通過",
};

export type Observation = {
  idx: number;
  pos: MutVec3;
  vel: MutVec3;
  /** 観測したティック */
  tick: number;
  disabled: boolean;
  locks: number;
  anchored: boolean;
};

export type PendingObservation = Observation & { availableAt: number };

export type Locomotion =
  | {
      type: "anchored";
      nodeId: number | null;
      pos: MutVec3;
      normal: MutVec3;
      sinceTick: number;
      edges: NavEdge[] | null;
    }
  | {
      type: "inFlight";
      targetNode: number | null;
      targetPoint: MutVec3 | null;
      kickTick: number;
      purpose: ActionKind;
    }
  | { type: "disabled" };

export type KickCommand = {
  targetNode: number | null;
  targetPoint: MutVec3;
  purpose: ActionKind;
};

export type AthleteCounters = {
  shots: number;
  hits: number;
  firstLocks: number;
  torsoLocks: number;
  limbLocks: Record<Limb, number>;
  friendlyBlocks: number;
  distance: number;
  activeTicks: number;
  panelTicks: number;
  gateInvolvement: number;
  crossings: number;
  disabledTick: number | null;
  supportLocks: number;
  kicks: number;
  actionCounts: Record<string, number>;
  voxels: Uint8Array;
};

export class AthleteRuntime {
  readonly idx: number;
  readonly id: string;
  readonly team: TeamId;
  readonly number: number;
  readonly role: Role;
  readonly athlete: Athlete;
  readonly params: AthleteParams;
  readonly mods: SkillModifiers;
  readonly weights: PersonalWeights;
  readonly personality: Personality;
  readonly rng: Rng;
  readonly dominant: "left" | "right";

  locks = 0;
  loco: Locomotion;
  pos: MutVec3;
  prevPos: MutVec3;
  vel: MutVec3 = [0, 0, 0];
  facing: MutVec3;
  up: MutVec3;
  desiredFacing: MutVec3;
  fatigue = 0;
  cooldownTicks = 0;
  lastShotTarget = -1;
  zeroIn = 0;
  aimTargetIdx = -1;
  operating: PanelId | null = null;
  wantsOperate: PanelId | null = null;
  /** 操作中の腕をロックされた後、逆の腕で掴み直せるようになるティック */
  regripTick = 0;
  task: Task | null = null;
  /** チーム指示に従うか（指示更新ごとに抽選） */
  taskComply = true;
  complyRollTick = -100000;
  action: ActionKind = "Observe";
  actionSinceTick = 0;
  reasons: string[] = [];
  memory: (Observation | null)[];
  pending: PendingObservation[] = [];
  sharedTick: Int32Array;
  pendingKick: KickCommand | null = null;
  needsReeval = false;
  scanPhase = 0;
  lastDecisionKey = "";
  counters: AthleteCounters;

  constructor(init: {
    idx: number;
    id: string;
    team: TeamId;
    number: number;
    role: Role;
    athlete: Athlete;
    params: AthleteParams;
    mods: SkillModifiers;
    weights: PersonalWeights;
    rng: Rng;
    pos: MutVec3;
    normal: MutVec3;
    facing: MutVec3;
    athleteCount: number;
    voxelCount: number;
  }) {
    this.idx = init.idx;
    this.id = init.id;
    this.team = init.team;
    this.number = init.number;
    this.role = init.role;
    this.athlete = init.athlete;
    this.params = init.params;
    this.mods = init.mods;
    this.weights = init.weights;
    this.personality = init.athlete.personality;
    this.rng = init.rng;
    this.dominant = init.athlete.dominantHand;
    this.pos = init.pos;
    this.prevPos = [...init.pos];
    this.facing = init.facing;
    this.desiredFacing = [...init.facing];
    this.up = init.normal;
    this.loco = {
      type: "anchored",
      nodeId: null,
      pos: [...init.pos],
      normal: init.normal,
      sinceTick: 0,
      edges: null,
    };
    this.memory = Array.from({ length: init.athleteCount }, () => null);
    this.sharedTick = new Int32Array(init.athleteCount).fill(-1);
    this.counters = {
      shots: 0,
      hits: 0,
      firstLocks: 0,
      torsoLocks: 0,
      limbLocks: { leftArm: 0, rightArm: 0, leftLeg: 0, rightLeg: 0, torso: 0 },
      friendlyBlocks: 0,
      distance: 0,
      activeTicks: 0,
      panelTicks: 0,
      gateInvolvement: 0,
      crossings: 0,
      disabledTick: null,
      supportLocks: 0,
      kicks: 0,
      actionCounts: {},
      voxels: new Uint8Array(init.voxelCount),
    };
  }

  get disabled(): boolean {
    return (this.locks & LIMB_BIT.torso) !== 0;
  }

  isLocked(limb: Limb): boolean {
    return (this.locks & LIMB_BIT[limb]) !== 0;
  }

  get usableArms(): number {
    if (this.disabled) return 0;
    return (this.isLocked("leftArm") ? 0 : 1) + (this.isLocked("rightArm") ? 0 : 1);
  }

  get usableLegs(): number {
    if (this.disabled) return 0;
    return (this.isLocked("leftLeg") ? 0 : 1) + (this.isLocked("rightLeg") ? 0 : 1);
  }

  get dominantArm(): Limb {
    return this.dominant === "right" ? "rightArm" : "leftArm";
  }

  get offArm(): Limb {
    return this.dominant === "right" ? "leftArm" : "rightArm";
  }

  /** パネル操作に使う腕（逆腕を優先）。使える腕がなければ null。 */
  panelArm(): Limb | null {
    if (this.disabled) return null;
    if (!this.isLocked(this.offArm)) return this.offArm;
    if (!this.isLocked(this.dominantArm)) return this.dominantArm;
    return null;
  }

  /** 射撃に使える腕（パネル操作に占有されていない）。null なら射撃不可。 */
  shootingArm(): { limb: Limb; offHand: boolean } | null {
    if (this.disabled) return null;
    const free: Limb[] = [];
    if (!this.isLocked(this.dominantArm)) free.push(this.dominantArm);
    if (!this.isLocked(this.offArm)) free.push(this.offArm);
    // パネル操作は1本の腕を占有する（逆腕を優先して使う）
    if (this.operating) free.splice(free.length > 1 ? 1 : 0, 1);
    const limb = free[0];
    if (!limb) return null;
    return { limb, offHand: limb !== this.dominantArm };
  }

  get anchored(): boolean {
    return this.loco.type === "anchored";
  }
}

export type TeamRuntime = {
  id: TeamId;
  members: number[];
  captainIdx: number;
  tactics: Tactics;
  situation: Situation;
  mode: TacticMode;
  modeChangedTick: number;
  tasks: Record<"panelA" | "panelB" | "cross", number>;
  taskSince: Record<"panelA" | "panelB" | "cross", number>;
  nextAssignTick: number;
  board: (Observation | null)[];
  boardQueue: PendingObservation[];
  /** 敵ゲートでの最大起動進捗（ティック） */
  maxProgressTicks: number;
  gateOpens: number;
  reassignments: number;
  /** 自陣パネル・ゲート付近に敵がいる（と知っている）、または自陣ゲートが起動・開門中 */
  alert: boolean;
  /** 自陣ゲートが起動・開門中（スコアボード相当の公開情報） */
  gateUnderAttack: boolean;
  /** ボクセルごとの在圏ティック */
  presence: Float64Array;
};

/** ゲートの状態（キーは守備側の陣営）。 */
export type GateRuntime = {
  team: TeamId;
  progressTicks: number;
  operators: [number, number] | null;
  openTicksLeft: number;
  activators: [number, number] | null;
};

export type ShotIntent = { shooter: number; target: number; offHand: boolean };

/** AI・ルール処理が参照する試合コンテキスト。 */
export interface SimContext {
  readonly config: MatchConfig;
  readonly arena: Arena;
  readonly geo: StaticGeometry;
  readonly graph: NavGraph;
  readonly athletes: readonly AthleteRuntime[];
  readonly teams: Readonly<Record<TeamId, TeamRuntime>>;
  readonly gates: Readonly<Record<TeamId, GateRuntime>>;
  readonly durationTicks: number;
  tick: number;
  recordAssignment(team: TeamId, task: Task, athleteIdx: number, previousIdx: number, reason: string): void;
  recordModeChange(team: TeamId, situation: Situation, mode: TacticMode): void;
  recordDecision(a: AthleteRuntime, top: readonly { action: string; score: number }[]): void;
}
