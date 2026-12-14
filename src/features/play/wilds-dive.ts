import type { WildsSiteRuntimeProjection } from "./wilds-site-runtime";
import type { WildsVerticalTraversalState } from "./wilds-vertical-traversal";

// One mutable presentation sample for the bubbles and the active companion.
// Traversal owns depth and bounds. This never applies a force to the player.
export function createDiveSample() {
  return { depth: 0, clearance: 0, dx: 0, dz: 0, bubbles: false };
}
export type DiveSample = ReturnType<typeof createDiveSample>;

export function localWaterFlow(volumes: WildsSiteRuntimeProjection["physical"]["waterVolumes"],
  spaceId: string, x: number, z: number) {
  for (const v of volumes) {
    if (spaceId !== v.spaceId || Math.abs(x - v.center.x) > v.halfExtents.x ||
      Math.abs(z - v.center.z) > v.halfExtents.z) continue;
    const dx = v.pool.x - v.lip.x, dz = v.pool.z - v.lip.z;
    const length = Math.hypot(dx, dz);
    if (length > .001) return { x: v.current * dx / length, z: v.current * dz / length };
  }
}

export function writeDiveSample(out: DiveSample, vertical: WildsVerticalTraversalState, surfaceY: number,
  flow: ReturnType<typeof localWaterFlow>, weather: { windX: number; windZ: number } | undefined, bubbles: boolean) {
  out.depth = Math.max(0, surfaceY - vertical.worldY);
  out.clearance = Math.max(0, vertical.offset - vertical.safeMin);
  // Exposed water carries a lighter surface drift, attenuating with depth.
  const drift = .09 / (1 + out.depth * .4);
  out.dx = flow?.x ?? (weather?.windX ?? 0) * drift;
  out.dz = flow?.z ?? (weather?.windZ ?? 0) * drift;
  out.bubbles = bubbles;
}
