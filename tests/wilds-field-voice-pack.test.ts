import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import manifest from "../src/features/play/field-voice-packs.json" with { type: "json" };
import addresses from "../src/features/play/call-address-packs.json" with {type:"json"};
import { interestLines, interests } from "../src/features/play/creature-interest-lines";
import { callDetails, callDetailLines } from "../src/features/play/creature-call-lines";
import { phrasingLines, reflections } from "../src/features/play/creature-phrasing";
import { weatherPhrases } from "../src/features/play/creature-weather-lines";
import phrasingBank from "../src/features/play/call-phrasing-packs.json" with {type:"json"};
import weatherBank from "../src/features/play/call-weather-packs.json" with {type:"json"};
import detailBank from "../src/features/play/call-detail-packs.json" with {type:"json"};
import interestBank from "../src/features/play/call-interest-packs.json" with {type:"json"};
import introductions from "../src/features/play/call-introduction-packs.json" with {type:"json"};
import contextLines from "../src/features/play/call-context-packs.json" with { type: "json" };
import { trailCalendar } from "../src/features/play/wilds-kai-season";
import { KAI_DAYS_PER_MONTH, KAI_MONTHS_PER_YEAR } from "../src/features/play/kai-klok-moment";
import bonds from "../src/features/play/call-bond-packs.json" with { type: "json" };
import calls from "../src/features/play/call-voice-packs.json" with { type: "json" };
import followUps from "../src/features/play/call-follow-up-packs.json" with { type: "json" };
import memories from "../src/features/play/trail-memory-packs.json" with { type: "json" };
import views from "../src/features/play/trail-view-packs.json" with { type: "json" };
import lessons from "../src/features/play/trail-lesson-packs.json" with { type: "json" };
import advice from "../src/features/play/trail-advice-packs.json" with { type: "json" };
import walkingReplies from "../src/features/play/walking-reply-packs.json" with { type: "json" };
import recallParts from "../src/features/play/call-recall-packs.json" with { type: "json" };
import {callRecallParts} from "../src/features/play/call-voice-lines";
import replies from "../src/features/play/call-reply-packs.json" with { type: "json" };
import { creatureForms } from "../src/features/play/creature-catalog";
import { trailLessonLines, callBondLines, callAddressParts, callIntroductionLines, callContextLines, callFollowUpLines, callReplyLines, walkingReplyLines, callVoiceLines, trailAdviceLines, trailViewLines, trailMemoryLines } from "../src/features/play/call-voice-lines";
import moments from "../src/features/play/field-moment-packs.json" with { type: "json" };
import work from "../src/features/play/field-work-packs.json" with {type:"json"};
import { workLines, fieldMomentLines } from "../src/features/play/field-voice-lines";
import { fieldLines, createFieldVoiceLookup, fieldVoiceCache } from "../src/features/play/field-voice-cache";
import { createCallLeads, installedCallAudio, packedCallAudio, packedCallEnd, fitFieldTempo, fitFieldTempoDuringPlay, packedFieldAudio, primeCallPack } from "../src/features/play/field-voice-pack";
import { listeningLine } from "../src/features/play/creature-conversation";
import { wildzStreamingVoiceProfile } from "../src/lib/receiz/wildz-voice-lock";
import { createWorkerHarness } from "./support/pwa-worker-harness";

test("each voice bank contains the exact public script, with intact boundaries and model identity",()=>{
  const root="public/models/onnx-community/Kokoro-82M-v1.0-ONNX";
  const source=JSON.parse(readFileSync(root+"/wildz-manifest.json","utf8"));
  const dialogue=readFileSync("src/features/play/wilds-field-reaction.ts","utf8");
  assert.equal(manifest.payload,source.payloadId);
  assert.deepEqual(manifest.lines,Object.values(fieldLines).flat());
  assert.equal(new Set(manifest.lines).size,33);
  assert.deepEqual(moments.lines,fieldMomentLines);
  assert.equal(new Set([...manifest.lines,...moments.lines]).size,124);
  assert.deepEqual(bonds.lines,callBondLines);
  assert.deepEqual(calls.lines,callVoiceLines);
  assert.deepEqual(replies.lines,callReplyLines);
  assert.deepEqual(walkingReplies.lines,walkingReplyLines);
  assert.deepEqual(lessons.lines,trailLessonLines);
  assert.deepEqual(advice.lines,trailAdviceLines);
  assert.deepEqual(views.lines,trailViewLines);
  assert.deepEqual(memories.lines,trailMemoryLines);
  assert.deepEqual(followUps.lines,callFollowUpLines);
  assert.deepEqual(contextLines.lines,callContextLines);
  assert.deepEqual(introductions.lines,callIntroductionLines);
  assert.deepEqual(interestBank.lines,interestLines);
  assert.deepEqual(detailBank.lines,callDetailLines);
  assert.deepEqual(phrasingBank.lines,phrasingLines);
  assert.deepEqual(weatherBank.lines,weatherPhrases);
  assert.deepEqual(reflections.map(item=>item.place),interests.map(item=>item.place));
  assert.deepEqual(callDetails.map(item=>item.place),interests.map(item=>item.place));
  assert.deepEqual(addresses.lines,callAddressParts);
  verifyBank(addresses,false);
  assert.deepEqual(recallParts.lines,callRecallParts);
  verifyBank(recallParts,false);
  assert.deepEqual(work.lines,Object.values(workLines));
  verifyBank(work,false);
  const phrases=[bonds,calls,replies,walkingReplies,lessons,advice,views,memories,followUps,contextLines,introductions,interestBank,detailBank,phrasingBank,weatherBank].flatMap(bank=>bank.lines);
  assert.equal(new Set(phrases).size, phrases.length);
  for (const bank of [manifest,moments]) verifyBank(bank,true);
  for (const bank of [bonds,calls,replies,walkingReplies,lessons,advice,views,memories,followUps,contextLines,introductions,interestBank,detailBank,phrasingBank,weatherBank]) verifyBank(bank,false);

  function verifyBank(manifest: typeof moments, field:boolean) {
    assert.equal(manifest.payload,source.payloadId);
    if (field) for(const line of manifest.lines) assert.ok(dialogue.includes(JSON.stringify(line)),line);
    assert.equal(manifest.packs.length,6*manifest.groups);
    for(let group=0;group<manifest.groups;group++) for(const voice of ["af_heart","am_michael"]) {
      assert.deepEqual(manifest.packs.filter(p=>p.voice===voice && p.group===group).map(p=>p.share),[.05,.11,.17]);
    }
    for(const pack of manifest.packs) {
      const data=readFileSync("public"+pack.url);
      assert.equal(createHash("sha256").update(data).digest("hex"),pack.sha);
      assert.ok(pack.url.endsWith("/"+pack.sha.slice(0,20)+".bin"));
      assert.equal(pack.ends.length,manifest.lines.filter((_,i)=>i%manifest.groups===pack.group).length);
      assert.ok(data.length<300000);
      let offset=0;
      for(const end of pack.ends){
        assert.equal(data.toString("ascii",offset,offset+3),"ID3");
        assert.ok(end>offset+3000 && end<=data.length);
        offset=end;
      }
      assert.equal(offset,data.length);
    }
  }
});

test("an optional bank is fetched on first use and served locally on offline reopen",async()=>{
  const pack=moments.packs[0]!;
  const worker=createWorkerHarness({fetch:async request=>{
    assert.equal(new URL(request.url).pathname,pack.url);
    return new Response(readFileSync("public"+pack.url));
  }});
  for(let i=0;i<2;i++) {
    const result=await worker.dispatchFetch(new Request("https://wildz.quest"+pack.url));
    const bytes=await result.response!.arrayBuffer();
    assert.equal(createHash("sha256").update(new Uint8Array(bytes)).digest("hex"),pack.sha);
  }
  assert.equal(worker.fetchCalls.length,1);
});

test("first activation caches only local packs, ready offline without the large model",async()=>{
  let offline=false;
  const worker=createWorkerHarness({fetch:async request=>{
    if(offline) throw Error("offline");
    return new Response(new URL(request.url).pathname);
  }});
  await worker.dispatchMessage({type:"WILDZ_PREPARE_FIELD_VOICE"});
  offline=true;
  for(const {url} of manifest.packs){
    const response=(await worker.dispatchFetch(new Request("https://wildz.quest"+url))).response;
    assert.equal(await response?.text(),url);
  }
  assert.equal(worker.fetchCalls.length,manifest.packs.length);
});

test("exact phrases select the proof family, rejecting corruption, altered words and private text",async t=>{
  const before=Object.getOwnPropertyDescriptor(globalThis,"window");
  const original=globalThis.fetch;
  const paths:string[]=[];
  let invalid=true,decoded=0;
  const fake=Object.assign(new EventTarget(),{
    setTimeout, clearTimeout,
    OfflineAudioContext:class {
      async decodeAudioData(clip:ArrayBuffer) {
        decoded++;
        assert.equal(Buffer.from(clip).toString("ascii",0,3),"ID3");
        return {numberOfChannels:1,sampleRate:24000,length:24000,getChannelData:()=>new Float32Array(24000).fill(.1)};
      }
    }
  });
  Object.defineProperty(globalThis,"window",{value:fake,configurable:true});
  globalThis.fetch=async request=>{
    paths.push(String(request));
    const file=readFileSync("public"+String(request));
    if(invalid) file[100]=file[100]!^1;
    return new Response(file);
  };
  t.after(()=>{
    globalThis.fetch=original;
    if(before)Object.defineProperty(globalThis,"window",before);
    else Reflect.deleteProperty(globalThis,"window");
  });
  const a=wildzStreamingVoiceProfile("expression:0000000100000000");
  const b=wildzStreamingVoiceProfile("expression:0000000200000000");
  const text=fieldLines.join[0];
  for(const other of [text+" ","I'm glad you're back, Sam.","A cavern 24 m northeast. Want to peek?"]){
    assert.equal(await packedFieldAudio(a,"gentle",other),undefined);
  }
  assert.deepEqual(paths,[]);
  assert.equal(await packedFieldAudio(a,"gentle",text),undefined);
  assert.equal(decoded,0);
  invalid=false;
  const lookup=createFieldVoiceLookup();
  const long=fieldLines.shelter[0];
  const live=await lookup.take("id",a,"gentle",long,false);
  assert.ok(live?.cached?.samples.length);
  assert.ok(await packedFieldAudio(b,"gentle",text));
  assert.equal(decoded,2);
  const path=(phrase:string,voice:string)=>manifest.packs.find(p=>p.voice===voice &&
    p.share===.05 && p.group===manifest.lines.indexOf(phrase)%manifest.groups)!.url;
  assert.deepEqual(paths,[path(text,"af_heart"),path(long,"af_heart"),path(text,"am_michael")]);
  const memory="This is where we met. I remember you.";
  const named="This is where we met. I remember you, Ari.";
  assert.equal(await lookup.take("id",a,"gentle",named),undefined);
  assert.equal(await lookup.take("id",a,"gentle",memory+" "),undefined);
  assert.equal(fieldVoiceCache("id",a,"gentle",memory),undefined);
  assert.equal(paths.length,3);
  const saved=new Map<string,Response>();
  Object.assign(fake,{caches:{
    match:async(url:string)=>saved.get(url)?.clone(),
    open:async()=>({put:async(url:string,response:Response)=>{saved.set(url,response);}})
  }});
  let generated=0;
  lookup.prime("id",a,"gentle",memory,()=>generated++);
  const recalled=await lookup.take("id",a,"gentle",memory);
  assert.ok(recalled?.cached?.samples.length);
  assert.equal(recalled.cache,undefined);
  assert.equal(generated,0);
  assert.equal(paths.length,4);
  assert.ok(moments.packs.some(p=>p.url===paths.at(-1) && p.voice==="af_heart" &&
    p.group===moments.lines.indexOf(memory)%moments.groups));
  assert.equal(saved.size,1,"first uncontrolled launch keeps the checked public bytes");
  invalid=true;
  const win="Our first win! Did you see me?";
  assert.equal((await lookup.take("id",b,"gentle",win))?.cached,undefined);
  assert.equal(saved.size,1,"invalid audio must not be persisted");
  assert.ok((await lookup.take("id",a,"gentle",memory))?.cached,"reopen without a network read");
  assert.equal(paths.length,5);
  invalid=false;
  Object.assign(fake,{navigator:{serviceWorker:{controller:{}}}});
  assert.ok((await lookup.take("id",b,"gentle",win))?.cached?.samples.length);
  assert.equal(saved.size,1,"controlled requests leave persistence to the worker");

  const start = paths.length, beforeDecode = decoded;
  const line = listeningLine("snowstorm");
  primeCallPack(a,"gentle","private words");
  Object.assign(window.navigator,{connection:{saveData:true}});
  primeCallPack(a,"gentle",line);
  await Promise.resolve();
  assert.equal(paths.length,start);
  Object.assign(window.navigator,{connection:{saveData:false}});
  primeCallPack(a,"gentle",line);
  primeCallPack(a,"gentle",line);
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.equal(paths.length,start+1);
  assert.equal(decoded,beforeDecode);
  assert.equal(packedCallAudio(a,"gentle",line+" Again."),undefined);
  assert.ok((await packedCallAudio(a,"gentle",line))?.samples.length);
  assert.equal(paths.length,start+1);
  assert.equal(decoded,beforeDecode+1);
  assert.ok(calls.packs.some(pack=>pack.url===paths.at(-1) && pack.group===calls.lines.indexOf(line)%calls.groups));
  const lead="Let's drift for a moment.", follow="What do you see down here?";
  assert.equal(packedCallEnd(lead+" "+follow,0),lead.length);
  assert.equal(packedCallEnd(lead+" What do you see down here, Sam?",0),undefined);
  assert.equal(packedCallAudio(a,"gentle",follow+" Sam?"),undefined);
  const both = await Promise.all([lead,follow].map(text=>packedCallAudio(a,"gentle",text)));
  assert.ok(both.every(audio=>audio?.samples.length));
  assert.equal(paths.length,start+2,"paired reply shares one additional request");
  assert.ok(replies.packs.some(pack=>pack.url===paths.at(-1) && pack.voice==="af_heart" && pack.share===.05));
  let probes=0;
  Object.assign(fake,{caches:{match:async(url:string)=>{
    probes++;
    return new Response(readFileSync("public"+url));
  }}});
  const shared=await Promise.all([installedCallAudio(a,"gentle",line),packedCallAudio(a,"gentle",line)]);
  assert.equal(probes,1);
  assert.ok(shared[1]?.samples.length);
  assert.equal(paths.length,start+2);
  Object.assign(fake,{caches:{match:async()=>undefined}});
  await installedCallAudio(a,"gentle",lead);
  assert.equal(paths.length,start+2,"a probe cannot download on its own");
  const [,promoted]=await Promise.all([installedCallAudio(a,"gentle",lead),packedCallAudio(a,"gentle",lead)]);
  assert.ok(promoted?.samples.length);
  assert.equal(paths.length,start+3);

  // Simulate a slow Cache Storage write on first launch. A different
  // voice displaces the most recent pack while the first is still saving.
  let finish!: () => void;
  const saving = new Promise<void>(resolve => { finish = resolve; });
  let writes = 0;
  Object.assign(fake, { navigator: {}, caches: {
    match: async () => undefined,
    open: async () => ({put: () => { writes++; return saving; }})
  }});
  const beforeWrite = paths.length;
  try {
    assert.ok((await packedCallAudio(a,"gentle",line))?.samples.length);
    assert.ok((await packedCallAudio(b,"gentle",line))?.samples.length);
    assert.ok((await packedCallAudio(a,"gentle",line))?.samples.length);
    assert.equal(writes, 2);
    assert.equal(paths.length, beforeWrite + 2, "playback neither waits for storage nor redownloads the first pack");
  } finally {
    finish();
  }
  // Even a completed write can vanish in a private browser. Distinct
  // phrases in one public pack must still share its verified bytes.
  const leads = createCallLeads();
  const beforePrime = paths.length;
  const first = calls.lines[0], second = calls.lines[calls.groups];
  assert.ok(await leads.prime(a,"gentle",first));
  assert.ok(await leads.prime(a,"gentle",calls.lines[1]));
  assert.ok(await leads.prime(a,"gentle",second));
  assert.ok(await packedCallAudio(a,"gentle",calls.lines[2*calls.groups],false,undefined,leads));
  assert.equal(paths.length, beforePrime + 2);
  leads.clear();
  assert.ok(await leads.prime(a,"gentle",first));
  assert.equal(paths.length, beforePrime + 3);
});

test("temperament changes duration without shifting the voice fundamental",()=>{
  const input=Float32Array.from({length:48000},(_,i)=>Math.sin(2*Math.PI*200*i/24000));
  for(const rate of [.902,1,1.098]) {
    const fitted=fitFieldTempo(input,rate);
    assert.equal(fitted.length,Math.round(input.length/rate));
    let rises=0;
    for(let i=1;i<fitted.length;i++) if(fitted[i-1]!<=0 && fitted[i]!>0)rises++;
    assert.ok(Math.abs(24000*rises/fitted.length-200)<1);
    assert.ok(fitted.every(Number.isFinite));
  }
});

test("call packs match complete sentences only and keep mixed replies together",()=>{
  const prior=Object.getOwnPropertyDescriptor(globalThis,"window");
  try {
    Object.defineProperty(globalThis,"window",{configurable:true,value:{OfflineAudioContext:class {}}});
    for (const detail of callDetails) {
      for (const offer of callDetails) assert.equal(packedCallEnd(detail.storm+" "+offer.cover,0),detail.storm.length);
      assert.equal(packedCallEnd(detail.why+" "+detail.wait,0),detail.why.length);
    }
    for (const interest of interests) {
      const lead="I love "+interest.detail+".";
      assert.equal(packedCallEnd(lead+" "+interest.thought,0),lead.length);
      assert.equal(packedCallEnd(interest.thought+" "+interest.offer,0),interest.thought.length);
      for (const line of [interest.yes,interest.why]) assert.equal(packedCallEnd(line,0),line.length);
    }
    for(let month=0;month<KAI_MONTHS_PER_YEAR;month++){
      const {monthName,season}=trailCalendar(month*KAI_DAYS_PER_MONTH);
      const date="It's "+monthName+", "+season+" in the Wildz.";
      assert.equal(packedCallEnd(date+" What's your favorite part of "+season+"?",0),date.length);
      assert.equal(packedCallEnd(date+" Listen to the drops with me.",0),date.length);
    }
    for (const reply of ["Which way did we come from? I want to remember the route with you.",
      "I'd start on shore, above the waterline.", "I'm curious. What caught your eye out here?"]) {
      let at=0;
      while (at<reply.length) {
        const end=packedCallEnd(reply,at);
        assert.ok(end && end>at);
        at=end;
      }
      assert.equal(packedCallEnd(reply+" A new ending.",0),undefined);
    }
    const mixed="I remember the pass at sunset. Here's a little paw wave.";
    assert.equal(packedCallEnd(mixed,0),undefined);
    assert.equal(packedCallEnd(mixed,0,line=>line==="I remember the pass at sunset."),mixed.indexOf(".")+1);
    assert.equal(packedCallEnd(mixed.replace("sunset","dawn"),0,line=>line==="I remember the pass at sunset."),undefined);
    for (const beat of ["two quick taps","one slow tap","a little whistle","a soft hum"]) {
      for(const gesture of ["a flick of one ear","a little paw wave","a heart made with my tail","a little bow of my wings","one tiny hop","a proud little nod"]) {
        const first="How about a secret hello?", lead=first+" You give me "+beat+",";
        const text=lead+" and I'll answer with "+gesture+".";
        assert.equal(packedCallEnd(text,0),first.length);
        assert.equal(packedCallEnd(text,first.length),lead.length);
        assert.equal(packedCallEnd(text,lead.length),text.length);
        assert.equal(packedCallEnd(text.replace(beat,beat+" tomorrow"),0),undefined);
      }
    }
    const first=callVoiceLines[0]!, second=callVoiceLines[1]!;
    const reply=first+" "+second;
    assert.equal(packedCallEnd(reply,0),first.length);
    assert.equal(packedCallEnd(reply,first.length),reply.length);
    // Slow starts measured in the mobile gameplay soak. Use only complete
    // recordings chosen after the reply, including both weather endings.
    for (const sentence of ["I'm listening to the rhythm of the rain.", "I'm waiting for the wind to ease.",
      "The snow makes everything sound softer.", "I can barely see past the swirling snow.",
      "I could use a patch of shade.", "I feel the chill every time I breathe.",
      "I can relax a little under cover.", "Everything sounds different under the water."]) {
      for (const ending of ["Do you feel it too?", "Could we take a breather?"]) {
        const text = sentence + " " + ending;
        assert.equal(packedCallEnd(text,0),sentence.length);
        assert.equal(packedCallEnd(text,sentence.length),text.length);
      }
    }
    for (const line of ["I can hear you over the rain. Go on.", "Stay close. Can we talk under cover?",
      "I like listening to you in the snow. Tell me a little more.", "I'd like to rest a little. Will you stay close?",
      "Yes, I hear you. I'm right here."]) {
      assert.equal(packedCallEnd(line,0),line.length);
      assert.equal(packedCallEnd(line.replace(" ", " Ari, "),0),undefined);
    }
    const sound = "I want to know which of us can hear the faintest sound.";
    assert.equal(packedCallEnd(sound,0),sound.length);
    for (const text of ["I was wondering about your answer too. What do you think?",
      "Once we find enough timber, could we choose a spot together?",
      "Once we find enough stone, could we choose a spot together?",
      "I'm feeling good enough to keep going. How about you?", "I've got energy to spare. Want to see how fast I can go?"]) {
      assert.equal(packedCallEnd(text,0),text.length);
      assert.equal(packedCallEnd(text.replace("?",", Ari?"),0),undefined);
    }
    const opening="I'd put shelter first.";
    const tip=opening+" We need more timber, and I spotted some nearby.";
    assert.equal(packedCallEnd(tip,0),opening.length);
    assert.equal(packedCallEnd(tip,opening.length),tip.length);
    for(const home of new Set(creatureForms.map(form=>form.habitat))) {
      for(const lead of callFollowUpLines.slice(0,3)){
        const question=lead+" Do you mean here with you, or back in "+home+"?";
        assert.equal(packedCallEnd(question,0),lead.length);
        assert.equal(packedCallEnd(question,lead.length),question.length);
      }
    }
    assert.equal(packedCallEnd("You've got my attention. Do you mean here with you, or back in Ari's camp?",0),undefined);
    assert.equal(packedCallEnd(opening+" Can you help me, Ari?",0),undefined);
    for(const text of [first+"ly",first+" I can see you, Ari.",first.slice(0,-1)]) {
      assert.equal(packedCallEnd(text,0),undefined);
    }
  } finally {
    if(prior)Object.defineProperty(globalThis,"window",prior);
    else Reflect.deleteProperty(globalThis,"window");
  }
});

test("field and call tempo work can yield between windows without changing a single sample", async () => {
  const input = Float32Array.from({ length: 119963 }, (_,i) => Math.sin(i / 87) + Math.cos(i*i / 31));
  for (const rate of [.902,1,1.098]) {
    const expected = fitFieldTempo(input,rate);
    assert.deepEqual(await fitFieldTempoDuringPlay(input,rate),expected);
  }
});

test("a verified clip arriving during cold synthesis wins once and cancels only its own render",async t=>{
  const {firstCallAudio}=await import("../src/features/play/field-voice-pack");
  const prior=Object.getOwnPropertyDescriptor(globalThis,"window");
  Object.defineProperty(globalThis,"window",{value:{setTimeout},configurable:true});
  t.after(()=>{if(prior) Object.defineProperty(globalThis,"window",prior); else Reflect.deleteProperty(globalThis,"window");});
  const clip={samples:new Float32Array([.3]),sampleRate:24000};
  let calls=0,canceled=false;
  let deliver!:(audio:typeof clip)=>void;
  const late=new Promise<typeof clip>(resolve=>{deliver=resolve;});
  const result=await firstCallAudio(()=>late,signal=>{
    calls++;
    return new Promise((_,reject)=>{
      signal.addEventListener("abort",()=>{canceled=true;reject(Error("cancelled"));});
      deliver(clip);
    });
  },1);
  assert.equal(result,clip);
  assert.equal(calls,1);
  assert.ok(canceled);
  assert.equal(await firstCallAudio(()=>new Promise(()=>{}),async()=>clip,1),clip);
  assert.equal(await firstCallAudio(async()=>clip,async()=>assert.fail("unneeded render"),10),clip);
});

test("pagehide releases a pending public voice transfer and a reopened page can retry",async t=>{
  const prior=Object.getOwnPropertyDescriptor(globalThis,"window");
  const original=globalThis.fetch;
  const platform=Object.assign(new EventTarget(),{setTimeout,clearTimeout,
    OfflineAudioContext:class {
      async decodeAudioData(){
        return {numberOfChannels:1,sampleRate:24000,length:24000,getChannelData:()=>new Float32Array(24000).fill(.1)};
      }
    }});
  Object.defineProperty(globalThis,"window",{value:platform,configurable:true});
  t.after(()=>{
    globalThis.fetch=original;
    if(prior) Object.defineProperty(globalThis,"window",prior);
    else Reflect.deleteProperty(globalThis,"window");
  });
  const voice=wildzStreamingVoiceProfile("expression:0000000700000000");
  let transfer:AbortSignal|null|undefined;
  let notify!:()=>void;
  const started=new Promise<void>(resolve=>{notify=resolve;});
  globalThis.fetch=async(_,options)=>new Promise<Response>((_,reject)=>{
    transfer=options?.signal;
    transfer?.addEventListener("abort",()=>reject(Error("page closed")),{once:true});
    notify();
  });
  const line=callDetails[0].hear;
  const first=packedCallAudio(voice,"gentle",line);
  await started;
  platform.dispatchEvent(new Event("pagehide"));
  assert.equal(transfer?.aborted,true);
  assert.equal(await first,undefined);
  globalThis.fetch=async url=>new Response(readFileSync("public"+String(url)));
  assert.ok((await packedCallAudio(voice,"gentle",line))?.samples.length);
});

test("five opening clips share one tempo worker and a worker error preserves every sample", async () => {
  const prior = Object.getOwnPropertyDescriptor(globalThis, "Worker");
  const input = Float32Array.from({length: 27000}, (_, i) => Math.sin(i/52));
  let created = 0, closed = 0;
  class Tempo {
    constructor() { created++; }
    onmessage!: (event: {data: unknown}) => void;
    onmessageerror!: () => void;
    postMessage({id, samples, rate}: {id: number; samples: Float32Array<ArrayBuffer>; rate: number}) {
      queueMicrotask(() => {
        if (rate > 1) this.onmessageerror();
        else this.onmessage({data:{id,output:fitFieldTempo(samples,rate)}});
      });
    }
    terminate() { closed++; }
  }
  Object.defineProperty(globalThis,"Worker",{configurable:true,value:Tempo});
  try {
    const rates = [.98,.95,.96,.97,.99];
    const clips = await Promise.all(rates.map(rate => fitFieldTempoDuringPlay(input,rate)));
    for (const [i, rate] of rates.entries()) assert.deepEqual(clips[i], fitFieldTempo(input,rate));
    assert.equal(created,1);
    const failed = await Promise.all([1.02,1.04].map(rate=>fitFieldTempoDuringPlay(input,rate)));
    assert.deepEqual(failed[0],fitFieldTempo(input,1.02));
    assert.deepEqual(failed[1],fitFieldTempo(input,1.04));
    assert.equal(closed,1);
    assert.deepEqual(await fitFieldTempoDuringPlay(input,.96),fitFieldTempo(input,.96));
    assert.equal(created,1);
  } finally {
    if (prior) Object.defineProperty(globalThis,"Worker",prior);
    else Reflect.deleteProperty(globalThis,"Worker");
  }
});
