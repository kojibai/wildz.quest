"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { WILDZ_PRODUCT } from "../../lib/wildz/product";
import { WildsCardScene } from "../play/WildsCardScene";
import type { PortableCardAsset } from "../play/portable-card";
import { useEffect, useMemo, useRef } from "react";
import { createCardValueReader } from "./verified-card-value-reader";
import type { ChartMovement } from "./WildzValueChart";
import { CardValue } from "./WildzMarketCardValue";
import { MarketAssetScope } from "./MarketAssetScope";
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
  const reader=useMemo(()=>createCardValueReader(asset,()=>{},estimate),[asset,estimate]);
  useEffect(()=>()=>reader.release(),[reader]);
  const read=estimate;
  const value=read?.status==="ready"&&read.value.assetId===asset.id&&read.value.proofDigest===asset.proof.digest
    ?wildzMarketValueBadge(read.value):undefined;
  return <div ref={chart}><MarketAssetScope assetId={asset.id} proofDigest={asset.proof.digest} initialValue={estimate}
    initialMovement={initialMovement} service={reader} readDetails={reader.readDetails} qr={qr} sales={[]} transfers={[]} hideTrades>
    <WildzCardDetail label="Creature details" asset={asset} kind={asset.manifest.rarity} title={asset.manifest.name}
    share={{assetId:asset.id,ownerHandle:"",proofDigest:asset.proof.digest}}
    navigation={<>{onBack?<button type="button" className={styles.backLink} onClick={onBack}>{back}</button>
      :<Link className={styles.backLink} prefetch={false} href="/market">{back}</Link>}
      <CardValue compact card={{assetId:asset.id,title:asset.manifest.name,proofDigest:asset.proof.digest,value}}
        onChart={()=>{const panel=chart.current?.querySelector<HTMLElement>('[aria-label="Live proof value"]');panel?.scrollIntoView({block:"start"});panel?.focus({preventScroll:true});}}/>
    </>}
    media={<div className={styles.cardPreview} data-full>
      <WildsCardScene asset={asset} origin={WILDZ_PRODUCT.origin} qr={qr} tapToFlip interactive deferBack/>
    </div>}>
    <p className={styles.seller} role="status">{status==="ready"?"This card isn’t in the current Market results.":status==="unavailable"?"Listing availability could not refresh.":"Checking current listings…"}</p>
  </WildzCardDetail>
  </MarketAssetScope></div>;
}
