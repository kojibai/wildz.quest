"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Frame, Star } from "lucide-react";
import { drawJournalPrint } from "./wilds-journal-cover";
import type { JournalPage } from "./wilds-journal";
import { journalMedia, type BookPage } from "./wilds-journal-book";
import styles from "./WildsJournal.module.css";

type Load=(id:string)=>Promise<Blob|null>;

export function Attachment({blob,kind}:{blob:Blob;kind:string}){
  const [url,setUrl]=useState("");
  useEffect(()=>{
    const local=URL.createObjectURL(blob);setUrl(local);
    return ()=>URL.revokeObjectURL(local);
  },[blob]);
  if(!url)return null;
  if(kind==="photo" || kind==="cover")return <Image unoptimized width={1080} height={1440} style={{height:"auto"}} src={url} alt={kind==="cover"?"Original artwork":"In the wilds"}/>;
  return kind==="voice"?<audio controls src={url}/>:<video controls playsInline preload="metadata" src={url}/>;
}

export function MemoryMedia({page,load}:{page:BookPage & {id?:string;hasVoice?:boolean};load:Load}){
  const [media,setMedia]=useState<Blob|null>(null),[voice,setVoice]=useState<Blob|null>(null);
  const [error,setError]=useState("");
  // Favorite and signing changes replace the shelf metadata, not the media.
  // Keep playback and the same URL alive until the actual attachment changes.
  const {id,kind,hasVoice,media:embedded}=page;
  useEffect(()=>{
    if(!["photo","voice","clip"].includes(kind))return;
    let active=true;
    void (async()=>{
      const item=id?await load(id):journalMedia({media:embedded});
      if(!item)throw Error();
      if(active)setMedia(item);
      if(active && id && hasVoice){
        const recording=await load(id+":voice");
        if(!recording)throw Error();
        if(active)setVoice(recording);
      }
    })().catch(()=>{if(active)setError("Some of the original media could not be opened.");});
    return ()=>{active=false;};
  },[load,id,kind,hasVoice,embedded]);
  return <>
    {media && <Attachment blob={media} kind={page.kind}/>}
    {voice && <Attachment blob={voice} kind="voice"/>}
    {error && <small>{error}</small>}
  </>;
}

const stamp=new Intl.DateTimeFormat("en",{month:"short",day:"numeric",year:"numeric",hour:"numeric",minute:"2-digit"});
export function Moment({page,load,author,starred,star,print,children,portrait}:{
  page:JournalPage;load:Load;author:string;starred:boolean;star:()=>void;print:()=>void;children?:ReactNode;portrait?:ReactNode;
}){
  return <article className={styles.post}>
    <header>
      <span aria-hidden="true">{portrait??Array.from(author)[0]?.toUpperCase()}</span>
      <div><b>@{author}</b><small>{stamp.format(page.at)}</small></div>
      <button aria-label="Favorite moment" aria-pressed={starred} onClick={star}><Star fill={starred?"currentColor":"none"} size={18}/></button>
    </header>
    <MemoryMedia page={page} load={load}/>
    <p>{page.text}</p>
    {(page.name || page.place) && <small>{[page.place,page.name && "With "+page.name].filter(Boolean).join(" · ")}</small>}
    <footer>
      {children}
      {page.kind==="photo" && <button onClick={print}><Frame size={16}/> Art print</button>}
    </footer>
  </article>;
}

export function PrintStudio({page,author,load,busy,seal}:{
  page:JournalPage;author:string;load:Load;busy:boolean;seal:(title:string,canvas:HTMLCanvasElement)=>void;
}){
  const [title,setTitle]=useState((page.printTitle || page.place || page.name || "A moment in the wilds").slice(0,52));
  const canvas=useRef<HTMLCanvasElement>(null);
  const [photo,setPhoto]=useState<HTMLImageElement>();
  const [error,setError]=useState("");
  useEffect(()=>{
    let active=true;
    void load(page.id).then(async blob=>{
      if(!blob || !active)throw Error();
      const url=URL.createObjectURL(blob);
      try{
        const image=new window.Image();image.src=url;
        await image.decode();
        if(active)setPhoto(image);
      }finally{URL.revokeObjectURL(url);}
    }).catch(()=>{if(active)setError("Couldn’t open the photograph on this device.");});
    return ()=>{active=false;};
  },[page,load]);
  useEffect(()=>{
    if(!photo)return;
    drawJournalPrint(canvas.current!,photo,author,title.trim(),page.at,page.name);
  },[photo,title,page,author]);
  return <section className={styles.print}>
    <canvas ref={canvas} aria-label="Art print preview" hidden={!photo}/>
    {error && <p>{error}</p>}
    <input value={title} aria-label="Print title" onFocus={e=>e.currentTarget.select()} maxLength={52} disabled={busy} onChange={e=>setTitle(e.target.value)}/>
    <small>Only this framed view goes on the print. Your original, caption, voice, and exact location stay private.</small>
    <button className={styles.primary} disabled={busy || !photo || !title.trim()} onClick={()=>seal(title.trim(),canvas.current!)}>Sign and keep print</button>
  </section>;
}
