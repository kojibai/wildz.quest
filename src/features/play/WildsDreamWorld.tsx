"use client";

import {Canvas} from "@react-three/fiber";
import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import { Icons } from "@/components/icons";

import { WILDS_DREAM_RUNES, type WildsDreamTrial, type WildsDreamTap } from "./wilds-dream-trial";
import { callCompanion, dreamAtmosphere, clampAim, dreamColors, dreamRealms, startFlight, type DreamSound, type Flight, type stepFlight } from "./dream-flight";
import { DreamFlightScene, type DreamParty } from "./DreamFlightScene";
import { dreamJourney, firstDreamChapter, nextDreamChapter, flashback, type DreamJourney, type DreamKind } from "./dream-echoes";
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
  return <AstralFlight {...props} journey={journey} onDream={onDream}/>;
}

export function AstralFlight({trial,party,sound,companionName,resultMessage,readKaiUPulse,onComplete,onExit,journey,traceMemory,onDream}:DreamProps & {journey?:DreamJourney;onDream?:(kind:DreamKind)=>void}){
  const [stage,setStage]=useState(()=>journey ? firstDreamChapter(journey,trial) : null);
  const flying=!stage || stage.kind==="flight";
  useEffect(()=>{if(stage)onDream?.(stage.kind);},[stage,onDream]);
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
    if(!flying)return;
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
  },[flight,keys,sound,flying]);
  const completedId=useRef("");
  const continueDream=useCallback((finished:WildsDreamTrial,taps:readonly WildsDreamTap[],misses:number,precision:number)=>{
    if(closed.current || completedId.current===finished.id)return;
    completedId.current=finished.id;
    onComplete(finished,taps);
    if(!stage)return;
    const next=nextDreamChapter(stage,finished,taps,misses,precision,stage.kind==="flight"?flight.trial:undefined);
    keys.clear();
    // Flight already rolled its next pattern. Echoes start one at the last
    // actual contact. Keep the existing sky, bearing, shards and party.
    if(stage.kind!=="flight"){
      flight.trial=next.trial;
      flight.route=next.trial.rounds.flat();
      flight.taps=[];flight.total+=taps.length;flight.level++;
      flight.sky=dreamAtmosphere(next.trial.enteredUPulse);
      flight.realm=(flight.realm+1+next.lastRune)%dreamRealms.length;
    }
    flight.misses=misses;flight.precision=0;
    flight.seed=flight.landscape=next.seed;
    flight.wake=next.wake;flight.assist=next.help;flight.slalom=next.variant;
    flight.leg=flight.approach=flight.damage=flight.vx=flight.vy=flight.bank=flight.climb=0;
    flight.aimX=flight.x=0;flight.aimY=flight.y=-.36;
    flight.collected=flight.enemy=flight.locked=flight.sounded=false;
    flight.burst=.8;flight.lastCheckpoint=flight.elapsed;
    setHud(readHud(flight));
    setStage(next);
  },[flight,keys,onComplete,stage]);
  const update=useCallback((completed:ReturnType<typeof stepFlight>)=>{
    if(closed.current)return;
    if(flight.phase==="lost"){exit.current();return;}
    if(completed){continueDream(completed.trial,completed.taps,flight.misses,flight.precision);if(stage)return;}
    const next=readHud(flight);
    setHud(prior=>(Object.keys(next) as (keyof typeof next)[]).some(key=>next[key]!==prior[key])?next:prior);
  },[flight,continueDream,stage]);
  function steer(event:PointerEvent<HTMLDivElement>){
    if(!flying || !event.isPrimary)return;
    if(event.type==="pointerdown")event.currentTarget.setPointerCapture(event.pointerId);
    if(!event.currentTarget.hasPointerCapture(event.pointerId))return;
    const rect=event.currentTarget.getBoundingClientRect();
    flight.aimX=clampAim((event.clientX-rect.left)/rect.width*2-1);
    flight.aimY=clampAim(1-(event.clientY-rect.top)/rect.height*2);
  }
  const rune=flight.route[hud.count]??3;
  const memory=flashback(journey?.echoes[Math.floor(hud.count/3)]);
  return <section className={styles.world} data-hurt={flying && hud.hurt} role={flying?"dialog":undefined} aria-modal={flying || undefined} aria-label={flying?"Astral flight":undefined} ref={dialog} tabIndex={-1}>
    <div className={styles.stage} onPointerDown={steer} onPointerMove={steer}>
      <Canvas camera={{position:[0,0,8],fov:51,near:.1,far:60}} dpr={[1,1.5]} gl={{antialias:true,alpha:false}}
        fallback={<p>3D flight needs WebGL. Your explorer is still resting.</p>}>
        <DreamFlightScene flying={flying} sides={flight.sky.moment.sides} party={party} flight={flight} keys={keys} read={readKaiUPulse} update={update} sound={sound}/>
      </Canvas>
    </div>
    {stage && stage.kind!=="flight" && journey ? <DreamEchoWorld
      key={stage.trial.id} stage={stage} kind={stage.kind} journey={journey} trial={stage.trial}
      party={party} companionName={companionName} readKaiUPulse={readKaiUPulse} sound={sound}
      resultMessage={resultMessage} traceMemory={traceMemory} onComplete={continueDream}
      onExit={(lost,total,count)=>onExit(lost,total+stage.chapter*9,count+stage.chapter)}/>
      : <>
    <header>
      <div><small>{hud.day} &nbsp; / &nbsp; {hud.ark} &nbsp; · &nbsp; {hud.coordinate}</small><h2>{stage?.variant?"Wind slalom":dreamRealms[hud.realm]}</h2></div>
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
        hud.checkpoint?resultMessage:stage?.variant?"Bank left and right through the crosswind":hud.perfect?"Perfect center · "+hud.centers+" in a row":hud.total<1?"Drag or use arrows to fly through the ring":
        stage?.wake[hud.total%9]===rune?"Ride the returning tide · Center for extra charge":
        hud.total===1?"Collect gold crystals · Three mend a life":
        hud.total%3===0?"Fly through the center to recharge":"Cross nine gates to bring a vision home"}</p>
      <button disabled={hud.charge<100} onClick={()=>callCompanion(flight,sound)}>{hud.charge<100?"Recharging · "+hud.charge+"%":"✧  Call "+companionName}</button>
      <small>Companion guidance · Space</small>
    </footer>
    </>}
  </section>;
}
