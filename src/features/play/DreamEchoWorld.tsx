"use client";

import {memo,useEffect,useId,useReducer,useRef,useState,type PointerEvent} from "react";
import {Icons} from "@/components/icons";
import type {DreamProps} from "./WildsDreamWorld";
import {echoMatches,advanceEcho,flashback,guideEcho,startEcho,targetRune,tideWindow,touchEcho,type DreamChapter,type DreamJourney} from "./dream-echoes";
import {GOLDEN_ANGLE,INV_PHI} from "./wilds-natural-form";

import {dreamAtmosphere,dreamColors} from "./dream-flight";
import {WILDS_DREAM_RUNES} from "./wilds-dream-trial";
import styles from "./WildsDreamWorld.module.css";

const glyphs=["◇","≈","△","✧"];
const angles=[0,90,180,270];
const symbols=["shelter","summit","door","sprout","moon"] as const;

// A memory picks the impossible landmark. The same gate in a different
// dream has its own horizon, constellation, weather and moon.
const DreamHorizon=memo(function DreamHorizon({journey,round,tide}:{journey:DreamJourney;round:number;tide:boolean}){
  const memory=journey.echoes[round];
  const seed=(journey.seed+Math.imul(round,2654435761))>>>0;
  const icon=memory?({met:"moon",camp:"shelter",home:"shelter",built:"shelter",harvest:"sprout",
    discovered:"door",summit:"summit","summit-rest":"summit"} as const)[memory.kind]:symbols[seed%symbols.length];
  return <svg className={styles.horizon} viewBox="0 0 600 850" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
    {tide && <ellipse cx="300" cy="224" rx="102" ry="14" fill="none" stroke="#ffe4b1" strokeWidth="2" opacity=".65"/>}
    <g className={styles.island} transform="translate(300 224)">
      <path d="M-58 2 Q-14 -11 60 2 L28 14 15 44 3 25 -8 66 -22 21 -39 19Z" fill="#100f30"/>
      <path d="M-58 2Q-28 -6 60 2L28 8 -24 6Z" fill="#79d2bd"/>
      <path d="M-30 5q11 20 -6 45m45-30q17 19 2 39m32-56l-9 32" fill="none" stroke="#92dfd2" strokeWidth="1.5"/>
      {icon==="shelter"?<g fill="#13142d">
        <path d="M-34 2v-26l-8 2 23-29 31-2 8 8v-12h8v22l14 13-9-1v26Z"/>
        <path fill="#ffdc85" d="M-24-22h9v9h-9zM-7-17h9v18h-9zM13-22h10v9H13z"/>
      </g>:icon==="door"?<path d="M-20 0v-36a20 20 0 0 1 40 0v36" fill="#172044" stroke="#fff4be" strokeWidth="4"/>:
        icon==="summit"?<path d="M-48 0l26-33 10 10 18-48 41 71Z" fill="#26304e" stroke="#fff1cd"/>:
        icon==="sprout"?<path d="M0 0V-21Q-35-16-41-50Q-14-53 0-26Q4-59 38-63Q38-29 4-21V0" fill="#064446"/>:
        <path d="M0 0Q-43-10-27-48Q-21-11 15-26L19-45 25-38 35-44 35-21Q28-7 11 0" fill="#13152f"/>}
    </g>
  </svg>;
});

const Flower=memo(function Flower({rune}:{rune:number}){
  const id=useId().replace(/:/g,"");
  return <svg viewBox="-60 -60 120 120" aria-hidden="true">
    <defs><linearGradient id={id} x2=".4" y2="1"><stop stopColor="currentColor"/><stop offset="1" stopColor="#111737"/></linearGradient></defs>
    {Array.from({length:13},(_,i)=><path key={i} d="M0 0Q-27-23 0-56Q24-19 0 0Z"
      transform={"rotate("+(i*GOLDEN_ANGLE*180/Math.PI)+") scale("+(INV_PHI**(i/13))+")"} stroke="currentColor" strokeWidth=".9" fill={"url(#"+id+")"}/>)}
    <circle r="23" fill="#0f1635" stroke="currentColor" strokeWidth="1.5"/>
    <text y="8" textAnchor="middle" fill="currentColor" fontSize="23">{glyphs[rune]}</text>
  </svg>;
});

export function DreamEchoWorld({stage,trial,journey,kind,traceMemory,companionName,readKaiUPulse,sound,onComplete,onExit,resultMessage}:
  Omit<DreamProps,"onComplete"> & {journey:DreamJourney;kind:"orchard"|"tide";stage:DreamChapter;
    onComplete:(trial:DreamProps["trial"],taps:Parameters<DreamProps["onComplete"]>[1],misses:number,precision:number)=>void}){
  const [g]=useState(()=>startEcho(trial,kind,stage.seed,stage));
  const [sky]=useState(()=>dreamAtmosphere(trial.enteredUPulse));
  const [,paint]=useReducer((x:number)=>x+1,0);
  const needle=useRef<SVGGElement>(null),dialog=useRef<HTMLElement>(null);
  const closed=useRef(false),started=useRef(false);
  const tide=kind==="tide",won=g.phase==="won",playing=g.phase==="play";
  const name=tide ? stage.variant?"Undertow":"The Turning Sea" : stage.variant?"Bloom trail":"Echo Orchard";
  const rune=targetRune(g);
  const keepsake=journey.echoes.at(-1);
  const echo=flashback(won?keepsake:journey.echoes[g.round]);
  function wake(){
    if(closed.current)return;
    closed.current=true;
    if(g.phase!=="lost")sound?.("dream-wake");
    onExit(g.phase==="lost",g.taps.length,Number(g.phase==="won"));
  }
  function play(note:number){
    if(closed.current || g.phase!=="play")return;
    const complete=touchEcho(g,note,readKaiUPulse(),sound);
    if(complete)onComplete(complete.trial,complete.taps,g.misses,g.precision);
    if(g.misses===3)wake();
    else paint();
  }
  const stroke=useRef({pointer:-1,note:-1});
  function bloom(event:PointerEvent<HTMLDivElement>){
    if(!stage.variant || !event.isPrimary || g.phase!=="play")return;
    const drag=stroke.current;
    if(event.type==="pointerdown"){
      event.currentTarget.setPointerCapture(event.pointerId);
      drag.pointer=event.pointerId;
      drag.note=-1;
    }
    if(drag.pointer!==event.pointerId || !event.currentTarget.hasPointerCapture(event.pointerId))return;
    const button=document.elementFromPoint(event.clientX,event.clientY)?.closest("button[data-note]");
    const note=button instanceof HTMLElement ? Number(button.dataset.note) : -1;
    if(note===drag.note)return;
    drag.note=note;
    if(note>=0)play(note);
  }
  function guide(){
    guideEcho(g,sound);paint();
  }
  useEffect(()=>{
    const prior=document.activeElement;
    dialog.current?.focus();
    if(!started.current){started.current=true;sound?.("dream-enter");}
    return ()=>{if(prior instanceof HTMLElement && prior.isConnected)prior.focus();};
  },[sound]);
  useEffect(()=>{
    if(won)return;
    let frame=0,last=performance.now(),sample=-Infinity,now=g.trial.enteredUPulse;
    function tick(t:number){
      if(closed.current || document.hidden)return;
      if(t-sample>=120){sample=t;now=readKaiUPulse();}
      const changed=advanceEcho(g,(t-last)/1000,now,sound);
      last=t;
      if(tide)needle.current?.setAttribute("transform","rotate("+g.angle+")");
      if(changed)paint();
      if(g.phase==="preview" || (g.phase==="play" && (tide || g.pressed!==-1 || g.hurt)))frame=requestAnimationFrame(tick);
    }
    function resume(){
      cancelAnimationFrame(frame);
      if(!document.hidden){last=performance.now();frame=requestAnimationFrame(tick);}
    }
    resume();
    document.addEventListener("visibilitychange",resume);
    return ()=>{cancelAnimationFrame(frame);document.removeEventListener("visibilitychange",resume);};
  },[g,tide,won,readKaiUPulse,sound,g.taps.length,g.misses]);
  useEffect(()=>{
    function key(e:KeyboardEvent){
      if(e.key==="Tab"){
        const buttons=dialog.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)");
        if(!buttons?.length)return;
        const i=Array.from(buttons).findIndex(b=>b===document.activeElement);
        buttons[(i+(e.shiftKey?-1:1)+buttons.length)%buttons.length]!.focus();
        e.preventDefault();return;
      }
      if(e.key===" " && e.target instanceof HTMLButtonElement)return;
      if(e.key!=="Escape" && e.key!==" " && !/^[1-4]$/.test(e.key))return;
      e.stopImmediatePropagation();e.preventDefault();
      if(e.repeat)return;
      if(e.key==="Escape")wake();
      else if(e.key===" ")tide?play(targetRune(g)):guide();
      else if(!tide)play(Number(e.key)-1);
    }
    window.addEventListener("keydown",key,true);
    return ()=>window.removeEventListener("keydown",key,true);
  });
  const returning=playing && echoMatches(g);
  const lit=playing && (g.help||returning)?rune:g.lit;
  const feedback=won?"Nine gates crossed":g.hurt?"Try again":!playing?tide?"Follow the star":"Watch the blooms":
    returning?WILDS_DREAM_RUNES[rune]+(tide?" · Wider tide":" · A bloom from your flight"):
    tide?WILDS_DREAM_RUNES[rune]+" gate":g.help?WILDS_DREAM_RUNES[rune]+" blooms next":"Play it back";
  return <section className={styles.world+" "+styles.echo} role="dialog" aria-modal="true" aria-label={name} data-hurt={g.hurt} ref={dialog} tabIndex={-1}>
    <DreamHorizon journey={journey} round={g.round} tide={tide}/>
    <header><div><small>{sky.moment.ark} · Dream {stage.chapter+1} · {g.round+1} / 3</small><h2>{name}</h2></div>
      <button aria-label="Wake up" onClick={wake}><Icons.close size={21}/></button></header>
    <div className={styles.progress}><b>{g.taps.length} / 9</b>
      {g.trial.rounds.flat().map((r,i)=><i key={i} data-active={i===g.taps.length} style={{background:i<g.taps.length?dreamColors[r]:stage.wake[i]!==undefined?dreamColors[stage.wake[i]!]+"55":undefined}}/>)}
      <span aria-label={3-g.misses+" chances left"}>{"✦".repeat(3-g.misses)}{"✧".repeat(g.misses)}</span>
    </div>
    {echo && <div className={styles.recall}>{echo}</div>}
    {tide?<button className={styles.tide} disabled={!playing} aria-label={"Catch the "+WILDS_DREAM_RUNES[rune]+" gate"} onClick={()=>play(rune)}>
      <svg viewBox="-150 -150 300 300" aria-hidden="true">
        <circle r="115" fill="#080c29b5" stroke="#bddbfba6"/>
        <circle r="98" fill="none" stroke="#ffeacd99" strokeDasharray="1 6"/>
        <circle r="74" fill="none" stroke="#b4f5ef55"/>
        {angles.map((a,i)=><g key={a} transform={"rotate("+a+")"}>
          {i===rune && <circle r="115" fill="none" stroke={dreamColors[rune]} strokeWidth="13" strokeLinecap="round"
            pathLength="360" strokeDasharray={2*tideWindow(g)+" 360"} transform={"rotate("+(-90-tideWindow(g))+")"}/>}
          <text y="-78" textAnchor="middle" fill={dreamColors[i]} fontSize="17">{glyphs[i]}</text>
        </g>)}
        <g ref={needle}>
          <circle cy="-115" r="30" fill="#ffcb6033"/><circle cy="-115" r="16" fill="#ffcb6055"/>
          <path d="M0-136 Q1-116 17-115 Q1-114 0-94 Q-1-114-17-115 Q-1-116 0-136" fill="white"/>
        </g>
        <text textAnchor="middle" y="2" fontSize="42" fill={dreamColors[rune]}>{glyphs[rune]}</text>
        <text textAnchor="middle" y="30" fontSize="13" fill="#fff6e2" letterSpacing="2">{won?"✦":playing?"CATCH":"READY"}</text>
      </svg>
    </button>:<div className={styles.orchard} data-trail={stage.variant} onPointerDown={bloom} onPointerMove={bloom}>
      {WILDS_DREAM_RUNES.map((name,i)=><button key={i} disabled={!playing} aria-label={name+" flower"}
        data-note={i} data-bloom={i===lit || g.pressed===i} style={{color:dreamColors[i],order:(i+(stage.wake[[0,2,5][g.round]!]??(stage.seed>>>(g.round*2))))%4}} onClick={e=>{if(!stage.variant || e.detail===0)play(i)}}>
        <Flower rune={i}/><span>{i+1} · {name}</span>
      </button>)}
    </div>}
    <footer>
      <div className={styles.status} aria-live="polite">{feedback}</div>
      <p>{won?resultMessage:g.hurt?"One light faded":tide?stage.variant?"Catch the bright arc. Each hit reverses the current.":"Tap the dial when the star crosses the bright arc":
        stage.variant && playing?"Trace the blooms in order. Lift or turn back to repeat.":
        playing?"Tap the flowers in the order they lit up":"Remember the flowers in order"}</p>
      {keepsake && traceMemory && <button className={styles.guideBack} onClick={()=>{traceMemory(keepsake);wake();}}>Guide me back</button>}
      {won?<button onClick={wake}>Return</button>:<button onClick={guide} disabled={!playing || g.help}>
        {g.help?companionName+(tide?" slows the tide":" lights the path"):"✧  Call "+companionName}
      </button>}
      <small>{won?"Your dream is complete":tide?"Catch · Space":"Flowers · 1–4   /   Companion · Space"}</small>
    </footer>
  </section>;
}
