import type {WildsPlayerHand, WildsPlayerHandIntent} from './WildsPlayerActionPad';

// One bounded snapshot per deliberate stroke, independent of pointer sample
// frequency. Carry direction and rotation through turns without queuing
// attacks or changing the player's position, contact range or clock.
export type PadMotion = Readonly<{
  at: number; continued: boolean; x: number; y: number; carryX: number; carryY: number;
  turn: number; lift: number; across: number; drive: number; lean: number; strength: number;
}>;
const signed = (value: number) => Math.max(-1, Math.min(1, value));

export function composePadMotion(previous: PadMotion | undefined, at: number,
  x: number, y: number, steering?: Readonly<{ x: number; z: number }>,
  durationMs = 0, pressure = 0): PadMotion {
  const length = Math.hypot(x,y);
  if (!Number.isFinite(length) || !length || !Number.isFinite(at)) throw Error("invalid_action_stroke");
  x /= length;
  y /= length;
  const age = previous ? at-previous.at : Infinity;
  const prior = age >= 0 && age < 720 ? previous : undefined;
  const carry = prior ? 1 - smoothUnit((age-260)/460) : 0;
  const px = (prior?.x ?? 0)*carry, py = (prior?.y ?? 0)*carry;
  const lean = steering && Number.isFinite(steering.x) ? signed(steering.x) : 0;
  const drive = steering && Number.isFinite(steering.z) ? -signed(steering.z) : 0;
  // Pointer Events report .5 by default on devices without a force sensor.
  // Travel and speed stay expressive even on a basic touch screen.
  const extent = smoothUnit(length / 55);
  const speed = smoothUnit(length / Math.max(50, Number.isFinite(durationMs) ? durationMs : 50));
  const effort = .49*extent + .36*speed + .15*Math.max(0,drive);
  const force = pressure > 0 && pressure <= 1 && pressure !== .5 ? .7*effort + .3*pressure : effort;
  const tempo = prior ? 1 - smoothUnit(age/720) : 0;
  const strength = .60 + .40*force + .09*tempo*(prior?.strength ?? 0);
  const carryX = (prior?.carryX ?? 0)*carry, carryY = (prior?.carryY ?? 0)*carry;
  // Reversing the lead arm carries the next fist across the body.
  // A downward load after a rise uncoils upward on the next strike.
  return {at,continued:!!prior,x,y,lean,drive,strength, carryX:.6*x+.4*carryX, carryY:.6*y+.4*carryY,
    turn:signed(.54*(px*y-py*x)+.36*(prior?.turn ?? 0)*tempo+.42*lean+.22*drive*x),
    lift:signed(.82*(py-carryY)+.28*(prior?.lift ?? 0)*carry-.25*y+.16*drive),
    across:signed(-px*x-.26*carryX*x-.55*lean*x+.24*drive)};
}

export type HandStroke = "jab" | "hook" | "backhand" | "uppercut" | "downstroke";
export type HandGuide = {
  side: -1 | 1; x: number; y: number; started: number;
  released?: number; stroke?: HandStroke; motion?: PadMotion;
};

export function classifyHandStroke(guide: HandGuide, duration: number): HandStroke | undefined {
  const {x,y,side} = guide;
  const distance = Math.hypot(x,y);
  if (duration < 0 || duration > 275 || distance < 26 || distance < duration * .28) return;
  if (Math.abs(y) > Math.abs(x)) return y < 0 ? "uppercut" : "downstroke";
  return x * side < 0 ? "hook" : "backhand";
}

export type WildsHandAction = {
 intent: WildsPlayerHandIntent | "guide";
 guide?: HandGuide;
 kick?: boolean;
 // Only a free, untargeted swing can make local trainer contact.
 spar?: boolean;
 tip?: {x:number; y:number; z:number};
 side?: -1 | 1;
 cross?: boolean;
 startedAt: number;
 heading?: number;
 target?: Readonly<{ x: number; y: number; z: number }>;
 gather?: { low: boolean; held?: { tone: string; size: number } };
};
export type WildsHandActionState = Record<WildsPlayerHand, WildsHandAction | null> & {motion?: PadMotion; recoil?: {at:number; side:number; strength:number}};
export const createWildsHandActionState = (): WildsHandActionState => ({left:null,right:null});
export const WILDS_UPPER_ARM_LENGTH = .29;
export const WILDS_FOREARM_LENGTH = .30;
export const WILDS_GATHER_CONTACT_MS = 340;
const idleHandPose = { weight: 0, shoulderX: 0, elbowX: 0, wristY: 0, yaw: 0, grip: 0 };
/** Presentation preference only; equipped custody still comes from the admitted source. */
export function readWildsEquipmentHand(ownerId:string):WildsPlayerHand{
 try{const hand=globalThis.sessionStorage.getItem(`wildz:equipment-hand:v1:${ownerId}`);return hand==='left'?'left':'right';}catch{return 'right';}
}
export function rememberWildsEquipmentHand(ownerId:string,hand:WildsPlayerHand){
 try{globalThis.sessionStorage.setItem(`wildz:equipment-hand:v1:${ownerId}`,hand);}catch{/* An unavailable view preference never changes custody or admission. */}
}
export function beginWildsHandAction(state:WildsHandActionState, hand:WildsPlayerHand, intent:WildsPlayerHandIntent, now:number) {
 const current=state[hand],duration=current?.intent==='grab'?680:440;
 if (!Number.isFinite(now) || current && current.intent!=="guide" && now-current.startedAt<duration) return false;
 const guide = current?.intent==="guide" && current.guide?.stroke && current.guide.released!==undefined &&
   now-current.guide.released<50 && intent==="strike" ? current.guide : undefined;
 const other=state[hand==="left"?"right":"left"];
 const cross=intent==="strike" && other?.intent==="strike" && !other.kick && now-other.startedAt>=90 && now-other.startedAt<460;
 state[hand]={intent,startedAt:now,guide,cross,side:hand==="left"?-1:1};return true;
}
export function guideWildsHand(state: WildsHandActionState, hand: WildsPlayerHand, guide: HandGuide) {
 const previous = state[hand];
 if (previous && previous.intent!=="guide" && guide.started-previous.startedAt < (previous.intent==="grab"?680:440)) return;
 state[hand] = {intent:"guide", startedAt:guide.started, guide};
}
export function sampleWildsHandPose(action:WildsHandAction|null,now:number) {
 if(!action || action.kick) return idleHandPose;
 const guide=action.guide;
 if (guide && action.intent==="guide" && guide.released!==undefined && now-guide.released>=150) return idleHandPose;
 const duration=action.intent==="grab"?680:440, t=(now-action.startedAt)/duration;
 if(t<0 || !Number.isFinite(t) || (action.intent!=="guide" && t>=1))return idleHandPose;
 if(action.gather){
  const reach=Math.max(0,1-Math.abs(t-.5)*2);
  return {...idleHandPose, weight:smoothUnit(reach),wristY:.27*Math.sin(Math.PI*t)};
 }
 if(action.intent==="guide" && guide) {
  const reach = Math.min(1, Math.hypot(guide.x,guide.y)/74);
  const x = Math.max(-.28,Math.min(.28,guide.x*.004));
  const y = Math.max(-.46,Math.min(.37,-.13-guide.y*.006));
  const angles = wildsHandReachAngles(x,y,-.32-.21*reach);
  const weight = (.24+.76*smoothUnit((now-guide.started)/85)) *
    (guide.released===undefined?1:1-smoothUnit((now-guide.released)/150));
  return {weight,shoulderX:angles.pitch,elbowX:angles.elbow,wristY:.21*weight,yaw:angles.yaw,grip:.13};
 }
 const grabbing=action.intent==="grab";
 const strike=action.intent==="strike";
 if (!strike && !grabbing) {
  const weight=Math.sin(Math.PI*t), extension=Math.sin(Math.PI*Math.min(1,t*1.3));
  return {weight,shoulderX:1.45*extension,elbowX:.21+.60*(1-extension),wristY:1.15*weight,yaw:0,grip:.67};
 }
 // Lead with the shoulder, then unfold the elbow. A swipe starts from
 // its last guided wrist point and returns to the current gait on release.
 const stroke = guide?.stroke ?? "jab";
 const drive = smoothUnit(t/(grabbing?.52:.35));
 const back = smoothUnit((t-(grabbing?.58:.4))/(grabbing?.42:.6));
 const extension = drive * (1-back) * (guide?.motion?.strength ?? 1);
 const weight = (guide ? 1 : smoothUnit(t/.18)) * (1-back);
 const side=guide?.side ?? action.side ?? 1;
 const hook=stroke==="hook" || stroke==="backhand";
 const cross=stroke==="hook"?-1:1;
 let x=hook ? side*cross*(.53*extension-.21) : action.cross ? -side*.16*extension : 0;
 let y=grabbing ? -.16 : stroke==="uppercut" ? -.24+.49*extension
   : stroke==="downstroke" ? .25-.52*extension : -.09+.12*extension;
 let z=-.24-(hook?.17:stroke==="uppercut"?.12:.344)*extension;
 if (guide?.motion && strike) {
   const move = guide.motion;
   // Blend the wrist path through the existing two-bone reach solver.
   // A cross straightens out while a rising strike starts under the ribs.
   const across = Math.max(0, move.across);
   x += (-side*.19*extension-x)*across + .09*move.turn*extension;
   y += move.lift*(.65*extension-.26);
   z += (.08*Math.max(0,-move.drive)-.07*Math.max(0,move.drive)-.10*across)*extension;
 }
 if(guide && drive<1) {
   x+=(Math.max(-.28,Math.min(.28,guide.x*.004))-x)*(1-drive);
   y+=(Math.max(-.46,Math.min(.37,-.13-guide.y*.006))-y)*(1-drive);
   z+=(-.32-.21*Math.min(1,Math.hypot(guide.x,guide.y)/74)-z)*(1-drive);
 }
 const angles=wildsHandReachAngles(x,y,z);
 return {weight,shoulderX:angles.pitch,elbowX:angles.elbow,yaw:angles.yaw,
   wristY:weight*(grabbing?.3:.48+.57*extension),grip:grabbing?.12+.67*smoothUnit((t-.38)/.2):.93};
}

export function createWildsExplorerJumpArms() {
 return { leftShoulder: 0, rightShoulder: 0, leftElbow: 0, rightElbow: 0, spread: 0 };
}

const smoothUnit = (t: number) => { const v = Math.max(0, Math.min(1, t)); return v * v * (3 - 2 * v); };

/** Drive the arms from the live jump velocity. In this rig positive elbow X
 * flexes the forearm toward the chest, including while the upper arm is raised. */
export function writeWildsExplorerJumpArms(pose: ReturnType<typeof createWildsExplorerJumpArms>, progress: number, swing: number, motion: number) {
 const drive = smoothUnit(progress / .24) * (1 - smoothUnit((progress - .47) / .53));
 const reach = smoothUnit((progress - .19) / .21) * (1 - smoothUnit((progress - .57) / .36));
 const recovering = smoothUnit((progress - .61) / .39);
 const offset = swing * .21 * motion;
 const shoulder = -.15 + drive * 1.08 + recovering * .39;
 const elbow = .28 + drive * .61 - reach * .60 + recovering * .07;
 pose.leftShoulder = shoulder + offset;
 pose.rightShoulder = shoulder - offset;
 pose.leftElbow = elbow + offset * .22;
 pose.rightElbow = elbow - offset * .22;
 pose.spread = .08 + recovering * .25;
 return pose;
}

/** Bring the wrist to a target in shoulder space, limited by the two arm segments. */
export function wildsHandReachAngles(x: number, y: number, z: number) {
 const upper = WILDS_UPPER_ARM_LENGTH, lower = WILDS_FOREARM_LENGTH;
 const horizontal = Math.hypot(x, z);
 const distance = Math.min(upper + lower - .001, Math.max(.12, Math.hypot(horizontal, y)));
 const bend = Math.acos((distance * distance - upper * upper - lower * lower) / (2 * upper * lower));
 const yaw = Math.max(-1.25, Math.min(1.25, Math.atan2(-x, -z)));
 const pitch = Math.atan2(horizontal, -y) - Math.atan2(lower * Math.sin(bend), upper + lower * Math.cos(bend));
 return { yaw, pitch: Math.min(2.7, pitch), elbow: bend };
}
export type WildsHandTarget={id:string;x:number;y:number;z:number;spaceId:string;qualified:boolean};
/** Action-time targeting only. Qualification still belongs to the actual source admission. */
export function selectWildsHandTarget<T extends WildsHandTarget>(actor:{x:number;y:number;z:number;spaceId:string;heading:number},candidates:readonly T[],reach:number):T|null {
 let selected:T|null=null,nearest=Infinity;
 for(const target of candidates){
  if(!target.qualified||target.spaceId!==actor.spaceId||Math.abs(target.y-actor.y)>1.8)continue;
  const dx=target.x-actor.x,dz=target.z-actor.z,distance=Math.hypot(dx,target.y-actor.y,dz);
  if(!Number.isFinite(distance)||distance>reach||distance>=nearest)continue;
  const horizontal=Math.hypot(dx,dz),forward=dx*-Math.sin(actor.heading)+dz*-Math.cos(actor.heading);
  if(horizontal>.35&&forward/horizontal<-.15)continue;
  selected=target;nearest=distance;
 }
 return selected;
}

/** Fold the knee before driving the boot. The other leg counterbalances.
 * Release before contact so the terrain solver owns both feet on landing. */
export function writeWildsJumpKick(lead:{x:number}, shin:{x:number}, boot:{x:number},
  other:{x:number}, otherShin:{x:number}, elapsed:number, phase:number, motion:number) {
 const chamber = smoothUnit(elapsed/78) * (1-smoothUnit((elapsed-195)/150))
   * (1-smoothUnit((phase-.7)/.24)) * motion;
 if (!chamber) return 0;
 const extend = smoothUnit((elapsed-54)/89) * (1-smoothUnit((elapsed-173)/105));
 lead.x += (1.31 + .38*extend - lead.x)*chamber;
 shin.x += (-1.78 + 1.62*extend - shin.x)*chamber;
 boot.x += (.42-.72*extend)*chamber;
 other.x += (.48-other.x)*chamber;
 otherShin.x += (-1.32-otherShin.x)*chamber;
 return chamber;
}

// The wrist or boot is sampled from the posed skeleton in player-relative
// coordinates. Contact is transient, once per swing, with no game command.
export function touchingTrainer(swing: WildsHandAction | null, now: number, x: number, y: number, z: number) {
 if (!swing?.spar || swing.intent!=="strike" || swing.target || !swing.tip) return false;
 const age = now-swing.startedAt;
 if (age < 85 || age > 230) return false;
 const tip = swing.tip;
 const dx=tip.x-x, dz=tip.z-z, dy=tip.y-y;
 return dy>=.49 && dy<=1.49 && dx*dx+dz*dz <= (swing.kick ? .36 : .31)**2;
}

export function receiveTrainerContact(state: WildsHandActionState, swing: WildsHandAction, now: number) {
 swing.spar=false;
 state.recoil={at:now, side:swing.side ?? 1, strength:swing.kick ? 1.15 : swing.guide?.motion?.strength ?? 1};
}
