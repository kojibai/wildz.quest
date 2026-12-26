import { decodeReceizSubjectNamespaceBytes, verifyReceizSubjectArtifactV1 } from "@receiz/sdk";
import { NextRequest, NextResponse } from "next/server";
import type { PortableCardAsset } from "@/features/play/portable-card";
import { createReceizCommerceAdapter } from "@/lib/receiz/adapter";
import {
  claimWildsCardTransfer,
  issueWildsCardTransfer,
  WildsCardTransferZeroWriteError,
  type WildsCardTransferOffer
} from "@/lib/receiz/wilds-card-transfer";
import { wildsWalletAuthorityStatusFor, type WildsWalletReadAuthority } from "@/lib/receiz/wilds-wallet-route-authority";
import { appendWildsDirectMessage } from "@/features/play/wilds-messenger-ledger";
import { publishWildsConversation } from "@/lib/receiz/wilds-messenger-server";
import { resolveWildsMultiplayerActor } from "@/lib/receiz/wilds-multiplayer-server";
import { createWildsCardPortableClaim, encodeWildsPortableClaim, wildsPortableClaimUrl } from "@/features/play/wilds-portable-claim";

function failure(cause: unknown, knownZeroWrite = false) {
  const error = cause instanceof Error ? cause.message : "wilds_card_transfer_failed";
  const status = error.startsWith("receiz_wallet_")
    ? wildsWalletAuthorityStatusFor(error)
    : error.includes("recipient") || error.includes("invalid") ? 400
      : error.includes("stale") || error.includes("conflict") || error.includes("expired") ? 409
        : 503;
  return NextResponse.json({ ok: false, error, ...(knownZeroWrite || cause instanceof WildsCardTransferZeroWriteError ? { writesOnFailure: 0 } : {}) }, { status, headers: { "cache-control": "private, no-store" } });
}

export async function POST(request: NextRequest) {
  let nativeMutationStarted = false;
  try {
    const body = await request.json() as Record<string, unknown>;
    const actor = await resolveWildsMultiplayerActor(request);
    if (!actor.accessToken || actor.practice) throw new Error("receiz_wallet_authority_required");
    const authority: WildsWalletReadAuthority = Object.freeze({
      accessToken: actor.accessToken,
      ownerReceizId: actor.receizActorId,
      actorId: actor.playerId,
      profileHandle: actor.handle
    });
    const rail = createReceizCommerceAdapter({ accessToken: authority.accessToken });
    if (body.action === "open") {
      // Messages locate the append. Only the participants can open the
      // original, and it never enters the public conversation projection.
      const transferId = String(body.transferId);
      if (!/^[a-f0-9]{64}$/.test(transferId)) throw Error("wilds_card_transfer_invalid");
      const status = await rail.bearerTransferStatus(transferId);
      if (status.transferId !== transferId || status.status !== "claimed" || !status.receiptId
        || status.receiptId !== body.receiptId || status.subjectId !== body.subjectId) throw Error("wilds_card_transfer_invalid");
      const artifact = await rail.resolveWorldSubject(status.subjectId);
      if (!verifyReceizSubjectArtifactV1(artifact) || artifact.subject.subjectId !== status.subjectId)
        throw Error("wilds_card_transfer_subject_invalid");
      const change = decodeReceizSubjectNamespaceBytes<{transferId:string;priorOwnerReceizId:string;ownerReceizId:string}>(
        artifact.subject.namespaces.canonicalState);
      if (change.transferId !== transferId || change.ownerReceizId !== artifact.subject.currentOwnerReceizId
        || (authority.ownerReceizId !== change.priorOwnerReceizId && authority.ownerReceizId !== change.ownerReceizId))
        throw Error("wilds_card_transfer_recipient_invalid");
      return NextResponse.json({ok:true, artifact, viewer: authority.ownerReceizId}, {headers: {"cache-control":"private, no-store"}});
    }
    if (body.action === "issue") {
      nativeMutationStarted = true;
      const offer = await issueWildsCardTransfer({
        authority,
        card: body.card as PortableCardAsset,
        targetHandle: String(body.targetHandle ?? ""),
        rail
      });
      const claim = createWildsCardPortableClaim(offer);
      const claimProof = encodeWildsPortableClaim(claim);
      const claimUrl = wildsPortableClaimUrl(request.nextUrl.origin, claim);
      const peer = { id: offer.targetHandle, handle: offer.targetHandle };
      const conversation = appendWildsDirectMessage({
        sender: { id: actor.playerId, handle: actor.handle },
        recipient: peer,
        body: `Card offered: ${offer.card.manifest.name}`,
        clientMessageId: `card-offer:${offer.instrument.plan.transferId}`,
        context: { kind: "card-offer", offer, claimId: claim.claimId, claimProof }
      }).conversation;
      const publication = await publishWildsConversation(request, actor, conversation);
      return NextResponse.json({ ok: true, offer, claimUrl, conversation, publication }, { headers: { "cache-control": "private, no-store" } });
    }
    if (body.action === "claim") {
      nativeMutationStarted = true;
      const admission = await claimWildsCardTransfer({
        authority,
        offer: body.offer as WildsCardTransferOffer,
        rail
      });
      const conversation = appendWildsDirectMessage({
        sender: { id: actor.playerId, handle: actor.handle },
        recipient: { id: admission.sourceHandle, handle: admission.sourceHandle },
        body: `Card received: ${admission.card.manifest.name}`,
        clientMessageId: `card-transfer:${admission.receipt.transferId}`,
        context: {
          kind: "card-transfer",
          card: admission.card,
          subjectId: admission.subjectId,
          transferId: admission.receipt.transferId,
          receiptId: admission.receipt.receiptId,
          sourceHandle: admission.sourceHandle,
          targetHandle: admission.targetHandle,
          priorOwnerReceizId: admission.receipt.priorOwnerReceizId,
          nextOwnerReceizId: admission.receipt.nextOwnerReceizId,
          priorOwnershipHead: admission.receipt.priorOwnershipHead,
          nextOwnershipHead: admission.receipt.nextOwnershipHead,
          status: "claimed"
        }
      }).conversation;
      const publication = await publishWildsConversation(request, actor, conversation);
      return NextResponse.json({ ok: true, admission, conversation, publication }, { headers: { "cache-control": "private, no-store" } });
    }
    throw new Error("wilds_card_transfer_action_invalid");
  } catch (cause) {
    return failure(cause, !nativeMutationStarted);
  }
}
