import { wildsStructureSupportAt, type WildsStructureSupport } from "./wilds-structure-support";
import { WILDS_PLAYER_BODY_RADIUS } from "./wilds-player-body";
import { sweptBodyBox } from "./wilds-crew-physical-navigation";
import { WILDS_FAUNA_BODY } from "./wilds-fauna-contact";
import { nearbyWildsSiteSolids, wildsMountainFootprintTop, wildsSiteRuntimeGroundY, type WildsSiteRuntimeProjection } from "./wilds-site-runtime";
import { queryWildsObstacles, type WildsObstacleIndex } from "./wilds-terrain-obstacles";
import { frameHeight } from "./wilds-addressed-terrain";
import { creationFrameOffset } from "./creation/frame";
import { sameOrigin, type WorldPoint } from "./wilds-world-frame";
import type { WildsAnimalSpecies } from "./wilds-animal-ecology";

type Point = { x: number; y: number; z: number };
type Walk = { x:number; z:number; movingUntil:number; passing:boolean };
type Body = Point & { slopeX?: number; slopeZ?: number; radius: number; height: number; at: number; side: number; turned: boolean; restingBy?: Point; walk?: Walk };
const rockRings=16;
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
  let origin: WorldPoint["origin"];
  function move(id:string, goal:Readonly<Point>, radius:number, height:number, now:number, runtime:WildsSiteRuntimeProjection,
    spaceId:string, cover?:WildsObstacleIndex & {supports?: readonly WildsStructureSupport[]}, leader?:Readonly<Point>, silhouette?:number) {
    const frame = spaceId === outer ? runtime.physical.origin : undefined;
    if (spaceId !== space) { space = spaceId; origin = frame; bodies.clear(); }
    else if (!sameOrigin(origin, frame)) {
      // Carry each local steering pose, including its previous leader sample.
      // A frame change is not a journey across the distance between origins.
      const delta = creationFrameOffset({x:0,z:0,origin}, frame);
      origin = frame;
      if (!delta) bodies.clear();
      else for (const pose of bodies.values()) {
        pose.x += delta.x; pose.z += delta.z;
        if (pose.walk) { pose.walk.x += delta.x; pose.walk.z += delta.z; }
        if (pose.restingBy) { pose.restingBy.x += delta.x; pose.restingBy.z += delta.z; }
        cache.delete(pose);
      }
    }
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
    let local = cache.get(b);
    const fauna = silhouette !== undefined;
    const checkRock = fauna && space===outer &&
      (runtime.physical.mountainFields.length || runtime.physical.climbingLandmarks?.length);
    const rockRadius = silhouette ?? radius;
    if (fauna && !fresh && local?.runtime !== runtime && space===outer) {
      // A streamed ridge can rise around a stationary resident.
      b.y = wildsSiteRuntimeGroundY(runtime,space,b.x,b.z,frameHeight(b.x,b.z,frame));
    }
    const {x,y,z} = b;
    if (!local || local.runtime !== runtime || local.cover !== cover || Math.abs(x-local.x)>1.5 || Math.abs(z-local.z)>1.5) {
      // Include the outer recovery ring, the body and 1.5 m of cache drift.
      const span = checkRock ? rockRings*.36 + rockRadius + 1.5 : 6;
      local = {runtime,cover,x,z,walls:nearbyWildsSiteSolids(runtime,space,x,z,span),
        terrain:cover && space===outer ? queryWildsObstacles(cover,{minX:x-span,maxX:x+span,minZ:z-span,maxZ:z+span}) : []};
      cache.set(b,local);
    }
    const {walls,terrain} = local;
    // The grade below a foundation can be too low for a safe step. Follow the
    // same admitted walking surface as the leader, still sweeping every wall.
    const supports = leader && space === outer ? cover?.supports : undefined;
    function supportedFloor(point:Readonly<{x:number;z:number}>, ground:number) {
      if (!supports?.length) return ground;
      const deck = wildsStructureSupportAt(point,supports,0,y);
      return deck && Math.abs(deck.deckY-y)<=.55 ? Math.max(ground,deck.deckY) : ground;
    }
    const goalY = supportedFloor(goal,goal.y);
    let slopeX=0, slopeZ=0;
    function clear(sx:number,sz:number,tx:number,tz:number,ty:number,placing=false) {
      if (checkRock) {
        slopeX=slopeZ=0;
        const top = wildsMountainFootprintTop(runtime,space,tx,tz,rockRadius);
        if (top>ty+.015) {
          // A continuous grade can support an inclined body. A vertical
          // skirt or ledge under just one side cannot.
          const r=radius*.75;
          const east=wildsSiteRuntimeGroundY(runtime,space,tx+r,tz,ty)-ty;
          const west=wildsSiteRuntimeGroundY(runtime,space,tx-r,tz,ty)-ty;
          const south=wildsSiteRuntimeGroundY(runtime,space,tx,tz+r,ty)-ty;
          const north=wildsSiteRuntimeGroundY(runtime,space,tx,tz-r,ty)-ty;
          if (Math.abs(east+west)<radius*.38 && Math.abs(north+south)<radius*.38) {
            slopeX=(east-west)/(2*r);
            slopeZ=(south-north)/(2*r);
          }
          const grade=Math.hypot(slopeX,slopeZ);
          if (grade>1.2 || top-ty>rockRadius*grade+radius*.32) return false;
        }
      }
      const low = (placing ? ty : Math.min(y,ty))+.02, high = (placing ? ty : Math.max(y,ty))+height;
      const dx=tx-sx, dz=tz-sz;
      for (const wall of walls) {
        const c=wall.center, h=wall.halfExtents;
        if (c.y+h.y>low && c.y-h.y<high && sweptBodyBox(rockRadius,sx,sz,tx,tz,c.x,c.z,h.x,h.z)) return false;
      }
      for (const obstacle of terrain) {
        if (obstacle.material==="soft") continue;
        const {position:p,shape:s}=obstacle;
        if (s.kind==="box") {
          if (p.y+s.halfY>low && p.y-s.halfY<high && sweptBodyBox(rockRadius,sx,sz,tx,tz,p.x,p.z,s.halfX,s.halfZ)) return false;
        } else if (p.y+s.height>low && p.y<high && crossesDisk(sx,sz,dx,dz,p.x,p.z,rockRadius+s.radius)) return false;
      }
      for (const other of bodies.values()) {
        if (other===b || now-other.at>500 || other.y>=high || other.y+other.height<=low) continue;
        if (crossesDisk(sx,sz,dx,dz,other.x,other.z,radius+other.radius+.035)) return false;
      }
      return true;
    }
    function settle(tx:number,ty:number,tz:number) {
      b.x=tx; b.y=ty; b.z=tz;
      if (fauna) {
        b.slopeX=checkRock ? slopeX : 0;
        b.slopeZ=checkRock ? slopeZ : 0;
      }
    }
    function step(tx:number,tz:number,placing=false) {
      const fallback = space===outer ? frameHeight(tx,tz,frame) : y;
      const grade = wildsSiteRuntimeGroundY(runtime,space,tx,tz,fallback);
      const ty = supports?.length ? supportedFloor({x:tx,z:tz},grade) : grade;
      // Prefer the same ledge on spawn. Only widen the search once the
      // nearby points have failed. Live steps always keep the step limit.
      if (Math.abs(ty-y)>.55 && !(placing && checkRock && Math.hypot(tx-x,tz-z)>1.45)) return false;
      if (!clear(placing?tx:x,placing?tz:z,tx,tz,ty,placing)) return false;
      settle(tx,ty,tz);
      return true;
    }
    function passObstacle(leader:Readonly<Point>, walk:Walk, ux:number, uz:number, travel:number) {
      // Look a few steps ahead, then skirt the obstruction on the
      // outside of the explorer. The chosen step still sweeps the whole
      // body, including other companions. Never steer the player.
      const gx=goal.x, gz=goal.z;
      const ahead=2.15+radius;
      const trail=walk.passing ? Math.max(0,(gx-x)*ux+(gz-z)*uz) : 0;
      const blocked=!clear(gx-ux*trail,gz-uz*trail,gx+ux*ahead,gz+uz*ahead,goalY);
      if (!blocked && !walk.passing) return false;
      const nx=-uz, nz=ux;
      const shoulder=(gx-leader.x)*nx+(gz-leader.z)*nz;
      const direction=shoulder < 0 ? -1 : 1;
      let offset=0;
      if (blocked) {
        for (let i=1;i<=5;i++) {
          const shift=i*.36*direction;
          const ax=gx+nx*shift, az=gz+nz*shift;
          if (clear(ax-ux*trail,az-uz*trail,ax+ux*ahead,az+uz*ahead,goalY)) {
            offset=shift;
            break;
          }
        }
      }
      // A long facade can occupy every outside lane. Ease behind
      // the explorer instead of repeatedly turning into the wall.
      const tuck=blocked && !offset;
      if (tuck) offset=-shoulder;
      const side=(x-gx)*nx+(z-gz)*nz;
      const behind=(leader.x-x)*ux+(leader.z-z)*uz;
      const separation=radius+WILDS_PLAYER_BODY_RADIUS+.14;
      // Return more gradually than we move aside. Ease out the last
      // shoulder-width instead of snapping back on the first clear step.
      const limit=blocked ? travel*(tuck && behind<separation ? .16 : .9)
        : Math.min(travel*.46, Math.abs(side)*.35+.004);
      let shift=side+Math.max(-limit,Math.min(limit,offset-side));
      if (tuck && behind<separation) {
        // Keep the body outside the explorer's radius as it falls in.
        const lag=Math.max(0,behind-travel*.3);
        const room=Math.sqrt(Math.max(0,separation*separation-lag*lag));
        if (Math.abs(shoulder+shift)<room) shift=direction*room-shoulder;
      }
      const advance=tuck ? Math.max(travel*.3,behind-separation) : (gx-x)*ux+(gz-z)*uz;
      const forward=Math.min(advance,travel*1.16);
      const lateral=shift-side;
      if (Math.abs(lateral)>travel) return false;
      const tx=x+nx*lateral, tz=z+nz*lateral;
      if (advance>0 && (step(tx+ux*forward,tz+uz*forward) ||
        (offset!==0 && step(tx+ux*forward*.3,tz+uz*forward*.3)))) {
        walk.passing=Math.abs(shift)>.001 || forward<advance;
        b.turned=false;
        return true;
      }
      return false;
    }
    // Player positions arrive in steps. Only steer on a changed step,
    // retaining the clear shoulder between packets instead of springing
    // back to the obstructed formation target on the next render frame.
    let walking = false, travel = 0;
    if (leader) {
      const walk = b.walk ??= { x:leader.x, z:leader.z, movingUntil:0, passing:false };
      const mx=leader.x-walk.x, mz=leader.z-walk.z;
      walk.x=leader.x; walk.z=leader.z;
      if (mx || mz) {
        b.restingBy=undefined;
        travel=Math.hypot(mx,mz);
        if (travel>.0001 && travel<1) {
          walk.movingUntil=now+150;
          if (passObstacle(leader,walk,mx/travel,mz/travel,travel)) return b;
        }
        walk.passing=false;
      } else if (walk.passing && clear(x,z,x,z,y,true)) {
        // Stopping mid-turn is not a recall. A safe nearby resting spot
        // remains valid until the next step, even if the old slot is clear.
        const gap2=(leader.x-x)**2+(leader.z-z)**2;
        if (now<walk.movingUntil || (gap2<6.25 && gap2>(radius+WILDS_PLAYER_BODY_RADIUS)**2
          && Math.abs(leader.y-y)<.55 && supportedFloor(b,wildsSiteRuntimeGroundY(runtime,space,x,z,y))===y)) return b;
      }
      walking = now < walk.movingUntil;
      if (!walking) walk.passing=false;
    }
    // A companion that chose a different clear spot needn't spring back
    // when a passing animal leaves. Keep it until the explorer moves.
    if (b.restingBy) {
      const rest=b.restingBy;
      if (leader && leader.x===rest.x && leader.z===rest.z && leader.y===rest.y &&
          clear(x,z,x,z,y,true) && supportedFloor(b,wildsSiteRuntimeGroundY(runtime,space,x,z,y))===y) return b;
      b.restingBy=undefined;
    }
    const dx=goal.x-x,dz=goal.z-z,d2=dx*dx+dz*dz;
    const reach = fresh ? 3 : leader ? Math.min(3, Math.max(.45,dt*18,walking && travel<1 ? travel+.08 : 0)) : dt*2.4;
    if (d2<=reach*reach && (!fauna || Math.abs(goalY-y)<=.55) && clear(x,z,goal.x,goal.z,goalY)) {
      settle(goal.x,goalY,goal.z); b.turned=false;
      return b;
    }
    // If the shoulder is occupied, settle beside the explorer instead of
    // alternating between the blocked goal and the explorer every frame.
    const occupied = leader && !clear(goal.x,goal.z,goal.x,goal.z,goalY,true);
    if (leader && occupied) {
      const gap=Math.hypot(x-leader.x,z-leader.z);
      const separation=radius+WILDS_PLAYER_BODY_RADIUS+.06;
      if (!walking && !fresh && gap>=separation && gap<1.65 && clear(x,z,x,z,y,true)) {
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
      const rings=checkRock ? rockRings : 4;
      for (let ring=1;ring<=rings;ring++) for (let i=0;i<8;i++) {
        if (step(x+directions[i]*ring*.36,z+directions[(i+2)%8]*ring*.36,true)) return b;
      }
      bodies.delete(id);
      return null;
    }
    if (!d2 || !dt && !fresh) return b;
    const distance=Math.sqrt(d2);
    const stride=Math.min(distance,leader ? Math.max(.06,dt*(walking ? 15 : 10)) : dt*1.8);
    let vx=dx/distance*stride,vz=dz/distance*stride;
    if (step(x+vx,z+vz)) return b;
    // Tuck in behind the player when the preferred shoulder is inside a wall.
    if (leader && occupied) {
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
    // Protect the extended muzzle and tail as the head turns. Other animals
    // and companions still use their existing social spacing.
    return move(actor.animalId,goal,(shape.radius+shape.halfLength)*size,shape.height*size,now,runtime,spaceId,cover,
      undefined,shape.reach*size);
  }
  return { move, animal, remove:(id:string)=>bodies.delete(id) };
}
export type CreatureTraffic = ReturnType<typeof createCreatureTraffic>;
