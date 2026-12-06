import type { MatchConfig, MatchEvent, MatchResult } from "../../domain/match/types";

/**
 * リプレイのスナップショット形式（Int16 量子化）。
 * フレーム = ヘッダ5 + 選手16 × 12。
 *  ヘッダ: tick, blueGateProgress, blueGateOpenLeft, redGateProgress, redGateOpenLeft（ティック）
 *  選手: px,py,pz(×100), fx,fy,fz(×10000), ux,uy,uz(×10000), flags, aimTarget+1, task
 */
export const HEADER_STRIDE = 5;
export const ATHLETE_STRIDE = 12;
export const POS_SCALE = 100;
export const DIR_SCALE = 10000;

export function frameStride(athleteCount: number): number {
  return HEADER_STRIDE + athleteCount * ATHLETE_STRIDE;
}

/** flags のビット構成 */
export const FLAG = {
  lockMask: 0b11111,
  locoShift: 5, // 0=anchored 1=inFlight 2=disabled
  locoMask: 0b11 << 5,
  operating: 1 << 7,
  aiming: 1 << 8,
  fired: 1 << 9,
} as const;

export const TASK_CODE = { none: 0, panelA: 1, panelB: 2, cross: 3 } as const;

export type ReplayData = Readonly<{
  version: 1;
  config: MatchConfig;
  athleteIds: readonly string[];
  snapshotInterval: number;
  frames: Int16Array;
  frameCount: number;
  events: readonly MatchEvent[];
  result: MatchResult | null;
}>;

export type DecodedAthlete = {
  pos: [number, number, number];
  facing: [number, number, number];
  up: [number, number, number];
  locks: number;
  loco: 0 | 1 | 2;
  operating: boolean;
  aiming: boolean;
  fired: boolean;
  aimTarget: number;
  task: number;
};

export type DecodedFrame = {
  tick: number;
  gates: { blue: { progress: number; open: number }; red: { progress: number; open: number } };
  athletes: DecodedAthlete[];
};

export function decodeFrame(frames: Int16Array, frameIndex: number, athleteCount: number): DecodedFrame {
  const stride = frameStride(athleteCount);
  const o = frameIndex * stride;
  const athletes: DecodedAthlete[] = [];
  for (let i = 0; i < athleteCount; i++) {
    const b = o + HEADER_STRIDE + i * ATHLETE_STRIDE;
    const flags = frames[b + 9]!;
    athletes.push({
      pos: [frames[b]! / POS_SCALE, frames[b + 1]! / POS_SCALE, frames[b + 2]! / POS_SCALE],
      facing: [frames[b + 3]! / DIR_SCALE, frames[b + 4]! / DIR_SCALE, frames[b + 5]! / DIR_SCALE],
      up: [frames[b + 6]! / DIR_SCALE, frames[b + 7]! / DIR_SCALE, frames[b + 8]! / DIR_SCALE],
      locks: flags & FLAG.lockMask,
      loco: ((flags & FLAG.locoMask) >> FLAG.locoShift) as 0 | 1 | 2,
      operating: (flags & FLAG.operating) !== 0,
      aiming: (flags & FLAG.aiming) !== 0,
      fired: (flags & FLAG.fired) !== 0,
      aimTarget: frames[b + 10]! - 1,
      task: frames[b + 11]!,
    });
  }
  return {
    tick: frames[o]!,
    gates: {
      blue: { progress: frames[o + 1]!, open: frames[o + 2]! },
      red: { progress: frames[o + 3]!, open: frames[o + 4]! },
    },
    athletes,
  };
}

/** 2つのフレーム間を線形補間した位置（描画用）。 */
export function lerpPos(
  frames: Int16Array,
  stride: number,
  f0: number,
  f1: number,
  t: number,
  athlete: number,
): [number, number, number] {
  const b0 = f0 * stride + HEADER_STRIDE + athlete * ATHLETE_STRIDE;
  const b1 = f1 * stride + HEADER_STRIDE + athlete * ATHLETE_STRIDE;
  return [
    (frames[b0]! + (frames[b1]! - frames[b0]!) * t) / POS_SCALE,
    (frames[b0 + 1]! + (frames[b1 + 1]! - frames[b0 + 1]!) * t) / POS_SCALE,
    (frames[b0 + 2]! + (frames[b1 + 2]! - frames[b0 + 2]!) * t) / POS_SCALE,
  ];
}

/** 追記可能なフレームバッファ。 */
export class FrameBuffer {
  private data: Int16Array;
  private count = 0;
  readonly stride: number;

  constructor(athleteCount: number, initialFrames = 256) {
    this.stride = frameStride(athleteCount);
    this.data = new Int16Array(this.stride * initialFrames);
  }

  get frameCount(): number {
    return this.count;
  }

  appendRaw(frames: Int16Array): void {
    const n = Math.floor(frames.length / this.stride);
    this.ensure(this.count + n);
    this.data.set(frames.subarray(0, n * this.stride), this.count * this.stride);
    this.count += n;
  }

  /** 新しいフレーム領域を確保して返す（呼び出し側が書き込む）。 */
  allocFrame(): Int16Array {
    this.ensure(this.count + 1);
    const view = this.data.subarray(this.count * this.stride, (this.count + 1) * this.stride);
    this.count++;
    return view;
  }

  get frames(): Int16Array {
    return this.data.subarray(0, this.count * this.stride);
  }

  /** start 以降のフレームのコピー（Transferable 送信用）。 */
  sliceFrom(start: number): Int16Array {
    return this.data.slice(start * this.stride, this.count * this.stride);
  }

  private ensure(frames: number): void {
    if (frames * this.stride <= this.data.length) return;
    let cap = this.data.length / this.stride;
    while (cap < frames) cap *= 2;
    const next = new Int16Array(cap * this.stride);
    next.set(this.data.subarray(0, this.count * this.stride));
    this.data = next;
  }
}
