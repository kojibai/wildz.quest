"use client";

import {Canvas} from "@react-three/fiber";
import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import { Icons } from "@/components/icons";

import { WILDS_DREAM_RUNES, type WildsDreamTrial, type WildsDreamTap } from "./wilds-dream-trial";
import { callCompanion, clampAim, dreamColors, dreamRealms, startFlight, type DreamSound, type Flight, type stepFlight } from "./dream-flight";
import { DreamFlightScene, type DreamParty } from "./DreamFlightScene";
import { dreamJourney, flashback, type DreamJourney, type DreamKind } from "./dream-echoes";
import type { WildsJourneyMemory } from "./wilds-journey";
import { DreamEchoWorld } from "./DreamEchoWorld";
import styles from "./WildsDreamWorld.module.css";

function readHud(f:Flight){
  return {perfect:f.perfect>0,centers:f.centers,count:f.taps.length,total:f.total,realm:f.realm,misses:f.misses,shield:f.shield>0,charge:Math.floor(f.charge*100),
    enemy:f.enemy && f.damage<1,damage:Math.round(f.damage*100),shards:f.shards,level:f.level,
    hurt:f.hit>0,checkpoint:f.lastCheckpoint>0 && f.elapsed-f.lastCheckpoint<3.3,
    picked:f.lastShard>0 && f.elapsed-f.lastShard<1.2,coordinate:f.sky.moment.latticeCoordinate,ark:f.sky.moment.ark,day:f.sky.moment.weekday};
}

export type DreamProps={
  traceMemory?:(memory:WildsJourneyMemory)=>void;
  sound?:DreamSound;trial:WildsDreamTrial;party:DreamParty;companionName:string;readKaiUPulse:()=>number;
  onComplete:(trial:WildsDreamTrial,taps:readonly WildsDreamTap[])=>void;onExit:(lost:boolean,total:number,checkpoints:number)=>void;resultMessage?:string;
};
export default function WildsDreamWorld({memories,previousKind,onDream,...props}:DreamProps & {
  memories:readonly WildsJourneyMemory[];previousKind?:DreamKind;onDream:(kind:DreamKind)=>void;
}){
  const [journey]=useState(()=>dreamJourney(props.trial,props.party.identityKey,memories,previousKind));
  useEffect(()=>{onDream(journey.kind);},[journey,onDream]);
  return journey.kind==="flight"?<AstralFlight {...props} journey={journey}/>:
    <DreamEchoWorld {...props} journey={journey} kind={journey.kind}/>;
}

export function AstralFlight({trial,party,sound,companionName,resultMessage,readKaiUPulse,onComplete,onExit,journey}:DreamProps & {journey?:DreamJourney}){
  const [flight]=useState(()=>{
    const f=startFlight(trial);
    if(journey)f.bearing=f.landscape=journey.seed;
    return f;
  });
  const [keys]=useState(()=>new Set<string>());
  const [hud,setHud]=useState(()=>readHud(flight));
  const dialog=useRef<HTMLElement>(null),closed=useRef(false);
  const exit=useRef(()=>{});
  exit.current=()=>{
    if(closed.current)return;
    closed.current=true;
    if(flight.phase!=="lost")sound?.("dream-wake");
    onExit(flight.phase==="lost",flight.total,flight.level);
  };
  useEffect(()=>{
    const prior=document.activeElement;
    dialog.current?.focus();
    const key=(event:KeyboardEvent)=>{
      if(event.key==="Tab" && event.type==="keydown"){
        const items=dialog.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)");
        if(!items?.length)return;
        const i=Array.from(items).findIndex(item=>item===document.activeElement);
        items[(i+(event.shiftKey?-1:1)+items.length)%items.length].focus();
        event.preventDefault();return;
      }
      const k=event.key.length===1?event.key.toLowerCase():event.key;
      if(k===" " && event.target instanceof HTMLButtonElement)return;
      if(!["Escape"," ","ArrowUp","ArrowDown","ArrowLeft","ArrowRight","w","a","s","d"].includes(k))return;
      event.preventDefault();event.stopImmediatePropagation();
      if(event.type==="keyup"){keys.delete(k);return;}
      if(k==="Escape")exit.current();
      else if(k===" " && !event.repeat)callCompanion(flight,sound);
      else keys.add(k);
    };
    const clear=()=>keys.clear();
    window.addEventListener("blur",clear);
    window.addEventListener("keydown",key,true);window.addEventListener("keyup",key,true);
    return ()=>{
      window.removeEventListener("blur",clear);
      window.removeEventListener("keydown",key,true);window.removeEventListener("keyup",key,true);
      if(prior instanceof HTMLElement && prior.isConnected)prior.focus();
    };
  },[flight,keys,sound]);
  const update=useCallback((completed:ReturnType<typeof stepFlight>)=>{
    if(closed.current)return;
    if(flight.phase==="lost"){exit.current();return;}
    if(completed)onComplete(completed.trial,completed.taps);
    const next=readHud(flight);
    setHud(prior=>(Object.keys(next) as (keyof typeof next)[]).some(key=>next[key]!==prior[key])?next:prior);
  },[flight,onComplete]);
  function steer(event:PointerEvent<HTMLDivElement>){
    if(!event.isPrimary)return;
    if(event.type==="pointerdown")event.currentTarget.setPointerCapture(event.pointerId);
    if(!event.currentTarget.hasPointerCapture(event.pointerId))return;
    const rect=event.currentTarget.getBoundingClientRect();
    flight.aimX=clampAim((event.clientX-rect.left)/rect.width*2-1);
    flight.aimY=clampAim(1-(event.clientY-rect.top)/rect.height*2);
  }
  const rune=flight.route[hud.count]??3;
  const memory=flashback(journey?.echoes[Math.floor(hud.count/3)]);
  return <section className={styles.world} data-hurt={hud.hurt} role="dialog" aria-modal="true" aria-label="Astral flight" ref={dialog} tabIndex={-1}>
    <div className={styles.stage} onPointerDown={steer} onPointerMove={steer}>
      <Canvas camera={{position:[0,0,8],fov:51,near:.1,far:60}} dpr={[1,1.5]} gl={{antialias:true,alpha:false}}
        fallback={<p>3D flight needs WebGL. Your explorer is still resting.</p>}>
        <DreamFlightScene sides={flight.sky.moment.sides} party={party} flight={flight} keys={keys} read={readKaiUPulse} update={update} sound={sound}/>
      </Canvas>
    </div>
    <header>
      <div><small>{hud.day} &nbsp; / &nbsp; {hud.ark} &nbsp; · &nbsp; {hud.coordinate}</small><h2>{dreamRealms[hud.realm]}</h2></div>
      <button aria-label="Wake up" onClick={()=>exit.current()}><Icons.close size={21}/></button>
    </header>
    <div className={styles.progress}><b>{hud.count} / 9</b>
      {flight.route.map((r,i)=><i key={i} style={{background:i<hud.count?dreamColors[r]:undefined}} data-active={i===hud.count}/>)}
      <span>✦ {hud.shards} · {hud.total} gates</span>
    </div>
    {memory && <div className={styles.recall}>{memory}</div>}
    <footer>
      <div className={styles.status} aria-live="polite">
        <span style={{color:hud.enemy?"#ff96ab":dreamColors[rune]}}>{hud.enemy?"Nightmare · "+(100-hud.damage)+"%":
          hud.picked?hud.shards%3===0?"Starlight · Mended":"Starlight +1":
          ["◇","≈","△","✧"][rune]+" "+WILDS_DREAM_RUNES[rune]+" gate"}</span>
        <span aria-label={3-hud.misses+" chances left"}>{"✦".repeat(3-hud.misses)}{"✧".repeat(hud.misses)}</span>
      </div>
      <p>{hud.hurt?"Missed the gate · Keep flying":hud.shield?companionName+" is guiding you":
        hud.enemy?"Stay on the nightmare to fire together":
        hud.checkpoint?resultMessage:hud.perfect?"Perfect center · "+hud.centers+" in a row":hud.total<1?"Drag or use arrows to fly through the ring":
        hud.total===1?"Collect gold crystals · Three mend a life":
        hud.total%3===0?"Fly through the center to recharge":"Cross nine gates to bring a vision home"}</p>
      <button disabled={hud.charge<100} onClick={()=>callCompanion(flight,sound)}>{hud.charge<100?"Recharging · "+hud.charge+"%":"✧  Call "+companionName}</button>
      <small>Companion guidance · Space</small>
    </footer>
  </section>;
}
