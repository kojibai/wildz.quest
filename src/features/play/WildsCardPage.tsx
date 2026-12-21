"use client";

import Link from "next/link";
import { marketForest } from "../market/wildz-market-header";
import { useLinkStatus } from "next/link";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { MarketCardArrival } from "../market/MarketCardArrival";
import Image from "next/image";
import QRCode from "qrcode";
import { ArrowUpRight, Copy, QrCode, Share2, X } from "lucide-react";
import { canonicalPublicProofJson } from "./living-card-dossier";
import { downloadCardJson, StandaloneCardProof } from "./StandaloneCardProof";
import layout from "./StandaloneCard.module.css";
import { createContext, useContext, Suspense, use, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { recallStandaloneWildzCard, carryCardToMarket, marketCardView, retainMarketCardView, type MarketView } from "./standalone-card-handoff";
import type { WildzMarketValueRead } from "../market/wildz-market-value";
import { WildzMarketAssetInsights } from "../market/WildzMarketInsights";
import { createCardValueReader } from "../market/verified-card-value-reader";
import { WildzCardDetail } from "../market/WildzCardDetail";
import styles from "../market/WildzMarketSheet.module.css";
import { WILDZ_PRODUCT } from "@/lib/wildz/product";
import type { PortableCardAsset } from "./portable-card";
import { WildsCardScene } from "./WildsCardScene";
import type { PublicWildsCardRecord } from "./public-card-record";

type PricePreview = Promise<WildzMarketValueRead|null>;
const PriceContext = createContext<PricePreview|null>(null);

export function StandaloneValueSeed({preview,children}:{preview:PricePreview;children:ReactNode}) {
  return <PriceContext.Provider value={preview}>{children}</PriceContext.Provider>;
}

type PublicRead = PublicWildsCardRecord | null | Promise<PublicWildsCardRecord | null>;
type CardRequest = {assetId: string; profileHandle?: string; initialRecord?: PublicRead};

export function WildsCardPage(request: CardRequest) {
  return <CardSource key={JSON.stringify([request.assetId,request.profileHandle])} {...request}/>;
}

function CardSource({assetId, profileHandle, initialRecord = null}: CardRequest) {
  // The Market passes only a verified public view. Still check local custody
  // independently, and never infer Vault access from the navigation itself.
  const [arrival] = useState(() => marketCardView(assetId));
  useEffect(() => arrival ? retainMarketCardView(arrival) : undefined, [arrival]);
  const [held, setHeld] = useState<PortableCardAsset | null>(null);
  const [fallback, setFallback] = useState<PublicWildsCardRecord | null | undefined>();
  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        // A verified card already held by this browser is stronger and fresher
        // truth than an eventually consistent public projection.
        const localAsset = recallStandaloneWildzCard(assetId) ?? await import("../../lib/receiz/wildz-local-card-resolver-browser")
          .then(({resolveLocalWildzCard}) => resolveLocalWildzCard(assetId)).catch(() => null);
        if (controller.signal.aborted) return;
        if (localAsset) {
          setHeld(localAsset);
          return;
        }
        const serverAsset = await initialRecord;
        if (serverAsset) return;
        if (arrival) return;
        if (controller.signal.aborted) return;
        const response = await fetch(`/api/cards/${encodeURIComponent(assetId)}` +
          (profileHandle ? `?profile=${encodeURIComponent(profileHandle)}` : ""),
          { signal: controller.signal, cache: "no-store", credentials: "omit" }).catch(() => null);
        const result = response?.ok ? await response.json().catch(() => null) : null;
        if (controller.signal.aborted) return;
        if (result?.ok !== true) {
          const record = profileHandle ? await import("../../lib/receiz/wildz-public-card-reader")
            .then(({ recoverPublishedProfileCard }) => recoverPublishedProfileCard(assetId, profileHandle, controller.signal)) : null;
          if (!controller.signal.aborted) setFallback(record);
          return;
        }
        const {parsePublicWildsCardRecord} = await import("../../lib/receiz/wildz-local-card-resolver-browser");
        if (controller.signal.aborted) return;
        const record = parsePublicWildsCardRecord(result.record);
        setFallback(record?.assetId === assetId ? record : null);
      } catch {
        if (!controller.signal.aborted) setFallback(null);
      }
    })();
    return () => controller.abort();
  }, [assetId, initialRecord, profileHandle, arrival]);

  // Only the public view suspends. Its request can supply a matching QR
  // later, without replacing or delaying a held card.
  if (held || arrival) return <CardView assetId={assetId} asset={held ?? arrival?.asset} publication={initialRecord}
    held={!!held} initial={held && held.proof.digest !== arrival?.digest ? undefined : arrival}/>;
  return <Suspense fallback={<CardView assetId={assetId} loading/>}>
    <PublishedView assetId={assetId} publication={fallback === undefined ? initialRecord : fallback} pending={fallback === undefined}/>
  </Suspense>;
}

function PublishedView({assetId, publication, pending}: {assetId: string; publication: PublicRead; pending: boolean}) {
  const initialRecord = publication && "then" in publication ? use(publication) : publication;
  const asset = initialRecord?.assetId === assetId ? initialRecord.asset : null;
  return <CardView assetId={assetId} asset={asset} publication={initialRecord} loading={!asset && pending}/>;
}

function CardView({assetId, asset, held, publication = null, loading, initial}: {
  initial?: MarketView;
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
  const [code,setCode]=useState<{url:string;data:string}>();
  useEffect(() => {
    let active = true;
    if (url) void QRCode.toDataURL(url, {errorCorrectionLevel:"M",margin:4,width:492,color:{dark:"#071b16",light:"#ffffff"}})
      .then(data=>{if(active)setCode({url,data});},()=>undefined);
    return () => { active = false; };
  }, [url]);
  const qr=code?.url===url?code.data:initial?.qr??"";
  const estimate=useRef<WildzMarketValueRead | undefined>(initial?.estimate);
  const router=useRouter();
  const movement=useRef<MarketView["movement"]>(initial?.movement);
  const [arrival,setArrival]=useState<MarketView>();
  const [openingMarket,startMarket]=useTransition();
  const marketUrl=`/market?card=${encodeURIComponent(assetId)}`;
  const enterMarket=(event:{preventDefault():void})=>{
    if(!asset)return;
    setArrival(carryCardToMarket(asset,estimate.current,qr,movement.current));
    event.preventDefault();
    startMarket(()=>router.push(marketUrl));
  };
  if(openingMarket&&asset)return <main className={styles.sheet} style={{height:"100dvh"}} aria-label="Player market">
    <div className={styles.marketScroll}>
      <div className={styles.backdrop} data-tab="browse" aria-hidden="true"><Image src={marketForest} alt="" fill unoptimized/></div>
      <div className={styles.content}>
        <header className={styles.header}>
          <Link href="/#play" className={styles.backLink} prefetch={false}>Back to world</Link>
          <div className={styles.brand}><Image src="/brand/wildz-wordmark.svg" alt="Wildz" width={320} height={64} style={{height:"auto"}}/><span>/</span><span>Market</span></div>
        </header>
        <MarketCardArrival asset={asset} estimate={arrival?.estimate} initialMovement={arrival?.movement} qr={qr}/>
      </div>
    </div>
  </main>;
  const navigation = <>
    <Link className="wilds-card-home" href="/#play">
      <Image src="/brand/wildz-wordmark.svg" width={115} height={23} alt="Back to Wildz" unoptimized/>
    </Link>
    <div className={layout.actions}>
      {url&&<ShareCard key={url} url={url} qr={qr} name={asset!.manifest.name}/>}
      <Link className={styles.cardRoute} href={marketUrl} prefetch={true} onNavigate={enterMarket}>Open in Market <ArrowUpRight size={16}/></Link>
    </div>
  </>;
  return <main className={`${styles.sheet} ${styles.standalone}`}>
    <div className={styles.cardContent}>
      {asset ? <WildzCardDetail asset={asset} label="Creature details" navigation={navigation}
        kind={asset.manifest.rarity} title={asset.manifest.name}
        proof={<StandaloneCardProof asset={asset}/>} onMarket={enterMarket}
        showcase={media=><StandaloneInsights key={`chart:${asset.proof.digest}`} asset={asset} media={media} held={held} initial={initial} estimate={estimate} movement={movement}/>}
        media={<div className={layout.stage}>
          <div className={styles.cardPreview} data-full>
            <WildsCardScene asset={asset} origin={WILDZ_PRODUCT.origin} qr={qr} tapToFlip interactive
              deferBack
              onSaveProof={async()=>downloadCardJson(asset,canonicalPublicProofJson(asset))}/>
          </div>
          {held&&<Link href={`/?card=${encodeURIComponent(assetId)}#play`} className={layout.vault} prefetch={false}>View in Vault</Link>}
        </div>}>
        <footer className={layout.footer}><span>Wildz · Creature card</span><span>{asset.manifest.cardNumber}</span></footer>
      </WildzCardDetail> : <>
        <div className={styles.detailNav}>{navigation}</div>
        <div className={layout.empty} role="status"><strong>{loading ? "Opening card…" : "Card unavailable here"}</strong>
          <p>{loading ? "Checking this device and the public card." : "This device has no verified copy and the public revision could not be loaded."}</p></div>
      </>}
    </div>
  </main>;
}

function ShareCard({url,qr,name}:{url:string;qr:string;name:string}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [status,setStatus]=useState("");
  async function copy(){
    try{await navigator.clipboard.writeText(url);setStatus("Card link copied.");}
    catch{setStatus("Select the address above to copy it.");}
  }
  return <>
    <button type="button" className={layout.share} aria-haspopup="dialog" aria-label="Share card" onClick={()=>{setStatus("");dialog.current?.showModal();}}>
      <QrCode size={18}/><span>Share</span>
    </button>
    <dialog ref={dialog} className={layout.dialog} aria-label="Share card" onClick={e=>{if(e.target===e.currentTarget)dialog.current?.close();}}>
      <div>
        <button type="button" className={layout.close} aria-label="Close sharing" onClick={()=>dialog.current?.close()}><X size={18}/></button>
        <h2>{name}</h2><p>Scan to open this card in Wildz</p>
        {qr&&<Image alt="QR code for this standalone card page" height={205} src={qr} unoptimized width={205}/>}
        <code>{url}</code>
        <div className={layout.controls}>
          <button type="button" onClick={copy}><Copy size={16}/>Copy link</button>
          {typeof navigator!=="undefined"&&navigator.share&&<button type="button" onClick={async()=>{
            try{await navigator.share({title:name+" · Wildz",url});}
            catch(error){if(!(error instanceof Error&&error.name==="AbortError"))setStatus("Use Copy link to share this card.");}
          }}><Share2 size={16}/>Share</button>}
        </div>
        <p role="status">{status}</p>
      </div>
    </dialog>
  </>;
}

type InsightProps = {initial?:MarketView;movement:React.RefObject<MarketView["movement"]>;asset: PortableCardAsset;media:ReactNode;estimate:React.RefObject<WildzMarketValueRead|undefined>;held?:boolean};

function StandaloneInsights(props:InsightProps) {
  const seed=useContext(PriceContext);
  // Never suspend a held card or an in-tab handoff on a public price.
  if(!seed||props.held||props.initial)return <CardInsights {...props}/>;
  return <Suspense fallback={<CardInsights {...props} waiting/>}>
    <PublishedInsights {...props} seed={seed}/>
  </Suspense>;
}

function PublishedInsights({seed,...props}:InsightProps & {seed:PricePreview}) {
  const read=use(seed);
  const preview=read?.status==="ready"&&read.value.assetId===props.asset.id&&read.value.proofDigest===props.asset.proof.digest?read:undefined;
  return <CardInsights {...props} preview={preview}/>;
}

function CardInsights({asset,media,estimate,movement,initial,preview,waiting}:InsightProps & {preview?:WildzMarketValueRead;waiting?:boolean}) {
  const first=initial?.estimate??preview;
  const [reader] = useState(()=>createCardValueReader(asset,result=>{estimate.current=result;},first));
  useEffect(()=>{estimate.current=first;},[estimate,first]);
  useEffect(() => () => reader.release?.(), [reader]);
  return <WildzMarketAssetInsights asset={asset} assetId={asset.id} proofDigest={asset.proof.digest} service={reader} active={!waiting} readDetails={reader.readDetails}
    initialValue={first} initialPeriod={initial?.movement?.period} initialUnit={initial?.movement?.unit}
    onMovement={next=>{movement.current=next;}} sales={[]} transfers={[]}
    showcase={{media,identity:<div className={layout.identity}>
      <div><span data-rarity={asset.manifest.rarity}>{asset.manifest.rarity}</span>{asset.manifest.cardNumber} · 1/1</div>
      <h1>{asset.manifest.name}</h1>
      <p>{asset.manifest.species} · Stage {asset.manifest.stage} · {asset.manifest.foil}</p>
    </div>}}/>;
}

// Keep normal Link semantics for new tabs, modified clicks and browser history.
// While Next switches routes, show the same interactive card above the Market.
export function StandaloneLink({asset,href,estimate,movement,qr}:{asset:PortableCardAsset;href:string;
  estimate?:MarketView["estimate"];movement?:MarketView["movement"];qr?:string}) {
  const [view,setView]=useState<MarketView>();
  return <Link className={styles.cardRoute} href={href} prefetch={true}
    onNavigate={()=>setView(carryCardToMarket(asset,estimate,qr,movement))}>
    Open standalone card <ArrowUpRight size={16}/>
    {view&&<OpeningStandalone view={view}/>}
  </Link>;
}

function OpeningStandalone({view}:{view:MarketView}) {
  const {pending}=useLinkStatus();
  if(!pending)return null;
  return createPortal(<div className={styles.routePreview} onClick={event=>event.stopPropagation()}>
    <CardView assetId={view.asset.id} asset={view.asset} initial={view}/>
  </div>,document.body);
}
