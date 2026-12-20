import { clipWildsAtlasRouteSegments } from "./wilds-atlas-render-tiles";
import { wildsExplorationContainsWorld, type WildsExplorationAtlas } from "./wilds-exploration-atlas";
import { frameHeight } from "./wilds-addressed-terrain";

type Point = { x: number; z: number };

/** A direct cross-section, never a traversability claim. Preserve gaps even
 * when an uncharted cell is narrower than a single sampling interval. */
export function atlasElevationProfile(atlas: WildsExplorationAtlas, start: import("./wilds-world-frame").WorldPoint, end: Point) {
  const dx = end.x - start.x;
  const dz = end.z - start.z;
  const distance = Math.hypot(dx, dz);
  if (distance < 1 || !Number.isFinite(distance)) return null;
  const steps = Math.min(96, Math.max(16, Math.ceil(distance / 3)));
  const spans = clipWildsAtlasRouteSegments([start, end], atlas);
  const fraction = (p: Point) => Math.hypot(p.x - start.x, p.z - start.z) / distance;
  const runs: { offset: number; elevation: number }[][] = [];
  let low = Infinity;
  let high = -Infinity;
  for (const span of spans) {
    const first = Math.ceil(fraction(span[0]!) * steps);
    const last = Math.floor(fraction(span[span.length - 1]!) * steps);
    const run = [];
    for (let i = first; i <= last; i++) {
      const offset = i / steps;
      const point = i === steps ? end : { x: start.x + offset * dx, z: start.z + offset * dz };
      if (!wildsExplorationContainsWorld(atlas, point)) continue;
      const elevation = frameHeight(point.x, point.z, start.origin);
      low = Math.min(low, elevation);
      high = Math.max(high, elevation);
      run.push({ offset, elevation });
    }
    if (run.length >= 2) runs.push(run);
  }
  const complete = runs.length === 1 && runs[0]!.length === steps + 1;
  return { low, high, complete, runs };
}
