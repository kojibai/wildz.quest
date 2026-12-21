import { bassEnvelope, connectRadio } from "./wildz-radio-signal";
import { publicRecording, radioUrl, type SongMemory, type Track } from "./wildz-radio";
import type { RadioOptions } from "./WildsAudioSettings";
import type { WildsAudioSettings } from "./wilds-audio";

export type Playback="idle"|"tuning"|"playing"|"paused"|"error";
type Mix=Pick<WildsAudioSettings,"master"|"music"|"muted">;

export function createDeck(scope:string,mixer:RadioOptions["mixer"],initial:Mix,events:{
  state:(state:Playback)=>void;
  speech:(active:boolean)=>void;
  save:(song:SongMemory)=>void;
  next:()=>void;
}) {
  let audio=new Audio();
  audio.preload="none";
  let mix=initial, track:Track|undefined, graph:ReturnType<typeof wire>|undefined;
  let playing=false,speaking=false,disposed=false,sequence=0;
  let disconnect:(()=>void)|undefined;
  function releaseAudio(){
    audio.onplaying=audio.onwaiting=audio.onerror=audio.onpause=audio.onended=null;
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
    graph?.source.disconnect();
    graph?.analyser.disconnect();
    graph?.gain.disconnect();
    graph?.context.removeEventListener("statechange",interrupted);
    graph=undefined;
  }
  function interrupted(){
    if(graph?.context.state==="closed")pause();
  }
  function wire(context:AudioContext) {
    const gain=context.createGain();
    gain.gain.value=0;
    const analyser=context.createAnalyser();
    const source=context.createMediaElementSource(audio);
    context.addEventListener("statechange",interrupted);
    source.connect(analyser);
    analyser.connect(gain);
    gain.connect(context.destination);
    return {context,source,gain,analyser,pulse:bassEnvelope(analyser)};
  }
  function level(){
    return mix.muted ? 0 : mix.music*mix.master;
  }
  function adjust(){
    if(!graph)return;
    const param=graph.gain.gain,now=graph.context.currentTime;
    param.cancelScheduledValues(now);
    param.setTargetAtTime(playing ? level()*(speaking ? .22 : 1) : 0,now,speaking ? .035 : .095);
  }
  function memory():SongMemory|undefined{
    if(!track)return;
    const {id,title,artist}=track;
    return {id,title,artist,second:Math.floor(audio.currentTime||0)};
  }
  function save(){
    const song=memory();
    if(song)events.save(song);
  }
  function change(value:Playback){
    if(disposed)return;
    const active=value==="playing";
    if(playing!==active){
      playing=active;
      mixer()?.setRadio(active);
      disconnect?.();
      disconnect=undefined;
      if(active)disconnect=connectRadio({
        scope,
        memory:()=>level() && graph?.context.state==="running" && !audio.paused ? memory() : undefined,
        duck(value){speaking=value;events.speech(value);adjust();},
        pulse:delta=>level() && !speaking && graph?.context.state==="running" ? graph.pulse(delta) : 0
      });
      if(!active)adjust();
    }
    events.state(value);
  }
  function pause(){
    ++sequence;
    audio.pause();
    change("paused");
    save();
  }
  function fail(){
    ++sequence;
    audio.pause();
    change("error");
  }
  function play(next:Track,second=0,relay=false){
    if(disposed || !level())return;
    const request=++sequence;
    const context=mixer()?.voiceContext() as unknown as AudioContext|null;
    if(!context || context.state==="closed")return fail();
    try{
      if(context.state==="suspended")void context.resume().catch(()=>{if(sequence===request)fail();});
      // A media element can belong to one context for its entire lifetime.
      // Only replace it when the world itself has replaced its device graph.
      if(graph && graph.context!==context){
        releaseAudio();
        audio=new Audio();
        audio.preload="none";
        listen();
        track=undefined;
      }
      graph??=wire(context);
      change("tuning");
      const direct=publicRecording(next.catalogKey);
      if(relay || track?.id!==next.id || audio.error){
        track=next;
        if(!audio.crossOrigin)audio.crossOrigin="anonymous";
        audio.src=(!relay && direct) || radioUrl(next.id,"audio");
      }
      // A failed stream can report both an error event and a rejected play.
      // Only the current request may retry, once, using the same element.
      const recover=()=>{
        if(sequence!==request)return;
        if(!relay && direct && audio.src===direct && !document.hidden && level()){
          play(next,audio.currentTime||second,true);
        }else fail();
      };
      audio.onerror=()=>{if(audio.error)recover();};
      audio.currentTime=second;
      void audio.play().catch(error=>{
        if(sequence!==request)return;
        if(audio.error || error?.name==="NotSupportedError")recover();
        else fail();
      });
    }catch{fail();}
  }
  function listen(){
    audio.onplaying=()=>{if(!audio.paused)change("playing");};
    audio.onwaiting=()=>{if(!audio.paused)change("tuning");};
    audio.onpause=()=>{if(audio.paused && !audio.ended && !audio.error && playing)pause();};
    audio.onended=()=>{if(audio.ended){change("idle");events.next();}};
  }
  listen();
  const hide=()=>{if(document.hidden && !audio.paused)pause();};
  document.addEventListener("visibilitychange",hide);
  window.addEventListener("pagehide",pause);
  return {
    get audio(){return audio;},play,pause,
    settings(next:Mix){
      mix=next;
      if(!level() && !audio.paused)pause();
      adjust();
    },
    destroy(){
      disposed=true;
      ++sequence;
      document.removeEventListener("visibilitychange",hide);
      window.removeEventListener("pagehide",pause);
      save();
      disconnect?.();
      if(playing)mixer()?.setRadio(false);
      releaseAudio();
    }
  };
}
