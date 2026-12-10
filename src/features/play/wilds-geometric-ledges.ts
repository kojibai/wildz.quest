import { wildsBuildSceneryClearedAt } from './wilds-build-scenery';
import type { WildsSiteSurface } from './wilds-discovery-sites';
import { canFinishWildsLedgeFrom, wildsLedgeCoordinates, wildsLedgeLanding, WILDS_LEDGE_HANG_HEIGHT, WILDS_LEDGE_STAND_OFF, type WildsClimbLedge } from './wilds-ledge-traversal';
import { WILDS_PLAYER_BODY_HEIGHT, WILDS_PLAYER_BODY_RADIUS } from './wilds-player-body';
import { wildsSiteRuntimeGroundY, writeWildsSiteRuntimeAerialCollision, type WildsSiteRuntimeProjection } from './wilds-site-runtime';
import { wildsTerrainElevation, WILDS_TERRAIN_TILE_SIZE, WILDS_TERRAIN_WATER_SURFACE_ELEVATION } from './wilds-terrain-authority';
import { wildsObstacleVerticalBounds, wildsTerrainObstaclesForTile } from './wilds-terrain-obstacles';

const OUTER = 'wildz.space.outer.v1';
const EMPTY: readonly WildsClimbLedge[] = Object.freeze([]);
const REACH = .91;
const FACE_MARGIN = .24;
const HEIGHT_MATCH = .065;
const MOUNTAIN_PROBES = [.46, .64, .82] as const;
const q = (value: number) => Math.round(value * 1_000_000) / 1_000_000;
type Point = Readonly<{ x: number; y: number; z: number }>;
const pairedLedges = new WeakMap<WildsSiteRuntimeProjection, Map<string, readonly WildsClimbLedge[]>>();
const nearQueries = new WeakMap<WildsSiteRuntimeProjection, Map<string, readonly WildsClimbLedge[]>>();

function shelfFaces(floor: WildsSiteSurface, solidId: string) {
  const { center, halfExtents, spaceId } = floor;
  const faces = [
    { x: center.x, z: center.z + halfExtents.z, heading: 0, width: halfExtents.x, depth: halfExtents.z },
    { x: center.x + halfExtents.x, z: center.z, heading: Math.PI / 2, width: halfExtents.z, depth: halfExtents.x },
    { x: center.x, z: center.z - halfExtents.z, heading: Math.PI, width: halfExtents.x, depth: halfExtents.z },
    { x: center.x - halfExtents.x, z: center.z, heading: -Math.PI / 2, width: halfExtents.z, depth: halfExtents.x }
  ];
  return faces.flatMap(({ x, z, heading, width, depth }, i) => width >= .46 && depth * 2 >= .8 + WILDS_PLAYER_BODY_RADIUS
    ? [{ id: `geometry-lip:${solidId}:${i}`, spaceId, x: q(x), y: center.y, z: q(z), heading, halfWidth: width }]
    : []);
}

function ledgesFromSiteBoxes(runtime: WildsSiteRuntimeProjection, spaceId: string) {
  let spaces = pairedLedges.get(runtime);
  if (!spaces) { spaces = new Map(); pairedLedges.set(runtime, spaces); }
  const previous = spaces.get(spaceId);
  if (previous) return previous;
  const { physical } = runtime;
  const solids = physical.solids.filter(solid => solid.spaceId === spaceId && solid.kind !== 'mountain-envelope');
  const edges = physical.surfaces.flatMap(floor => {
    if (floor.spaceId !== spaceId || floor.flooded || floor.kind === 'terrain-overlay' || floor.yaw) return [];
    const solid = solids.find(candidate => candidate.siteKey === floor.siteKey
      && Math.abs(candidate.center.y + candidate.halfExtents.y - floor.center.y) <= .025
      && Math.abs(candidate.center.x - floor.center.x) <= .025 && Math.abs(candidate.center.z - floor.center.z) <= .025
      && Math.abs(candidate.halfExtents.x - floor.halfExtents.x) <= .025
      && Math.abs(candidate.halfExtents.z - floor.halfExtents.z) <= .025);
    return solid ? shelfFaces(floor, solid.id) : [];
  });
  const result = Object.freeze(edges);
  spaces.set(spaceId, result);
  return result;
}

function groundY(runtime: WildsSiteRuntimeProjection, spaceId: string, x: number, z: number) {
  return wildsSiteRuntimeGroundY(runtime, spaceId, x, z, wildsTerrainElevation(x, z));
}

function clearanceAt(runtime: WildsSiteRuntimeProjection, spaceId: string, point: Point, fallback: number) {
  return writeWildsSiteRuntimeAerialCollision({ obstacleTopY: NaN, ceilingY: NaN, blockerId: null,
    protectedAirspace: false, floorY: NaN, flooded: false }, runtime, spaceId,
    point.x, point.y, point.z, WILDS_PLAYER_BODY_HEIGHT, WILDS_PLAYER_BODY_RADIUS, fallback);
}

function hasDryStandingRoom(runtime: WildsSiteRuntimeProjection, edge: WildsClimbLedge, along: number) {
  const landing = wildsLedgeLanding(edge, along);
  const floor = edge.spaceId === OUTER ? groundY(runtime, edge.spaceId, landing.x, landing.z) : -Infinity;
  const clearance = clearanceAt(runtime, edge.spaceId, landing, floor);
  return !clearance.flooded && !clearance.protectedAirspace && !(clearance.obstacleTopY > landing.y + .000001)
    && Math.abs((clearance.floorY ?? Infinity) - landing.y) <= HEIGHT_MATCH;
}

function hasRoomOutsideLip(runtime: WildsSiteRuntimeProjection, edge: WildsClimbLedge, along: number, from: Point) {
  const sin = Math.sin(edge.heading), cos = Math.cos(edge.heading);
  const x = edge.x + cos * along + sin * WILDS_LEDGE_STAND_OFF;
  const z = edge.z - sin * along + cos * WILDS_LEDGE_STAND_OFF;
  const y = edge.vault ? edge.y - .28 : edge.y - WILDS_LEDGE_HANG_HEIGHT;
  const fallback = edge.spaceId === OUTER ? groundY(runtime, edge.spaceId, x, z) : from.y;
  const clearance = clearanceAt(runtime, edge.spaceId, { x, y, z }, fallback);
  // The contacted solid lies at the outer-boundary radius. Only its top may
  // overlap that radius when checking the body directly beneath the palms.
  return (clearance.floorY ?? Infinity) <= y + .025 && !clearance.flooded && !clearance.protectedAirspace
    && !(clearance.obstacleTopY > edge.y + .025);
}

function plateauLip(runtime: WildsSiteRuntimeProjection, spaceId: string, from: Point, heading: number) {
  if (spaceId !== OUTER || !runtime.physical.mountainFields.some(field => field.spaceId === spaceId
    && Math.abs(from.x - field.center.x) < field.halfExtents.x + 1.8
    && Math.abs(from.z - field.center.z) < field.halfExtents.z + 1.8)) return null;
  const sin = Math.sin(heading), cos = Math.cos(heading);
  for (const distance of MOUNTAIN_PROBES) {
    const x = q(from.x - sin * distance), z = q(from.z - cos * distance);
    const h = (inward: number, along: number) => groundY(runtime, spaceId, x - sin * inward + cos * along, z - cos * inward - sin * along);
    const y = h(0, 0);
    const rise = y - from.y;
    if (rise < .55 || rise > 2.68 || y < WILDS_TERRAIN_WATER_SURFACE_ELEVATION + .1) continue;
    // Both palms need the same real lip, while the top must be level enough
    // to support either of the two hand placements and the boots behind them.
    if (Math.abs(h(.02, -.42) - y) > .12 || Math.abs(h(.02, .42) - y) > .12
      || Math.abs(h(.80, -.38) - y) > HEIGHT_MATCH || Math.abs(h(.80, .38) - y) > HEIGHT_MATCH) continue;
    const outside = Math.max(h(-WILDS_LEDGE_STAND_OFF, -.36), h(-WILDS_LEDGE_STAND_OFF, .36), h(-WILDS_LEDGE_STAND_OFF, 0));
    const vault = rise <= 1.03;
    if (outside > y - (vault ? .28 : WILDS_LEDGE_HANG_HEIGHT - .02)) continue;
    const edge = { id: `geometry-crest:${x}:${z}:${heading}`, spaceId, x, y, z, heading, halfWidth: .49, vault };
    if (hasRoomOutsideLip(runtime, edge, 0, from) && hasDryStandingRoom(runtime, edge, 0)) return edge;
  }
  return null;
}

function boulderVaults(runtime: WildsSiteRuntimeProjection, from: Point, heading: number) {
  const minX = Math.floor((from.x - 1.55) / WILDS_TERRAIN_TILE_SIZE), maxX = Math.floor((from.x + 1.55) / WILDS_TERRAIN_TILE_SIZE);
  const minZ = Math.floor((from.z - 1.55) / WILDS_TERRAIN_TILE_SIZE), maxZ = Math.floor((from.z + 1.55) / WILDS_TERRAIN_TILE_SIZE);
  const rocks: WildsClimbLedge[] = [];
  for (let tz = minZ; tz <= maxZ; tz++) for (let tx = minX; tx <= maxX; tx++) {
    for (const rock of wildsTerrainObstaclesForTile(tx, tz)) {
      if (rock.kind !== 'rock' || rock.material !== 'solid' || rock.shape.kind !== 'cylinder') continue;
      const dx = from.x - rock.position.x, dz = from.z - rock.position.z;
      if (Math.abs(dx) > 1.55 || Math.abs(dz) > 1.55) continue;
      const radius = rock.shape.radius, distance = Math.hypot(dx, dz);
      if (distance < radius + .21 || distance > radius + .86) continue;
      const outwardHeading = Math.atan2(dx, dz);
      if (Math.cos(outwardHeading - heading) < .64) continue;
      if (runtime.physical.sceneryClearance && wildsBuildSceneryClearedAt(runtime.physical.sceneryClearance, rock.position.x, rock.position.z, radius)) continue;
      // Both palms sit on the inscribed crown, including when the natural cap
      // rotates with the boulder's scenery instance.
      const palmRadius = radius * .78;
      const palmChord = Math.sqrt(palmRadius * palmRadius - .25 * .25);
      const sin = dx / distance, cos = dz / distance;
      const x = q(rock.position.x + sin * palmChord), z = q(rock.position.z + cos * palmChord);
      const y = wildsObstacleVerticalBounds(rock).maximum;
      if (y < from.y + .42 || y > from.y + 1.05 || y < WILDS_TERRAIN_WATER_SURFACE_ELEVATION + .1) continue;
      const far = radius + WILDS_PLAYER_BODY_RADIUS + .10;
      const landingY = groundY(runtime, OUTER, rock.position.x - sin * far, rock.position.z - cos * far);
      if (landingY < WILDS_TERRAIN_WATER_SURFACE_ELEVATION + .1 || Math.abs(landingY - from.y) > .48 || landingY > y - .20) continue;
      const edge = { id: `geometry-vault:${rock.id}`, spaceId: OUTER, x, y, z, heading: outwardHeading, halfWidth: .46,
        vault: true, vaultOver: { inset: far + palmChord, landingY } };
      if (canFinishWildsLedgeFrom(edge, from, 0) && hasDryStandingRoom(runtime, edge, 0)) rocks.push(edge);
    }
  }
  return rocks;
}

/** Derive contacts from the same physical scene used by exploration. Call when
 * a jump/grab needs a candidate, using the accepted ground anchor and input heading.
 * The unchanged anchor is memoized across frames and replays at mantle admission. */
export function projectWildsGeometricLedges(runtime: WildsSiteRuntimeProjection, spaceId: string, from: Point, heading: number): readonly WildsClimbLedge[] {
  if (![from.x, from.y, from.z, heading].every(Number.isFinite)) return EMPTY;
  let queries = nearQueries.get(runtime);
  if (!queries) { queries = new Map(); nearQueries.set(runtime, queries); }
  const key = `${spaceId}|${from.x}|${from.y}|${from.z}|${heading}`;
  const cached = queries.get(key);
  if (cached) return cached;
  const candidates: WildsClimbLedge[] = [];
  for (const lip of ledgesFromSiteBoxes(runtime, spaceId)) {
    const rise = lip.y - from.y;
    if (rise < .55 || rise > 2.68 || Math.cos(heading - lip.heading) < .48) continue;
    if (Math.hypot(from.x - lip.x, from.z - lip.z) > lip.halfWidth + REACH) continue;
    const edge = rise <= 1 ? { ...lip, vault: true } : lip;
    const { along } = wildsLedgeCoordinates(edge, from);
    const grip = Math.max(-edge.halfWidth + FACE_MARGIN, Math.min(edge.halfWidth - FACE_MARGIN, along));
    if (!canFinishWildsLedgeFrom(edge, from, grip) || !hasRoomOutsideLip(runtime, edge, grip, from) || !hasDryStandingRoom(runtime, edge, grip)) continue;
    // A physical box with an existing authored contact keeps its exact grip.
    if (runtime.physical.climbLedges?.some(known => known.spaceId === spaceId && Math.abs(known.y - edge.y) < .03
      && Math.cos(known.heading - edge.heading) > .99 && Math.hypot(known.x - edge.x, known.z - edge.z) < .08)) continue;
    candidates.push(edge);
  }
  const crest = plateauLip(runtime, spaceId, from, heading);
  if (crest) candidates.push(crest);
  if (spaceId === OUTER) candidates.push(...boulderVaults(runtime, from, heading));
  const result = candidates.length ? Object.freeze(candidates) : EMPTY;
  queries.set(key, result);
  if (queries.size > 32) queries.delete(queries.keys().next().value!);
  return result;
}
