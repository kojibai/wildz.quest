"use client";

import { useEffect, useState } from "react";
import { formatWildsUsdCents } from "../play/wallet/wilds-wallet-format";
import type { WildzMarketServiceV128 } from "./wildz-market-service-v128";
import { housePrices, marketPriceInput } from "./wildz-house-pricing";
import { watchValuePulses } from "./visible-value-pulses";
import styles from "./WildzMarketSheet.module.css";

/** A suggestion for an already sellable house card. The input freezes on selection. */
export function HouseResalePrice({assetId,proofDigest,service,disabled,onSelect}:{
  assetId:string;proofDigest:string;service:WildzMarketServiceV128;disabled:boolean;onSelect:(value:string)=>void;
}) {
  const [price,setPrice]=useState<string>();
  useEffect(()=>{
    let closed=false, pending=false;
    const refresh=async()=>{
      if(pending||document.hidden)return;
      pending=true;
      try {
        const result=await service.readValue?.(assetId);
        if(closed)return;
        const value=result?.status==="ready"?result.value:null;
        setPrice(value?.assetId===assetId&&value.proofDigest===proofDigest&&value.valueSource==="local-card-model"
          ?housePrices(value.displayUsdCents)?.resaleCents:undefined);
      } catch {if(!closed)setPrice(undefined);}
      finally {pending=false;}
    };
    void refresh();
    const stop=watchValuePulses(refresh);
    return ()=>{closed=true;stop();};
  },[assetId,proofDigest,service]);
  return price?<button className={styles.activityLink} type="button" disabled={disabled} onClick={()=>onSelect(marketPriceInput(price))}>
    Use current estimate · 100% <strong>{formatWildsUsdCents(price)}</strong>
  </button>:null;
}
