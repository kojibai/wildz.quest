"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Mic, Square, Volume2, VolumeX, X, ArrowUp } from "lucide-react";
import { WildsCreatureThumbnail } from "./WildsCreatureThumbnail";
import type { PortableCardAsset } from "./portable-card";
import { startTrailDictation, trailRecognizer } from "./trail-dictation";
import styles from "./WildsTrailTalk.module.css";

export function WildsTrailTalk({asset, draft, edit, send, close, voice, toggleVoice, interrupt, prepare, exchange,
  quote, error, busy, journal}: {
  asset:PortableCardAsset; draft:string; edit:(text:string)=>void; send:()=>void; close:()=>void;
  voice:boolean; toggleVoice?:()=>void; interrupt:()=>void; prepare:()=>void;
  exchange?:{user:string;reply:string}; quote?:string; error:string; busy:boolean; journal:string|null;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const story = useRef<HTMLDivElement>(null);
  const compose = useRef<HTMLTextAreaElement>(null);
  const mic = useRef<ReturnType<typeof startTrailDictation>|null>(null);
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
    panel.showModal();
    viewport?.addEventListener("resize",fit);
    viewport?.addEventListener("scroll",fit);
    return ()=>{
      mic.current?.cancel();
      viewport?.removeEventListener("resize",fit);
      viewport?.removeEventListener("scroll",fit);
      panel.close();
    };
  },[]);
  useEffect(()=>{
    const stop=()=>{
      if (!document.hidden) return;
      mic.current?.cancel();
      mic.current=null;
      setListening(false);
      setPreview("");
      interrupt();
    };
    document.addEventListener("visibilitychange",stop);
    return ()=>document.removeEventListener("visibilitychange",stop);
  },[interrupt]);
  useLayoutEffect(()=>{
    if (story.current) story.current.scrollTop=story.current.scrollHeight;
  },[exchange?.user,exchange?.reply,preview,error]);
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
  return <dialog ref={dialog} aria-label={`Talk to ${name}`} className={styles.panel}
    onCancel={event=>{event.preventDefault();close();}}
    onPointerDown={event=>event.stopPropagation()} onKeyDown={event=>event.stopPropagation()}
    onClick={event=>{
      event.stopPropagation();
      if (event.target!==dialog.current) return;
      const box=event.currentTarget.getBoundingClientRect();
      if (event.clientY<box.top || event.clientX<box.left || event.clientX>box.right || event.clientY>box.bottom) close();
    }}>
    <header>
      <WildsCreatureThumbnail asset={asset} className={styles.face}/>
      <div><strong>{name}</strong><small>{listening ? "Listening…" : busy ? "Thinking…" : "Trail conversation"}</small></div>
      {toggleVoice && <button type="button" aria-label={voice?"Mute reply":"Speak reply"} aria-pressed={voice} onClick={toggleVoice}>
        {voice?<Volume2 size={19}/>:<VolumeX size={19}/>}</button>}
      <button type="button" aria-label="Close conversation" onClick={close}><X size={20}/></button>
    </header>
    <div className={styles.story} ref={story} aria-live="polite">
      {quote ? <p>{quote}</p> : exchange ? <>
        <p className={styles.you}>{exchange.user}</p>
        {exchange.reply && <p>{exchange.reply}</p>}
      </> : <p className={styles.invite}>What would you like to ask {name}?</p>}
      {journal && <small>Trail journal · {journal}</small>}
      {(error || hint) && <small role="alert">{error || hint}</small>}
    </div>
    <form onSubmit={event=>{event.preventDefault(); if (!busy && !listening && draft.trim()) {
      compose.current?.blur();setHint("");send();
    }}}>
      {recognize && <button type="button" disabled={busy} data-live={listening}
        aria-label={listening?"Finish dictation":"Dictate message"} onClick={dictate}>
        {listening?<Square size={15} fill="currentColor"/>:<Mic size={21}/>}</button>}
      <textarea ref={compose} aria-label={`Message to ${name}`} rows={draft.length + preview.length > 32 ? 2 : 1} maxLength={600} disabled={busy}
        readOnly={listening} value={listening ? [draft,preview].filter(Boolean).join(" ") : draft}
        onChange={event=>{edit(event.target.value);setHint("");}} onFocus={prepare}
        placeholder={listening ? "Listening…" : "Say something…"} enterKeyHint="send"
        onKeyDown={event=>{if(event.key==="Enter"&&!event.shiftKey&&!event.nativeEvent.isComposing){
          event.preventDefault(); event.currentTarget.form?.requestSubmit();
        }}}/>
      <button type="submit" aria-label={`Send message to ${name}`} disabled={busy||listening||!draft.trim()}><ArrowUp size={21}/></button>
    </form>
    <small className={styles.note}>{listening ? "Finish, then review before sending." :
      recognize ? "Use your device’s dictation or type. Send to share." : "Type or use your keyboard’s microphone."}</small>
  </dialog>;
}
