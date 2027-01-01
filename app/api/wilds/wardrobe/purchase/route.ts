import {NextRequest,NextResponse} from "next/server";
import {prepareReceizKai,ReceizHttpError,receizKaiNow} from "@receiz/sdk";
import {readBoundedRequestText} from "@/lib/http/read-bounded-body";
import {createReceizCommerceAdapter} from "@/lib/receiz/adapter";
import {canonicalWildzAppOrigin} from "@/lib/receiz/wildz-auth-url";
import {resolveWildsWalletReadAuthority,wildsWalletAuthorityStatusFor} from "@/lib/receiz/wilds-wallet-route-authority";
import {readWildzProofSessionCookie} from "@/lib/receiz/wildz-proof-session";
import {receizOAuthSecret} from "@/lib/receiz/oauth-state";
import {issueWildsWalletIdentityAuthorityChallenge,STUDIO_FUNDING_TICKET,walletTicketCookieOptions} from "@/lib/receiz/wilds-wallet-identity-authority";
import {readWildzReceizChatSession} from "@/lib/receiz/wildz-receiz-chat-session";
import {createWildzReceizBearerClient} from "@/lib/receiz/wildz-receiz-bearer-session";
import {marketFundingShortfallV128,walletFundingAllocation} from "@/lib/receiz/wildz-market-funding-v128";
import {deriveWildzMarketConnectQuoteV128} from "@/lib/receiz/wildz-market-quote-v128";
import {exactStagedProjection} from "@/lib/receiz/wilds-wallet-route-handlers";
import {assertStudioTransfer,readStudioSettlement,renewStudioReview,createWildsWalletConnectTransferRuntime} from "@/lib/receiz/wilds-wallet-connect-runtime";
import {issuePurchasedBeans,issuePurchasedDesign,holdStudioEditions,studioLocatorKey,streamStudioOutfit} from "@/lib/receiz/wildz-studio-sale";
import {studioRedis} from "@/lib/receiz/wildz-studio-storage";
import {reviewStudioCart,studioDigest} from "@/features/wardrobe/primary";
import {tailor} from "@/features/wardrobe/styles";

export const runtime="nodejs";
export const maxDuration=120;
const json=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{"cache-control":"private, no-store"}});

export async function POST(request: NextRequest) {
  let message="Reconnect your Wildz wallet to continue.";
  try {
    if(request.headers.get("origin")!==canonicalWildzAppOrigin(request.nextUrl.origin) ||
    request.headers.get("content-type")?.split(";")[0]!=="application/json") return json({error:"Invalid request."},403);
    const {action,cart,quote,attempt,owner,keyId,noWriteWitness,artifactDigest,remaining}=JSON.parse(await readBoundedRequestText(request,24576));
    let authority;
    try {
      const proof=readWildzProofSessionCookie(request);
      if (proof.keyId!==keyId || proof.profileHandle!==owner || proof.authority!=="identity-key") return json({error:message},403);
      authority=await resolveWildsWalletReadAuthority(request);
    } catch(error) {
      // Only this pre-action rejection permits a wallet session refresh.
      const code=error instanceof Error ? error.message : "";
      if(wildsWalletAuthorityStatusFor(code)===401 || code==="wildz_proof_session_required" || code==="wildz_proof_session_invalid")
        return json({error:message,code:"STUDIO_WALLET_SESSION_REQUIRED"},401);
      throw error;
    }
    const session=readWildzReceizChatSession(request,{...authority,keyId});
    if(authority.profileHandle!==owner) return json({error:message},403);
    message="Reopen the Studio to review this explorer’s selection.";
    const {terms,orderFor}=reviewStudioCart(cart,keyId,owner);
    const createAdapter=(accessToken:string)=>createReceizCommerceAdapter({accessToken});
    if(action==="portrait" || (cart.photo && action!=="deliver" && action!=="release")) {
      message="Reconnect Receiz to check your Premium membership.";
      const response=await fetch(session.origin+"/api/session",{headers:{cookie:"receiz_session="+session.cookie},
        redirect:"error",cache:"no-store",signal:AbortSignal.timeout(8000)});
      const member=response.ok && (await response.json()).session;
      if(!member || member.uid!==session.userId || response.headers.get("x-receiz-actor-user")!==session.userId) throw Error("session");
      const plan=member.entitlementPlan??member.plan;
      if(!["premium","business","enterprise","pro","free"].includes(plan)) throw Error("session");
      if(action==="portrait"){
        const view=await createAdapter(authority.accessToken).worldProfile(authority.actorId).catch(()=>null);
        const picture=view?.ok && view.world?.username===authority.actorId ? view.world.profileAvatarUrl : null;
        return json({premium:plan!=="free",picture:typeof picture==="string" && /^https:\/\//.test(picture)?picture:null});
      }
      if(plan!=="free")return json({error:"Photo Face is included with Premium. Reopen Photo Face to apply it for free."},409);
    }
    if(action==="quote"){
      message="Couldn’t check the selected editions. Try again before paying.";
      const [wallet,held]=await Promise.all([createAdapter(authority.accessToken).walletSummary(),
        studioRedis(["MGET",...terms.editions.map(id=>"wildz:{studio}:edition:"+id)]), prepareReceizKai()]);
      if(!Array.isArray(held)||held.length!==terms.editions.length||held.some(Boolean))throw Error("edition_locked");
      const quote=deriveWildzMarketConnectQuoteV128(wallet,{ownerUserId:session.userId,ownerHandle:owner,
        priceUsdCents:String(terms.total),currentKai:receizKaiNow().pulse});
      const topupUsdCents=marketFundingShortfallV128(wallet,quote).toString();
      const allocation=walletFundingAllocation(wallet,quote);
      if(topupUsdCents!=="0"){
        // Same unsigned challenge as wallet-authority GET. No signer,
        // funding grant or checkout until the buyer taps the dollar amount.
        const applicationId=process.env.RECEIZ_CLIENT_ID?.trim();
        if(applicationId && typeof artifactDigest==="string" && /^[a-f0-9]{64}$/.test(artifactDigest)){
          const issued=issueWildsWalletIdentityAuthorityChallenge({applicationId,purpose:"market-funding",
            session:{keyId,actorId:authority.actorId,profileHandle:owner},artifactDigest},receizOAuthSecret());
          const response=json({quote,topupUsdCents,allocation,fundingChallenge:issued.challenge});
          response.cookies.set(STUDIO_FUNDING_TICKET,issued.ticket,walletTicketCookieOptions());
          return response;
        }
        return json({quote,topupUsdCents,allocation});
      }
      // The authenticated balance can move between review and consent. Bind
      // both the displayed order and its Connect preview to this one read.
      // No reservation or transfer happens while the buyer reviews the look.
      message="Couldn’t prepare this wallet review. No payment was sent.";
      const order=orderFor(quote);
      const rail=createWildsWalletConnectTransferRuntime({session,studioCheckout:true,createAdapter:token=>({
        ...createAdapter(token), walletSummary:async()=>wallet
      })});
      const staged=exactStagedProjection(await rail.preview(authority,{
        amountPhiMicro:order.leg.amountPhiMicro,operationNonce:order.operationNonce,
        rail:"settlement",recipientUsername:"wildz"
      }));
      assertStudioTransfer(staged.attempt,{ownerReceizId:session.userId,keyId,profileHandle:owner,
        amountPhiMicro:order.leg.amountPhiMicro,operationNonce:order.operationNonce,cents:terms.total,currentKai:receizKaiNow().pulse});
      // Reuse this admitted session for the unsigned challenge only.
      // Consent is still signed on device after the buyer approves.
      const challenge=typeof artifactDigest==="string" && /^[a-f0-9]{64}$/.test(artifactDigest)
        ? await rail.consentChallenge?.(authority,{attempt:staged.attempt,artifactDigest}) : undefined;
      return json({quote,topupUsdCents,staged,allocation,prepared:challenge?{artifactDigest,attempt:staged.attempt,challenge}:undefined});
    }
    if (!["lock","deliver","release"].includes(action) || typeof attempt!=="string")return json({error:"Unknown purchase."},400);
    message=action==="lock" ? "The wallet review changed. Review this look again before paying." :
      "Couldn’t verify the saved wallet review. Reopen it with the original buyer account.";
    const order=orderFor(quote);
    let now: number | undefined;
    if(action==="lock"){
      await prepareReceizKai();
      now=receizKaiNow().pulse;
      if(now<quote.issuedAtKai || now>=quote.expiresAtKai) throw Error("expired");
    }
    const bound=assertStudioTransfer(attempt,{ownerReceizId:session.userId,keyId,profileHandle:owner,
      amountPhiMicro:order.leg.amountPhiMicro,operationNonce:order.operationNonce,cents:terms.total,
      currentKai:now});
    const hold=(phase:"lock"|"check"|"release")=>holdStudioEditions(studioRedis,order.editions,order.purchaseId,attempt,phase,bound.studioHold,
      cart.designs?.length && !cart.photo && !cart.beans ? studioLocatorKey(keyId) : undefined);
    if(action==="lock"){
      message="Couldn’t reserve the selected pieces. Check this order to retry the reservation.";
      await hold(bound.studioHold?"check":"lock");
      return json({locked:true});
    }


    const command={attempt,senderHandle:owner,recipientHandle:tailor,amountPhiMicro:quote.amountPhiMicro,operationNonce:order.operationNonce};
    if(action==="release"){
      await hold("check");
      const rail=createWildsWalletConnectTransferRuntime({session,createAdapter});
      const rejected=await rail.noWrite?.(authority,{...command,noWriteWitness}) as {status:string;terminal:boolean};
      if(rejected?.status!=="zero-write"||!rejected.terminal)throw Error("pending");
      await hold("release");
      return json({released:true});
    }
    const reader=createAdapter(authority.accessToken);
    message="Receiz couldn’t verify this transfer. Check this order again. No new payment will be sent.";
    let paid;
    try {
      paid=await readStudioSettlement(reader,bound);
    } catch(error) {
      if(error instanceof ReceizHttpError && error.status>=500 && error.descriptor.retryable)
        return json({error:"The transfer lookup was interrupted. Keep this order."},503);
      if(!(error instanceof Error) || error.message!=="studio_transfer_unrecorded")throw error;
      message="No transfer recorded yet. Check this order again to refresh your wallet review.";
      // Keep the reservation intact. A late commit and an explicit reapproval
      // can only reach the same unique Connect clientNonce.
      const [wallet]=await Promise.all([reader.walletSummary(),hold("check"),prepareReceizKai()]);
      const next=deriveWildzMarketConnectQuoteV128(wallet,{ownerUserId:session.userId,ownerHandle:owner,
        priceUsdCents:String(terms.total),currentKai:receizKaiNow().pulse});
      const replacement=orderFor(next);
      const staged=exactStagedProjection(renewStudioReview(bound,studioDigest([order.purchaseId,attempt]),replacement.operationNonce,next));
      return json({review:{quote:next,staged,topupUsdCents:marketFundingShortfallV128(wallet,next).toString()}});
    }
    const settlement={state:"committed",buyer:owner,recipient:tailor,purchaseId:order.purchaseId,
      totalCents:terms.total,...paid} as const;
    message="Payment verified. Reopen this order to finish delivery without paying again.";
    const buyer=createWildzReceizBearerClient(session,fetch,"local");
    if(cart.beans)return json({beans:await issuePurchasedBeans(cart,keyId,quote,settlement,buyer)});
    if(cart.photo)return json({pass:await issuePurchasedDesign(null,keyId,settlement,buyer)});
    return streamStudioOutfit(paid.transferId,order.items,piece=>issuePurchasedDesign(piece,keyId,settlement,buyer),remaining);
  } catch(error) {
    return json({error:error instanceof Error && error.message==="edition_locked"?
      "An edition is already reserved. Resume the original order.":message},409);
  }
}
