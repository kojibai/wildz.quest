import type {WildzMarketServiceV128,WildzMarketSnapshotV128} from './wildz-market-service-v128';
import {createWildzMarketCardPreparer} from './wildz-market-card-preparation';
import {indexWildzListingCards} from './wildz-market-discovery';
import {wildzMarketGalleryRows} from './wildz-market-gallery-layout';

export const WILDZ_MARKET_PAGE_SIZE=6;
const sessions=new WeakMap<WildzMarketServiceV128,ReturnType<typeof createWildzMarketWarmup>>();

function browseCards(snapshot:WildzMarketSnapshotV128,from=0,to=3){
 const collection=snapshot.collection??[];
 const columns=typeof window==='undefined'||window.matchMedia('(max-width:759px)').matches?2:3;
 // Bound each group independently. A full-width resource can wait behind a
 // half row until the first unlisted creature completes the pair.
 const limit=to*columns,listed=[],resources=[],unlisted=[];
 const excluded=new Set<string>(),seen=new Set<string>();
 let lookup:ReturnType<typeof indexWildzListingCards>|undefined;
 for(const listing of snapshot.listings){
  if(listing.status!=='active'&&listing.status!=='reserved')continue;
  if(listing.asset.kind==='creature'){
   excluded.add(listing.asset.assetId);
   if(listing.status!=='active')continue;
   lookup??=indexWildzListingCards(collection);
   const card=lookup(listing);
   if(card)listed.push(card);
   if(listed.length===limit)break;
  }else if(listing.status==='active'&&resources.length<limit)resources.push(null);
 }
 if(listed.length<limit)for(const card of collection){
  if(!excluded.has(card.assetId))unlisted.push(card);
  if(unlisted.length+listed.length===limit)break;
 }
 return wildzMarketGalleryRows([...listed,...resources,...unlisted],columns,card=>columns===2&&card===null).slice(from,to).flat().flatMap(card=>{if(!card||seen.has(card.assetId))return [];seen.add(card.assetId);return [card];});
}

/** One read and one small first-screen preparation per Explorer service.
 * Navigation reuses verified images; pulse updates never reload listings. */
export function createWildzMarketWarmup(service:WildzMarketServiceV128,preparer=createWildzMarketCardPreparer({onRevision:(prior,next)=>service.showRevision?.(prior,next),readValue:id=>service.readValue?.(id)})){
 let pending:Promise<void>|null=null,loaded=false,controller:AbortController|null=null,cancellation=0;
 let ahead:Promise<unknown>|null=null,aheadController:AbortController|null=null,aheadIdentity='';
 let opening=true;
 const update=()=>preparer.pin(browseCards(service.snapshot()));
 const prefetch=(snapshot:WildzMarketSnapshotV128,generation:number)=>{
  const cards=browseCards(snapshot,3,15),identity=cards.map(card=>`${card.assetId}:${card.proofDigest}:${card.ownerHandle}`).join('|');
  if(!cards.length||generation!==cancellation||ahead&&aheadIdentity===identity)return;
  aheadController?.abort();aheadController=new AbortController();aheadIdentity=identity;
  const operation=preparer.prepare(cards,aheadController.signal).catch(()=>undefined).finally(()=>{if(ahead===operation)ahead=null;});ahead=operation;
 };
 const prepareFirst=(generation=cancellation):Promise<void>=>{
  if(generation!==cancellation)return Promise.reject(new DOMException('Market entry was cancelled.','AbortError'));
  if(pending)return controller?.signal.aborted?pending.catch(()=>undefined).then(()=>prepareFirst(generation)):pending;
  const held=loaded?service.snapshot():null;
  const heldCards=held?browseCards(held):null;
  if(heldCards&&preparer.peek(heldCards).size===heldCards.length){preparer.pin(heldCards);return Promise.resolve();}
  controller=new AbortController();const signal=controller.signal;
  const operation=(async()=>{
   // The collection can arrive before the inbox or listing read finishes.
   // Start the first visible cards immediately, sharing exact-revision work
   // with the gallery. Recheck ordering once current listings are available.
   let started=false;
   const preview=(next:WildzMarketSnapshotV128)=>{
    if(started||signal.aborted||!next.collection?.length)return;
    const cards=browseCards(next);
    if(!cards.length)return;
    preparer.pin(cards);
    started=true;
    void preparer.prepare(cards,signal).catch(()=>undefined);
   };
   let snapshot=held;
   if(!snapshot){
    opening=true;
    preview(service.snapshot());
    const stop=started?undefined:service.subscribe?.(preview);
    try{snapshot=await service.read();}
    finally{stop?.();opening=false;}
   }
   signal.throwIfAborted();
   const cards=heldCards??browseCards(snapshot);
   preparer.pin(cards);
   if(preparer.peek(cards).size!==cards.length)await preparer.prepare(cards,signal);
   loaded=snapshot.status==='ready';
  })().finally(()=>{if(pending===operation)pending=null;});
  pending=operation;return operation;
 };
 const ready=(generation=cancellation)=>prepareFirst(generation).then(()=>{
  if(generation===cancellation)prefetch(service.snapshot(),generation);
 });
 return {preparer,update,opening:()=>opening,cancel(){cancellation++;controller?.abort();aheadController?.abort();},prepareFirst,ready};
}
export function getWildzMarketWarmup(service:WildzMarketServiceV128){
 let session=sessions.get(service);if(!session){session=createWildzMarketWarmup(service);sessions.set(service,session);}return session;
}
