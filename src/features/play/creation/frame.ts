import {sameOrigin, type WorldPoint, FRAME_EDGE} from "../wilds-world-frame";
import {worldOffset,worldAddress} from "../wilds-world-address";
import type {CreationPoint} from "./types";
import type {CreationPhysicalProjection} from "./projection";
import type {CreationBounds,CreationSolid} from "./geometry";

const zero = worldAddress(0,0);
const stationary = {x:0,z:0};

/** Translate derived geometry only. Never rewrite the instance, sealed pose,
 * page identity, source head, or any of the original buffers. */
export function creationFrameOffset(point: WorldPoint, origin?: WorldPoint["origin"]) {
  if (sameOrigin(point.origin,origin)) return stationary;
  return worldOffset(point.origin ?? zero, origin ?? zero, FRAME_EDGE*2);
}

type Delta = {x:number;z:number};
function shift(p: CreationPoint, d: Delta) {
  return {x:p.x+d.x,y:p.y,z:p.z+d.z};
}

export function offsetSolids(solids: readonly CreationSolid[], d: Delta) {
  return d === stationary ? solids : solids.map(s => ({...s,center:shift(s.center,d)}));
}

export function offsetCreationProjection(p:CreationPhysicalProjection,d:Delta):CreationPhysicalProjection {
  if (d === stationary) return p;
  const bounds = (b:CreationBounds) => ({min:shift(b.min,d),max:shift(b.max,d)});
  const chunks = p.chunks.map(chunk=>{
    const positions = chunk.positions.slice();
    for(let i=0;i<positions.length;i+=3){
      positions[i]+=d.x;
      positions[i+2]+=d.z;
    }
    return {...chunk, positions, bounds:bounds(chunk.bounds),
      region:{x:chunk.region.x+d.x/32,z:chunk.region.z+d.z/32},
      solids:offsetSolids(chunk.solids,d),walkable:offsetSolids(chunk.walkable,d),
      interiors:chunk.interiors.map(bounds),
      connections:chunk.connections.map(c=>({...c,position:shift(c.position,d)}))};
  });
  return {...p,chunks,solids:chunks.flatMap(c=>c.solids),walkable:chunks.flatMap(c=>c.walkable),
    interiors:chunks.flatMap(c=>c.interiors),connections:chunks.flatMap(c=>c.connections),
    nodePoses:new Map(Array.from(p.nodePoses,([key,pose])=>[key,{...pose,position:shift(pose.position,d)}]))};
}
