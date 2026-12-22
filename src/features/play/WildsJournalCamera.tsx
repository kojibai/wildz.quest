"use client";

import { useEffect, useRef, useState } from "react";
import { shutterRequests, type SightingCaption } from "./wilds-sighting-caption";
import { heardAtShutter } from "./wildz-radio-signal";
import type { SongMemory } from "./wildz-radio";
import { addAfterEffect } from "@react-three/fiber";
import Image from "next/image";
import { Camera, Video, Square, X, BookOpen, Mic, Check } from "lucide-react";
import { readWorldPoint, type WorldPoint } from "./wilds-world-frame";
import { describeWildsPoint } from "./wilds-world-geography";
import { companionCredit, type JournalPage } from "./wilds-journal";
import type { PortableCardAsset } from "./portable-card";
import styles from "./WildsJournal.module.css";

export function useJournalRecorder() {
  const [recording,setRecording]=useState(false);
  const [pending,setPending]=useState(false);
  const [error,setError]=useState("");
  const active=useRef<AbortController|null>(null);
  const stop=useRef<()=>void>(()=>{});
  useEffect(()=>{
    const hide=()=>{ if(document.hidden) {active.current?.abort();setRecording(false);setPending(false);} };
    document.addEventListener("visibilitychange",hide);
    return ()=>{document.removeEventListener("visibilitychange",hide);active.current?.abort();};
  },[]);
  const start=async(canvas:HTMLCanvasElement|null,done:(blob:Blob)=>void)=>{
    if(active.current)return;
    const task=active.current=new AbortController();
    setError("");setPending(true);
    let stream:MediaStream | undefined;
    let recorder:MediaRecorder|undefined,timeout:number|undefined;
    const release=()=>{
      window.clearTimeout(timeout);
      if(recorder?.state==="recording")recorder.stop();
      stream?.getTracks().forEach(track=>track.stop());
      if(active.current===task){active.current=null;stop.current=()=>{};}
    };
    task.signal.addEventListener("abort",release,{once:true});
    stop.current=()=>{task.abort();setPending(false);};
    try{
      if(!window.MediaRecorder)throw Error();
      stream=canvas ? canvas.captureStream(24) : await navigator.mediaDevices.getUserMedia({audio:true});
      if(task.signal.aborted){release();return;}
      const types=canvas?["video/mp4","video/webm"]:["audio/mp4","audio/webm","audio/ogg"];
      const mimeType=types.find(type=>MediaRecorder.isTypeSupported(type));
      if(!mimeType)throw Error();
      recorder=new MediaRecorder(stream,{mimeType,...(canvas?{videoBitsPerSecond:1800000}:{audioBitsPerSecond:80000})});
      const chunks:Blob[]=[];
      recorder.ondataavailable=e=>{if(e.data.size && !task.signal.aborted)chunks.push(e.data);};
      recorder.onstop=()=>{
        if(task.signal.aborted)return;
        release();setRecording(false);
        if(chunks.length)done(new Blob(chunks,{type:mimeType}));
        else setError("No recording was captured. Try again.");
      };
      recorder.onerror=()=>{task.abort();setRecording(false);setError("This recording was interrupted.");};
      recorder.start();
      setRecording(true);
      stop.current=()=>{if(recorder?.state==="recording") recorder.stop();};
      timeout=window.setTimeout(()=>stop.current(),canvas?12000:60000);
    }catch{
      if(!task.signal.aborted)setError(canvas?"Video capture is unavailable here. Try a photograph.":"Allow microphone access to record a voice note on this device.");
      if(!task.signal.aborted){setPending(false);task.abort();}
    } finally {if(!task.signal.aborted)setPending(false);}
  };
  return {recording,pending,error,start,stop:()=>stop.current()};
}

// Read the same frame the player sees, before WebGL discards it. No permanent
// draw hook, secondary renderer or preserveDrawingBuffer on the gameplay canvas.
function photograph(canvas:HTMLCanvasElement,signal:AbortSignal,caption?:SightingCaption){
  return new Promise<Blob>((resolve,reject)=>{
    if(caption)shutterRequests.set(canvas,caption);
    const fail=()=>{cleanup();reject(Error("Face the world and try again."));};
    const timer=window.setTimeout(fail,1800);
    const cleanup=()=>{
      if(caption && shutterRequests.get(canvas)===caption)shutterRequests.delete(canvas);
      window.clearTimeout(timer);remove();signal.removeEventListener("abort",fail);};
    const remove=addAfterEffect(()=>{
      cleanup();
      try{canvas.toBlob(blob=>blob?.size?resolve(blob):fail(),"image/jpeg",.92);}catch{fail();}
    });
    signal.addEventListener("abort",fail,{once:true});
  });
}

export function WildsJournalCamera({owner,card,close}:{owner:string;card?:PortableCardAsset;close:(read:boolean)=>void}){
  const recorder=useJournalRecorder();
  const [message,setMessage]=useState("");
  const [saving,setSaving]=useState(false);
  const task=useRef<AbortController|null>(null);
  useEffect(()=>()=>task.current?.abort(),[]);
  async function keep(kind:"photo"|"clip", at:number, song:SongMemory|undefined, capture:(signal:AbortSignal)=>Promise<Blob>){
    if(task.current)return;
    const action=task.current=new AbortController();
    setSaving(true);setMessage("");
    try{
      const data=await capture(action.signal);
      if(action.signal.aborted)return;
      const {journalLibrary}=await import("./wilds-journal-library");
      await journalLibrary(owner).keep({id:crypto.randomUUID(),at,kind,...(song?{song}:{}),...companionCredit(card),
        text:(kind==="photo"?"A still moment":"A glimpse of the wilds")+(card?" with "+card.manifest.name:"")},data);
      setMessage("Kept in your journal");
    }catch{setMessage("Couldn’t keep this memory. Check device storage and try again.");}
    finally{task.current=null;setSaving(false);}
  }
  const snap=(movie:boolean)=>{
    const canvas=document.querySelector<HTMLCanvasElement>(".wilds-canvas-wrap canvas");
    if(!canvas)return;
    setMessage("");
    const at=Date.now(),song=heardAtShutter(owner);
    if(movie)void recorder.start(canvas,clip=>void keep("clip",at,song,async()=>clip));
    else void keep("photo",at,song,signal=>photograph(canvas,signal));
  };
  const busy=recorder.recording || recorder.pending || saving;
  return <div className={styles.camera} role="group" aria-label="Journal camera">
    <button disabled={busy} onClick={()=>close(false)} aria-label="Close camera"><X/></button>
    <button disabled={busy} onClick={()=>snap(false)} aria-label="Save photograph"><Camera/></button>
    <button disabled={saving || recorder.pending} onClick={()=>recorder.recording?recorder.stop():snap(true)}
      aria-label={recorder.recording?"Stop clip":"Record a 12 second clip"}>{recorder.recording?<Square fill="#ff8167"/>:<Video/>}</button>
    <button disabled={busy} onClick={()=>close(true)} aria-label="Return to journal"><BookOpen/></button>
    <small role="status">{recorder.error || message || (recorder.recording?"● Recording · 12 s max":saving?"Saving…":"Journal camera")}</small>
  </div>;
}

type Exposure={photo:Blob;page:JournalPage;sighting?:string};

function MomentCaption({shot,owner,discard,kept,available}:{
  shot:Exposure;owner:string;discard:()=>void;kept:()=>void;available:boolean;
}){
  const audio=useJournalRecorder();
  const [voice,setVoice]=useState<Blob>();
  const [text,setText]=useState("");
  const [preview,setPreview]=useState("");
  const [playback,setPlayback]=useState("");
  const [saving,setSaving]=useState(false),[error,setError]=useState("");
  useEffect(()=>{
    const url=URL.createObjectURL(shot.photo);
    setPreview(url);
    return ()=>URL.revokeObjectURL(url);
  },[shot]);
  useEffect(()=>{
    if(!voice){setPlayback("");return;}
    const url=URL.createObjectURL(voice);
    setPlayback(url);
    return ()=>URL.revokeObjectURL(url);
  },[voice]);
  useEffect(()=>{
    if(!available && (audio.recording || audio.pending))audio.stop();
  },[available,audio]);
  const save=async()=>{
    if(saving || audio.recording || audio.pending)return;
    setSaving(true);setError("");
    try{
      const {journalLibrary}=await import("./wilds-journal-library");
      await journalLibrary(owner).keep({...shot.page,text:text.trim() || shot.page.text},shot.photo,voice);
      kept();
    }catch{
      setError("Couldn’t save. Check storage and try again.");
      setSaving(false);
    }
  };
  return <form className={styles.caption} aria-label="New moment" onKeyDown={e=>{e.stopPropagation();}}
    onSubmit={e=>{e.preventDefault();void save();}}>
    {preview && <Image unoptimized src={preview} alt="Captured moment" width={90} height={112}/>}
    <div>
      <small>{shot.sighting && shot.sighting+" · "}{shot.page.place}{shot.page.name?"  ·  "+shot.page.name:""}</small>
      <input value={text} disabled={saving} aria-label="Photo caption" placeholder="Write a caption…" maxLength={1200} onChange={e=>setText(e.target.value)}/>
      <div className={styles.row}>
        <button type="button" disabled={saving} onClick={discard} aria-label="Discard moment"><X size={17}/></button>
        <button type="button" disabled={saving||audio.pending} aria-label={audio.recording?"Stop voice caption":voice?"Remove voice caption":"Record voice caption"}
          onClick={()=>audio.recording?audio.stop():voice?setVoice(undefined):void audio.start(null,setVoice)}>
          {audio.recording?<Square size={14} fill="#ff9281"/>:voice?<><Mic size={15}/><X size={13}/></>:<Mic size={18}/>}
        </button>
        <button type="submit" disabled={saving||audio.pending||audio.recording} className={styles.keep}>
          <Check size={16}/>{saving?"Saving…":"Save"}
        </button>
      </div>
    </div>
    {playback && <audio controls src={playback}/>}
    <span role="status">{error || audio.error || (audio.recording?"Recording · 60 s max":audio.pending?"Waiting for microphone…":"")}</span>
  </form>;
}

// Nothing listens to the render loop or requests the mic while the shutter is idle.
export function WildsMomentShutter({owner,card,available,allowed,player,outside,onRead}:{
  owner:string;card?:PortableCardAsset;available:boolean;allowed:()=>boolean;player:WorldPoint;outside:boolean;onRead:()=>void;
}){
  const [shot,setShot]=useState<Exposure>();
  const [message,setMessage]=useState("");
  const [capturing,setCapturing]=useState(false);
  const active=useRef<AbortController|null>(null);
  useEffect(()=>()=>active.current?.abort(),[]);
  useEffect(()=>{
    if(!message)return;
    const timer=window.setTimeout(()=>setMessage(""),3200);
    return ()=>window.clearTimeout(timer);
  },[message]);
  async function snap(){
    if(active.current || !allowed())return;
    const canvas=document.querySelector<HTMLCanvasElement>(".wilds-canvas-wrap canvas");
    if(!canvas){setMessage("Face the world and try again.");return;}
    const task=active.current=new AbortController();
    setMessage("");setCapturing(true);
    const at=Date.now(),song=heardAtShutter(owner);
    try{
      const sighting:SightingCaption={};
      const photo=await photograph(canvas,task.signal,outside?sighting:undefined);
      if(task.signal.aborted)return;
      const place=outside?describeWildsPoint(player):"Within an inner world";
      setShot({photo,sighting:sighting.name,page:{at,...(song?{song}:{}),id:crypto.randomUUID(),kind:"photo",...companionCredit(card),
        position:outside?readWorldPoint(player)??undefined:undefined,place,
        text:(sighting.name?sighting.name+" · ":"")+place+(card?" with "+card.manifest.name:"")}});
    }catch{if(!task.signal.aborted)setMessage("Couldn't take that shot. Try again.");}
    finally{active.current=null;setCapturing(false);}
  }
  const saved="Saved to Moments";
  return <div className={styles.shutter} hidden={!available} data-composing={!!shot}>
    {shot?<MomentCaption available={available} owner={owner} shot={shot} discard={()=>setShot(undefined)}
      kept={()=>{setShot(undefined);setMessage(saved);}}/>:
      <button type="button" aria-label="Capture moment" disabled={capturing} onClick={()=>void snap()}><Camera size={19}/></button>}
    {message && <div role="status">{message===saved?<button type="button" onClick={()=>{setMessage("");onRead();}}><BookOpen size={15}/>{message}</button>:message}</div>}
  </div>;
}
