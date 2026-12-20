"use client";

import {useEffect,useMemo,useState} from "react";
import {WildsCreatureThumbnail} from "./WildsCreatureThumbnail";
import {WildsPageJump} from "./WildsPageJump";
import type {PortableCardAsset} from "./portable-card";
import type {HeldConditions} from "./companion-collection";
import {trailRoster,type TrailFilter} from "./trail-roster";
import css from "./TrailRosterControls.module.css";

const none:ReadonlySet<string>=new Set();
// Local preferences never populate a roster. A star only filters the cards
// already in this explorer's current inventory.
function readStars(key:string) {
  try {
    const value:unknown=JSON.parse(localStorage.getItem(key)??"[]");
    if(Array.isArray(value)) return new Set<string>(value.filter(id=>typeof id==="string"));
  } catch { /* Storage may be unavailable in private browsing. */ }
  return new Set<string>();
}
export function useTrailStars(owner:string) {
  const key=owner?"wildz:trail-stars:1:"+encodeURIComponent(owner):"";
  const [saved,setSaved]=useState({key:"",ids:none,temporary:false});
  useEffect(()=>{
    if(!key) return;
    const refresh=()=>setSaved({key,ids:readStars(key),temporary:false});
    refresh();
    const changed=(event:StorageEvent)=>{if(event.key===key||event.key===null) refresh();};
    window.addEventListener("storage",changed);
    return ()=>window.removeEventListener("storage",changed);
  },[key]);
  const ids=key===saved.key?saved.ids:none;
  function toggle(id:string){
    if(!key || key!==saved.key) return;
    const next=saved.temporary?new Set(ids):readStars(key);
    if(ids.has(id)) next.delete(id); else next.add(id);
    let temporary=false;
    try {localStorage.setItem(key,JSON.stringify([...next]));} catch {temporary=true;}
    setSaved({key,ids:next,temporary});
  }
  return {ids,toggle,temporary:saved.temporary,ready:!!key && key===saved.key};
}

export function TrailFilterControl({value,change}:{value:TrailFilter;change:(v:TrailFilter)=>void}) {
  return <select aria-label="Collection group" className={css.filter} value={value} onChange={e=>change(e.target.value as TrailFilter)}>
    <option value="All">All creatures</option><option value="Favorites">★ Favorites</option>
    <option value="Family">Family</option><option value="Care">Needs care</option>
    <option value="Victory">Battle wins</option><option value="Healed">Healed</option>
  </select>;
}
export function TrailFavorites({stars,selected,filter,change}:{
  stars:ReturnType<typeof useTrailStars>; selected?:PortableCardAsset; filter:TrailFilter; change:(v:TrailFilter)=>void;
}) {
  const marked=!!selected && stars.ids.has(selected.id);
  return <div className={css.row}>
    <TrailFilterControl value={filter} change={change}/>
    {selected && <button type="button" className={css.button} disabled={!stars.ready} aria-pressed={marked}
      aria-label={(marked?"Remove ":"Favorite ")+selected.manifest.name+(marked?" from favorites":"")}
      onClick={()=>stars.toggle(selected.id)}>{marked?"★":"☆"} <span>{selected.manifest.name}</span></button>}
    {stars.temporary && <small role="status">Stars are temporary on this device.</small>}
  </div>;
}

export function TrailReserve({cards,owner,conditions,leader,supports,assign,promote}:{
  cards:readonly PortableCardAsset[];owner:string;conditions:HeldConditions;leader?:string;
  promote?:(id:string)=>void;
  supports:readonly (string|null)[];assign:(slot:0|1,id:string|null)=>void;
}){
  const stars=useTrailStars(owner);
  const [filter,setFilter]=useState<TrailFilter>("All");
  const [query,setQuery]=useState("");
  const [page,setPage]=useState(0);
  const [choosingLead,setChoosingLead]=useState(false);
  const [replace,setReplace]=useState<0|1>(0);
  const find=useMemo(()=>trailRoster(cards,conditions),[cards,conditions]);
  const matches=useMemo(()=>find(query,filter,stars.ids,leader),[query,filter,stars.ids,leader,find]);
  const pages=Math.max(1,Math.ceil(matches.length/12));
  const current=Math.min(page,pages-1);
  const slot=supports[0]===null?0:supports[1]===null?1:replace;
  return <section className="wilds-heartbeat-reserve" aria-label="Choose Trail Pack supports">
    {promote && <section className={css.row}>
      <button type="button" className={css.button} aria-pressed={!choosingLead} onClick={()=>setChoosingLead(false)}>Assign support</button>
      <button type="button" className={css.button} aria-pressed={choosingLead} onClick={()=>setChoosingLead(true)}>Change leader</button>
    </section>}
    <small>{choosingLead?"Choose your next leader":"Choose support companions"} · {matches.length.toLocaleString("en-US")}</small>
    <section className={css.row}>
      <input type="search" value={query} aria-label={choosingLead?"Find a leader":"Find a support companion"} placeholder="Name, ability, trait…" onChange={e=>{setQuery(e.target.value);setPage(0);}}/>
      <TrailFilterControl value={filter} change={v=>{setFilter(v);setPage(0);}}/>
    </section>
    {!choosingLead && supports[0] && supports[1] && <section className={css.row}>
      {([0,1] as const).map(n=><button key={n} className={css.button} aria-pressed={replace===n} type="button" onClick={()=>setReplace(n)}>Replace slot {n+1}</button>)}
    </section>}
    <div key={current+":"+filter+":"+query}>
      {matches.slice(current*12,current*12+12).map(card=>{
        const index=supports.indexOf(card.id);
        const selected=index>=0;
        return <button key={card.id} type="button" aria-pressed={choosingLead?undefined:selected}
          aria-label={choosingLead?"Lead with "+card.manifest.name:selected?"Remove "+card.manifest.name+" from slot "+(index+1):"Choose "+card.manifest.name+" for slot "+(slot+1)}
          onClick={()=>{
            if(choosingLead && promote){promote(card.id);setChoosingLead(false);return;}
            assign(selected?index as 0|1:slot,selected?null:card.id);
          }}>
          <WildsCreatureThumbnail asset={card}/><span>{selected?(index+1)+" · ":stars.ids.has(card.id)?"★ ":""}{card.manifest.name}</span>
        </button>;
      })}
      {!matches.length && <small>{filter==="Favorites"?"Star a companion in the Vault.":"No matching companions."}</small>}
    </div>
    {pages>1 && <nav className={css.pager} aria-label="Trail Pack pages">
      <button type="button" disabled={!current} aria-label="Previous supports" onClick={()=>setPage(current-1)}>‹</button>
      <WildsPageJump label="Support page" page={current} pages={pages} onPage={setPage}/>
      <button type="button" disabled={current===pages-1} aria-label="Next supports" onClick={()=>setPage(current+1)}>›</button>
    </nav>}
  </section>;
}
