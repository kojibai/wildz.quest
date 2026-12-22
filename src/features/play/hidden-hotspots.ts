export { coverForHabitat, projectedCover, type HotspotCover } from "./wilds-creature-habitat";
import { coverForHabitat, projectedCover, isWater, selectWildsHabitatForm, type HotspotCover } from "./wilds-creature-habitat";
import {
  projectWildsLayeredEncounter,
  wildsEncounterIsInteractable,
  type WildsEncounterSearchContext,
  type WildsLayeredEncounterProjection
} from "./wilds-layered-encounters";
import { highlandHabitat } from "./wilds-highland-guide";
import { WORLD_CELL } from "./wilds-world-address";
import { frameTerrain } from "./wilds-addressed-terrain";
import { gridPoint, projectWorldPoint, worldDistance, worldGridKey, type WorldPoint } from "./wilds-world-frame";
import type { WildsTerrainSurface } from "./wilds-terrain-authority";
import { wildsDiscoveryMountainSurfaceAt } from "./wilds-discovery-sites";

export const ENCOUNTER_REGION_SIZE = WORLD_CELL;
const HOTSPOTS_PER_REGION = 6;
const MAX_NEARBY_HOTSPOTS = 24;
const CANDIDATE_GRID_SIZE = 6;
const CANDIDATES_PER_REGION = CANDIDATE_GRID_SIZE * CANDIDATE_GRID_SIZE;
const MAX_REGION_CACHE_SIZE = 128;
const HOTSPOT_HIT_RADIUS = 1.15;

export type HiddenHotspot = WildsLayeredEncounterProjection & {
  placement: WildsLayeredEncounterProjection;
  id: string;
  familyId: string;
  formId: string;
  regionX: number;
  regionZ: number;
  position: WorldPoint;
  cover: HotspotCover;
  shoreReachable: boolean;
  hitRadius: 1.15;
  hintRadius: 4.5;
};

export type HotspotSearchResult =
  | { kind: "hit"; hotspot: HiddenHotspot; distance: number }
  | { kind: "near_miss"; hotspot: HiddenHotspot; distance: number; direction: { x: number; z: number } }
  | { kind: "empty" }
  | { kind: "captured"; hotspot: HiddenHotspot; distance: number };

function seededUnit(x: number, z: number, salt: number) {
  let value = Math.imul(x | 0, 0x1f123bb5) ^ Math.imul(z | 0, 0x5f356495) ^ Math.imul(salt | 0, 0x6c8e9cf5);
  value ^= value >>> 16;
  value = Math.imul(value, 0x7feb352d);
  value ^= value >>> 15;
  value = Math.imul(value, 0x846ca68b);
  value ^= value >>> 16;
  return (value >>> 0) / 0x1_0000_0000;
}

type HotspotCandidate = Readonly<{
  index: number;
  position: Readonly<WorldPoint>;
  surface: WildsTerrainSurface;
  shoreReachable: boolean;
  mountainWorldY?: number;
}>;

const regionCache = new Map<string, readonly HiddenHotspot[]>();
let regionsBuilt = 0;
let terrainSamples = 0;

function candidatePriority(candidate: HotspotCandidate) {
  if (isWater(candidate.surface) && candidate.shoreReachable) return 0;
  if (candidate.mountainWorldY !== undefined) return 1;
  if (candidate.surface === "deep-water") return 2;
  return 3;
}

function buildRegionProjection(key: string, regionX: number, regionZ: number, origin?: WorldPoint["origin"]): readonly HiddenHotspot[] {
  // Vary distant habitats without using the seed as the location identifier.
  let seed = 0;
  if (origin) for (let i = 0; i < key.length; i++) seed = Math.imul(seed ^ key.charCodeAt(i), 16777619);
  const cellSize = ENCOUNTER_REGION_SIZE / CANDIDATE_GRID_SIZE;
  const sampled = Array.from({ length: CANDIDATES_PER_REGION }, (_, index) => {
    const column = index % CANDIDATE_GRID_SIZE;
    const row = Math.floor(index / CANDIDATE_GRID_SIZE);
    const position = Object.freeze({
      x: regionX * ENCOUNTER_REGION_SIZE + column * cellSize + cellSize * (0.32 + seededUnit(regionX, regionZ, seed ^ (index * 2 + 1)) * 0.36),
      z: regionZ * ENCOUNTER_REGION_SIZE + row * cellSize + cellSize * (0.32 + seededUnit(regionZ, regionX, seed ^ (index * 2 + 2)) * 0.36)
    });
    const admittedPosition = Object.freeze({ ...(origin ? { origin } : {}), x: Math.round(position.x * 1_000_000) / 1_000_000, z: Math.round(position.z * 1_000_000) / 1_000_000 });
    const terrain = frameTerrain(admittedPosition.x, admittedPosition.z, origin);
    const mountain = isWater(terrain.surface) ? null : wildsDiscoveryMountainSurfaceAt(admittedPosition.x, admittedPosition.z, origin);
    terrainSamples += 1;
    return { index, position: admittedPosition, surface: terrain.surface, ...(mountain ? { mountainWorldY: mountain.worldY } : {}) };
  });
  const candidates: HotspotCandidate[] = sampled.map((candidate) => Object.freeze({
    ...candidate,
    shoreReachable: candidate.surface === "shallow-water" || sampled.some((other) =>
      other.surface !== "deep-water"
      && Math.hypot(other.position.x - candidate.position.x, other.position.z - candidate.position.z) <= HOTSPOT_HIT_RADIUS
    )
  }));
  const selected = [...candidates]
    .sort((left, right) => candidatePriority(left) - candidatePriority(right)
      || seededUnit(regionX, regionZ, left.index + 4_001) - seededUnit(regionX, regionZ, right.index + 4_001)
      || left.index - right.index)
    .slice(0, HOTSPOTS_PER_REGION);
  const firstLandSlot = selected.findIndex((candidate) => !isWater(candidate.surface));
  const hotspots = selected.map((candidate, slot) => {
    const form = selectWildsHabitatForm(candidate.surface, seededUnit(regionX, regionZ, seed ^ (candidate.index + 8_003)), { climbing: candidate.mountainWorldY !== undefined });
    const habitatCover = coverForHabitat(form.habitat, form.positionSeed);
    const cover = projectedCover(habitatCover, candidate.surface);
    const placement = projectWildsLayeredEncounter({
      regionX,
      regionZ,
      slot,
      position: candidate.position,
      surface: candidate.surface,
      shoreReachable: isWater(candidate.surface) && candidate.shoreReachable,
      bootstrapAerial: candidate.mountainWorldY === undefined && slot === firstLandSlot,
      groundWorldY: candidate.mountainWorldY
    });
    return Object.freeze({
      id: `hotspot:${key}:${slot}:${form.familyId}`,
      familyId: form.familyId,
      formId: form.id,
      regionX,
      regionZ,
      position: candidate.position,
      cover,
      shoreReachable: isWater(candidate.surface) && candidate.shoreReachable,
      hitRadius: HOTSPOT_HIT_RADIUS,
      hintRadius: 4.5 as const,
      placement,
      ...placement
    });
  });
  regionsBuilt += 1;
  return Object.freeze(hotspots);
}

export function hotspotsForRegion(regionX: number, regionZ: number, origin?: WorldPoint["origin"]): readonly HiddenHotspot[] {
  const key = worldGridKey(regionX, regionZ, ENCOUNTER_REGION_SIZE, origin);
  const cached = regionCache.get(key);
  if (cached) return cached;
  // Generate in the cell's own frame even when scanned across a seam.
  const [x, z] = key.split(":");
  const cell = gridPoint(x, z, ENCOUNTER_REGION_SIZE);
  if (!cell) return [];
  const projection = buildRegionProjection(key, cell.x, cell.z, cell.origin);
  regionCache.set(key, projection);
  while (regionCache.size > MAX_REGION_CACHE_SIZE) {
    const oldest = regionCache.keys().next().value as string | undefined;
    if (oldest === undefined) break;
    regionCache.delete(oldest);
  }
  return projection;
}

export function wildsHotspotRegionCacheSize() {
  return regionCache.size;
}

export function wildsHotspotProjectionDiagnostics() {
  return Object.freeze({ regionsBuilt, terrainSamples });
}

export function nearbyHiddenHotspots(player: WorldPoint): HiddenHotspot[] {
  const regionX = Math.floor(player.x / ENCOUNTER_REGION_SIZE);
  const regionZ = Math.floor(player.z / ENCOUNTER_REGION_SIZE);
  const hotspots: HiddenHotspot[] = [];
  for (let dz = -1; dz <= 1; dz += 1) {
    for (let dx = -1; dx <= 1; dx += 1) hotspots.push(...hotspotsForRegion(regionX + dx, regionZ + dz, player.origin));
  }
  return hotspots
    .map(hotspot => ({ hotspot, distance: worldDistance(hotspot.position, player) }))
    .sort((left, right) => left.distance - right.distance)
    .slice(0, MAX_NEARBY_HOTSPOTS).map(row => row.hotspot);
}

// Family and layer names can change on older cards. Match the full region
// and slot, without parsing every held ID into temporary arrays on each scan.
function wasHotspotCaptured(hotspotId: string, capturedHotspotIds: readonly string[]) {
  const slot = hotspotId.match(/^hotspot:-?\d+:-?\d+:\d+(?=:|$)/)?.[0];
  if (!slot) return capturedHotspotIds.includes(hotspotId);
  const prefix = slot + ":";
  return capturedHotspotIds.some(id => id === slot || id.startsWith(prefix));
}

export function searchHiddenHotspots(
  hotspots: readonly HiddenHotspot[],
  point: WorldPoint,
  capturedHotspotIds: readonly string[],
  context?: WildsEncounterSearchContext,
  guide?: () => boolean
): HotspotSearchResult {
  let guided: boolean | undefined;
  let closest: { hotspot: HiddenHotspot; distance: number } | undefined;
  for (const hotspot of hotspots) {
    if (context && !wildsEncounterIsInteractable(hotspot, context)) continue;
    const distance = worldDistance(hotspot.position, point);
    if (!Number.isFinite(distance) || distance > 8 || (closest && closest.distance <= distance)) continue;
    // A tap on a known den can recall its occupant. A clue nearby must
    // lead to a living encounter, even when an old den is closer.
    if (distance > hotspot.hitRadius) {
      if (distance > hotspot.hintRadius && (context?.layer !== "ground" || hotspot.layer !== "ground"
        || !(guided ??= guide?.() ?? false) || !highlandHabitat(hotspot.position))) continue;
      if (wasHotspotCaptured(hotspot.id, capturedHotspotIds)) continue;
    }
    closest = { hotspot, distance };
  }
  if (!closest) return { kind: "empty" };
  if (closest.distance <= closest.hotspot.hitRadius) {
    return wasHotspotCaptured(closest.hotspot.id, capturedHotspotIds)
      ? { kind: "captured", ...closest }
      : { kind: "hit", ...closest };
  }
  const local = projectWorldPoint(closest.hotspot.position, point.origin)!;
  const magnitude = Math.max(closest.distance, Number.EPSILON);
  return {
    kind: "near_miss",
    ...closest,
    direction: {
      x: (local.x - point.x) / magnitude,
      z: (local.z - point.z) / magnitude
    }
  };
}
