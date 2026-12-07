/**
 * ZERO-G ACADEMY サウンドエンジン。
 *
 * 音声ファイルを一切使わず、Web Audio API（オシレーター・ノイズ・エンベロープ・パン・残響）だけで
 * 効果音と BGM を合成する。AudioContext が無い環境（Node / Vitest / 自動再生ブロック中のブラウザ）では
 * すべての公開メソッドが例外もログも出さずに no-op になる。
 *
 * 信号経路:
 *   SFX ボイス → sfxBus ─┐
 *   BGM ラン   → bgmBus ─┼→ mix → コンプレッサー → master（音量/ミュート）→ 出力
 *   残響・エコーの戻り ───┘
 */

export type SoundSettings = Readonly<{
  muted: boolean;
  masterVolume: number;
  sfxVolume: number;
  bgmVolume: number;
}>;

export const DEFAULT_SOUND_SETTINGS: SoundSettings = {
  muted: false,
  masterVolume: 0.7,
  sfxVolume: 0.85,
  bgmVolume: 0.4,
};

export type SfxKind =
  | "uiClick"
  | "uiConfirm"
  | "uiCancel"
  | "turnAdvance"
  | "trainComplete"
  | "trainGreat"
  | "statUp"
  | "skillUnlock"
  | "injury"
  | "eventAppear"
  | "choiceSelect"
  | "friendshipUp"
  | "matchStart"
  | "laserBlue"
  | "laserRed"
  | "limbLock"
  | "torsoDisable"
  | "wallKick"
  | "panelStart"
  | "panelPulse"
  | "gateOpen"
  | "gateCross"
  | "matchWin"
  | "matchLoss"
  | "graduationFanfare";

export type BgmTrack = "none" | "academy" | "match" | "matchClimax";

export type SfxOptions = Readonly<{ pitch?: number; pan?: number; gain?: number }>;

/** テストや特殊な埋め込み用。省略時は globalThis の AudioContext を使う。 */
export type SoundEngineOptions = Readonly<{ createContext?: () => AudioContext | null }>;

// ---------------------------------------------------------------------------
// 基本ユーティリティ
// ---------------------------------------------------------------------------

/** エンベロープ終端からオシレーター停止までの余白（クリックノイズ防止）。 */
const TAIL = 0.02;
const MIN_LEVEL = 0.0001;
/** 発音開始を現在時刻より少しだけ先に置き、スケジュール遅延によるアタック欠けを防ぐ。 */
const START_OFFSET = 0.004;
const PARAM_SMOOTHING = 0.015;
/** unlock() 直後、コンテキストがまだ起動中でも効果音を予約できる猶予（ミリ秒）。 */
const UNLOCK_GRACE_MS = 400;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function finiteOr(v: unknown, fallback: number): number {
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}

/** MIDI ノート番号 → 周波数(Hz)。 */
function hz(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}

function clampFreq(f: number): number {
  return clamp(f, 20, 18000);
}

function has(target: object, method: string): boolean {
  return typeof (target as Record<string, unknown>)[method] === "function";
}

function safeDisconnect(node: AudioNode): void {
  try {
    node.disconnect();
  } catch {
    // すでに切断済み
  }
}

/** xorshift32 によるホワイトノイズ。毎回同じ波形になるので音色が安定する。 */
function fillNoise(data: Float32Array, seed: number): void {
  let s = seed >>> 0 || 1;
  for (let i = 0; i < data.length; i++) {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    data[i] = (s >>> 0) / 2147483648 - 1;
  }
}

/** 減衰ノイズから作る簡易ルームリバーブのインパルス応答（後半ほど高域を落とす）。 */
function buildImpulse(ctx: AudioContext, sampleRate: number, seconds: number): AudioBuffer {
  const length = Math.max(1, Math.floor(sampleRate * seconds));
  const buffer = ctx.createBuffer(2, length, sampleRate);
  const fadeIn = Math.max(1, Math.min(length, Math.floor(sampleRate * 0.006)));
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    fillNoise(data, 0x9e3779b9 + ch * 7919);
    let lp = 0;
    for (let i = 0; i < length; i++) {
      const x = i / length;
      lp += (data[i] - lp) * (0.75 - 0.6 * x);
      const decay = (1 - x) ** 2 * Math.exp(-3.2 * x);
      data[i] = lp * decay * (i < fadeIn ? i / fadeIn : 1);
    }
  }
  return buffer;
}

// ---------------------------------------------------------------------------
// オーディオグラフ
// ---------------------------------------------------------------------------

type Graph = Readonly<{
  ctx: AudioContext;
  master: GainNode;
  sfxBus: GainNode;
  /** SFX の残響送り（sfxVolume に追従するポストフェーダー送り）。 */
  sfxSend: GainNode;
  bgmBus: GainNode;
  /** BGM の残響・エコー送り（bgmVolume に追従）。 */
  bgmSend: GainNode;
  echoDelay: DelayNode | null;
  noise: AudioBuffer;
  noiseSeconds: number;
  canPan: boolean;
}>;

function buildGraph(ctx: AudioContext): Graph {
  const sampleRate = Number.isFinite(ctx.sampleRate) && ctx.sampleRate > 0 ? ctx.sampleRate : 44100;

  const master = ctx.createGain();
  master.connect(ctx.destination);

  // 多重発音でもクリップしないよう、マスター手前でコンプレッサーに通す。
  const mix = ctx.createGain();
  if (has(ctx, "createDynamicsCompressor")) {
    const comp = ctx.createDynamicsCompressor();
    // リミッター寄りの設定。過大入力でも出力は約 -3dBFS で頭打ちになる（Chromium で実測）。
    comp.threshold.value = -12;
    comp.knee.value = 6;
    comp.ratio.value = 20;
    comp.release.value = 0.15;
    // Chromium のコンプレッサーは起動直後の約 200ms、ゲインが最大 12dB 落ち込む。
    // 立ち上がりの一瞬だけアタックを遅くして、アンロック直後の最初の音が小さくならないようにする。
    comp.attack.value = 1;
    comp.attack.setValueAtTime(0.002, ctx.currentTime + 0.06);
    // コンプレッサーの自動メイクアップゲイン（約 +6dB）を見込んでヘッドルームを確保する。
    mix.gain.value = 0.66;
    mix.connect(comp);
    comp.connect(master);
  } else {
    mix.gain.value = 0.9;
    mix.connect(master);
  }

  const sfxBus = ctx.createGain();
  const bgmBus = ctx.createGain();
  sfxBus.connect(mix);
  bgmBus.connect(mix);
  const sfxSend = ctx.createGain();
  const bgmSend = ctx.createGain();

  let reverbIn: GainNode | null = null;
  if (has(ctx, "createConvolver")) {
    const convolver = ctx.createConvolver();
    convolver.buffer = buildImpulse(ctx, sampleRate, 2.4);
    reverbIn = ctx.createGain();
    const reverbOut = ctx.createGain();
    reverbOut.gain.value = 0.7;
    reverbIn.connect(convolver);
    convolver.connect(reverbOut);
    reverbOut.connect(mix);
    sfxSend.connect(reverbIn);
    const bgmReverb = ctx.createGain();
    bgmReverb.gain.value = 0.5;
    bgmSend.connect(bgmReverb);
    bgmReverb.connect(reverbIn);
  }

  // テンポ同期エコー（BGM のアルペジオ・ベル用）。
  let echoDelay: DelayNode | null = null;
  if (has(ctx, "createDelay")) {
    echoDelay = ctx.createDelay(1.5);
    echoDelay.delayTime.value = 0.37;
    const echoIn = ctx.createGain();
    echoIn.gain.value = 0.3;
    const damp = ctx.createBiquadFilter();
    damp.type = "lowpass";
    damp.frequency.value = 2600;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.34;
    const echoOut = ctx.createGain();
    echoOut.gain.value = 0.6;
    bgmSend.connect(echoIn);
    echoIn.connect(echoDelay);
    echoDelay.connect(damp);
    damp.connect(feedback);
    feedback.connect(echoDelay);
    damp.connect(echoOut);
    echoOut.connect(mix);
    if (reverbIn) {
      const echoToReverb = ctx.createGain();
      echoToReverb.gain.value = 0.25;
      damp.connect(echoToReverb);
      echoToReverb.connect(reverbIn);
    }
  }

  const noiseSeconds = 2;
  const noise = ctx.createBuffer(1, Math.max(1, Math.floor(sampleRate * noiseSeconds)), sampleRate);
  fillNoise(noise.getChannelData(0), 0x2545f491);

  return {
    ctx,
    master,
    sfxBus,
    sfxSend,
    bgmBus,
    bgmSend,
    echoDelay,
    noise,
    noiseSeconds,
    canPan: has(ctx, "createStereoPanner"),
  };
}

// ---------------------------------------------------------------------------
// 発音部品（オシレーター／ノイズ + エンベロープ）
// ---------------------------------------------------------------------------

type FilterSpec = Readonly<{
  type: BiquadFilterType;
  freq: number;
  /** 指定すると freq から to へ指数スイープする。 */
  to?: number;
  /** スイープ時間（省略時は発音長）。 */
  time?: number;
  q?: number;
}>;

type EnvSpec = Readonly<{
  /** 発音開始のオフセット秒（SFX はボイス開始から、BGM は絶対時刻）。 */
  at?: number;
  dur: number;
  attack?: number;
  /** ピークを保持する時間（指数減衰エンベロープのみ）。 */
  hold?: number;
  /** 指定すると「持続 → 線形リリース」型のエンベロープになる。 */
  release?: number;
  peak: number;
  pan?: number;
  filter?: FilterSpec;
}>;

type ToneSpec = EnvSpec &
  Readonly<{
    type?: OscillatorType;
    freq: number;
    /** 指定すると freq から to へ指数グライドする。 */
    to?: number;
    glide?: number;
    detune?: number;
    /** FM 変調。depth は搬送波周波数に対する倍率で、decay 秒かけて減衰する。 */
    fm?: Readonly<{ ratio: number; depth: number; decay?: number }>;
  }>;

type NoiseSpec = EnvSpec & Readonly<{ rate?: number }>;

type EmitterHooks = Readonly<{
  started: (source: AudioScheduledSourceNode, end: number) => void;
  ended: () => void;
}>;

/** 1 つの出力先に向けてトーン／ノイズを発音する小さなシンセ。SFX と BGM の両方で共有する。 */
class Emitter {
  private readonly g: Graph;
  private readonly dest: AudioNode;
  private readonly base: number;
  private readonly pitch: number;
  private readonly hooks: EmitterHooks;

  constructor(g: Graph, dest: AudioNode, base: number, pitch: number, hooks: EmitterHooks) {
    this.g = g;
    this.dest = dest;
    this.base = base;
    this.pitch = pitch;
    this.hooks = hooks;
  }

  tone(s: ToneSpec): void {
    const { ctx } = this.g;
    const t = this.base + (s.at ?? 0);
    const f0 = clampFreq(s.freq * this.pitch);
    const osc = ctx.createOscillator();
    osc.type = s.type ?? "sine";
    osc.frequency.setValueAtTime(f0, t);
    if (s.to !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(clampFreq(s.to * this.pitch), t + Math.max(0.005, s.glide ?? s.dur));
    }
    if (s.detune) osc.detune.setValueAtTime(s.detune, t);

    const [env, end] = this.envelope(s, t);
    const stopAt = end + TAIL + 0.005;

    if (s.fm) {
      const mod = ctx.createOscillator();
      mod.frequency.setValueAtTime(clampFreq(f0 * s.fm.ratio), t);
      const index = ctx.createGain();
      const depth = Math.max(0.01, f0 * s.fm.depth);
      index.gain.setValueAtTime(depth, t);
      index.gain.exponentialRampToValueAtTime(depth * 0.03, t + Math.max(0.01, s.fm.decay ?? s.dur * 0.5));
      mod.connect(index);
      index.connect(osc.frequency);
      mod.start(t);
      mod.stop(stopAt);
    }

    this.filtered(osc, s, t).connect(env);
    osc.start(t);
    osc.stop(stopAt);
    this.finish(osc, env, s.pan, t, stopAt);
  }

  noise(s: NoiseSpec): void {
    const { ctx, noise, noiseSeconds } = this.g;
    const t = this.base + (s.at ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    if (s.rate !== undefined) src.playbackRate.value = clamp(s.rate, 0.1, 4);

    const [env, end] = this.envelope(s, t);
    const stopAt = end + TAIL + 0.005;
    this.filtered(src, s, t).connect(env);
    // 再生位置をずらして、同時発音したノイズ同士の位相干渉を避ける。
    src.start(t, Math.random() * (noiseSeconds - 0.1));
    src.stop(stopAt);
    this.finish(src, env, s.pan, t, stopAt);
  }

  private envelope(s: EnvSpec, t: number): [GainNode, number] {
    const env = this.g.ctx.createGain();
    const peak = Math.max(MIN_LEVEL, s.peak);
    const attack = Math.max(0.001, s.attack ?? 0.004);
    const end = t + Math.max(s.dur, attack + 0.01);
    const gain = env.gain;
    gain.value = 0;
    gain.setValueAtTime(0, t);
    gain.linearRampToValueAtTime(peak, t + attack);
    if (s.release !== undefined) {
      gain.setValueAtTime(peak, Math.max(t + attack, end - s.release));
      gain.linearRampToValueAtTime(0, end);
    } else {
      if (s.hold) gain.setValueAtTime(peak, Math.min(end - 0.005, t + attack + s.hold));
      gain.exponentialRampToValueAtTime(peak * 0.01, end);
      gain.linearRampToValueAtTime(0, end + TAIL);
    }
    return [env, end];
  }

  private filtered(source: AudioNode, s: EnvSpec, t: number): AudioNode {
    const spec = s.filter;
    if (!spec) return source;
    const filter = this.g.ctx.createBiquadFilter();
    filter.type = spec.type;
    filter.frequency.setValueAtTime(clampFreq(spec.freq * this.pitch), t);
    if (spec.to !== undefined) {
      const time = Math.max(0.005, spec.time ?? s.dur);
      filter.frequency.exponentialRampToValueAtTime(clampFreq(spec.to * this.pitch), t + time);
    }
    if (spec.q !== undefined) filter.Q.value = spec.q;
    source.connect(filter);
    return filter;
  }

  private finish(
    source: AudioScheduledSourceNode,
    env: GainNode,
    pan: number | undefined,
    t: number,
    stopAt: number,
  ): void {
    let tail: AudioNode = env;
    if (pan && this.g.canPan) {
      const panner = this.g.ctx.createStereoPanner();
      panner.pan.setValueAtTime(clamp(pan, -1, 1), t);
      env.connect(panner);
      tail = panner;
    }
    tail.connect(this.dest);
    this.hooks.started(source, stopAt);
    // 鳴り終えたら出力から切り離し、ノードをガベージコレクションに回す。
    source.onended = () => {
      safeDisconnect(tail);
      this.hooks.ended();
    };
  }
}

// ---------------------------------------------------------------------------
// 効果音の定義
// ---------------------------------------------------------------------------

type SfxDef = Readonly<{
  /** 同種の音を連続発音できる最短間隔（秒）。早送りや激しい撃ち合いでの飽和を防ぐ。 */
  minInterval: number;
  /** 同種の同時発音数の上限。 */
  maxVoices: number;
  /** 0=戦闘中の頻出音（混雑時は真っ先に間引く） / 1=通常 / 2=必ず鳴らす。 */
  priority: 0 | 1 | 2;
  /** 残響への送り量。 */
  send: number;
  /** 連打時の機械的な反復感を消すためのランダムなピッチ揺らぎ（±比率）。 */
  jitter?: number;
  build: (v: Emitter) => void;
}>;

/** 全 SFX 合計の同時発音数がこれを超えたら priority 0 を間引く。 */
const SOFT_VOICE_LIMIT = 14;
/** これを超えたら priority 2 以外をすべて間引く。 */
const HARD_VOICE_LIMIT = 24;

/** 金属的なアタックを持つベル／エレピ系の音。 */
function bell(v: Emitter, midi: number, at: number, dur: number, peak: number): void {
  const freq = hz(midi);
  v.tone({ freq, at, dur, attack: 0.002, peak, fm: { ratio: 3.5, depth: 0.9, decay: 0.08 } });
  v.tone({ freq: freq * 2, at, dur: dur * 0.45, attack: 0.002, peak: peak * 0.22 });
}

/** デチューンした 2 本のノコギリ波をローパスで開く、暖かいブラス系の音。 */
function brass(v: Emitter, midi: number, at: number, dur: number, peak: number): void {
  for (const detune of [-7, 7]) {
    v.tone({
      type: "sawtooth",
      freq: hz(midi),
      detune,
      at,
      dur,
      attack: 0.035,
      release: Math.min(0.5, dur * 0.35),
      peak: peak * 0.5,
      filter: { type: "lowpass", freq: 520, to: 2400, time: 0.12, q: 0.9 },
    });
  }
}

const SFX_DEFS: Record<SfxKind, SfxDef> = {
  // --- UI ---------------------------------------------------------------
  uiClick: {
    minInterval: 0.03,
    maxVoices: 3,
    priority: 2,
    send: 0,
    build: (v) => {
      v.tone({ freq: 1850, to: 1250, dur: 0.05, attack: 0.002, peak: 0.12 });
      v.noise({ dur: 0.018, attack: 0.001, peak: 0.045, filter: { type: "highpass", freq: 5200 } });
    },
  },
  uiConfirm: {
    minInterval: 0.06,
    maxVoices: 2,
    priority: 2,
    send: 0.08,
    build: (v) => {
      v.tone({ type: "triangle", freq: hz(81), dur: 0.11, peak: 0.13 });
      v.tone({ type: "triangle", freq: hz(88), at: 0.065, dur: 0.22, peak: 0.14 });
      v.tone({ freq: hz(100), at: 0.065, dur: 0.14, peak: 0.035 });
    },
  },
  uiCancel: {
    minInterval: 0.06,
    maxVoices: 2,
    priority: 2,
    send: 0.05,
    build: (v) => {
      const filter: FilterSpec = { type: "lowpass", freq: 2600 };
      v.tone({ type: "triangle", freq: hz(76), dur: 0.1, peak: 0.12, filter });
      v.tone({ type: "triangle", freq: hz(69), to: hz(68), at: 0.065, dur: 0.2, peak: 0.12, filter });
    },
  },
  choiceSelect: {
    minInterval: 0.06,
    maxVoices: 2,
    priority: 2,
    send: 0.1,
    build: (v) => {
      v.tone({
        type: "triangle",
        freq: hz(78),
        dur: 0.16,
        attack: 0.002,
        peak: 0.14,
        filter: { type: "lowpass", freq: 4200, to: 900 },
      });
      v.tone({ freq: hz(90), dur: 0.1, peak: 0.045 });
      v.noise({ dur: 0.012, attack: 0.001, peak: 0.035, filter: { type: "highpass", freq: 4000 } });
    },
  },

  // --- 育成 -------------------------------------------------------------
  turnAdvance: {
    minInterval: 0.12,
    maxVoices: 2,
    priority: 1,
    send: 0.12,
    build: (v) => {
      v.noise({ dur: 0.28, attack: 0.1, peak: 0.06, filter: { type: "bandpass", freq: 700, to: 3200, q: 1.2 } });
      v.tone({ freq: hz(72), to: hz(79), glide: 0.12, dur: 0.26, attack: 0.02, peak: 0.1 });
      v.tone({ freq: hz(84), at: 0.12, dur: 0.24, peak: 0.06 });
    },
  },
  trainComplete: {
    minInterval: 0.12,
    maxVoices: 2,
    priority: 1,
    send: 0.16,
    build: (v) => {
      [72, 76, 79].forEach((m, i) => v.tone({ type: "triangle", freq: hz(m), at: i * 0.075, dur: 0.3, peak: 0.12 }));
      bell(v, 84, 0.15, 0.5, 0.06);
    },
  },
  trainGreat: {
    minInterval: 0.2,
    maxVoices: 2,
    priority: 1,
    send: 0.3,
    build: (v) => {
      // Cmaj9 を駆け上がるきらめくアルペジオ。
      [72, 76, 79, 83, 86, 91].forEach((m, i) => bell(v, m, i * 0.06, 0.55 + i * 0.07, 0.1));
      [86, 91].forEach((m, i) => bell(v, m, 0.5 + i * 0.12, 0.6, 0.035));
      v.tone({ freq: hz(98), at: 0.36, dur: 0.8, attack: 0.01, peak: 0.04 });
      v.noise({ at: 0.08, dur: 0.7, attack: 0.25, peak: 0.022, filter: { type: "highpass", freq: 7000 } });
    },
  },
  statUp: {
    minInterval: 0.05,
    maxVoices: 3,
    priority: 1,
    send: 0.1,
    build: (v) => {
      v.tone({ freq: hz(76), to: hz(88), glide: 0.07, dur: 0.18, peak: 0.12 });
      v.tone({ type: "triangle", freq: hz(88), at: 0.06, dur: 0.16, peak: 0.055 });
    },
  },
  skillUnlock: {
    minInterval: 0.2,
    maxVoices: 2,
    priority: 1,
    send: 0.3,
    build: (v) => {
      v.tone({
        type: "sawtooth",
        freq: hz(57),
        to: hz(69),
        glide: 0.3,
        dur: 0.44,
        attack: 0.05,
        peak: 0.065,
        filter: { type: "lowpass", freq: 500, to: 4200, q: 4 },
      });
      [76, 83, 88, 95].forEach((m, i) => bell(v, m, 0.24 + i * 0.05, 0.95, 0.09));
      v.noise({ at: 0.2, dur: 0.7, attack: 0.1, peak: 0.025, filter: { type: "highpass", freq: 6000 } });
    },
  },
  injury: {
    minInterval: 0.2,
    maxVoices: 1,
    priority: 1,
    send: 0.1,
    build: (v) => {
      v.tone({ freq: 170, to: 52, glide: 0.22, dur: 0.4, attack: 0.003, peak: 0.34 });
      // 短 2 度でぶつけた不協和音。
      const filter: FilterSpec = { type: "lowpass", freq: 900 };
      v.tone({ type: "sawtooth", freq: hz(58), to: hz(55), dur: 0.45, attack: 0.01, peak: 0.065, filter });
      v.tone({ type: "sawtooth", freq: hz(59), to: hz(56), dur: 0.45, attack: 0.01, peak: 0.065, filter });
      v.noise({ dur: 0.13, attack: 0.002, peak: 0.15, filter: { type: "lowpass", freq: 1400, to: 300 } });
    },
  },
  eventAppear: {
    minInterval: 0.2,
    maxVoices: 2,
    priority: 1,
    send: 0.28,
    build: (v) => {
      bell(v, 79, 0, 0.65, 0.1);
      bell(v, 86, 0.13, 0.95, 0.1);
      v.tone({ freq: hz(67), dur: 0.55, attack: 0.12, peak: 0.035 });
    },
  },
  friendshipUp: {
    minInterval: 0.2,
    maxVoices: 2,
    priority: 1,
    send: 0.3,
    build: (v) => {
      [76, 80, 83, 88].forEach((m, i) => bell(v, m, i * 0.11, i === 3 ? 1 : 0.55, 0.085));
      for (const m of [64, 71]) v.tone({ freq: hz(m), dur: 1, attack: 0.16, release: 0.5, peak: 0.03 });
    },
  },

  // --- 試合 -------------------------------------------------------------
  matchStart: {
    minInterval: 0.5,
    maxVoices: 1,
    priority: 2,
    send: 0.22,
    build: (v) => {
      // 充填上昇 → コードスタブ + サブの打撃。
      v.tone({
        type: "sawtooth",
        freq: 110,
        to: 440,
        glide: 0.5,
        dur: 0.56,
        attack: 0.2,
        peak: 0.07,
        filter: { type: "lowpass", freq: 300, to: 3600, q: 3 },
      });
      v.noise({ dur: 0.55, attack: 0.45, peak: 0.06, filter: { type: "bandpass", freq: 500, to: 5000, q: 1.2 } });
      [57, 64, 69, 73, 76].forEach((m, i) =>
        v.tone({
          type: "sawtooth",
          freq: hz(m),
          detune: i % 2 === 0 ? -7 : 7,
          at: 0.52,
          dur: 0.95,
          peak: 0.045,
          filter: { type: "lowpass", freq: 3800, to: 900 },
        }),
      );
      v.tone({ freq: 110, to: 45, glide: 0.25, at: 0.52, dur: 0.55, attack: 0.003, peak: 0.32 });
      v.tone({ type: "square", freq: 220, at: 0.52, dur: 0.5, peak: 0.028, filter: { type: "lowpass", freq: 1200 } });
    },
  },
  laserBlue: {
    minInterval: 0.045,
    maxVoices: 4,
    priority: 0,
    send: 0.06,
    jitter: 0.035,
    build: (v) => {
      v.tone({ type: "triangle", freq: 2500, to: 620, glide: 0.1, dur: 0.14, attack: 0.002, peak: 0.11 });
      v.tone({ freq: 5000, to: 1300, glide: 0.07, dur: 0.09, attack: 0.002, peak: 0.04 });
      v.noise({ dur: 0.02, attack: 0.001, peak: 0.035, filter: { type: "highpass", freq: 6500 } });
    },
  },
  laserRed: {
    minInterval: 0.045,
    maxVoices: 4,
    priority: 0,
    send: 0.06,
    jitter: 0.035,
    build: (v) => {
      v.tone({
        type: "sawtooth",
        freq: 1150,
        to: 240,
        glide: 0.11,
        dur: 0.16,
        attack: 0.002,
        peak: 0.095,
        filter: { type: "lowpass", freq: 3600, to: 800, q: 3 },
      });
      v.tone({
        type: "square",
        freq: 575,
        to: 120,
        glide: 0.11,
        dur: 0.13,
        attack: 0.002,
        peak: 0.04,
        filter: { type: "lowpass", freq: 1800 },
      });
      v.noise({ dur: 0.03, attack: 0.001, peak: 0.05, filter: { type: "bandpass", freq: 2200, q: 1 } });
    },
  },
  limbLock: {
    minInterval: 0.05,
    maxVoices: 3,
    priority: 0,
    send: 0.12,
    jitter: 0.03,
    build: (v) => {
      // 金属的な電撃ピン + 短いバズ。
      v.tone({ freq: 1760, dur: 0.22, attack: 0.001, peak: 0.12, fm: { ratio: 3.53, depth: 1.4, decay: 0.09 } });
      v.tone({ freq: 2637, dur: 0.13, attack: 0.001, peak: 0.045, fm: { ratio: 2.76, depth: 0.8, decay: 0.05 } });
      v.tone({
        type: "sawtooth",
        freq: 97,
        at: 0.012,
        dur: 0.09,
        attack: 0.002,
        hold: 0.05,
        peak: 0.075,
        filter: { type: "bandpass", freq: 2300, q: 1.3 },
      });
      v.noise({ at: 0.012, dur: 0.05, attack: 0.002, peak: 0.03, filter: { type: "bandpass", freq: 4200, q: 2 } });
    },
  },
  torsoDisable: {
    minInterval: 0.08,
    maxVoices: 2,
    priority: 1,
    send: 0.18,
    jitter: 0.02,
    build: (v) => {
      // 重いサブドロップ + フィルターを通した破砕音。
      v.tone({ freq: 165, to: 34, glide: 0.42, dur: 0.62, attack: 0.004, hold: 0.05, peak: 0.4 });
      v.tone({
        type: "sawtooth",
        freq: 82,
        to: 30,
        glide: 0.4,
        dur: 0.46,
        peak: 0.065,
        filter: { type: "lowpass", freq: 600, to: 120 },
      });
      v.noise({ dur: 0.36, attack: 0.002, peak: 0.16, filter: { type: "bandpass", freq: 5200, to: 900, q: 0.9 } });
      v.noise({ at: 0.03, dur: 0.17, attack: 0.002, peak: 0.065, filter: { type: "highpass", freq: 7000 } });
      [3100, 4300, 2600, 3700].forEach((freq, i) =>
        v.tone({
          freq,
          at: 0.02 + i * 0.055,
          dur: 0.08,
          attack: 0.001,
          peak: 0.035,
          fm: { ratio: 2.4, depth: 0.7, decay: 0.03 },
        }),
      );
    },
  },
  wallKick: {
    minInterval: 0.06,
    maxVoices: 3,
    priority: 0,
    send: 0.05,
    jitter: 0.05,
    build: (v) => {
      // 引き締まった空圧サンプ。
      v.tone({ freq: 210, to: 58, glide: 0.07, dur: 0.13, attack: 0.002, peak: 0.2 });
      v.noise({ dur: 0.06, attack: 0.002, peak: 0.11, filter: { type: "bandpass", freq: 1500, to: 500, q: 0.8 } });
      v.noise({ at: 0.02, dur: 0.1, attack: 0.01, peak: 0.03, filter: { type: "highpass", freq: 5000 } });
    },
  },
  panelStart: {
    minInterval: 0.15,
    maxVoices: 2,
    priority: 1,
    send: 0.28,
    build: (v) => {
      // 倍音列を上昇するチャイム。
      [1, 1.5, 2, 2.5, 3, 4].forEach((harmonic, i) =>
        v.tone({
          freq: 440 * harmonic,
          at: i * 0.055,
          dur: 0.5 + i * 0.06,
          attack: 0.003,
          peak: 0.095 / (1 + i * 0.15),
          fm: { ratio: 2, depth: 0.3, decay: 0.05 },
        }),
      );
    },
  },
  panelPulse: {
    minInterval: 0.09,
    maxVoices: 2,
    priority: 0,
    send: 0.3,
    build: (v) => {
      // ソナー音。エコーは明示的な反復で作る。
      [0.1, 0.034, 0.013].forEach((peak, i) => v.tone({ freq: hz(86), at: i * 0.17, dur: 0.34, attack: 0.003, peak }));
      v.tone({ freq: hz(74), dur: 0.22, attack: 0.003, peak: 0.03 });
    },
  },
  gateOpen: {
    minInterval: 0.5,
    maxVoices: 1,
    priority: 2,
    send: 0.35,
    build: (v) => {
      // きらめくコードのスウェル。
      [50, 57, 62, 66, 69, 76].forEach((m, i) => {
        for (const detune of [-8, 8]) {
          v.tone({
            type: "sawtooth",
            freq: hz(m),
            detune,
            dur: 1.9,
            attack: 0.45,
            hold: 0.5,
            peak: i === 0 ? 0.03 : 0.022,
            filter: { type: "lowpass", freq: 500, to: 5200, time: 0.9, q: 2 },
          });
        }
      });
      [86, 90, 93, 98].forEach((m, i) => bell(v, m, 0.35 + i * 0.09, 1.1, 0.045));
      v.noise({ dur: 1.2, attack: 0.6, peak: 0.035, filter: { type: "highpass", freq: 5000 } });
      // SF 的な 2 音アラーム。
      for (let i = 0; i < 3; i++) {
        const filter: FilterSpec = { type: "bandpass", freq: 1800, q: 2 };
        v.tone({ type: "square", freq: hz(81), at: 0.1 + i * 0.3, dur: 0.15, hold: 0.08, peak: 0.04, filter });
        v.tone({ type: "square", freq: hz(86), at: 0.25 + i * 0.3, dur: 0.15, hold: 0.08, peak: 0.04, filter });
      }
      v.tone({ freq: 80, to: 40, glide: 0.5, dur: 0.95, attack: 0.004, peak: 0.28 });
    },
  },
  gateCross: {
    minInterval: 0.4,
    maxVoices: 1,
    priority: 2,
    send: 0.35,
    build: (v) => {
      // 共鳴スイープ → 勝利のコードスタブ。
      v.tone({
        type: "sawtooth",
        freq: 196,
        to: 1568,
        glide: 0.42,
        dur: 0.5,
        attack: 0.03,
        hold: 0.3,
        peak: 0.075,
        filter: { type: "bandpass", freq: 500, to: 6500, time: 0.42, q: 5 },
      });
      v.noise({ dur: 0.46, attack: 0.32, peak: 0.07, filter: { type: "bandpass", freq: 800, to: 7000, q: 1.1 } });
      [74, 78, 81, 86].forEach((m, i) =>
        v.tone({
          type: "sawtooth",
          freq: hz(m),
          detune: i % 2 === 0 ? -6 : 6,
          at: 0.4,
          dur: 1.15,
          peak: 0.048,
          filter: { type: "lowpass", freq: 5000, to: 1200 },
        }),
      );
      [86, 93, 98].forEach((m, i) => bell(v, m, 0.42 + i * 0.07, 1.2, 0.055));
      v.tone({ freq: 147, to: 73, glide: 0.2, at: 0.4, dur: 0.55, attack: 0.003, peak: 0.24 });
    },
  },
  matchWin: {
    minInterval: 1,
    maxVoices: 1,
    priority: 2,
    send: 0.3,
    build: (v) => {
      [67, 72, 76, 79].forEach((m, i) => brass(v, m, i * 0.12, 0.17, 0.11));
      for (const m of [60, 67, 72, 76, 79, 84]) brass(v, m, 0.5, 1.3, 0.055);
      [84, 91, 96].forEach((m, i) => bell(v, m, 0.52 + i * 0.09, 1.3, 0.05));
      v.tone({ freq: hz(36), at: 0.5, dur: 1.1, attack: 0.005, peak: 0.2 });
      v.noise({ at: 0.5, dur: 0.9, attack: 0.004, peak: 0.04, filter: { type: "highpass", freq: 6500 } });
    },
  },
  matchLoss: {
    minInterval: 1,
    maxVoices: 1,
    priority: 2,
    send: 0.32,
    build: (v) => {
      const filter: FilterSpec = { type: "lowpass", freq: 1800 };
      [76, 74, 72, 69].forEach((m, i) =>
        v.tone({ type: "triangle", freq: hz(m), at: i * 0.28, dur: 0.6, attack: 0.02, peak: 0.1, filter }),
      );
      for (const m of [45, 52, 57, 60]) {
        v.tone({ type: "triangle", freq: hz(m), at: 0.84, dur: 2, attack: 0.25, release: 1.2, peak: 0.05 });
      }
      v.tone({ freq: 110, to: 98, glide: 1.4, at: 0.84, dur: 1.8, attack: 0.1, peak: 0.1 });
    },
  },
  graduationFanfare: {
    minInterval: 2,
    maxVoices: 1,
    priority: 2,
    send: 0.38,
    build: (v) => {
      // Fmaj7 → G(add9) → Am7 → C(add9) の暖かいブラス + パッド進行。
      const chords = [
        { at: 0, dur: 1.25, bass: 41, pad: [53, 57, 60, 64], horns: [65, 69, 72] },
        { at: 1.1, dur: 1.25, bass: 43, pad: [55, 59, 62, 69], horns: [67, 71, 74] },
        { at: 2.2, dur: 1.25, bass: 45, pad: [57, 60, 64, 67], horns: [69, 72, 76] },
        { at: 3.3, dur: 3, bass: 36, pad: [55, 60, 64, 67, 74], horns: [72, 76, 79, 84] },
      ];
      for (const c of chords) {
        v.tone({ freq: hz(c.bass), at: c.at, dur: c.dur + 0.3, attack: 0.05, release: 0.5, peak: 0.15 });
        v.tone({
          type: "triangle",
          freq: hz(c.bass + 12),
          at: c.at,
          dur: c.dur + 0.3,
          attack: 0.05,
          release: 0.5,
          peak: 0.05,
        });
        for (const m of c.pad) {
          v.tone({
            type: "triangle",
            freq: hz(m),
            at: c.at,
            dur: c.dur + 0.4,
            attack: 0.18,
            release: 0.6,
            peak: 0.032,
          });
        }
        for (const m of c.horns) brass(v, m, c.at, c.dur, 0.065);
      }
      for (const at of [0, 3.3]) v.tone({ freq: 98, to: 62, glide: 0.25, at, dur: 0.7, attack: 0.004, peak: 0.18 });
      v.noise({ at: 2.95, dur: 0.36, attack: 0.32, peak: 0.035, filter: { type: "highpass", freq: 5000 } });
      v.noise({ at: 3.3, dur: 1.6, attack: 0.004, peak: 0.045, filter: { type: "highpass", freq: 6500 } });
      [84, 88, 91, 98].forEach((m, i) => bell(v, m, 3.55 + i * 0.11, 1.7, 0.055));
    },
  },
};

/** すべての効果音種別（設定画面の試聴やテストで使う）。 */
export const SFX_KINDS: readonly SfxKind[] = Object.keys(SFX_DEFS) as SfxKind[];

// ---------------------------------------------------------------------------
// BGM の定義
// ---------------------------------------------------------------------------

type BgmFamily = "academy" | "match";

type BgmRun = {
  readonly family: BgmFamily;
  /** 残響に送らないパート（ベース・ドラム）。 */
  readonly dry: GainNode;
  /** 残響・エコーに送るパート（パッド・ベル・アルペジオ）。 */
  readonly wet: GainNode;
  readonly dryEm: Emitter;
  readonly wetEm: Emitter;
  sources: { node: AudioScheduledSourceNode; end: number }[];
  step: number;
  nextTime: number;
  /** ミュートなどでスケジュールを止めている間 true。 */
  paused: boolean;
  /** クライマックス状態が続いているステップ数（レイヤーを滑らかに足すため）。 */
  climaxSteps: number;
  /** フェードアウト完了時刻（フェード中のランのみ意味を持つ）。 */
  killAt: number;
};

function familyOf(track: BgmTrack): BgmFamily | null {
  if (track === "academy") return "academy";
  if (track === "match" || track === "matchClimax") return "match";
  return null;
}

const SCHEDULER_INTERVAL_MS = 60;
const LOOKAHEAD = 0.3;
/** 非表示タブではタイマーが 1 秒刻みに間引かれるため、先読みを伸ばして途切れを防ぐ。 */
const LOOKAHEAD_HIDDEN = 1.6;
const MAX_STEPS_PER_TICK = 48;
/** トラックごとの音量補正（ヘッドレス Chromium でのレンダリング実測に基づく）。 */
const BGM_LEVEL: Record<BgmFamily, number> = { academy: 1.35, match: 1.2 };

// academy: 80 BPM、1 ステップ = 8 分音符、1 小節 = 8 ステップ、コードは 2 小節ごと。
const ACADEMY_STEP = 60 / 80 / 2;
const ACADEMY_CHORD_STEPS = 16;
/** [ルート(サブ), ...パッド構成音]。Cmaj9 → Am9 → Fmaj9 → Gsus(add9)。 */
const ACADEMY_CHORDS: readonly (readonly number[])[] = [
  [36, 48, 55, 64, 71, 74],
  [33, 45, 52, 60, 67, 71],
  [29, 41, 48, 57, 64, 67],
  [31, 43, 50, 57, 62, 69],
];
/** C メジャーペンタトニックのまばらなベルフレーズ（8 小節、0 は休符）。 */
const ACADEMY_BELLS: readonly number[] = [
  [76, 0, 0, 79, 0, 0, 0, 0],
  [0, 0, 74, 0, 0, 0, 81, 0],
  [0, 72, 0, 0, 76, 0, 0, 0],
  [0, 0, 0, 79, 0, 81, 0, 0],
  [81, 0, 0, 0, 84, 0, 0, 0],
  [0, 0, 79, 0, 0, 76, 0, 0],
  [74, 0, 0, 0, 0, 79, 0, 0],
  [0, 0, 76, 0, 74, 0, 0, 0],
].flat();

// match: 122 BPM、1 ステップ = 16 分音符、1 小節 = 16 ステップ、コードは 1 小節ごと。
const MATCH_STEP = 60 / 122 / 4;
const MATCH_BAR_STEPS = 16;
/** Dm → Dm → B♭ → C のルートと 3 度（短 3 度 / 長 3 度）。 */
const MATCH_ROOTS: readonly number[] = [38, 38, 34, 36];
const MATCH_THIRDS: readonly number[] = [3, 3, 4, 4];
/** シンコペーションしたベースライン（ルートからの半音、null は休符）。 */
const MATCH_BASS: readonly (number | null)[] = [0, null, 0, 12, null, 0, null, 12, 0, null, 0, 7, null, 0, 12, null];
const MATCH_ARP_VELOCITY: readonly number[] = [1, 0.5, 0.7, 0.5, 0.9, 0.5, 0.7, 0.6];

function scheduleAcademy(run: BgmRun, step: number, t: number): void {
  const { dryEm: dry, wetEm: wet } = run;

  if (step % ACADEMY_CHORD_STEPS === 0) {
    // 軌道ステーションの静かなパッド。ゆっくり立ち上がり、次のコードと重なりながら消える。
    const chord = ACADEMY_CHORDS[Math.floor(step / ACADEMY_CHORD_STEPS) % ACADEMY_CHORDS.length];
    const len = ACADEMY_CHORD_STEPS * ACADEMY_STEP;
    dry.tone({ freq: hz(chord[0]), at: t, dur: len + 2.4, attack: 1.6, release: 2.8, peak: 0.07 });
    dry.tone({
      type: "triangle",
      freq: hz(chord[0] + 12),
      at: t,
      dur: len + 2.4,
      attack: 1.6,
      release: 2.8,
      peak: 0.02,
    });
    chord.slice(1).forEach((m, i) => {
      const side = i % 2 === 0 ? -1 : 1;
      wet.tone({
        type: "triangle",
        freq: hz(m),
        detune: -5 * side,
        at: t,
        dur: len + 2.8,
        attack: 2.2,
        release: 3.2,
        peak: 0.034,
        pan: 0.45 * side,
      });
      wet.tone({
        type: "sawtooth",
        freq: hz(m),
        detune: 7 * side,
        at: t,
        dur: len + 2.8,
        attack: 2.8,
        release: 3.2,
        peak: 0.011,
        pan: -0.45 * side,
        filter: { type: "lowpass", freq: 600, to: 1500, time: len * 0.6, q: 0.7 },
      });
    });
    // 空調のようなごく薄い環境ノイズ。
    dry.noise({
      at: t,
      dur: len + 2.8,
      attack: 2.5,
      release: 3,
      peak: 0.012,
      filter: { type: "bandpass", freq: 280, to: 460, time: len, q: 0.6 },
    });
  }

  // まばらなペンタトニックのベル。ランダムに間引き／オクターブ上げして反復感を薄める。
  const note = ACADEMY_BELLS[step % ACADEMY_BELLS.length];
  if (note > 0 && Math.random() > 0.2) {
    const m = note < 84 && Math.random() < 0.14 ? note + 12 : note;
    const velocity = (m > note ? 0.6 : 1) * (0.7 + Math.random() * 0.3);
    const pan = Math.random() * 0.9 - 0.45;
    wet.tone({
      freq: hz(m),
      at: t,
      dur: 2.6,
      attack: 0.004,
      peak: 0.085 * velocity,
      pan,
      fm: { ratio: 4, depth: 0.6, decay: 0.18 },
    });
    wet.tone({ freq: hz(m + 12), at: t, dur: 0.9, attack: 0.004, peak: 0.014 * velocity, pan });
  }

  // 遠くのビーコン。
  if (step % 32 === 20) wet.tone({ freq: hz(96), at: t, dur: 0.9, attack: 0.004, peak: 0.012, pan: 0.3 });
}

function scheduleMatch(run: BgmRun, step: number, t: number, climax: boolean): void {
  const { dryEm: dry, wetEm: wet } = run;
  const s = step % MATCH_BAR_STEPS;
  const bar = Math.floor(step / MATCH_BAR_STEPS);
  const ci = bar % MATCH_ROOTS.length;
  const root = MATCH_ROOTS[ci];
  const third = MATCH_THIRDS[ci];
  // クライマックスのレイヤーは 1 小節かけて滑らかに足す。
  run.climaxSteps = climax ? run.climaxSteps + 1 : 0;
  const lift = Math.min(1, run.climaxSteps / MATCH_BAR_STEPS);

  // キック（4 つ打ち）。
  if (s % 4 === 0) {
    dry.tone({ freq: 135, to: 44, glide: 0.08, at: t, dur: 0.17, attack: 0.002, peak: 0.26 + 0.06 * lift });
    dry.noise({ at: t, dur: 0.012, attack: 0.001, peak: 0.035, filter: { type: "highpass", freq: 3000 } });
  }

  // 推進力のあるシンセベース。
  const bass = MATCH_BASS[s];
  if (bass !== null) {
    const freq = hz(root + bass);
    dry.tone({
      type: "sawtooth",
      freq,
      at: t,
      dur: 0.2,
      attack: 0.004,
      peak: 0.1,
      filter: { type: "lowpass", freq: 1500 + 900 * lift, to: 240, time: 0.13, q: 4 },
    });
    dry.tone({ freq, at: t, dur: 0.18, attack: 0.004, peak: 0.1 });
  }

  // ハイハット（裏拍の 8 分にアクセント）。
  const offbeat = s % 4 === 2;
  dry.noise({
    at: t,
    dur: offbeat ? 0.07 + 0.03 * lift : 0.035,
    attack: 0.001,
    peak: offbeat ? 0.07 : s % 2 === 0 ? 0.04 : 0.022 + 0.022 * lift,
    pan: 0.25,
    filter: { type: "highpass", freq: 7800 },
  });

  // スネア（2・4 拍、3 小節目から）。
  if (bar >= 2 && (s === 4 || s === 12)) {
    dry.noise({
      at: t,
      dur: 0.13,
      attack: 0.001,
      peak: 0.07 + 0.05 * lift,
      pan: -0.1,
      filter: { type: "bandpass", freq: 1900, q: 0.8 },
    });
    dry.tone({ type: "triangle", freq: 210, to: 150, at: t, dur: 0.08, attack: 0.001, peak: 0.05 });
  }

  // 薄いコードパッド。
  if (s === 0) {
    const len = MATCH_BAR_STEPS * MATCH_STEP;
    for (const m of [root + 24, root + 24 + third, root + 31]) {
      for (const detune of [-8, 8]) {
        wet.tone({
          type: "sawtooth",
          freq: hz(m),
          detune,
          at: t,
          dur: len + 0.5,
          attack: 0.2,
          release: 0.6,
          peak: 0.012,
          pan: detune < 0 ? -0.4 : 0.4,
          filter: { type: "lowpass", freq: 700 + 900 * lift, q: 0.7 },
        });
      }
    }
  }

  // 控えめなアルペジオ（2 小節目から）。
  if (bar >= 1) {
    const tones = [0, 7, 12, 12 + third, 19, 12 + third, 12, 7];
    wet.tone({
      type: "triangle",
      freq: hz(root + 24 + tones[step % 8]),
      at: t,
      dur: 0.17,
      attack: 0.003,
      peak: 0.04 * MATCH_ARP_VELOCITY[step % 8],
      pan: -0.3,
      filter: { type: "lowpass", freq: 2600, to: 900 },
    });
  }

  if (lift <= 0) return;

  // --- クライマックス（ゲート開放後）の追加レイヤー ---
  // 1 オクターブ上の明るいリードアルペジオ。
  const lead = [0, 7, 12, 7, 12 + third, 7, 12, 14, 0, 7, 12, 7, 19, 12 + third, 12, 7];
  wet.tone({
    type: "sawtooth",
    freq: hz(root + 36 + lead[s]),
    at: t,
    dur: 0.11,
    attack: 0.003,
    peak: 0.032 * lift * (s % 2 === 0 ? 1 : 0.7),
    pan: 0.3,
    filter: { type: "lowpass", freq: 6000, to: 2200, time: 0.09, q: 2 },
  });
  // 裏拍で脈打つ切迫したサブパルス。
  if (offbeat) {
    dry.tone({ freq: hz(root), at: t, dur: 0.2, attack: 0.012, hold: 0.05, peak: 0.2 * lift });
    dry.tone({ type: "triangle", freq: hz(root + 12), at: t, dur: 0.16, attack: 0.012, peak: 0.045 * lift });
  }
  // 4 小節目はライザーとスネアロールで次の周回へ押し出す。
  if (ci === MATCH_ROOTS.length - 1) {
    if (s === 0) {
      const len = MATCH_BAR_STEPS * MATCH_STEP;
      dry.noise({
        at: t,
        dur: len,
        attack: len * 0.94,
        peak: 0.05 * lift,
        filter: { type: "bandpass", freq: 600, to: 6000, q: 1.5 },
      });
    }
    if (s >= 12 && s % 4 !== 0) {
      dry.noise({
        at: t,
        dur: 0.09,
        attack: 0.001,
        peak: (0.04 + 0.015 * (s - 12)) * lift,
        filter: { type: "bandpass", freq: 1900, q: 0.8 },
      });
    }
  }
}

// ---------------------------------------------------------------------------
// エンジン本体
// ---------------------------------------------------------------------------

type SfxState = { last: number; ends: number[] };

function defaultCreateContext(): AudioContext | null {
  const scope = globalThis as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
  const Ctor = scope.AudioContext ?? scope.webkitAudioContext;
  if (typeof Ctor !== "function") return null;
  try {
    return new Ctor({ latencyHint: "interactive" });
  } catch {
    return new Ctor();
  }
}

function pruneEnds(ends: number[], now: number): number[] {
  return ends.length > 0 && ends.some((end) => end <= now) ? ends.filter((end) => end > now) : ends;
}

export class SoundEngine {
  private readonly createContext: () => AudioContext | null;
  private settings: SoundSettings = DEFAULT_SOUND_SETTINGS;
  private graph: Graph | null = null;
  /** コンテキスト生成の失敗回数。繰り返し失敗する環境では再試行をやめる。 */
  private failures = 0;
  private track: BgmTrack = "none";
  private run: BgmRun | null = null;
  private fading: BgmRun[] = [];
  private ticker: ReturnType<typeof setInterval> | null = null;
  private readonly sfxState = new Map<SfxKind, SfxState>();
  private activeEnds: number[] = [];
  /** 直近の unlock() の実時刻。同じ操作で鳴らした最初のクリック音を取りこぼさないために使う。 */
  private unlockedAt = Number.NEGATIVE_INFINITY;

  constructor(options: SoundEngineOptions = {}) {
    this.createContext = options.createContext ?? defaultCreateContext;
  }

  /**
   * ユーザー操作（クリック・キー入力）のハンドラから呼ぶ。
   * AudioContext を生成／再開し、予約されていた BGM があれば開始する。何度呼んでもよい。
   */
  unlock(): void {
    try {
      const g = this.ensureGraph();
      if (!g) return;
      if (g.ctx.state !== "running") {
        this.unlockedAt = Date.now();
        const resumed: unknown = g.ctx.resume();
        if (resumed instanceof Promise) {
          void resumed.then(
            () => this.syncBgm(),
            () => undefined,
          );
        }
      }
      this.syncBgm();
    } catch {
      // 音が出せない環境では黙って何もしない
    }
  }

  /** 音量設定を反映する。値は 0..1 に丸め、稼働中のゲインノードへ即座に適用する。 */
  setSettings(settings: SoundSettings): void {
    try {
      // 保存データ由来の壊れた値でも落ちないよう、型を信用せずに検証する。
      const raw: Partial<Record<keyof SoundSettings, unknown>> | null =
        typeof settings === "object" && settings !== null ? settings : null;
      if (!raw) return;
      const prev = this.settings;
      this.settings = {
        muted: raw.muted === true,
        masterVolume: clamp(finiteOr(raw.masterVolume, prev.masterVolume), 0, 1),
        sfxVolume: clamp(finiteOr(raw.sfxVolume, prev.sfxVolume), 0, 1),
        bgmVolume: clamp(finiteOr(raw.bgmVolume, prev.bgmVolume), 0, 1),
      };
      this.applyVolumes(false);
      // ミュート解除時に BGM をすぐ再開する。
      this.tick();
    } catch {
      // no-op
    }
  }

  getSettings(): SoundSettings {
    return this.settings;
  }

  /** 効果音を鳴らす。未アンロック・ミュート中・間引き対象のときは何もしない。 */
  playSfx(kind: SfxKind, opts?: SfxOptions): void {
    try {
      const g = this.graph;
      if (!g) return;
      if (g.ctx.state !== "running") {
        // 停止中に溜め込むと再開時にまとめて鳴ってしまうので捨てる。
        // ただし unlock() 直後の起動待ちだけは予約を許し、最初のクリック音を鳴らす。
        if (g.ctx.state !== "suspended" || Date.now() - this.unlockedAt > UNLOCK_GRACE_MS) return;
      }
      const def = SFX_DEFS[kind] as SfxDef | undefined;
      if (!def) return;
      const { muted, masterVolume, sfxVolume } = this.settings;
      if (muted || masterVolume <= 0 || sfxVolume <= 0) return;
      const gain = clamp(finiteOr(opts?.gain, 1), 0, 2);
      if (gain <= 0) return;

      const now = g.ctx.currentTime;
      let state = this.sfxState.get(kind);
      if (!state) {
        state = { last: Number.NEGATIVE_INFINITY, ends: [] };
        this.sfxState.set(kind, state);
      }
      // 種別ごとの最短間隔と同時発音数。
      if (now - state.last < def.minInterval) return;
      state.ends = pruneEnds(state.ends, now);
      if (state.ends.length >= def.maxVoices) return;
      // 全体の同時発音数（優先度の低い音から間引く）。
      this.activeEnds = pruneEnds(this.activeEnds, now);
      const active = this.activeEnds.length;
      if (active >= HARD_VOICE_LIMIT && def.priority < 2) return;
      if (active >= SOFT_VOICE_LIMIT && def.priority < 1) return;

      const jitter = def.jitter ? 1 + (Math.random() * 2 - 1) * def.jitter : 1;
      const pitch = clamp(finiteOr(opts?.pitch, 1), 0.25, 4) * jitter;
      const pan = clamp(finiteOr(opts?.pan, 0), -1, 1);
      // 同種の音が重なるほど 1 発あたりを下げ、総音量が積み上がらないようにする。
      const duck = 1 / (1 + 0.3 * state.ends.length);

      state.last = now;
      const end = this.spawnVoice(g, def, pitch, pan, gain * duck);
      state.ends.push(end);
      this.activeEnds.push(end);
    } catch {
      // no-op
    }
  }

  /** BGM を切り替える（クロスフェード）。同じトラックの指定は何もしない。未アンロック時は予約のみ。 */
  setBgm(track: BgmTrack): void {
    try {
      const next: BgmTrack = track === "academy" || track === "match" || track === "matchClimax" ? track : "none";
      if (next === this.track) return;
      this.track = next;
      this.syncBgm();
    } catch {
      // no-op
    }
  }

  stopBgm(): void {
    this.setBgm("none");
  }

  /** すべての音を止めて AudioContext を解放する。その後 unlock() で再び使える。 */
  dispose(): void {
    try {
      this.stopTicker();
      const g = this.graph;
      this.graph = null;
      const runs = this.run ? [this.run, ...this.fading] : this.fading;
      this.run = null;
      this.fading = [];
      this.track = "none";
      this.failures = 0;
      this.sfxState.clear();
      this.activeEnds = [];
      this.unlockedAt = Number.NEGATIVE_INFINITY;
      if (!g) return;
      for (const run of runs) this.killRun(run);
      safeDisconnect(g.master);
      this.closeContext(g.ctx);
    } catch {
      // no-op
    }
  }

  // --- 内部実装 -----------------------------------------------------------

  private ensureGraph(): Graph | null {
    if (this.graph) {
      if (this.graph.ctx.state !== "closed") return this.graph;
      // 外部要因で閉じられたコンテキストは作り直す。
      this.stopTicker();
      this.graph = null;
      this.run = null;
      this.fading = [];
    }
    if (this.failures >= 3) return null;
    let ctx: AudioContext | null = null;
    try {
      ctx = this.createContext();
      if (!ctx) return null;
      this.graph = buildGraph(ctx);
    } catch {
      this.failures++;
      if (ctx) this.closeContext(ctx);
      return null;
    }
    this.sfxState.clear();
    this.activeEnds = [];
    this.applyVolumes(true);
    return this.graph;
  }

  private closeContext(ctx: AudioContext): void {
    try {
      const closed: unknown = ctx.close();
      if (closed instanceof Promise) void closed.catch(() => undefined);
    } catch {
      // すでに閉じている
    }
  }

  private applyVolumes(immediate: boolean): void {
    const g = this.graph;
    if (!g) return;
    const { muted, masterVolume, sfxVolume, bgmVolume } = this.settings;
    const now = g.ctx.currentTime;
    const set = (param: AudioParam, value: number): void => {
      // 生成直後以外は短い時定数で追従させ、スライダー操作時のジッパーノイズを防ぐ。
      if (immediate) param.value = value;
      else param.setTargetAtTime(value, now, PARAM_SMOOTHING);
    };
    set(g.master.gain, muted ? 0 : masterVolume);
    set(g.sfxBus.gain, sfxVolume);
    set(g.sfxSend.gain, sfxVolume);
    set(g.bgmBus.gain, bgmVolume);
    set(g.bgmSend.gain, bgmVolume);
  }

  /** 1 発の効果音ボイスを組み立てて鳴らし、鳴り終わる時刻を返す。 */
  private spawnVoice(g: Graph, def: SfxDef, pitch: number, pan: number, gain: number): number {
    const { ctx } = g;
    const t0 = ctx.currentTime + START_OFFSET;
    const input = ctx.createGain();
    input.gain.value = gain;
    const nodes: AudioNode[] = [input];
    let out: AudioNode = input;
    if (pan !== 0 && g.canPan) {
      const panner = ctx.createStereoPanner();
      panner.pan.value = pan;
      input.connect(panner);
      nodes.push(panner);
      out = panner;
    }
    out.connect(g.sfxBus);
    if (def.send > 0) {
      const send = ctx.createGain();
      send.gain.value = def.send;
      out.connect(send);
      send.connect(g.sfxSend);
      nodes.push(send);
    }

    let pending = 0;
    let end = t0;
    const release = (): void => {
      for (const node of nodes) safeDisconnect(node);
    };
    const emitter = new Emitter(g, input, t0, pitch, {
      started: (_source, sourceEnd) => {
        pending++;
        if (sourceEnd > end) end = sourceEnd;
      },
      ended: () => {
        if (--pending === 0) release();
      },
    });
    try {
      def.build(emitter);
    } finally {
      if (pending === 0) release();
    }
    return end;
  }

  private bgmAudible(): boolean {
    const { muted, masterVolume, bgmVolume } = this.settings;
    return !muted && masterVolume > 0 && bgmVolume > 0;
  }

  /** 希望トラック（this.track）と実際のランを一致させる。 */
  private syncBgm(): void {
    const g = this.graph;
    if (!g) return;
    const family = familyOf(this.track);
    // コンテキストが suspended の間は currentTime が進まないため、フェード待機や新規ラン作成を行わない。
    if (g.ctx.state !== "running") {
      if (this.run && this.run.family !== family) {
        this.killRun(this.run);
        this.run = null;
      }
      if (this.fading.length > 0) {
        for (const run of this.fading) this.killRun(run);
        this.fading = [];
      }
      this.stopTicker();
      return;
    }
    // match ↔ matchClimax は同じランのままレイヤーだけ切り替える（拍を途切れさせない）。
    if (this.run?.family !== family) {
      if (this.run) {
        this.fadeOutRun(g, this.run, family ? 1.4 : 0.9);
        this.run = null;
      }
      if (family) this.run = this.createRun(g, family);
    }
    if (this.run || this.fading.length > 0) this.startTicker();
    this.tick();
  }

  private createRun(g: Graph, family: BgmFamily): BgmRun {
    const { ctx } = g;
    const now = ctx.currentTime;
    const dry = ctx.createGain();
    const wet = ctx.createGain();
    const fadeIn = family === "academy" ? 2 : 0.5;
    for (const node of [dry, wet]) {
      node.gain.value = 0;
      node.gain.setValueAtTime(0, now);
      node.gain.setTargetAtTime(BGM_LEVEL[family], now, fadeIn / 3);
      node.connect(g.bgmBus);
    }
    wet.connect(g.bgmSend);
    // エコーをテンポに同期させる（academy: 付点 8 分 / match: 16 分 × 3）。
    g.echoDelay?.delayTime.setTargetAtTime(family === "academy" ? ACADEMY_STEP * 1.5 : MATCH_STEP * 3, now, 0.05);

    const sources: BgmRun["sources"] = [];
    const run: BgmRun = {
      family,
      dry,
      wet,
      dryEm: new Emitter(g, dry, 0, 1, { started: (node, end) => run.sources.push({ node, end }), ended: () => {} }),
      wetEm: new Emitter(g, wet, 0, 1, { started: (node, end) => run.sources.push({ node, end }), ended: () => {} }),
      sources,
      step: 0,
      nextTime: now + 0.08,
      paused: false,
      climaxSteps: 0,
      killAt: 0,
    };
    return run;
  }

  private fadeOutRun(g: Graph, run: BgmRun, seconds: number): void {
    const now = g.ctx.currentTime;
    for (const node of [run.dry, run.wet]) node.gain.setTargetAtTime(0, now, seconds / 4);
    run.killAt = now + seconds;
    this.fading.push(run);
  }

  private killRun(run: BgmRun): void {
    for (const { node } of run.sources) {
      try {
        node.stop();
      } catch {
        // すでに停止済み
      }
    }
    run.sources = [];
    safeDisconnect(run.dry);
    safeDisconnect(run.wet);
  }

  private startTicker(): void {
    if (this.ticker !== null) return;
    this.ticker = setInterval(() => this.tick(), SCHEDULER_INTERVAL_MS);
    // Node（テスト）ではタイマーがプロセス終了を妨げないようにする。
    const handle: unknown = this.ticker;
    if (typeof handle === "object" && handle !== null && has(handle, "unref")) {
      (handle as { unref: () => void }).unref();
    }
  }

  private stopTicker(): void {
    if (this.ticker === null) return;
    clearInterval(this.ticker);
    this.ticker = null;
  }

  /** 先読みスケジューラ。少し先までの BGM ステップを Web Audio の時刻で予約する。 */
  private tick(): void {
    try {
      const g = this.graph;
      if (!g) {
        this.stopTicker();
        return;
      }
      const now = g.ctx.currentTime;

      // フェードアウトが終わったランを片付ける。
      if (this.fading.length > 0) {
        const alive: BgmRun[] = [];
        for (const run of this.fading) {
          if (now >= run.killAt) this.killRun(run);
          else alive.push(run);
        }
        this.fading = alive;
      }

      const run = this.run;
      if (!run) {
        if (this.fading.length === 0) this.stopTicker();
        return;
      }
      if (g.ctx.state !== "running") return;
      if (!this.bgmAudible()) {
        // 聞こえない間は合成を止めて CPU を使わない。
        run.paused = true;
        return;
      }

      const stepDur = run.family === "academy" ? ACADEMY_STEP : MATCH_STEP;
      const align = run.family === "academy" ? ACADEMY_CHORD_STEPS : MATCH_BAR_STEPS;
      if (run.paused) {
        // 再開時はコード／小節の頭から入り直す。
        run.paused = false;
        run.step = Math.ceil(run.step / align) * align;
        run.nextTime = now + 0.08;
      } else if (run.nextTime < now + 0.005) {
        // タイマーが止まっていた分のステップは鳴らさずに読み飛ばし、拍の位相だけ保つ。
        const missed = Math.ceil((now + 0.005 - run.nextTime) / stepDur);
        run.step += missed;
        run.nextTime += missed * stepDur;
      }
      if (run.sources.length > 128) run.sources = run.sources.filter((source) => source.end > now);

      const hidden = typeof document !== "undefined" && document.hidden;
      const horizon = now + (hidden ? LOOKAHEAD_HIDDEN : LOOKAHEAD);
      const climax = this.track === "matchClimax";
      for (let i = 0; i < MAX_STEPS_PER_TICK && run.nextTime < horizon; i++) {
        if (run.family === "academy") scheduleAcademy(run, run.step, run.nextTime);
        else scheduleMatch(run, run.step, run.nextTime, climax);
        run.step++;
        run.nextTime += stepDur;
      }
    } catch {
      // no-op
    }
  }
}

/** アプリ全体で共有するサウンドエンジン。 */
export const soundEngine: SoundEngine = new SoundEngine();
