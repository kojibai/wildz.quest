'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { GripHorizontal } from 'lucide-react';
import styles from './WildsMonumentPanel.module.css';

/** A contextual panel shares the world stage while remaining above its controls. */
export function WildsWorldInteractionPanel({ label, heading, compact = false, onClose, children }: {
  label: string; heading: ReactNode; compact?: boolean; onClose?: () => void; children: ReactNode;
}) {
  const [position,setPosition]=useState<{x:number;y:number}|null>(null);
  const bounds=useRef<HTMLDivElement>(null), panel=useRef<HTMLElement>(null);
  const drag=useRef<{pointer:number;dx:number;dy:number}|null>(null);
  useEffect(()=>{
    const area=bounds.current, card=panel.current;
    if(!area||!card)return;
    const observer=new ResizeObserver(()=>setPosition(current=>{
      if(!current)return current;
      const next=boundMonumentPosition(current.x,current.y,area,card);
      return next.x===current.x&&next.y===current.y?current:next;
    }));
    observer.observe(area);observer.observe(card);
    return ()=>observer.disconnect();
  },[]);
  return <div className={styles.bounds} ref={bounds}>
    <aside className={`${styles.panel} ${compact ? styles.compact : ""}`} ref={panel} aria-label={label}
      onPointerDown={event=>event.stopPropagation()} onClick={event=>event.stopPropagation()}
      onKeyDown={event=>{if(event.key==='Escape'&&onClose){event.stopPropagation();onClose();}}}
      style={position?{left:position.x,top:position.y,translate:'none'}:undefined}>
    <header className={styles.header}>
      {heading}
      <button type="button" className={styles.handle} aria-label="Move panel. Drag or use the arrow keys. Press Home to reset."
        onPointerDown={event=>{
          if(event.button!==0||!panel.current||drag.current)return;
          const rect=panel.current.getBoundingClientRect();
          drag.current={pointer:event.pointerId,dx:event.clientX-rect.left,dy:event.clientY-rect.top};
          event.currentTarget.setPointerCapture(event.pointerId);
          event.stopPropagation();
        }}
        onPointerMove={event=>{
          const grab=drag.current,area=bounds.current,card=panel.current;
          if(grab?.pointer!==event.pointerId||!area||!card)return;
          const rect=area.getBoundingClientRect();
          setPosition(boundMonumentPosition(event.clientX-rect.left-grab.dx,event.clientY-rect.top-grab.dy,area,card));
        }}
        onLostPointerCapture={()=>{drag.current=null;}}
        onKeyDown={event=>{
          const area=bounds.current,card=panel.current;
          if(!area||!card)return;
          const direction=panelMoveKeys[event.key];
          if(!direction&&event.key!=='Home')return;
          event.preventDefault();event.stopPropagation();
          if(!direction){setPosition(null);return;}
          const edge=area.getBoundingClientRect(),rect=card.getBoundingClientRect();
          setPosition(boundMonumentPosition(rect.left-edge.left+direction[0],rect.top-edge.top+direction[1],area,card));
        }}><GripHorizontal aria-hidden="true" size={18} strokeWidth={1.8} /></button>
    </header>
    <div className={styles.content}>
      {children}
    </div>
  </aside></div>;
}

const panelMoveKeys:Readonly<Record<string,readonly [number,number]>>={ArrowLeft:[-24,0],ArrowRight:[24,0],ArrowUp:[0,-24],ArrowDown:[0,24]};

function boundMonumentPosition(x:number,y:number,area:HTMLElement,card:HTMLElement){
  return {x:Math.max(0,Math.min(x,area.clientWidth-card.offsetWidth)),y:Math.max(0,Math.min(y,area.clientHeight-card.offsetHeight))};
}
