import assert from "node:assert/strict";
import test from "node:test";
import { createConversationOpening, carryCreatureVoice, currentCreatureSpeech, beginCreatureVoiceStream, createVoicePhraseCache, creatureVoiceBusy, prepareFieldOpening, speakFieldLine } from "../src/features/play/creature-voice-playback";
import { createFieldVoiceLookup, fieldLines, fieldVoiceCache } from "../src/features/play/field-voice-cache";
import { wildzStreamingVoiceProfile } from "../src/lib/receiz/wildz-voice-lock";
import { KAI_BREATH_INHALE_SHARE, KAI_PULSE_DURATION_MS } from "../src/features/play/kai-klok-moment";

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
  const starts:number[]=[];
  let animate: () => void = () => {};
  const location = {distance:1,pan:-.25};
  const param = () => ({ value:0, setTargetAtTime(v:number){this.value=v;} });
  const gain = param(), pan = param();
  let spatialOutputs = 0;
  const sources: {onended?:(()=>void) | null; buffer?:AudioBuffer}[] = [];
  const context = Object.assign(new EventTarget(), {
    state:"running",currentTime:0,sampleRate:48_000,destination:{},
    createAnalyser:()=>({...node,getByteTimeDomainData:(bytes:Uint8Array)=>bytes.fill(128)}),
    createBiquadFilter:()=>({...node,frequency:{},Q:{},gain:{}}),
    createGain:()=>({...node,gain}),
    createStereoPanner:()=>({pan,connect(){spatialOutputs++;},disconnect(){spatialOutputs--;}}),
    createBuffer:(_channels:number,size:number,rate:number)=>{
      const channel = new Float32Array(size);
      return {duration:size/rate,getChannelData:()=>channel};
    },
    createBufferSource:()=>{
      const source = {...node,playbackRate:{},detune:{},start(at:number){starts.push(at);},stop(){},onended:undefined};
      sources.push(source);
      return source;
    }
  });
  const tick = () => new Promise<void>(resolve => setTimeout(resolve, 5));
  const profile = wildzStreamingVoiceProfile("expression:0123456789abcdef");
  const say = (text:string, expiresAt = performance.now()+5000) => {
    const controller = new AbortController();
    const caption: { end:number; audioEndedAt?:number } = { end: expiresAt };
    speakFieldLine("held-leader",profile,text,{
      uPulse:1000000,birthMomentMs:1,fieldContext:context as unknown as AudioContext,
      fieldPosition: out => Object.assign(out,location),
      onMouth:()=>{}
    },controller.signal,caption);
    return {controller,caption};
  };
  Object.defineProperties(globalThis,{
    window:{configurable:true,value:platform}, document:{configurable:true,value:{hidden:false}},
    Worker:{configurable:true,value:WorkerStub},requestAnimationFrame:{configurable:true,value:(fn:()=>void)=>{animate=fn;return 1;}},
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
    assert.equal(replay.caption.audioEndedAt,undefined);
    assert.equal(spatialOutputs,1);
    assert.equal(pan.value,-.25);
    const near = gain.value;
    assert.ok(Math.abs(near / Math.SQRT2 - .56 * profile.volume) < 1e-6);
    location.distance=7;
    location.pan=.32;
    context.currentTime += .1;
    animate();
    assert.equal(pan.value,.32);
    assert.ok(gain.value < near && gain.value > near * .6);
    context.currentTime=0;
    sources[0]!.onended!();
    await tick();
    assert.equal(creatureVoiceBusy(),false);
    assert.equal(spatialOutputs,0);
    const endedAt = Number(replay.caption.audioEndedAt);
    assert.ok(endedAt > 0 && endedAt <= performance.now());
    assert.ok(replay.caption.end > endedAt);
    engines.length=starts.length=sources.length=0;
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
    {
      const lookup = createFieldVoiceLookup(), phrases = createVoicePhraseCache();
      const text = "Look up there! The little ones are trying to catch snowflakes on their noses.";
      const count: number = requests.length, prior: number = sources.length;
      prepareFieldOpening(lookup,"held-leader",profile,"gentle",text,phrases,()=>true,8000);
      await tick();
      assert.equal(requests[count]?.text,"Look up there!");
      const finish = (index:number) => worker.reply({type:"rendered",id:requests[index]!.id,
        sampleRate:24000,samples:new Float32Array(24000).fill(.2).buffer});
      finish(count);
      await tick();
      assert.equal(requests[count+1]?.text,text.slice(15));
      assert.equal(sources.length,prior);
      speakFieldLine("held-leader",profile,text,{
        uPulse:123,birthMomentMs:1,fieldContext:context as unknown as AudioContext,
        onMouth:()=>{},temperament:"gentle",phrases
      },new AbortController().signal,{end:performance.now()+4000},lookup);
      await tick();
      finish(count+1);
      await tick();
      sources[prior]!.onended!();
      await tick();
      sources[prior+1]!.onended!();
      await tick();
      assert.equal(requests.length,count+2);
      assert.equal(creatureVoiceBusy(),false);
    }
    // The grace applies only to an active exact match. Cancelling before
    // a late result returns must leave the audio graph and speaker free.
    {
      const text = "This is where we met. I remember you, Ari.";
      const lookup = createFieldVoiceLookup({name:"Ari",render:async()=>assert.fail("unexpected render")});
      const controller = new AbortController();
      const end = performance.now() + 3500;
      const caption = {end};
      const prior: number = sources.length;
      const clip = {samples:new Float32Array(24000).fill(.2), sampleRate:24000};
      let deliver!: () => void;
      const pending = new Promise<{text:string;cached:typeof clip}>(resolve=>{
        deliver = () => resolve({text,cached:clip});
      });
      speakFieldLine("held-leader",profile,text,{
        uPulse:123,birthMomentMs:1,fieldContext:context as unknown as AudioContext,onMouth:()=>{}
      },controller.signal,caption,{...lookup,take:()=>pending});
      await tick();
      assert.equal(caption.end,end+1500);
      assert.equal(creatureVoiceBusy(),false);
      controller.abort();
      deliver();
      await tick();
      assert.equal(sources.length,prior);
    }
    // Simulate a name arriving after its public lead starts. A cancelled
    // greeting must not speak the name even if its queued job finishes.
    for (const stop of [false,true]) {
      const prior: number = sources.length;
      const count: number = requests.length;
      const text="This is where we met. I remember you, Ari.";
      const controller=new AbortController();
      const clip={samples:new Float32Array(48000).fill(.2),sampleRate:24000};
      let complete!:(part:typeof clip)=>void;
      const ending=new Promise<typeof clip>(resolve=>{ complete=resolve; });
      const stream=beginCreatureVoiceStream("held-leader",profile,{
        uPulse:123,birthMomentMs:1,fieldContext:context as unknown as AudioContext,
        fieldAudio:{text,cached:clip,ending:{words:"Ari.",audio:ending}},
        onMouth:()=>{}
      },controller.signal);
      stream.pushText(text);
      stream.finish();
      await tick();
      assert.equal(sources.length,prior+1);
      assert.equal(creatureVoiceBusy(),true);
      if (stop) controller.abort();
      complete(clip);
      await tick();
      assert.equal(requests.length,count,"no duplicate render for a prepared name");
      assert.equal(sources.length,prior+(stop?1:2));
      if (!stop) {
        assert.ok(starts[prior+1]! > starts[prior]!+1);
        sources[prior]!.onended!();
        assert.equal(creatureVoiceBusy(),true);
        sources[prior+1]!.onended!();
      }
      assert.equal(await stream.completed,!stop);
      assert.equal(sources[prior]!.onended, null, "release the field callback on completion or cancellation");
      if (!stop) assert.equal(sources[prior+1]!.onended, null);
      assert.equal(creatureVoiceBusy(),false);
    }

    // Enter chat during a walking line, before field cleanup aborts its signal.
    const phrases=createVoicePhraseCache();
    const clip={samples:new Float32Array(24000).fill(.1),sampleRate:24000};
    let resumes=0;
    Object.assign(context,{async resume(){
      resumes++;
      context.state="running";
      context.dispatchEvent(new Event("statechange"));
    }});
    for (const mode of ["carry","swap","call"]) {
      const prior:number=sources.length;
      const controller=new AbortController();
      const text="Still here.";
      if (mode==="call") context.state="suspended";
      const stream=beginCreatureVoiceStream("held-leader",profile,{
        uPulse:123,birthMomentMs:1,fieldContext:context as unknown as AudioContext,
        fieldAudio:{text,cached:clip},phrases,conversation:mode==="call",
        onMouth:mode==="call" ? undefined : ()=>{}
      },controller.signal);
      stream.pushText(text);
      stream.finish();
      await tick();
      assert.equal(sources.length,prior+1);
      assert.equal(currentCreatureSpeech("other"),undefined);
      assert.equal(currentCreatureSpeech("held-leader"),stream.completed);
      if (mode!=="call") {
        carryCreatureVoice("held-leader",mode==="carry" ? phrases : createVoicePhraseCache());
        controller.abort();
      }
      if (mode!=="swap") {
        assert.equal(creatureVoiceBusy(),true);
        context.state="interrupted";
        context.dispatchEvent(new Event("statechange"));
        await tick();
        assert.equal(context.state,"running");
        sources[prior]!.onended!();
      }
      assert.equal(await stream.completed,mode!=="swap");
      assert.equal(creatureVoiceBusy(),false);
      assert.equal(sources.length,prior+1);
    }
    assert.equal(resumes,3);
    // Verify the live playback envelope across both Kai breath boundaries.
    {
      const text="The forest feels so still.", uPulse=616_000, sampleRate=24_000;
      const samples=new Float32Array(sampleRate*6).fill(.5);
      const stream=beginCreatureVoiceStream("held-leader",profile,{
        uPulse,birthMomentMs:1,fieldContext:context as unknown as AudioContext,
        fieldAudio:{text,cached:{samples,sampleRate}},conversation:true
      },new AbortController().signal);
      stream.pushText(text);
      stream.finish();
      await tick();
      const source=sources.at(-1)!;
      const audio=source.buffer!.getChannelData(0);
      const presence=.985+((uPulse^profile.seed)>>>0)%31/1000;
      const share=KAI_BREATH_INHALE_SHARE;
      assert.equal(audio.length,samples.length);
      for(let i=0;i<audio.length;i++) {
        const phase=(uPulse/1_000_000+i/sampleRate/(KAI_PULSE_DURATION_MS/1000))%1;
        const breath=phase<share ? .94+.06*Math.sin(phase/share*Math.PI/2)
          : 1-.06*Math.sin((phase-share)/(1-share)*Math.PI/2);
        const fade=Math.min(i,audio.length-i-1,192)/192;
        assert.ok(Math.abs(audio[i]!-.5*breath*presence*fade)<1e-7);
      }
      assert.ok(samples.every(value=>value===.5));
      sources.at(-1)!.onended!();
      assert.equal(await stream.completed,true);
    }
    // A cache hit for the second sentence must wait for the first render.
    {
      const prior:number=sources.length;
      const first="If you wait, you can hear the stream under the ice.";
      const second="We could follow it down to the valley.";
      const spoken:string[]=[];
      let release!:(value:typeof clip)=>void;
      const slow=new Promise<typeof clip>(resolve=>{release=resolve;});
      const stream=beginCreatureVoiceStream("held-leader",profile,{
        uPulse:123,birthMomentMs:1,fieldContext:context as unknown as AudioContext,
        neuralOnly:true,conversation:true,phrases:async phrase=>{
          spoken.push(phrase);
          return phrase===first ? slow : clip;
        }
      },new AbortController().signal);
      stream.pushText("If you wait, ");
      stream.pushText(first.slice("If you wait, ".length)+" "+second);
      stream.finish();
      await tick();
      assert.deepEqual(spoken,[first,second]);
      assert.equal(sources.length,prior);
      release(clip);
      await tick();
      assert.equal(sources.length,prior+2);
      const source=sources[prior]! as {playbackRate:{value:number};detune:{value:number}};
      const duration=1/(source.playbackRate.value*2**(source.detune.value/1200));
      assert.equal(starts[prior],context.currentTime+128/context.sampleRate);
      assert.ok(Math.abs(starts[prior+1]!-starts[prior]!-duration)<.0001);
      sources[prior]!.onended!();
      assert.equal(creatureVoiceBusy(),true);
      sources[prior+1]!.onended!();
      assert.equal(await stream.completed,true);
    }
    // Start a novel opening before the transcript is final. Nothing may
    // play until the real turn, even when the local worker finishes early.
    {
      const prior:number=sources.length;
      const count:number=requests.length;
      const cache=createVoicePhraseCache();
      const opening=createConversationOpening(cache);
      const line="I remember the morning we crossed the stream, just before the snow.";
      opening.prepare(line,profile,"gentle");
      opening.prepare(line,profile,"gentle");
      assert.equal(requests.length,count+1);
      assert.equal(requests.at(-1)?.text,line);
      worker.reply({type:"rendered",id:requests.at(-1)!.id,sampleRate:24000,samples:clip.samples.slice().buffer});
      await tick();
      assert.equal(sources.length,prior);
      assert.equal(creatureVoiceBusy(),false);
      const controller=new AbortController();
      const stream=beginCreatureVoiceStream("held-leader",profile,{
        uPulse:123,birthMomentMs:1,fieldContext:context as unknown as AudioContext,
        temperament:"gentle",neuralOnly:true,conversation:true,phrases:opening.take(cache,controller.signal)
      },controller.signal);
      stream.pushText(line);
      stream.finish();
      await tick();
      assert.equal(sources.length,prior+1);
      sources[prior]!.onended!();
      assert.equal(await stream.completed,true);
      opening.prepare(line,profile,"gentle");
      assert.equal(requests.length,count+1,"no extra inference for a warm phrase");
    }
    // The worker cannot service cancellation in the middle of inference.
    // Keep a burst of corrections out of its queue, including one which
    // returns to the original words before their waveform arrives.
    for (const revert of [false,true]) {
      const count:number=requests.length;
      const cache=createVoicePhraseCache(), opening=createConversationOpening(cache);
      const first="The silver wren was near the pine.";
      const last=revert ? first : "The silver wren was near the spring.";
      opening.prepare(first,profile,"gentle");
      for(let i=0;i<100;i++) opening.prepare("The wren saw "+i+" shells.",profile,"gentle");
      opening.prepare(last,profile,"gentle");
      assert.deepEqual(requests.slice(count).map(job=>job.text),[first]);
      const controller=new AbortController();
      const take=opening.take(cache,controller.signal);
      const result=take(last,profile,"gentle",controller.signal,async()=>assert.fail("duplicate render"));
      const finish=(value:number)=>worker.reply({type:"rendered",id:requests.at(-1)!.id,
        sampleRate:24000,samples:new Float32Array([value]).buffer});
      finish(1);
      await tick();
      assert.deepEqual(requests.slice(count).map(job=>job.text),revert ? [first] : [first,last]);
      if(!revert)finish(2);
      assert.equal((await result).samples[0],revert ? 1 : 2);
      assert.equal(cache.has?.(JSON.stringify([profile.signature,"gentle",first])),revert);
    }
    {
      const opening=createConversationOpening();
      const count:number=requests.length;
      opening.prepare("The morning is bright.",profile,"gentle");
      opening.prepare("The morning is cold.",profile,"gentle");
      opening.clear();
      worker.reply({type:"rendered",id:requests[count]!.id,sampleRate:24000,samples:clip.samples.slice().buffer});
      await tick();
      assert.deepEqual(requests.slice(count).map(job=>job.type),["render","cancel"]);
    }
    // A missing installed lead cannot pin the preview slot after an
    // interim transcript becomes a completely novel first sentence.
    Object.assign(platform, {OfflineAudioContext: class {}, caches: {match: async () => undefined}});
    for (const same of [true, false]) {
      const opening=createConversationOpening();
      const count:number=requests.length;
      const tail="I saw a goldfinch outside the orchard.";
      const first=same ? tail : "A blue jay just landed next to the orchard.";
      opening.prepare("What's your favorite part of autumn? "+tail,profile,"gentle");
      await tick();
      assert.equal(requests.length,count);
      opening.prepare(first,profile,"gentle");
      assert.deepEqual(requests.slice(count).map(job=>job.text),[first]);
      worker.reply({type:"rendered",id:requests[count]!.id,sampleRate:24000,samples:clip.samples.slice().buffer});
      const cache=createVoicePhraseCache(),signal=new AbortController().signal;
      const audio=await opening.take(cache,signal)(first,profile,"gentle",signal,async()=>assert.fail("duplicate render"));
      assert.ok(audio.samples.length);
    }
    Reflect.deleteProperty(platform, "OfflineAudioContext");
    // Streaming can split the hush halfway through the word. It must be
    // one audible source and never a spelling request to the model.
    const previous = sources.length;
    const calls = requests.length;
    const hush = beginCreatureVoiceStream("held-leader",profile,{
      uPulse:123,birthMomentMs:1,fieldContext:context as unknown as AudioContext,
      neuralOnly:true,conversation:true
    },new AbortController().signal);
    hush.pushText("Shh");
    hush.pushText("hhhh.");
    hush.finish();
    await tick();
    assert.equal(sources.length,previous+1);
    assert.equal(requests.length,calls);
    sources[previous]!.onended!();
    assert.equal(await hush.completed,true);
  } finally {
    for (const [key, descriptor] of before) {
      if (descriptor) Object.defineProperty(globalThis,key,descriptor);
      else Reflect.deleteProperty(globalThis,key);
    }
  }
});
