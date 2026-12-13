import assert from "node:assert/strict";
import test from "node:test";
import { creatureVoiceBusy, speakFieldLine } from "../src/features/play/creature-voice-playback";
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
  const context = {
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
  };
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
    say("Locked.");
    await tick();
    assert.equal(workers.length,0);
    context.state = "running";
    const stale = say("Gone.");
    await tick();
    stale.controller.abort();
    const {caption} = say("Welcome back!");
    const readingEnd = caption.end;
    await tick();
    assert.deepEqual(requests,[{type:"prepare"}]);
    assert.equal(creatureVoiceBusy(),false);
    assert.deepEqual(engines,[]);
    const worker = workers[0]!;
    worker.reply({type:"ready"});
    await tick();
    assert.ok(caption.end > readingEnd, "starting inference keeps a short bubble alive");
    assert.deepEqual(requests.slice(1).map(r=>r.text),["Welcome back!"]);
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
  } finally {
    for (const [key, descriptor] of before) {
      if (descriptor) Object.defineProperty(globalThis,key,descriptor);
      else Reflect.deleteProperty(globalThis,key);
    }
  }
});
