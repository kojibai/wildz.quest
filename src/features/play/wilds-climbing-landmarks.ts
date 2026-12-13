import type { WildsDiscoveryPhysicalNeighborhood, WildsDiscoverySiteProjection, WildsSiteSurface } from './wilds-discovery-sites';
import { distanceToWildsMajorRoute, sampleWildsTerrain, wildsTerrainElevation, WILDS_TERRAIN_WATER_SURFACE_ELEVATION } from './wilds-terrain-authority';
import { WILDS_FLAGSHIP_LANDMARKS } from './wilds-landmarks';
import { WILDS_AUTHORED_OVERLOOKS } from './wilds-world-geography';
import { climbingRidge } from './wilds-climbing-ridge';
import type { WildsClimbLedge } from './wilds-ledge-traversal';

const OUTER = 'wildz.space.outer.v1';
const DRY_MARGIN = WILDS_TERRAIN_WATER_SURFACE_ELEVATION + .24;
type Point = Readonly<{ x: number; y: number; z: number }>;
type Solid = WildsDiscoveryPhysicalNeighborhood['solids'][number];
type Bounds = Readonly<{ minX: number; maxX: number; minZ: number; maxZ: number }>;
export type WildsClimbingLandmarkKind = 'ridge' | 'ruin' | 'coastal';

export type WildsClimbingLandmark = Readonly<{
  id: string;
  kind: WildsClimbingLandmarkKind;
  origin: Point;
  ridge: ReturnType<typeof climbingRidge>;
  heading: number;
  approach: Point;
  overlook: Point;
  surfaces: readonly WildsSiteSurface[];
  solids: readonly Solid[];
  ledges: readonly WildsClimbLedge[];
  scenery: NonNullable<WildsDiscoveryPhysicalNeighborhood['sceneryClearance']>[number];
}>;

const PROFILES: Record<WildsClimbingLandmarkKind, readonly Readonly<{ width: number; advance: number; offset: number; rise: number }>[]> = {
  ridge: [
    { width: 2.55, advance: 2.45, offset: 0, rise: 1.66 }, { width: 2.05, advance: 2.32, offset: -.47, rise: 1.78 },
    { width: 1.74, advance: 2.38, offset: -.99, rise: 1.72 }, { width: 2.11, advance: 2.70, offset: -.57, rise: 1.84 }
  ],
  ruin: [
    { width: 1.73, advance: 2.58, offset: -.36, rise: 1.55 }, { width: 1.32, advance: 2.43, offset: .62, rise: 1.77 },
    { width: 2.53, advance: 3.05, offset: -.26, rise: 1.82 }
  ],
  coastal: [
    { width: 1.44, advance: 2.18, offset: 0, rise: 1.62 }, { width: 1.21, advance: 2.30, offset: -.74, rise: 1.81 },
    { width: 1.28, advance: 2.14, offset: -1.42, rise: 1.61 }, { width: 1.92, advance: 2.76, offset: -.74, rise: 1.90 }
  ]
};
const X_OFFSETS = [24, 34, 44, 54, 64, 74, 84, 94, 104] as const;
// The southern belt is beyond the maximum footprints of the existing
// region mountains, including mountains owned by the next region south.
const Z_OFFSETS = [85, 91, 97, 105] as const;
const q = (n: number) => Math.round(n * 1_000_000) / 1_000_000;
const point = (x: number, y: number, z: number): Point => Object.freeze({ x: q(x), y: q(y), z: q(z) });
const cache = new Map<string, WildsClimbingLandmark | null>();

function inside(bounds: Bounds, x: number, z: number, margin = 0) {
  return x >= bounds.minX - margin && x <= bounds.maxX + margin && z >= bounds.minZ - margin && z <= bounds.maxZ + margin;
}

function chooseKind(regionId: string, seed: number): WildsClimbingLandmarkKind {
  if (regionId === 'prism-coast' || regionId === 'moonwater-reach') return 'coastal';
  if (regionId === 'echo-highlands') return 'ridge';
  return (['ridge', 'ruin', 'coastal'] as const)[seed % 3]!;
}

function buildLandmark(regionX: number, regionZ: number, regionSize: number, sites: readonly WildsDiscoverySiteProjection[]) {
  const seed = (Math.imul(regionX, 0x9e3779b1) ^ Math.imul(regionZ, 0x85ebca77) ^ 0xd744e22d) >>> 0;
  const candidates = X_OFFSETS.length * Z_OFFSETS.length;
  for (let attempt = 0; attempt < candidates * 2; attempt++) {
    const index = (seed + attempt * 11) % candidates;
    const x = regionX * regionSize + X_OFFSETS[index % X_OFFSETS.length]!;
    const z = regionZ * regionSize + Z_OFFSETS[Math.floor(index / X_OFFSETS.length)]!;
    const dir = ((seed + attempt + Math.floor(attempt / candidates)) & 1) === 0 ? 1 : -1;
    const terrain = sampleWildsTerrain(x - dir * 3.65, z);
    if (terrain.elevation < DRY_MARGIN || terrain.slope > .72 || distanceToWildsMajorRoute(x, z) < 13) continue;
    const kind = chooseKind(terrain.regionId, seed);
    const profile = PROFILES[kind];
    const run = profile.reduce((sum, tier) => sum + tier.advance, 1.65);
    const end = x + dir * run;
    const bounds = { minX: Math.min(x - dir * 3.25, end), maxX: Math.max(x - dir * 3.25, end),
      minZ: z - (dir > 0 ? 3.25 : 5.65), maxZ: z + (dir > 0 ? 5.65 : 3.25) };
    if (sites.some(site => inside(bounds, site.entrance.x, site.entrance.z, site.mountain ? 16 : 12)
      || site.routes.some(route => route.safe && route.points.some(location => inside(bounds, location.x, location.z, 4))))) continue;
    if (WILDS_FLAGSHIP_LANDMARKS.some(landmark => inside(bounds, landmark.position.x, landmark.position.z, 15))
      || WILDS_AUTHORED_OVERLOOKS.some(overlook => inside(bounds, overlook.position.x, overlook.position.z, 10))) continue;
    const ground = (along: number, inward: number) => wildsTerrainElevation(x + dir * inward, z + dir * along);
    const pathEntry = ground(4.85, -3.65);
    if (pathEntry < DRY_MARGIN || Math.abs(ground(4.85, -4.1) - pathEntry) > .4) continue;
    const floor = terrain.elevation + .27;
    const returnFloor = pathEntry + .27;
    const prospectiveTop = floor + .83 + profile.reduce((sum, tier) => sum + tier.rise, 0);
    const mainChecks = [[-2.5, floor], [-.5, floor], [.8, floor + .83], [1.7, floor + 2.35], [run * .55, floor + 3.25], [run - .5, prospectiveTop - .20]] as const;
    if (mainChecks.some(([inward, top]) => [-1.1, 0, 1.1].some(along => ground(along, inward) > top - .02))) continue;
    const rampChecks = [-2.8, -.3, run * .25, run * .5, run * .75, run - .3];
    if (rampChecks.some(inward => ground(4.85, inward) > returnFloor + (prospectiveTop - returnFloor) * Math.max(0, inward / run) - .03)) continue;

    const id = `wildz.climbing-landmark.v1:${regionX}:${regionZ}`;
    const foundation = Math.min(terrain.elevation, pathEntry, ground(0, run * .5), ground(0, run)) - 1;
    const heading = -dir * Math.PI / 2;
    const at = (along: number, y: number, inward: number) => point(x + dir * inward, y, z + dir * along);
    const surfaces: WildsSiteSurface[] = [], solids: Solid[] = [], ledges: WildsClimbLedge[] = [];
    const slab = (label: string, a: number, b: number, near: number, far: number, top: number) => {
      const center = at((a + b) / 2, top, (near + far) / 2);
      const halfExtents = point((far - near) / 2, .12, (b - a) / 2);
      surfaces.push(Object.freeze({ id: `${id}:floor:${label}`, siteKey: id, spaceId: OUTER,
        kind: 'crossing-floor', center, halfExtents, flooded: false }));
      solids.push(Object.freeze({ id: `${id}:rock:${label}`, siteKey: id, spaceId: OUTER,
        center: point(center.x, (top + foundation) / 2, center.z), halfExtents: point(halfExtents.x, (top - foundation) / 2, halfExtents.z) }));
    };
    const grip = (label: string, y: number, inward: number, along: number, halfWidth: number, vault: boolean) => {
      ledges.push(Object.freeze({ id: `${id}:grip:${label}`, spaceId: OUTER, ...at(along, y, inward), heading, halfWidth, ...(vault ? { vault } : {}) }));
    };
    slab('foot', -2.45, 2.45, -3.25, 0, floor);
    slab('vault', -1.55, 1.55, 0, 1.65, floor + .83);
    grip('vault', floor + .83, 0, 0, 1.55, true);
    let inward = 1.65, top = floor + .83;
    profile.forEach((tier, i) => {
      const variation = ((seed >>> (i * 4)) & 7) / 100 - .035;
      top += tier.rise + variation;
      const far = inward + tier.advance;
      slab(`tier-${i + 1}`, tier.offset - tier.width, tier.offset + tier.width, inward, far, top);
      grip(`tier-${i + 1}`, top, inward, tier.offset, tier.width, false);
      inward = far;
    });
    const last = profile.at(-1)!;
    const arrival = top;
    const steps = Math.ceil((arrival - returnFloor) / .43);
    for (let step = 0; step < steps; step++) {
      const start = inward * step / steps;
      const finish = inward * (step + 1) / steps;
      slab(`return-${step}`, 4.05, 5.65, start, finish, returnFloor + (arrival - returnFloor) * (step + 1) / steps);
    }
    slab('return-foot', 4.05, 5.65, -3.25, 0, returnFloor);
    slab('return-summit', last.offset + last.width, 4.05, inward - 1.15, inward, arrival);
    // Expand away from the exposed drop only where there is room. A nearby
    // authored path must never move a grip or acquire a new obstacle.
    const skirt = [16, 12, 9, 6, 3].find(extra => {
      const rear = end + dir * extra;
      const flank = z + dir * (7.03 + extra * .62), edge = z - dir * (1.25 + extra * .58);
      const area = {minX:Math.min(bounds.minX,rear), maxX:Math.max(bounds.maxX,rear),
        minZ:Math.min(bounds.minZ,flank,edge), maxZ:Math.max(bounds.maxZ,flank,edge)};
      if (area.minX < regionX * regionSize + 2 || area.maxX > (regionX + 1) * regionSize - 2) return false;
      return !sites.some(site => inside(area,site.entrance.x,site.entrance.z,site.mountain ? 16 : 12)
        || site.routes.some(route=>route.safe && route.points.some(p=>inside(area,p.x,p.z,4))))
        && !WILDS_FLAGSHIP_LANDMARKS.some(l=>inside(area,l.position.x,l.position.z,15))
        && !WILDS_AUTHORED_OVERLOOKS.some(l=>inside(area,l.position.x,l.position.z,10));
    }) ?? 0;
    return Object.freeze({ id, kind, origin: at(0, floor, 0), heading,
      ridge: climbingRidge(id, x, z, dir, inward, arrival, foundation, surfaces, skirt),
      approach: at(0, floor, -.5), overlook: at(last.offset, arrival, inward - .65),
      surfaces: Object.freeze(surfaces), solids: Object.freeze(solids), ledges: Object.freeze(ledges),
      scenery: Object.freeze({ center: point((bounds.minX + bounds.maxX) / 2, floor, (bounds.minZ + bounds.maxZ) / 2),
        halfExtents: Object.freeze({ x: (bounds.maxX - bounds.minX) / 2, z: (bounds.maxZ - bounds.minZ) / 2 }), yaw: 0 }) });
  }
  return null;
}

/** A region owns a formation and its physical surfaces. Adjacent stream
 * windows reuse exactly the same dry approach, grips and descent. */
export function projectWildsRegionClimbingLandmark(regionX: number, regionZ: number, regionSize: number, sites: readonly WildsDiscoverySiteProjection[]) {
  const key = `${regionX}:${regionZ}`;
  const cached = cache.get(key);
  if (cached !== undefined) return cached;
  const landmark = buildLandmark(regionX, regionZ, regionSize, sites);
  cache.set(key, landmark);
  if (cache.size > 96) cache.delete(cache.keys().next().value!);
  return landmark;
}
