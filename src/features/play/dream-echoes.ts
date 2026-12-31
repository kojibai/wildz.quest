import type { WildsJourneyMemory } from "./wilds-journey";
import { createWildsDreamTrial, dreamSeed, WILDS_DREAM_ECHO_UPULSES, WILDS_DREAM_PREVIEW_UPULSES,
  type WildsDreamTap, type WildsDreamTrial } from "./wilds-dream-trial";
import { KAI_PULSE_DURATION_MS } from "./kai-klok-moment";
import type { DreamSound } from "./dream-flight";

export const dreamKinds=["flight","orchard","tide"] as const;
export type DreamKind=typeof dreamKinds[number];

// Read the owner's existing journey once at sleep. A recollection can color
// the scene, never supply a rune, a time, a reward or a new journal entry.
export function dreamJourney(trial:WildsDreamTrial,identity:string,memories:readonly WildsJourneyMemory[],last?:DreamKind){
  const seed=dreamSeed(JSON.stringify([trial.id,identity,memories.at(-1)?.id]));
  const echoes:WildsJourneyMemory[]=[];
  const shared=memories.filter(m=>m.companionId===trial.assetId);
  if(shared.length)echoes.push(shared[seed%shared.length]!);
  for(let i=0;i<memories.length && echoes.length<3;i++){
    const memory=memories[(i+(seed>>>8))%memories.length]!;
    if(!echoes.includes(memory))echoes.push(memory);
  }
  const pool=dreamKinds.filter(kind=>kind!==last);
  return {kind:pool[(seed>>>16)%pool.length]!,seed,echoes};
}
export type DreamJourney=ReturnType<typeof dreamJourney>;

export function flashback(m?:WildsJourneyMemory){
  if(!m)return "";
  if(m.kind==="met")return m.companionName?"The day you met "+m.companionName:m.label;
  return m.companionName?m.label+" · "+m.companionName:m.label;
}

const notes=["dream-root","dream-flow","dream-flame","dream-light"] as const;
const previewSeconds=WILDS_DREAM_PREVIEW_UPULSES*KAI_PULSE_DURATION_MS/1e9;
export function startEcho(trial:WildsDreamTrial,kind:"orchard"|"tide",seed:number,chapter?:DreamChapter){
  return {trial,kind,seed,wake:chapter?.wake??[],round:0,step:0,taps:[] as WildsDreamTap[],misses:chapter?.misses??0,help:false,variant:chapter?.variant??false,carry:chapter?.help??0,
    phase:"preview" as "preview"|"play"|"lost"|"won",clock:0,lit:-1,pressed:-1,
    angle:chapter && chapter.lastRune>=0 ? chapter.lastRune*90 : seed%360,hurt:false,perfect:0,precision:0,waitingForPass:false};
}
export type Echo=ReturnType<typeof startEcho>;
export const targetRune=(g:Echo)=>g.trial.rounds[g.round]![g.step]!;
// The previous passage leaves a nine-colour wake. A matching rune is
// an assist only. The player still needs to make every timed contact.
export function echoMatches(g:Echo){
  const prior=g.wake[g.taps.length];
  return prior!==undefined && prior===targetRune(g);
}
export function tideWindow(g:Echo){return (g.help?44:32)-g.round*4+g.carry*2+(echoMatches(g)?6:0);}
export function tideDistance(g:Echo){
  return Math.abs(((g.angle-targetRune(g)*90+540)%360)-180);
}
export function guideEcho(g:Echo,sound?:DreamSound){
  if(g.phase!=="play" || g.help)return;
  g.help=true;
  sound?.("dream-guide");
}
function preview(g:Echo){
  g.clock=0;g.phase="preview";g.lit=g.pressed=-1;
}

// Only redraw the controls at note boundaries. The tide's needle is painted
// directly with the last visible angle, so a late frame cannot steal a hit.
export function advanceEcho(g:Echo,delta:number,now:number,sound?:DreamSound){
  if(g.phase==="lost" || g.phase==="won")return false;
  if(now>g.trial.enteredUPulse+WILDS_DREAM_ECHO_UPULSES){
    Object.assign(g,startEcho(createWildsDreamTrial(g.trial.assetId,now),g.kind,g.seed),{variant:g.variant,carry:g.carry,wake:g.wake,misses:g.misses});
    sound?.("dream-enter");
    return true;
  }
  const dt=Math.max(0,Math.min(delta,.08));
  g.clock+=dt;
  if(g.kind==="tide"){
    const direction=((g.seed+g.round+(g.variant?g.step:0))%2?1:-1);
    const speed=(86+g.round*23+(g.seed%11))*(g.help ? .52 : 1);
    const wake=g.wake[g.taps.length];
    const flow=wake===undefined ? 1 : 1-.22*Math.cos((g.angle-wake*90)*Math.PI/180);
    g.angle=(g.angle+360+dt*direction*speed*flow)%360;
    if(g.waitingForPass && tideDistance(g)>tideWindow(g))g.waitingForPass=false;
  }
  if(g.phase==="preview"){
    const sequence=g.trial.rounds[g.round]!;
    const from=g.taps.at(-1)?.uPulse??g.trial.enteredUPulse;
    const beat=.76-g.round*.055+g.carry*.048;
    const position=(g.clock-.5)/beat;
    const note=position<0 || position%1>.66 ? -1 : sequence[g.step+Math.floor(position)]??-1;
    const duration=g.kind==="orchard"?Math.max(previewSeconds,.65+beat*(sequence.length-g.step)):previewSeconds;
    if(g.clock>=duration && now>=from+WILDS_DREAM_PREVIEW_UPULSES){
      g.phase="play";g.lit=-1;g.clock=0;g.hurt=false;
      sound?.("dream-lock");
      return true;
    }
    if(g.kind==="orchard" && note!==g.lit){
      g.lit=note;
      if(note>=0)sound?.(notes[note]!);
      return true;
    }
  }
  if((g.pressed!==-1 || g.hurt) && g.clock>.34){
    g.pressed=-1;g.hurt=false;return true;
  }
  return false;
}

export function touchEcho(g:Echo,rune:number,now:number,sound?:DreamSound){
  if(g.phase!=="play" || g.waitingForPass || !Number.isSafeInteger(now) || now<=(g.taps.at(-1)?.uPulse??g.trial.enteredUPulse))return;
  if(now>g.trial.enteredUPulse+WILDS_DREAM_ECHO_UPULSES){
    advanceEcho(g,0,now,sound);return;
  }
  const distance=g.kind==="tide"?tideDistance(g):0;
  const hit=rune===targetRune(g) && distance<=tideWindow(g);
  g.clock=0;
  if(!hit){
    g.hurt=true;g.perfect=0;
    if(++g.misses===3)g.phase="lost";
    else if(g.kind==="orchard")preview(g);
    sound?.(g.phase==="lost"?"dream-lost":"dream-miss");
    return;
  }
  g.hurt=false;g.pressed=rune;
  g.perfect=!g.help && distance<=10?g.perfect+1:0;
  if(!g.help && distance<=10)g.precision++;
  g.taps.push({rune,uPulse:now});
  if(g.step+1<g.trial.rounds[g.round]!.length){
    g.step++;
    g.waitingForPass=g.kind==="tide" && rune===targetRune(g);
    sound?.(notes[rune]!);
  }else if(g.round===g.trial.rounds.length-1){
    g.phase="won";
    sound?.("dream-vision");
    return {trial:g.trial,taps:g.taps};
  }else{
    g.round++;g.step=0;g.help=false;
    if(g.perfect>=3 && g.misses){g.misses--;g.perfect=0;sound?.("dream-mend");}
    else sound?.("dream-gate");
    preview(g);
  }
}

/** Session-local landscape and assists. Only the original nine contacts are
 * sent to the existing trial reducer. These fields never grant progress. */
export function firstDreamChapter(journey:DreamJourney,trial:WildsDreamTrial) {
  return {kind:journey.kind,trial,seed:journey.seed,chapter:0,misses:0,help:0,variant:false,lastRune:-1,wake:[] as readonly number[]};
}
export type DreamChapter=ReturnType<typeof firstDreamChapter>;
export function nextDreamChapter(previous:DreamChapter,completed:WildsDreamTrial,taps:readonly WildsDreamTap[],
  misses:number,precision:number,rolledTrial?:WildsDreamTrial):DreamChapter {
  const last=taps.at(-1)!;
  const chapter=previous.chapter+1;
  const kind=dreamKinds[(dreamKinds.indexOf(previous.kind)+1)%dreamKinds.length]!;
  const seed=dreamSeed([previous.seed,completed.id,last.uPulse,last.rune,precision,misses].join("/"));
  return {kind,seed,chapter,wake:taps.map(tap=>tap.rune),lastRune:last.rune,misses,variant:Math.floor(chapter/3)%2===1,
    trial:rolledTrial ?? createWildsDreamTrial(completed.assetId,last.uPulse),help:Math.min(3,precision)};
}
