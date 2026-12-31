import { sweptBodyBox } from "./wilds-body-sweep";
import { caveDirections } from "./wilds-cave-exterior";
import { caveBoundaries, CAVE_WALL_RELIEF } from "./wilds-cave-boundaries";
import { surfaceHeight, isCaveGround } from "./wilds-cave-floor";
import { frameHeight } from "./wilds-addressed-terrain";
import { WILDS_PLAYER_BODY_RADIUS, WILDS_PLAYER_BODY_HEIGHT } from "./wilds-player-body";
import { WILDS_SWIM_SURFACE_CLEARANCE } from './wilds-vertical-traversal';
import type { WildsObstacleIndex, WildsTerrainObstacle } from "./wilds-terrain-obstacles";
import { wildsDiscoverySiteDiagnostics, wildsMountainFieldValue, type WildsDiscoveryPhysicalNeighborhood, type WildsDiscoverySiteProjection, type WildsMountainField, type WildsMountainFieldNode, type WildsSiteSpaceState, type WildsSiteSurface } from "./wilds-discovery-sites";

const OUTER = "wildz.space.outer.v1";
const CELL = 16;
// A centre query also covers a shoulder over the next cell boundary.
// Longer sweeps use the range query rather than scanning the neighborhood.
const CONTACT_MARGIN = 1;
export const WILDS_SITE_PORTAL_INTERACTION_RADIUS = 3.2;
export const WILDS_SITE_PORTAL_CUE_RADIUS = 14;
const EMPTY = Object.freeze([]) as readonly never[];
type Point3 = Readonly<{ x: number; y: number; z: number }>;
type Box = Readonly<{ spaceId: string; center: Point3; halfExtents: Point3 }>;
type Index<T> = Map<string, Map<number, Map<number, readonly T[]>>>;
type RuntimeIndex = Readonly<{
  surfaces: Index<WildsSiteSurface>;
  solids: Index<WildsDiscoveryPhysicalNeighborhood["solids"][number]>;
  ceilings: Index<WildsDiscoveryPhysicalNeighborhood["ceilings"][number]>;
  encounters: Index<WildsDiscoveryPhysicalNeighborhood["encounterVolumes"][number]>;
  waters: Index<WildsDiscoveryPhysicalNeighborhood["waterVolumes"][number]>;
  mountains: Index<WildsMountainField>;
  discoveries: Map<number, Map<number, readonly WildsDiscoverySiteProjection[]>>;
  thresholds: ReadonlyMap<string,Point3>;
  interiorSites: ReadonlyMap<string, WildsDiscoverySiteProjection>;
}>;
export type WildsSiteRuntimeProjection = Readonly<{ version: "wildz.site-runtime.v1"; physical: WildsDiscoveryPhysicalNeighborhood; sites: readonly WildsDiscoverySiteProjection[] }>;
export type WildsSiteMovementOutput = { x: number; z: number; floorY: number; ceilingY: number; surfaceId: string | null; flooded: boolean; blocked: boolean; blockedByClimb: boolean };
export type WildsSiteDiscoveryOutput = { siteKey: string | null };

export function projectWildsSitePortalCue(distance: number) {
  if (!Number.isFinite(distance) || distance < 0 || distance > WILDS_SITE_PORTAL_CUE_RADIUS) return null;
  return distance <= WILDS_SITE_PORTAL_INTERACTION_RADIUS
    ? Object.freeze({ label: "Enter", action: "enter" as const })
    : Object.freeze({ label: "Cave entrance", action: null });
}

const cache = new WeakMap<WildsDiscoveryPhysicalNeighborhood, WildsSiteRuntimeProjection>();
const indexes = new WeakMap<WildsSiteRuntimeProjection, RuntimeIndex>();
let runtimeBuilds = 0, indexBuilds = 0, movementWrites = 0, aerialWrites = 0, cameraWrites = 0, encounterWrites = 0, discoveryWrites = 0, landingWrites = 0;
const q = (value: number) => Math.round(value * 1_000_000) / 1_000_000;
const point = (x: number, y: number, z: number): Point3 => Object.freeze({ x: q(x), y: q(y), z: q(z) });

function add<T extends Box>(index: Index<T>, value: T, padding = 0) {
  let space = index.get(value.spaceId);
  if (!space) { space = new Map(); index.set(value.spaceId, space); }
  const yaw = 'yaw' in value && typeof value.yaw === 'number' ? value.yaw : 0;
  const margin = 'id' in value && typeof value.id === 'string' && value.id.startsWith('construction-terrain:') ? .6 : 0;
  const c = Math.abs(Math.cos(yaw)), s = Math.abs(Math.sin(yaw)),
    hx = value.halfExtents.x * c + value.halfExtents.z * s + margin + padding,
    hz = value.halfExtents.x * s + value.halfExtents.z * c + margin + padding;
  const minX = Math.floor((value.center.x - hx) / CELL), maxX = Math.floor((value.center.x + hx) / CELL);
  const minZ = Math.floor((value.center.z - hz) / CELL), maxZ = Math.floor((value.center.z + hz) / CELL);
  for (let x = minX; x <= maxX; x += 1) {
    let column = space.get(x); if (!column) { column = new Map(); space.set(x, column); }
    for (let z = minZ; z <= maxZ; z += 1) { const bucket = column.get(z); if (bucket) (bucket as T[]).push(value); else column.set(z, [value]); }
  }
}
function at<T>(index: Index<T>, spaceId: string, x: number, z: number): readonly T[] { return index.get(spaceId)?.get(Math.floor(x / CELL))?.get(Math.floor(z / CELL)) ?? EMPTY; }
function buildIndex(physical: WildsDiscoveryPhysicalNeighborhood): RuntimeIndex {
  const surfaces: Index<WildsSiteSurface> = new Map(), solids: Index<WildsDiscoveryPhysicalNeighborhood["solids"][number]> = new Map();
  const ceilings: Index<WildsDiscoveryPhysicalNeighborhood["ceilings"][number]> = new Map(), encounters: Index<WildsDiscoveryPhysicalNeighborhood["encounterVolumes"][number]> = new Map();
  const waters: Index<WildsDiscoveryPhysicalNeighborhood["waterVolumes"][number]> = new Map();
  const mountains: Index<WildsMountainField> = new Map();
  const discoveries = new Map<number, Map<number, readonly WildsDiscoverySiteProjection[]>>();
  const thresholds = new Map<string,Point3>();
  const byKey = new Map(physical.sites.map(site => [site.key, site]));
  const interiorSites = new Map<string, WildsDiscoverySiteProjection>();
  physical.surfaces.forEach((v) => add(surfaces, v)); physical.solids.forEach((v) => add(solids, v, CONTACT_MARGIN)); physical.ceilings.forEach((v) => add(ceilings, v, WILDS_PLAYER_BODY_RADIUS)); physical.encounterVolumes.forEach((v) => add(encounters, v)); physical.waterVolumes.forEach((v) => add(waters, v)); physical.mountainFields.forEach((v) => add(mountains, v));
  physical.climbingLandmarks?.forEach(landmark => add(mountains, landmark.ridge));
  physical.sites.forEach((site) => {
    const minX = Math.floor((site.entrance.x - 14) / CELL), maxX = Math.floor((site.entrance.x + 14) / CELL);
    const minZ = Math.floor((site.entrance.z - 14) / CELL), maxZ = Math.floor((site.entrance.z + 14) / CELL);
    for (let x = minX; x <= maxX; x += 1) {
      let column = discoveries.get(x); if (!column) { column = new Map(); discoveries.set(x, column); }
      for (let z = minZ; z <= maxZ; z += 1) { const bucket = column.get(z); if (bucket) (bucket as WildsDiscoverySiteProjection[]).push(site); else column.set(z, [site]); }
    }
  });
  for (const portal of physical.portals) {
    if (portal.threshold) thresholds.set(portal.siteKey, portal.threshold);
    const site = byKey.get(portal.siteKey);
    if (site) interiorSites.set(portal.toSpaceId, site);
  }
  indexBuilds += 1; return { surfaces, solids, ceilings, encounters, waters, mountains, discoveries, thresholds, interiorSites };
}
export function prepareWildsSiteRuntime(physical: WildsDiscoveryPhysicalNeighborhood): WildsSiteRuntimeProjection {
  const cached = cache.get(physical); if (cached) return cached;
  const runtime = Object.freeze({ version: "wildz.site-runtime.v1" as const, physical, sites: physical.sites });
  indexes.set(runtime, buildIndex(physical)); cache.set(physical, runtime); runtimeBuilds += 1; return runtime;
}
function indexFor(runtime: WildsSiteRuntimeProjection) { const index = indexes.get(runtime); if (!index) throw new Error("wilds_site_runtime_not_prepared"); return index; }
// Only index the active interior. Keep generated walls out of the carried
// neighborhood, and reuse the existing solids for player excavations.
const indexedCaves = new WeakMap<WildsSiteRuntimeProjection,Set<string>>();
function solidIndex(runtime:WildsSiteRuntimeProjection, space:string) {
  const index=indexFor(runtime).solids;
  if (space===OUTER) return index;
  let seen=indexedCaves.get(runtime);
  if (!seen) indexedCaves.set(runtime,seen=new Set());
  if (seen.has(space)) return index;
  seen.add(space);
  const room=caveBoundaries(runtime.physical,space);
  if (room.portal && !room.dug) {
    const siteKey=room.portal.siteKey;
    room.spans.forEach(({center,halfExtents:h},i)=>{
      const halfExtents={x:h.x+CAVE_WALL_RELIEF,y:h.y,z:h.z+CAVE_WALL_RELIEF};
      add(index,{id:"cave-wall:"+space+":"+i,siteKey,spaceId:space,center,halfExtents},1);
    });
  }
  return index;
}

/** Reuse the admitted spatial index when a moving actor enters a new neighborhood. */
export function nearbyWildsSiteSolids(runtime: WildsSiteRuntimeProjection, spaceId: string, x: number, z: number, range: number) {
  const index = solidIndex(runtime,spaceId).get(spaceId);
  const result = new Set<WildsDiscoveryPhysicalNeighborhood["solids"][number]>();
  if (index) for (let i = Math.floor((x-range)/CELL); i <= Math.floor((x+range)/CELL); i++) {
    const column = index.get(i);
    if (!column) continue;
    for (let j = Math.floor((z-range)/CELL); j <= Math.floor((z+range)/CELL); j++) {
      for (const solid of column.get(j) ?? EMPTY) {
        if (solid.kind !== "mountain-envelope" && Math.abs(solid.center.x-x) <= range+solid.halfExtents.x
          && Math.abs(solid.center.z-z) <= range+solid.halfExtents.z) result.add(solid);
      }
    }
  }
  return [...result];
}
function surfaceAt(runtime: WildsSiteRuntimeProjection, spaceId: string, x: number, y: number, z: number) {
  let support: WildsSiteSurface | undefined;
  let nearest: WildsSiteSurface | undefined, distance = Number.POSITIVE_INFINITY;
  for (const surface of at(indexFor(runtime).surfaces, spaceId, x, z)) {
    if (Math.abs(x - surface.center.x) > surface.halfExtents.x + .000001 || Math.abs(z - surface.center.z) > surface.halfExtents.z + .000001 || y < surface.center.y - .75 || y > surface.center.y + 2.25) continue;
    if(surface.id.startsWith("wildz.support.component:") && surface.center.y>=y-.05 && surface.center.y<=y+.65
      && (!support || surface.center.y>support.center.y)
      && !at(indexFor(runtime).ceilings,spaceId,x,z).some(c=>Math.abs(x-c.center.x)<=c.halfExtents.x && Math.abs(z-c.center.z)<=c.halfExtents.z && c.center.y-c.halfExtents.y>surface.center.y+.01 && c.center.y-c.halfExtents.y<surface.center.y+1.55))support=surface;
    const next = Math.abs(y - surface.center.y); if (next < distance) { nearest = surface; distance = next; }
  }
  return support??nearest;
}
// A fallback elevation alone cannot establish a foothold outside the cave.
export function caveHasFooting(runtime:WildsSiteRuntimeProjection, space:string, x:number, y:number, z:number) {
  return !!surfaceAt(runtime,space,x,y,z);
}
function contains(value: Readonly<{ center: Point3; halfExtents: Point3 }>, x: number, y: number, z: number, margin = 0) { return Math.abs(x - value.center.x) <= value.halfExtents.x + margin && Math.abs(y - value.center.y) <= value.halfExtents.y && Math.abs(z - value.center.z) <= value.halfExtents.z + margin; }
function isBlocked(runtime: WildsSiteRuntimeProjection, spaceId: string, x: number, y: number, z: number, radius: number,
  sx = x, sy = y, sz = z, height = WILDS_PLAYER_BODY_HEIGHT) {
  let caveGap=Infinity;
  const span = Math.max(Math.abs(x - sx), Math.abs(z - sz));
  const solids = span + radius <= CONTACT_MARGIN
    ? at(solidIndex(runtime, spaceId), spaceId, x, z)
    : nearbyWildsSiteSolids(runtime, spaceId, (sx + x) / 2, (sz + z) / 2, span / 2 + radius);
  for (const solid of solids) {
    if (solid.kind === "mountain-envelope") continue;
    const { center: c, halfExtents: h } = solid;
    // Floors and steps have their own climbing and support rules. A rail,
    // post, resident or counter instead occupies its full visible height.
    if (solid.kind === "fixture"
      ? y >= c.y + h.y - .00001 || y + height <= c.y - h.y + .00001
      : Math.abs(y + .78 - c.y) > h.y) continue;
    const dx = Math.abs(x - c.x) - h.x, dz = Math.abs(z - c.z) - h.z;
    if (dx > radius || dz > radius) {
      if (span === 0 || dx > radius + span || dz > radius + span) continue;
      // Permit leaving a previous contact. A clear start must sweep the
      // segment even when both endpoints clear a thin post or corner.
      if (Math.abs(sx - c.x) <= h.x + radius && Math.abs(sz - c.z) <= h.z + radius) continue;
      if (sweptBodyBox(radius, sx, sz, x, z, c.x, c.z, h.x, h.z)) return true;
      continue;
    }
    if (solid.kind === "fixture") {
      // A pre-update save can be inside a newly admitted object. Allow
      // recovery only along an axis that increases face clearance.
      const px = sx - c.x, pz = sz - c.z;
      if (Math.abs(px) <= h.x + radius && Math.abs(pz) <= h.z + radius &&
          ((dx > Math.abs(px) - h.x + .000001 && px * (x - sx) >= 0) ||
           (dz > Math.abs(pz) - h.z + .000001 && pz * (z - sz) >= 0))) continue;
      return true;
    }
    if (spaceId!==OUTER && solid.id.startsWith("cave-wall:")) {
      const c=solid.center,h=solid.halfExtents;
      caveGap=Math.min(caveGap,Math.max(Math.abs(x-c.x)-h.x,Math.abs(z-c.z)-h.z));
      continue;
    }
    // At a drop the destination is already on the lower floor, but the back
    // of the capsule can still overlap the slab it is leaving. Only release
    // outward motion from its top or further separation along the same face.
    if (spaceId === OUTER && (solid.id.startsWith("wildz.climbing-landmark.v1:") || solid.id.includes(":crossing:"))) {
      const { center: c, halfExtents: h } = solid;
      const dx = x - c.x, dz = z - c.z, px = sx - c.x, pz = sz - c.z;
      const outsideX = Math.abs(dx) > h.x + .000001, outsideZ = Math.abs(dz) > h.z + .000001;
      const onTop = Math.abs(sy - c.y - h.y) <= .00001 && Math.abs(px) <= h.x + .000001 && Math.abs(pz) <= h.z + .000001;
      if (onTop && (outsideX || outsideZ) && y < sy) continue;
      // A row of adjacent stair blocks shares one wall. After stepping
      // down next to it, allow motion parallel to that face across seams.
      const alongRidge = solid.id.startsWith("wildz.climbing-landmark.v1:") && (sx !== x || sz !== z);
      if (alongRidge && ((outsideX && dx === px && Math.abs(pz) <= h.z) ||
        (outsideZ && dz === pz && (Math.abs(px) <= h.x || solid.id.includes(":rock:return-"))))) continue;
      if (Math.abs(px) <= h.x + radius && Math.abs(pz) <= h.z + radius &&
        ((outsideX && Math.abs(px) > h.x && px * (x - sx) > 0) ||
         (outsideZ && Math.abs(pz) > h.z && pz * (z - sz) > 0))) continue;
    }
    return true;
  }
  // A saved corner may overlap several facets. Measure clearance from the
  // entire rock face so a neighbouring facet cannot prevent backing out.
  if (caveGap!==Infinity) {
    for (const solid of solids) {
      if (!solid.id.startsWith("cave-wall:") || !contains(solid,sx,sy+.78,sz,radius)) continue;
      const c=solid.center,h=solid.halfExtents;
      if (Math.max(Math.abs(sx-c.x)-h.x,Math.abs(sz-c.z)-h.z)<caveGap) return false;
    }
    return true;
  }
  return false;
}
// A short reach between two bodies. Use the same nearby solid index as walking.
export function wildsSiteReachClear(runtime: WildsSiteRuntimeProjection, spaceId: string, x: number, y: number, z: number, dx: number, dz: number) {
  for (let i=1; i<=5; i++) {
    if (isBlocked(runtime,spaceId,x+dx*i/6,y,z+dz*i/6,.1)) return false;
  }
  return true;
}
export function wildsSiteHeadroomIsClear(runtime: WildsSiteRuntimeProjection, spaceId: string, x: number, footY: number, z: number, height: number, radius = WILDS_PLAYER_BODY_RADIUS) {
  for (const ceiling of at(indexFor(runtime).ceilings, spaceId, x, z)) {
    if (footY >= ceiling.center.y + ceiling.halfExtents.y - .00001 || footY + height <= ceiling.center.y - ceiling.halfExtents.y + .00001) continue;
    const dx = Math.max(0, Math.abs(x - ceiling.center.x) - ceiling.halfExtents.x);
    const dz = Math.max(0, Math.abs(z - ceiling.center.z) - ceiling.halfExtents.z);
    if (dx * dx + dz * dz < radius * radius) return false;
  }
  return true;
}
function mountainFieldAt(runtime: WildsSiteRuntimeProjection, spaceId: string, x: number, z: number): WildsMountainField | undefined;
function mountainFieldAt(runtime: WildsSiteRuntimeProjection, spaceId: string, x: number, z: number, fallback: number): number;
function mountainFieldAt(runtime: WildsSiteRuntimeProjection, spaceId: string, x: number, z: number, fallback?: number) {
  let selected: WildsMountainField | undefined;
  let highest = Number.NEGATIVE_INFINITY;
  const fields = at(indexFor(runtime).mountains, spaceId, x, z);
  for (let i=0; i<fields.length; ++i) {
    const field = fields[i]!;
    const top = wildsMountainFieldValue(field, x, z, "topY");
    if (Number.isFinite(top) && top > highest) { selected = field; highest = top; }
  }
  // A ridge is rock over the original ground. Its buried skirt must not
  // replace a higher trail, rock approach or water bank.
  if (selected?.id.endsWith(":spine") && highest < frameHeight(x, z, runtime.physical.origin)) return fallback;
  // Ground queries already evaluated the winning triangle above. Keep the
  // field-returning path for callers that also need its identity.
  return fallback === undefined ? selected : selected ? highest : fallback;
}
// Reuse the movement index, including climbing spines. A peak belongs to the
// immutable field, so crossing a region boundary never pins a whole runtime.
const peaks = new WeakMap<WildsMountainField, WildsMountainFieldNode>();
export function wildsSummitAt(runtime: WildsSiteRuntimeProjection, spaceId: string, player: {x:number;z:number},
  feet: Pick<import("./wilds-vertical-traversal").WildsVerticalTraversalState,"layer"|"worldY"|"jumpVelocity"|"ledge"|"passiveFall">) {
  if (spaceId !== OUTER || feet.layer !== "ground" || feet.jumpVelocity !== undefined || feet.ledge || feet.passiveFall) return;
  const {x,z} = player;
  const field = mountainFieldAt(runtime,spaceId,x,z);
  if (!field || !(field.id.startsWith("mountain-field:") || field.id.endsWith(":spine"))) return;
  const floor = wildsMountainFieldValue(field,x,z,"topY");
  if (!(Math.abs(feet.worldY-floor) <= .12) || floor-wildsMountainFieldValue(field,x,z,"baseY") < 2 ||
      crossingFloorAt(runtime,spaceId,x,z) || constructionGroundAt(runtime,spaceId,x,z)) return;
  let peak = peaks.get(field);
  if (!peak) {
    peak = field.nodes.reduce((highest,node) => node.topY > highest.topY ? node : highest);
    peaks.set(field,peak);
  }
  if (peak.topY-floor <= .55 && Math.hypot(peak.x-x,peak.z-z) <= 1.8) return field.id;
}

function crossingFloorAt(runtime: WildsSiteRuntimeProjection, spaceId: string, x: number, z: number,
  surfaces = at(indexFor(runtime).surfaces, spaceId, x, z)) {
  let top: WildsSiteSurface | undefined;
  for (let i=0; i<surfaces.length; ++i) {
    const floor = surfaces[i]!;
    if (floor.kind === 'crossing-floor' && Math.abs(x - floor.center.x) <= floor.halfExtents.x + .000001
      && Math.abs(z - floor.center.z) <= floor.halfExtents.z + .000001 && (!top || floor.center.y > top.center.y)) top = floor;
  }
  return top;
}
/** Visual contact only. Grading is baked into the soil mesh, and the
 * mountain renderer omits whole cells with no added relief. */
export function wildsVisibleFootSupport(runtime: WildsSiteRuntimeProjection, spaceId: string, x: number, z: number, soil: number, floor = Infinity) {
  const index = indexFor(runtime);
  return visibleSupport(x, z, soil, floor, crossingFloorAt(runtime, spaceId, x, z, at(index.surfaces, spaceId, x, z)),
    at(index.mountains, spaceId, x, z));
}

/** Cache only the immutable spatial buckets for the current site. Each
 * vertex still samples the actual triangle, ledge and reachable floor. */
export function createWildsFootSupport(runtime: WildsSiteRuntimeProjection, spaceId: string) {
  const index = indexFor(runtime);
  let cellX = NaN, cellZ = NaN;
  let surfaces: readonly WildsSiteSurface[] = EMPTY, fields: readonly WildsMountainField[] = EMPTY;
  return (x: number, z: number, soil: number, floor = Infinity) => {
    const ix = Math.floor(x / CELL), iz = Math.floor(z / CELL);
    if (ix !== cellX || iz !== cellZ) {
      cellX = ix;
      cellZ = iz;
      surfaces = at(index.surfaces, spaceId, x, z);
      fields = at(index.mountains, spaceId, x, z);
    }
    if (!surfaces.length && !fields.length) return soil;
    return visibleSupport(x, z, soil, floor, crossingFloorAt(runtime, spaceId, x, z, surfaces), fields);
  };
}

function visibleSupport(x: number, z: number, soil: number, floor: number,
  crossing: WildsSiteSurface | undefined, fields: readonly WildsMountainField[]) {
  // Adjacent vaults and handholds above a reachable step are walls
  // for the grounded rig. Climbing owns the transition onto that shelf.
  let height = crossing && crossing.center.y <= floor + .4 ? Math.max(soil, crossing.center.y) : soil;
  for (let i=0; i<fields.length; ++i) {
    const field = fields[i]!;
    if (field.id.startsWith("construction-terrain:")) continue;
    const top = wildsMountainFieldValue(field, x, z, "topY", field.id.startsWith("mountain-field:"));
    if (top > height) height = top;
  }
  return height;
}

export function wildsSiteRuntimeGroundY(runtime: WildsSiteRuntimeProjection, spaceId: string, x: number, z: number, fallback: number) {
  if (spaceId!==OUTER) {
    const floor=surfaceAt(runtime,spaceId,x,fallback,z);
    if (floor) return surfaceHeight(runtime.physical,floor,x,z);
  }
  const surfaces = at(indexFor(runtime).surfaces, spaceId, x, z);
  if (surfaces.length) {
    const grading = constructionGroundAt(runtime, spaceId, x, z, surfaces);
    if (grading) return grading.center.y;
    const crossing = crossingFloorAt(runtime, spaceId, x, z, surfaces);
    if (crossing) return crossing.center.y;
  }
  return mountainFieldAt(runtime, spaceId, x, z, fallback);
}
// Search only on rock and only as the formation target changes. Use a fixed
// angular order so changing the creature never rolls a new side of the ledge.
// Traffic still sweeps the body to the selected foothold.
const ledgeDirections = [0,1,-1,2,-2,3,-3,4,-4,5,-5,6].map(i =>
  [Math.cos(i*Math.PI/6), Math.sin(i*Math.PI/6)] as const);
export function summitFormation(runtime: WildsSiteRuntimeProjection, spaceId: string, player: {x:number;z:number},
  floorY:number, x:number, z:number, radius=.58*.82) {
  if (spaceId!==OUTER || !at(indexFor(runtime).mountains,spaceId,player.x,player.z).length) return;
  const field=mountainFieldAt(runtime,spaceId,player.x,player.z);
  if (!field || Math.abs(wildsMountainFieldValue(field,player.x,player.z,"topY")-floorY)>.12) return;
  const dx=x-player.x, dz=z-player.z, preferred=Math.hypot(dx,dz);
  if (!preferred) return;
  const minimum=WILDS_PLAYER_BODY_RADIUS+radius+.07;
  const paw=radius*.72;
  let best=Infinity, bx=0, by=0, bz=0;
  for (let ring=0;ring<2;ring++) {
    if (ring && preferred<=minimum) break;
    const scale=(ring ? minimum : Math.max(preferred,minimum))/preferred;
    for (const [c,s] of ledgeDirections) {
      const tx=player.x+(dx*c-dz*s)*scale, tz=player.z+(dz*c+dx*s)*scale;
      const y=wildsSiteRuntimeGroundY(runtime,spaceId,tx,tz,NaN);
      const rise=Math.abs(y-floorY);
      if (!Number.isFinite(y) || rise>Math.min(best,1.2)) continue;
      const edge=Math.max(
        Math.abs(wildsSiteRuntimeGroundY(runtime,spaceId,tx+paw,tz,-Infinity)-y),
        Math.abs(wildsSiteRuntimeGroundY(runtime,spaceId,tx-paw,tz,-Infinity)-y),
        Math.abs(wildsSiteRuntimeGroundY(runtime,spaceId,tx,tz+paw,-Infinity)-y),
        Math.abs(wildsSiteRuntimeGroundY(runtime,spaceId,tx,tz-paw,-Infinity)-y));
      if (wildsMountainFootprintTop(runtime,spaceId,tx,tz,radius)>y+radius*.4) continue;
      if (rise<=.32 && edge<=.19) return {x:tx,y,z:tz};
      const score=rise+edge*2+(1-c)*.1;
      if (score<best) {best=score; bx=tx; by=y; bz=tz;}
    }
  }
  if (Number.isFinite(best)) return {x:bx,y:by,z:bz};
  // A one-person pinnacle may have no safe shoulder. Look for an
  // adjacent shelf instead of forcing the follower into the rock skirt.
  if (Math.abs(floorY-field.center.y-field.halfExtents.y)>.55) return;
  const usualY=wildsSiteRuntimeGroundY(runtime,spaceId,x,z,NaN);
  if (Number.isFinite(usualY) && wildsMountainFootprintTop(runtime,spaceId,x,z,radius)<=usualY+radius*.4) return;
  for (const distance of [1.55,2.1,2.75]) {
    for (const [c,s] of ledgeDirections) {
      const tx=player.x+(dx*c-dz*s)*distance/preferred, tz=player.z+(dz*c+dx*s)*distance/preferred;
      const y=wildsSiteRuntimeGroundY(runtime,spaceId,tx,tz,NaN);
      if (!Number.isFinite(y) || Math.abs(floorY-y)>=best ||
          wildsMountainFootprintTop(runtime,spaceId,tx,tz,radius)>y+radius*.4) continue;
      if (Math.min(wildsSiteRuntimeGroundY(runtime,spaceId,tx+paw,tz,-Infinity),
          wildsSiteRuntimeGroundY(runtime,spaceId,tx-paw,tz,-Infinity),
          wildsSiteRuntimeGroundY(runtime,spaceId,tx,tz+paw,-Infinity),
          wildsSiteRuntimeGroundY(runtime,spaceId,tx,tz-paw,-Infinity))<y-.42) continue;
      best=Math.abs(floorY-y); bx=tx; by=y; bz=tz;
    }
    if (Number.isFinite(best)) return {x:bx,y:by,z:bz};
  }
}

function constructionGroundAt(runtime: WildsSiteRuntimeProjection, spaceId: string, x: number, z: number,
  surfaces = at(indexFor(runtime).surfaces, spaceId, x, z)) {
  let selected: WildsSiteSurface | undefined, nearest = Infinity;
  for (let i=0; i<surfaces.length; ++i) {
    const surface = surfaces[i]!;
    if (!surface.id.startsWith('construction-terrain:')) continue;
    const dx = x - surface.center.x, dz = z - surface.center.z, c = Math.cos(surface.yaw ?? 0), s = Math.sin(surface.yaw ?? 0);
    const distance = Math.max(Math.abs(dx * c - dz * s) - surface.halfExtents.x, Math.abs(dx * s + dz * c) - surface.halfExtents.z);
    if (distance <= .6 && distance < nearest) { selected = surface; nearest = distance; }
  }
  return selected;
}
function triangleContains(ax: number, az: number, bx: number, bz: number, cx: number, cz: number, x: number, z: number) {
  const first = (bx - ax) * (z - az) - (bz - az) * (x - ax);
  const second = (cx - bx) * (z - bz) - (cz - bz) * (x - bx);
  const third = (ax - cx) * (z - cz) - (az - cz) * (x - cx);
  return (first >= -.000001 && second >= -.000001 && third >= -.000001)
    || (first <= .000001 && second <= .000001 && third <= .000001);
}
function edgeCircleMaximum(ax: number, az: number, ah: number, bx: number, bz: number, bh: number, x: number, z: number, radius: number) {
  const dx = bx - ax;
  const dz = bz - az;
  const ox = ax - x;
  const oz = az - z;
  const a = dx * dx + dz * dz;
  if (a <= .000000000001) return Number.NEGATIVE_INFINITY;
  const b = 2 * (ox * dx + oz * dz);
  const c = ox * ox + oz * oz - radius * radius;
  const discriminant = b * b - 4 * a * c;
  if (discriminant < 0) return Number.NEGATIVE_INFINITY;
  const root = Math.sqrt(Math.max(0, discriminant));
  const first = (-b - root) / (2 * a);
  const second = (-b + root) / (2 * a);
  let maximum = Number.NEGATIVE_INFINITY;
  if (first >= 0 && first <= 1) maximum = ah + (bh - ah) * first;
  if (second >= 0 && second <= 1) maximum = Math.max(maximum, ah + (bh - ah) * second);
  return maximum;
}
type MountainCircleValue = "baseY" | "topY" | "rise";
function mountainNodeValue(node: WildsMountainFieldNode, key: MountainCircleValue) {
  return key === "rise" ? node.topY - node.baseY : node[key];
}
function triangleCircleMaximum(a: WildsMountainFieldNode, b: WildsMountainFieldNode, c: WildsMountainFieldNode, x: number, z: number, radius: number, key: MountainCircleValue) {
  const ah = mountainNodeValue(a, key), bh = mountainNodeValue(b, key), ch = mountainNodeValue(c, key);
  const radiusSquared = radius * radius;
  let maximum = Number.NEGATIVE_INFINITY;
  if ((a.x - x) ** 2 + (a.z - z) ** 2 <= radiusSquared + .000001) maximum = Math.max(maximum, ah);
  if ((b.x - x) ** 2 + (b.z - z) ** 2 <= radiusSquared + .000001) maximum = Math.max(maximum, bh);
  if ((c.x - x) ** 2 + (c.z - z) ** 2 <= radiusSquared + .000001) maximum = Math.max(maximum, ch);
  maximum = Math.max(maximum,
    edgeCircleMaximum(a.x, a.z, ah, b.x, b.z, bh, x, z, radius),
    edgeCircleMaximum(b.x, b.z, bh, c.x, c.z, ch, x, z, radius),
    edgeCircleMaximum(c.x, c.z, ch, a.x, a.z, ah, x, z, radius));
  const determinant = (b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z);
  if (Math.abs(determinant) <= .000000000001) return maximum;
  const gradientX = ((bh - ah) * (c.z - a.z) - (ch - ah) * (b.z - a.z)) / determinant;
  const gradientZ = ((b.x - a.x) * (ch - ah) - (c.x - a.x) * (bh - ah)) / determinant;
  const gradientLength = Math.hypot(gradientX, gradientZ);
  const candidateX = gradientLength > .000000000001 ? x + gradientX / gradientLength * radius : x;
  const candidateZ = gradientLength > .000000000001 ? z + gradientZ / gradientLength * radius : z;
  if (triangleContains(a.x, a.z, b.x, b.z, c.x, c.z, candidateX, candidateZ)) {
    maximum = Math.max(maximum, ah + gradientX * (candidateX - a.x) + gradientZ * (candidateZ - a.z));
  }
  return maximum;
}
function mountainCircleValue(runtime: WildsSiteRuntimeProjection, spaceId: string, x: number, z: number, radius: number, key: MountainCircleValue) {
  const index = indexFor(runtime).mountains.get(spaceId);
  if (!index) return Number.NEGATIVE_INFINITY;
  let previous: WildsMountainField | undefined;
  const minCellX = Math.floor((x - radius) / CELL), maxCellX = Math.floor((x + radius) / CELL);
  const minCellZ = Math.floor((z - radius) / CELL), maxCellZ = Math.floor((z + radius) / CELL);
  let maximum = Number.NEGATIVE_INFINITY;
  for (let cellX = minCellX; cellX <= maxCellX; cellX += 1) {
    for (let cellZ = minCellZ; cellZ <= maxCellZ; cellZ += 1) {
      const fields = index.get(cellX)?.get(cellZ);
      if (!fields) continue;
      for (let i=0; i<fields.length; ++i) {
        const field = fields[i]!;
        // The same ridge can own several buckets at a seam. Each visit
        // below covers the entire query disk, including its adjacent cells.
        if (previous === field) continue;
        previous = field;
        const minX = field.center.x - field.halfExtents.x;
        const maxX = field.center.x + field.halfExtents.x;
        const minZ = field.center.z - field.halfExtents.z;
        const maxZ = field.center.z + field.halfExtents.z;
        const closestX = Math.max(minX, Math.min(maxX, x));
        const closestZ = Math.max(minZ, Math.min(maxZ, z));
        if ((closestX - x) ** 2 + (closestZ - z) ** 2 > radius * radius + .000001) continue;
        const stepX = (maxX - minX) / (field.columns - 1);
        const stepZ = (maxZ - minZ) / (field.rows - 1);
        const firstColumn = Math.max(0, Math.min(field.columns - 2, Math.floor((x - radius - minX) / stepX)));
        const lastColumn = Math.max(0, Math.min(field.columns - 2, Math.floor((x + radius - minX) / stepX)));
        const firstRow = Math.max(0, Math.min(field.rows - 2, Math.floor((z - radius - minZ) / stepZ)));
        const lastRow = Math.max(0, Math.min(field.rows - 2, Math.floor((z + radius - minZ) / stepZ)));
        for (let row = firstRow; row <= lastRow; row += 1) {
          for (let column = firstColumn; column <= lastColumn; column += 1) {
            const northwest = field.nodes[row * field.columns + column]!;
            const northeast = field.nodes[row * field.columns + column + 1]!;
            const southwest = field.nodes[(row + 1) * field.columns + column]!;
            const southeast = field.nodes[(row + 1) * field.columns + column + 1]!;
            maximum = Math.max(maximum,
              triangleCircleMaximum(northwest, northeast, southwest, x, z, radius, key),
              triangleCircleMaximum(southeast, southwest, northeast, x, z, radius, key));
          }
        }
      }
    }
  }
  return maximum;
}
function floorAndCeiling(output: { floorY: number; ceilingY: number; flooded: boolean; surfaceId?: string | null; waterSurfaceY?: number }, runtime: WildsSiteRuntimeProjection, spaceId: string, x: number, y: number, z: number, fallback: number) {
  const surface = surfaceAt(runtime, spaceId, x, y, z); if ("surfaceId" in output) output.surfaceId = surface?.id ?? null;
  output.floorY = surface ? surfaceHeight(runtime.physical, surface, x, z) : fallback; output.ceilingY = Number.POSITIVE_INFINITY; output.flooded = surface?.flooded ?? false;
  const mountain = mountainFieldAt(runtime, spaceId, x, z);
  if (mountain) { output.floorY = wildsMountainFieldValue(mountain, x, z, "topY"); output.flooded = false; if ("surfaceId" in output) output.surfaceId = mountain.id; }
  const crossing = crossingFloorAt(runtime, spaceId, x, z);
  if (crossing) { output.floorY = crossing.center.y; output.flooded = false; if ('surfaceId' in output) output.surfaceId = crossing.id; }
  const grading = constructionGroundAt(runtime, spaceId, x, z);
  if (grading) { output.floorY = grading.center.y; output.flooded = false; if ('surfaceId' in output) output.surfaceId = grading.id; }
  for (const ceiling of at(indexFor(runtime).ceilings, spaceId, x, z)) { if (Math.abs(x - ceiling.center.x) > ceiling.halfExtents.x || Math.abs(z - ceiling.center.z) > ceiling.halfExtents.z) continue; const underside = ceiling.center.y - ceiling.halfExtents.y; if (underside >= output.floorY && underside < output.ceilingY) output.ceilingY = underside; }
  if ("waterSurfaceY" in output) output.waterSurfaceY = Number.NaN;
  for (const water of at(indexFor(runtime).waters, spaceId, x, z)) {
    // Falling streams have no horizontal swimming surface. Their receiving
    // pool supplies buoyancy; using the stream's source height lifts swimmers.
    if (water.kind === "waterfall") continue;
    if (!contains(water, x, Math.min(Math.max(y, water.center.y - water.halfExtents.y), water.center.y + water.halfExtents.y), z)) continue;
    if (output.floorY > water.center.y + water.halfExtents.y + .05) continue;
    output.flooded = true;
    if ("waterSurfaceY" in output) { const priorWaterSurface = typeof output.waterSurfaceY === "number" && Number.isFinite(output.waterSurfaceY) ? output.waterSurfaceY : Number.NEGATIVE_INFINITY; output.waterSurfaceY = Math.max(priorWaterSurface, water.center.y + water.halfExtents.y); }
  }
  return surface;
}
// Sample the same indexed triangles as the player, including climbing
// spines and ridges in adjacent cells. A center ray misses vertical skirts.
export function wildsMountainFootprintTop(runtime: WildsSiteRuntimeProjection, spaceId: string,
  x: number, z: number, radius: number) {
  return mountainCircleValue(runtime, spaceId, x, z, radius, "topY");
}

function mountainObstruction(runtime: WildsSiteRuntimeProjection, spaceId: string, x: number, y: number, z: number, radius: number) {
  const top = mountainCircleValue(runtime, spaceId, x, z, radius, "topY");
  if (!Number.isFinite(top) || top <= y) return 0;
  const rise = mountainCircleValue(runtime, spaceId, x, z, radius, "rise");
  return rise > 2.2 ? top - y : 0;
}
export function writeWildsSiteRuntimeMovement(output: WildsSiteMovementOutput, runtime: WildsSiteRuntimeProjection, spaceId: string, sx: number, sy: number, sz: number, tx: number, tz: number, radius: number, fallback = sy, canClimb = false, airborneWorldY?: number, groundBodyHeight?: number) {
  movementWrites += 1; output.blockedByClimb = false;
  const interior = spaceId !== OUTER;
  const airborne = Number.isFinite(airborneWorldY);
  const targetY = airborne ? airborneWorldY! : interior ? sy : fallback;
  // Only query a slope once per candidate. A blocked diagonal and each
  // possible slide have different floors, even within one triangle.
  let sourceObstruction: number | undefined, sourceGroundY: number | undefined;
  let blockedByClimb = false;
  const blockedAt = (x: number, z: number, surface: WildsSiteSurface | undefined, footY: number) => {
    const crossing = crossingFloorAt(runtime, spaceId, x, z);
    const collisionY = airborne ? targetY : crossing?.center.y ?? footY;
    if ((interior && !surface) || (!airborne && crossing !== undefined && crossing.center.y > sy + .54)
      || isBlocked(runtime, spaceId, x, collisionY, z, radius, sx, sy, sz, groundBodyHeight)) return true;
    if (interior && surface && isCaveGround(surface) && radius > 0) {
      // A chamber ends at its exposed rim. Test the leading shoulder only
      // near that rim so joined galleries and excavations stay open and
      // players saved flush against an old wall can always step back.
      const dx = x - surface.center.x, dz = z - surface.center.z;
      if (Math.abs(dx) + radius > surface.halfExtents.x && dx * (x - sx) > 0
        && !surfaceAt(runtime, spaceId, x + Math.sign(dx)*radius, targetY, z)) return true;
      if (Math.abs(dz) + radius > surface.halfExtents.z && dz * (z - sz) > 0
        && !surfaceAt(runtime, spaceId, x, targetY, z + Math.sign(dz)*radius)) return true;
    }
    if (airborne) {
      const top = mountainCircleValue(runtime, spaceId, x, z, radius, "topY");
      return Number.isFinite(top) && top + .35 > airborneWorldY!;
    }
    if (!canClimb) {
      const obstruction = mountainObstruction(runtime, spaceId, x, sy, z, radius);
      if (obstruction > .05) {
        sourceGroundY ??= wildsSiteRuntimeGroundY(runtime, spaceId, sx, sz, sy);
        // Shoulders may overlap a higher face while the feet follow a
        // contour. Keep other mountains and stationary clearance tests strict.
        const floor = wildsSiteRuntimeGroundY(runtime, spaceId, x, z, frameHeight(x, z, runtime.physical.origin));
        const rise = floor - sourceGroundY;
        const ridge = rise <= .54 && Math.abs(sy - sourceGroundY) < .08 &&
          (crossing?.siteKey.startsWith("wildz.climbing-landmark.v1:") ||
           at(indexFor(runtime).mountains, spaceId, sx, sz).some(field =>
             field.id.endsWith(":spine") && Math.abs(sx - field.center.x) <= field.halfExtents.x + radius
             && Math.abs(sz - field.center.z) <= field.halfExtents.z + radius));
        // A shallow dip has higher rock on BOTH sides of the step. A
        // continuous uphill slope still needs a climbing companion.
        const contour = ridge && (rise <= .000001 || wildsSiteRuntimeGroundY(runtime, spaceId,
          sx + (sx - x), sz + (sz - z), -Infinity) > sourceGroundY + .02);
        if (rise >= -.03 && !contour) {
          sourceObstruction ??= mountainObstruction(runtime, spaceId, sx, sy, sz, radius);
          if (obstruction >= sourceObstruction - .000001) {
            if (x === tx && z === tz) blockedByClimb = true;
            return true;
          }
        }
      }
    }
    return groundBodyHeight !== undefined && !wildsSiteHeadroomIsClear(runtime, spaceId, x, crossing?.center.y ?? (surface ? surfaceHeight(runtime.physical, surface, x, z) : footY), z, groundBodyHeight, radius);
  };
  const groundAt = (x: number, z: number) => airborne || interior ? targetY :
    wildsSiteRuntimeGroundY(runtime, spaceId, x, z, groundBodyHeight === undefined ? sy : frameHeight(x, z, runtime.physical.origin));
  let x = tx, z = tz, surface = surfaceAt(runtime, spaceId, x, targetY, z);
  const blocked = blockedAt(x, z, surface, targetY);
  if (blocked) {
    const xSurface = surfaceAt(runtime, spaceId, tx, targetY, sz);
    if (tx !== sx && tz !== sz && !blockedAt(tx, sz, xSurface, groundAt(tx, sz))) { z = sz; surface = xSurface; }
    else {
      const zSurface = surfaceAt(runtime, spaceId, sx, targetY, tz);
      if (tx !== sx && tz !== sz && !blockedAt(sx, tz, zSurface, groundAt(sx, tz))) { x = sx; surface = zSurface; }
      else {
        x = sx; z = sz; surface = surfaceAt(runtime, spaceId, x, sy, z);
        // At a rough corner a straight step can snag even with an open
        // shoulder. Try short forward glances, never crossing a missing floor.
        const dx=tx-sx, dz=tz-sz;
        if (interior && !airborne && dx*dx+dz*dz<=.64 && (dx || dz)) {
          for (let turn=-1; turn<=1; turn+=2) {
            const cx=sx+dx*.62-dz*.52*turn, cz=sz+dz*.62+dx*.52*turn;
            const candidate=surfaceAt(runtime,spaceId,cx,sy,cz);
            if (!candidate || blockedAt(cx,cz,candidate,sy)) continue;
            const mx=(cx+sx)/2,mz=(cz+sz)/2;
            if (blockedAt(mx,mz,surfaceAt(runtime,spaceId,mx,sy,mz),sy)) continue;
            x=cx; z=cz; surface=candidate;
            break;
          }
        }
      }
    }
  }
  output.x = q(x); output.z = q(z); output.blocked = blocked && x === sx && z === sz; output.blockedByClimb = output.blocked && blockedByClimb;
  // Air height is a collision query, never the persistent ground/frame origin.
  // Without an authored surface, keep the caller's terrain floor underneath flight.
  const floorFallback = !interior && !airborne
    ? frameHeight(output.x, output.z, runtime.physical.origin)
    : airborne ? fallback : targetY;
  const landingY = surface && isCaveGround(surface)
    ? surfaceHeight(runtime.physical, surface, output.x, output.z) : surface?.center.y ?? targetY;
  floorAndCeiling(output, runtime, spaceId, output.x, landingY, output.z, floorFallback); return output;
}
export function writeWildsSiteRuntimeCamera(output: { floorY: number; ceilingY: number; flooded: boolean; waterSurfaceY: number }, runtime: WildsSiteRuntimeProjection, spaceId: string, x: number, y: number, z: number) { cameraWrites += 1; floorAndCeiling(output, runtime, spaceId, x, y, z, y); return output; }
export function wildsSiteRuntimeCameraIsFlooded(camera: Readonly<{ floorY: number; flooded: boolean; waterSurfaceY: number }>) {
  return camera.flooded && Number.isFinite(camera.waterSurfaceY) && camera.floorY <= camera.waterSurfaceY + .05;
}
function crossingPoolAt(runtime: WildsSiteRuntimeProjection, spaceId: string, x: number, z: number) {
  if (spaceId !== OUTER) return undefined;
  return at(indexFor(runtime).waters, spaceId, x, z).find(water => water.kind === 'pool'
    && runtime.physical.portals.some(portal => portal.siteKey === water.siteKey && portal.requiresSubmersion)
    && Math.abs(x - water.center.x) <= water.halfExtents.x && Math.abs(z - water.center.z) <= water.halfExtents.z);
}
export function wildsSiteRuntimeRequiresSwimming(runtime: WildsSiteRuntimeProjection, spaceId: string, x: number, z: number, floorY: number) {
  const pool = crossingPoolAt(runtime, spaceId, x, z);
  return !!pool && pool.center.y + pool.halfExtents.y - floorY >= WILDS_SWIM_SURFACE_CLEARANCE;
}
export function writeWildsSiteRuntimeAerialCollision(output: { obstacleTopY: number; ceilingY: number; protectedAirspace: boolean; blockerId: string | null; floorY?: number; flooded?: boolean; waterSurfaceY?: number }, runtime: WildsSiteRuntimeProjection, spaceId: string, x: number, footY: number, z: number, height: number, radius: number, fallbackFloorY = footY) {
  aerialWrites += 1; output.obstacleTopY = Number.NaN; output.ceilingY = Number.NaN; output.protectedAirspace = false; output.blockerId = null; const headY = footY + height;
  if ("floorY" in output && "flooded" in output) floorAndCeiling(output as { floorY: number; ceilingY: number; flooded: boolean; waterSurfaceY?: number }, runtime, spaceId, x, footY, z, fallbackFloorY);
  for (const ceiling of at(indexFor(runtime).ceilings, spaceId, x, z)) {
    if (Math.abs(x - ceiling.center.x) > ceiling.halfExtents.x + radius || Math.abs(z - ceiling.center.z) > ceiling.halfExtents.z + radius) continue;
    const underside = ceiling.center.y - ceiling.halfExtents.y;
    const top = ceiling.center.y + ceiling.halfExtents.y;
    if (footY >= top + .000001) continue;
    if (!Number.isFinite(output.ceilingY) || underside < output.ceilingY) { output.ceilingY = underside; output.blockerId = ceiling.id; }
    if (headY > underside + .000001) { output.protectedAirspace = true; output.blockerId = ceiling.id; }
  }
  for (const solid of at(solidIndex(runtime,spaceId), spaceId, x, z)) { if (solid.kind === "mountain-envelope" || Math.abs(x - solid.center.x) > solid.halfExtents.x + radius || Math.abs(z - solid.center.z) > solid.halfExtents.z + radius) continue; const min = solid.center.y - solid.halfExtents.y, max = solid.center.y + solid.halfExtents.y; if (footY <= max && headY >= min && (!Number.isFinite(output.obstacleTopY) || max > output.obstacleTopY)) { output.obstacleTopY = max; output.blockerId = solid.id; } }
  return output;
}
export function writeWildsSiteRuntimeEncounter(output: { siteKey: string | null; spaceId: string; layer: WildsDiscoveryPhysicalNeighborhood["encounterVolumes"][number]["layer"]; minY: number; maxY: number }, runtime: WildsSiteRuntimeProjection, spaceId: string, x: number, y: number, z: number) {
  encounterWrites += 1; output.siteKey = null; output.spaceId = spaceId; output.layer = "ground"; output.minY = q(y - .65); output.maxY = q(y + .65);
  for (const volume of at(indexFor(runtime).encounters, spaceId, x, z)) if (contains(volume, x, y, z)) { output.siteKey = volume.siteKey; output.layer = volume.layer; output.minY = q(Math.max(volume.center.y - volume.halfExtents.y, y - .85)); output.maxY = q(Math.min(volume.center.y + volume.halfExtents.y, y + .85)); break; } return output;
}
export function writeWildsSiteRuntimeDiscovery(output: WildsSiteDiscoveryOutput, runtime: WildsSiteRuntimeProjection, spaceId: string, x: number, y: number, z: number, radius = 8) {
  discoveryWrites += 1; output.siteKey = null; const index = indexFor(runtime);
  if (spaceId !== OUTER) { output.siteKey = index.interiorSites.get(spaceId)?.key ?? null; return output; }
  let nearest = Number.POSITIVE_INFINITY;
  const bucket = index.discoveries.get(Math.floor(x / CELL))?.get(Math.floor(z / CELL)) ?? EMPTY;
  for (const site of bucket) {
    const entrance = index.thresholds.get(site.key) ?? site.entrance;
    const distance = Math.hypot(entrance.x - x, entrance.z - z);
    if (distance <= radius && distance < nearest && Math.abs(entrance.y - y) <= Math.max(6, site.collisionEnvelope.halfExtents.y)) { output.siteKey = site.key; nearest = distance; }
  }
  return output;
}
export function writeWildsSiteRuntimeLanding(output: { x: number; z: number; floorY: number; found: boolean }, runtime: WildsSiteRuntimeProjection, spaceId: string, requestedX: number, requestedY: number, requestedZ: number, radius = .38) {
  landingWrites += 1; output.found = false;
  for (let ring = 0; ring <= 5; ring += 1) {
    const distance = ring * 1.25;
    for (let direction = 0; direction < (ring === 0 ? 1 : 8); direction += 1) {
      const angle = direction * Math.PI / 4;
      const x = q(requestedX + Math.cos(angle) * distance), z = q(requestedZ + Math.sin(angle) * distance);
      const surface = surfaceAt(runtime, spaceId, x, requestedY, z);
      if (spaceId !== OUTER && !surface) continue;
      const floor = wildsSiteRuntimeGroundY(runtime, spaceId, x, z, surface ? surfaceHeight(runtime.physical, surface, x, z) : requestedY);
      if (isBlocked(runtime, spaceId, x, floor, z, radius) || !wildsSiteHeadroomIsClear(runtime, spaceId, x, floor, z, WILDS_PLAYER_BODY_HEIGHT, radius)) continue;
      output.x = x; output.z = z; output.floorY = floor; output.found = true; return output;
    }
  }
  return output;
}
export function enterWildsSiteRuntime(runtime: WildsSiteRuntimeProjection, siteKey: string, position: Point3): WildsSiteSpaceState | null {
  const portal = runtime.physical.portals.find((value) => value.siteKey === siteKey);
  if (!portal || !Number.isFinite(position.x+position.y+position.z)) return null;
  // Existing charts and excavation replays refer to the exact original
  // point. Live approaches use the exposed mouth, including its elevation.
  const door=portal.threshold ?? portal.position;
  const original=position.x===portal.position.x && position.y===portal.position.y && position.z===portal.position.z;
  if (!original && (Math.hypot(door.x-position.x,door.z-position.z)>WILDS_SITE_PORTAL_INTERACTION_RADIUS ||
    Math.abs(door.y-position.y)>3)) return null;
  if (portal.requiresSubmersion) {
    const pool = crossingPoolAt(runtime, portal.fromSpaceId, position.x, position.z);
    if (!pool || !Number.isFinite(position.y) || pool.center.y + pool.halfExtents.y - position.y < WILDS_SWIM_SURFACE_CLEARANCE - .002) return null;
  }
  const surface = at(indexFor(runtime).surfaces, portal.toSpaceId, portal.position.x, portal.position.z)
    .find(value => Math.abs(portal.position.x - value.center.x) <= value.halfExtents.x && Math.abs(portal.position.z - value.center.z) <= value.halfExtents.z)
    ?? runtime.physical.surfaces.find(value => value.spaceId === portal.toSpaceId);
  if (!surface) return null;
  const arrive = (landing: Point3): WildsSiteSpaceState => {
    // A room and a passage can overlap at the threshold. Resolve the id
    // at the stored, graded position as movement and restoration do.
    const nearest = isCaveGround(surface)
      ? surfaceAt(runtime, portal.toSpaceId, landing.x, landing.y, landing.z) : surface;
    const admitted = nearest && isCaveGround(nearest) ? nearest : surface;
    return Object.freeze({
      version: "wildz.site-space-state.v1", spaceId: portal.toSpaceId, siteKey: portal.siteKey,
      surfaceId: admitted.id, position: landing, flooded: admitted.flooded
    });
  };
  // Step through the arch into the first chamber with room behind the player.
  // Keep the landing inside the return radius and respect existing builds.
  if (!surface.flooded && surface.id.endsWith(":interior-floor:0")) {
    const x = (portal.position.x + 3 * surface.center.x) / 4;
    const z = (portal.position.z + 3 * surface.center.z) / 4;
    const y = surfaceHeight(runtime.physical, surface, x, z);
    if (Math.hypot(x-portal.position.x,z-portal.position.z) < WILDS_SITE_PORTAL_INTERACTION_RADIUS
      && !isBlocked(runtime, portal.toSpaceId, x,y,z,.38)
      && wildsSiteHeadroomIsClear(runtime,portal.toSpaceId,x,y,z,1.55,.38)) {
      return arrive(point(x,y,z));
    }
  }
  if (surface.id.includes(":cell:")) {
    const opening=caveBoundaries(runtime.physical,portal.toSpaceId).exits[0];
    if (opening) {
      const x=opening.center.x+(opening.axis==="x" ? opening.sign : 0);
      const z=opening.center.z+(opening.axis==="z" ? opening.sign : 0);
      const floor=surfaceAt(runtime,portal.toSpaceId,x,surface.center.y,z);
      if (floor && !isBlocked(runtime,portal.toSpaceId,x,floor.center.y,z,WILDS_PLAYER_BODY_RADIUS)
          && wildsSiteHeadroomIsClear(runtime,portal.toSpaceId,x,floor.center.y,z,WILDS_PLAYER_BODY_HEIGHT))
        return Object.freeze({...arrive(point(x,floor.center.y,z)),surfaceId:floor.id});
    }
  }
  const {x, z} = portal.position;
  return arrive(point(x, surfaceHeight(runtime.physical, surface, x, z), z));
}
export function exitWildsSiteRuntime(runtime: WildsSiteRuntimeProjection, state: WildsSiteSpaceState, requestedSiteKey: string): WildsSiteSpaceState | null {
  if (!state.siteKey || state.spaceId === OUTER || state.siteKey !== requestedSiteKey) return null;
  const portal = runtime.physical.portals.find((value) => value.siteKey === state.siteKey && value.toSpaceId === state.spaceId);
  const passage = portal?.returnPassage;
  if (passage && Math.hypot(passage.position.x - state.position.x, passage.position.z - state.position.z) <= WILDS_SITE_PORTAL_INTERACTION_RADIUS
    && Math.abs(passage.position.y - state.position.y) <= 1.25) {
    const landing = crossingFloorAt(runtime, OUTER, passage.destination.x, passage.destination.z);
    if (landing?.id !== passage.surfaceId || !wildsSiteHeadroomIsClear(runtime, OUTER, passage.destination.x, landing.center.y, passage.destination.z, 1.55)) return null;
    return Object.freeze({ version: 'wildz.site-space-state.v1', spaceId: OUTER, siteKey: null, surfaceId: landing.id,
      position: point(passage.destination.x, landing.center.y, passage.destination.z), flooded: false });
  }
  if (!portal || Math.hypot(portal.position.x - state.position.x, portal.position.z - state.position.z) > WILDS_SITE_PORTAL_INTERACTION_RADIUS || Math.abs((enterWildsSiteRuntime(runtime, portal.siteKey, portal.threshold ?? portal.position)?.position.y ?? portal.position.y) - state.position.y) > 3) return null;
  const landing = portal.emergencyLanding ?? portal.threshold ?? portal.position;
  return Object.freeze({ version: "wildz.site-space-state.v1", spaceId: OUTER, siteKey: null, surfaceId: null, position: point(landing.x, landing.y, landing.z), flooded: false });
}

/** Emergency exit for the persistent Leave cave control. */
export function forceExitWildsSiteRuntime(runtime: WildsSiteRuntimeProjection, state: WildsSiteSpaceState, requestedSiteKey: string): WildsSiteSpaceState | null {
  if (!state.siteKey || state.spaceId === OUTER || state.siteKey !== requestedSiteKey) return null;
  const portal = runtime.physical.portals.find((value) => value.siteKey === state.siteKey && value.toSpaceId === state.spaceId);
  if (!portal || !Number.isFinite(portal.position.x + portal.position.y + portal.position.z)) return null;
  const landing = portal.emergencyLanding ?? portal.threshold ?? portal.position;
  return Object.freeze({ version: "wildz.site-space-state.v1", spaceId: OUTER, siteKey: null, surfaceId: null, position: point(landing.x, landing.y, landing.z), flooded: false });
}
export function wildsSiteRuntimeDiagnostics() { const a = wildsDiscoverySiteDiagnostics(); return Object.freeze({ runtimeBuilds, indexBuilds, movementWrites, aerialWrites, cameraWrites, encounterWrites, discoveryWrites, landingWrites, authorityBuilds: a.regionsBuilt + a.neighborhoodsBuilt + a.physicalNeighborhoodsBuilt + a.surfaceIndexesBuilt }); }

// A ray's height and barycentric coordinates are linear inside each admitted
// terrain triangle. Clip its horizontal interval, then find first floor contact.
// This catches an intervening ridge even when the desired endpoint is clear.
function mountainCameraTriangleHit(ax: number, ay: number, az: number, dx: number, dy: number, dz: number,
  a: WildsMountainFieldNode, b: WildsMountainFieldNode, c: WildsMountainFieldNode, hit: number) {
  const bx=b.x-a.x, bz=b.z-a.z, cx=c.x-a.x, cz=c.z-a.z;
  const area=bx*cz-bz*cx;
  if (Math.abs(area)<.000000001) return hit;
  const u=((ax-a.x)*cz-(az-a.z)*cx)/area, du=(dx*cz-dz*cx)/area;
  const v=(bx*(az-a.z)-bz*(ax-a.x))/area, dv=(bx*dz-bz*dx)/area;
  let entry=0, exit=hit;
  for (let edge=0;edge<3;edge++) {
    const value=edge===0?u:edge===1?v:1-u-v;
    const slope=edge===0?du:edge===1?dv:-du-dv;
    if (Math.abs(slope)<.000000001) { if(value<-.000000001)return hit; }
    else if(slope>0)entry=Math.max(entry,-value/slope);
    else exit=Math.min(exit,-value/slope);
    if(entry>exit)return hit;
  }
  const gap=ay-a.topY-(b.topY-a.topY)*u-(c.topY-a.topY)*v-.18;
  const change=dy-(b.topY-a.topY)*du-(c.topY-a.topY)*dv;
  if(gap+change*entry<=0)return entry;
  if(change>=0)return hit;
  const contact=-gap/change;
  return contact>=entry&&contact<=exit?contact:hit;
}

function crossingCameraSolidHit(ax: number, ay: number, az: number, dx: number, dy: number, dz: number, box: Box, hit: number) {
  let enter = 0, exit = hit;
  for (let axis = 0; axis < 3; axis++) {
    const from = axis === 0 ? ax - box.center.x : axis === 1 ? ay - box.center.y : az - box.center.z;
    const delta = axis === 0 ? dx : axis === 1 ? dy : dz;
    const half = (axis === 0 ? box.halfExtents.x : axis === 1 ? box.halfExtents.y : box.halfExtents.z) + .16;
    if (Math.abs(delta) < .000001) {
      if (Math.abs(from) >= half) return hit;
      continue;
    }
    const t0 = (-half - from) / delta, t1 = (half - from) / delta;
    enter = Math.max(enter, Math.min(t0, t1));
    exit = Math.min(exit, Math.max(t0, t1));
    if (enter >= exit) return hit;
  }
  // A chest anchor can cross the lip during a mantle. It still needs its
  // available movement camera on that frame.
  return enter > 0 ? enter : hit;
}

// The regular seabed and banks between mountain fields also occlude the
// swimmer. Refine only the first crossing, never raise the eye over a ridge.
function bankContact(runtime:WildsSiteRuntimeProjection,ax:number,ay:number,az:number,dx:number,dy:number,dz:number,limit:number) {
  if (limit<=0 || Math.min(ay,ay+dy*limit)>28.18) return limit;
  const steps=Math.max(1,Math.min(24,Math.ceil(Math.hypot(dx,dz)*limit/.6)));
  for (let i=1;i<=steps;i++) {
    let far=limit*i/steps;
    if (ay+dy*far>=frameHeight(ax+dx*far,az+dz*far,runtime.physical.origin)+.18) continue;
    let near=limit*(i-1)/steps;
    for (let j=0;j<5;j++) {
      const mid=(near+far)*.5;
      if (ay+dy*mid<frameHeight(ax+dx*mid,az+dz*mid,runtime.physical.origin)+.18) far=mid;
      else near=mid;
    }
    return near;
  }
  return limit;
}

/** Keep the controls' desired pose. Use exact prepared triangles on mountains.
 * Only the unobstructed fraction of the sightline is damped on release. */
export type OutdoorCameraArm = { fraction:number; delta:number; checkBanks:boolean; allowLift?:boolean };
// OrbitControls publishes immediately for input. The next frame often
// asks for the very same ray. Cache only the geometric intersection, never
// the damped output, which still has to advance on every frame.
const lastSightline = new WeakMap<OutdoorCameraArm, {
  runtime: WildsSiteRuntimeProjection; banks: boolean;
  ax:number; ay:number; az:number; dx:number; dy:number; dz:number; hit:number;
}>();

function mountainSightline(runtime: WildsSiteRuntimeProjection, spaceId: string,
  ax:number, ay:number, az:number, dx:number, dy:number, dz:number, arm?:OutdoorCameraArm) {
  const prior = arm && lastSightline.get(arm);
  if (prior && prior.runtime === runtime && prior.banks === arm!.checkBanks &&
    prior.ax === ax && prior.ay === ay && prior.az === az &&
    prior.dx === dx && prior.dy === dy && prior.dz === dz) return prior.hit;
  const fields = indexFor(runtime);
  const index=fields.mountains.get(spaceId);
  const solids=fields.solids.get(spaceId);
  // Field extents and mesh vertices are independently quantized to micrometres.
  // Include both neighbors at a grid boundary rather than missing its triangle.
  const lowX=Math.min(ax,ax+dx)-.00001,highX=Math.max(ax,ax+dx)+.00001;
  const lowZ=Math.min(az,az+dz)-.00001,highZ=Math.max(az,az+dz)+.00001;
  const minX=Math.floor(lowX/CELL),maxX=Math.floor(highX/CELL);
  const minZ=Math.floor(lowZ/CELL),maxZ=Math.floor(highZ/CELL);
  let hit=1,triangles=0,candidates=0;
  if((maxX-minX+1)*(maxZ-minZ+1)>64)hit=0;
  else query: for(let cellX=minX;cellX<=maxX;cellX++)for(let cellZ=minZ;cellZ<=maxZ;cellZ++) {
    for (const solid of solids?.get(cellX)?.get(cellZ) ?? EMPTY) {
      if (solid.id.includes(':crossing:') || solid.id.startsWith('wildz.climbing-landmark.v1:')) hit = crossingCameraSolidHit(ax, ay, az, dx, dy, dz, solid, hit);
    }
    for(const field of index?.get(cellX)?.get(cellZ)??EMPTY) {
      if(++candidates>4096){hit=0;break query;}
      const left=field.center.x-field.halfExtents.x, near=field.center.z-field.halfExtents.z;
      // Each field can span several buckets; visit only its first queried cell.
      if(cellX!==Math.max(minX,Math.floor(left/CELL))||cellZ!==Math.max(minZ,Math.floor(near/CELL)))continue;
      if(Math.min(ay,ay+dy)>field.center.y+field.halfExtents.y+.18)continue;
      const width=field.halfExtents.x*2/(field.columns-1),depth=field.halfExtents.z*2/(field.rows-1);
      const firstX=Math.max(0,Math.floor((lowX-left)/width));
      const lastX=Math.min(field.columns-2,Math.floor((highX-left)/width));
      const firstZ=Math.max(0,Math.floor((lowZ-near)/depth));
      const lastZ=Math.min(field.rows-2,Math.floor((highZ-near)/depth));
      // Graded foundations can add dense, overlapping fields. Only charge
      // triangles in cells the sightline crosses, including shared edges.
      for(let z=firstZ;z<=lastZ;z++) {
        let startX=firstX, endX=lastX;
        if (Math.abs(dz)>.00001) {
          const row=near+z*depth-az;
          const t0=(row-.00001)/dz, t1=(row+depth+.00001)/dz;
          const enter=Math.max(0,Math.min(t0,t1)), exit=Math.min(hit,Math.max(t0,t1));
          if (exit<enter) continue;
          const x0=ax+dx*enter-left, x1=ax+dx*exit-left;
          startX=Math.max(firstX,Math.floor((Math.min(x0,x1)-.00001)/width));
          endX=Math.min(lastX,Math.floor((Math.max(x0,x1)+.00001)/width));
        }
        for(let x=startX;x<=endX;x++) {
          if((triangles+=2)>512){hit=0;break query;}
          const a=field.nodes[z*field.columns+x]!,b=field.nodes[z*field.columns+x+1]!;
          const c=field.nodes[(z+1)*field.columns+x]!,d=field.nodes[(z+1)*field.columns+x+1]!;
          hit=mountainCameraTriangleHit(ax,ay,az,dx,dy,dz,a,b,c,hit);
          hit=mountainCameraTriangleHit(ax,ay,az,dx,dy,dz,d,c,b,hit);
        }
      }
    }
  }
  if (arm?.checkBanks) hit=bankContact(runtime,ax,ay,az,dx,dy,dz,hit);
  if (arm) {
    if (prior) {
      prior.runtime = runtime; prior.banks = arm.checkBanks;
      prior.ax = ax; prior.ay = ay; prior.az = az;
      prior.dx = dx; prior.dy = dy; prior.dz = dz; prior.hit = hit;
    } else lastSightline.set(arm, { runtime, banks:arm.checkBanks, ax,ay,az,dx,dy,dz,hit });
  }
  return hit;
}

export function writeWildsMountainCameraPosition(output: { x: number; y: number; z: number }, runtime: WildsSiteRuntimeProjection,
  spaceId: string, origin: Point3, target: Point3, arm?:OutdoorCameraArm) {
  if(spaceId!==OUTER)return output;
  const ax=origin.x+target.x, ay=origin.y+target.y, az=origin.z+target.z;
  const dx=output.x-target.x, dy=output.y-target.y, dz=output.z-target.z;
  const hit = mountainSightline(runtime,spaceId,ax,ay,az,dx,dy,dz,arm);
  if (hit===1 && (!arm || arm.fraction===1)) return output;
  const distance=Math.hypot(dx,dy,dz);
  let safe=hit<1 ? Math.max(0,hit-(distance>0?.025/distance:0)) : 1;
  if (arm) {
    // Pull in on contact. Reopen only along today's clear ray so turning
    // remains immediate, even when the last frame faced another wall.
    if (safe>arm.fraction+.001) safe-=(safe-arm.fraction)*Math.exp(-12*Math.min(.05,arm.delta));
    arm.fraction=safe;
  }
  output.x=target.x+dx*safe;output.y=target.y+dy*safe;output.z=target.z+dz*safe;
  if (arm?.allowLift && safe>0 && distance>2.8 && dy>=0 && safe*distance<3.6) {
    // At a steep lip the shortened orbit can end inside the backpack.
    // Keep its horizontal heading and trade lost distance for elevation.
    // Recheck the new segment against climbing structures and overhangs.
    const radius=Math.min(3.6,distance);
    const lift=Math.max(0,1-safe*distance/radius);
    if (lift>0) {
      output.y+=radius*lift*lift*(3-2*lift);
      writeWildsMountainCameraPosition(output,runtime,spaceId,origin,target);
    }
  }
  return output;
}

/** Bounded, allocation-free sweep through the prepared interior index. The camera
 * follows the actor's room and retracts before walls, floor or roof. */
export function writeWildsInteriorCameraPosition(output: { x: number; y: number; z: number }, runtime: WildsSiteRuntimeProjection, spaceId: string, player: Point3, targetY: number, allowLift = false) {
  if (spaceId === OUTER) return output;
  const index = indexFor(runtime);
  const walls=solidIndex(runtime,spaceId);
  let anchorY = Math.max(.18, targetY);
  let roof = Infinity;
  for (const ceiling of at(index.ceilings, spaceId, player.x, player.z)) {
    if (Math.abs(player.x - ceiling.center.x) <= ceiling.halfExtents.x && Math.abs(player.z - ceiling.center.z) <= ceiling.halfExtents.z) {
      roof = Math.min(roof, ceiling.center.y - ceiling.halfExtents.y - player.y - .22);
      anchorY = Math.min(anchorY, roof);
    }
  }
  const dx = output.x, dy = output.y - anchorY, dz = output.z;
  const steps = Math.min(64, Math.max(1, Math.ceil(Math.hypot(dx, dy, dz) / .08)));
  output.x = 0; output.y = anchorY; output.z = 0;
  for (let step = 1; step <= steps; step++) {
    const t = step / steps, x = player.x + dx * t, y = player.y + anchorY + dy * t, z = player.z + dz * t;
    let supported = false;
    for (const floor of at(index.surfaces, spaceId, x, z)) {
      if (floor.id.startsWith("wildz.support.component:")) continue;
      // Fernveil's steps meet edge to edge along x. Keep camera clearance at
      // the long walls without carving an unsupported slit across each riser.
      const tread = floor.id.includes(":cell:");
      const xMargin = floor.id.includes(':interior-crossing:') || (tread && floor.halfExtents.x < .3) ? -.000001 : .18;
      const zMargin = tread && floor.halfExtents.z < .3 ? -.000001 : .18;
      if (Math.abs(x - floor.center.x) <= floor.halfExtents.x - xMargin && Math.abs(z - floor.center.z) <= floor.halfExtents.z - zMargin && y >= surfaceHeight(runtime.physical, floor, x, z) + .18) { supported = true; break; }
    }
    if (!supported) break;
    let blocked = false;
    for (const ceiling of at(index.ceilings, spaceId, x, z)) {
      if (Math.abs(x - ceiling.center.x) > ceiling.halfExtents.x + .18 || Math.abs(z - ceiling.center.z) > ceiling.halfExtents.z + .18) continue;
      const limit = ceiling.center.y - ceiling.halfExtents.y - .18;
      if (y >= limit) { blocked = true; break; }
      if (allowLift) roof = Math.min(roof, limit - player.y);
    }
    if (!blocked) for (const solid of at(walls, spaceId, x, z)) {
      if (Math.abs(x - solid.center.x) > solid.halfExtents.x + .18 || Math.abs(z - solid.center.z) > solid.halfExtents.z + .18) continue;
      if (Math.abs(y - solid.center.y) <= solid.halfExtents.y + .18) { blocked = true; break; }
      if (allowLift && solid.center.y > y) roof = Math.min(roof, solid.center.y - solid.halfExtents.y - .18 - player.y);
    }
    if (blocked) break;
    output.x = dx * t; output.y = anchorY + dy * t; output.z = dz * t;
  }
  // As a wall squeezes the walking orbit, trade lost distance for height.
  // Use only the clear column above the sweep. Preserve yaw and manual zoom.
  const reach2 = output.x * output.x + output.z * output.z;
  if (allowLift && reach2 > 0 && reach2 < 2.2 ** 2 && dx*dx + dz*dz >= 2.2 ** 2) {
    const raised = anchorY + Math.sqrt(2.2 ** 2 - reach2);
    output.y = Math.max(output.y, Math.min(roof, raised));
  }
  return output;
}

/** The ray can be expressed in metres (equipment) or in fractions of an
 * arm (camera). Keep both on exactly the same closed box and cylinder caps. */
export function obstacleRayLimit(ax:number,ay:number,az:number,dx:number,dy:number,dz:number,
  obstacle:WildsTerrainObstacle,radius:number,hit:number) {
  const shape = obstacle.shape, px = ax - obstacle.position.x, py = ay - obstacle.position.y, pz = az - obstacle.position.z;
  let enter = 0, leave = hit;
  if (shape.kind === "box") {
    for (let axis = 0; axis < 3; axis++) {
      const p = axis === 0 ? px : axis === 1 ? py : pz, v = axis === 0 ? dx : axis === 1 ? dy : dz;
      const h = (axis === 0 ? shape.halfX : axis === 1 ? shape.halfY : shape.halfZ) + radius;
      if (Math.abs(v) < 1e-10) { if (p < -h || p > h) { enter = Infinity; break; } continue; }
      const a = (-h - p) / v, b = (h - p) / v;
      enter = Math.max(enter, Math.min(a, b)); leave = Math.min(leave, Math.max(a, b));
      if (enter > leave) { enter = Infinity; break; }
    }
  } else {
    if (Math.abs(dy) < 1e-10) { if (py < -radius || py > shape.height + radius) enter = Infinity; }
    else {
      const a = (-radius - py) / dy, b = (shape.height + radius - py) / dy;
      enter = Math.max(enter, Math.min(a, b)); leave = Math.min(leave, Math.max(a, b));
    }
    const a = dx * dx + dz * dz, b = 2 * (px * dx + pz * dz), c = px * px + pz * pz - (shape.radius + radius) ** 2;
    if (a < 1e-10) { if (c > 0) enter = Infinity; }
    else {
      const discriminant = b * b - 4 * a * c;
      if (discriminant < 0) enter = Infinity;
      else { const root = Math.sqrt(discriminant); enter = Math.max(enter, (-b - root) / (2 * a)); leave = Math.min(leave, (-b + root) / (2 * a)); }
    }
    if (enter > leave) enter = Infinity;
  }
  return Math.min(hit,enter);
}

/** Outdoor manual construction already has a prepared physical obstacle index.
 * Sweep the camera sphere through its nearby cells without rebuilding geometry. */
export function writeWildsObstacleCameraPosition(output: { x: number; y: number; z: number }, index: WildsObstacleIndex, spaceId: string, origin: Point3, target: Point3, radius = .18) {
  if (spaceId !== OUTER) return output;
  if (!Number.isFinite(output.x) || !Number.isFinite(output.y) || !Number.isFinite(output.z) ||
      !Number.isFinite(origin.x) || !Number.isFinite(origin.y) || !Number.isFinite(origin.z) ||
      !Number.isFinite(target.x) || !Number.isFinite(target.y) || !Number.isFinite(target.z) ||
      !Number.isFinite(radius) || radius < 0 || radius > .5) throw Error("wilds_camera_invalid");
  const ax = origin.x + target.x, ay = origin.y + target.y, az = origin.z + target.z;
  const dx = output.x - target.x, dy = output.y - target.y, dz = output.z - target.z;
  const minX = Math.floor((Math.min(ax, ax + dx) - radius) / index.cellSize), maxX = Math.floor((Math.max(ax, ax + dx) + radius) / index.cellSize);
  const minZ = Math.floor((Math.min(az, az + dz) - radius) / index.cellSize), maxZ = Math.floor((Math.max(az, az + dz) + radius) / index.cellSize);
  let hit = 1, candidates = 0;
  if ((maxX - minX + 1) * (maxZ - minZ + 1) > 64) hit = 0;
  else query: for (let x = minX; x <= maxX; x++) for (let z = minZ; z <= maxZ; z++) for (const obstacle of index.cells.get(`${x}:${z}`) ?? EMPTY) {
    if (++candidates > 4096) { hit = 0; break query; }
    if (obstacle.material === "soft") continue;
    hit = obstacleRayLimit(ax,ay,az,dx,dy,dz,obstacle,radius,hit);
    if (hit===0) break query;
  }
  if (hit < 1) { const t = Math.max(0, hit - .00001); output.x = target.x + dx * t; output.y = target.y + dy * t; output.z = target.z + dz * t; }
  return output;
}

/** Only cross the open face, never a nearby side wall. The cue radius is
 * for manual interaction. Automatic travel needs an intentional step. */
export function walkThroughCave(runtime:WildsSiteRuntimeProjection, before:WildsSiteSpaceState,
  after:WildsSiteSpaceState, requested:{x:number;z:number}, discovered:string|null, swim:boolean, verticalY?:number) {
  const a=before.position,b=after.position;
  if (before.spaceId===OUTER) {
    if (!discovered) return;
    const portal=runtime.physical.portals.find(p=>p.siteKey===discovered);
    if (!portal) return;
    const mouth=portal.threshold ?? portal.position;
    const [nx,nz]=caveDirections[portal.requiresSubmersion ? 1 : portal.turns ?? 0]!;
    const oldDepth=(a.x-mouth.x)*nx+(a.z-mouth.z)*nz;
    const depth=(b.x-mouth.x)*nx+(b.z-mouth.z)*nz;
    // A moving animal can divert the player onto a jamb before they
    // slide into the opening. Test the accepted step inside the throat.
    if (oldDepth<=.001 || depth>=oldDepth || depth>.23 || depth<-.6 ||
        Math.abs((b.x-mouth.x)*nz-(b.z-mouth.z)*nx)>.52) return;
    if (portal.requiresSubmersion && (!swim || !Number.isFinite(verticalY))) return;
    const next=enterWildsSiteRuntime(runtime,discovered,portal.requiresSubmersion ? {...b,y:verticalY!} : b);
    if (!next || (next.flooded && !swim)) return;
    // A walking arrival starts just inside the opening. Preserve the
    // admitted landing for flooded rooms, built-over lips and tight digs.
    if (!next.flooded && !portal.requiresSubmersion) {
      const door=caveBoundaries(runtime.physical,next.spaceId).exits[0];
      if (door) {
        const x=door.center.x+(door.axis==="x"?door.sign*3:0);
        const z=door.center.z+(door.axis==="z"?door.sign*3:0);
        const floor=surfaceAt(runtime,next.spaceId,x,door.center.y,z);
        if (floor && isCaveGround(floor) && Math.hypot(x-portal.position.x,z-portal.position.z)<=WILDS_SITE_PORTAL_INTERACTION_RADIUS) {
          const y=surfaceHeight(runtime.physical,floor,x,z);
          if (!isBlocked(runtime,next.spaceId,x,y,z,WILDS_PLAYER_BODY_RADIUS)
              && wildsSiteHeadroomIsClear(runtime,next.spaceId,x,y,z,WILDS_PLAYER_BODY_HEIGHT,WILDS_PLAYER_BODY_RADIUS))
            return Object.freeze({...next,position:point(x,y,z),surfaceId:floor.id});
        }
      }
    }
    return next;
  }
  if (!before.siteKey) return;
  for (const {center,axis,sign,width} of caveBoundaries(runtime.physical,before.spaceId).exits) {
    const along=axis==="x" ? "z" : "x";
    const depth=(b[axis]-center[axis])*sign;
    if (depth<0 || depth>1.12 || Math.abs(b[along]-center[along])>Math.max(.14,width-.37) ||
        Math.abs(b.y-center.y)>1.25 || (requested[axis]-a[axis])*sign>=-.00001 ||
        (requested[axis]-center[axis])*sign>.55) continue;
    return exitWildsSiteRuntime(runtime,after,before.siteKey) ?? undefined;
  }
}
