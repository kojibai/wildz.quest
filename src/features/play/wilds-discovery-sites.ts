import { wildsRidgeCellVisible } from "./wilds-discovery-site-visuals";
import { surfaceHeight } from "./wilds-cave-floor";
import {gridCacheKey,gridPoint,worldGridKey,sameOrigin,type WorldPoint} from "./wilds-world-frame";
import {frameShape,frameHeight} from "./wilds-addressed-terrain";
import { NUMERIC_SPAN } from "./wilds-world-address";
import { caveDirections, wildsCaveExteriorSolids } from "./wilds-cave-exterior";
import { sampleWildsTerrain, WILDS_LANDMARK_LEVEL_APRON } from "./wilds-terrain-authority";
import { WAYFINDER_HOLLOW } from "./wilds-settlements";
import type { WildsTraversalCapability } from "./wilds-traversal-capabilities";
import type { WildsClimbLedge } from './wilds-ledge-traversal';
import { isWildsWaterfallCrossing, projectWildsWaterfallCrossing } from './wilds-waterfall-crossing';
import { projectWildsRegionClimbingLandmark, type WildsClimbingLandmark } from './wilds-climbing-landmarks';
import { wildsShowcaseBuildingsForNeighborhood, type WildsBuildingShowcase } from './wilds-building-showcases';

export const WILDS_DISCOVERY_SITE_VERSION = "wildz.discovery-site.v1" as const;
export const WILDS_DISCOVERY_SITE_REGION_SIZE = 128;

const SITES_PER_REGION = 4;
const MAX_REGION_CACHE_SIZE = 96;
const MAX_NEIGHBORHOOD_CACHE_SIZE = 48;
const WILDS_SITE_WORLD_LIMIT = NUMERIC_SPAN;
const MIN_SITE_REGION = Math.floor(-WILDS_SITE_WORLD_LIMIT / WILDS_DISCOVERY_SITE_REGION_SIZE);
const MAX_SITE_REGION = Math.ceil(WILDS_SITE_WORLD_LIMIT / WILDS_DISCOVERY_SITE_REGION_SIZE) - 1;
const SURFACE_INDEX_CELL_SIZE = 16;
const EMPTY_INDEX_VALUES = Object.freeze([]) as readonly never[];

export type WildsDiscoverySiteFamily =
  | "cave"
  | "mountain-pass"
  | "hidden-valley"
  | "canyon"
  | "submerged-grotto"
  | "reef"
  | "trench"
  | "ruin"
  | "canopy-route"
  | "spring"
  | "cavern"
  | "sky-island";

export type WildsDiscoveryRouteRequirement =
  | WildsTraversalCapability
  | "light"
  | "track"
  | "break"
  | "burrow"
  | "current"
  | "pressure"
  | "balance"
  | "cold"
  | "storm-anchor";

type Point3 = Readonly<{ x: number; y: number; z: number }>;

export type WildsDiscoverySiteProjection = Readonly<{
  origin?: WorldPoint["origin"];
  version: typeof WILDS_DISCOVERY_SITE_VERSION;
  key: string;
  regionX: number;
  regionZ: number;
  slot: number;
  crossing?: true;
  family: WildsDiscoverySiteFamily;
  entrance: Point3 & Readonly<{ radius: number; layer: "ground" | "water" | "air" }>;
  collisionEnvelope: Readonly<{ center: Point3; halfExtents: Point3 }>;
  routes: readonly Readonly<{
    id: string;
    safe: boolean;
    requirements: readonly WildsDiscoveryRouteRequirement[];
    rewardTier: 0 | 1 | 2 | 3;
    points: readonly Point3[];
  }>[];
  habitat: Readonly<{ layer: "ground" | "surface" | "water-column" | "seabed" | "air"; biome: string }>;
  mountain: Readonly<{
    scaleClass: "hill" | "mountain" | "massif";
    summitY: number;
    visibleFromGround: true;
    visibleDuringFlight: true;
    overflight: Readonly<{ lift: number; endurance: number; control: number; weatherTolerance: number }>;
  }> | null;
  waterfall: Readonly<{
    source: Point3;
    lip: Point3;
    flowPath: readonly Point3[];
    pool: Point3;
    mistRadius: number;
    current: number;
    hiddenEntrance: Point3 | null;
  }> | null;
  interior: Readonly<{
    kind: "none" | "cave";
    scaleClass: "none" | "shelter" | "cavern" | "underground-world";
    chambers: readonly Readonly<{ id: string; center: Point3; radius: number }>[];
    exits: readonly Point3[];
    streamRadius: number;
  }>;
}>;

export type WildsDiscoverySiteApproach = Readonly<{
  siteKey: string;
  lod: "distant" | "approach" | "interior";
  visible: true;
  physical: boolean;
  interiorAdmitted: boolean;
  entrance: WildsDiscoverySiteProjection["entrance"];
  collisionEnvelope: WildsDiscoverySiteProjection["collisionEnvelope"];
}>;

export type WildsSiteSurface = Readonly<{
  id: string;
  siteKey: string;
  spaceId: string;
  kind: "terrain-overlay" | "interior-floor" | "crossing-floor";
  center: Point3;
  halfExtents: Point3;
  flooded: boolean;
  /** Construction-derived footing orientation; authored site floors omit it. */
  yaw?: number;
}>;

export type WildsMountainFieldNode = Readonly<{ x: number; z: number; baseY: number; topY: number }>;
export type WildsMountainField = Readonly<{
  id: string;
  siteKey: string;
  spaceId: "wildz.space.outer.v1";
  center: Point3;
  halfExtents: Point3;
  columns: number;
  rows: number;
  nodes: readonly WildsMountainFieldNode[];
  spillway?: WildsDiscoverySiteProjection["waterfall"];
}>;

export type WildsDiscoveryPhysicalNeighborhood = Readonly<{
  sceneryClearance?: readonly import('./wilds-build-scenery').WildsBuildSceneryFootprint[];
  climbLedges?: readonly WildsClimbLedge[];
  climbingLandmarks?: readonly WildsClimbingLandmark[];
  buildingShowcases?: readonly WildsBuildingShowcase[];
  version: "wildz.site-physical-neighborhood.v1";
  origin?: WorldPoint["origin"];
  regionX: number;
  regionZ: number;
  sites: readonly WildsDiscoverySiteProjection[];
  surfaces: readonly WildsSiteSurface[];
  solids: readonly Readonly<{ id: string; siteKey: string; spaceId: string; center: Point3; halfExtents: Point3; kind?: "mountain-envelope" | "fixture" }>[];
  mountainFields: readonly WildsMountainField[];
  ceilings: readonly Readonly<{ id: string; siteKey: string; spaceId: string; center: Point3; halfExtents: Point3 }>[];
  portals: readonly Readonly<{ id: string; siteKey: string; position: Point3; fromSpaceId: "wildz.space.outer.v1"; toSpaceId: string;
    threshold?: Point3; turns?: number;
    requiresSubmersion?: boolean;
    returnPassage?: Readonly<{ position: Point3; destination: Point3; surfaceId: string }>;
    emergencyLanding?: Point3; }>[];
  waterVolumes: readonly Readonly<{
    id: string;
    siteKey: string;
    spaceId: string;
    kind: "waterfall" | "pool" | "flooded-interior";
    center: Point3;
    halfExtents: Point3;
    source: Point3;
    lip: Point3;
    flowPath: readonly Point3[];
    pool: Point3;
    current: number;
  }>[];
  encounterVolumes: readonly Readonly<{
    id: string;
    siteKey: string;
    spaceId: string;
    layer: "ground" | "surface" | "water-column" | "seabed" | "air";
    center: Point3;
    halfExtents: Point3;
  }>[];
}>;

export type WildsSiteSpaceState = Readonly<{
  version: "wildz.site-space-state.v1";
  spaceId: string;
  siteKey: string | null;
  surfaceId: string | null;
  position: Point3;
  flooded: boolean;
}>;

const regionCache = new Map<string, readonly WildsDiscoverySiteProjection[]>();
const neighborhoodCache = new Map<string, readonly WildsDiscoverySiteProjection[]>();
const physicalNeighborhoodCache = new Map<string, WildsDiscoveryPhysicalNeighborhood>();
const originalPhysicalNeighborhoodCache = new Map<string, WildsDiscoveryPhysicalNeighborhood>();
let originalFernveilSite: WildsDiscoverySiteProjection | undefined;
type PhysicalIndex = Readonly<{
  surfaces: Map<string, Map<number, Map<number, readonly WildsSiteSurface[]>>>;
  ceilings: Map<string, Map<number, Map<number, readonly WildsDiscoveryPhysicalNeighborhood["ceilings"][number][]>>>;
}>;
const physicalIndexes = new WeakMap<WildsDiscoveryPhysicalNeighborhood, PhysicalIndex>();
let regionsBuilt = 0;
let neighborhoodsBuilt = 0;
let physicalNeighborhoodsBuilt = 0;
let surfaceIndexesBuilt = 0;
let terrainSamples = 0;

function quantize(value: number) {
  return Math.round(value * 1_000_000) / 1_000_000;
}

export function wildsMountainFieldValue(
  field: WildsMountainField,
  x: number,
  z: number,
  key: "baseY" | "topY",
  displayedOnly = false
) {
  const minX = field.center.x - field.halfExtents.x;
  const minZ = field.center.z - field.halfExtents.z;
  const width = field.halfExtents.x * 2;
  const depth = field.halfExtents.z * 2;
  if (x < minX || x > minX + width || z < minZ || z > minZ + depth) return Number.NaN;
  const gridX = width === 0 ? 0 : (x - minX) / width * (field.columns - 1);
  const gridZ = depth === 0 ? 0 : (z - minZ) / depth * (field.rows - 1);
  const column = Math.min(field.columns - 2, Math.max(0, Math.floor(gridX)));
  const row = Math.min(field.rows - 2, Math.max(0, Math.floor(gridZ)));
  if (displayedOnly && !wildsRidgeCellVisible(field, row * field.columns + column)) return NaN;
  const amountX = Math.min(1, Math.max(0, gridX - column));
  const amountZ = Math.min(1, Math.max(0, gridZ - row));
  const northwest = field.nodes[row * field.columns + column]![key];
  const northeast = field.nodes[row * field.columns + column + 1]![key];
  const southwest = field.nodes[(row + 1) * field.columns + column]![key];
  const southeast = field.nodes[(row + 1) * field.columns + column + 1]![key];
  return quantize(amountX + amountZ <= 1
    ? northwest + (northeast - northwest) * amountX + (southwest - northwest) * amountZ
    : southeast + (southwest - southeast) * (1 - amountX) + (northeast - southeast) * (1 - amountZ));
}

function assertedInteger(value: number, name: string) {
  if (!Number.isSafeInteger(value)) throw new Error(`wilds_discovery_site_${name}_invalid`);
  return BigInt(value);
}

function assertedRegion(value: number, name: "region_x" | "region_z") {
  assertedInteger(value, name);
  if (value < MIN_SITE_REGION || value > MAX_SITE_REGION) throw new Error(`wilds_discovery_site_${name}_invalid`);
}

function siteSeed(regionX: number, regionZ: number, slot: number) {
  return assertedInteger(regionX, "region_x") * 0x9e3779b185ebca87n
    ^ assertedInteger(regionZ, "region_z") * 0xc2b2ae3d27d4eb4fn
    ^ assertedInteger(slot, "slot") * 0x165667b19e3779f9n;
}

function hash64(regionX: number, regionZ: number, slot: number, salt: number) {
  return siteNoise(siteSeed(regionX, regionZ, slot), salt);
}

function siteNoise(seed: bigint, salt: number) {
  let value = BigInt.asUintN(64, seed ^ BigInt(salt) * 0x85ebca77c2b2ae63n);
  value ^= value >> 30n;
  value = BigInt.asUintN(64, value * 0xbf58476d1ce4e5b9n);
  value ^= value >> 27n;
  value = BigInt.asUintN(64, value * 0x94d049bb133111ebn);
  value ^= value >> 31n;
  return BigInt.asUintN(64, value);
}

function hashUnit(regionX: number, regionZ: number, slot: number, salt: number) {
  return Number(hash64(regionX, regionZ, slot, salt) >> 11n) / 9_007_199_254_740_992;
}

export function wildsDiscoverySiteRegionForPosition(position: Readonly<{ x: number; z: number }>) {
  const maximumPlayable = WILDS_SITE_WORLD_LIMIT - .000001;
  const x = Number.isFinite(position.x) ? Math.max(-WILDS_SITE_WORLD_LIMIT, Math.min(maximumPlayable, position.x)) : 0;
  const z = Number.isFinite(position.z) ? Math.max(-WILDS_SITE_WORLD_LIMIT, Math.min(maximumPlayable, position.z)) : 0;
  return Object.freeze({
    x: Math.floor(x / WILDS_DISCOVERY_SITE_REGION_SIZE),
    z: Math.floor(z / WILDS_DISCOVERY_SITE_REGION_SIZE)
  });
}

export function isCanonicalWildsDiscoverySiteKey(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const match = value.match(/^wildz\.site\.v1:(-?\d+):(-?\d+):(\d+):([a-f0-9]{16})$/);
  if (!match) return false;
  const cell = gridPoint(match[1],match[2],WILDS_DISCOVERY_SITE_REGION_SIZE);
  if (!cell) return false;
  const regionX = cell.origin ? Number(BigInt.asIntN(52,BigInt(match[1]))) : cell.x;
  const regionZ = cell.origin ? Number(BigInt.asIntN(52,BigInt(match[2]))) : cell.z;
  const slot = Number(match[3]);
  if (!Number.isSafeInteger(slot) || slot < 0 || slot >= SITES_PER_REGION) return false;
  return match[4] === hash64(regionX, regionZ, slot, 23).toString(16).padStart(16, "0");
}

function freezePoint(x: number, y: number, z: number): Point3 {
  return Object.freeze({ x: quantize(x), y: quantize(y), z: quantize(z) });
}

function siteFamily(slot: number, surface: ReturnType<typeof sampleWildsTerrain>["surface"], lane: number): WildsDiscoverySiteFamily {
  if (slot === 0) return "mountain-pass";
  if (slot === 1) return lane < .5 ? "cave" : "cavern";
  if (slot === 3) return lane < .36 ? "sky-island" : lane < .68 ? "canopy-route" : "ruin";
  if (surface === "deep-water") return lane < .34 ? "trench" : lane < .67 ? "reef" : "submerged-grotto";
  if (surface === "shallow-water") return lane < .5 ? "spring" : "reef";
  return lane < .25 ? "hidden-valley" : lane < .5 ? "canyon" : lane < .75 ? "spring" : "ruin";
}

function mountainFor(regionX: number, regionZ: number, slot: number, entrance: Point3) {
  if (slot !== 0 && slot !== 1) return null;
  const lane = slot === 1 ? 0 : hashUnit(regionX, regionZ, slot, 101);
  const scaleClass = lane < 1 / 3 ? "hill" as const : lane < 2 / 3 ? "mountain" as const : "massif" as const;
  const rise = scaleClass === "hill" ? 4.2 : scaleClass === "mountain" ? 10 : 14.5;
  const threshold = scaleClass === "hill" ? 24 : scaleClass === "mountain" ? 55 : 86;
  return Object.freeze({
    scaleClass,
    summitY: quantize(entrance.y + rise),
    visibleFromGround: true as const,
    visibleDuringFlight: true as const,
    overflight: Object.freeze({
      lift: threshold,
      endurance: threshold - 8,
      control: threshold - 12,
      weatherTolerance: scaleClass === "massif" ? 78 : scaleClass === "mountain" ? 42 : 18
    })
  });
}

function waterfallFor(regionX: number, regionZ: number, slot: number, entrance: Point3, summitY: number | null) {
  if (slot !== 0 || hashUnit(regionX, regionZ, slot, 107) >= .42 || summitY === null) return null;
  const source = freezePoint(entrance.x, summitY - 2, entrance.z + 1.6);
  const lip = freezePoint(entrance.x, (source.y + entrance.y) / 2, entrance.z + .8);
  const pool = freezePoint(entrance.x, entrance.y - .18, entrance.z);
  return Object.freeze({
    source,
    lip,
    flowPath: Object.freeze([source, lip, pool]),
    pool,
    mistRadius: 4.5,
    current: quantize(.35 + hashUnit(regionX, regionZ, slot, 109) * .55),
    hiddenEntrance: hashUnit(regionX, regionZ, slot, 113) < .5 ? freezePoint(pool.x + 2.5, pool.y - .35, pool.z - .55) : null
  });
}

function interiorFor(
  regionX: number,
  regionZ: number,
  slot: number,
  entrance: Point3,
  family: WildsDiscoverySiteFamily,
  hiddenWaterfallEntrance: boolean
) {
  if (slot !== 1 && family !== "submerged-grotto" && !hiddenWaterfallEntrance) return Object.freeze({
    kind: "none" as const,
    scaleClass: "none" as const,
    chambers: Object.freeze([]),
    exits: Object.freeze([entrance]),
    streamRadius: 0
  });
  const lane = hashUnit(regionX, regionZ, slot, 127);
  const scaleClass = family === "submerged-grotto" || hiddenWaterfallEntrance ? "cavern" as const
    : lane < 1 / 3 ? "shelter" as const : lane < 2 / 3 ? "cavern" as const : "underground-world" as const;
  const chamberCount = scaleClass === "shelter" ? 1 : scaleClass === "cavern" ? 4 : 10;
  const chambers = Array.from({ length: chamberCount }, (_, index) => Object.freeze({
    id: `chamber:${index}`,
    center: freezePoint(entrance.x + index * 4.2 + 3, entrance.y - Math.min(index * .45, 4), entrance.z + (index % 2 === 0 ? 2.4 : -2.4)),
    radius: quantize(2.2 + hashUnit(regionX, regionZ, slot, 211 + index) * 2.8)
  }));
  const final = chambers.at(-1)!.center;
  const exits = scaleClass === "underground-world"
    ? Object.freeze([entrance, freezePoint(final.x + 3, final.y + 1, final.z)])
    : Object.freeze([entrance]);
  return Object.freeze({
    kind: "cave" as const,
    scaleClass,
    chambers: Object.freeze(chambers),
    exits,
    streamRadius: scaleClass === "shelter" ? 18 : scaleClass === "cavern" ? 42 : 86
  });
}

function buildSite(regionX: number, regionZ: number, slot: number, includeTraversal = true, origin?: WorldPoint["origin"]): WildsDiscoverySiteProjection {
  const cell = worldGridKey(regionX,regionZ,WILDS_DISCOVERY_SITE_REGION_SIZE,origin);
  // Shape variation is bounded. Persistent identity always uses every digit.
  const [sx,sz] = origin ? cell.split(":").map(n=>Number(BigInt.asIntN(52,BigInt(n)))) : [regionX,regionZ];
  const quadrantX = slot % 2;
  const quadrantZ = Math.floor(slot / 2);
  const laneX = (quadrantX === 0 ? .25 : .75) + (hashUnit(sx, sz, slot, 11) - .5) * .12;
  const laneZ = (quadrantZ === 0 ? .25 : .75) + (hashUnit(sx, sz, slot, 13) - .5) * .12;
  const x = regionX * WILDS_DISCOVERY_SITE_REGION_SIZE + laneX * WILDS_DISCOVERY_SITE_REGION_SIZE;
  const z = regionZ * WILDS_DISCOVERY_SITE_REGION_SIZE + laneZ * WILDS_DISCOVERY_SITE_REGION_SIZE;
  const terrain = sampleWildsTerrain(x,z,origin ? frameShape(x,z,origin) : undefined);
  terrainSamples += 1;
  const family = siteFamily(slot, terrain.surface, hashUnit(sx, sz, slot, 17));
  const layer = family === "sky-island" ? "air" as const
    : family === "reef" || family === "trench" || family === "submerged-grotto" ? "water" as const
    : "ground" as const;
  const entranceY = layer === "air" ? terrain.elevation + 12 : terrain.elevation;
  const entrance = Object.freeze({ ...freezePoint(x, entranceY, z), radius: layer === "air" ? 4.5 : 2.2, layer });
  const mountain = mountainFor(sx, sz, slot, entrance);
  const key = `wildz.site.v1:${cell}:${slot}:${hash64(sx, sz, slot, 23).toString(16).padStart(16, "0")}`;
  const crossing = includeTraversal && !origin && isWildsWaterfallCrossing({ regionX, regionZ, slot }) ? projectWildsWaterfallCrossing({ key, entrance }) : null;
  const waterfall = crossing?.waterfall ?? waterfallFor(sx, sz, slot, entrance, mountain?.summitY ?? null);
  const interiorAnchor = waterfall?.hiddenEntrance ?? entrance;
  const interior = crossing ? Object.freeze({ kind: 'cave' as const, scaleClass: 'cavern' as const, streamRadius: 18,
    chambers: Object.freeze([Object.freeze({id: 'chamber:pool', center: crossing.lowerPortal, radius: 2.5}),
      Object.freeze({id: 'chamber:shelf', center: crossing.caveExit, radius: 1.55})]),
    exits: Object.freeze([crossing.lowerPortal, crossing.halfShelf]) })
    : interiorFor(sx, sz, slot, interiorAnchor, family, waterfall?.hiddenEntrance !== null && waterfall !== null);
  const ordinaryStart = freezePoint(entrance.x, entrance.y, entrance.z + (slot === 1 ? 6 : -6));
  const ordinaryEnd = freezePoint(entrance.x, entrance.y + (mountain ? 1.5 : 0), entrance.z + 5);
  const requirement: WildsDiscoveryRouteRequirement = layer === "water" ? "swim" : layer === "air" ? "glide" : mountain ? "climb" : "track";
  const routes = Object.freeze([
    Object.freeze({
      id: `site-route:${cell}:${slot}:ordinary`,
      safe: true,
      requirements: Object.freeze([]) as readonly WildsDiscoveryRouteRequirement[],
      rewardTier: 0 as const,
      points: Object.freeze(crossing ? [crossing.approach, crossing.lookout] : [ordinaryStart, entrance, ordinaryEnd])
    }),
    Object.freeze({
      id: `site-route:${cell}:${slot}:ability`,
      safe: false,
      requirements: Object.freeze([requirement]),
      rewardTier: mountain?.scaleClass === "massif" ? 3 as const : 2 as const,
      points: Object.freeze(crossing ? crossing.ledges.filter(ledge => !ledge.vault).map(ledge => freezePoint(ledge.x, ledge.y, ledge.z))
        : [entrance, freezePoint(entrance.x + 2, mountain?.summitY ?? entrance.y + 4, entrance.z - 3)])
    }),
    ...(crossing ? [Object.freeze({ id: `site-route:${cell}:${slot}:pool`, safe: false,
      requirements: Object.freeze(['swim' as const]), rewardTier: 2 as const, points: Object.freeze([crossing.lowerPortal, crossing.halfShelf]) })] : [])
  ]);
  const extent = mountain?.scaleClass === "massif" ? 46 : mountain?.scaleClass === "mountain" ? 28 : 14;
  return Object.freeze({
    version: WILDS_DISCOVERY_SITE_VERSION,
    key,
    ...(origin ? {origin} : {}),
    regionX,
    regionZ,
    slot,
    ...(crossing ? { crossing: true as const } : {}),
    family,
    entrance,
    collisionEnvelope: Object.freeze({
      center: freezePoint(entrance.x, entrance.y + extent / 2, entrance.z),
      halfExtents: freezePoint(extent, Math.max(2, extent / 2), extent)
    }),
    routes,
    habitat: Object.freeze({
      layer: layer === "air" ? "air" as const : layer === "water" ? (terrain.surface === "deep-water" ? "seabed" as const : "surface" as const) : "ground" as const,
      biome: terrain.regionId
    }),
    mountain,
    waterfall,
    interior
  });
}

function trimCache<T>(cache: Map<string, T>, limit: number) {
  while (cache.size > limit) {
    const oldest = cache.keys().next().value as string | undefined;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

function addBoxToIndex<T extends { spaceId: string; center: Point3; halfExtents: Point3 }>(
  index: Map<string, Map<number, Map<number, T[]>>>,
  value: T
) {
  let space = index.get(value.spaceId);
  if (!space) {
    space = new Map();
    index.set(value.spaceId, space);
  }
  const minX = Math.floor((value.center.x - value.halfExtents.x) / SURFACE_INDEX_CELL_SIZE);
  const maxX = Math.floor((value.center.x + value.halfExtents.x) / SURFACE_INDEX_CELL_SIZE);
  const minZ = Math.floor((value.center.z - value.halfExtents.z) / SURFACE_INDEX_CELL_SIZE);
  const maxZ = Math.floor((value.center.z + value.halfExtents.z) / SURFACE_INDEX_CELL_SIZE);
  for (let cellX = minX; cellX <= maxX; cellX += 1) {
    let column = space.get(cellX);
    if (!column) {
      column = new Map();
      space.set(cellX, column);
    }
    for (let cellZ = minZ; cellZ <= maxZ; cellZ += 1) {
      const bucket = column.get(cellZ);
      if (bucket) bucket.push(value);
      else column.set(cellZ, [value]);
    }
  }
}

function buildPhysicalIndex(physical: WildsDiscoveryPhysicalNeighborhood) {
  const surfaces = new Map<string, Map<number, Map<number, WildsSiteSurface[]>>>();
  const ceilings = new Map<string, Map<number, Map<number, Array<WildsDiscoveryPhysicalNeighborhood["ceilings"][number]>>>>();
  for (const surface of physical.surfaces) addBoxToIndex(surfaces, surface);
  for (const ceiling of physical.ceilings) addBoxToIndex(ceilings, ceiling);
  physicalIndexes.set(physical, { surfaces, ceilings });
  surfaceIndexesBuilt += 1;
}

function indexedValues<T>(
  index: Map<string, Map<number, Map<number, readonly T[]>>>,
  spaceId: string,
  x: number,
  z: number
): readonly T[] | undefined {
  return index.get(spaceId)
    ?.get(Math.floor(x / SURFACE_INDEX_CELL_SIZE))
    ?.get(Math.floor(z / SURFACE_INDEX_CELL_SIZE));
}

export function wildsDiscoverySitesForRegion(regionX: number, regionZ: number, origin?:WorldPoint["origin"]): readonly WildsDiscoverySiteProjection[] {
  assertedRegion(regionX, "region_x");
  assertedRegion(regionZ, "region_z");
  const key = gridCacheKey(regionX,regionZ,origin);
  const cached = regionCache.get(key);
  if (cached) return cached;
  const retained: Array<WildsDiscoverySiteProjection | undefined> = Array.from({ length: SITES_PER_REGION });
  for (const physical of physicalNeighborhoodCache.values()) {
    for (const site of physical.sites) {
      if (site.regionX === regionX && site.regionZ === regionZ && sameOrigin(site.origin,origin)) retained[site.slot] = site;
    }
  }
  if (retained.every((site): site is WildsDiscoverySiteProjection => site !== undefined)) {
    const sites = Object.freeze(retained);
    regionCache.set(key, sites);
    trimCache(regionCache, MAX_REGION_CACHE_SIZE);
    return sites;
  }
  const sites = Object.freeze(Array.from({ length: SITES_PER_REGION }, (_, slot) => buildSite(regionX, regionZ, slot,true,origin)));
  regionsBuilt += 1;
  regionCache.set(key, sites);
  trimCache(regionCache, MAX_REGION_CACHE_SIZE);
  return sites;
}

export function admitWildsDiscoveryNeighborhood(regionX: number, regionZ: number, origin?:WorldPoint["origin"]): readonly WildsDiscoverySiteProjection[] {
  assertedRegion(regionX, "region_x");
  assertedRegion(regionZ, "region_z");
  const key = gridCacheKey(regionX,regionZ,origin);
  const cached = neighborhoodCache.get(key);
  if (cached) return cached;
  const sites: WildsDiscoverySiteProjection[] = [];
  for (let dz = -1; dz <= 1; dz += 1) {
    const admittedRegionZ = regionZ + dz;
    if (admittedRegionZ < MIN_SITE_REGION || admittedRegionZ > MAX_SITE_REGION) continue;
    for (let dx = -1; dx <= 1; dx += 1) {
      const admittedRegionX = regionX + dx;
      if (admittedRegionX < MIN_SITE_REGION || admittedRegionX > MAX_SITE_REGION) continue;
      sites.push(...wildsDiscoverySitesForRegion(admittedRegionX, admittedRegionZ,origin));
    }
  }
  const admitted = Object.freeze(sites);
  neighborhoodsBuilt += 1;
  neighborhoodCache.set(key, admitted);
  trimCache(neighborhoodCache, MAX_NEIGHBORHOOD_CACHE_SIZE);
  return admitted;
}

function outerSpaceId() {
  return "wildz.space.outer.v1" as const;
}

function interiorSpaceId(siteKey: string) {
  return `wildz.space.v1:${siteKey}:interior`;
}

// Keep ridge bounds cheap to query. The sampled field is shared by encounter
// placement and the full physical neighborhood once either actually needs it.
type MountainRidge = {
  side: number;
  radius: number;
  halfX: number;
  halfZ: number;
  centerX: number;
  centerZ: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  field?: WildsMountainField;
  original?: WildsMountainField;
};
const mountainRidgesBySite = new WeakMap<WildsDiscoverySiteProjection, readonly MountainRidge[]>();

function mountainRidgesForSite(site: WildsDiscoverySiteProjection): readonly MountainRidge[] {
  if (!site.mountain) return EMPTY_INDEX_VALUES;
  const cached = mountainRidgesBySite.get(site);
  if (cached) return cached;
  const radius = site.mountain.scaleClass === "massif" ? 46 : site.mountain.scaleClass === "mountain" ? 28 : 14;
  const halfX = radius * .82;
  const halfZ = radius * .82;
  const centerZ = site.entrance.z - (site.slot === 1 ? halfZ : 0);
  const ridges = (site.slot === 1 ? [1] : [-1, 1]).map(side => {
    const centerX = site.slot === 1 ? site.entrance.x : site.entrance.x + side * radius * .78;
    const minX = quantize(centerX) - quantize(halfX);
    const minZ = quantize(centerZ) - quantize(halfZ);
    return { side, radius, halfX, halfZ, centerX, centerZ, minX, minZ,
      maxX: minX + quantize(halfX) * 2, maxZ: minZ + quantize(halfZ) * 2 };
  });
  mountainRidgesBySite.set(site, ridges);
  return ridges;
}

function readMountainField(site: WildsDiscoverySiteProjection, ridge: MountainRidge, traversal = true): WildsMountainField {
  const cacheKey = traversal ? "field" : "original";
  if (ridge[cacheKey]) return ridge[cacheKey];
  const mountain = site.mountain!;
  const { side, halfX, halfZ, centerX, centerZ } = ridge;
  const columns = 11;
  const rows = 11;
  const height = mountain.summitY - site.entrance.y;
  const passWidth = mountain.scaleClass === "massif" ? 16 : mountain.scaleClass === "mountain" ? 10 : 5;
  // Wayfinder's buildings and paths sit on the authored level apron. Limit
  // the added grade at its edge without moving the ridge or the settlement.
  const town = WAYFINDER_HOLLOW.position;
  const apron = WAYFINDER_HOLLOW.radius + WILDS_LANDMARK_LEVEL_APRON;
  const nearTown = Math.abs(centerX - town.x) <= halfX + apron && Math.abs(centerZ - town.z) <= halfZ + apron;
  const [sx,sz] = site.origin ? site.key.split(":").slice(1,3).map(n=>Number(BigInt.asIntN(52,BigInt(n)))) : [site.regionX,site.regionZ];
  const nodes: WildsMountainFieldNode[] = [];
  // A broad high meadow or a narrower saddle on one flank. Elevations are
  // absolute across each bench, so a rolling valley doesn't ripple through it.
  const relief = traversal && !nearTown && !site.crossing && site.slot === 0;
  const seed = Number.parseInt(site.key.slice(-8), 16) ^ (side < 0 ? 0x7da1039d : 0);
  const spring = traversal && !site.crossing && site.waterfall && (seed & 1) === 1 ? site.waterfall : null;
  const highland = relief && mountain.scaleClass !== "hill" && (seed & 2) !== 0;
  const width = highland ? 4 : 1 + ((seed >>> 2) & 1);
  const depth = highland ? 2 + ((seed >>> 3) & 1) : 1 + ((seed >>> 3) % 3);
  const offset = ((seed >>> 6) % 3) - 1;
  const benchY = site.entrance.y + height * ((highland ? .63 : .51) + .14 * ((seed >>> 8) & 255) / 255);
  const grade = halfX / 5 * .79;
  // The complete grid shares its site and the same eleven columns.
  const noiseSeed = siteSeed(sx, sz, site.slot);
  const gridX = Array.from({ length: columns }, (_, column) => {
    const x = quantize(centerX - halfX + (column / (columns - 1)) * halfX * 2);
    const passAmount = Math.min(1, Math.abs(x - site.entrance.x) / passWidth);
    const valley = site.slot === 1 ? 1 : passAmount * passAmount * (3 - 2 * passAmount);
    return { x, normalizedX: (x - centerX) / halfX, valley };
  });
  for (let row = 0; row < rows; row += 1) {
    const zAmount = row / (rows - 1);
    const z = quantize(centerZ - halfZ + zAmount * halfZ * 2);
    const normalizedZ = (z - centerZ) / halfZ;
    for (let column = 0; column < columns; column += 1) {
      const { x, normalizedX, valley } = gridX[column]!;
      // Ridge nodes only consume height. The full shape would also sample
      // four neighbours and classify a surface that the ridge replaces.
      const baseY = frameHeight(x, z, site.origin);
      terrainSamples += 1;
      const radial = Math.hypot(normalizedX, normalizedZ);
      if (radial >= 1 || valley === 0) {
        const ground = quantize(baseY);
        nodes.push({ x, z, baseY: ground, topY: ground });
        continue;
      }
      const edge = Math.max(0, 1 - radial);
      const rounded = edge * edge * (3 - 2 * edge);
      const noise = siteNoise(noiseSeed, 401 + row * columns + column + (side < 0 ? 0 : 997));
      const shoulder = .9 + Number(noise >> 11n) / 9_007_199_254_740_992 * .1;
      const fernveil = site.crossing && side === 1 ? Math.min(1, Math.max(0,
        Math.hypot(x - site.entrance.x - 5, z - site.entrance.z + 2) / 22 - .65) / .5) : 1;
      const profile = rounded * valley * shoulder * fernveil;
      const rise = height * profile;
      const topY = baseY + (nearTown
        ? Math.min(rise, .68 * Math.max(0, Math.hypot(x - town.x, z - town.z) - apron))
        : rise);
      let surface = topY;
      if (relief && rise > 2.2) {
        const inland = side < 0 ? columns - 1 - column : column;
        const across = Math.abs(row - 5 - offset);
        const distance = Math.max(0, across - depth) + Math.max(0, 3 - inland, inland - 3 - width);
        // Keep the original foothills. A second outcrop can rise from
        // the far side of a high table, beyond the level building ground.
        if (highland && !distance) {
          const back = inland === 6 && row === 5 - offset;
          const twin = (seed & 32) !== 0 && inland === 4 && row === 5 + (offset < 0 ? -1 : 1);
          const peak = back ? grade * (.68 + .25 * ((seed >>> 16) & 255) / 255) : twin ? grade * .58 : 0;
          // A deep valley can put the bench below the local ground. Retain
          // the climbing approach up to one grid step in those cells.
          surface = Math.max(baseY + Math.min(rise, grade), benchY + peak);
        } else if (inland < 5 && !distance) {
          surface = Math.max(topY, benchY);
        }
      }
      nodes.push({ x, z, baseY: quantize(baseY), topY: quantize(surface) });
    }
  }
  // Limit the new bench to the grade reachable from the existing foothills.
  // Two linear sweeps, once per cached ridge. No per-frame terrain work.
  if (relief) {
    const trim = (index: number, neighbor: number) => {
      const a = nodes[index]!, b = nodes[neighbor]!;
      const maximum = b.topY - b.baseY + grade + a.baseY;
      if (maximum < a.topY) nodes[index] = { ...a, topY: quantize(maximum) };
    };
    for (let i = 0; i < nodes.length; i++) {
      if (i % columns) trim(i, i - 1);
      if (i >= columns) trim(i, i - columns);
    }
    for (let i = nodes.length - 1; i >= 0; i--) {
      if (i % columns < columns - 1) trim(i, i + 1);
      if (i < nodes.length - columns) trim(i, i + columns);
    }
  }
  nodes.forEach(Object.freeze);
  const minimumBase = Math.min(...nodes.map((node) => node.baseY)) - .25;
  const maximumTop = Math.max(...nodes.map((node) => node.topY));
  // Preserve the published site, portal and replay path. The traversable
  // spillway starts on the actual hillside and rejoins that same pool.
  let spillway: WildsDiscoverySiteProjection["waterfall"] = null;
  if (spring) {
    const pool = spring.pool;
    let node = nodes[5 * columns + (side < 0 ? 7 : 3)]!;
    // In an eroded or submerged pass, follow the same ridge farther up.
    for (let inland = 4; inland <= 5 && node.topY < pool.y + 1.5; inland++) {
      const next = nodes[5 * columns + (side < 0 ? columns - 1 - inland : inland)]!;
      if (next.topY > node.topY) node = next;
    }
    const source = freezePoint(node.x, node.topY + .09, node.z);
    // Follow the two downhill ridge vertices instead of throwing a
    // long parabola across walkable ground. Leave a short drop where
    // the grade levels off at the pool. Cut no new paths through a pass.
    const downstream = (inland:number) => nodes[5*columns+(side<0 ? columns-1-inland : inland)]!;
    const upper = downstream(2), lower = downstream(1);
    const bendY = Math.max(lower.topY+.14,pool.y+1.06);
    const lipY = Math.max(upper.topY+.14,bendY+.06);
    const followsGrade = lipY<source.y && Math.abs(node.x-upper.x)<=halfX*.21;
    const lip = followsGrade ? freezePoint(upper.x,lipY,upper.z)
      : freezePoint(node.x - side * halfX * (.046 + .034 * spring.current), source.y - .08,
        node.z + ((seed >>> 20) / 4096 - .5) * .92);
    const run = .56 + spring.current * .18;
    const bend = followsGrade ? freezePoint(lower.x,bendY,lower.z)
      : freezePoint(lip.x + (pool.x - lip.x) * run,
        lip.y + (pool.y + 1 - lip.y) * run * run, lip.z + (pool.z - lip.z) * run);
    if (lip.y > pool.y + 1) spillway = Object.freeze({ ...spring, source, lip,
      flowPath: Object.freeze([source, lip, bend, freezePoint(pool.x, pool.y + 1, pool.z), pool]) });
  }
  const field = Object.freeze({
    ...(spillway ? { spillway } : {}),
    id: `mountain-field:${site.key}:${side < 0 ? "west" : "east"}`,
    siteKey: site.key,
    spaceId: outerSpaceId(),
    center: freezePoint(centerX, (minimumBase + maximumTop) / 2, centerZ),
    halfExtents: freezePoint(halfX, (maximumTop - minimumBase) / 2, halfZ),
    columns,
    rows,
    nodes: Object.freeze(nodes)
  });
  ridge[cacheKey] = field;
  return field;
}

// Keep the charted doorway and interior origin immutable. Only the exposed
// mouth follows the live relief. Use the same triangles as the walking floor.
function caveMouth(anchor:Point3,fields:readonly WildsMountainField[],origin?:WorldPoint["origin"]){
  const nearby=fields.filter(field=>Math.abs(field.center.x-anchor.x)<=field.halfExtents.x+3.5 &&
    Math.abs(field.center.z-anchor.z)<=field.halfExtents.z+3.5);
  function floor(dx:number,dz:number){
    const x=anchor.x+dx,z=anchor.z+dz;
    let y=frameHeight(x,z,origin);
    for(const field of nearby){
      const top=wildsMountainFieldValue(field,x,z,"topY");
      if(top>y)y=top;
    }
    return y;
  }
  const y=Math.max(anchor.y,floor(0,0));
  let best=Infinity,turns=0;
  for(let turn=0;turn<4;turn++){
    const [dx,dz]=caveDirections[turn]!;
    const near=floor(dx,dz)-y,far=floor(3*dx,3*dz)-y;
    const obstruction=Math.max(0,near,far,floor(dx+.5*dz,dz-.5*dx)-y,floor(dx-.5*dz,dz+.5*dx)-y);
    // Prefer an open, gently descending approach with rock behind the arch.
    const score=obstruction*5+Math.abs(near)+.3*Math.abs(far)-Math.min(1,floor(-dx,-dz)-y);
    if(score<best){turns=turn;best=score;}
    if(!turn && obstruction<.24 && near>-.48 && far>-.95)break;
  }
  return {threshold:freezePoint(anchor.x,y,anchor.z),turns};
}

function buildPhysicalNeighborhood(regionX: number, regionZ: number, includeTraversal: boolean, origin?:WorldPoint["origin"], relief = includeTraversal): WildsDiscoveryPhysicalNeighborhood {
  const admitted = admitWildsDiscoveryNeighborhood(regionX, regionZ,origin);
  const sites = includeTraversal || !admitted.some(site => site.crossing) ? admitted : Object.freeze(admitted.map(site =>
    site.crossing ? originalFernveilSite ??= buildSite(site.regionX, site.regionZ, site.slot, false) : site));
  const surfaces: WildsSiteSurface[] = [];
  const solids: Array<WildsDiscoveryPhysicalNeighborhood["solids"][number]> = [];
  // Original-landscape placement walks every obstacle but explicitly
  // excludes mountain envelopes. Keep the exact frozen fields available
  // for terrain, serialization and ray tests without sampling every ridge
  // for an obstacle-only read. Live traversal stays eagerly prepared.
  const fields = () => {
    const result:WildsMountainField[]=[];
    for (const site of sites) for (const ridge of mountainRidgesForSite(site))
      result.push(readMountainField(site,ridge,relief));
    return Object.freeze(result);
  };
  let originalFields:readonly WildsMountainField[]|undefined;
  const ceilings: Array<WildsDiscoveryPhysicalNeighborhood["ceilings"][number]> = [];
  const portals: Array<WildsDiscoveryPhysicalNeighborhood["portals"][number]> = [];
  const climbLedges: WildsClimbLedge[] = [];
  const climbingLandmarks: WildsClimbingLandmark[] = [];
  const sceneryClearance: NonNullable<WildsDiscoveryPhysicalNeighborhood['sceneryClearance']>[number][] = [];
  const waterVolumes: Array<WildsDiscoveryPhysicalNeighborhood["waterVolumes"][number]> = [];
  const encounterVolumes: Array<WildsDiscoveryPhysicalNeighborhood["encounterVolumes"][number]> = [];

  // A later site can bury an earlier doorway. Resolve the complete field
  // list first, in the same order used for the collision envelopes below.
  const mountainFields = includeTraversal ? fields() : [];
  let fieldIndex=0;
  for (const site of sites) {
    const outerId = outerSpaceId();
    const crossing = site.crossing ? projectWildsWaterfallCrossing(site, relief) : null;
    surfaces.push(Object.freeze({
      id: `surface:${site.key}:outer`,
      siteKey: site.key,
      spaceId: outerId,
      kind: "terrain-overlay" as const,
      center: freezePoint(site.entrance.x, site.entrance.y, site.entrance.z),
      halfExtents: freezePoint(Math.max(3, site.entrance.radius * 2), .12, Math.max(3, site.entrance.radius * 2)),
      flooded: site.entrance.layer === "water"
    }));
    for (let routeIndex = 0; !crossing && routeIndex < site.routes.length; routeIndex += 1) {
      const route = site.routes[routeIndex]!;
      for (let pointIndex = 0; pointIndex < route.points.length; pointIndex += 1) {
        const point = route.points[pointIndex]!;
        surfaces.push(Object.freeze({
          id: `surface:${site.key}:route:${routeIndex}:${pointIndex}`,
          siteKey: site.key,
          spaceId: outerId,
          kind: "terrain-overlay" as const,
          center: point,
          halfExtents: freezePoint(3.25, .35, 3.25),
          flooded: site.entrance.layer === "water"
        }));
      }
    }
    encounterVolumes.push(Object.freeze({
      id: `encounter-volume:${site.key}:outer`,
      siteKey: site.key,
      spaceId: outerId,
      layer: site.habitat.layer,
      center: freezePoint(site.entrance.x, site.entrance.y + 1.2, site.entrance.z),
      halfExtents: freezePoint(5, 2.5, 5)
    }));

    for (const ridge of mountainRidgesForSite(site)) {
      if(!includeTraversal){
        let extent:ReturnType<typeof freezePoint>|undefined;
        solids.push(Object.freeze({
          id: `solid:${site.key}:ridge-${ridge.side < 0 ? "west" : "east"}`,
          siteKey:site.key,spaceId:outerId,
          get center(){return readMountainField(site,ridge,relief).center;},
          get halfExtents(){
            return extent??=freezePoint(ridge.radius*.28,readMountainField(site,ridge,relief).halfExtents.y,ridge.radius*.58);
          },
          kind:"mountain-envelope" as const
        }));
        continue;
      }
      const field = mountainFields[fieldIndex++]!;
      solids.push(Object.freeze({
        id: `solid:${site.key}:ridge-${ridge.side < 0 ? "west" : "east"}`,
        siteKey: site.key,
        spaceId: outerId,
        center: field.center,
        halfExtents: freezePoint(ridge.radius * .28, field.halfExtents.y, ridge.radius * .58),
        kind: "mountain-envelope" as const
      }));
    }

    if (crossing) {
      const spaceId = interiorSpaceId(site.key);
      surfaces.push(...crossing.exterior, ...crossing.caveFloors);
      solids.push(...crossing.solids);
      ceilings.push(...crossing.caveCeilings);
      climbLedges.push(...crossing.ledges);
      sceneryClearance.push(crossing.scenery);
      portals.push(Object.freeze({ id: `portal:${site.key}:entrance`, siteKey: site.key, fromSpaceId: outerId, toSpaceId: spaceId,
        position: crossing.lowerPortal, requiresSubmersion: true, emergencyLanding: crossing.emergencyLanding,
        returnPassage: Object.freeze({ position: crossing.caveExit, destination: crossing.halfShelf, surfaceId: crossing.halfwaySurfaceId }) }));
      for (const floor of crossing.caveFloors) {
        if (!floor.flooded) continue;
        const waterY = crossing.poolTop - .16;
        waterVolumes.push(Object.freeze({ id: `water:${floor.id}`, siteKey: site.key, spaceId, kind: 'flooded-interior' as const,
          center: freezePoint(floor.center.x, (floor.center.y + waterY) / 2, floor.center.z),
          halfExtents: freezePoint(floor.halfExtents.x, (waterY - floor.center.y) / 2, floor.halfExtents.z),
          source: floor.center, lip: floor.center, flowPath: Object.freeze([floor.center]), pool: floor.center, current: .18 }));
      }
    } else if (site.interior.kind === "cave") {
      const spaceId = interiorSpaceId(site.key);
      const flooded = site.entrance.layer === "water";
      for (let chamberIndex = 0; chamberIndex < site.interior.chambers.length; chamberIndex += 1) {
        const chamber = site.interior.chambers[chamberIndex]!;
        const floorCenter = freezePoint(chamber.center.x, chamber.center.y - 1, chamber.center.z);
        const halfExtent = quantize(chamber.radius + 1);
        surfaces.push(Object.freeze({
          id: `surface:${site.key}:interior-floor:${chamberIndex}`,
          siteKey: site.key,
          spaceId,
          kind: "interior-floor" as const,
          center: floorCenter,
          halfExtents: freezePoint(halfExtent, .12, halfExtent),
          flooded
        }));
        ceilings.push(Object.freeze({
          id: `ceiling:${site.key}:interior:${chamberIndex}`,
          siteKey: site.key,
          spaceId,
          center: freezePoint(floorCenter.x, floorCenter.y + 5.5, floorCenter.z),
          halfExtents: freezePoint(halfExtent, .25, halfExtent)
        }));
        const previous = site.interior.chambers[chamberIndex - 1];
        if (previous) {
          const previousFloorY = previous.center.y - 1;
          const corridorCenter = freezePoint(
            (previous.center.x + chamber.center.x) / 2,
            (previousFloorY + floorCenter.y) / 2,
            (previous.center.z + chamber.center.z) / 2
          );
          const corridorHalfX = Math.abs(chamber.center.x - previous.center.x) / 2 + 1.25;
          const corridorHalfZ = Math.abs(chamber.center.z - previous.center.z) / 2 + 1.25;
          surfaces.push(Object.freeze({
            id: `surface:${site.key}:interior-corridor:${chamberIndex - 1}`,
            siteKey: site.key,
            spaceId,
            kind: "interior-floor" as const,
            center: corridorCenter,
            halfExtents: freezePoint(corridorHalfX, .5, corridorHalfZ),
            flooded
          }));
          ceilings.push(Object.freeze({
            id: `ceiling:${site.key}:interior-corridor:${chamberIndex - 1}`,
            siteKey: site.key,
            spaceId,
            center: freezePoint(corridorCenter.x, corridorCenter.y + 4.5, corridorCenter.z),
            halfExtents: freezePoint(corridorHalfX, .5, corridorHalfZ)
          }));
        }
      }
      // Keep every original tread and ID. Alternate side galleries off the
      // spine, level at the join, so returning players can still reach builds.
      if (!flooded) {
        const count = site.interior.chambers.length;
        const wings = count === 1 ? 1 : count === 4 ? 2 : 4;
        const side = hashUnit(site.regionX,site.regionZ,site.slot,401) < .5 ? -1 : 1;
        for (let wing = 0; wing < wings; wing++) {
          const anchor = site.interior.chambers[Math.round(wing * (count-1) / Math.max(1,wings-1))]!;
          const lane = (n:number) => hashUnit(site.regionX, site.regionZ, site.slot, 405 + 8*wing + n);
          const sign = wing % 2 ? -side : side;
          const y = anchor.center.y - 1;
          const span = 14 + Math.floor(lane(0)*13);
          const width = 8 + Math.floor(lane(1)*6);
          const length = 11 + Math.floor(lane(2)*8);
          const vault = 9 + Math.floor(lane(3)*8);
          function gallery(part:string, dx:number, dz:number, rx:number, rz:number, height:number) {
            const center = freezePoint(anchor.center.x+dx,y,anchor.center.z+sign*dz);
            const id = `${site.key}:gallery:${wing}:${part}`;
            const common = {siteKey:site.key,spaceId};
            surfaces.push(Object.freeze({...common,id:`surface:${id}`,kind:"interior-floor" as const,center,halfExtents:freezePoint(rx,.12,rz),flooded:false}));
            ceilings.push(Object.freeze({...common,id:`ceiling:${id}`,center:freezePoint(center.x,y+height,center.z),halfExtents:freezePoint(rx,.25,rz)}));
            encounterVolumes.push(Object.freeze({...common,id:`encounter-volume:${id}`,layer:"ground" as const,center:freezePoint(center.x,y+1.5,center.z),halfExtents:freezePoint(rx,2.5,rz)}));
          }
          gallery("pass",0,span/2+1,3+lane(4)*1.5,span/2,5.5);
          gallery("hall",Math.round(lane(5)*6)-3,span+length-1,width,length,vault);
          gallery("alcove",lane(6)>.5 ? width : -width,span+length+3,6,7,7+lane(7)*4);
        }
      }
      const portalPosition = site.waterfall?.hiddenEntrance ?? site.entrance;
      const mouth = relief ? caveMouth(portalPosition,mountainFields,origin) : undefined;
      const threshold=mouth?.threshold ?? portalPosition;
      solids.push(...wildsCaveExteriorSolids(site.key,threshold,mouth?.turns));
      // Reserve the rock shell and its walking approach in the same scenery
      // projection as buildings. A tree crown and its trunk clear together.
      sceneryClearance.push(Object.freeze({center:freezePoint(threshold.x,threshold.y,threshold.z),
        halfExtents:Object.freeze({x:.56,z:1.14}),yaw:(mouth?.turns ?? 0)*Math.PI/2}));
      portals.push(Object.freeze({
        id: `portal:${site.key}:entrance`,
        siteKey: site.key,
        ...mouth,
        position: freezePoint(portalPosition.x, portalPosition.y, portalPosition.z),
        fromSpaceId: outerId,
        toSpaceId: spaceId
      }));
      const interiorFloors = surfaces.filter((surface) => surface.spaceId === spaceId);
      const firstFloor = interiorFloors[0]!;
      const lastFloor = interiorFloors[site.interior.chambers.length * 2 - 2]!;
      encounterVolumes.push(Object.freeze({
        id: `encounter-volume:${site.key}:interior`,
        siteKey: site.key,
        spaceId,
        layer: flooded ? "water-column" as const : "ground" as const,
        center: freezePoint((firstFloor.center.x + lastFloor.center.x) / 2, (firstFloor.center.y + lastFloor.center.y) / 2 + 1.5, (firstFloor.center.z + lastFloor.center.z) / 2),
        halfExtents: freezePoint(Math.abs(lastFloor.center.x - firstFloor.center.x) / 2 + 5, 2.5, Math.abs(lastFloor.center.z - firstFloor.center.z) / 2 + 5)
      }));
      if (flooded) {
        for (let floorIndex = 0; floorIndex < interiorFloors.length; floorIndex += 1) {
          const floor = interiorFloors[floorIndex]!;
          const pool = floor.center;
          waterVolumes.push(Object.freeze({
            id: floorIndex === 0 ? `water:${site.key}:interior` : `water:${site.key}:interior:${floorIndex}`,
            siteKey: site.key,
            spaceId,
            kind: "flooded-interior" as const,
            center: freezePoint(pool.x, pool.y + 1.4, pool.z),
            halfExtents: freezePoint(floor.halfExtents.x, 1.5, floor.halfExtents.z),
            source: pool,
            lip: pool,
            flowPath: Object.freeze([pool]),
            pool,
            current: .18
          }));
        }
      }
    }

    if (site.waterfall) {
      const water = site.waterfall;
      const spillway = mountainFields.find(field => field.siteKey === site.key && field.spillway)?.spillway ?? water;
      waterVolumes.push(Object.freeze({
        id: `water:${site.key}:waterfall`,
        siteKey: site.key,
        spaceId: outerId,
        kind: "waterfall" as const,
        center: freezePoint((spillway.source.x + water.pool.x) / 2, (spillway.source.y + water.pool.y) / 2, (spillway.source.z + water.pool.z) / 2),
        halfExtents: freezePoint(relief ? Math.max(2.4, Math.abs(spillway.source.x - water.pool.x) / 2 + 1.2) : 2.4,
          (spillway.source.y - water.pool.y) / 2, 2.4),
        source: water.source,
        lip: water.lip,
        flowPath: water.flowPath,
        pool: water.pool,
        current: water.current
      }));
      waterVolumes.push(Object.freeze({
        id: `water:${site.key}:pool`,
        siteKey: site.key,
        spaceId: outerId,
        kind: "pool" as const,
        center: crossing?.poolCenter ?? freezePoint(water.pool.x, water.pool.y + .45, water.pool.z),
        halfExtents: crossing?.poolHalfExtents ?? freezePoint(3.5, .55, 3.5),
        source: water.source,
        lip: water.lip,
        flowPath: water.flowPath,
        pool: water.pool,
        current: water.current
      }));
    }
  }

  for (const owner of includeTraversal ? sites.filter(site => site.slot === 0) : []) {
    const ownedSites = sites.filter(site => site.regionX === owner.regionX && site.regionZ === owner.regionZ);
    const landmark = projectWildsRegionClimbingLandmark(owner.regionX, owner.regionZ, WILDS_DISCOVERY_SITE_REGION_SIZE, ownedSites);
    if (!landmark) continue;
    climbingLandmarks.push(landmark);
    surfaces.push(...landmark.surfaces);
    solids.push(...landmark.solids);
    climbLedges.push(...landmark.ledges);
    sceneryClearance.push(landmark.scenery);
  }
  const buildingShowcases = includeTraversal ? wildsShowcaseBuildingsForNeighborhood(regionX, regionZ, WILDS_DISCOVERY_SITE_REGION_SIZE) : [];
  for (const building of buildingShowcases) {
    surfaces.push(...building.surfaces);
    solids.push(...building.solids);
    climbLedges.push(...building.ledges);
    sceneryClearance.push(building.clearance);
  }
  physicalNeighborhoodsBuilt += 1;
  const physical = Object.freeze({
    version: "wildz.site-physical-neighborhood.v1" as const,
    ...(origin ? {origin: Object.freeze({...origin})} : {}),
    regionX,
    regionZ,
    ...(climbLedges.length ? { climbLedges: Object.freeze(climbLedges) } : {}),
    ...(sceneryClearance.length ? { sceneryClearance: Object.freeze(sceneryClearance) } : {}),
    ...(climbingLandmarks.length ? { climbingLandmarks: Object.freeze(climbingLandmarks) } : {}),
    ...(buildingShowcases.length ? { buildingShowcases: Object.freeze(buildingShowcases) } : {}),
    sites,
    surfaces: Object.freeze(surfaces),
    solids: Object.freeze(solids),
    get mountainFields(){return includeTraversal ? mountainFields : (originalFields??=fields());},
    ceilings: Object.freeze(ceilings),
    portals: Object.freeze(portals),
    waterVolumes: Object.freeze(waterVolumes),
    encounterVolumes: Object.freeze(encounterVolumes)
  });
  buildPhysicalIndex(physical);
  return physical;
}

export function admitWildsDiscoveryPhysicalNeighborhood(regionX: number, regionZ: number, origin?:WorldPoint["origin"]) {
  return readPhysicalNeighborhood(regionX, regionZ, physicalNeighborhoodCache, true,origin);
}

/** The immutable v1 landscape referenced by sealed creation and clearance rules. */
export function admitWildsOriginalDiscoveryPhysicalNeighborhood(regionX: number, regionZ: number, origin?:WorldPoint["origin"]) {
  return readPhysicalNeighborhood(regionX, regionZ, originalPhysicalNeighborhoodCache, false,origin);
}

// Pre-highland component evidence includes the old traversal landmarks,
// unlike the original landscape used by immutable creation plans.
const priorConstruction = new Map<string, WildsDiscoveryPhysicalNeighborhood>();
export function priorWildsConstructionNeighborhood(x: number, z: number, origin?: WorldPoint["origin"]) {
  return readPhysicalNeighborhood(x, z, priorConstruction, true, origin, false);
}

function readPhysicalNeighborhood(regionX: number, regionZ: number, cache: typeof physicalNeighborhoodCache, includeTraversal: boolean, origin?:WorldPoint["origin"], relief = includeTraversal) {
  assertedRegion(regionX, "region_x");
  assertedRegion(regionZ, "region_z");
  const key = gridCacheKey(regionX,regionZ,origin);
  const cached = cache.get(key);
  if (cached) return cached;
  const projection = buildPhysicalNeighborhood(regionX, regionZ, includeTraversal, origin, relief);
  cache.set(key, projection);
  trimCache(cache, MAX_NEIGHBORHOOD_CACHE_SIZE);
  return projection;
}

const spillwaySites = new WeakMap<WildsMountainField, WildsDiscoverySiteProjection>();
export function wildsSpillwaySite(site: WildsDiscoverySiteProjection, physical: Pick<WildsDiscoveryPhysicalNeighborhood, "mountainFields">) {
  if (!site.waterfall || site.crossing) return site;
  const field = physical.mountainFields.find(value => value.spillway && value.siteKey === site.key);
  if (!field?.spillway) return site;
  let surface = spillwaySites.get(field);
  if (!surface) {
    surface = Object.freeze({ ...site, waterfall: field.spillway });
    spillwaySites.set(field, surface);
  }
  return surface;
}

/** The chart uses the same cached node grids as traversal. A ridge can extend
 * into the next region. Read just the intersecting grids, without constructing
 * a physical scene, portals, encounters or buildings for every map cell. */
export function wildsMountainFieldsInRegion(rx: number, rz: number, origin?: WorldPoint["origin"]) {
  const size = WILDS_DISCOVERY_SITE_REGION_SIZE;
  const left = rx * size, top = rz * size;
  const fields: WildsMountainField[] = [];
  if (rx < MIN_SITE_REGION || rx > MAX_SITE_REGION || rz < MIN_SITE_REGION || rz > MAX_SITE_REGION) return fields;
  for (const site of admitWildsDiscoveryNeighborhood(rx, rz, origin)) {
    for (const ridge of mountainRidgesForSite(site)) {
      if (ridge.minX <= left + size && ridge.maxX >= left && ridge.minZ <= top + size && ridge.maxZ >= top)
        fields.push(readMountainField(site, ridge));
    }
  }
  const landmark = projectWildsRegionClimbingLandmark(rx, rz, size, wildsDiscoverySitesForRegion(rx, rz, origin));
  if (landmark) fields.push(landmark.ridge);
  return fields;
}

export function wildsDiscoveryMountainSurfaceAt(x: number, z: number, origin?: WorldPoint["origin"]) {
  const region = wildsDiscoverySiteRegionForPosition({ x, z });
  const fields: WildsMountainField[] = [];
  for (const site of admitWildsDiscoveryNeighborhood(region.x, region.z, origin)) {
    for (const ridge of mountainRidgesForSite(site)) {
      if (x >= ridge.minX && x <= ridge.maxX && z >= ridge.minZ && z <= ridge.maxZ) fields.push(readMountainField(site, ridge));
    }
  }
  return wildsMountainSurfaceAt({ mountainFields: fields }, x, z);
}

export function wildsMountainSurfaceAt(physical: Pick<WildsDiscoveryPhysicalNeighborhood, "mountainFields">, x: number, z: number) {
  let selected: Readonly<{ fieldId: string; siteKey: string; worldY: number; rise: number }> | null = null;
  for (const field of physical.mountainFields) {
    const worldY = wildsMountainFieldValue(field, x, z, "topY");
    const baseY = wildsMountainFieldValue(field, x, z, "baseY");
    if (!Number.isFinite(worldY) || !Number.isFinite(baseY) || worldY - baseY <= .05) continue;
    if (!selected || worldY > selected.worldY) selected = Object.freeze({
      fieldId: field.id,
      siteKey: field.siteKey,
      worldY: quantize(worldY),
      rise: quantize(worldY - baseY)
    });
  }
  return selected;
}

export function wildsSiteSurfaceAt(
  physical: WildsDiscoveryPhysicalNeighborhood,
  spaceId: string,
  x: number,
  z: number,
  worldY: number
) {
  const index = physicalIndexes.get(physical);
  if (!index) throw new Error("wilds_site_physical_index_not_admitted");
  let nearest: WildsSiteSurface | undefined;
  let nearestDistance = Number.POSITIVE_INFINITY;
  for (const surface of indexedValues(index.surfaces, spaceId, x, z) ?? EMPTY_INDEX_VALUES) {
    if (Math.abs(x - surface.center.x) > surface.halfExtents.x || Math.abs(z - surface.center.z) > surface.halfExtents.z) continue;
    const distance = Math.abs(worldY - surface.center.y);
    if (worldY < surface.center.y - .75 || worldY > surface.center.y + 2.25) continue;
    if (distance < nearestDistance) {
      nearest = surface;
      nearestDistance = distance;
    }
  }
  return nearest;
}

export function writeWildsSitePhysicalSample(
  output: { surfaceId: string | null; floorY: number; ceilingY: number; flooded: boolean },
  physical: WildsDiscoveryPhysicalNeighborhood,
  spaceId: string,
  x: number,
  worldY: number,
  z: number
) {
  const surface = wildsSiteSurfaceAt(physical, spaceId, x, z, worldY);
  output.surfaceId = surface?.id ?? null;
  output.floorY = surface ? surfaceHeight(physical, surface, x, z) : worldY;
  output.flooded = surface?.flooded ?? false;
  output.ceilingY = Number.POSITIVE_INFINITY;
  if (!surface) return output;
  const index = physicalIndexes.get(physical)!;
  let nearestCeiling = Number.POSITIVE_INFINITY;
  for (const ceiling of indexedValues(index.ceilings, spaceId, x, z) ?? EMPTY_INDEX_VALUES) {
    if (Math.abs(x - ceiling.center.x) > ceiling.halfExtents.x || Math.abs(z - ceiling.center.z) > ceiling.halfExtents.z) continue;
    const underside = ceiling.center.y - ceiling.halfExtents.y;
    if (underside >= worldY && underside < nearestCeiling) nearestCeiling = underside;
  }
  output.ceilingY = nearestCeiling;
  return output;
}

function legacyOuterSpace(position: Point3): WildsSiteSpaceState {
  return Object.freeze({
    version: "wildz.site-space-state.v1" as const,
    spaceId: outerSpaceId(),
    siteKey: null,
    surfaceId: null,
    position: freezePoint(position.x, position.y, position.z),
    flooded: false
  });
}

export function normalizeWildsSiteSpaceState(value: unknown, legacyPosition: Point3, origin?:WorldPoint["origin"]): WildsSiteSpaceState {
  if (!value || typeof value !== "object") return legacyOuterSpace(legacyPosition);
  const candidate = value as Record<string, unknown>;
  const position = candidate.position as Record<string, unknown> | undefined;
  if (candidate.version !== "wildz.site-space-state.v1"
    || typeof candidate.spaceId !== "string"
    || !position
    || typeof position.x !== "number" || !Number.isFinite(position.x)
    || typeof position.y !== "number" || !Number.isFinite(position.y)
    || typeof position.z !== "number" || !Number.isFinite(position.z)) return legacyOuterSpace(legacyPosition);
  const restoredX = position.x as number;
  const restoredY = position.y as number;
  const restoredZ = position.z as number;
  if (candidate.spaceId === outerSpaceId()) {
    const region = wildsDiscoverySiteRegionForPosition({ x: restoredX, z: restoredZ });
    const physical = admitWildsDiscoveryPhysicalNeighborhood(region.x, region.z,origin);
    const supports = indexedValues(physicalIndexes.get(physical)!.surfaces, outerSpaceId(), restoredX, restoredZ) ?? EMPTY_INDEX_VALUES;
    const crossingSupport = supports.find(surface => surface.kind === 'crossing-floor' && surface.id === candidate.surfaceId
      && Math.abs(restoredX - surface.center.x) <= surface.halfExtents.x && Math.abs(restoredZ - surface.center.z) <= surface.halfExtents.z
      && Math.abs(restoredY - surface.center.y) <= .002);
    if (crossingSupport) return Object.freeze({ ...legacyOuterSpace(freezePoint(restoredX, crossingSupport.center.y, restoredZ)), surfaceId: crossingSupport.id });
    let selected: WildsMountainField | null = null;
    let selectedTop = Number.NEGATIVE_INFINITY;
    for (const field of physical.mountainFields) {
      const top = wildsMountainFieldValue(field, restoredX, restoredZ, "topY");
      if (Number.isFinite(top) && top > selectedTop) {
        selected = field;
        selectedTop = top;
      }
    }
    for (const {ridge} of physical.climbingLandmarks ?? []) {
      const top = wildsMountainFieldValue(ridge, restoredX, restoredZ, "topY");
      if (Number.isFinite(top) && top > selectedTop && top >= frameHeight(restoredX, restoredZ,origin)) {
        selected = ridge;
        selectedTop = top;
      }
    }
    if (!selected) return legacyOuterSpace(legacyPosition);
    return Object.freeze({
      version: "wildz.site-space-state.v1" as const,
      spaceId: outerSpaceId(),
      siteKey: null,
      surfaceId: selected.id,
      position: freezePoint(restoredX, selectedTop, restoredZ),
      flooded: false
    });
  }
  if (typeof candidate.siteKey !== "string" || typeof candidate.surfaceId !== "string") return legacyOuterSpace(legacyPosition);
  if (!isCanonicalWildsDiscoverySiteKey(candidate.siteKey)) return legacyOuterSpace(legacyPosition);
  const match = candidate.siteKey.match(/^wildz\.site\.v1:(-?\d+):(-?\d+):(\d+):([a-f0-9]{16})$/)!;
  const decoded = gridPoint(match[1],match[2],WILDS_DISCOVERY_SITE_REGION_SIZE);
  if (!decoded || !sameOrigin(decoded.origin,origin)) return legacyOuterSpace(legacyPosition);
  const {x:regionX,z:regionZ} = decoded;
  const slot = Number(match[3]);
  if (!Number.isSafeInteger(regionX) || !Number.isSafeInteger(regionZ) || !Number.isSafeInteger(slot)) return legacyOuterSpace(legacyPosition);
  const site = wildsDiscoverySitesForRegion(regionX, regionZ,origin)[slot];
  if (!site || site.key !== candidate.siteKey || candidate.spaceId !== interiorSpaceId(site.key)) return legacyOuterSpace(legacyPosition);
  const physical = admitWildsDiscoveryPhysicalNeighborhood(regionX, regionZ,origin);
  const surface = physical.surfaces.find((entry) => entry.id === candidate.surfaceId && entry.spaceId === candidate.spaceId);
  const portal = physical.portals.find((entry) => entry.siteKey === site.key && entry.toSpaceId === candidate.spaceId);
  if (!surface || !portal) return legacyOuterSpace(legacyPosition);
  const admittedSurface = wildsSiteSurfaceAt(physical, candidate.spaceId, restoredX, restoredZ, restoredY);
  if (admittedSurface?.id !== surface.id) return legacyOuterSpace(legacyPosition);
  const ceiling = physical.ceilings.find((entry) => entry.spaceId === candidate.spaceId
    && Math.abs(restoredX - entry.center.x) <= entry.halfExtents.x
    && Math.abs(restoredZ - entry.center.z) <= entry.halfExtents.z);
  if (!ceiling || restoredY > ceiling.center.y - ceiling.halfExtents.y) return legacyOuterSpace(legacyPosition);
  return Object.freeze({
    version: "wildz.site-space-state.v1" as const,
    spaceId: candidate.spaceId,
    siteKey: site.key,
    surfaceId: surface.id,
    position: freezePoint(restoredX, restoredY, restoredZ),
    flooded: surface.flooded
  });
}

export function projectWildsSiteEncounterContext(
  site: WildsDiscoverySiteProjection,
  input: Readonly<{ spaceId: string; worldY: number }>
) {
  const admittedY = Number.isFinite(input.worldY) ? quantize(input.worldY) : site.entrance.y;
  const expectedInterior = interiorSpaceId(site.key);
  const spaceId = site.interior.kind === "cave" && input.spaceId === expectedInterior ? expectedInterior : outerSpaceId();
  const layer = spaceId === expectedInterior
    ? site.entrance.layer === "water" ? "water-column" as const : "ground" as const
    : site.habitat.layer;
  return Object.freeze({
    siteKey: site.key,
    spaceId,
    layer,
    worldY: admittedY,
    interactionBand: Object.freeze({ minY: quantize(admittedY - .85), maxY: quantize(admittedY + .85) })
  });
}

export function projectWildsDiscoverySiteApproach(site: WildsDiscoverySiteProjection, distance: number): WildsDiscoverySiteApproach {
  const safeDistance = Number.isFinite(distance) ? Math.max(0, distance) : Number.POSITIVE_INFINITY;
  const lod = safeDistance > 120 ? "distant" as const : safeDistance > site.entrance.radius ? "approach" as const : "interior" as const;
  return Object.freeze({
    siteKey: site.key,
    lod,
    visible: true as const,
    physical: lod !== "distant",
    interiorAdmitted: lod === "interior" && site.interior.kind === "cave",
    entrance: site.entrance,
    collisionEnvelope: site.collisionEnvelope
  });
}

export function projectWildsDiscoverySiteFall(
  site: WildsDiscoverySiteProjection,
  input: Readonly<{ capabilities: readonly WildsTraversalCapability[]; fallDistance: number }>
) {
  const fallDistance = Number.isFinite(input.fallDistance) ? Math.max(0, input.fallDistance) : Number.POSITIVE_INFINITY;
  if (fallDistance < 3) return Object.freeze({ outcome: "safe" as const, impact: 0 });
  if (input.capabilities.some((capability) => capability === "flight" || capability === "glide" || capability === "climb")) {
    return Object.freeze({ outcome: "recovered" as const, impact: 0 });
  }
  return Object.freeze({ outcome: "impact" as const, impact: quantize(Math.min(100, fallDistance * (site.mountain ? 2.2 : 1.4))) });
}

export function projectWildsDiscoverySiteOverflight(
  site: WildsDiscoverySiteProjection,
  input: Readonly<{ lift: number; endurance: number; control: number; weatherTolerance: number }>
) {
  const values = [input.lift, input.endurance, input.control, input.weatherTolerance];
  if (values.some((value) => !Number.isFinite(value) || value < 0 || value > 100)) {
    return Object.freeze({ admitted: false, reason: "invalid-envelope" as const });
  }
  if (!site.mountain) return Object.freeze({ admitted: true, reason: "clear" as const });
  const required = site.mountain.overflight;
  const admitted = input.lift >= required.lift
    && input.endurance >= required.endurance
    && input.control >= required.control
    && input.weatherTolerance >= required.weatherTolerance;
  return Object.freeze({ admitted, reason: admitted ? "clear" as const : "insufficient-envelope" as const });
}

export function wildsDiscoverySiteCacheSize() {
  return regionCache.size;
}

export function wildsDiscoveryPhysicalCacheSize() {
  return physicalNeighborhoodCache.size;
}

export function wildsDiscoverySiteDiagnostics() {
  return Object.freeze({ regionsBuilt, neighborhoodsBuilt, physicalNeighborhoodsBuilt, surfaceIndexesBuilt, terrainSamples });
}
