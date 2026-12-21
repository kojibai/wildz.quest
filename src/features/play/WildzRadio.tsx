"use client";

import { memo, useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Captions, Heart, Music2, Pause, Play, Repeat1, Search, Shuffle, SkipBack, SkipForward, Waves } from "lucide-react";
import type { RadioOptions } from "./WildsAudioSettings";
import type { WildsAudioSettings } from "./wilds-audio";
import { lyricAt, radioUrl, songTime, radioBookmark, type Lines, type Track } from "./wildz-radio";
import { createDeck, type Playback } from "./wildz-radio-deck";
import { soundtrackKey } from "./wildz-soundtrack";
import css from "./WildzRadio.module.css";

type Prefs={favorites:string[]; lyrics:boolean; shuffle:boolean; repeat:boolean};
function read<T>(key:string):T|undefined {
  try{return JSON.parse(localStorage.getItem(key)??"null")??undefined;}catch{return;}
}
function store(key:string,value:unknown) {
  try{localStorage.setItem(key,JSON.stringify(value));}catch{ /* Private playback still works. */ }
}

function Timeline({audio,start}:{audio?:HTMLAudioElement;start:number}){
  const [time,setTime]=useState(start);
  const [duration,setDuration]=useState(0);
  useEffect(()=>{
    if(!audio)return;
    const update=()=>{
      setTime(Math.floor(audio.currentTime));
      setDuration(Number.isFinite(audio.duration)?audio.duration:0);
    };
    update();
    audio.addEventListener("timeupdate",update);
    audio.addEventListener("durationchange",update);
    return ()=>{
      audio.removeEventListener("timeupdate",update);
      audio.removeEventListener("durationchange",update);
    };
  },[audio]);
  return <div className={css.timeline}>
    {songTime(time)}
    <input aria-label="Song position" type="range" min={0} max={duration||1} disabled={!duration} value={Math.min(duration,time)}
      onChange={event=>{if(audio)audio.currentTime=event.currentTarget.valueAsNumber;}}/>
    {duration?songTime(duration):"–:––"}
  </div>;
}

function Words({audio,track,visible}:{audio:HTMLAudioElement;track:Track;visible:boolean}){
  // The track key bounds this to one song, even across pauses and speech.
  const [lines,setLines]=useState<Lines>();
  useEffect(()=>{
    if(!visible || lines)return;
    const controller=new AbortController();
    void fetch(radioUrl(track.id,"lyrics"),{signal:controller.signal}).then(async response=>{
      if(!response.ok)return;
      const cues:Lines=await response.json();
      if(!controller.signal.aborted)setLines(cues);
    }).catch(()=>{ /* Lyrics never gate audio. */ });
    return ()=>controller.abort();
  },[track.id,visible,lines]);
  return visible && lines ? <SyncedLine audio={audio} lines={lines}/> : null;
}

function SyncedLine({audio,lines}:{audio:HTMLAudioElement;lines:Lines}){
  const [line,setLine]=useState(()=>lyricAt(lines,audio.currentTime*1000));
  useEffect(()=>{
    const update=()=>setLine(lyricAt(lines,audio.currentTime*1000));
    update();
    audio.addEventListener("timeupdate",update);
    return ()=>audio.removeEventListener("timeupdate",update);
  },[audio,lines]);
  return line ? createPortal(<span key={line} className={css.line}>{line}</span>,document.body) : null;
}

function Library({tracks,prefs,select,close,current}:{tracks:Track[];prefs:Prefs;select:(t:Track,list:Track[])=>void;close:()=>void;current:string}){
  const [query,setQuery]=useState("");
  const [filter,setFilter]=useState("All songs");
  const [limit,setLimit]=useState(18);
  const albums=Array.from(new Set(tracks.map(t=>t.album))).sort();
  const needle=query.toLowerCase().trim();
  const results=tracks.filter(t=>(filter==="All songs" || (filter==="Favorites" ? prefs.favorites.includes(t.id)
    : filter==="With lyrics"? t.lyrics : t.album===filter)) &&
    (!needle || (t.title+" "+t.artist+" "+t.album).toLowerCase().includes(needle)));
  return <>
    <div className={css.search}><Search size={16}/><input type="search" placeholder="Song, artist or album" aria-label="Search music"
      value={query} onChange={e=>{setQuery(e.target.value);setLimit(18);}}/></div>
    <div className={css.filters}>
      <select aria-label="Collection" value={filter} onChange={e=>{setFilter(e.target.value);setLimit(18);}}>
        <option>All songs</option><option>Favorites</option><option>With lyrics</option>
        <optgroup label="Albums">{albums.map(a=><option key={a}>{a}</option>)}</optgroup>
      </select>
      <small>{results.length} {results.length===1?"track":"tracks"}</small>
    </div>
    <div className={css.list} key={filter+":"+query}>
      {results.slice(0,limit).map(t=><button type="button" key={t.id} aria-current={t.id===current} onClick={()=>select(t,results)}>
        <span><strong>{t.title}</strong><small>{t.artist} · {t.album}</small></span>
        {t.lyrics && <Captions size={15} aria-label="With lyrics"/>}
      </button>)}
      {!results.length && <p>{filter==="Favorites"&&!needle?"Tap the heart to keep a favorite.":"No songs found."}</p>}
      {results.length>limit && <button type="button" onClick={()=>setLimit(n=>n+24)}>More songs</button>}
    </div>
    <button type="button" className={css.link} onClick={close}>Back to player</button>
  </>;
}

type Props=RadioOptions & {settings:WildsAudioSettings;active:boolean;indicate:(playing:boolean)=>void;back:()=>void;
  autoPlay:boolean;choose:(enabled:boolean)=>void};
export const WildzRadio=memo(function WildzRadio({scope,mixer,settings,showLine,active,indicate,back,autoPlay,choose}:Props){
  const key=soundtrackKey(scope);
  const [prefs,setPrefs]=useState<Prefs>(()=>{
    const saved=read<Prefs>(key);
    return {favorites:Array.isArray(saved?.favorites)?saved.favorites:[],lyrics:saved?.lyrics!==false,shuffle:!!saved?.shuffle,repeat:!!saved?.repeat};
  });
  const [bookmark]=useState(()=>radioBookmark(read(key+":song")));
  const [tracks,setTracks]=useState<Track[]>([]);
  const [track,setTrack]=useState<Track>();
  const [state,setState]=useState<Playback>("idle");
  const [speaking,setSpeaking]=useState(false);
  const [browse,setBrowse]=useState(false);
  const [retry,setRetry]=useState(0);
  const [offline,setOffline]=useState(false);
  const [badArt,setBadArt]=useState("");
  const queue=useRef<Track[]>([]);
  const history=useRef<Track[]>([]);
  const touch=useRef<{x:number;y:number}|null>(null);
  const deck=useRef<ReturnType<typeof createDeck>|null>(null);
  const next=useRef<()=>void>(()=>{});
  const blocked=settings.muted || !settings.music || !settings.master;
  const running=state==="playing" || state==="tuning";
  const offset=bookmark && track?.id===bookmark.id ? bookmark.position : 0;
  useEffect(()=>{
    const controller=new AbortController();
    void fetch("/api/wildz/radio",{signal:controller.signal}).then(async response=>{
      if(!response.ok)throw Error();
      const all:Track[]=await response.json();
      if(!all.length)throw Error();
      if(controller.signal.aborted)return;
      queue.current=all;
      setTracks(all);
      const saved=all.find(t=>t.id===bookmark?.id);
      if(bookmark && !saved)setState("error");
      setTrack(saved??all[0]);
    }).catch(()=>{if(!controller.signal.aborted)setOffline(true);});
    return ()=>controller.abort();
  },[retry,bookmark]);
  useEffect(()=>{
    if(!offline)return;
    const reconnect=()=>{setOffline(false);setRetry(n=>n+1);};
    window.addEventListener("online",reconnect);
    return ()=>window.removeEventListener("online",reconnect);
  },[offline]);
  useEffect(()=>()=>{deck.current?.destroy();deck.current=null;indicate(false);},[indicate]);
  useEffect(()=>{deck.current?.settings(settings);},[settings]);
  useEffect(()=>{
    if(offline || state==="error")mixer()?.setRadio(false);
  },[mixer,offline,state]);
  useEffect(()=>{if(state!=="tuning")indicate(state==="playing");},[indicate,state]);

  function update(change:Partial<Prefs>){
    const value={...prefs,...change};
    setPrefs(value);
    store(key,value);
  }
  const play=useCallback((song:Track,second=0)=>{
    if(blocked)return back();
    if(!autoPlay)choose(true);
    deck.current??=createDeck(scope,mixer,settings,{
      state:setState,speech:setSpeaking,next:()=>next.current(),save:(s,position)=>store(key+":song",{...s,position})
    });
    setTrack(song);
    deck.current.play(song,second);
  },[autoPlay,back,blocked,choose,key,mixer,scope,settings]);
  useEffect(()=>{
    if(!autoPlay || !track || deck.current || state!=="idle")return;
    const start=()=>{if(!document.hidden && !deck.current)play(track,offset);};
    if(!document.hidden)return start();
    document.addEventListener("visibilitychange",start);
    return ()=>document.removeEventListener("visibilitychange",start);
  },[autoPlay,track,offset,play,state]);
  function step(direction:number){
    const list=queue.current;
    if(!track || !list.length)return;
    if(direction<0 && history.current.length)return play(history.current.pop()!);
    if(direction>0){
      history.current.push(track);
      if(history.current.length>48)history.current.shift();
    }
    const move=prefs.shuffle && direction>0 && list.length>1 ? 1+Math.floor(Math.random()*(list.length-1)) : direction;
    play(list[(list.indexOf(track)+move+list.length)%list.length]!);
  }
  useEffect(()=>{next.current=()=>{if(prefs.repeat && track)play(track);else step(1);};});
  const favorite=!!track && prefs.favorites.includes(track.id);
  return <>
    {track?.lyrics && prefs.lyrics && deck.current &&
      <Words key={track.id} track={track} audio={deck.current.audio} visible={state==="playing" && showLine && !speaking}/>}
    {active && <section aria-label="Wildz Radio" className={css.player} onKeyDown={e=>e.stopPropagation()}>
      <div className={css.heading}><Waves size={16}/> Wildz Radio
        <button className={css.score} type="button" onClick={()=>{choose(false);back();}}>World Score</button>
      </div>
      {!track ? offline ? <button type="button" className={css.link} onClick={()=>{setOffline(false);setRetry(n=>n+1);}}>Radio unavailable · Retry</button> :
        <p role="status">Tuning in…</p> :
      browse ? <Library tracks={tracks} prefs={prefs} current={track.id} close={()=>setBrowse(false)}
        select={(song,list)=>{history.current=[];queue.current=list.length>1?list:tracks;setBrowse(false);play(song);}}/> : <>
        <div className={css.song} onPointerDown={event=>{
          if(!event.isPrimary || (event.target as Element).closest("button"))return;
          touch.current={x:event.clientX,y:event.clientY};
          event.currentTarget.setPointerCapture(event.pointerId);
        }} onPointerCancel={()=>{touch.current=null;}} onPointerUp={event=>{
          const origin=touch.current;touch.current=null;
          if(!origin)return;
          const dx=event.clientX-origin.x;
          if(Math.abs(dx)>44 && Math.abs(dx)>Math.abs(event.clientY-origin.y)*1.6)step(dx<0?1:-1);
        }}>
          {badArt===track.id?<Music2 size={36}/>:<picture key={track.id}><img src={radioUrl(track.id,"cover")} alt="" decoding="async" width={64} height={64} draggable={false} onError={()=>setBadArt(track.id)}/></picture>}
          <div><strong>{track.title}</strong><small>{track.artist}</small></div>
          <button type="button" aria-label="Favorite" aria-pressed={favorite} onClick={()=>update({favorites:favorite?prefs.favorites.filter(id=>id!==track.id):[...prefs.favorites,track.id]})}>
            <Heart size={18} fill={favorite?"currentColor":"none"}/>
          </button>
        </div>
        <Timeline audio={deck.current?.audio} start={offset}/>
        <div className={css.controls}>
          <button type="button" aria-label="Shuffle" aria-pressed={prefs.shuffle} onClick={()=>update({shuffle:!prefs.shuffle})}><Shuffle size={17}/></button>
          <button type="button" aria-label="Previous song" onClick={()=>step(-1)}><SkipBack size={19} fill="currentColor"/></button>
          <button type="button" className={css.play} aria-label={running?"Pause radio":"Play radio"} onClick={()=>{
            if(running){deck.current?.pause();choose(false);}
            else play(track,deck.current?.audio.currentTime??offset);
          }}>
            {running?<Pause size={21} fill="currentColor"/>:<Play size={21} fill="currentColor"/>}
          </button>
          <button type="button" aria-label="Next song" onClick={()=>step(1)}><SkipForward size={19} fill="currentColor"/></button>
          <button type="button" aria-label="Repeat song" aria-pressed={prefs.repeat} onClick={()=>update({repeat:!prefs.repeat})}><Repeat1 size={17}/></button>
        </div>
        <div className={css.bottom}>
          <button type="button" className={css.link} onClick={()=>setBrowse(true)}><Search size={16}/>Find music</button>
          <button type="button" disabled={!track.lyrics} aria-label="Show lyrics" aria-pressed={prefs.lyrics && track.lyrics} onClick={()=>update({lyrics:!prefs.lyrics})}><Captions size={19}/>Lyrics</button>
        </div>
        <small role="status">{blocked?"Turn up music in Sound":state==="error"?"Couldn’t play · Retry or skip":state==="tuning"?"Tuning in…":running?"Pause to hear the world score":"World score"}</small>
      </>}
    </section>}
  </>;
});
