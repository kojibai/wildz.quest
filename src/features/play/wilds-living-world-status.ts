import type { WildsWorldClientMode } from "./use-wilds-world";

export function wildsLivingWorldModeLabel(mode: WildsWorldClientMode, sharedConnectionLive = false) {
  return sharedConnectionLive || mode === "receiz_live" || mode === "kai_live"
    ? "Connected"
    : "World reconnecting";
}

// World projections replace the site dictionary on changes. Keep tie order
// identical to a stable distance sort, without sorting every time we move.
export function closestWorldSite<T extends { position: { x: number; z: number } }>(
  sites: readonly T[], x: number, z: number
) {
  let nearest: T | undefined;
  let distance = Infinity;
  for (const site of sites) {
    const range = Math.hypot(site.position.x - x, site.position.z - z);
    if (range < distance) {
      nearest = site;
      distance = range;
    }
  }
  return nearest ? { site: nearest, distance } : null;
}

// While the explorer stays within 12 m, the previous winner can become at
// most 12 m farther away and a challenger at most 12 m closer. Keep every
// possible challenger in source order. Recompute exact distances on each step.
export function createClosestWorldSite<T extends { position: { x: number; z: number } }>(sites: readonly T[]) {
  let anchorX = NaN, anchorZ = NaN;
  let candidates = sites;
  return (x: number, z: number) => {
    if (sites.length <= 64 || Math.hypot(x - anchorX, z - anchorZ) <= 12) {
      return closestWorldSite(candidates, x, z);
    }
    const winner = closestWorldSite(sites, x, z);
    if (winner) {
      anchorX = x;
      anchorZ = z;
      const reach = winner.distance + 25;
      candidates = sites.filter(({position}) =>
        Math.abs(position.x - x) <= reach && Math.abs(position.z - z) <= reach);
    }
    return winner;
  };
}
