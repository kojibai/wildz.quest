// After pnpm test, run with Node 24. Uses only the starter fixture, pinned
// CPU Kokoro and local game state. Simulates recognition and audio output.
import assert from "node:assert/strict";
import {mountPanelComponent} from "../.test-build/tests/support/panel-component-harness.js";
import {CreatureConsciousnessPanel} from "../.test-build/src/features/play/CreatureConsciousnessPanel.js";
import {startTrailCall} from "../.test-build/src/features/play/trail-voice.js";
import {createVoicePhraseCache} from "../.test-build/src/features/play/creature-voice-playback.js";
import {deriveKaiKlokMomentFromUPulse} from "../.test-build/src/features/play/kai-klok-moment.js";
import {projectCreatureBrain} from "../.test-build/src/features/play/creature-consciousness.js";
import {serializePlayState,restorePlayState,applyWildsInput,initialPlayState} from "../.test-build/src/features/play/game-state.js";
import {embedPortableCardInPng} from "../.test-build/src/features/play/card-export.js";
import {extractVerifiedWildzCards} from "../.test-build/src/lib/receiz/wildz-cross-platform-cards.js";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { env, Tensor, StyleTextToSpeech2Model, AutoTokenizer } from "@huggingface/transformers";
import { KokoroTTS } from "kokoro-js";
const model = "onnx-community/Kokoro-82M-v1.0-ONNX";
const root = "public/models/" + model;
const digest = data => createHash("sha256").update(data).digest("hex");
const source = JSON.parse(await readFile(root + "/wildz-manifest.json","utf8"));
for (const [file,sha] of Object.entries(source.files)) {
  if (digest(await readFile(root + "/" + file)) !== sha) throw Error(file);
}
env.allowRemoteModels = false;
env.localModelPath = process.cwd() + "/public/models/";
const renderer = new KokoroTTS(
  await StyleTextToSpeech2Model.from_pretrained(model,{dtype:"q8",device:"cpu",session_options:{intraOpNumThreads:2}}),
  await AutoTokenizer.from_pretrained(model)
);
const voices = ["af_heart","am_michael"];
const vectors = await Promise.all(voices.map(async name => new Float32Array(
  (await readFile(root + "/voices/" + name + ".bin")).slice().buffer)));
const questions=["Hello","How are you?","Can you hear me?","Can you hear me now?","Are you there?","Can you hear me?","How are you?","How are you?","Are you there?","What are you thinking about?","What do you think of this place?","why?","Tell me more","Can you hear me?","Do you want to play?","What is your name?","do you remember me?", "How are you feeling?", "I love you", "What should we do next?", "Are you there?"]
// Reuse only exact text, voice, blend and speed matches. The test measures
// delivery and recovery. Its accelerated output cannot predict phone latency.
const cache=new Map(), history=[], times=[];
let renders=0, played=0, failures=0,seconds=0,queue=Promise.resolve(),turn=0;
class WorkerBridge extends EventTarget {
  terminate(){}
  postMessage(r){
    const emit=data=>this.dispatchEvent(new MessageEvent("message",{data}));
    if(r.type==="prepare")return queueMicrotask(()=>emit({type:"ready",backend:"wasm"}));
    if(r.type!=="render")return;
    queue=queue.then(async()=>{
      if(renders++%37===0){failures++;emit({type:"render_failed",id:r.id});return;}
      const {voice,alternateShare,speed,text}=r;
      const key=JSON.stringify([voice,alternateShare,speed,text]);
      if(!cache.has(key)){
        const base=voices.indexOf(voice);
        assert.ok(base>=0,voice);
        renderer.generate_from_ids=async input=>{
          const offset=Math.min(Math.max(input.dims.at(-1)-2,0),509)*256;
          const style=Float32Array.from({length:256},(_,i)=>{
            const x=vectors[base][offset+i];
            return x+(vectors[1-base][offset+i]-x)*alternateShare;
          });
          const {waveform}=await renderer.model({input_ids:input,style:new Tensor("float32",style,[1,256]),
            speed:new Tensor("float32",new Float32Array([speed]),[1])});
          return waveform.data;
        };
        cache.set(key,(await renderer.generate(text)).slice());
      }
      emit({type:"rendered",id:r.id,sampleRate:24000,samples:cache.get(key).slice().buffer});
    }).catch(e=>{console.error(e);process.exit(1);});
  }
}
const node={connect(){},disconnect(){}};
const context=Object.assign(new EventTarget(),{
  state:"running",currentTime:0,destination:{},
  createAnalyser:()=>({...node,getByteTimeDomainData:b=>b.fill(128)}),
  createBiquadFilter:()=>({...node,frequency:{},Q:{},gain:{}}),
  createGain:()=>({...node,gain:{}}),
  createBuffer:(_,size,rate)=>{const samples=new Float32Array(size);return {duration:size/rate,getChannelData:()=>samples};},
  createBufferSource:()=>({...node,playbackRate:{},detune:{},stop(){},start(){
    assert.ok(this.buffer.getChannelData(0).some(v=>Math.abs(v)>.003));
    seconds+=this.buffer.duration;
    played++;setImmediate(()=>this.onended?.());
  }})
});
Object.assign(globalThis,{window:Object.assign(new EventTarget(),{setTimeout,clearTimeout}),
  Worker:WorkerBridge,document:Object.assign(new EventTarget(),{hidden:false}),
  requestAnimationFrame:()=>0,cancelAnimationFrame(){}});
Object.defineProperty(globalThis,"navigator",{value:{get onLine(){return turn%3!==0;},userAgent:"iPhone"},configurable:true});
globalThis.fetch=async()=>{if(turn%4===0)throw Error("offline");return turn%4===1?
  new Response("",{headers:{"content-type":"text/event-stream"}}):new Response("{}",{status:503});};
let state=structuredClone(initialPlayState),mic,delivery;
let listening=Promise.withResolvers();
class Recognition{
  start(){assert.ok(!mic);mic=this;listening.resolve();}
  stop(){mic=null;this.onend?.();}
  abort(){this.stop();}
}
const phrases=createVoicePhraseCache(), spoken=[];
const field={mini:false,resize(){},volume:1,voiceContext:()=>context,
  phrases(text,...args){spoken.push(text);return phrases(text,...args);},
  sensor:{current:()=>"snow"}};
const original="We named our hidden garden Moonfern.";
let panel=mountPanelComponent(CreatureConsciousnessPanel);
const owner=state.inventory[0].manifest.ownerReceizId;
function render(){
  const tree=panel.render({field,asset:state.inventory[0],ownerReceizId:owner,playerPosition:{x:0,z:0},
    kaiMoment:deriveKaiKlokMomentFromUPulse({uPulse:1000000+turn,authority:"local"}),
    onObserved(t){state=applyWildsInput(state,{type:"record-creature-observation",turn:t});history.push(t.digest);}});
  panel.flushEffects();
  return tree.props;
}
let panelView=render(), lastRenderCount=0;
const call=startTrailCall(Recognition,"en",{
  phase(phase){assert.notEqual(phase,"blocked");},
  preview(words,listening,settled){panelView.callPreview(words,listening,settled);},
  send(text){return delivery=panelView.callTurn(text);}
});
for(;turn<1000;turn++){
  const timeout=setTimeout(()=>assert.fail("Mic did not rearm on turn "+turn),3000);
  await listening.promise;
  clearTimeout(timeout);
  assert.equal(renders,lastRenderCount,"A previous turn started rendering again before mic rearm");
  // The last answer must recover the first words from just the exported
  // PNG. Drop the panel, its speculative audio and the old inventory.
  if(turn===999) {
    panel.unmount();
    const base=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=","base64");
    const pngBasis=embedPortableCardInPng(base,state.inventory[0]);
    const {assets}=extractVerifiedWildzCards({pngBasis,verifiedPortableSnapshot:null,restoredVaultFiles:[]});
    assert.equal(assets.length,1);
    assert.deepEqual(projectCreatureBrain(assets[0]).memory.observedTurns.map(t=>t.digest),history);
    state={...initialPlayState,inventory:[assets[0],...initialPlayState.inventory.slice(1)]};
    panel=mountPanelComponent(CreatureConsciousnessPanel);
    panelView=render();
    console.log({pngTurns:history.length,pngBytes:pngBasis.length});
  }
  const start=performance.now(),prior=played;
  const words=turn===0 ? original : turn===999 ? "What did I tell you about Moonfern?" : questions[turn%questions.length];
  spoken.length=0;
  field.mini=turn%4===1;
  if(turn%7===0){call.toggle();call.toggle();}
  listening=Promise.withResolvers();
  delivery=null;
  mic.onresult({results:[Object.assign([{transcript:words.slice(0,4)}],{isFinal:false})]});
  if(turn%50===0){
    const interim=turn%100===0 ? words : "Are we home yet?";
    mic.onresult({results:[Object.assign([{transcript:interim}],{isFinal:false})]});
    panelView=render();
    await new Promise(resolve=>setTimeout(resolve,185));
    assert.equal(played,prior,"An interim hypothesis played before submission");
    assert.equal(history.length,turn);
  }
  assert.equal(delivery,null);
  mic.onresult({results:[Object.assign([{transcript:words}],{isFinal:true})]});
  assert.ok(delivery);
  await delivery;
  const view=panelView=render();
  lastRenderCount=renders;
  assert.equal(view.error,"");
  assert.equal(view.exchange?.user,words);
  assert.ok(view.exchange.reply.trim());
  if(turn===999)assert.ok(view.exchange.reply.includes(original),view.exchange.reply);
  assert.equal(history.length,turn+1);
  assert.equal(projectCreatureBrain(state.inventory[0]).memory.observedTurns.at(-1)?.creatureText,view.exchange.reply);
  assert.ok(played>prior,"No audio on turn "+turn);
  assert.equal(spoken.join(" "),view.exchange.reply.trim().replace(/\s+/g," "),"Incomplete reply on turn "+turn);
  assert.equal(played-prior,spoken.length,"Missing audio buffer on turn "+turn);
  times.push(performance.now()-start);
  if(turn<3||(turn+1)%100===0)console.log({turn:turn+1,played,seconds,failures,unique:cache.size});
}
call.end();
assert.equal(mic,null);
panel.unmount();
const saved=serializePlayState(state);
const beforeRestore=performance.now();
const restored=restorePlayState(saved,owner);
assert.deepEqual(projectCreatureBrain(restored.inventory[0]).memory.observedTurns.map(t=>t.digest),history);
console.log({restored:history.length,restoreMs:performance.now()-beforeRestore,acceleratedP95Ms:times.sort((a,b)=>a-b)[949]});
