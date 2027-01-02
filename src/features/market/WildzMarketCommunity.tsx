"use client";

import {housePrices,isWildzHouse,marketPriceInput} from './wildz-house-pricing';
import {sameWildzMarketOfferOwner} from './wildz-market-offers';
import Image from 'next/image';
import {WildzCardDetail} from "./WildzCardDetail";
import {useMemo,useRef,useState,type ReactNode} from 'react';
import type {PortableCardAsset} from '../play/portable-card';
import {ArrowLeft,ArrowRight,MessageCircle} from 'lucide-react';
import type {WildzMarketOwnedCard} from '../../lib/receiz/wildz-market-collection';
import type {WildzMarketOfferView} from './wildz-market-offers';
import type {WildzMarketServiceV128,WildzMarketResultV128,WildzMarketSnapshotV128} from './wildz-market-service-v128';
import {WildzMarketCardPreview} from './WildzMarketCardPreview';
import {CardValue,MarketCardArtwork,marketHandle} from './WildzMarketDiscovery';
import {parseWildzMarketUsdInput} from './wildz-market-presentation';
import {WildzPrice} from './WildzPrice';
import {formatWildsUsdCents} from '../play/wallet/wilds-wallet-format';
import {formatWildzMarketKai} from './wildz-market-value';
import {canonicalWildzProfilePath} from '../profile/public-profile';
import {sameWildzPlayerCoordinate} from '../../lib/receiz/wildz-player-coordinate';
import styles from './WildzMarketSheet.module.css';

type OfferRequest=Parameters<NonNullable<WildzMarketServiceV128['makeOffer']>>[0];
// Keep the exact attempt through closing/reopening the mounted game's popover.
const attempts=new WeakMap<WildzMarketServiceV128,Map<string,OfferRequest>>();

// A preview supplies only a route to a separate exact read. It confers
// neither ownership nor a current listing, price or offer capability.
export function WildzMarketUpdatedDetail({card,digest,imageUrl,onBack}:{
 card:WildzMarketOwnedCard;digest:string;imageUrl:string;onBack():void;
}){
 const source:WildzMarketOwnedCard={assetId:card.assetId,title:card.title,proofDigest:digest,
  ownerHandle:'',artworkOwnerHandle:card.ownerHandle||card.artworkOwnerHandle,claimKaiUPulse:null,claimHead:null};
 return <WildzCardDetail label="Creature details" kind="Updated card" title={source.title} share={source}
  navigation={<button className={styles.backLink} type="button" onClick={onBack}><ArrowLeft size={19}/>Back to listings</button>}
  media={onRead=><WildzMarketCardPreview card={source} full onRead={onRead}
   front={<Image unoptimized src={imageUrl} alt={source.title} width={384} height={538} className={styles.cardArtwork}/>}/>}>
  <p className={styles.seller}>Trading is unavailable for this revision.</p>
 </WildzCardDetail>;
}

export function WildzMarketOwnedDetail({card,onAsset,service,busy,onBack,onOffer,onChart,onViewOwner,deferCardRead=false,backLabel='Back to listings',front,readCard,onReviewOffers}:{onReviewOffers?():void;card:WildzMarketOwnedCard;onAsset?(asset:PortableCardAsset):void;service:WildzMarketServiceV128|null;busy:boolean;onBack():void;onChart():void;onViewOwner?():void;deferCardRead?:boolean;onOffer(request:OfferRequest):Promise<WildzMarketResultV128|undefined>;backLabel?:string;front?:ReactNode;readCard?(card:WildzMarketOwnedCard,signal?:AbortSignal):Promise<PortableCardAsset>}){
 const [price,setPrice]=useState(''),[version,setVersion]=useState(0);
 const sending=useRef(false);
 const snapshot=service?.snapshot();
 const saved=snapshot?.pendingOffers?.find(v=>v.assetId===card.assetId);
 const held=service?attempts.get(service)?.get(card.assetId)??(saved?{assetId:saved.assetId,priceUsdCents:saved.priceUsdCents,attemptId:saved.offerId}:undefined):undefined;
 const parsed=parseWildzMarketUsdInput(price),cents=parsed&&BigInt(parsed)<=1_000_000_000n?parsed:null;
 const resolved=Boolean(card.ownerHandle),own=resolved&&Boolean(service&&sameWildzPlayerCoordinate(service.binding.ownerHandle,card.ownerHandle));
 const house=service&&isWildzHouse(service.binding.ownerHandle);
 const prices=housePrices(card.value?.displayUsdCents);
 const houseOffer=snapshot?.offers?.find(item=>item.status==='pending'&&isWildzHouse(item.offer.buyerHandle)&&sameWildzMarketOfferOwner(card,item.offer));
 const send=async()=>{
  if(busy||sending.current||!service||(!held&&!cents))return;
  const request=held??{assetId:card.assetId,priceUsdCents:cents!,attemptId:`market:offer:${crypto.randomUUID()}`};
  const values=attempts.get(service)??new Map();values.set(card.assetId,request);attempts.set(service,values);setVersion(version+1);
  sending.current=true;
  try {
   const result=await onOffer(request);
   if((result?.status==='completed'||result?.status==='failed') && values.get(card.assetId)===request){
    values.delete(card.assetId);setVersion(v=>v+1);
   }
  } finally { sending.current=false; }
 };
 return <WildzCardDetail onAsset={onAsset} label="Creature details" kind={"Owned creature · not listed for sale"} title={card.title} share={card}
  navigation={<><button className={styles.backLink} type="button" onClick={onBack}><ArrowLeft size={19}/>{backLabel}</button><CardValue card={card} onChart={onChart} compact/></>}
  media={onRead => <><WildzMarketCardPreview key={`${card.assetId}:${card.proofDigest}`} card={card} full onRead={onRead} deferRead={deferCardRead} readCard={readCard} front={front??<MarketCardArtwork card={card}/>}/></>}>
   <p className={styles.seller}>{resolved?<>Owned by <a href={canonicalWildzProfilePath(marketHandle(card.ownerHandle))} onClick={onViewOwner?event=>{if(event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;event.preventDefault();onViewOwner();}:undefined}>{marketHandle(card.ownerHandle)}</a></>:'Owner claim unresolved'}</p>
   <div className={styles.purchaseDock}>{!resolved?<><h3>Owner claim unresolved</h3><p>Re-upload the original card to claim it with your verified identity.</p></>:own?<><h3>This companion is yours</h3><p>Incoming offers appear in Activity and Messages. You choose which offers to accept.</p>
     {!house&&houseOffer&&onReviewOffers?<button type="button" className={styles.primary} onClick={onReviewOffers}>Review @wildz offer · <WildzPrice cents={houseOffer.offer.priceUsdCents}/></button>:null}
    </>:<><h3>Make it your next companion</h3><p>Send the owner a USD offer. Acceptance opens the normal purchase review with the named players and exact payment.</p>
     {house&&!held&&prices&&(houseOffer?<p>Pending @wildz offer · <WildzPrice cents={houseOffer.offer.priceUsdCents}/></p>:
      <button type="button" disabled={busy} onClick={()=>setPrice(marketPriceInput(prices.offerCents))}>Use 80% of estimate · <WildzPrice cents={prices.offerCents}/></button>)}
     <label className={styles.field}>Your offer in USD<div className={styles.priceInput}><span>$</span><input aria-label="Your offer in USD" inputMode="decimal" autoComplete="off" placeholder="0.00" disabled={busy||Boolean(held)} value={held?formatWildsUsdCents(held.priceUsdCents).replace(/[$,]/g,''):price} onChange={e=>setPrice(e.target.value)}/></div></label><button className={styles.primary} type="button" disabled={busy||!service?.makeOffer||!held&&!cents} onClick={()=>void send()}>{busy?'Checking offer…':held?'Check this offer':'Send offer'}<ArrowRight size={20}/></button><p className={styles.dockNote}>No payment until you review and approve a purchase.</p></>}</div>
   <details className={styles.provenance}><summary>Creature provenance</summary><dl><div><dt>Creature ID</dt><dd>{card.assetId}</dd></div><div><dt>Card proof</dt><dd>{card.proofDigest}</dd></div>{card.claimKaiUPulse?<div><dt>Latest claim</dt><dd>{formatWildzMarketKai(card.claimKaiUPulse)}</dd></div>:null}{card.claimHead?<div><dt>Claim reference</dt><dd>{card.claimHead}</dd></div>:null}</dl></details>
 </WildzCardDetail>;
}

export function WildzMarketOffers({offers,listings,owner,busy,onRespond,onReview}:{offers:readonly WildzMarketOfferView[];listings:WildzMarketSnapshotV128['listings'];owner:string;busy:boolean;onRespond(id:string,outcome:'accepted'|'declined'|'withdrawn'):void;onReview(id:string):void}){
 const byId=useMemo(()=>new Map(listings.map(listing=>[listing.listingId,listing])),[listings]);
 return <section aria-label="Creature offers"><div className={styles.sectionHeading}><h3>Offers</h3><span>Messages & Market</span></div>{offers.length?<div className={styles.purchaseGrid}>{offers.map(item=>{
  const incoming=item.offer.ownerHandle===owner;
  const value=item.listingId?byId.get(item.listingId):undefined;
  const listing=value&&value.sellerHandle===item.offer.ownerHandle&&value.asset.kind==='creature'
   &&value.asset.assetId===item.offer.assetId&&value.priceUsdCents===item.offer.priceUsdCents?value:undefined;
  const retryConnection=incoming&&item.status==='accepted'&&item.listingId&&(!listing||listing.status==='active'&&listing.canActivate);
  const reviewAvailable=listing?.status==='active'&&listing.canBuy;
  return <article key={item.offer.offerId} data-market-offer-id={item.offer.offerId} tabIndex={-1} aria-label={`Offer for ${item.offer.title}`} className={styles.purchase}><div className={styles.cardHeading}><span className={styles.icon}><MessageCircle size={21}/></span><div><small>{incoming?`Offer from ${marketHandle(item.offer.buyerHandle)}`:`Your offer to ${marketHandle(item.offer.ownerHandle)}`}</small><h3>{item.offer.title}</h3></div><span className={styles.badge}>{item.status==='stale'?'Owner changed':item.status}</span></div><strong className={styles.offerPrice}><WildzPrice cents={item.offer.priceUsdCents}/></strong><div className={styles.actions}>{item.status==='pending'?incoming?<><button className={styles.primary} type="button" disabled={busy} onClick={()=>onRespond(item.offer.offerId,'accepted')}>Accept offer</button><button type="button" disabled={busy} onClick={()=>onRespond(item.offer.offerId,'declined')}>Decline</button></>:<button type="button" disabled={busy} onClick={()=>onRespond(item.offer.offerId,'withdrawn')}>Withdraw offer</button>:null}{retryConnection?<button className={styles.primary} type="button" disabled={busy} onClick={()=>onRespond(item.offer.offerId,'accepted')}>{listing?'Retry accepted offer':'Check purchase connection'}</button>:null}{item.status==='accepted'&&!incoming&&item.listingId?<button className={styles.primary} type="button" disabled={busy||!reviewAvailable} onClick={()=>onReview(item.listingId!)}>Review purchase<ArrowRight size={18}/></button>:null}</div>{item.status==='accepted'?<p className={styles.note}>{retryConnection?'Purchase connection pending. Retry this accepted offer to finish the original listing.':!incoming&&!reviewAvailable&&(!listing||listing.status==='active')?'Purchase connection pending. The seller can retry this accepted offer.':'Offer accepted. Purchase approvals, payment and delivery are still required.'}</p>:null}{item.status==='stale'?<p className={styles.note}>This offer targeted a previous ownership claim. Send a new offer to the current owner.</p>:null}</article>;
 })}</div>:<div className={styles.empty}><MessageCircle size={30}/><h3>A conversation starts a collection</h3><p>Offers on your creatures and offers you send appear here and in Messages.</p></div>}</section>;
}
