import { indexWildsPoints } from "./wilds-ordered-spatial-index";
import type { WildsWorldEcologyProjection, WildsWorldProjection } from "./wilds-world-state";

type Sites = WildsWorldProjection["ecologySites"];
type Point = Readonly<{ x: number; z: number }>;
type Nearby = Readonly<{ site: WildsWorldEcologyProjection; distance: number }>;
const empty: readonly Nearby[] = Object.freeze([]);
const queries = new WeakMap<Sites, (player: Point) => readonly Nearby[]>();

/** World reducers replace the site dictionary on every phase change. Share the
 * spatial index and only the most recent exact position for that snapshot. */
function createQuery(sites: Sites) {
  const candidates = indexWildsPoints(Object.values(sites)
    .filter(site => site.phase !== "expired" && site.phase !== "historical"), site => site.position);
  let x = NaN, z = NaN, previous = empty;
  return (player: Point): readonly Nearby[] => {
    if (player.x === x && player.z === z) return previous;
    x = player.x;
    z = player.z;
    let first: Nearby | undefined, second: Nearby | undefined;
    for (const site of candidates(player, 64)) {
      const distance = Math.hypot(site.position.x - x, site.position.z - z);
      if (!(distance <= 64)) continue;
      if (!first || distance < first.distance || (distance === first.distance && site.id.localeCompare(first.site.id) < 0)) {
        second = first;
        first = { site, distance };
      } else if (!second || distance < second.distance || (distance === second.distance && site.id.localeCompare(second.site.id) < 0)) {
        second = { site, distance };
      }
    }
    previous = first ? (second ? [first, second] : [first]) : empty;
    return previous;
  };
}

export function nearbyWildsEcologySites(sites: Sites | null | undefined, player: Point): readonly Nearby[] {
  if (!sites) return empty;
  let query = queries.get(sites);
  if (!query) {
    query = createQuery(sites);
    queries.set(sites, query);
  }
  return query(player);
}
