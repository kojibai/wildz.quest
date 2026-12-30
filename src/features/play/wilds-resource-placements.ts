import { projectWildsObstaclePlacement, type WildsTerrainObstacle } from "./wilds-terrain-obstacles";
import { wildsBuildSceneryClearedAt, wildsObstacleCleared, type WildsBuildSceneryFootprint } from "./wilds-build-scenery";
import { terrainObstacleFromResourceId, projectWildsResourcePresentationAvailability, projectWildsResourceSourceForObstacle, type WildsResourceSource } from "./wilds-resource-authority";
import { projectWildsResourceBody, type WildsActiveWorkSource } from "./wilds-work-presentation";
import type { WildsWorldProjection } from "./wilds-world-state";

type HarvestState = WildsWorldProjection["harvestedSources"][string];

/** Reuse the exact presentation result until the next replenishment boundary.
 * Replacing the admitted observation or rewinding the display clock resamples it. */
export function createWildsResourceCapacityReader() {
  const cache = new WeakMap<WildsResourceSource, {
    harvestedCapacity: number; lastHarvestKaiPulse: string; from: number; until: number; capacity: number;
  }>();
  return (source: WildsResourceSource, harvest: HarvestState | undefined, kaiUPulse: number) => {
    if (!harvest) return source.capacity;
    const { harvestedCapacity, lastHarvestKaiPulse } = harvest;
    const prior = cache.get(source);
    if (prior && prior.harvestedCapacity === harvestedCapacity && prior.lastHarvestKaiPulse === lastHarvestKaiPulse
      && kaiUPulse >= prior.from && kaiUPulse < prior.until) return prior.capacity;
    const { availableCapacity, nextChangeKaiPulse } = projectWildsResourcePresentationAvailability(source, {
      admittedHarvestedCapacity: harvestedCapacity, lastHarvestKaiPulse, currentKaiPulse: String(kaiUPulse)
    });
    cache.set(source, { harvestedCapacity, lastHarvestKaiPulse, from: kaiUPulse,
      until: nextChangeKaiPulse === null ? Infinity : Number(nextChangeKaiPulse), capacity: availableCapacity });
    return availableCapacity;
  };
}

/** Scene-local cache. Clock ticks only invalidate GPU transforms when the
 * admitted capacity or the exact work animation actually changes. */
export function createWildsResourcePlacementReader() {
  type Placement = ReturnType<typeof projectWildsObstaclePlacement> & {
    resourceBody: ReturnType<typeof projectWildsResourceBody>;
    working: boolean;
    workStartedAtMs: number | undefined;
    workSource?: WildsActiveWorkSource;
  };
  const cache = new WeakMap<WildsTerrainObstacle, {
    source: ReturnType<typeof projectWildsResourceSourceForObstacle>;
    availableCapacity: number;
    placement: Placement;
  }>();
  const capacityAt = createWildsResourceCapacityReader();
  return (obstacle: WildsTerrainObstacle, harvested: WildsWorldProjection["harvestedSources"] | undefined,
    kaiUPulse: number, work: WildsActiveWorkSource | null | undefined) => {
    if (obstacle.kind !== "tree" && obstacle.kind !== "rock") return undefined;
    const cached = cache.get(obstacle);
    const source = cached?.source ?? projectWildsResourceSourceForObstacle(obstacle);
    const availableCapacity = capacityAt(source, harvested?.[source.sourceId], kaiUPulse);
    const working = work?.sourceId === source.sourceId;
    const workStartedAtMs = working ? work.startedAtMs : undefined;
    const prior = cached?.placement;
    if (!cached || cached.availableCapacity !== availableCapacity || prior?.working !== working
      || prior.workStartedAtMs !== workStartedAtMs || prior.workSource !== (working && work.arrival ? work : undefined)) {
      const placement: Placement = {
        ...projectWildsObstaclePlacement(obstacle),
        // Starting, settling and finishing work do not change the planted body.
        resourceBody: cached && cached.availableCapacity === availableCapacity ? cached.placement.resourceBody : projectWildsResourceBody({ kind: source.kind === "timber" ? "timber" : "stone", capacity: source.capacity, availableCapacity }),
        working,
        workStartedAtMs,
        ...(working && work.arrival ? { workSource: work } : {})
      };
      cache.set(obstacle, { source, availableCapacity, placement });
      return placement;
    }
    return prior;
  };
}

export function createWildsResourcePlacementProjector() {
  const read = createWildsResourcePlacementReader();
  type Placement = NonNullable<ReturnType<typeof read>>;
  let trees: Placement[] = [];
  let rocks: Placement[] = [];
  return (obstacles: readonly WildsTerrainObstacle[], harvested: WildsWorldProjection["harvestedSources"] | undefined,
    kaiUPulse: number, work: WildsActiveWorkSource | null | undefined) => {
    const nextTrees: Placement[] = [];
    const nextRocks: Placement[] = [];
    for (const obstacle of obstacles) {
      const placement = read(obstacle, harvested, kaiUPulse, work);
      if (!placement) continue;
      (obstacle.kind === "tree" ? nextTrees : nextRocks).push(placement);
    }
    if (trees.length !== nextTrees.length || trees.some((item, index) => item !== nextTrees[index])) trees = nextTrees;
    if (rocks.length !== nextRocks.length || rocks.some((item, index) => item !== nextRocks[index])) rocks = nextRocks;
    return { trees, rocks };
  };
}

// Projected sources are frozen. Keep the resolved terrain object across
// movement, but always apply the current construction and site footprints.
const parentObstacles = new WeakMap<WildsResourceSource, ReturnType<typeof terrainObstacleFromResourceId>>();
export function wildsResourceCleared(source: WildsResourceSource, footprints?: readonly WildsBuildSceneryFootprint[]) {
  if (!footprints?.length) return false;
  let obstacle = parentObstacles.get(source);
  if (obstacle === undefined) {
    obstacle = terrainObstacleFromResourceId(source.sourceId, source.position);
    if (Object.isFrozen(source) && Object.isFrozen(source.position)) parentObstacles.set(source, obstacle);
  }
  return obstacle ? wildsObstacleCleared(obstacle, footprints)
    : wildsBuildSceneryClearedAt(footprints, source.position.x, source.position.z, .7);
}
