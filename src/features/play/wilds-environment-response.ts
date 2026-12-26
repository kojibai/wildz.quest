import type { WildsPresenceMotion } from "./wilds-presence-motion";
import { createWildsKaiWeatherSample } from "./wilds-kai-wind";

const emptyPassage = () => ({id:"",x:0,y:0,z:0,score:0,power:0,effort:0,seen:-Infinity});

const emptyRing = () => ({ x: 0, z: 0, atMs: -Infinity, impulse: 0 });

/** Transient render inputs. The scene has one weather sample and one local
 * explorer, regardless of how many other players or animals are in view. */
export function createWildsEnvironmentResponse() {
  return {
    // References into the active rig. Read only after Three has updated
    // the final world matrices, including foot roll and slope correction.
    leftBoot: undefined as ArrayLike<number> | undefined,
    rightBoot: undefined as ArrayLike<number> | undefined,
    companionBase: undefined as {x:number;y:number;z:number} | undefined,
    visibleLoam: undefined as undefined | ((x: number, z: number) => number),
    weather: createWildsKaiWeatherSample(), visualPulse: 0, visualSeconds: 0, gust: 0,
    lift:{x:0,y:0,z:0,groundedAt:-Infinity,started:-Infinity}, flying:false, radioEnergy:0,
    passages:[emptyPassage(),emptyPassage(),emptyPassage()], frameMs:0,
    contactSequence: -1, contactAt: -Infinity, nowMs: 0,
    newestRing: emptyRing(), olderRing: emptyRing(),
    rain: 0, actorY: 0, disturbance: 0, swimming: false,
    wake: 0, directionX: 0, directionZ: -1
  };
}
export type WildsEnvironmentResponse = ReturnType<typeof createWildsEnvironmentResponse>;

export function writeWildsExplorerDisturbance(
  field: WildsEnvironmentResponse, worldY: number, swimDepth: number | undefined,
  heading: number, effort: number, motion: number
) {
  field.actorY = worldY;
  field.swimming = swimDepth !== undefined;
  field.disturbance = Math.min(1, Math.max(0, effort)) * motion;
  // Fade the surface disturbance as a diver leaves the upper water column.
  field.wake = swimDepth === undefined ? 0 : Math.max(0, 1 - Math.abs(swimDepth) / .85)
    * (field.disturbance * .86 + .14 * motion);
  if (field.wake > 0) {
    field.directionX = -Math.sin(heading);
    field.directionZ = -Math.cos(heading);
  }
}

/** Smoothly weight a member's response, keeping the paths, time and
 * encounter positions unchanged. No proximity scans outside the two draws. */
export function wildsAmbientResponse(
  field: WildsEnvironmentResponse, aquatic: boolean, dx: number, y: number, dz: number
) {
  if (!field.disturbance || aquatic !== field.swimming) return 0;
  const dy = y - field.actorY - (aquatic ? .45 : 1.2);
  const proximity = 1 - (dx * dx + dz * dz + dy * dy) / (aquatic ? 6.25 : 30.25);
  return proximity > 0 ? field.disturbance * proximity * proximity : 0;
}

/** Fixed two-contact trail on water. Read the actual collision and surface
 * contact already used for sound, including a landing or a crouched step.
 * Each centre stays in world space as the swimmer and terrain patch move. */
export function writeWildsWaterContacts(field: WildsEnvironmentResponse, contact: WildsPresenceMotion["contact"], nowMs: number, motion: number) {
  field.nowMs = nowMs;
  if (motion <= 0 || contact.spaceId !== "wildz.space.outer.v1") {
    field.newestRing.impulse = field.olderRing.impulse = 0;
    return;
  }
  if (nowMs - field.newestRing.atMs >= 1050) field.newestRing.impulse = 0;
  if (nowMs - field.olderRing.atMs >= 1050) field.olderRing.impulse = 0;
  if (field.contactSequence === contact.sequence && field.contactAt === contact.atMs) return;
  field.contactSequence = contact.sequence;
  field.contactAt = contact.atMs;
  if (contact.surface !== "shallow-water" || nowMs < contact.atMs || nowMs - contact.atMs > 160) return;
  const next = field.olderRing;
  field.olderRing = field.newestRing;
  field.newestRing = next;
  next.x = contact.x;
  next.z = contact.z;
  next.atMs = contact.atMs;
  next.impulse = motion * (contact.landing ? 1 : Math.min(.78, contact.reach * .10));
}

/** A splash reaches nearby schools in a widening wave. The wave is centred
 * on the point of impact, so continuing to run cannot drag fish along. */
export function wildsSplashResponse(field: WildsEnvironmentResponse, x: number, y: number, z: number,
  waterline: number, ring = field.newestRing) {
  const age = (field.nowMs - ring.atMs) * .001;
  if (!field.nowMs || !ring.impulse || age < 0 || age >= 1.05) return 0;
  const depth = Math.max(0, waterline - y);
  const distanceSquared = (x-ring.x)**2 + (z-ring.z)**2 + depth*depth;
  if (distanceSquared >= 12.25) return 0;
  const arrival = age - Math.sqrt(distanceSquared) * .14;
  if (arrival <= 0) return 0;
  const weight = Math.min(1, arrival / .12, (1.05 - age) / .52);
  return weight * weight * (3 - 2 * weight) * ring.impulse * (1 - distanceSquared / 12.25);
}

// A short push through the meadow on powered lift. Hold the last real
// foot contact in world space, even as the explorer starts to move away.
export function writeWildsDownwash(field:WildsEnvironmentResponse,player:{x:number;z:number},y:number,
  grounded:boolean,powered:boolean,motion:number){
  const lift=field.lift,now=field.frameMs;
  field.flying=!grounded && powered && motion>0;
  if(grounded && motion>0){
    lift.x=player.x;lift.y=y;lift.z=player.z;
    lift.groundedAt=now;lift.started=-Infinity;
    return;
  }
  if(now-lift.groundedAt>150 && now-lift.started>=360)return;
  if(!field.flying || y<lift.y || y-lift.y>2.5 || (player.x-lift.x)**2+(player.z-lift.z)**2>9){
    lift.groundedAt=lift.started=-Infinity;
    return;
  }
  if(now-lift.groundedAt<=150 && y>lift.y+.025){
    lift.started=now;
    lift.groundedAt=-Infinity;
  }
  const age=(now-lift.started)/360;
  if(age>=0 && age<1)recordWildsPassage(field,"takeoff",lift,player,motion*(1-age*age));
}

/** Three nearby moving bodies feed the meadow and low-flying birds. Hold
 * the last footprint in world coordinates briefly as the plants spring up.
 * The scene consumes the completed frame so draw order never picks a winner. */
export function settleWildsPassages(field:WildsEnvironmentResponse, now:number, enabled:boolean) {
  const delta=now-field.frameMs;
  field.frameMs=now;
  // The local explorer republishes only while in powered flight.
  field.flying=false;
  if(!enabled || delta>300 || delta<0){
    field.lift.groundedAt=field.lift.started=-Infinity;
    field.radioEnergy=0;
  }
  for (const p of field.passages) {
    if (!enabled || delta>300 || delta<0 || now-p.seen>550) {
      p.id=""; p.power=p.score=p.effort=0;
      continue;
    }
    const target=now-p.seen<=delta ? p.effort : 0;
    p.power+=(target-p.power)*(1-Math.exp(-delta*(target > p.power ? .022 : .008)));
    if (!target) p.score*=.75;
  }
}

export function recordWildsPassage(field:WildsEnvironmentResponse,id:string,
  point:{x:number;y:number;z:number},viewer:{x:number;z:number},effort:number) {
  if (!(effort>.04)) return;
  const distance=(point.x-viewer.x)**2+(point.z-viewer.z)**2;
  if (!(distance<144) || !Number.isFinite(point.y)) return;
  const score=effort/(4+distance);
  let slot=field.passages[0]!;
  for (const candidate of field.passages) {
    if (candidate.id===id) { slot=candidate; break; }
    if (candidate.score<slot.score) slot=candidate;
  }
  if (slot.id!==id) {
    if (slot.score>score || (slot.score===score && slot.id<id)) return;
    slot.id=id;
    slot.power=0;
  } else if ((slot.x-point.x)**2+(slot.z-point.z)**2>4) slot.power=0;
  slot.seen=field.frameMs;
  slot.x=point.x; slot.y=point.y; slot.z=point.z;
  slot.effort=effort; slot.score=score;
}

export function wildsPassingBirdResponse(p:WildsEnvironmentResponse["passages"][number],x:number,y:number,z:number) {
  if (p.power<.01 || y<p.y || y-p.y>3.4) return 0;
  const proximity=1-((x-p.x)**2+(y-p.y-.7)**2+(z-p.z)**2)/8;
  return proximity>0 ? .6*p.power*proximity*proximity : 0;
}
