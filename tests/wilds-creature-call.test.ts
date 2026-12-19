import {callMotion,farewellMs} from "../src/features/play/call-pose";
import test from "node:test";
import assert from "node:assert/strict";
import {holdTransmission,slideToTalk,startTrailCall} from "../src/features/play/trail-voice";
import type {Recognizer} from "../src/features/play/trail-dictation";
import {faceDirection} from "../src/features/wardrobe/face-direction";
import {sealCollectedCard} from "../src/features/play/portable-card";
import {thinkWithCreature,type MindInput} from "../src/features/play/creature-local-mind";
import {mindScheduler,createThought} from "../src/features/play/creature-mind-runtime";
import {allowMindTransfer} from "../src/features/play/creature-mind-network";

function setup(){
  const sessions:InstanceType<Recognizer>[]=[];
  const Mic=class {
    start(){sessions.push(this as unknown as InstanceType<Recognizer>);}
    stop(){sessions.at(-1)?.onend?.();}
    abort(){sessions.at(-1)?.onend?.();}
  } as unknown as Recognizer;
  const say=(transcript:string,isFinal=true)=>sessions.at(-1)?.onresult?.({
    results:[Object.assign([{transcript}],{isFinal})] as unknown as SpeechRecognitionResultList
  });
  return {sessions,Mic,say};
}
test("a hold waits for release even if recognition ends early, swipe cancels it",()=>{
  const {Mic,say,sessions}=setup();
  const sent:string[]=[];
  const hold=()=>holdTransmission(Mic,"en",()=>{},s=>sent.push(s),e=>assert.fail(e));
  const first=hold();
  say("I see snow");
  sessions[0]!.onend!();
  assert.deepEqual(sent,[]);
  first.release();first.release();
  const next=hold();
  say("Discard this");
  assert.ok(slideToTalk(8,-35));
  assert.ok(!slideToTalk(40,-32));
  next.cancel(); next.release();
  assert.deepEqual(sent,["I see snow"]);
});
test("hands-free ignores partial results, yields to playback, resumes once and stops on hangup",async()=>{
  const {Mic,sessions,say}=setup();
  const sent:string[]=[];
  let preview="";
  let finish!:()=>void;
  const call=startTrailCall(Mic,"en",{phase(){},preview(words){preview=words;},send:words=>{
    sent.push(words);
    return new Promise<void>(resolve=>{finish=resolve;});
  }});
  say("Hello",false);
  assert.equal(preview,"Hello");
  assert.deepEqual(sent,[]);
  say("Hello there");
  say("echo");
  assert.deepEqual(sent,["Hello there"]);
  assert.equal(preview,"","a submitted question must not retrigger synthesis before mic rearm");
  assert.equal(sessions.length,1);
  finish();
  await new Promise(resolve=>setTimeout(resolve,240));
  assert.equal(sessions.length,2);
  call.toggle();say("muted");
  call.toggle();say("Another turn");
  call.end();finish();
  await new Promise(resolve=>setTimeout(resolve,230));
  assert.equal(sessions.length,3);
  assert.deepEqual(sent,["Hello there","Another turn"]);
});
test("viewer uses only bounded mirrored position and tilt",()=>{
  assert.equal(faceDirection([]),null);
  const points=Array.from({length:264},()=>({x:.5,y:.5}));
  points[1]={x:.9,y:.1};points[33]={x:.1,y:.5};
  assert.deepEqual(faceDirection(points),{x:-1,y:-1,tilt:0});
});
const owner="talk.receiz.id";
const asset=sealCollectedCard({formId:"mintcub-1",ownerReceizId:owner,encounterId:"trail:talk",capturedAt:"2026-10-10T12:00:00.000Z"});
const input:MindInput={asset,owner,message:"What do you notice?",scene:{conditions:"snow"},location:"mountain summit",kai:{uPulse:23,authority:"local",playerPosition:{x:0,z:0}}};
test("the local mind reads the held creature and scene without writing a turn",async()=>{
  const before=JSON.stringify(asset);
  const answer=await thinkWithCreature(input,async messages=>{
    const context=JSON.parse(messages[1]!.content);
    assert.equal(context.self.name,asset.manifest.name);
    assert.equal(context.now.weather,"snow");
    assert.equal(context.now.location,"mountain summit");
    return "I feel snow on my nose.";
  });
  assert.deepEqual(answer,{speech:"I feel snow on my nose."});
  assert.deepEqual(await thinkWithCreature({...input,attention:{travel:"ground",focus:"sky"}},async()=>"QUIET"),{quiet:true});
  await assert.rejects(thinkWithCreature(input,async()=>{throw Error("offline");}));
  await assert.rejects(thinkWithCreature(input,async()=>"I am a language model."));
  let calls=0;
  const forbidden=async()=>{calls++;return "no";};
  await assert.rejects(thinkWithCreature({...input,owner:"other.receiz.id"},forbidden));
  await assert.rejects(thinkWithCreature({...input,asset:{...asset,manifest:{...asset.manifest,name:"Changed"}} as typeof asset},forbidden));
  assert.equal(calls,0);
  assert.equal(JSON.stringify(asset),before);
});
test("late, superseded or mismatched thoughts cannot speak, network limits still allow cache reads",async()=>{
  const requests:number[]=[];
  const mind=mindScheduler(m=>{if ("id" in m) requests.push(m.id);});
  const thought=createThought();
  thought.prepare(mind,"old",input,500);
  thought.prepare(mind,"new",input,500);
  thought.prepare(mind,"new",input,500);
  mind.receive(1,{speech:"stale"});
  mind.receive(2,{speech:"fresh"});
  await Promise.resolve();
  assert.deepEqual(requests,[1,2]);
  assert.deepEqual(thought.take("new"),{speech:"fresh"});
  assert.equal(thought.take("new"),undefined);
  thought.prepare(mind,"sky",input,500);
  mind.receive(3,{speech:"sky"});
  await Promise.resolve();
  assert.equal(thought.take("sea"),undefined);
  assert.equal(await mind.ask(input,new AbortController().signal,1),undefined);
  assert.ok(!allowMindTransfer({type:"cellular"}));
  assert.ok(!allowMindTransfer({saveData:true}));
  assert.ok(allowMindTransfer({type:"wifi"}));
});

test("a minimized hangup gives both rigs one continuous farewell and releases both grips",()=>{
  const end={endedAt:200};
  assert.deepEqual(callMotion(end,200),callMotion(true,200));
  assert.ok(callMotion(end,300).tap>.99);
  assert.ok(callMotion(end,400,true).lift>callMotion(end,400).lift);
  for (const companion of [true,false]) {
    let held=1;
    for(let t=200;t<=200+farewellMs;t+=10){
      const {lift}=callMotion(end,t,companion);
      assert.ok(lift>=0 && lift<=held);
      held=lift;
    }
    assert.equal(held,0);
  }
});

test("call to radio to draft to call waits for native mic release and ignores stale callbacks",async()=>{
  const {startTrailDictation}=await import("../src/features/play/trail-dictation");
  const sent:string[]=[];
  let mic!:InstanceType<Recognizer>, starts=0, constructors=0, recording=false;
  class Native {
    constructor(){mic=this as unknown as InstanceType<Recognizer>;constructors++;}
    start(){assert.equal(recording,false); recording=true; starts++;}
    stop(){released();}
    abort(){/* asynchronous native end */}
  }
  const released=()=>{recording=false;mic.onend?.();};
  const say=(transcript:string)=>({results:[Object.assign([{transcript}],{isFinal:true})] as unknown as SpeechRecognitionResultList});
  const Mic=Native as unknown as Recognizer;
  const call=()=>startTrailCall(Mic,"en",{phase(){},preview(){},send:async words=>{sent.push(words);}});
  const first=call();
  const late=mic.onresult!;
  first.end();
  const next=holdTransmission(Mic,"en",()=>{},text=>sent.push(text),assert.fail);
  assert.equal(starts,1);
  released();
  await Promise.resolve();
  late(say("old call"));
  mic.onresult!(say("radio"));
  next.release();
  const draft=startTrailDictation(Mic,"en",()=>{},text=>sent.push(text));
  mic.onresult!(say("draft"));
  draft.stop();
  const last=call();
  mic.onresult!(say("new call"));
  last.end();
  assert.equal(starts,4);
  assert.equal(constructors,1);
  assert.equal(recording,false);
  assert.deepEqual(sent,["radio","draft","new call"]);
});

test("silence hands the native mic back to the radio once and a late stop preserves final words",async()=>{
  const {Mic,sessions,say}=setup();
  const sent:string[]=[];
  const call=startTrailCall(Mic,"en",{phase(){},preview(){},send:async()=>assert.fail("silence")});
  const mic=sessions[0]!;
  say("unfinished",false);
  mic.onerror!({error:"no-speech"});
  const late=mic.onend!;
  call.end();
  const hold=holdTransmission(Mic,"en",()=>{},words=>sent.push(words),assert.fail);
  assert.equal(sessions.length,1);
  late();
  await Promise.resolve();
  assert.equal(sessions.length,2);
  assert.equal(sessions[1],mic);
  late();
  assert.ok(mic.onend);
  say("Let's head home");
  mic.onerror!({error:"aborted"});
  mic.onend!();
  assert.deepEqual(sent,[]);
  hold.release();
  hold.release();
  assert.deepEqual(sent,["Let's head home"]);
});

test("a denied call neither submits a partial transcript nor automatically asks again",async()=>{
  const {Mic,sessions,say}=setup();
  const phases:string[]=[];
  const call=startTrailCall(Mic,"en",{phase(value){phases.push(value);},preview(){},send:async()=>assert.fail("denied")});
  say("partial",false);
  sessions[0]!.onerror!({error:"not-allowed"});
  sessions[0]!.onend!();
  await new Promise(resolve=>setTimeout(resolve,500));
  assert.deepEqual(phases,["listening","blocked"]);
  assert.equal(sessions.length,1);
  call.end();
});

test("a call inherits speech once and never opens the mic over it or after hangup",async()=>{
  for(const end of [true,false]) {
    const {Mic,sessions}=setup();
    let finish!:(played:boolean)=>void;
    const speaking=new Promise<boolean>(resolve=>{finish=resolve;});
    const call=startTrailCall(Mic,"en",{speaking,phase(){},preview(){},send:async()=>assert.fail("echo")});
    call.toggle();call.toggle();
    assert.equal(sessions.length,0);
    if (end) call.end();
    finish(true);
    await speaking;
    assert.equal(sessions.length,end?0:1);
    call.end();
  }
});

test("only an identical immutable card may cross the worker boundary by reference",async()=>{
  const {mindTransport}=await import("../src/features/play/creature-mind-runtime");
  const {pinPlainProofData}=await import("../src/features/play/immutable-proof-data");
  const events:unknown[]=[];
  const post=mindTransport(message=>events.push(message));
  const held=structuredClone(asset);
  const ask=(id:number,card:typeof asset,actor=owner)=>post({id,input:{...input,asset:card,owner:actor}});
  ask(1,held);ask(2,held);
  pinPlainProofData(held);
  ask(3,held);post({cancel:3});ask(4,held);
  ask(5,structuredClone(held));ask(6,held);ask(7,held,"other");
  assert.deepEqual(events.map(e=>"reuse" in (e as object)),[false,false,false,false,true,false,false,false]);
  assert.equal((events[4] as {reuse:number}).reuse,3);
  assert.equal("asset" in (events[4] as {input:object}).input,false);
});

test("a settled correction can prepare during native mic release but cannot speak or send early",async()=>{
  const {Mic,sessions,say}=setup();
  const log:string[]=[];
  const call=startTrailCall(Mic,"en",{phase(){},preview(words,_,settled){if(settled)log.push("ready "+words);},
    send:async words=>{log.push("send "+words);}});
  sessions[0]!.stop=()=>{};
  say("rock",false);
  say("rock arch");
  assert.deepEqual(log,["ready rock arch"]);
  sessions[0]!.onend?.();
  assert.deepEqual(log,["ready rock arch","send rock arch"]);
  call.end();
});

test("recognition can finalize after release and prepare before a single delivery",()=>{
  const {Mic,say,sessions}=setup();
  const events:string[]=[];
  const hold=holdTransmission(Mic,"en",(words,settled)=>{
    if (settled) events.push("preview "+words);
  },words=>events.push("send "+words),error=>assert.fail(error));
  const mic=sessions[0]!;
  mic.stop=()=>{};
  say("where did",false);
  hold.release();
  say("where did we go");
  assert.deepEqual(events,["preview where did we go"]);
  mic.onend!();
  hold.release();
  assert.deepEqual(events,["preview where did we go","send where did we go"]);
});

test("a streamed opening can prepare privately once but only a completed decision can speak",async()=>{
  const requests:number[]=[];
  const mind=mindScheduler(request=>{if ("id" in request) requests.push(request.id);});
  const thought=createThought(),previews:string[]=[];
  thought.prepare(mind,"first",input,1000,undefined,text=>previews.push(text));
  mind.preview(requests[0]!,"one");
  mind.preview(requests[0]!,"duplicate");
  assert.equal(thought.take("first"),undefined);
  thought.prepare(mind,"second",input,1000,undefined,text=>previews.push(text));
  mind.preview(requests[0]!,"stale");
  mind.preview(requests[1]!,"two");
  mind.receive(requests[1]!,{speech:"complete"});
  await Promise.resolve();
  assert.deepEqual(previews,["one","two"]);
  assert.deepEqual(thought.take("second"),{speech:"complete"});
});
