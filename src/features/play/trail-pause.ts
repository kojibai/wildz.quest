import type { TrailCharacter } from "./companion-presence";
import type { WildsCrewNavigationPoint as Point, WildsCrewSegmentSampler } from "./wilds-crew-navigation";
import type { WildsPresenceMotion } from "./wilds-presence-motion";
import type { WildsKaiWeatherSample } from "./wilds-kai-wind";
import { wildsTerrainWaterSurface } from "./wilds-terrain-authority";
import { queryWildsObstacles, type WildsObstacleIndex } from "./wilds-terrain-obstacles";
import { writeWildsWeatherExposure } from "./wilds-weather-exposure";

type Friend = Pick<TrailCharacter,"quiet"|"tired"|"healing"|"curious"|"confidence">;
const outer = "wildz.space.outer.v1";
export function createTrailPause() {
  return {
    phase:"alongside" as "alongside"|"watch"|"shelter"|"return",
    next:0, seen:-Infinity, until:0, last:-Infinity, roof:undefined as WildsObstacleIndex|undefined,
    step:{x:0,y:0,z:0}, destination:{x:0,y:0,z:0}, sample:{allowed:false,y:0}
  };
}
type Pause = ReturnType<typeof createTrailPause>;

function nearbyRoof(to:Point, from:Point, weather:WildsKaiWeatherSample, cover:WildsObstacleIndex) {
  const solids=queryWildsObstacles(cover,{minX:from.x-1,maxX:from.x+1,minZ:from.z-1,maxZ:from.z+1});
  const exposure={rain:0,wind:1,sheltered:false};
  if (writeWildsWeatherExposure(exposure,weather,from,solids).sheltered) return false;
  let best=1;
  for (const solid of solids) {
    const {kind,position,shape}=solid;
    if (kind!=="structure" || shape.kind!=="box" || shape.halfX<.5 || shape.halfZ<.5) continue;
    const x=position.x+Math.max(.48-shape.halfX,Math.min(shape.halfX-.48,from.x-position.x));
    const z=position.z+Math.max(.48-shape.halfZ,Math.min(shape.halfZ-.48,from.z-position.z));
    const d=(x-from.x)**2+(z-from.z)**2;
    if (d>=best || !writeWildsWeatherExposure(exposure,weather,{x,y:from.y,z},[solid]).sheltered) continue;
    best=d;
    to.x=x; to.y=from.y; to.z=z;
  }
  return best<1;
}

// The creature picks a world-space resting spot once. The explorer can walk
// on a little before it follows. Never write to a trip, sighting or card.
export function writeTrailPause(state:Pause, goal:Point, from:Point, leader:Point, now:number, dt:number,
  friend:Friend|undefined, sight:WildsPresenceMotion["attention"]|undefined,
  weather:WildsKaiWeatherSample|undefined, cover:WildsObstacleIndex|undefined, sample:WildsCrewSegmentSampler) {
  const gap=now-state.last;
  state.last=now;
  if (!friend || gap>250 || gap<0 || friend.tired || friend.healing || dt<=0) {
    state.roof=undefined;
    state.phase="alongside";
    state.next=now+650;
    return false;
  }
  const to=state.destination;
  const wet=weather && weather.precipitation>.38;
  if (state.phase==="alongside") {
    if (now<state.next) return false;
    const recent=sight && sight.spaceId===outer && sight.animalId && sight.startedAt!==state.seen &&
      now-sight.startedAt>=210 && now-sight.startedAt<860 && now>=sight.atMs && now-sight.atMs<680;
    if (!recent && !(wet && cover)) return false;
    if (Math.hypot(goal.x-from.x,goal.z-from.z)>.08 || Math.abs(leader.y-from.y)>.32) return false;
    state.next=now+2000;
    if (wet && cover && nearbyRoof(to,from,weather,cover)) {
      state.phase="shelter";
      state.roof=cover;
    } else if (recent) {
      state.seen=sight.startedAt;
      const dx=sight.x-from.x,dz=sight.z-from.z,d=Math.hypot(dx,dz);
      if (d<1.85 || d>5.5 || Math.abs(sight.y-from.y)>1.15) return false;
      const reach=Math.min(d-1.5,(friend.quiet?.28:friend.curious?.68:.44)+friend.confidence*.18);
      to.x=from.x+dx*reach/d; to.z=from.z+dz*reach/d; to.y=from.y;
      state.phase="watch";
    } else return false;
    // Stay on the same side of the explorer and certify both directions.
    if (to.x>leader.x-.92 || !admit(state,from,to,sample)) {
      state.roof=undefined;
      state.phase="alongside";
      return false;
    }
    to.y=state.sample.y;
    if (!admit(state,to,from,sample) || Math.abs(state.sample.y-from.y)>.03) {
      state.roof=undefined;
      state.phase="alongside";
      return false;
    }
    state.until=now+(friend.curious?1550:1050)+friend.confidence*400;
    state.next=now+8500;
  }
  const drift=Math.hypot(goal.x-to.x,goal.z-to.z);
  if (drift>1.55 || Math.abs(goal.y-to.y)>.4 || (to.x-leader.x)**2+(to.z-leader.z)**2<.92**2 || to.x>leader.x-.68 ||
      (state.phase==="shelter" ? !wet || !cover || cover!==state.roof : now>state.until)) state.phase="return";
  const returning=state.phase==="return";
  const dest=returning?goal:to;
  const dx=dest.x-from.x,dz=dest.z-from.z,d=Math.hypot(dx,dz);
  const stride=Math.min(.08,dt)*(returning?Math.min(9,1.5+drift*3):friend.quiet?.72:1.16);
  if (returning && (d<=stride || d>3)) {
    state.roof=undefined;
    state.phase="alongside";
    return d<=stride;
  }
  if (d<.0001) {
    Object.assign(goal,from);
    return true;
  }
  const fraction=Math.min(1,stride/d);
  const step=state.step;
  step.x=from.x+dx*fraction; step.y=from.y; step.z=from.z+dz*fraction;
  if (!admit(state,from,step,sample)) {
    state.roof=undefined;
    state.phase="alongside";
    return false;
  }
  step.y=state.sample.y;
  Object.assign(goal,step);
  return true;
}

function admit(state:Pause,from:Point,to:Point,sample:WildsCrewSegmentSampler) {
  sample(from,to,"walk",state.sample);
  const y=state.sample.y;
  if (!state.sample.allowed || !Number.isFinite(y) || Math.abs(y-from.y)>.22 || wildsTerrainWaterSurface(y)) return false;
  return true;
}
