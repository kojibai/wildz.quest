import type { PortableCardAsset } from "../play/portable-card";
import type { WildzMarketValueRead, WildzMarketValuePort } from "./wildz-market-value";

// Continue a standalone card's local valuation while the route or collection
// is pending. The same pulse needs neither another worker nor a card read.
export function createCardValueReader(asset:PortableCardAsset, onValue:(read:WildzMarketValueRead)=>void, initial?:WildzMarketValueRead) {
  let port:WildzMarketValuePort|undefined;
  let generation=0;
  async function readValue(id:string, details=false) {
      const active=generation;
      const {availableWildzKai,createWildzMarketValueBrowserPortV129}=await import("../../lib/receiz/wildz-local-card-resolver-browser");
      if(active!==generation)return {status:"unavailable" as const,message:"Value reading closed."};
      const live = availableWildzKai();
      if(initial?.status==="ready"&&(!details||!initial.value.detailsDeferred)&&id===asset.id&&initial.value.assetId===id&&initial.value.proofDigest===asset.proof.digest
        &&(!live || BigInt(initial.value.valuationKaiUPulse)/1_000_000n===BigInt(live.pulse)))return initial;
      port??=createWildzMarketValueBrowserPortV129({card:id=>id===asset.id?asset:null,artwork:false});
      const result=await port.read(id);
      if(generation===active&&result.status==="ready")onValue(result);
      return result;
  }
  return {
    readValue,
    readDetails:()=>readValue(asset.id,true),
    release(){generation++;port?.release?.();}
  };
}
