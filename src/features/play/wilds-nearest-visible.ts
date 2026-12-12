import { createWildsOrderedSpatialIndex, indexWildsPoints } from "./wilds-ordered-spatial-index";

type Position = Readonly<{ x: number; z: number }>;

/** Keep the first candidate on equal distance, matching a stable distance sort. */
export function nearestWildsVisible<T extends { position: Position }>(
  candidates: readonly T[],
  player: Position,
  radius: number | ((candidate: T) => number),
  compareEqualDistance?: (left: T, right: T) => number
): { candidate: T; distance: number } | null {
  let nearest: { candidate: T; distance: number } | null = null;
  for (const candidate of candidates) {
    const distance = Math.hypot(candidate.position.x - player.x, candidate.position.z - player.z);
    const limit = typeof radius === "number" ? radius : radius(candidate);
    if (!(distance <= limit)) continue;
    if (!nearest || distance < nearest.distance
      || (distance === nearest.distance && compareEqualDistance !== undefined && compareEqualDistance(candidate, nearest.candidate) < 0)) {
      nearest = { candidate, distance };
    }
  }
  return nearest;
}

/** Index each interaction's reach, then resolve distance and ties at the
 * player's exact position. Large bounds use the index's fallback list. */
export function indexNearestWildsVisible<T extends { position: Position }>(
  candidates: readonly T[],
  radius: number | ((candidate: T) => number),
  compareEqualDistance?: (left: T, right: T) => number
) {
  if (candidates.length <= 32) {
    return (point: Position) => nearestWildsVisible(candidates, point, radius, compareEqualDistance);
  }
  const query = createWildsOrderedSpatialIndex(candidates, candidate => {
    const { x, z } = candidate.position;
    const r = typeof radius === "number" ? radius : radius(candidate);
    return { minX: x - r, maxX: x + r, minZ: z - r, maxZ: z + r };
  });
  return (point: Position) => {
    const { x, z } = point;
    const local = query({ minX: x, maxX: x, minZ: z, maxZ: z });
    return nearestWildsVisible(local, point, radius, compareEqualDistance);
  };
}

/** A home remains the nearest home even when every shelter is out of sight.
 * Keep a conservative shortlist for a whole cell, then measure at the exact
 * player position on each move. Source order breaks ties, including borders. */
export function createNearestWildsHome<T extends { position: Position }>(shelters: readonly T[]) {
  const cell = 32;
  const query = shelters.length > 64 ? indexWildsPoints(shelters, home => home.position) : null;
  let cx = NaN, cz = NaN;
  let candidates = shelters;
  return (x: number, z: number) => {
    const nextX = Math.floor(x / cell), nextZ = Math.floor(z / cell);
    if (shelters.length > 16 && (cx !== nextX || cz !== nextZ)) {
      cx = nextX;
      cz = nextZ;
      const center = { x: (cx + .5) * cell, z: (cz + .5) * cell };
      // A local winner gives an upper bound even if a closer shelter lies
      // outside the first query. Expand to that bound before choosing.
      const local = query?.(center, cell);
      const nearest = (local && nearestWildsVisible(local, center, Infinity))
        || nearestWildsVisible(shelters, center, Infinity);
      // Each distance changes by at most half a diagonal from center to corner.
      const limit = (nearest?.distance ?? Infinity) + cell * Math.SQRT2 + 1e-6;
      candidates = (query?.(center, limit) ?? shelters).filter(({ position }) =>
        Math.hypot(position.x - center.x, position.z - center.z) <= limit);
    }
    return nearestWildsVisible(candidates, { x, z }, Infinity)?.candidate;
  };
}
