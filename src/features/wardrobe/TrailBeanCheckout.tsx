"use client";

import {useEffect,useLayoutEffect,useRef,useState} from "react";
import type {WildzCharacterGenesis} from "../identity/wildz-genesis";
import type {PlayState} from "../play/game-state";
import {SHORTFALL_CENTS_PER_BEAN} from "../play/fusion-plan";
import {primaryDesigns,type StudioCart} from "./primary";
import {readStudioOrder,StudioPurchase} from "./StudioPurchase";
import css from "./studio.module.css";

export default function TrailBeanCheckout({quantity,character,owner,keyId,close,credit}:{
  quantity:number;character:WildzCharacterGenesis;owner:string;keyId:string;
  close():void;credit(update:(state:PlayState)=>PlayState):Promise<void>;
}){
  const scope=keyId+"/"+character.digest+"/beans";
  const dialog=useRef<HTMLDialogElement>(null);
  const [order,setOrder]=useState<{cart:StudioCart;resume:boolean}>();
  const [busy,setBusy]=useState(false);
  const [note,setNote]=useState("Opening your order…");
  useLayoutEffect(()=>{const modal=dialog.current!;modal.showModal();return ()=>modal.close();},[]);
  useEffect(()=>{
    let active=true;
    void readStudioOrder(scope).then(saved=>{
      if(!active)return;
      const cart=saved?.cart??{character,ids:[],photo:false,beans:{quantity,lot:crypto.randomUUID().replaceAll("-","")},
        cents:quantity*SHORTFALL_CENTS_PER_BEAN};
      if(!cart.beans || cart.character.digest!==character.digest)throw Error("Wrong order.");
      primaryDesigns(cart,keyId,owner);
      setOrder({cart,resume:!!saved});
    }).catch(()=>{if(active)setNote("Couldn’t open this Bean order. Return to the original explorer and try again.");});
    return ()=>{active=false;};
  },[scope,keyId,owner,character,quantity]);
  const count=order?.cart.beans?.quantity;
  return <dialog ref={dialog} className={css.studio+" "+css.beanShop} aria-label="Trail Bean checkout"
    onCancel={e=>{e.preventDefault();if(!busy)close();}}>
    <header><div><small>{order?.resume?"SAVED ORDER":"GROW YOUR FAMILY"}</small>
      <h2>{count??""} Trail Bean{count===1?"":"s"}</h2></div>
      <button type="button" aria-label="Close Bean checkout" disabled={busy} onClick={close}>×</button></header>
    <section>{order ? <><p>{order.resume?"Finish this saved order before buying more Beans.":"Top up just what this pair needs."}</p>
      <p>Beans go to your explorer. You’ll review the parents again before spending them.</p></> : <p role="status">{note}</p>}</section>
    {order && <StudioPurchase prepareOnOpen cart={order.cart} resuming={order.resume} scope={scope} selection={{}} keyId={keyId} owner={owner}
      busy={busy} onBusy={setBusy} onBeans={delivery=>credit(delivery.credit)} onComplete={close}/>}
  </dialog>;
}
