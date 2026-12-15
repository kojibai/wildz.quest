import {startTrailDictation, type Recognizer} from "./trail-dictation";

export const holdMs = 280;
export function slideToTalk(dx:number,dy:number) {
  return dy <= -32 && -dy > Math.abs(dx);
}

// Recognition can end before release on iOS. Keep the one transcript local
// until release. Cancellation (including sliding up) never submits it.
export function holdTransmission(recognizer:Recognizer, lang:string,
  preview:(text:string,settled:boolean)=>void, send:(text:string)=>void, failed:(message:string)=>void) {
  let released = false, cancelled = false;
  let result: {text:string; issue?:string} | undefined;
  const deliver = ()=>{
    if (!released || cancelled || !result) return;
    cancelled = true;
    if (result.text && result.text.length<=600 && !result.issue) send(result.text);
    else failed(result.issue || "Try a shorter message.");
  };
  const mic = startTrailDictation(recognizer,lang,preview,(text,issue)=>{
    result={text,issue};
    deliver();
  });
  return {
    release(){
      if (released || cancelled) return;
      released=true;
      if (result) deliver();
      else mic.stop();
    },
    cancel(){ cancelled=true; mic.cancel(); }
  };
}

export type CallPhase = "listening" | "reply" | "muted" | "blocked";
export function startTrailCall(recognizer:Recognizer, lang:string, hooks:{
  speaking?:Promise<boolean>;
  phase:(phase:CallPhase,issue?:string)=>void;
  preview:(words:string,listening?:boolean,settled?:boolean)=>void;
  send:(words:string)=>Promise<void>;
}) {
  let mic:ReturnType<typeof startTrailDictation> | undefined;
  let timer:ReturnType<typeof setTimeout> | undefined;
  let ended=false, muted=false, replying=false;
  function listen(){
    if (ended || muted || replying || mic) return;
    hooks.phase("listening");
    hooks.preview("",true);
    try {
      mic=startTrailDictation(recognizer,lang,(words,settled)=>hooks.preview(words,false,settled),async(text,issue)=>{
        mic=undefined;
        if (ended || muted) return;
        // Retire the hypothesis in the same turn as submission. Otherwise
        // playback completion reopens it before the mic has rearmed, and
        // the previous question can occupy the worker for the next reply.
        hooks.preview("");
        if (issue || text.length>600) {
          muted=true;
          hooks.phase("blocked",issue || "Try a shorter message.");
          return;
        }
        if (!text) { timer=setTimeout(listen,450); return; }
        replying=true;
        hooks.phase("reply");
        try { await hooks.send(text); }
        catch { muted=true; if (!ended) hooks.phase("blocked","Tap the mic to try again."); }
        finally {
          replying=false;
          if (!ended && !muted) timer=setTimeout(listen,180);
        }
      },true);
    } catch {
      hooks.preview("");
      muted=true;
      hooks.phase("blocked","Tap the mic to reconnect.");
    }
  }
  function stop() {
    clearTimeout(timer);
    mic?.cancel();
    mic=undefined;
  }
  // Leave the speaker uninterrupted and avoid recognizing our own tail.
  if (hooks.speaking) {
    replying=true;
    hooks.phase("reply");
    void hooks.speaking.then(()=>{replying=false;listen();});
  } else listen();
  return {
    toggle(){
      if (ended) return;
      muted=!muted;
      if (muted) {stop(); hooks.preview("");hooks.phase("muted");}
      else if (replying) hooks.phase("reply");
      else listen();
    },
    end(){ended=true;stop();}
  };
}
