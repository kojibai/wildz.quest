import type { WildsExplorationRow } from "./wilds-exploration-atlas";

export type CavePoint = { x:number; z:number };
export type CaveView = CavePoint & { zoom:number };

export function caveBounds(rows:readonly WildsExplorationRow[]) {
  let left=Infinity,right=-Infinity;
  for (const row of rows) {
    left=Math.min(left,row.ranges[0]!.minX);
    right=Math.max(right,row.ranges.at(-1)!.maxX+1);
  }
  const north=rows[0]!.z,south=rows.at(-1)!.z+1;
  return {x:(left+right)/2,z:(north+south)/2,width:right-left+9,height:south-north+9};
}

export function caveFrame(bounds:ReturnType<typeof caveBounds>, width:number,height:number,view:CaveView) {
  const fit=Math.min(width/bounds.width,height/bounds.height);
  const scale=fit*view.zoom;
  return {...view,scale,width,height};
}

export function cavePointAt(frame:ReturnType<typeof caveFrame>, px:number,py:number) {
  return {x:frame.x+(px-frame.width/2)/frame.scale,z:frame.z+(py-frame.height/2)/frame.scale};
}

// Keep the same metre under the pinch centre as the two fingers move.
export function moveCaveView(bounds:ReturnType<typeof caveBounds>,frame:ReturnType<typeof caveFrame>,
  zoom:number,anchor:CavePoint,px:number,py:number):CaveView {
  zoom=Math.max(1,Math.min(16,zoom));
  const scale=frame.scale*zoom/frame.zoom;
  const axis=(center:number,extent:number,pixels:number,point:number,offset:number)=>{
    const reach=Math.max(0,(extent-pixels/scale)/2);
    return center+Math.max(-reach,Math.min(reach,point-center-(offset-pixels/2)/scale));
  };
  return {zoom,x:axis(bounds.x,bounds.width,frame.width,anchor.x,px),z:axis(bounds.z,bounds.height,frame.height,anchor.z,py)};
}

// Same radius as the existing minimap stroke. Keep ranges compressed.
export const surveyRadius=3.35;
export function surveyed(rows:readonly WildsExplorationRow[],point:CavePoint) {
  let lo=0,hi=rows.length;
  while(lo<hi){
    const i=(lo+hi)>>>1;
    if(rows[i]!.z+.5<point.z-surveyRadius)lo=i+1;
    else hi=i;
  }
  for(let i=lo;i<rows.length;i++) {
    const row=rows[i]!,dz=row.z+.5-point.z;
    if(dz>surveyRadius)break;
    for(const r of row.ranges){
      const dx=Math.max(0,r.minX+.48-point.x,point.x-r.maxX-.52);
      if(dx*dx+dz*dz<=surveyRadius*surveyRadius)return true;
    }
  }
  return false;
}
