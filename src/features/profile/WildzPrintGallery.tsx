"use client";

import Image from "next/image";
import {useRef,useState} from "react";
import {parseWildzPlayerCoordinate} from "../../lib/receiz/wildz-player-coordinate";
import type {WildzPrintPreview} from "./public-profile";
import {changeFeaturedPrint} from "./featured-prints";
import {assertWildsPrivateMessagePublished} from "../play/wilds-messenger-delivery";
import styles from "./WildzPrintGallery.module.css";

function DisplayPrint({piece,username,owner}:{piece:WildzPrintPreview;username:string;owner?:string}){
  const [open,setOpen]=useState(false),[amount,setAmount]=useState("");
  const [status,setStatus]=useState(""),[busy,setBusy]=useState(false),[sent,setSent]=useState(false);
  const intent=useRef<{price:string;id:string}>(undefined);
  async function offer(){
    if(busy || sent)return;
    const peer=parseWildzPlayerCoordinate(username)?.profileHandle;
    if(!peer)return;
    const match=/^(\d{1,8})(?:\.(\d{1,2}))?$/.exec(amount.trim());
    if(!match)return setStatus("Enter a price in dollars and cents.");
    const price=String(Number(match[1])*100+Number((match[2]??"").padEnd(2,"0")));
    if(price==="0" || Number(price)>1_000_000_000)return setStatus("Choose an amount between $0.01 and $10,000,000.");
    if(intent.current?.price!==price)intent.current={price,id:"market:offer:"+crypto.randomUUID()};
    setBusy(true);setStatus("");
    try{
      const response=await fetch("/api/wilds/messages/thread",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},
        body:JSON.stringify({action:"print-offer",peer:{id:peer,handle:peer},priceUsdCents:price,offerId:intent.current.id,
          digest:piece.digest,title:piece.title})});
      const result=await response.json();
      if(!response.ok || !result.ok)throw Error();
      assertWildsPrivateMessagePublished(result.publication);
      setSent(true);setStatus("Offer sent. Follow the conversation in Messages.");
    }catch{setStatus("Delivery unconfirmed. Sign in to Wildz and retry this offer.");}
    finally{setBusy(false);}
  }
  return <article>
    <Image unoptimized src={piece.image} width={416} height={416} alt={piece.title}/>
    <strong>{piece.title}</strong>
    {owner?<button type="button" disabled={busy} onClick={()=>{
      setBusy(true);
      void changeFeaturedPrint(owner,piece.digest).catch(()=>{setBusy(false);setStatus("Couldn’t update your gallery.");});
    }}>Remove from profile</button>:!open?<button type="button" onClick={()=>setOpen(true)}>Make an offer</button>:
    !sent && <form onSubmit={event=>{event.preventDefault();void offer();}}>
      <small>For one signed print. Your offer goes to {username} in Messages. No payment is taken.</small>
      <label>USD <input inputMode="decimal" value={amount} placeholder="0.00" maxLength={11} disabled={busy}
        aria-label="Offer in dollars" onChange={e=>setAmount(e.target.value)}/></label>
      <button disabled={busy || !amount.trim()}>{busy?"Sending…":"Send offer"}</button>
      <button type="button" disabled={busy} onClick={()=>{setOpen(false);setStatus("");}}>Cancel</button>
    </form>}
    {status && <small role="status">{status}</small>}
  </article>;
}
export function WildzPrintGallery({prints,username,owner}:{prints:WildzPrintPreview[];username:string;owner?:string}){
  return <section className={styles.gallery} aria-label="Field prints">
    <h3>Field prints</h3>
    <div>{prints.map(piece=><DisplayPrint key={username+piece.digest} username={username} piece={piece} owner={owner}/>)}</div>
  </section>;
}

