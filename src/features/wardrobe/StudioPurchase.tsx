"use client";
import type { BankeizCheckout } from "@bankeiz/payments/embedded";
import { BankeizCardPanel } from "../play/wallet/BankeizCardPanel";
import {useEffect,useRef,useState} from "react";
import {defaultContinuityDatabase as db} from "../../lib/receiz/wildz-active-identity";
import {prepareCardSigningWorker} from "../../lib/receiz/wildz-identity-signing-read";
import {createWildzMarketFundingBrowserV128} from "../market/wildz-market-funding-browser-v128";
import {createWildsWalletConnectPhiPort} from "../play/wallet/wilds-wallet-connect-phi-port";
import {authorizeWildsWalletReadWithIdentity} from "../play/wallet/wilds-wallet-read-authorization";
import {authorizeWildsWalletTransferWithIdentity,type PreparedWalletChallenge} from "../play/wallet/wilds-wallet-transfer-authorization";
import {openBeanDelivery} from "./trail-bean-order";
import {openPhotoPass,passKey} from "./photo-pass";
import {studioOrder, primaryDesigns, type StudioCart} from "./primary";
import type {WildzMarketConnectQuoteV128} from "../../lib/receiz/wildz-market-quote-v128";
import {studioRequest} from "./studio-request";
import {prepareOriginal,retainPurchase} from "./custody";
import {WildzPrice} from "../market/WildzPrice";
import {formatWildsUsdCents} from "../play/wallet/wilds-wallet-format";
import {type Look,type Selection} from "./styles";
import css from "./studio.module.css";

type Pending = {deliveryAttempt?:string;renewed?:boolean; funding?:boolean; staged?:{attempt:string};purchaseId:string;cart:StudioCart; selection:Selection; quote:WildzMarketConnectQuoteV128};
const pendingKey=(scope:string)=>"wildz:studio:order:"+scope;
export const readStudioOrder=(scope:string)=>db.read<Pending>("meta",pendingKey(scope));
export async function readPhotoPass(keyId:string,owner:string){
  const held=await db.read("meta",passKey(keyId));
  return held ? !!await openPhotoPass(held,keyId,owner) : false;
}
export type StudioDelivery = {checkCurrent():void; status?(message:string):void; finish(verified?:Look):void};
export function StudioPurchase({cart,scope,keyId,owner,selection,onComplete,onBusy,busy,save,onRate,resuming,onBeans,prepareOnOpen,details,notice,held,onSettled}:{
  onSettled?():StudioDelivery;
  details?():void;notice?:string;held?:boolean;
  onBeans?(credit:Awaited<ReturnType<typeof openBeanDelivery>>):Promise<void>;
  prepareOnOpen?:boolean;resuming?:boolean;cart:StudioCart;scope:string;keyId:string;owner:string;selection:Selection;busy:boolean;
  onComplete(look?:Look):void;onBusy(value:boolean,previewId?:string):void;save?():Promise<void>;onRate?(rate?:string):void;
}) {
  const [phase,setPhase]=useState<"review"|"pay"|"fund"|"resume">(resuming?"resume":"review");
  const [panel,setPanel]=useState<BankeizCheckout>();
  const [hosted,setHosted]=useState(false);
  const [exact,setExact]=useState<string>();
  const [topup,setTopup]=useState<string>(); // Exact USD cents shown on the card button.
  const [step,setStep]=useState(details?"Pricing…":"");
  const [paid,setPaid]=useState(false);
  const [note,setNote]=useState("");
  const unsigned=useRef<PreparedWalletChallenge|undefined>(undefined);
  const fundingChallenge=useRef<unknown>(undefined);
  const preview=useRef<Pending|null>(null);
  const live=useRef(true), running=useRef(false);
  useEffect(()=>{
    if(phase==="fund" && typeof Worker!=="undefined")return prepareCardSigningWorker();
  },[phase]);
  useEffect(()=>{ live.current=true; return ()=>{live.current=false;}; },[]);
  // Some mobile hosts keep this document alive behind a checkout window.
  // Back/foreground is only a signal to observe the original saved order.
  useEffect(()=>{
    if(!hosted || busy || phase!=="resume" || typeof document==="undefined")return;
    const resume=()=>{
      if(!document.hidden && !running.current)void proceed(true);
    };
    const restore=(event:PageTransitionEvent)=>{if(event.persisted)resume();};
    document.addEventListener("visibilitychange",resume);
    window.addEventListener("pageshow",restore);
    return ()=>{
      document.removeEventListener("visibilitychange",resume);
      window.removeEventListener("pageshow",restore);
    };
  });
  // ExplorerStudio keys this panel to the exact selection. Opening it can
  // price a new cart or read an existing transfer, never authorize a send.
  const initialReview=useRef({run:(signal?:AbortSignal)=>proceed(true,signal),defer:!!details && !resuming});
  useEffect(()=>{
    if(!prepareOnOpen)return;
    const initial=initialReview.current;
    if(!initial.defer){void initial.run();return;}
    // Coalesce same-turn changes. Only the unsigned quote belongs to the
    // preview's lifetime. A submitted payment or delivery must survive it.
    const previewRequest=new AbortController();
    const timer=setTimeout(()=>initial.run(previewRequest.signal),0);
    return ()=>{clearTimeout(timer);previewRequest.abort();};
  },[prepareOnOpen]);
  async function proceed(background=false,quoteSignal?:AbortSignal) {
    if(busy||running.current)return;
    running.current=true;
    if(hosted)setHosted(false);
    if(!background)onBusy(true,preview.current?.purchaseId);
    setStep(phase==="pay"?"Authorizing…":phase==="resume"?"Finding order…":phase==="fund"?"Opening card…":details?"Pricing…":"Reviewing…");
    setNote(phase==="fund"?"Opening secure checkout · Your order is saved here.":phase==="pay"?"Confirming the payment to @wildz…":phase==="resume"?"Checking your saved order…":"Checking your wallet and the selected pieces…");
    let deliveryHost:StudioDelivery|undefined;
    let confirmedTransfer:string|undefined;
    const current=()=>{
      if(deliveryHost)deliveryHost.checkCurrent();
      else if(!live.current)throw Error("Reopen the original explorer’s Studio.");
      return {keyId,ownerHandle:owner};
    };
    try {
      if(cart.beans && !onBeans)throw Error("Reopen the Trail Bean order.");
      const finishBeans=async (value:unknown,pending:Pending)=>{
        const delivery=await openBeanDelivery(value,cart,keyId,owner,pending.quote);
        const receiptKey="wildz:beans:original:"+pending.purchaseId;
        await db.transaction(["meta"],"readwrite",async tx=>{
          const held=await tx.get<typeof delivery.original>("meta",receiptKey);
          if(held && held.artifactSha256!==delivery.original.artifactSha256)throw Error("This order already has a different receipt.");
          if(!held)await tx.put("meta",delivery.original,receiptKey);
        });
        current();
        await onBeans!(delivery);
        await db.transaction(["meta"],"readwrite",async tx=>{
          if((await tx.get<Pending>("meta",pendingKey(scope)))?.purchaseId===pending.purchaseId)
            await tx.delete("meta",pendingKey(scope));
        });
        current();onComplete();
      };
      current();
      const request=(action:Parameters<typeof studioRequest>[3],extra?:object,resumeDelivery?:()=>Promise<boolean>)=>studioRequest(owner,keyId,cart,action,extra,{
        resumeDelivery,quoteSignal,
        checkCurrent:current,onPaid:transferId=>{
          confirmedTransfer=transferId;
          setPaid(true);setStep("Delivering…");setNote("Payment verified · Adding your pieces to Owned…");
          // The shell can take over the *same* paid stream after Studio
          // unmounts. No sign, lock, send or new review runs after handoff.
          if(!cart.beans && !cart.photo && cart.ids.length && onSettled)deliveryHost=onSettled();
        },onProgress:(count,original)=>{
          current();
          prepareOriginal(original);
          if(deliveryHost){
            deliveryHost.status?.("Paid · Received "+count+" of "+cart.ids.length+" pieces");
            return;
          }
          setStep("Delivering…");
          setNote("Payment verified · Received "+count+" of "+cart.ids.length+" pieces");
        },onRefresh:()=>{setStep("Connecting…");setNote("Refreshing your wallet session…");},
        onRefreshed:()=>{
          setStep(action==="deliver"?"Checking order…":"Pricing…");
          setNote(action==="deliver"?"Connected · Checking the saved transfer…":"Connected · Checking your wallet…");
        }
      });
      const savedOrder=await readStudioOrder(scope);
      current();
      if(resuming && !savedOrder && phase==="resume"){setNote("Reopen Owned to see your latest pieces.");return;}
      if(savedOrder && preview.current && savedOrder.purchaseId!==preview.current.purchaseId)
        throw Error("Another window changed this order. Reopen the Studio to review it.");
      let pending=savedOrder??preview.current;
      const fresh=!pending;
      const offer=fresh?await request("quote"):undefined;
      current();
      const quote=pending?.quote??offer?.quote;
      const order=studioOrder(cart,keyId,owner,quote);
      const quotedShortfall:string|undefined=offer?.topupUsdCents;
      const split=offer?.allocation;
      if(!pending) {
        unsigned.current=offer.prepared;
        fundingChallenge.current=offer.fundingChallenge;
        pending={cart,selection,quote,staged:offer.staged,purchaseId:order.purchaseId};
        preview.current=pending;
      }else{
        if(order.purchaseId!==pending.purchaseId || (pending.cart!==cart && primaryDesigns(pending.cart,keyId,owner).reference!==order.reference))
          throw Error("Resume the previous order before starting a new one.");
        if(held && savedOrder && !cart.beans && !cart.photo){
          const equipped=await retainPurchase(scope,owner,"held",order,{selection:pending.selection,checkCurrent:current});
          current();onComplete(equipped);return;
        }
        if(cart.beans){
          const held=await db.read("meta","wildz:beans:original:"+pending.purchaseId);
          current();
          if(held)return await finishBeans(held,pending);
        }
      }
      setExact(quote.amountPhiMicro);onRate?.(quote.usdPerPhiMicrocents);
      // Browsing a quote never reserves a piece or blocks editing a different look.
      // Persist before leaving for card funding or authorizing an actual transfer.
      if(!fresh && !savedOrder && (phase==="pay"||phase==="fund")){
        await db.transaction(["meta"],"readwrite",async tx=>{
          if(await tx.get("meta",pendingKey(scope)))throw Error("Reopen the existing review.");
          await tx.put("meta",phase==="fund"?{...pending,funding:true}:pending,pendingKey(scope));
        });
      }
      const clear=()=>db.transaction(["meta"],"readwrite",async tx=>{
        const saved=await tx.get<Pending>("meta",pendingKey(scope));
        if(saved && studioOrder(saved.cart,keyId,owner,saved.quote).purchaseId===order.purchaseId)
          await tx.delete("meta",pendingKey(scope));
      });
      async function replaceReview(next:Pending){
        await db.transaction(["meta"],"readwrite",async tx=>{
          const saved=await tx.get<Pending>("meta",pendingKey(scope));
          if(saved?.purchaseId!==order.purchaseId)throw Error("Another window updated this order. Reopen the Studio.");
          await tx.put("meta",next,pendingKey(scope));
        });
        current();
        preview.current=next;
      }
      const reviewed=pending;
      const payment=createWildsWalletConnectPhiPort({...current(),currentBinding:current,
        authorization:unsigned.current?{authorize:input=>{
          const challenge=unsigned.current;
          unsigned.current=undefined;
          return authorizeWildsWalletTransferWithIdentity(keyId,input,undefined,challenge);
        }}:undefined,
        studioReview:pending.staged ? {attemptId:order.leg.attemptId,staged:pending.staged} : undefined,
        beforeSubmit:async(_,receipt)=>{
          current();
          setStep("Reserving…");
          if((await request("lock",{attempt:receipt.attempt,quote})).locked!==true)throw Error("Review your payment again.");
          // Keep the locator for funded purchases too, before the wallet
          // dispatches. It cannot grant ownership or prove settlement.
          if(reviewed.funding || (!reviewed.staged && reviewed.deliveryAttempt!==receipt.attempt))
            await replaceReview({...reviewed,funding:false,deliveryAttempt:receipt.attempt});
          current();setStep("Paying…");setNote("Sending the approved payment to @wildz…");
        }});
      const savedAttempt=pending.deliveryAttempt??pending.staged?.attempt;
      let submitted:ReturnType<typeof payment.submissionPhase>|"unreadable";
      try {submitted=payment.submissionPhase(order.leg);}
      catch(error){
        // A damaged or inaccessible send journal must never authorize another
        // debit. A held order still has its own authenticated lookup reference.
        if(!savedOrder || !savedAttempt || phase!=="resume" || pending.funding)throw error;
        current();
        submitted="unreadable";
      }
      const recover=submitted==="submitted"||submitted==="rejected";
      const locate=(submitted==="none" || submitted==="unreadable") && phase==="resume" && !pending.funding && !!savedAttempt;
      if(paid && !recover && !locate)throw Error("Payment verified. Reopen this order to finish delivery.");
      const resumeFunding=phase==="resume" && !!savedOrder && (pending.funding || !savedAttempt) && submitted==="none";
      if(background && (submitted==="rejected" || (!fresh && !recover && !locate && !resumeFunding))){
        setNote("Your order is saved. Check it to continue.");return;
      }
      // Rejections and legacy unstaged payments use the separate wallet observer.
      // Staged Studio orders go directly to the authenticated delivery route.
      if(!fresh && (submitted==="rejected" || (recover && !pending.staged)) &&
        !await authorizeWildsWalletReadWithIdentity(keyId))throw Error("Reconnect your wallet to continue.");
      current();
      // A fresh quote already priced the cart and checked the same wallet.
      // A funded quote includes its Connect preview. The server verifies
      // the exact amount and expiry again before locking.
      const showCard=(cents:string)=>{
        setTopup(cents);
        setPhase("fund");
        setNote(cents==="50"?"$0.50 minimum · Any extra stays in your wallet.":"Fund your wallet, then confirm here.");
      };
      if(!recover && fresh && quotedShortfall!==undefined){
        if(quotedShortfall==="0"){
          setPhase("pay");
          const parts=split && [split.reserve!=="0" && formatWildsUsdCents(split.reserve)+" Reserve",
            split.settlement!=="0" && formatWildsUsdCents(split.settlement)+" Settlement"].filter(Boolean).join(" + ");
          setNote(parts ? parts+" → @wildz" : "Confirm one payment to @wildz for "+(cart.beans?cart.beans.quantity+" Trail Beans.":cart.photo?"Photo Face.":cart.ids.length===1?"this piece.":"all "+cart.ids.length+" pieces."));
        }else{
          showCard(quotedShortfall);
        }
        return;
      }
      // A saved locator can survive loss of the browser send journal.
      // Check that exact transfer before considering a new wallet review.
      const checkingRenewal=locate || (pending.renewed && !pending.funding && phase==="resume" && !!savedAttempt);
      if(background && !recover && !resumeFunding && !(checkingRenewal && savedAttempt))return;
      if(!recover && !checkingRenewal && !(phase==="pay" && pending.staged)) {
        const deposit=!background && !fresh && phase==="fund" ? topup : undefined;
        const funding=createWildzMarketFundingBrowserV128({...current(),currentIdentity:current,studioChallenge:deposit?fundingChallenge.current:undefined});
        fundingChallenge.current=undefined;
        const status=await funding.ensure({purchaseId:order.purchaseId,quote},!!deposit,deposit);
        current();
        if(status.status==="checkout" && status.embedded){
          setPhase("resume");
          setNote("Check this order to continue. Your purchase still needs your confirmation.");
          setPanel(status.embedded);
          return;
        }
        if(status.status==="checkout" && status.checkoutUrl){
          setPhase("resume");
          setHosted(true);
          setNote("Your order is saved. Return here to confirm it.");
          window.location.assign(status.checkoutUrl);
          return;
        }
        // Only the checked wallet can take a card return to a new, unsigned
        // purchase review. Neither the return URL nor checkout can send Phi.
        // Renewed transfers keep their original attempt and recovery path.
        if(!savedAttempt && !pending.renewed && (status.status==="review-required" || status.status==="expired" || status.status==="ready")){
          setPhase("resume");
          setStep("Updating…");
          const next=await request("quote");
          current();
          const refreshed=studioOrder(cart,keyId,owner,next.quote);
          const short=next.topupUsdCents!=="0";
          if(!next.topupUsdCents || (!short && !next.staged?.attempt))throw Error("Check this order again.");
          await replaceReview({...pending,quote:refreshed.quote,purchaseId:refreshed.purchaseId,staged:next.staged,funding:short});
          unsigned.current=next.prepared;
          fundingChallenge.current=next.fundingChallenge;
          setExact(refreshed.quote.amountPhiMicro);onRate?.(refreshed.quote.usdPerPhiMicrocents);
          if(short)showCard(next.topupUsdCents);
          else {
            setPhase("pay");
            setNote("Your wallet covers this order. Confirm to pay @wildz.");
          }
          return;
        }
        if(status.status==="review-required"||status.status==="expired"){
          if(pending.renewed){
            const refreshed={...pending,funding:false};
            await replaceReview(refreshed);
            setPhase("resume");setNote(status.message+" Check this order for an updated review.");return;
          }
          await clear(); preview.current=null; setExact(undefined); onRate?.(); setPhase("review"); setNote(status.message+" Your selection is saved here. No payment was sent to @wildz.");return;
        }
        if(status.status!=="ready"){
          const short=status.status==="pending" && status.needsFunding===true;
          if(short && status.topupUsdCents)showCard(status.topupUsdCents);
          else {setPhase("resume");setNote(status.message);}
          return;
        }
        if(phase!=="pay" || fresh){
          setPhase("pay");
          setNote(cart.beans?"Pay @wildz from your wallet to add the Beans.":"Pay @wildz from your wallet. The original will be issued to you.");
          return;
        }
      }
      current();
      setPhase("resume");
      // Delivery reads the original sender record by nonce. Don't scan chat
      // history for a second opinion on the same Studio payment.
      const result=checkingRenewal && !recover && savedAttempt
        ? {status:"pending" as const,receipt:{schema:"wildz.wallet.connect-transfer-receipt.v1" as const,attempt:savedAttempt,leg:order.leg}}
        : recover ? await payment.observePhi(order.leg) : await payment.sendPhi(order.leg);
      const receipt=result.receipt;
      if(!recover && result.status==="failed" && !receipt && payment.submissionPhase(order.leg)==="prepared"){
        // The Connect port has not crossed its durable submitted checkpoint.
        // Preserve the exact attempt, including any reservation with a lost reply.
        setNote((result.message || "Review this order again.")+" This attempt stopped before transfer.");
        return;
      }
      if(receipt?.schema==="wildz.wallet.connect-zero-write-receipt.v1" && result.status==="failed"){
        if((await request("release",{quote,attempt:receipt.attempt,noWriteWitness:receipt.noWriteWitness})).released===true){
          await clear(); preview.current=null; setExact(undefined); onRate?.(); setPhase("review"); setNote("No payment was made. Review the current balance.");return;
        }
      }
      if((result.status!=="committed" && result.status!=="pending") || receipt?.schema!=="wildz.wallet.connect-transfer-receipt.v1")
        throw Error(result.message||"Check this payment again.");
      current();
      setStep("Confirming…");
      setNote("Matching the original transfer to @wildz in your ledger…");
      const delivery=await request("deliver",{quote,attempt:receipt.attempt},async()=>{
        const saved=await readStudioOrder(scope);
        current();
        if(saved?.purchaseId!==order.purchaseId ||
           (saved.deliveryAttempt??saved.staged?.attempt)!==receipt.attempt)return false;
        deliveryHost?.status?.("Paid · Resuming delivery…");
        setStep("Resuming…");setNote("Finishing your saved order. No new payment will be sent.");
        return true;
      });
      current();
      if(delivery.review){
        if(paid || deliveryHost)throw Error("Finish the original delivery. No additional payment is needed.");
        if(submitted==="unreadable")throw Error("Your wallet history is unavailable. Keep this order and check it again before paying.");
        const {quote,staged,topupUsdCents}=delivery.review;
        const refreshed=studioOrder(cart,keyId,owner,quote);
        if(!staged?.attempt || staged.amountPhiMicro!==quote.amountPhiMicro || refreshed.purchaseId===order.purchaseId)
          throw Error("Check the original payment again.");
        const funding=topupUsdCents!=="0";
        await replaceReview({...pending,deliveryAttempt:undefined,quote,staged,renewed:true,funding,purchaseId:refreshed.purchaseId});
        setExact(quote.amountPhiMicro);onRate?.(quote.usdPerPhiMicrocents);
        setTopup(funding?topupUsdCents:undefined);
        setPhase(funding?"fund":"pay");
        setNote(funding?"No transfer recorded. Add the shortfall by card, then confirm your order.":
          "No transfer recorded. Confirm the updated amount to pay @wildz using the same payment reference.");
        return;
      }
      deliveryHost?.status?.("Paid · Verifying your look…");
      setStep("Saving…");setNote("Verifying your originals on this device…");
      if(cart.beans)return await finishBeans(delivery.beans,pending);
      if(cart.photo){
        const pass=await openPhotoPass(delivery.pass,keyId,owner,order.purchaseId);
        await db.transaction(["meta"],"readwrite",async tx=>{
          await tx.put("meta",pass,passKey(keyId));
          if((await tx.get<Pending>("meta",pendingKey(scope)))?.purchaseId===order.purchaseId)
            await tx.delete("meta",pendingKey(scope));
        });
        current();onComplete();return;
      }
      const equipped=await retainPurchase(scope,owner,delivery.originals,{...order,transferId:confirmedTransfer},{selection:pending.selection,checkCurrent:current});
      current();
      if(deliveryHost)deliveryHost.finish(equipped);
      else onComplete(equipped);
    } catch(error){
      deliveryHost?.finish();
      if(live.current)setNote(error instanceof Error && error.message ? error.message:"Reopen your order to continue.");
    } finally {
      if(live.current)setStep("");
      running.current=false;
      if(!background && live.current)onBusy(false);
    }
  }
  const compact=details && !busy && !resuming && (phase==="pay" || (phase==="review" && !!step));
  return <footer className={phase==="fund"?css.cardFunding:undefined}>
    {compact ? notice && <p role="status">{notice}</p> : <p role="status">{note || (phase==="resume"?"Resume the saved order. Checking it won’t send another payment.":cart.beans?"One-time purchase · $0.01 per Bean":cart.photo?"Permanent upgrade · Change photos anytime":"Made on purchase · New pieces go to Owned")}</p>}
    <div><span><small>{cart.beans?"Trail Beans":cart.photo?"Photo Face":cart.ids.length+" new"+(details?" · @wildz":"")}</small><strong><WildzPrice phiFirst cents={cart.cents} exact={exact}/></strong></span>
      {details ? <button disabled={busy} onClick={details}>Details</button> : save && (phase==="review" || (prepareOnOpen && !resuming && !busy && (phase==="pay" || phase==="fund"))) && <button disabled={busy} onClick={save}>Save look</button>}
      <button className={css.primary} disabled={busy||!!step} onClick={()=>proceed()}>
        {step||(busy?"Saving…":phase==="pay"?(details?"Buy now":"Confirm purchase"):phase==="fund"?(topup?"Add "+formatWildsUsdCents(topup)+" by card":"Fund by card"):phase==="resume"?(paid?"Finish delivery":"Check order"):details?"Retry price":"Review payment")}
      </button></div>
    {panel && <BankeizCardPanel checkout={panel} onDismiss={()=>setPanel(undefined)}
      onCheck={()=>{setPanel(undefined);void proceed();}}/>}
  </footer>;
}
