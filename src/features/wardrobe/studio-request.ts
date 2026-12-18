import {heldWildzAuthorizationDigest} from "../../lib/receiz/wildz-identity-authorization-artifact";
import {authorizeWildsWalletReadWithIdentity} from "../play/wallet/wilds-wallet-read-authorization";
import type {StudioCart} from "./primary";
import {watchPaidStyles} from "./restore-studio";

type Action = "quote" | "portrait" | "lock" | "deliver" | "release";
class InterruptedDelivery extends Error {}

// Transport only. Keep completed bytes for this transfer across network retries.
// retainPurchase independently opens every original before changing Owned.
async function readOutfit(response:Response,ids:string[],parts:Map<string,unknown>,progress?:RequestOptions["onProgress"]) {
  const interrupted=()=>new InterruptedDelivery("Payment verified. Resume this delivery without paying again.");
  const reader=response.body?.getReader();
  if(!reader)throw interrupted();
  const decoder=new TextDecoder();
  let tail="";
  try {
    for(;;){
      const {done,value}=await reader.read().catch(()=>{throw interrupted();});
      if(done)break;
      const lines=(tail+decoder.decode(value,{stream:true})).split("\n");
      tail=lines.pop()!;
      if(tail.length>1_400_000)throw Error("Invalid Studio delivery size.");
      for(const line of lines){
        if(!line)continue;
        if(line.length>1_400_000)throw Error("Invalid Studio delivery size.");
        const row=JSON.parse(line);
        if(row.code==="STUDIO_DELIVERY_INTERRUPTED")throw interrupted();
        if(row.error)throw Error(row.error);
        if(!ids.includes(row.id)||parts.has(row.id)||!row.original)throw Error("Unexpected Studio edition.");
        parts.set(row.id,row.original);
        progress?.(parts.size,row.original);
      }
    }
    if(tail || parts.size!==ids.length)throw interrupted();
    return {originals:ids.map(id=>parts.get(id))};
  } finally {
    void reader.cancel().catch(()=>{});
  }
}

// Pause only after an interrupted delivery. Give a disconnected phone time
// to reconnect without issuing requests while it is offline.
async function backoff(ms:number){
  await new Promise(resolve=>setTimeout(resolve,ms));
  if(typeof window==="undefined" || navigator.onLine!==false)return;
  await new Promise<void>(resolve=>{
    const finish=()=>{clearTimeout(timer);window.removeEventListener("online",finish);resolve();};
    const timer=setTimeout(finish,15_000);
    window.addEventListener("online",finish,{once:true});
  });
}

type RequestOptions={
  quoteSignal?:AbortSignal;
  checkCurrent?:()=>void; onRefresh?:()=>void; onRefreshed?:()=>void;
  onPaid?:(transferId:string)=>void; onProgress?:(count:number,original:unknown)=>void;
  resumeDelivery?:()=>Promise<boolean>; fetcher?:typeof fetch;
  authorize?:(key:string)=>Promise<boolean>; watch?:typeof watchPaidStyles;
};
export async function studioRequest(owner:string,keyId:string,cart:StudioCart,action:Action,extra:object={},options:RequestOptions={}) {
  if(action!=="deliver" || !cart.ids.length || (!options.watch && typeof window==="undefined"))
    return send(owner,keyId,cart,action,extra,options,action==="quote"?options.quoteSignal:undefined);
  const controller=new AbortController();
  const {signal}=controller;
  const parts=new Map<string,unknown>();
  let recovered!:(result:{originals:unknown})=>void;
  const restored=new Promise<{originals:unknown}>(resolve=>{recovered=resolve;});
  const stream=send(owner,keyId,cart,action,extra,{
    ...options,
    checkCurrent:()=>{signal.throwIfAborted();options.checkCurrent?.();},
    onPaid:transferId=>{
      options.onPaid?.(transferId);
      (options.watch??watchPaidStyles)(keyId,owner,cart.ids,signal,originals=>recovered({originals}),parts);
    }
  },signal,parts);
  try{
    return await Promise.race([stream,restored]);
  }finally{
    // Whichever transport completes first, stop its sibling before custody.
    controller.abort();
  }
}

async function send(owner:string,keyId:string,cart:StudioCart,action:Action,extra:object,options:RequestOptions,stop?:AbortSignal,parts=new Map<string,unknown>()) {
  const payload={owner,keyId,cart,action,...extra};
  const outfit=action==="deliver" && cart.ids.length>1;
  let verifiedTransfer:string|undefined;
  const read=async()=>{
    const artifactDigest=action==="quote"?await heldWildzAuthorizationDigest(keyId):undefined;
    const remaining=outfit?cart.ids.filter(id=>!parts.has(id)):undefined;
    const body=JSON.stringify({...payload,artifactDigest,remaining});
    options.checkCurrent?.();
    const deadline=AbortSignal.timeout(outfit?110_000:action==="deliver"?30_000:12_000);
    const signal=stop?AbortSignal.any([stop,deadline]):deadline;
    try {
      const response=await (options.fetcher??fetch)("/api/wilds/wardrobe/purchase",{
        method:"POST",credentials:"same-origin",redirect:"error",headers:{"content-type":"application/json"},
        cache:"no-store",body,signal
      }).catch(error=>{
        if(action==="deliver" && (error instanceof TypeError || signal.aborted))
          throw new InterruptedDelivery("Connection interrupted. Use Check order to resume without paying again.");
        throw error;
      });
      if(action==="deliver" && [408,502,503,504].includes(response.status))
        throw new InterruptedDelivery("Delivery interrupted. Check this same order without paying again.");
      const transferId=response.headers.get("x-wildz-studio-transfer");
      if(action==="deliver" && response.ok && transferId){
        options.checkCurrent?.();
        if(verifiedTransfer && verifiedTransfer!==transferId)throw Error("The transfer changed. Keep the original order.");
        if(!verifiedTransfer)options.onPaid?.(transferId);
        verifiedTransfer=transferId;
        if(outfit && response.headers.get("content-type")?.startsWith("application/x-ndjson")){
          const data=await readOutfit(response,cart.ids,parts,options.onProgress);
          return {response,data};
        }
      }
      const data=await response.json().catch(()=>{
        if(action==="deliver" && response.ok)throw new InterruptedDelivery("The delivery response was interrupted. Check this same order without paying again.");
        if(signal.aborted)throw signal.reason;
        throw Error(action==="deliver" ? "The delivery response was interrupted. Check this same order without paying again." :
          action==="quote" ? "Wallet review was interrupted. No payment was sent." : "The Studio response was interrupted. Try again.");
      });
      if(action==="deliver" && response.ok && data?.code==="STUDIO_DELIVERY_INTERRUPTED")
        throw new InterruptedDelivery(data.error);
      if(response.ok && verifiedTransfer && (!transferId || data?.review))
        throw Error("Payment verified. Keep the original order without paying again.");
      if(response.ok && data?.error)throw Error(data.error);
      return {response,data};
    } catch(error) {
      if(error instanceof InterruptedDelivery)throw error;
      if(!signal.aborted)throw error;
      throw Error(action==="quote"?"Wallet review timed out. No payment was sent. Try Review payment again.":
        action==="portrait"?"Premium check timed out. Try again.":
        "Your order is saved. Use Check order to continue with the same payment reference.");
    }
  };
  // Only the mounted buyer's saved order may resume idempotent fulfillment.
  // Never retry a payment, a validation failure or a rejected original.
  let retries=0;
  const request=async()=>{
    for(;;){
      try{return await read();}
      catch(error){
        if(action!=="deliver" || !options.resumeDelivery || !(error instanceof InterruptedDelivery) || retries>=2)throw error;
        options.checkCurrent?.();
        await backoff(retries++===0?400:1600);
        options.checkCurrent?.();
        if((typeof navigator!=="undefined" && navigator.onLine===false) || !await options.resumeDelivery())throw error;
      }
    }
  };
  let result=await request();
  if(result.response.status===401 && result.data?.code==="STUDIO_WALLET_SESSION_REQUIRED" &&
    (action==="quote" || action==="deliver" || action==="portrait")){
    options.checkCurrent?.();
    options.onRefresh?.();
    if(!await (options.authorize??authorizeWildsWalletReadWithIdentity)(keyId))throw Error("Reconnect your wallet to continue.");
    options.checkCurrent?.();
    options.onRefreshed?.();
    result=await request();
  }
  if(!result.response.ok)throw Error(result.data?.error||"Check the original order again.");
  return result.data;
}
