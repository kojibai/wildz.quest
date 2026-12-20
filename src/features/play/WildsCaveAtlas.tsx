"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { WildsExplorationAtlas } from "./wilds-exploration-atlas";
import { caveSurvey, caveName, drawCaveChart } from "./wilds-cave-chart";
import { WildsMapSharing } from "./WildsMapSharing";
import type { WorldPoint } from "./wilds-world-frame";
import { Map, Minus, Plus } from "lucide-react";

export function WildsCaveAtlas({atlas,selected,player,select,showSurface,onImport,burrows}:{
  atlas:WildsExplorationAtlas;selected:string;player?:WorldPoint;
  burrows?:import("./wilds-burrow").WildsBurrows;
  select:(key:string)=>void;showSurface:(point?:WorldPoint)=>void;onImport:(a:WildsExplorationAtlas)=>void
}) {
  const canvas=useRef<HTMLCanvasElement>(null);
  const [zoom,setZoom]=useState(1);
  const rows=atlas.caves![selected]!;
  const single=useMemo<WildsExplorationAtlas>(()=>({version:1,rows:[],siteKeys:[],caves:{[selected]:rows}}),[rows,selected]);
  const survey=useMemo(()=>caveSurvey(selected),[selected]);
  const root=selected.startsWith("wildz.burrow.site.v1:") ? burrows?.[selected.slice("wildz.burrow.site.v1:".length)] : undefined;
  const door=survey?.door??root?.from;
  const extended=useMemo(()=>Object.values(burrows??{}).some(piece=>piece.request.cave?.spaceId===survey?.floors[0]?.spaceId && piece.request.cave),[burrows,survey]);
  const [span,setSpan]=useState(0);
  useEffect(()=>{
    const ctx=canvas.current?.getContext("2d");
    if(!ctx)return;
    ctx.clearRect(0,0,960,960);
    const {x,z,scale}=drawCaveChart(ctx,rows,960,undefined,undefined,extended?undefined:survey?.floors);
    setSpan(Math.round(960/scale));
    for(const p of [door,player]){
      if(!p)continue;
      const px=480+(p.x-x)*scale,pz=480+(p.z-z)*scale;
      if(p===door && !rows.some(row=>Math.abs(row.z-p.z)<5 && row.ranges.some(r=>r.minX<=p.x+5&&r.maxX>=p.x-5))) continue;
      ctx.beginPath();ctx.arc(px,pz,p===door?15:11,0,Math.PI*2);
      ctx.fillStyle=p===door?"#ffd77e":"#fff";ctx.fill();
      ctx.lineWidth=5;ctx.strokeStyle="#092422";ctx.stroke();
    }
  },[rows,player,door,survey,extended]);
  return <section className="wilds-cave-chart" aria-label="Underground atlas">
    <header>
      <select aria-label="Choose cave" value={selected} onChange={e=>{select(e.target.value);setZoom(1);}}>
        {Object.keys(atlas.caves!).map(key=><option key={key} value={key}>{caveName(key)} · {key.slice(-4).toUpperCase()}</option>)}
      </select>
      <WildsMapSharing atlas={single} onImport={onImport}/>
    </header>
    <div className="wilds-chart-scroll"><canvas ref={canvas} width={960} height={960} style={{width:zoom*100+"%"}} aria-label="Explored cave passages, north up"/></div>
    <small>N ↑　·　{span} m across {door && "　·　Entrance in gold"} {player && "　·　○ You"}</small>
    <footer>
      <button type="button" onClick={()=>showSurface(door)}><Map size={16}/> Surface</button>
      <button type="button" aria-label="Zoom out" disabled={zoom===1} onClick={()=>setZoom(zoom/2)}><Minus size={16}/></button>
      <button type="button" aria-label="Zoom in" disabled={zoom===4} onClick={()=>setZoom(zoom*2)}><Plus size={16}/></button>
    </footer>
  </section>;
}
