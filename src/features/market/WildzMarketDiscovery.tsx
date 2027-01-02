"use client";

import {watchValuePulses} from "./visible-value-pulses";
import {takeGalleryFront} from "./gallery-front-url";
import {WildzCardDetail} from "./WildzCardDetail";
import Image from 'next/image';
import {WildzMarketGalleryPage} from './WildzMarketGalleryPage';
import {wildzMarketGalleryRows} from './wildz-market-gallery-layout';
import {WILDZ_MARKET_PAGE_SIZE} from './wildz-market-warmup';
import {WildzMarketCardPreview} from './WildzMarketCardPreview';
import {memo,useCallback,useEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react';
import type {PortableCardAsset} from '../play/portable-card';
import {ArrowLeft,ArrowRight,ChevronRight,GalleryVertical,Grid2X2,Package,Search,SlidersHorizontal,X} from 'lucide-react';
import {CardValue} from './WildzMarketCardValue';
export {CardValue} from './WildzMarketCardValue';
import type {WildzMarketListingViewV128} from './wildz-market-service-v128';
import {discoverWildzMarketListings,indexWildzListingCards,type WildzMarketDiscovery as Discovery,type WildzMarketSort} from './wildz-market-discovery';
import {parseWildzMarketUsdInput} from './wildz-market-presentation';
import {WildzPrice} from './WildzPrice';
import {formatWildsUsdCents} from '../play/wallet/wilds-wallet-format';
import styles from './WildzMarketSheet.module.css';
import type {WildzMarketOwnedCard} from '../../lib/receiz/wildz-market-collection';
import {discoverWildzOwnedCards,wildzMarketRarityOptions,wildzMarketCardRarity,compareWildzMarketRarity} from './wildz-market-discovery';

import {createWildzMarketCardPreparer,marketGalleryBlob,wildzMarketCardImageUrl,wildzMarketCardKey} from './wildz-market-card-preparation';
import {createWildzMarketRarityIndex} from './wildz-market-rarity-index';

import {marketHandle} from './market-handle';
export {marketHandle} from './market-handle';
export const marketKind=(kind:string)=>kind==='creature'?'Creature':'Resource package';

export function MarketArtwork({kind,large=false,priority=false}:{kind:string;large?:boolean;priority?:boolean}){
 if(kind==='creature')return null;
 return <Image loading="eager" src="/images/market/resource-collection.webp" alt="Wildz resource collection artwork" width={1024} height={1024} sizes={large?'(min-width: 1100px) 650px, (min-width: 760px) 60vw, 100vw':'(min-width: 760px) 240px, 100px'} priority={priority} className={styles.artwork}/>;
}

export function MarketCardArtwork({card,priority=false,onUnavailable}:{card:WildzMarketOwnedCard;priority?:boolean;onUnavailable?():void}){
 const [failed,setFailed]=useState(false);
 const blob=marketGalleryBlob(card);
 const mountFront=useCallback((node:HTMLImageElement|null)=>{
  if(!node||!blob)return;
  const front=takeGalleryFront(blob);
  node.src=front.url;
  return front.release;
 },[blob]);
 if(failed)return null;
 if(blob){
  // eslint-disable-next-line @next/next/no-img-element -- already sized and verified local gallery front
  return <img ref={mountFront} loading="eager" decoding="sync" alt={`${card.title} · complete creature card`} width={750} height={1050} className={styles.cardArtwork} onError={()=>{setFailed(true);onUnavailable?.();}}/>;
 }
 return <Image unoptimized loading="eager" src={wildzMarketCardImageUrl(card)} alt={`${card.title} · complete creature card`} width={750} height={1050} sizes="(min-width: 760px) 360px, 100vw" priority={priority} className={styles.cardArtwork} onError={()=>{setFailed(true);onUnavailable?.();}}/>;
}

const ListingCard=memo(function ListingCard({listing,featured,card,priority,onView,openOnTap=false,nearby=true,readCard}:{listing:WildzMarketListingViewV128;featured:boolean;card?:WildzMarketOwnedCard;priority:boolean;onView(listingId:string,chart?:boolean):void;openOnTap?:boolean;nearby?:boolean;readCard?(card:WildzMarketOwnedCard,signal?:AbortSignal):Promise<PortableCardAsset>}){
 const [unavailable,setUnavailable]=useState(false);
 if(unavailable||listing.kind==='creature'&&!card)return null;
 return <article className={featured?styles.featuredListing:styles.resourceListing} data-listing-id={listing.listingId}>
  {card?<CardValue card={card} onChart={()=>onView(listing.listingId,true)}/>:null}
  <div className={`${styles.listingMedia}${card?` ${styles.completeCardMedia}`:''}`}>{card?<WildzMarketCardPreview key={wildzMarketCardKey(card)} card={card} onUnavailable={()=>setUnavailable(true)} openOnTap={openOnTap} nearby={nearby} readCard={readCard} onOpen={()=>onView(listing.listingId)} front={<MarketCardArtwork card={card} priority={priority} onUnavailable={()=>setUnavailable(true)}/>}/>:<MarketArtwork kind={listing.kind} large={featured} priority={priority}/>}</div>
  <div className={styles.listingInfo}><div><h3>{listing.title}</h3><p>{marketHandle(listing.sellerHandle)}</p></div><strong><WildzPrice cents={listing.priceUsdCents}/></strong></div>
  <button type="button" className={featured?styles.primary:styles.rowAction} aria-label={`View listing · ${listing.title}`} onClick={()=>onView(listing.listingId)}>{featured?<><span>View listing</span><ChevronRight size={20}/></>:<ChevronRight size={22}/>}</button>
 </article>;
});

const OwnedCardTile=memo(function OwnedCardTile({card,onView,openOnTap=false,nearby=true,readCard}:{card:WildzMarketOwnedCard;onView?(assetId:string,chart?:boolean):void;openOnTap?:boolean;nearby?:boolean;readCard?(card:WildzMarketOwnedCard,signal?:AbortSignal):Promise<PortableCardAsset>}){
 const [unavailable,setUnavailable]=useState(false);if(unavailable)return null;
 return <article className={styles.featuredListing}><CardValue card={card} onChart={()=>onView?.(card.assetId,true)}/><div className={`${styles.listingMedia} ${styles.completeCardMedia}`}><WildzMarketCardPreview key={wildzMarketCardKey(card)} card={card} onUnavailable={()=>setUnavailable(true)} openOnTap={openOnTap} nearby={nearby} readCard={readCard} onOpen={()=>onView?.(card.assetId)} front={<MarketCardArtwork card={card} onUnavailable={()=>setUnavailable(true)}/>}/></div><div className={styles.listingInfo}><div><h3>{card.title}</h3><p>{card.ownerHandle?marketHandle(card.ownerHandle):'Owner claim unresolved'}</p></div><span className={styles.badge}>Not listed</span></div><button type="button" className={styles.primary} onClick={()=>onView?.(card.assetId)} aria-label={`View creature · ${card.title}`}>View creature<ChevronRight size={20}/></button></article>;
});

const mobileQuery='(max-width:759px)';
function subscribeMobile(change:()=>void){
 const media=window.matchMedia(mobileQuery);
 media.addEventListener('change',change);
 return ()=>media.removeEventListener('change',change);
}
const mobileSnapshot=()=>window.matchMedia(mobileQuery).matches;
const desktopSnapshot=()=>false;

const noCards:readonly WildzMarketOwnedCard[]=[];
export function WildzMarketDiscovery({listings,collection=noCards,selection,onChange:changeSelection,onView,onViewCard,onReadValue,loading,onRefresh,refreshing,refreshDisabled=false,mobileColumns:controlledColumns,onMobileColumnsChange,active=true,cardPreparer}:{
 listings:readonly WildzMarketListingViewV128[];selection:Discovery;onChange(next:Discovery):void;onView(listingId:string,chart?:boolean):void;loading:boolean;onRefresh():void;refreshing:boolean;refreshDisabled?:boolean;
 active?:boolean;cardPreparer?:ReturnType<typeof createWildzMarketCardPreparer>;mobileColumns?:1|2;onMobileColumnsChange?(columns:1|2):void;onReadValue?(assetId:string):void|Promise<unknown>;collection?:readonly WildzMarketOwnedCard[];onViewCard?(assetId:string,chart?:boolean):void;
}){
 const [localColumns,setLocalColumns]=useState<1|2>(2);
 const mobileColumns=controlledColumns??localColumns,setMobileColumns=onMobileColumnsChange??setLocalColumns;
 const mobile=useSyncExternalStore(subscribeMobile,mobileSnapshot,desktopSnapshot);
 const compact=mobile&&mobileColumns===2;
 const discoveryRoot=useRef<HTMLElement>(null);
 const [preparationRevision,setPreparationRevision]=useState(0);
 const onChange=(next:Discovery)=>changeSelection(next);
 const [filtersOpen,setFiltersOpen]=useState(false),[priceText,setPriceText]=useState(()=>selection.maxPriceUsdCents?formatWildsUsdCents(selection.maxPriceUsdCents).replace(/[$,]/g,''):'');
 const latestCollection=useRef(collection);latestCollection.current=collection;
 const collectionIdentity=useMemo(()=>collection.map(wildzMarketCardKey).join('|'),[collection]);
 const preparer=useMemo(()=>cardPreparer??createWildzMarketCardPreparer({readValue:onReadValue}),[cardPreparer,onReadValue]);
 // An explicit refresh retries failed reads; ordinary live value updates keep
 // the same exact-revision index and must not restart catalogue work.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 const rarityIndex=useMemo(()=>createWildzMarketRarityIndex({readCard:preparer.read}),[preparationRevision,preparer]);
 // eslint-disable-next-line react-hooks/exhaustive-deps
 const initialMetadata=useMemo(()=>rarityIndex.snapshot(latestCollection.current),[collectionIdentity,rarityIndex]);
 const [indexedMetadata,setIndexedMetadata]=useState(()=>({identity:collectionIdentity,revision:preparationRevision,snapshot:initialMetadata}));
 const rarityMetadata=indexedMetadata.identity===collectionIdentity&&indexedMetadata.revision===preparationRevision?indexedMetadata.snapshot:initialMetadata;
 // Unknown legacy revisions must be scanned before a rarity filter, search or
 // ordering can claim a complete result. Artwork never determines admission.
 const indexing=!rarityMetadata.complete&&Boolean(selection.rarity&&selection.rarity!=='all'||selection.sort==='rarity-high'||selection.sort==='rarity-low'||selection.query.trim());
 const listingCard=useMemo(()=>indexWildzListingCards(collection),[collection]);
 const latestIndex=useRef(listingCard);latestIndex.current=listingCard;
 const priceError=Boolean(priceText.trim()&&!parseWildzMarketUsdInput(priceText));
 const filtered=Boolean(selection.query||selection.category!=='all'||selection.maxPriceUsdCents||selection.availableOnly||selection.rarity&&selection.rarity!=='all');
 const entries=useMemo(()=>{
  // The catalogue already owns exact revision metadata. Resolve each
  // card once per selection, including the combined rarity comparisons.
  const resolved=new Map<WildzMarketOwnedCard,ReturnType<typeof wildzMarketCardRarity>>();
  const resolveRarity=(card:WildzMarketOwnedCard|undefined)=>{
   if(!card)return null;
   if(resolved.has(card))return resolved.get(card)??null;
   const key=wildzMarketCardKey(card);
   const rarity=rarityMetadata.rarities.has(key)?rarityMetadata.rarities.get(key)??null:wildzMarketCardRarity(card);
   resolved.set(card,rarity);
   return rarity;
  };
  const results=discoverWildzMarketListings(listings,selection,collection,resolveRarity,listingCard);
  const entries:{listing?:WildzMarketListingViewV128;card?:WildzMarketOwnedCard}[]=[];
  const resources:typeof entries=[];
  for(const listing of results){
   const card=listingCard(listing);
   if(listing.kind==='creature'&&!card)continue;
   const target=selection.sort==='featured'&&listing.kind!=='creature'?resources:entries;
   target.push({listing,card});
  }
  for(const entry of resources)entries.push(entry);
  for(const card of discoverWildzOwnedCards(collection,listings,selection,resolveRarity))entries.push({card});
  if(selection.sort==='rarity-high'||selection.sort==='rarity-low')entries.sort((a,b)=>compareWildzMarketRarity(resolveRarity(a.card),resolveRarity(b.card),selection.sort as 'rarity-high'|'rarity-low')||(a.card?.title??a.listing!.title).localeCompare(b.card?.title??b.listing!.title));
  return entries;
 },[collection,listingCard,listings,rarityMetadata,selection]);
 useEffect(()=>preparer.retainGallery(latestCollection.current),[collectionIdentity,preparer]);
 const readPreview=useCallback((card:WildzMarketOwnedCard,signal?:AbortSignal)=>preparer.read(latestIndex.current.revision(card,wildzMarketCardKey)??card,signal),[preparer]);
 // Failed reads wait for an explicit refresh. Successful-but-evicted objects
 // remain eligible for preparation whenever their page approaches again.
 // The preparer's identity also defines this failure scope.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 const attempted=useMemo(()=>new Set<string>(),[preparer]);
 const columns=mobile?mobileColumns:3;
 // Keep catalogue positions stable even when a revision is unavailable.
 const failedCount=attempted.size;
 const {rows,rowKeys,pageEntries,browseIdentity}=useMemo(()=>{
  const rows=indexing?[]:wildzMarketGalleryRows(entries,columns,entry=>mobile&&mobileColumns===2&&Boolean(entry.listing&&!entry.card));
  const pageEntries=rows.flat();
  const browseIdentity=`${columns}:`+pageEntries.map(entry=>`${entry.listing?.listingId??''}:${entry.card?wildzMarketCardKey(entry.card):''}`).join('|');
  const rowKeys=rows.map(row=>columns+':'+row.map(entry=>entry.card?wildzMarketCardKey(entry.card):entry.listing!.listingId).join('|'));
  return {rows,rowKeys,pageEntries,browseIdentity};
 },[entries,indexing,columns,mobile,mobileColumns]);
 const [approaching,setApproaching]=useState(()=>({identity:browseIdentity,pages:new Set([0,1,2]),mounted:new Set([0])}));
 const onApproach=useCallback((index:number,near:boolean)=>setApproaching(previous=>{
  if(previous.identity!==browseIdentity&&!near)return previous;
  if(previous.identity===browseIdentity&&previous.pages.has(index)===near)return previous;
  const pages=new Set(previous.identity===browseIdentity?previous.pages:[0,1,2]);
  if(pages.has(index)===near)return previous.identity===browseIdentity?previous:{identity:browseIdentity,pages,mounted:new Set([0])};
  if(near)pages.add(index);else pages.delete(index);
  return {identity:browseIdentity,pages,mounted:previous.identity===browseIdentity?previous.mounted:new Set([0])};
 }),[browseIdentity]);
 const onNear=useCallback((index:number,near:boolean)=>setApproaching(previous=>{
  if(previous.identity!==browseIdentity&&!near)return previous;
  if(previous.identity===browseIdentity&&previous.mounted.has(index)===near)return previous;
  const mounted=new Set(previous.identity===browseIdentity?previous.mounted:[0]);
  if(mounted.has(index)===near)return previous;
  if(near)mounted.add(index);else mounted.delete(index);
  return {identity:browseIdentity,pages:previous.identity===browseIdentity?previous.pages:new Set([0,1,2]),mounted};
 }),[browseIdentity]);
 const mountedPages=approaching.identity===browseIdentity?approaching.mounted:new Set([0]);
 const nearbyPages=[...(approaching.identity===browseIdentity?approaching.pages:new Set([0,1,2]))].filter(index=>rows[index]?.some(entry=>entry.card)).sort((a,b)=>a-b);
 // Protect at most six nearby rows. Speculative work must never evict the
 // viewport. Full proof objects stay bounded; small fronts persist separately.
 const middle=nearbyPages[Math.floor(nearbyPages.length/2)]??0;
 const preparedPages=new Set(nearbyPages.sort((a,b)=>Number(mountedPages.has(b))-Number(mountedPages.has(a))||Math.abs(a-middle)-Math.abs(b-middle)).slice(0,6));
 const pageCards=[...preparedPages].sort((a,b)=>a-b).flatMap(index=>rows[index]!.flatMap(entry=>entry.card?[entry.card]:[]));
 // Only exact card identity changes restart preparation. Value reads update the
 // collection while this effect is pending; those updates must remain visible.
 const pageIdentity=`${preparationRevision}:${pageCards.map(wildzMarketCardKey).join('|')}`,latestPageCards=useRef(pageCards);latestPageCards.current=pageCards;
 // Read readiness directly from decoded fronts. A new image only needs to
 // invalidate this view, never clone a second set of every card in React.
 const galleryCards=preparer.peekGallery(collection);
 const preparing=pageCards.some(card=>!galleryCards.has(wildzMarketCardKey(card))&&!attempted.has(wildzMarketCardKey(card)));
 const [,paintGallery]=useState(0);
 const repaint=useCallback(()=>paintGallery(revision=>revision+1),[]);
 useEffect(()=>{
  if(!active)return;
  const current=latestPageCards.current;
  preparer.protect(current);
  const cached=preparer.peekGallery(current);
  const pending=current.filter(card=>!cached.has(wildzMarketCardKey(card))&&!attempted.has(wildzMarketCardKey(card)));
  if(!pending.length)return;
  const controller=new AbortController();
  void preparer.prepare(pending,controller.signal,()=>{if(!controller.signal.aborted)repaint();}).then(cards=>{
   if(controller.signal.aborted)return;
   const succeeded=new Set(cards.map(card=>card.key));
   for(const card of pending){const key=wildzMarketCardKey(card);if(!succeeded.has(key))attempted.add(key);}
   if(succeeded.size<pending.length)repaint();
  }).catch(()=>{ /* Superseded by the next page. */ });
  return()=>controller.abort();
 },[pageIdentity,preparer,active,attempted,repaint]);
 useEffect(()=>{if(!active)preparer.protect([]);return()=>preparer.protect([]);},[active,preparer]);
 useEffect(()=>{
  if(!attempted.size)return;
  const keys=new Set(latestCollection.current.map(wildzMarketCardKey));
  for(const key of attempted)if(!keys.has(key))attempted.delete(key);
 },[collectionIdentity,attempted]);
 // First-screen image/value preparation gets the available work budget first.
 // Catalogue hashing starts only after that page is ready, then yields in batches.
 useEffect(()=>{
  if(!active||preparing||rarityMetadata.complete)return;
  const controller=new AbortController();
  void rarityIndex.scan(latestCollection.current,controller.signal).then(snapshot=>{if(!controller.signal.aborted)setIndexedMetadata({identity:collectionIdentity,revision:preparationRevision,snapshot});}).catch(()=>{/* cancellation leaves the catalogue pending until its next active scan */});
  return()=>controller.abort();
 },[active,preparing,collectionIdentity,rarityIndex,preparationRevision,rarityMetadata.complete]);
 const readyCard=useCallback((card:WildzMarketOwnedCard|undefined)=>card?galleryCards.get(wildzMarketCardKey(card))?.card:undefined,[galleryCards]);
 // Finish compact fronts for the whole catalogue in the background. A fast
 // jump must not be restricted to twelve rows, nor evict earlier painted art.
 // Scroll observers reprioritize the foreground reader. Keep the small
 // background queue alive through reversals, releasing it on catalogue change.
 const aheadIdentity=preparationRevision+':'+browseIdentity;
 const latestAheadCards=useRef(pageEntries);latestAheadCards.current=pageEntries;
 useEffect(()=>{
  if(!active||indexing||!latestAheadCards.current.length)return;
  const all=latestAheadCards.current.flatMap(entry=>entry.card?[entry.card]:[]);
  const controller=new AbortController(),cached=preparer.peekGallery(all),pending=all.filter(card=>!cached.has(wildzMarketCardKey(card))&&!attempted.has(wildzMarketCardKey(card)));
  if(!pending.length)return;
  let frame=0;
  const schedulePaint=()=>{
   if(!frame&&!controller.signal.aborted)frame=requestAnimationFrame(()=>{frame=0;repaint();});
  };
  void preparer.prepareGallery(pending,controller.signal,schedulePaint).then(()=>{
   if(controller.signal.aborted)return;
   const succeeded=preparer.peekGallery(pending);
   for(const card of pending){const key=wildzMarketCardKey(card);if(!succeeded.has(key))attempted.add(key);}
   schedulePaint();
  }).catch(()=>{/* a cancelled lookahead resumes from the exact cache next time */});
  return()=>{controller.abort();if(frame)cancelAnimationFrame(frame);};
 },[active,indexing,aheadIdentity,preparer,attempted,repaint]);
 useEffect(()=>{
  if(!active||!onReadValue)return;
  let reading=false,cancelled=false;
  const stop=watchValuePulses(()=>{
   if(cancelled||reading||document.visibilityState!=='visible'||!discoveryRoot.current)return;
   const root=discoveryRoot.current.closest('[data-market-scroll]')?.getBoundingClientRect();if(!root)return;
   const ids=[...new Set(Array.from(discoveryRoot.current.querySelectorAll<HTMLElement>('[data-market-value-asset]')).flatMap(badge=>{const rect=badge.getBoundingClientRect();return rect.bottom>root.top&&rect.top<root.bottom?[badge.dataset.marketValueAsset!]:[];}))];
   reading=true;let next=0;
   void Promise.all(Array.from({length:Math.min(2,ids.length)},async()=>{while(!cancelled&&next<ids.length){try{await onReadValue(ids[next++]!);}catch{/* retain the previous pulse */}}})).finally(()=>{reading=false;});
  });
  return()=>{cancelled=true;stop();};
 },[active,onReadValue]);
 const [rowSizes,setRowSizes]=useState({identity:browseIdentity,width:0,card:0,resource:0});
 const onHeight=useCallback((index:number,height:number,width:number)=>{
  if(height<=0||width<=0)return;
  const kind=rows[index]?.every(entry=>!entry.card)?'resource':'card';
  setRowSizes(previous=>{
   const same=previous.identity===browseIdentity&&Math.abs(previous.width-width)<1;
   if(same&&height<=previous[kind]+1)return previous;
   return {...(same?previous:{identity:browseIdentity,width,card:0,resource:0}),[kind]:height};
  });
 // Row membership is fixed by this identity; live prices do not restart measurement.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[browseIdentity]);
 // Catalogue membership comes from the current public proof/owner snapshot,
 // never from network timing, decoded-page size or a local value calculation.
 const total=entries.length;
 const awaitingFirstRow=preparing&&!pageEntries.some(entry=>!entry.card||readyCard(entry.card));
 // Distance observers reprioritize pending work. Only actual front, layout
 // or listing changes need new elements for the rows already on screen.
 const galleryRows=useMemo(()=>{
  const estimateRow=(row:typeof rows[number])=>rowSizes.identity===browseIdentity?(row.every(entry=>!entry.card)?rowSizes.resource||113:rowSizes.card||450):(row.every(entry=>!entry.card)?113:450);
  const tile=(entry:typeof pageEntries[number],nearby:boolean)=>{
   const card=readyCard(entry.card);
   // Never hold a decoded sibling behind an outstanding image. The current
   // catalogue supplies the name. Only an exact prepared front enables trade.
   if(failedCount&&entry.card&&!card&&attempted.has(wildzMarketCardKey(entry.card))){
    const preview=preparer.preview(entry.card);
    const {assetId,title}=entry.card;
    const inspect=preview?.currentDigest&&onViewCard?()=>onViewCard(assetId):undefined;
    const artwork=preview?<Image unoptimized loading="eager" src={preview.imageUrl} alt={title+' · public artwork'} width={384} height={538} className={styles.cardArtwork}/>:null;
    return <article key={wildzMarketCardKey(entry.card)} className={styles.featuredListing}>
     {inspect?<button type="button" className={styles.previewOpen} aria-label={`Open ${title}`} onClick={inspect}>{artwork}</button>:artwork}
     <div className={styles.listingInfo}><div><h3>{title}</h3>
      <p>{inspect?'Updated card':preview?'Updated artwork · Preview only':'Card unavailable · Refresh listings to retry'}</p></div></div>
     {inspect&&<button type="button" className={styles.primary} aria-label={`View creature · ${title}`} onClick={inspect}>View creature<ChevronRight size={20}/></button>}
    </article>;
   }
   if(entry.card&&!card)return <article key={wildzMarketCardKey(entry.card)} className={styles.preparingCard} aria-busy="true">
    <span aria-hidden="true"/><strong>{entry.card.title}</strong>
   </article>;
   if(entry.listing){
    const listing=entry.listing;
    return <ListingCard readCard={readPreview} nearby={nearby} key={listing.listingId} listing={listing} card={card} priority={entry===pageEntries[0]} featured={listing.kind==='creature'} openOnTap={compact} onView={onView}/>;
   }
   return card?<OwnedCardTile readCard={readPreview} nearby={nearby} key={wildzMarketCardKey(card)} card={card} openOnTap={compact} onView={onViewCard}/>:null;
  };
  return rows.map((row,index)=><WildzMarketGalleryPage key={rowKeys[index]} index={index} active={active} columns={mobileColumns} eager={index<Math.ceil(WILDZ_MARKET_PAGE_SIZE/columns)} estimatedHeight={estimateRow(row)} estimatedWidth={rowSizes.identity===browseIdentity?rowSizes.width:0} onHeight={onHeight} onApproach={onApproach} onNear={onNear} partial ready={row.every(entry=>!entry.card||Boolean(readyCard(entry.card))||attempted.has(wildzMarketCardKey(entry.card)))}>{nearby=>row.map(entry=>tile(entry,compact||nearby))}</WildzMarketGalleryPage>);
 },[rows,rowKeys,pageEntries,rowSizes,browseIdentity,readyCard,readPreview,compact,onView,onViewCard,
   active,mobileColumns,columns,onHeight,onApproach,onNear,attempted,failedCount,preparer]);
 return <section ref={discoveryRoot} aria-label="Market listings" className={styles.discovery}>
  {selection.shop&&<div className={styles.sectionHeading}><h3>{marketHandle(selection.shop)}’s shop</h3>
   <button type="button" className={styles.shopLink} onClick={()=>onChange({...selection,shop:undefined})}>All sellers</button></div>}
  <div className={styles.searchRow}><label className={styles.search}><Search size={23} aria-hidden="true"/><input type="search" aria-label="Search the market" placeholder="Search the market" value={selection.query} onChange={event=>onChange({...selection,query:event.target.value})}/>{selection.query?<button type="button" aria-label="Clear search" onClick={()=>onChange({...selection,query:''})}><X size={18}/></button>:null}</label><button type="button" className={styles.filterToggle} aria-label="Market filters" aria-expanded={filtersOpen} aria-controls="wildz-market-filters" onClick={()=>setFiltersOpen(value=>!value)}><SlidersHorizontal size={24}/>{selection.maxPriceUsdCents||selection.availableOnly||selection.rarity&&selection.rarity!=='all'?<span className={styles.filterDot}/>:null}</button></div>
  {filtersOpen?<div id="wildz-market-filters" className={styles.filters}><label className={styles.field}>Maximum price in USD<div className={styles.priceInput}><span>$</span><input aria-label="Maximum price in USD" inputMode="decimal" placeholder="Any price" value={priceText} aria-invalid={priceError||undefined} onChange={event=>{setPriceText(event.target.value);onChange({...selection,maxPriceUsdCents:parseWildzMarketUsdInput(event.target.value)});}}/></div></label><label className={styles.field}>Rarity<select aria-label="Filter by rarity" value={selection.rarity??'all'} onChange={event=>onChange({...selection,rarity:event.target.value as typeof selection.rarity})}><option value="all">All rarities</option>{wildzMarketRarityOptions.filter(rarity=>rarity!=='all').map(rarity=><option key={rarity} value={rarity}>{rarity.charAt(0).toUpperCase()+rarity.slice(1)}</option>)}</select></label><label className={styles.checkbox}><input type="checkbox" checked={selection.availableOnly} onChange={event=>onChange({...selection,availableOnly:event.target.checked})}/>Available to purchase</label>{priceError?<p className={styles.note}>Enter a positive USD amount with up to two decimal places.</p>:null}<button type="button" onClick={()=>{setPriceText('');onChange({...selection,maxPriceUsdCents:null,availableOnly:false,rarity:'all'});}}>Reset filters</button></div>:null}
  <div className={styles.browseControls}><nav className={styles.categories} aria-label="Listing categories">{(['all','creatures','resources'] as const).map(category=><button type="button" key={category} aria-pressed={selection.category===category} onClick={()=>onChange({...selection,category})}>{category==='all'?'All':category==='creatures'?'Creatures':'Resources'}</button>)}</nav><div className={styles.layoutChoices} role="group" aria-label="Mobile card view"><button type="button" aria-label="Two-column view" aria-pressed={mobileColumns===2} title="Two-column view" onClick={()=>setMobileColumns(2)}><Grid2X2 size={17}/></button><button type="button" aria-label="Single-column view" aria-pressed={mobileColumns===1} title="Single-column view" onClick={()=>setMobileColumns(1)}><GalleryVertical size={17}/></button></div></div>
  <div className={styles.sectionHeading}><h3>Explore listings</h3><label className={styles.sort}><span className={styles.srOnly}>Sort listings</span><select aria-label="Sort listings" value={selection.sort} onChange={event=>onChange({...selection,sort:event.target.value as WildzMarketSort})}><option value="featured">Featured</option><option value="price-low">Price: low to high</option><option value="price-high">Price: high to low</option><option value="name">Name: A to Z</option><option value="rarity-high">Rarity: rarest first</option><option value="rarity-low">Rarity: trail first</option></select></label></div>
  {pageEntries.length?<div className={styles.galleryPages} aria-label={awaitingFirstRow?'Loading Market':undefined} aria-busy={awaitingFirstRow||undefined}>{galleryRows}</div>:preparing||indexing||loading?<div className={styles.gallerySkeleton} data-columns={columns} aria-label="Loading Market" aria-busy="true"><span/><span/><span/></div>:<div className={styles.empty}><Package size={32} aria-hidden="true"/><h3>{filtered?'No matching cards':'Your next discovery starts here'}</h3><p>{filtered?'Try another search or adjust your filters.':'Publicly shared, owned creatures and resource listings appear here.'}</p>{filtered?<button type="button" onClick={()=>{setPriceText('');onChange({query:'',category:'all',sort:'featured',maxPriceUsdCents:null,availableOnly:false,rarity:'all'});}}>Clear search and filters</button>:null}</div>}
  <div className={styles.discoveryFooter}><span>{(indexing||loading&&!total)?'Loading catalogue…':<>{total} card{total===1?'':'s'}{filtered?' match your search':''}</>}</span><button type="button" disabled={refreshing||refreshDisabled} onClick={()=>{attempted.clear();preparer.retryPreviews();setPreparationRevision(revision=>revision+1);onRefresh();}}>{refreshing?'Refreshing…':'Refresh listings'}</button></div>
 </section>;
}

export function WildzMarketListingDetail({listing,card,onAsset,ownerHandle,busy,unavailable,onBack,onReview,onManage,onChart,onShop}:{listing:WildzMarketListingViewV128;card?:WildzMarketOwnedCard;onAsset?(asset:NonNullable<WildzMarketOwnedCard["asset"]>):void;ownerHandle:string;busy:boolean;unavailable:boolean;onBack():void;onReview():void;onManage():void;onChart():void;onShop?():void}){
 const heading=useRef<HTMLHeadingElement>(null);
 const own=listing.sellerHandle===ownerHandle;
 useEffect(()=>{heading.current?.focus({preventScroll:true});},[listing.listingId]);
 const asset=listing.asset;
 return <WildzCardDetail onAsset={onAsset} label="Listing details" kind={marketKind(listing.kind)} title={listing.title} heading={heading} share={card ?? (asset.kind === "creature" ? {assetId: asset.assetId, ownerHandle: listing.sellerHandle} : undefined)}
  navigation={<><button type="button" className={styles.backLink} onClick={onBack}><ArrowLeft size={19}/>Back to listings</button>{card?<CardValue card={card} onChart={onChart} compact/>:null}</>}
  media={onRead => <>{card?<WildzMarketCardPreview key={wildzMarketCardKey(card)} card={card} full onRead={onRead} front={<MarketCardArtwork card={card}/>}/>:<MarketArtwork kind={listing.kind} large/>}{!card&&listing.kind!=='creature'?<p className={styles.artCaption}>Collection artwork</p>:null}</>}>
   <p className={styles.seller}>Listed by <strong>{marketHandle(listing.sellerHandle)}</strong>
     {onShop&&<button type="button" className={styles.shopLink} onClick={onShop}>{own?"My shop":"Visit shop"}</button>}
   </p>
   <div className={styles.purchaseDock}><span>Listed price</span><strong><WildzPrice cents={listing.priceUsdCents}/></strong><p>Exact Phi shown before approval</p>{own?<button type="button" className={styles.primary} onClick={onManage}>Manage your listing<ArrowRight size={20}/></button>:<button type="button" className={styles.primary} disabled={busy||unavailable||!listing.canBuy||listing.status!=='active'} onClick={onReview}>{busy?'Preparing review…':'Review purchase'}<ArrowRight size={20}/></button>}{!own&&!listing.canBuy?<p className={styles.connectionNote}>Purchase connection pending. The seller needs to enable purchases for this listing.</p>:null}<p className={styles.dockNote}>Wallet payment · Card funding available</p></div>
   <dl className={styles.detailFacts}><div><dt>Asset type</dt><dd>{marketKind(listing.kind)}</dd></div><div><dt>Listing status</dt><dd>{listing.status==='active'?'Active':listing.status==='reserved'?'Reserved':listing.status==='sold'?'Sold':'Closed'}</dd></div>{asset.kind==='inventory'?<><div><dt>Food items</dt><dd>{asset.foodItemIds.length}</dd></div><div><dt>Material lots</dt><dd>{asset.materialLotIds.length}</dd></div><div><dt>Resource lots</dt><dd>{asset.resourceLotIds.length}</dd></div></>:<div><dt>Quantity</dt><dd>{asset.kind==='creature'?'One creature':'One complete package'}</dd></div>}</dl>
   <details className={styles.provenance}><summary>Asset & listing references</summary><dl><div><dt>Listing ID</dt><dd>{listing.listingId}</dd></div>{asset.kind==='creature'||asset.kind==='package'?<div><dt>{asset.kind==='creature'?'Creature ID':'Package ID'}</dt><dd>{asset.kind==='creature'?asset.assetId:asset.packageId}</dd></div>:null}</dl><p>Collection artwork represents the asset category. The references above identify this exact listing.</p></details>
   <details className={styles.provenance}><summary>Purchase & delivery</summary><p>Review the named buyer, seller and exact Phi amount before approving. Both players approve the terms. Payment and delivery complete in separate steps.</p><p>If your wallet is short, card checkout adds funds before purchase approval. Your activity keeps the same purchase available to resume.</p></details>
 </WildzCardDetail>;
}
