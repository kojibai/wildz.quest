import { KAI_PULSE_DURATION_MS } from "./kai-klok-moment";
import type { CreatureExpression } from "./wilds-creature-expression";

export type CreatureCue = { kind:"greeting"|"celebration"|"attention"; uPulse:number; started:number };

// Latch once when the existing field reaction begins. Speech extensions,
// re-renders and subsequent Kai samples cannot restart the movement.
export function creatureCue(key:string,tone:string,uPulse:number,started:number):CreatureCue|undefined{
  if(!Number.isSafeInteger(uPulse) || uPulse<0 || tone==="alert")return;
  const kind=key==="bond" || key==="join" || key==="return" || key==="rendezvous" ? "greeting"
    : key==="won" || /^(?:growth|ascended|level):/.test(key) ? "celebration"
    : tone==="wonder" || tone==="joy" ? "attention" : undefined;
  if(kind)return {kind,uPulse,started};
}

// Use the world's Kai phase at the event and the individual's inherited tempo.
// Frame time only interpolates the short physical response between samples.
export function sampleCreatureCue(cue:CreatureCue,now:number,expression:CreatureExpression,cadenceMs:number){
  const elapsed=now-cue.started;
  if(elapsed<=0 || elapsed>=1350)return 0;
  const phase=cue.uPulse%1_000_000/1_000_000*Math.PI*2;
  const duration=Math.min(1350,Math.max(480,cadenceMs*.56))*(.94+.06*Math.cos(phase+expression.phase));
  if(elapsed>=duration)return 0;
  const offset=elapsed/duration;
  const peak=.38+.09*Math.sin(phase+expression.phase+elapsed/KAI_PULSE_DURATION_MS*Math.PI*2);
  const t=offset<peak ? offset/peak : (1-offset)/(1-peak);
  return t*t*(3-2*t);
}

export function gestureForCue(cue:CreatureCue,expression:CreatureExpression){
  if(cue.kind==="greeting")return expression.greeting;
  if(cue.kind==="celebration"){
    if(expression.celebration==="leap")return "tiny-hop";
    if(expression.celebration==="bow")return "proud-nod";
    if(expression.celebration==="flutter" && expression.gesture==="wing-bow")return "wing-bow";
  }
  return expression.gesture;
}
