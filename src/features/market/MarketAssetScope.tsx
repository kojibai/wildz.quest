"use client";

import { useState, type ComponentProps, type ReactNode } from "react";
import { MarketAssetContext } from "./market-asset-context";
import { StandaloneLink } from "../play/WildsCardPage";
import { WildzMarketAssetInsights, WildzMarketTradeHistory } from "./WildzMarketInsights";
import { wildzMarketValueBadge, type WildzMarketValueRead } from "./wildz-market-value";
import type { ChartMovement } from "./WildzValueChart";

type Props = Pick<ComponentProps<typeof WildzMarketAssetInsights>,
  "assetId"|"proofDigest"|"service"|"ask"|"sales"|"transfers"|"initialValue"|"hideTrades"|"readDetails"> & {
    initialMovement?: ChartMovement;
    qr?: string;
    children: ReactNode;
  };

// One chart owns the pulse subscription for the open detail. Its top badge
// and the outgoing link follow that same read, never a separate valuation.
export function MarketAssetScope({ children, initialMovement, qr, ...props }: Props) {
  const {assetId,proofDigest,sales,transfers,initialValue,hideTrades}=props;
  const [current,setCurrent]=useState<ChartMovement>();
  const [live,setLive]=useState<WildzMarketValueRead>();
  const movement=current?.period==="Recent" && initialMovement ? initialMovement : current ?? initialMovement;
  const read=live??initialValue;
  const estimate=read?.status==="ready" && read.value.assetId===assetId && read.value.proofDigest===proofDigest ? read : undefined;
  return <MarketAssetContext.Provider value={{
    assetId,digest:proofDigest,movement,
    badge:estimate && wildzMarketValueBadge(estimate.value),
    chart:asset=><WildzMarketAssetInsights {...props} asset={asset} hideTrades initialPeriod={initialMovement?.period}
      initialUnit={initialMovement?.unit} onValue={setLive} onMovement={setCurrent}/>,
    history:!hideTrades&&<WildzMarketTradeHistory assetId={assetId} sales={sales} transfers={transfers}/>,
    standalone:(asset,href)=><StandaloneLink href={href} asset={asset} estimate={estimate} movement={movement} qr={qr}/>
  }}>{children}</MarketAssetContext.Provider>;
}
