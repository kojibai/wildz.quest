import assert from "node:assert/strict";
import { marketFundingStore } from "../../src/features/market/wildz-market-funding-browser-v128";
import { createWildzMarketFundingPortV128 } from "../../src/features/market/wildz-market-funding-port-v128";
import { type WildsWalletConnectPhiStore } from "../../src/features/play/wallet/wilds-wallet-connect-phi-port";
import { deriveWildzMarketConnectQuoteV128 } from "../../src/lib/receiz/wildz-market-quote-v128";
import { prepareWildzMarketFundingV128 } from "../../src/lib/receiz/wildz-market-funding-v128";
import { reviewStyleOrder, styleCheckout, type VerifyStyleReservation } from "../../src/features/wardrobe/checkout";
import { createMemoryWildzContinuityDatabase } from "./memory-wildz-continuity-database";

// Offline peers only. The native reservation, signer and external services
// are fixtures. No fetch, user sessions, browser storage or real funds.
export function localSale(
  character: Parameters<typeof reviewStyleOrder>[1], buyer:string, seller:string,
  items: Parameters<typeof reviewStyleOrder>[0]["items"], balanceCents:number
) {
  const state = {
    current:true, reserved:true, approved:true, locked:false, paid:false, kai:101, balanceCents,
    creditCents:0, cardPaid:false, cardSettled:false, checkouts:0,
    sends:0, authorizations:0, observedBySeller:false, loseReply:false,
    afterConsent:()=>{}
  };
  const price = items.reduce((sum,item)=>sum+item.cents,0);
  const owner = {profileHandle:buyer, ownerReceizId:"local-"+buyer};
  const identity = {ownerHandle:buyer,keyId:"a".repeat(64)};
  const wallet = () => ({ok:true,wallet:{userId:owner.ownerReceizId,balancePhiMicro:String(state.balanceCents*4000),
    balanceUsd:(state.balanceCents/100).toFixed(2),quote:{usdPerPhiMicrocents:"250000000"}}});
  const quote = deriveWildzMarketConnectQuoteV128(wallet(),{
    ownerUserId:owner.ownerReceizId,ownerHandle:buyer,priceUsdCents:String(price),currentKai:100
  });
  const order = reviewStyleOrder({buyer,seller,items,quote,reservationHead:"c".repeat(64)},character);
  const assertCurrent = () => { if(!state.current) throw Error("Buyer changed"); };
  const verifyReservation:VerifyStyleReservation = async (terms,phase) => {
    assert.deepEqual(terms,order);
    if(!state.reserved || (phase!=="reserved" && !state.approved) ||
       (phase==="payment-pending" && !state.locked) || (phase==="paid" && !state.paid))
      throw Error("Missing reservation or approval");
  };
  const sessionId="cs_test_local_12345678";
  let referenceId="",amountUsdCents="";
  const database=createMemoryWildzContinuityDatabase();
  const funding = () => createWildzMarketFundingPortV128({
    ...identity, currentIdentity:()=>{assertCurrent(); return identity;},
    store:marketFundingStore(database),authorize:async()=>true,
    request:request=>prepareWildzMarketFundingV128(request,owner,{
      origin:"https://wildz.quest",currentKai:()=>state.kai,walletSummary:async()=>wallet(),
      async checkout(input){
        state.checkouts++;
        referenceId=input.referenceId;
        amountUsdCents=String(Math.round(100*Number(input.amountUsd)));
        return {ok:true,checkout:{sessionId,amountUsdCents,referenceId,mode:"hosted",currency:"usd",
          url:"https://checkout.stripe.com/c/pay/"+sessionId}};
      },
      async checkoutSession(){
        return {ok:true,session:{sessionId,amountUsdCents,referenceId,currency:"usd",
          state:state.cardPaid?"paid":"open",isPaid:state.cardPaid,checkoutUrl:"https://checkout.stripe.com/c/pay/"+sessionId},
          settlement:state.cardSettled?{userId:owner.ownerReceizId,amountUsdCents,amountPhiMicro:String(Number(amountUsdCents)*4000)}:null};
      }
    })
  });
  let saved:unknown, nonce="";
  let queue:Promise<unknown>=Promise.resolve();
  const store:WildsWalletConnectPhiStore={
    load:()=>structuredClone(saved),write:(_,value)=>{saved=structuredClone(value);},
    withLock:(_,run)=>{const next=queue.then(run,run);queue=next;return next;}
  };
  const attempt="v3.AAAAAAAAAAAAAAAA.AA.BBBBBBBBBBBBBBBBBBBBBB";
  const recipientUsername=seller.split(".")[0]!;
  const result={rail:"settlement",recipientUsername,amountPhiMicro:quote.amountPhiMicro};
  const peer=(sellerSide:boolean)=>({
    ...(sellerSide?{keyId:"b".repeat(64),ownerHandle:seller}:identity),
    async beforeSubmit(){ state.locked=state.reserved && state.approved; },
    store,authorization:{async authorize(){
      state.authorizations++; state.afterConsent();
      return {artifact:"local signer fixture",challenge:{}};
    }},
    async fetcher(path:string,init:{body?:string}){
      const body=JSON.parse(init.body??"{}");
      if(!sellerSide && path.endsWith("/preview")){
        nonce=body.operationNonce;
        assert.deepEqual(body,{...result,operationNonce:nonce});
        return Response.json({status:"staged",attempt,...result,expiresAtKai:220});
      }
      if(!sellerSide && path.endsWith("/execute")){
        assert.equal(state.locked,true);
        assert.equal(body.attempt,attempt);
        state.sends++; state.balanceCents-=price; state.creditCents+=price;
        if(state.loseReply) throw Error("Lost response");
        return Response.json({...result,status:"committed"});
      }
      if(path.includes("/observe?")){
        const query=new URL(path,"https://wildz.quest").searchParams;
        assert.deepEqual(Object.fromEntries(query),{attempt,senderHandle:buyer,recipientHandle:seller,
          operationNonce:nonce,amountPhiMicro:quote.amountPhiMicro});
        return Response.json({...result,status:state.sends && (!sellerSide || state.observedBySeller)?"committed":"pending"});
      }
      throw Error("Unexpected local request");
    }
  });
  const reopen=()=>styleCheckout({buyer,character,assertCurrent,funding:funding(),payment:peer(false),
    verifyReservation,currentKai:()=>state.kai});
  const merchant=peer(true);
  return {order,state,reopen,verifyReservation,merchant,assertCurrent};
}
