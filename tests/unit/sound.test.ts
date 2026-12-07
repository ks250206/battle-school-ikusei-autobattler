import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  DEFAULT_SOUND_SETTINGS,
  SFX_KINDS,
  SoundEngine,
  soundEngine,
  type BgmTrack,
  type SfxKind,
  type SoundSettings,
} from "../../src/audio/soundEngine";

// ---------------------------------------------------------------------------
// 最小限の AudioContext モック。
// 実ブラウザが例外にする不正な値（NaN・負の時刻・0 への指数ランプなど）は violations に記録して投げる。
// エンジンは例外を握りつぶすので、テストでは violations が空であることを確認して不正呼び出しを検出する。
// ---------------------------------------------------------------------------

class FakeParam {
  value: number;
  private readonly ctx: FakeContext;
  private readonly label: string;

  constructor(ctx: FakeContext, label: string, value: number) {
    this.ctx = ctx;
    this.label = label;
    this.value = value;
  }

  private check(method: string, value: number, time: number): void {
    if (!Number.isFinite(value) || !Number.isFinite(time) || time < 0) {
      this.ctx.fail(`${this.label}.${method}(${value}, ${time})`);
    }
  }

  setValueAtTime(value: number, time: number): this {
    this.check("setValueAtTime", value, time);
    this.value = value;
    return this;
  }

  linearRampToValueAtTime(value: number, time: number): this {
    this.check("linearRampToValueAtTime", value, time);
    this.value = value;
    return this;
  }

  exponentialRampToValueAtTime(value: number, time: number): this {
    this.check("exponentialRampToValueAtTime", value, time);
    if (value <= 0 || this.value <= 0) this.ctx.fail(`${this.label}: exponential ramp ${this.value} -> ${value}`);
    this.value = value;
    return this;
  }

  setTargetAtTime(value: number, time: number, timeConstant: number): this {
    this.check("setTargetAtTime", value, time);
    if (!Number.isFinite(timeConstant) || timeConstant < 0) this.ctx.fail(`${this.label}: timeConstant`);
    this.value = value;
    return this;
  }

  cancelScheduledValues(): this {
    return this;
  }
}

class FakeNode {
  readonly ctx: FakeContext;
  outputs: unknown[] = [];

  constructor(ctx: FakeContext) {
    this.ctx = ctx;
  }

  connect<T>(dest: T): T {
    if (!(dest instanceof FakeNode) && !(dest instanceof FakeParam)) this.ctx.fail("connect to non-node");
    this.outputs.push(dest);
    return dest;
  }

  disconnect(): void {
    this.outputs = [];
  }
}

class FakeGain extends FakeNode {
  readonly gain = new FakeParam(this.ctx, "gain", 1);
}

class FakeSource extends FakeNode {
  startedAt: number | null = null;
  stopAt: number | null = null;
  ended = false;
  onended: (() => void) | null = null;

  start(when = 0, offset = 0): void {
    if (this.startedAt !== null) this.ctx.fail("start called twice");
    if (!Number.isFinite(when) || when < 0 || !Number.isFinite(offset) || offset < 0) {
      this.ctx.fail(`start(${when}, ${offset})`);
    }
    this.startedAt = when;
  }

  stop(when = 0): void {
    if (this.startedAt === null) this.ctx.fail("stop before start");
    if (!Number.isFinite(when) || when < 0) this.ctx.fail(`stop(${when})`);
    this.stopAt = when;
  }
}

class FakeOscillator extends FakeSource {
  type = "sine";
  readonly frequency = new FakeParam(this.ctx, "frequency", 440);
  readonly detune = new FakeParam(this.ctx, "detune", 0);
}

class FakeBufferSource extends FakeSource {
  buffer: unknown = null;
  loop = false;
  readonly playbackRate = new FakeParam(this.ctx, "playbackRate", 1);
}

class FakeFilter extends FakeNode {
  type = "lowpass";
  readonly frequency = new FakeParam(this.ctx, "filter.frequency", 350);
  readonly Q = new FakeParam(this.ctx, "Q", 1);
}

class FakePanner extends FakeNode {
  readonly pan = new FakeParam(this.ctx, "pan", 0);
}

class FakeCompressor extends FakeNode {
  readonly threshold = new FakeParam(this.ctx, "threshold", -24);
  readonly knee = new FakeParam(this.ctx, "knee", 30);
  readonly ratio = new FakeParam(this.ctx, "ratio", 12);
  readonly attack = new FakeParam(this.ctx, "attack", 0.003);
  readonly release = new FakeParam(this.ctx, "release", 0.25);
}

class FakeDelay extends FakeNode {
  readonly delayTime = new FakeParam(this.ctx, "delayTime", 0);
}

class FakeConvolver extends FakeNode {
  buffer: unknown = null;
}

type ResumeMode = "ok" | "pending" | "reject";

class FakeContext {
  currentTime = 0;
  readonly sampleRate = 8000;
  state: "suspended" | "running" | "closed" = "suspended";
  resumeMode: ResumeMode;
  readonly destination: FakeNode;
  readonly violations: string[] = [];
  readonly gains: FakeGain[] = [];
  readonly sources: FakeSource[] = [];
  readonly compressors: FakeCompressor[] = [];
  readonly panners: FakePanner[] = [];
  // 古いブラウザに無いことがあるノード。minimal モードでは未定義のままにする。
  createStereoPanner?: () => FakePanner;
  createConvolver?: () => FakeConvolver;
  createDelay?: () => FakeDelay;
  createDynamicsCompressor?: () => FakeCompressor;

  constructor(options: { minimal?: boolean; resumeMode?: ResumeMode } = {}) {
    this.resumeMode = options.resumeMode ?? "ok";
    this.destination = new FakeNode(this);
    if (!options.minimal) {
      this.createStereoPanner = () => {
        const node = new FakePanner(this);
        this.panners.push(node);
        return node;
      };
      this.createConvolver = () => new FakeConvolver(this);
      this.createDelay = () => new FakeDelay(this);
      this.createDynamicsCompressor = () => {
        const node = new FakeCompressor(this);
        this.compressors.push(node);
        return node;
      };
    }
  }

  fail(message: string): never {
    this.violations.push(message);
    throw new Error(message);
  }

  createGain(): FakeGain {
    const node = new FakeGain(this);
    this.gains.push(node);
    return node;
  }

  createOscillator(): FakeOscillator {
    const node = new FakeOscillator(this);
    this.sources.push(node);
    return node;
  }

  createBufferSource(): FakeBufferSource {
    const node = new FakeBufferSource(this);
    this.sources.push(node);
    return node;
  }

  createBiquadFilter(): FakeFilter {
    return new FakeFilter(this);
  }

  createBuffer(channels: number, length: number, sampleRate: number): { getChannelData: (ch: number) => Float32Array } {
    if (channels < 1 || length < 1 || sampleRate <= 0) this.fail("createBuffer");
    const data = Array.from({ length: channels }, () => new Float32Array(length));
    return { getChannelData: (ch: number) => data[ch] };
  }

  resume(): Promise<void> {
    if (this.resumeMode === "pending") return new Promise<void>(() => {});
    if (this.resumeMode === "reject") return Promise.reject(new Error("autoplay blocked"));
    // 実ブラウザと同じく、running になるのは非同期。
    return Promise.resolve().then(() => {
      if (this.state !== "closed") this.state = "running";
    });
  }

  close(): Promise<void> {
    this.state = "closed";
    return Promise.resolve();
  }

  /** 時刻を進め、鳴り終えたソースの onended を発火する。 */
  advance(seconds: number): void {
    this.currentTime += seconds;
    for (const source of this.sources) {
      if (!source.ended && source.stopAt !== null && source.stopAt <= this.currentTime) {
        source.ended = true;
        source.onended?.();
      }
    }
  }

  get master(): FakeGain {
    const node = this.gains.find((gain) => gain.outputs.includes(this.destination));
    if (!node) throw new Error("master gain not found");
    return node;
  }
}

type Harness = { engine: SoundEngine; contexts: FakeContext[]; ctx: () => FakeContext };

function setup(options: { minimal?: boolean; resumeMode?: ResumeMode } = {}): Harness {
  const contexts: FakeContext[] = [];
  const engine = new SoundEngine({
    createContext: () => {
      const ctx = new FakeContext(options);
      contexts.push(ctx);
      return ctx as unknown as AudioContext;
    },
  });
  engines.push(engine);
  return {
    engine,
    contexts,
    ctx: () => {
      const ctx = contexts.at(-1);
      if (!ctx) throw new Error("context not created");
      return ctx;
    },
  };
}

async function flush(): Promise<void> {
  for (let i = 0; i < 4; i++) await Promise.resolve();
}

/** アンロック済み（running）のエンジンを用意する。 */
async function unlocked(options: { minimal?: boolean } = {}): Promise<Harness> {
  const h = setup(options);
  h.engine.unlock();
  await flush();
  expect(h.ctx().state).toBe("running");
  return h;
}

/** 音声時刻とスケジューラのタイマーを一緒に進める（fake timers 前提）。 */
function runFor(ctx: FakeContext, seconds: number): void {
  const steps = Math.round(seconds / 0.06);
  for (let i = 0; i < steps; i++) {
    ctx.advance(0.06);
    vi.advanceTimersByTime(60);
  }
}

const engines: SoundEngine[] = [];
const BGM_TRACKS: readonly BgmTrack[] = ["none", "academy", "match", "matchClimax"];
let errorSpy: ReturnType<typeof vi.spyOn>;
let warnSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  for (const engine of engines.splice(0)) engine.dispose();
  soundEngine.dispose();
  vi.useRealTimers();
  expect(errorSpy).not.toHaveBeenCalled();
  expect(warnSpy).not.toHaveBeenCalled();
  vi.restoreAllMocks();
});

describe("AudioContext が無い環境（Node / ヘッドレス）", () => {
  it("すべての公開メソッドが例外もログも出さずに no-op になる", () => {
    vi.useFakeTimers();
    expect((globalThis as { AudioContext?: unknown }).AudioContext).toBeUndefined();
    const engine = new SoundEngine();
    engines.push(engine);
    expect(() => {
      engine.unlock();
      engine.setSettings({ muted: false, masterVolume: 0.5, sfxVolume: 0.5, bgmVolume: 0.5 });
      for (const kind of SFX_KINDS) engine.playSfx(kind, { pitch: 1.2, pan: -0.3, gain: 0.8 });
      for (const track of BGM_TRACKS) engine.setBgm(track);
      engine.stopBgm();
      engine.unlock();
      engine.dispose();
      engine.dispose();
      engine.playSfx("uiClick");
      engine.setBgm("academy");
    }).not.toThrow();
    expect(engine.getSettings().masterVolume).toBe(0.5);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("共有シングルトンも安全に使える", () => {
    expect(soundEngine).toBeInstanceOf(SoundEngine);
    expect(soundEngine.getSettings()).toEqual(DEFAULT_SOUND_SETTINGS);
    expect(() => {
      soundEngine.unlock();
      soundEngine.playSfx("laserBlue");
      soundEngine.setBgm("match");
      soundEngine.stopBgm();
    }).not.toThrow();
  });

  it("コンテキスト生成が失敗しても例外を外に出さず、再試行もしすぎない", () => {
    let calls = 0;
    const engine = new SoundEngine({
      createContext: () => {
        calls++;
        throw new Error("no audio device");
      },
    });
    engines.push(engine);
    expect(() => {
      for (let i = 0; i < 10; i++) engine.unlock();
      engine.playSfx("uiConfirm");
      engine.setBgm("academy");
    }).not.toThrow();
    expect(calls).toBe(3);
  });

  it("ユーザー操作（unlock）より前には AudioContext を作らない", () => {
    const h = setup();
    h.engine.playSfx("uiClick");
    h.engine.setBgm("academy");
    h.engine.setSettings({ ...DEFAULT_SOUND_SETTINGS, masterVolume: 0.2 });
    expect(h.contexts).toHaveLength(0);
  });
});

describe("自動再生がブロックされたブラウザ", () => {
  it("resume が保留のままでも安全で、SFX は溜め込まずに捨てる", async () => {
    vi.useFakeTimers();
    const h = setup({ resumeMode: "pending" });
    h.engine.setBgm("match");
    h.engine.unlock();
    await flush();
    const ctx = h.ctx();
    expect(ctx.state).toBe("suspended");
    // 起動待ちの猶予を過ぎたら、停止中のコンテキストには何も予約しない（再開時にまとめて鳴らさない）。
    vi.advanceTimersByTime(1000);
    for (let i = 0; i < 3; i++) for (const kind of SFX_KINDS) h.engine.playSfx(kind);
    expect(ctx.sources).toHaveLength(0);

    // 後からユーザー操作で再開できたら、予約していた BGM が鳴り始める。
    ctx.resumeMode = "ok";
    h.engine.unlock();
    await flush();
    expect(ctx.state).toBe("running");
    expect(ctx.sources.length).toBeGreaterThan(0);
    expect(h.contexts).toHaveLength(1);
    expect(ctx.violations).toEqual([]);
  });

  it("unlock と同じ操作で鳴らした最初のクリック音は、起動待ちでも取りこぼさない", async () => {
    vi.useFakeTimers();
    const h = setup();
    h.engine.unlock();
    const ctx = h.ctx();
    expect(ctx.state).toBe("suspended");
    h.engine.playSfx("uiClick");
    const perVoice = ctx.sources.length;
    expect(perVoice).toBeGreaterThan(0);
    // 停止中は時刻が進まないので、同じ音が積み上がることはない。
    for (let i = 0; i < 10; i++) h.engine.playSfx("uiClick");
    expect(ctx.sources).toHaveLength(perVoice);
    await flush();
    expect(ctx.state).toBe("running");
    expect(ctx.violations).toEqual([]);
  });

  it("resume が reject しても未処理の Promise 拒否を出さない", async () => {
    vi.useFakeTimers();
    const h = setup({ resumeMode: "reject" });
    expect(() => h.engine.unlock()).not.toThrow();
    await flush();
    vi.advanceTimersByTime(1000);
    h.engine.playSfx("uiClick");
    expect(h.ctx().sources).toHaveLength(0);
  });
});

describe("設定", () => {
  it("既定値を返す", () => {
    expect(new SoundEngine().getSettings()).toEqual({
      muted: false,
      masterVolume: 0.7,
      sfxVolume: 0.85,
      bgmVolume: 0.4,
    });
  });

  it("音量を 0..1 に丸め、不正な値は直前の値を保つ", () => {
    const { engine } = setup();
    engine.setSettings({ muted: false, masterVolume: 1.8, sfxVolume: -0.5, bgmVolume: Number.NaN });
    expect(engine.getSettings()).toEqual({ muted: false, masterVolume: 1, sfxVolume: 0, bgmVolume: 0.4 });

    engine.setSettings({ muted: true, masterVolume: 0.25, sfxVolume: 0.5, bgmVolume: Number.POSITIVE_INFINITY });
    expect(engine.getSettings()).toEqual({ muted: true, masterVolume: 0.25, sfxVolume: 0.5, bgmVolume: 0.4 });

    engine.setSettings({ muted: "yes", masterVolume: "loud" } as unknown as SoundSettings);
    expect(engine.getSettings()).toEqual({ muted: false, masterVolume: 0.25, sfxVolume: 0.5, bgmVolume: 0.4 });

    expect(() => engine.setSettings(null as unknown as SoundSettings)).not.toThrow();
    expect(engine.getSettings().masterVolume).toBe(0.25);
  });

  it("アンロック前の設定をグラフ生成時に反映し、以後の変更は稼働中のゲインに即反映する", async () => {
    const h = setup();
    h.engine.setSettings({ muted: false, masterVolume: 0.31, sfxVolume: 0.62, bgmVolume: 0.17 });
    h.engine.unlock();
    await flush();
    const ctx = h.ctx();
    const countWith = (value: number): number => ctx.gains.filter((gain) => gain.gain.value === value).length;
    expect(ctx.master.gain.value).toBe(0.31);
    // バス本体と残響送りの 2 つが同じ音量に追従する。
    expect(countWith(0.62)).toBe(2);
    expect(countWith(0.17)).toBe(2);

    h.engine.setSettings({ muted: false, masterVolume: 5, sfxVolume: 0.44, bgmVolume: 0.09 });
    expect(ctx.master.gain.value).toBe(1);
    expect(countWith(0.44)).toBe(2);
    expect(countWith(0.09)).toBe(2);
    expect(countWith(0.62)).toBe(0);
    expect(ctx.violations).toEqual([]);
  });

  it("マスターバスにコンプレッサーを挟む", async () => {
    const h = await unlocked();
    const ctx = h.ctx();
    expect(ctx.compressors).toHaveLength(1);
    expect(ctx.compressors[0].outputs).toContain(ctx.master);
    expect(ctx.compressors[0].threshold.value).toBeLessThan(0);
    expect(ctx.compressors[0].ratio.value).toBeGreaterThanOrEqual(8);
    // 起動直後の落ち込み対策のあと、最終的には速いアタックに戻す。
    expect(ctx.compressors[0].attack.value).toBeLessThan(0.01);
  });

  it("ミュート中はマスターを 0 にして SFX を合成せず、解除で元に戻る", async () => {
    const h = await unlocked();
    const ctx = h.ctx();
    h.engine.setSettings({ ...DEFAULT_SOUND_SETTINGS, muted: true });
    expect(ctx.master.gain.value).toBe(0);
    h.engine.playSfx("uiConfirm");
    h.engine.playSfx("gateOpen");
    expect(ctx.sources).toHaveLength(0);

    h.engine.setSettings({ ...DEFAULT_SOUND_SETTINGS, muted: false });
    expect(ctx.master.gain.value).toBe(DEFAULT_SOUND_SETTINGS.masterVolume);
    h.engine.playSfx("uiConfirm");
    expect(ctx.sources.length).toBeGreaterThan(0);
  });

  it("SFX 音量 0 のときも合成しない", async () => {
    const h = await unlocked();
    h.engine.setSettings({ ...DEFAULT_SOUND_SETTINGS, sfxVolume: 0 });
    h.engine.playSfx("laserRed");
    expect(h.ctx().sources).toHaveLength(0);
  });
});

describe("効果音", () => {
  it("すべての SfxKind が不正な Web Audio 呼び出しなしに発音できる", async () => {
    expect(new Set(SFX_KINDS).size).toBe(25);
    for (const kind of SFX_KINDS) {
      const h = await unlocked();
      const ctx = h.ctx();
      expect(() => h.engine.playSfx(kind)).not.toThrow();
      expect(ctx.sources.length, kind).toBeGreaterThan(0);
      expect(ctx.violations, kind).toEqual([]);
      // 予約されたソースはすべて start/stop 済みで、現在時刻以降に鳴る。
      for (const source of ctx.sources) {
        expect(source.startedAt, kind).not.toBeNull();
        expect(source.stopAt ?? 0, kind).toBeGreaterThan(source.startedAt ?? 0);
      }
      // 鳴り終わるとボイスの出力が切り離される（ノードが溜まらない）。
      const connectedBefore = ctx.gains.filter((gain) => gain.outputs.length > 0).length;
      ctx.advance(10);
      expect(ctx.gains.filter((gain) => gain.outputs.length > 0).length, kind).toBeLessThan(connectedBefore);
      h.engine.dispose();
    }
  });

  it("オプション（pitch / pan / gain）は範囲外や NaN でも安全に丸める", async () => {
    const options = [
      { pitch: 0.5, pan: -1, gain: 0.3 },
      { pitch: 2, pan: 1, gain: 2 },
      { pitch: 1000, pan: 99, gain: 99 },
      { pitch: -3, pan: -99, gain: 1 },
      { pitch: Number.NaN, pan: Number.NaN, gain: Number.NaN },
      { pitch: 0, pan: 0.2 },
      {},
    ];
    for (const kind of SFX_KINDS) {
      const h = await unlocked();
      const ctx = h.ctx();
      for (const opts of options) {
        h.engine.playSfx(kind, opts);
        ctx.advance(12);
      }
      expect(ctx.violations, kind).toEqual([]);
      expect(ctx.sources.length, kind).toBeGreaterThan(0);
      for (const panner of ctx.panners) expect(Math.abs(panner.pan.value)).toBeLessThanOrEqual(1);
      h.engine.dispose();
    }
  });

  it("gain 0 や未知の種別は何も鳴らさない", async () => {
    const h = await unlocked();
    h.engine.playSfx("uiClick", { gain: 0 });
    h.engine.playSfx("unknownKind" as SfxKind);
    expect(h.ctx().sources).toHaveLength(0);
  });

  it("pan を指定するとステレオパンナーを通す", async () => {
    const h = await unlocked();
    h.engine.playSfx("laserBlue", { pan: -0.6 });
    expect(h.ctx().panners.map((panner) => panner.pan.value)).toEqual([-0.6]);
  });

  it("同種の音は最短間隔より短い連打を間引く", async () => {
    const h = await unlocked();
    const ctx = h.ctx();
    h.engine.playSfx("laserBlue");
    const perVoice = ctx.sources.length;
    expect(perVoice).toBeGreaterThan(0);

    // 同一フレーム内の連打（4 倍速の早送りなど）は 1 発だけ。
    for (let i = 0; i < 20; i++) h.engine.playSfx("laserBlue");
    expect(ctx.sources).toHaveLength(perVoice);

    ctx.advance(0.03);
    h.engine.playSfx("laserBlue");
    expect(ctx.sources).toHaveLength(perVoice);

    ctx.advance(0.02);
    h.engine.playSfx("laserBlue");
    expect(ctx.sources).toHaveLength(perVoice * 2);
  });

  it("種別が違えば互いに間引かない", async () => {
    const h = await unlocked();
    const ctx = h.ctx();
    h.engine.playSfx("laserBlue");
    const blue = ctx.sources.length;
    h.engine.playSfx("laserRed");
    expect(ctx.sources.length).toBeGreaterThan(blue);
  });

  it("同種の同時発音数を制限する", async () => {
    const h = await unlocked();
    const ctx = h.ctx();
    h.engine.playSfx("gateOpen");
    const perVoice = ctx.sources.length;

    // 最短間隔は過ぎているが、前のボイスがまだ鳴っている。
    ctx.advance(0.7);
    h.engine.playSfx("gateOpen");
    expect(ctx.sources).toHaveLength(perVoice);

    ctx.advance(3);
    h.engine.playSfx("gateOpen");
    expect(ctx.sources).toHaveLength(perVoice * 2);
  });

  it("早送り中の激しい撃ち合いでも発音数が上限内に収まる", async () => {
    const kinds: SfxKind[] = ["laserBlue", "laserRed", "wallKick", "limbLock"];
    const intervals: Record<string, number> = { laserBlue: 0.045, laserRed: 0.045, wallKick: 0.06, limbLock: 0.05 };
    const perVoice: Record<string, number> = {};
    for (const kind of kinds) {
      const probe = await unlocked();
      probe.engine.playSfx(kind);
      perVoice[kind] = probe.ctx().sources.length;
    }

    const h = await unlocked();
    const ctx = h.ctx();
    const duration = 2;
    let peakActive = 0;
    for (let t = 0; t < duration; t += 0.0025) {
      for (const kind of kinds) h.engine.playSfx(kind, { pan: Math.sin(t * 40) });
      ctx.advance(0.0025);
      const active = ctx.sources.filter((source) => !source.ended).length;
      if (active > peakActive) peakActive = active;
    }

    const budget = kinds.reduce((sum, kind) => sum + perVoice[kind] * (Math.ceil(duration / intervals[kind]) + 1), 0);
    expect(ctx.sources.length).toBeLessThanOrEqual(budget);
    // 間引かなければ 800 回 × 4 種がすべて鳴る。
    expect(ctx.sources.length).toBeLessThan(800 * kinds.reduce((sum, kind) => sum + perVoice[kind], 0) * 0.1);
    // 同時に鳴っているソース数も有界（種別ごとの同時発音数 × ボイスあたりのソース数）。
    expect(peakActive).toBeLessThanOrEqual(kinds.reduce((sum, kind) => sum + perVoice[kind] * 4, 0));
    expect(ctx.violations).toEqual([]);
  });

  it("全体が混雑すると優先度の低い戦闘音から間引き、重要な音は必ず鳴らす", async () => {
    const h = await unlocked();
    const ctx = h.ctx();
    const played = new Set<SfxKind>();
    // 同一時刻に全種別を発音して、合計の同時発音数を上限まで積み上げる。
    for (const kind of SFX_KINDS) {
      const before = ctx.sources.length;
      h.engine.playSfx(kind);
      if (ctx.sources.length > before) played.add(kind);
    }
    for (const kind of ["matchStart", "gateOpen", "gateCross", "matchWin", "matchLoss", "graduationFanfare"] as const) {
      expect(played.has(kind), kind).toBe(true);
    }
    const dropped = SFX_KINDS.filter((kind) => !played.has(kind));
    expect(dropped.length).toBeGreaterThan(0);
    for (const kind of dropped) {
      expect(["laserBlue", "laserRed", "limbLock", "wallKick", "panelPulse"]).toContain(kind);
    }

    // 鳴り終われば再び発音できる。
    ctx.advance(10);
    const before = ctx.sources.length;
    h.engine.playSfx(dropped[0]);
    expect(ctx.sources.length).toBeGreaterThan(before);
    expect(ctx.violations).toEqual([]);
  });

  it("オプションのノードが無い最小構成の AudioContext でも動く", async () => {
    const h = await unlocked({ minimal: true });
    const ctx = h.ctx();
    expect(ctx.compressors).toHaveLength(0);
    for (const kind of SFX_KINDS) {
      h.engine.playSfx(kind, { pan: 0.5 });
      ctx.advance(8);
    }
    expect(ctx.sources.length).toBeGreaterThan(SFX_KINDS.length);
    expect(ctx.panners).toHaveLength(0);
    expect(ctx.violations).toEqual([]);
  });
});

describe("BGM", () => {
  it("アンロック前の指定は予約され、unlock で鳴り始める", async () => {
    vi.useFakeTimers();
    const h = setup();
    h.engine.setBgm("academy");
    expect(h.contexts).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);

    h.engine.unlock();
    await flush();
    const ctx = h.ctx();
    expect(ctx.sources.length).toBeGreaterThan(0);
    expect(vi.getTimerCount()).toBe(1);
    expect(ctx.violations).toEqual([]);
  });

  it("同じトラックの再指定は何もしない", async () => {
    vi.useFakeTimers();
    const h = await unlocked();
    const ctx = h.ctx();
    h.engine.setBgm("match");
    const gains = ctx.gains.length;
    const sources = ctx.sources.length;
    expect(sources).toBeGreaterThan(0);
    for (let i = 0; i < 5; i++) h.engine.setBgm("match");
    expect(ctx.gains).toHaveLength(gains);
    expect(ctx.sources).toHaveLength(sources);
    expect(vi.getTimerCount()).toBe(1);
  });

  it("すべてのトラック遷移が例外なく実行でき、スケジュールし続ける", async () => {
    vi.useFakeTimers();
    const h = await unlocked();
    const ctx = h.ctx();
    for (const from of BGM_TRACKS) {
      for (const to of BGM_TRACKS) {
        expect(() => h.engine.setBgm(from)).not.toThrow();
        runFor(ctx, 1.2);
        const before = ctx.sources.length;
        expect(() => h.engine.setBgm(to)).not.toThrow();
        // academy のコードは 6 秒ごとなので、それより長く回す。
        runFor(ctx, 7);
        if (to === "none") {
          // 停止後はフェードが終わればスケジューラも止まる。
          expect(vi.getTimerCount(), `${from} -> ${to}`).toBe(0);
          const settled = ctx.sources.length;
          runFor(ctx, 1);
          expect(ctx.sources).toHaveLength(settled);
        } else {
          expect(ctx.sources.length, `${from} -> ${to}`).toBeGreaterThan(before);
          expect(vi.getTimerCount(), `${from} -> ${to}`).toBe(1);
        }
        expect(ctx.violations, `${from} -> ${to}`).toEqual([]);
      }
    }
  });

  it("予約するステップは常に現在時刻より先で、拍の間隔が一定", async () => {
    vi.useFakeTimers();
    const h = await unlocked();
    const ctx = h.ctx();
    h.engine.setBgm("match");
    runFor(ctx, 6);
    const starts = [...new Set(ctx.sources.map((source) => source.startedAt ?? 0))].sort((a, b) => a - b);
    expect(starts.length).toBeGreaterThan(30);
    const step = 60 / 122 / 4;
    for (let i = 1; i < starts.length; i++) {
      expect(starts[i] - starts[i - 1]).toBeCloseTo(step, 6);
    }
    // 先読みしすぎていない（トラック切り替えにすぐ追従できる）。
    expect(starts.at(-1) ?? 0).toBeLessThan(ctx.currentTime + 0.5);
    expect(starts.at(-1) ?? 0).toBeGreaterThan(ctx.currentTime);
  });

  it("matchClimax は match と同じ流れのままレイヤーを足す", async () => {
    vi.useFakeTimers();
    const h = await unlocked();
    const ctx = h.ctx();
    h.engine.setBgm("match");
    runFor(ctx, 8);
    const base = ctx.sources.length;
    runFor(ctx, 8);
    const matchRate = ctx.sources.length - base;

    // 切り替えの瞬間に新しいランを作らない（拍を途切れさせない）ので、スケジュール済みの音は止まらない。
    const scheduled = ctx.sources.filter((source) => !source.ended);
    const stops = scheduled.map((source) => source.stopAt);
    h.engine.setBgm("matchClimax");
    expect(scheduled.map((source) => source.stopAt)).toEqual(stops);
    runFor(ctx, 8);
    const climaxBase = ctx.sources.length;
    runFor(ctx, 8);
    const climaxRate = ctx.sources.length - climaxBase;
    expect(climaxRate).toBeGreaterThan(matchRate * 1.2);

    // クライマックスから戻るとレイヤーが外れる。
    h.engine.setBgm("match");
    runFor(ctx, 8);
    const backBase = ctx.sources.length;
    runFor(ctx, 8);
    expect(ctx.sources.length - backBase).toBeLessThan(climaxRate);
    expect(ctx.violations).toEqual([]);
  });

  it("トラック切り替えで前のトラックをフェードアウトして停止する", async () => {
    vi.useFakeTimers();
    const h = await unlocked();
    const ctx = h.ctx();
    h.engine.setBgm("academy");
    runFor(ctx, 3);
    const academySources = [...ctx.sources];
    expect(academySources.some((source) => (source.stopAt ?? 0) > ctx.currentTime + 2)).toBe(true);

    h.engine.setBgm("match");
    const switchedAt = ctx.currentTime;
    runFor(ctx, 2);
    // 長く伸びるパッドも、フェード完了時点で打ち切られている。
    for (const source of academySources) expect(source.stopAt ?? 0).toBeLessThanOrEqual(switchedAt + 2);
    expect(ctx.sources.length).toBeGreaterThan(academySources.length);
  });

  it("ミュート中は BGM の合成を止め、解除で再開する", async () => {
    vi.useFakeTimers();
    const h = await unlocked();
    const ctx = h.ctx();
    h.engine.setBgm("match");
    runFor(ctx, 2);

    h.engine.setSettings({ ...DEFAULT_SOUND_SETTINGS, muted: true });
    const muted = ctx.sources.length;
    runFor(ctx, 3);
    expect(ctx.sources).toHaveLength(muted);

    h.engine.setSettings({ ...DEFAULT_SOUND_SETTINGS, muted: false });
    runFor(ctx, 1);
    expect(ctx.sources.length).toBeGreaterThan(muted);
    // 再開後も過去の時刻には予約しない。
    for (const source of ctx.sources.slice(muted)) expect(source.startedAt ?? 0).toBeGreaterThan(ctx.currentTime - 1.1);
    expect(ctx.violations).toEqual([]);
  });

  it("タイマーが長く止まっても、溜まった分をまとめて鳴らさない", async () => {
    vi.useFakeTimers();
    const h = await unlocked();
    const ctx = h.ctx();
    h.engine.setBgm("match");
    runFor(ctx, 2);
    const before = ctx.sources.length;
    // バックグラウンドタブなどで 30 秒間タイマーが発火しなかった状況。
    ctx.advance(30);
    vi.advanceTimersByTime(60);
    const burst = ctx.sources.slice(before);
    expect(burst.length).toBeLessThan(60);
    for (const source of burst) expect(source.startedAt ?? 0).toBeGreaterThanOrEqual(ctx.currentTime);
  });

  it("最小構成の AudioContext でも BGM を鳴らせる", async () => {
    vi.useFakeTimers();
    const h = await unlocked({ minimal: true });
    const ctx = h.ctx();
    for (const track of ["academy", "match", "matchClimax", "none"] as const) {
      h.engine.setBgm(track);
      runFor(ctx, 7);
    }
    expect(ctx.sources.length).toBeGreaterThan(100);
    expect(ctx.violations).toEqual([]);
  });
});

describe("dispose", () => {
  it("コンテキストを閉じてタイマーを止め、その後も再利用できる", async () => {
    vi.useFakeTimers();
    const h = await unlocked();
    const first = h.ctx();
    h.engine.setBgm("match");
    h.engine.playSfx("matchStart");
    runFor(first, 1);
    expect(vi.getTimerCount()).toBe(1);
    const master = first.master;

    h.engine.dispose();
    expect(first.state).toBe("closed");
    expect(vi.getTimerCount()).toBe(0);
    expect(master.outputs).toHaveLength(0);
    const frozen = first.sources.length;
    h.engine.playSfx("uiClick");
    runFor(first, 1);
    expect(first.sources).toHaveLength(frozen);
    expect(() => h.engine.dispose()).not.toThrow();

    // React StrictMode の再マウントのように、dispose 後に再び unlock される。
    h.engine.unlock();
    await flush();
    expect(h.contexts).toHaveLength(2);
    const second = h.ctx();
    h.engine.playSfx("uiClick");
    expect(second.sources.length).toBeGreaterThan(0);
    // BGM の予約は dispose で消える。
    expect(vi.getTimerCount()).toBe(0);
    expect(second.violations).toEqual([]);
  });

  it("外部要因で閉じられたコンテキストは次の unlock で作り直す", async () => {
    const h = await unlocked();
    h.ctx().state = "closed";
    h.engine.playSfx("uiClick");
    expect(h.ctx().sources).toHaveLength(0);
    h.engine.unlock();
    await flush();
    expect(h.contexts).toHaveLength(2);
    h.engine.playSfx("uiClick");
    expect(h.ctx().sources.length).toBeGreaterThan(0);
  });
});
