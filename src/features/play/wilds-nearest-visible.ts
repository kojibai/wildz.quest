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

/** A home remains the nearest home even when every shelter is out of sight.
 * Keep a conservative shortlist for a whole cell, then measure at the exact
 * player position on each move. Source order breaks ties, including borders. */
export function createNearestWildsHome<T extends { position: Position }>(shelters: readonly T[]) {
  const cell = 32;
  let cx = NaN, cz = NaN;
  let candidates = shelters;
  return (x: number, z: number) => {
    const nextX = Math.floor(x / cell), nextZ = Math.floor(z / cell);
    if (shelters.length > 16 && (cx !== nextX || cz !== nextZ)) {
      cx = nextX;
      cz = nextZ;
      const center = { x: (cx + .5) * cell, z: (cz + .5) * cell };
      const nearest = nearestWildsVisible(shelters, center, Infinity);
      // Each distance changes by at most half a diagonal from center to corner.
      const limit = (nearest?.distance ?? Infinity) + cell * Math.SQRT2 + 1e-6;
      candidates = shelters.filter(({ position }) => Math.hypot(position.x - center.x, position.z - center.z) <= limit);
    }
    return nearestWildsVisible(candidates, { x, z }, Infinity)?.candidate;
  };
}
