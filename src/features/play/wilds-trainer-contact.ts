import { arenaFloorY } from "./wilds-arena-floor";
import { WILDS_PLAYER_BODY_HEIGHT, WILDS_PLAYER_BODY_RADIUS } from "./wilds-player-body";
import type { WildsTrainerProjection } from "./wilds-saga-trainers";
import { wildsSiteRuntimeGroundY, type WildsSiteRuntimeProjection } from "./wilds-site-runtime";
import { wildsTerrainElevation } from "./wilds-terrain-authority";
import type { WildsTerrainObstacle } from "./wilds-terrain-obstacles";
import { projectWorldPoint, type WorldPoint } from "./wilds-world-frame";

const outside = "wildz.space.outer.v1";
const limit = 10;
export function trainerFooting(x:number, z:number, ground:number) {
  const support = arenaFloorY(outside,x,z,ground);
  return Number.isFinite(support) ? support : wildsTerrainElevation(x,z);
}

// Stations stay fixed through a rematch. Keep display and contact in the
// same chart. Never add residents to a carried building or the saved map.
export function trainerStations(trainers:readonly WildsTrainerProjection[], space:string, origin?:WorldPoint["origin"]) {
  if (space !== outside) return [];
  const stations:WildsTrainerProjection[]=[];
  for (const trainer of trainers.slice(0,limit)) {
    const [x,y,z]=trainer.position;
    const point=projectWorldPoint({x,z},origin);
    if (!point) continue;
    stations.push(point.x===x && point.z===z ? trainer : {...trainer,position:[point.x,y,point.z]});
  }
  return stations;
}

// The patrol roster can change while every body stays planted. Reuse just
// the stationary shapes, never the trainer objects or encounter state.
export function createTrainerCover() {
  let previous: WildsSiteRuntimeProjection | undefined;
  let base: readonly WildsTerrainObstacle[] | undefined;
  let bodies: WildsTerrainObstacle[]=[];
  let combined: readonly WildsTerrainObstacle[]=[];
  return (runtime:WildsSiteRuntimeProjection, scenery:readonly WildsTerrainObstacle[], stations:readonly WildsTrainerProjection[])=>{
    if (!stations.length) return scenery;
    if (previous!==runtime || stations.length!==bodies.length ||
        !stations.every(({position:[x,,z],id},i)=>bodies[i]!.position.x===x && bodies[i]!.position.z===z &&
          bodies[i]!.id==="wildz.resident:"+id)) {
      bodies=stations.map(({position:[x,,z],id})=>({
        id:"wildz.resident:"+id, kind:"structure", material:"solid", visualScale:1,
        position:{x,y:trainerFooting(x,z,wildsSiteRuntimeGroundY(runtime,outside,x,z,Number.NaN)),z}, radius:WILDS_PLAYER_BODY_RADIUS,
        shape:{kind:"cylinder",radius:WILDS_PLAYER_BODY_RADIUS,height:WILDS_PLAYER_BODY_HEIGHT}
      }));
      previous=runtime;
      base=undefined;
    }
    if (base!==scenery) {
      base=scenery;
      combined=[...scenery,...bodies];
    }
    return combined;
  };
}
