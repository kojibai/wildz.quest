import assert from "node:assert/strict";
import test from "node:test";
import { dreamJourney,flashback,advanceEcho,guideEcho,startEcho,targetRune,tideDistance,touchEcho,type Echo,type DreamKind } from "../src/features/play/dream-echoes";
import { createWildsDreamTrial,verifyWildsDreamTrial,WILDS_DREAM_ECHO_UPULSES } from "../src/features/play/wilds-dream-trial";
import { KAI_PULSE_DURATION_MS } from "../src/features/play/kai-klok-moment";
import { applyWildsInput,initialPlayState,restorePlayState,serializePlayState } from "../src/features/play/game-state";
import type {WildsJourneyMemory} from "../src/features/play/wilds-journey";

const entered=15900000000000;
const lead=initialPlayState.selectedAssetId;
const trial=createWildsDreamTrial(lead,entered);
const memory:WildsJourneyMemory={kind:"met",subjectId:lead,companionId:lead,companionName:"Luna",label:"Joined your trail",
  position:{x:3,z:5},id:"first",timestamp:1000};

test("dreams revisit held memories, vary by explorer and Kai, and avoid the last game",()=>{
  const memories=[memory,{...memory,id:"camp",kind:"camp" as const,label:"Rested here",companionId:"another"}];
  const selection=dreamJourney(trial,"alice",memories);
  assert.deepEqual(selection,dreamJourney(trial,"alice",structuredClone(memories)));
  assert.equal(selection.echoes[0],memory);
  assert.equal(flashback(selection.echoes[0]),"The day you met Luna");
  assert.notEqual(selection.seed,dreamJourney(trial,"bob",memories).seed);
  assert.deepEqual(dreamJourney(trial,"bob",[]).echoes,[]);
  const seen=new Set<DreamKind>();
  let last:DreamKind|undefined;
  for(let i=0;i<120;i++){
    const {kind}: {kind:DreamKind}=dreamJourney(createWildsDreamTrial(lead,entered+i*16000),"alice",memories,last);
    assert.notEqual(kind,last);
    seen.add(kind);last=kind;
  }
  assert.equal(seen.size,3);
});

function drive(g:Echo,until:()=>boolean,play:boolean){
  const notes:string[]=[];
  let now=g.taps.at(-1)?.uPulse??g.trial.enteredUPulse;
  const tick=Math.ceil(1000000/30*1000/KAI_PULSE_DURATION_MS);
  for(let i=0;i<2100 && !until();i++){
    now+=tick;
    advanceEcho(g,1/30,now,cue=>notes.push(cue));
    if(!play || g.phase!=="play")continue;
    if(g.kind==="tide" && tideDistance(g)>8)continue;
    const complete=touchEcho(g,targetRune(g),now,cue=>notes.push(cue));
    if(complete)return {complete,now,notes};
  }
  return {now,notes};
}

for(const kind of ["orchard","tide"] as const){
  test(kind+" resolves nine actual contacts, applies training once and keeps the vision on reopen",()=>{
    const sleeping=applyWildsInput(initialPlayState,{type:"sleep",kaiUPulse:entered});
    const g=startEcho(trial,kind,68);
    const {complete,now,notes}=drive(g,()=>false,true);
    assert(complete);
    assert.equal(g.phase,"won");
    assert.equal(notes.at(-1),"dream-vision");
    assert(verifyWildsDreamTrial(complete.trial,complete.taps,now));
    const input={type:"dream-trial" as const,...complete,kaiUPulse:now};
    const next=applyWildsInput(sleeping,input);
    assert.equal(next.cardXp,sleeping.cardXp+10);
    const restored=restorePlayState(serializePlayState(next));
    assert(restored.actionHistory.some(row=>row.id===trial.id));
    assert.equal(applyWildsInput(restored,input),restored);
    assert.equal(touchEcho(g,targetRune(g),now+1),undefined);
  });

  test(kind+" rejects early, missed and expired contacts and never grants taps for guidance",()=>{
    const g=startEcho(trial,kind,81);
    touchEcho(g,targetRune(g),entered+1);
    assert.equal(g.taps.length,0);
    const {now}=drive(g,()=>g.phase==="play",false);
    guideEcho(g);
    assert.equal(g.help,true);
    const bad=(targetRune(g)+1)%4;
    touchEcho(g,bad,now+1);
    assert.equal(g.misses,1);
    assert.equal(g.taps.length,0);
    advanceEcho(g,.02,entered+WILDS_DREAM_ECHO_UPULSES+1);
    assert.notEqual(g.trial.id,trial.id);
    assert.equal(g.phase,"preview");
    assert.equal(g.taps.length,0);
  });
}

test("the orchard plays every note even when two flowers repeat",()=>{
  const g=startEcho(trial,"orchard",23);
  const {notes}=drive(g,()=>g.phase==="play",false);
  assert.deepEqual(notes,[...trial.rounds[0]!.map(n=>["dream-root","dream-flow","dream-flame","dream-light"][n]),"dream-lock"]);
});
test("two consecutive tide gates on one rune require another pass",()=>{
  let next=trial;
  for(let i=1;i<100 && next.rounds[0]![0]!==next.rounds[0]![1];i++)next=createWildsDreamTrial(lead,entered+i);
  const g=startEcho(next,"tide",37);
  const {now}=drive(g,()=>g.phase==="play" && tideDistance(g)<5,false);
  touchEcho(g,targetRune(g),now);
  touchEcho(g,targetRune(g),now+1);
  assert.equal(g.taps.length,1);
  assert(g.waitingForPass);
});

test("successive dream chapters turn by the golden angle from the original bearing",async()=>{
  const {dreamTurn}=await import("../src/features/play/dream-landscape");
  const {GOLDEN_ANGLE}=await import("../src/features/play/wilds-natural-form");
  const seed=dreamJourney(trial,"alice",[memory]).seed;
  const turn=Math.PI*2;
  for(let i=0;i<500;i++){
    const before=dreamTurn(seed,i),after=dreamTurn(seed,i+1);
    assert.ok(before>=0 && before<turn);
    assert.ok(Math.abs((after-before+turn)%turn-GOLDEN_ANGLE)<1e-10);
  }
});
