import { creationPositionIsClear, type CreationNavigation } from './creation/navigation';
import { projectWildsConstructionLedges, wildsConstructionLedgeFloor } from './wilds-construction-ledges';
import type { WildsStructureSupport } from './wilds-structure-support';
import { createWildsAerialCollisionSample, nearbyWildsAerialObstacles, projectWildsAerialObstacleNeighborhood, resolveWildsGroundMovement, writeWildsAerialCollisionSample } from './wilds-grounded-movement';
import { filterWildsBuildScenery } from './wilds-build-scenery';
import { projectWildsGeometricLedges } from './wilds-geometric-ledges';
import { canFinishWildsLedgeFrom, wildsLedgeLanding } from './wilds-ledge-traversal';
import { WILDS_PLAYER_BODY_HEIGHT, WILDS_PLAYER_BODY_RADIUS } from './wilds-player-body';
import { wildsSiteHeadroomIsClear, wildsSiteRuntimeGroundY, writeWildsSiteRuntimeAerialCollision, writeWildsSiteRuntimeCamera, writeWildsSiteRuntimeMovement, type WildsSiteRuntimeProjection } from './wilds-site-runtime';
import { wildsTerrainElevation } from './wilds-terrain-authority';
import type { WildsTerrainObstacle } from './wilds-terrain-obstacles';

export type WildsLedgeLandingInput = Readonly<{
  ledgeId: string; along: number; siteRuntime: WildsSiteRuntimeProjection; approachHeading?: number;
  creationNavigation?: CreationNavigation;
  structureSupports?: readonly WildsStructureSupport[];
  additionalObstacles?: readonly WildsTerrainObstacle[];
}>;

export function resolveWildsLedgeContact(input: WildsLedgeLandingInput, spaceId: string, from: { x: number; y: number; z: number }) {
  const runtime = input.siteRuntime;
  const edge = runtime.physical.climbLedges?.find(candidate => candidate.id === input.ledgeId && candidate.spaceId === spaceId)
    ?? (input.approachHeading !== undefined && Number.isFinite(input.approachHeading)
      ? (input.ledgeId.startsWith('construction-lip:')
        ? projectWildsConstructionLedges(input, spaceId, from, input.approachHeading)
        : projectWildsGeometricLedges(runtime, spaceId, from, input.approachHeading)).find(candidate => candidate.id === input.ledgeId)
      : undefined);
  return edge && canFinishWildsLedgeFrom(edge, from, input.along) && edge.y >= from.y + (edge.vault ? .28 : .36) && edge.y <= from.y + 3.10 ? edge : null;
}

/** Recheck the current surface and standing hull before accepting a mantle. */
export function resolveWildsLedgeLanding(input: WildsLedgeLandingInput, spaceId: string, from: { x: number; y: number; z: number }) {
  const runtime = input.siteRuntime;
  const edge = resolveWildsLedgeContact(input, spaceId, from);
  if (!edge) return null;
  const position = wildsLedgeLanding(edge, input.along);
  const floor = wildsSiteRuntimeGroundY(runtime, spaceId, position.x, position.z, wildsTerrainElevation(position.x, position.z));
  const construction = input.ledgeId.startsWith('construction-lip:');
  const deck = construction ? wildsConstructionLedgeFloor(input, spaceId, position) : -Infinity;
  if (construction && Math.abs(deck - position.y) > .025) return null;
  const surface = writeWildsSiteRuntimeMovement({ x: position.x, z: position.z, floorY: position.y, ceilingY: Infinity,
    surfaceId: null, flooded: false, blocked: false, blockedByClimb: false }, runtime, spaceId,
    position.x, position.y, position.z, position.x, position.z, WILDS_PLAYER_BODY_RADIUS, Math.max(floor, deck), false,
    undefined, WILDS_PLAYER_BODY_HEIGHT);
  if (surface.blocked || Math.abs(Math.max(surface.floorY, deck) - position.y) > .07) return null;
  if (surface.flooded) {
    const water = writeWildsSiteRuntimeCamera({ floorY: 0, ceilingY: Infinity, flooded: false, waterSurfaceY: NaN }, runtime,
      spaceId, position.x, position.y, position.z);
    if (!construction || !Number.isFinite(water.waterSurfaceY) || position.y <= water.waterSurfaceY + .05) return null;
  }
  const ground = resolveWildsGroundMovement(position, position, {
    verticalWorldY: position.y, groundBodyHeight: WILDS_PLAYER_BODY_HEIGHT, additionalObstacles: input.additionalObstacles,
    groundElevationAt: () => position.y, sceneryClearance: runtime.physical.sceneryClearance
  });
  if (ground.blockedBy.length || Math.hypot(ground.position.x - position.x, ground.position.z - position.z) > .00001) return null;

  const sin = Math.sin(edge.heading), cos = Math.cos(edge.heading);
  const collision = createWildsAerialCollisionSample();
  const outdoor = spaceId === 'wildz.space.outer.v1';
  const terrainObstacles = outdoor ? filterWildsBuildScenery(projectWildsAerialObstacleNeighborhood(position).obstacles, runtime.physical.sceneryClearance ?? []) : [];
  const additional = input.additionalObstacles ?? [];
  // Check the arc across the lip as well as the landing. Authored rock ending
  // below the boot can be crossed. Ceilings and user-built obstructions cannot.
  const reach = edge.vaultOver?.inset ?? .80;
  for (const inset of [.10, reach * .55, reach]) {
    const point = { x: edge.x + cos * input.along - sin * inset, y: edge.y + .13, z: edge.z - sin * input.along - cos * inset };
    if (!wildsSiteHeadroomIsClear(runtime, spaceId, point.x, point.y, point.z, WILDS_PLAYER_BODY_HEIGHT)) return null;
    writeWildsSiteRuntimeAerialCollision(collision, runtime, spaceId, point.x, point.y, point.z, WILDS_PLAYER_BODY_HEIGHT, WILDS_PLAYER_BODY_RADIUS);
    if (collision.obstacleTopY > point.y || collision.protectedAirspace) return null;
    if (outdoor) {
      writeWildsAerialCollisionSample(point, point.y, nearbyWildsAerialObstacles(additional, point, 2), collision,
        WILDS_PLAYER_BODY_HEIGHT, WILDS_PLAYER_BODY_RADIUS, terrainObstacles);
      if (collision.obstacleTopY > point.y || collision.ceilingY < point.y + WILDS_PLAYER_BODY_HEIGHT || collision.protectedAirspace) return null;
    }
    if (input.creationNavigation && !creationPositionIsClear(input.creationNavigation, spaceId, point, WILDS_PLAYER_BODY_RADIUS, WILDS_PLAYER_BODY_HEIGHT)) return null;
  }
  return { position, surfaceId: Math.abs(surface.floorY - position.y) <= .07 ? surface.surfaceId : null, vault: edge.vault === true };
}
