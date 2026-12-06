import { beforeAll, describe, expect, it } from "vite-plus/test";
import { RULES, TICK_DT } from "../../src/domain/match/rules";
import { buildArena } from "../../src/simulation/physics/arena";
import { rayAthlete } from "../../src/simulation/physics/hitbox";
import { initPhysics, PhysicsWorld } from "../../src/simulation/physics/rapierWorld";
import { StaticGeometry } from "../../src/simulation/physics/staticGeometry";

beforeAll(async () => {
  await initPhysics();
});

/** 物理の許容誤差：位置 1cm、速度 1cm/s */
const POS_TOL = 0.01;
const VEL_TOL = 0.01;

describe("無重力物理", () => {
  it("把持していない選手は等速直線運動する（重力・減衰なし）", () => {
    const arena = buildArena("lattice");
    const world = new PhysicsWorld(arena.boxes);
    try {
      // 中央付近で障害物と干渉しない位置を探す
      const geo = new StaticGeometry(arena.boxes);
      const start: [number, number, number] = [0, 0, 18];
      expect(geo.pointInside(start, 1)).toBe(false);
      const i = world.addAthlete(start);
      world.release(i, [2, 0, 0]);
      for (let t = 0; t < 60; t++) world.step();
      const p = world.position(i);
      const v = world.velocity(i);
      expect(Math.abs(p[0] - (start[0] + 2))).toBeLessThan(POS_TOL);
      expect(Math.abs(p[1] - start[1])).toBeLessThan(POS_TOL);
      expect(Math.abs(p[2] - start[2])).toBeLessThan(POS_TOL);
      expect(Math.abs(v[0] - 2)).toBeLessThan(VEL_TOL);
    } finally {
      world.free();
    }
  });

  it("壁に当たると反発係数に応じて跳ね返り、コート外へ出ない", () => {
    const arena = buildArena("lattice");
    const world = new PhysicsWorld(arena.boxes);
    try {
      const i = world.addAthlete([0, 0, 17]);
      world.release(i, [0, 0, 6]);
      let maxZ = -Infinity;
      for (let t = 0; t < 120; t++) {
        world.step();
        maxZ = Math.max(maxZ, world.position(i)[2]);
      }
      const v = world.velocity(i);
      expect(maxZ).toBeLessThanOrEqual(RULES.court.z / 2 - RULES.bodyRadius + 0.05);
      expect(v[2]).toBeLessThan(0);
      expect(Math.abs(v[2])).toBeLessThanOrEqual(6 * RULES.restitution + 0.2);
    } finally {
      world.free();
    }
  });

  it("把持中（キネマティック）は動かず、離した時点の速度で発進する", () => {
    const arena = buildArena("lattice");
    const world = new PhysicsWorld(arena.boxes);
    try {
      const i = world.addAthlete([0, 0, 18]);
      world.anchor(i, [0, 0, 18]);
      for (let t = 0; t < 30; t++) world.step();
      expect(world.isAnchored(i)).toBe(true);
      expect(world.position(i)[2]).toBeCloseTo(18, 3);
      world.release(i, [0, -3, 0]);
      world.step();
      expect(world.isAnchored(i)).toBe(false);
      expect(world.velocity(i)[1]).toBeCloseTo(-3, 2);
      expect(world.position(i)[1]).toBeCloseTo(-3 * TICK_DT, 2);
    } finally {
      world.free();
    }
  });

  it("速度上限を超えない", () => {
    const arena = buildArena("lattice");
    const world = new PhysicsWorld(arena.boxes);
    try {
      const i = world.addAthlete([0, 0, 18]);
      world.release(i, [40, 0, 0]);
      world.step();
      const v = world.velocity(i);
      expect(Math.hypot(v[0], v[1], v[2])).toBeLessThanOrEqual(RULES.maxSpeed + 1e-3);
    } finally {
      world.free();
    }
  });
});

describe("遮蔽と部位判定", () => {
  it("射線上の障害物を検出する", () => {
    const arena = buildArena("pillars");
    const geo = new StaticGeometry(arena.boxes);
    const ob = arena.boxes.find((b) => b.kind === "obstacle")!;
    const a: [number, number, number] = [ob.center[0] - ob.half[0] - 2, ob.center[1], ob.center[2]];
    const b: [number, number, number] = [ob.center[0] + ob.half[0] + 2, ob.center[1], ob.center[2]];
    expect(geo.lineOfSight(a, b)).toBe(false);
  });

  it("胴体・頭・四肢を区別して命中部位を返す", () => {
    const frame = { center: [0, 0, 0] as const, facing: [1, 0, 0] as const, up: [0, 0, 1] as const };
    // 正面から胴体中心へ
    expect(rayAthlete([-5, 0, 0], [1, 0, 0], 10, frame)?.limb).toBe("torso");
    // 頭部は胴体扱い
    expect(rayAthlete([-5, 0, 0.5], [1, 0, 0], 10, frame)?.limb).toBe("torso");
    // 足元
    const low = rayAthlete([-5, 0.12, -0.6], [1, 0, 0], 10, frame);
    expect(low?.limb === "leftLeg" || low?.limb === "rightLeg").toBe(true);
    // 外れ
    expect(rayAthlete([-5, 3, 0], [1, 0, 0], 10, frame)).toBeNull();
  });
});
