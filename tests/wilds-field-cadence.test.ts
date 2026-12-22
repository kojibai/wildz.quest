import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { paceConversationSpeech, shortenSpeechPauses, joinSpeech } from "../src/features/play/speech-cadence";
import { createFieldOpening, trimNeuralPadding } from "../src/features/play/creature-voice-playback";
import { type FieldVoiceAudio, addressLeadDelay, createFieldVoiceLookup, fieldVoiceCache } from "../src/features/play/field-voice-cache";
import { localVoiceAssets, primeVoiceGraph, voiceCache, voiceGraph, voiceModelId } from "../src/features/play/local-voice-assets";
import { fieldTrailParts, trailClips, trailPlaces } from "../src/features/play/field-trail-lines";
import trail from "../src/features/play/field-trail-packs.json" with {type:"json"};
import core from "../src/features/play/field-voice-packs.json" with {type:"json"};
import { wildzStreamingVoiceProfile } from "../src/lib/receiz/wildz-voice-lock";
import { wildsTrailDirection } from "../src/features/play/wilds-journey-discovery";

test("cap internal comma and sentence pauses at 45 and 75 ms without touching closures, soft consonants or cached audio",()=>{
  const input=new Float32Array(24000).fill(.15);
  input.fill(0,1100,2000).fill(.0001,3000,7200).fill(0,14000,20000);
  input[2999]=.004;
  input[7200]=-.004;
  const copy=input.slice();
  const output=shortenSpeechPauses(input,24000,"Listen, it's raining. Quick!");
  const afterComma=3000+45*24;
  assert.equal(output.length,3000+45*24+6800+75*24+4000);
  assert.deepEqual(output.slice(0,3000),input.slice(0,3000));
  assert.deepEqual(output.slice(afterComma,afterComma+6800),input.slice(7200,14000));
  assert.deepEqual(output.slice(-4000),input.slice(-4000));
  assert.deepEqual(input,copy);
  assert.equal(shortenSpeechPauses(input,24000,"Listen!"),input);
  const padded=new Float32Array(24000).fill(.1,6000,18000);
  for(const [phrase,ms] of [["Look,",30],["Listen!",45]] as const)
    assert.equal(trimNeuralPadding(padded,24000,phrase,.5).length,12000+ms*24);
  assert.equal(joinSpeech([{samples:padded,sampleRate:24000},{samples:padded,sampleRate:16000}],[20]),undefined);
});

test("all authored trail combinations including rounded edge distances use one intact bank per timbre",()=>{
  assert.equal(trail.payload,core.payload);
  assert.deepEqual(trail.lines,trailClips);
  assert.equal(trail.packs.length,6);
  for (const p of trail.packs) {
    const bytes=readFileSync("public"+p.url);
    assert.equal(createHash("sha256").update(bytes).digest("hex"),p.sha);
    assert.equal(p.ends.at(-1),bytes.length);
    assert.equal(p.ends.length,trailClips.length);
    for (const [i,end] of p.ends.entries()){
      const from=p.ends[i-1]??0;
      assert.equal(bytes.toString("ascii",from,from+3),"ID3");
      assert.ok(end>from+3000);
    }
  }
  for (let i=0;i<8;i++) for(let d=5;d<=32;d++){
    const a=i*Math.PI/4;
    const dir=wildsTrailDirection({x:0,z:0},{x:d*Math.sin(a),z:-d*Math.cos(a)});
    for(const place of trailPlaces) for(const offer of ["Want to peek?","Let's explore!"]){
      const parts=fieldTrailParts(place+" "+dir+". "+offer)!;
      assert.ok(parts.every(word=>trail.lines.includes(word)));
      assert.equal(parts.join(" ").replace(" meters "," m "),place+" "+dir+". "+offer);
    }
  }
  for(const line of ["A cave 5 m east. Want to peek?","A cave 33 m west. Let's explore!",
    "A cave 14 m up. Want to peek?","A reef right here. Want to peek, Ari?"]) assert.equal(fieldTrailParts(line),undefined);
});

test("a changing route only decodes the difference, and only the current name can complete a private line",async t=>{
  const prior=Object.getOwnPropertyDescriptor(globalThis,"window");
  const fetchBefore=globalThis.fetch;
  const paths:string[]=[], names:string[]=[];
  let decodes=0, clipLength=8000;
  const limits:number[]=[];
  Object.defineProperty(globalThis,"window",{configurable:true,value:{
    setTimeout(callback:()=>void,ms:number){limits.push(ms);return setTimeout(callback,ms);},
    OfflineAudioContext:class {
    async decodeAudioData(){
      decodes++;
      return {numberOfChannels:1,sampleRate:24000,length:clipLength,getChannelData:()=>new Float32Array(clipLength).fill(.1)};
    }
  }}});
  globalThis.fetch=async url=>{
    paths.push(String(url));
    return new Response(readFileSync("public"+String(url)));
  };
  t.after(()=>{
    globalThis.fetch=fetchBefore;
    if(prior) Object.defineProperty(globalThis,"window",prior);
    else Reflect.deleteProperty(globalThis,"window");
  });
  const profile=wildzStreamingVoiceProfile("expression:0000000100000000");
  const lookup=createFieldOpening(async (name,voice,mood,signal)=>{
    assert.equal(voice,profile);
    assert.equal(mood,"gentle");
    assert.equal(signal.aborted,false);
    names.push(name);
    return {samples:new Float32Array(8000).fill(.1),sampleRate:24000};
  },"Ari");
  const take=(text:string)=>lookup.take("leader",profile,"gentle",text,false,new AbortController().signal);
  for (const m of [14,15]){
    const line="A path in the trees "+m+" m west. Want to peek?";
    assert.ok((await take(line))?.cached);
    assert.equal(fieldVoiceCache("leader",profile,"gentle",line),undefined);
  }
  assert.equal(paths.length,1);
  assert.equal(decodes,5);
  const named="This is where we met. I remember you, Ari.";
  assert.equal(lookup.addressedBase(named),"This is where we met. I remember you.");
  assert.equal(lookup.addressedBase(named.replace("Ari","Rue")),undefined);
  assert.equal(await take(named.replace("Ari","Rue")),undefined);
  assert.equal(await take("Unlisted message, Ari."),undefined);
  assert.equal(fieldVoiceCache("leader",profile,"gentle",named),undefined);
  lookup.prime("leader",profile,"gentle",named,()=>assert.fail("duplicate inference"));
  assert.equal(limits.at(-1),2200);
  assert.deepEqual(names,["Ari."],"queue only the name before the public clip is available");
  const spoken: FieldVoiceAudio | undefined = await take(named);
  assert.ok(spoken?.cached);
  assert.equal(spoken.cache,undefined);
  assert.deepEqual(names,["Ari."]);
  assert.equal(spoken.ending,undefined,"a prepared name stays joined");
  const liveOnly=createFieldVoiceLookup({name:"Ari",render:async()=>suffixForLive});
  const suffixForLive={samples:new Float32Array(8000).fill(.1),sampleRate:24000};
  await liveOnly.take("leader",profile,"gentle",named,false,new AbortController().signal);
  assert.equal(limits.at(-1),250);
  clipLength=96000;
  const suffix={samples:new Float32Array(8000).fill(.12),sampleRate:24000};
  let finish!:(clip:typeof suffix)=>void;
  const pending=new Promise<typeof suffix>(resolve=>{ finish=resolve; });
  const cold=createFieldVoiceLookup({name:"Ari",render:(name,_voice,_mood,_signal,start)=>{
    names.push(name);
    start(9,1600);
    return pending;
  }});
  cold.prime("leader",profile,"gentle",named,()=>assert.fail("no full-line render"));
  const current: FieldVoiceAudio | undefined = await cold.take("leader",profile,"gentle",named,false,new AbortController().signal);
  assert.ok(current?.cached);
  assert.equal(current.ending?.words,"Ari.");
  assert.equal(current.cache,undefined);
  finish(suffix);
  assert.equal(await current.ending?.audio,suffix);
  assert.deepEqual(names,["Ari.","Ari."]);

  const {prepareFieldOpening,createVoicePhraseCache,creatureVoiceBusy}=await import("../src/features/play/creature-voice-playback");
  for (const changed of [true,false]) {
    let notify!:(signal:AbortSignal)=>void;
    const queued=new Promise<AbortSignal>(resolve=>{notify=resolve;});
    let jobs=0;
    const early=createFieldVoiceLookup({name:"Ari",render:async(word,_voice,_mood,signal)=>{
      jobs++;
      assert.equal(word,"Ari.");
      notify(signal);
      return suffix;
    }});
    prepareFieldOpening(early,"leader",profile,"gentle",named,createVoicePhraseCache(),()=>false);
    const preparation=await queued;
    assert.equal(creatureVoiceBusy(),false);
    const live=await early.take("leader",profile,"gentle",changed?named.replace("Ari","Rue"):named,false,new AbortController().signal);
    assert.equal(preparation.aborted,changed);
    assert.equal(!!live?.cached,!changed);
    assert.equal(jobs,1);
  }
  assert.equal(paths.length,2);
  assert.ok(paths.every(url=>/\/field\/[0-9a-f]{20}\.bin$/.test(url)));
});

test("a single short comma sentence renders in one pass without delaying partial streaming",async()=>{
  const {nextNeuralPhraseEnd}=await import("../src/features/play/creature-voice-playback");
  const line="If I sit right here, we both get warm.";
  assert.equal(nextNeuralPhraseEnd(line,0,false),line.length);
  assert.equal(nextNeuralPhraseEnd(line.slice(0,-1),0,false),line.indexOf(",")+2);
});

test("on first launch only the private suffix queues behind the original worker startup",async t=>{
  const {renderLocalNeuralVoice,localNeuralVoiceReady,localNeuralVoiceStarted}=await import("../src/features/play/local-neural-voice");
  const saved=["window","Worker"].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)] as const);
  const messages:{type:string;id:number;text?:string;reportStart?:boolean}[]=[];
  let instance!:PlayerWorker;
  class PlayerWorker extends EventTarget {
    constructor() { super(); instance=this; }
    postMessage(message:typeof messages[number]) { messages.push(message); }
    terminate() {}
  }
  Object.defineProperties(globalThis,{
    window:{configurable:true,value:Object.assign(new EventTarget(),{setTimeout,clearTimeout})},
    Worker:{configurable:true,value:PlayerWorker}
  });
  t.after(()=>{
    for(const [key,d] of saved) {
      if (d) Object.defineProperty(globalThis,key,d);
      else Reflect.deleteProperty(globalThis,key);
    }
  });
  const profile=wildzStreamingVoiceProfile("expression:0000000100000000");
  const life=new AbortController();
  assert.equal(localNeuralVoiceStarted(),false);
  assert.equal(messages.length,0,"checking preview eligibility cannot start a worker");
  const work=renderLocalNeuralVoice("Ari.",profile,life.signal,"gentle",true);
  assert.equal(localNeuralVoiceStarted(),true);
  assert.equal(localNeuralVoiceReady(),false);
  assert.deepEqual(messages.map(m=>[m.type,m.text]),[["prepare",undefined],["render","Ari."]]);
  const started:number[]=[];
  const other=renderLocalNeuralVoice("Rue.",profile,undefined,"gentle",true,(tokens,_startup,setupMs,textMs)=>{
    assert.equal(textMs,23);
    assert.equal(setupMs,560);
    started.push(tokens);
  });
  assert.equal(messages.filter(m=>m.type==="prepare").length,1);
  assert.equal(messages.at(-1)?.reportStart,true);
  const id=messages.at(-1)!.id;
  const receive=(data:object)=>instance.dispatchEvent(new MessageEvent("message",{data}));
  receive({type:"ready",setupMs:560});
  assert.equal(localNeuralVoiceStarted(),true);
  life.abort();
  await assert.rejects(work,/canceled/);
  receive({type:"rendering",id:messages[1]!.id,tokens:4});
  receive({type:"rendering",id,tokens:9,textMs:23});
  assert.deepEqual(started,[9]);
  receive({type:"rendered",id,samples:new Float32Array([.5]).buffer,sampleRate:24000});
  assert.equal((await other).samples[0],.5);
  receive({type:"rendering",id,tokens:9,textMs:23});
  assert.deepEqual(started,[9]);
});

test("only a short name on a responsive worker can overlap a long greeting",()=>{
  assert.equal(addressLeadDelay(18,1800,3,1),undefined);
  assert.equal(addressLeadDelay(9,3500,3,1),undefined);
  assert.equal(addressLeadDelay(9,1800,.7,1),undefined);
  assert.equal(addressLeadDelay(9,1800,4,1),0);
  const normal=addressLeadDelay(9,1800,2,1)!;
  assert.ok(normal>0 && normal<1000);
  assert.ok(addressLeadDelay(9,1800,2,1.1)!>normal);
  assert.ok(addressLeadDelay(9,1800,2,1,.92)!>normal);
  assert.ok(addressLeadDelay(12,1800,2,1)!>normal);
});

test("file transfer time alone cannot push a responsive worker past the overlap cutoff",()=>{
  const ready = addressLeadDelay(9,1600,2.1,1,1,560);
  assert.ok(ready !== undefined && ready <= 500);
  for (const load of [2999,3000,4070,5500]) {
    assert.equal(addressLeadDelay(9,load,2.1,1,1,560),ready);
  }
  assert.equal(addressLeadDelay(9,4000,2.1,1,1,NaN),undefined);
  assert.equal(addressLeadDelay(9,4000,2.1,1,1,0),undefined);
  assert.equal(addressLeadDelay(9,1600,2.1,1,1,950),undefined);
  assert.equal(addressLeadDelay(20,4000,2.1,1,1,560),undefined);
  assert.equal(addressLeadDelay(9,4000,1,1,1,560),undefined);
});

test("a parallel download does not inflate the name budget and busy text processing retains a margin",()=>{
  const quick=addressLeadDelay(9,3700,2,1,1,690,22)!;
  assert.ok(quick>=0 && quick<=500);
  assert.equal(addressLeadDelay(9,1500,2,1,1,690,22),quick);
  assert.ok(addressLeadDelay(9,1500,2,1,1,690,45)!>quick);
  assert.equal(addressLeadDelay(9,3700,2,1,1,860,22),undefined);
  assert.equal(addressLeadDelay(9,3700,2,1,1,690,NaN),addressLeadDelay(9,3700,2,1,1,690));
});

test("the loader reuses installed and previous model files without a second blocking copy",async()=>{
  const model = "/models/" + voiceModelId + "/onnx/model_quantized.onnx";
  const reads:string[]=[], writes:string[]=[];
  const held = new Map([[voiceCache,"installed"],["transformers-cache","legacy"]]);
  let finish!:()=>void;
  const pending=new Promise<void>(resolve=>{ finish=resolve; });
  const storage={
    async match(path:string, options:{cacheName:string}) {
      assert.equal(path,model);
      reads.push(options.cacheName);
      const body=held.get(options.cacheName);
      if(body) return new Response(body);
    },
    async open(name:string) {
      assert.equal(name,voiceCache);
      return {put(path:string) { writes.push(path); return pending; }};
    }
  } as unknown as CacheStorage;
  const cache=localVoiceAssets(storage,true);
  assert.equal(await (await cache.match(model))?.text(),"installed");
  assert.deepEqual(reads,[voiceCache]);
  held.delete(voiceCache);
  assert.equal(await (await cache.match(model))?.text(),"legacy");
  held.clear();
  assert.equal(await cache.match(model),undefined);
  await cache.put(model,new Response("controlled"));
  const first=localVoiceAssets(storage,false);
  await first.put(model+"?name=Ari",new Response("private"));
  await first.put(model,new Response("partial",{status:206}));
  assert.equal(await cache.match("https://example.org"+model),undefined);
  assert.deepEqual(writes,[]);
  await first.put(model,new Response("first open"));
  assert.deepEqual(writes,[model]);
  finish();
  const disabled=localVoiceAssets({match:async()=>{throw Error("disabled");}} as unknown as CacheStorage,false);
  assert.equal(await disabled.match(model),undefined);
});

test("worker starts one local graph transfer before library load and hands its response to the model once",async t=>{
  const original = globalThis.fetch;
  t.after(()=>{ globalThis.fetch = original; });
  const requests:string[] = [];
  let finish!:(response:Response)=>void;
  globalThis.fetch = (path,options) => {
    requests.push(String(path));
    assert.equal(options?.redirect,"error");
    assert.equal(options?.credentials,"omit");
    return new Promise(resolve=>{finish=resolve;});
  };
  for (const controlled of [false,true]) {
    const writes:Response[]=[];
    const storage={
      async match(){ return undefined; },
      async open(){ return {put(_path:string,response:Response){writes.push(response);}}; }
    } as unknown as CacheStorage;
    const loader=await primeVoiceGraph(localVoiceAssets(storage,controlled),controlled);
    assert.deepEqual(requests.splice(0),[voiceGraph]);
    assert.equal(await loader.match(voiceGraph+"?name=Sam"),undefined);
    const graph=loader.match(voiceGraph);
    const response=new Response("cpu graph");
    finish(response);
    assert.equal(await graph,response);
    assert.equal(await response.text(),"cpu graph");
    assert.equal(await loader.match(voiceGraph),undefined);
    assert.equal(requests.length,0);
    assert.equal(writes.length,controlled?0:1);
    if(!controlled) assert.equal(await writes[0]!.text(),"cpu graph");
  }
  for (const name of [voiceCache,"transformers-cache"]) {
    const storage={async match(_path:string,opt:{cacheName:string}){
      if(opt.cacheName===name) return new Response(name);
    }} as unknown as CacheStorage;
    const loader=await primeVoiceGraph(localVoiceAssets(storage,false),false);
    assert.equal(await (await loader.match(voiceGraph))?.text(),name);
    assert.equal(requests.length,0);
  }
  globalThis.fetch=async()=>new Response("partial",{status:206});
  const disabled={async match(){throw Error("blocked");}} as unknown as CacheStorage;
  const fallback=await primeVoiceGraph(localVoiceAssets(disabled,true),true);
  assert.equal(await fallback.match(voiceGraph),undefined,"the local loader can retry incomplete responses");
});

test("conversation keeps voiced words and short stops intact on both sides of noisy breaths",()=>{
  const input=new Float32Array(24000).fill(.14);
  input.fill(.0002,3600,8400).fill(.0002,15600,20400);
  for(const start of [3600,15600]) for(let i=start;i<start+4800;i+=960)input[i]=.009;
  const original=input.slice();
  const result=paceConversationSpeech(input,24000,"Come here, listen to the wind. Stay close.");
  assert.equal(result.length,24000-9600+(38+78)*24);
  assert.deepEqual(result.slice(0,3600),input.slice(0,3600));
  assert.deepEqual(result.slice(3600+38*24,10800+38*24),input.slice(8400,15600));
  assert.deepEqual(result.slice(-3600),input.slice(-3600));
  assert.deepEqual(input,original);
});

test("conversation edits write directly into the playback channel and preserve held audio", () => {
  const words = "Come here, listen to the wind. Stay close.";
  const input = Float32Array.from({length:72000}, (_,i) => Math.sin(i*.11)*.12);
  assert.equal(paceConversationSpeech(input,24000,words,()=>assert.fail("no edits")), input);
  input.fill(0,0,2400).fill(.0002,12000,18000).fill(.0003,36000,44000).fill(0,69000);
  const original = input.slice();
  const expected = paceConversationSpeech(input,24000,words);
  const channel = new Float32Array(expected.length).fill(NaN);
  let allocations = 0;
  const result = paceConversationSpeech(input,24000,words,length=>{
    assert.equal(length,channel.length);
    allocations++;
    return channel;
  });
  assert.equal(allocations,1);
  assert.equal(result,channel);
  assert.deepEqual(channel,expected);
  assert.deepEqual(input,original);
});

test("conversation handles unmarked stalls and edge padding without cutting short closures or soft sounds",()=>{
  const input=new Float32Array(24000).fill(.14);
  input.fill(0,1200,3120).fill(.005,3600,7200);
  assert.equal(paceConversationSpeech(input,24000,"The wind feels good."),input);
  input.fill(0,8400,16800);
  const result=paceConversationSpeech(input,24000,"The wind feels good.");
  assert.equal(result.length,24000-8400+60*24);
  assert.deepEqual(result.slice(0,8400),input.slice(0,8400));
  assert.deepEqual(result.slice(-7200),input.slice(-7200));
  const padded=new Float32Array(24000).fill(.12,6000,18000);
  assert.equal(paceConversationSpeech(padded,24000,"Stay close.").length,12000+(18+32)*24);
});

test("only the opening shortens a quiet lead, preserving the attack and later joins",()=>{
  const samples=new Float32Array(24000).fill(.1);
  samples.fill(.0001,0,1200);
  samples.fill(.005,1200,1500);
  const normal=paceConversationSpeech(samples,24000,"Softly.");
  const opening=paceConversationSpeech(samples,24000,"Softly.",undefined,true);
  assert.equal(normal,samples);
  assert.equal(opening.length,samples.length-1200+10*24);
  assert.deepEqual(opening.slice(10*24),samples.slice(1200));
});
