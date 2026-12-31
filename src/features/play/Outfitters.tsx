"use client";

import { ToolInspection } from "./ToolInspection";
import { Axe, Pickaxe, X } from "lucide-react";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { toolReview, toolStock, type ShopTool } from "./field-outfitters";
import { categories, collection, labels } from "../wardrobe/styles";
import type { WildzCharacterGenesis } from "../identity/wildz-genesis";
import studio from "../wardrobe/studio.module.css";
import styles from "./Outfitters.module.css";

export default function Outfitters({ name, character, studio:openStudio, beans, initial, lots, station, close, select, craft, supplies, tools }: {
  character:WildzCharacterGenesis; studio?:()=>void; beans?:()=>void;
  name:string; initial?:ShopTool; lots:Parameters<typeof toolReview>[1]; station:Parameters<typeof toolReview>[2];
  close():void; select(tool:ShopTool):void; craft(tool:ShopTool,key:string):Promise<void>;
  supplies():void; tools():void;
}) {
  const hasStudio=!!openStudio;
  const racks=useMemo(()=>{
    if(!hasStudio)return [];
    const stock=collection(character);
    return categories.map(category=>({category,pieces:stock.filter(piece=>piece.category===category)}));
  },[character,hasStudio]);
  const [rack,setRack]=useState(0);
  const featured=racks[rack];
  const modal = useRef<HTMLDialogElement>(null);
  const submitting = useRef(false);
  const [kind, setKind] = useState<ShopTool | undefined>(initial);
  const [review, setReview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const order = kind && toolReview(kind,lots,station);
  const confirmed = !!review && review === order?.key;
  useLayoutEffect(() => {
    const dialog = modal.current!;
    dialog.showModal();
    return () => dialog.close();
  },[]);
  async function submit() {
    if (!confirmed || !order || !review || submitting.current) return;
    submitting.current=true;
    setBusy(true);
    try { await craft(order.item.kind,review); }
    catch {
      setReview(null);
      setError("Couldn’t confirm this trade. Check your tools and materials before trying again.");
    } finally { submitting.current=false; setBusy(false); }
  }
  return <dialog ref={modal} aria-label="Tool shop" className={studio.studio+" "+studio.beanShop+" "+styles.shop}
    onKeyDown={event => event.stopPropagation()} onPointerDown={event => event.stopPropagation()}
    onCancel={event => { event.preventDefault(); if (!submitting.current) close(); }}>
    <header><div><small>{name.toUpperCase()} · OUTFITTERS</small>
      <h2>{confirmed || busy ? "Review trade" : order?.item.name ?? "Tools & supplies"}</h2></div>
      <button disabled={busy} type="button" aria-label="Close shop" onClick={close}><X size={20}/></button></header>
    <section>
      {!order ? <>
        {toolStock.map(item => <button className={styles.row} key={item.kind} type="button" onClick={() => setKind(item.kind)}>
          {item.icon==="axe" ? <Axe/> : <Pickaxe/>}
          <span>{item.name}<small>{item.use}</small></span><b>1 timber · {item.stone} stone</b>
        </button>)}
        <button className={styles.row} type="button" onClick={tools}>
          <span>Building supplies<small>Workbenches, storage, bridges &amp; shelters</small></span><b>Craft</b>
        </button>
        {openStudio && featured && <>
        <div className={styles.racks} role="group" aria-label="Browse your designs">
          {racks.map(({category},i)=><button key={category} type="button" aria-pressed={i===rack}
            onClick={()=>setRack(i)}>{labels[category]}</button>)}
        </div>
        <button className={styles.row} type="button" onClick={openStudio}>
          <span>Your Style Studio<small>{featured.pieces.map(piece=>piece.name).join(" · ")}</small></span>
          <span className={styles.swatches}>{featured.pieces.map(piece=><i key={piece.id} title={piece.name} style={{background:piece.color}}/>)}</span>
        </button></>}
        {beans && <button className={styles.row} type="button" onClick={beans}>
          <span>Trail Bean<small>Review a single Bean in checkout</small></span><b>Review</b></button>}
        <button className={styles.row} type="button" onClick={supplies}><span>Player shops<small>Creatures, food &amp; resource packages</small></span><b>Buy or sell</b></button>
      </> : <>
        <div className={styles.preview}><ToolInspection kind={order.item.kind} fallback={order.item.icon==="axe" ? <Axe size={54}/> : <Pickaxe size={54}/>}/>
          <strong>{order.item.name}</strong><span>{order.item.use} · Drag to rotate</span></div>
        <div className={styles.cost}><span>Timber</span><b>{order.timber} of 1</b></div>
        <div className={styles.cost}><span>Stone</span><b>{order.stone} of {order.item.stone}</b></div>
        <p role="status">{busy ? "Shaping your tool…" : error || (review && !confirmed ? "Your materials or workbench changed. Review again." :
          !station ? "Take this design to your own workbench. You’ll review the trade there. No materials spent." :
          !order.key ? "Gather the missing materials, then come back to your workbench." :
          confirmed ? "Spend 1 timber and "+order.item.stone+" stone to make one "+order.item.name+" at your workbench." :
          "Your workbench is in reach. Review your materials before trading.")}</p>
        <div className={styles.actions}>
          <button type="button" disabled={busy} onClick={() => { setReview(null); setError(""); if(!review)setKind(undefined); }}>Back</button>
          {busy || confirmed ? <button type="button" disabled={busy} onClick={submit}>Confirm trade</button>
            : !station ? <button type="button" onClick={() => select(order.item.kind)}>Take design</button>
            : !order.key ? <button type="button" onClick={supplies}>Market</button>
            : <button type="button" onClick={() => {setReview(order.key);setError("");}}>Review trade</button>}
        </div>
        {!station && <button className={styles.market} type="button" onClick={tools}>Workbench &amp; crafting</button>}
      </>}
    </section>
  </dialog>;
}
