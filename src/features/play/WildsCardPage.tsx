"use client";

import Link from "next/link";
import Image from "next/image";
import QRCode from "qrcode";
import { Suspense, use, useEffect, useState } from "react";
import { WildzMarketAssetInsights } from "../market/WildzMarketInsights";
import { createWildzMarketValueBrowserPortV129 } from "../market/wildz-market-value-browser-v129";
import { WildzCardDetail } from "../market/WildzCardDetail";
import styles from "../market/WildzMarketSheet.module.css";
import { WILDZ_PRODUCT } from "@/lib/wildz/product";
import type { PortableCardAsset } from "./portable-card";
import { WildsCardScene } from "./WildsCardScene";
import { parsePublicWildsCardRecord, type PublicWildsCardRecord } from "./public-card-record";

type PublicRead = PublicWildsCardRecord | null | Promise<PublicWildsCardRecord | null>;
type CardRequest = {assetId: string; profileHandle?: string; initialRecord?: PublicRead};

export function WildsCardPage(request: CardRequest) {
  return <CardSource key={JSON.stringify([request.assetId,request.profileHandle])} {...request}/>;
}

function CardSource({assetId, profileHandle, initialRecord = null}: CardRequest) {
  const [held, setHeld] = useState<PortableCardAsset | null>(null);
  const [fallback, setFallback] = useState<PublicWildsCardRecord | null | undefined>();
  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        // A verified card already held by this browser is stronger and fresher
        // truth than an eventually consistent public projection.
        const localAsset = await import("@/lib/receiz/wildz-local-card-resolver")
          .then(({resolveLocalWildzCard}) => resolveLocalWildzCard(assetId)).catch(() => null);
        if (controller.signal.aborted) return;
        if (localAsset) {
          setHeld(localAsset);
          return;
        }
        const serverAsset = await initialRecord;
        if (serverAsset) return;
        if (controller.signal.aborted) return;
        const response = await fetch(`/api/cards/${encodeURIComponent(assetId)}` +
          (profileHandle ? `?profile=${encodeURIComponent(profileHandle)}` : ""),
          { signal: controller.signal, cache: "no-store", credentials: "omit" });
        const result = response.ok ? await response.json() : null;
        if (controller.signal.aborted) return;
        const record = result?.ok === true ? parsePublicWildsCardRecord(result.record) : null;
        setFallback(record?.assetId === assetId ? record : null);
      } catch {
        if (!controller.signal.aborted) setFallback(null);
      }
    })();
    return () => controller.abort();
  }, [assetId, initialRecord, profileHandle]);

  // Only the public view suspends. Its request can supply a matching QR
  // later, without replacing or delaying a held card.
  if (held) return <CardView assetId={assetId} asset={held} publication={initialRecord} held/>;
  return <Suspense fallback={<CardView assetId={assetId} loading/>}>
    <PublishedView assetId={assetId} publication={fallback === undefined ? initialRecord : fallback} pending={fallback === undefined}/>
  </Suspense>;
}

function PublishedView({assetId, publication, pending}: {assetId: string; publication: PublicRead; pending: boolean}) {
  const initialRecord = publication && "then" in publication ? use(publication) : publication;
  const asset = initialRecord?.assetId === assetId ? initialRecord.asset : null;
  return <CardView assetId={assetId} asset={asset} publication={initialRecord} loading={!asset && pending}/>;
}

function CardView({assetId, asset, held, publication = null, loading}: {
  assetId: string; asset?: PortableCardAsset | null; held?: boolean; publication?: PublicRead; loading?: boolean;
}) {
  const [published, setPublished] = useState<PublicWildsCardRecord | null>(null);
  useEffect(() => {
    let active = true;
    void Promise.resolve(publication).then(record => { if (active) setPublished(record); });
    return () => { active = false; };
  }, [publication]);
  const url = asset && published?.assetId === asset.id && published.asset.proof.digest === asset.proof.digest
    ? published.sourceUrl : "";
  const [qr, setQr] = useState("");
  useEffect(() => {
    let active = true;
    setQr("");
    if (url) void QRCode.toDataURL(url, { errorCorrectionLevel: "M", margin: 4, width: 160 })
      .then(value => { if (active) setQr(value); }, () => undefined);
    return () => { active = false; };
  }, [url]);
  const navigation = <>
    <Link className="wilds-card-home" href="/#play">← Back to Wildz</Link>
    <Link className={styles.cardRoute} href={`/market?card=${encodeURIComponent(assetId)}`}>Open in Market →</Link>
  </>;
  return <main className={`${styles.sheet} ${styles.standalone}`}>
    <div className={styles.cardContent}>
      {asset ? <><WildzCardDetail asset={asset} label="Creature details" navigation={navigation}
        kind={`${asset.manifest.rarity} · Stage ${asset.manifest.stage}`} title={asset.manifest.name}
        media={<div className={styles.cardPreview} data-full>
          <WildsCardScene asset={asset} origin={WILDZ_PRODUCT.origin} qr={url ? qr : ""} tapToFlip interactive/>
        </div>}>
        <div className={styles.reading}>
          {held && <Link href={`/?card=${encodeURIComponent(assetId)}#play`}>View in Vault</Link>}
          {qr && url && <Link aria-label="Open this standalone card page" className={styles.shareQr} href={url}>
            <Image alt="QR code for this standalone card page" height={96} src={qr} unoptimized width={96} />Public card link</Link>}
        </div>
      </WildzCardDetail><StandaloneInsights key={asset.proof.digest} asset={asset}/></> : <>
        <div className={styles.detailNav}>{navigation}</div>
        <div className="wilds-card-missing" role="status"><strong>{loading ? "Opening card…" : "Card unavailable here"}</strong>
          <p>{loading ? "Checking this device and the public card." : "This device has no verified copy and the public revision could not be loaded."}</p></div>
      </>}
    </div>
  </main>;
}

function StandaloneInsights({asset}: {asset: PortableCardAsset}) {
  const [reader] = useState(() => {
    const local = createWildzMarketValueBrowserPortV129({card:id=>id===asset.id?asset:null, artwork:false});
    return {readValue:local.read, release:local.release};
  });
  useEffect(() => () => reader.release?.(), [reader]);
  return <WildzMarketAssetInsights asset={asset} assetId={asset.id} proofDigest={asset.proof.digest} service={reader} sales={[]} transfers={[]}/>;
}
