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

test("six connected chapters carry contact timing, terrain, chances and assists without sharing rewards",async()=>{
  const {firstDreamChapter,nextDreamChapter}=await import("../src/features/play/dream-echoes");
  const {startFlight,stepFlight}=await import("../src/features/play/dream-flight");
  const stage=firstDreamChapter({...dreamJourney(trial,"alice",[memory]),kind:"flight"},trial);
  let chapter=stage,now=entered;
  let player=applyWildsInput(initialPlayState,{type:"sleep",kaiUPulse:entered});
  const chapters=new Set<string>();
  const ids=new Set<string>();
  for(let i=0;i<6;i++){
    chapters.add(chapter.kind+":"+chapter.variant);
    assert.equal(chapter.chapter,i);
    let result:ReturnType<typeof stepFlight>,precision=0;
    if(chapter.kind==="flight"){
      const f=startFlight(chapter.trial);
      f.slalom=chapter.variant;f.assist=chapter.help;
      for(let j=0;j<4000 && !result;j++){
        f.aimX=f.gateX;f.aimY=f.gateY;
        now+=Math.floor(1e9/60/KAI_PULSE_DURATION_MS);
        result=stepFlight(f,1/60,.49,now);
        assert.ok(Number.isFinite(f.bank+f.climb));
      }
      precision=f.precision;
    }else{
      const g=startEcho(chapter.trial,chapter.kind,chapter.seed,chapter);
      assert.equal(g.carry,chapter.help);
      assert.equal(g.angle,chapter.lastRune*90);
      assert.equal(g.misses,chapter.misses);
      const play=drive(g,()=>false,true);
      result=play.complete;
      now=play.now;
      precision=g.precision;
    }
    assert.ok(result);
    assert.ok(verifyWildsDreamTrial(result.trial,result.taps,now));
    const action={type:"dream-trial" as const,...result,kaiUPulse:now};
    player=applyWildsInput(player,action);
    assert.equal(applyWildsInput(player,action),player);
    ids.add(result.trial.id);
    const next=nextDreamChapter(chapter,result.trial,result.taps,1,precision);
    assert.equal(next.misses,1);
    assert.equal(next.trial.enteredUPulse,now);
    assert.equal(next.help,Math.min(precision,3));
    assert.notEqual(next.seed,chapter.seed);
    chapter=next;
  }
  assert.equal(chapters.size,6);
  assert.equal(ids.size,6);
  const restored=restorePlayState(serializePlayState(player));
  assert.equal(restored.actionHistory.filter(v=>ids.has(v.id)).length,6);
});
