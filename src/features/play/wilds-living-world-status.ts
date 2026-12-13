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
