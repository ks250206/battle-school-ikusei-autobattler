import RAPIER from "@dimforge/rapier3d-compat";
import { RULES, TICK_DT } from "../../domain/match/rules";
import type { TeamId } from "../../domain/match/types";
import type { MutVec3, Vec3 } from "../../shared/vec3";
import type { ArenaBox } from "./arena";

let initPromise: Promise<void> | null = null;

/** Rapier WASM の初期化（1回だけ）。 */
export function initPhysics(): Promise<void> {
  if (!initPromise) {
    initPromise = RAPIER.init();
  }
  return initPromise;
}

const GROUP_STATIC = 0x0001;
const GROUP_ATHLETE = 0x0002;
// membership(上位16bit) | filter(下位16bit)
const STATIC_GROUPS = (GROUP_STATIC << 16) | GROUP_ATHLETE;
const ATHLETE_GROUPS = (GROUP_ATHLETE << 16) | (GROUP_STATIC | GROUP_ATHLETE);

/**
 * Rapier のアダプター。物理（剛体の衝突・慣性運動）だけを担当し、
 * ルール（ロック・ゲート・勝敗）は持たない。
 */
export class PhysicsWorld {
  private readonly world: RAPIER.World;
  private readonly bodies: RAPIER.RigidBody[] = [];
  private readonly membranes = new Map<TeamId, RAPIER.Collider>();

  constructor(boxes: readonly ArenaBox[]) {
    this.world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    this.world.timestep = TICK_DT;
    for (const b of boxes) {
      const desc = RAPIER.ColliderDesc.cuboid(b.half[0], b.half[1], b.half[2])
        .setTranslation(b.center[0], b.center[1], b.center[2])
        .setRestitution(RULES.restitution)
        .setFriction(0.3)
        .setCollisionGroups(STATIC_GROUPS);
      const col = this.world.createCollider(desc);
      if (b.kind === "membrane" && b.gateTeam) this.membranes.set(b.gateTeam, col);
    }
  }

  /** 選手の剛体を追加し、インデックスを返す。 */
  addAthlete(pos: Vec3): number {
    const bodyDesc = RAPIER.RigidBodyDesc.kinematicPositionBased()
      .setTranslation(pos[0], pos[1], pos[2])
      .lockRotations()
      .setCcdEnabled(true)
      .setLinearDamping(0)
      .setCanSleep(false);
    const body = this.world.createRigidBody(bodyDesc);
    const colDesc = RAPIER.ColliderDesc.ball(RULES.bodyRadius)
      .setMass(RULES.athleteMass)
      .setRestitution(RULES.restitution)
      .setFriction(0.3)
      .setCollisionGroups(ATHLETE_GROUPS);
    this.world.createCollider(colDesc, body);
    this.bodies.push(body);
    return this.bodies.length - 1;
  }

  setMembraneSolid(team: TeamId, solid: boolean): void {
    this.membranes.get(team)?.setEnabled(solid);
  }

  position(i: number): MutVec3 {
    const t = this.bodies[i]!.translation();
    return [t.x, t.y, t.z];
  }

  velocity(i: number): MutVec3 {
    const b = this.bodies[i]!;
    if (b.isKinematic()) return [0, 0, 0];
    const v = b.linvel();
    return [v.x, v.y, v.z];
  }

  /** アンカーに固定（キネマティック）。 */
  anchor(i: number, pos: Vec3): void {
    const b = this.bodies[i]!;
    b.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
    b.setTranslation({ x: pos[0], y: pos[1], z: pos[2] }, true);
    b.setNextKinematicTranslation({ x: pos[0], y: pos[1], z: pos[2] });
    b.setLinvel({ x: 0, y: 0, z: 0 }, true);
  }

  /** 把持を解除して慣性運動へ（キック・漂流）。 */
  release(i: number, vel: Vec3): void {
    const b = this.bodies[i]!;
    b.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
    b.setLinvel({ x: vel[0], y: vel[1], z: vel[2] }, true);
  }

  isAnchored(i: number): boolean {
    return this.bodies[i]!.isKinematic();
  }

  step(): void {
    this.world.step();
    // バランス用の安全制約：速度上限
    for (const b of this.bodies) {
      if (b.isKinematic()) continue;
      const v = b.linvel();
      const sp = Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
      if (sp > RULES.maxSpeed) {
        const k = RULES.maxSpeed / sp;
        b.setLinvel({ x: v.x * k, y: v.y * k, z: v.z * k }, true);
      }
    }
  }

  free(): void {
    this.world.free();
  }
}
