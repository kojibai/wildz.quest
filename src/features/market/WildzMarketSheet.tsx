"use client";

import type { BankeizCheckout } from "@bankeiz/payments/embedded";
import { BankeizCardPanel } from "../play/wallet/BankeizCardPanel";
import {memo,useCallback,useDeferredValue,useEffect,useMemo,useRef,useState} from 'react';
import {MarketHeaderImage} from './wildz-market-header';
import {marketCardView,retainMarketCardView} from '../play/standalone-card-handoff';
import {wildzMarketValueBadge} from './wildz-market-value';
import {MarketAssetScope} from './MarketAssetScope';
import {MarketCardArrival} from './MarketCardArrival';
import {HouseResalePrice} from './HouseResalePrice';
import {isWildzHouse} from './wildz-house-pricing';
import {sellableBatch,sellPage,sellPageSize} from './wildz-market-stock';
import {canonicalPortableCardJson} from '../play/portable-card';
import {ArrowLeft,ArrowRight,Clock3,Compass,Leaf,Package,Tag,UserRound,ScanLine} from 'lucide-react';
import type {WildzMarketPurchasePhaseV128,WildzMarketPurchaseReviewV128,WildzMarketResultV128,WildzMarketServiceV128,WildzMarketSnapshotV128} from './wildz-market-service-v128';
import {createWildzMarketUiActionRuntime,parseWildzMarketUsdInput,readWildzMarketListingUiAttempt,retainWildzMarketListingUiAttempt,releaseWildzMarketListingUiAttempt,type WildzMarketUiActionState,type WildzMarketListingUiAttempt} from './wildz-market-presentation';
import {WildzPrice} from './WildzPrice';
import {formatWildsPhiExact,formatWildsUsdCents} from '../play/wallet/wilds-wallet-format';
import {marketPublicationVersion,watchMarketCollection} from './market-publications';
import {getWildzMarketWarmup} from './wildz-market-warmup';
import {shouldRefreshWildzMarket} from './market-refresh-policy';
import {validateWildzCardCheckoutUrlV128} from '../../lib/receiz/wildz-card-checkout-url-v128';
import styles from './WildzMarketSheet.module.css';
import {MarketArtwork,WildzMarketDiscovery,WildzMarketListingDetail} from './WildzMarketDiscovery';
import {WildzMarketUpdatedDetail,WildzMarketOwnedDetail,WildzMarketOffers} from './WildzMarketCommunity';
import {WildzMarketTradeHistory} from './WildzMarketInsights';
import {initialMarketDiscovery} from './wildz-market-discovery';
import {wildzMarketCardKey,wildzMarketPreparedCardView} from './wildz-market-card-preparation';
import type {WildzMarketOwnedCard} from '../../lib/receiz/wildz-market-collection';

type Tab='browse'|'sell'|'activity';
const MarketGallery=memo(WildzMarketDiscovery);
const refreshFailure='Can’t refresh. Try Refresh listings.';
const empty:WildzMarketSnapshotV128={status:'unavailable',message:'Connect your Receiz ID to browse and trade.',listings:[],purchases:[],sellables:[]};
const phaseLabels:Record<WildzMarketPurchasePhaseV128,string>={
 review:'Review purchase','awaiting-approvals':'Awaiting approval','payment-pending':'Checking payment',
 paid:'Payment confirmed · delivery pending','awaiting-acceptance':'Delivery ready to accept',
 received:'Asset received · refresh pending',completed:'Purchase complete','review-required':'Review updated terms',failed:'Needs attention'
};
const handle=(value:string)=>`@${value.replace(/\.receiz\.id$/,'')}`;
const AssetIcon=({kind}:{kind:string})=>kind==='creature'?<Leaf size={21}/>:<Package size={21}/>;

function PurchaseCard({purchase,ownerHandle,disabled,onApprove,onResume,onAccept,onCancel,onReview}:{purchase:WildzMarketPurchaseReviewV128;ownerHandle:string;disabled:boolean;onApprove():void;onResume():void;onAccept():void;onCancel():void;onReview():void}){
 const seller=purchase.sellerHandle===ownerHandle,buyer=purchase.buyerHandle===ownerHandle;
 return <article className={styles.purchase} data-purchase-phase={purchase.phase}>
  <div className={styles.cardHeading}><span className={styles.icon} aria-hidden="true"><AssetIcon kind={purchase.kind}/></span><div><small>{seller?'Your sale':'Your purchase'}</small><h3>{purchase.title}</h3></div><span className={styles.badge}>{phaseLabels[purchase.phase]}</span></div>
  <ol className={styles.purchaseSteps} aria-label="Purchase progress">{['Review','Payment','Delivery'].map((label,index)=>{
   const step=purchase.phase==='completed'?3:['received','awaiting-acceptance','paid'].includes(purchase.phase)?2:purchase.phase==='payment-pending'?1:0;
   return <li key={label} data-complete={index<step||undefined} aria-current={index===step?'step':undefined}><span>{index+1}</span>{label}</li>;
  })}</ol>
  <dl className={styles.terms}><div><dt>Buyer</dt><dd>{handle(purchase.buyerHandle)}</dd></div><div><dt>Seller</dt><dd>{handle(purchase.sellerHandle)}</dd></div><div><dt>Exact payment</dt><dd aria-label={formatWildsPhiExact(purchase.amountPhiMicro)+" Phi · "+formatWildsUsdCents(purchase.priceUsdCents)}><WildzPrice phiFirst cents={purchase.priceUsdCents} exact={purchase.amountPhiMicro}/></dd></div></dl>
  {purchase.phase==='review'||purchase.phase==='awaiting-approvals'?<p className={styles.note}>Both players approve these exact terms. Payment and delivery complete in separate steps.</p>:null}
  {buyer && purchase.phase==='review' && <p className={styles.note}>Pay from Wallet. If you need to add funds, review the quote again before paying.</p>}
  {buyer && purchase.phase==='payment-pending' && <p className={styles.note}>Check the original payment before starting another purchase.</p>}
  {buyer && purchase.phase==='paid' && <p className={styles.note}>Payment confirmed. Your purchase is waiting for delivery.</p>}
  {purchase.message?<p className={styles.note}>{purchase.message}</p>:null}
  <div className={styles.actions}>
   {purchase.canApprove&&(buyer||seller)?<button type="button" className={styles.primary} disabled={disabled} onClick={onApprove}>{seller?`Approve sale to ${handle(purchase.buyerHandle)}`:'Approve purchase'}</button>:null}
   {purchase.canAccept&&buyer?<button type="button" className={styles.primary} disabled={disabled} onClick={onAccept}>Accept delivery</button>:null}
   {purchase.canResume?<button type="button" disabled={disabled} onClick={onResume}>{purchase.assetRecoveryRequired?'Refresh received asset':'Resume purchase'}</button>:null}
   {purchase.phase==='review-required'&&purchase.canCancel&&buyer?<button type="button" className={styles.primary} disabled={disabled} onClick={onReview}>Review current quote</button>:null}
   {purchase.canCancel&&(buyer||seller)?<button type="button" disabled={disabled} onClick={onCancel}>{seller?'Decline purchase':'Cancel purchase'}</button>:null}
  </div>
 </article>;
}

function MarketIdentityControl({username,onImport}:{username:string;onImport(file:File):Promise<unknown>}){
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 return <div className={styles.identityRow}><span>{username?handle(username):'Your local identity'}</span><label className={styles.identityImport} title="Open your Identity Record" aria-disabled={busy}>
  <ScanLine size={18} aria-hidden="true"/><input type="file" accept=".svg,.png,image/svg+xml,image/png" aria-label="Open Identity Record" disabled={busy} onChange={event=>{
   const file=event.currentTarget.files?.[0];event.currentTarget.value='';if(!file||busy)return;
   setBusy(true);setError('');void onImport(file).catch(()=>{if(mounted.current)setError('This file could not be opened as a verified Identity Record.');}).finally(()=>{if(mounted.current)setBusy(false);});
  }}/></label>{error?<p role="alert">{error}</p>:null}</div>;
}

export function WildzMarketSheet({service,connected,initialTab='browse',initialOfferId,initialAssetId,onClose,identityControl}:{service:WildzMarketServiceV128|null;connected:boolean;initialTab?:Tab;initialOfferId?:string;initialAssetId?:string;onClose?:()=>void;identityControl?:{username:string;onImport(file:File):Promise<unknown>}}){
 const [panel,setPanel]=useState<{service:WildzMarketServiceV128;purchaseId:string;checkout:BankeizCheckout}>();
 const [tab,setTab]=useState<Tab>(initialOfferId?'activity':initialTab);
 const [discovery,setDiscovery]=useState(initialMarketDiscovery);
 const [mobileColumns,setMobileColumns]=useState<1|2>(2);
 const [detail,setDetail]=useState<{service:WildzMarketServiceV128;listingId?:string;assetId?:string;focusChart?:boolean}|null>(null);
 const [activityScope,setActivityScope]=useState<'all'|'purchases'|'sales'|'listings'|'offers'|'history'>(initialOfferId?'offers':'all');
 const scroll=useRef<HTMLDivElement>(null),exploreScroll=useRef(0);
 const warmup=useMemo(()=>service?getWildzMarketWarmup(service):null,[service]);
 const mounted=useRef(true),live=useRef({service,connected});live.current={service,connected};
 const [view,setView]=useState<{service:WildzMarketServiceV128|null;snapshot:WildzMarketSnapshotV128}>(()=>({service,snapshot:service?.snapshot()??empty}));
 const [uiView,setUiView]=useState<{runtime:ReturnType<typeof createWildzMarketUiActionRuntime>;state:WildzMarketUiActionState}|null>(null);
 const runtime=useMemo(()=>createWildzMarketUiActionRuntime({
  isCurrent:()=>mounted.current&&connected&&live.current.service===service&&live.current.connected,
  onChange:state=>setUiView({runtime,state})
 }),[service,connected]);
 const ui=uiView?.runtime===runtime?uiView.state:runtime.snapshot();
 const snapshot=view.service===service?view.snapshot:service?.snapshot()??empty;
 const unavailable=!connected||!service,busy=Boolean(ui.busy);
 const [selection,setSelection]=useState<{service:WildzMarketServiceV128;id:string}|null>(null);
 const [price,setPrice]=useState<{service:WildzMarketServiceV128;value:string;asset:string}|null>(null);
 const [search,setSearch]=useState('');
 const [page,setPage]=useState(0);
 const [quantity,setQuantity]=useState('1');
 const changeStock=(query:string,index:number,id?:string)=>{
  setSearch(query);setPage(index);setPrice(null);setQuantity('1');
  setSelection(service&&id?{service,id}:null);
 };
 const [listingAttempt,setListingAttempt]=useState<(WildzMarketListingUiAttempt&{service:WildzMarketServiceV128})|null>(null);
 const [review,setReview]=useState<{service:WildzMarketServiceV128;purchaseId:string}|null>(null);
 const stock=useMemo(()=>sellPage(tab==='sell'?snapshot.sellables:[],search,page),[snapshot.sellables,tab,search,page]);
 const choice=stock.rows.find(item=>item.id===(selection?.service===service?selection.id:null))??stock.rows.find(item=>!item.disabledReason)??stock.rows[0];
 const selected=choice?sellableBatch(choice,Number(quantity)):null;
 const assetKey=selected?canonicalPortableCardJson(selected.asset):'';
 const priceText=price?.service===service&&price.asset===assetKey?price.value:'',parsedCents=parseWildzMarketUsdInput(priceText);
 const cents=parsedCents&&BigInt(parsedCents)<=1_000_000_000n?parsedCents:null;
 const savedListing=snapshot.pendingListings?.[0];
 const savedAttempt=savedListing?{request:{asset:savedListing.asset,priceUsdCents:savedListing.priceUsdCents,attemptId:savedListing.attemptId},title:savedListing.title,summary:savedListing.summary}:null;
 const held=service?(listingAttempt?.service===service?listingAttempt:readWildzMarketListingUiAttempt(service)??savedAttempt):null;
 const resaleId=!held&&service&&isWildzHouse(service.binding.ownerHandle)&&!selected?.disabledReason&&selected?.asset.kind==='creature'?selected.asset.assetId:null;
 const resaleCard=resaleId?snapshot.collection?.find(card=>card.assetId===resaleId&&isWildzHouse(card.ownerHandle)):undefined;
 const active=useMemo(()=>snapshot.listings.filter(item=>item.status==='active'),[snapshot.listings]);
 const own=useMemo(()=>snapshot.listings.filter(item=>item.sellerHandle===service?.binding.ownerHandle&&(item.status==='active'||item.status==='reserved'||item.canCancel)),[snapshot.listings,service]);
 // Keep the reviewed purchase first but never resurrect a superseded quote.
 const purchases=useMemo(()=>{
  const items=snapshot.purchases;
  const index=review?.service===service?items.findIndex(item=>item.purchaseId===review.purchaseId):-1;
  return index>0?[items[index]!,...items.slice(0,index),...items.slice(index+1)]:items;
 },[snapshot.purchases,review,service]);
 const offers=snapshot.offers??[];
 const attention=purchases.filter(item=>item.phase!=='completed').length+offers.filter(item=>item.status==='pending'&&item.offer.ownerHandle===service?.binding.ownerHandle).length;
 // A URL is only a selection. Resolve current availability from the same live
 // snapshot as Browse, including after the public service changes on sign-in.
 const [dismissedCard,setDismissedCard]=useState<string>();
 const linkedId=tab==='browse' && !detail && initialAssetId!==dismissedCard ? initialAssetId : undefined;
 const arrival=useMemo(()=>marketCardView(initialAssetId),[initialAssetId]);
 useEffect(()=>arrival?retainMarketCardView(arrival):undefined,[arrival]);
 const carried=linkedId===arrival?.asset.id?arrival:undefined;
 const detailed=linkedId ? active.find(item=>item.asset.kind==='creature' && item.asset.assetId===linkedId)
  : detail?.service===service?snapshot.listings.find(item=>item.listingId===detail.listingId):undefined;
 const history=snapshot.history??[],transfers=snapshot.transfers??[];
 const completeDetailCard=(card:WildzMarketOwnedCard|undefined)=>{if(!card)return undefined;
  if(carried&&card.assetId===carried.asset.id&&card.proofDigest===carried.digest){
   const estimate=carried.estimate?.status==='ready'?carried.estimate.value:null;
   const value=card.value??(estimate?wildzMarketValueBadge(estimate):undefined);
   return {...card,asset:card.asset??carried.asset,value};
  }
  const prepared=warmup?.preparer.peek([card]).get(wildzMarketCardKey(card));return prepared?wildzMarketPreparedCardView(prepared,card):card;};
 const detailedCard=completeDetailCard(linkedId && !detailed ? snapshot.collection?.find(card=>card.assetId===linkedId)
  : detail?.service===service?snapshot.collection?.find(card=>card.assetId===detail.assetId):undefined);
 const listedCard=detailed?.asset.kind==='creature'?completeDetailCard(snapshot.collection?.find(card=>detailed.asset.kind==='creature'&&card.assetId===detailed.asset.assetId&&card.ownerHandle===detailed.sellerHandle)):undefined;
 const arrivalCard=(!detailed&&!detailedCard)?carried?.asset:undefined;
 const detailReady=Boolean(detailed||detailedCard||arrivalCard);
 // Tab visibility and the selected button change together. Only gallery
 // observers and speculative reads may catch up after that paint.
 // The initial read can fail after the first frame. Use the existing subtitle
 // slot for that notice so search, filters and held cards stay under the finger.
 const browseFailure=tab==='browse'&&!detailReady&&!unavailable&&ui.message===refreshFailure;
 const galleryActive=useDeferredValue(tab==='browse'&&!detailReady);
 const visiblePurchases=tab!=='activity'?[]:purchases.filter(item=>activityScope==='all'||activityScope==='purchases'&&item.buyerHandle===service?.binding.ownerHandle||activityScope==='sales'&&item.sellerHandle===service?.binding.ownerHandle);
 const readVisibleValue=useCallback((assetId:string)=>service?.readValue?.(assetId),[service]);
 const changeTab=(next:Tab)=>{setDismissedCard(initialAssetId);setTab(next);setDetail(null);scroll.current?.scrollTo({top:0});};
 useEffect(()=>{
  if(!initialOfferId)return;
  setTab('activity');setActivityScope('offers');setDetail(null);
 },[initialOfferId]);
 const focusedOfferVisible=offers.some(item=>item.offer.offerId===initialOfferId);
 useEffect(()=>{
  if(!focusedOfferVisible||tab!=='activity'||activityScope!=='offers')return;
  const node=Array.from(scroll.current?.querySelectorAll<HTMLElement>('[data-market-offer-id]')??[]).find(node=>node.dataset.marketOfferId===initialOfferId);
  node?.scrollIntoView({block:'center'});node?.focus({preventScroll:true});
 },[initialOfferId,focusedOfferVisible,tab,activityScope]);
 const openDetail=useCallback((listingId:string,focusChart=false)=>{if(service){setDismissedCard(initialAssetId);exploreScroll.current=scroll.current?.scrollTop??0;setDetail({service,listingId,focusChart});scroll.current?.scrollTo({top:0});}},[service,initialAssetId]);

 const visitShop=(shop:string)=>{
  exploreScroll.current=0;
  setDiscovery({...initialMarketDiscovery,shop});
  changeTab("browse");
 };
 const backToListings=()=>{setDismissedCard(initialAssetId);setDetail(null);window.requestAnimationFrame(()=>scroll.current?.scrollTo({top:exploreScroll.current}));};
 const openCardDetail=useCallback((assetId:string,focusChart=false)=>{if(service){setDismissedCard(initialAssetId);exploreScroll.current=scroll.current?.scrollTop??0;setDetail({service,assetId,focusChart});scroll.current?.scrollTo({top:0});}},[service,initialAssetId]);
 const scrollToChart=()=>{const panel=scroll.current?.querySelector<HTMLElement>('[aria-label="Live proof value"]');if(panel){panel.focus({preventScroll:true});panel.scrollIntoView({block:'start',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});}};
 useEffect(()=>{
  if(!detail?.focusChart||!detailReady)return;
  // Finish the card's initial heading focus before honoring the chart shortcut.
  const frame=window.requestAnimationFrame(scrollToChart);
  return()=>window.cancelAnimationFrame(frame);
 },[detail,detailReady]);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 useEffect(()=>{
  if (!shouldRefreshWildzMarket(connected)) return;
  if(!service)return;
  let active=true;
  const unsubscribe=service.subscribe(next=>{if(active&&live.current.service===service)setView(previous=>previous.service===service&&previous.snapshot===next?previous:{service,snapshot:next});});
  const version=marketPublicationVersion();
  const warmed=service.snapshot().status==='ready'&&!arrival;
  let watch:ReturnType<typeof watchMarketCollection>|undefined;
  // A direct card arrival needs the live trading snapshot, not the first
  // fifteen rows of gallery artwork. Browse prepares its visible rows on entry.
  void (arrival?service.read():warmup!.ready()).then(()=>{if(!active||live.current.service!==service)return;
    setView({service,snapshot:service.snapshot()});
    if(service.refreshGallery){
     watch=watchMarketCollection(signal=>service.refreshGallery!(signal),version,()=>document.visibilityState!=='hidden');
     document.addEventListener('visibilitychange',watch.resume);
     window.addEventListener('online',watch.resume);
     if(warmed)watch.resume();
    }}).catch(()=>{if(active)runtime.notice(refreshFailure,true);});
  return()=>{
   active=false;
   if(watch){
    watch.stop();
    document.removeEventListener('visibilitychange',watch.resume);
    window.removeEventListener('online',watch.resume);
   }
   unsubscribe();
   // A same-commit reattachment still owns this read. Only release the
   // service after a real close, disconnect, or change of Explorer.
   queueMicrotask(()=>{
    if(mounted.current&&live.current.service===service&&live.current.connected)return;
    warmup?.cancel();
    service.releaseValue?.();
   });
  };
 },[service,connected,runtime,warmup,arrival]);

 const showResult=(result:WildzMarketResultV128|undefined)=>{if(result)runtime.notice(result.message,result.status==='failed');};
 const refresh=useCallback(()=>{if(service)void runtime.run('Read market',()=>service.read()).then(next=>{if(next&&live.current.service===service){warmup?.update();setView({service,snapshot:next});}});},[service,runtime,warmup]);
 const preview=(listingId:string)=>{
  if(!service)return;
  void runtime.run('Review purchase',()=>service.previewPurchase(listingId)).then(next=>{if(next&&live.current.service===service){setReview({service,purchaseId:next.purchaseId});setView({service,snapshot:service.snapshot()});setDetail(null);setActivityScope('purchases');setTab('activity');scroll.current?.scrollTo({top:0});}});
 };
 const purchaseAction=(kind:'approvePurchase'|'resume'|'accept',purchaseId:string)=>{
  if(!service)return;
  void runtime.run(kind==='approvePurchase'?'Approve terms':kind==='accept'?'Accept delivery':'Resume purchase',()=>service[kind](purchaseId)).then(result=>{
   if(live.current.service!==service||!live.current.connected||!mounted.current)return;
   showResult(result);
   if(result?.status==='checkout'&&result.embedded){
    setPanel({service,purchaseId,checkout:result.embedded});
   }else if(result?.status==='checkout'&&result.checkoutUrl){
    try{window.location.assign(validateWildzCardCheckoutUrlV128(result.checkoutUrl));}
    catch{runtime.notice('The hosted card checkout URL could not be opened. Resume this same purchase to check it.',true);}
   }
  });
 };
 const list=()=>{
  if(!service||unavailable||busy)return;
  if(!held&&(!selected||selected.disabledReason||!cents)){runtime.notice('Choose an available asset and a USD price with at most two decimal places.',true);return;}
  let attemptId:string|undefined;
  void runtime.run(held?'Check listing':'List asset',()=>{
   const exact=retainWildzMarketListingUiAttempt(service,held??{request:{asset:structuredClone(selected!.asset),priceUsdCents:cents!,attemptId:`market:list:${crypto.randomUUID()}`},title:selected!.title,summary:selected!.summary});
   attemptId=exact.request.attemptId;
   setListingAttempt({service,...exact});
   return service.list(exact.request);
  }).then(result=>{
   if(live.current.service!==service||!result)return;
   showResult(result);
   if(result.status==='listed'||result.status==='failed'){if(attemptId)releaseWildzMarketListingUiAttempt(service,attemptId);setListingAttempt(null);if(result.status==='listed'){changeStock('',0);setActivityScope('listings');changeTab('activity');}}
  });
 };

 const updated=detailedCard&&!detailed&&!detailedCard.asset?warmup?.preparer.preview(detailedCard):undefined;
 const selectedCard=listedCard??detailedCard;
 const assetId=tab==='browse'&&!updated?(detailed?.asset.kind==='creature'?detailed.asset.assetId:detailedCard?.assetId):undefined;
 const digest=selectedCard?.proofDigest??'';
 const source=carried?.digest===digest?carried:undefined;
 const assetDetail=tab==='browse'?detailed?<WildzMarketListingDetail onShop={()=>visitShop(detailed.sellerHandle)} listing={detailed} card={listedCard} ownerHandle={service?.binding.ownerHandle??''} busy={busy} unavailable={unavailable} onBack={backToListings} onReview={()=>preview(detailed.listingId)} onManage={()=>{setActivityScope('listings');changeTab('activity');}} onChart={scrollToChart}/>:detailedCard&&updated?.currentDigest?<WildzMarketUpdatedDetail key={detailedCard.assetId+updated.currentDigest} card={detailedCard} digest={updated.currentDigest} imageUrl={updated.imageUrl} onBack={backToListings}/>:detailedCard&&!updated?<WildzMarketOwnedDetail card={detailedCard} onReviewOffers={()=>{setActivityScope('offers');changeTab('activity');}} service={service} busy={busy||unavailable} onBack={backToListings} onChart={scrollToChart} onOffer={async request=>{if(!service?.makeOffer)return;const result=await runtime.run('Send offer',()=>service.makeOffer!(request));showResult(result);if(result?.status==='completed'&&live.current.service===service){setActivityScope('offers');changeTab('activity');}return result;}}/>:null:null;
 return <div className={`wildz-market-sheet ${styles.sheet}`} aria-label="Player market" onKeyDown={event=>{if(event.key==='Escape'&&detailReady){event.stopPropagation();backToListings();}}}>
  {panel && connected && panel.service===service && <BankeizCardPanel checkout={panel.checkout} onDismiss={()=>setPanel(undefined)}
   onCheck={()=>{
    setPanel(undefined);
    if(service?.checkFunding)void runtime.run("Check deposit",()=>service.checkFunding!(panel.purchaseId)).then(showResult);
   }}/>}
  <div className={styles.marketScroll} ref={scroll} data-market-scroll tabIndex={-1}>
   <div className={styles.backdrop} data-tab={tab} aria-hidden="true"><MarketHeaderImage part="forest"/></div>
   <div className={styles.content}>
    <header className={styles.header}><button type="button" className={styles.backLink} onClick={()=>{if(onClose)onClose();else changeTab('browse');}}><ArrowLeft size={22}/>Back to world</button><div className={styles.brand}><MarketHeaderImage part="wordmark"/><span>/</span><span>Market</span></div>{identityControl && <button type="button" className={styles.account} aria-label="View your market activity" onClick={()=>{setActivityScope('all');changeTab('activity');}}><UserRound size={23}/></button>}</header>
    {!detailReady&&tab!=='sell'?<div className={styles.hero}><h2>{tab==='browse'?<>Find your legend.</>:<>Every trade.<br/>All in one place.</>}</h2><p role={browseFailure?'status':undefined}>{browseFailure?refreshFailure:tab==='browse'?'Creatures and resources. Yours to explore.':'Your purchases, sales, offers and ownership history.'}</p></div>:null}
    {tab!=='browse'&&identityControl?<MarketIdentityControl {...identityControl}/>:null}
    {unavailable?<p className={styles.status} role="status">Connect your Receiz ID to browse and trade.</p>:null}
    {!unavailable&&!browseFailure&&(ui.message||snapshot.status==='unavailable'&&snapshot.message)?<p className={styles.status} role="status" data-error={ui.error||undefined}>{ui.message||snapshot.message}</p>:null}
    {assetId ? <MarketAssetScope key={assetId+digest} assetId={assetId} proofDigest={digest} service={service}
      sales={history} transfers={transfers} ask={detailed?.priceUsdCents}
      initialValue={source?.estimate} initialMovement={source?.movement} qr={source?.qr}>
      {assetDetail}
    </MarketAssetScope> : assetDetail}
    {arrivalCard&&<MarketCardArrival asset={arrivalCard} initialMovement={carried?.movement} estimate={carried?.estimate} qr={carried?.qr} status={snapshot.status} onBack={backToListings}/>}
    {linkedId && !detailReady && snapshot.status==="ready" &&
      <p role="status" className={styles.status}>This card isn’t in the current Market results. <button type="button" onClick={backToListings}>Browse all</button></p>}
    {!carried&&<div hidden={tab!=='browse'||detailReady}>
     <MarketGallery active={galleryActive} cardPreparer={warmup?.preparer} mobileColumns={mobileColumns} onMobileColumnsChange={setMobileColumns} listings={active} collection={snapshot.collection} onReadValue={readVisibleValue} onViewCard={openCardDetail} selection={discovery} onChange={setDiscovery} onView={openDetail} loading={snapshot.status==='loading'||ui.busy==='Read market'||Boolean(!unavailable&&!arrival&&!ui.error&&warmup?.opening())} onRefresh={refresh} refreshing={busy} refreshDisabled={unavailable}/>
     {attention?<button type="button" className={styles.activityLink} onClick={()=>{setActivityScope('all');changeTab('activity');}}>{attention} trade{attention===1?'':'s'} to review or resume<ArrowRight size={18}/></button>:null}
     {snapshot.collectionMessage?<p className={styles.note} role="status">{snapshot.collectionMessage}</p>:null}
     {held?<button type="button" className={styles.activityLink} onClick={()=>changeTab('sell')}>Check pending listing · {held.title}</button>:null}
    </div>}
  {tab==='sell'?<section aria-label="Sell an asset" className={styles.stack}>
   <div className={styles.sectionHeading}><h3>Choose what to list</h3><span>From your wallet</span></div>
   {snapshot.sellables.length||held?<div className={styles.sellLayout}><div className={styles.sellForm}>
    {!held&&(snapshot.sellables.length>sellPageSize||search)?<>
     <label className={styles.field}>Search inventory<div className={styles.priceInput}><input type="search" placeholder="Name, type or ID" value={search} disabled={busy} onChange={e=>changeStock(e.target.value,0)}/></div></label>
     {stock.total>sellPageSize?<div className={styles.stockNav}>
      <button type="button" aria-label="Previous assets" disabled={busy||!stock.start} onClick={()=>changeStock(search,stock.start/sellPageSize-1)}><ArrowLeft size={17}/></button>
      <span aria-live="polite">{stock.start+1}–{stock.start+stock.rows.length} of {stock.total.toLocaleString("en-US")}</span>
      <button type="button" aria-label="Next assets" disabled={busy||stock.start+stock.rows.length>=stock.total} onClick={()=>changeStock(search,stock.start/sellPageSize+1)}><ArrowRight size={17}/></button>
     </div>:null}
    </>:null}
    <label className={styles.field}>Asset<select value={held?held.request.attemptId:choice?.id??''} disabled={unavailable||busy||Boolean(held)||!choice} onChange={event=>changeStock(search,page,event.target.value)}>{held?<option value={held.request.attemptId}>{held.title}</option>:stock.rows.length?stock.rows.map(item=><option key={item.id} value={item.id} disabled={Boolean(item.disabledReason)}>{item.title}{item.disabledReason?` · ${item.disabledReason}`:''}</option>):<option value="">Try another search</option>}</select></label>
    {!held&&choice?.maxQuantity&&choice.maxQuantity>1?<label className={styles.field}>Quantity · up to {choice.maxQuantity} per listing
      <div className={styles.priceInput}><input type="number" aria-label="Listing quantity" value={quantity} min={1} max={choice.maxQuantity} inputMode="numeric" disabled={unavailable||busy}
        onChange={e=>{setQuantity(e.target.value);setPrice(null);}}/>
        <button type="button" disabled={unavailable||busy} onClick={()=>{setQuantity(String(choice.maxQuantity));setPrice(null);}}>Max</button>
      </div>
    </label>:null}
    <div className={`wildz-market-consequence ${styles.selection}`}><span className={styles.icon} aria-hidden="true"><AssetIcon kind={held?.request.asset.kind??selected?.kind??'package'}/></span><div><strong>{held?.title??selected?.title??(choice?'Choose a valid quantity':'No matching assets')}</strong><p>{held?.summary??selected?.summary}</p></div></div>
    {service&&resaleCard&&<HouseResalePrice key={wildzMarketCardKey(resaleCard)} service={service} assetId={resaleCard.assetId}
      proofDigest={resaleCard.proofDigest} disabled={busy||unavailable} onSelect={value=>setPrice({service,value,asset:assetKey})}/>}
    <label className={styles.field}>Price in USD<div className={styles.priceInput}><span aria-hidden="true">$</span><input aria-label="Price in USD" inputMode="decimal" autoComplete="off" placeholder="0.00" value={held?formatWildsUsdCents(held.request.priceUsdCents).replace(/[$,]/g,''):priceText} disabled={unavailable||busy||Boolean(held)||!selected||!!selected.disabledReason} onChange={event=>{if(service)setPrice({service,value:event.target.value,asset:assetKey});}}/></div></label>
    {!held&&parsedCents&&!cents?<p className={styles.note}>Maximum listing price is $10,000,000.00.</p>:null}
    <p className={styles.note}>One price for the full selection. You approve the buyer and exact payment before selling.</p>
    {held?<p className={styles.note}>The listing response is pending. Check this same listing to continue.</p>:null}
    <button type="button" className={styles.primary} disabled={unavailable||busy||!held&&(!cents||!selected||Boolean(selected.disabledReason))} onClick={list}>{busy&&ui.busy!=='Read market'?'Checking…':held?'Check listing':`List${cents?` for ${formatWildsUsdCents(cents)}`:' asset'}`}</button>
   </div><aside className={styles.sellPreview} aria-label="Listing preview"><MarketArtwork kind={held?.request.asset.kind??selected?.kind??'package'} large/><div><small>Listing preview · collection artwork</small><h3>{held?.title??selected?.title??(choice?'Choose a valid quantity':'No matching assets')}</h3><p>{handle(service?.binding.ownerHandle??'')}</p><strong>{held||cents?<WildzPrice cents={held?.request.priceUsdCents??cents!}/>:'Set your price'}</strong></div></aside></div>:<div className={styles.empty}><Package size={32}/><h3>Ready for your next listing</h3><p>Available creatures and resource packages appear here after your wallet is ready.</p></div>}
  </section>:null}
  {tab==='activity'?<section aria-label="Market activity" className={styles.stack}>
   <nav className={styles.activityFilters} aria-label="Activity filters">{(['all','purchases','sales','listings','offers','history'] as const).map(scope=><button type="button" key={scope} aria-pressed={activityScope===scope} onClick={()=>setActivityScope(scope)}>{scope==='all'?'All activity':scope==='purchases'?'Purchases':scope==='sales'?'Sales':scope==='offers'?'Offers':scope==='history'?'History':'Listings'}</button>)}</nav>
   {activityScope==='offers'||activityScope==='all'&&offers.length>0?<WildzMarketOffers offers={offers} listings={snapshot.listings} owner={service?.binding.ownerHandle??''} busy={unavailable||busy} onReview={preview} onRespond={(id,outcome)=>{if(service?.respondToOffer)void runtime.run('Respond to offer',()=>service.respondToOffer!(id,outcome)).then(showResult);}}/>:null}
   {visiblePurchases.length?<><div className={styles.sectionHeading}><h3>Purchases and requests</h3></div><div className={styles.purchaseGrid}>{visiblePurchases.map(item=><PurchaseCard key={item.purchaseId} purchase={item} ownerHandle={service?.binding.ownerHandle??''} disabled={unavailable||busy} onApprove={()=>purchaseAction('approvePurchase',item.purchaseId)} onResume={()=>purchaseAction('resume',item.purchaseId)} onAccept={()=>purchaseAction('accept',item.purchaseId)} onReview={()=>preview(item.listingId)} onCancel={()=>{if(service)void runtime.run('Cancel purchase',()=>service.cancel(item.listingId)).then(showResult);}}/>)}</div></>:activityScope!=='listings'&&activityScope!=='offers'&&activityScope!=='history'?<div className={styles.empty}><Clock3 size={30}/><h3>Your trading story starts here</h3><p>Purchases and sales appear here as they move through review, payment and delivery.</p></div>:null}
   {activityScope==='history'?<>{service?.readHistory?<div className={styles.discoveryFooter}><span>Verified trades & ownership changes</span><button type="button" disabled={unavailable||busy} onClick={()=>{if(service?.readHistory)void runtime.run('Load older trades',()=>service.readHistory!()).then(next=>{if(next&&live.current.service===service)setView({service,snapshot:next});});}}>{ui.busy==='Load older trades'?'Checking receipts…':'Load older trades'}</button></div>:null}<WildzMarketTradeHistory sales={history.filter(s=>[s.buyerHandle,s.sellerHandle].includes(service?.binding.ownerHandle??''))} transfers={transfers.filter(t=>[t.fromHandle,t.toHandle].includes(service?.binding.ownerHandle??''))}/></>:null}
   {activityScope==='all'||activityScope==='listings'?<>
   <div className={styles.sectionHeading}><h3>Your listings</h3>
    {service&&own.some(item=>item.status==="active")&&<button type="button" className={styles.shopLink} onClick={()=>visitShop(service.binding.ownerHandle)}>My shop</button>}<span>{own.length} listing{own.length===1?'':'s'}</span></div>
   {own.length?own.map(item=><article className={styles.ownListing} key={item.listingId}>
    <span className={styles.icon} aria-hidden="true"><AssetIcon kind={item.kind}/></span>
    <div className={styles.ownListingDetails}><strong>{item.title}</strong><small>{item.status==='reserved'?'Reserved for a buyer':item.status==='cancelled'?'Purchase closed · withdrawal pending':item.canActivate?'Published · purchase connection pending':'Active listing'} · <WildzPrice cents={item.priceUsdCents}/></small></div>
    <div className={styles.ownListingActions} role="group" aria-label={`Listing actions · ${item.title}`}>
     {item.canActivate&&service?.activateListing?<button type="button" disabled={unavailable||busy} onClick={()=>{if(service?.activateListing)void runtime.run('Enable purchases',()=>service.activateListing!(item.listingId)).then(showResult);}}>Enable purchases</button>:null}
     {item.canCancel?<button type="button" disabled={unavailable||busy} onClick={()=>{if(service)void runtime.run('Cancel listing',()=>service.cancel(item.listingId)).then(showResult);}}>Cancel listing</button>:<span className={styles.badge}>Reserved</span>}
    </div>
   </article>):<p className={styles.empty}>Your active listings appear here. Purchases stay available to resume if a reply is delayed.</p>}
   </>:null}
  </section>:null}
   {tab!=='browse'?<p className={styles.footer}>Prices are in USD. Purchases use the exact Phi amount you review. If your wallet is short, card checkout adds funds to your wallet before purchase approval.</p>:null}
   {snapshot.message&&!unavailable?<details className={styles.marketStatus}><summary>Market status</summary><p>{snapshot.message}</p></details>:null}
   </div>
  </div>
  <nav className={styles.tabs} aria-label="Market views" data-wildz-lens="market">{(['browse','sell','activity'] as const).map(item=><button type="button" key={item} aria-current={tab===item?'page':undefined} onClick={()=>changeTab(item)}>{item==='browse'?<Compass/>:item==='sell'?<Tag/>:<Clock3/>}<span>{item==='browse'?'Explore':item==='sell'?'Sell':'Activity'}</span>{item==='activity'&&attention?<span className={styles.attention}>{attention}</span>:null}</button>)}</nav>
 </div>;
}
