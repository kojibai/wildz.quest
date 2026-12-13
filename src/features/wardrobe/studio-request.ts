import {authorizeWildsWalletReadWithIdentity} from "../play/wallet/wilds-wallet-read-authorization";
import type {StudioCart} from "./primary";

type Action = "quote" | "portrait" | "lock" | "deliver" | "release";

export async function studioRequest(owner:string,keyId:string,cart:StudioCart,action:Action,extra:object={},
  options:{checkCurrent?:()=>void; onRefresh?:()=>void; fetcher?:typeof fetch; authorize?:(key:string)=>Promise<boolean>}={}) {
  const body=JSON.stringify({owner,keyId,cart,action,...extra});
  const read=async()=>{
    options.checkCurrent?.();
    const signal=AbortSignal.timeout(action==="deliver"?30_000:12_000);
    try {
      const response=await (options.fetcher??fetch)("/api/wilds/wardrobe/purchase",{
        method:"POST",credentials:"same-origin",redirect:"error",headers:{"content-type":"application/json"},
        cache:"no-store",body,signal
      });
      return {response,data:await response.json()};
    } catch(error) {
      if(!signal.aborted)throw error;
      throw Error(action==="quote"?"Wallet review timed out. No payment was sent. Try Review payment again.":
        action==="portrait"?"Premium check timed out. Try again.":
        "Your order is saved. Use Check order to continue with the same payment reference.");
    }
  };
  // Reuse the server-verified session. Never replay a transfer, reservation
  // or release, or infer an expired session from a transport failure.
  let result=await read();
  if(result.response.status===401 && result.data?.code==="STUDIO_WALLET_SESSION_REQUIRED" &&
    (action==="quote" || action==="deliver" || action==="portrait")){
    options.checkCurrent?.();
    options.onRefresh?.();
    if(!await (options.authorize??authorizeWildsWalletReadWithIdentity)(keyId))throw Error("Reconnect your wallet to continue.");
    result=await read();
  }
  if(!result.response.ok)throw Error(result.data?.error||"Check the original order again.");
  return result.data;
}
