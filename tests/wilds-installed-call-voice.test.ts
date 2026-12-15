import {test} from "node:test";
import assert from "node:assert/strict";
import {prepareInstalledCallVoice} from "../src/features/play/local-neural-voice";
import {voiceCache,voiceGraph} from "../src/features/play/local-voice-assets";

test("a call only primes the installed graph for an active session, without reading its body",async()=>{
  const previous = ["window","document","Worker"].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)] as const);
  const messages:unknown[]=[];
  class TestWorker extends EventTarget {
    postMessage(value:unknown) { messages.push(value); }
  }
  const page = Object.assign(new EventTarget(),{hidden:false});
  const win = new EventTarget();
  let active=true, installed=false, cancel=false;
  const probes:string[]=[];
  const storage = {
    has:async (name:string)=>installed && name===voiceCache,
    open:async (name:string)=>({keys:async (path:string)=>{
      probes.push(name+" "+path);
      if (cancel) active=false;
      return [path];
    }})
  };
  try {
    Object.defineProperties(globalThis,{window:{configurable:true,value:win},document:{configurable:true,value:page},
      Worker:{configurable:true,value:TestWorker}});
    const prime=()=>prepareInstalledCallVoice(()=>active);
    Object.defineProperty(win,"caches",{configurable:true,get(){throw Error("private");}});
    await prime();
    Object.defineProperty(win,"caches",{configurable:true,value:storage});
    await prime();
    installed=true;
    page.hidden=true;
    await prime();
    assert.equal(probes.length,0);
    page.hidden=false;
    cancel=true;
    await prime();
    assert.deepEqual(messages,[]);
    active=true;
    cancel=false;
    await Promise.all([prime(),prime()]);
    assert.deepEqual(messages,[{type:"prepare"}]);
    assert.ok(probes.every(p=>p===voiceCache+" "+voiceGraph));
  } finally {
    for (const [key,descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis,key,descriptor);
      else Reflect.deleteProperty(globalThis,key);
    }
  }
});
