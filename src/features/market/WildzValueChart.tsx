"use client";

import {useEffect,useId,useMemo,useRef,useState} from "react";
import {ArrowDownToLine,ChevronDown} from "lucide-react";
import type {PortableCardAsset} from "../play/portable-card";
import {KAI_PULSE_DURATION_MS,kaiUPulseToISOString,kaiUPulseFromISOString} from "../play/kai-klok-moment";
import {formatWildsPhiExact,formatWildsUsdCents} from "../play/wallet/wilds-wallet-format";
import type {createWildzMarketTimeline} from "./wildz-market-value-local-v129";
import {wildzMarketValueChange,wildzMarketValueGeometry,type WildzMarketValuePoint,type WildzMarketValueProjection} from "./wildz-market-value";
import {ValueMovement} from "./ValueMovement";
import {MarketAmount} from "./WildzMarketAmount";
import styles from "./WildzMarketSheet.module.css";

type Timeline=Awaited<ReturnType<typeof createWildzMarketTimeline>>;
const windows={"5m":300,"1H":3600,"1D":86400,"7D":604800,"1M":2592000,"1Y":31536000,All:Infinity};
type Range=keyof typeof windows;
function time(u:number){
 try{return kaiUPulseToISOString(u).replace("T"," ").slice(0,19);}catch{return "Time unavailable";}
}
function kai(u:number){
 const s=String(u).padStart(7,"0");
 return "☤KAI "+s.slice(0,-6)+"."+s.slice(-6);
}

type Series = {timeline:Timeline;range:Range;points:WildzMarketValuePoint[]};
// Reuse only the precise samples already on screen during a same-tab handoff.
// Neither a different read nor a different card object can inherit them.
const displayed = new WeakMap<WildzMarketValueProjection,{asset:PortableCardAsset;series:Series}>();

export type ChartMovement = {period:string; bps:string|null; unit?:"usd"|"phi"};
export function WildzValueChart({asset,value,unit,onMovement,initialPeriod}:{initialPeriod?:string;onMovement?:(movement:ChartMovement)=>void;asset?:PortableCardAsset;value:WildzMarketValueProjection;unit:"phi"|"usd"}){
 const [range,setRange]=useState<Range>(()=>initialPeriod&&Object.hasOwn(windows,initialPeriod)?initialPeriod as Range:"All"),[open,setOpen]=useState(false);
 const [handoff]=useState(()=>{
  const prior=initialPeriod&&asset?displayed.get(value):undefined;
  return prior&&prior.asset===asset&&prior.series.range===range?prior.series:undefined;
 });
 const [history,setHistory]=useState<{asset:PortableCardAsset;timeline?:Timeline;rate?:string}|undefined>(
  ()=>handoff&&asset?{asset,timeline:handoff.timeline,rate:value.pinnedRate}:undefined);
 const [series,setSeries]=useState<Series|undefined>(handoff);
 const [cursor,setCursor]=useState<number|null>(null);
 const frame=useRef(0),ratio=useRef(0);
 const chartId=useId().replace(/:/g,"");
 const now=Number(value.valuationKaiUPulse);
 const timeline=history?.asset===asset&&history?.rate===value.pinnedRate?history?.timeline:undefined;
 useEffect(()=>{
  if(!asset||timeline||value.valueSource!=="local-card-model")return;
  const controller=new AbortController();
  void import("../../lib/receiz/wildz-local-card-resolver-browser")
    .then(({createWildzMarketTimeline})=>createWildzMarketTimeline(asset,controller.signal,value.pinnedRate))
    .then(timeline=>{
   if(!controller.signal.aborted)setHistory({asset,timeline,rate:value.pinnedRate});
  },()=>{if(!controller.signal.aborted)setHistory({asset,rate:value.pinnedRate});});
  return ()=>controller.abort();
 },[asset,value.pinnedRate,value.valueSource,timeline]);
 const start=timeline?Math.min(now,Math.max(timeline.origin,now-Math.round(windows[range]*1e9/KAI_PULSE_DURATION_MS))):now;
 useEffect(()=>{
  if(!timeline||now<timeline.origin||!asset)return;
  const prior=displayed.get(value);
  if(prior?.asset===asset&&prior.series.timeline===timeline&&prior.series.range===range){
   setSeries(prior.series);
   return;
  }
  let cancelled=false;
  async function sample(model:Timeline){
   // Anchor to a pulse grid. As the window moves, only its new edges need
   // SDK work. Scrubbing always evaluates the exact requested coordinate.
   const step=1e6*2**Math.max(0,Math.ceil(Math.log2((now-start)/96000000)));
   const coords=new Set([start,now]);
   for(let t=Math.ceil(start/step)*step;t<now;t+=step)coords.add(t);
   const changes=model.milestones.filter(p=>p.at>start&&p.at<=now);
   const stride=Math.max(1,Math.ceil(changes.length/48));
   for(let i=changes.length-1;i>=0;i-=stride){
    const t=changes[i]!.at;coords.add(t);coords.add(t-1);
   }
   const points:WildzMarketValuePoint[]=[];
   let deadline=performance.now()+4;
   for(const coordinate of [...coords].sort((a,b)=>a-b)){
    if(cancelled)return;
    points.push(coordinate===now?{kaiUPulse:value.valuationKaiUPulse,phiMicro:value.proofValuePhiMicro,usdCents:value.displayUsdCents,usdPerPhiMicrocents:value.samples.at(-1)?.usdPerPhiMicrocents}:model.at(coordinate));
    if(performance.now()>deadline){
     await new Promise<void>(resolve=>setTimeout(resolve,0));deadline=performance.now()+4;
    }
   }
   if(!cancelled&&asset){
    const completed={timeline:model,range,points};
    displayed.set(value,{asset,series:completed});
    setSeries(completed);
   }
  }
  void sample(timeline).catch(()=>{if(!cancelled)setSeries(undefined);});
  return ()=>{cancelled=true;};
 },[timeline,start,now,range,value,asset]);
 useEffect(()=>()=>{if(frame.current)cancelAnimationFrame(frame.current);},[]);
 const full=series&&series.timeline===timeline&&series.range===range?series:undefined;
 const points=useMemo(()=>{
  if(!full)return value.samples;
  const end=full.points.at(-1);
  if(end?.kaiUPulse===value.valuationKaiUPulse)return full.points;
  // Keep the visible endpoint synchronized while a new grid is computed.
  const live={kaiUPulse:value.valuationKaiUPulse,phiMicro:value.proofValuePhiMicro,usdCents:value.displayUsdCents,usdPerPhiMicrocents:value.samples.at(-1)?.usdPerPhiMicrocents};
  return [...full.points.filter(p=>Number(p.kaiUPulse)<now),live];
 },[full,now,value]);
 const geometry=useMemo(()=>wildzMarketValueGeometry(points,unit),[points,unit]);
 const change=useMemo(()=>wildzMarketValueChange(points,unit),[points,unit]);
 const period=full?(range==="All"?"Since capture":range):"Recent";
 useEffect(()=>{onMovement?.({period,bps:change,unit});},[onMovement,period,change,unit]);
 const first=geometry.points[0]?.point,last=geometry.points.at(-1)?.point;
 if(!first||!last)return <p className={styles.note}>Chart data unavailable.</p>;
 const left=Number(first.kaiUPulse),right=Number(last.kaiUPulse),span=right-left;
 const u=cursor===null?right:Math.round(left+cursor*span);
 const selected=cursor===null||u===right?last:full?full.timeline.at(u):geometry.points.reduce((a,b)=>
  Math.abs(Number(a.point.kaiUPulse)-u)<=Math.abs(Number(b.point.kaiUPulse)-u)?a:b).point;
 const amount=(p:WildzMarketValuePoint)=>unit==="usd"?p.usdCents!:p.phiMicro;
 const active=amount(selected);
 const x=span?28+444*(Number(selected.kaiUPulse)-left)/span:250;
 const delta=BigInt(geometry.maximum)-BigInt(geometry.minimum);
 const y=delta?Math.min(150,Math.max(28,150-Number((BigInt(active)-BigInt(geometry.minimum))*122000n/delta)/1000)):89;
 const milestone=full?.timeline.growthAt(u);
 const line=cursor===null?geometry.line:geometry.points.flatMap((p,i)=>{
  const vertex=p.x+","+p.y;
  return p.x<x&&(geometry.points[i+1]?.x??x)>x?[vertex,x+","+y]:[vertex];
 }).join(" ");
 const trend=!change||change==="0"?"#a1c7bc":BigInt(change)<0?"#ffad89":"#bcf77c";
 const reset=()=>{cancelAnimationFrame(frame.current);frame.current=0;setCursor(null);};
 const scrub=(clientX:number,svg:SVGSVGElement)=>{
  const rect=svg.getBoundingClientRect();
  ratio.current=Math.max(0,Math.min(1,((clientX-rect.left)*500/rect.width-28)/444));
  if(!frame.current)frame.current=requestAnimationFrame(()=>{frame.current=0;setCursor(ratio.current);});
 };
 const exportData=()=>{
  const rows=geometry.points.map(({point:p})=>[p.kaiUPulse,kaiUPulseToISOString(Number(p.kaiUPulse)),p.phiMicro,p.usdCents??""].join(","));
  const url=URL.createObjectURL(new Blob([["kaiUPulse,UTC,modelMicroPhi,modelUsdCents",...rows].join("\n")],{type:"text/csv"}));
  const a=document.createElement("a");a.href=url;a.download="wildz-"+value.assetId.replace(/^wilds:/,"")+"-"+(full?range:"recent")+".csv";a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
 };
 return <div className={styles.instrument}>
  {timeline&&<nav className={styles.range} aria-label="Chart range" data-wildz-lens="range">{(Object.keys(windows) as Range[]).map(key=>
   <button type="button" key={key} aria-pressed={key===range} onClick={()=>{reset();setRange(key);}}>{key}</button>)}</nav>}
  <div className={styles.cursorLine} data-active={cursor!==null}><span>{cursor===null?period:"Selected"} · {time(Number(selected.kaiUPulse))} UTC</span>
   <strong style={{color:trend}}>{cursor===null?<ValueMovement bps={change} period={period}/>:<MarketAmount amount={active} unit={unit}/>}</strong>
   <small>{kai(Number(selected.kaiUPulse))}</small>
   {milestone&&<small>Level {milestone.level} · Stage {milestone.stage} · Ascension {milestone.rank} · {milestone.wins} {milestone.wins===1?"win":"wins"}</small>}
  </div>
  <svg className={styles.plot} viewBox="0 0 500 180" preserveAspectRatio="none" tabIndex={0} role="slider"
   aria-label="Recomputed proof value by Kai moment" aria-valuemin={left} aria-valuemax={right} aria-valuenow={Number(selected.kaiUPulse)}
   aria-valuetext={kai(Number(selected.kaiUPulse))+" · "+(unit==="usd"?formatWildsUsdCents(active):formatWildsPhiExact(active)+" Φ")}
   onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);scrub(e.clientX,e.currentTarget);}}
   onPointerMove={e=>{if(e.pointerType==="mouse"||e.currentTarget.hasPointerCapture(e.pointerId))scrub(e.clientX,e.currentTarget);}}
   onPointerCancel={reset} onPointerLeave={reset} onPointerUp={reset} onBlur={reset}
   onKeyDown={e=>{
    if(!["ArrowLeft","ArrowRight","Home","End","Escape"].includes(e.key))return;
    e.preventDefault();
    if(e.key==="Escape"||e.key==="End")reset();
    else setCursor(e.key==="Home"?0:Math.max(0,Math.min(1,(cursor??1)+(e.key==="ArrowLeft"?-1:1)/Math.max(1,points.length-1))));
   }}>
   <defs><linearGradient id={chartId} x1="0" y1="0" x2="0" y2="1"><stop stopColor={trend} stopOpacity=".25"/><stop offset="1" stopColor={trend} stopOpacity="0"/></linearGradient></defs>
   {[28,68,109,150].map(row=><line key={row} x1="28" x2="472" y1={row} y2={row} stroke="#b8e9ba22" strokeDasharray="3 5"/>)}
   <polygon points={`28,165 ${line} 472,165`} fill={`url(#${chartId})`}/>
   <polyline points={line} stroke={trend} strokeWidth="2" vectorEffect="non-scaling-stroke" fill="none" strokeLinejoin="round"/>
   {cursor!==null&&<path d={`M${x} 12V167 M28 ${y}H472`} stroke="#e9ffee90" strokeDasharray="4 4"/>}
   <circle cx={x} cy={y} r="11" fill={trend} opacity=".18"/><circle cx={x} cy={y} r="4.5" fill={trend} stroke="#14271b" strokeWidth="2"/>
  </svg>
  <div className={styles.chartBounds}>{[left,right].map((t,i)=><span key={i}>{span*KAI_PULSE_DURATION_MS/1e6>=86400000?time(t).slice(0,10):time(t).slice(11)}</span>)}</div>
  <dl className={styles.metrics}>{[["Open",amount(first)],["Low",geometry.minimum],["High",geometry.maximum]].map(([title,n])=>
   <div key={title}><dt>{title}</dt><dd><MarketAmount amount={n!} unit={unit}/></dd></div>)}</dl>
  <p className={styles.chartCaption}>Sampled Wildz estimates · {full?"Drag for exact moment":"Recent points"} · UTC</p>
  <details className={styles.valueDetails} onToggle={e=>setOpen(e.currentTarget.open)}><summary>Chart data<ChevronDown size={16}/></summary>
   {open&&<><button type="button" onClick={exportData}><ArrowDownToLine size={15}/>Export samples</button>
   <div className={styles.tableScroll}><table><caption>Recomputed estimates</caption><thead><tr><th>Kai moment</th><th>Φ</th><th>USD</th></tr></thead>
    <tbody>{geometry.points.map(({point:p})=><tr key={p.kaiUPulse}><td>{kai(Number(p.kaiUPulse))}</td><td>{formatWildsPhiExact(p.phiMicro)}</td><td>{p.usdCents===null?"—":formatWildsUsdCents(p.usdCents)}</td></tr>)}</tbody></table></div></>}
  </details>
  {asset&&timeline&&<CardEvents asset={asset} timeline={timeline} unit={unit}/>}
 </div>;
}

// The chain can hold thousands of events. Build only one visible page and
// expose provenance without copying private interaction or conversation text.
function CardEvents({asset,timeline,unit}:{asset:PortableCardAsset;timeline:Timeline;unit:"usd"|"phi"}){
 const [open,setOpen]=useState(false),[page,setPage]=useState(0);
 const manifest=asset.manifest.schema==="receiz.wilds_living_card_manifest.v2"?asset.manifest:null;
 const chain=manifest?.history;
 const count=chain?.events.length??manifest?.revisions.length??1;
 const size=12;
 const end=count-page*size,start=Math.max(0,end-size);
 return <details className={styles.valueDetails} onToggle={e=>setOpen(e.currentTarget.open)}>
  <summary>Card history · {count.toLocaleString("en-US")}<ChevronDown size={16}/></summary>
  {open&&<>
   <p>Captured {time(timeline.origin)} UTC · {kai(timeline.origin)}</p>
   {chain?.completeness==="legacy-checkpoint"&&<p>The carried history begins with a legacy checkpoint. Earlier activity may be unavailable.</p>}
   {Array.from({length:end-start},(_,offset)=>{
    const index=end-1-offset,event=chain?.events[index],revision=manifest?.revisions[index];
    const t=event?.kai.uPulse??(revision?kaiUPulseFromISOString(revision.sealedAt):timeline.origin);
    const point=t>=timeline.origin?timeline.at(t):null;
    const label=event?event.source.mode.replaceAll("-"," "):revision?.reason.label??"Capture";
    return <details key={index} className={styles.eventData}><summary>
     <span>#{event?.sequence??index} · {label}</span><small>{time(t)} UTC</small></summary>
     <p>{kai(t)}</p>
     {point&&<p>Model estimate · <MarketAmount unit={unit} amount={unit==="usd"?point.usdCents!:point.phiMicro}/></p>}
     {event&&<p>Effects · {event.effects.map(effect=>effect.kind).join(", ")}</p>}
     <p>Proof · {event?.digest??revision?.digest??asset.proof.digest}</p>
    </details>;
   })}
   {count>size&&<div className={styles.eventPager}>
    <button type="button" disabled={!page} onClick={()=>setPage(page-1)}>Newer</button>
    <span>{start+1}–{end} of {count}</span>
    <button type="button" disabled={start===0} onClick={()=>setPage(page+1)}>Older</button>
   </div>}
  </>}
 </details>;
}
