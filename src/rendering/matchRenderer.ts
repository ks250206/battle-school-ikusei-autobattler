import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { RULES } from "../domain/match/rules";
import { LIMB_BIT, type MatchEvent, TEAM_IDS, type TeamId } from "../domain/match/types";
import type { Arena } from "../simulation/physics/arena";
import {
  ARENA_LINE_COLOR,
  ARMOR_COLOR,
  DISABLED_COLOR,
  GATE_GOLD_COLOR,
  GATE_OPEN_COLOR,
  HOLO_CYAN_COLOR,
  LOCK_RING_COLOR,
  LOCKED_LIMB_COLOR,
  OBSTACLE_COLOR,
  OBSTACLE_EDGE_COLOR,
  SPACE_COLOR,
  TEAM_COLORS,
} from "./colors";
import { AutoDirector, recommendedTimeScale } from "./director";
import { createInterpFrame, type InterpFrame, sampleFrames, trailPositions } from "./interpolate";
import { MatchVfx, SpaceBackdrop } from "./vfx";

export type RenderAthleteMeta = Readonly<{
  idx: number;
  key: string;
  team: TeamId;
  number: number;
  name: string;
  isCaptain: boolean;
}>;

export type CameraMode = "orbit" | "follow" | "gateBlue" | "gateRed" | "tactical" | "director";

export const CAMERA_LABELS: Readonly<Record<CameraMode, string>> = {
  orbit: "自由視点",
  follow: "選手追従",
  gateBlue: "▲ゲート視点",
  gateRed: "■ゲート視点",
  tactical: "戦術俯瞰",
  director: "自動中継",
};

export type RenderOptions = {
  showGrid: boolean;
  showVelocity: boolean;
  showShots: boolean;
  showTrajectory: boolean;
  showLabels: boolean;
  /** 解像度スケール（0.5〜1） */
  resolutionScale: number;
  quality: "low" | "high";
  reduceMotion: boolean;
  cameraSensitivity: number;
  /** 発光のにじみ（ブルーム）。高品質かつ動きを減らす設定がオフのときのみ有効。未指定は有効。 */
  bloom?: boolean;
};

export const DEFAULT_RENDER_OPTIONS: RenderOptions = {
  showGrid: true,
  showVelocity: true,
  showShots: true,
  showTrajectory: true,
  showLabels: true,
  resolutionScale: 1,
  quality: "high",
  reduceMotion: false,
  cameraSensitivity: 1,
  bloom: true,
};

/** 描画解像度：低品質では高DPI画面でも等倍に抑える。 */
function pixelRatioFor(options: RenderOptions): number {
  const dpr = typeof window === "undefined" ? 1 : window.devicePixelRatio || 1;
  return Math.min(options.quality === "high" ? 2 : 1, dpr) * options.resolutionScale;
}

export type FrameSource = Readonly<{
  frames(): Int16Array;
  frameCount(): number;
}>;

const LIMB_NAMES = ["leftArm", "rightArm", "leftLeg", "rightLeg"] as const;
type LimbName = (typeof LIMB_NAMES)[number];
const DEFAULT_FOV = 55;

/** ブルームの調整値：レーザー・バイザー・ゲート・火花だけが光り、ラベルは光らない程度 */
const BLOOM = { strength: 0.48, radius: 0.35, threshold: 0.72 } as const;

type AthleteView = {
  root: THREE.Group;
  /** クリック選択の対象 */
  pickables: THREE.Mesh[];
  marker: THREE.Mesh;
  label: THREE.Sprite;
  velocity: THREE.ArrowHelper;
  ring: THREE.Mesh;
  teamMat: THREE.MeshStandardMaterial;
  limbMats: Record<LimbName, THREE.MeshStandardMaterial>;
  armorMat: THREE.MeshStandardMaterial;
  visorMat: THREE.MeshBasicMaterial;
  accentMat: THREE.MeshBasicMaterial;
  thrustMat: THREE.MeshBasicMaterial;
  flames: THREE.Mesh[];
  /** 部位ロックのリング（回転用の子グループ） */
  lockSpinners: Record<LimbName, THREE.Group>;
  torsoLock: THREE.Group;
  lockMat: THREE.MeshBasicMaterial;
};

type GateView = {
  membrane: THREE.Mesh;
  frame: THREE.LineSegments;
  glowMat: THREE.MeshBasicMaterial;
  panels: THREE.Mesh[];
  progress: THREE.Mesh;
  progressMat: THREE.ShaderMaterial;
};

/** WebGL が使えるか。 */
export function isWebGLAvailable(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return !!(canvas.getContext("webgl2") ?? canvas.getContext("webgl"));
  } catch {
    return false;
  }
}

/** ソフトウェアラスタライザ（SwiftShader 等）か。重い後処理を避ける判断に使う。 */
function isSoftwareRenderer(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    let name = String(gl.getParameter(gl.RENDERER) ?? "");
    if (!name || /webkit webgl/i.test(name)) {
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      if (ext) name = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) ?? "");
    }
    return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
  } catch {
    return false;
  }
}

function makeLabelTexture(text: string, color: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  ctx.font = "bold 30px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 6;
  ctx.strokeStyle = "rgba(2,6,23,0.9)";
  ctx.strokeText(text, 128, 32);
  ctx.fillStyle = color;
  ctx.fillText(text, 128, 32);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const _f = new THREE.Vector3();
const _u = new THREE.Vector3();
const _r = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _white = new THREE.Color(1, 1, 1);

function lookFrame(obj: THREE.Object3D, facing: readonly number[], up: readonly number[]) {
  // ローカル: +X=前方, +Z=上方
  _f.set(facing[0]!, facing[1]!, facing[2]!).normalize();
  _u.set(up[0]!, up[1]!, up[2]!);
  _u.addScaledVector(_f, -_u.dot(_f)).normalize();
  if (_u.lengthSq() < 1e-6) _u.set(0, 0, 1);
  _r.crossVectors(_u, _f).normalize();
  _m.makeBasis(_f, _r, _u);
  obj.quaternion.setFromRotationMatrix(_m);
}

/** 線形空間で 1 を超える発光色（ブルーム用）。 */
function hdr(hex: number, scale: number): THREE.Color {
  return new THREE.Color(hex).multiplyScalar(scale);
}

/* ---------------- アリーナ用シェーダー ---------------- */

const PLANE_VERT = /* glsl */ `
varying vec2 vP;
void main() {
  vP = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

/** 磨かれた半透明のエンドウォール（ゲート開口は抜く） */
const END_WALL_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform vec3 uGlow;
uniform vec2 uHalf;
uniform float uGate;
uniform float uTime;
varying vec2 vP;
void main() {
  vec2 p = vP;
  float dGate = max(abs(p.x), abs(p.y)) - uGate;
  if (dGate < 0.0) discard;
  vec2 g = abs(fract(p / 2.5 + 0.5) - 0.5) * 2.5;
  float line = 1.0 - smoothstep(0.0, 0.05, min(g.x, g.y));
  float frame = exp(-dGate * 0.9);
  float edge = max(min(uHalf.x - abs(p.x), uHalf.y - abs(p.y)), 0.0);
  float border = exp(-edge * 0.7);
  float sweep = 0.5 + 0.5 * sin((p.x + p.y) * 0.12 - uTime * 0.6);
  float alpha = 0.05 + line * 0.09 + frame * 0.3 + border * 0.14 + sweep * 0.04;
  vec3 col = uColor * (0.8 + sweep * 0.3) + uGlow * (frame * 0.9 + line * 0.25);
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.85));
  #include <colorspace_fragment>
}
`;

const HOLO_RING_VERT = /* glsl */ `
varying vec2 vP;
varying float vDepth;
void main() {
  vP = position.xy;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  vDepth = -mvPosition.z;
  gl_Position = projectionMatrix * mvPosition;
}
`;

/** 中央面のホロリング（回転する破線＋走査光）。カメラに近い部分は薄くして視界を遮らない。 */
const HOLO_RING_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uInner;
uniform float uOuter;
uniform float uTime;
varying vec2 vP;
varying float vDepth;
void main() {
  float r = length(vP);
  float t = clamp((r - uInner) / (uOuter - uInner), 0.0, 1.0);
  float band = smoothstep(0.0, 0.35, t) * (1.0 - smoothstep(0.65, 1.0, t));
  float ang = atan(vP.y, vP.x + 1e-5);
  float dash = step(0.35, fract(ang * 7.6394373 + uTime * 0.05));
  float sweep = pow(clamp(0.5 + 0.5 * cos(ang - uTime * 0.5), 0.0, 1.0), 6.0);
  float near = isOrthographic ? 1.0 : smoothstep(3.0, 16.0, vDepth);
  float k = band * (0.07 + 0.15 * dash + 0.45 * sweep) * near;
  gl_FragColor = vec4(uColor * k, 1.0);
  #include <colorspace_fragment>
}
`;

/** ゲート起動・開門の進捗リング（ジオメトリを作り直さず角度で切る） */
const PROGRESS_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uProgress;
varying vec2 vP;
void main() {
  float ang = atan(vP.y, vP.x + 1e-5);
  if (ang < 0.0) ang += 6.2831853;
  if (ang > uProgress * 6.2831853) discard;
  gl_FragColor = vec4(uColor, 1.0);
  #include <colorspace_fragment>
}
`;

/**
 * Three.js による観戦描画。物理・勝敗の権威は持たず、スナップショットを補間して表示する。
 * 座標系はシミュレーションと同じ Z-up。
 */
export class MatchRenderer {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly perspective: THREE.PerspectiveCamera;
  private readonly ortho: THREE.OrthographicCamera;
  private readonly controls: OrbitControls;
  private readonly container: HTMLElement;
  private readonly meta: readonly RenderAthleteMeta[];
  private readonly views: AthleteView[] = [];
  private readonly interp: InterpFrame;
  private readonly gateGroups: Record<TeamId, GateView>;
  private readonly gridGroup = new THREE.Group();
  private readonly trail: THREE.Line;
  private readonly aimLine: THREE.Line;
  private readonly targetMarker: THREE.Mesh;
  private readonly raycaster = new THREE.Raycaster();
  private readonly resizeObserver: ResizeObserver;
  private readonly backdrop: SpaceBackdrop;
  private readonly vfx: MatchVfx;
  private readonly director: AutoDirector;
  /** 時間で動くアリーナのシェーダー（uTime を持つ） */
  private readonly animated: THREE.ShaderMaterial[] = [];
  /** 共有ジオメトリ（明示的に破棄する） */
  private readonly kit = new Set<THREE.BufferGeometry>();
  private readonly softwareGl: boolean;
  private composer: EffectComposer | null = null;
  private renderPass: RenderPass | null = null;
  private bloomBlocked = false;
  private options: RenderOptions;
  private mode: CameraMode = "orbit";
  private selected = -1;
  private pickHandler: ((idx: number | null) => void) | null = null;
  private disposed = false;
  private lastFrameMs = 0;
  private readonly arena: Arena;
  private readonly tmpDir = new THREE.Vector3();

  constructor(container: HTMLElement, arena: Arena, meta: readonly RenderAthleteMeta[], options: RenderOptions) {
    this.container = container;
    this.arena = arena;
    this.meta = meta;
    this.options = options;
    this.interp = createInterpFrame(meta.length);

    this.renderer = new THREE.WebGLRenderer({
      antialias: options.quality === "high",
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(pixelRatioFor(options));
    this.renderer.setClearColor(SPACE_COLOR, 1);
    this.renderer.domElement.style.display = "block";
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    this.renderer.domElement.setAttribute("aria-label", "試合の3D表示");
    container.appendChild(this.renderer.domElement);
    this.softwareGl = isSoftwareRenderer(this.renderer.getContext());
    // 背景色は scene.background で指定する（後処理のレンダーターゲットでも色空間が正しく変換される）
    this.scene.background = new THREE.Color(SPACE_COLOR);

    this.perspective = new THREE.PerspectiveCamera(DEFAULT_FOV, 1, 0.1, 400);
    this.perspective.up.set(0, 0, 1);
    this.perspective.position.set(-58, -46, 30);
    this.ortho = new THREE.OrthographicCamera(-40, 40, 30, -30, 0.1, 400);
    this.ortho.up.set(0, 1, 0);
    this.ortho.position.set(0, 0, 120);
    this.ortho.lookAt(0, 0, 0);

    this.controls = new OrbitControls(this.perspective, this.renderer.domElement);
    this.controls.target.set(0, 0, 0);
    this.controls.enableDamping = !options.reduceMotion;
    this.controls.dampingFactor = 0.08;
    this.controls.rotateSpeed = 0.6 * options.cameraSensitivity;
    this.controls.zoomSpeed = 0.8 * options.cameraSensitivity;
    this.controls.minDistance = 4;
    this.controls.maxDistance = 160;
    this.controls.update();

    this.scene.add(new THREE.AmbientLight(0x94a3b8, 0.75));
    // 下方（地球側）からの照り返し
    const earthShine = new THREE.HemisphereLight(0x1e293b, 0x0e7490, 0.55);
    earthShine.position.set(0, 0, 1);
    this.scene.add(earthShine);
    const key = new THREE.DirectionalLight(0xffffff, 1.6);
    key.position.set(-30, -40, 60);
    this.scene.add(key);
    const fill = new THREE.DirectionalLight(0x93c5fd, 0.5);
    fill.position.set(40, 30, -20);
    this.scene.add(fill);

    this.backdrop = new SpaceBackdrop(this.renderer.getPixelRatio());
    this.scene.add(this.backdrop.group);

    this.buildArena();
    this.gateGroups = {
      blue: this.buildGate("blue"),
      red: this.buildGate("red"),
    };
    const kit = this.buildAthleteKit();
    for (const m of meta) this.views.push(this.buildAthlete(m, kit));

    const teams = meta.map((m) => m.team);
    this.vfx = new MatchVfx(arena, teams);
    this.scene.add(this.vfx.group);
    this.director = new AutoDirector(arena, teams);

    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(3 * 200), 3));
    this.trail = new THREE.Line(
      trailGeo,
      new THREE.LineBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.85 }),
    );
    this.trail.frustumCulled = false;
    this.trail.visible = false;
    this.scene.add(this.trail);

    const aimGeo = new THREE.BufferGeometry();
    aimGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(6), 3));
    this.aimLine = new THREE.Line(
      aimGeo,
      new THREE.LineDashedMaterial({ color: 0xfacc15, dashSize: 0.6, gapSize: 0.4, transparent: true, opacity: 0.8 }),
    );
    this.aimLine.frustumCulled = false;
    this.aimLine.visible = false;
    this.scene.add(this.aimLine);

    this.targetMarker = new THREE.Mesh(
      new THREE.TorusGeometry(0.9, 0.06, 8, 32),
      new THREE.MeshBasicMaterial({ color: 0xfacc15 }),
    );
    this.targetMarker.visible = false;
    this.scene.add(this.targetMarker);

    this.applyGridVisibility();
    this.renderer.domElement.addEventListener("pointerdown", this.onPointerDown);
    this.renderer.domElement.addEventListener("pointerup", this.onPointerUp);
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();
    this.syncComposer();
  }

  /* ------------------------------------------------------------------ */
  /* アリーナ                                                             */
  /* ------------------------------------------------------------------ */

  private buildArena(): void {
    const hx = RULES.court.x / 2;
    const hy = RULES.court.y / 2;
    const hz = RULES.court.z / 2;
    // コート境界
    const bounds = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(hx * 2, hy * 2, hz * 2)),
      new THREE.LineBasicMaterial({ color: ARENA_LINE_COLOR }),
    );
    this.scene.add(bounds);

    // コート四隅の発光ブラケット
    const bracket: number[] = [];
    const L = 2.5;
    for (const sx of [-1, 1])
      for (const sy of [-1, 1])
        for (const sz of [-1, 1]) {
          const x = sx * hx;
          const y = sy * hy;
          const z = sz * hz;
          bracket.push(x, y, z, x - sx * L, y, z, x, y, z, x, y - sy * L, z, x, y, z, x, y, z - sz * L);
        }
    const bracketGeo = new THREE.BufferGeometry();
    bracketGeo.setAttribute("position", new THREE.Float32BufferAttribute(bracket, 3));
    this.scene.add(
      new THREE.LineSegments(
        bracketGeo,
        new THREE.LineBasicMaterial({
          color: hdr(HOLO_CYAN_COLOR, 1.25),
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      ),
    );

    // 奥行き理解のための壁面グリッド（5m間隔）
    const gridMat = new THREE.LineBasicMaterial({ color: 0x1e3a5f, transparent: true, opacity: 0.55 });
    const pts: number[] = [];
    const step = 5;
    // 床（z=-hz）と天井
    for (const z of [-hz, hz]) {
      for (let x = -hx; x <= hx + 1e-6; x += step) pts.push(x, -hy, z, x, hy, z);
      for (let y = -hy; y <= hy + 1e-6; y += step) pts.push(-hx, y, z, hx, y, z);
    }
    // 側壁（y=±hy）
    for (const y of [-hy, hy]) {
      for (let x = -hx; x <= hx + 1e-6; x += step) pts.push(x, y, -hz, x, y, hz);
      for (let z = -hz; z <= hz + 1e-6; z += step) pts.push(-hx, y, z, hx, y, z);
    }
    const gridGeo = new THREE.BufferGeometry();
    gridGeo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    this.gridGroup.add(new THREE.LineSegments(gridGeo, gridMat));
    // 中央面
    const midGeo = new THREE.BufferGeometry();
    midGeo.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(
        [0, -hy, -hz, 0, hy, -hz, 0, hy, -hz, 0, hy, hz, 0, hy, hz, 0, -hy, hz, 0, -hy, hz, 0, -hy, -hz],
        3,
      ),
    );
    this.gridGroup.add(new THREE.LineSegments(midGeo, new THREE.LineBasicMaterial({ color: 0x334155 })));
    this.scene.add(this.gridGroup);

    // 中央面のホロリング
    const inner = Math.min(hy, hz) * 0.62;
    const outer = inner + 0.3;
    const holoMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: hdr(HOLO_CYAN_COLOR, 1.0) },
        uInner: { value: inner },
        uOuter: { value: outer },
        uTime: { value: 0 },
      },
      vertexShader: HOLO_RING_VERT,
      fragmentShader: HOLO_RING_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.animated.push(holoMat);
    const holo = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 128, 1), holoMat);
    holo.rotation.y = Math.PI / 2;
    holo.renderOrder = 1;
    this.scene.add(holo);

    // エンドウォール（陣営色の磨かれた半透明面。ゲート開口は抜く）
    for (const team of TEAM_IDS) {
      const gate = this.arena.gates[team];
      const wallMat = new THREE.ShaderMaterial({
        uniforms: {
          uColor: { value: new THREE.Color(TEAM_COLORS[team].dim) },
          uGlow: { value: hdr(TEAM_COLORS[team].main, 0.8) },
          uHalf: { value: new THREE.Vector2(hz, hy) },
          uGate: { value: gate.halfSize },
          uTime: { value: 0 },
        },
        vertexShader: PLANE_VERT,
        fragmentShader: END_WALL_FRAG,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      this.animated.push(wallMat);
      const wall = new THREE.Mesh(new THREE.PlaneGeometry(hz * 2, hy * 2), wallMat);
      wall.position.set(gate.planeX, 0, 0);
      wall.rotation.y = Math.PI / 2;
      this.scene.add(wall);
    }

    // 障害物：面取りした本体＋くっきりした稜線＋発光トリム
    const obsMat = new THREE.MeshStandardMaterial({
      color: OBSTACLE_COLOR,
      roughness: 0.45,
      metalness: 0.55,
      emissive: 0x0b1324,
      transparent: true,
      opacity: 0.9,
    });
    const edgeMat = new THREE.LineBasicMaterial({ color: OBSTACLE_EDGE_COLOR, transparent: true, opacity: 0.7 });
    const trim: number[] = [];
    for (const b of this.arena.boxes) {
      if (b.kind !== "obstacle") continue;
      const [w, h, d] = [b.half[0] * 2, b.half[1] * 2, b.half[2] * 2];
      const bevel = Math.min(0.18, Math.min(w, h, d) * 0.2);
      const mesh = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, bevel), obsMat);
      mesh.position.set(b.center[0], b.center[1], b.center[2]);
      this.scene.add(mesh);
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w, h, d)), edgeMat);
      edges.position.copy(mesh.position);
      this.scene.add(edges);
      this.pushObstacleTrim(trim, b.center, b.half);
    }
    if (trim.length > 0) {
      const trimGeo = new THREE.BufferGeometry();
      trimGeo.setAttribute("position", new THREE.Float32BufferAttribute(trim, 3));
      this.scene.add(
        new THREE.LineSegments(
          trimGeo,
          new THREE.LineBasicMaterial({
            color: hdr(HOLO_CYAN_COLOR, 1.15),
            transparent: true,
            opacity: 0.9,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          }),
        ),
      );
    }
  }

  /** 障害物の角の発光ブラケットと、長軸中央を一周するテックライン。 */
  private pushObstacleTrim(out: number[], c: readonly number[], half: readonly number[]): void {
    const e = 1.01;
    const hx = half[0]! * e;
    const hy = half[1]! * e;
    const hz = half[2]! * e;
    const len = Math.min(hx, hy, hz) * 0.45;
    for (const sx of [-1, 1])
      for (const sy of [-1, 1])
        for (const sz of [-1, 1]) {
          const x = c[0]! + sx * hx;
          const y = c[1]! + sy * hy;
          const z = c[2]! + sz * hz;
          out.push(x, y, z, x - sx * len, y, z, x, y, z, x, y - sy * len, z, x, y, z, x, y, z - sz * len);
        }
    // 長軸に垂直な中央断面の外周
    const axis = hx >= hy && hx >= hz ? 0 : hy >= hz ? 1 : 2;
    const ext = [hx, hy, hz];
    const u = (axis + 1) % 3;
    const v = (axis + 2) % 3;
    const corners: [number, number][] = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];
    for (let k = 0; k < 4; k++) {
      const a = corners[k]!;
      const bb = corners[(k + 1) % 4]!;
      const p = [c[0]!, c[1]!, c[2]!];
      const q = [c[0]!, c[1]!, c[2]!];
      p[u] = c[u]! + a[0] * ext[u]!;
      p[v] = c[v]! + a[1] * ext[v]!;
      q[u] = c[u]! + bb[0] * ext[u]!;
      q[v] = c[v]! + bb[1] * ext[v]!;
      out.push(p[0]!, p[1]!, p[2]!, q[0]!, q[1]!, q[2]!);
    }
  }

  private buildGate(team: TeamId): GateView {
    const gate = this.arena.gates[team];
    const color = TEAM_COLORS[team].main;
    const s = gate.halfSize;
    const frameGeo = new THREE.EdgesGeometry(new THREE.PlaneGeometry(s * 2, s * 2));
    const frame = new THREE.LineSegments(frameGeo, new THREE.LineBasicMaterial({ color }));
    frame.position.set(gate.planeX, 0, 0);
    frame.rotation.y = Math.PI / 2;
    this.scene.add(frame);

    // 発光する枠（ブルームで光る）
    const glowMat = new THREE.MeshBasicMaterial({ color: hdr(color, 1.4) });
    const bar = 0.11;
    const xIn = gate.planeX - gate.inward * 0.05;
    const barY = new THREE.BoxGeometry(0.06, s * 2 + bar * 2, bar);
    const barZ = new THREE.BoxGeometry(0.06, bar, s * 2);
    for (const sz of [-1, 1]) {
      const m = new THREE.Mesh(barY, glowMat);
      m.position.set(xIn, 0, sz * (s + bar / 2));
      this.scene.add(m);
    }
    for (const sy of [-1, 1]) {
      const m = new THREE.Mesh(barZ, glowMat);
      m.position.set(xIn, sy * (s + bar / 2), 0);
      this.scene.add(m);
    }

    const membrane = new THREE.Mesh(
      new THREE.PlaneGeometry(s * 2, s * 2),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.25,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    membrane.position.copy(frame.position);
    membrane.rotation.y = Math.PI / 2;
    this.scene.add(membrane);

    // ポケット（奥行き）
    const pocket = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(RULES.gatePocketDepth, s * 2, s * 2)),
      new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.5 }),
    );
    pocket.position.set(gate.planeX + gate.inward * (RULES.gatePocketDepth / 2), 0, 0);
    this.scene.add(pocket);

    const panels: THREE.Mesh[] = [];
    const panelGeo = new RoundedBoxGeometry(0.2, 1.6, 1.6, 2, 0.06);
    for (const pid of ["A", "B"] as const) {
      const p = gate.panels[pid];
      const mesh = new THREE.Mesh(
        panelGeo,
        new THREE.MeshStandardMaterial({
          color,
          emissive: color,
          emissiveIntensity: 0.25,
          roughness: 0.35,
          metalness: 0.4,
        }),
      );
      mesh.position.set(p.point[0] + p.normal[0] * 0.1, p.point[1], p.point[2]);
      this.scene.add(mesh);
      const label = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: makeLabelTexture(`PANEL ${pid}`, TEAM_COLORS[team].css), depthTest: false }),
      );
      label.scale.set(4, 1, 1);
      label.position.set(p.point[0] + p.normal[0] * 0.5, p.point[1], p.point[2] + 1.6);
      this.scene.add(label);
      panels.push(mesh);
    }

    // 起動進捗リング
    const progressMat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(GATE_GOLD_COLOR) }, uProgress: { value: 0 } },
      vertexShader: PLANE_VERT,
      fragmentShader: PROGRESS_FRAG,
      side: THREE.DoubleSide,
    });
    const progress = new THREE.Mesh(new THREE.RingGeometry(s + 0.3, s + 0.8, 64, 1), progressMat);
    progress.position.set(gate.planeX - gate.inward * 0.05, 0, 0);
    progress.rotation.y = Math.PI / 2;
    progress.visible = false;
    this.scene.add(progress);
    return { membrane, frame, glowMat, panels, progress, progressMat };
  }

  /* ------------------------------------------------------------------ */
  /* 選手モデル                                                           */
  /* ------------------------------------------------------------------ */

  private buildAthleteKit() {
    const k = <T extends THREE.BufferGeometry>(g: T): T => {
      this.kit.add(g);
      return g;
    };
    const capsules = new Map<string, THREE.CapsuleGeometry>();
    const capsule = (r: number, len: number) => {
      const key = `${r}:${len.toFixed(3)}`;
      let g = capsules.get(key);
      if (!g) {
        g = k(new THREE.CapsuleGeometry(r, len, 3, 10));
        capsules.set(key, g);
      }
      return g;
    };
    // バイザー：頭部球の前面（+X）を覆う部分球。Y-up で作り X 軸回りに起こす。
    const visorW = (Math.PI * 2) / 3;
    const visorH = Math.PI / 3.2;
    return {
      capsule,
      torso: k(new THREE.CapsuleGeometry(0.19, 0.4, 4, 14)),
      chest: k(new RoundedBoxGeometry(0.1, 0.32, 0.27, 2, 0.035)),
      stripe: k(new THREE.BoxGeometry(0.014, 0.045, 0.25)),
      belt: k(new THREE.TorusGeometry(0.2, 0.022, 6, 28)),
      helmet: k(new THREE.SphereGeometry(0.155, 18, 12)),
      visor: k(new THREE.SphereGeometry(0.162, 18, 8, Math.PI - visorW / 2, visorW, Math.PI / 2 - visorH / 2, visorH)),
      crest: k(new THREE.TorusGeometry(0.158, 0.014, 4, 20, Math.PI)),
      shoulder: k(new THREE.SphereGeometry(0.085, 12, 8)),
      joint: k(new THREE.SphereGeometry(1, 10, 6)),
      glove: k(new THREE.SphereGeometry(0.062, 10, 6)),
      boot: k(new RoundedBoxGeometry(0.22, 0.1, 0.09, 1, 0.03)),
      pack: k(new RoundedBoxGeometry(0.14, 0.3, 0.36, 2, 0.045)),
      nozzle: k(new THREE.CylinderGeometry(0.045, 0.062, 0.1, 10)),
      flame: k(new THREE.ConeGeometry(0.058, 0.4, 10, 1, true)),
      lockRing: k(new THREE.TorusGeometry(0.15, 0.016, 6, 28)),
      torsoLock: k(new THREE.TorusGeometry(0.33, 0.02, 6, 40)),
      markerBlue: k(new THREE.ConeGeometry(0.22, 0.34, 3)),
      markerRed: k(new THREE.BoxGeometry(0.3, 0.3, 0.3)),
      select: k(new THREE.TorusGeometry(0.75, 0.05, 6, 24)),
      packMat: new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.35, metalness: 0.75 }),
    };
  }

  private buildAthlete(m: RenderAthleteMeta, kit: ReturnType<MatchRenderer["buildAthleteKit"]>): AthleteView {
    const color = TEAM_COLORS[m.team].main;
    const root = new THREE.Group();
    const pickables: THREE.Mesh[] = [];
    const add = (mesh: THREE.Mesh, pick = false): THREE.Mesh => {
      if (pick) {
        mesh.userData.idx = m.idx;
        pickables.push(mesh);
      }
      root.add(mesh);
      return mesh;
    };
    const teamMat = new THREE.MeshStandardMaterial({ color, roughness: 0.42, metalness: 0.18 });
    const armorMat = new THREE.MeshStandardMaterial({ color: ARMOR_COLOR, roughness: 0.28, metalness: 0.45 });
    const visorMat = new THREE.MeshBasicMaterial({ color: hdr(HOLO_CYAN_COLOR, 1.5) });
    const accentMat = new THREE.MeshBasicMaterial({ color: hdr(color, 1.5) });
    const thrustMat = new THREE.MeshBasicMaterial({
      color: hdr(color, 1),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const lockMat = new THREE.MeshBasicMaterial({
      color: hdr(LOCK_RING_COLOR, 1.6),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    // 胴体：流線形のスーツ＋胸部装甲＋陣営ストライプ
    const torso = add(new THREE.Mesh(kit.torso, teamMat), true);
    torso.rotation.x = Math.PI / 2; // カプセル軸をローカルZへ
    add(new THREE.Mesh(kit.chest, armorMat), true).position.set(0.14, 0, 0.13);
    add(new THREE.Mesh(kit.stripe, accentMat)).position.set(0.193, 0, 0.13);
    add(new THREE.Mesh(kit.belt, accentMat)).position.set(0, 0, -0.14);
    for (const sy of [-1, 1]) add(new THREE.Mesh(kit.shoulder, armorMat)).position.set(0, sy * 0.27, 0.3);

    // ヘルメット：発光バイザーと陣営色のクレスト
    const helmet = add(new THREE.Mesh(kit.helmet, armorMat), true);
    helmet.position.set(0.02, 0, 0.53);
    const visor = add(new THREE.Mesh(kit.visor, visorMat));
    visor.position.copy(helmet.position);
    visor.rotation.x = Math.PI / 2;
    const crest = add(new THREE.Mesh(kit.crest, accentMat));
    crest.position.copy(helmet.position);
    crest.rotation.x = Math.PI / 2;

    // 背面のマイクロスラスター
    add(new THREE.Mesh(kit.pack, kit.packMat), true).position.set(-0.25, 0, 0.12);
    const flames: THREE.Mesh[] = [];
    for (const sy of [-1, 1]) {
      const nozzle = add(new THREE.Mesh(kit.nozzle, kit.packMat));
      nozzle.position.set(-0.35, sy * 0.08, -0.02);
      nozzle.rotation.z = Math.PI / 2;
      const flame = add(new THREE.Mesh(kit.flame, thrustMat));
      flame.position.set(-0.4, sy * 0.08, -0.02);
      flame.rotation.z = Math.PI / 2; // 先端を後方（-X）へ
      flames.push(flame);
    }

    // 関節付きの四肢（上腕/前腕・大腿/下腿）
    const limbMats = {} as AthleteView["limbMats"];
    const lockSpinners = {} as AthleteView["lockSpinners"];
    type Pt = [number, number, number];
    const limbDefs: Record<LimbName, { a: Pt; j: Pt; b: Pt; r1: number; r2: number; end: "glove" | "boot" }> = {
      rightArm: {
        a: [0, -0.3, 0.3],
        j: [0.06, -0.38, 0.04],
        b: [0.18, -0.38, -0.16],
        r1: 0.066,
        r2: 0.058,
        end: "glove",
      },
      leftArm: { a: [0, 0.3, 0.3], j: [0.06, 0.38, 0.04], b: [0.18, 0.38, -0.16], r1: 0.066, r2: 0.058, end: "glove" },
      rightLeg: {
        a: [0.04, -0.11, -0.32],
        j: [0.12, -0.15, -0.62],
        b: [0.06, -0.17, -0.9],
        r1: 0.088,
        r2: 0.072,
        end: "boot",
      },
      leftLeg: {
        a: [0.04, 0.11, -0.32],
        j: [0.12, 0.15, -0.62],
        b: [0.06, 0.17, -0.9],
        r1: 0.088,
        r2: 0.072,
        end: "boot",
      },
    };
    const yAxis = new THREE.Vector3(0, 1, 0);
    const segment = (from: Pt, to: Pt, r: number, mat: THREE.Material) => {
      const a = new THREE.Vector3(...from);
      const b = new THREE.Vector3(...to);
      const mesh = add(new THREE.Mesh(kit.capsule(r, a.distanceTo(b)), mat), true);
      mesh.position.copy(a).add(b).multiplyScalar(0.5);
      mesh.quaternion.setFromUnitVectors(yAxis, b.clone().sub(a).normalize());
    };
    for (const name of LIMB_NAMES) {
      const d = limbDefs[name];
      const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.15 });
      limbMats[name] = mat;
      segment(d.a, d.j, d.r1, mat);
      segment(d.j, d.b, d.r2, mat);
      const joint = add(new THREE.Mesh(kit.joint, armorMat));
      joint.position.set(...d.j);
      joint.scale.setScalar(d.r1 * 0.95);
      if (d.end === "glove") add(new THREE.Mesh(kit.glove, armorMat)).position.set(...d.b);
      else add(new THREE.Mesh(kit.boot, armorMat)).position.set(d.b[0] + 0.05, d.b[1], d.b[2] - 0.05);

      // 部位ロックのエネルギーリング：四肢の軸回りを歳差運動する
      const holder = new THREE.Group();
      const a = new THREE.Vector3(...d.a);
      const b = new THREE.Vector3(...d.b);
      holder.position.copy(a).lerp(b, 0.55);
      holder.quaternion.setFromUnitVectors(yAxis, b.clone().sub(a).normalize());
      const spinner = new THREE.Group();
      const ring = new THREE.Mesh(kit.lockRing, lockMat);
      ring.rotation.x = Math.PI / 2 + 0.42;
      spinner.add(ring);
      holder.add(spinner);
      spinner.visible = false;
      root.add(holder);
      lockSpinners[name] = spinner;
    }
    const torsoLock = new THREE.Group();
    const tRing = new THREE.Mesh(kit.torsoLock, lockMat);
    tRing.rotation.x = 0.35;
    torsoLock.add(tRing);
    torsoLock.position.set(0, 0, 0.05);
    torsoLock.visible = false;
    root.add(torsoLock);

    // 陣営マーカー：blue ▲（三角錐）、red ■（立方体）
    const marker = new THREE.Mesh(
      m.team === "blue" ? kit.markerBlue : kit.markerRed,
      new THREE.MeshBasicMaterial({ color }),
    );
    if (m.team === "blue") marker.rotation.x = Math.PI / 2;
    marker.position.set(0, 0, 0.98);
    root.add(marker);

    const label = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: makeLabelTexture(
          `${TEAM_COLORS[m.team].shape}${m.number}${m.isCaptain ? "©" : ""} ${m.name}`,
          TEAM_COLORS[m.team].css,
        ),
        depthTest: false,
        transparent: true,
      }),
    );
    label.scale.set(3.6, 0.9, 1);
    label.renderOrder = 10;
    this.scene.add(label);

    const velocity = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(), 1, color, 0.3, 0.18);
    velocity.visible = false;
    this.scene.add(velocity);

    const ring = new THREE.Mesh(kit.select, new THREE.MeshBasicMaterial({ color: 0xfacc15 }));
    ring.visible = false;
    root.add(ring);

    this.scene.add(root);
    return {
      root,
      pickables,
      marker,
      label,
      velocity,
      ring,
      teamMat,
      limbMats,
      armorMat,
      visorMat,
      accentMat,
      thrustMat,
      flames,
      lockSpinners,
      torsoLock,
      lockMat,
    };
  }

  /* ------------------------------------------------------------------ */
  /* 公開 API                                                             */
  /* ------------------------------------------------------------------ */

  setOptions(options: RenderOptions): void {
    const prev = this.options;
    this.options = options;
    this.applyGridVisibility();
    this.controls.enableDamping = !options.reduceMotion;
    this.controls.rotateSpeed = 0.6 * options.cameraSensitivity;
    this.controls.zoomSpeed = 0.8 * options.cameraSensitivity;
    if (prev.resolutionScale !== options.resolutionScale || prev.quality !== options.quality) {
      this.renderer.setPixelRatio(pixelRatioFor(options));
      this.resize();
    }
    if (prev.quality !== options.quality && this.composer) {
      // MSAA のサンプル数が品質に依存するため作り直す
      this.destroyComposer();
    }
    this.syncComposer();
  }

  private applyGridVisibility(): void {
    this.gridGroup.visible = this.options.showGrid;
  }

  setCameraMode(mode: CameraMode): void {
    const prev = this.mode;
    this.mode = mode;
    this.perspective.up.set(0, 0, 1);
    this.controls.enabled = mode === "orbit";
    if (mode !== "director" && this.perspective.fov !== DEFAULT_FOV) {
      this.perspective.fov = DEFAULT_FOV;
      this.perspective.updateProjectionMatrix();
    }
    if (mode === "gateBlue" || mode === "gateRed") {
      const team: TeamId = mode === "gateBlue" ? "blue" : "red";
      const gate = this.arena.gates[team];
      this.perspective.position.set(gate.planeX + gate.inward * 2.5, 0, 2);
      this.perspective.lookAt(-gate.planeX, 0, 0);
    }
    if (mode === "director" && prev !== "director") {
      this.director.reset();
    }
    if (mode === "orbit") {
      // 自動中継からの切替では、その注視点を中心に自由視点を続ける
      if (prev === "director") this.controls.target.copy(this.director.target);
      this.controls.update();
    }
  }

  get cameraMode(): CameraMode {
    return this.mode;
  }

  select(idx: number | null): void {
    this.selected = idx ?? -1;
  }

  onPick(handler: ((idx: number | null) => void) | null): void {
    this.pickHandler = handler;
  }

  /**
   * 決定的瞬間（ゲート通過・試合終了）の前後だけ 0.28、それ以外は 1 を返す。
   * 観戦側はこの倍率を再生速度に掛けてスローモーション演出にできる（動きを減らす設定では常に 1）。
   */
  getRecommendedTimeScale(events: readonly MatchEvent[], displayTick: number): number {
    return recommendedTimeScale(events, displayTick, this.options.reduceMotion);
  }

  /** 自動中継で今どこを映しているか（HUD 用）。自動中継以外では null。 */
  getDirectorTargetLabel(): string | null {
    return this.mode === "director" ? this.director.label : null;
  }

  private pointerStart: { x: number; y: number } | null = null;

  private onPointerDown = (e: PointerEvent) => {
    this.pointerStart = { x: e.clientX, y: e.clientY };
  };

  private onPointerUp = (e: PointerEvent) => {
    const start = this.pointerStart;
    this.pointerStart = null;
    if (!start || Math.hypot(e.clientX - start.x, e.clientY - start.y) > 5) return; // ドラッグは無視
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.activeCamera());
    const targets: THREE.Object3D[] = [];
    for (const v of this.views) targets.push(...v.pickables);
    const hit = this.raycaster.intersectObjects(targets, false)[0];
    const idx = hit ? (hit.object.userData.idx as number) : null;
    this.pickHandler?.(idx);
  };

  private activeCamera(): THREE.Camera {
    return this.mode === "tactical" ? this.ortho : this.perspective;
  }

  resize(): void {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(w, h, false);
    this.perspective.aspect = w / h;
    this.perspective.updateProjectionMatrix();
    const viewH = 50;
    const viewW = Math.max(70, viewH * (w / h));
    const vh = viewW / (w / h);
    this.ortho.left = -viewW / 2;
    this.ortho.right = viewW / 2;
    this.ortho.top = vh / 2;
    this.ortho.bottom = -vh / 2;
    this.ortho.updateProjectionMatrix();
    const pr = this.renderer.getPixelRatio();
    this.vfx.setViewport(h * pr);
    if (this.composer) {
      this.composer.setPixelRatio(pr);
      this.composer.setSize(w, h);
    }
  }

  /** シーク時にディレクターのショット保持と補間を即時リセットする。 */
  notifySeek(): void {
    this.director.reset();
  }

  /** 表示ティック（小数）で描画する。 */
  render(
    source: FrameSource,
    displayTick: number,
    events: readonly MatchEvent[],
    keyToIdx: ReadonlyMap<string, number>,
  ): void {
    if (this.disposed) return;
    const now = typeof performance === "undefined" ? Date.now() : performance.now();
    const dtSec = this.lastFrameMs > 0 ? Math.min(0.1, Math.max(0, (now - this.lastFrameMs) / 1000)) : 0;
    this.lastFrameMs = now;
    const tick = Number.isFinite(displayTick) ? Math.max(0, displayTick) : 0;
    const timeSec = tick / RULES.tickRate;

    const frames = source.frames();
    const count = source.frameCount();
    const has = sampleFrames(frames, count, this.meta.length, tick, this.interp);
    if (has) {
      this.updateAthletes(timeSec);
      this.updateGates(timeSec);
      this.updateSelection(frames, count, tick);
    }
    const animT = this.options.reduceMotion ? timeSec * 0.3 : timeSec;
    for (const mat of this.animated) mat.uniforms.uTime!.value = animT;

    this.updateCamera(events, tick, keyToIdx, has, dtSec);
    const camera = this.activeCamera();
    this.backdrop.group.visible = this.mode !== "tactical";
    this.backdrop.update(this.perspective, timeSec, this.renderer.getPixelRatio());
    this.vfx.update({
      frames,
      frameCount: count,
      interp: this.interp,
      hasFrame: has,
      events,
      displayTick: tick,
      keyToIdx,
      showShots: this.options.showShots,
      reduceMotion: this.options.reduceMotion,
      camera,
    });
    this.draw(camera, dtSec);
  }

  private draw(camera: THREE.Camera, dtSec: number): void {
    if (this.composer && this.renderPass) {
      try {
        this.renderPass.camera = camera;
        this.composer.render(dtSec);
        return;
      } catch {
        // 後処理に失敗したらレンダーターゲット・ビューポート・クリア状態を復帰し、直接描画へ切り替える
        this.bloomBlocked = true;
        this.destroyComposer();
        const size = this.renderer.getSize(new THREE.Vector2());
        this.renderer.setRenderTarget(null);
        this.renderer.setScissorTest(false);
        this.renderer.setViewport(0, 0, Math.max(1, size.x), Math.max(1, size.y));
        this.renderer.autoClear = true;
      }
    }
    this.renderer.render(this.scene, camera);
  }

  /* ------------------------------------------------------------------ */
  /* ブルーム（後処理）                                                   */
  /* ------------------------------------------------------------------ */

  private wantsBloom(): boolean {
    const o = this.options;
    return !this.bloomBlocked && !this.softwareGl && o.quality === "high" && o.bloom !== false && !o.reduceMotion;
  }

  private syncComposer(): void {
    if (this.disposed) return;
    const want = this.wantsBloom();
    if (want && !this.composer) this.createComposer();
    else if (!want && this.composer) this.destroyComposer();
  }

  private createComposer(): void {
    const ext = this.renderer.extensions;
    // 半精度浮動小数のレンダーターゲットに描けない環境では使わない
    if (!ext.has("EXT_color_buffer_float") && !ext.has("EXT_color_buffer_half_float")) {
      this.bloomBlocked = true;
      return;
    }
    let composer: EffectComposer | null = null;
    try {
      const size = this.renderer.getSize(new THREE.Vector2());
      const w = Math.max(1, size.x);
      const h = Math.max(1, size.y);
      const pr = this.renderer.getPixelRatio();
      const samples = this.options.quality === "high" ? Math.min(4, this.renderer.capabilities.maxSamples || 0) : 0;
      const target = new THREE.WebGLRenderTarget(Math.round(w * pr), Math.round(h * pr), {
        type: THREE.HalfFloatType,
        samples,
      });
      composer = new EffectComposer(this.renderer, target);
      composer.setPixelRatio(pr);
      composer.setSize(w, h);
      const renderPass = new RenderPass(this.scene, this.activeCamera());
      composer.addPass(renderPass);
      composer.addPass(new UnrealBloomPass(new THREE.Vector2(w, h), BLOOM.strength, BLOOM.radius, BLOOM.threshold));
      composer.addPass(new OutputPass());
      this.composer = composer;
      this.renderPass = renderPass;
    } catch {
      this.bloomBlocked = true;
      if (composer) {
        this.composer = composer;
        this.destroyComposer();
      }
    }
  }

  private destroyComposer(): void {
    const composer = this.composer;
    this.composer = null;
    this.renderPass = null;
    if (!composer) return;
    for (const pass of composer.passes) {
      try {
        pass.dispose();
      } catch {
        // 破棄中の失敗は無視（コンテキスト喪失時など）
      }
    }
    composer.dispose();
  }

  /* ------------------------------------------------------------------ */
  /* フレーム更新                                                         */
  /* ------------------------------------------------------------------ */

  private updateAthletes(timeSec: number): void {
    const opt = this.options;
    const calm = opt.reduceMotion;
    const pulse = calm ? 0.6 : 0.5 + 0.5 * Math.sin(timeSec * 8);
    for (let i = 0; i < this.views.length; i++) {
      const v = this.views[i]!;
      const a = this.interp.athletes[i]!;
      v.root.position.set(a.pos[0], a.pos[1], a.pos[2]);
      lookFrame(v.root, a.facing, a.up);
      const disabled = (a.locks & LIMB_BIT.torso) !== 0;
      const teamColor = TEAM_COLORS[this.meta[i]!.team].main;
      v.teamMat.color.setHex(disabled ? DISABLED_COLOR : teamColor);
      v.teamMat.transparent = disabled;
      v.teamMat.opacity = disabled ? 0.55 : 1;
      v.armorMat.color.setHex(disabled ? DISABLED_COLOR : ARMOR_COLOR);
      if (disabled) {
        v.visorMat.color.setRGB(0.22, 0.03, 0.05);
        v.accentMat.color.setRGB(0.06, 0.08, 0.11);
      } else {
        v.visorMat.color.setHex(HOLO_CYAN_COLOR).multiplyScalar(1.5);
        v.accentMat.color.setHex(teamColor).multiplyScalar(1.5);
      }

      let lockedAny = false;
      for (let k = 0; k < LIMB_NAMES.length; k++) {
        const name = LIMB_NAMES[k]!;
        const locked = (a.locks & LIMB_BIT[name]) !== 0;
        v.limbMats[name].color.setHex(disabled ? DISABLED_COLOR : locked ? LOCKED_LIMB_COLOR : teamColor);
        v.limbMats[name].emissive.setHex(locked && !disabled ? 0x7f1d1d : 0x000000);
        const spinner = v.lockSpinners[name];
        const show = locked && !disabled;
        spinner.visible = show;
        if (show) {
          lockedAny = true;
          spinner.rotation.y = timeSec * (calm ? 0.8 : 3.4) + k * 1.3;
          spinner.scale.setScalar(1 + (calm ? 0 : 0.16 * Math.sin(timeSec * 9 + k)));
        }
      }
      v.torsoLock.visible = disabled;
      if (disabled) v.torsoLock.rotation.z = timeSec * (calm ? 0.3 : 1.1);
      if (disabled) v.lockMat.color.setHex(LOCK_RING_COLOR).multiplyScalar(0.55 + 0.25 * pulse);
      else if (lockedAny) v.lockMat.color.setHex(LOCK_RING_COLOR).multiplyScalar(1.1 + 0.9 * pulse);

      // スラスター：飛行中は速度に応じて噴射、把持中はアイドル
      const speed = Math.hypot(a.vel[0], a.vel[1], a.vel[2]);
      const flying = a.loco === 1 && !disabled;
      const thrust = disabled ? 0 : flying ? 0.55 + 0.45 * Math.min(1, speed / 8) : 0.22;
      const flicker = calm ? 1 : 0.85 + 0.15 * Math.sin(timeSec * 40 + i * 1.7);
      v.thrustMat.color
        .setHex(teamColor)
        .lerp(_white, 0.35)
        .multiplyScalar(thrust * 1.6 * flicker);
      for (const fl of v.flames) {
        fl.visible = thrust > 0;
        fl.scale.set(1, 0.4 + thrust * 1.3 * flicker, 1);
      }

      v.marker.visible = !disabled;
      v.label.visible = opt.showLabels;
      v.label.position.set(a.pos[0] + a.up[0] * 1.5, a.pos[1] + a.up[1] * 1.5, a.pos[2] + a.up[2] * 1.5);
      (v.label.material as THREE.SpriteMaterial).opacity = disabled ? 0.45 : 1;
      if (opt.showVelocity && speed > 0.4 && !disabled) {
        v.velocity.visible = true;
        v.velocity.position.set(a.pos[0], a.pos[1], a.pos[2]);
        v.velocity.setDirection(this.tmpDir.set(a.vel[0] / speed, a.vel[1] / speed, a.vel[2] / speed));
        v.velocity.setLength(Math.min(6, speed * 0.6), 0.3, 0.18);
      } else {
        v.velocity.visible = false;
      }
      v.ring.visible = i === this.selected || a.operating;
      (v.ring.material as THREE.MeshBasicMaterial).color.setHex(i === this.selected ? 0xfacc15 : 0x22d3ee);
    }
  }

  private updateGates(timeSec: number): void {
    const activation = RULES.activationSec * RULES.tickRate;
    const calm = this.options.reduceMotion;
    for (const gateTeam of TEAM_IDS) {
      const g = this.gateGroups[gateTeam];
      const state = this.interp.gates[gateTeam];
      const open = state.open > 0;
      const mat = g.membrane.material as THREE.MeshBasicMaterial;
      mat.opacity = open ? 0.05 : 0.25;
      (g.frame.material as THREE.LineBasicMaterial).color.setHex(open ? GATE_GOLD_COLOR : TEAM_COLORS[gateTeam].main);
      const charging = !open && state.progress > 0;
      const glow = open ? 1.8 : charging ? 1.4 + (calm ? 0 : 0.5 * Math.sin(timeSec * 9)) : 1.25;
      g.glowMat.color.setHex(open ? GATE_GOLD_COLOR : TEAM_COLORS[gateTeam].main).multiplyScalar(glow);
      const ratio = open ? state.open / (RULES.openSec * RULES.tickRate) : state.progress / activation;
      g.progressMat.uniforms.uProgress!.value = Math.max(0, Math.min(1, ratio));
      (g.progressMat.uniforms.uColor!.value as THREE.Color).setHex(open ? GATE_OPEN_COLOR : GATE_GOLD_COLOR);
      g.progress.visible = ratio > 0.001;
      for (const p of g.panels) {
        (p.material as THREE.MeshStandardMaterial).emissiveIntensity =
          state.progress > 0 ? 1.0 + (calm ? 0.2 : 0.4 + 0.4 * Math.sin(timeSec * 10)) : 0.25;
      }
    }
  }

  private updateSelection(frames: Int16Array, count: number, tick: number): void {
    const sel = this.selected;
    if (sel < 0 || sel >= this.interp.athletes.length || !this.options.showTrajectory) {
      this.trail.visible = false;
      this.aimLine.visible = false;
      this.targetMarker.visible = false;
      return;
    }
    const pts = trailPositions(frames, count, this.meta.length, sel, tick, 4);
    const attr = this.trail.geometry.getAttribute("position") as THREE.BufferAttribute;
    const n = Math.min(200, pts.length / 3);
    for (let i = 0; i < n * 3; i++) attr.array[i] = pts[i]!;
    attr.needsUpdate = true;
    this.trail.geometry.setDrawRange(0, n);
    this.trail.visible = n > 1;
    const a = this.interp.athletes[sel]!;
    if (a.aimTarget >= 0 && a.aimTarget < this.interp.athletes.length) {
      const t = this.interp.athletes[a.aimTarget]!;
      const aimAttr = this.aimLine.geometry.getAttribute("position") as THREE.BufferAttribute;
      aimAttr.setXYZ(0, a.pos[0], a.pos[1], a.pos[2]);
      aimAttr.setXYZ(1, t.pos[0], t.pos[1], t.pos[2]);
      aimAttr.needsUpdate = true;
      this.aimLine.computeLineDistances();
      this.aimLine.visible = true;
      this.targetMarker.visible = true;
      this.targetMarker.position.set(t.pos[0], t.pos[1], t.pos[2]);
      this.targetMarker.lookAt(this.perspective.position);
    } else {
      this.aimLine.visible = false;
      this.targetMarker.visible = false;
    }
  }

  private updateCamera(
    events: readonly MatchEvent[],
    tick: number,
    keyToIdx: ReadonlyMap<string, number>,
    hasFrame: boolean,
    dtSec: number,
  ): void {
    if (this.mode === "orbit") {
      this.controls.update();
      return;
    }
    if (this.mode === "director") {
      this.director.update({
        frame: this.interp,
        hasFrame,
        events,
        displayTick: tick,
        keyToIdx,
        dtSec,
        reduceMotion: this.options.reduceMotion,
        aspect: this.perspective.aspect,
      });
      this.perspective.position.copy(this.director.position);
      this.perspective.up.set(0, 0, 1);
      this.perspective.lookAt(this.director.target);
      if (Math.abs(this.perspective.fov - this.director.fov) > 0.01) {
        this.perspective.fov = this.director.fov;
        this.perspective.updateProjectionMatrix();
      }
      return;
    }
    if (this.mode === "follow") {
      const idx = this.selected >= 0 && this.selected < this.interp.athletes.length ? this.selected : 0;
      const a = this.interp.athletes[idx];
      if (!a) return;
      const desired = this.tmpDir.set(
        a.pos[0] - a.facing[0] * 5 + a.up[0] * 2.2,
        a.pos[1] - a.facing[1] * 5 + a.up[1] * 2.2,
        a.pos[2] - a.facing[2] * 5 + a.up[2] * 2.2,
      );
      const k = this.options.reduceMotion ? 1 : 0.12;
      this.perspective.position.lerp(desired, k);
      this.perspective.up.lerp(desired.set(a.up[0], a.up[1], a.up[2]), k).normalize();
      this.perspective.lookAt(a.pos[0] + a.facing[0] * 3, a.pos[1] + a.facing[1] * 3, a.pos[2] + a.facing[2] * 3);
      return;
    }
    this.perspective.up.set(0, 0, 1);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener("pointerdown", this.onPointerDown);
    this.renderer.domElement.removeEventListener("pointerup", this.onPointerUp);
    this.controls.dispose();
    this.destroyComposer();

    // 全ジオメトリ・マテリアル・テクスチャを一度ずつ破棄する（共有リソースの二重破棄を避ける）
    const geometries = new Set<THREE.BufferGeometry>(this.kit);
    const materials = new Set<THREE.Material>();
    const textures = new Set<THREE.Texture>();
    this.scene.traverse((obj) => {
      const mesh = obj as Partial<THREE.Mesh>;
      if (mesh.geometry) geometries.add(mesh.geometry);
      const mat = mesh.material;
      if (Array.isArray(mat)) for (const m of mat) materials.add(m);
      else if (mat) materials.add(mat);
    });
    for (const mat of materials) {
      for (const value of Object.values(mat)) if (value instanceof THREE.Texture) textures.add(value);
      const uniforms = (mat as Partial<THREE.ShaderMaterial>).uniforms;
      if (uniforms)
        for (const u of Object.values(uniforms)) if (u?.value instanceof THREE.Texture) textures.add(u.value);
    }
    for (const t of textures) t.dispose();
    for (const m of materials) m.dispose();
    for (const g of geometries) g.dispose();
    this.vfx.dispose();
    this.backdrop.dispose();
    this.scene.clear();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
