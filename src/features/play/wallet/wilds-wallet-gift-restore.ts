import {wildzNativeApplicationId} from "../../../lib/receiz/wildz-native-application";
import {wildzCrewOwnershipWitnesses, type WildzCrewCustody} from "../../../lib/receiz/wildz-artifact-codec";
import {sameWildzPlayerCoordinate} from "../../../lib/receiz/wildz-player-coordinate";
import {wildzUploadCardRootDigest} from "../../../lib/receiz/wildz-upload-ownership";
import type {WildzContinuityDatabase} from "../../../lib/storage/wildz-indexed-db";
import {readTransferMemory, retainTransferredCard} from "../../identity/wildz-transfer-memory";
import type {PortableCardAsset} from "../portable-card";
import type {WildsDirectMessage} from "../wilds-messenger-core";
import {readWildsWalletBearerGiftApprovalKai} from "./wilds-wallet-bearer-gift-authority";
import {admitWildsWalletBearerGiftMessage} from "./wilds-wallet-bearer-gift-messaging";
import {verifyWildsWalletBearerGiftAccepted, type WildsWalletBearerGiftLeg} from "./wilds-wallet-bearer-gift-proof";
import {createWildsWalletBearerGiftRecoveryStore} from "./wilds-wallet-bearer-gift-recovery";
import {verifyWildsPastGiftOrigin} from "./wilds-wallet-bearer-gift-source-v128";
import {createWildsClearancePublicSdkV128} from "../../../lib/receiz/wilds-clearance-public-read-v128";
import {admitWildsWalletStagedTradeMessage} from "./wilds-wallet-staged-trade-messaging";

function approval(message: WildsDirectMessage) {
  const entry = admitWildsWalletStagedTradeMessage(message.context, message.senderHandle, message.recipientHandle);
  if (entry.kind !== "trade-staged-approval") throw Error("The exact trade approval is required.");
  return entry;
}

// A clean installation has no staged trade checkpoint. Replay only completed
// outbound gifts from the private inbox. Never enroll, sign, send or claim here.
export async function recoverDeliveredWildsGifts(input: {
  database: WildzContinuityDatabase;
  owner: string;
  keyId: string;
  messages: readonly WildsDirectMessage[];
  current(): boolean;
  custody(): WildzCrewCustody | null;
  card(id: string): PortableCardAsset | undefined;
  release(card: PortableCardAsset): void;
}) {
  const {owner, keyId, database} = input;
  const messages = input.messages.filter(m => !m.editedAt && !m.deletedAt);
  const approvals = new Map<string, Map<string, WildsDirectMessage>>();
  const sources = new Map<string, WildsDirectMessage>();
  for (const m of messages) {
    const c = m.context;
    if (c?.kind === "trade-bearer-source" && sameWildzPlayerCoordinate(owner, m.senderHandle)) {
      sources.set(c.legId, m);
    } else if (c?.kind === "trade-staged-approval") {
      // Index hints only. Do not decode or clone unrelated signed histories.
      const id = c.plan?.tradeId;
      const pair = approvals.get(id) ?? new Map<string, WildsDirectMessage>();
      pair.set(c.approval?.ownerHandle, m);
      approvals.set(id, pair);
    }
  }
  for (const m of messages) {
    if (!input.current()) return;
    const c = m.context;
    if (c?.kind !== "trade-bearer-accepted" || !sameWildzPlayerCoordinate(owner, m.recipientHandle)) continue;
    try {
      const pair = approvals.get(c.tradeId), source = sources.get(c.legId);
      const outgoing = pair?.get(owner);
      const hint = outgoing?.context;
      if (hint?.kind !== "trade-staged-approval" || hint.approval.keyId !== keyId || !source || pair?.size !== 2) continue;
      const selection = hint.plan.legs.find(l => l.legId === c.legId);
      if (selection?.kind !== "asset" || selection.request.asset.kind !== "creature") continue;
      const card = input.card(selection.request.asset.assetId);
      const incoming = pair.get(selection.recipientHandle);
      if (!card || !incoming || !outgoing) continue;
      const held = (await readTransferMemory(database, [card])).heads.get(card.id);
      if (!input.current()) return;
      if (held && (held.source !== "native" || held.artifact !== c.sourceArtifactSha256)) continue;
      const sender = approval(outgoing), other = approval(incoming);
      const leg = sender.plan.legs.find((l): l is WildsWalletBearerGiftLeg => l.kind === "asset" && l.legId === c.legId);
      if (!leg || leg.senderHandle !== owner || leg.request.asset.kind !== "creature" || leg.request.asset.assetId !== card.id) continue;
      const descriptor = sender.approval.sourceHeads.find(head => head.legId === leg.legId);
      if (!descriptor || !("artifactId" in descriptor) || descriptor.sourceArtifactSha256 !== c.sourceArtifactSha256) continue;
      const prior = admitWildsWalletBearerGiftMessage(source.context, source.senderHandle, source.recipientHandle, leg);
      const next = admitWildsWalletBearerGiftMessage(c, m.senderHandle, m.recipientHandle, leg);
      if (prior.kind !== "trade-bearer-source" || next.kind !== "trade-bearer-accepted"
        || prior.original.artifactSha256 !== next.sourceArtifactSha256) continue;
      const acceptedNotBeforeKai = await readWildsWalletBearerGiftApprovalKai(leg, descriptor, {
        plan: sender.plan, approvals: [sender.approval, other.approval]
      });
      const accepted = await verifyWildsWalletBearerGiftAccepted({leg, descriptor, predecessor: prior.original,
        projectionOriginal: prior.projectionOriginal, successor: next.original, acceptedNotBeforeKai});
      const {projection, derived} = accepted;
      if (!input.current() || projection.card.id !== card.id || wildzUploadCardRootDigest(projection.card) !== wildzUploadCardRootDigest(card)) continue;
      // A later Identity Record may already carry the creature back home.
      // A clean device has no transfer memory yet, so check held sources too.
      const stillHeld = () => input.current() && input.card(card.id) === card &&
        wildzCrewOwnershipWitnesses(input.custody(), [card]).every(({artifactSha256, witness}) =>
          artifactSha256 === projection.sourceArtifactSha256 && witness.artifactId === derived.artifactId
          && witness.headReference === projection.sourceHeadReference && witness.appendCount + 1 === derived.appendCount);
      if (!stillHeld()) continue;
      const applicationId = wildzNativeApplicationId();
      const sdk = createWildsClearancePublicSdkV128({applicationId});
      await verifyWildsPastGiftOrigin(prior, sdk, applicationId);
      if (!input.current()) return;
      const store = createWildsWalletBearerGiftRecoveryStore(database);
      const {original, projectionOriginal, originProof} = prior;
      await store.retainSource(owner, keyId, {original, projectionOriginal, originProof});
      await store.retainSource(owner, keyId, {original: next.original, projectionOriginal, originProof});
      if (!stillHeld()) continue;
      await retainTransferredCard(database, projection.card, {
        source:"native", object:derived.artifactId, from:leg.senderHandle, to:leg.recipientHandle,
        prior:projection.sourceHeadReference, head:accepted.headReference, count:derived.appendCount,
        predecessor:projection.sourceArtifactSha256, artifact:next.original.artifactSha256
      });
      if (stillHeld()) input.release(card);
    } catch { /* Missing or contradictory evidence cannot retire a held card. */ }
  }
}
