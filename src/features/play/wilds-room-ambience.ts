import type { WildsBuildingShowcase } from "./wilds-building-showcases";
import type { WildsSiteSpaceState } from "./wilds-discovery-sites";
import type { WildsTerrainObstacle } from "./wilds-terrain-obstacles";
import { inShowcaseHall } from "./wilds-field-games";
import { nearbyWildsCover } from "./wilds-grounded-movement";
import { underWildsCover } from "./wilds-weather-exposure";
import { writeCreationAerialCollision, type CreationNavigation } from "./creation/navigation";

// Presentation only. Use the same admitted geometry the player walks on.
// Planned roofs, nearby walls and walking on top of a building give no cover.
export function roomAmbience(space:WildsSiteSpaceState, hall:WildsBuildingShowcase | undefined,
  solids:readonly WildsTerrainObstacle[], creations?:CreationNavigation | null,
  support?:Readonly<{deckY:number;id?:string}> | null) {
  if (space.spaceId !== "wildz.space.outer.v1" || space.flooded) return false;
  if (hall && inShowcaseHall(hall,space)) return true;
  const point = space.position;
  // A trail shelter has four collision posts and a cutaway roof. Reuse
  // the rotated deck contact already resolved by movement, only on its floor.
  if (support?.id?.startsWith("wildz.support.shelter:") && Math.abs(point.y-support.deckY) < .1) return true;
  for (const solid of nearbyWildsCover(solids,point,0)) {
    if (solid.kind !== "structure" || solid.shape?.kind !== "box") continue;
    const {position,shape} = solid;
    if (underWildsCover(position.y-shape.halfY-point.y,position.x-point.x,position.z-point.z,shape.halfX,shape.halfZ)) return true;
  }
  if (!creations?.instanceCount) return false;
  const query = {obstacleTopY:NaN,ceilingY:NaN,protectedAirspace:false,blockerId:null,floorY:point.y};
  writeCreationAerialCollision(query,creations,space.spaceId,point,point.y,0,1.2);
  const height = query.ceilingY-point.y;
  return height >= 1.2 && height <= 8;
}

// Keep a single blend for the lens, fill and local weather. No React state
// updates while crossing a threshold or orbiting inside a hall.
export function roomBlend(value:number, inside:boolean, dt:number) {
  const target = inside ? 1 : 0;
  if (value === target) return value;
  const gap = (value-target)*Math.exp(-Math.min(.1,dt)*10);
  return Math.abs(gap)<.001 ? target : target+gap;
}
