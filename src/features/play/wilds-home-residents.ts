import { KAI_N_DAY_MICRO } from "./kai-klok-moment";
import { wildsFaunaSeesActor, wildsPresenceAngle, type WildsPresenceMotion } from "./wilds-presence-motion";
import type { WildsObstacleIndex } from "./wilds-terrain-obstacles";
import { createWildsHomeRotation } from "./wilds-home-rotation";
import type { WildsCrewSegmentSampler, WildsCrewNavigationPoint } from "./wilds-crew-navigation";

export function projectWildsHomeResidents<T extends { id: string }>(input: {
  candidates: readonly T[];
  ownedIds: readonly string[];
  day?: number;
  excludedIds: readonly string[];
  shelterPosition: { x: number; z: number };
  player: { x: number; z: number };
  spaceId: string;
}): readonly T[] {
  const distance = Math.hypot(input.player.x-input.shelterPosition.x,input.player.z-input.shelterPosition.z);
  if (input.spaceId !== "wildz.space.outer.v1" || !Number.isFinite(distance) || distance > 30) return [];
  const owned = new Set(input.ownedIds);
  return createWildsHomeRotation(input.candidates.filter(card => owned.has(card.id)))
    .guests(input.day ?? 0, input.excludedIds);
}

type Plan = Readonly<{ start: WildsCrewNavigationPoint; end: WildsCrewNavigationPoint; length: number }>;
const samples = [.9, 1.7, 2.6] as const;

/** Find a short reversible lane on this side of the porch. Do this only when
 * the physical projection changes. A blocked lane never becomes a shortcut. */
export function homeResidentLane(home: {x:number; z:number}, index:number, sample: WildsCrewSegmentSampler,
  floor: (x:number,z:number)=>number): Plan | null {
  const side = index === 0 ? -1 : 1;
  const out = {allowed:false, y:NaN};
  let stationary: Plan | null = null;
  for (const offset of samples) {
    const x = home.x + side*2.4, z = home.z + offset;
    const start = {x,y:floor(x,z),z};
    sample(start,start,"walk",out);
    if (!out.allowed || !Number.isFinite(out.y)) continue;
    start.y = out.y;
    stationary ??= {start, end:start, length:0};
    const end = {x:x-side*.93,y:start.y,z:z+1.46};
    sample(start,end,"walk",out);
    if (!out.allowed || Math.abs(out.y-start.y) > .28) continue;
    end.y = out.y;
    sample(end,start,"walk",out);
    if (out.allowed && Math.abs(out.y-start.y)<.03)
      return {start,end,length:Math.hypot(end.x-x,end.z-z)};
  }
  return stationary;
}

// The fifth ark is twilight. Porch guests wind down a few minutes apart
// and stir again during the same predawn interval as the sky.
const dayLength=Number(KAI_N_DAY_MICRO);
export function homeQuietHours(pulse:number,slot:number,quiet:boolean) {
  const time=(pulse%dayLength)/dayLength;
  return time>=5/6-(quiet?.04:0)+slot*.007 && time<.965+slot*.008;
}

export function createHomeRoutine() {
  return { phase:0, speed:0, yaw:0, nearby:false, greeting:0, distance:0, looking:false, resting:false,
    head:{current:0}, nextSight:0, seesVisitor:false };
}

/** Local choreography, never a travel command. The second animal answers
 * the first a beat later. Rain and recovery keep both near the porch. */
export function advanceHomeRoutine(r:ReturnType<typeof createHomeRoutine>, lane:Plan,
  player:{x:number;z:number}, slot:number, time:number, delta:number,
  quiet:boolean, recovering:boolean, rain:boolean, still:boolean, paired:boolean, night=false, favorite=0) {
  const dt = Math.min(.08,Math.max(0,delta));
  const {start,end,length} = lane;
  const x = start.x+(end.x-start.x)*r.phase, z = start.z+(end.z-start.z)*r.phase;
  const range = Math.hypot(player.x-x,player.z-z);
  const near = range < (r.nearby ? 10 : 7);
  if (near && !r.nearby) r.greeting = 4.5+slot*.65;
  r.nearby = near;
  r.greeting = Math.max(0,r.greeting-dt);
  const cycle = (time-slot*1.35+24)%24;
  const social = !night && paired && cycle>4 && cycle<12;
  const greeting = near && r.greeting>0 && r.greeting<=4.5;
  const toX = end.x-start.x, toZ = end.z-start.z;
  const toward = length ? ((player.x-x)*toX+(player.z-z)*toZ)/length : 0;
  const approach = length ? ((player.x-start.x)*toX+(player.z-start.z)*toZ)/(length*length) : 0;
  const goal = still || recovering || rain || night || !length ? 0 :
    greeting ? Math.min(quiet ? .42 : 1, Math.max(0,approach)) : social && !near ? .82 : near ? favorite : 0;
  const step = (quiet ? .57 : .88)*dt;
  const move = Math.max(-step,Math.min(step,(goal-r.phase)*length));
  const allowed = !still && length && (range>1.25 || toward*move<=0);
  const travel = allowed && Math.abs(move) > .00001 ? move : 0;
  r.phase += travel ? travel/length : 0;
  r.speed = dt ? Math.abs(travel)/dt : 0;
  r.distance += Math.abs(travel);
  r.looking = greeting || (!near && social);
  r.resting = !r.looking && !r.speed && (night || recovering || rain || cycle>16 || (favorite>0 && near && Math.abs(r.phase-favorite)<.001));
  const yaw = travel ? Math.atan2(toX*travel,toZ*travel)
    : near ? Math.atan2(player.x-x,player.z-z)
    : (slot===0 ? 1 : -1)*(social ? 1.48 : .52);
  r.yaw += Math.atan2(Math.sin(yaw-r.yaw),Math.cos(yaw-r.yaw)) * (still ? 1 : 1-Math.exp(-dt*7));
}

const residentPoint = () => ({ x: 0, y: 0, z: 0, atMs: -Infinity });

/** Local to this shelter and cast. Nothing here survives departure or moves a body. */
export function createHomeVisit() {
  return {
    residents: [residentPoint(), residentPoint()],
    visitor: undefined as WildsPresenceMotion["companion"] | undefined,
    greeting: { ...residentPoint(), slot: -1, startedAt: -Infinity, spaceId: "wildz.space.outer.v1" }
  };
}
export type HomeVisit = ReturnType<typeof createHomeVisit>;

export function lookAtHomeCompany(visit: HomeVisit, slot: number, lane: Plan, routine: ReturnType<typeof createHomeRoutine>,
  now: number, dt: number, quiet: boolean, still: boolean, cover?: WildsObstacleIndex) {
  const { visitor, residents, greeting } = visit;
  const { start, end } = lane;
  const here = residents[slot]!;
  here.x = start.x + (end.x-start.x)*routine.phase;
  here.y = start.y + (end.y-start.y)*routine.phase;
  here.z = start.z + (end.z-start.z)*routine.phase;
  here.atMs = now;
  const neighbor = residents[1-slot]!;
  let target: WildsCrewNavigationPoint | undefined;
  if (!still && routine.looking) {
    if (!routine.nearby && now-neighbor.atMs < 200) target = neighbor;
    // Greet the explorer first, then notice a following creature. One
    // resident holds its attention through the glance back to the owner.
    const elapsed = 4.5 - routine.greeting;
    if (routine.nearby && visitor && visitor.spaceId === greeting.spaceId && now >= visitor.atMs &&
        now-visitor.atMs < 200 && elapsed >= (quiet ? .8 : .35) && elapsed < (quiet ? 2 : 2.45)) {
      if (now >= routine.nextSight) {
        routine.nextSight = now + 175;
        routine.seesVisitor = wildsFaunaSeesActor(here, routine.yaw, visitor, .48, 6, cover);
      }
      if (routine.seesVisitor) {
        target = visitor;
        if (now-greeting.atMs >= 1450) {
          greeting.startedAt = now;
          greeting.slot = slot;
        }
        if (greeting.slot === slot) {
          greeting.x = here.x; greeting.y = here.y; greeting.z = here.z;
          greeting.atMs = now;
        }
      }
    }
  }
  if (!target && !routine.head.current) return;
  const yaw = target ? wildsPresenceAngle(routine.yaw, Math.atan2(target.x-here.x, target.z-here.z)) : 0;
  const blend = 1 - Math.exp(-Math.min(.08, dt) * (quiet ? 5 : 9));
  routine.head.current = still ? 0 : routine.head.current + (Math.max(-.8, Math.min(.8, yaw))-routine.head.current)*blend;
  if (Math.abs(routine.head.current) < .001) routine.head.current = 0;
}

/** Keep an ongoing wildlife glance ahead of a new porch greeting. */
export function companionSight(wildlife: WildsPresenceMotion["attention"] | undefined,
  visit: HomeVisit | undefined, player: {x:number;z:number}, space: string, now: number) {
  if (wildlife && wildlife.spaceId === space && now-wildlife.atMs < 1450 && now-wildlife.startedAt < 1680 &&
      (wildlife.x-player.x)**2 + (wildlife.z-player.z)**2 <= 64) return wildlife;
  const greeting = visit?.greeting;
  if (greeting && greeting.spaceId === space && now-greeting.atMs < 200 && now-greeting.startedAt < 1680 &&
      (greeting.x-player.x)**2 + (greeting.z-player.z)**2 <= 64) return greeting;
}
