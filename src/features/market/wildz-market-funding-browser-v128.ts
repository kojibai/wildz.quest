'use client';
import {canonicalPortableCardJson} from '../play/portable-card';
import type {WildzContinuityDatabase} from '../../lib/storage/wildz-indexed-db';
import {defaultContinuityDatabase} from '../../lib/receiz/wildz-active-identity';
import {authorizeWildsWalletReadWithIdentity} from '../play/wallet/wilds-wallet-read-authorization';
import {createWildzMarketFundingPortV128,WildzMarketFundingNoDispatchV128,type WildzMarketFundingStoreV128} from './wildz-market-funding-port-v128';
import type {WildzMarketFundingResultV128} from '../../lib/receiz/wildz-market-funding-v128';
const queues=new Map<string,Promise<unknown>>();
// A per-tab queue cannot serialize two windows without Web Locks. Compare
// inside the same IndexedDB transaction before dispatching a hosted checkout.
export function marketFundingStore(database:WildzContinuityDatabase):WildzMarketFundingStoreV128 {
 return {
 read:key=>database.read('meta',key),
 write:(key,value,expected)=>database.transaction(['meta'],'readwrite',async tx=>{
  const current=await tx.get('meta',key);
  if(canonicalPortableCardJson(current)!==canonicalPortableCardJson(expected))
   throw Error('Another window updated this checkout. Resume the saved purchase.');
  if(value===null)await tx.delete('meta',key);
  else await tx.put('meta',value,key);
 }),
 async withLock(key,action){
  if(typeof navigator!=='undefined'&&navigator.locks)return navigator.locks.request(key,action);
  const pending=queues.get(key)??Promise.resolve(),next=pending.catch(()=>undefined).then(action);queues.set(key,next);
  try{return await next;}finally{if(queues.get(key)===next)queues.delete(key);}
 }
};
}
const store=marketFundingStore(defaultContinuityDatabase);
export function createWildzMarketFundingBrowserV128(input:Readonly<{keyId:string;ownerHandle:string;studioChallenge?:unknown;currentIdentity():Readonly<{keyId:string;ownerHandle:string}>}>){
 return createWildzMarketFundingPortV128({...input,store,authorize:()=>authorizeWildsWalletReadWithIdentity(input.keyId,undefined,'market-funding',input.studioChallenge),
  request:async body=>{
   const studio=body.action==='create' && body.topupUsdCents!==undefined;
   const response=await fetch('/api/market/purchases/funding',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',
    headers:{'content-type':'application/json','x-wildz-checkout':studio?'hosted':'embedded','x-wildz-market-return':!studio && window.location.pathname==='/market'?'/market':'/'},
    body:JSON.stringify(body)});
   const result=await response.json();
   if(!response.ok){
    const message=typeof result?.error==='string'?result.error:'The original card checkout could not be checked.';
    if(result?.checkoutDispatched===false)throw new WildzMarketFundingNoDispatchV128(message);
    throw Error(message);
   }
   if(!result||!['ready','checkout','pending','expired','review-required'].includes(result.status)||typeof result.message!=='string')throw Error('The original card checkout response is uncertain.');
   return result as WildzMarketFundingResultV128;
  }
 });
}
