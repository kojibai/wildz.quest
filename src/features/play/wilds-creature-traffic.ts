import { WILDS_PLAYER_BODY_RADIUS } from "./wilds-player-body";
import { sweptBodyBox } from "./wilds-crew-physical-navigation";
import { WILDS_FAUNA_BODY } from "./wilds-fauna-contact";
import { nearbyWildsSiteSolids, wildsSiteRuntimeGroundY, type WildsSiteRuntimeProjection } from "./wilds-site-runtime";
import { queryWildsObstacles, type WildsObstacleIndex } from "./wilds-terrain-obstacles";
import { wildsTerrainElevation } from "./wilds-terrain-authority";
import type { WildsAnimalSpecies } from "./wilds-animal-ecology";

type Point = { x: number; y: number; z: number };
type Body = Point & { radius: number; height: number; at: number; side: number; turned: boolean; restingBy?: Point };
const outer = "wildz.space.outer.v1";
const directions = [1, .707, 0, -.707, -1, -.707, 0, .707];
const turns = [Math.PI/6, Math.PI/3, Math.PI/2, Math.PI*.61].map(a => [Math.cos(a),Math.sin(a)] as const);

function crossesDisk(x: number,z: number,dx: number,dz: number,cx: number,cz: number,r: number) {
  const length2 = dx*dx + dz*dz;
  const t = length2 ? Math.max(0, Math.min(1, ((cx-x)*dx+(cz-z)*dz)/length2)) : 0;
  return (x+dx*t-cx)**2 + (z+dz*t-cz)**2 <= r*r;
}

/** Frame-local steering for the visible pack and meadow. Never advances a saved
 * trip or changes an animal's sealed anchor. Every candidate sweeps the whole body. */
export function createCreatureTraffic() {
  const bodies = new Map<string,Body>();
  const cache = new WeakMap<Body, {
    x:number; z:number; runtime: WildsSiteRuntimeProjection; cover?:WildsObstacleIndex;
    walls: ReturnType<typeof nearbyWildsSiteSolids>; terrain: ReturnType<typeof queryWildsObstacles>;
  }>();
  let space = "", pruneAt = 0;
  function move(id:string, goal:Point, radius:number, height:number, now:number, runtime:WildsSiteRuntimeProjection,
    spaceId:string, cover?:WildsObstacleIndex, leader?:Point) {
    if (spaceId !== space) { space = spaceId; bodies.clear(); }
    if (now >= pruneAt) {
      for (const [key, other] of bodies) if (now-other.at > 500) bodies.delete(key);
      pruneAt = now+500;
    }
    let body = bodies.get(id);
    const fresh = !body || now-body.at>500;
    if (!body || fresh) {
      body = { ...(leader ?? goal), radius, height, at:now, side:1, turned:false };
      bodies.set(id,body);
    }
    const b = body;
    const dt = Math.min(.12,Math.max(0,(now-b.at)/1000));
    b.at = now; b.radius = radius; b.height = height;
    const {x,y,z} = b;
    let local = cache.get(b);
    if (!local || local.runtime !== runtime || local.cover !== cover || Math.abs(x-local.x)>1.5 || Math.abs(z-local.z)>1.5) {
      local = {runtime,cover,x,z,walls:nearbyWildsSiteSolids(runtime,space,x,z,6),
        terrain:cover && space===outer ? queryWildsObstacles(cover,{minX:x-6,maxX:x+6,minZ:z-6,maxZ:z+6}) : []};
      cache.set(b,local);
    }
    const {walls,terrain} = local;
    function clear(sx:number,sz:number,tx:number,tz:number,ty:number,placing=false) {
      const low = (placing ? ty : Math.min(y,ty))+.02, high = (placing ? ty : Math.max(y,ty))+height;
      const dx=tx-sx, dz=tz-sz;
      for (const wall of walls) {
        const c=wall.center, h=wall.halfExtents;
        if (c.y+h.y>low && c.y-h.y<high && sweptBodyBox(radius,sx,sz,tx,tz,c.x,c.z,h.x,h.z)) return false;
      }
      for (const obstacle of terrain) {
        if (obstacle.material==="soft") continue;
        const {position:p,shape:s}=obstacle;
        if (s.kind==="box") {
          if (p.y+s.halfY>low && p.y-s.halfY<high && sweptBodyBox(radius,sx,sz,tx,tz,p.x,p.z,s.halfX,s.halfZ)) return false;
        } else if (p.y+s.height>low && p.y<high && crossesDisk(sx,sz,dx,dz,p.x,p.z,radius+s.radius)) return false;
      }
      for (const other of bodies.values()) {
        if (other===b || now-other.at>500 || other.y>=high || other.y+other.height<=low) continue;
        if (crossesDisk(sx,sz,dx,dz,other.x,other.z,radius+other.radius+.035)) return false;
      }
      return true;
    }
    function step(tx:number,tz:number,placing=false) {
      const fallback = space===outer ? wildsTerrainElevation(tx,tz) : y;
      const ty = wildsSiteRuntimeGroundY(runtime,space,tx,tz,fallback);
      if (Math.abs(ty-y)>.55 || !clear(placing?tx:x,placing?tz:z,tx,tz,ty,placing)) return false;
      b.x=tx; b.y=ty; b.z=tz;
      return true;
    }
    // A companion that chose a different clear spot needn't spring back
    // when a passing animal leaves. Keep it until the explorer moves.
    if (b.restingBy) {
      const rest=b.restingBy;
      if (leader && leader.x===rest.x && leader.z===rest.z && leader.y===rest.y &&
          clear(x,z,x,z,y,true) && wildsSiteRuntimeGroundY(runtime,space,x,z,y)===y) return b;
      b.restingBy=undefined;
    }
    const dx=goal.x-x,dz=goal.z-z,d2=dx*dx+dz*dz;
    const reach = fresh ? 3 : leader ? Math.min(3, Math.max(.45,dt*18)) : dt*2.4;
    if (d2<=reach*reach && clear(x,z,goal.x,goal.z,goal.y)) {
      b.x=goal.x; b.y=goal.y; b.z=goal.z; b.turned=false;
      return b;
    }
    // If the shoulder is occupied, settle beside the explorer instead of
    // alternating between the blocked goal and the explorer every frame.
    if (leader && !clear(goal.x,goal.z,goal.x,goal.z,goal.y,true)) {
      const gap=Math.hypot(x-leader.x,z-leader.z);
      const separation=radius+WILDS_PLAYER_BODY_RADIUS+.06;
      if (!fresh && gap>=separation && gap<1.65 && clear(x,z,x,z,y,true)) {
        b.restingBy={...leader};
        return b;
      }
      if (fresh) {
        const angle=Math.atan2(dz,dx);
        for (let i=1;i<12;i++) {
          const turn=angle+(i%2 ? 1 : -1)*Math.ceil(i/2)*Math.PI/6;
          if (step(x+Math.cos(turn)*separation,z+Math.sin(turn)*separation)) {
            b.restingBy={...leader};
            return b;
          }
        }
      }
    }
    // A newly built wall or a newly visible animal can cover the initial point.
    // Only initial placement may search rings. Walking never skips through a wall.
    if (!clear(x,z,x,z,y,true)) {
      for (let ring=1;ring<=4;ring++) for (let i=0;i<8;i++) {
        if (step(x+directions[i]*ring*.36,z+directions[(i+2)%8]*ring*.36,true)) return b;
      }
      bodies.delete(id);
      return null;
    }
    if (!d2 || !dt && !fresh) return b;
    const distance=Math.sqrt(d2);
    const stride=Math.min(distance,leader ? Math.max(.06,dt*10) : dt*1.8);
    let vx=dx/distance*stride,vz=dz/distance*stride;
    if (step(x+vx,z+vz)) return b;
    // Tuck in behind the player when the preferred shoulder is inside a wall.
    if (leader && !clear(goal.x,goal.z,goal.x,goal.z,goal.y,true)) {
      const gap=Math.hypot(leader.x-x,leader.z-z);
      if (gap<.76) return b;
      vx=(leader.x-x)/gap*stride; vz=(leader.z-z)/gap*stride;
      if (step(x+vx,z+vz)) return b;
    }
    for (const [c,s] of turns) {
      if (step(x+vx*c-vz*s*b.side,z+vz*c+vx*s*b.side)) { b.turned=true; return b; }
      if (!b.turned && step(x+vx*c+vz*s*b.side,z+vz*c-vx*s*b.side)) { b.side*=-1; b.turned=true; return b; }
    }
    b.turned=false;
    return b;
  }
  function animal(actor:{animalId:string;species:WildsAnimalSpecies},goal:Point,size:number,now:number,
    runtime:WildsSiteRuntimeProjection,spaceId:string,cover?:WildsObstacleIndex) {
    const shape=WILDS_FAUNA_BODY[actor.species];
    return move(actor.animalId,goal,(shape.radius+shape.halfLength)*size,shape.height*size,now,runtime,spaceId,cover);
  }
  return { move, animal, remove:(id:string)=>bodies.delete(id) };
}
export type CreatureTraffic = ReturnType<typeof createCreatureTraffic>;
