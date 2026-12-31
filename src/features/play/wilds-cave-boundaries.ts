import { surfaceHeight } from "./wilds-cave-floor";
import type { WildsDiscoveryPhysicalNeighborhood, WildsSiteSurface } from "./wilds-discovery-sites";

type Point = Readonly<{x:number; y:number; z:number}>;
type Box = Readonly<{center:Point; halfExtents:Point; axis?:"x"|"z"}>;
export const CAVE_WALL_RELIEF = .085;

/** Clip each edge against the adjacent floors before tessellating. Sampling
 * the midpoint of a one-metre block leaves gaps or plugs half a doorway. */
function traceCaveWalls(floors:readonly Box[], ceilings:readonly Box[]) {
  const walls:Box[]=[],spans:Box[]=[];
  for (const floor of floors) {
    const c=floor.center, h=floor.halfExtents;
    const ceiling=ceilings.find(b=>Math.abs(b.center.x-c.x)<.1 && Math.abs(b.center.z-c.z)<.1);
    const height=ceiling ? ceiling.center.y-ceiling.halfExtents.y-c.y : 4;
    for (const axis of ["x","z"] as const) for (const side of [-1,1]) {
      const along=axis==="x" ? "z" : "x";
      const edge=c[axis]+side*h[axis];
      const end=c[along]+h[along];
      let start=c[along]-h[along];
      const gaps:[number,number][]=[];
      for (const next of floors) {
        if (next===floor || Math.abs(next.center.y-c.y)>=1 ||
            Math.abs(next.center[axis]-edge-side*.00001)>=next.halfExtents[axis]) continue;
        const a=next.center[along]-next.halfExtents[along], b=next.center[along]+next.halfExtents[along];
        if (a<end && b>start) gaps.push([a,b]);
      }
      gaps.sort((a,b)=>a[0]-b[0]);
      gaps.push([end,end]);
      for (const [lo,hi] of gaps) {
        const span=lo-start;
        if (span>.00001) {
          // Collision sees one continuous face. Only the rock mesh needs
          // metre-wide facets for its tint, relief and overhang.
          const centerY=c.y+height/2-.6;
          spans.push({axis,center:{...c,y:centerY,[axis]:edge+side*.06,[along]:start+span/2},
            halfExtents:{x:axis==="x"?.06:span/2,y:height/2+.6,z:axis==="z"?.06:span/2}});
          const count=Math.ceil(span), length=span/count;
          for (let i=0;i<count;i++) {
            const center={...c,y:centerY,[axis]:edge+side*.06,[along]:start+(i+.5)*length};
            walls.push({axis,center,halfExtents:{x:axis==="x"?.06:length/2,y:height/2+.6,z:axis==="z"?.06:length/2}});
          }
        }
        start=Math.max(start,hi);
        if (start>=end) break;
      }
    }
  }
  return {walls,spans};
}

export function naturalWildsCaveWalls(floors:readonly Box[],ceilings:readonly Box[]) {
  return traceCaveWalls(floors,ceilings).walls;
}

export type CaveExit = {center:Point; axis:"x"|"z"; sign:number; width:number; flooded:boolean};
function locateExit(physical:WildsDiscoveryPhysicalNeighborhood, floors:readonly WildsSiteSurface[], walls:readonly Box[], p:Point) {
  const floor=floors.find(f=>Math.abs(p.x-f.center.x)<=f.halfExtents.x && Math.abs(p.z-f.center.z)<=f.halfExtents.z) ?? floors[0];
  if (!floor) return;
  let best=Infinity, exit:CaveExit|undefined;
  for (const {center:c,halfExtents:h,axis:normal} of walls) {
    if (c.y-h.y>floor.center.y+.1 || c.y+h.y<floor.center.y+2) continue;
    const axis=normal ?? (h.x<h.z ? "x" : "z"), along=axis==="x"?"z":"x";
    const sign=Math.sign(p[axis]-c[axis]) || Math.sign(floor.center[axis]-c[axis]) || 1;
    const across=Math.max(c[along]-h[along],Math.min(c[along]+h[along],p[along]));
    const face=c[axis]+sign*h[axis];
    const distance=(face-p[axis])**2+(across-p[along])**2;
    if (distance>=best) continue;
    const point={...p,[axis]:face,[along]:across};
    point.y=surfaceHeight(physical,floor,point.x,point.z);
    exit={center:point,axis,sign,width:.95,flooded:floor.flooded};
    best=distance;
  }
  if (!exit) return;
  // Fit the jambs to the contiguous face even where the landing is in a corner.
  const {axis,center}=exit, along=axis==="x"?"z":"x";
  const intervals=walls.filter(({center:c,halfExtents:h})=>
    Math.abs(c[axis]+exit.sign*h[axis]-center[axis])<.001 && c.y-h.y<=center.y+.1 && c.y+h.y>center.y+2)
    .map(({center:c,halfExtents:h})=>[c[along]-h[along],c[along]+h[along]] as const).sort((a,b)=>a[0]-b[0]);
  let lo=Infinity,hi=-Infinity;
  for (const [a,b] of intervals) {
    if (a>hi+.001) {
      if (hi>=center[along]-.001) break;
      lo=a;
    }
    hi=Math.max(hi,b);
  }
  if (hi-lo<.1) return;
  exit.width=Math.min(exit.width,(hi-lo)/2);
  exit.center={...center,[along]:Math.min(hi-exit.width,Math.max(lo+exit.width,center[along]))};
  return exit;
}

function project(physical:WildsDiscoveryPhysicalNeighborhood, space:string) {
  const floors=physical.surfaces.filter(f=>f.spaceId===space && !f.id.startsWith("wildz.support.component:"));
  const ceilings=physical.ceilings.filter(c=>c.spaceId===space);
  const dug=physical.solids.filter(s=>s.spaceId===space && s.id.startsWith("burrow-wall:"));
  const {walls,spans}=dug.length ? {walls:dug,spans:dug} : traceCaveWalls(floors,ceilings);
  const portal=physical.portals.find(p=>p.toSpaceId===space);
  const exits:CaveExit[]=[];
  for (const p of [portal?.position,portal?.returnPassage?.position]) {
    const exit=p && locateExit(physical,floors,spans,p);
    if (exit) exits.push(exit);
  }
  return {walls,spans,exits,floors,ceilings,portal,dug:!!dug.length};
}

const cache=new WeakMap<WildsDiscoveryPhysicalNeighborhood,Map<string,ReturnType<typeof project>>>();
/** Only the occupied space is built. The physical neighborhood owns the cache lifetime. */
export function caveBoundaries(physical:WildsDiscoveryPhysicalNeighborhood,space:string) {
  let rooms=cache.get(physical);
  if (!rooms) cache.set(physical,rooms=new Map());
  let room=rooms.get(space);
  if (!room) rooms.set(space,room=project(physical,space));
  return room;
}
