"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {currentCreatureSpeech} from "./creature-voice-playback";
import {CreatureCall} from "./CreatureCall";
import {startTrailCall, type CallPhase} from "./trail-voice";
import { Phone, Mic, Square, Volume2, VolumeX, X, ArrowUp } from "lucide-react";
import { WildsCreatureThumbnail } from "./WildsCreatureThumbnail";
import type { PortableCardAsset } from "./portable-card";
import { startTrailDictation, trailRecognizer } from "./trail-dictation";
import { TrailTranscript } from "./TrailTranscript";
import type { CreatureObserverMemoryTurn } from "./creature-history-types";
import styles from "./WildsTrailTalk.module.css";

export function WildsTrailTalk({history, olderCount, setCallCoversWorld,mini,resize,portrait,asset, draft, edit, send, callTurn, callPreview, hangUp, close, voice, toggleVoice, interrupt, prepare, exchange,
  quote, error, busy, journal, keepMemory}: {
  keepMemory?:()=>void;
  history:readonly CreatureObserverMemoryTurn[]; olderCount:number;
  setCallCoversWorld?:(covered:boolean)=>void;
  mini:boolean; resize:(mini:boolean)=>void; portrait:React.ReactNode;
  callTurn:(message:string)=>Promise<void>; callPreview:(words:string,listening?:boolean,settled?:boolean)=>void; hangUp:()=>void;
  asset:PortableCardAsset; draft:string; edit:(text:string)=>void; send:()=>void; close:()=>void;
  voice:boolean; toggleVoice?:()=>void; interrupt:()=>void; prepare:(calling?:boolean)=>void;
  exchange?:{user:string;reply:string}; quote?:string; error:string; busy:boolean; journal:string|null;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const compose = useRef<HTMLTextAreaElement>(null);
  const mic = useRef<ReturnType<typeof startTrailDictation>|null>(null);
  const call = useRef<ReturnType<typeof startTrailCall>|null>(null);
  const [phase,setPhase]=useState<CallPhase|null>(null);
  // Only the opaque video surface covers the entire world. Chat, dictation
  // and the floating call keep the world visible and interactive.
  const covered = !!phase && !mini;
  useLayoutEffect(()=>{
    if (!covered || !setCallCoversWorld) return;
    setCallCoversWorld(true);
    return ()=>setCallCoversWorld(false);
  },[covered,setCallCoversWorld]);
  const [liveWords,setLiveWords]=useState("");
  const [spoken,setSpoken]=useState("");
  const handlers=useRef({callTurn,callPreview,hangUp});
  useLayoutEffect(()=>{handlers.current={callTurn,callPreview,hangUp};});
  const endCall=useCallback(()=>{
    if (!call.current) return;
    call.current.end();
    call.current=null;
    handlers.current.hangUp();
    if (mini) close();
    setPhase(null);
    setSpoken("");
    setLiveWords("");
    setHint("");
  },[mini,close]);
  const [listening,setListening] = useState(false);
  const [preview,setPreview] = useState("");
  const [hint,setHint] = useState("");
  const name = asset.manifest.name;
  const recognize = trailRecognizer();
  useLayoutEffect(()=>{
    const panel = dialog.current!;
    const viewport = window.visualViewport;
    const fit = () => {
      panel.toggleAttribute("data-compact",(viewport?.height ?? window.innerHeight)<240);
      panel.style.setProperty("--available",(viewport?.height ?? window.innerHeight)+"px");
      panel.style.setProperty("--lift",Math.max(0,window.innerHeight-(viewport?.height ?? window.innerHeight)-(viewport?.offsetTop ?? 0))+"px");
    };
    fit();

    viewport?.addEventListener("resize",fit);
    viewport?.addEventListener("scroll",fit);
    return ()=>{
      call.current?.end();
      mic.current?.cancel();
      viewport?.removeEventListener("resize",fit);
      viewport?.removeEventListener("scroll",fit);
      panel.close();
    };
  },[]);
  useLayoutEffect(()=>{
    const panel=dialog.current!;
    if (panel.open) panel.close();
    if (mini) {
      panel.show();
      // Release the modal's autofocus so WASD returns to the world.
      if (document.activeElement instanceof HTMLElement && panel.contains(document.activeElement)) document.activeElement.blur();
    }
    else panel.showModal();
  },[mini]);
  useEffect(()=>{
    const stop=()=>{
      if (!document.hidden) return;
      endCall();
      mic.current?.cancel();
      mic.current=null;
      setListening(false);
      setPreview("");
      interrupt();
    };
    document.addEventListener("visibilitychange",stop);
    return ()=>document.removeEventListener("visibilitychange",stop);
  },[interrupt,endCall]);
  function dictate() {
    if (mic.current) { mic.current.stop(); return; }
    if (!recognize || busy) return;
    interrupt();
    prepare();
    setHint("");
    setPreview("");
    setListening(true);
    try {
      mic.current=startTrailDictation(recognize,navigator.language || "en-US",setPreview,(text,issue)=>{
        mic.current=null;
        setListening(false);
        setPreview("");
        const next=(draft.trim()+" "+text).trim();
        if (text) edit(next.slice(0,600));
        setHint(issue || (next.length>600 ? "Draft shortened to 600 characters. Review before sending." : ""));
      });
    } catch {
      setListening(false);
      setHint("Voice input isn’t available here. Try keyboard dictation.");
    }
  }
  function beginCall(){
    if (!recognize || busy || call.current) return;
    const speaking = currentCreatureSpeech(asset.id);
    prepare(true);
    if (!voice) toggleVoice?.();
    call.current=startTrailCall(recognize,navigator.language || "en-US",{
      speaking,
      phase:(next,issue)=>{setPhase(next);setHint(issue || "");},
      preview:(words,listening,settled)=>{setLiveWords(words);handlers.current.callPreview(words,listening,settled);},
      send:words=>{setSpoken(words);return handlers.current.callTurn(words);}
    });
  }
  return <dialog ref={dialog} data-mini={mini} data-call={!!phase} aria-label={phase ? `Call with ${name}` : `Talk to ${name}`} className={styles.panel}
    onCancel={event=>{event.preventDefault();if(call.current)endCall();else close();}}
    onPointerDown={event=>{
      event.stopPropagation();
      // WebKit suppresses the subsequent button click when touch
      // pointerdown is canceled. Keep mouse focus on gameplay only.
      if (mini && event.pointerType==="mouse") event.preventDefault();
    }} onKeyDown={event=>event.stopPropagation()}
    onClick={event=>{
      event.stopPropagation();
      if (phase || event.target!==dialog.current) return;
      const box=event.currentTarget.getBoundingClientRect();
      if (event.clientY<box.top || event.clientX<box.left || event.clientX>box.right || event.clientY>box.bottom) close();
    }}>
    {phase ? <CreatureCall hearing={!!liveWords} mini={mini} resize={resize} portrait={portrait} asset={asset} phase={phase} voice={voice} issue={hint || error}
      caption={spoken && exchange?.user===spoken && (!liveWords || phase==="reply") ? exchange.reply || spoken : liveWords}
      toggle={()=>call.current?.toggle()} end={endCall}/> : <>
    <header>
      <WildsCreatureThumbnail asset={asset} className={styles.face}/>
      <div><strong>{name}</strong><small>{listening ? "Listening…" : busy ? "Thinking…" : "Trail conversation"}</small></div>
      {recognize && <button type="button" className={styles.handset} aria-label={`Call ${name}`} disabled={busy || listening}
        onClick={beginCall}><Phone size={21} strokeWidth={1.6} fill="currentColor" aria-hidden="true"/></button>}
      {toggleVoice && <button type="button" aria-label={voice?"Mute reply":"Speak reply"} aria-pressed={voice} onClick={toggleVoice}>
        {voice?<Volume2 size={19}/>:<VolumeX size={19}/>}</button>}
      <button type="button" aria-label="Close conversation" onClick={close}><X size={20}/></button>
    </header>
    <TrailTranscript key={asset.id} history={history} olderCount={olderCount} name={name}>
      {quote ? <p>{quote}</p> : exchange ? <>
        <p className={styles.you}>{exchange.user}</p>
        {exchange.reply && <p>{exchange.reply}</p>}
      </> : <p className={styles.invite}>What would you like to ask {name}?</p>}
      {keepMemory && <button type="button" className={styles.keepMemory} onClick={keepMemory}>✦ Save memory</button>}
      {journal && <small role="status">Trail journal · {journal}</small>}
      {(error || hint) && <small role="alert">{error || hint}</small>}
    </TrailTranscript>
    <form onSubmit={event=>{event.preventDefault(); if (!busy && !listening && draft.trim()) {
      compose.current?.blur();setHint("");send();
    }}}>
      {recognize && <button type="button" disabled={busy} data-live={listening}
        aria-label={listening?"Finish dictation":"Dictate message"} onClick={dictate}>
        {listening?<Square size={15} fill="currentColor"/>:<Mic size={21}/>}</button>}
      <textarea ref={compose} aria-label={`Message to ${name}`} rows={draft.length + preview.length > 32 ? 2 : 1} maxLength={600} disabled={busy}
        readOnly={listening} value={listening ? [draft,preview].filter(Boolean).join(" ") : draft}
        onChange={event=>{edit(event.target.value);setHint("");}} onFocus={()=>prepare()}
        placeholder={listening ? "Listening…" : "Say something…"} enterKeyHint="send"
        onKeyDown={event=>{if(event.key==="Enter"&&!event.shiftKey&&!event.nativeEvent.isComposing){
          event.preventDefault(); event.currentTarget.form?.requestSubmit();
        }}}/>
      <button type="submit" aria-label={`Send message to ${name}`} disabled={busy||listening||!draft.trim()}><ArrowUp size={21}/></button>
    </form>
    <small className={styles.note}>{listening ? "Finish, then review before sending." :
      recognize ? "Use your device’s dictation or type. Send to share." : "Type or use your keyboard’s microphone."}</small>
  </>}
  </dialog>;
}
