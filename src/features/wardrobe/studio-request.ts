import {heldWildzAuthorizationDigest} from "../../lib/receiz/wildz-identity-authorization-artifact";
import {authorizeWildsWalletReadWithIdentity} from "../play/wallet/wilds-wallet-read-authorization";
import type {StudioCart} from "./primary";

type Action = "quote" | "portrait" | "lock" | "deliver" | "release";
class InterruptedDelivery extends Error {}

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

export async function studioRequest(owner:string,keyId:string,cart:StudioCart,action:Action,extra:object={},
  options:{checkCurrent?:()=>void; onRefresh?:()=>void; onPaid?:(transferId:string)=>void; resumeDelivery?:()=>Promise<boolean>; fetcher?:typeof fetch; authorize?:(key:string)=>Promise<boolean>}={}) {
  const payload={owner,keyId,cart,action,...extra};
  let verifiedTransfer:string|undefined;
  const read=async()=>{
    const artifactDigest=action==="quote"?await heldWildzAuthorizationDigest(keyId):undefined;
    const body=JSON.stringify({...payload,artifactDigest});
    options.checkCurrent?.();
    const signal=AbortSignal.timeout(action==="deliver"?30_000:12_000);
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
    result=await request();
  }
  if(!result.response.ok)throw Error(result.data?.error||"Check the original order again.");
  return result.data;
}
