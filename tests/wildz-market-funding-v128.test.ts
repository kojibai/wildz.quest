import test from 'node:test';
import assert from 'node:assert/strict';
import {deriveWildzMarketConnectQuoteV128} from '../src/lib/receiz/wildz-market-quote-v128';
import {walletFundingAllocation,marketFundingShortfallV128,prepareWildzMarketFundingV128,wildzMarketFundingReferenceV128,validateWildzCardCheckoutUrlV128} from '../src/lib/receiz/wildz-market-funding-v128';

const owner={ownerReceizId:'buyer-uuid',profileHandle:'alice.receiz.id'};
const wallet=(balance='0')=>({ok:true,wallet:{userId:owner.ownerReceizId,balancePhiMicro:balance,balanceUsd:(Number(balance)/400000).toFixed(2),quote:{usdPerPhiMicrocents:'250000000'}}});
const quote=deriveWildzMarketConnectQuoteV128(wallet(),{ownerUserId:owner.ownerReceizId,ownerHandle:owner.profileHandle,priceUsdCents:'125',currentKai:100});
const purchaseId='market:purchase:'+'a'.repeat(64);
function fixture(balance='0'){
 let funds=balance,created=0,session:any;
 const calls:any[]=[];
 const deps={currentKai:()=>101,origin:'https://wildz.quest',walletSummary:async()=>wallet(funds),checkout:async(input:any)=>{created++;calls.push(input);return {ok:true,checkout:{mode:'hosted',sessionId:'cs_test_12345678',url:'https://checkout.stripe.com/c/pay/cs_test_12345678',amountUsdCents:'125',currency:'usd',referenceId:input.referenceId}};},checkoutSession:async()=>session};
 return {deps,calls,count:()=>created,funds:(value:string)=>{funds=value;},session:(value:any)=>{session=value;}};
}
test('short buyer balance opens the actual nested hosted checkout response for only the missing funds',async()=>{
 const f=fixture('100000');f.deps.checkout=async(input:any)=>{f.calls.push(input);return {ok:true,checkout:{mode:'hosted',sessionId:'cs_test_12345678',url:'https://checkout.stripe.com/c/pay/cs_test_12345678',amountUsdCents:'100',currency:'usd',referenceId:input.referenceId}};};
 const result=await prepareWildzMarketFundingV128({action:'create',purchaseId,quote},owner,f.deps);
 assert.equal(result.status,'checkout');assert.equal(result.topupUsdCents,'100');assert.equal(f.calls[0].amountUsd,'1.00');assert.equal(f.calls[0].uiMode,'hosted');
 assert.equal(f.calls[0].successUrl,'https://wildz.quest/?marketPurchase='+encodeURIComponent(purchaseId)+'&cardCheckout=returned');assert.equal(f.calls[0].referenceId,wildzMarketFundingReferenceV128(owner.profileHandle,purchaseId,quote));
});
test('standalone checkout returns to Market with the same exact purchase continuation',async()=>{
 const f=fixture();
 await prepareWildzMarketFundingV128({action:'create',purchaseId,quote},owner,{...f.deps,returnPath:'/market'});
 assert.equal(f.calls[0].successUrl,'https://wildz.quest/market?marketPurchase='+encodeURIComponent(purchaseId)+'&cardCheckout=returned');
 assert.equal(f.calls[0].cancelUrl,'https://wildz.quest/market?marketPurchase='+encodeURIComponent(purchaseId)+'&cardCheckout=cancelled');
});
test('funded wallet bypasses card checkout and expired or changed quotes cannot open a new charge',async()=>{
 const f=fixture('500000');assert.equal((await prepareWildzMarketFundingV128({action:'create',purchaseId,quote},owner,f.deps)).status,'ready');assert.equal(f.count(),0);
 f.funds('0');f.deps.currentKai=()=>220;assert.equal((await prepareWildzMarketFundingV128({action:'create',purchaseId,quote},owner,f.deps)).status,'review-required');assert.equal(f.count(),0);
});
test('card payment must bind the saved session, buyer, amount and reference, then show actual wallet funds',async()=>{
 const f=fixture();const request={action:'check' as const,purchaseId,quote,sessionId:'cs_test_12345678',topupUsdCents:'125'};
 const paid={ok:true,session:{sessionId:request.sessionId,state:'paid',isPaid:true,currency:'usd',amountUsdCents:'125',referenceId:wildzMarketFundingReferenceV128(owner.profileHandle,purchaseId,quote)},settlement:{userId:owner.ownerReceizId,amountUsdCents:'125',amountPhiMicro:'500000'}};
 f.session(paid);assert.equal((await prepareWildzMarketFundingV128(request,owner,f.deps)).status,'pending','a paid card is not an asset receipt or proof of spendable balance');
 f.funds('500000');assert.equal((await prepareWildzMarketFundingV128(request,owner,f.deps)).status,'ready');
 for(const change of [{session:{...paid.session,referenceId:'other'}},{session:{...paid.session,sessionId:'cs_test_other123'}},{session:{...paid.session,amountUsdCents:'126'}},{settlement:{...paid.settlement,userId:'another-user'}}]){f.session({...paid,...change});await assert.rejects(prepareWildzMarketFundingV128(request,owner,f.deps),/checkout/);}
});
test('cancelled and expired checkout does not send value; minimum card amount is explicit and provider maximum fails before creation',async()=>{
 const f=fixture();const request={action:'check' as const,purchaseId,quote,sessionId:'cs_test_12345678',topupUsdCents:'125'};
 f.session({ok:true,session:{sessionId:request.sessionId,state:'expired',isPaid:false,currency:'usd',amountUsdCents:'125',referenceId:wildzMarketFundingReferenceV128(owner.profileHandle,purchaseId,quote)},settlement:null});
 assert.equal((await prepareWildzMarketFundingV128(request,owner,f.deps)).status,'expired');assert.equal(f.count(),0);
 const small=deriveWildzMarketConnectQuoteV128(wallet(),{ownerUserId:owner.ownerReceizId,ownerHandle:owner.profileHandle,priceUsdCents:'1',currentKai:100});
 f.deps.checkout=async(input:any)=>{f.calls.push(input);return {ok:true,checkout:{mode:'hosted',sessionId:'cs_test_12345678',url:'https://checkout.stripe.com/c/pay/cs_test_12345678',amountUsdCents:'50',currency:'usd',referenceId:input.referenceId}};};
 assert.equal((await prepareWildzMarketFundingV128({action:'create',purchaseId,quote:small},owner,f.deps)).topupUsdCents,'50');assert.equal(f.calls[0].amountUsd,'0.50');
 const huge=deriveWildzMarketConnectQuoteV128(wallet(),{ownerUserId:owner.ownerReceizId,ownerHandle:owner.profileHandle,priceUsdCents:'10000001',currentKai:100});await assert.rejects(prepareWildzMarketFundingV128({action:'create',purchaseId,quote:huge},owner,f.deps),/maximum/);
});
test('checkout cannot redirect to an arbitrary destination or change the current buyer',async()=>{
 for(const url of ['https://evil.test/pay','javascript:alert(1)','https://checkout.stripe.com.evil.test','https://user@checkout.stripe.com/c/pay','http://checkout.stripe.com/c/pay'])assert.throws(()=>validateWildzCardCheckoutUrlV128(url));
 const f=fixture();await assert.rejects(prepareWildzMarketFundingV128({action:'create',purchaseId,quote},{...owner,profileHandle:'bob.receiz.id'},f.deps));assert.equal(f.count(),0);
});

test('a paid checkout awaiting its settlement stays pending even when another deposit covers the amount',async()=>{
 const f=fixture("500000");
 const sessionId="cs_test_12345678";
 f.session({ok:true,session:{sessionId,state:"paid",isPaid:true,currency:"usd",amountUsdCents:"125",referenceId:wildzMarketFundingReferenceV128(owner.profileHandle,purchaseId,quote)},settlement:null});
 const result=await prepareWildzMarketFundingV128({action:"check",purchaseId,quote,sessionId,topupUsdCents:"125"},owner,f.deps);
 assert.equal(result.status,"pending");
 assert.equal(f.count(),0);
});

test('uncertain or already paid sessions cannot authorize a replacement checkout', async () => {
 const f=fixture();
 const request={action:'check' as const,purchaseId,quote,sessionId:'cs_test_12345678',topupUsdCents:'125'};
 const session={sessionId:request.sessionId,state:'expired',currency:'usd',amountUsdCents:'125',
  referenceId:wildzMarketFundingReferenceV128(owner.profileHandle,purchaseId,quote)};
 const settlement={userId:owner.ownerReceizId,amountUsdCents:'125',amountPhiMicro:'500000'};
 for(const response of [{session},{session:{...session,isPaid:true},settlement},{session:{...session,isPaid:false},settlement}]){
  f.session({ok:true,...response});
  assert.equal((await prepareWildzMarketFundingV128(request,owner,f.deps)).status,'pending');
 }
 assert.equal(f.count(),0);
});

test('Studio funding needs exactly $20.93 for a five-piece look quoted at 0.198524 Phi', async () => {
 const snapshot=wallet();
 snapshot.wallet.quote.usdPerPhiMicrocents='10542810000';
 const price=deriveWildzMarketConnectQuoteV128(snapshot,{ownerUserId:owner.ownerReceizId,ownerHandle:owner.profileHandle,priceUsdCents:'2093',currentKai:100});
 assert.equal(price.amountPhiMicro,'198524');
 assert.equal(marketFundingShortfallV128(snapshot,price),2093n);
 const f=fixture();
 f.deps.walletSummary=async()=>snapshot;
 f.deps.checkout=async input=>{
   assert.equal(input.amountUsd,'20.93');
   return {ok:true,checkout:{mode:'hosted',sessionId:'cs_test_12345678',url:'https://checkout.stripe.com/c/pay/cs_test_12345678',amountUsdCents:'2093',currency:'usd',referenceId:input.referenceId}};
 };
 const result=await prepareWildzMarketFundingV128({action:'create',purchaseId,quote:price},owner,f.deps);
 assert.equal(result.topupUsdCents,'2093');
});

test('the quoted card amount is the smallest deposit that funds the missing micro-Phi',()=>{
 for (const rate of [10542810000n,250000001n,10999999999n]) {
  for (const balance of ['0','1','125','54321','198523','198524']) {
   const snapshot=wallet();
   snapshot.wallet.quote.usdPerPhiMicrocents=String(rate);
   const price=deriveWildzMarketConnectQuoteV128(snapshot,{ownerUserId:owner.ownerReceizId,ownerHandle:owner.profileHandle,priceUsdCents:'2093',currentKai:100});
   snapshot.wallet.balancePhiMicro=balance;
   const needed=BigInt(price.amountPhiMicro)-BigInt(balance);
   const credit=(cents:bigint)=>(cents*1_000_000_000_000n+rate/2n)/rate;
   const topup=marketFundingShortfallV128(snapshot,price);
   assert.ok(credit(topup)>=needed);
   if(needed<=0n)assert.equal(topup,0n);
   else assert.ok(topup===50n||credit(topup-1n)<needed);
  }
 }
});

test('a $10.95 look uses Reserve, then Settlement, then only the missing card funds',()=>{
 for(const [reserve,settlement,first,second,missing,card] of [
   [1200,800,1095,0,0,0], [350,745,350,745,0,0], [0,1100,0,1095,0,0],
   [350,600,350,600,145,145], [100,975,100,975,20,50], [0,0,0,0,1095,1095]
 ]){
   const snapshot=wallet(String((reserve+settlement)*4000));
   const source={...snapshot,wallet:{...snapshot.wallet,valueStates:{
     settledBalanceUsdCents:String(reserve),ecosystemBalanceUsdCents:String(settlement)}}};
   const price=deriveWildzMarketConnectQuoteV128(source,{ownerUserId:owner.ownerReceizId,ownerHandle:owner.profileHandle,priceUsdCents:'1095',currentKai:100});
   assert.deepEqual(walletFundingAllocation(source,price),{reserve:String(first),settlement:String(second),shortfall:String(missing)});
   assert.equal(marketFundingShortfallV128(source,price),BigInt(card));
 }
});

test('missing Settlement during sync cannot trigger an unnecessary card checkout', async () => {
 const f=fixture();
 const partial={...wallet(),wallet:{...wallet().wallet,sync:{projectionComplete:false,lawfulActionProjectionAvailable:false}}};
 await assert.rejects(prepareWildzMarketFundingV128({action:'create',purchaseId,quote},owner,{...f.deps,walletSummary:async()=>partial}), /updating your available balance/);
 assert.equal(f.count(),0);
 const accountOnly={...partial,wallet:{...partial.wallet,creationSigilEntitlementEnabled:false,sync:{source:'account_only',projectionComplete:false,lawfulActionProjectionAvailable:true}}};
 assert.equal(marketFundingShortfallV128(accountOnly,quote),125n);
 const sufficient=wallet('500000');
 assert.equal(marketFundingShortfallV128({...sufficient,wallet:{...sufficient.wallet,sync:partial.wallet.sync}},quote),0n);
});

test('embedded checkout funds exactly the uncovered amount and checks the same buyer and settlement',async()=>{
 const f=fixture('100000'), sessionId='cs_test_12345678';
 const embedded={sessionId,amountUsdCents:'100',clientSecret:sessionId+'_secret_example',
   embedUrl:'https://receiz.com/payments/embed/checkout?client_id=demo&parent_origin=https%3A%2F%2Fwildz.quest'};
 const checkout={...embedded,mode:'embedded',currency:'usd',referenceId:wildzMarketFundingReferenceV128(owner.profileHandle,purchaseId,quote)};
 const deps={...f.deps,embedded:true,checkout:async(body:{amountUsd:string;uiMode:string;embedOrigin?:string})=>{
   assert.equal(body.amountUsd,'1.00');assert.equal(body.uiMode,'embedded');assert.equal(body.embedOrigin,f.deps.origin);
   return {ok:true,checkout};
 }};
 const start=await prepareWildzMarketFundingV128({action:'create',purchaseId,quote},owner,deps);
 assert.deepEqual(start.embedded,embedded);
 const read=()=>prepareWildzMarketFundingV128({action:'check',purchaseId,quote,sessionId,topupUsdCents:'100'},owner,deps);
 f.session({ok:true,session:{...checkout,isPaid:false,state:'open'}});
 assert.deepEqual((await read()).embedded,embedded);
 f.session({ok:true,session:{...checkout,isPaid:true,state:'paid'}});
 assert.equal((await read()).status,'pending');
 f.funds('500000');
 f.session({ok:true,session:{...checkout,isPaid:true,state:'paid'},settlement:{userId:owner.ownerReceizId,amountUsdCents:'100',amountPhiMicro:'400000'}});
 assert.equal((await read()).status,'ready');
});

test('an expired purchase quote cannot replace an open deposit or approve a stale debit',async()=>{
 const f=fixture();
 const request={action:'check' as const,purchaseId,quote,sessionId:'cs_test_12345678',topupUsdCents:'125'};
 const session={sessionId:request.sessionId,isPaid:false,state:'open',currency:'usd',amountUsdCents:'125',
  referenceId:wildzMarketFundingReferenceV128(owner.profileHandle,purchaseId,quote),checkoutUrl:'https://checkout.stripe.com/c/pay/cs_test_12345678'};
 f.deps.currentKai=()=>quote.expiresAtKai;
 const check=()=>prepareWildzMarketFundingV128(request,owner,f.deps);
 f.session({ok:true,session});
 const original=await check();
 assert.equal(original.status,'checkout');
 assert.equal(original.sessionId,session.sessionId);
 f.funds('100000');
 assert.equal((await check()).status,'pending');
 f.funds('500000');
 f.session({ok:true,session:{...session,state:'processing'}});
 assert.equal((await check()).status,'pending');
 f.session({ok:true,session:{...session,state:'paid',isPaid:true},settlement:{userId:owner.ownerReceizId,amountUsdCents:'125',amountPhiMicro:'500000'}});
 assert.equal((await check()).status,'review-required');
 f.session({ok:true,session:{...session,state:'expired'}});
 f.deps.walletSummary=async()=>{throw Error('unnecessary wallet read');};
 assert.equal((await check()).status,'expired');
 assert.equal(f.count(),0);
});

test('Studio funds the exact displayed dollars from a fresh wallet despite Phi drift, never a stale purchase',async()=>{
 const f=fixture();
 const fresh={ok:true,wallet:{...wallet().wallet,quote:{usdPerPhiMicrocents:'10530000000'}}};
 const studio={action:'create' as const,purchaseId,quote,topupUsdCents:'125'};
 const deps={...f.deps,walletSummary:async()=>fresh};
 assert.equal((await prepareWildzMarketFundingV128({action:'create',purchaseId,quote},owner,deps)).status,'review-required');
 const started=await prepareWildzMarketFundingV128(studio,owner,deps);
 assert.equal(started.status,'checkout');
 assert.equal(f.calls[0].amountUsd,'1.25');
 assert.equal(f.calls[0].uiMode,'hosted');
 assert.equal(f.count(),1);
 const check={...studio,action:'check' as const,sessionId:started.sessionId};
 const paid={sessionId:started.sessionId,isPaid:true,state:'paid',currency:'usd',amountUsdCents:'125',referenceId:f.calls[0].referenceId};
 f.session({ok:true,session:paid,settlement:null});
 assert.equal((await prepareWildzMarketFundingV128(check,owner,deps)).status,'pending');
 f.session({ok:true,session:paid,settlement:{userId:owner.ownerReceizId,amountUsdCents:'125',amountPhiMicro:'11871'}});
 assert.equal((await prepareWildzMarketFundingV128(check,owner,deps)).status,'pending');
 const credited={ok:true,wallet:{...fresh.wallet,balancePhiMicro:'11871',balanceUsd:'1.25'}};
 assert.equal((await prepareWildzMarketFundingV128(check,owner,{...deps,walletSummary:async()=>credited})).status,'review-required');
 assert.equal(f.count(),1);
});

test('Studio never changes the approved deposit or treats incomplete funds as zero',async()=>{
 const f=fixture('100000');
 const request={action:'create' as const,purchaseId,quote,topupUsdCents:'125'};
 assert.equal((await prepareWildzMarketFundingV128(request,owner,f.deps)).status,'review-required');
 f.funds('0');
 assert.equal((await prepareWildzMarketFundingV128({...request,topupUsdCents:'100'},owner,f.deps)).status,'review-required');
 const partial={ok:true,wallet:{...wallet().wallet,sync:{projectionComplete:false,lawfulActionProjectionAvailable:false}}};
 await assert.rejects(prepareWildzMarketFundingV128(request,owner,{...f.deps,walletSummary:async()=>partial}),/updating your available balance/);
 await assert.rejects(prepareWildzMarketFundingV128({...request,topupUsdCents:'0'},owner,f.deps));
 assert.equal(f.count(),0);
});

test('the $45.06 Studio look opens at the shown amount after a rate tick and stops if funded elsewhere', async()=>{
 const f=fixture();
 const before={ok:true,wallet:{...wallet().wallet,quote:{usdPerPhiMicrocents:String(Math.round(4506e12/427916))}}};
 const saved=deriveWildzMarketConnectQuoteV128(before,{ownerUserId:owner.ownerReceizId,ownerHandle:owner.profileHandle,priceUsdCents:'4506',currentKai:100});
 assert.equal(saved.amountPhiMicro,'427916');
 const request={action:'create' as const,purchaseId,quote:saved,topupUsdCents:'4506'};
 const after={...before,wallet:{...before.wallet,quote:{usdPerPhiMicrocents:String(Number(saved.usdPerPhiMicrocents)+1)}}};
 const deps={...f.deps,walletSummary:async()=>after,checkout:async(input:{amountUsd:string;uiMode:string;referenceId:string})=>{
   f.calls.push(input);
   return {ok:true,checkout:{mode:'hosted',sessionId:'cs_test_12345678',url:'https://checkout.stripe.com/c/pay/cs_test_12345678',amountUsdCents:'4506',currency:'usd',referenceId:input.referenceId}};
 }};
 assert.equal((await prepareWildzMarketFundingV128(request,owner,deps)).status,'checkout');
 assert.equal(f.calls[0].amountUsd,'45.06');
 const funded={...after,wallet:{...after.wallet,balanceUsd:'45.06',balancePhiMicro:'427916'}};
 assert.equal((await prepareWildzMarketFundingV128(request,owner,{...deps,walletSummary:async()=>funded})).status,'review-required');
 assert.equal(f.calls.length,1);
});
