import assert from "node:assert/strict";
import test from "node:test";
import { createVoicePhraseCache, creatureVoiceBusy, prepareFieldOpening, speakFieldLine } from "../src/features/play/creature-voice-playback";
import { createFieldVoiceLookup, fieldLines, fieldVoiceCache } from "../src/features/play/field-voice-cache";
import { wildzStreamingVoiceProfile } from "../src/lib/receiz/wildz-voice-lock";

test("walking speech waits off the game loop for local neural audio and never falls back to the robot", async () => {
  const keys = ["window","document","Worker","requestAnimationFrame","cancelAnimationFrame"];
  const before = new Map(keys.map(key => [key,Object.getOwnPropertyDescriptor(globalThis,key)]));
  const platform = Object.assign(new EventTarget(), { setTimeout,clearTimeout });
  const engines: string[] = [];
  platform.addEventListener("wildz-creature-voice-latency", event => engines.push((event as CustomEvent).detail.engine));
  const requests: {type:string; id:number; text?:string}[] = [];
  const workers: WorkerStub[] = [];
  class WorkerStub extends EventTarget {
    constructor() { super(); workers.push(this); }
    postMessage(request: typeof requests[number]) { requests.push(request); }
    reply(data: object) { this.dispatchEvent(new MessageEvent("message",{data})); }
    terminate() {}
  }
  const node = {connect(){},disconnect(){}};
  const sources: {onended?:()=>void}[] = [];
  const context = Object.assign(new EventTarget(), {
    state:"running",currentTime:0,destination:{},
    createAnalyser:()=>({...node,getByteTimeDomainData:(bytes:Uint8Array)=>bytes.fill(128)}),
    createBiquadFilter:()=>({...node,frequency:{},Q:{},gain:{}}),
    createGain:()=>({...node,gain:{}}),
    createBuffer:(_channels:number,size:number,rate:number)=>({duration:size/rate,getChannelData:()=>new Float32Array(size)}),
    createBufferSource:()=>{
      const source = {...node,playbackRate:{},detune:{},start(){},stop(){},onended:undefined};
      sources.push(source);
      return source;
    }
  });
  const tick = () => new Promise<void>(resolve => setTimeout(resolve, 5));
  const profile = wildzStreamingVoiceProfile("expression:0123456789abcdef");
  const say = (text:string, expiresAt = performance.now()+5000) => {
    const controller = new AbortController();
    const caption = { end: expiresAt };
    speakFieldLine("held-leader",profile,text,{
      uPulse:1000000,birthMomentMs:1,fieldContext:context as unknown as AudioContext,
      onMouth:()=>{}
    },controller.signal,caption);
    return {controller,caption};
  };
  Object.defineProperties(globalThis,{
    window:{configurable:true,value:platform}, document:{configurable:true,value:{hidden:false}},
    Worker:{configurable:true,value:WorkerStub},requestAnimationFrame:{configurable:true,value:()=>1},
    cancelAnimationFrame:{configurable:true,value:()=>{}}
  });
  try {
    say("Stale.",0);
    context.state = "suspended";
    const locked = say("Locked.");
    await tick();
    assert.equal(workers.length,0);
    locked.controller.abort();
    context.state = "running";
    context.dispatchEvent(new Event("statechange"));
    const stored = new Map<string,Response>();
    Object.assign(platform,{caches:{open:async()=>({
      put:async(key:string,response:Response)=>stored.set(key,response),
      match:async(key:string)=>stored.get(key)?.clone(),
      keys:async()=>[...stored.keys()]
    })}});
    const words = fieldLines.light[0];
    await fieldVoiceCache("held-leader",profile,undefined,words)!.save({
      samples:new Float32Array(24000).fill(.2),sampleRate:24000
    });
    say(words).controller.abort();
    await tick();
    assert.equal(sources.length,0);
    context.state = "interrupted";
    const replay = say(words);
    await tick();
    assert.equal(sources.length,0);
    context.state = "running";
    context.dispatchEvent(new Event("statechange"));
    context.dispatchEvent(new Event("statechange"));
    for(let i=0;i<50&&!sources.length&&!requests.length;i++)await tick();
    assert.equal(workers.length,0,"exact stored field line plays before worker readiness");
    assert.equal(sources.length,1);
    assert.deepEqual(engines,["receiz-proof-neural-offline"]);
    assert.ok(replay.caption.end>performance.now()+8000);
    sources[0]!.onended!();
    await tick();
    assert.equal(creatureVoiceBusy(),false);
    engines.length=sources.length=0;
    const stale = say("Gone.");
    await tick();
    stale.controller.abort();
    const missing = say("Unavailable.");
    const originalEnd = missing.caption.end;
    await tick();
    assert.ok(missing.caption.end > originalEnd);
    workers[0]!.reply({type:"unavailable"});
    assert.equal(missing.caption.end,originalEnd);
    const {caption} = say("Welcome back!");
    const readingEnd = caption.end;
    await tick();
    assert.deepEqual(requests,[{type:"prepare"},{type:"prepare"}]);
    assert.ok(caption.end > readingEnd,"model startup can outlast the short reading window");
    assert.equal(creatureVoiceBusy(),false);
    assert.deepEqual(engines,[]);
    const worker = workers[0]!;
    context.state = "interrupted";
    worker.reply({type:"ready"});
    assert.equal(requests.length,2);
    context.state = "running";
    context.dispatchEvent(new Event("statechange"));
    await tick();
    assert.ok(caption.end > performance.now()+14000, "rendering can use the worker's full budget");
    assert.deepEqual(requests.slice(2).map(r=>r.text),["Welcome back!"]);
    worker.reply({type:"rendered",id:requests.at(-1)!.id,sampleRate:24000,samples:new Float32Array(24000).fill(.2).buffer});
    await tick();
    assert.deepEqual(engines,["receiz-proof-neural-offline"]);
    assert.ok(caption.end > readingEnd);
    sources[0]!.onended!();
    await tick();
    assert.equal(caption.end,readingEnd, "the longer guard doesn't linger after playback");
    assert.equal(creatureVoiceBusy(),false);
    say("Look up!");
    await tick();
    assert.equal(requests.at(-1)!.text,"Look up!");
    worker.reply({type:"render_failed",id:requests.at(-1)!.id});
    await tick();
    assert.equal(creatureVoiceBusy(),false);
    assert.equal(sources.length,1);
    assert.equal(workers.length,1);
    for (const finished of [false,true]) {
      const lookup = createFieldVoiceLookup();
      const phrases = createVoicePhraseCache();
      const text = finished ? "Hi Sam!" : "Hello Jay!";
      const count: number = requests.length;
      const prior: number = sources.length;
      prepareFieldOpening(lookup,"held-leader",profile,"gentle",text,phrases,()=>true);
      await tick();
      assert.equal(requests[count]?.text,text);
      assert.equal(creatureVoiceBusy(),false,"early rendering never reserves the speaker");
      const resolve = () => worker.reply({type:"rendered",id:requests[count]!.id,sampleRate:24000,
        samples:new Float32Array(24000).fill(.2).buffer});
      if (finished) resolve();
      await tick();
      assert.equal(sources.length,prior,"a preview cannot speak by itself");
      const start = performance.now();
      speakFieldLine("held-leader",profile,text,{
        uPulse:123,birthMomentMs:1,fieldContext:context as unknown as AudioContext,
        onMouth:()=>{},temperament:"gentle",phrases
      },new AbortController().signal,{end:start+4000},lookup);
      await tick();
      if (!finished) resolve();
      await tick();
      assert.equal(requests.length,count+1,"adopt the exact worker job once");
      assert.equal(sources.length,prior+1);
      assert.ok(performance.now()-start < 500);
      sources.at(-1)!.onended!();
      await tick();
    }
  } finally {
    for (const [key, descriptor] of before) {
      if (descriptor) Object.defineProperty(globalThis,key,descriptor);
      else Reflect.deleteProperty(globalThis,key);
    }
  }
});
