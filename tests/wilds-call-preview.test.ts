import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createConversationOpening, createVoicePhraseCache } from "../src/features/play/creature-voice-playback";
import { wildzStreamingVoiceProfile } from "../src/lib/receiz/wildz-voice-lock";

// The production decoder is shared across calls, including these two previews.
let decodes=0;
const platform={setTimeout,clearTimeout,
    caches:{match:async(url:string)=>new Response(readFileSync("public"+url))},
    OfflineAudioContext:class {
      async decodeAudioData(){
        const samples=new Float32Array(24000).fill(++decodes*.1);
        return {numberOfChannels:1,sampleRate:24000,length:24000,getChannelData:()=>samples};
      }
    }};

test("a revised call preview keeps the matching lead and replaces the ending entirely on device",async t=>{
  const before=Object.getOwnPropertyDescriptor(globalThis,"window");
  const original=globalThis.fetch;
  let network=0;
  const start=decodes;
  Object.defineProperty(globalThis,"window",{value:platform,configurable:true});
  globalThis.fetch=async()=>{network++;throw Error("offline");};
  t.after(()=>{
    globalThis.fetch=original;
    if(before)Object.defineProperty(globalThis,"window",before);
    else Reflect.deleteProperty(globalThis,"window");
  });
  const voice=wildzStreamingVoiceProfile("expression:0000000100000000");
  const lead="You've got my attention.";
  const old="Do you mean here with you, or back in Mint Grove?";
  const next="Do you mean here with you, or back in Spark Den?";
  const cache=createVoicePhraseCache(),opening=createConversationOpening(cache);
  const signal=new AbortController().signal;
  const fallback=async()=>assert.fail("a prepared clip should already be available");
  opening.prepare(lead+" "+old,voice,"gentle",fallback);
  opening.prepare(lead+" "+next,voice,"gentle",fallback);
  const take=opening.take(cache,signal);
  const audio=await Promise.all([lead,next].map(phrase=>take(phrase,voice,"gentle",signal,fallback)));
  assert.ok(audio.every(clip=>clip.samples.length>0));
  assert.equal(network,0);
  assert.equal(decodes-start,3);
  assert.equal(cache.has?.(JSON.stringify([voice.signature,"gentle",old])),false);
});

test("a cached first sentence does not prevent private preparation of the second",async t=>{
  const before=Object.getOwnPropertyDescriptor(globalThis,"window");
  const start=decodes;
  Object.defineProperty(globalThis,"window",{configurable:true,value:platform});
  t.after(()=>{if(before)Object.defineProperty(globalThis,"window",before);else Reflect.deleteProperty(globalThis,"window");});
  const voice=wildzStreamingVoiceProfile("expression:0000000100000000");
  const lead="You've got my attention.",next="Do you mean here with you, or back in Spark Den?";
  const cache=createVoicePhraseCache(),opening=createConversationOpening(cache);
  const signal=new AbortController().signal;
  const prior=await cache(lead,voice,"gentle",signal,async()=>({samples:new Float32Array([1]),sampleRate:24000}));
  const fallback=async()=>assert.fail("no additional synthesis");
  opening.prepare(lead+" "+next,voice,"gentle",fallback);
  const take=opening.take(cache,signal);
  assert.equal(await take(lead,voice,"gentle",signal,fallback),prior);
  assert.ok((await take(next,voice,"gentle",signal,fallback)).samples.length>0);
  assert.equal(decodes-start,1);
  const {addressAudio,callAddress}=await import("../src/features/play/field-voice-pack");
  assert.equal(callAddress("I'll call you Ari. Tomorrow."),undefined);
  assert.equal(callAddress("You're Ari. I know that one?"),undefined);
  const rendered:string[]=[];
  for(const text of ["I'll call you Ari.","You're Ari. I know that one!"]) {
    const {word,recall}=callAddress(text)!;
    assert.equal(word,"Ari.");
    opening.prepare(text,voice,"gentle",async line=>{rendered.push(line);return {samples:new Float32Array(12000).fill(.2),sampleRate:24000};});
    const dry=await opening.take(cache,signal)(word,voice,"gentle",signal,fallback);
    const assemble=await addressAudio(voice,"gentle",recall);
    assert.ok(assemble && assemble(dry)!.samples.length>dry.samples.length);
  }
  assert.deepEqual(rendered,["Ari."]);
});

test("a held opening lets one novel continuation begin before send without changing the spoken split",async()=>{
  const voice=wildzStreamingVoiceProfile("expression:0000000100000000");
  const lead="I remember the bend in the river below the old pine.";
  const ending="That little fox came back carrying a blue feather.";
  const cache=createVoicePhraseCache(), opening=createConversationOpening(cache);
  const signal=new AbortController().signal;
  const spoken=await cache(lead,voice,"gentle",signal,async()=>({samples:new Float32Array([1]),sampleRate:24000}));
  const novel={samples:new Float32Array([2]),sampleRate:24000};
  const requested:string[]=[];
  const render=async(line:string)=>{requested.push(line);return novel;};
  const reply=lead+" "+ending;
  opening.prepare(reply,voice,"gentle",render);
  opening.prepare(reply,voice,"gentle",render);
  assert.deepEqual(requested,[ending]);
  const play=opening.take(cache,signal);
  const missing=async()=>assert.fail("no repeated inference");
  assert.equal(await play(lead,voice,"gentle",signal,missing),spoken);
  assert.equal(await play(ending,voice,"gentle",signal,missing),novel);
  // A short opening that would be read as one breath must stay intact.
  const short="I see you.";
  await cache(short,voice,"gentle",signal,async()=>spoken);
  opening.prepare(short+" That fox came back.",voice,"gentle",render);
  assert.deepEqual(requested,[ending,short+" That fox came back."]);
  opening.clear();
});

test("a corrected name reuses only the installed greeting and keeps the final private word",async t=>{
  const before=Object.getOwnPropertyDescriptor(globalThis,"window");
  const original=globalThis.fetch;
  let network=0;
  globalThis.fetch=async()=>{network++;throw Error("offline");};
  Object.defineProperty(globalThis,"window",{configurable:true,value:platform});
  t.after(()=>{
    globalThis.fetch=original;
    if(before)Object.defineProperty(globalThis,"window",before);
    else Reflect.deleteProperty(globalThis,"window");
  });
  const voice=wildzStreamingVoiceProfile("expression:0000000100000000");
  const cache=createVoicePhraseCache(),opening=createConversationOpening(cache);
  const controller=new AbortController();
  const start=decodes;
  const render=async(line:string)=>({samples:new Float32Array([line==="Ari." ? 1 : 0]),sampleRate:24000});
  opening.prepare("I'll call you Anne.",voice,"gentle",render);
  opening.prepare("I'll call you Ari.",voice,"gentle",render);
  const take=opening.take(cache,controller.signal);
  const key=JSON.stringify([voice.signature,"gentle",false]);
  assert.ok(await take.preparedAddress?.(key));
  assert.equal(take.preparedAddress?.(key),undefined);
  const audio=await take("Ari.",voice,"gentle",controller.signal,async()=>assert.fail("duplicate render"));
  assert.equal(audio.samples[0],1);
  assert.equal(decodes-start,1);
  assert.equal(network,0);
  opening.prepare("I'll call you Ari.",voice,"gentle",render);
  const canceled=opening.take(cache,controller.signal);
  controller.abort();
  assert.equal(canceled.preparedAddress?.(key),undefined);
});

test("a fresh reply reuses whole field and held groups at real pauses with matching voice and mood",async t=>{
  const prior=Object.getOwnPropertyDescriptor(globalThis,"window");
  Object.defineProperty(globalThis,"window",{value:platform,configurable:true});
  t.after(()=>{
    if(prior)Object.defineProperty(globalThis,"window",prior);
    else Reflect.deleteProperty(globalThis,"window");
  });
  const {packedCallEnd,packedCallAudio}=await import("../src/features/play/field-voice-pack");
  const voice=wildzStreamingVoiceProfile("expression:0000000100000000");
  const signal=new AbortController().signal;
  const cache=createVoicePhraseCache(),opening=createConversationOpening(cache);
  const lead="There you are! I missed you.",tail="I saw Mira. Did you hear her?";
  const held={samples:new Float32Array(1200).fill(.1),sampleRate:24000};
  await cache(tail,voice,"gentle",signal,async()=>held);
  const has=(line:string)=>!!cache.has?.(JSON.stringify([voice.signature,"gentle",line]));
  const reply=lead+" "+tail;
  assert.equal(packedCallEnd(reply,0,has),lead.length);
  assert.equal(packedCallEnd(reply,lead.length,has),reply.length);
  assert.equal(packedCallEnd(reply,0,()=>false),undefined);
  assert.equal(packedCallEnd(reply.replace("her?","her."),0,has),undefined);
  assert.equal(packedCallEnd(reply.replace("Mira","Mia"),0,has),undefined);
  assert.equal(packedCallEnd("Dr. Mira is here.",0,()=>false),undefined);
  assert.equal(packedCallEnd("Dr. Mira is here.",0,line=>line==="Dr."||line==="Mira is here."),undefined);
  assert.equal(packedCallEnd("Oh, "+tail,0,line=>line==="Oh,"||has(line)),3);
  assert.equal(packedCallEnd("Oh, "+tail,0,line=>line==="Oh."||has(line)),undefined);
  let jobs=0;
  const fallback=async()=>{jobs++;return held;};
  opening.prepare(reply,voice,"gentle",fallback);
  const play=opening.take(cache,signal);
  assert.ok((await play(lead,voice,"gentle",signal,fallback)).samples.length>1200);
  assert.equal(await play(tail,voice,"gentle",signal,fallback),held);
  assert.equal(jobs,0);
  assert.ok(await packedCallAudio(voice,"gentle","A distress call. Can we help?"));
  opening.prepare(reply,voice,"bold",fallback);
  assert.equal(jobs,1);
  opening.clear();
});

test("quoted memories keep the entire reply together and render only the exact private words",async t=>{
  const before=Object.getOwnPropertyDescriptor(globalThis,"window");
  const original=globalThis.fetch;
  let requests=0;
  Object.defineProperty(globalThis,"window",{configurable:true,value:platform});
  globalThis.fetch=async()=>{requests++;throw Error("offline");};
  t.after(()=>{
    globalThis.fetch=original;
    if(before)Object.defineProperty(globalThis,"window",before);
    else Reflect.deleteProperty(globalThis,"window");
  });
  const {callAddress}=await import("../src/features/play/field-voice-pack");
  const {nextConversationPhraseEnd}=await import("../src/features/play/creature-voice-playback");
  const voice=wildzStreamingVoiceProfile("expression:0000000100000000");
  const words="What can you see around us?";
  const full=(quote:string)=>"I remember our last talk. You said “"+quote+"” and I have been turning it over in my thoughts.";
  const cache=createVoicePhraseCache(), opening=createConversationOpening(cache);
  const spoken:string[]=[];
  for(const partial of ["I remember our last talk.",full(words).split(" and I")[0],full(words).slice(0,-2)]) {
    assert.equal(nextConversationPhraseEnd(partial,0,false),0);
    assert.ok(nextConversationPhraseEnd(partial,0,true)>0);
  }
  const render=async (word:string)=>{
    spoken.push(word);
    return {samples:new Float32Array(12000).fill(.25),sampleRate:24000};
  };
  for (const line of [full(words),"You said, “"+words+"”",full("How are you feeling?")]) {
    assert.equal(nextConversationPhraseEnd(line,0,false),line.length);
    const {word,recall}=callAddress(line)!;
    const signal=new AbortController().signal;
    opening.prepare(line,voice,"gentle",render);
    const take=opening.take(cache,signal);
    const join=await take.preparedAddress?.(JSON.stringify([voice.signature,"gentle",recall]));
    assert.ok(join);
    const body=await take(word,voice,"gentle",signal,async()=>assert.fail("duplicate synthesis"));
    const assembled=join(body);
    assert.ok(assembled && assembled.samples.length>body.samples.length+12000);
    const middle=assembled.samples.indexOf(.25);
    assert.ok(middle>0);
    assert.equal(assembled.samples.lastIndexOf(.25)-middle+1,12000);
    if(recall==="lastTalk")assert.ok(assembled.samples.length>middle+12000+12000);
  }
  assert.deepEqual(spoken,[words,"How are you feeling?"]);
  assert.equal(requests,0);
  for(const changed of [full(""),full("Shhh"),full("Nested “quote”."),full("A".repeat(100)),full(words)+" More.",full(words).replace("our","my")])
    assert.equal(callAddress(changed),undefined);
});

test("an installed opening at a natural speech boundary leaves the worker for the novel ending",async t=>{
  const before=Object.getOwnPropertyDescriptor(globalThis,"window");
  Object.defineProperty(globalThis,"window",{value:platform,configurable:true});
  t.after(()=>{if(before)Object.defineProperty(globalThis,"window",before);else Reflect.deleteProperty(globalThis,"window");});
  const voice=wildzStreamingVoiceProfile("expression:0000000100000000");
  const lead="Even through the water, I can hear you.";
  const tail="A green one just landed on your pack.";
  const cache=createVoicePhraseCache(),opening=createConversationOpening(cache);
  const signal=new AbortController().signal;
  const novel={samples:new Float32Array([9]),sampleRate:24000};
  const requested:string[]=[];
  const prepare=(line:string)=>opening.prepare(lead+" "+line,voice,"gentle",async words=>{
    requested.push(words);
    return novel;
  });
  prepare("I spotted something blue on the bridge.");
  prepare(tail);
  const play=opening.take(cache,signal);
  const unexpected=async()=>assert.fail("no repeated inference after submission");
  const [first,second]=await Promise.all([lead,tail].map(line=>play(line,voice,"gentle",signal,unexpected)));
  assert.deepEqual(requested,[tail]);
  assert.ok(first!.samples.length>1200);
  assert.equal(second,novel);
});

test("an absent installed opening leaves the worker free to speak the first sentence offline", async t=>{
  const before=Object.getOwnPropertyDescriptor(globalThis,"window");
  const original=globalThis.fetch;
  let requests=0;
  globalThis.fetch=async()=>{requests++;throw Error("offline");};
  Object.defineProperty(globalThis,"window",{value:{...platform,caches:{match:async()=>undefined}},configurable:true});
  t.after(()=>{
    globalThis.fetch=original;
    if(before)Object.defineProperty(globalThis,"window",before);else Reflect.deleteProperty(globalThis,"window");
  });
  const voice=wildzStreamingVoiceProfile("expression:0000000200000000");
  const lead="What's your favorite part of autumn?";
  const tail="I saw a goldfinch outside the orchard.";
  const cache=createVoicePhraseCache(),opening=createConversationOpening(cache);
  const signal=new AbortController().signal;
  const spoken:string[]=[];
  const synthesize=async(words:string)=>{spoken.push(words);return {samples:new Float32Array([1]),sampleRate:24000};};
  opening.prepare(lead+" "+tail,voice,"gentle",synthesize);
  const play=opening.take(cache,signal);
  for(const line of [lead,tail])await play(line,voice,"gentle",signal,()=>synthesize(line));
  assert.equal(requests,0);
  assert.deepEqual(spoken,[lead,tail]);
});

test("only public call leads share a decode and only for the active voice and mood", async t=>{
  const before=Object.getOwnPropertyDescriptor(globalThis,"window");
  const connection={saveData:true,effectiveType:"4g"};
  Object.defineProperty(globalThis,"window",{configurable:true,value:{...platform,navigator:{connection}}});
  t.after(()=>{if(before)Object.defineProperty(globalThis,"window",before);else Reflect.deleteProperty(globalThis,"window");});
  const {packedCallAudio}=await import("../src/features/play/field-voice-pack");
  const voice=wildzStreamingVoiceProfile("expression:0000000100000000");
  const other=wildzStreamingVoiceProfile("expression:0000000200000000");
  const leads=createVoicePhraseCache().leads!;
  const lead="I can hear you just fine.";
  const start=decodes;
  assert.equal(leads.prime(voice,"gentle",lead),undefined);
  connection.saveData=false;
  connection.effectiveType="2g";
  assert.equal(leads.prime(voice,"gentle",lead),undefined);
  connection.effectiveType="4g";
  assert.equal(leads.prime(voice,"gentle",lead+" My secret name is Etta."),undefined);
  const reading=leads.prime(voice,"gentle",lead);
  assert.ok(reading);
  assert.equal(leads.prime(voice,"gentle",lead),reading);
  assert.equal(leads.get(other,"gentle",lead),undefined);
  assert.equal(leads.get(voice,"bold",lead),undefined);
  const played=await packedCallAudio(voice,"gentle",lead,false,async()=>assert.fail("unexpected inference"),leads);
  assert.ok(played);
  assert.equal(played,await reading);
  assert.equal(decodes-start,1);
  leads.clear();
  assert.equal(leads.get(voice,"gentle",lead),undefined);
});

test("early lead preparation is limited to a visible touch device with data available",t=>{
  const before=Object.getOwnPropertyDescriptor(globalThis,"window");
  const connection={saveData:false,effectiveType:"4g",downlink:8};
  const navigator={connection,maxTouchPoints:0};
  const document={hidden:false};
  let coarse=false;
  const matchMedia=(query:string)=>({matches:coarse && query==="(pointer: coarse)"});
  Object.defineProperty(globalThis,"window",{configurable:true,value:{...platform,navigator,document,matchMedia}});
  t.after(()=>{if(before)Object.defineProperty(globalThis,"window",before);else Reflect.deleteProperty(globalThis,"window");});
  const leads=createVoicePhraseCache().leads!;
  assert.equal(leads.canPrimeOnEntry(),false);
  coarse=true;
  assert.equal(leads.canPrimeOnEntry(),true);
  coarse=false;
  navigator.maxTouchPoints=5;
  assert.equal(leads.canPrimeOnEntry(),true);
  connection.saveData=true;
  assert.equal(leads.canPrimeOnEntry(),false);
  connection.saveData=false;
  connection.downlink=1;
  assert.equal(leads.canPrimeOnEntry(),false);
  connection.downlink=10;
  connection.effectiveType="3g";
  assert.equal(leads.canPrimeOnEntry(),false);
  connection.effectiveType="4g";
  document.hidden=true;
  assert.equal(leads.canPrimeOnEntry(),false);
});
