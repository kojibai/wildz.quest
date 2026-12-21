import { pathToFileURL } from "node:url";
import { test } from "node:test";
import assert from "node:assert/strict";
import { GET } from "../app/api/wildz/radio/route";
import { lyricAt, publicRecording, RADIO_CATALOG, radioBookmark, songTime, validSong, type Lines } from "../src/features/play/wildz-radio";
import { connectRadio, companionSpeaking, heardAtShutter, radioPulse, bassEnvelope } from "../src/features/play/wildz-radio-signal";
import { createWildsAudioRuntime, DEFAULT_WILDS_AUDIO_SETTINGS } from "../src/features/play/wilds-audio";
import { projectWildsAudioScene } from "../src/features/play/wilds-audio-scene";
import { quietMix, rememberSilence } from "../src/features/play/wildz-soundtrack";

const song={id:"track-101",title:"Field song",artist:"Artist",second:80};
const catalogKey="a".repeat(64);
const direct=RADIO_CATALOG+catalogKey+".mp3";

test("immediate restart preserves local silence by explorer without unmuting held settings",()=>{
  const prior=Object.getOwnPropertyDescriptor(globalThis,"localStorage");
  const values=new Map<string,string>();
  const storage={getItem:values.get.bind(values),setItem:values.set.bind(values),removeItem:values.delete.bind(values)};
  Object.defineProperty(globalThis,"localStorage",{configurable:true,value:storage});
  const audible=DEFAULT_WILDS_AUDIO_SETTINGS;
  const quiet={...audible,music:0};
  try{
    rememberSilence("first",audible,quiet);
    assert.deepEqual(quietMix("first",audible),quiet);
    assert.deepEqual(quietMix("other",audible),audible);
    assert.deepEqual(quietMix("first",{...audible,muted:true}),{...quiet,muted:true});
    rememberSilence("first",quiet,audible);
    assert.equal(values.size,0);
    assert.deepEqual(quietMix("first",quiet),quiet);
  }finally{
    if(prior)Object.defineProperty(globalThis,"localStorage",prior);
    else Reflect.deleteProperty(globalThis,"localStorage");
  }
});

test("resume accepts old bookmarks and keeps precise progress separate from a journal credit",()=>{
  assert.deepEqual(radioBookmark(song),{id:song.id,position:80});
  assert.deepEqual(radioBookmark({...song,position:80.714}),{id:song.id,position:80.714});
  for(const position of [-1,Infinity,1234,null,"80.1"])assert.equal(radioBookmark({...song,position})?.position,80);
  assert.equal(radioBookmark({...song,src:direct}),undefined);
  assert.equal(radioBookmark(null),undefined);
  assert.equal(validSong({...song,position:80.1} as typeof song),false);
});

test("the game permits only the public catalog prefix for direct music",async()=>{
  const config=(await import(pathToFileURL("next.config.mjs").href)).default as {
    headers():Promise<{source:string;headers:{key:string;value:string}[]}[]>
  };
  const rules=await config.headers();
  const music=rules.filter(rule=>rule.headers.some(h=>h.key==="Content-Security-Policy" && h.value.includes(RADIO_CATALOG)));
  assert.deepEqual(music.map(r=>r.source),["/"]);
  assert.ok(music[0]?.headers.some(h=>h.value.includes("media-src 'self' blob: "+RADIO_CATALOG+";")));
  assert.equal(publicRecording(catalogKey),direct);
  for(const key of [direct,catalogKey+"?token",catalogKey+"/../",catalogKey.slice(1),"X".repeat(64)])
    assert.equal(publicRecording(key),undefined);
});
test("lyrics follow playback in either direction, including gaps and instrumental endings",()=>{
  const lines:Lines=[[1000,"one"],[1600,"two"],[9600,"three"]];
  assert.deepEqual([0,1000,1800,8100,9600,99999,1020].map(t=>lyricAt(lines,t)),["","one","two","","three","","one"]);
  assert.equal(songTime(song.second),"1:20");
  assert.ok(validSong(song));
  assert.ok(!validSong({...song,id:"https://example.com"}));
  assert.ok(!validSong({...song,second:-1}));
});

test("only the current explorer hears music at capture, and overlapping voices share one duck",()=>{
  const changes:boolean[]=[];
  const release=connectRadio({scope:"one",memory:()=>song,duck:on=>changes.push(on),pulse:()=>.4});
  assert.equal(heardAtShutter("two"),undefined);
  assert.deepEqual(heardAtShutter("one"),song);
  companionSpeaking(true);companionSpeaking(true);companionSpeaking(false);companionSpeaking(false);
  assert.deepEqual(changes,[false,true,false]);
  assert.equal(radioPulse(.016),.4);
  release();
  assert.equal(heardAtShutter("one"),undefined);
  assert.equal(radioPulse(.016),0);
});

test("drift follows the actual low end with one reusable buffer and bounded samples",()=>{
  const buffers=new Set<Uint8Array>();
  let samples=0;
  const pulse=bassEnvelope({getByteFrequencyData(data:Uint8Array){buffers.add(data);data.fill(++samples===1?255:0);}} as AnalyserNode);
  let peak=0;
  for(let i=0;i<60;i++)peak=Math.max(peak,pulse(1/60));
  assert.ok(peak>0 && peak<1);
  assert.ok(pulse(.01)<peak*.1);
  assert.ok(samples<=13);
  assert.equal(buffers.size,1);
});

test("radio fades just the score, survives scene changes, and restores the latest mix",async()=>{
  const levels:number[]=[];
  const runtime=createWildsAudioRuntime(()=>({
    currentTime:0,destination:{},resume:async()=>{},close:async()=>{},
    createBufferSource:()=>({buffer:null,loop:false,onended:null,start(){},stop(){},connect(){},disconnect(){}}),
    createGain(){
      const id=levels.length;
      levels.push(0);
      const put=(v:number)=>{levels[id]=v;};
      return {gain:{setValueAtTime:put,linearRampToValueAtTime:put,exponentialRampToValueAtTime:put},connect(){},disconnect(){}};
    },
    createOscillator:()=>assert.fail(),decodeAudioData:async()=>({})
  }),async()=>({ok:true,arrayBuffer:async()=>new ArrayBuffer(2)}));
  const scene=projectWildsAudioScene({position:{x:80,z:80}});
  await runtime.unlock();await runtime.setScene(scene);
  const ambience=levels[1];
  assert.ok(ambience && levels[0]);
  runtime.setRadio(true);
  assert.deepEqual(levels,[0,ambience]);
  runtime.setSettings({...DEFAULT_WILDS_AUDIO_SETTINGS,music:.6});
  assert.equal(levels[0],0);
  await runtime.setScene({...scene,landmark:"mortal-arena",activity:"combat"});
  assert.equal(levels[2],0);
  runtime.setRadio(false);
  assert.equal(levels[2],.6*DEFAULT_WILDS_AUDIO_SETTINGS.master);
  await runtime.destroy();
});

test("radio shares a catalog read, limits media to catalog IDs, and passes through ranges without buffering",async()=>{
  const saved=globalThis.fetch;
  let reads=0,streams=0;
  const original="https://receiz.com/api/storage/object?bucket=receiz-profile-originals&path=a.mp3";
  const audio=new Uint8Array([1,2,3]);
  globalThis.fetch=async(input,options)=>{
    if(String(input)==="https://bjklock.com/music.json"){
      reads++;
      const row={...song,album:"One",lyrics:[[23,"opening"]],src:original,cover:"/song-art/one.jpg"};
      return Response.json([row,{...row,id:"bad",src:"https://example.net/music"},
        {...row,id:"public",src:direct},{...row,id:"query",src:direct+"?token=private"}]);
    }
    streams++;
    assert.equal(String(input),original);
    assert.equal(options?.redirect,"error");
    assert.equal(new Headers(options?.headers).get("range"),"bytes=3-5");
    return new Response(audio,{status:206,headers:{"content-type":"audio/mpeg","content-range":"bytes 3-5/12"}});
  };
  const get=(query="",range?:string)=>GET(new Request("https://wildz.quest/api/wildz/radio"+query,{headers:range?{Range:range}:{}}));
  try{
    const [list,lyrics]=await Promise.all([get(),get("?lyrics=track-101")]);
    assert.equal(reads,1);
    const entry={id:song.id,title:song.title,artist:song.artist,album:"One",lyrics:true};
    assert.deepEqual(await list.json(),[entry,{...entry,id:"public",catalogKey},{...entry,id:"query"}]);
    assert.deepEqual(await lyrics.json(),[[23,"opening"]]);
    assert.equal((await get("?audio=bad")).status,404);
    assert.equal((await get("?audio=track-101","bytes=0-2,4-6")).status,416);
    assert.equal(streams,0);
    const response=await get("?audio=track-101","bytes=3-5");
    assert.equal(response.status,206);
    assert.equal(response.headers.get("content-range"),"bytes 3-5/12");
    assert.deepEqual(new Uint8Array(await response.arrayBuffer()),audio);
    assert.equal(streams,1);
  }finally{globalThis.fetch=saved;}
});

test("long sessions reuse one deck and at most two crossfade channels, then release on context replacement",async()=>{
  const {createDeck}=await import("../src/features/play/wildz-radio-deck");
  let elements=0,sources=0,connections=0;
  const gains:{value:number;ramps:number[][]}[]=[];
  class FakeAudio {
    constructor(){elements++;}
    readyState=0;
    duration=100;
    paused=true;
    currentTime=0;
    onplaying?:()=>void;
    play(){this.paused=false;this.onplaying?.();return Promise.resolve();}
    pause(){this.paused=true;}
    load(){}
    removeAttribute(){}
  }
  const createContext=()=>{
    const node=()=>({connect(){connections++;},disconnect(){connections--;}});
    return Object.assign(new EventTarget(),{
      state:"running",currentTime:0,
      createGain:()=>{
        const gain={value:0,ramps:[] as number[][],setTargetAtTime(){},
          setValueAtTime(v:number){this.value=v;return this;},
          cancelScheduledValues(){this.ramps=[];},
          linearRampToValueAtTime(v:number,t:number){this.ramps.push([v,t]);return this;}
        };
        gains.push(gain);
        return {...node(),gain};
      },
      createAnalyser:node,createMediaElementSource:()=>{sources++;return node();}
    });
  };
  const local=new EventTarget();
  const globals={window:local,document:local,Audio:FakeAudio};
  const prior=Object.getOwnPropertyDescriptors(globalThis);
  for(const [key,value] of Object.entries(globals))Object.defineProperty(globalThis,key,{value,configurable:true});
  try{
    let context=createContext();
    let playing=false;
    let advances=0;
    const saves:number[]=[];
    const changes:boolean[]=[];
    const deck=createDeck("owner",()=>({voiceContext:()=>context as unknown as import("../src/features/play/wilds-audio").WildsAudioContextLike,
      setRadio:on=>{playing=on;changes.push(on);}}),DEFAULT_WILDS_AUDIO_SETTINGS,{state(){},save:(_,position)=>saves.push(position),speech(){},next(){
        advances++;deck.play({...track,id:"next"});
      }});
    const track={...song,album:"Album",lyrics:true};
    deck.play({...track,catalogKey},13);
    assert.equal(deck.audio.src,direct);
    assert.equal(deck.audio.crossOrigin,"anonymous");
    assert.deepEqual(heardAtShutter("owner"),{...song,second:13});
    for(const position of [13,13.2,13.5,24.2,24.8]){
      deck.audio.currentTime=position;
      deck.audio.ontimeupdate!.call(deck.audio,new Event("timeupdate"));
    }
    local.dispatchEvent(new Event("pagehide"));
    local.dispatchEvent(new Event("pagehide"));
    assert.deepEqual(saves,[13,24.2,24.8]);
    assert.equal(heardAtShutter("owner"),undefined);
    local.dispatchEvent(new Event("pageshow"));
    assert.equal(deck.audio.currentTime,24.8);
    assert.deepEqual(heardAtShutter("owner"),{...song,second:24});
    deck.audio.currentTime=13;
    const trigger=deck.audio.onerror!;
    Object.defineProperty(deck.audio,"error",{value:{code:2},configurable:true});
    trigger.call(deck.audio,new Event("error"));
    assert.equal(deck.audio.src,"/api/wildz/radio?audio=track-101");
    assert.equal(deck.audio.currentTime,13);
    Reflect.deleteProperty(deck.audio,"error");
    deck.play({...track,id:"replacement",catalogKey});
    Object.defineProperty(deck.audio,"error",{value:{code:2},configurable:true});
    trigger.call(deck.audio,new Event("error"));
    assert.equal(deck.audio.src,direct);
    deck.pause();
    local.dispatchEvent(new Event("pagehide"));
    local.dispatchEvent(new Event("pageshow"));
    assert.ok(deck.audio.paused);
    deck.audio.onerror!.call(deck.audio,new Event("error"));
    assert.ok(deck.audio.paused);
    Reflect.deleteProperty(deck.audio,"error");
    for(let i=0;i<1000;i++){
      deck.play({...track,id:"track-"+i},i);
      assert.equal(heardAtShutter("owner")?.second,i);
      deck.pause();
      assert.equal(heardAtShutter("owner"),undefined);
    }
    assert.deepEqual({elements,sources,connections},{elements:1,sources:1,connections:4});
    changes.length=0;
    deck.play(track);
    const first=deck.audio;
    Object.assign(first,{readyState:4,currentTime:95});
    first.ontimeupdate!.call(first,new Event("timeupdate"));
    const second=deck.audio;
    assert.notEqual(first,second);
    assert.equal(advances,1);
    assert.equal(first.paused,false);
    assert.equal(heardAtShutter("owner")?.id,track.id);
    const down=gains[1]!,up=gains[2]!;
    assert.equal(down.ramps.length,16);
    assert.equal(up.ramps.length,16);
    for(const [index,[v,t]] of down.ramps.entries()){
      const pair=up.ramps[index]!;
      assert.equal(t,pair[1]);
      assert.ok(Math.abs(v!**2+pair[0]!**2-1)<1e-6);
    }
    assert.equal(up.ramps.at(-1)?.[1],4.5);
    second.onwaiting!.call(second,new Event("waiting"));
    assert.equal(heardAtShutter("owner")?.id,track.id);
    second.onplaying!.call(second,new Event("playing"));
    Object.assign(second,{readyState:4});
    down.value=.1;up.value=.99;
    assert.equal(heardAtShutter("owner")?.id,"next");
    context.currentTime=5;
    second.ontimeupdate!.call(second,new Event("timeupdate"));
    assert.ok(first.paused);
    for(let i=0;i<1000;i++)deck.play({...track,id:"skip-"+i});
    assert.deepEqual(changes,[true]);
    assert.deepEqual({elements,sources,connections},{elements:2,sources:2,connections:6});
    deck.pause();
    assert.ok(first.paused && second.paused);
    assert.deepEqual(changes,[true,false]);
    deck.play(track);
    context.state="closed";context.dispatchEvent(new Event("statechange"));
    assert.equal(playing,false);
    context=createContext();
    deck.play(track);
    assert.equal(playing,true);
    assert.deepEqual({elements,sources,connections},{elements:3,sources:3,connections:4});
    deck.settings({...DEFAULT_WILDS_AUDIO_SETTINGS,muted:true});
    assert.equal(deck.audio.paused,true);
    deck.destroy();
    assert.equal(connections,0);
    assert.equal(heardAtShutter("owner"),undefined);
  }finally{
    for(const key of Object.keys(globals)){
      if(prior[key])Object.defineProperty(globalThis,key,prior[key]!);
      else Reflect.deleteProperty(globalThis,key);
    }
  }
});
