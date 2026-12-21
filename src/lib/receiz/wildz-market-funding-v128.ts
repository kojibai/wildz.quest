import { embeddedCheckoutOptions, readBankeizCheckout, type BankeizCheckout } from "@bankeiz/payments/embedded";
import {canonicalPortableCardJson,sha256PortableBasis} from '../../features/play/portable-card';
import {admitWildzMarketConnectQuoteV128,marketConnectRate,deriveWildzMarketConnectQuoteV128,sameWildzMarketConnectQuoteV128,type WildzMarketConnectQuoteV128} from './wildz-market-quote-v128';
import {validateWildzCardCheckoutUrlV128} from './wildz-card-checkout-url-v128';
export {validateWildzCardCheckoutUrlV128} from './wildz-card-checkout-url-v128';

export type WildzMarketFundingRequestV128=Readonly<{action:'create'|'check'|'read';purchaseId:string;quote:WildzMarketConnectQuoteV128;sessionId?:string;topupUsdCents?:string}>;
export type WildzMarketFundingResultV128=Readonly<{status:'ready'|'checkout'|'pending'|'expired'|'review-required';message:string;needsFunding?:boolean;sessionId?:string;checkoutUrl?:string;embedded?:BankeizCheckout;topupUsdCents?:string}>;
export type WildzMarketFundingDependenciesV128=Readonly<{
 currentKai():number;origin:string;embedded?:boolean;returnPath?:'/'|'/market';walletSummary():Promise<unknown>;
 checkout(input:Readonly<{accountFunding:true;amountUsd:string;currency:'usd';uiMode:'hosted'|'embedded';embedOrigin?:string;referenceId:string;description:string;successUrl:string;cancelUrl:string}>):Promise<unknown>;
 checkoutSession(input:Readonly<{sessionId:string}>):Promise<unknown>;
}>;
const object=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);
const unsigned=(value:unknown):value is string=>typeof value==='string'&&/^(?:0|[1-9][0-9]{0,29})$/.test(value);
const sessionId=(value:unknown):value is string=>typeof value==='string'&&/^cs_[a-zA-Z0-9_]{8,200}$/.test(value);
const positiveCents=(value:unknown):value is string=>unsigned(value)&&BigInt(value)>=50n&&BigInt(value)<=10_000_000n;
export function wildzMarketFundingReferenceV128(ownerHandle:string,purchaseId:string,quote:WildzMarketConnectQuoteV128){
 return 'wildz:market:'+sha256PortableBasis(canonicalPortableCardJson({ownerHandle,purchaseId,quote})).replace(/^sha256:/,'');
}
function admitRequest(value:WildzMarketFundingRequestV128){
 const keys=Object.keys(value).sort().join(',');
 if(!object(value)||!/^market:purchase:[a-f0-9]{64}$/.test(value.purchaseId)
  ||!( (value.action==='read'||value.action==='create') && keys==='action,purchaseId,quote'
    || value.action==='create' && keys==='action,purchaseId,quote,topupUsdCents' && positiveCents(value.topupUsdCents)
    || value.action==='check' && keys==='action,purchaseId,quote,sessionId,topupUsdCents' && sessionId(value.sessionId) && positiveCents(value.topupUsdCents)
  ))throw Error('The exact saved purchase checkout is required.');
 return admitWildzMarketConnectQuoteV128(value.quote);
}

/** Connect debits one combined wallet (settled_first_then_phi). Bankeiz
 * calls the settled portion Reserve and the ecosystem portion Settlement.
 * These are components of balanceUsd, never additional balances. */
export function walletFundingAllocation(response:unknown,quote:WildzMarketConnectQuoteV128){
 if(!object(response)||!object(response.wallet)||!object(response.wallet.valueStates))return;
 const wallet=response.wallet,states=response.wallet.valueStates;
 if(!unsigned(states.settledBalanceUsdCents)||!unsigned(states.ecosystemBalanceUsdCents))return;
 const {balanceUsdCents:total}=marketConnectRate(wallet);
 const reserve=BigInt(states.settledBalanceUsdCents),settlement=BigInt(states.ecosystemBalanceUsdCents);
 if(settlement!==(total>reserve?total-reserve:0n))return;
 const price=BigInt(quote.priceUsdCents),covered=price<total?price:total;
 const first=reserve<covered?reserve:covered;
 return {reserve:String(first),settlement:String(covered-first),shortfall:String(price-covered)};
}

/** Use the same authenticated wallet snapshot that produced the admitted quote. */
export function marketFundingShortfallV128(wallet:unknown,quote:WildzMarketConnectQuoteV128){
 // Like Bankeiz, never ask for card money based on a partial wallet.
 // A sufficient balance can still proceed. Connect authorizes the actual debit.
 function shortfall(cents:bigint){
  if(cents>0n && object(wallet) && object(wallet.wallet) && object(wallet.wallet.sync)){
   const source=wallet.wallet,sync=wallet.wallet.sync;
   const accountOnly=source.creationSigilEntitlementEnabled===false && sync.source==='account_only' && sync.lawfulActionProjectionAvailable===true;
   if(sync.lawfulActionProjectionAvailable===false || sync.projectionComplete===false && !accountOnly)
    throw Error('Receiz is updating your available balance. Check again before adding card funds.');
  }
  return cardFundingCents(cents);
 }
 const allocation=walletFundingAllocation(wallet,quote);
 if(allocation){
  const missing=BigInt(allocation.shortfall);
  return shortfall(missing);
 }
 const balance=(wallet as {wallet:{balancePhiMicro:string}}).wallet.balancePhiMicro;
 if(BigInt(balance)>=BigInt(quote.amountPhiMicro))return 0n;
 // Invert Receiz phiMicroFromUsdCents exactly. A deposit of c cents
 // credits floor((c * 10^12 + rate/2) / rate) micro-Phi. Rounding a
 // previously rounded quote up again can add an unnecessary cent.
 const missing=BigInt(quote.amountPhiMicro)-BigInt(balance);
 const rate=BigInt(quote.usdPerPhiMicrocents);
 const cents=(missing*rate-rate/2n+999_999_999_999n)/1_000_000_000_000n;
 return shortfall(cents);
}
function cardFundingCents(cents:bigint){
 if(cents===0n)return 0n;
 const topup=cents<50n?50n:cents;
 if(topup>10_000_000n)throw Error('The missing funds exceed the card checkout maximum of $100,000. Fund your wallet before approving this purchase.');
 return topup;
}

/** Receiz checkout funds the authenticated buyer's wallet. Card status never
 * substitutes for the subsequent seller payment or native asset acceptance. */
export async function prepareWildzMarketFundingV128(request:WildzMarketFundingRequestV128,owner:Readonly<{ownerReceizId:string;profileHandle:string}>,deps:WildzMarketFundingDependenciesV128):Promise<WildzMarketFundingResultV128>{
 const quote=admitRequest(request);
 if(quote.ownerHandle!==owner.profileHandle)throw Error('The checkout belongs to another buyer.');
 const referenceId=wildzMarketFundingReferenceV128(owner.profileHandle,request.purchaseId,quote);
 let checked:Record<string,unknown>|null=null;
 if(request.action==='check'){
  const response=await deps.checkoutSession({sessionId:request.sessionId!});
  if(!object(response)||response.ok!==true||!object(response.session))throw Error('The original card checkout could not be checked.');
  checked=response.session;
  if(checked.sessionId!==request.sessionId||checked.referenceId!==referenceId||checked.currency!=='usd'||checked.amountUsdCents!==request.topupUsdCents)throw Error('The card checkout differs from this saved purchase.');
  // An ambiguous session cannot release the saved checkout for replacement.
  if(checked.isPaid!==true && (checked.isPaid!==false || response.settlement!=null))
   return {status:'pending',message:'Check the original card checkout again while Receiz confirms its status.'};
  if(checked.isPaid===true&&response.settlement==null)return {status:'pending',message:'Receiz is confirming your wallet credit. Resume this same checkout shortly.'};
  if(checked.isPaid===true&&(!object(response.settlement)||response.settlement.userId!==owner.ownerReceizId||response.settlement.amountUsdCents!==request.topupUsdCents||!unsigned(response.settlement.amountPhiMicro)||BigInt(response.settlement.amountPhiMicro)===0n))throw Error('The card checkout settlement belongs to another buyer or amount.');
  if(checked.state==='expired' && checked.isPaid===false)return {status:'expired',message:'This card checkout expired. No purchase payment was sent. Approve again to open a new checkout.'};
  if(checked.isPaid===false && checked.state!=='open')
   return {status:'pending',message:'Receiz is checking the original deposit. Check this order again before paying.'};
 }
 const wallet=await deps.walletSummary(),now=deps.currentKai();
 const actual=deriveWildzMarketConnectQuoteV128(wallet,{ownerUserId:owner.ownerReceizId,ownerHandle:owner.profileHandle,priceUsdCents:quote.priceUsdCents,currentKai:now});
 const stale=quote.issuedAtKai>now||quote.expiresAtKai<=now||!sameWildzMarketConnectQuoteV128(quote,actual);
 // A wallet deposit can outlive the purchase quote. Keep the original
 // session while it is needed, but never approve a debit on a stale quote.
 const open=checked?.isPaid===false;
 const review={status:'review-required' as const,message:checked?.isPaid===true?'Your card funded your wallet. Review the current price and Phi amount before approving this purchase.':'Review the current price and Phi amount before opening card checkout.'};
 // Studio's card button approves only the displayed USD deposit. Price it
 // from the current authenticated wallet. The old order remains the return
 // locator, never authority for a different deposit or a seller transfer.
 const deposit=request.action==='create' && request.topupUsdCents!==undefined;
 if(stale && !open && !deposit && !checked?.isPaid)return review;
 const topup=marketFundingShortfallV128(wallet,actual);
 if(deposit && (quote.issuedAtKai>now || topup.toString()!==request.topupUsdCents))
  return {status:'review-required',message:'Your balance changed. Check the updated total.'};
 if(checked?.isPaid===true && topup)return {status:'pending',message:'Your card payment is confirmed. Check this same purchase again while the spendable wallet balance updates.'};
 if(stale && !topup)return review;
 if(open && topup && topup.toString()!==request.topupUsdCents)
  return {status:'pending',message:'Your balance changed. The open card checkout no longer matches the shortfall. Check again after it expires or your wallet updates.'};
 if(!topup)return {status:'ready',message:'Your wallet covers the exact purchase. Payment and delivery still require their original approvals.'};
 if(request.action==='read')return {status:'pending',needsFunding:true,topupUsdCents:topup.toString(),message:'Your wallet is short. Open Market and resume this purchase to fund your wallet by card.'};
 if(checked){
  if(checked.state==='open' && checked.mode==='embedded' && deps.embedded && checked.embedUrl)
   return {status:'checkout',message:'Continue the original wallet deposit.',sessionId:request.sessionId,topupUsdCents:request.topupUsdCents,embedded:readBankeizCheckout(checked,deps.origin)};
  if(checked.state==='open'&&typeof checked.checkoutUrl==='string')return {status:'checkout',message:'Your wallet is short. Continue the same saved card checkout; funds stay in your wallet until you approve the purchase.',sessionId:request.sessionId,topupUsdCents:request.topupUsdCents,checkoutUrl:validateWildzCardCheckoutUrlV128(checked.checkoutUrl,request.sessionId)};
  return {status:'pending',message:'The original card checkout has not funded your wallet. Check this same session before creating another.'};
 }
 const returnUrl=new URL(deps.returnPath==='/market'?'/market':'/',deps.origin);returnUrl.searchParams.set('marketPurchase',request.purchaseId);
 const success=new URL(returnUrl);success.searchParams.set('cardCheckout','returned');
 const cancel=new URL(returnUrl);cancel.searchParams.set('cardCheckout','cancelled');
 const response=await deps.checkout({accountFunding:true,amountUsd:`${topup/100n}.${(topup%100n).toString().padStart(2,'0')}`,currency:'usd',...(deps.embedded?embeddedCheckoutOptions(deps.origin):{uiMode:'hosted' as const}),referenceId,
  description:deposit?'Add funds to your Receiz wallet for Wildz Studio':'Fund your Receiz wallet for a Wildz Market purchase',successUrl:success.toString(),cancelUrl:cancel.toString()});
 if(!object(response)||response.ok!==true||!object(response.checkout))throw Error('The card checkout response is uncertain. Check your wallet before trying again.');
 const checkout=response.checkout;
 if(deps.embedded && checkout.mode==='embedded' && sessionId(checkout.sessionId) && checkout.amountUsdCents===topup.toString() && checkout.currency==='usd' && checkout.referenceId===referenceId)
  return {status:'checkout',sessionId:checkout.sessionId,topupUsdCents:topup.toString(),message:'Add funds by card, then confirm the purchase.',embedded:readBankeizCheckout(checkout,deps.origin)};
 if(checkout.mode!=='hosted'||!sessionId(checkout.sessionId)||checkout.amountUsdCents!==topup.toString()||checkout.currency!=='usd'||checkout.referenceId!==referenceId)throw Error('The hosted card checkout response does not match this purchase.');
 return {status:'checkout',sessionId:checkout.sessionId,checkoutUrl:validateWildzCardCheckoutUrlV128(checkout.url,checkout.sessionId),topupUsdCents:topup.toString(),message:`Your wallet is short. Card checkout adds $${topup/100n}.${(topup%100n).toString().padStart(2,'0')} to your wallet. Return to Market to approve payment and receive the asset.`};
}
