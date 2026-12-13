"use client";

import { useContext, useRef, useState, useMemo, useCallback, type ReactNode, type Ref } from "react";
import type { PortableCardAsset } from "../play/portable-card";
import { currentCreatureHistoryProjection } from "../play/living-card-proof";
import { isLivingCardAsset } from "../play/living-card-types";
import Link from "next/link";
import { parseWildzPlayerCoordinate } from "../../lib/receiz/wildz-player-coordinate";
import { MarketAssetContext } from "./market-asset-context";
import { StandaloneCardProof } from "../play/StandaloneCardProof";
import layout from "../play/StandaloneCard.module.css";
import styles from "./WildzMarketSheet.module.css";

/** The same full card, title and reading order in the gallery, listing and public link.
 * Only Market supplies a live offer or a purchase review. */
export function WildzCardDetail({ label, navigation, media, kind, title, heading, children, share, asset, onAsset, showcase, proof, onMarket }: {
  onMarket?(event:{preventDefault():void}): void;
  showcase?(media: ReactNode): ReactNode;
  proof?: ReactNode;
  label: string;
  navigation: ReactNode;
  media: ReactNode | ((onRead: (asset: PortableCardAsset) => void) => ReactNode);
  asset?: PortableCardAsset;
  onAsset?(asset: PortableCardAsset): void;
  kind: string;
  title: string;
  heading?: Ref<HTMLHeadingElement>;
  children: ReactNode;
  share?: { asset?: PortableCardAsset; assetId: string; ownerHandle: string; proofDigest?: string; artworkOwnerHandle?: string };
}) {
  const [read, setRead] = useState<PortableCardAsset | null>(null);
  const receive = useCallback((loaded: PortableCardAsset) => {
    setRead(loaded);
    onAsset?.(loaded);
  }, [onAsset]);
  const candidate = share?.asset ?? read;
  const complete = asset ?? (candidate && candidate.id === share?.assetId && candidate.proof.digest === share.proofDigest ? candidate : null);
  const handle = share && parseWildzPlayerCoordinate(share.ownerHandle || share.artworkOwnerHandle || "")?.actorId;
  const market = useContext(MarketAssetContext);
  const trading = useRef<HTMLElement>(null);
  const href = share ? `${handle ? `/u/${handle}` : ""}/cards/${encodeURIComponent(share.assetId)}` : "";
  if (market && market.assetId === share?.assetId) {
    const card = complete?.proof.digest === market.digest ? complete : undefined;
    const manifest = card?.manifest;
    return <section className={styles.marketAsset} aria-label={label}>
      <div className={styles.detailNav}>{navigation}</div>
      <header className={styles.assetTitle}>
        <div className={layout.identity}>
          {manifest&&<div><span data-rarity={manifest.rarity}>{manifest.rarity}</span>{manifest.cardNumber} · 1/1</div>}
          <h2 tabIndex={heading ? -1 : undefined} ref={heading}>{manifest?.name ?? title}</h2>
          <p>{manifest ? <>{manifest.species} · Stage {manifest.stage} · {manifest.foil}</> : kind}</p>
        </div>
        {card ? market.standalone(card,href) : <Link className={styles.cardRoute} href={href}>Open standalone card ↗</Link>}
      </header>
      <div className={styles.showcase}>
        <div className={layout.stage}>{typeof media === "function" ? media(receive) : media}</div>
        {market.chart(card)}
      </div>
      <div className={styles.assetPanels}>
        <section className={styles.tradePanel} ref={trading} tabIndex={-1} aria-label="Market availability">
          <h3>{kind}</h3>
          {children}
        </section>
        {card && <CardReading key={card.proof.digest} asset={card} proof={<StandaloneCardProof asset={card}/>}
          onTrade={()=>{trading.current?.scrollIntoView({block:"nearest"});trading.current?.focus({preventScroll:true});}}/>}
      </div>
      {market.history}
    </section>;
  }
  return <section className={styles.detail} aria-label={label}>
    <div className={styles.detailNav}>{navigation}</div>
    {showcase && complete ? <>
      {showcase(typeof media === "function" ? media(receive) : media)}
      <CardReading key={complete.proof.digest} asset={complete} proof={proof} onMarket={onMarket}/>
      {children}
    </> : <div className={styles.detailLayout}>
      <div className={styles.detailMedia}>{typeof media === "function" ? media(receive) : media}</div>
      <div className={styles.detailBody}>
        <span className={styles.kindLabel}>{kind}</span>
        <h2 tabIndex={heading ? -1 : undefined} ref={heading}>{title}</h2>
        {share && children}
        {complete && <CardReading key={complete.id} asset={complete} />}
        {!share && children}
        {share && <Link prefetch={false} className={styles.cardRoute}
          href={href}>Open standalone card ↗</Link>}
      </div>
    </div>}
  </section>;
}

function CardReading({asset,proof,onMarket,onTrade}: {onTrade?():void;asset: PortableCardAsset;proof?:ReactNode;onMarket?(event:{preventDefault():void}):void}) {
  const [tab, setTab] = useState<"Overview" | "Proof" | "Lineage" | "Offers">("Overview");
  const growth = isLivingCardAsset(asset) ? currentCreatureHistoryProjection(asset) : null;
  const detail = useMemo(() => {
    if (tab === "Proof") return `${asset.proof.kind} · ${asset.proof.digest}`;
    if (tab === "Lineage") return asset.manifest.lineage.parentAssetIds?.length ? `Fusion child of ${asset.manifest.lineage.parentAssetIds.join(" + ")}` : asset.manifest.lineage.previousAssetId ? `Evolved from ${asset.manifest.lineage.previousAssetId}` : "Original capture seal";
    if (tab === "Offers") return "Market shows available listings and offer options. You approve any payment separately.";
    const level = growth ? `Level ${growth.level} · ${growth.level === 10 ? `Ascension ${growth.ascensionRank}` : `${growth.xp}/100 XP`} · ` : "";
    return `${asset.manifest.species} · ${level}Stage ${asset.manifest.stage} · Potential ${asset.manifest.variant.traits.potential} · ${asset.manifest.rarity}`;
  }, [asset, tab, growth]);

  return <section className={styles.reading} aria-label="Card details and transactions">
          <div className="wilds-card-dock-tabs">{(["Overview", "Proof", "Lineage", "Offers"] as const).map(item =>
            <button aria-pressed={tab === item} key={item} onClick={() => setTab(item)} type="button">{item}</button>)}</div>
          {tab==="Proof"&&proof ? proof : <>
          <p>{detail}</p>
          {tab==="Offers"&&onTrade&&<button type="button" onClick={onTrade}>View market availability ↑</button>}
          {tab==="Offers"&&proof&&!onTrade&&<Link prefetch={true} onNavigate={onMarket} href={`/market?card=${encodeURIComponent(asset.id)}`}>View in Market →</Link>}
          {tab==="Lineage"&&proof&&<dl className={styles.detailFacts}>
            <div><dt>Root card</dt><dd>{asset.manifest.lineage.rootAssetId}</dd></div>
            <div><dt>Captured</dt><dd>{asset.manifest.capturedAt}</dd></div>
            {isLivingCardAsset(asset)&&<div><dt>Children</dt><dd>{asset.manifest.lineage.childAssetIds.length}</dd></div>}
          </dl>}
          {tab === "Overview" && <dl className={styles.detailFacts}>
            {Object.entries(asset.manifest.stats).map(([key,value]) => <div key={key}><dt>{key}</dt><dd>{key === "bond" && growth ? growth.bond : value}</dd></div>)}
          </dl>}
          </>}
  </section>;
}
