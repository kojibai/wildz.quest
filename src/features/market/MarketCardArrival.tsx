"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { WILDZ_PRODUCT } from "../../lib/wildz/product";
import { WildsCardScene } from "../play/WildsCardScene";
import type { PortableCardAsset } from "../play/portable-card";
import { useEffect, useMemo, useRef, useState } from "react";
import { createCardValueReader } from "./verified-card-value-reader";
import type { ChartMovement } from "./WildzValueChart";
import { CardValue } from "./WildzMarketCardValue";
import { WildzMarketAssetInsights } from "./WildzMarketInsights";
import { wildzMarketValueBadge, type WildzMarketValueRead } from "./wildz-market-value";
import { WildzCardDetail } from "./WildzCardDetail";
import styles from "./WildzMarketSheet.module.css";

// Shared between an in-flight client transition and a mounted Market while
// its live snapshot resolves. This view has no sale or offer authority.
export function MarketCardArrival({asset,qr="",status,onBack,estimate,initialMovement}:{
  initialMovement?:ChartMovement;
  asset:PortableCardAsset;estimate?:WildzMarketValueRead;qr?:string;status?:string;onBack?():void;
}) {
  const back=<><ArrowLeft size={19}/>Back to listings</>;
  const chart=useRef<HTMLDivElement>(null);
  const [live,setLive]=useState<WildzMarketValueRead>();
  const reader=useMemo(()=>createCardValueReader(asset,setLive,estimate),[asset,estimate]);
  useEffect(()=>()=>reader.release(),[reader]);
  const [current,setCurrent]=useState<ChartMovement>();
  const movement=current?.period==="Recent"&&initialMovement?initialMovement:current??initialMovement;
  const read=live??estimate;
  const value=read?.status==="ready"&&read.value.assetId===asset.id&&read.value.proofDigest===asset.proof.digest
    ?wildzMarketValueBadge(read.value):undefined;
  return <><WildzCardDetail label="Creature details" asset={asset} kind={asset.manifest.rarity} title={asset.manifest.name}
    navigation={<>{onBack?<button type="button" className={styles.backLink} onClick={onBack}>{back}</button>
      :<Link className={styles.backLink} prefetch={false} href="/market">{back}</Link>}
      {value&&<CardValue compact period={movement?.period} card={{assetId:asset.id,title:asset.manifest.name,proofDigest:asset.proof.digest,value:movement?{...value,changeBps:movement.bps}:value}}
        onChart={()=>{chart.current?.scrollIntoView({block:"start"});chart.current?.focus({preventScroll:true});}}/>}
    </>}
    media={<div className={styles.cardPreview} data-full>
      <WildsCardScene asset={asset} origin={WILDZ_PRODUCT.origin} qr={qr} tapToFlip interactive deferBack/>
    </div>}>
    <p className={styles.seller} role="status">{status==="ready"?"This card isn’t in the current Market results.":status==="unavailable"?"Listing availability could not refresh.":"Checking current listings…"}</p>
  </WildzCardDetail>
    <div ref={chart} tabIndex={-1}>
      <WildzMarketAssetInsights asset={asset} assetId={asset.id} proofDigest={asset.proof.digest}
        initialValue={estimate} initialPeriod={initialMovement?.period} onMovement={setCurrent} service={reader} sales={[]} transfers={[]} hideTrades/>
    </div>
  </>;
}
