import { MORTAL_ARENA_POSITION } from "./wilds-landmarks";
import { wildsTerrainElevation } from "./wilds-terrain-authority";

// Shared by the meshes and the outdoor actor projection. Heights are local
// to the landmark's level apron, never added to an already elevated support.
export const arenaBase = { topRadius: 11.25, bottomRadius: 11.7, height: .36 } as const;
export const arenaBowl = { topRadius: 7.65, bottomRadius: 8.15, height: .28, centerY: .39 } as const;
export const arenaDeck = arenaBowl.centerY + arenaBowl.height / 2;
const { x: originX, z: originZ } = MORTAL_ARENA_POSITION;
const originY = wildsTerrainElevation(originX, originZ);

export function arenaFloorY(space: string, x: number, z: number, support: number) {
  if (space !== "wildz.space.outer.v1") return support;
  const dx = x - originX, dz = z - originZ;
  const r2 = dx * dx + dz * dz;
  if (!(r2 < arenaBase.bottomRadius ** 2)) return support;
  let top = arenaDeck;
  if (r2 > arenaBowl.topRadius ** 2) {
    const radius = Math.sqrt(r2);
    top = radius > arenaBase.topRadius
      ? arenaBase.height * (arenaBase.bottomRadius - radius) / (arenaBase.bottomRadius - arenaBase.topRadius)
      : Math.max(arenaBase.height, arenaDeck - arenaBowl.height * (radius - arenaBowl.topRadius)
        / (arenaBowl.bottomRadius - arenaBowl.topRadius));
  }
  return Number.isFinite(support) ? Math.max(support, originY + top) : originY + top;
}
