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
  const excluded = new Set(input.excludedIds);
  const eligible = [...new Map(input.candidates.filter(card => owned.has(card.id) && !excluded.has(card.id)).map(card => [card.id,card])).values()]
    .sort((a,b) => a.id.localeCompare(b.id));
  if (!eligible.length) return [];
  const start = Math.max(0, Math.trunc(input.day ?? 0)) % eligible.length;
  return eligible.length === 1 ? eligible : [eligible[start]!, eligible[(start+1)%eligible.length]!];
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

export function createHomeRoutine() {
  return { phase:0, speed:0, yaw:0, nearby:false, greeting:0, distance:0, looking:false, resting:false };
}

/** Local choreography, never a travel command. The second animal answers
 * the first a beat later. Rain and recovery keep both near the porch. */
export function advanceHomeRoutine(r:ReturnType<typeof createHomeRoutine>, lane:Plan,
  player:{x:number;z:number}, slot:number, time:number, delta:number,
  quiet:boolean, recovering:boolean, rain:boolean, still:boolean, paired:boolean) {
  const dt = Math.min(.08,Math.max(0,delta));
  const {start,end,length} = lane;
  const x = start.x+(end.x-start.x)*r.phase, z = start.z+(end.z-start.z)*r.phase;
  const range = Math.hypot(player.x-x,player.z-z);
  const near = range < (r.nearby ? 10 : 7);
  if (near && !r.nearby) r.greeting = 4.5+slot*.65;
  r.nearby = near;
  r.greeting = Math.max(0,r.greeting-dt);
  const cycle = (time-slot*1.35+24)%24;
  const social = paired && cycle>4 && cycle<12;
  const greeting = near && r.greeting>0 && r.greeting<=4.5;
  const toX = end.x-start.x, toZ = end.z-start.z;
  const toward = length ? ((player.x-x)*toX+(player.z-z)*toZ)/length : 0;
  const approach = length ? ((player.x-start.x)*toX+(player.z-start.z)*toZ)/(length*length) : 0;
  const goal = still || recovering || rain || !length ? 0 :
    greeting ? Math.min(quiet ? .42 : 1, Math.max(0,approach)) : social && !near ? .82 : 0;
  const step = (quiet ? .57 : .88)*dt;
  const move = Math.max(-step,Math.min(step,(goal-r.phase)*length));
  const allowed = !still && length && (range>1.25 || toward*move<=0);
  const travel = allowed && Math.abs(move) > .00001 ? move : 0;
  r.phase += travel ? travel/length : 0;
  r.speed = dt ? Math.abs(travel)/dt : 0;
  r.distance += Math.abs(travel);
  r.looking = greeting || (!near && social);
  r.resting = !r.looking && (recovering || rain || cycle>16);
  const yaw = travel ? Math.atan2(toX*travel,toZ*travel)
    : near ? Math.atan2(player.x-x,player.z-z)
    : (slot===0 ? 1 : -1)*(social ? 1.48 : .52);
  r.yaw += Math.atan2(Math.sin(yaw-r.yaw),Math.cos(yaw-r.yaw)) * (still ? 1 : 1-Math.exp(-dt*7));
}
