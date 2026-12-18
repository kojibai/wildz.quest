import type { ReceizClient } from "@receiz/sdk";
import { transportReceizSealedArtifactV124 } from "@receiz/sdk";
import type { WildzCharacterGenesis } from "../identity/wildz-genesis";
import { canonicalPortableCardJson as canonical, sha256PortableBasis } from "../play/portable-card";
import { parseWildzPlayerCoordinate } from "../../lib/receiz/wildz-player-coordinate";
import { admitWildzMarketConnectQuoteV128, type WildzMarketConnectQuoteV128 } from "../../lib/receiz/wildz-market-quote-v128";
import { openStyle, type StyleOriginal } from "../../lib/receiz/wildz-wardrobe";
import type { WildsWalletBearerOpenPort } from "../play/wallet/wilds-wallet-bearer-gift-proof";
import type { WildzMarketFundingPortV128 } from "../market/wildz-market-funding-port-v128";
import { admitWildsWalletConnectPhiReceipt, createWildsWalletConnectPhiPort, type WildsWalletConnectPhiReceipt } from "../play/wallet/wilds-wallet-connect-phi-port";
import { styleSlots, extendedCodes, craftsmanship, designCode, fromDesignCode, reviewPrimary, tailor } from "./styles";
import type { wardrobeStore } from "./custody";

type Closet = ReturnType<typeof wardrobeStore>;
type PaymentOptions = Parameters<typeof createWildsWalletConnectPhiPort>[0];
type Listing = Readonly<{code:string; sourceSha:string; cents:number}>;
type Terms = Readonly<{
  buyer:string; seller:string; reservationHead:string;
  items:readonly Listing[]; quote:WildzMarketConnectQuoteV128;
}>;
export type StyleOrder = Terms & Readonly<{purchaseId:string}>;
const sha = /^[0-9a-f]{64}$/;
const digest = (value:unknown) => sha256PortableBasis(canonical(value)).slice(7);
function requireHandle(value:string) {
  if (!value || parseWildzPlayerCoordinate(value)?.profileHandle !== value) throw Error("Invalid wardrobe participant.");
}

// Display terms only. A price, a design code or a digest cannot prove ownership.
// Never publish the bearer bytes in the listing or attach them to a funding request.
export async function describeStyleListing(original:StyleOriginal, seller:string, cents:number, artifacts?:WildsWalletBearerOpenPort):Promise<Listing> {
  requireHandle(seller);
  const source = await openStyle(original, artifacts);
  if (source.derived.ownerReceizId !== seller || !Number.isSafeInteger(cents) || cents < 1 || cents > 1_000_000_000)
    throw Error("The seller or listing price changed.");
  if (!source.purchase && !source.derived.appendCount && (seller !== tailor || cents !== craftsmanship(source.item).cents))
    throw Error("The original edition must use the house price.");
  return {code:designCode(source.item), sourceSha:source.original.artifactSha256, cents};
}

function bindTerms(input:Terms):StyleOrder {
  const {buyer,seller,reservationHead}=input;
  requireHandle(buyer);
  requireHandle(seller);
  if (buyer === seller || typeof reservationHead !== "string" || !sha.test(reservationHead) ||
      !Array.isArray(input.items) || input.items.length < 1 || input.items.length > styleSlots.length) throw Error("Invalid wardrobe order.");
  const sources = new Set<string>(), slots = new Set<string>();
  let total = 0;
  const items = input.items.map(({code,sourceSha,cents}) => {
    const item = fromDesignCode(code);
    if (designCode(item)!==code || typeof sourceSha !== "string" || !sha.test(sourceSha) ||
        !Number.isSafeInteger(cents) || cents<1 || cents>1_000_000_000 || slots.has(item.category) || sources.has(sourceSha) ||
        seller===tailor && cents!==craftsmanship(item).cents) throw Error("Review the exact editions and prices.");
    slots.add(item.category);
    sources.add(sourceSha);
    total+=cents;
    return Object.freeze({code,sourceSha,cents});
  });
  const quote=admitWildzMarketConnectQuoteV128(input.quote);
  if (total>1_000_000_000 || quote.priceUsdCents!==String(total) || quote.ownerHandle!==buyer)
    throw Error("The wallet quote does not match this wardrobe order.");
  const terms = {buyer,seller,reservationHead,items:Object.freeze(items),quote};
  return Object.freeze({...terms,purchaseId:"market:purchase:"+digest({wardrobe:terms})});
}

export function reviewStyleOrder(input:Terms, character:WildzCharacterGenesis):StyleOrder {
  const order = bindTerms(input);
  if (order.seller===tailor) {
    const pieces=order.items.map(item=>fromDesignCode(item.code));
    reviewPrimary(character,pieces.map(item=>item.id),new Set(),extendedCodes(pieces));
  }
  return order;
}

function exactOrder(value:StyleOrder) {
  const order=bindTerms(value);
  if (canonical(value)!==canonical(order)) throw Error("The reviewed wardrobe order changed.");
  return order;
}

function leg(order:StyleOrder) {
  return {attemptId:order.purchaseId+":wardrobe",senderHandle:order.buyer,recipientHandle:order.seller,amountPhiMicro:order.quote.amountPhiMicro};
}

// Implementations must independently open the current native reservation and
// the exact seller and buyer approvals. No client-supplied flag grants a sale.
export type VerifyStyleReservation = (order:StyleOrder, phase:"reserved"|"approved"|"payment-pending"|"paid")=>Promise<void>;

export function styleCheckout(input:{
  character:WildzCharacterGenesis;
  buyer:string;
  assertCurrent():void;
  funding:WildzMarketFundingPortV128;
  verifyReservation:VerifyStyleReservation;
  payment:PaymentOptions;
  currentKai():number;
}) {
  function admit(value:StyleOrder) {
    input.assertCurrent();
    const order=reviewStyleOrder(value,input.character);
    if (input.payment.ownerHandle!==input.buyer || order.buyer!==input.buyer || canonical(value)!==canonical(order))
      throw Error("The reviewed wardrobe order changed.");
    return order;
  }
  async function check(order:StyleOrder, phase:"reserved"|"approved"|"payment-pending") {
    input.assertCurrent();
    await input.verifyReservation(order,phase);
    input.assertCurrent();
    const kai=input.currentKai();
    if (!Number.isSafeInteger(kai) || kai<order.quote.issuedAtKai || kai>=order.quote.expiresAtKai)
      throw Error("Review a fresh quote before paying.");
  }
  const port=(order:StyleOrder)=>createWildsWalletConnectPhiPort({...input.payment,
    currentBinding(){
      input.assertCurrent();
      return input.payment.currentBinding?.() ?? input.payment;
    },
    beforeSubmit:async (payment,receipt)=>{
      input.assertCurrent();
      const state=await input.funding.ensure({purchaseId:order.purchaseId,quote:order.quote},false);
      input.assertCurrent();
      if(state.status!=="ready") throw Error(state.message);
      // As in the Market controller, the reservation must already be locked
      // against release before Connect can submit the signed debit.
      await input.payment.beforeSubmit?.(payment,receipt);
      await check(order,"payment-pending");
    }
  });
  return {
    // Only an explicit funding action can create a card checkout. Returning
    // from it never signs a payment or releases a bearer.
    async funding(value:StyleOrder, allowCheckout:boolean) {
      const order=admit(value);
      const payment=port(order);
      const transfer=leg(order);
      const phase=payment.submissionPhase(transfer);
      if (phase!=="prepared" && (phase!=="none" || (await payment.observePhi(transfer)).status!=="none"))
        throw Error("Check the original payment first.");
      await check(order,"reserved");
      const result=await input.funding.ensure({purchaseId:order.purchaseId,quote:order.quote},allowCheckout);
      input.assertCurrent();
      return result;
    },
    async approve(value:StyleOrder) {
      const order=admit(value), payment=port(order), transfer=leg(order);
      // Unknown or already completed payments always recover the same receipt,
      // including after reload, account reconnection and quote expiry.
      if (payment.submissionPhase(transfer)!=="prepared") {
        const known=await payment.observePhi(transfer);
        input.assertCurrent();
        if (known.status!=="none") return known;
      }
      await check(order,"approved");
      const result=await payment.sendPhi(transfer);
      input.assertCurrent();
      return result;
    }
  };
}

// Run on the seller's side. An alleged buyer receipt is only a locator.
// Independent Connect observation and the paid reservation are both required.
export async function releasePaidStyles(input:{
  order:StyleOrder; seller:string; receipt:WildsWalletConnectPhiReceipt;
  verifyReservation:VerifyStyleReservation;
  payment:PaymentOptions;
  closet:Closet; scope:string;
  assertCurrent():void; artifacts?:WildsWalletBearerOpenPort;
}) {
  input.assertCurrent();
  const order=exactOrder(input.order);
  if(order.seller!==input.seller || input.payment.ownerHandle!==input.seller) throw Error("Wrong wardrobe seller.");
  const transfer=leg(order);
  const receipt=admitWildsWalletConnectPhiReceipt(input.receipt,transfer);
  const observed=await createWildsWalletConnectPhiPort(input.payment).observePhi(transfer,receipt);
  if(observed.status!=="committed" || canonical(observed.receipt)!==canonical(receipt))
    throw Error("Seller proceeds have not been confirmed.");
  input.assertCurrent();
  const originals:StyleOriginal[]=[];
  for(const item of order.items){
    const {original}=await input.closet.heldStyle(input.scope,input.seller,fromDesignCode(item.code).id);
    if(canonical(await describeStyleListing(original,input.seller,item.cents,input.artifacts))!==canonical(item))
      throw Error("The reserved edition changed.");
    originals.push(original);
  }
  await input.verifyReservation(order,"paid");
  input.assertCurrent();
  return originals;
}

// Reopen every private delivery before the first claim. Retain each verified
// successor immediately so a retry after a partial delivery skips that piece.
export async function receivePaidStyles(input:{
  order:StyleOrder; buyer:string; scope:string; originals:readonly StyleOriginal[];
  verifyReservation:VerifyStyleReservation;
  closet:Closet; artifacts?:WildsWalletBearerOpenPort;
  ownership:Pick<ReceizClient["ownership"],"claimBearerAsset">; assertCurrent():void;
}) {
  input.assertCurrent();
  const order=exactOrder(input.order);
  if(input.buyer!==order.buyer || order.items.length!==input.originals.length) throw Error("Incomplete wardrobe delivery.");
  const originals=await Promise.all(input.originals.map(original=>openStyle(original,input.artifacts)));
  for(const [i,source] of originals.entries()){
    const item=order.items[i]!;
    if(source.original.artifactSha256!==item.sourceSha || source.derived.ownerReceizId!==order.seller ||
       designCode(source.item)!==item.code) throw Error("The delivered edition changed.");
  }
  const pending=[];
  for(const source of originals){
    input.assertCurrent();
    if(!await input.closet.receivedTransfer(input.scope,input.buyer,source)) pending.push(source);
  }
  // An already accepted delivery reopens without a network dependency.
  if(pending.length) await input.verifyReservation(order,"paid");
  for(const source of pending){
    input.assertCurrent();
    const successor=await input.ownership.claimBearerAsset({artifact:source.opened.sealedArtifact});
    // Preserve a completed claim in its original buyer scope even if the
    // active account changes while the SDK is returning the successor.
    const accepted=await transportReceizSealedArtifactV124(successor);
    await input.closet.retainTransfer(input.scope,input.buyer,source.original,accepted);
  }
  input.assertCurrent();
  return originals.map(s=>s.item);
}
