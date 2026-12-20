"use client";

import { useState, type ReactNode } from "react";
import { Icons } from "@/components/icons";
import { creatureForm, type CreatureFamily } from "./creature-catalog";
import type { PortableCardAsset } from "./portable-card";
import type { WildsJourneyMemory } from "./wilds-journey";
import { WildsCreatureThumbnail } from "./WildsCreatureThumbnail";
import type { WildsNourishmentPlantProjection } from "./WildsNourishmentPanel";
import { wildsTrailDirection } from "./wilds-journey-discovery";
import type { WorldPoint } from "./wilds-world-frame";
import styles from "./WildsFieldTools.module.css";

export function FieldIndex({families,held,memories,inspect,locate}:{
  families:readonly CreatureFamily[];held:ReadonlyMap<string,PortableCardAsset>;
  memories:readonly WildsJourneyMemory[];inspect:(id:string)=>void;
  locate?:(memory:WildsJourneyMemory)=>void;
}){
  const [filter,setFilter]=useState("All"),[query,setQuery]=useState(""),[page,setPage]=useState(0);
  const search=query.trim().toLowerCase();
  const matches=families.filter(f=>{
    const card=held.get(f.id);
    if (filter==="Found" && !card || filter==="Unseen" && card)return false;
    return !search || [card?.manifest.name,card?.manifest.species,card && f.name,f.habitat,f.element]
      .some(value=>value && value.toLowerCase().includes(search));
  });
  const last=Math.max(0,Math.ceil(matches.length/8)-1), current=Math.min(page,last);
  return <section className={styles.index} aria-label="Habitat index">
    <div className={styles.tabs}>
      {["All","Found","Unseen"].map(key=><button key={key} type="button" aria-pressed={key===filter} onClick={()=>{setPage(0);setFilter(key);}}>{key}</button>)}
    </div>
    <input type="search" placeholder="Habitat, element or companion" aria-label="Search field guide" value={query}
      onChange={e=>{setPage(0);setQuery(e.target.value);}}/>
    <div className={styles.line}><small>{matches.length} families</small><small>{held.size} found</small></div>
    <div className={styles.families} aria-label="Discovered and undiscovered species">
      {matches.slice(current*8,current*8+8).map(f=>{
        const card=held.get(f.id);
        const form=card && creatureForm(card.manifest.formId);
        const meeting=card && memories.find(m=>m.kind==="met" && m.companionId===card.id);
        return <article key={f.id} className={styles.family}>
          {card?<WildsCreatureThumbnail asset={card}/>:<span className={styles.mystery}><Icons.search size={22}/></span>}
          <div><small>{f.element}　·　{f.habitat}</small>
            <strong>{card?.manifest.name??"Undiscovered"}</strong>
            {card && form && <span>{form.temperament} · {form.role} · Stage {form.stage}</span>}
          </div>
          {card && <div className={styles.actions}>
            <button type="button" onClick={()=>inspect(card.id)}>View card</button>
            {meeting && locate && <button type="button" onClick={()=>locate(meeting)}>First meeting</button>}
          </div>}
        </article>;
      })}
    </div>
    {!matches.length && <div className={styles.line}><p>No matches here.</p>
      <button type="button" onClick={()=>{setQuery("");setPage(0);setFilter("All");}}>Reset search</button></div>}
    {last>0 && <div className={styles.line}>
      <button type="button" disabled={!current} onClick={()=>setPage(current-1)}>Previous</button>
      <small>{current+1} / {last+1}</small>
      <button type="button" disabled={current===last} onClick={()=>setPage(current+1)}>Next</button>
    </div>}
  </section>;
}

const sections=["Food","Supplies","Camp","Craft"] as const;
type Section=typeof sections[number];
export function SatchelSections({food,supplies,camp,craft}:{
  food:ReactNode;supplies:ReactNode;camp:ReactNode;craft:ReactNode;
}){
  const [tab,setTab]=useState<Section>("Food");
  const [visited,setVisited]=useState<readonly Section[]>(["Food"]);
  const sectionsByName={Food:food,Supplies:supplies,Camp:camp,Craft:craft};
  return <>
    <div className={styles.tabs} aria-label="Satchel sections">
      {sections.map(label=><button key={label} type="button" aria-pressed={tab===label} onClick={event=>{
        setTab(label);
        if(!visited.includes(label))setVisited([...visited,label]);
        event.currentTarget.closest(".wilds-command-sheet-content")?.scrollTo(0,0);
      }}>{label}</button>)}
    </div>
    {visited.map(section=><div key={section} className={styles.section} hidden={section!==tab}>{sectionsByName[section]}</div>)}
  </>;
}

export function NearbyForage({plants,player,track}:{
  plants:readonly WildsNourishmentPlantProjection[];player:WorldPoint;
  track:(p:WildsNourishmentPlantProjection)=>void;
}){
  const options:WildsNourishmentPlantProjection[]=[];
  for(const plant of plants){
    if(plant.remaining>0 && !plant.canGather && !options.some(p=>p.label===plant.label))options.push(plant);
    if(options.length===3)break;
  }
  if(!options.length)return null;
  return <section className={styles.forage} aria-label="Find food nearby">
    <small>Find food nearby</small>
    {options.map(p=><button key={p.sourceId} type="button" onClick={()=>track(p)}>
      <Icons.map size={16}/><strong>{p.label}</strong><span>{p.distance<6?Math.ceil(p.distance)+" m":wildsTrailDirection(player,p.position)}</span>
    </button>)}
  </section>;
}
