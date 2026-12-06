import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RULES } from "../domain/match/rules";
import { LIMB_BIT, type MatchEvent, TEAM_IDS, type TeamId } from "../domain/match/types";
import type { Arena } from "../simulation/physics/arena";
import {
  ARENA_LINE_COLOR,
  DISABLED_COLOR,
  LOCKED_LIMB_COLOR,
  OBSTACLE_COLOR,
  OBSTACLE_EDGE_COLOR,
  TEAM_COLORS,
} from "./colors";
import { createInterpFrame, type InterpFrame, sampleFrames, trailPositions } from "./interpolate";

export type RenderAthleteMeta = Readonly<{
  idx: number;
  key: string;
  team: TeamId;
  number: number;
  name: string;
  isCaptain: boolean;
}>;

export type CameraMode = "orbit" | "follow" | "gateBlue" | "gateRed" | "tactical";

export const CAMERA_LABELS: Readonly<Record<CameraMode, string>> = {
  orbit: "自由視点",
  follow: "選手追従",
  gateBlue: "▲ゲート視点",
  gateRed: "■ゲート視点",
  tactical: "戦術俯瞰",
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

const SHOT_FADE_TICKS = 18;
const LIMB_NAMES = ["leftArm", "rightArm", "leftLeg", "rightLeg"] as const;

type AthleteView = {
  root: THREE.Group;
  torso: THREE.Mesh;
  head: THREE.Mesh;
  limbs: Record<(typeof LIMB_NAMES)[number], THREE.Mesh>;
  marker: THREE.Mesh;
  label: THREE.Sprite;
  velocity: THREE.ArrowHelper;
  ring: THREE.Mesh;
  teamMat: THREE.MeshStandardMaterial;
  limbMats: Record<(typeof LIMB_NAMES)[number], THREE.MeshStandardMaterial>;
  headMat: THREE.MeshStandardMaterial;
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

function lookFrame(obj: THREE.Object3D, facing: readonly number[], up: readonly number[]) {
  // ローカル: +X=前方, +Z=上方
  const f = new THREE.Vector3(facing[0], facing[1], facing[2]).normalize();
  const u = new THREE.Vector3(up[0], up[1], up[2]);
  u.addScaledVector(f, -u.dot(f)).normalize();
  if (u.lengthSq() < 1e-6) u.set(0, 0, 1);
  const r = new THREE.Vector3().crossVectors(u, f).normalize();
  const m = new THREE.Matrix4().makeBasis(f, r, u);
  obj.quaternion.setFromRotationMatrix(m);
}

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
  private readonly gateGroups: Record<
    TeamId,
    { membrane: THREE.Mesh; frame: THREE.LineSegments; panels: THREE.Mesh[]; progress: THREE.Mesh }
  >;
  private readonly gridGroup = new THREE.Group();
  private readonly shotGroup = new THREE.Group();
  private readonly trail: THREE.Line;
  private readonly aimLine: THREE.Line;
  private readonly targetMarker: THREE.Mesh;
  private readonly raycaster = new THREE.Raycaster();
  private readonly resizeObserver: ResizeObserver;
  private readonly shotPool: THREE.Line[] = [];
  private options: RenderOptions;
  private mode: CameraMode = "orbit";
  private selected = -1;
  private pickHandler: ((idx: number | null) => void) | null = null;
  private disposed = false;
  private readonly arena: Arena;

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
    this.renderer.setClearColor(0x020617, 1);
    this.renderer.domElement.style.display = "block";
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    this.renderer.domElement.setAttribute("aria-label", "試合の3D表示");
    container.appendChild(this.renderer.domElement);

    this.perspective = new THREE.PerspectiveCamera(55, 1, 0.1, 400);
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

    this.scene.add(new THREE.AmbientLight(0x94a3b8, 0.9));
    const key = new THREE.DirectionalLight(0xffffff, 1.6);
    key.position.set(-30, -40, 60);
    this.scene.add(key);
    const fill = new THREE.DirectionalLight(0x93c5fd, 0.5);
    fill.position.set(40, 30, -20);
    this.scene.add(fill);

    this.buildArena();
    this.gateGroups = {
      blue: this.buildGate("blue"),
      red: this.buildGate("red"),
    };
    for (const m of meta) this.views.push(this.buildAthlete(m));
    this.scene.add(this.shotGroup);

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
  }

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

    // エンドウォール（陣営色の薄い面）
    for (const team of TEAM_IDS) {
      const gate = this.arena.gates[team];
      const wall = new THREE.Mesh(
        new THREE.PlaneGeometry(hy * 2, hz * 2),
        new THREE.MeshBasicMaterial({
          color: TEAM_COLORS[team].dim,
          transparent: true,
          opacity: 0.18,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      wall.position.set(gate.planeX, 0, 0);
      wall.rotation.y = Math.PI / 2;
      this.scene.add(wall);
    }

    // 障害物
    const obsMat = new THREE.MeshStandardMaterial({
      color: OBSTACLE_COLOR,
      roughness: 0.7,
      metalness: 0.2,
      transparent: true,
      opacity: 0.88,
    });
    const edgeMat = new THREE.LineBasicMaterial({ color: OBSTACLE_EDGE_COLOR, transparent: true, opacity: 0.7 });
    for (const b of this.arena.boxes) {
      if (b.kind !== "obstacle") continue;
      const geo = new THREE.BoxGeometry(b.half[0] * 2, b.half[1] * 2, b.half[2] * 2);
      const mesh = new THREE.Mesh(geo, obsMat);
      mesh.position.set(b.center[0], b.center[1], b.center[2]);
      this.scene.add(mesh);
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo), edgeMat);
      edges.position.copy(mesh.position);
      this.scene.add(edges);
    }
  }

  private buildGate(team: TeamId) {
    const gate = this.arena.gates[team];
    const color = TEAM_COLORS[team].main;
    const s = gate.halfSize;
    const frameGeo = new THREE.EdgesGeometry(new THREE.PlaneGeometry(s * 2, s * 2));
    const frame = new THREE.LineSegments(frameGeo, new THREE.LineBasicMaterial({ color }));
    frame.position.set(gate.planeX, 0, 0);
    frame.rotation.y = Math.PI / 2;
    this.scene.add(frame);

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
    for (const pid of ["A", "B"] as const) {
      const p = gate.panels[pid];
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.2, 1.6, 1.6),
        new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.25 }),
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
    const progress = new THREE.Mesh(
      new THREE.RingGeometry(s + 0.3, s + 0.8, 48, 1, 0, 0.0001),
      new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide }),
    );
    progress.position.set(gate.planeX - gate.inward * 0.05, 0, 0);
    progress.rotation.y = Math.PI / 2;
    this.scene.add(progress);
    return { membrane, frame, panels, progress };
  }

  private buildAthlete(m: RenderAthleteMeta): AthleteView {
    const color = TEAM_COLORS[m.team].main;
    const root = new THREE.Group();
    const teamMat = new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.1 });
    const headMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.3, metalness: 0.4 });
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.44, 4, 8), teamMat);
    torso.rotation.x = Math.PI / 2; // カプセル軸をローカルZへ
    torso.userData.idx = m.idx;
    root.add(torso);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 8), headMat);
    head.position.set(0.02, 0, 0.5);
    head.userData.idx = m.idx;
    root.add(head);
    const visor = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.18, 0.07),
      new THREE.MeshBasicMaterial({ color: 0x0ea5e9 }),
    );
    visor.position.set(0.14, 0, 0.52);
    root.add(visor);

    const limbMats = {} as AthleteView["limbMats"];
    const limbs = {} as AthleteView["limbs"];
    const limbDefs: Record<
      (typeof LIMB_NAMES)[number],
      { a: [number, number, number]; b: [number, number, number]; r: number }
    > = {
      rightArm: { a: [0, -0.32, 0.28], b: [0.15, -0.4, -0.2], r: 0.07 },
      leftArm: { a: [0, 0.32, 0.28], b: [0.15, 0.4, -0.2], r: 0.07 },
      rightLeg: { a: [0.05, -0.13, -0.3], b: [0.1, -0.18, -0.95], r: 0.09 },
      leftLeg: { a: [0.05, 0.13, -0.3], b: [0.1, 0.18, -0.95], r: 0.09 },
    };
    for (const name of LIMB_NAMES) {
      const d = limbDefs[name];
      const a = new THREE.Vector3(...d.a);
      const b = new THREE.Vector3(...d.b);
      const len = a.distanceTo(b);
      const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.6 });
      const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(d.r, len, 3, 6), mat);
      mesh.position.copy(a).add(b).multiplyScalar(0.5);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
      mesh.userData.idx = m.idx;
      root.add(mesh);
      limbMats[name] = mat;
      limbs[name] = mesh;
    }

    // 陣営マーカー：blue ▲（四面体）、red ■（立方体）
    const marker = new THREE.Mesh(
      m.team === "blue" ? new THREE.ConeGeometry(0.22, 0.34, 3) : new THREE.BoxGeometry(0.3, 0.3, 0.3),
      new THREE.MeshBasicMaterial({ color }),
    );
    if (m.team === "blue") marker.rotation.x = Math.PI / 2;
    marker.position.set(0, 0, 0.95);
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

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.75, 0.05, 6, 24),
      new THREE.MeshBasicMaterial({ color: 0xfacc15 }),
    );
    ring.visible = false;
    root.add(ring);

    this.scene.add(root);
    return { root, torso, head, limbs, marker, label, velocity, ring, teamMat, limbMats, headMat };
  }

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
  }

  private applyGridVisibility(): void {
    this.gridGroup.visible = this.options.showGrid;
  }

  setCameraMode(mode: CameraMode): void {
    this.mode = mode;
    this.perspective.up.set(0, 0, 1);
    this.controls.enabled = mode === "orbit";
    if (mode === "gateBlue" || mode === "gateRed") {
      const team: TeamId = mode === "gateBlue" ? "blue" : "red";
      const gate = this.arena.gates[team];
      this.perspective.position.set(gate.planeX + gate.inward * 2.5, 0, 2);
      this.perspective.lookAt(-gate.planeX, 0, 0);
    }
    if (mode === "orbit") {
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
    for (const v of this.views) targets.push(v.torso, v.head, ...Object.values(v.limbs));
    const hit = this.raycaster.intersectObjects(targets, false)[0];
    const idx = hit ? (hit.object.userData.idx as number) : null;
    this.pickHandler?.(idx);
  };

  private activeCamera(): THREE.Camera {
    return this.mode === "tactical" ? this.ortho : this.perspective;
  }

  resize(): void {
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
  }

  /** 表示ティック（小数）で描画する。 */
  render(
    source: FrameSource,
    displayTick: number,
    events: readonly MatchEvent[],
    keyToIdx: ReadonlyMap<string, number>,
  ): void {
    if (this.disposed) return;
    const frames = source.frames();
    const count = source.frameCount();
    const has = sampleFrames(frames, count, this.meta.length, displayTick, this.interp);
    if (has) {
      this.updateAthletes();
      this.updateGates();
      this.updateSelection(frames, count, displayTick);
    }
    this.updateShots(events, displayTick, keyToIdx);
    this.updateCamera();
    this.renderer.render(this.scene, this.activeCamera());
  }

  private updateAthletes(): void {
    const opt = this.options;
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
      v.headMat.color.setHex(disabled ? DISABLED_COLOR : 0xe2e8f0);
      for (const name of LIMB_NAMES) {
        const locked = (a.locks & LIMB_BIT[name]) !== 0;
        v.limbMats[name].color.setHex(disabled ? DISABLED_COLOR : locked ? LOCKED_LIMB_COLOR : teamColor);
        v.limbMats[name].emissive.setHex(locked && !disabled ? 0x7f1d1d : 0x000000);
      }
      v.marker.visible = !disabled;
      v.label.visible = opt.showLabels;
      v.label.position.set(a.pos[0] + a.up[0] * 1.5, a.pos[1] + a.up[1] * 1.5, a.pos[2] + a.up[2] * 1.5);
      (v.label.material as THREE.SpriteMaterial).opacity = disabled ? 0.45 : 1;
      const speed = Math.hypot(a.vel[0], a.vel[1], a.vel[2]);
      if (opt.showVelocity && speed > 0.4 && !disabled) {
        v.velocity.visible = true;
        v.velocity.position.set(a.pos[0], a.pos[1], a.pos[2]);
        v.velocity.setDirection(new THREE.Vector3(a.vel[0] / speed, a.vel[1] / speed, a.vel[2] / speed));
        v.velocity.setLength(Math.min(6, speed * 0.6), 0.3, 0.18);
      } else {
        v.velocity.visible = false;
      }
      v.ring.visible = i === this.selected || a.operating;
      (v.ring.material as THREE.MeshBasicMaterial).color.setHex(i === this.selected ? 0xfacc15 : 0x22d3ee);
    }
  }

  private updateGates(): void {
    const activation = RULES.activationSec * RULES.tickRate;
    for (const gateTeam of TEAM_IDS) {
      const g = this.gateGroups[gateTeam];
      const state = this.interp.gates[gateTeam];
      const open = state.open > 0;
      const mat = g.membrane.material as THREE.MeshBasicMaterial;
      mat.opacity = open ? 0.05 : 0.25;
      (g.frame.material as THREE.LineBasicMaterial).color.setHex(open ? 0xfacc15 : TEAM_COLORS[gateTeam].main);
      const ratio = open ? state.open / (RULES.openSec * RULES.tickRate) : state.progress / activation;
      const theta = Math.max(0.0001, Math.min(1, ratio)) * Math.PI * 2;
      const geo = g.progress.geometry as THREE.RingGeometry;
      if (Math.abs((geo.parameters.thetaLength ?? 0) - theta) > 0.01) {
        g.progress.geometry.dispose();
        g.progress.geometry = new THREE.RingGeometry(
          RULES.gateHalfSize + 0.3,
          RULES.gateHalfSize + 0.8,
          48,
          1,
          0,
          theta,
        );
      }
      g.progress.visible = ratio > 0.001;
      (g.progress.material as THREE.MeshBasicMaterial).color.setHex(open ? 0x4ade80 : 0xfacc15);
      for (const p of g.panels) {
        (p.material as THREE.MeshStandardMaterial).emissiveIntensity = state.progress > 0 ? 1.2 : 0.25;
      }
    }
  }

  private updateSelection(frames: Int16Array, count: number, tick: number): void {
    const sel = this.selected;
    if (sel < 0 || !this.options.showTrajectory) {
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

  private updateShots(events: readonly MatchEvent[], tick: number, keyToIdx: ReadonlyMap<string, number>): void {
    for (const l of this.shotPool) l.visible = false;
    if (!this.options.showShots) return;
    let used = 0;
    // events は時系列。表示ティック付近の射撃のみ（末尾から探索）
    for (let i = events.length - 1; i >= 0; i--) {
      const e = events[i]!;
      if (e.tick > tick) continue;
      if (e.tick < tick - SHOT_FADE_TICKS) {
        if (e.tick < tick - 120) break;
        continue;
      }
      if (e.type !== "shot") continue;
      const line = this.shotLine(used++);
      const attr = line.geometry.getAttribute("position") as THREE.BufferAttribute;
      attr.setXYZ(0, e.from[0], e.from[1], e.from[2]);
      attr.setXYZ(1, e.to[0], e.to[1], e.to[2]);
      attr.needsUpdate = true;
      line.geometry.computeBoundingSphere();
      const idx = keyToIdx.get(e.shooterId) ?? 0;
      const team = this.meta[idx]?.team ?? "blue";
      const mat = line.material as THREE.LineBasicMaterial;
      mat.color.setHex(e.hitId ? (e.friendly ? 0xf472b6 : 0xffffff) : TEAM_COLORS[team].main);
      mat.opacity = Math.max(0, 1 - (tick - e.tick) / SHOT_FADE_TICKS) * (e.hitId ? 1 : 0.6);
      line.visible = true;
      if (used >= 48) break;
    }
  }

  private shotLine(i: number): THREE.Line {
    let line = this.shotPool[i];
    if (!line) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(6), 3));
      line = new THREE.Line(geo, new THREE.LineBasicMaterial({ transparent: true }));
      this.shotPool.push(line);
      this.shotGroup.add(line);
    }
    return line;
  }

  private updateCamera(): void {
    if (this.mode === "orbit") {
      this.controls.update();
      return;
    }
    if (this.mode === "follow") {
      const idx = this.selected >= 0 ? this.selected : 0;
      const a = this.interp.athletes[idx]!;
      const desired = new THREE.Vector3(
        a.pos[0] - a.facing[0] * 5 + a.up[0] * 2.2,
        a.pos[1] - a.facing[1] * 5 + a.up[1] * 2.2,
        a.pos[2] - a.facing[2] * 5 + a.up[2] * 2.2,
      );
      const k = this.options.reduceMotion ? 1 : 0.12;
      this.perspective.position.lerp(desired, k);
      this.perspective.up.lerp(new THREE.Vector3(a.up[0], a.up[1], a.up[2]), k).normalize();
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
    this.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mat = (mesh as { material?: THREE.Material | THREE.Material[] }).material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else if (mat) {
        const map = (mat as THREE.SpriteMaterial).map;
        if (map) map.dispose();
        mat.dispose();
      }
    });
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
