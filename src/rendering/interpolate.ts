import { ATHLETE_STRIDE, DIR_SCALE, FLAG, frameStride, HEADER_STRIDE, POS_SCALE } from "../simulation/replay/format";

/** 描画用に補間した1選手の状態（再利用するため可変）。 */
export type InterpAthlete = {
  pos: [number, number, number];
  vel: [number, number, number];
  facing: [number, number, number];
  up: [number, number, number];
  locks: number;
  loco: number;
  operating: boolean;
  aimTarget: number;
  task: number;
};

export type InterpFrame = {
  tick: number;
  gates: { blue: { progress: number; open: number }; red: { progress: number; open: number } };
  athletes: InterpAthlete[];
};

export function createInterpFrame(athleteCount: number): InterpFrame {
  return {
    tick: 0,
    gates: { blue: { progress: 0, open: 0 }, red: { progress: 0, open: 0 } },
    athletes: Array.from({ length: athleteCount }, () => ({
      pos: [0, 0, 0],
      vel: [0, 0, 0],
      facing: [1, 0, 0],
      up: [0, 0, 1],
      locks: 0,
      loco: 0,
      operating: false,
      aimTarget: -1,
      task: 0,
    })),
  };
}

/** フレームのティック（ヘッダ先頭）で二分探索し、tick 以下で最大のフレームを返す。 */
export function findFrame(frames: Int16Array, frameCount: number, stride: number, tick: number): number {
  let lo = 0;
  let hi = frameCount - 1;
  if (hi < 0) return -1;
  if (frames[hi * stride]! <= tick) return hi;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (frames[mid * stride]! <= tick) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

function nlerpInto(
  out: [number, number, number],
  a0: number,
  a1: number,
  a2: number,
  b0: number,
  b1: number,
  b2: number,
  t: number,
) {
  const x = a0 + (b0 - a0) * t;
  const y = a1 + (b1 - a1) * t;
  const z = a2 + (b2 - a2) * t;
  const len = Math.hypot(x, y, z) || 1;
  out[0] = x / len;
  out[1] = y / len;
  out[2] = z / len;
}

/** 表示ティック（小数可）で補間した状態を out に書き込む。フレームがなければ false。 */
export function sampleFrames(
  frames: Int16Array,
  frameCount: number,
  athleteCount: number,
  tick: number,
  out: InterpFrame,
): boolean {
  if (frameCount === 0) return false;
  const stride = frameStride(athleteCount);
  const f0 = Math.max(0, findFrame(frames, frameCount, stride, tick));
  const f1 = Math.min(frameCount - 1, f0 + 1);
  const t0 = frames[f0 * stride]!;
  const t1 = frames[f1 * stride]!;
  const t = f1 === f0 || t1 === t0 ? 0 : Math.min(1, Math.max(0, (tick - t0) / (t1 - t0)));
  const dtSec = Math.max(1, t1 - t0) / 60;
  const o0 = f0 * stride;
  const o1 = f1 * stride;
  out.tick = t0 + (t1 - t0) * t;
  // ゲート状態は離散値なので手前のフレームを使う
  out.gates.blue.progress = frames[o0 + 1]!;
  out.gates.blue.open = frames[o0 + 2]!;
  out.gates.red.progress = frames[o0 + 3]!;
  out.gates.red.open = frames[o0 + 4]!;
  for (let i = 0; i < athleteCount; i++) {
    const b0 = o0 + HEADER_STRIDE + i * ATHLETE_STRIDE;
    const b1 = o1 + HEADER_STRIDE + i * ATHLETE_STRIDE;
    const a = out.athletes[i]!;
    for (let k = 0; k < 3; k++) {
      const p0 = frames[b0 + k]! / POS_SCALE;
      const p1 = frames[b1 + k]! / POS_SCALE;
      a.pos[k] = p0 + (p1 - p0) * t;
      a.vel[k] = f1 === f0 ? 0 : (p1 - p0) / dtSec;
    }
    nlerpInto(
      a.facing,
      frames[b0 + 3]! / DIR_SCALE,
      frames[b0 + 4]! / DIR_SCALE,
      frames[b0 + 5]! / DIR_SCALE,
      frames[b1 + 3]! / DIR_SCALE,
      frames[b1 + 4]! / DIR_SCALE,
      frames[b1 + 5]! / DIR_SCALE,
      t,
    );
    nlerpInto(
      a.up,
      frames[b0 + 6]! / DIR_SCALE,
      frames[b0 + 7]! / DIR_SCALE,
      frames[b0 + 8]! / DIR_SCALE,
      frames[b1 + 6]! / DIR_SCALE,
      frames[b1 + 7]! / DIR_SCALE,
      frames[b1 + 8]! / DIR_SCALE,
      t,
    );
    const flags = frames[b0 + 9]!;
    a.locks = flags & FLAG.lockMask;
    a.loco = (flags & FLAG.locoMask) >> FLAG.locoShift;
    a.operating = (flags & FLAG.operating) !== 0;
    a.aimTarget = frames[b0 + 10]! - 1;
    a.task = frames[b0 + 11]!;
  }
  return true;
}

/** 選手の過去の軌跡（表示用）。 */
export function trailPositions(
  frames: Int16Array,
  frameCount: number,
  athleteCount: number,
  athlete: number,
  tick: number,
  seconds: number,
): number[] {
  const stride = frameStride(athleteCount);
  const end = findFrame(frames, frameCount, stride, tick);
  if (end < 0) return [];
  const startTick = tick - seconds * 60;
  const out: number[] = [];
  for (let f = end; f >= 0; f--) {
    if (frames[f * stride]! < startTick) break;
    const b = f * stride + HEADER_STRIDE + athlete * ATHLETE_STRIDE;
    out.push(frames[b]! / POS_SCALE, frames[b + 1]! / POS_SCALE, frames[b + 2]! / POS_SCALE);
  }
  return out;
}
