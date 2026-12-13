import assert from "node:assert/strict";
import test from "node:test";
import { createFieldVoiceLookup, fieldLines, fieldVoiceCache } from "../src/features/play/field-voice-cache";
import { wildzStreamingVoiceProfile } from "../src/lib/receiz/wildz-voice-lock";

const speaker = wildzStreamingVoiceProfile("expression:0123456789abcdef");
const greeting = fieldLines.light[0];
const dry = {samples:new Float32Array(24000).fill(.2), sampleRate:24000};

test("only fixed public audio survives reopen, scoped to the exact asset and delivery",async context=>{
 const saved=Object.getOwnPropertyDescriptor(globalThis,"window");
 const entries = new Map<string,Response>();
 let opens=0;
 const cache = {
  match:async (url:string)=>entries.get(url)?.clone(),
  put:async (url:string,res:Response)=>{entries.set(url,res);},
  keys:async ()=>Array.from(entries.keys()),
  delete:async (url:string)=>entries.delete(url)
 };
 const platform = {caches:{open:async ()=>{opens++;return cache;}}};
 Object.defineProperty(globalThis,"window",{value:platform,configurable:true});
 context.after(()=>{if(saved)Object.defineProperty(globalThis,"window",saved);else Reflect.deleteProperty(globalThis,"window");});
 const forSpeaker = (text:string)=>fieldVoiceCache("card-A",speaker,"gentle",text);
 for (const text of ["I'm glad you're back, Ari.","Hey!","I remember Bri on Pine Hill.",greeting+" "]) {
  assert.equal(forSpeaker(text),undefined);
 }
 assert.equal(opens,0);
 const original=forSpeaker(greeting)!;
 assert.equal(await original.read(),undefined);
 await original.save(dry);
 const url=Array.from(entries.keys())[0]!;
 assert.match(url,/^\/__wildz\/field-audio\/[0-9a-f]{64}$/);
 const opening=createFieldVoiceLookup();
 let prepares=0;
 const prime=()=>opening.prime("card-A",speaker,"gentle",greeting,()=>prepares++);
 const before=opens;
 prime();
 prime();
 const hit=await opening.take("card-A",speaker,"gentle",greeting);
 assert.equal(opens,before+1);
 assert.equal(prepares,0);
 assert.deepEqual(hit?.cached,dry);
 prime();
 assert.equal((await opening.take("card-B",speaker,"gentle",greeting))?.cached,undefined);
 prime();
 assert.equal((await opening.take("card-A",speaker,"bold",greeting))?.cached,undefined);
 prime();
 assert.equal(await opening.take("card-A",speaker,"gentle","New line."),undefined);
 prime();
 opening.clear();
 assert.equal(prepares,0);
 const reopened=await forSpeaker(greeting)!.read();
 assert.deepEqual(reopened,dry);
 reopened!.samples[0]=0;
 assert.deepEqual(await original.read(),dry);
 assert.equal(await fieldVoiceCache("card-B",speaker,"gentle",greeting)!.read(),undefined);
 assert.equal(await fieldVoiceCache("card-A",speaker,"bold",greeting)!.read(),undefined);
 assert.equal(await fieldVoiceCache("card-A",wildzStreamingVoiceProfile("expression:0123456789abcde1"),"gentle",greeting)!.read(),undefined);
 assert.equal(await forSpeaker(fieldLines.light[1])!.read(),undefined);
 const stored=entries.get(url)!;
 entries.set(url,new Response(new Uint8Array(dry.samples.byteLength),{headers:stored.headers}));
 assert.equal(await original.read(),undefined);
 await original.save({...dry,sampleRate:16000});
 await original.save({...dry,samples:new Float32Array(96001)});
 assert.equal(await original.read(),undefined);
 await original.save({...dry,samples:new Float32Array([.2,NaN])});
 assert.equal(await original.read(),undefined);
 for(const text of Object.values(fieldLines).flat().slice(1,11))await forSpeaker(text)!.save(dry);
 assert.equal(entries.size,8);
 assert.equal(entries.has(url),false);
 platform.caches.open=async()=>{throw Error("private browsing")};
 assert.equal(await forSpeaker(greeting)!.read(),undefined);
 await forSpeaker(greeting)!.save(dry);
 platform.caches.open=()=>new Promise(()=>{});
 assert.equal(await forSpeaker(greeting)!.read(),undefined);
});
