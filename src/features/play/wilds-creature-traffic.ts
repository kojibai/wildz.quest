import { wildsStructureSupportAt, type WildsStructureSupport } from "./wilds-structure-support";
import { WILDS_PLAYER_BODY_RADIUS, WILDS_PLAYER_BODY_HEIGHT } from "./wilds-player-body";
import { sweptBodyBox } from "./wilds-crew-physical-navigation";
import { WILDS_FAUNA_BODY } from "./wilds-fauna-contact";
import { caveHasFooting, nearbyWildsSiteSolids, wildsMountainFootprintTop, wildsSiteRuntimeGroundY, type WildsSiteRuntimeProjection } from "./wilds-site-runtime";
import { queryWildsObstacles, type WildsObstacleIndex } from "./wilds-terrain-obstacles";
import { frameHeight } from "./wilds-addressed-terrain";
import { creationFloorSupportAt, creationStandingY, creationPositionIsClear, crossedCreationOpening, hasNearbyCreationSolid, resolveCreationMovement, type CreationNavigation } from "./creation/navigation";
import { creationFrameOffset } from "./creation/frame";
import { sameOrigin, type WorldPoint } from "./wilds-world-frame";
import type { WildsAnimalSpecies } from "./wilds-animal-ecology";

type Point = { x: number; y: number; z: number };
type Walk = { x:number; z:number; movingUntil:number; passing:boolean; edge?:{ux:number;uz:number;remaining:number}; opening?:ReturnType<typeof crossedCreationOpening> };
type Roam = Readonly<{heading:number;speed:number}>;
type Detour = {x:number; z:number; heading:number; distance:number; retry:number; moving:boolean};
type Body = Point & { constrained?: boolean; detour?: Detour; slopeX?: number; slopeZ?: number; radius: number; height: number; at: number; side: number; turned: boolean; restingBy?: Point; walk?: Walk };
const rockRings=18;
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
  // A blocked step tests many candidates against the same neighbours.
  // Keep live references in insertion order, including position updates
  // earlier in this frame. Only membership changes invalidate this list.
  let neighbours: Body[] | undefined;
  function remove(id: string) {
    const removed = bodies.delete(id);
    if (removed) neighbours = undefined;
    return removed;
  }
  function clearBodies() {
    bodies.clear();
    neighbours = undefined;
  }
  const cache = new WeakMap<Body, {
    coverReach:number;
    x:number; z:number; runtime: WildsSiteRuntimeProjection; cover?:WildsObstacleIndex;
    room?: {leader:Point; target:Point; slot?:Point; radius:number; height:number};
    cave:boolean; walls: ReturnType<typeof nearbyWildsSiteSolids>; terrain: ReturnType<typeof queryWildsObstacles>;
  }>();
  let space = "", pruneAt = 0;
  let origin: WorldPoint["origin"];
  function move(id:string, goal:Readonly<Point>, radius:number, height:number, now:number, runtime:WildsSiteRuntimeProjection,
    spaceId:string, cover?:WildsObstacleIndex & {supports?: readonly WildsStructureSupport[];navigation?:CreationNavigation}, leader?:Readonly<Point>, silhouette?:number, sleeper?:Readonly<Point>,roam?:Roam) {
    const frame = spaceId === outer ? runtime.physical.origin : undefined;
    if (spaceId !== space) { space = spaceId; origin = frame; clearBodies(); }
    else if (!sameOrigin(origin, frame)) {
      // Carry each local steering pose, including its previous leader sample.
      // A frame change is not a journey across the distance between origins.
      const delta = creationFrameOffset({x:0,z:0,origin}, frame);
      origin = frame;
      if (!delta) clearBodies();
      else for (const pose of bodies.values()) {
        pose.x += delta.x; pose.z += delta.z;
        if (pose.detour) { pose.detour.x += delta.x; pose.detour.z += delta.z; }
        if (pose.walk) { pose.walk.x += delta.x; pose.walk.z += delta.z; pose.walk.opening=undefined; }
        if (pose.restingBy) { pose.restingBy.x += delta.x; pose.restingBy.z += delta.z; }
        cache.delete(pose);
      }
    }
    if (now >= pruneAt) {
      for (const [key, other] of bodies) if (now-other.at > 500) remove(key);
      pruneAt = now+500;
    }
    let body = bodies.get(id);
    const fresh = !body || now-body.at>500;
    if (!body || fresh) {
      body = { ...(leader ?? goal), radius, height, at:now, side:1, turned:false };
      bodies.set(id,body);
      neighbours = undefined;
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
    // A changed silhouette can outgrow the old neighbourhood before
    // the centre crosses a cell. Include the full recovery ring at either size.
    const coverReach = Math.max(6, (checkRock ? rockRings*.36 : 3) + rockRadius + 1.5);
    if (!local || local.coverReach < coverReach || local.runtime !== runtime || local.cover !== cover || Math.abs(x-local.x)>1.5 || Math.abs(z-local.z)>1.5) {
      // Include the outer recovery ring, the body and 1.5 m of cache drift.
      const span = coverReach;
      local = {coverReach,runtime,cover,x,z,cave:space!==outer && runtime.physical.portals.some(p=>p.toSpaceId===space),walls:nearbyWildsSiteSolids(runtime,space,x,z,span),
        terrain:cover && space===outer ? queryWildsObstacles(cover,{minX:x-span,maxX:x+span,minZ:z-span,maxZ:z+span}) : []};
      cache.set(b,local);
    }
    const {walls,terrain,cave} = local;
    // The grade below a foundation can be too low for a safe step. Follow the
    // same admitted walking surface as the leader, still sweeping every wall.
    const supports = leader && space === outer ? cover?.supports : undefined;
    const navigation = leader && cover?.navigation?.spaces.has(space) ? cover.navigation : undefined;
    const onRock = leader && space===outer && (runtime.physical.mountainFields.length || runtime.physical.climbingLandmarks?.length);
    const nearBuilding = leader && navigation && (hasNearbyCreationSolid(navigation,space,leader.x,leader.z)
      || hasNearbyCreationSolid(navigation,space,goal.x,goal.z));
    b.constrained = !!leader && (!!nearBuilding || !!walls.length || terrain.some(o=>o.kind==="structure"));
    // Both the avatar and the companions use the admitted builder projection.
    // Look up the deck at foot height, never the roof or the soil below it.
    function supportedFloor(point:Readonly<{x:number;z:number}>, ground:number) {
      const deck = supports?.length ? wildsStructureSupportAt(point,supports,0,y) : undefined;
      if (navigation) ground=creationStandingY(navigation,space,{x:point.x,y,z:point.z},ground,radius);
      return deck && Math.abs(deck.deckY-y)<=.55 ? Math.max(ground,deck.deckY) : ground;
    }
    // A clear endpoint can still be outside the room. Test the path from
    // the explorer too. Cache one choice per body until either anchor moves.
    if (nearBuilding && navigation && leader) {
      const room=local.room;
      if (!room || room.radius!==radius || room.height!==height || room.leader.x!==leader.x || room.leader.y!==leader.y ||
          room.leader.z!==leader.z || room.target.x!==goal.x || room.target.y!==goal.y || room.target.z!==goal.z) {
        const choice:NonNullable<typeof local.room>={leader:{...leader},target:{...goal},radius,height};
        local.room=choice;
        const slot={...goal};
        const deck=creationFloorSupportAt(navigation,space,leader);
        const angle=Math.atan2(goal.z-leader.z,goal.x-leader.x);
        const distance=radius+WILDS_PLAYER_BODY_RADIUS+.14;
        for(let i=0;i<12;i++) {
          if (i) {
            const turn=angle+(i%2 ? 1 : -1)*Math.ceil(i/2)*Math.PI/6;
            slot.x=leader.x+Math.cos(turn)*distance;
            slot.z=leader.z+Math.sin(turn)*distance;
          }
          slot.y=leader.y;
          const floor=creationFloorSupportAt(navigation,space,slot);
          if (deck && !floor) continue;
          slot.y=floor?.deckY ?? (i ? wildsSiteRuntimeGroundY(runtime,space,slot.x,slot.z,
            space===outer ? frameHeight(slot.x,slot.z,frame) : leader.y) : goal.y);
          if (Math.abs(slot.y-leader.y)>.55 || !creationPositionIsClear(navigation,space,slot,radius,height)) continue;
          // At a wall the explorer can stand closer than a larger follower.
          // The travel sweep below still checks the follower's own radius.
          if (!resolveCreationMovement(navigation,space,leader,slot,Math.min(radius,WILDS_PLAYER_BODY_RADIUS),height,true).blocked) {
            choice.slot=slot;
            break;
          }
        }
      }
      goal=local.room?.slot ?? goal;
    }
    const goalY = supportedFloor(goal,goal.y);
    let slopeX=0, slopeZ=0;
    function clear(sx:number,sz:number,tx:number,tz:number,ty:number,placing=false,preview=false) {
      if (cave && !caveHasFooting(runtime,space,tx,ty,tz)) return false;
      // Builder doorways have a separate, deck-aware formation solver above.
      if (leader && !nearBuilding && ty<leader.y+WILDS_PLAYER_BODY_HEIGHT && ty+height>leader.y) {
        // A formation starts at the explorer. Permit separation from an
        // overlapping start, but never cut across a clear leader on a turn.
        const r=radius+WILDS_PLAYER_BODY_RADIUS;
        if ((tx-leader.x)**2+(tz-leader.z)**2<r*r) return false;
        if (!placing && !preview && (sx-leader.x)**2+(sz-leader.z)**2>r*r &&
            crossesDisk(sx,sz,tx-sx,tz-sz,leader.x,leader.z,r)) return false;
      }
      if (sleeper && ty<sleeper.y+.55 && ty+height>sleeper.y &&
          crossesDisk(sx,sz,tx-sx,tz-sz,sleeper.x,sleeper.z,radius+.88)) return false;
      if (onRock) {
        const top=wildsMountainFootprintTop(runtime,space,tx,tz,radius);
        if (Number.isFinite(top)) {
          b.constrained=true;
          // The preview reaches several strides beyond the shoulder. Compare
          // rock clearance there with the local floor, not today's shoulder
          // height. Actual landings still use the full step and sweep tests.
          if (preview && top > ty + radius * .4) {
            const floor = wildsSiteRuntimeGroundY(runtime, space, tx, tz, ty);
            if (floor - ty > Math.hypot(tx - goal.x, tz - goal.z) * .4) return false;
            ty = floor;
          }
          if (top>ty+radius*.4) {
            // A continuous grade rises in proportion to the footprint.
            // A cliff either rises all at once or misses the inner sample.
            if (preview || top>ty+radius*.75) return false;
            const inner=wildsMountainFootprintTop(runtime,space,tx,tz,radius*.5);
            if (!Number.isFinite(inner) || Math.abs(2*inner-top-ty)>radius*.1) return false;
          }
          if (!placing && ty-y>1.2) return false;
        }
      }
      if (navigation && (nearBuilding || hasNearbyCreationSolid(navigation,space,sx,sz) ||
          hasNearbyCreationSolid(navigation,space,tx,tz))) {
        b.constrained=true;
        const to={x:tx,y:ty,z:tz};
        if (!creationPositionIsClear(navigation,space,to,radius,height)) return false;
        if (!placing && !(fresh && local?.room?.slot===goal && tx===goal.x && tz===goal.z) && (sx!==tx || sz!==tz) &&
            resolveCreationMovement(navigation,space,{x:sx,y,z:sz},to,radius,height,true).blocked) return false;
      }
      if (checkRock) {
        slopeX=slopeZ=0;
        const top = wildsMountainFootprintTop(runtime,space,tx,tz,rockRadius);
        if (Number.isFinite(top)) {
          // A continuous grade can support an inclined body. A vertical
          // skirt or ledge under just one side cannot.
          const r=radius*.75;
          const east=wildsSiteRuntimeGroundY(runtime,space,tx+r,tz,ty)-ty;
          const west=wildsSiteRuntimeGroundY(runtime,space,tx-r,tz,ty)-ty;
          const south=wildsSiteRuntimeGroundY(runtime,space,tx,tz+r,ty)-ty;
          const north=wildsSiteRuntimeGroundY(runtime,space,tx,tz-r,ty)-ty;
          if (Math.min(east,west,north,south)<-r*1.2-.06) return false;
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
      for (let i=0; i<walls.length; ++i) {
        const wall = walls[i]!;
        const c=wall.center, h=wall.halfExtents;
        if (c.y+h.y>low && c.y-h.y<high && sweptBodyBox(rockRadius,sx,sz,tx,tz,c.x,c.z,h.x,h.z)) return false;
      }
      for (let i=0; i<terrain.length; ++i) {
        const obstacle = terrain[i]!;
        if (obstacle.material==="soft") continue;
        const {position:p,shape:s}=obstacle;
        if (s.kind==="box") {
          if (p.y+s.halfY>low && p.y-s.halfY<high && sweptBodyBox(rockRadius,sx,sz,tx,tz,p.x,p.z,s.halfX,s.halfZ)) return false;
        } else if (p.y+s.height>low && p.y<high && crossesDisk(sx,sz,dx,dz,p.x,p.z,rockRadius+s.radius)) return false;
      }
      const others = neighbours ??= Array.from(bodies.values());
      for (let i=0; i<others.length; ++i) {
        const other = others[i]!;
        if (other===b || now-other.at>500 || other.y>=high || other.y+other.height<=low) continue;
        // A pack mate is also advancing. Do not steer around its old
        // position in the lookahead. Sweep every body on the actual step.
        if (preview && other.walk) continue;
        if (crossesDisk(sx,sz,dx,dz,other.x,other.z,radius+other.radius+.035)) return false;
      }
      return true;
    }
    function settle(tx:number,ty:number,tz:number) {
      b.x=tx; b.y=ty; b.z=tz;
      if (fauna) {
        b.detour=undefined;
        b.slopeX=checkRock ? slopeX : 0;
        b.slopeZ=checkRock ? slopeZ : 0;
      }
    }
    function step(tx:number,tz:number,placing=false,probe=false) {
      const fallback = space===outer ? frameHeight(tx,tz,frame) : y;
      const grade = wildsSiteRuntimeGroundY(runtime,space,tx,tz,fallback);
      const ty = navigation || supports?.length ? supportedFloor({x:tx,z:tz},grade) : grade;
      // Prefer the same ledge on spawn. Only widen the search once the
      // nearby points have failed. Live steps always keep the step limit.
      if (Math.abs(ty-y)>.55 && !(placing && checkRock && Math.hypot(tx-x,tz-z)>1.45)) return false;
      if (!clear(placing?tx:x,placing?tz:z,tx,tz,ty,placing)) return false;
      if (!probe) settle(tx,ty,tz);
      return true;
    }
    function passObstacle(leader:Readonly<Point>, walk:Walk, ux:number, uz:number, travel:number) {
      // Look a few steps ahead, then skirt the obstruction on the
      // outside of the explorer. The chosen step still sweeps the whole
      // body, including other companions. Never steer the player.
      const gx=goal.x, gz=goal.z;
      const ahead=2.15+radius;
      const trail=walk.passing ? Math.max(0,(gx-x)*ux+(gz-z)*uz) : 0;
      const blocked=!clear(gx-ux*trail,gz-uz*trail,gx+ux*ahead,gz+uz*ahead,goalY,false,true);
      if (!blocked && !walk.passing) return false;
      const nx=-uz, nz=ux;
      const shoulder=(gx-leader.x)*nx+(gz-leader.z)*nz;
      const direction=shoulder < 0 ? -1 : 1;
      let offset=0;
      if (blocked) {
        for (let i=1;i<=5;i++) {
          const shift=i*.36*direction;
          const ax=gx+nx*shift, az=gz+nz*shift;
          if (clear(ax-ux*trail,az-uz*trail,ax+ux*ahead,az+uz*ahead,goalY,false,true)) {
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
      if (navigation && (mx || mz) && mx*mx+mz*mz<1) {
        walk.opening=crossedCreationOpening(navigation,space,walk.x,walk.z,leader,radius,height) ?? walk.opening;
      }
      walk.x=leader.x; walk.z=leader.z;
      if (walk.opening) {
        const gate=walk.opening;
        const depth=(x-gate.x)*gate.nx+(z-gate.z)*gate.nz;
        const ahead=(leader.x-gate.x)*gate.nx+(leader.z-gate.z)*gate.nz;
        const clearance=radius+.16;
        if (!navigation || depth>=clearance-.001 || ahead<-.05 || Math.hypot(x-gate.x,z-gate.z)>5) {
          walk.opening=undefined;
        } else {
          // Line up outside the jamb, then walk the centreline. Respect
          // the explorer's space and sweep every step against other bodies.
          b.restingBy=undefined;
          walk.passing=false;
          const across=(x-gate.x)*gate.nz-(z-gate.z)*gate.nx;
          const forward=depth<0 && Math.abs(across)>.04 ? -clearance
            : Math.min(clearance,ahead-radius-WILDS_PLAYER_BODY_RADIUS-.06);
          const ox=gate.x+gate.nx*forward-x, oz=gate.z+gate.nz*forward-z;
          const distance=Math.hypot(ox,oz);
          if (!dt) return b;
          if (distance<.001) {
            if (depth<=0) return b;
            walk.opening=undefined;
          } else {
            const amount=Math.min(1,dt*5.5/distance);
            if (step(x+ox*amount,z+oz*amount)) return b;
          }
        }
      }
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
    if (d2<=reach*reach && ((!fauna && (fresh || !onRock)) || Math.abs(goalY-y)<=.55) && clear(x,z,goal.x,goal.z,goalY)) {
      settle(goal.x,goalY,goal.z); b.turned=false;
      if (b.walk) b.walk.edge=undefined;
      return b;
    }
    // If the shoulder is occupied, settle beside the explorer instead of
    // alternating between the blocked goal and the explorer every frame.
    const occupied = leader && (!clear(goal.x,goal.z,goal.x,goal.z,goalY,true) ||
      (nearBuilding && d2<=reach*reach) || (onRock && goalY-y>1.2));
    if (leader && occupied) {
      const gap=Math.hypot(x-leader.x,z-leader.z);
      const separation=radius+WILDS_PLAYER_BODY_RADIUS+.06;
      if (!walking && !fresh && gap>=separation-1e-6 && gap<1.65 && clear(x,z,x,z,y,true)) {
        b.restingBy={...leader};
        return b;
      }
      if (fresh || (!walking && gap<separation)) {
        const angle=Math.atan2(goal.z-leader.z,goal.x-leader.x);
        for (let i=1;i<12;i++) {
          const turn=angle+(i%2 ? 1 : -1)*Math.ceil(i/2)*Math.PI/6;
          if (step(leader.x+Math.cos(turn)*separation,leader.z+Math.sin(turn)*separation)) {
            b.restingBy={...leader};
            return b;
          }
        }
      }
    }
    // A newly built wall or a newly visible animal can cover the initial point.
    // Only initial placement may search rings. Walking never skips through a wall.
    if (!clear(x,z,x,z,y,true)) {
      const rings=checkRock ? rockRings : cave ? 8 : 4;
      for (let ring=1;ring<=rings;ring++) for (let i=0;i<8;i++) {
        if (step(x+directions[i]*ring*.36,z+directions[(i+2)%8]*ring*.36,true)) return b;
      }
      remove(id);
      return null;
    }
    if (!d2 || !dt && !fresh) return b;
    const distance=Math.sqrt(d2);
    const stride=Math.min(distance,leader ? Math.max(.06,dt*(walking ? 15 : 10)) : dt*1.8);
    let vx=dx/distance*stride,vz=dz/distance*stride;
    // A blocked shoulder on a ledge needs several consecutive strides
    // along one edge. Re-aiming at the slot after each sidestep makes the
    // next step undo the last one. Recheck each foothold against live bodies.
    const walk = b.walk;
    let turningEdge = false;
    if (walk?.edge) {
      const edge=walk.edge;
      const ahead=Math.min(1, (radius*2+stride)/distance);
      turningEdge = !!onRock && (edge.remaining>0 || !step(x+dx*ahead,z+dz*ahead,false,true) ||
        !step(x+dx*ahead*.5,z+dz*ahead*.5,false,true));
      if (turningEdge && edge.remaining>0 && step(x+edge.ux*stride,z+edge.uz*stride)) {
        edge.remaining-=stride;
        return b;
      }
      if (!onRock) walk.edge=undefined;
    }
    if (!turningEdge && !b.detour && step(x+vx,z+vz)) {
      if (walk) walk.edge=undefined;
      return b;
    }
    if (onRock && walk && !fresh && dt && !walk.opening &&
        (walk.edge || Number.isFinite(wildsMountainFootprintTop(runtime,space,x+vx,z+vz,radius)))) {
      const probe=Math.max(stride,Math.min(.4,radius));
      const fx=walk.edge?.ux ?? dx/distance, fz=walk.edge?.uz ?? dz/distance;
      let best=-Infinity, ux=0, uz=0;
      if (turningEdge && step(x+fx*probe,z+fz*probe,false,true)) {
        best=(fx*dx+fz*dz)/distance+.8;
        ux=fx; uz=fz;
      }
      for (const [c,s] of turns) for (const sign of [1,-1]) {
        const ax=fx*c-fz*s*sign, az=fz*c+fx*s*sign;
        const alignment=walk.edge ? ax*walk.edge.ux+az*walk.edge.uz : 0;
        const score=(ax*dx+az*dz)/distance+alignment*.8;
        if (alignment<-.4 || score<=best || !step(x+ax*probe,z+az*probe,false,true) ||
            !step(x+ax*probe*2,z+az*probe*2,false,true)) continue;
        ux=ax; uz=az; best=score;
      }
      if (best!==-Infinity && step(x+ux*stride,z+uz*stride)) {
        walk.edge={ux,uz,remaining:Math.max(.6,2*radius)-stride};
        return b;
      }
      if (walk.edge) return b;
    }
    if (fauna) {
      // Commit to a reachable stretch of ground instead of retrying a
      // blocked bearing every frame. Keep following the same contour until
      // the next bend, even when the habitat target lies inside a cliff.
      const route=b.detour ??= {x,z,heading:Math.atan2(dx,dz),distance:0,retry:0,moving:false};
      route.moving=false;
      if (now<route.retry || !dt) return b;
      // Leave the obstruction, then follow the animal's own Kai walking
      // and grazing rhythm. A stationary destination is not a walking loop.
      const speed=route.distance<1.1 ? .58 : Math.min(.84,roam?.speed ?? .45);
      if (speed<.003) return b;
      let gap=Math.hypot(route.x-x,route.z-z);
      if (gap<.015) {
        const toward=Math.atan2(dx,dz);
        // Do not repeatedly head back toward the same impassable patch.
        const accessible=distance<3 && step(goal.x,goal.z,false,true) &&
          step(x+dx*.5,z+dz*.5,false,true);
        const aim=accessible ? toward : roam?.heading ?? route.heading;
        const runLength=Math.min(1.6,Math.max(.7,radius*2.65));
        let best=-Infinity;
        for (let i=0;i<12;i++) {
          const angle=aim+(i%2 ? 1 : -1)*Math.ceil(i/2)*Math.PI/6;
          const ux=Math.sin(angle), uz=Math.cos(angle);
          const forward=Math.cos(angle-route.heading), home=Math.cos(angle-toward);
          const score=forward+Math.cos(angle-aim)*.65+home*(accessible ? 2 : Math.max(0,distance-2.8));
          if (score<=best || (distance>4 && home<0)) continue;
          const run=accessible && i===0 ? Math.min(runLength,distance) : runLength;
          // Probe the full segment, including a middle foothold. The
          // actual stride below is still swept against live occupants.
          if (!step(x+ux*run*.5,z+uz*run*.5,false,true) ||
              !step(x+ux*run,z+uz*run,false,true)) continue;
          best=score;
          route.x=x+ux*run; route.z=z+uz*run; gap=run;
        }
        if (best===-Infinity) {route.retry=now+320; return b;}
      }
      const direction=Math.atan2(route.x-x,route.z-z);
      const yaw=Math.atan2(Math.sin(direction-route.heading),Math.cos(direction-route.heading));
      route.heading+=Math.max(-dt*4,Math.min(dt*4,yaw));
      if (Math.abs(yaw)>.6) return b;
      const length=Math.min(gap,dt*speed);
      if (step(x+(route.x-x)*length/gap,z+(route.z-z)*length/gap)) {
        route.distance+=length;
        route.moving=true;
        b.detour=route;
      } else { route.x=x; route.z=z; route.retry=now+160; }
      return b;
    }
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
    runtime:WildsSiteRuntimeProjection,spaceId:string,cover?:WildsObstacleIndex,sleeper?:Readonly<Point>,roam?:Roam) {
    const shape=WILDS_FAUNA_BODY[actor.species];
    // Protect the extended muzzle and tail as the head turns. Other animals
    // and companions still use their existing social spacing.
    return move(actor.animalId,goal,(shape.radius+shape.halfLength)*size,shape.height*size,now,runtime,spaceId,cover,
      undefined,shape.reach*size,sleeper,roam);
  }
  return { move, animal, remove };
}
export type CreatureTraffic = ReturnType<typeof createCreatureTraffic>;
