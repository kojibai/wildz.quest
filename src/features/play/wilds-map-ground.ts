import { mapMountainCell, mapFloor, mapWater } from "./wilds-map-terrain";
import { frameHeight } from "./wilds-addressed-terrain";
import type { WildsWorldAddress } from "./wilds-world-address";
import { sameOrigin } from "./wilds-world-frame";

// Fixed one-metre samples. Scroll the held pixels and fill only exposed
// strips. Fractional movement is applied in the final crop on the HUD.
export function createMapGround(radius:number) {
  const side=2*radius+4;
  const pixels=new Uint8ClampedArray(side*side*4);
  let left=Infinity,top=Infinity,chart:WildsWorldAddress|undefined;
  function update(x:number,z:number,origin?:WildsWorldAddress) {
    const nextX=Math.floor(x)-radius-2,nextZ=Math.floor(z)-radius-2;
    const dx=nextX-left,dz=nextZ-top;
    if(!dx && !dz && sameOrigin(chart,origin))return 0;
    const reuse=sameOrigin(chart,origin) && Math.abs(dx)<side && Math.abs(dz)<side;
    let reads=0;
    for(let row=0;row<side;row++){
      const j=dz<0 ? side-1-row : row;
      const start=reuse && j+dz>=0 && j+dz<side ? Math.max(0,-dx) : side;
      const end=Math.min(side,side-dx);
      if(start<end) {
        const source=((j+dz)*side+start+dx)*4;
        pixels.copyWithin((j*side+start)*4,source,source+(end-start)*4);
      }
      for(let i=0;i<side;i++){
        if(i===start && start<end) { i=end-1; continue; }
        const wx=nextX+i,wz=nextZ+j;
        const base=frameHeight(wx,wz,origin);
        const elevation=mapFloor(mapMountainCell(wx,wz,origin),wx,wz,base);
        const surface=mapWater(wx,wz,base,elevation,origin) ??
          (elevation>base || elevation>10 ? "rock" : elevation<.25 ? "soil" : "grass");
        reads++;
        const rgb=surface==="deep-water"?0x155477:surface==="shallow-water"?0x42b9bc:
          surface==="rock"?0x938d78:surface==="soil"?0xada069:0x78a563;
        const shade=.96+Math.min(12,elevation)*.014;
        const at=(j*side+i)*4;
        pixels[at]=(rgb>>16)*shade;
        pixels[at+1]=((rgb>>8)&255)*shade;
        pixels[at+2]=(rgb&255)*shade;
        pixels[at+3]=255;
      }
    }
    left=nextX;top=nextZ;chart=origin;
    return reads;
  }
  return {side,pixels,update};
}
