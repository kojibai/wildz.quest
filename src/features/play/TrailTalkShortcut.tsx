"use client";
import {useEffect,useRef,useState} from "react";
import {Mic} from "lucide-react";
import {holdMs, holdTransmission, slideToTalk} from "./trail-voice";
import {trailRecognizer} from "./trail-dictation";
import {prepareLocalNeuralVoice} from "./local-neural-voice";
import {unlockCreatureVoice} from "./creature-voice-playback";
import shortcuts from "./WildsTrailShortcuts.module.css";

export function TrailTalkShortcut({name,open}:{name:string;open:(origin:HTMLButtonElement,message?:string)=>void}) {
  const gesture = useRef<{id:number;x:number;y:number;timer:number;released?:boolean;mic?:ReturnType<typeof holdTransmission>} | null>(null);
  const [status,setStatus]=useState("");
  useEffect(()=>{
    if (!status || gesture.current) return;
    const timer=setTimeout(()=>setStatus(""),3200);
    return ()=>clearTimeout(timer);
  },[status]);
  const consume = useRef(false);
  function cancel(){
    const press=gesture.current;
    if (!press) return;
    clearTimeout(press.timer);
    press.mic?.cancel();
    gesture.current=null;
    setStatus("");
  }
  useEffect(()=>{
    window.addEventListener("blur",cancel);
    document.addEventListener("visibilitychange",cancel);
    return ()=>{
      window.removeEventListener("blur",cancel);
      document.removeEventListener("visibilitychange",cancel);
      cancel();
    };
  },[]);
  return <button type="button" className={shortcuts.shortcut+" "+shortcuts.talk}
    aria-label={`Talk to ${name}`} aria-haspopup="dialog" title="Tap or swipe up for chat. Hold to speak, release to send."
    data-holding={!!gesture.current?.mic}
    onContextMenu={e=>e.preventDefault()}
    onPointerDown={e=>{
      if (!e.isPrimary || e.button!==0) return;
      cancel();
      consume.current=false;
      setStatus("");
      const button=e.currentTarget;
      const id=e.pointerId;
      button.setPointerCapture(id);
      const timer=window.setTimeout(()=>{
        const press=gesture.current;
        if (!press || press.id!==id) return;
        const recognizer=trailRecognizer();
        if (!recognizer) return;
        consume.current=true;
        void unlockCreatureVoice().catch(()=>false);
        prepareLocalNeuralVoice();
        setStatus("Listening…");
        const fail=(issue:string)=>{
          if (gesture.current!==press) return;
          cancel();
          setStatus(issue);
        };
        try {
          press.mic=holdTransmission(recognizer,navigator.language || "en-US",
            words=>setStatus(words || "Listening…"),words=>{
              if (gesture.current!==press) return;
              cancel();
              open(button,words);
            },fail);
        } catch {fail("Tap to type instead.");}
      },holdMs);
      gesture.current={id,x:e.clientX,y:e.clientY,timer};
    }}
    onPointerMove={e=>{
      const press=gesture.current;
      if (!press || e.pointerId!==press.id || !slideToTalk(e.clientX-press.x,e.clientY-press.y)) return;
      consume.current=true;
      cancel();
      open(e.currentTarget);
    }}
    onPointerCancel={cancel}
    onLostPointerCapture={()=>{if (!gesture.current?.released) cancel();}}
    onPointerUp={e=>{
      const press=gesture.current;
      if (press?.id!==e.pointerId) return;
      clearTimeout(press.timer);
      press.released=true;
      if (press.mic) press.mic.release();
      else cancel();
    }}
    onClick={e=>{
      if (!consume.current || !e.detail) open(e.currentTarget);
      consume.current=false;
    }}>
    {status && <span className={shortcuts.transcript} role="status">{status}</span>}
    {gesture.current?.mic ? <Mic aria-hidden="true"/> :
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
            <path d="M7.5 19.2 3.8 21l.85-4.7C-1.4 8 6.3.6 14.7 3.1c10.5 3.1 8.6 16.7-2.7 16.7-1.6 0-3.1-.2-4.5-.6Z"/>
            <path d="M7.5 10v2m3-4.6v7.2m3-6v4.8m3-3.4v2"/>
          </svg>
    }
  </button>;
}
