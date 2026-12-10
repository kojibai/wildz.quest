import type {WildsPlayerHand, WildsPlayerHandIntent} from './WildsPlayerActionPad';

export type WildsHandAction = {
 intent: WildsPlayerHandIntent;
 startedAt: number;
 heading?: number;
 target?: Readonly<{ x: number; y: number; z: number }>;
 gather?: { low: boolean; held?: { tone: string; size: number } };
};
export type WildsHandActionState = Record<WildsPlayerHand, WildsHandAction | null>;
export const createWildsHandActionState = (): WildsHandActionState => ({left:null,right:null});
export const WILDS_UPPER_ARM_LENGTH = .29;
export const WILDS_FOREARM_LENGTH = .30;
export const WILDS_GATHER_CONTACT_MS = 340;
const idleHandPose = { weight: 0, shoulderX: 0, elbowX: 0, wristY: 0 };
/** Presentation preference only; equipped custody still comes from the admitted source. */
export function readWildsEquipmentHand(ownerId:string):WildsPlayerHand{
 try{const hand=globalThis.sessionStorage.getItem(`wildz:equipment-hand:v1:${ownerId}`);return hand==='left'?'left':'right';}catch{return 'right';}
}
export function rememberWildsEquipmentHand(ownerId:string,hand:WildsPlayerHand){
 try{globalThis.sessionStorage.setItem(`wildz:equipment-hand:v1:${ownerId}`,hand);}catch{/* An unavailable view preference never changes custody or admission. */}
}
export function beginWildsHandAction(state:WildsHandActionState, hand:WildsPlayerHand, intent:WildsPlayerHandIntent, now:number) {
 const current=state[hand],duration=current?.intent==='grab'?680:440;
 if (!Number.isFinite(now) || current && now-current.startedAt<duration) return false;
 state[hand]={intent,startedAt:now};return true;
}
export function sampleWildsHandPose(action:WildsHandAction|null,now:number) {
 const duration=action?.intent==='grab'?680:440, t=action?(now-action.startedAt)/duration:1;
 if(t<0||t>=1||!Number.isFinite(t))return idleHandPose;
 // Anticipation, extension and recovery are continuous; idle orientation is untouched.
 const weight=Math.sin(Math.PI*t), extension=action?.intent==='grab'?Math.sin(Math.PI*t)**.55:Math.sin(Math.PI*Math.min(1,t*1.3));
 if(action?.gather){
  const reach=Math.max(0,1-Math.abs(t-.5)*2);
  return {weight:reach*reach*(3-2*reach),shoulderX:0,elbowX:0,wristY:.27*weight};
 }
 return {weight,shoulderX:1.45*extension,elbowX:action?.intent==='grab'?.23*weight:.60*(1-extension)*weight,wristY:action?.intent==='grab'?.4*weight:1.15*weight};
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
