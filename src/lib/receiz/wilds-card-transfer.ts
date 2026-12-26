import { matchesWildsCardTransferReceipt } from "./wilds-card-transfer-receipt";
import { createHash } from "node:crypto";
import {
  decodeReceizSubjectNamespaceBytes,
  verifyReceizSubjectArtifactV1,
  prepareReceizKai,
  receizKaiNow,
  type ReceizBearerInstrumentV1,
  type ReceizBearerTransferReceiptV1
} from "@receiz/sdk";
import {
  canonicalPortableCardJson,
  verifyAnyWildsCard,
  type PortableCardAsset
} from "@/features/play/portable-card";
import type { ReceizCommerceAdapter } from "./adapter";
import { sameWildzPlayerCoordinate } from "./wildz-player-coordinate";
import { parseWildzPlayerCoordinate } from "./wildz-player-coordinate";
import {
  admitWildsCreatureSubjectV122,
  projectWildsCreatureSubjectAdmissionV122,
  isMissingSubject
} from "./wilds-v122-subjects";
import type { WildsWalletReadAuthority } from "./wilds-wallet-route-authority";
import { hasWildsVerifiedRecipientIdentityResolver, resolveWildsVerifiedRecipientIdentity } from "./wilds-recipient-identity";

export class WildsCardTransferZeroWriteError extends Error {
  readonly writesOnFailure = 0;
}

type BearerRail = Pick<ReceizCommerceAdapter,
  | "admitSubjectV122"
  | "subjectStateV122"
  | "previewBearerTransfer"
  | "issueBearerTransferInstrument"
  | "inspectBearerTransferInstrument"
  | "claimBearerTransferInstrument"
>;

export type WildsCardTransferOffer = Readonly<{
  schema: "receiz.wilds.card-transfer-offer.v1";
  card: PortableCardAsset;
  subjectId: string;
  sourceHandle: string;
  targetHandle: string;
  instrument: ReceizBearerInstrumentV1;
}>;

export type WildsCardTransferAdmission = Readonly<{
  schema: "receiz.wilds.card-transfer-admission.v1";
  card: PortableCardAsset;
  subjectId: string;
  sourceHandle: string;
  targetHandle: string;
  receipt: ReceizBearerTransferReceiptV1;
  idempotent: boolean;
}>;

function exactCard(card: PortableCardAsset) {
  if (!verifyAnyWildsCard(card).ok) throw new Error("wilds_card_transfer_card_invalid");
  return card;
}

function exactTarget(targetHandle: string) {
  const coordinate = parseWildzPlayerCoordinate(targetHandle);
  if (!coordinate) throw new Error("wilds_card_transfer_recipient_invalid");
  return coordinate.profileHandle;
}

function capabilityDigest(authority: WildsWalletReadAuthority, proofDigest?: string) {
  if (proofDigest && /^[a-f0-9]{64}$/.test(proofDigest)) return proofDigest;
  // This digest only binds the already-verified edge identity's consent to the
  // bearer operation. It is not ownership truth and cannot outrank the source.
  return createHash("sha256")
    .update("receiz.wilds.bearer-capability.v1\0")
    .update(authority.ownerReceizId).update("\0")
    .update(authority.actorId).update("\0")
    .update(authority.profileHandle)
    .digest("hex");
}

function missingSubject(cause: unknown) {
  const status = cause && typeof cause === "object" && "status" in cause
    ? Number((cause as { status?: unknown }).status)
    : null;
  const message = cause instanceof Error ? cause.message : "";
  return status === 404 || /(?:^|\b)(?:404|not_found|subject_not_found)(?:\b|$)/i.test(message);
}

export function validateWildsCardTransferOffer(value: WildsCardTransferOffer) {
  const card = exactCard(value.card);
  const targetHandle = exactTarget(value.targetHandle);
  const sourceHandle = exactTarget(value.sourceHandle);
  const instrument = value.instrument;
  if (value.schema !== "receiz.wilds.card-transfer-offer.v1"
    || instrument.schema !== "receiz.bearer.instrument.v1"
    || instrument.plan.subjectId !== value.subjectId
    || instrument.plan.transferId !== instrument.plan.transferDigest
    || !instrument.plan.policy.requiresRecipientAcceptance
    || (instrument.plan.policy.openBearer
      ? instrument.plan.policy.recipientReceizId !== null
      : typeof instrument.plan.policy.recipientReceizId !== "string" || !instrument.plan.policy.recipientReceizId)
    || instrument.status !== "pending-acceptance") {
    throw new Error("wilds_card_transfer_offer_invalid");
  }
  return { card, sourceHandle, targetHandle, instrument };
}

// A cold sender may have their outgoing offer but no reply. Resolve only a
// completed append. Neither path issues, accepts or republishes an instrument.
export async function openWildsCardTransfer(
  rail: Pick<ReceizCommerceAdapter, "bearerTransferStatus" | "resolveWorldSubject" | "inspectBearerTransferInstrument">,
  authority: WildsWalletReadAuthority,
  body: Record<string, unknown>
) {
  // A clean sender device may have neither side of the conversation.
  // Resolve the exact subject first, then check the same completed transfer
  // as the message path. Never return another player's private subject.
  const {subjectId} = body;
  let transferId = body.transferId;
  let resolved;
  const fromCard = body.action === "recover-subject";
  if (fromCard) {
    if (typeof subjectId !== "string" || !/^receiz:subject:[a-f0-9]{64}$/.test(subjectId))
      throw Error("wilds_card_transfer_subject_invalid");
    try {
      resolved = await rail.resolveWorldSubject(subjectId);
    } catch (cause) {
      if (isMissingSubject(cause)) throw Error("wilds_card_transfer_subject_missing");
      throw cause;
    }
    if (!verifyReceizSubjectArtifactV1(resolved) || resolved.subject.subjectId !== subjectId)
      throw Error("wilds_card_transfer_subject_invalid");
    const state = decodeReceizSubjectNamespaceBytes<{transferId:string;priorOwnerReceizId:string;custody:string}>(
      resolved.subject.namespaces.canonicalState);
    if (state.custody !== "owned" || authority.ownerReceizId !== state.priorOwnerReceizId ||
      resolved.subject.currentOwnerReceizId === authority.ownerReceizId)
      throw Error("wilds_card_transfer_recipient_invalid");
    transferId = state.transferId;
  }
  if (typeof transferId !== "string" || !/^[a-f0-9]{64}$/.test(transferId)) throw Error("wilds_card_transfer_invalid");
  const status = await rail.bearerTransferStatus(transferId);
  if (status.transferId !== transferId || status.status !== "claimed" || !status.receiptId
    || status.subjectId !== subjectId) throw Error("wilds_card_transfer_invalid");
  const recovery = body.action === "recover-offer";
  let recipient: string | null = null;
  if (recovery) {
    const instrument = body.instrument as ReceizBearerInstrumentV1;
    if (instrument?.artifactDigest !== status.instrumentDigest || instrument.plan?.currentOwnerReceizId !== authority.ownerReceizId
      || instrument.plan.transferId !== transferId || instrument.plan.subjectId !== subjectId)
      throw Error("wilds_card_transfer_instrument_invalid");
    const inspected = await rail.inspectBearerTransferInstrument(instrument);
    if (!inspected.valid || !inspected.offlineVerified || inspected.instrument.artifactDigest !== status.instrumentDigest)
      throw Error("wilds_card_transfer_instrument_invalid");
    recipient = inspected.instrument.plan.policy.recipientReceizId;
  } else if (!fromCard && (body.action !== "open" || body.receiptId !== status.receiptId)) throw Error("wilds_card_transfer_invalid");

  const artifact = resolved ?? await rail.resolveWorldSubject(status.subjectId);
  if (!resolved && (!verifyReceizSubjectArtifactV1(artifact) || artifact.subject.subjectId !== status.subjectId))
    throw Error("wilds_card_transfer_subject_invalid");
  const change = decodeReceizSubjectNamespaceBytes<{transferId:string;priorOwnerReceizId:string;ownerReceizId:string}>(
    artifact.subject.namespaces.canonicalState);
  if (change.transferId !== transferId || change.ownerReceizId !== artifact.subject.currentOwnerReceizId
    || (recipient !== null && recipient !== change.ownerReceizId)
    || (authority.ownerReceizId !== change.priorOwnerReceizId && (recovery || authority.ownerReceizId !== change.ownerReceizId)))
    throw Error("wilds_card_transfer_recipient_invalid");
  return {artifact, viewer: authority.ownerReceizId, receiptId: status.receiptId};
}

export async function issueWildsCardTransfer(input: Readonly<{
  authority: WildsWalletReadAuthority;
  card: PortableCardAsset;
  targetHandle: string;
  rail: BearerRail;
  currentKai?: number;
}>): Promise<WildsCardTransferOffer> {
  // An available account-binding source must authenticate the exact target
  // before any write. Otherwise retain the existing private one-use path;
  // its application claim still requires the exact target profile handle.
  const prepared = await (async () => {
    try {
      const card = exactCard(input.card), targetHandle = exactTarget(input.targetHandle);
      const recipientReceizId = hasWildsVerifiedRecipientIdentityResolver(input.rail)
        ? await resolveWildsVerifiedRecipientIdentity(input.rail, targetHandle) : null;
      const projected = await projectWildsCreatureSubjectAdmissionV122(card, input.authority.ownerReceizId);
      return { card, targetHandle, recipientReceizId, projected };
    } catch (cause) {
      throw new WildsCardTransferZeroWriteError(cause instanceof Error ? cause.message : "wilds_card_transfer_preflight_failed");
    }
  })();
  const { card, targetHandle, recipientReceizId, projected } = prepared;
  try {
    const existing = await input.rail.subjectStateV122(projected.subjectId);
    if (existing.ownerReceizId !== input.authority.ownerReceizId
      || existing.admittedProofDigest !== projected.admittedProofDigest) {
      throw new Error("wilds_card_transfer_owner_invalid");
    }
  } catch (cause) {
    if (!missingSubject(cause)) throw new WildsCardTransferZeroWriteError(cause instanceof Error ? cause.message : "wilds_card_transfer_source_unavailable");
    // A previously unseen card can only enter the bearer rail from the owner
    // written in its verified source. Imported transfers must already have an
    // admitted ownership head and are handled by the existing-state branch.
    if (!sameWildzPlayerCoordinate(card.manifest.ownerReceizId, input.authority.profileHandle)) {
      throw new WildsCardTransferZeroWriteError("wilds_card_transfer_owner_invalid");
    }
  }
  const state = await admitWildsCreatureSubjectV122({
    card,
    ownerReceizId: input.authority.ownerReceizId,
    rail: input.rail
  });
  if (state.ownerReceizId !== input.authority.ownerReceizId) {
    throw new Error("wilds_card_transfer_owner_invalid");
  }
  if (input.currentKai === undefined) await prepareReceizKai();
  const currentKai = input.currentKai ?? receizKaiNow().pulse;
  const plan = await input.rail.previewBearerTransfer({
    subjectId: state.subjectId,
    policy: {
      recipientReceizId,
      openBearer: recipientReceizId === null,
      expiresAtKai: String(currentKai + 86_400),
      requiresRecipientAcceptance: true,
      priorOwnerConversationPolicy: "encrypted-evidence",
      inventoryDisposition: {}
    }
  });
  if (plan.subjectId !== state.subjectId || plan.currentOwnerReceizId !== input.authority.ownerReceizId
    || plan.policy.recipientReceizId !== recipientReceizId || plan.policy.openBearer !== (recipientReceizId === null)
    || !plan.policy.requiresRecipientAcceptance) throw Error("wilds_card_transfer_plan_binding_invalid");
  const instrument = await input.rail.issueBearerTransferInstrument({
    plan,
    ownerCapability: {
      receizId: input.authority.ownerReceizId,
      capabilityDigest: capabilityDigest(input.authority, state.admittedProofDigest)
    }
  });
  if (instrument.plan.subjectId !== state.subjectId
    || instrument.plan.currentOwnerReceizId !== input.authority.ownerReceizId
    || instrument.plan.policy.openBearer !== (recipientReceizId === null)
    || instrument.plan.policy.recipientReceizId !== recipientReceizId
    || !instrument.plan.policy.requiresRecipientAcceptance
    || instrument.status !== "pending-acceptance") {
    throw new Error("wilds_card_transfer_instrument_binding_invalid");
  }
  return Object.freeze({
    schema: "receiz.wilds.card-transfer-offer.v1",
    card,
    subjectId: state.subjectId,
    sourceHandle: exactTarget(input.authority.profileHandle),
    targetHandle,
    instrument
  });
}

export async function claimWildsCardTransfer(input: Readonly<{
  authority: WildsWalletReadAuthority;
  offer: WildsCardTransferOffer;
  rail: BearerRail & Pick<ReceizCommerceAdapter,"resolveWorldSubject">;
}>): Promise<WildsCardTransferAdmission> {
  const { card, sourceHandle, targetHandle, instrument } = validateWildsCardTransferOffer(input.offer);
  if (!sameWildzPlayerCoordinate(targetHandle, input.authority.profileHandle)) {
    throw new Error("wilds_card_transfer_recipient_invalid");
  }
  if (instrument.plan.policy.recipientReceizId !== null
    && instrument.plan.policy.recipientReceizId !== input.authority.ownerReceizId) throw Error("wilds_card_transfer_recipient_invalid");
  const projected = await projectWildsCreatureSubjectAdmissionV122(card, instrument.plan.currentOwnerReceizId);
  if (projected.subjectId !== instrument.plan.subjectId) throw new WildsCardTransferZeroWriteError("wilds_card_transfer_subject_invalid");
  const inspection = await input.rail.inspectBearerTransferInstrument(instrument);
  if (!inspection.valid || !inspection.offlineVerified
    || inspection.instrument.artifactDigest !== instrument.artifactDigest) {
    throw new Error("wilds_card_transfer_instrument_invalid");
  }
  const result = await input.rail.claimBearerTransferInstrument(instrument, {
    receizId: input.authority.ownerReceizId,
    capabilityDigest: capabilityDigest(input.authority)
  });
  if (!result.ok) throw new Error(`wilds_card_transfer_${result.code.toLowerCase()}`);
  if (!matchesWildsCardTransferReceipt(instrument,result.receipt,input.authority.ownerReceizId)) {
    throw new Error("wilds_card_transfer_receipt_binding_invalid");
  }
  // Idempotency can return a historical success after a later onward gift.
  // Reopen the current subject only on replay, never on a first acceptance.
  if (result.idempotent) {
    const latest = await input.rail.resolveWorldSubject(input.offer.subjectId);
    if (!verifyReceizSubjectArtifactV1(latest) || latest.subject.subjectId !== input.offer.subjectId
      || latest.subject.ownershipHead !== result.receipt.nextOwnershipHead
      || latest.subject.currentOwnerReceizId !== input.authority.ownerReceizId)
      throw Error("wilds_card_transfer_ownership_changed");
  }
  // Force canonical serialization here so malformed or cyclic client input can
  // never enter the private conversation projection after admission.
  canonicalPortableCardJson(card);
  return Object.freeze({
    schema: "receiz.wilds.card-transfer-admission.v1",
    card,
    subjectId: input.offer.subjectId,
    sourceHandle,
    targetHandle,
    receipt: result.receipt,
    idempotent: result.idempotent
  });
}
