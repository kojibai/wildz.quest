import { wildsTerrainElevation, wildsTerrainWaterSurface } from "./wilds-terrain-authority";
import { wildsSiteRuntimeGroundY, writeWildsSiteRuntimeMovement, type WildsSiteRuntimeProjection } from "./wilds-site-runtime";
import { WILDS_PLAYER_BODY_HEIGHT, WILDS_PLAYER_BODY_RADIUS } from "./wilds-player-body";

type Point = {x:number;z:number};
type Contact = {
  leader:string; pulse:number; kind:"swim"|"climb"|"wall"; dx:number; dz:number;
};

// Only the position returned by the accepted movement can carry this cue.
// Superseded renders, restored saves and a different leader cannot inherit it.
const contacts = new WeakMap<Point,Contact>();
export function noteTrailContact(player:Point, leader:string, kind:Contact["kind"],
  input:({type:"move";direction:string}|{type:"move-vector";x:number;z:number}) & {kaiUPulse?:number}) {
  if(input.kaiUPulse===undefined)return;
  const dx=input.type==="move-vector"?input.x:Number(input.direction==="east")-Number(input.direction==="west");
  const dz=input.type==="move-vector"?input.z:Number(input.direction==="south")-Number(input.direction==="north");
  const length=Math.hypot(dx,dz);
  if(length>.01) contacts.set(player,{leader,pulse:input.kaiUPulse,kind,dx:dx/length,dz:dz/length});
}
export function recentTrailContact(player:Point,leader:string,pulse:number) {
  const contact=contacts.get(player);
  return contact?.leader===leader && Math.abs(contact.pulse-pulse)<1_200_000 ? contact : undefined;
}

// Point out water beside the obstruction. Never promise a complete route.
export function waterBesideContact(player:Point, contact:Contact, runtime:WildsSiteRuntimeProjection,
  space:string, floor:number) {
  for(const side of [1,-1]) {
    const x=player.x-contact.dz*side, z=player.z+contact.dx*side;
    const y=wildsSiteRuntimeGroundY(runtime,space,x,z,wildsTerrainElevation(x,z));
    if(wildsTerrainWaterSurface(y)!=="deep-water")continue;
    const step=writeWildsSiteRuntimeMovement({x,z,floorY:y,ceilingY:Infinity,surfaceId:null,flooded:false,blocked:false,blockedByClimb:false},
      runtime,space,player.x,floor,player.z,x,z,WILDS_PLAYER_BODY_RADIUS,y,false,undefined,WILDS_PLAYER_BODY_HEIGHT);
    if(step.blocked || step.blockedByClimb || Math.hypot(step.x-x,step.z-z)>.01 || wildsTerrainWaterSurface(step.floorY)!=="deep-water")continue;
    const direction=Math.round(Math.atan2(x-player.x,player.z-z)*4/Math.PI);
    return {x,z,direction:["north","northeast","east","southeast","south","southwest","west","northwest"][(direction+8)%8]!};
  }
}
