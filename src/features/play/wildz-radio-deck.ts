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
  heard?:(id:string)=>void;
  restored?:(track:Track)=>void;
  transition?:(now:number,position:number)=>boolean;
}) {
  let current=channel(),other:Channel|undefined;
  let mix=initial,graph:ReturnType<typeof wire>|undefined;
  let onAir=false,speaking=false,disposed=false,sequence=0;
  let playing=false,fadeEnd=0,advancing=false;
  let started=false,requestedPosition=0,resumeOnReturn=false;
  let savedId="",savedPosition=-1;
  let disconnect:(()=>void)|undefined;
  let waiting:ReturnType<typeof setTimeout>|undefined;

  function cancelWait(){
    if(waiting!==undefined)clearTimeout(waiting);
    waiting=undefined;
  }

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
  function adjust(timeConstant=.18){
    if(!graph)return;
    const param=graph.gain.gain,now=graph.context.currentTime;
    param.cancelScheduledValues(now);
    // Leave about 2.2 dB for a voice on the shared output. Neither deck's
    // equal-power crossfade changes when a companion speaks.
    param.setTargetAtTime(onAir ? level()*(speaking ? .78 : 1) : 0,now,timeConstant);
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
    // Keep the outgoing track connected to the world during a transition.
    const active=playing || (onAir && value==="tuning");
    if(onAir!==active){
      onAir=active;
      disconnect?.();
      disconnect=undefined;
      if(active)disconnect=connectRadio({
        scope,
        memory:()=>{
          const slot=dominant();
          return level() && graph?.context.state==="running" && !slot.audio.paused &&
            (playing || slot!==current) ? memory(slot) : undefined;
        },
        duck(value){
          // Ease back through breaths. A fresh connection still uses the
          // normal start time when there is no conversation.
          const releasing=speaking && !value;
          speaking=value;
          events.speech(value);
          adjust(value ? .12 : releasing ? .36 : .18);
        },
        pulse:delta=>level() && !speaking && graph?.context.state==="running" ? graph.pulse(delta) : 0
      });
      else {
        speaking=false;
        adjust();
      }
    }
    events.state(value);
  }
  function retire(){
    if(other?.song)clear(other);
    fadeEnd=0;
  }
  function stop(reason:"paused"|"error"){
    cancelWait();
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
    cancelWait();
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

  function start(next:Track,second:number,automatic:boolean,relay:boolean,continuing=false){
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
      cancelWait();
      if(!relay && direct && audio.src===direct && !document.hidden && level()){
        ++sequence;
        change("tuning");
        start(next,audio.currentTime||second,automatic,true);
      }else if(automatic && other?.song && !other.audio.paused && !other.audio.ended && !other.audio.error){
        // Both transports missed the incoming track. Keep the working
        // decoder and its position, without retrying on every timeupdate.
        ++sequence;
        const outgoing=other.song;
        [current,other]=[other,current];
        retire();
        const now=graph!.context.currentTime;
        faderAt(current,current.fader!.gain.value,now).linearRampToValueAtTime(1,now+.06);
        requestedPosition=current.audio.currentTime;
        started=true;
        events.restored?.(outgoing);
        start(outgoing,requestedPosition,false,false,true);
      }else stop("error");
    };
    audio.onerror=()=>{if(audio.error)recover();};
    audio.onplaying=()=>{
      if(sequence!==request || audio.paused)return;
      cancelWait();
      if(!started)events.heard?.(next.id);
      started=true;
      if(other?.song && !fadeEnd){
        const tail=other.audio,now=graph!.context.currentTime;
        const remaining=tail.duration-tail.currentTime;
        const tempo=other.song.mix?.[0];
        const bars=tempo?Math.min(6,480/tempo):4.5;
        const voice=next.mix?Math.max(1.5,next.mix[4]!/25):bars;
        const duration=Math.min(automatic?Math.min(bars,voice):1.2,Number.isFinite(remaining)?remaining-.08:1.2);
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
      // WebKit may wait indefinitely without an error. Only watch an actual
      // wait. One relay attempt at this position, never a polling loop.
      if(waiting===undefined && !relay && direct && audio.src===direct){
        waiting=setTimeout(()=>{
          waiting=undefined;
          if(sequence===request && !audio.paused && !document.hidden && level() &&
             audio.readyState<3 && graph?.context.state==="running")recover();
        },started?1800:3500);
      }
    };
    // Our own stops invalidate request before pausing. WebKit can also
    // pause a fully buffered decoder during an output interruption.
    let resumedAt=-Infinity;
    audio.onpause=()=>{
      if(sequence!==request || !audio.paused || audio.ended || audio.error || !onAir || !level())return;
      if(document.hidden){hide();return;}
      requestedPosition=audio.currentTime || second;
      const defer=()=>{
        if(sequence!==request)return;
        stop("paused");
        document.addEventListener("click",unlock,true);
        document.addEventListener("keydown",unlock,true);
      };
      // Retry in place once. Require real playback progress to rearm
      // so a device refusing playback cannot create a retry loop.
      if(requestedPosition-resumedAt<5){defer();return;}
      resumedAt=requestedPosition;
      cancelWait();
      change("tuning");
      const context=graph!.context;
      if(context.state==="suspended")void context.resume().catch(defer);
      void audio.play().catch(defer);
    };
    audio.onended=()=>{if(sequence===request && audio.ended)advance();};
    audio.ontimeupdate=()=>{
      if(sequence!==request || !playing || audio.paused || audio.seeking)return;
      if(fadeEnd && graph!.context.currentTime>=fadeEnd)retire();
      if(!other?.song && (savedId!==next.id || Math.abs(audio.currentTime-savedPosition)>=10))save();
      const remaining=audio.duration-audio.currentTime;
      if(other?.song || remaining<=0 || continuing)return;
      const lead=next.mix?7+next.mix[3]!/25:5;
      if(remaining<=Math.min(lead,audio.duration*.25) ||
        (!speaking && remaining>lead+5 && events.transition?.(graph!.context.currentTime,audio.currentTime)))advance();
    };
    // Some mobile players discard a seek issued before metadata is available.
    audio.onloadedmetadata=()=>{
      if(sequence!==request || !second || started || audio.seeking)return;
      if(second<audio.duration && audio.currentTime<.1)audio.currentTime=second;
    };
    if(continuing){
      change("playing");
      return;
    }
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
    document.removeEventListener("click",unlock,{capture:true});
    document.removeEventListener("keydown",unlock,{capture:true});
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
      cancelWait();
      ++sequence;
      cancelUnlock();
      document.removeEventListener("visibilitychange",visibility);
      window.removeEventListener("pagehide",hide);
      window.removeEventListener("pageshow",show);
      save();
      disconnect?.();
      releaseAudio();
    }
  };
}
