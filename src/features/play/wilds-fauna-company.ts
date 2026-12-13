import type { WildsAnimalSpecies } from "./wilds-animal-ecology";
import type { WildsFaunaLifePose } from "./wilds-fauna-motion";
import { wildsFaunaSeesActor, wildsPresenceAngle, type WildsFaunaAttentionPose } from "./wilds-presence-motion";
import type { WildsObstacleIndex } from "./wilds-terrain-obstacles";

type Point = {x:number;y:number;z:number};
type Member = Point & { slot:number; id:string; heading:number; species:WildsAnimalSpecies; variant:number; busy:boolean };

/** One exchange per local batch. Entries borrow the draw's already grounded
 * positions. They never supply encounter coordinates or explorer attention. */
export function createFaunaCompany() {
  return {
    members: [] as Member[], count:0, cursor:0, next:0, last:-Infinity,
    first: undefined as Member | undefined, second: undefined as Member | undefined,
    lastInitiator:"", lastResponder:"",
    started:-Infinity, delay:0, cover:undefined as WildsObstacleIndex | undefined,
    pose: undefined as WildsFaunaAttentionPose | undefined
  };
}
type Company = ReturnType<typeof createFaunaCompany>;

export function beginFaunaCompany(group:Company, now:number, enabled:boolean) {
  group.count=0;
  if (!enabled || now-group.last>350 || now<group.last) {
    group.first=group.second=undefined;
    group.next=now; group.started=-Infinity;
    group.cover=undefined;
    group.lastInitiator=group.lastResponder="";
  }
  group.last=now;
}

export function noteFaunaMember(group:Company,id:string,species:WildsAnimalSpecies,p:Point,heading:number,
  variant:number,busy:boolean) {
  const slot=group.count++;
  const member=group.members[slot] ??= {slot,id,species,x:0,y:0,z:0,heading,variant,busy};
  if (member.id!==id && (member===group.first || member===group.second)) group.first=group.second=undefined;
  member.id=id; member.species=species; member.heading=heading; member.variant=variant;
  member.x=p.x; member.y=p.y; member.z=p.z; member.busy=busy;
}

function faces(a:Member,b:Member, threshold=-.15) {
  const x=b.x-a.x,z=b.z-a.z;
  return Math.sin(a.heading)*x+Math.cos(a.heading)*z > threshold*Math.sqrt(x*x+z*z);
}

/** Check one observer at a time. A shared unobstructed line lets the other
 * answer a beat later. Never relay the exchange as an alarm. */
export function finishFaunaCompany(group:Company,now:number,cover?:WildsObstacleIndex) {
  if (group.count<2) { group.first=group.second=undefined; return; }
  const {first,second}=group;
  if (first && second) {
    if (first.busy || second.busy || now-group.started>=2450 ||
        first.slot>=group.count || second.slot>=group.count) {
      group.first=group.second=undefined;
      return;
    }
    if (cover===group.cover && now<group.next) return;
    group.cover=cover;
    group.next=now+220;
    if (Math.abs(first.y-second.y)>.85 || !faces(second,first) ||
        !wildsFaunaSeesActor(first,first.heading,second,.55,5.5,cover)) group.first=group.second=undefined;
    return;
  }
  if (now<group.next || now-group.started<4200) return;
  group.next=now+240;
  const observer=group.members[group.cursor++ % group.count]!;
  if (observer.busy) return;
  // Give a different neighbour a turn when the last pair can see each
  // other again. Keep one fallback so a wall cannot monopolize attention.
  let nearest:Member|undefined, alternate:Member|undefined;
  let best=Infinity, secondBest=Infinity;
  for (let i=0;i<group.count;i++) {
    const other=group.members[i]!;
    if (other.busy || other.id===observer.id || Math.abs(other.y-observer.y)>.75) continue;
    const d=(observer.x-other.x)**2+(observer.z-other.z)**2;
    if (d<.16 || d>25 || !faces(other,observer)) continue;
    if (!faces(observer,other,.34)) continue;
    const repeat=(observer.id===group.lastInitiator && other.id===group.lastResponder) ||
      (observer.id===group.lastResponder && other.id===group.lastInitiator);
    const score=d+(repeat ? 25 : 0);
    if (score<best || (score===best && nearest && other.id<nearest.id)) {
      alternate=nearest; secondBest=best;
      nearest=other; best=score;
    } else if (score<secondBest || (score===secondBest && alternate && other.id<alternate.id)) {
      alternate=other; secondBest=score;
    }
  }
  if (!nearest) return;
  if (!wildsFaunaSeesActor(observer,observer.heading,nearest,.55,5,cover)) {
    if (!alternate || !wildsFaunaSeesActor(observer,observer.heading,alternate,.55,5,cover)) return;
    nearest=alternate;
  }
  group.lastInitiator=observer.id; group.lastResponder=nearest.id;
  group.first=observer; group.second=nearest;
  group.started=now; group.delay=360+nearest.variant*290; group.cover=cover;
}

export function faunaCompanyPose(group:Company,id:string,pose:WildsFaunaLifePose,now:number) {
  const {first,second}=group;
  if (!first || !second || first.busy || second.busy) return pose;
  const reply=id===second.id;
  if (!reply && id!==first.id) return pose;
  const self=reply?second:first, other=reply?first:second;
  const t=now-group.started-(reply?group.delay:0), duration=1550+220*self.variant;
  if (t<=0 || t>=duration) return pose;
  const turn=wildsPresenceAngle(self.heading,Math.atan2(other.x-self.x,other.z-self.z));
  const ramp=Math.min(1,t/310,(duration-t)/510);
  const strength=ramp*ramp*(3-2*ramp)*(1-.68*pose.locomotion);
  const beat=Math.sin(Math.PI*t/duration);
  const out=group.pose ??= {...pose};
  Object.assign(out,pose);
  out.headYaw+=strength*(Math.max(-1.04,Math.min(1.04,turn))-pose.headYaw);
  out.forage*=1-strength; out.chew*=1-strength;
  out.headPitch-=strength*.13;
  if (self.species==="meadow-goat") {
    out.headPitch+=strength*.23*Math.sin(2*Math.PI*t/duration);
    out.tail+=strength*.2*beat;
  } else if (self.species==="hare") {
    out.ear+=strength*(.33+.12*Math.sin(t*.018));
  } else {
    out.headYaw+=strength*.18*Math.sin(t*.009);
    out.tail+=strength*.19*Math.sin(t*.015);
  }
  return out;
}
