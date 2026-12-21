import { pathToFileURL } from "node:url";
import { test } from "node:test";
import assert from "node:assert/strict";
import { releaseGenre } from "../app/api/wildz/radio/genres";
import { GET } from "../app/api/wildz/radio/route";
import { lyricAt, publicRecording, RADIO_CATALOG, radioBookmark, songTime, validSong, type Lines } from "../src/features/play/wildz-radio";
import { indexMusic, moods, nextTrack, rotation, savedPlaylists, sceneMood, songsFor, stationDescription, worldCue, worldTrack, worldTransitions } from "../src/features/play/wildz-radio-mixes";
import { deriveKaiKlokMomentFromUPulse, KAI_N_DAY_MICRO } from "../src/features/play/kai-klok-moment";
import { projectKaiWorldExpression } from "../src/features/play/kai-moment-expression";
import type { Track } from "../src/features/play/wildz-radio";
import { connectRadio, companionSpeaking, heardAtShutter, radioPulse, bassEnvelope } from "../src/features/play/wildz-radio-signal";
import { createWildsAudioRuntime, DEFAULT_WILDS_AUDIO_SETTINGS } from "../src/features/play/wilds-audio";
import { projectWildsAudioScene } from "../src/features/play/wilds-audio-scene";
import { quietMix, radioSelected, rememberSilence, soundtrackKey } from "../src/features/play/wildz-soundtrack";

const song={id:"track-101",title:"Field song",artist:"Artist",second:80};
const catalogKey="a".repeat(64);
const direct=RADIO_CATALOG+catalogKey+".mp3";

test("genre shuffles use release IDs and album appearances without duplicating originals",()=>{
  assert.equal(releaseGenre({collection:"1784026956"}),"Afro House");
  assert.equal(releaseGenre({collection:"1560128828"}),"Alternative");
  assert.equal(releaseGenre({collection:"unknown"}),undefined);
  const original={...song,album:"Originals",lyrics:true};
  const track={...original,id:"another",alsoOn:"Remembered Itself",genre:releaseGenre({albumTrack:{collection:"1872323899"}})};
  const index=indexMusic([original,track]);
  const prefs={mix:"world",favorites:[],playlists:[]};
  assert.deepEqual(index.genres,["R&B/Soul"]);
  assert.deepEqual(songsFor(index,prefs,"genre:R&B/Soul"),[track]);
  assert.deepEqual(songsFor(index,prefs,"album:Remembered Itself"),[track]);
  assert.deepEqual(songsFor(index,prefs,"all"),[original,track]);
});

test("the next song follows the scene unless the explorer picked a collection",()=>{
  const day=projectWildsAudioScene({position:{x:10,z:20},activity:"travel"});
  const night={...day,time:"night" as const};
  const fight={...night,activity:"combat" as const};
  const tracks=["Open skies","Sleep","Love","Moon","Thunder","Dance"].map((title,i)=>({
    title,id:String(i),artist:"Artist",album:"Originals",lyrics:i===1
  }));
  const index=indexMusic(tracks);
  const prefs={mix:"world",favorites:["3"],playlists:[{name:"Mine",ids:["5","1"]}]};
  assert.deepEqual(index.stations,["world",...moods,"all"]);
  assert.deepEqual(indexMusic([tracks[1]!]).stations,["world","Campfire","all"]);
  assert.equal(stationDescription("world","Below the waves"),"Below the waves");
  assert.equal(new Set(moods.map(m=>stationDescription(m,"In flight"))).size,moods.length);
  for(const mood of moods)assert.equal(songsFor(index,prefs,mood,day),songsFor(index,prefs,mood,fight));
  assert.deepEqual(songsFor(index,prefs,"world",day),[tracks[0]]);
  assert.deepEqual(songsFor(index,prefs,"world",night),[tracks[3]]);
  assert.deepEqual(songsFor(index,prefs,"world",fight),[tracks[4]]);
  assert.equal(sceneMood({...fight,combatPhase:"victory"}),"Golden hour");
  assert.equal(sceneMood({...night,underRoof:true}),"Campfire");
  assert.deepEqual(songsFor(index,prefs,"Campfire",fight),[tracks[1]]);
  assert.deepEqual(songsFor(index,prefs,"favorites",fight),[tracks[3]]);
  assert.deepEqual(songsFor(index,prefs,"list:Mine",fight),[tracks[5],tracks[1]]);
  assert.deepEqual(songsFor(index,prefs,"album:Originals",fight),tracks);
  assert.deepEqual(songsFor(index,prefs,"lyrics",fight),[tracks[1]]);
  assert.equal(nextTrack(tracks,tracks[0],tracks.slice(1,5),true),tracks[5]);
  assert.equal(nextTrack(tracks,tracks[0],[],true,-1),tracks[5]);
  assert.equal(nextTrack(tracks,tracks[5],[],false),tracks[0]);
  assert.equal(nextTrack([tracks[1]!],tracks[1],[],true),tracks[1]);
  assert.equal(nextTrack([],tracks[1],[],true),undefined);
});

function measured(id:string,motifs:number,cycles=0):Track{
  return {...song,id,album:"Studio",lyrics:true,mix:[100,100,0,0,150,0,0,motifs,cycles]};
}

test("the same flight changes with Kai light, geometry only breaks close matches, and recovery takes priority",()=>{
  const dawn=deriveKaiKlokMomentFromUPulse({uPulse:0,authority:"world"});
  const evening=deriveKaiKlokMomentFromUPulse({uPulse:Number(KAI_N_DAY_MICRO)-1,authority:"world"});
  const bright=measured("bright",1|16),dark=measured("dark",1|32);
  const dive=measured("water",2,1<<dawn.sides);
  const flight=[bright,dark,dive];
  const cue=worldCue(undefined,"In flight");
  for(const [moment,expected] of [[dawn,bright],[evening,dark]] as const){
    const phase=projectKaiWorldExpression(moment).dayPhase;
    assert.equal(worldTrack(flight,undefined,[],{cue,phase,sides:moment.sides}),expected);
    assert.equal(worldTrack(flight,undefined,[],{cue:"Below the waves",phase,sides:moment.sides}),dive);
  }
  const matches=measured("match",1|16,1<<dawn.sides);
  assert.equal(worldTrack([bright,matches],undefined,[],{cue,sides:dawn.sides}),matches);
  assert.equal(worldTrack([bright,matches],undefined,[],{cue,sides:6}),bright);
  const combat=projectWildsAudioScene({position:{x:0,z:0},activity:"combat"});
  assert.equal(worldCue(combat,"In flight"),"Battle cry");
  assert.equal(worldCue({...combat,vitalityBand:"critical"},"Arena of Echoes"),"Still waters");
  assert.equal(worldCue({...combat,combatPhase:"victory"},"Arena of Echoes"),"Golden hour");
  assert.equal(worldCue({...combat,memorial:true},"Prism Arcade"),"Still waters");
});

test("Follow the world waits for a measured break, ignores passing borders, and leaves a requested song alone",()=>{
  const director=worldTransitions(),track=measured("song",1,1<<6);
  track.mix!.push(25*45,25*75);
  director.begin("Open skies",false);
  assert.equal(director.ready("Open skies",0,0,track),false);
  assert.equal(director.ready("In flight",31,31,track),false);
  assert.equal(director.ready("In flight",39,39,track),false);
  assert.equal(director.ready("Open skies",41,41,track),false);
  assert.equal(director.ready("In flight",42,42,track),false);
  assert.equal(director.ready("In flight",45,45,track),false);
  assert.equal(director.ready("In flight",65,65,track),false);
  assert.equal(director.ready("In flight",74,74,track),true);
  director.begin("In flight",true);
  assert.equal(director.ready("Battle cry",10,10,track),false);
  assert.equal(director.ready("Battle cry",75,75,track),false);
});

test("unheard recordings survive reload, a missed start, repeated visits and multiple complete rotations",()=>{
  const tracks=Array.from({length:53},(_,i)=>measured(String(i),i%3?1:2));
  const index=indexMusic(tracks);
  let saved=["missing-id"],current:Track|undefined;
  for(let cycle=0;cycle<4;cycle++){
    const ids=new Set<string>();
    for(let i=0;i<tracks.length;i++){
      const r=rotation(index,saved);
      if(current)assert.equal(r.remember(current.id),undefined,"resume must not rewrite history");
      const cue=i%2?"In flight":"Below the waves";
      const moment={cue,beatKey:String(i)} as const;
      const next=worldTrack(r.world(current),current,[],moment)!;
      assert.equal(worldTrack(rotation(index,saved).world(current),current,[],moment),next);
      assert.notEqual(current,next);
      ids.add(next.id);
      saved=r.remember(next.id)!;
      assert.ok(saved.length<=tracks.length);
      current=next;
    }
    assert.equal(ids.size,tracks.length);
  }
});

test("a cached catalog and playlist cannot play removed songs or invalidate their journal credits",()=>{
  const removed=["948204aa-373a-4eed-af3f-bde312854281","1560128830","1560129277","1560104121","1560103701","1560104120","1569458680","1569458676",
    "1560097925","1560098360","1560098363","1560098361","1560098348","1584409561","1579067875","1559887732"];
  const keep="1560129616"; // Believe in Something is distinct from Believe.
  const tracks=[...removed,keep].map(id=>({id,title:"Song",artist:"Artist",album:"Originals",lyrics:true}));
  const index=indexMusic(tracks);
  const playlists=savedPlaylists([null,{}, {name:" Walk ",ids:[null,...removed,keep,keep]}, {name:"walk",ids:[]}]);
  assert.deepEqual(playlists,[{name:"Walk",ids:[...removed,keep]}]);
  const prefs={mix:"world",favorites:removed,playlists};
  assert.equal(index.byId.size,1);
  for(const mix of ["all","world","lyrics","list:Walk","album:Originals"])
    assert.deepEqual(songsFor(index,prefs,mix),[tracks.at(-1)]);
  assert.deepEqual(songsFor(index,prefs,"favorites"),[]);
  for(const id of removed)assert.ok(validSong({...song,id}));
});

test("World Score starts until this explorer explicitly selects Radio",()=>{
  const prior=Object.getOwnPropertyDescriptor(globalThis,"localStorage");
  const key=soundtrackKey("first");
  const values=new Map([[key+":song",JSON.stringify(song)]]);
  try{
    Object.defineProperty(globalThis,"localStorage",{configurable:true,value:{getItem:values.get.bind(values)}});
    assert.equal(radioSelected(key+":mode"),false);
    values.set(key+":mode","radio");
    assert.equal(radioSelected(key+":mode"),true);
    assert.equal(radioSelected(soundtrackKey("other")+":mode"),false);
    for(const mode of ["score","unknown",""]){
      values.set(key+":mode",mode);
      assert.equal(radioSelected(key+":mode"),false);
    }
    Object.defineProperty(globalThis,"localStorage",{configurable:true,get(){throw Error("Storage blocked");}});
    assert.equal(radioSelected(key+":mode"),false);
  }finally{
    if(prior)Object.defineProperty(globalThis,"localStorage",prior);
    else Reflect.deleteProperty(globalThis,"localStorage");
  }
});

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
      return Response.json([row,{...row,id:"1559887732"},{...row,id:"bad",src:"https://example.net/music"},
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
    for(const part of ["audio","cover","lyrics"])assert.equal((await get("?"+part+"=1559887732")).status,404);
    assert.equal((await get("?audio=track-101","bytes=0-2,4-6")).status,416);
    assert.equal(streams,0);
    const response=await get("?audio=track-101","bytes=3-5");
    assert.equal(response.status,206);
    assert.equal(response.headers.get("content-range"),"bytes 3-5/12");
    assert.deepEqual(new Uint8Array(await response.arrayBuffer()),audio);
    assert.equal(streams,1);
  }finally{globalThis.fetch=saved;}
});

test("long sessions reuse one deck and at most two crossfade channels, then release on context replacement",async t=>{
  const {createDeck}=await import("../src/features/play/wildz-radio-deck");
  t.mock.timers.enable({apis:["setTimeout"]});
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
    const playback:{state:string}={state:"idle"};
    let advances=0;
    let restored:Track|undefined;
    const saves:number[]=[];
    const changes:boolean[]=[];
    const deck=createDeck("owner",()=>({voiceContext:()=>context as unknown as import("../src/features/play/wilds-audio").WildsAudioContextLike,
      setRadio:on=>{changes.push(on);}}),DEFAULT_WILDS_AUDIO_SETTINGS,{state(next){playback.state=next;},save:(_,position)=>saves.push(position),speech(){},restored:t=>{restored=t;},next(){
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
    deck.audio.onwaiting!.call(deck.audio,new Event("waiting"));
    t.mock.timers.tick(800);
    deck.audio.onplaying!.call(deck.audio,new Event("playing"));
    t.mock.timers.tick(2000);
    assert.equal(deck.audio.src,direct);
    deck.audio.onwaiting!.call(deck.audio,new Event("waiting"));
    t.mock.timers.tick(1801);
    assert.equal(deck.audio.src,"/api/wildz/radio?audio=track-101");
    assert.equal(deck.audio.currentTime,24.8);
    deck.play({...track,id:"transient",catalogKey});
    deck.audio.onwaiting!.call(deck.audio,new Event("waiting"));
    deck.play({...track,catalogKey},13);
    t.mock.timers.tick(5000);
    assert.equal(deck.audio.src,direct);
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
    assert.deepEqual(changes,[]);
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
    // A failed automatic handoff keeps the outgoing recording audible.
    second.currentTime=96;
    second.ontimeupdate!.call(second,new Event("timeupdate"));
    assert.equal(deck.audio,first);
    Object.defineProperty(first,"error",{value:{code:2},configurable:true});
    first.onerror!.call(first,new Event("error"));
    Reflect.deleteProperty(first,"error");
    assert.equal(restored?.id,"next");
    assert.equal(deck.audio,second);
    assert.equal(second.currentTime,96);
    assert.equal(second.paused,false);
    second.ontimeupdate!.call(second,new Event("timeupdate"));
    assert.equal(advances,2,"no retry storm");
    for(let i=0;i<1000;i++)deck.play({...track,id:"skip-"+i});
    assert.deepEqual(changes,[]);
    assert.equal(playback.state,"playing");
    assert.deepEqual({elements,sources,connections},{elements:2,sources:2,connections:6});
    deck.pause();
    assert.ok(first.paused && second.paused);
    assert.deepEqual(changes,[],"Pause must not switch the soundtrack to World Score");
    assert.equal(playback.state,"paused");
    deck.play(track);
    context.state="closed";context.dispatchEvent(new Event("statechange"));
    assert.equal(playback.state,"paused");
    context=createContext();
    deck.play(track);
    assert.equal(playback.state,"playing");
    assert.deepEqual({elements,sources,connections},{elements:3,sources:3,connections:4});
    deck.settings({...DEFAULT_WILDS_AUDIO_SETTINGS,muted:true});
    assert.equal(deck.audio.paused,true);
    deck.destroy();
    assert.deepEqual(changes,[]);
    assert.equal(connections,0);
    assert.equal(heardAtShutter("owner"),undefined);
  }finally{
    for(const key of Object.keys(globals)){
      if(prior[key])Object.defineProperty(globalThis,key,prior[key]!);
      else Reflect.deleteProperty(globalThis,key);
    }
  }
});
