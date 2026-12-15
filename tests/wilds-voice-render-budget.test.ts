import assert from "node:assert/strict";
import test from "node:test";
import { localNeuralVoiceIdle, neuralRenderTimeoutMs, renderLocalNeuralVoice } from "../src/features/play/local-neural-voice";
import { wildzStreamingVoiceProfile } from "../src/lib/receiz/wildz-voice-lock";

test("a second novel phrase keeps its rendering time while the first owns the worker", async t => {
  t.mock.timers.enable({apis:["setTimeout"]});
  const platform=Object.assign(new EventTarget(),{setTimeout,clearTimeout});
  const jobs:number[]=[];
  let worker!: WorkerStub;
  let terminated = false;
  class WorkerStub extends EventTarget {
    constructor() { super(); worker=this; }
    postMessage({type,id}:{type:string;id:number}) { if (type==="render") jobs.push(id); }
    send(data:object) {this.dispatchEvent(new MessageEvent("message",{data}));}
    terminate() {terminated=true;}
  }
  for (const [key,value] of Object.entries({window:platform,document:{hidden:false},Worker:WorkerStub})) {
    const prior=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{configurable:true,value});
    t.after(()=>{if(prior)Object.defineProperty(globalThis,key,prior);else Reflect.deleteProperty(globalThis,key);});
  }
  const profile=wildzStreamingVoiceProfile("expression:0123456789abcdef");
  const speak=(text:string,signal?:AbortSignal)=>renderLocalNeuralVoice(text,profile,signal,"gentle",true);
  const end=(id:number)=>worker.send({type:"rendered",id,samples:new Float32Array([id]).buffer,sampleRate:24000});
  const first=speak("The wren sang eight times at the top of the mountain.");
  worker.send({type:"ready"});
  const next=speak("You were the one who spotted it near the crossing.");
  const both=Promise.all([first,next]);
  t.mock.timers.tick(8_000);
  end(jobs[0]!);
  t.mock.timers.tick(8_000);
  end(jobs[1]!);
  assert.deepEqual((await both).map(clip=>clip.samples[0]),jobs);
  assert.equal(terminated,false);
  assert.equal(localNeuralVoiceIdle(),true);

  // A cancelled ending cannot renew the deadline of a genuinely stuck lead.
  const stalled=assert.rejects(speak("No answer."), /voice_timeout/);
  const controller=new AbortController();
  const cancelled=assert.rejects(speak("Superseded.",controller.signal),/voice_canceled/);
  t.mock.timers.tick(neuralRenderTimeoutMs-1);
  controller.abort();
  t.mock.timers.tick(1);
  await Promise.all([stalled,cancelled]);
  assert.equal(terminated,true);
});
