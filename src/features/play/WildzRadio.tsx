"use client";

import { memo, useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Captions, Check, ChevronDown, ChevronLeft, ChevronRight, ListPlus, Plus, Heart, Music2, Pause, Play, Repeat1, Search, Shuffle, SkipBack, SkipForward } from "lucide-react";
import type { RadioOptions } from "./WildsAudioSettings";
import type { WildsAudioSettings } from "./wilds-audio";
import { lyricAt, radioUrl, songTime, radioBookmark, type Lines, type Track } from "./wildz-radio";
import { RadioWave } from "./RadioWave";
import { createDeck, type Playback } from "./wildz-radio-deck";
import { indexMusic, isMood, mixName, moods, nextTrack, savedPlaylists, songsFor, stationDescription, rotation, passageThemes, worldCue, worldTrack, worldTransitions,
  type LibraryState, type MusicIndex, type Playlist } from "./wildz-radio-mixes";
import { soundtrackKey } from "./wildz-soundtrack";
import css from "./WildzRadio.module.css";

type Prefs=LibraryState & { lyrics:boolean; shuffle:boolean; repeat:boolean};
function read<T>(key:string):T|undefined {
  try{return JSON.parse(localStorage.getItem(key)??"null")??undefined;}catch{return;}
}
function store(key:string,value:unknown) {
  try{localStorage.setItem(key,JSON.stringify(value));return true;}catch{return false;}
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

type HeardLines={current:{id:string;lines:Lines}|null};
function Words({audio,track,visible,heard}:{audio:HTMLAudioElement;track:Track;visible:boolean;heard:HeardLines}){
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
  useEffect(()=>{
    if(!lines)return;
    heard.current={id:track.id,lines};
    return ()=>{heard.current=null;};
  },[lines,track.id,heard]);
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

function SaveSong({song,lists,save,close}:{song:Track;lists:Playlist[];save:(lists:Playlist[])=>void;close:()=>void}){
  const [name,setName]=useState("");
  const value=name.trim();
  const taken=lists.some(l=>l.name.toLowerCase()===value.toLowerCase());
  return <>
    <strong className={css.caption}>{song.title}</strong>
    <form className={css.search} onSubmit={e=>{
      e.preventDefault();
      if(!value || taken)return;
      save([...lists,{name:value,ids:[song.id]}]);
      close();
    }}>
      <input aria-label="Playlist name" placeholder="New playlist" maxLength={48} value={name} onChange={e=>setName(e.target.value)}/>
      <button type="submit" disabled={!value || taken}>Create</button>
    </form>
    {taken && <small>Choose a different name or tap the existing playlist.</small>}
    <div className={css.list}>
      {lists.map(l=>{
        const included=l.ids.includes(song.id);
        return <button key={l.name} type="button" aria-pressed={included} onClick={()=>{
          const ids=included?l.ids.filter(id=>id!==song.id):[...l.ids,song.id];
          save(lists.map(item=>item===l?{...l,ids}:item));
        }}><span>{l.name}</span>{included?<Check size={17}/>:<Plus size={17}/>}</button>;
      })}
    </div>
    <button type="button" className={css.link} onClick={close}>Done</button>
  </>;
}

function Tuner({stations,mix,cue,status,tune}:{
  stations:string[];mix:string;cue:string;status?:string;tune:(mix:string)=>void;
}){
  const position=stations.indexOf(mix);
  const move=(step:number)=>tune(stations[position<0?(step>0?0:stations.length-1):(position+step+stations.length)%stations.length]!);
  return <div className={css.tuner}>
    <button type="button" aria-label="Previous station" onClick={()=>move(-1)}><ChevronLeft size={18}/></button>
    <div className={css.dial}>
      <div aria-hidden="true"><strong>{mixName(mix)}</strong><ChevronDown size={13}/></div>
      <small role="status">{status??stationDescription(mix,cue)}</small>
      <select aria-label="Radio station" value={mix} onChange={e=>tune(e.target.value)}>
        {position<0 && <option value={mix}>{mixName(mix)}</option>}
        {stations.map(id=><option value={id} key={id}>{mixName(id)}</option>)}
      </select>
    </div>
    <button type="button" aria-label="Next station" onClick={()=>move(1)}><ChevronRight size={18}/></button>
  </div>;
}

function Library({index,prefs,select,close,current,save,remove,mood}:{
  index:MusicIndex;prefs:Prefs;select:(mix:string,song?:Track)=>void;close:()=>void;current:string;
  save:(song:Track)=>void;remove:(list:Playlist)=>void;mood:string;
}){
  const [query,setQuery]=useState("");
  const [filter,setFilter]=useState("all");
  const [confirm,setConfirm]=useState(false);
  const [limit,setLimit]=useState(18);
  const needle=query.toLowerCase().trim();
  const list=prefs.playlists.find(l=>"list:"+l.name===filter);
  const songs=songsFor(index,prefs,filter==="world"?mood:filter);
  const results=needle?songs.filter(t=>(t.title+" "+t.artist+" "+t.album+" "+(t.genre??"")+" "+(t.alsoOn??"")).toLowerCase().includes(needle)):songs;
  return <>
    <div className={css.search}><Search size={16}/><input type="search" placeholder="Song, album or genre" aria-label="Search music"
      value={query} onChange={e=>{setQuery(e.target.value);setLimit(18);}}/></div>
    <div className={css.filters}>
      <select aria-label="Collection" value={filter} onChange={e=>{setFilter(e.target.value);setQuery("");setLimit(18);setConfirm(false);}}>
        <option value="all">All songs</option><option value="world">Follow the world</option>
        <option value="favorites">Favorites</option><option value="lyrics">With lyrics</option>
        {!!prefs.playlists.length && <optgroup label="My playlists">{prefs.playlists.map(l=><option key={l.name} value={"list:"+l.name}>{l.name}</option>)}</optgroup>}
        {!!index.genres.length && <optgroup label="Genres">{index.genres.map(g=><option key={g} value={"genre:"+g}>{g}</option>)}</optgroup>}
        <optgroup label="Vibes">{moods.map(m=><option key={m}>{m}</option>)}</optgroup>
        <optgroup label="Albums">{index.albums.map(a=><option key={a} value={"album:"+a}>{a}</option>)}</optgroup>
      </select>
      <button type="button" className={css.link} disabled={!songs.length} aria-label="Shuffle collection" onClick={()=>select(filter)}>
        <Shuffle size={16}/>{songs.length}
      </button>
    </div>
    {filter==="world" && <small>{mood} · Blends with your surroundings.</small>}
    <div className={css.list} key={filter+":"+query}>
      {results.slice(0,limit).map(t=><div className={css.row} key={t.id}>
        <button type="button" aria-current={t.id===current} onClick={()=>select(filter,t)}>
          <span><strong>{t.title}</strong><small>{t.artist} · {t.album}</small></span>
          {t.lyrics && <Captions size={15} aria-label="With lyrics"/>}
        </button>
        <button type="button" aria-label={"Playlists for "+t.title} onClick={()=>save(t)}><ListPlus size={18}/></button>
      </div>)}
      {!results.length && <p>{filter==="favorites"&&!needle?"Tap the heart to keep a favorite.":"No songs found."}</p>}
      {results.length>limit && <button type="button" onClick={()=>setLimit(n=>n+24)}>More songs</button>}
    </div>
    <div className={css.bottom}>
      <button type="button" className={css.link} onClick={close}>Back to player</button>
      {list && <button type="button" onClick={()=>{
        if(!confirm)return setConfirm(true);
        remove(list);setFilter("all");setConfirm(false);
      }}>{confirm?"Confirm delete":"Delete playlist"}</button>}
    </div>
  </>;
}

type Props=RadioOptions & {settings:WildsAudioSettings;active:boolean;indicate:(title?:string)=>void;back:()=>void;
  choose:(enabled:boolean)=>void};
export const WildzRadio=memo(function WildzRadio({scope,mixer,scene,place,phase,weekday,beatKey,sides,settings,showLine,active,indicate,back,choose}:Props){
  const key=soundtrackKey(scope);
  const [prefs,setPrefs]=useState<Prefs>(()=>{
    const saved=read<Prefs>(key);
    return {
      favorites:Array.isArray(saved?.favorites)?saved.favorites:[],playlists:savedPlaylists(saved?.playlists),
      mix:typeof saved?.mix==="string"?saved.mix:"world",
      lyrics:saved?.lyrics!==false,shuffle:saved?.shuffle!==false,repeat:!!saved?.repeat
    };
  });
  const [bookmark]=useState(()=>radioBookmark(read(key+":song")));
  const [index,setIndex]=useState<MusicIndex>();
  const [director]=useState(worldTransitions);
  const played=useRef<ReturnType<typeof rotation>|null>(null);
  const transition=useRef<(now:number,second:number)=>boolean>(()=>false);
  const [editing,setEditing]=useState<Track>();
  const [temporary,setTemporary]=useState(false);
  const [track,setTrack]=useState<Track>();
  const [state,setState]=useState<Playback>("idle");
  const [speaking,setSpeaking]=useState(false);
  const [browse,setBrowse]=useState(false);
  const [retry,setRetry]=useState(0);
  const [offline,setOffline]=useState(false);
  const [badArt,setBadArt]=useState("");

  const history=useRef<Track[]>([]);
  const heard=useRef<HeardLines["current"]>(null);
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
      const catalog=indexMusic(await response.json());
      if(!catalog.byId.size)throw Error();
      if(controller.signal.aborted)return;
      played.current=rotation(catalog,read(key+":played"));
      setIndex(catalog);
    }).catch(()=>{if(!controller.signal.aborted)setOffline(true);});
    return ()=>controller.abort();
  },[retry,key]);
  useEffect(()=>{
    if(!index || track)return;
    const saved=bookmark && index.byId.get(bookmark.id);
    const cue=worldCue(scene?.(),place);
    director.begin(cue,false);
    const first=()=>prefs.mix==="world"?worldTrack(played.current!.world(),undefined,[],{cue,phase,weekday,sides,beatKey:prefs.shuffle?beatKey:undefined}):
      nextTrack(played.current!.available(songsFor(index,prefs,prefs.mix)),undefined,[],prefs.shuffle);
    setTrack(saved??first()??index.groups.get("all")![0]);
  },[index,bookmark,track,prefs,scene,place,phase,weekday,beatKey,sides,director]);
  useEffect(()=>{
    if(!offline)return;
    const reconnect=()=>{setOffline(false);setRetry(n=>n+1);};
    window.addEventListener("online",reconnect);
    return ()=>window.removeEventListener("online",reconnect);
  },[offline]);
  useEffect(()=>()=>{deck.current?.destroy();deck.current=null;indicate();},[indicate]);
  useEffect(()=>{deck.current?.settings(settings);},[settings]);
  // Hold the audible title while the other decoder tunes. A pending
  // request must never replace the name of the song still playing.
  useEffect(()=>{
    if(state!=="tuning")indicate(state==="playing"?track?.title:undefined);
  },[indicate,state,track]);

  function update(change:Partial<Prefs>){
    const value={...prefs,...change};
    setPrefs(value);
    setTemporary(!store(key,value));
  }
  const play=useCallback((song:Track,second=0)=>{
    if(blocked)return back();
    deck.current??=createDeck(scope,mixer,settings,{
      state:setState,speech:setSpeaking,next:()=>next.current(),
      transition:(now,second)=>transition.current(now,second),
      restored:song=>{
        if(history.current.at(-1)===song)history.current.pop();
        setTrack(song);
      },
      heard:id=>{
        const order=played.current?.remember(id);
        if(order)store(key+":played",order);
      },
      save:(s,position)=>store(key+":song",{...s,position})
    });
    setTrack(song);
    deck.current.play(song,second);
  },[back,blocked,key,mixer,scope,settings]);
  useEffect(()=>{
    if(!track || deck.current || state!=="idle")return;
    const start=()=>{if(!document.hidden && !deck.current)play(track,offset);};
    if(!document.hidden)return start();
    document.addEventListener("visibilitychange",start);
    return ()=>document.removeEventListener("visibilitychange",start);
  },[track,offset,play,state]);
  function pick(mix:string,shuffle:boolean,direction=1,automatic=false){
    if(!index || !played.current)return;
    const cue=worldCue(scene?.(),place);
    const world=mix==="world";
    const list=world?played.current.world(track):songsFor(index,prefs,mix);
    if(world && direction>0){
      const passage=automatic && heard.current && heard.current.id===track?.id && deck.current ?
        passageThemes(heard.current.lines,deck.current.audio.currentTime):undefined;
      return worldTrack(list,track,history.current,{cue,phase,weekday,sides,passage,beatKey:shuffle?beatKey:undefined});
    }
    const pool=!world && shuffle && direction>0?played.current.available(list,track):list;
    if(isMood(mix) && shuffle && direction>0)return worldTrack(pool,track,history.current,{cue:mix,phase,weekday,sides,beatKey});
    return nextTrack(pool,track,history.current,shuffle,direction);
  }
  function step(direction:number,automatic=false){
    if(!track || !index)return;
    director.begin(worldCue(scene?.(),place),!automatic);
    if(direction<0 && history.current.length)return play(history.current.pop()!);
    const song=pick(prefs.mix,prefs.shuffle,direction,automatic);
    if(!song)return deck.current?.pause();
    if(direction>0){
      history.current.push(track);
      if(history.current.length>48)history.current.shift();
    }
    // Only a DJ handoff may cue past a long lead-in. Never move a requested
    // start, a saved bookmark, or a repeat.
    play(song,automatic && (prefs.mix==="world" || isMood(prefs.mix)) && song.mix?song.mix[2]!/25:0);
  }
  function selectMix(mix:string,selected?:Track){
    const song=selected??pick(mix,true);
    if(!song)return;
    history.current=[];
    director.begin(worldCue(scene?.(),place),!!selected);
    update({mix,shuffle:selected?prefs.shuffle:true,repeat:false});
    setBrowse(false);
    play(song);
  }
  useEffect(()=>{
    next.current=()=>{if(prefs.repeat && track)play(track);else step(1,true);};
    transition.current=(now,position)=>!!track && prefs.mix==="world" && !prefs.repeat &&
      !active && !document.hidden && director.ready(worldCue(scene?.(),place),now,position,track);
  });
  const favorite=!!track && prefs.favorites.includes(track.id);
  return <>
    {track?.lyrics && prefs.lyrics && deck.current &&
      <Words key={track.id} heard={heard} track={track} audio={deck.current.audio} visible={state==="playing" && showLine && !speaking}/>}
    {active && <section aria-label="Wildz Radio" className={css.player} onKeyDown={e=>e.stopPropagation()}>
      <div className={css.heading}><RadioWave playing={state==="playing" && !speaking} size={18}/> {state==="playing"?"Now playing":"Wildz Radio"}
        <button className={css.score} type="button" onClick={()=>choose(false)}>World Score</button>
      </div>
      {temporary && <small role="status">Changes are available for this session only.</small>}
      {!track || !index ? offline ? <button type="button" className={css.link} onClick={()=>{setOffline(false);setRetry(n=>n+1);}}>Radio unavailable · Retry</button> :
        <p role="status">Tuning in…</p> :
      editing ? <SaveSong song={editing} lists={prefs.playlists} save={playlists=>update({playlists})} close={()=>setEditing(undefined)}/> :
      browse ? <Library index={index} prefs={prefs} current={track.id} close={()=>setBrowse(false)}
        save={setEditing} mood={worldCue(scene?.(),place)} select={selectMix}
        remove={list=>update({playlists:prefs.playlists.filter(l=>l!==list),mix:prefs.mix==="list:"+list.name?"world":prefs.mix})}/> : <>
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
            if(running)deck.current?.pause();
            else play(track,deck.current?.audio.currentTime??offset);
          }}>
            {running?<Pause size={21} fill="currentColor"/>:<Play size={21} fill="currentColor"/>}
          </button>
          <button type="button" aria-label="Next song" onClick={()=>step(1)}><SkipForward size={19} fill="currentColor"/></button>
          <button type="button" aria-label="Repeat song" aria-pressed={prefs.repeat} onClick={()=>update({repeat:!prefs.repeat})}><Repeat1 size={17}/></button>
        </div>
        <div className={css.bottom}>
          <button type="button" className={css.link} onClick={()=>setBrowse(true)}><Search size={16}/>Find music</button>
          <button type="button" aria-label="Save to playlist" onClick={()=>setEditing(track)}><ListPlus size={18}/></button>
          <button type="button" disabled={!track.lyrics} aria-label="Show lyrics" aria-pressed={prefs.lyrics && track.lyrics} onClick={()=>update({lyrics:!prefs.lyrics})}><Captions size={19}/>Lyrics</button>
        </div>
        <Tuner stations={index.stations} mix={prefs.mix} cue={worldCue(scene?.(),place)} tune={selectMix}
          status={blocked?"Turn up music in Sound":state==="error"?"Couldn’t play · Retry or skip":state==="tuning"?"Tuning in…":state==="paused"?"Paused":undefined}/>
      </>}
    </section>}
  </>;
});
