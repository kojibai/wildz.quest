import {admitWildzMarketOfferMessage,wildzMarketOfferMessageId} from '@/features/market/wildz-market-offers';
import { admitWildsWalletResourceSourceMessageV128, wildsWalletResourceSourceMessageIdV128 } from "@/features/play/wallet/wilds-wallet-resource-source-messaging-v128";
import { NextRequest, NextResponse } from "next/server";
import {
  appendWildsDirectMessage,
  markWildsConversationRead,
  reactToWildsDirectMessage
} from "@/features/play/wilds-messenger-ledger";
import { wildsConversationSummary } from "@/features/play/wilds-messenger-core";
import {
  hydrateWildsConversation,
  publishWildsConversation
} from "@/lib/receiz/wilds-messenger-server";
import { resolveWildsMultiplayerActor } from "@/lib/receiz/wilds-multiplayer-server";

import { validateResourceOfferMessage } from '@/features/play/wilds-resource-messaging';
import { decodeWildsPortableClaim } from '@/features/play/wilds-portable-claim';
import { parseWildzPlayerCoordinate, sameWildzPlayerCoordinate } from '@/lib/receiz/wildz-player-coordinate';
import { createReceizCommerceAdapter } from '@/lib/receiz/adapter';
import { validateWildsWalletTradeMessage, wildsWalletTradeMessageId } from "@/features/play/wallet/wilds-wallet-trade-messaging";
import { admitWildsWalletStagedTradeMessage, wildsWalletStagedTradeMessageId } from "@/features/play/wallet/wilds-wallet-staged-trade-messaging";
import { sendWildzPrivateTrade, readWildzChatThread, sendWildzChatText } from "@/lib/receiz/wilds-private-trade-messenger";
import {admitWildsWalletBearerGiftMessage,wildsWalletBearerGiftMessageId} from '@/features/play/wallet/wilds-wallet-bearer-gift-messaging';

function peerFrom(value: unknown) {
  if (!value || typeof value !== "object") throw new Error("wilds_message_peer_required");
  const record = value as Record<string, unknown>;
  if (typeof record.id !== "string" || typeof record.handle !== "string") throw new Error("wilds_message_peer_required");
  return { id: record.id, handle: record.handle };
}

function phiTransferContext(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("wilds_message_phi_transfer_invalid");
  const record = value as Record<string, unknown>;
  if (Object.keys(record).sort().join("\0") !== ["amountPhiMicro", "kind", "rail", "status", "transferReference"].sort().join("\0")
    || record.kind !== "phi-transfer" || record.rail !== "settlement" || record.status !== "committed"
    || typeof record.amountPhiMicro !== "string" || typeof record.transferReference !== "string") {
    throw new Error("wilds_message_phi_transfer_invalid");
  }
  return {
    kind: "phi-transfer" as const,
    amountPhiMicro: record.amountPhiMicro,
    rail: "settlement" as const,
    status: "committed" as const,
    transferReference: record.transferReference
  };
}

function responseError(cause: unknown) {
  const error = cause instanceof Error ? cause.message : "wilds_message_failed";
  const status = error.includes("rate_limited") ? 429 : error.includes("required") || error.includes("invalid") ? 400 : 503;
  return NextResponse.json({ ok: false, error }, { status, headers: { "cache-control": "private, no-store" } });
}

export async function GET(request: NextRequest) {
  try {
    const actor = await resolveWildsMultiplayerActor(request, request.nextUrl.searchParams.get("guestId"));
    const chat = request.nextUrl.searchParams.get("conversationId");
    const peer = chat && !actor.practice ? await readWildzChatThread(request,chat,request.nextUrl.searchParams.get("peerHandle") ?? undefined) : peerFrom({
      id: request.nextUrl.searchParams.get("peerId"),
      handle: request.nextUrl.searchParams.get("peerHandle")
    });
    const conversation = await hydrateWildsConversation(request, actor, peer);
    return NextResponse.json({ ok: true, conversation, summary: wildsConversationSummary(conversation, actor.playerId) }, { headers: { "cache-control": "private, no-store" } });
  } catch (cause) {
    return responseError(cause);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json() as Record<string, unknown>;
    const actor = await resolveWildsMultiplayerActor(request, body.guestId,
      { resolveConnectProfile: body.action !== "send" });
    // The active cookie can change in another tab. Never fall through to
    // guest publication or submit a draft under a different account.
    if (body.action === "send" && body.actorId && body.actorId !== actor.playerId) {
      return NextResponse.json({error: actor.practice ? "wildz_chat_session_required" : "wildz_chat_actor_changed"},
        {status: 401, headers: {"cache-control": "private, no-store"}});
    }
    const self = { id: actor.playerId, handle: actor.handle };
    const peer = peerFrom(body.peer);
    const action = body.action;
    let marketOfferContext;
    if(action==='print-offer'){
      const buyerHandle=parseWildzPlayerCoordinate(actor.handle)?.profileHandle;
      const ownerHandle=parseWildzPlayerCoordinate(peer.handle)?.profileHandle;
      if(actor.practice || !buyerHandle || !ownerHandle || peer.id!==ownerHandle)throw Error("receiz_wallet_authority_required");
      const {digest,title,priceUsdCents,offerId}=body;
      if(typeof digest!=="string")throw Error("wildz_market_offer_invalid");
      marketOfferContext=admitWildzMarketOfferMessage({kind:"market-offer",offer:{
        schema:"wildz.print-offer.v1",assetId:"print:"+digest,proofDigest:"sha256:"+digest,offerId,title,
        buyerHandle,ownerHandle,priceUsdCents,claimHead:null,claimKaiUPulse:null
      }},actor.handle,peer.handle);
      body.clientMessageId=wildzMarketOfferMessageId(marketOfferContext);
      body.message="Offer for one signed copy of “"+marketOfferContext.offer.title+"”.";
    }
    if(action==='market-offer'){
      if(actor.practice)throw Error('receiz_wallet_authority_required');
      marketOfferContext=admitWildzMarketOfferMessage(body.context,actor.handle,peer.handle);
      if(body.clientMessageId!==wildzMarketOfferMessageId(marketOfferContext))throw Error('wildz_market_offer_invalid');
    }
    let tradeContext;
    let stagedTradeContext;
    let bearerGiftContext;
    let resourceSourceContext;
    if (action === "trade-resource-source") {
      if (actor.practice) throw Error("receiz_wallet_authority_required");
      resourceSourceContext = admitWildsWalletResourceSourceMessageV128(body.context, actor.handle, peer.handle);
      if (body.clientMessageId !== wildsWalletResourceSourceMessageIdV128(resourceSourceContext)) throw Error("wilds_wallet_resource_message_invalid");
    }
    if(action==='trade-bearer'){
      if(actor.practice)throw Error('wilds_wallet_bearer_identity_required');
      bearerGiftContext=admitWildsWalletBearerGiftMessage(body.context,self.handle,peer.handle);
      if(body.clientMessageId!==wildsWalletBearerGiftMessageId(bearerGiftContext))throw Error('wilds_wallet_bearer_message_invalid');
    }
    if (action === "trade-staged") {
      if (actor.practice) throw Error("receiz_wallet_authority_required");
      stagedTradeContext = admitWildsWalletStagedTradeMessage(body.context, actor.handle, peer.handle);
      if (body.clientMessageId !== wildsWalletStagedTradeMessageId(stagedTradeContext)) throw Error("wilds_wallet_trade_message_invalid");
    }
    if (action === "trade-package") {
      if (actor.practice) throw Error("receiz_wallet_authority_required");
      tradeContext = validateWildsWalletTradeMessage(body.context, actor.handle, peer.handle);
      if (body.clientMessageId !== wildsWalletTradeMessageId(actor.handle, tradeContext)) throw Error("wilds_wallet_trade_message_invalid");
    }

    let resourceContext;
    if (action === 'resource-offer') {
      if (!actor.accessToken || actor.practice) throw Error('receiz_wallet_authority_required');
      resourceContext = validateResourceOfferMessage(body.context);
      const claim = decodeWildsPortableClaim(resourceContext.claimProof);
      if (claim.source.ownerReceizId !== actor.receizActorId || claim.recipient.handle !== null && !sameWildzPlayerCoordinate(claim.recipient.handle, peer.handle)
        || claim.carrier.kind === 'portable-execution') throw Error('wilds_message_resource_claim_invalid');
      const rail = createReceizCommerceAdapter({ accessToken: actor.accessToken });
      const inspection = await rail.inspectBearerTransferInstrument(claim.carrier.offer.instrument);
      if (!inspection.valid || !inspection.offlineVerified || inspection.instrument.artifactDigest !== claim.carrier.offer.instrument.artifactDigest) throw Error('wilds_message_resource_claim_invalid');
    }
    const privateContext = tradeContext ?? stagedTradeContext ?? bearerGiftContext
      ?? resourceSourceContext ?? marketOfferContext ?? resourceContext;
    if (privateContext) {
      const { conversation, message } = await sendWildzPrivateTrade(request, {
        sender: self, recipient: peer, body: String(body.message ?? ""),
        clientMessageId: String(body.clientMessageId ?? ""), context: privateContext,
      });
      return NextResponse.json({
        ok: true, conversation, summary: wildsConversationSummary(conversation, message.senderId),
        publication: { published: true, mode: "receiz_synced" },
      }, { headers: { "cache-control": "private, no-store" } });
    }

    if (action === "send" && !actor.practice && !peer.id.startsWith("guest:")) {
      if (request.headers.get("origin") !== request.nextUrl.origin) return NextResponse.json({error:"origin_invalid"},{status:403});
      const {conversation,message}=await sendWildzChatText(request,{sender:self, recipient:peer,
        body:String(body.message ?? ""), clientMessageId:String(body.clientMessageId ?? ""),
        replyToId:typeof body.replyToId === "string" ? body.replyToId : null});
      return NextResponse.json({ok:true,conversation,summary:wildsConversationSummary(conversation,message.senderId),
        publication:{published:true,mode:"receiz_synced"}},{headers:{"cache-control":"private, no-store"}});
    }
    await hydrateWildsConversation(request, actor, peer);
    const conversation = action === "send" || action === "phi-transfer"
      ? appendWildsDirectMessage({
          sender: self,
          recipient: peer,
          body: String(body.message ?? ""),
          clientMessageId: String(body.clientMessageId ?? ""),
          replyToId: typeof body.replyToId === "string" ? body.replyToId : null,
          ...(action === "phi-transfer" ? { context: phiTransferContext(body.context) } : {})
        }).conversation
      : action === "read"
        ? markWildsConversationRead({ left: self, right: peer, actorId: actor.playerId, through: typeof body.through === "string" ? body.through : undefined })
        : action === "react"
          ? reactToWildsDirectMessage({ left: self, right: peer, actorId: actor.playerId, messageId: String(body.messageId ?? ""), emoji: String(body.emoji ?? "") })
          : (() => { throw new Error("wilds_message_action_invalid"); })();
    const publication = await publishWildsConversation(request, actor, conversation);
    return NextResponse.json({ ok: true, conversation, summary: wildsConversationSummary(conversation, actor.playerId), publication }, { headers: { "cache-control": "private, no-store" } });
  } catch (cause) {
    return responseError(cause);
  }
}
