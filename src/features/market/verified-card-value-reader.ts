import { receizKaiNow } from "@receiz/sdk";
import type { PortableCardAsset } from "../play/portable-card";
import type { WildzMarketValueRead } from "./wildz-market-value";
import { createWildzMarketValueBrowserPortV129 } from "./wildz-market-value-browser-v129";

// Continue a standalone card's local valuation while the route or collection
// is pending. The same pulse needs neither another worker nor a card read.
export function createCardValueReader(asset:PortableCardAsset, onValue:(read:WildzMarketValueRead)=>void, initial?:WildzMarketValueRead) {
  const port=createWildzMarketValueBrowserPortV129({card:id=>id===asset.id?asset:null,artwork:false});
  let generation=0;
  return {
    async readValue(id:string) {
      if(initial?.status==="ready"&&id===asset.id&&initial.value.assetId===id&&initial.value.proofDigest===asset.proof.digest
        &&BigInt(initial.value.valuationKaiUPulse)/1_000_000n===BigInt(receizKaiNow().uPulse)/1_000_000n)return initial;
      const active=generation;
      const result=await port.read(id);
      if(generation===active&&result.status==="ready")onValue(result);
      return result;
    },
    release(){generation++;port.release?.();}
  };
}
