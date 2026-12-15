// Run after pnpm test. Measures display selection only, independent of transport and settlement.
import assert from 'node:assert/strict';
import {discoverWildzMarketListings,indexWildzListingCards,initialMarketDiscovery} from '../.test-build/src/features/market/wildz-market-discovery.js';
import {wildzMarketCardKey as key} from '../.test-build/src/features/market/wildz-market-card-preparation.js';
const collection=Array.from({length:5000},(_,i)=>({assetId:'card-'+i,proofDigest:'digest-'+i,ownerHandle:'player'+i}));
const listings=collection.map(({assetId,ownerHandle},i)=>({
 listingId:assetId,kind:'creature',asset:{kind:'creature',assetId},sellerHandle:'@'+ownerHandle,
 status:'active',title:'Companion '+i,priceUsdCents:String(100+i*7919%10000)
})).reverse();
for(const selection of [initialMarketDiscovery,{...initialMarketDiscovery,query:'companion player'}, {...initialMarketDiscovery,sort:'price-low'}]){
 const times=[];
 for(let i=0;i<11;i++){
  const start=performance.now();
  const result=discoverWildzMarketListings(listings,selection,collection);
  times.push(performance.now()-start);
  assert.equal(result.length,listings.length);
  if(selection.sort==='price-low')assert.equal(result[0].priceUsdCents,'100');
  else assert.deepEqual(result,listings);
 }
 console.log(selection.query||selection.sort,'median ms',times.sort((a,b)=>a-b)[5].toFixed(2));
}

// Reuse the seller index built for the display snapshot, as the gallery does.
const index=indexWildzListingCards(collection);
for(const [label,lookup] of [
 ['scan',card=>collection.find(item=>key(item)===key(card))],
 ['bucket',card=>index.revision(card,key)]
]){
 const times=[];
 for(let i=0;i<101;i++){
  const card=collection[i*49],target={...card};
  const start=performance.now();
  const result=lookup(target);
  times.push(performance.now()-start);
  assert.equal(result,card);
 }
 times.sort((a,b)=>a-b);
 console.log('preview',label,'median/p95 ms',times[50].toFixed(4),times[95].toFixed(4));
}
