import type { TeamId } from "../../domain/match/types";
import type { MutVec3, Vec3 } from "../../shared/vec3";
import type { ArenaBox } from "./arena";

export type RayHit = Readonly<{ dist: number; boxIndex: number; normal: MutVec3 }>;

export type SurfaceQuery = Readonly<{
  point: MutVec3;
  normal: MutVec3;
  dist: number;
  boxIndex: number;
}>;

/**
 * 静的な軸平行ボックス群に対する幾何クエリ。
 * 射線の遮蔽判定、経路のクリアランス判定、接触面の検出に使う。
 * Rapier の剛体シミュレーションと同じボックス定義から構築するため結果は一致する。
 */
export class StaticGeometry {
  readonly boxes: readonly ArenaBox[];
  private readonly min: Float64Array;
  private readonly max: Float64Array;
  private readonly enabled: Uint8Array;

  constructor(boxes: readonly ArenaBox[]) {
    this.boxes = boxes;
    this.min = new Float64Array(boxes.length * 3);
    this.max = new Float64Array(boxes.length * 3);
    this.enabled = new Uint8Array(boxes.length).fill(1);
    boxes.forEach((b, i) => {
      for (let k = 0; k < 3; k++) {
        this.min[i * 3 + k] = b.center[k]! - b.half[k]!;
        this.max[i * 3 + k] = b.center[k]! + b.half[k]!;
      }
    });
  }

  /** ゲートの膜（閉門時のみ固体）を切り替える。 */
  setMembraneSolid(team: TeamId, solid: boolean): void {
    this.boxes.forEach((b, i) => {
      if (b.kind === "membrane" && b.gateTeam === team) this.enabled[i] = solid ? 1 : 0;
    });
  }

  isEnabled(i: number): boolean {
    return this.enabled[i] === 1;
  }

  /**
   * 半直線とボックスの最初の交差。origin がボックス内部にある場合は無視する
   * （射撃者・観測者が表面に接している場合の自己交差を避ける）。
   */
  raycast(origin: Vec3, dir: Vec3, maxDist: number, inflate = 0, skipMembranes = false): RayHit | null {
    let best = maxDist;
    let bestIndex = -1;
    let bestAxis = 0;
    let bestSign = 0;
    const n = this.boxes.length;
    for (let i = 0; i < n; i++) {
      if (this.enabled[i] === 0) continue;
      if (skipMembranes && this.boxes[i]!.kind === "membrane") continue;
      let tNear = -Infinity;
      let tFar = Infinity;
      let nearAxis = 0;
      let nearSign = 0;
      let miss = false;
      for (let k = 0; k < 3; k++) {
        const o = origin[k]!;
        const d = dir[k]!;
        const lo = this.min[i * 3 + k]! - inflate;
        const hi = this.max[i * 3 + k]! + inflate;
        if (Math.abs(d) < 1e-12) {
          if (o < lo || o > hi) {
            miss = true;
            break;
          }
          continue;
        }
        let t1 = (lo - o) / d;
        let t2 = (hi - o) / d;
        let sign = -1;
        if (t1 > t2) {
          const tmp = t1;
          t1 = t2;
          t2 = tmp;
          sign = 1;
        }
        if (t1 > tNear) {
          tNear = t1;
          nearAxis = k;
          nearSign = sign;
        }
        if (t2 < tFar) tFar = t2;
        if (tNear > tFar) {
          miss = true;
          break;
        }
      }
      if (miss || tFar < 0) continue;
      if (tNear < 0) continue; // 内部から開始
      if (tNear < best) {
        best = tNear;
        bestIndex = i;
        bestAxis = nearAxis;
        bestSign = nearSign;
      }
    }
    if (bestIndex < 0) return null;
    const normal: MutVec3 = [0, 0, 0];
    normal[bestAxis] = bestSign;
    return { dist: best, boxIndex: bestIndex, normal };
  }

  /** a→b の視線が静的ジオメトリに遮られないか。 */
  lineOfSight(a: Vec3, b: Vec3): boolean {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const dz = b[2] - a[2];
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (len < 1e-6) return true;
    const dir: Vec3 = [dx / len, dy / len, dz / len];
    return this.raycast(a, dir, len) === null;
  }

  /**
   * 半径 radius の球が a→b を移動できるか（ボックスを radius 膨張させた保守的判定）。
   * 始点・終点付近は trim だけ短縮して、出発面・到達面との接触を除外する。
   */
  segmentClear(a: Vec3, b: Vec3, radius: number, trim: number, skipMembranes = false): boolean {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const dz = b[2] - a[2];
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (len <= trim * 2) return true;
    const dir: Vec3 = [dx / len, dy / len, dz / len];
    const start: Vec3 = [a[0] + dir[0] * trim, a[1] + dir[1] * trim, a[2] + dir[2] * trim];
    if (this.pointInside(start, radius, skipMembranes)) return false;
    return this.raycast(start, dir, len - trim * 2, radius, skipMembranes) === null;
  }

  pointInside(p: Vec3, inflate = 0, skipMembranes = false): boolean {
    const n = this.boxes.length;
    for (let i = 0; i < n; i++) {
      if (this.enabled[i] === 0) continue;
      if (skipMembranes && this.boxes[i]!.kind === "membrane") continue;
      if (
        p[0] > this.min[i * 3]! - inflate &&
        p[0] < this.max[i * 3]! + inflate &&
        p[1] > this.min[i * 3 + 1]! - inflate &&
        p[1] < this.max[i * 3 + 1]! + inflate &&
        p[2] > this.min[i * 3 + 2]! - inflate &&
        p[2] < this.max[i * 3 + 2]! + inflate
      )
        return true;
    }
    return false;
  }

  /** p から maxDist 以内で最も近い表面。anchorableOnly なら把持可能な面のみ。 */
  nearestSurface(p: Vec3, maxDist: number, anchorableOnly: boolean): SurfaceQuery | null {
    let best: SurfaceQuery | null = null;
    const n = this.boxes.length;
    for (let i = 0; i < n; i++) {
      if (this.enabled[i] === 0) continue;
      const b = this.boxes[i]!;
      if (anchorableOnly && !b.anchorable) continue;
      const q: MutVec3 = [0, 0, 0];
      let inside = true;
      for (let k = 0; k < 3; k++) {
        const lo = this.min[i * 3 + k]!;
        const hi = this.max[i * 3 + k]!;
        const v = p[k]!;
        if (v < lo) {
          q[k] = lo;
          inside = false;
        } else if (v > hi) {
          q[k] = hi;
          inside = false;
        } else q[k] = v;
      }
      let dist: number;
      let normal: MutVec3;
      if (!inside) {
        const d: MutVec3 = [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
        dist = Math.sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]);
        normal = [d[0] / dist, d[1] / dist, d[2] / dist];
      } else {
        // 内部：最も近い面へ押し出す
        let bestPen = Infinity;
        let axis = 0;
        let sgn = 1;
        for (let k = 0; k < 3; k++) {
          const toLo = p[k]! - this.min[i * 3 + k]!;
          const toHi = this.max[i * 3 + k]! - p[k]!;
          if (toLo < bestPen) {
            bestPen = toLo;
            axis = k;
            sgn = -1;
          }
          if (toHi < bestPen) {
            bestPen = toHi;
            axis = k;
            sgn = 1;
          }
        }
        dist = 0;
        normal = [0, 0, 0];
        normal[axis] = sgn;
        q[axis] = sgn > 0 ? this.max[i * 3 + axis]! : this.min[i * 3 + axis]!;
      }
      if (dist <= maxDist && (!best || dist < best.dist)) {
        best = { point: q, normal, dist, boxIndex: i };
      }
    }
    return best;
  }
}
