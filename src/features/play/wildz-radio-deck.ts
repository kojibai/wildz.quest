import { bassEnvelope, connectRadio } from "./wildz-radio-signal";
import { publicRecording, radioUrl, type SongMemory, type Track } from "./wildz-radio";
import type { RadioOptions } from "./WildsAudioSettings";
import type { WildsAudioSettings } from "./wilds-audio";

export type Playback="idle"|"tuning"|"playing"|"paused"|"error";
type Mix=Pick<WildsAudioSettings,"master"|"music"|"muted">;
type Channel={
  audio:HTMLAudioElement;
  song?:Track;
  source?:MediaElementAudioSourceNode;
  fader?:GainNode;
};

function channel():Channel {
  const audio=new Audio();
  audio.preload="none";
  audio.crossOrigin="anonymous";
  return {audio};
}

function faderAt(slot:Channel,volume:number,now:number){
  const param=slot.fader!.gain;
  param.cancelScheduledValues(now);
  param.setValueAtTime(volume,now);
  return param;
}

// Schedule the entire equal-power blend against the audio clock. The two
// ramps share a clock even when a game frame is late.
function blend(outgoing:Channel,incoming:Channel,now:number,duration:number){
  const down=faderAt(outgoing,1,now);
  const up=faderAt(incoming,0,now);
  for(let i=1;i<=16;i++){
    const t=i/16,at=now+t*duration;
    down.linearRampToValueAtTime(i===16?0:Math.cos(t*Math.PI/2),at);
    up.linearRampToValueAtTime(Math.sin(t*Math.PI/2),at);
  }
}

export function createDeck(scope:string,mixer:RadioOptions["mixer"],initial:Mix,events:{
  state:(state:Playback)=>void;
  speech:(active:boolean)=>void;
  save:(song:SongMemory,position:number)=>void;
  next:()=>void;
}) {
  let current=channel(),other:Channel|undefined;
  let mix=initial,graph:ReturnType<typeof wire>|undefined;
  let onAir=false,speaking=false,disposed=false,sequence=0;
  let playing=false,fadeEnd=0,advancing=false;
  let started=false,requestedPosition=0,resumeOnReturn=false;
  let savedId="",savedPosition=-1;
  let disconnect:(()=>void)|undefined;

  function clear(slot:Channel){
    const {audio}=slot;
    audio.onloadedmetadata=audio.onplaying=audio.onwaiting=audio.onerror=audio.onpause=audio.onended=audio.ontimeupdate=null;
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
    slot.song=undefined;
  }
  function release(slot:Channel){
    clear(slot);
    slot.source?.disconnect();
    slot.fader?.disconnect();
  }
  function releaseAudio(){
    release(current);
    if(other)release(other);
    other=undefined;
    graph?.analyser.disconnect();
    graph?.gain.disconnect();
    graph?.context.removeEventListener("statechange",interrupted);
    graph=undefined;
    fadeEnd=0;
  }
  function interrupted(){
    if(graph?.context.state==="closed")pause();
  }
  function wire(context:AudioContext) {
    const gain=context.createGain();
    gain.gain.value=0;
    const analyser=context.createAnalyser();
    context.addEventListener("statechange",interrupted);
    analyser.connect(gain);
    gain.connect(context.destination);
    return {context,gain,analyser,pulse:bassEnvelope(analyser)};
  }
  function attach(slot:Channel){
    if(slot.source)return;
    const {context,analyser}=graph!;
    slot.fader=context.createGain();
    slot.source=context.createMediaElementSource(slot.audio);
    slot.source.connect(slot.fader);
    slot.fader.connect(analyser);
  }
  function level(){
    return mix.muted ? 0 : mix.music*mix.master;
  }
  function adjust(){
    if(!graph)return;
    const param=graph.gain.gain,now=graph.context.currentTime;
    param.cancelScheduledValues(now);
    param.setTargetAtTime(onAir ? level()*(speaking ? .22 : 1) : 0,now,speaking ? .035 : .095);
  }
  function memory(slot:Channel):SongMemory|undefined{
    if(!slot.song)return;
    const {id,title,artist}=slot.song;
    return {id,title,artist,second:Math.floor(slot.audio.currentTime||0)};
  }
  function save(){
    // A load that has not played yet must never erase a good bookmark.
    if(!started || !current.song || current.audio.error)return;
    const position=current.audio.currentTime;
    if(!Number.isFinite(position) || position<0 || (current.song.id===savedId && position===savedPosition))return;
    const song=memory(current);
    if(song){
      events.save(song,position);
      savedId=song.id;
      savedPosition=position;
    }
  }
  function dominant(){
    return other?.song && !other.audio.paused && (!playing || other.fader!.gain.value>current.fader!.gain.value) ? other : current;
  }
  function change(value:Playback){
    if(disposed)return;
    playing=value==="playing";
    // Buffering or switching songs must never briefly unmute the world score.
    const active=playing || (onAir && value==="tuning");
    if(onAir!==active){
      onAir=active;
      mixer()?.setRadio(active);
      disconnect?.();
      disconnect=undefined;
      if(active)disconnect=connectRadio({
        scope,
        memory:()=>{
          const slot=dominant();
          return level() && graph?.context.state==="running" && !slot.audio.paused &&
            (playing || slot!==current) ? memory(slot) : undefined;
        },
        duck(value){speaking=value;events.speech(value);adjust();},
        pulse:delta=>level() && !speaking && graph?.context.state==="running" ? graph.pulse(delta) : 0
      });
      else adjust();
    }
    events.state(value);
  }
  function retire(){
    if(other?.song)clear(other);
    fadeEnd=0;
  }
  function stop(reason:"paused"|"error"){
    cancelUnlock();
    ++sequence;
    retire();
    current.audio.pause();
    change(reason);
  }
  function pause(){
    resumeOnReturn=false;
    stop("paused");
    save();
  }
  function advance(){
    advancing=true;
    try{events.next();}finally{advancing=false;}
  }

  function play(next:Track,second=0){
    if(disposed || !level())return;
    cancelUnlock();
    resumeOnReturn=false;
    requestedPosition=second;
    started=false;
    const context=mixer()?.voiceContext() as unknown as AudioContext|null;
    if(!context || context.state==="closed")return stop("error");
    const automatic=advancing;
    if(graph && graph.context!==context){
      releaseAudio();
      current=channel();
    }
    try{
      graph??=wire(context);
      // Allocate the second channel only at the first overlap. Rapid skips
      // replace the quieter request and preserve the louder song until ready.
      const keep=dominant();
      if(onAir && !keep.audio.paused && keep.audio.readyState>=2 && !keep.audio.ended){
        if(keep===current){
          current=other??channel();
          other=keep;
        }
        const tail=keep.audio;
        tail.onloadedmetadata=tail.onplaying=tail.onwaiting=tail.onerror=tail.onpause=tail.onended=tail.ontimeupdate=null;
        const now=context.currentTime;
        const volume=keep.fader!.gain.value;
        faderAt(keep,volume,now).linearRampToValueAtTime(1,now+.06);
      }else retire();
      fadeEnd=0;
      attach(current);
      faderAt(current,other?.song?0:1,context.currentTime);
      const request=++sequence;
      if(context.state==="suspended")void context.resume().catch(()=>{if(sequence===request)stop("error");});
      change("tuning");
      start(next,second,automatic,false);
    }catch{stop("error");}
  }

  function start(next:Track,second:number,automatic:boolean,relay:boolean){
    const request=sequence;
    const {audio}=current;
    const direct=publicRecording(next.catalogKey);
    if(relay || current.song?.id!==next.id || audio.error){
      current.song=next;
      audio.src=(!relay && direct) || radioUrl(next.id,"audio");
    }
    // Both the media error and the play promise may report one failed load.
    const recover=()=>{
      if(sequence!==request)return;
      if(!relay && direct && audio.src===direct && !document.hidden && level()){
        ++sequence;
        change("tuning");
        start(next,audio.currentTime||second,automatic,true);
      }else stop("error");
    };
    audio.onerror=()=>{if(audio.error)recover();};
    audio.onplaying=()=>{
      if(sequence!==request || audio.paused)return;
      started=true;
      if(other?.song && !fadeEnd){
        const tail=other.audio,now=graph!.context.currentTime;
        const remaining=tail.duration-tail.currentTime;
        const duration=Math.min(automatic?4.5:1.2,Number.isFinite(remaining)?remaining-.08:1.2);
        if(tail.paused || tail.ended || duration<=.05){
          retire();
          faderAt(current,1,now);
        }else{
          blend(other,current,now,duration);
          fadeEnd=now+duration;
        }
      }
      change("playing");
    };
    audio.onwaiting=()=>{
      if(sequence!==request || audio.paused)return;
      if(other?.song && fadeEnd && !other.audio.paused){
        const now=graph!.context.currentTime;
        faderAt(other,other.fader!.gain.value,now).linearRampToValueAtTime(1,now+.05);
        faderAt(current,0,now);
        fadeEnd=0;
      }
      change("tuning");
    };
    audio.onpause=()=>{if(sequence===request && audio.paused && !audio.ended && !audio.error && playing)pause();};
    audio.onended=()=>{if(sequence===request && audio.ended)advance();};
    audio.ontimeupdate=()=>{
      if(sequence!==request || !playing || audio.paused || audio.seeking)return;
      if(fadeEnd && graph!.context.currentTime>=fadeEnd)retire();
      if(!other?.song && (savedId!==next.id || Math.abs(audio.currentTime-savedPosition)>=10))save();
      const remaining=audio.duration-audio.currentTime;
      if(!other?.song && remaining>0 && remaining<=Math.min(5,audio.duration*.25))advance();
    };
    // Some mobile players discard a seek issued before metadata is available.
    audio.onloadedmetadata=()=>{
      if(sequence!==request || !second || started || audio.seeking)return;
      if(second<audio.duration && audio.currentTime<.1)audio.currentTime=second;
    };
    // Keep the existing decoder position on a warm return. Even seeking
    // to the same timestamp can rewind to an earlier frame on WebKit.
    if(audio.currentTime!==second)audio.currentTime=second;
    void audio.play().catch(error=>{
      if(sequence!==request)return;
      if(audio.error || error?.name==="NotSupportedError")recover();
      else {
        stop("error");
        if(error?.name==="NotAllowedError"){
          document.addEventListener("click",unlock,true);
          document.addEventListener("keydown",unlock,true);
        }
      }
    });
  }
  function unlock(){
    if(current.song)play(current.song,requestedPosition);
  }
  function cancelUnlock(){
    document.removeEventListener("click",unlock,true);
    document.removeEventListener("keydown",unlock,true);
  }
  function hide(){
    if(!onAir && current.audio.paused)return;
    pause();
    resumeOnReturn=true;
  }
  function show(){
    if(resumeOnReturn && !document.hidden && current.song){
      play(current.song,started?current.audio.currentTime:requestedPosition);
    }
  }
  const visibility=()=>document.hidden?hide():show();
  document.addEventListener("visibilitychange",visibility);
  window.addEventListener("pagehide",hide);
  window.addEventListener("pageshow",show);
  return {
    get audio(){return current.audio;},play,pause,
    settings(next:Mix){
      mix=next;
      if(!level() && (onAir || !current.audio.paused))pause();
      adjust();
    },
    destroy(){
      disposed=true;
      ++sequence;
      cancelUnlock();
      document.removeEventListener("visibilitychange",visibility);
      window.removeEventListener("pagehide",hide);
      window.removeEventListener("pageshow",show);
      save();
      disconnect?.();
      if(onAir)mixer()?.setRadio(false);
      releaseAudio();
    }
  };
}
