import type { WorldPoint } from "./wilds-world-frame";
import { queryWildsObstacles, type WildsObstacleIndex } from "./wilds-terrain-obstacles";
import { wildsTerrainWaterSurface } from "./wilds-terrain-authority";

// Both points have already been projected into the player's current chart.
export function walkingBearing(player: WorldPoint, target: WorldPoint) {
  const dx = target.x-player.x, dz = target.z-player.z;
  const distance = Math.hypot(dx,dz);
  const arrived = distance <= 1.5;
  return {bearing: Math.atan2(dx,-dz), distance, arrived,
    text: arrived ? "Here" : distance >= 1000 ? (distance/1000).toFixed(1)+" km" : Math.round(distance)+" m"};
}

// A short, bounded walking preview. Test the direct corridor first, then
// nearby fans. End the marks at a blocked edge instead of promising passage.
export function walkingSteps(start: WorldPoint, target: WorldPoint, ground:(x:number,z:number)=>number,
  index: WildsObstacleIndex, swims:boolean) {
  const block = queryWildsObstacles(index,{minX:start.x-16,maxX:start.x+16,minZ:start.z-16,maxZ:start.z+16})
    .filter(o=>o.material==="solid" && o.kind!=="ceiling" && o.kind!=="aerial-hazard");
  let {x,z}=start, y=ground(x,z);
  const steps:{x:number;y:number;z:number;angle:number}[]=[];
  for(let i=0;i<12;i++) {
    const dist=Math.hypot(target.x-x,target.z-z);
    if(dist<1.5) break;
    const angle=Math.atan2(target.x-x,target.z-z);
    let found=false;
    for (const offset of [0,.42,-.42,.84,-.84,1.26,-1.26]) {
      const a=angle+offset, dx=Math.sin(a), dz=Math.cos(a);
      const nx=x+dx,nz=z+dz;
      if(block.some(o=>{
        const sx=Math.abs(o.position.x-nx), sz=Math.abs(o.position.z-nz);
        return o.shape.kind==="box" ? sx<o.shape.halfX+.4 && sz<o.shape.halfZ+.4 : sx*sx+sz*sz<(o.radius+.4)**2;
      })) continue;
      const ny=ground(nx,nz);
      if(Math.abs(ny-y)>.76 || (!swims && wildsTerrainWaterSurface(ny)==="deep-water")) continue;
      x=nx;z=nz;y=ny;
      steps.push({x,y,z,angle:a});
      found=true;
      break;
    }
    if(!found)break;
  }
  return steps;
}
