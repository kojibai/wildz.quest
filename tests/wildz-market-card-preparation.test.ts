import assert from 'node:assert/strict';
import {test} from 'node:test';
import {initialPlayState} from '../src/features/play/game-state';
import {sealCollectedCard} from '../src/features/play/portable-card';
import {admitLegacyCard,appendLivingCardHistory} from '../src/features/play/living-card-proof';
import {calculateWildzMarketLocalCardV129} from '../src/features/market/wildz-market-value-local-v129';
import type {WildzMarketOwnedCard} from '../src/lib/receiz/wildz-market-collection';
import {createWildzMarketCardPreparer,readWildzMarketCard,wildzMarketCardImageUrl,type PreparedWildzMarketCard} from '../src/features/market/wildz-market-card-preparation';

const asset=initialPlayState.inventory[0]!;
const card=(ownerHandle='seller.receiz.id'):WildzMarketOwnedCard=>({assetId:asset.id,title:asset.manifest.name,proofDigest:asset.proof.digest,ownerHandle,claimKaiUPulse:null,claimHead:null});
const turn=()=>new Promise<void>(resolve=>setImmediate(resolve));

test('small gallery fronts survive complete-object eviction and retire obsolete owner revisions',async()=>{
 const rows=Array.from({length:80},(_,i)=>card(`front${i}.receiz.id`));
 const preparer=createWildzMarketCardPreparer({readCard:async()=>asset,decodeImage:async()=>{}});
 const gallery=preparer;
 assert.equal(gallery.peekGallery(rows).size,0);
 await preparer.prepare(rows);assert.equal(preparer.peek(rows).size,48);
 const fronts=gallery.peekGallery(rows);
 assert.equal(fronts?.size,80);
 assert.equal(gallery.peekGallery(rows),fronts);
 assert.equal(gallery.peekGallery([rows[0]!]).values().next().value,fronts.values().next().value);
 const revised={...rows[0]!,title:"Updated"};
 assert.equal(gallery.peekGallery([revised]).values().next().value?.card.title,revised.title);
 assert.ok([...fronts!.values()].every(front=>front.card.asset===undefined));
 assert.ok(wildzMarketCardImageUrl(fronts!.values().next().value!.card).startsWith('data:image/'));
 const transferred={...rows[0]!,ownerHandle:'new_front_owner.receiz.id'};
 gallery.retainGallery([transferred,...rows.slice(1)]);
 assert.equal(gallery.peekGallery(rows).size,79);
 assert.equal(gallery.peekGallery([rows[0]!]).size,0);
 assert.equal(gallery.peekGallery(rows.slice(1)).size,79);
 await preparer.prepare([transferred]);assert.equal(gallery.peekGallery([transferred]).size,1);
});

test('a gallery flip reuses its retained full object instead of a public reread',async()=>{
 let reads=0;
 const row=card('flip_cache.receiz.id');
 const preparer=createWildzMarketCardPreparer({readCard:async()=>{reads++;return asset;},decodeImage:async()=>{}});
 await preparer.prepare([row]);
 const reader=preparer as typeof preparer&{read?(card:WildzMarketOwnedCard,signal?:AbortSignal):Promise<typeof asset>};
 assert.equal(await reader.read?.(row),asset);assert.equal(reads,1);
});

test('visible page waits for every decoded exact image and value with at most four cards in flight',async()=>{
 const rows=Array.from({length:9},(_,i)=>card(`seller${i}.receiz.id`));
 const releases:(()=>void)[]=[],images:string[]=[],values:string[]=[];let active=0,maximum=0,reads=0,published=false;
 const preparer=createWildzMarketCardPreparer({readCard:async()=>{reads++;return asset;},decodeImage:async url=>{
  images.push(url);active++;maximum=Math.max(maximum,active);await new Promise<void>(resolve=>releases.push(resolve));active--;
 },readValue:async id=>{values.push(id);}});
 const pending=preparer.prepare([...rows,rows[0]!]).then(ready=>{published=true;return ready;});
 await turn();assert.equal(releases.length,4);assert.equal(published,false);assert.equal(values.length,4);
 releases.splice(0).forEach(release=>release());await turn();assert.equal(releases.length,4);assert.equal(published,false);
 releases.splice(0).forEach(release=>release());await turn();assert.equal(releases.length,1);assert.equal(published,false);
 releases.splice(0).forEach(release=>release());const ready=await pending;
 assert.equal(ready.length,9);assert.equal(maximum,4);assert.equal(values.length,9);
 assert.ok(images.every(url=>url.startsWith('data:image/svg+xml')));assert.ok(images.every(url=>decodeURIComponent(url).includes(asset.proof.digest)));
 assert.equal((await preparer.prepare(rows.map(row=>({...row,value:{proofValuePhiMicro:'1',displayUsdCents:null,valuationKaiUPulse:'100',algorithm:'local'}})))).length,9);
 assert.equal(reads,9);assert.equal(images.length,9);assert.equal(values.length,9);
});

test('an unavailable image, missing card, or wrong card revision cannot paint an incomplete tile',async()=>{
 const imageAsset=sealCollectedCard({formId:'mintcub-1',ownerReceizId:'image.receiz.id',encounterId:'image-decode-error',capturedAt:'2026-08-23T22:45:39.818Z'});
 const missing=card('missing.receiz.id'),image={...card('image.receiz.id'),assetId:imageAsset.id,proofDigest:imageAsset.proof.digest},mismatch={...card('wrong.receiz.id'),proofDigest:'sha256:wrong'},good=card('ready.receiz.id');
 const values:string[]=[];
 const preparer=createWildzMarketCardPreparer({readCard:async row=>{if(row===missing)throw Error('not found');return row===image?imageAsset:asset;},decodeImage:async url=>{if(url.includes(encodeURIComponent(imageAsset.proof.digest)))throw Error('unavailable');},readValue:async id=>{values.push(id);}});
 const ready=await preparer.prepare([missing,image,mismatch,good]);
 assert.deepEqual(ready.map(row=>row.card.ownerHandle),['ready.receiz.id']);assert.deepEqual(values.sort(),[asset.id,imageAsset.id].sort());
});

test('closing or paging cancels pending card work before image, value, or page publication',async()=>{
 const controller=new AbortController();let cancelled=false,images=0,values=0;
 const preparer=createWildzMarketCardPreparer({readCard:async(_row,signal)=>new Promise((_resolve,reject)=>{
  signal?.addEventListener('abort',()=>{cancelled=true;reject(new DOMException('cancelled','AbortError'));},{once:true});
 }),decodeImage:async()=>{images++;},readValue:async()=>{values++;}});
 const pending=preparer.prepare([card('cancelled.receiz.id')],controller.signal);
 await turn();controller.abort();await assert.rejects(pending,{name:'AbortError'});
 assert.equal(cancelled,true);assert.equal(images,0);assert.equal(values,0);
});

test('card preparation retains a bounded cache rather than the full market collection',async()=>{
 let reads=0;const rows=Array.from({length:49},(_,i)=>card(`cached${i}.receiz.id`));
 const preparer=createWildzMarketCardPreparer({readCard:async()=>{reads++;return asset;},decodeImage:async()=>{}});
 assert.equal((await preparer.prepare(rows)).length,49);assert.equal(reads,49);
 await preparer.prepare([rows[48]!]);assert.equal(reads,49);
 await preparer.prepare([rows[0]!]);assert.equal(reads,50);
});

test('first-screen pins survive deep scrolling while the complete asset cache stays bounded',async()=>{
 const rows=Array.from({length:80},(_,i)=>card(`pinned${i}.receiz.id`));
 const preparer=createWildzMarketCardPreparer({readCard:async()=>asset,decodeImage:async()=>{}});
 await preparer.prepare(rows.slice(0,6));preparer.pin(rows.slice(0,6));
 await preparer.prepare(rows.slice(6));
 assert.equal(preparer.peek(rows).size,48);
 assert.equal(preparer.peek(rows.slice(0,6)).size,6);
 assert.equal(preparer.peek(rows.slice(6,12)).size,0);
});

test('shared public card reader normalizes the owner and reuses the exact verified revision',async()=>{
 const original=globalThis.fetch,urls:string[]=[];
 globalThis.fetch=async input=>{urls.push(String(input));return new Response(JSON.stringify({ok:true,record:{schema:'receiz.wilds_public_card.v1',assetId:asset.id,sourceUrl:`https://wildz.quest/cards/${encodeURIComponent(asset.id)}`,registeredAt:'2026-07-15T12:00:00.000Z',asset}}));};
 try{
  const row=card('shared_reader.receiz.id'),first=await readWildzMarketCard(row),second=await readWildzMarketCard({...row,ownerHandle:'@SHARED_READER'});
  assert.equal(first,second);assert.deepEqual(urls,[`/api/cards/${encodeURIComponent(asset.id)}?profile=shared_reader&digest=${encodeURIComponent(asset.proof.digest)}&view=market`]);
  await assert.rejects(readWildzMarketCard({...card('wrong_digest.receiz.id'),proofDigest:'sha256:wrong'}),/exact card revision/);
 }finally{globalThis.fetch=original;}
});

test('verified embedded cards need no fetch and tampered embedded cards never enter preparation',async()=>{
 const original=globalThis.fetch;let reads=0;globalThis.fetch=async()=>{reads++;throw Error('unexpected public read');};
 try{
  const row={...card('embedded.receiz.id'),asset};assert.equal(await readWildzMarketCard(row),asset);assert.equal(await readWildzMarketCard(row),asset);
  const bad=structuredClone(asset);bad.proof.digest='sha256:tampered';
  await assert.rejects(readWildzMarketCard({...card('bad_embedded.receiz.id'),asset:bad}),/could not be verified/);assert.equal(reads,0);
 }finally{globalThis.fetch=original;}
});

test('a duplicate with unresolved ownership still prepares the exact public artwork',async()=>{
 const row={...card(''),artworkOwnerHandle:'source_keeper.receiz.id'};
 const urls:string[]=[];
 const ready=await createWildzMarketCardPreparer({readCard:async()=>asset,decodeImage:async url=>{urls.push(url);}}).prepare([row]);
 assert.equal(ready.length,1);assert.equal(ready[0]?.card.ownerHandle,'');assert.match(urls[0]!,/^data:image\/svg\+xml/);assert.ok(decodeURIComponent(urls[0]!).includes(asset.proof.digest));
});

test('local value failure cannot remove a proof-verified card with decoded artwork',async()=>{
 const row=card('value_retry.receiz.id');
 const preparer=createWildzMarketCardPreparer({readCard:async()=>asset,decodeImage:async()=>{},readValue:async()=>{throw Error('local value temporarily unavailable');}});
 const ready=await preparer.prepare([row]);
 assert.equal(ready.length,1);assert.equal(ready[0]?.card.asset.proof.digest,asset.proof.digest);
});

test('a complete proof object supplies its artwork without a second image request',async context=>{
 context.mock.method(globalThis,'fetch',async()=>{throw Error('A complete local proof object must not fetch artwork.');});
 const row={...card('whole_object.receiz.id'),asset};let decoded='';
 const ready=await createWildzMarketCardPreparer({decodeImage:async url=>{decoded=url;}}).prepare([row]);
 assert.equal(ready.length,1);assert.match(decoded,/^data:image\/svg\+xml/);
 const artwork=decodeURIComponent(decoded.slice(decoded.indexOf(',')+1));
 assert.ok(artwork.includes(asset.manifest.name));assert.ok(artwork.includes(asset.proof.digest));
});

test('the bounded prepared view owns artwork instead of the permanently held inventory object',async()=>{
 const held=sealCollectedCard({formId:'mintcub-1',ownerReceizId:'held_art.receiz.id',encounterId:'artwork:lifetime',capturedAt:'2026-08-23T22:45:39.818Z'});
 const row={...card('held_art.receiz.id'),assetId:held.id,proofDigest:held.proof.digest,asset:held};
 const [prepared]=await createWildzMarketCardPreparer({decodeImage:async()=>{}}).prepare([row]);
 assert.equal(wildzMarketCardImageUrl(prepared!.card),prepared!.imageUrl);
 // A new metadata view of the original long-lived inventory asset must not
 // keep a previously rendered URI reachable after prepared-cache eviction.
 assert.ok(!wildzMarketCardImageUrl({...row}).startsWith('data:image/svg+xml'));
 assert.equal(prepared!.card.asset,held);
});

test('a value read for a newer revision cannot replace the loaded complete object artwork',async()=>{
 const original=admitLegacyCard(sealCollectedCard({formId:'mintcub-1',ownerReceizId:'revision.receiz.id',encounterId:'market:exact-artwork',capturedAt:'2026-08-23T22:45:39.818Z'}),'2026-08-23T22:45:39.818Z');
 const newer=appendLivingCardHistory({asset:original,event:{eventId:'artwork:new-revision',rulesetVersion:'wildz.progression.v1',occurredAt:'2026-10-12T06:00:00.000Z',source:{mode:'training',activityId:'artwork:training',actorId:'revision.receiz.id',authority:'local'},evidence:{},effects:[{kind:'progress',xpDelta:1,growthEvents:[]}]}});
 assert.equal(original.id,newer.id);assert.notEqual(original.proof.digest,newer.proof.digest);
 const newerDisplay=await calculateWildzMarketLocalCardV129(newer,{valuationKaiUPulse:'14063111123456',usdPerPhiMicrocents:'0'});
 assert.equal(newerDisplay.status,'unavailable');assert.ok(newerDisplay.artworkSvg?.includes(newer.proof.digest));
 let decoded='';
 const row={...card('revision.receiz.id'),assetId:original.id,proofDigest:original.proof.digest};
 const [ready]=await createWildzMarketCardPreparer({readCard:async()=>original,readValue:async()=>newerDisplay,decodeImage:async url=>{decoded=url;}}).prepare([row]);
 assert.equal(ready?.card.asset.proof.digest,original.proof.digest);
 const svg=decodeURIComponent(decoded.slice(decoded.indexOf(',')+1));
 assert.ok(svg.includes(original.proof.digest));assert.ok(!svg.includes(newer.proof.digest));
});

test('a transferred display card recovers immutable canonical artwork without changing its owner',async context=>{
 const row=card('display_collector.receiz.id'),scoped=`/api/cards/${encodeURIComponent(asset.id)}?profile=display_collector&digest=${encodeURIComponent(asset.proof.digest)}&view=market`;
 context.mock.method(globalThis,'fetch',async (input:RequestInfo|URL)=>String(input)===scoped?Response.json({ok:false,error:'wildz_public_card_not_found'},{status:404}):Response.json({ok:true,record:{schema:'receiz.wilds_public_card.v1',assetId:asset.id,sourceUrl:`https://wildz.quest/cards/${encodeURIComponent(asset.id)}`,registeredAt:'2026-07-15T12:00:00.000Z',asset}}));
 const result=await readWildzMarketCard(row);
 assert.equal(result.proof.digest,asset.proof.digest);assert.equal(row.ownerHandle,'display_collector.receiz.id');assert.equal(result.manifest.ownerReceizId,asset.manifest.ownerReceizId);
 await assert.rejects(readWildzMarketCard({...row,ownerHandle:'display_wrong_digest.receiz.id',proofDigest:`sha256:${'0'.repeat(64)}`}),/exact card revision/);
});

test('lookahead admits each complete decoded object while the rest of its group is still pending',async()=>{
 const rows=Array.from({length:9},(_,index)=>card(`ahead_progress${index}.receiz.id`)),releases:(()=>void)[]=[],arrivals:PreparedWildzMarketCard[]=[];
 let settled=false;
 const preparer=createWildzMarketCardPreparer({readCard:async()=>asset,decodeImage:async()=>new Promise<void>(resolve=>releases.push(resolve))});
 const prepare=preparer.prepare as (rows:readonly WildzMarketOwnedCard[],signal:AbortSignal|undefined,onReady:(card:PreparedWildzMarketCard)=>void)=>Promise<readonly PreparedWildzMarketCard[]>;
 const pending=prepare(rows,undefined,card=>arrivals.push(card)).then(result=>{settled=true;return result;});
 await turn();releases.shift()!();await turn();
 const early=arrivals.length,wholeGroupSettled=settled;
 while(!settled){releases.splice(0).forEach(resolve=>resolve());await turn();}
 await pending;
 assert.equal(early,1);assert.equal(wholeGroupSettled,false);assert.equal(arrivals.length,9);
});

test('growth after an upload uses one full public read for the same owner, detail, front and value',async t=>{
 const {createReceizIdIdentity}=await import('@receiz/sdk');
 const {recordWildzUploadOwnershipClaims,verifiedWildzUploadOwnershipProjection,verifyWildzPublishedOwnershipClaims}=await import('../src/lib/receiz/wildz-upload-ownership');
 const {continueMarketCollection}=await import('../src/features/market/wildz-market-community-service');
 const {createMemoryWildzContinuityDatabase}=await import('./support/memory-wildz-continuity-database');
 const {keyFile}=await createReceizIdIdentity({username:'market_keeper',displayName:'Keeper'});
 const original=admitLegacyCard(sealCollectedCard({formId:'mintcub-1',ownerReceizId:'revision.receiz.id',encounterId:'market:continued-artwork',capturedAt:'2026-08-23T22:45:39.818Z'}),'2026-08-23T22:45:39.818Z');
 const claims=await recordWildzUploadOwnershipClaims({database:createMemoryWildzContinuityDatabase(),keyFile,
  session:{keyId:keyFile.keyId,actorId:'market_keeper',localAuthority:'verified',remoteStatus:'offline'},assets:[original],
  sourceBytes:new Uint8Array([1,2,3]),attemptId:'market-upload',kaiUPulse:'123000001',uploadedAt:'2026-10-12T05:00:00.000Z'});
 const head=verifiedWildzUploadOwnershipProjection((await verifyWildzPublishedOwnershipClaims(claims))[0])!;
 const newer=appendLivingCardHistory({asset:original,event:{eventId:'market:new-revision',rulesetVersion:'wildz.progression.v1',
  occurredAt:'2026-10-12T06:00:00.000Z',source:{mode:'training',activityId:'market:training',actorId:'revision.receiz.id',authority:'local'},
  evidence:{},effects:[{kind:'progress',xpDelta:1,growthEvents:[]}]}});
 const row:WildzMarketOwnedCard={assetId:original.id,title:original.manifest.name,proofDigest:original.proof.digest,
  ownerHandle:'market_keeper.receiz.id',claimHead:head.headReference,claimKaiUPulse:head.witnessedKaiUPulse!};
 const currentRecord={schema:'receiz.wilds_public_card.v1',assetId:original.id,sourceUrl:'https://wildz.quest/u/market_keeper/cards/'+encodeURIComponent(original.id),
  registeredAt:'2026-10-12T06:00:00.000Z',asset:newer,ownershipClaims:claims};
 let reads=0,values=0;
 t.mock.method(globalThis,'fetch',async()=>{
  reads++;
  return Response.json({ok:false,error:'wildz_public_card_revision_changed',assetId:original.id,currentDigest:newer.proof.digest,currentRecord},{status:409});
 });
 let collection:readonly WildzMarketOwnedCard[]=[row];
 const prepare=createWildzMarketCardPreparer({decodeImage:async()=>{},onRevision(prior,next){
  collection=continueMarketCollection(collection,0,prior,next)??collection;
 },readValue:async()=>{
  values++;
  assert.equal((await readWildzMarketCard(collection[0]!)).proof.digest,newer.proof.digest);
 }});
 await prepare.prepare(collection);
 const resolved=collection[0]!;
 assert.equal(resolved.proofDigest,newer.proof.digest);
 assert.equal(row.proofDigest,original.proof.digest);
 const [prepared]=await prepare.prepare(collection);
 assert.deepEqual(prepared?.card.asset.manifest,newer.manifest);
 assert.equal(await prepare.read(resolved),prepared?.card.asset);
 assert.equal(reads,1);assert.equal(values,1);
 assert.equal(continueMarketCollection([{...row,asset:original}],0,row,resolved),undefined);
 assert.equal(continueMarketCollection([{...row,ownerHandle:'other'}],0,row,resolved),undefined);
 assert.equal(continueMarketCollection([{...row,claimHead:'changed'}],0,row,resolved),undefined);
 let replacements=0;
 const invalid=createWildzMarketCardPreparer({decodeImage:async()=>{},onRevision(){replacements++;}});
 await invalid.prepare([{...row,claimHead:'upload:'+'0'.repeat(64)}]);
 await invalid.prepare([{...row,ownerHandle:'other.receiz.id'}]);
 const copy=structuredClone(newer);copy.manifest.name='tampered';currentRecord.asset=copy;
 await invalid.prepare([row]);
 assert.equal(replacements,0);
});
