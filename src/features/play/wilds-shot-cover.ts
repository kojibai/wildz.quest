import { creationRayBoxDistance } from "./creation/equipment-aim";
import type { CreationPoint } from "./creation/types";
import { frameHeight } from "./wilds-addressed-terrain";
import { wildsObstacleCleared } from "./wilds-build-scenery";
import { obstacleRayLimit, nearbyWildsSiteSolids, wildsSiteRuntimeGroundY, type WildsSiteRuntimeProjection } from "./wilds-site-runtime";
import { WILDS_TERRAIN_TILE_SIZE as tile } from "./wilds-terrain-authority";
import { WILDS_RENDERED_PHYSICAL_OBSTACLES, wildsTerrainObstaclesForTile, type WildsTerrainObstacle } from "./wilds-terrain-obstacles";

function box(origin:CreationPoint, d:CreationPoint, range:number, c:CreationPoint, x:number,y:number,z:number) {
  return creationRayBoxDistance(origin,d,{min:{x:c.x-x,y:c.y-y,z:c.z-z},max:{x:c.x+x,y:c.y+y,z:c.z+z}},range) ?? range;
}

// Intersect the horizontal chord with the vertical interval, including cap
// hits. A bounding square would leave invisible corners around every body.
export function shotBodyDistance(o:CreationPoint,d:CreationPoint,range:number,body:WildsTerrainObstacle) {
  return body.material==="soft" ? range : obstacleRayLimit(o.x,o.y,o.z,d.x,d.y,d.z,body,0,range);
}

/** One query on release. The same limit applies to the visible trail and
 * the existing creation selector, including its refreshed world preview. */
export function shotCover(runtime:WildsSiteRuntimeProjection,space:string,o:CreationPoint,d:CreationPoint,range:number,
  scenery:readonly WildsTerrainObstacle[],fauna:readonly WildsTerrainObstacle[]){
  if(!Number.isFinite(range)||range<=0||range>56||!(Math.abs(Math.hypot(d.x,d.y,d.z)-1)<.00001))return 0;
  const outside=space==="wildz.space.outer.v1", {origin,sceneryClearance}=runtime.physical;
  let end=range;
  for(const solid of nearbyWildsSiteSolids(runtime,space,o.x+d.x*end/2,o.z+d.z*end/2,end/2+.01)){
    const h=solid.halfExtents;
    end=box(o,d,end,solid.center,h.x,h.y,h.z);
  }
  if(outside){
    for(const bodies of [WILDS_RENDERED_PHYSICAL_OBSTACLES,scenery,fauna])
      for(const body of bodies) end=shotBodyDistance(o,d,end,body);
    // Include adjacent tile edges for overhanging trunks and boulders.
    const x=o.x+d.x*end,z=o.z+d.z*end;
    for(let tx=Math.floor((Math.min(o.x,x)-2)/tile);tx<=Math.floor((Math.max(o.x,x)+2)/tile);tx++)
      for(let tz=Math.floor((Math.min(o.z,z)-2)/tile);tz<=Math.floor((Math.max(o.z,z)+2)/tile);tz++)
        for(const body of wildsTerrainObstaclesForTile(tx,tz,origin)){
          const hit=shotBodyDistance(o,d,end,body);
          if(hit<end && !wildsObstacleCleared(body,sceneryClearance??[]))end=hit;
        }
  }
  const below=(t:number)=>{
    const x=o.x+d.x*t,z=o.z+d.z*t;
    return o.y+d.y*t<=wildsSiteRuntimeGroundY(runtime,space,x,z,outside?frameHeight(x,z,origin):o.y-1.25);
  };
  for(let t=0;t<end;t+=.25){
    const next=Math.min(t+.25,end);
    if(!below(next))continue;
    let lo=t,hi=next;
    for(let i=0;i<7;i++){const mid=(lo+hi)/2;if(below(mid))hi=mid;else lo=mid;}
    return hi;
  }
  return end;
}
