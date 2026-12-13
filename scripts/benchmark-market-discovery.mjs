// Run after pnpm test. Measures display selection only, independent of transport and settlement.
import assert from 'node:assert/strict';
import {discoverWildzMarketListings,initialMarketDiscovery} from '../.test-build/src/features/market/wildz-market-discovery.js';
const collection=Array.from({length:5000},(_,i)=>({assetId:'card-'+i,ownerHandle:'player'+i}));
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
