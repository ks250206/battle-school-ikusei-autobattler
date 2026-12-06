import { RULES } from "../../domain/match/rules";
import type { Vec3 } from "../../shared/vec3";

/** 空間占有率用の粗いボクセル（10m 角）。 */
export const VOXEL_SIZE = 10;
export const VOXEL_DIMS = [
  Math.ceil(RULES.court.x / VOXEL_SIZE),
  Math.ceil(RULES.court.y / VOXEL_SIZE),
  Math.ceil(RULES.court.z / VOXEL_SIZE),
] as const;
export const VOXEL_COUNT = VOXEL_DIMS[0] * VOXEL_DIMS[1] * VOXEL_DIMS[2];

export function voxelIndex(p: Vec3): number {
  const ix = Math.min(VOXEL_DIMS[0] - 1, Math.max(0, Math.floor((p[0] + RULES.court.x / 2) / VOXEL_SIZE)));
  const iy = Math.min(VOXEL_DIMS[1] - 1, Math.max(0, Math.floor((p[1] + RULES.court.y / 2) / VOXEL_SIZE)));
  const iz = Math.min(VOXEL_DIMS[2] - 1, Math.max(0, Math.floor((p[2] + RULES.court.z / 2) / VOXEL_SIZE)));
  return ix + VOXEL_DIMS[0] * (iy + VOXEL_DIMS[1] * iz);
}
