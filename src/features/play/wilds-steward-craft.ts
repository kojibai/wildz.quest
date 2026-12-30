import {worldDistance,validOrigin,gridCacheKey,type WorldPoint} from "./wilds-world-frame";
import {frameTerrain} from "./wilds-addressed-terrain";
import { NUMERIC_SPAN } from "./wilds-world-address";
import type { WildsMaterialLotV1 } from "./wilds-steward-construction";
import { selectWildsTrailBridgeRotation } from "./wilds-steward-construction";

import { WILDS_TERRAIN_TILE_SIZE } from "./wilds-terrain-authority";
import { wildsTerrainObstaclesForTile } from "./wilds-terrain-obstacles";
import {
  WILDS_RESOURCE_REGION_SIZE,
  projectWildsResourceRegion,
  projectWildsResourceSourceForObstacle,
  wildsResourceRegionForPosition,
  type WildsResourceSource
} from "./wilds-resource-authority";
import type { WildsWorkCapabilityMeter } from "./wilds-work-capability";

export type WildsStewardBlueprintId = "trail-shelter" | "trail-bridge" | "steward-workbench" | "trail-cache";

export type WildsStewardBlueprintDefinition = Readonly<{
  id: WildsStewardBlueprintId;
  label: string;
  purpose: string;
  placement: string;
  materials: Readonly<{ timber: number; stone: number }>;
}>;

export type WildsStewardPlacement = Readonly<{
  blueprintId: WildsStewardBlueprintId;
  point: Readonly<WorldPoint>;
  rotationQuarterTurns: 0 | 1;
  valid: boolean;
  reason: string | null;
}>;

export const WILDS_STEWARD_BLUEPRINTS: readonly WildsStewardBlueprintDefinition[] = Object.freeze([
  Object.freeze({
    id: "trail-shelter" as const,
    label: "Trail Shelter",
    purpose: "A persistent public place to recover beside bonded creatures.",
    placement: "Reachable dry ground",
    materials: Object.freeze({ timber: 2, stone: 1 })
  }),
  Object.freeze({
    id: "trail-bridge" as const,
    label: "Trail Bridge",
    purpose: "A persistent public crossing between two safe banks.",
    placement: "Water between level banks",
    materials: Object.freeze({ timber: 4, stone: 2 })
  }),
  Object.freeze({
    id: "steward-workbench" as const,
    label: "Steward Workbench",
    purpose: "A persistent station where exact material lots become proof-bound field tools.",
    placement: "Reachable dry ground",
    materials: Object.freeze({ timber: 3, stone: 2 })
  }),
  Object.freeze({
    id: "trail-cache" as const,
    label: "Trail Cache",
    purpose: "Persistent exact-lot storage that keeps gathered materials safe without changing their proof.",
    placement: "Reachable dry ground",
    materials: Object.freeze({ timber: 2, stone: 2 })
  })
]);

const CONSTRUCTION_SOURCE_CELL_SIZE = 4;
const CONSTRUCTION_SOURCE_RADIUS = 11;
const CONSTRUCTION_SOURCE_LIMIT = 24;
const CONSTRUCTION_SOURCE_CACHE_LIMIT = 128;
const constructionSourceCache = new Map<string, readonly WildsResourceSource[]>();

const obstacleSources = new WeakMap<Parameters<typeof projectWildsResourceSourceForObstacle>[0], WildsResourceSource>();

// Candidate coordinates stay inside their region or terrain tile. Reject
// disjoint boxes before asking the terrain and resource readers for them.
function outsideSourceWindow(cell: WorldPoint, x: number, z: number, size: number) {
  return x * size > cell.x + CONSTRUCTION_SOURCE_RADIUS || (x + 1) * size < cell.x - CONSTRUCTION_SOURCE_RADIUS ||
    z * size > cell.z + CONSTRUCTION_SOURCE_RADIUS || (z + 1) * size < cell.z - CONSTRUCTION_SOURCE_RADIUS;
}

function constructionSourceCell(position: Readonly<WorldPoint>) {
  const x = Math.floor(position.x / CONSTRUCTION_SOURCE_CELL_SIZE);
  const z = Math.floor(position.z / CONSTRUCTION_SOURCE_CELL_SIZE);
  const maximum = NUMERIC_SPAN - .000001;
  return Object.freeze({
    key: gridCacheKey(x,z,position.origin),
    x: Math.max(-NUMERIC_SPAN, Math.min(maximum, (x + .5) * CONSTRUCTION_SOURCE_CELL_SIZE)),
    z: Math.max(-NUMERIC_SPAN, Math.min(maximum, (z + .5) * CONSTRUCTION_SOURCE_CELL_SIZE))
  });
}

export function constructionSourceCellKey(position: Readonly<WorldPoint>) {
  return constructionSourceCell(position).key;
}

export function constructionSourcesNear(
  position: Readonly<WorldPoint>,
  projectRegion: typeof projectWildsResourceRegion = projectWildsResourceRegion
): readonly WildsResourceSource[] {
  const cell = constructionSourceCell(position);
  const cacheable = projectRegion === projectWildsResourceRegion;
  const cached = cacheable ? constructionSourceCache.get(cell.key) : undefined;
  if (cached) return cached;
  const region = wildsResourceRegionForPosition(cell);
  const sources = new Map<string, WildsResourceSource>();
  for (let dx = -1; dx <= 1; dx += 1) for (let dz = -1; dz <= 1; dz += 1) {
    if (cacheable && !position.origin && outsideSourceWindow(cell, region.x + dx, region.z + dz, WILDS_RESOURCE_REGION_SIZE)) continue;
    let regionSources: readonly WildsResourceSource[];
    try {
      regionSources = projectRegion(region.x + dx, region.z + dz,position.origin);
    } catch {
      continue;
    }
    for (const source of regionSources) {
      if (source.kind === "hay" || source.kind === "timber" || source.kind === "stone") sources.set(source.sourceId, source);
    }
  }
  const tileX = Math.floor(cell.x / WILDS_TERRAIN_TILE_SIZE);
  const tileZ = Math.floor(cell.z / WILDS_TERRAIN_TILE_SIZE);
  for (let x = tileX - 2; x <= tileX + 2; x += 1) for (let z = tileZ - 2; z <= tileZ + 2; z += 1) {
    if (!position.origin && outsideSourceWindow(cell, x, z, WILDS_TERRAIN_TILE_SIZE)) continue;
    for (const obstacle of wildsTerrainObstaclesForTile(x, z,position.origin)) {
      if (obstacle.kind !== "tree" && obstacle.kind !== "rock") continue;
      if (worldDistance(obstacle.position, cell) > CONSTRUCTION_SOURCE_RADIUS) continue;
      // Adjacent cells share frozen tile obstacles. Reuse the static source,
      // never its harvested capacity or the active interaction.
      let source = obstacleSources.get(obstacle);
      if (!source) {
        source = projectWildsResourceSourceForObstacle(obstacle);
        obstacleSources.set(obstacle, source);
      }
      sources.set(source.sourceId, source);
    }
  }
  const projection = Object.freeze([...sources.values()]
    .filter((source) => worldDistance(source.position, cell) <= CONSTRUCTION_SOURCE_RADIUS)
    .sort((left, right) =>
      worldDistance(left.position, cell)
        - worldDistance(right.position, cell)
        || left.sourceId.localeCompare(right.sourceId))
    .slice(0, CONSTRUCTION_SOURCE_LIMIT));
  if (cacheable) {
    constructionSourceCache.set(cell.key, projection);
    while (constructionSourceCache.size > CONSTRUCTION_SOURCE_CACHE_LIMIT) {
      const oldest = constructionSourceCache.keys().next().value as string | undefined;
      if (oldest === undefined) break;
      constructionSourceCache.delete(oldest);
    }
  }
  return projection;
}

function finitePoint(point: Readonly<WorldPoint>) {
  return (point.origin===undefined || validOrigin(point.origin)) && Number.isFinite(point.x) && Number.isFinite(point.z)
    && Math.abs(point.x) <= NUMERIC_SPAN && Math.abs(point.z) <= NUMERIC_SPAN;
}

export function projectWildsStewardCraft(input: Readonly<{
  activeCreatureName: string;
  materialLots: readonly Pick<WildsMaterialLotV1, "kind" | "lotId">[];
  pending: boolean;
  selectedBlueprintId: WildsStewardBlueprintId | null;
  workMeters: readonly WildsWorkCapabilityMeter[];
}>) {
  const materials = { hay: 0, timber: 0, stone: 0 };
  for (const lot of input.materialLots) materials[lot.kind]++;
  const { timber, stone } = materials;
  const capacity = input.workMeters.length ? Math.min(...input.workMeters.map((meter) => meter.value)) : 0;
  const recovering = input.workMeters.length === 0 || input.workMeters.every((meter) => meter.state === "recovering");
  const partner = Object.freeze({
    name: input.activeCreatureName || "No active companion",
    capacity: capacity,
    ready: !recovering,
    reason: (recovering ? "Select a rested companion or make camp before building." : null),
    families: Object.freeze(input.workMeters.map((meter) => meter.label))
  });
  const blueprints = Object.freeze(WILDS_STEWARD_BLUEPRINTS.map((definition) => {
    const missing = Object.freeze({
      timber: Math.max(0, definition.materials.timber - timber),
      stone: Math.max(0, definition.materials.stone - stone)
    });
    const state = input.pending ? "pending" as const
      : missing.timber > 0 || missing.stone > 0 ? "materials" as const
        : "ready" as const;
    return Object.freeze({
      ...definition,
      missing,
      selected: input.selectedBlueprintId === definition.id,
      state
    });
  }));
  return Object.freeze({ materials: Object.freeze(materials), partner, blueprints, pending: input.pending });
}

export function projectWildsStewardPlacement(input: Readonly<{
  actorPosition: Readonly<WorldPoint>;
  blueprintId: WildsStewardBlueprintId;
  point: Readonly<WorldPoint>;
}>): WildsStewardPlacement {
  if (!finitePoint(input.actorPosition) || !finitePoint(input.point)) throw new Error("wilds_steward_placement_position_invalid");
  const origin = input.point.origin ?? input.actorPosition.origin;
  const point = Object.freeze({ x: input.point.x, z: input.point.z, ...(origin ? {origin} : {}) });
  if (worldDistance(point, input.actorPosition) > 7) {
    return Object.freeze({ blueprintId: input.blueprintId, point, rotationQuarterTurns: 0, valid: false, reason: "Move within reach before placing." });
  }
  if (input.blueprintId === "trail-bridge") {
    const rotationQuarterTurns = selectWildsTrailBridgeRotation(point);
    return rotationQuarterTurns === null
      ? Object.freeze({ blueprintId: input.blueprintId, point, rotationQuarterTurns: 0, valid: false, reason: "Choose water held between two nearby level banks." })
      : Object.freeze({ blueprintId: input.blueprintId, point, rotationQuarterTurns, valid: true, reason: null });
  }
  const terrain = frameTerrain(point.x,point.z,point.origin);
  const water = terrain.surface === "shallow-water" || terrain.surface === "deep-water";
  return water
    ? Object.freeze({ blueprintId: input.blueprintId, point, rotationQuarterTurns: 0, valid: false, reason: "Choose living ground above the waterline." })
    : Object.freeze({ blueprintId: input.blueprintId, point, rotationQuarterTurns: 0, valid: true, reason: null });
}
