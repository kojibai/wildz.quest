import {isAdmittedWildsCard} from '../play/admitted-inventory';
import type {WildzMarketServiceV128,WildzMarketSnapshotV128,WildzMarketResultV128} from './wildz-market-service-v128';
import type {WildzMarketOwnedCard,WildzMarketTransfer} from '../../lib/receiz/wildz-market-collection';
import {admitWildzMarketOfferMessage,projectWildzMarketOffers,sameWildzMarketOfferOwner,type WildzMarketOfferMessage} from './wildz-market-offers';
import {mergeWildsConversationHistory,type WildsConversation} from '../play/wilds-messenger-core';
import {canonicalPortableCardJson,verifyAnyWildsCard,type PortableCardAsset} from '../play/portable-card';
import {sameWildzPlayerCoordinate} from '../../lib/receiz/wildz-player-coordinate';
import type {WildzMarketValuePort,WildzMarketValueRead} from './wildz-market-value';
import {wildzMarketValueBadge} from './wildz-market-value';
import {createWildzMarketOfferAttemptStore,type WildzMarketOfferAttemptStore} from './wildz-market-offer-attempts';
import type {WildzMarketOffer} from './wildz-market-offers';

// Compare the live row, including the owner head. A delayed display read
// must never supersede a refresh, a transfer or a locally held object.
export function continueMarketCollection(cards:readonly WildzMarketOwnedCard[]|undefined,index:number|undefined,
 prior:WildzMarketOwnedCard,row:WildzMarketOwnedCard){
 if(!cards||index===undefined)return;
 const live=cards[index];
 if(!live||live.asset||!live.claimHead||live.assetId!==prior.assetId||live.proofDigest!==prior.proofDigest||
    live.ownerHandle!==prior.ownerHandle||live.claimHead!==prior.claimHead||live.claimKaiUPulse!==prior.claimKaiUPulse||
    live.assetId!==row.assetId||live.ownerHandle!==row.ownerHandle||live.claimHead!==row.claimHead||
    live.claimKaiUPulse!==row.claimKaiUPulse||row.proofDigest===live.proofDigest)return;
 const next=cards.slice();next[index]=row;return next;
}

// Compare only display fields. A new body remains new input, regardless
// of its claimed digest. Prices and continued cards live in the view only.
export function sameMarketRow(a:WildzMarketOwnedCard|undefined,b:WildzMarketOwnedCard){
 return !!a&&a.assetId===b.assetId&&a.proofDigest===b.proofDigest&&a.ownerHandle===b.ownerHandle&&
  a.title===b.title&&a.claimHead===b.claimHead&&a.claimKaiUPulse===b.claimKaiUPulse&&
  a.artworkOwnerHandle===b.artworkOwnerHandle&&a.artworkUrl===b.artworkUrl&&a.asset===b.asset;
}
export function sameMarketTransfers(a:readonly WildzMarketTransfer[],b:readonly WildzMarketTransfer[]){
 return a.length===b.length&&a.every((item,i)=>{
  const row=b[i]!;
  return item.id===row.id&&item.assetId===row.assetId&&item.headReference===row.headReference&&
   item.fromHandle===row.fromHandle&&item.toHandle===row.toHandle&&item.kaiUPulse===row.kaiUPulse;
 });
}

class InvalidOffer extends Error {}

export function withWildzMarketCommunity(base:WildzMarketServiceV128,input:Readonly<{
 currentIdentity():WildzMarketServiceV128['binding'];
 readCollection(paint:boolean,signal?:AbortSignal):Promise<Readonly<{cards:readonly WildzMarketOwnedCard[];transfers:readonly WildzMarketTransfer[]}>>;
 readOwnCards?():readonly PortableCardAsset[];
 readConversations():Promise<readonly WildsConversation[]>;
 subscribeConversations?(listener:(conversations:readonly WildsConversation[])=>void):()=>void;
 publish(message:WildzMarketOfferMessage,peerHandle:string):Promise<void>;
 value?:WildzMarketValuePort;
 offerAttempts?:WildzMarketOfferAttemptStore;
}>):WildzMarketServiceV128{
 const listeners=new Set<(snapshot:WildzMarketSnapshotV128)=>void>();
 let cards:readonly WildzMarketOwnedCard[]=[],conversations:readonly WildsConversation[]=[],collectionMessage='',communityLoaded=false;
 let transfers:readonly WildzMarketTransfer[]=[];
 const attempts=input.offerAttempts??createWildzMarketOfferAttemptStore(base.binding);
 let pendingOffers:readonly WildzMarketOffer[]=[];
 let snapshot=base.snapshot(),busy=false,unsubscribe:(()=>void)|null=null,unsubscribeConversations:(()=>void)|null=null;
 const current=()=>{const binding=input.currentIdentity();if(binding.ownerHandle!==base.binding.ownerHandle||binding.keyId!==base.binding.keyId)throw Error('The Explorer changed. Reopen Market.');};
 // Market prices are display-only. Only refreshed claims and inbox changes
 // affect offers, so a chart tick never needs to replay the message history.
 let projectedMessages:typeof conversations|undefined;
 const cardIndex=new Map<string,number>();
 let offers:WildzMarketSnapshotV128['offers'];
 const project=(next=base.snapshot())=>{
  if(conversations!==projectedMessages){
   offers=projectWildzMarketOffers(conversations,base.binding.ownerHandle,cards);
   projectedMessages=conversations;
  }
  snapshot={...next,collection:cards,transfers,pendingOffers,offers,collectionMessage};
  return snapshot;
 };
 const emit=()=>{current();const next=project();for(const listener of listeners)listener(next);return next;};
 let directory:readonly WildzMarketOwnedCard[]=[];
 let generation=0;
 const readDirectory=async(paint:boolean,signal?:AbortSignal)=>{
   const request=++generation;
   const value=await input.readCollection(paint,signal);
   if(signal?.aborted||request!==generation){
    if(!paint)throw Error('The market changed. Refresh the current owner.');
    return;
   }
   current();
   if(signal&&directory.length===value.cards.length&&value.cards.every((card,i)=>sameMarketRow(directory[i],card))&&
     sameMarketTransfers(transfers,value.transfers))return;
   let held:Map<string,PortableCardAsset>|undefined;
   cards=value.cards.map(card=>{
    const i=cardIndex.get(card.assetId),prior=i===undefined?undefined:cards[i];
    if(signal&&i!==undefined&&prior&&sameMarketRow(directory[i],card))return prior;
    const price=prior&&prior.proofDigest===card.proofDigest&&prior.ownerHandle===card.ownerHandle?prior.value:undefined;
    let asset:PortableCardAsset|undefined;
    if(sameWildzPlayerCoordinate(card.ownerHandle,base.binding.ownerHandle)){
     held??=new Map((input.readOwnCards?.()??[]).map(asset=>[asset.id,asset]));
     const local=held.get(card.assetId);
     if(local?.proof.digest===card.proofDigest&&(isAdmittedWildsCard(local)||verifyAnyWildsCard(local).ok))asset=local;
    }
    return {...card,...(asset?{asset}:{}),...(price?{value:price}:{})};
   });
   directory=value.cards;
   projectedMessages=undefined;
   cardIndex.clear();
   cards.forEach((card,index)=>{if(!cardIndex.has(card.assetId))cardIndex.set(card.assetId,index);});
   transfers=value.transfers;communityLoaded=true;collectionMessage='';
   if(paint&&listeners.size)emit();
 };
 const refreshCommunity=async(paint=false)=>{
  const collection=readDirectory(paint);
  const results=await Promise.allSettled([collection,input.readConversations()]);current();
  if(results[0].status==='rejected')collectionMessage=cards.length?'Showing saved collection. Refresh to check current owners.':'The owned creature collection could not refresh. Listings remain available.';
  if(results[1].status==='fulfilled')conversations=mergeWildsConversationHistory(conversations,results[1].value);
  return results[0].status==='fulfilled'&&results[1].status==='fulfilled';
 };
 const locked=async(action:()=>Promise<WildzMarketResultV128>)=>{
  if(busy)return {status:'pending' as const,message:'Check the same offer after the current action finishes.'};
  current();busy=true;try{return await action();}catch(cause){return {status:cause instanceof InvalidOffer?'failed' as const:'pending' as const,message:cause instanceof Error?cause.message:'Check the same offer again.'};}finally{busy=false;try{emit();}catch{/* Old identity cannot update the new Explorer. */}}
 };
 const publish=async(message:WildzMarketOfferMessage)=>{
  const peer=base.binding.ownerHandle===message.offer.ownerHandle?message.offer.buyerHandle:message.offer.ownerHandle;
  const admitted=admitWildzMarketOfferMessage(message,base.binding.ownerHandle,peer);await input.publish(admitted,peer);current();
  const next=await input.readConversations();current();conversations=mergeWildsConversationHistory(conversations,next);
  if(admitted.kind==='market-offer-response'){
   const reply=project().offers?.find(item=>item.offer.offerId===admitted.offer.offerId);
   if(!reply||reply.status!==admitted.outcome||reply.listingId!==admitted.listingId
    ||canonicalPortableCardJson(reply.offer)!==canonicalPortableCardJson(admitted.offer)){
    throw Error('Your response is awaiting confirmation in Messages. Check this same offer again.');
   }
  }
 };
 const service:WildzMarketServiceV128={...base,
  snapshot:()=>project(),
  releaseValue:()=>input.value?.release?.(),
  ...(base.readHistory?{async readHistory(){await base.readHistory!();current();return emit();}}:{}),
  async refreshGallery(signal){
   if(!signal.aborted&&!busy)await readDirectory(true,signal);
  },
  showRevision(prior,row){
   current();
   const next=continueMarketCollection(cards,cardIndex.get(prior.assetId),prior,row);
   if(next){cards=next;emit();}
  },
  async readValue(id){
   current();
   const original=cards[cardIndex.get(id)??-1];
   let result:WildzMarketValueRead;
   try{result=input.value?await input.value.read(id):{status:'unavailable',message:'No local valuation is available for this card yet.'};}
   catch{result={status:'unavailable',message:'Value could not refresh. Open the chart to retry.'};}
   current();
   const index=cardIndex.get(id),card=index===undefined?undefined:cards[index];
   if(index===undefined||!card)return result;
   let updated:WildzMarketOwnedCard;
   if(result.status==='ready'){
    const projection=result.value;
    if(projection.assetId!==id||card.proofDigest!==projection.proofDigest)return result;
    const value=wildzMarketValueBadge(projection),prior=card.value;
    if(prior&&!card.valueUnavailable&&prior.valuationKaiUPulse===value.valuationKaiUPulse&&prior.proofValuePhiMicro===value.proofValuePhiMicro
     &&prior.displayUsdCents===value.displayUsdCents&&prior.algorithm===value.algorithm&&prior.changeBps===value.changeBps)return result;
    updated={...card,valueUnavailable:undefined,value};
   }else{
    if(card!==original||card.valueUnavailable===result.message)return result;
    updated={...card,valueUnavailable:result.message};
   }
   const next=cards.slice();next[index]=updated;cards=next;emit();return result;
  },
  subscribe(listener){current();listeners.add(listener);if(!unsubscribe)unsubscribe=base.subscribe(next=>{try{current();project(next);for(const listener of listeners)listener(snapshot);}catch{/* disposed identity */}});
   if(!unsubscribeConversations&&input.subscribeConversations)unsubscribeConversations=input.subscribeConversations(next=>{try{current();conversations=mergeWildsConversationHistory(conversations,next);emit();}catch{/* disposed identity */}});
   return()=>{listeners.delete(listener);if(!listeners.size){unsubscribe?.();unsubscribe=null;unsubscribeConversations?.();unsubscribeConversations=null;}};},
  async read(){const results=await Promise.allSettled([base.read(),refreshCommunity(true)]);current();
   try{pendingOffers=attempts.load();}catch{collectionMessage='Saved offer terms could not be read. Sending new offers requires working local storage.';}
   emit();if(results[0].status==='rejected'&&!communityLoaded)throw results[0].reason;
   if(results[0].status==='rejected')snapshot={...snapshot,message:results[0].reason instanceof Error?results[0].reason.message:'Purchase source could not refresh.'};return snapshot;},
  makeOffer:request=>locked(async()=>{
   if(!await refreshCommunity())throw Error('Refresh the current owner and Messages before sending this offer.');
   const card=cards[cardIndex.get(request.assetId)??-1];if(!card)throw new InvalidOffer('This card is no longer in the public owned collection.');
   pendingOffers=attempts.load();const held=pendingOffers.find(v=>v.offerId===request.attemptId);
   if(held&&(held.assetId!==request.assetId||held.priceUsdCents!==request.priceUsdCents))throw new InvalidOffer('This saved offer has different terms.');
   const candidate={schema:'wildz.market-offer.v1' as const,offerId:request.attemptId,assetId:card.assetId,title:card.title,proofDigest:card.proofDigest,
    buyerHandle:base.binding.ownerHandle,ownerHandle:card.ownerHandle,claimKaiUPulse:card.claimKaiUPulse,claimHead:card.claimHead,priceUsdCents:request.priceUsdCents};
   let offer:WildzMarketOffer;try{offer=admitWildzMarketOfferMessage({kind:'market-offer',offer:held??candidate},base.binding.ownerHandle,(held??candidate).ownerHandle).offer;}catch{throw new InvalidOffer('Choose another player’s creature and a valid USD offer.');}
   const prior=project().offers?.find(item=>item.offer.offerId===offer.offerId);
   if(prior&&canonicalPortableCardJson(prior.offer)!==canonicalPortableCardJson(offer))throw new InvalidOffer('This saved offer has different terms. Start a new offer.');
   if(prior){pendingOffers=pendingOffers.filter(v=>v.offerId!==offer.offerId);attempts.write(pendingOffers);return {status:'completed',message:'This exact offer is already in Messages and Market.'};}
   if(!sameWildzMarketOfferOwner(card,offer)){pendingOffers=pendingOffers.filter(v=>v.offerId!==offer.offerId);attempts.write(pendingOffers);throw new InvalidOffer('The owner changed. Send a new offer to the current owner.');}
   if(!held){if(pendingOffers.length>=32)throw new InvalidOffer('Check your saved offers before sending another.');pendingOffers=[...pendingOffers,offer];attempts.write(pendingOffers);}
   await publish({kind:'market-offer',offer});
   if(!project().offers?.some(v=>v.offer.offerId===offer.offerId&&canonicalPortableCardJson(v.offer)===canonicalPortableCardJson(offer)))return {status:'pending',message:'Check this same offer to confirm that it reached Messages.'};
   pendingOffers=pendingOffers.filter(v=>v.offerId!==offer.offerId);attempts.write(pendingOffers);return {status:'completed',message:'Offer sent. The owner can review it in Messages and Market.'};
  }),
  respondToOffer:(id,outcome)=>locked(async()=>{
   if(!await refreshCommunity())throw Error('Refresh the current owner and Messages before responding.');
   const item=project().offers?.find(item=>item.offer.offerId===id);if(!item)throw Error('The original offer is unavailable.');
   const offer=item.offer,owner=base.binding.ownerHandle;
   const acceptedRetry=item.status==='accepted'&&outcome==='accepted';
   // A buyer's duplicate reply grants no seller source authority. The named
   // seller may explicitly recover the original accepted purchase connection.
   if(item.status===outcome&&(!acceptedRetry||owner!==offer.ownerHandle))return {status:'completed',message:`This offer is already ${outcome}.`,...(item.listingId?{listingId:item.listingId}:{})};
   if(item.status!=='pending'&&!acceptedRetry)throw Error('This offer is no longer available.');
   if(outcome==='withdrawn'?owner!==offer.buyerHandle:owner!==offer.ownerHandle)throw Error('Only the named participant may respond to this offer.');
   if(outcome==='accepted'){
    const card=cards[cardIndex.get(offer.assetId)??-1];if(!card)throw Error('The current card could not be checked. Retry this same offer to confirm its owner.');
    if(!sameWildzMarketOfferOwner(card,offer))throw Error('The owner changed. A new offer is required.');
    await base.read();current();
    const exactListing=(listingId:string)=>base.snapshot().listings.find(listing=>listing.listingId===listingId&&listing.asset.kind==='creature'&&listing.asset.assetId===offer.assetId&&listing.sellerHandle===owner&&listing.priceUsdCents===offer.priceUsdCents);
    const enablePurchases=async(listingId:string):Promise<WildzMarketResultV128|undefined>=>{
     const original=exactListing(listingId);
     if(!original||original.status!=='active')return {status:'pending',listingId,message:'Check the original listing. Its exact purchase connection is not available.'};
     if(original.canActivate){
      if(!base.activateListing)return {status:'pending',listingId,message:'Reopen this same offer to finish its purchase connection.'};
      const connected=await base.activateListing(listingId);current();
      if(connected.status!=='listed')return connected;
      if(connected.listingId!==listingId)return {status:'pending',listingId,message:'The original purchase connection could not be confirmed. Retry this same offer.'};
     }
     const ready=exactListing(listingId);
     if(!ready||ready.status!=='active'||ready.canActivate!==false)return {status:'pending',listingId,message:'Purchase connection pending. Retry this same offer to check the original native listing.'};
    };
    if(acceptedRetry){
     if(!item.listingId)throw Error('The original accepted listing is unavailable.');
     const original=exactListing(item.listingId);
     if(original&&original.status!=='active')return {status:'completed',listingId:item.listingId,message:'This offer is already accepted. Keep the original purchase and its current listing state.'};
     const pending=await enablePurchases(item.listingId);if(pending)return pending;
     return {status:'completed',listingId:item.listingId,message:'The original accepted offer is ready for purchase review. Payment and delivery still require the normal purchase approvals.'};
    }
    const active=base.snapshot().listings.find(listing=>listing.asset.kind==='creature'&&listing.asset.assetId===offer.assetId&&listing.sellerHandle===owner&&(listing.status==='active'||listing.status==='reserved'));
    if(active?.status==='reserved')throw Error('Resolve the existing purchase before accepting another offer.');
    let listingId=active?.priceUsdCents===offer.priceUsdCents?active.listingId:undefined;
    if(active&&!listingId){const cancelled=await base.cancel(active.listingId);current();if(cancelled.status!=='cancelled')return cancelled;}
    if(!listingId){const result=await base.list({asset:{kind:'creature',assetId:offer.assetId},priceUsdCents:offer.priceUsdCents,attemptId:`${offer.offerId}:accept`});current();
     if(result.status!=='listed'||!result.listingId)return result;listingId=result.listingId;}
    const pending=await enablePurchases(listingId);if(pending)return pending;
    await publish({kind:'market-offer-response',offer,outcome,listingId});return {status:'listed',listingId,message:'Offer accepted. The buyer can review this exact price; payment and delivery still require the normal purchase approvals.'};
   }
   await publish({kind:'market-offer-response',offer,outcome});return {status:'completed',message:outcome==='declined'?'Offer declined. The buyer has been notified.':'Offer withdrawn. The owner has been notified.'};
  })
 };
 return service;
}

export async function readWildzMarketCollection(fetcher:typeof fetch=fetch,signal?:AbortSignal):Promise<Readonly<{cards:readonly WildzMarketOwnedCard[];transfers:readonly WildzMarketTransfer[]}>>{
 const response=await fetcher('/api/wilds/market/collection',{credentials:'omit',cache:'no-store',headers:{'x-wildz-market':'browse'},signal});
 signal?.throwIfAborted();
 const value=await response.json();
 if(!response.ok||value?.ok!==true||!Array.isArray(value.cards))throw Error('The owned creature collection is unavailable.');
 // Display transport only. Every offer refreshes, every sale re-admits source custody.
 return {cards:value.cards,transfers:Array.isArray(value.transfers)?value.transfers:[]};
}

// Only concurrent public gallery reads share transport. Offers and responses
// always issue their own fresh read, even during a background gallery warmup.
const browsing=new WeakMap<typeof fetch,ReturnType<typeof readWildzMarketCollection>>();
export function browseWildzMarketCollection(fetcher:typeof fetch=fetch){
 const pending=browsing.get(fetcher);
 if(pending)return pending;
 const work=readWildzMarketCollection(fetcher).finally(()=>browsing.delete(fetcher));
 browsing.set(fetcher,work);
 return work;
}
