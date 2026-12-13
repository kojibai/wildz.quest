import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import manifest from "../src/features/play/field-voice-packs.json" with { type: "json" };
import { fieldLines, createFieldVoiceLookup } from "../src/features/play/field-voice-cache";
import { fitFieldTempo, packedFieldAudio } from "../src/features/play/field-voice-pack";
import { wildzStreamingVoiceProfile } from "../src/lib/receiz/wildz-voice-lock";
import { createWorkerHarness } from "./support/pwa-worker-harness";

test("each voice bank contains the exact public script, with intact boundaries and model identity",()=>{
  const root="public/models/onnx-community/Kokoro-82M-v1.0-ONNX";
  const source=JSON.parse(readFileSync(root+"/wildz-manifest.json","utf8"));
  const dialogue=readFileSync("src/features/play/wilds-field-reaction.ts","utf8");
  assert.equal(manifest.payload,source.payloadId);
  assert.deepEqual(manifest.lines,Object.values(fieldLines).flat());
  assert.equal(new Set(manifest.lines).size,33);
  for(const line of manifest.lines) assert.ok(dialogue.includes(JSON.stringify(line)),line);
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
