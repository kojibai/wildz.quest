import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createWildsAudioRuntime, DEFAULT_WILDS_AUDIO_SETTINGS, type WildsAudioContextLike } from '../src/features/play/wilds-audio';
import type { WildsEmbodiedSound } from '../src/features/play/wilds-embodied-audio';
const sound:WildsEmbodiedSound={assetId:'step-rock',gain:.2,pan:.7,playbackRate:1,group:'effects'};
function engine(){
 let contexts=0,fetches=0,stops=0,disconnects=0,volume=0,failStart=false;
 const sources:Array<{onended?:(()=>void)|null;loop?:boolean;stop:()=>void}>=[];
 const param={setValueAtTime(value:number){volume=value;},exponentialRampToValueAtTime(){}};
 const context:WildsAudioContextLike={currentTime:0,destination:{},resume:async()=>{},close:async()=>{},
  createOscillator:()=>({type:'sine',frequency:param,connect(){},disconnect(){},start(){},stop(){}}),
  createGain:()=>({gain:param,connect(){},disconnect(){disconnects++;}}),
  createBufferSource:()=>{const source={buffer:null,onended:null as (()=>void)|null,connect(){},disconnect(){disconnects++;},start(){if(failStart)throw Error('context interrupted');},stop(){stops++;}};sources.push(source);return source;},
  decodeAudioData:async()=>({}),
 };
 const runtime=createWildsAudioRuntime(()=>{contexts++;return context;},async()=>{fetches++;return {ok:true,arrayBuffer:async()=>new ArrayBuffer(1)};});
 return {runtime,sources,fail(){failStart=true;},metrics:()=>({contexts,fetches,stops,disconnects,volume})};
}
test('the sound layer creates no context or fetch until unlocked and skips undecoded audio',async()=>{
 const e=engine();assert.equal(e.runtime.playEmbodied(sound),false);await e.runtime.preload(['step-rock']);assert.equal(e.metrics().contexts,0);assert.equal(e.metrics().fetches,0);
 await e.runtime.unlock();assert.equal(e.runtime.playEmbodied(sound),false);
 await Promise.all([e.runtime.preload(['step-rock']),e.runtime.preload(['step-rock'])]);assert.equal(e.metrics().fetches,1);
 assert.equal(e.runtime.playEmbodied(sound),true);await e.runtime.destroy();
});
test('at most four optional voices play, ended voices release nodes, and mute stops them',async()=>{
 const e=engine();await e.runtime.unlock();await e.runtime.preload(['step-rock']);
 for(let i=0;i<4;i++)assert.equal(e.runtime.playEmbodied(sound),true);
 assert.equal(e.runtime.playEmbodied(sound),false);e.sources[0].onended?.();assert.equal(e.metrics().disconnects,2);
 assert.equal(e.runtime.playEmbodied(sound),true);e.runtime.setSettings({...DEFAULT_WILDS_AUDIO_SETTINGS,muted:true});
 assert.equal(e.metrics().stops,4);assert.equal(e.runtime.playEmbodied(sound),false);await e.runtime.destroy();assert.equal(e.metrics().stops,4);
});
test('volume controls affect an already sounding animal immediately',async()=>{
 const e=engine();await e.runtime.unlock();await e.runtime.preload(['step-rock']);e.runtime.playEmbodied(sound);
 e.runtime.setSettings({...DEFAULT_WILDS_AUDIO_SETTINGS,master:0});assert.equal(e.metrics().volume,0);await e.runtime.destroy();
});
test('an interrupted optional source never throws into gameplay and releases its voice',async()=>{
 const e=engine();await e.runtime.unlock();await e.runtime.preload(['step-rock']);e.fail();
 assert.equal(e.runtime.playEmbodied(sound),false);assert.equal(e.metrics().disconnects,2);await e.runtime.destroy();
});
test('airflow reuses one looping voice, shares the four-voice cap, fades on landing, and stops on mute',async()=>{
 const e=engine(),runtime=e.runtime;
 const wind:WildsEmbodiedSound={assetId:'flight-wind',gain:.08,pan:0,playbackRate:1,group:'ambience'};
 assert.equal(runtime.setEmbodiedAirflow(wind),false);assert.equal(e.metrics().contexts,0);
 await runtime.unlock();assert.equal(runtime.setEmbodiedAirflow(wind),false);
 await runtime.preload(['flight-wind','step-rock']);
 assert.equal(runtime.setEmbodiedAirflow(wind),true);
 for(let tick=0;tick<80;tick++)assert.equal(runtime.setEmbodiedAirflow({...wind,gain:.06+tick*.0003}),true);
 assert.equal(e.sources.length,1);assert.equal(e.sources[0].loop,true);
 for(let i=0;i<3;i++)assert.equal(runtime.playEmbodied(sound),true);
 assert.equal(runtime.playEmbodied(sound),false);
 assert.equal(runtime.setEmbodiedAirflow(null),true);assert.equal(e.metrics().stops,1);
 e.sources[0].onended?.();assert.equal(e.metrics().disconnects,2);
 assert.equal(runtime.setEmbodiedAirflow(wind),true);
 runtime.setSettings({...DEFAULT_WILDS_AUDIO_SETTINGS,muted:true});
 assert.equal(e.metrics().stops,5);assert.equal(runtime.setEmbodiedAirflow(wind),false);
 await runtime.destroy();assert.equal(e.metrics().stops,5);
});

test("a blocked automatic resume cannot consume the next gesture, and a running context stays put",async()=>{
 let state="suspended",calls=0,resolve!:()=>void;
 const context={get state(){return state;},async resume(){if(++calls===1)await new Promise<void>(done=>resolve=done);else state="running";},async close(){}};
 const runtime=createWildsAudioRuntime(()=>context as unknown as import("../src/features/play/wilds-audio").WildsAudioContextLike);
 const blocked=runtime.unlock();
 assert.equal(runtime.isRunning(),false);
 await runtime.unlock();
 assert.equal(runtime.isRunning(),true);
 resolve();await blocked;await runtime.unlock();
 assert.equal(calls,2);
 state="interrupted";assert.equal(runtime.isRunning(),false);
 await runtime.unlock();assert.equal(calls,3);
 await runtime.destroy();assert.equal(runtime.isRunning(),false);
});

test('harvest contact stays audible at the four-voice cap without extra decodes or delayed hits', async () => {
  const { harvestRecordings, harvestSound } = await import('../src/features/play/wilds-work-presentation');
  const e = engine();
  await e.runtime.unlock();
  for (const kind of ['stone', 'timber', 'hay'] as const) {
    const assets = harvestRecordings[kind];
    await Promise.all([e.runtime.preload(assets), e.runtime.preload(assets)]);
    for (let i = 0; i < 4; i++) assert.ok(e.runtime.playEmbodied(sound));
    const before = e.metrics().stops;
    assert.ok(e.runtime.playEmbodied(harvestSound(kind, 0)));
    assert.ok(e.runtime.playEmbodied(harvestSound(kind, 1)));
    assert.equal(e.metrics().stops, before + 2);
    assert.equal(e.runtime.playEmbodied(sound), false);
    e.runtime.stopEmbodied();
    assert.equal(e.metrics().stops, before + 6);
  }
  assert.equal(e.metrics().fetches, 6);
  e.runtime.setSettings({...DEFAULT_WILDS_AUDIO_SETTINGS, muted: true});
  assert.equal(e.runtime.playEmbodied(harvestSound('hay', 0)), false);
  await e.runtime.destroy();
});
