"use client";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { WildsExplorationAtlas } from "./wilds-exploration-atlas";
import { caveName } from "./wilds-cave-chart";
import { caveSurvey, inspectCave } from "./wilds-cave-survey";
import { caveBounds, caveFrame, cavePointAt, moveCaveView, surveyed, type CavePoint } from "./wilds-cave-view";
import { caveInk, drawCaveRelief } from "./wilds-cave-relief";
import { WildsMapSharing } from "./WildsMapSharing";
import type { WorldPoint } from "./wilds-world-frame";
import { LocateFixed, Map as MapIcon, Maximize, Minus, Plus } from "lucide-react";

type Props = {
  atlas:WildsExplorationAtlas;selected:string;player?:WorldPoint;
  burrows?:import("./wilds-burrow").WildsBurrows;
  select:(key:string)=>void;showSurface:(point?:WorldPoint)=>void;onImport:(a:WildsExplorationAtlas)=>void
};

export function WildsCaveAtlas(props:Props) {
  return <CavePage key={props.selected} {...props}/>;
}

function CavePage({atlas,selected,player,select,showSurface,onImport,burrows}:Props) {
  const canvas=useRef<HTMLCanvasElement>(null);
  const rows=atlas.caves![selected]!;
  const single=useMemo<WildsExplorationAtlas>(()=>({version:1,rows:[],siteKeys:[],caves:{[selected]:rows}}),[rows,selected]);
  const survey=useMemo(()=>caveSurvey(selected,burrows),[selected,burrows]);
  const bounds=useMemo(()=>caveBounds(rows),[rows]);
  const entrance=survey && surveyed(rows,survey.door) ? survey.door : undefined;
  const [detail,setDetail]=useState("");
  const [limit,setLimit]=useState(1);
  const controls=useRef<{zoom:(amount:number)=>void;fit:()=>void;locate:()=>void} | null>(null);
  const playerX=player?.x,playerZ=player?.z;
  useLayoutEffect(()=>{
    const el=canvas.current,ctx=el?.getContext("2d");
    if(!el||!ctx)return;
    const you=playerX===undefined||playerZ===undefined?undefined:{x:playerX,z:playerZ};
    const ink=caveInk(rows,survey);
    const pointers=new Map<number,CavePoint>();
    let view={x:bounds.x,z:bounds.z,zoom:1};
    let width=1,height=1,pending=0,pin:CavePoint|undefined,tap:CavePoint|undefined;
    const frame=()=>caveFrame(bounds,width,height,view);
    const draw=()=>{
      pending=0;
      drawCaveRelief(ctx,ink,frame(),you,pin);
    };
    function move(factor:number,anchor:CavePoint=view,px=width/2,py=height/2){
      const previous=view.zoom;
      view=moveCaveView(bounds,frame(),view.zoom*factor,anchor,px,py);
      if(view.zoom!==previous) setLimit(view.zoom===1 || view.zoom===16 ? view.zoom : 0);
      if(!pending)pending=requestAnimationFrame(draw);
    }
    const resize=()=>{
      if(width===el.clientWidth && height===el.clientHeight)return;
      if(pending)cancelAnimationFrame(pending);
      width=Math.max(1,el.clientWidth);height=Math.max(1,el.clientHeight);
      const ratio=Math.min(2,window.devicePixelRatio||1,1440/Math.max(width,height));
      el.width=Math.round(width*ratio);el.height=Math.round(height*ratio);
      ctx.setTransform(el.width/width,0,0,el.height/height,0,0);
      view=moveCaveView(bounds,frame(),view.zoom,view,width/2,height/2);
      draw();
    };
    const local=(event:MouseEvent)=>{
      const rect=el.getBoundingClientRect();
      return {x:event.clientX-rect.left,z:event.clientY-rect.top};
    };
    const gesture=()=>{
      const [a,b]=pointers.values();
      if(!b)return {x:a!.x,z:a!.z,d:1};
      return {x:(a!.x+b.x)/2,z:(a!.z+b.z)/2,d:Math.max(1,Math.hypot(a!.x-b.x,a!.z-b.z))};
    };
    const down=(e:PointerEvent)=>{
      if(e.button!==0||pointers.size===2)return;
      el.setPointerCapture(e.pointerId);
      const p=local(e);
      pointers.set(e.pointerId,p);
      tap=pointers.size===1?p:undefined;
    };
    const drag=(e:PointerEvent)=>{
      if(!pointers.has(e.pointerId))return;
      const p=local(e);
      if(tap && Math.hypot(p.x-tap.x,p.z-tap.z)<5)return;
      tap=undefined;
      const a=gesture();
      pointers.set(e.pointerId,p);
      const b=gesture();
      move(b.d/a.d,cavePointAt(frame(),a.x,a.z),b.x,b.z);
    };
    const up=(e:PointerEvent)=>{
      if(!pointers.delete(e.pointerId))return;
      if(tap && e.type==="pointerup"){
        const point=cavePointAt(frame(),tap.x,tap.z);
        const info=inspectCave(survey,rows,point);
        pin=info?point:undefined;
        setDetail(info ? [`Floor ${info.floor.toFixed(1)} m`,Number.isFinite(info.headroom)?`${info.headroom.toFixed(1)} m high`:"",
          info.depth>.05?`Water ${info.depth.toFixed(1)} m deep`:"Dry"].filter(Boolean).join("  ·  "):"");
        move(1);
      }
      tap=undefined;
    };
    const wheel=(e:WheelEvent)=>{
      e.preventDefault();
      const p=local(e);
      move(Math.exp(-Math.max(-1,Math.min(1,e.deltaY*(e.deltaMode ? .04 : .002)))),cavePointAt(frame(),p.x,p.z),p.x,p.z);
    };
    const fit=()=>{pin=undefined;setDetail("");move(1/view.zoom);};
    const keys=(e:KeyboardEvent)=>{
      if(e.key==="Home")fit();
      else if(e.key==="+"||e.key==="=")move(2);
      else if(e.key==="-")move(.5);
      else if(e.key.startsWith("Arrow"))move(1,view,width*(e.key==="ArrowLeft" ? .7 : e.key==="ArrowRight" ? .3 : .5),height*(e.key==="ArrowUp" ? .7 : e.key==="ArrowDown" ? .3 : .5));
      else return;
      e.preventDefault();e.stopPropagation();
    };
    controls.current={zoom:move,fit,locate:()=>{if(you)move(Math.max(1,3/view.zoom),you);}};
    setLimit(1);setDetail("");
    resize();
    const observer=new ResizeObserver(resize);
    observer.observe(el);
    el.addEventListener("pointerdown",down);
    el.addEventListener("pointermove",drag);
    el.addEventListener("pointerup",up);
    el.addEventListener("pointercancel",up);
    el.addEventListener("lostpointercapture",up);
    el.addEventListener("wheel",wheel,{passive:false});
    el.addEventListener("keydown",keys);
    return ()=>{
      observer.disconnect();
      cancelAnimationFrame(pending);
      controls.current=null;
      el.removeEventListener("pointerdown",down);
      el.removeEventListener("pointermove",drag);
      el.removeEventListener("pointerup",up);
      el.removeEventListener("pointercancel",up);
      el.removeEventListener("lostpointercapture",up);
      el.removeEventListener("wheel",wheel);
      el.removeEventListener("keydown",keys);
      el.width=el.height=0;
    };
  },[rows,survey,bounds,playerX,playerZ]);
  return <section className="wilds-cave-chart" aria-label="Underground atlas">
    <header>
      <select aria-label="Choose cave" value={selected} onChange={e=>select(e.target.value)}>
        {Object.keys(atlas.caves!).map(key=><option key={key} value={key}>{caveName(key)} · {key.slice(-4).toUpperCase()}</option>)}
      </select>
      <WildsMapSharing atlas={single} onImport={onImport}/>
    </header>
    <canvas className="wilds-cave-terrain" ref={canvas} tabIndex={0} aria-label="Explored cave passages, north up. Pinch or use plus and minus to zoom. Drag or use arrow keys to pan."/>
    <small aria-live="polite">{detail || <>{entrance && <span>◆ Entrance</span>} {player && <span>◉ You</span>} {survey && "Tap the trail for details"}</>}</small>
    <footer>
      <button type="button" onClick={()=>showSurface(entrance)}><MapIcon size={16}/> Surface</button>
      {player && <button type="button" aria-label="Find me" onClick={()=>controls.current?.locate()}><LocateFixed size={17}/></button>}
      <button type="button" aria-label="Fit cave" onClick={()=>controls.current?.fit()}><Maximize size={16}/></button>
      <button type="button" aria-label="Zoom out" disabled={limit===1} onClick={()=>controls.current?.zoom(.5)}><Minus size={16}/></button>
      <button type="button" aria-label="Zoom in" disabled={limit===16} onClick={()=>controls.current?.zoom(2)}><Plus size={16}/></button>
    </footer>
  </section>;
}
