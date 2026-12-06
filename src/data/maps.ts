import type { Vec3 } from "../shared/vec3";

export type ObstacleDef = Readonly<{ center: Vec3; half: Vec3 }>;

/**
 * 手作りの対称マップ。obstacles は「片側」の定義で、原点に対する点対称（中心反転）
 * のコピーを自動生成する。selfSymmetric の障害物は原点中心で1つだけ置く。
 */
export type MapDef = Readonly<{
  id: string;
  name: string;
  description: string;
  selfSymmetric: readonly ObstacleDef[];
  mirrored: readonly ObstacleDef[];
}>;

export const MAPS: readonly MapDef[] = [
  {
    id: "lattice",
    name: "ラティス",
    description: "中央の立方体と斜めに並ぶ遮蔽物。進入経路が多く、標準的なバランス。",
    selfSymmetric: [{ center: [0, 0, 0], half: [2.5, 2.5, 2.5] }],
    mirrored: [
      { center: [11, 9, 8], half: [2, 2, 2] },
      { center: [11, -9, -8], half: [2, 2, 2] },
      { center: [19, 6, -3], half: [1.5, 2.5, 2.5] },
      { center: [20, -6, 5], half: [1.5, 2, 2] },
    ],
  },
  {
    id: "pillars",
    name: "ピラーズ",
    description: "縦横に伸びる柱が射線を分断する。側方からの回り込みが鍵。",
    selfSymmetric: [{ center: [0, 0, 0], half: [1.5, 1.5, 8] }],
    mirrored: [
      { center: [10, 10, 0], half: [1.5, 1.5, 6] },
      { center: [10, -10, 0], half: [1.5, 1.5, 6] },
      { center: [18, 0, 11], half: [1.5, 6, 1.5] },
      { center: [20, 3, -7], half: [1.5, 2, 2] },
    ],
  },
  {
    id: "bulwark",
    name: "バルワーク",
    description: "中央の大きな防壁がコートを分断する。外周を回るか、壁際で撃ち合うか。",
    selfSymmetric: [{ center: [0, 0, 0], half: [1, 8, 8] }],
    mirrored: [
      { center: [13, 10, -10], half: [2, 3, 3] },
      { center: [13, -10, 10], half: [2, 3, 3] },
      { center: [21, 2, 7], half: [1.5, 2.5, 2] },
      { center: [21, -3, -7], half: [1.5, 2, 2.5] },
    ],
  },
];

export const MAP_IDS = MAPS.map((m) => m.id);

export function getMap(id: string): MapDef {
  const m = MAPS.find((x) => x.id === id);
  if (!m) throw new Error(`Unknown map: ${id}`);
  return m;
}
