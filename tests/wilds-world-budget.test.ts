import test from "node:test";
import assert from "node:assert/strict";
import { worldModelBudget } from "../src/features/play/creature-mind-runtime";
import { pacedModelFetch } from "../src/features/play/creature-mind-network";
import { wildzStreamingVoiceProfile } from "../src/lib/receiz/wildz-voice-lock";
import { prepareLocalNeuralVoice, renderLocalNeuralVoice } from "../src/features/play/local-neural-voice";

test("optional inference waits for a stable world, tolerates brief spikes and yields on sustained pressure",()=>{
  const ok={tier:"high" as const,averageFrameMs:16.67,slowInWindow:1,frameWindow:Array(120).fill(16.67)};
  assert.equal(worldModelBudget({...ok,frameWindow:[]},false),false);
  assert.equal(worldModelBudget(ok,false),true);
  assert.equal(worldModelBudget({...ok,slowInWindow:15},false),false);
  assert.equal(worldModelBudget({...ok,slowInWindow:15},true),true);
  assert.equal(worldModelBudget({...ok,averageFrameMs:24},true),false);
  assert.equal(worldModelBudget({...ok,tier:"low"},true),false);
});
test("four concurrent cache misses only admit one active download and verification",async()=>{
  let active=0,peak=0;
  const fetchOne=pacedModelFetch(async()=>{
    peak=Math.max(++active,peak);
    await new Promise(resolve=>setTimeout(resolve,3));
    active--;
    return new Response("ok");
  },2);
  const cancel=new AbortController();
  const pending=Promise.allSettled([0,1,2,3].map(i=>fetchOne(i+".bin",i===2?{signal:cancel.signal}:{})));
  cancel.abort();
  assert.deepEqual((await pending).map(item=>item.status),["fulfilled","fulfilled","rejected","fulfilled"]);
  assert.equal(peak,1);
});
test("switching companion cancels only the old request and keeps one warm renderer",async()=>{
  const jobs:{type:string; id:number; text?:string}[]=[];
  const workers:Stub[]=[];
  class Stub extends EventTarget {
    constructor(){super();workers.push(this);}
    terminate(){assert.fail("an ordinary switch must not dispose the renderer");}
    postMessage(m:typeof jobs[number]){jobs.push(m);}
    reply(data:object){this.dispatchEvent(new MessageEvent("message",{data}));}
  }
  const keys=["window","Worker"];
  const originals=keys.map(key=>Object.getOwnPropertyDescriptor(globalThis,key));
  try{
    Object.defineProperty(globalThis,"window",{configurable:true,value:Object.assign(new EventTarget(),{setTimeout,clearTimeout})});
    Object.defineProperty(globalThis,"Worker",{configurable:true,value:Stub});
    prepareLocalNeuralVoice();
    workers[0]!.reply({type:"ready"});
    const ctrl=new AbortController();
    const old=renderLocalNeuralVoice("First",wildzStreamingVoiceProfile("expression:0123456789abcdef"),ctrl.signal);
    ctrl.abort();
    await assert.rejects(old,/canceled/);
    const current=renderLocalNeuralVoice("Next",wildzStreamingVoiceProfile("expression:789abcdef0123456"));
    const respond=(id:number,n:number)=>workers[0]!.reply({type:"rendered",id,samples:new Float32Array([n]).buffer,sampleRate:24000});
    respond(jobs[1]!.id,1);
    respond(jobs[3]!.id,2);
    assert.equal((await current).samples[0],2);
    assert.deepEqual(jobs.map(m=>m.type),["prepare","render","cancel","render"]);
    assert.equal(workers.length,1);
  }finally{
    keys.forEach((key,i)=>originals[i]?Object.defineProperty(globalThis,key,originals[i]!):Reflect.deleteProperty(globalThis,key));
  }
});
