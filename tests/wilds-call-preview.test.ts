import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createConversationOpening, createVoicePhraseCache } from "../src/features/play/creature-voice-playback";
import { wildzStreamingVoiceProfile } from "../src/lib/receiz/wildz-voice-lock";

test("a revised call preview keeps the matching lead and replaces the ending entirely on device",async t=>{
  const before=Object.getOwnPropertyDescriptor(globalThis,"window");
  const original=globalThis.fetch;
  let network=0,decodes=0;
  const platform={setTimeout,clearTimeout,
    caches:{match:async(url:string)=>new Response(readFileSync("public"+url))},
    OfflineAudioContext:class {
      async decodeAudioData(){
        const samples=new Float32Array(24000).fill(++decodes*.1);
        return {numberOfChannels:1,sampleRate:24000,length:24000,getChannelData:()=>samples};
      }
    }};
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
  assert.equal(decodes,3);
  assert.equal(cache.has?.(JSON.stringify([voice.signature,"gentle",old])),false);
});
