import type {WildzMarketOwnedCard} from '../../lib/receiz/wildz-market-collection';
import {parseWildzPlayerCoordinate,sameWildzPlayerCoordinate} from '../../lib/receiz/wildz-player-coordinate';
import {parsePublicWildsCardRecord} from '../play/public-card-record';
import {verifyAnyWildsCard,type PortableCardAsset} from '../play/portable-card';
import {marketCardView} from '../play/standalone-card-handoff';
import {renderWildsCardSvg} from '../play/card-svg';
import {createWildzMarketGalleryImage} from './wildz-market-gallery-image';
import {takeGalleryFront} from './gallery-front-url';

const CACHE_LIMIT=48;
// Generated artwork lives only as long as a prepared view. Original inventory
// objects may live for the entire game session and must not retain every URI.
const objectArtwork=new WeakMap<WildzMarketOwnedCard,{digest:string;url:string|Blob}>();
export function marketGalleryBlob(card:WildzMarketOwnedCard) {
 const local=objectArtwork.get(card);
 return local?.digest===card.proofDigest && typeof local.url!=="string" ? local.url : null;
}
const abortError=()=>new DOMException('Card preparation was cancelled.','AbortError');
const assertActive=(signal?:AbortSignal)=>{if(signal?.aborted)throw abortError();};

export function wildzMarketCardKey(card:WildzMarketOwnedCard){
 const owner=parseWildzPlayerCoordinate(card.ownerHandle || card.artworkOwnerHandle || "");
 return `${card.assetId}:${card.proofDigest}:${owner?.actorId??card.ownerHandle}${card.claimHead?":"+card.claimHead:""}`;
}

export function wildzMarketCardImageUrl(card:WildzMarketOwnedCard){
 const local=objectArtwork.get(card);
 if(local?.digest===card.proofDigest&&typeof local.url==="string")return local.url;
 if(process.env.NODE_ENV==='development'&&card.artworkUrl?.startsWith('/test-fixtures/market/cards/'))return card.artworkUrl;
 const owner=parseWildzPlayerCoordinate(card.ownerHandle || card.artworkOwnerHandle || "");
 if(!owner)throw Error('The card owner could not be resolved.');
 return `/api/cards/${encodeURIComponent(card.assetId)}/image?profile=${encodeURIComponent(owner.actorId)}&digest=${encodeURIComponent(card.proofDigest)}`;
}

/** Share exact revisions while allowing an abandoned page to release its work.
 * A second reader keeps a pending task alive; completed tasks retain at most 48 cards. */
function taskCache<T>(pinned:(key:string)=>boolean=()=>false){
 type Entry={promise:Promise<T>;controller:AbortController;users:number;settled:boolean};
 const entries=new Map<string,Entry>();
 return (key:string,task:(signal:AbortSignal)=>Promise<T>,signal?:AbortSignal):Promise<T>=>{
  assertActive(signal);
  let entry=entries.get(key);
  if(!entry){
   const controller=new AbortController();
   entry={controller,users:0,settled:false,promise:Promise.resolve().then(()=>task(controller.signal))};
   const held=entry;
   void held.promise.then(()=>{held.settled=true;},()=>{held.settled=true;if(entries.get(key)===held)entries.delete(key);});
   if(entries.size>=CACHE_LIMIT){const oldest=[...entries.keys()].find(key=>!pinned(key));if(oldest)entries.delete(oldest);}
   entries.set(key,entry);
  }else{entries.delete(key);entries.set(key,entry);}
  const held=entry;held.users++;
  return new Promise<T>((resolve,reject)=>{
   let finished=false;
   const finish=()=>{
    if(finished)return false;finished=true;signal?.removeEventListener('abort',cancel);held.users--;
    if(!held.users&&!held.settled){held.controller.abort();if(entries.get(key)===held)entries.delete(key);}
    return true;
   };
   const cancel=()=>{if(finish())reject(abortError());};
   signal?.addEventListener('abort',cancel,{once:true});
   held.promise.then(value=>{if(finish())resolve(value);},cause=>{if(finish())reject(cause);});
   if(signal?.aborted)cancel();
  });
 };
}

// A market directory can still point at the uploaded revision after the
// creature grows. Only a complete object carrying the very same witnessed
// owner and birth proof can continue that display. Never relabel a digest.
class ContinuedCard extends Error {
 constructor(readonly row:WildzMarketOwnedCard){super('The public card has continued.');}
}
async function continuedCard(card:WildzMarketOwnedCard,record:NonNullable<ReturnType<typeof parsePublicWildsCardRecord>>){
 if(!card.ownerHandle||!card.claimHead?.startsWith('upload:')||!record.ownershipClaims?.length)return;
 const {verifyWildzPublishedOwnershipClaims,verifiedWildzUploadOwnershipProjection,wildzUploadCardRootDigest}=
  await import('../../lib/receiz/wildz-upload-ownership');
 const claims=await verifyWildzPublishedOwnershipClaims(record.ownershipClaims);
 const {heads,conflicts}=(await import('../../lib/receiz/wildz-ownership-reconcile')).latestWildzOwnershipClaims(claims);
 const head=heads.get(card.assetId);
 if(!head||conflicts.has(card.assetId)||head.headReference!==card.claimHead||
    !sameWildzPlayerCoordinate(head.ownerReceizId,card.ownerHandle)||head.witnessedKaiUPulse!==card.claimKaiUPulse)return;
 const signed=claims.find(row=>verifiedWildzUploadOwnershipProjection(row)?.headReference===head.headReference);
 if(!signed||signed.claim.cardRootDigest!==wildzUploadCardRootDigest(record.asset))return;
 return {assetId:card.assetId,proofDigest:record.asset.proof.digest,title:record.asset.manifest.name,
  ownerHandle:card.ownerHandle,claimHead:card.claimHead,claimKaiUPulse:card.claimKaiUPulse};
}
class ChangedMarketArtwork extends Error {
 constructor(readonly imageUrl:string, readonly currentDigest?:string){super('This exact card revision has changed.');}
}
const readCache=taskCache<PortableCardAsset>();
export function readWildzMarketCard(card:WildzMarketOwnedCard,signal?:AbortSignal):Promise<PortableCardAsset>{
 return readCache(wildzMarketCardKey(card),async workSignal=>{
  assertActive(workSignal);
  if(card.asset){
   if(card.asset.id!==card.assetId||card.asset.proof.digest!==card.proofDigest||!verifyAnyWildsCard(card.asset).ok)throw Error('This exact card revision could not be verified.');
   return card.asset;
  }
  const carried=marketCardView(card.assetId);
  if(carried?.digest===card.proofDigest&&verifyAnyWildsCard(carried.asset).ok)return carried.asset;
  const owner=parseWildzPlayerCoordinate(card.ownerHandle || card.artworkOwnerHandle || "");
  if(!owner)throw Error('The card owner could not be resolved.');
  const path=`/api/cards/${encodeURIComponent(card.assetId)}`;
  const options={credentials:'omit',signal:AbortSignal.any([workSignal,AbortSignal.timeout(15000)]),cache:'no-store'} as const;
  let response=await fetch(`${path}?profile=${encodeURIComponent(owner.actorId)}&digest=${encodeURIComponent(card.proofDigest)}&view=market${card.claimHead?.startsWith("upload:")?"&revision=complete":""}`,options);
  // Read the immutable complete object for display; a current-owner claim is
  // independently carried by the collection and is never inferred from art.
  if(response.status===404)response=await fetch(path,options);
  if(response.status===409){
   const preview=await response.json();assertActive(workSignal);
   if(preview?.error==='wildz_public_card_revision_changed'&&preview.assetId===card.assetId&&preview.currentRecord){
    const record=parsePublicWildsCardRecord(preview.currentRecord);
    if(record?.assetId===card.assetId&&record.asset.proof.digest===preview.currentDigest&&preview.currentDigest!==card.proofDigest){
     const next=await continuedCard(card,record);assertActive(workSignal);
     if(next){
      // The regular price, image and detail readers share this exact object.
      await readCache(wildzMarketCardKey(next),async()=>record.asset,workSignal);
      throw new ContinuedCard(next);
     }
     throw new ChangedMarketArtwork(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(renderWildsCardSvg(record.asset))}`,preview.currentDigest);
    }
   }
   if(preview?.error==='wildz_public_card_revision_changed'&&preview.assetId===card.assetId&&
      typeof preview.artwork==='string'&&preview.artwork.startsWith('<svg')){
    throw new ChangedMarketArtwork(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(preview.artwork)}`,
      typeof preview.currentDigest==='string'&&/^sha256:[a-f0-9]{64}$/.test(preview.currentDigest)&&preview.currentDigest!==card.proofDigest
        ?preview.currentDigest:undefined);
   }
  }
  if(!response.ok)throw Error('This exact card revision could not be loaded.');
  const text=await response.text();assertActive(workSignal);
  const payload=JSON.parse(text),record=parsePublicWildsCardRecord(payload.record);
  if(payload.ok!==true||record?.assetId!==card.assetId||record.asset.proof.digest!==card.proofDigest)throw Error('This exact card revision could not be loaded. Refresh the collection.');
  return record.asset;
 },signal);
}

export function decodeWildzMarketCardImage(src:string,signal?:AbortSignal):Promise<void>{
 assertActive(signal);
 return new Promise((resolve,reject)=>{
  const image=new window.Image();let finished=false;
  const finish=(cause?:unknown)=>{
   if(finished)return;finished=true;clearTimeout(timer);signal?.removeEventListener('abort',cancel);image.onload=null;image.onerror=null;
   if(cause){image.src='';reject(cause);}else resolve();
  };
  const cancel=()=>finish(abortError());
  const timer=setTimeout(()=>finish(Error('The card image could not be loaded.')),15000);
  signal?.addEventListener('abort',cancel,{once:true});
  image.onerror=()=>finish(Error('The card image could not be loaded.'));
  image.onload=()=>{void (async()=>{try{if(image.decode)await image.decode();assertActive(signal);if(!image.naturalWidth||!image.naturalHeight)throw Error('The card image is unavailable.');finish();}catch(cause){finish(cause);}})();};
  image.decoding='async';image.src=src;
  if(signal?.aborted)cancel();
 });
}

export type PreparedWildzMarketGalleryCard=Readonly<{key:string;card:WildzMarketOwnedCard;imageUrl:string|Blob}>;
export type PreparedWildzMarketCard=Readonly<{key:string;card:WildzMarketOwnedCard&{asset:PortableCardAsset};imageUrl:string;galleryImageUrl:string|Blob}>;

const withoutAsset=(card:WildzMarketOwnedCard)=>{const {asset,...metadata}=card;void asset;return metadata;};

export function wildzMarketPreparedCardView(prepared:PreparedWildzMarketCard,current:WildzMarketOwnedCard){
 if(prepared.key!==wildzMarketCardKey(current))throw Error('The prepared card revision does not match.');
 const card={...prepared.card,...current,asset:prepared.card.asset};
 objectArtwork.set(card,{digest:card.proofDigest,url:prepared.imageUrl});
 return card;
}

/** Publish a whole visible page only after its real images and local values are ready. */
export function createWildzMarketCardPreparer({onRevision,readCard=readWildzMarketCard,decodeImage=decodeWildzMarketCardImage,readValue,createGalleryImage=createWildzMarketGalleryImage}:{
 onRevision?(prior:WildzMarketOwnedCard,next:WildzMarketOwnedCard):void;
 readCard?(card:WildzMarketOwnedCard,signal?:AbortSignal):Promise<PortableCardAsset>;
 decodeImage?(url:string,signal?:AbortSignal):Promise<void>;
 readValue?(assetId:string):void|Promise<unknown>;
 createGalleryImage?(url:string,signal?:AbortSignal):Promise<string>;
}={}){
 const pinned=new Set<string>(),nearby=new Set<string>();
 const retained=(key:string)=>pinned.has(key)||nearby.has(key);
 const preparedCache=taskCache<PreparedWildzMarketCard>(retained);
 const completed=new Map<string,PreparedWildzMarketCard>();
 // Share a compact tile only for the very same live record and decoded
 // front. A new price, owner snapshot or replaced front invalidates it.
 const views=new WeakMap<WildzMarketOwnedCard,{front:PreparedWildzMarketGalleryCard;view:PreparedWildzMarketGalleryCard}>();
 const gallery=new Map<string,PreparedWildzMarketGalleryCard>();let galleryKeys:Set<string>|null=null;
 // Scroll and measurement updates share the same read-only view. A new
 // collection (even a price-only change) or any changed front invalidates it.
 let snapshots:WeakMap<readonly WildzMarketOwnedCard[],ReadonlyMap<string,PreparedWildzMarketGalleryCard>>|undefined;
 // Read-only fronts must never enter the exact card, price or trade caches.
 const previews=new Map<string,{imageUrl:string;currentDigest?:string}>();
 const api={retryPreviews(){previews.clear();},preview(card:WildzMarketOwnedCard){return previews.get(wildzMarketCardKey(card));},retainGallery(cards:readonly WildzMarketOwnedCard[]){
  galleryKeys=new Set(cards.map(wildzMarketCardKey));
  for(const key of previews.keys())if(!galleryKeys.has(key))previews.delete(key);
  for(const key of gallery.keys())if(!galleryKeys.has(key)){gallery.delete(key);snapshots=undefined;}
 },peekGallery(cards:readonly WildzMarketOwnedCard[]):ReadonlyMap<string,PreparedWildzMarketGalleryCard>{
  const snapshot=snapshots?.get(cards);
  if(snapshot)return snapshot;
  const result=new Map<string,PreparedWildzMarketGalleryCard>();
  for(const current of cards){
   const key=wildzMarketCardKey(current),held=gallery.get(key);
   if(!held)continue;
   const cached=views.get(current);
   if(cached?.front===held){result.set(key,cached.view);continue;}
   const card={...held.card,...withoutAsset(current)};
   objectArtwork.set(card,{digest:card.proofDigest,url:held.imageUrl});
   const view={...held,card};
   views.set(current,{front:held,view});
   result.set(key,view);
  }
  (snapshots??=new WeakMap()).set(cards,result);
  return result;
 },async read(card:WildzMarketOwnedCard,signal?:AbortSignal){
  assertActive(signal);
  const key=wildzMarketCardKey(card);
  if(!card.asset&&previews.has(key))throw Error("This exact card revision has changed.");
  return completed.get(key)?.card.asset??await readCard(card,signal);
 },pin(cards:readonly WildzMarketOwnedCard[]){pinned.clear();cards.slice(0,6).forEach(card=>pinned.add(wildzMarketCardKey(card)));},protect(cards:readonly WildzMarketOwnedCard[]){nearby.clear();cards.slice(0,36).forEach(card=>nearby.add(wildzMarketCardKey(card)));},peek(cards:readonly WildzMarketOwnedCard[]){
  return new Map(cards.flatMap(card=>{const key=wildzMarketCardKey(card),ready=completed.get(key);return ready?[[key,ready] as const]:[];}));
 },async prepare(cards:readonly WildzMarketOwnedCard[],signal?:AbortSignal,onReady?:(card:PreparedWildzMarketCard)=>void):Promise<readonly PreparedWildzMarketCard[]>{
  const unique=[...new Map(cards.map(card=>[wildzMarketCardKey(card),card])).values()];
  const ready:(PreparedWildzMarketCard|null)[]=Array(unique.length).fill(null);let next=0;
  await Promise.all(Array.from({length:Math.min(4,unique.length)},async()=>{
   while(next<unique.length){
    assertActive(signal);const index=next++,card=unique[index]!;
    try{ready[index]=await preparedCache(wildzMarketCardKey(card),async workSignal=>{
     const key=wildzMarketCardKey(card);
     if(!card.asset&&previews.has(key))throw Error("This exact card revision has changed.");
     previews.delete(key);
     const asset=await readCard(card,workSignal).catch(async cause=>{
      assertActive(workSignal);
      if(cause instanceof ContinuedCard)onRevision?.(card,cause.row);
      if(cause instanceof ChangedMarketArtwork){
       const front=await createGalleryImage(cause.imageUrl,workSignal);
       assertActive(workSignal);
       if(!galleryKeys||galleryKeys.has(key))previews.set(key,{imageUrl:front,currentDigest:cause.currentDigest});
      }
      throw cause;
     });assertActive(workSignal);
     if(asset.id!==card.assetId||asset.proof.digest!==card.proofDigest)throw Error('The complete card revision does not match.');
     let svg:string|undefined;
     try{const result=await readValue?.(card.assetId);if(result&&typeof result==='object'&&'artworkAssetId' in result&&result.artworkAssetId===asset.id&&'artworkProofDigest' in result&&result.artworkProofDigest===asset.proof.digest&&'artworkSvg' in result&&typeof result.artworkSvg==='string'&&result.artworkSvg.startsWith('<svg')&&result.artworkSvg.length<1_000_000)svg=result.artworkSvg;}catch{/* A display calculation does not invalidate a complete proof. */}
     assertActive(workSignal);
     const imageUrl=`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg??renderWildsCardSvg(asset))}`;
     // Keep compact binary fronts. WebKit reparses an entire base64 PNG
     // every time React assigns a data URL on a new visit to the market.
     const galleryImageUrl=createGalleryImage===createWildzMarketGalleryImage && typeof window!=="undefined"
       && typeof window.URL?.createObjectURL==="function"
       ? await createWildzMarketGalleryImage(imageUrl,workSignal,true)
       : await createGalleryImage(imageUrl,workSignal);
     assertActive(workSignal);
     const front=typeof galleryImageUrl==="string"?null:takeGalleryFront(galleryImageUrl);
     try{await decodeImage(decodeImage===decodeWildzMarketCardImage ? (typeof galleryImageUrl==="string"?galleryImageUrl:front!.url) : imageUrl,workSignal);assertActive(workSignal);}
     finally{front?.release();}
     const view={...card,asset};objectArtwork.set(view,{digest:card.proofDigest,url:imageUrl});
     return {key:wildzMarketCardKey(card),card:view,imageUrl,galleryImageUrl};
    },signal);assertActive(signal);
     const prepared=ready[index]!;completed.delete(prepared.key);completed.set(prepared.key,prepared);
     while(completed.size>CACHE_LIMIT){const oldest=[...completed.keys()].find(key=>!retained(key));if(!oldest)break;completed.delete(oldest);}
     if(!galleryKeys||galleryKeys.has(prepared.key)){
      const card=withoutAsset(prepared.card);objectArtwork.set(card,{digest:card.proofDigest,url:prepared.galleryImageUrl});
      gallery.set(prepared.key,{key:prepared.key,card,imageUrl:prepared.galleryImageUrl});
      snapshots=undefined;
     }
     onReady?.(prepared);
    }catch(cause){assertActive(signal);if(cause instanceof DOMException&&cause.name==='AbortError')throw cause;}
   }
  }));
  assertActive(signal);return ready.filter((card):card is PreparedWildzMarketCard=>card!==null);
 },async prepareGallery(cards:readonly WildzMarketOwnedCard[],signal?:AbortSignal,onReady?:(card:PreparedWildzMarketCard)=>void){
  // Release each pair's complete results before working on the next pair.
  // Yield between pairs so catalogue warming cannot monopolize input frames.
  for(let index=0;index<cards.length;index+=2){assertActive(signal);await api.prepare(cards.slice(index,index+2),signal,onReady);await new Promise<void>(resolve=>setTimeout(resolve,0));}
 }};return api;
}
