import * as THREE from "three";
import { RULES } from "../domain/match/rules";
import { type MatchEvent, otherTeam, TEAM_IDS, type TeamId } from "../domain/match/types";
import type { Arena } from "../simulation/physics/arena";
import { ATHLETE_STRIDE, FLAG, frameStride, HEADER_STRIDE, POS_SCALE } from "../simulation/replay/format";
import {
  FRIENDLY_SPARK_COLOR,
  GATE_GOLD_COLOR,
  HIT_SPARK_COLOR,
  LOCK_RING_COLOR,
  RICOCHET_SPARK_COLOR,
  TEAM_COLORS,
} from "./colors";
import { findFrame, type InterpFrame } from "./interpolate";

/**
 * 観戦用の演出（VFX）。
 *
 * すべての一過性エフェクトは「表示ティック付近のイベント」と「スナップショット」から毎フレーム作り直す。
 * 内部に時間発展する状態を持たないため、リプレイのシーク（前後どちらへも）でも破綻せず決定的に再現される。
 */

/** 射線がフェードし切るまでのティック数 */
export const SHOT_FADE_TICKS = 18;
/** 演出のために遡るイベントの最大ティック */
export const VFX_WINDOW_TICKS = 150;

const TICK_RATE = RULES.tickRate;
const ACTIVATION_TICKS = RULES.activationSec * RULES.tickRate;
const OPEN_TICKS = RULES.openSec * RULES.tickRate;
/** キック検出で遡るティック数 */
const KICK_LIFE_TICKS = 24;

const MAX_BEAMS = 96;
const MAX_RINGS = 64;
const MAX_PARTICLES = 2048;

/* ------------------------------------------------------------------ */
/* 汎用ヘルパー                                                         */
/* ------------------------------------------------------------------ */

/** 時系列順のイベント配列で、tick を超える最初の添字（二分探索）。 */
export function eventsUpperBound(events: readonly MatchEvent[], tick: number): number {
  let lo = 0;
  let hi = events.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (events[mid]!.tick <= tick) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** 決定的な疑似乱数（0〜1）。同じ引数なら常に同じ値を返す。 */
export function hash01(a: number, b: number, c: number): number {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul((b | 0) + 0x632be5ab, 0x165667b1) ^ Math.imul(c | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** 指定ティック以前で最も近いスナップショットから選手位置を読む。 */
export function samplePosAtTick(
  frames: Int16Array,
  frameCount: number,
  athleteCount: number,
  idx: number,
  tick: number,
  out: THREE.Vector3,
): boolean {
  if (frameCount <= 0 || idx < 0 || idx >= athleteCount) return false;
  const stride = frameStride(athleteCount);
  const f = findFrame(frames, frameCount, stride, tick);
  if (f < 0) return false;
  const b = f * stride + HEADER_STRIDE + idx * ATHLETE_STRIDE;
  out.set(frames[b]! / POS_SCALE, frames[b + 1]! / POS_SCALE, frames[b + 2]! / POS_SCALE);
  return true;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function easeOutCubic(t: number): number {
  const u = 1 - clamp01(t);
  return 1 - u * u * u;
}

type RGB = { r: number; g: number; b: number };

/** sRGB の16進カラーを線形空間の RGB（倍率付き）にする。 */
function lin(hex: number, scale = 1): RGB {
  const c = new THREE.Color(hex);
  return { r: c.r * scale, g: c.g * scale, b: c.b * scale };
}

function mixRGB(a: RGB, b: RGB, t: number, scale = 1): RGB {
  return {
    r: (a.r + (b.r - a.r) * t) * scale,
    g: (a.g + (b.g - a.g) * t) * scale,
    b: (a.b + (b.b - a.b) * t) * scale,
  };
}

const WHITE: RGB = { r: 1, g: 1, b: 1 };
const TEAM_LIN: Readonly<Record<TeamId, RGB>> = {
  blue: lin(TEAM_COLORS.blue.main),
  red: lin(TEAM_COLORS.red.main),
};
const TEAM_LIGHT: Readonly<Record<TeamId, RGB>> = {
  blue: mixRGB(TEAM_LIN.blue, WHITE, 0.45),
  red: mixRGB(TEAM_LIN.red, WHITE, 0.45),
};
const CRIMSON = lin(LOCK_RING_COLOR);
const HIT_WHITE = lin(HIT_SPARK_COLOR);
const PINK = lin(FRIENDLY_SPARK_COLOR);
const RICOCHET = lin(RICOCHET_SPARK_COLOR);
const GOLD = lin(GATE_GOLD_COLOR);
const SLATE_SHARD: RGB = { r: 0.45, g: 0.55, b: 0.72 };

/** n に直交する2軸を作る。 */
function orthoBasis(n: THREE.Vector3, u: THREE.Vector3, v: THREE.Vector3): void {
  if (Math.abs(n.z) < 0.9) u.set(0, 0, 1);
  else u.set(1, 0, 0);
  u.addScaledVector(n, -u.dot(n)).normalize();
  v.crossVectors(n, u).normalize();
}

/** 決定的な単位ベクトル */
function hashDir(seed: number, k: number, salt: number, out: THREE.Vector3): THREE.Vector3 {
  const z = hash01(seed, k, salt) * 2 - 1;
  const phi = hash01(seed, k, salt + 1) * Math.PI * 2;
  const r = Math.sqrt(Math.max(0, 1 - z * z));
  return out.set(r * Math.cos(phi), r * Math.sin(phi), z);
}

/* ------------------------------------------------------------------ */
/* シェーダー                                                           */
/* ------------------------------------------------------------------ */

const INSTANCE_COLOR_VARYING = /* glsl */ `
#ifdef USE_INSTANCING_COLOR
  vColor = instanceColor;
#else
  vColor = vec3(1.0);
#endif
`;

const INSTANCE_MATRIX = /* glsl */ `
#ifdef USE_INSTANCING
  mat4 im = instanceMatrix;
#else
  mat4 im = mat4(1.0);
#endif
`;

/** 体積感のあるビーム：視線と直交する縁ほど薄くなる加算チューブ。 */
const BEAM_VERT = /* glsl */ `
varying vec3 vColor;
varying float vFacing;
varying float vAlong;
void main() {
  ${INSTANCE_MATRIX}
  vec4 mvPosition = modelViewMatrix * im * vec4(position, 1.0);
  vec3 n = normalize(normalMatrix * (mat3(im) * normal));
  vec3 viewDir = isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(-mvPosition.xyz);
  vFacing = abs(dot(n, viewDir));
  vAlong = uv.y;
  ${INSTANCE_COLOR_VARYING}
  gl_Position = projectionMatrix * mvPosition;
}
`;

const BEAM_FRAG = /* glsl */ `
uniform float uSoftness;
varying vec3 vColor;
varying float vFacing;
varying float vAlong;
void main() {
  float body = pow(clamp(vFacing, 0.0, 1.0), uSoftness);
  float ends = smoothstep(0.0, 0.03, vAlong) * (1.0 - smoothstep(0.97, 1.0, vAlong));
  gl_FragColor = vec4(vColor * body * ends, 1.0);
  #include <colorspace_fragment>
}
`;

/** 衝撃波リング：外縁ほど明るい帯。 */
const RING_INNER = 0.55;
const RING_VERT = /* glsl */ `
varying vec3 vColor;
varying float vR;
void main() {
  ${INSTANCE_MATRIX}
  vR = length(position.xy);
  ${INSTANCE_COLOR_VARYING}
  gl_Position = projectionMatrix * modelViewMatrix * im * vec4(position, 1.0);
}
`;

const RING_FRAG = /* glsl */ `
varying vec3 vColor;
varying float vR;
void main() {
  float t = clamp((vR - ${RING_INNER.toFixed(2)}) / ${(1 - RING_INNER).toFixed(2)}, 0.0, 1.0);
  float band = smoothstep(0.0, 0.8, t) * (1.0 - smoothstep(0.84, 1.0, t));
  gl_FragColor = vec4(vColor * band, 1.0);
  #include <colorspace_fragment>
}
`;

/** 火花・閃光：距離減衰する丸いポイントスプライト。 */
const PARTICLE_VERT = /* glsl */ `
attribute vec3 aColor;
attribute float aSize;
uniform float uViewportHeight;
varying vec3 vColor;
void main() {
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  float scale = projectionMatrix[1][1] * uViewportHeight * 0.5;
  float size = isOrthographic ? aSize * scale : aSize * scale / max(0.05, -mvPosition.z);
  gl_PointSize = clamp(size, 0.0, 128.0);
  vColor = aColor;
  gl_Position = projectionMatrix * mvPosition;
}
`;

const PARTICLE_FRAG = /* glsl */ `
varying vec3 vColor;
void main() {
  vec2 c = gl_PointCoord - vec2(0.5);
  float d = length(c) * 2.0;
  if (d > 1.0) discard;
  float halo = (1.0 - d) * (1.0 - d);
  float core = exp(-d * d * 12.0);
  gl_FragColor = vec4(vColor * (halo * 0.7 + core), 1.0);
  #include <colorspace_fragment>
}
`;

/** 開門ポータル：渦とエネルギーグリッド。 */
const PORTAL_VERT = /* glsl */ `
varying vec2 vP;
void main() {
  vP = uv * 2.0 - 1.0;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const PORTAL_FRAG = /* glsl */ `
uniform float uTime;
uniform float uOpen;
uniform float uCharge;
uniform vec3 uColorA;
uniform vec3 uColorB;
varying vec2 vP;
void main() {
  vec2 p = vP;
  float r = length(p);
  float ang = atan(p.y, p.x + 1e-5);
  float sw = clamp(sin(ang * 4.0 + r * 9.0 - uTime * 5.0) * 0.5 + 0.5, 0.0, 1.0);
  float sw2 = clamp(sin(ang * 7.0 - r * 14.0 + uTime * 3.2) * 0.5 + 0.5, 0.0, 1.0);
  float disc = 1.0 - smoothstep(0.8, 1.4, r);
  float vortex = (pow(sw, 3.0) * 0.8 + pow(sw2, 4.0) * 0.45) * disc;
  float core = exp(-r * r * 5.0);
  vec2 gp = abs(fract(p * 3.0 + vec2(0.0, uTime * 0.35)) - 0.5);
  float grid = 1.0 - smoothstep(0.0, 0.07, min(gp.x, gp.y));
  float shimmer = 0.55 + 0.45 * sin(uTime * 7.0 + (p.x - p.y) * 6.0);
  float edge = smoothstep(0.84, 1.0, max(abs(p.x), abs(p.y)));
  vec3 col = (uColorB * vortex * 0.75 + uColorA * (core * 0.55 + edge * 0.6)) * uOpen;
  col += uColorA * grid * shimmer * (uCharge * 0.6 + uOpen * 0.18);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

/** 星空：サイズ固定（画面ピクセル）の点。 */
const STAR_VERT = /* glsl */ `
attribute vec3 aColor;
attribute float aSize;
uniform float uPixelRatio;
varying vec3 vColor;
void main() {
  vColor = aColor;
  gl_PointSize = aSize * uPixelRatio;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const STAR_FRAG = /* glsl */ `
varying vec3 vColor;
void main() {
  vec2 c = gl_PointCoord - vec2(0.5);
  float d = length(c) * 2.0;
  if (d > 1.0) discard;
  float a = exp(-d * d * 5.0);
  gl_FragColor = vec4(vColor * a, 1.0);
  #include <colorspace_fragment>
}
`;

const NOISE_GLSL = /* glsl */ `
float hash3(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float vnoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash3(i), hash3(i + vec3(1.0, 0.0, 0.0)), f.x),
        mix(hash3(i + vec3(0.0, 1.0, 0.0)), hash3(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
    mix(mix(hash3(i + vec3(0.0, 0.0, 1.0)), hash3(i + vec3(1.0, 0.0, 1.0)), f.x),
        mix(hash3(i + vec3(0.0, 1.0, 1.0)), hash3(i + vec3(1.0, 1.0, 1.0)), f.x), f.y),
    f.z);
}
float fbm(vec3 p) {
  float a = 0.5;
  float s = 0.0;
  for (int k = 0; k < 4; k++) {
    s += a * vnoise(p);
    p = p * 2.03 + vec3(1.7, 9.2, 3.1);
    a *= 0.5;
  }
  return s;
}
`;

const SPHERE_VERT = /* glsl */ `
varying vec3 vObj;
varying vec3 vNormalW;
varying vec3 vViewW;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vObj = position;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  vViewW = cameraPosition - wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

/** 地球：手続き的な海陸・雲・夜景と、昼側で強まるシアンの縁光。 */
const PLANET_FRAG = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uRim;
uniform float uTime;
varying vec3 vObj;
varying vec3 vNormalW;
varying vec3 vViewW;
${NOISE_GLSL}
void main() {
  vec3 n = normalize(vNormalW);
  vec3 v = normalize(vViewW);
  vec3 p = normalize(vObj);
  float h = fbm(p * 2.6);
  float land = smoothstep(0.5, 0.56, h);
  float cl = fbm(p * 5.0 + vec3(uTime * 0.004, 0.0, uTime * 0.002));
  float cloud = smoothstep(0.52, 0.78, cl);
  float sun = dot(n, uSunDir);
  float day = smoothstep(-0.1, 0.45, sun);
  vec3 ocean = vec3(0.004, 0.02, 0.06);
  vec3 ground = vec3(0.016, 0.026, 0.016) * (0.7 + 0.6 * h);
  vec3 col = mix(ocean, ground, land);
  col = mix(col, vec3(0.15, 0.18, 0.22), cloud * 0.8);
  col *= 0.05 + 0.95 * day;
  float night = 1.0 - smoothstep(-0.3, 0.05, sun);
  // 夜景：都市域（低周波）の中に細かい光点（高周波）
  float urban = smoothstep(0.55, 0.7, fbm(p * 7.0 + vec3(4.0)));
  float city = smoothstep(0.86, 0.96, vnoise(p * 320.0)) * urban * land * (1.0 - cloud) * night;
  col += vec3(1.0, 0.78, 0.45) * city * 0.12;
  float fr = 1.0 - clamp(dot(n, v), 0.0, 1.0);
  col += uRim * pow(fr, 4.5) * (0.15 + 0.85 * smoothstep(-0.35, 0.4, sun));
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

/** 大気のハロー（裏面）：惑星の縁から宇宙へにじむ光。 */
const HALO_FRAG = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uRim;
uniform float uEdge;
varying vec3 vObj;
varying vec3 vNormalW;
varying vec3 vViewW;
void main() {
  vec3 n = normalize(vNormalW);
  vec3 v = normalize(vViewW);
  float d = clamp(-dot(n, v) / uEdge, 0.0, 1.0);
  float glow = pow(d, 1.8);
  float lit = 0.25 + 0.75 * smoothstep(-0.45, 0.5, dot(n, uSunDir));
  gl_FragColor = vec4(uRim * glow * lit * 0.6, 1.0);
  #include <colorspace_fragment>
}
`;

/* ------------------------------------------------------------------ */
/* 宇宙背景（星空＋地球の地平線）                                       */
/* ------------------------------------------------------------------ */

const STAR_COUNT = 1800;
const STAR_RADIUS = 170;
/** 地球中心までの距離と半径（カメラ中心の背景なので見かけの角度だけが意味を持つ） */
const EARTH_DIST = 120;
const EARTH_RADIUS = 106;
const HALO_RADIUS = EARTH_RADIUS * 1.035;

function mulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * カメラ位置に追従する背景。深度を書き込まず最初に描くため、常にアリーナの奥に見える。
 * 透明扱いにせず（不透明リスト）renderOrder で先頭に並べるのが要点。
 */
export class SpaceBackdrop {
  readonly group = new THREE.Group();
  private readonly starMat: THREE.ShaderMaterial;
  private readonly planetMat: THREE.ShaderMaterial;
  private readonly haloMat: THREE.ShaderMaterial;
  private readonly disposables: { dispose(): void }[] = [];

  constructor(pixelRatio: number) {
    this.group.name = "space-backdrop";
    const rand = mulberry32(0x5eed2026);

    // 星空
    const pos = new Float32Array(STAR_COUNT * 3);
    const col = new Float32Array(STAR_COUNT * 3);
    const size = new Float32Array(STAR_COUNT);
    const tint = new THREE.Color();
    for (let i = 0; i < STAR_COUNT; i++) {
      const z = rand() * 2 - 1;
      const phi = rand() * Math.PI * 2;
      const r = Math.sqrt(1 - z * z);
      pos[i * 3] = r * Math.cos(phi) * STAR_RADIUS;
      pos[i * 3 + 1] = r * Math.sin(phi) * STAR_RADIUS;
      pos[i * 3 + 2] = z * STAR_RADIUS;
      const temp = rand();
      // 青白〜白〜暖色の恒星色
      if (temp < 0.55) tint.setRGB(0.75, 0.85, 1.0);
      else if (temp < 0.85) tint.setRGB(1.0, 1.0, 1.0);
      else tint.setRGB(1.0, 0.82, 0.62);
      const bright = rand();
      const lum = 0.25 + Math.pow(bright, 3) * 1.15;
      col[i * 3] = tint.r * lum;
      col[i * 3 + 1] = tint.g * lum;
      col[i * 3 + 2] = tint.b * lum;
      size[i] = 1.2 + Math.pow(rand(), 4) * 3.2;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    starGeo.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
    starGeo.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
    this.starMat = new THREE.ShaderMaterial({
      uniforms: { uPixelRatio: { value: pixelRatio } },
      vertexShader: STAR_VERT,
      fragmentShader: STAR_FRAG,
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
    });
    const stars = new THREE.Points(starGeo, this.starMat);
    stars.renderOrder = -1000;
    stars.frustumCulled = false;
    this.group.add(stars);
    this.disposables.push(starGeo, this.starMat);

    // 地球：ほぼ真下、やや斜めに置いて地平線が弧を描くようにする
    const el = (-80 * Math.PI) / 180;
    const az = (40 * Math.PI) / 180;
    const center = new THREE.Vector3(Math.cos(el) * Math.cos(az), Math.cos(el) * Math.sin(az), Math.sin(el));
    const upPerp = new THREE.Vector3(0, 0, 1).addScaledVector(center, -center.z).normalize();
    const side = new THREE.Vector3().crossVectors(center, upPerp).normalize();
    const sunDir = new THREE.Vector3()
      .addScaledVector(upPerp, 0.8)
      .addScaledVector(center, 0.35)
      .addScaledVector(side, 0.45)
      .normalize();
    // 縁光は線形で明度 0.72 未満に抑え、ブルームで空全体がにじまないようにする
    const rim = new THREE.Vector3(0.1, 0.42, 0.85);
    const common = { uSunDir: { value: sunDir }, uRim: { value: rim } };

    const haloGeo = new THREE.SphereGeometry(HALO_RADIUS, 64, 32);
    const edge = Math.sqrt(1 - (EARTH_RADIUS / HALO_RADIUS) ** 2);
    this.haloMat = new THREE.ShaderMaterial({
      uniforms: { ...common, uEdge: { value: edge } },
      vertexShader: SPHERE_VERT,
      fragmentShader: HALO_FRAG,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
    });
    const halo = new THREE.Mesh(haloGeo, this.haloMat);
    halo.position.copy(center).multiplyScalar(EARTH_DIST);
    halo.renderOrder = -999;
    halo.frustumCulled = false;
    this.group.add(halo);
    this.disposables.push(haloGeo, this.haloMat);

    const planetGeo = new THREE.SphereGeometry(EARTH_RADIUS, 96, 48);
    this.planetMat = new THREE.ShaderMaterial({
      uniforms: { ...common, uTime: { value: 0 } },
      vertexShader: SPHERE_VERT,
      fragmentShader: PLANET_FRAG,
      depthTest: false,
      depthWrite: false,
    });
    const planet = new THREE.Mesh(planetGeo, this.planetMat);
    planet.position.copy(halo.position);
    // 大陸の配置が単調にならないよう少し傾ける
    planet.rotation.set(0.4, -0.3, 1.1);
    planet.renderOrder = -998;
    planet.frustumCulled = false;
    this.group.add(planet);
    this.disposables.push(planetGeo, this.planetMat);
  }

  /** カメラ位置へ追従し、時間依存の値を更新する。 */
  update(camera: THREE.Camera, timeSec: number, pixelRatio: number): void {
    this.group.position.copy(camera.position);
    this.starMat.uniforms.uPixelRatio!.value = pixelRatio;
    this.planetMat.uniforms.uTime!.value = timeSec;
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
    this.disposables.length = 0;
  }
}

/* ------------------------------------------------------------------ */
/* 試合演出                                                             */
/* ------------------------------------------------------------------ */

export type VfxInput = Readonly<{
  frames: Int16Array;
  frameCount: number;
  interp: InterpFrame;
  hasFrame: boolean;
  events: readonly MatchEvent[];
  displayTick: number;
  keyToIdx: ReadonlyMap<string, number>;
  showShots: boolean;
  reduceMotion: boolean;
  camera: THREE.Camera;
}>;

type BurstSpec = {
  seed: number;
  age: number;
  life: number;
  count: number;
  origin: THREE.Vector3;
  /** 主方向（null なら全方位） */
  bias: THREE.Vector3 | null;
  /** 主方向への偏り（0=全方位 1=ほぼ主方向） */
  focus: number;
  speedMin: number;
  speedMax: number;
  drag: number;
  color: RGB;
  color2?: RGB;
  sizeMin: number;
  sizeMax: number;
  intensity: number;
  /** 粒子ごとの発生遅延の最大（ティック） */
  spawnSpread?: number;
};

type Portal = { mesh: THREE.Mesh; mat: THREE.ShaderMaterial };

/**
 * 射撃ビーム・火花・衝撃波・ゲート演出をまとめて描くプール。
 * 描画オブジェクトは固定容量で再利用し、フレームごとの生成・破棄をしない。
 */
export class MatchVfx {
  readonly group = new THREE.Group();
  private readonly arena: Arena;
  private readonly teams: readonly TeamId[];
  private readonly beamCore: THREE.InstancedMesh;
  private readonly beamAura: THREE.InstancedMesh;
  private readonly rings: THREE.InstancedMesh;
  private readonly particles: THREE.Points;
  private readonly particleMat: THREE.ShaderMaterial;
  private readonly pPos: Float32Array;
  private readonly pCol: Float32Array;
  private readonly pSize: Float32Array;
  private readonly portals: Record<TeamId, Portal>;
  private readonly disposables: { dispose(): void }[] = [];
  private beamCount = 0;
  private ringCount = 0;
  private particleCount = 0;
  private motion = 1;
  private flash = 1;

  // 作業用（フレーム中の割り当てを避ける）
  private readonly m4 = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly s3 = new THREE.Vector3();
  private readonly t3 = new THREE.Vector3();
  /** プリミティブ内部専用のスケール（呼び出し側の作業ベクトルと衝突させない） */
  private readonly scale3 = new THREE.Vector3();
  private readonly color = new THREE.Color();
  private readonly va = new THREE.Vector3();
  private readonly vb = new THREE.Vector3();
  private readonly vc = new THREE.Vector3();
  private readonly vd = new THREE.Vector3();
  private readonly ve = new THREE.Vector3();
  private readonly vu = new THREE.Vector3();
  private readonly vv = new THREE.Vector3();
  private readonly camPos = new THREE.Vector3();
  private static readonly Y_AXIS = new THREE.Vector3(0, 1, 0);
  private static readonly Z_AXIS = new THREE.Vector3(0, 0, 1);

  constructor(arena: Arena, teams: readonly TeamId[]) {
    this.arena = arena;
    this.teams = teams;
    this.group.name = "match-vfx";

    // ビーム（芯と外光の2層）
    const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 12, 1, true);
    const coreMat = this.additiveShader(BEAM_VERT, BEAM_FRAG, { uSoftness: { value: 0.6 } });
    const auraMat = this.additiveShader(BEAM_VERT, BEAM_FRAG, { uSoftness: { value: 2.2 } });
    this.beamCore = this.instanced(beamGeo, coreMat, MAX_BEAMS);
    this.beamAura = this.instanced(beamGeo, auraMat, MAX_BEAMS);
    this.beamAura.renderOrder = 5;
    this.beamCore.renderOrder = 6;
    this.disposables.push(beamGeo);

    // 衝撃波リング
    const ringGeo = new THREE.RingGeometry(RING_INNER, 1, 56, 1);
    const ringMat = this.additiveShader(RING_VERT, RING_FRAG, {});
    ringMat.side = THREE.DoubleSide;
    this.rings = this.instanced(ringGeo, ringMat, MAX_RINGS);
    this.rings.renderOrder = 4;
    this.disposables.push(ringGeo);

    // 火花・閃光
    this.pPos = new Float32Array(MAX_PARTICLES * 3);
    this.pCol = new Float32Array(MAX_PARTICLES * 3);
    this.pSize = new Float32Array(MAX_PARTICLES);
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute("position", new THREE.BufferAttribute(this.pPos, 3).setUsage(THREE.DynamicDrawUsage));
    pGeo.setAttribute("aColor", new THREE.BufferAttribute(this.pCol, 3).setUsage(THREE.DynamicDrawUsage));
    pGeo.setAttribute("aSize", new THREE.BufferAttribute(this.pSize, 1).setUsage(THREE.DynamicDrawUsage));
    pGeo.setDrawRange(0, 0);
    this.particleMat = this.additiveShader(PARTICLE_VERT, PARTICLE_FRAG, { uViewportHeight: { value: 600 } });
    this.particles = new THREE.Points(pGeo, this.particleMat);
    this.particles.frustumCulled = false;
    this.particles.renderOrder = 7;
    this.group.add(this.particles);
    this.disposables.push(pGeo);

    // ゲートのポータル（開門時の渦）
    const portalGeo = new THREE.PlaneGeometry(RULES.gateHalfSize * 2, RULES.gateHalfSize * 2);
    this.disposables.push(portalGeo);
    const makePortal = (gateTeam: TeamId): Portal => {
      const gate = this.arena.gates[gateTeam];
      const attacker = otherTeam(gateTeam);
      const mat = this.additiveShader(PORTAL_VERT, PORTAL_FRAG, {
        uTime: { value: 0 },
        uOpen: { value: 0 },
        uCharge: { value: 0 },
        uColorA: { value: new THREE.Vector3(GOLD.r, GOLD.g, GOLD.b) },
        uColorB: {
          value: new THREE.Vector3(TEAM_LIGHT[attacker].r, TEAM_LIGHT[attacker].g, TEAM_LIGHT[attacker].b),
        },
      });
      mat.side = THREE.DoubleSide;
      const mesh = new THREE.Mesh(portalGeo, mat);
      mesh.position.set(gate.planeX + gate.inward * 0.12, gate.center[1], gate.center[2]);
      mesh.rotation.y = Math.PI / 2;
      mesh.visible = false;
      mesh.renderOrder = 3;
      this.group.add(mesh);
      return { mesh, mat };
    };
    this.portals = { blue: makePortal("blue"), red: makePortal("red") };
  }

  private additiveShader(
    vertexShader: string,
    fragmentShader: string,
    uniforms: Record<string, THREE.IUniform>,
  ): THREE.ShaderMaterial {
    const mat = new THREE.ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.disposables.push(mat);
    return mat;
  }

  private instanced(geo: THREE.BufferGeometry, mat: THREE.Material, capacity: number): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geo, mat, capacity);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // instanceColor を最初から用意しておく（シェーダーの再コンパイルを避ける）
    this.color.setRGB(0, 0, 0);
    for (let i = 0; i < capacity; i++) mesh.setColorAt(i, this.color);
    mesh.instanceColor?.setUsage(THREE.DynamicDrawUsage);
    mesh.count = 0;
    mesh.visible = false;
    mesh.frustumCulled = false;
    this.group.add(mesh);
    return mesh;
  }

  /** 描画バッファの高さ（ピクセル）。火花の見かけサイズ計算に使う。 */
  setViewport(heightPx: number): void {
    this.particleMat.uniforms.uViewportHeight!.value = Math.max(1, heightPx);
  }

  update(input: VfxInput): void {
    this.beamCount = 0;
    this.ringCount = 0;
    this.particleCount = 0;
    this.motion = input.reduceMotion ? 0.5 : 1;
    this.flash = input.reduceMotion ? 0.35 : 1;
    input.camera.getWorldPosition(this.camPos);

    const tick = input.displayTick;
    this.updateEvents(input);
    if (input.frameCount > 1) this.updateKicks(input);
    if (input.hasFrame) this.updateGateEnergy(input, tick / TICK_RATE);

    this.flush(this.beamCore, this.beamCount);
    this.flush(this.beamAura, this.beamCount);
    this.flush(this.rings, this.ringCount);
    const pGeo = this.particles.geometry;
    pGeo.setDrawRange(0, this.particleCount);
    pGeo.getAttribute("position").needsUpdate = true;
    pGeo.getAttribute("aColor").needsUpdate = true;
    pGeo.getAttribute("aSize").needsUpdate = true;
    this.particles.visible = this.particleCount > 0;
  }

  private flush(mesh: THREE.InstancedMesh, count: number): void {
    mesh.count = count;
    mesh.visible = count > 0;
    if (count > 0) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  /* ---------------- プリミティブ ---------------- */

  private teamOfKey(key: string, keyToIdx: ReadonlyMap<string, number>): TeamId {
    const idx = keyToIdx.get(key);
    return idx === undefined ? "blue" : (this.teams[idx] ?? "blue");
  }

  private beam(a: THREE.Vector3, b: THREE.Vector3, coreR: number, auraR: number, core: RGB, aura: RGB): void {
    if (this.beamCount >= MAX_BEAMS) return;
    const dir = this.t3.subVectors(b, a);
    const len = dir.length();
    if (len < 1e-3) return;
    dir.divideScalar(len);
    this.q.setFromUnitVectors(MatchVfx.Y_AXIS, dir);
    const mid = this.s3.addVectors(a, b).multiplyScalar(0.5);
    const i = this.beamCount++;
    this.m4.compose(mid, this.q, this.scale3.set(coreR, len, coreR));
    this.beamCore.setMatrixAt(i, this.m4);
    this.m4.compose(mid, this.q, this.scale3.set(auraR, len, auraR));
    this.beamAura.setMatrixAt(i, this.m4);
    this.beamCore.setColorAt(i, this.color.setRGB(core.r, core.g, core.b));
    this.beamAura.setColorAt(i, this.color.setRGB(aura.r, aura.g, aura.b));
  }

  private ring(center: THREE.Vector3, normal: THREE.Vector3, radius: number, c: RGB, k: number): void {
    if (this.ringCount >= MAX_RINGS || radius <= 0 || k <= 0.002) return;
    this.q.setFromUnitVectors(MatchVfx.Z_AXIS, normal);
    this.m4.compose(center, this.q, this.scale3.set(radius, radius, radius));
    const i = this.ringCount++;
    this.rings.setMatrixAt(i, this.m4);
    this.rings.setColorAt(i, this.color.setRGB(c.r * k, c.g * k, c.b * k));
  }

  /** 開始ティックからの経過で広がる衝撃波リング。 */
  private shockwave(
    center: THREE.Vector3,
    normal: THREE.Vector3,
    age: number,
    life: number,
    r0: number,
    r1: number,
    c: RGB,
    intensity: number,
  ): void {
    if (age < 0 || age >= life) return;
    const t = age / life;
    const radius = r0 + (r1 - r0) * easeOutCubic(t) * (0.6 + 0.4 * this.motion);
    const fade = Math.pow(1 - t, 1.6);
    this.ring(center, normal, radius, c, intensity * fade);
  }

  private particle(x: number, y: number, z: number, c: RGB, k: number, size: number): void {
    if (this.particleCount >= MAX_PARTICLES || k <= 0.002 || size <= 0) return;
    const i = this.particleCount++;
    this.pPos[i * 3] = x;
    this.pPos[i * 3 + 1] = y;
    this.pPos[i * 3 + 2] = z;
    this.pCol[i * 3] = c.r * k;
    this.pCol[i * 3 + 1] = c.g * k;
    this.pCol[i * 3 + 2] = c.b * k;
    this.pSize[i] = size;
  }

  /** 閃光（大きな光点）。 */
  private flashAt(p: THREE.Vector3, age: number, life: number, size: number, c: RGB, intensity: number): void {
    if (age < 0 || age >= life) return;
    const t = age / life;
    const k = (1 - t) * (1 - t) * intensity * this.flash;
    this.particle(p.x, p.y, p.z, c, k, size * (0.35 + 0.65 * (1 - t)));
  }

  private burst(spec: BurstSpec): void {
    const count = Math.max(1, Math.round(spec.count * (0.5 + 0.5 * this.motion)));
    const dir = this.vd;
    for (let k = 0; k < count; k++) {
      const delay = spec.spawnSpread ? hash01(spec.seed, k, 91) * spec.spawnSpread : 0;
      const age = spec.age - delay;
      if (age < 0 || age >= spec.life) continue;
      hashDir(spec.seed, k, 11, dir);
      if (spec.bias) {
        dir.multiplyScalar(1 - spec.focus).addScaledVector(spec.bias, spec.focus);
        if (dir.lengthSq() < 1e-6) dir.copy(spec.bias);
        dir.normalize();
      }
      const speed = spec.speedMin + (spec.speedMax - spec.speedMin) * hash01(spec.seed, k, 23);
      const tSec = age / TICK_RATE;
      const dist = (speed * (1 - Math.exp(-spec.drag * tSec))) / spec.drag;
      const life = 1 - age / spec.life;
      const k2 = Math.pow(life, 1.5) * spec.intensity;
      const c = spec.color2 && hash01(spec.seed, k, 37) < 0.5 ? spec.color2 : spec.color;
      const size = spec.sizeMin + (spec.sizeMax - spec.sizeMin) * hash01(spec.seed, k, 41);
      this.particle(
        spec.origin.x + dir.x * dist,
        spec.origin.y + dir.y * dist,
        spec.origin.z + dir.z * dist,
        c,
        k2,
        size * (0.55 + 0.45 * life),
      );
    }
  }

  /* ---------------- イベント由来の演出 ---------------- */

  private updateEvents(input: VfxInput): void {
    const { events, displayTick: tick } = input;
    const end = eventsUpperBound(events, tick);
    for (let i = end - 1; i >= 0; i--) {
      const e = events[i]!;
      const age = tick - e.tick;
      if (age > VFX_WINDOW_TICKS) break;
      switch (e.type) {
        case "shot":
          if (input.showShots) this.shotFx(e, i, age, input);
          break;
        case "lock":
          this.lockFx(e, i, age, input);
          break;
        case "disabled":
          this.disabledFx(e, i, age, input);
          break;
        case "activationStarted":
          this.activationFx(e.teamId, age);
          break;
        case "gateOpened":
          this.gateOpenedFx(e.teamId, i, age);
          break;
        case "gateCrossed":
          this.gateCrossedFx(e, i, age, input);
          break;
        default:
          break;
      }
    }
  }

  private shotFx(e: Extract<MatchEvent, { type: "shot" }>, seed: number, age: number, input: VfxInput): void {
    if (age > 24) return;
    const team = this.teamOfKey(e.shooterId, input.keyToIdx);
    const from = this.va.set(e.from[0], e.from[1], e.from[2]);
    const to = this.vb.set(e.to[0], e.to[1], e.to[2]);
    const dir = this.ve.subVectors(to, from);
    const len = dir.length();
    if (len > 1e-4) dir.divideScalar(len);
    else dir.set(1, 0, 0);
    const hitEnemy = e.hitId !== null && !e.friendly;
    const friendly = e.hitId !== null && e.friendly;
    const ricochet = e.hitId === null && len < RULES.shotRange - 0.1;
    const light = TEAM_LIGHT[team];

    // ビーム本体：最初の2ティックで伸び、SHOT_FADE_TICKS で細く消える
    if (age < SHOT_FADE_TICKS) {
      const fade = 1 - age / SHOT_FADE_TICKS;
      const f2 = fade * fade;
      const grow = Math.min(1, 0.4 + age / 2);
      const tip = this.vc.copy(from).addScaledVector(dir, len * grow);
      const core = hitEnemy ? mixRGB(HIT_WHITE, WHITE, 0.4, 2.4) : friendly ? mixRGB(PINK, WHITE, 0.3, 2.2) : light;
      const coreK = (hitEnemy || friendly ? 1 : 1.3) * f2;
      const aura = hitEnemy ? TEAM_LIN[team] : friendly ? PINK : TEAM_LIN[team];
      const auraK = (hitEnemy ? 1.15 : friendly ? 0.95 : 0.55) * fade;
      this.beam(
        from,
        tip,
        0.026 + 0.022 * f2,
        0.1 + 0.09 * (1 - fade),
        { r: core.r * coreK, g: core.g * coreK, b: core.b * coreK },
        { r: aura.r * auraK, g: aura.g * auraK, b: aura.b * auraK },
      );
    }

    // マズルフラッシュ
    this.flashAt(from, age, 7, 0.95, light, 3);
    this.burst({
      seed: seed * 7 + 1,
      age,
      life: 9,
      count: 5,
      origin: from,
      bias: dir,
      focus: 0.72,
      speedMin: 5,
      speedMax: 10,
      drag: 4,
      color: light,
      sizeMin: 0.08,
      sizeMax: 0.14,
      intensity: 2,
    });

    // 着弾
    if (!hitEnemy && !friendly && !ricochet) return;
    const back = this.vd.copy(dir).negate();
    const impactColor = hitEnemy ? mixRGB(HIT_WHITE, WHITE, 0.3) : friendly ? PINK : RICOCHET;
    this.flashAt(to, age, 6, hitEnemy ? 1.2 : friendly ? 1.0 : 0.6, impactColor, hitEnemy ? 3 : friendly ? 2.5 : 1.1);
    this.burst({
      seed: seed * 7 + 2,
      age,
      life: ricochet ? 11 : 17,
      count: hitEnemy ? 14 : friendly ? 10 : 6,
      origin: to,
      bias: back.clone(),
      focus: 0.45,
      speedMin: ricochet ? 3 : 4,
      speedMax: ricochet ? 6 : 10,
      drag: 5,
      color: impactColor,
      color2: hitEnemy ? mixRGB(HIT_WHITE, TEAM_LIN[team], 0.4) : undefined,
      sizeMin: 0.07,
      sizeMax: ricochet ? 0.1 : 0.15,
      intensity: hitEnemy ? 2.2 : friendly ? 1.8 : 0.9,
    });
    if (hitEnemy) this.shockwave(to, dir, age, 12, 0.15, 1.0, HIT_WHITE, 1.3);
  }

  private lockFx(e: Extract<MatchEvent, { type: "lock" }>, seed: number, age: number, input: VfxInput): void {
    if (age > 32) return;
    const at = this.va;
    if (!this.findShotImpact(input.events, seed, e.tick, e.shooterId, e.targetId, at)) {
      const idx = input.keyToIdx.get(e.targetId);
      if (idx === undefined) return;
      if (!samplePosAtTick(input.frames, input.frameCount, this.teams.length, idx, e.tick, at)) return;
    }
    const toCam = this.vb.subVectors(this.camPos, at).normalize();
    this.flashAt(at, age, 7, 1.0, CRIMSON, 2.6);
    this.shockwave(at, toCam, age, 20, 0.25, 1.5, CRIMSON, 1.8);
    this.burst({
      seed: seed * 7 + 3,
      age,
      life: 22,
      count: 12,
      origin: at,
      bias: null,
      focus: 0,
      speedMin: 2,
      speedMax: 6,
      drag: 4,
      color: CRIMSON,
      color2: mixRGB(CRIMSON, WHITE, 0.5),
      sizeMin: 0.07,
      sizeMax: 0.14,
      intensity: 2,
    });
  }

  /** 同じティックの命中射撃を探し、着弾点を返す。 */
  private findShotImpact(
    events: readonly MatchEvent[],
    from: number,
    tick: number,
    shooterId: string,
    targetId: string,
    out: THREE.Vector3,
  ): boolean {
    for (let j = from - 1; j >= 0; j--) {
      const s = events[j]!;
      if (s.tick < tick) break;
      if (s.type === "shot" && s.shooterId === shooterId && s.hitId === targetId) {
        out.set(s.to[0], s.to[1], s.to[2]);
        return true;
      }
    }
    return false;
  }

  private disabledFx(e: Extract<MatchEvent, { type: "disabled" }>, seed: number, age: number, input: VfxInput): void {
    if (age > 64) return;
    const idx = input.keyToIdx.get(e.athleteId);
    if (idx === undefined) return;
    const at = this.va;
    if (!samplePosAtTick(input.frames, input.frameCount, this.teams.length, idx, e.tick, at)) return;
    const toCam = this.vb.subVectors(this.camPos, at).normalize();
    this.flashAt(at, age, 10, 1.8, mixRGB(CRIMSON, WHITE, 0.35), 2.2);
    this.shockwave(at, toCam, age, 42, 0.4, 4.5, mixRGB(CRIMSON, WHITE, 0.25), 1.4);
    for (let r = 0; r < 2; r++) {
      const n = hashDir(seed, r, 71, this.vc);
      this.shockwave(at, n, age - 4 * (r + 1), 40, 0.3, 3.6, CRIMSON, 1.0);
    }
    this.burst({
      seed: seed * 7 + 4,
      age,
      life: 52,
      count: 30,
      origin: at,
      bias: null,
      focus: 0,
      speedMin: 2,
      speedMax: 7,
      drag: 2.4,
      color: CRIMSON,
      color2: SLATE_SHARD,
      sizeMin: 0.09,
      sizeMax: 0.22,
      intensity: 1.8,
    });
  }

  private activationFx(attacker: TeamId, age: number): void {
    if (age > 26) return;
    const gate = this.arena.gates[otherTeam(attacker)];
    for (const pid of ["A", "B"] as const) {
      const p = gate.panels[pid];
      const at = this.va.set(p.point[0] + p.normal[0] * 0.2, p.point[1], p.point[2]);
      const n = this.vb.set(p.normal[0], p.normal[1], p.normal[2]);
      this.shockwave(at, n, age, 24, 0.5, 2.6, GOLD, 1.4);
    }
  }

  private gateOpenedFx(attacker: TeamId, seed: number, age: number): void {
    if (age > 72) return;
    const gate = this.arena.gates[otherTeam(attacker)];
    const c = this.va.set(gate.center[0] - gate.inward * 0.2, gate.center[1], gate.center[2]);
    const n = this.vb.set(1, 0, 0);
    const tone = mixRGB(GOLD, TEAM_LIGHT[attacker], 0.35);
    this.flashAt(c, age, 14, 4.5, mixRGB(GOLD, WHITE, 0.4), 1.6);
    for (let r = 0; r < 2; r++) this.shockwave(c, n, age - r * 8, 52, 3.2, 10.5, tone, 0.95 - r * 0.3);
    const intoCourt = this.vc.set(-gate.inward, 0, 0);
    this.burst({
      seed: seed * 7 + 5,
      age,
      life: 62,
      count: 48,
      origin: c,
      bias: intoCourt.clone(),
      focus: 0.35,
      speedMin: 6,
      speedMax: 14,
      drag: 1.8,
      color: GOLD,
      color2: TEAM_LIGHT[attacker],
      sizeMin: 0.1,
      sizeMax: 0.22,
      intensity: 1.5,
    });
  }

  private gateCrossedFx(
    e: Extract<MatchEvent, { type: "gateCrossed" }>,
    seed: number,
    age: number,
    input: VfxInput,
  ): void {
    if (age > 110) return;
    const gate = this.arena.gates[otherTeam(e.teamId)];
    const c = this.va.set(gate.center[0], gate.center[1], gate.center[2]);
    const idx = input.keyToIdx.get(e.athleteId);
    const runner = this.vd;
    const hasRunner =
      idx !== undefined && samplePosAtTick(input.frames, input.frameCount, this.teams.length, idx, e.tick, runner);
    const origin = hasRunner ? runner : c;
    const gold = mixRGB(GOLD, WHITE, 0.25);
    this.flashAt(origin, age, 16, 5, gold, 2);
    const n = this.vb.set(1, 0, 0);
    for (let r = 0; r < 3; r++) {
      const normal = r % 2 === 0 ? n : hashDir(seed, r, 83, this.vc);
      this.shockwave(origin, normal, age - r * 6, 62, 1, 8.5, gold, 1.25 - r * 0.25);
    }
    const intoCourt = this.ve.set(-gate.inward, 0, 0);
    this.burst({
      seed: seed * 7 + 6,
      age,
      life: 58,
      count: 90,
      origin: c,
      bias: intoCourt.clone(),
      focus: 0.5,
      speedMin: 6,
      speedMax: 17,
      drag: 1.2,
      color: gold,
      color2: TEAM_LIGHT[e.teamId],
      sizeMin: 0.14,
      sizeMax: 0.32,
      intensity: 2.2,
      spawnSpread: 32,
    });
  }

  /* ---------------- キック・噴射リング（スナップショットから検出） ---------------- */

  private updateKicks(input: VfxInput): void {
    const { frames, frameCount, displayTick: tick } = input;
    const n = this.teams.length;
    const stride = frameStride(n);
    const end = findFrame(frames, frameCount, stride, tick);
    if (end < 1) return;
    const p0 = this.va;
    const p1 = this.vb;
    const dirV = this.vc;
    for (let f = end; f >= 1; f--) {
      const t1 = frames[f * stride]!;
      const t0 = frames[(f - 1) * stride]!;
      const age = tick - t0;
      if (age > KICK_LIFE_TICKS + 4) break;
      const dt0 = Math.max(1, t1 - t0) / TICK_RATE;
      for (let i = 0; i < n; i++) {
        const b0 = (f - 1) * stride + HEADER_STRIDE + i * ATHLETE_STRIDE;
        const b1 = f * stride + HEADER_STRIDE + i * ATHLETE_STRIDE;
        const loco0 = (frames[b0 + 9]! & FLAG.locoMask) >> FLAG.locoShift;
        const loco1 = (frames[b1 + 9]! & FLAG.locoMask) >> FLAG.locoShift;
        if (loco1 === 2 || loco0 === 2) continue;
        p0.set(frames[b0]! / POS_SCALE, frames[b0 + 1]! / POS_SCALE, frames[b0 + 2]! / POS_SCALE);
        p1.set(frames[b1]! / POS_SCALE, frames[b1 + 1]! / POS_SCALE, frames[b1 + 2]! / POS_SCALE);
        const team = this.teams[i] ?? "blue";
        if (loco0 === 0 && loco1 === 1) {
          // 壁・障害物からのキック：足元から推進リング
          dirV.subVectors(p1, p0);
          if (dirV.lengthSq() < 1e-8) dirV.set(0, 0, 1);
          dirV.normalize();
          const feet = this.vd.copy(p0).addScaledVector(dirV, -0.45);
          const tone = TEAM_LIGHT[team];
          this.shockwave(feet, dirV, age, KICK_LIFE_TICKS, 0.3, 2.4, tone, 1.5);
          this.shockwave(feet, dirV, age - 3, KICK_LIFE_TICKS - 4, 0.2, 1.5, WHITE, 0.7);
          this.puffs(feet, dirV, age, f * 31 + i, tone);
        } else if (loco0 === 1 && loco1 === 0) {
          // 着地（把持）：小さく控えめなリング
          dirV.subVectors(p1, p0);
          if (dirV.lengthSq() < 1e-8) continue;
          dirV.normalize();
          this.shockwave(p1, dirV, tick - t1, 16, 0.25, 1.1, TEAM_LIGHT[team], 0.6);
        } else if (loco0 === 1 && loco1 === 1 && f >= 2) {
          // 飛行中の急な速度変化（障害物で跳ね返る・空中キックなど）
          const bm = (f - 2) * stride + HEADER_STRIDE + i * ATHLETE_STRIDE;
          const tm = frames[(f - 2) * stride]!;
          const dtm = Math.max(1, t0 - tm) / TICK_RATE;
          const vx0 = (p0.x - frames[bm]! / POS_SCALE) / dtm;
          const vy0 = (p0.y - frames[bm + 1]! / POS_SCALE) / dtm;
          const vz0 = (p0.z - frames[bm + 2]! / POS_SCALE) / dtm;
          const dvx = (p1.x - p0.x) / dt0 - vx0;
          const dvy = (p1.y - p0.y) / dt0 - vy0;
          const dvz = (p1.z - p0.z) / dt0 - vz0;
          const dv = Math.hypot(dvx, dvy, dvz);
          if (dv < 4.5) continue;
          dirV.set(dvx / dv, dvy / dv, dvz / dv);
          this.shockwave(p0, dirV, age, 18, 0.25, 1.6, mixRGB(TEAM_LIGHT[team], WHITE, 0.4), 1.0);
        }
      }
    }
  }

  /** キック時の噴射の粒（リング面内に広がる）。 */
  private puffs(at: THREE.Vector3, normal: THREE.Vector3, age: number, seed: number, c: RGB): void {
    const life = 18;
    if (age < 0 || age >= life) return;
    orthoBasis(normal, this.vu, this.vv);
    const t = age / life;
    const count = this.motion < 1 ? 4 : 8;
    for (let k = 0; k < count; k++) {
      const ang = (k / count) * Math.PI * 2 + hash01(seed, k, 5) * 0.6;
      const speed = 2.2 + hash01(seed, k, 7) * 1.6;
      const dist = (speed * (1 - Math.exp(-4 * (age / TICK_RATE)))) / 4;
      const cx = Math.cos(ang) * dist;
      const cy = Math.sin(ang) * dist;
      this.particle(
        at.x + this.vu.x * cx + this.vv.x * cy - normal.x * dist * 0.3,
        at.y + this.vu.y * cx + this.vv.y * cy - normal.y * dist * 0.3,
        at.z + this.vu.z * cx + this.vv.z * cy - normal.z * dist * 0.3,
        c,
        Math.pow(1 - t, 1.5) * 1.1,
        0.16 + 0.1 * t,
      );
    }
  }

  /* ---------------- ゲート：テザーとポータル ---------------- */

  private updateGateEnergy(input: VfxInput, timeSec: number): void {
    const interp = input.interp;
    for (const gateTeam of TEAM_IDS) {
      const gate = this.arena.gates[gateTeam];
      const state = interp.gates[gateTeam];
      const attacker = otherTeam(gateTeam);
      const portal = this.portals[gateTeam];
      const charging = state.progress > 0 && state.open <= 0;
      const ratio = clamp01(state.progress / ACTIVATION_TICKS);

      // ポータル（開門中は渦、起動中は充填グリッド）
      let open = 0;
      if (state.open > 0) {
        const elapsed = OPEN_TICKS - state.open;
        open = Math.min(clamp01(elapsed / 10), clamp01(state.open / 24)) * (this.motion < 1 ? 0.7 : 1);
      }
      const charge = charging ? 0.15 + 0.55 * ratio : 0;
      portal.mesh.visible = open > 0.001 || charge > 0.001;
      portal.mat.uniforms.uOpen!.value = open;
      portal.mat.uniforms.uCharge!.value = charge;
      portal.mat.uniforms.uTime!.value = this.motion < 1 ? timeSec * 0.4 : timeSec;

      if (!charging) continue;
      // 起動中：パネル操作者からパネル、パネルからゲート枠へエネルギーのテザー
      const pulse = 0.6 + 0.4 * Math.sin(timeSec * (5 + 10 * ratio) * (this.motion < 1 ? 0.3 : 1));
      const gold = mixRGB(GOLD, WHITE, 0.2 + 0.3 * ratio);
      const coreK = (1.0 + 1.6 * ratio) * pulse;
      const auraK = (0.45 + 0.7 * ratio) * pulse;
      const core: RGB = { r: gold.r * coreK, g: gold.g * coreK, b: gold.b * coreK };
      const auraBase = TEAM_LIGHT[attacker];
      const aura: RGB = { r: auraBase.r * auraK, g: auraBase.g * auraK, b: auraBase.b * auraK };
      for (const pid of ["A", "B"] as const) {
        const panel = gate.panels[pid];
        const pp = this.va.set(
          panel.point[0] + panel.normal[0] * 0.15,
          panel.point[1] + panel.normal[1] * 0.15,
          panel.point[2] + panel.normal[2] * 0.15,
        );
        // パネル → ゲート枠の最寄りの角
        const corner = this.vb.set(
          gate.planeX + panel.normal[0] * 0.15,
          Math.sign(panel.point[1]) * gate.halfSize,
          Math.sign(panel.point[2]) * gate.halfSize,
        );
        this.beam(pp, corner, 0.03, 0.12 + 0.06 * ratio, core, aura);
        this.packets(pp, corner, timeSec, 2, gold, 1.4 * pulse);
        for (let i = 0; i < interp.athletes.length; i++) {
          const a = interp.athletes[i]!;
          if (!a.operating || this.teams[i] !== attacker) continue;
          const ap = this.vc.set(a.pos[0], a.pos[1], a.pos[2]);
          if (ap.distanceToSquared(pp) > 3.2 * 3.2) continue;
          const hand = ap.addScaledVector(this.vd.subVectors(pp, ap).normalize(), 0.35);
          this.beam(hand, pp, 0.024, 0.1 + 0.06 * ratio, core, aura);
          this.packets(hand, pp, timeSec + i * 0.37, 3, gold, 1.8 * pulse);
          this.flashAt(pp, 0, 1, 0.9 + 0.8 * ratio, gold, 1.2 * pulse);
        }
      }
    }
  }

  /** テザー上を流れる光の粒。 */
  private packets(a: THREE.Vector3, b: THREE.Vector3, timeSec: number, count: number, c: RGB, k: number): void {
    const speed = this.motion < 1 ? 0.4 : 1.3;
    for (let j = 0; j < count; j++) {
      const t = (((timeSec * speed + j / count) % 1) + 1) % 1;
      this.particle(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t, c, k, 0.22);
    }
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
    this.disposables.length = 0;
    this.beamCore.dispose();
    this.beamAura.dispose();
    this.rings.dispose();
  }
}
