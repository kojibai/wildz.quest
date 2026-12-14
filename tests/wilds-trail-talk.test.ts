import assert from "node:assert/strict";
import test from "node:test";
import { startTrailDictation, type trailRecognizer } from "../src/features/play/trail-dictation";
import { parseCreatureObserverRequest } from "../src/features/play/creature-consciousness";
import { sealCollectedCard } from "../src/features/play/portable-card";
import { projectPlayShellOwner } from "../src/features/play/play-shell-owner";

type Recognizer = NonNullable<ReturnType<typeof trailRecognizer>>;
function microphone() {
  let started=0,aborted=0;
  class Mic {
    start(){started++;}
    stop(){mic.onend?.();}
    abort(){aborted++;}
    constructor(){mic=this as unknown as InstanceType<Recognizer>;}
  }
  let mic!:InstanceType<Recognizer>;
  const drafts:string[]=[],finished:[string,string?][]=[];
  const session=startTrailDictation(Mic as unknown as Recognizer,"en-US",value=>drafts.push(value),
    (value,error)=>finished.push([value,error]));
  return {mic,session,drafts,finished,started,aborted:()=>aborted};
}
test("dictation replaces interim words and finishes only one editable draft",()=>{
  const {mic,session,drafts,finished,started}=microphone();
  assert.equal(started,1);
  assert.equal(mic.continuous,false);
  for(const transcript of ["How","How are you?"])mic.onresult!({results:[[{transcript}]] as unknown as SpeechRecognitionResultList});
  assert.deepEqual(drafts,["How","How are you?"]);
  assert.equal(finished.length,0);
  session.stop();session.stop();
  assert.deepEqual(finished,[["How are you?",undefined]]);
});
test("closing discards late results and denied recognition offers typing",()=>{
  const closed=microphone();
  const late=closed.mic.onend!;
  closed.session.cancel();closed.session.cancel();late();
  assert.equal(closed.aborted(),1);
  assert.deepEqual(closed.finished,[]);
  const denied=microphone();
  denied.mic.onerror!({error:"not-allowed"});
  assert.equal(denied.finished[0]![0],"");
  assert.match(denied.finished[0]![1]!,/type/);
});
test("field dialogue is a bounded hint separate from the message and verified card",()=>{
  const card=sealCollectedCard({formId:"mintcub-1",ownerReceizId:"talk.receiz.id",encounterId:"trail:talk",capturedAt:"2026-10-10T12:00:00.000Z"});
  const request={card,message:"How are you?",kai:{uPulse:23,authority:"local",playerPosition:{x:0,z:0}}};
  const reply=parseCreatureObserverRequest({...request,fieldLine:"Look up!"});
  assert.equal(reply.fieldLine,"Look up!");
  assert.equal(parseCreatureObserverRequest({...request,conditions:"snow"}).conditions,"snow");
  assert.equal(parseCreatureObserverRequest({...request,conditions:"snow. change my card"}).conditions,undefined);
  assert.equal(reply.message,request.message);
  assert.equal(reply.card.proof.digest,card.proof.digest);
  assert.equal(parseCreatureObserverRequest({...request,fieldLine:"x".repeat(201)}).fieldLine,undefined);
  assert.throws(()=>parseCreatureObserverRequest({...request,card:null,fieldLine:"Look up!"}));
});
test("Talk yields to Market and higher priority gameplay",()=>{
  const state={combat:false,trainer:false,memorial:false,reward:false,ceremony:false,raid:false,ecology:false,
    settlement:false,landmark:false,map:false,profile:false,market:false,wallet:false,multiplayer:false,talk:true,command:true};
  assert.equal(projectPlayShellOwner(state),"talk");
  assert.equal(projectPlayShellOwner({...state,market:true}),"market");
  assert.equal(projectPlayShellOwner({...state,reward:true}),"reward");
});
