"use client";
import {useEffect,useRef,useState,type ReactNode} from 'react';
import styles from './WildzMarketSheet.module.css';

// Two observation distances per scroll root, regardless of catalogue size.
type Watch = (visible:boolean)=>void;
type Pool = {observer:IntersectionObserver; listeners:Map<Element,Watch>};
const roots=new Map<Element|null,Map<string,Pool>>();
function watchRow(node:Element,rootMargin:string,listener:Watch){
 const root=node.closest('[data-market-scroll]');
 let pools=roots.get(root);
 if(!pools){pools=new Map();roots.set(root,pools);}
 let pool=pools.get(rootMargin);
 if(!pool){
  const listeners=new Map<Element,Watch>();
  const observer=new IntersectionObserver(entries=>{
   for(const entry of entries)listeners.get(entry.target)?.(entry.isIntersecting);
  },{root,rootMargin});
  pool={observer,listeners};
  pools.set(rootMargin,pool);
 }
 pool.listeners.set(node,listener);
 pool.observer.observe(node);
 return ()=>{
  pool.listeners.delete(node);
  pool.observer.unobserve(node);
  if(pool.listeners.size)return;
  pool.observer.disconnect();
  pools.delete(rootMargin);
  if(!pools.size)roots.delete(root);
 };
}

// All ready rows use one resize delivery. Drop registrations as soon as the
// Market closes, including rows whose final measurement is still queued.
const sizes=new Map<Element,(rect:DOMRectReadOnly)=>void>();
let resize:ResizeObserver|undefined;
function watchSize(node:Element,measure:(rect:DOMRectReadOnly)=>void){
 const observer=resize??=new ResizeObserver(entries=>{
  for(const entry of entries)sizes.get(entry.target)?.(entry.contentRect);
 });
 sizes.set(node,measure);
 observer.observe(node);
 return ()=>{
  sizes.delete(node);
  observer.unobserve(node);
  if(!sizes.size){observer.disconnect();resize=undefined;}
 };
}

/** Keep compact decoded fronts in the document. Observers prioritize work;
 * they never remove painted cards during momentum or reverse scrolling. */
export function WildzMarketGalleryPage({children,active,index,columns,ready=true,partial=false,eager=false,estimatedHeight=450,estimatedWidth=0,onApproach,onNear,onHeight}:{children:ReactNode|((nearby:boolean)=>ReactNode);active:boolean;index:number;columns:1|2;ready?:boolean;partial?:boolean;eager?:boolean;estimatedHeight?:number;estimatedWidth?:number;onApproach?(index:number,near:boolean):void;onNear?(index:number,near:boolean):void;onHeight?(index:number,height:number,width:number):void}){
 const element=useRef<HTMLDivElement>(null),measured=useRef<{height:number;width:number}|null>(null);
 const [near,setNear]=useState(index===0||eager);
 useEffect(()=>{
  const node=element.current;if(!node||!active||!onApproach)return;
  const stop=watchRow(node,'2200px 0px',visible=>onApproach(index,visible));
  return()=>{stop();onApproach(index,false);};
 },[active,index,onApproach]);
 useEffect(()=>{
  const node=element.current;if(!node||!active)return;
  const stop=watchRow(node,'650px 0px',visible=>{setNear(visible);onNear?.(index,visible);});
  return()=>{stop();onNear?.(index,false);};
 },[active,index,onNear]);
 const rendered=ready;
 useEffect(()=>{
  const node=element.current;if(!node||!rendered||!active)return;
  return watchSize(node,rect=>{
   measured.current={height:rect.height,width:rect.width};
   onHeight?.(index,rect.height,rect.width);
  });
 },[rendered,active,columns,index,onHeight]);
 const held=measured.current;
 return <div ref={element} data-gallery-page={index} data-rendered={rendered||undefined} className={styles.galleryPage} style={!rendered?{[partial?'minHeight':'height']:held&&Math.abs(held.width-estimatedWidth)<1?held.height:estimatedHeight}:undefined} aria-hidden={(!rendered&&!partial)||undefined}>
  {rendered||partial?<div className={styles.listingGrid} data-mobile-columns={columns}>{typeof children==='function'?children(active&&near):children}</div>:null}
 </div>;
}
