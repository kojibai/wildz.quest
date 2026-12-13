import { indexWildsPoints } from "./wilds-ordered-spatial-index";
import type { WildsWorldEcologyProjection, WildsWorldProjection } from "./wilds-world-state";

type Sites = WildsWorldProjection["ecologySites"];
type Point = Readonly<{ x: number; z: number }>;
type Nearby = Readonly<{ site: WildsWorldEcologyProjection; distance: number }>;
const noSites: readonly WildsWorldEcologyProjection[] = Object.freeze([]);
const empty: readonly Nearby[] = Object.freeze([]);
const queries = new WeakMap<Sites, ReturnType<typeof createQuery>>();

/** World reducers replace the site dictionary on every phase change. Share the
 * spatial index and only the most recent exact position for that snapshot. */
function createQuery(sites: Sites) {
  const active = Object.values(sites).filter(site => site.phase !== "expired" && site.phase !== "historical");
  // Lighting must include every overlapping storm, even outside the two
  // displayed signals. Share their broad phase and retain oversized storms.
  let reach = 0;
  for (const site of active) {
    if (site.familyId === "stormfront") reach = Math.max(reach, Math.max(0, site.radius) + 10);
  }
  let index: ReturnType<typeof indexWildsPoints<WildsWorldEcologyProjection>> | undefined;
  function candidates(player: Point) {
    if (active.length <= 64) return active;
    index ??= indexWildsPoints(active, site => site.position);
    return index(player, Math.max(64, reach));
  }
  const stormCandidates = (player: Point) => reach ? candidates(player) : noSites;
  let x = NaN, z = NaN, previous = empty;
  const nearby = (player: Point): readonly Nearby[] => {
    if (player.x === x && player.z === z) return previous;
    x = player.x;
    z = player.z;
    let first: Nearby | undefined, second: Nearby | undefined;
    for (const site of candidates(player)) {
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
  return { active, nearby, stormCandidates };
}

export function wildsEcologyView(sites: Sites | null | undefined) {
  if (!sites) return undefined;
  let query = queries.get(sites);
  if (!query) {
    query = createQuery(sites);
    queries.set(sites, query);
  }
  return query;
}

export function nearbyWildsEcologySites(sites: Sites | null | undefined, player: Point): readonly Nearby[] {
  return wildsEcologyView(sites)?.nearby(player) ?? empty;
}
