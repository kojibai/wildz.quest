import {decodeReceizSubjectNamespaceBytes, verifyReceizSubjectArtifactV1, type ReceizSubjectArtifactV1} from "@receiz/sdk";
import type {WildzContinuityDatabase} from "../storage/wildz-indexed-db";
import {sameWildzPlayerCoordinate} from "./wildz-player-coordinate";
import {projectWildsCreatureSubjectAdmissionV122} from "./wilds-v122-subjects";
import type {WildsCardTransferAdmission, WildsCardTransferOffer} from "./wilds-card-transfer";
import type {WildsDirectMessage} from "../../features/play/wilds-messenger-core";
import {canonicalPortableCardJson, portableCardBaseProofAsset, verifyAnyWildsCard} from "../../features/play/portable-card";
import {applyWildsInput, type PlayState} from "../../features/play/game-state";
import {migrateWildsInventoryCard} from "../../features/play/wilds-inventory-convergence";
import {wildzUploadCardRootDigest} from "./wildz-upload-ownership";
import {readTransferMemory, retainTransferredCard} from "../../features/identity/wildz-transfer-memory";

type Transfer = Extract<WildsDirectMessage["context"], {kind:"card-transfer"}>;
type Original = {artifact: ReceizSubjectArtifactV1; viewer: string};

async function requestOriginal(body: object, signal?: AbortSignal): Promise<Original & {receiptId:string;viewerHandle:string}> {
  const response = await fetch("/api/wilds/cards/transfers", {method:"POST", credentials:"same-origin",
    headers: {"content-type":"application/json"}, signal, body:JSON.stringify(body)});
  if (!response.ok) {
    const failure = await response.json().catch(()=>null);
    if (failure?.error === "wilds_card_transfer_subject_missing" || failure?.error === "receiz_wallet_authority_required") throw Error(failure.error);
    throw Error("wilds_card_transfer_source_unavailable");
  }
  return response.json();
}

function open({transferId, subjectId, receiptId}: Transfer): Promise<Original> {
  return requestOriginal({action:"open", transferId, subjectId, receiptId});
}

function recoverOffer({instrument, subjectId}: WildsCardTransferOffer): Promise<Original & {receiptId:string}> {
  return requestOriginal({action:"recover-offer", transferId:instrument.plan.transferId, subjectId, instrument});
}

// A message is a locator. Bind the exact card to the SDK subject and the
// authenticated participant before applying either side of the append.
async function admit(database: WildzContinuityDatabase, owner: string, context: Transfer, original: Original) {
  const {artifact, viewer} = original;
  if (!verifyReceizSubjectArtifactV1(artifact) || !verifyAnyWildsCard(context.card).ok) throw Error("wilds_card_transfer_subject_invalid");
  const subject = artifact.subject;
  const change = decodeReceizSubjectNamespaceBytes<{transferId:string;priorOwnerReceizId:string;ownerReceizId:string}>(
    subject.namespaces.canonicalState);
  const {subjectId} = await projectWildsCreatureSubjectAdmissionV122(context.card, context.priorOwnerReceizId);
  if (subject.subjectId !== subjectId || context.subjectId !== subjectId || change.transferId !== context.transferId
    || change.priorOwnerReceizId !== context.priorOwnerReceizId || change.ownerReceizId !== context.nextOwnerReceizId
    || subject.currentOwnerReceizId !== change.ownerReceizId
    || (context.nextOwnershipHead && context.nextOwnershipHead !== subject.ownershipHead)
    || viewer !== (sameWildzPlayerCoordinate(owner, context.sourceHandle) ? change.priorOwnerReceizId : change.ownerReceizId))
    throw Error("wilds_card_transfer_receipt_binding_invalid");
  await retainTransferredCard(database, context.card, {
    source:"subject", object:subjectId, from:context.sourceHandle, to:context.targetHandle,
    prior:context.priorOwnershipHead ?? "", head:subject.ownershipHead, artifact:artifact.artifactDigest,
    senderActorId:change.priorOwnerReceizId, recipientActorId:change.ownerReceizId, transferId: context.transferId
  }, artifact);
}

export async function retainClaimedCard(database: WildzContinuityDatabase, admission: WildsCardTransferAdmission) {
  const {receipt, card, sourceHandle, targetHandle, subjectId} = admission;
  await admit(database, targetHandle, {...receipt, card, sourceHandle, targetHandle, subjectId, kind:"card-transfer", status:"claimed"},
    {artifact:receipt.sealedArtifact, viewer:receipt.nextOwnerReceizId});
}

export async function resolveCardTransfers(database: WildzContinuityDatabase, owner: string, messages: readonly WildsDirectMessage[],
  current: () => boolean, read = open, recover = recoverOffer) {
  const changes = new Map<string, Transfer>();
  for (const message of messages) {
    const c = message.context;
    if (c?.kind !== "card-transfer" || c.status !== "claimed"
      || !sameWildzPlayerCoordinate(message.senderHandle, c.targetHandle)
      || !sameWildzPlayerCoordinate(message.recipientHandle, c.sourceHandle)
      || (!sameWildzPlayerCoordinate(owner, c.sourceHandle) && !sameWildzPlayerCoordinate(owner, c.targetHandle))) continue;
    if (!current()) break;
    try {
      const {heads} = await readTransferMemory(database, [c.card]);
      const held = heads.get(c.card.id);
      const bindTarget = held?.source === "subject" && !held.to && held.transferId === c.transferId
        && held.recipientActorId === c.nextOwnerReceizId && sameWildzPlayerCoordinate(held.from,c.sourceHandle);
      if (held?.transferId !== c.transferId || bindTarget) {
        if (held && !bindTarget && held.head !== c.priorOwnershipHead) continue;
        const original = await read(c);
        if (!current()) break;
        if (bindTarget && held.artifact !== original.artifact.artifactDigest) continue;
        await admit(database, owner, c, original);
      } else if (!sameWildzPlayerCoordinate(held.from, c.sourceHandle) || !sameWildzPlayerCoordinate(held.to, c.targetHandle)
        || held.object !== c.subjectId || !verifyAnyWildsCard(c.card).ok
        || (await projectWildsCreatureSubjectAdmissionV122(c.card, c.priorOwnerReceizId)).subjectId !== c.subjectId) continue;
      changes.set(c.card.id, c);
    } catch { /* An unresolved message cannot change a held creature. Retry on delivery. */ }
  }
  // A receipt may arrive after the offer, or be missing on a new device.
  // Prefer a delivered receipt and never attempt to claim on the sender's behalf.
  const checked = new Set<string>();
  for (const message of messages) {
    if (!current()) break;
    if (message.context?.kind !== "card-offer" || message.editedAt || message.deletedAt
      || !sameWildzPlayerCoordinate(message.senderHandle, owner)) continue;
    try {
      const offer = message.context.offer;
      const {card, subjectId, sourceHandle, targetHandle, instrument} = offer;
      const plan = instrument.plan;
      if (changes.has(card.id) || checked.has(plan.transferId) || !sameWildzPlayerCoordinate(sourceHandle, owner)
        || !sameWildzPlayerCoordinate(targetHandle, message.recipientHandle) || sameWildzPlayerCoordinate(targetHandle, owner)
        || plan.subjectId !== subjectId || plan.transferId !== plan.transferDigest) continue;
      checked.add(plan.transferId);
      const held = (await readTransferMemory(database, [card])).heads.get(card.id);
      if (!current() || (held && (held.source !== "subject" || held.object !== subjectId
        || held.head !== plan.expectedOwnershipHead || !sameWildzPlayerCoordinate(held.to, owner)))) continue;
      const original = await recover(offer);
      if (!current() || !original.receiptId || original.viewer !== plan.currentOwnerReceizId) continue;
      const subject = original.artifact.subject;
      if (subject.currentOwnerReceizId === original.viewer || (plan.policy.recipientReceizId !== null
        && plan.policy.recipientReceizId !== subject.currentOwnerReceizId)) continue;
      const transfer: Transfer = {kind:"card-transfer", status:"claimed", card, subjectId, sourceHandle, targetHandle,
        receiptId:original.receiptId, transferId:plan.transferId, priorOwnerReceizId:original.viewer,
        nextOwnerReceizId:subject.currentOwnerReceizId, priorOwnershipHead:plan.expectedOwnershipHead,
        nextOwnershipHead:subject.ownershipHead};
      await admit(database, owner, transfer, original);
      changes.set(card.id, transfer);
    } catch { /* Pending, unavailable or inconsistent offers preserve the held card. */ }
  }
  return (state: PlayState) => {
    let next = state;
    for (const c of changes.values()) {
      const existing = next.inventory.find(card => card.id === c.card.id);
      if (sameWildzPlayerCoordinate(owner, c.targetHandle)) {
        if (!existing) next = applyWildsInput(next, {type:"import-card", asset:c.card});
      } else if (existing && wildzUploadCardRootDigest(existing) === wildzUploadCardRootDigest(c.card)) {
        next = applyWildsInput(next, {type:"transfer-card-out", assetId:c.card.id});
      }
    }
    return next;
  };
}

// A proof login can precede its short-lived read session. Request the
// existing read-only scope once, only on an explicit missing-session reply.
export function createWildzTransferReader(signal: AbortSignal, current: () => boolean,
  authorize: () => Promise<boolean>, request = requestOriginal) {
  let authorization: Promise<boolean> | undefined;
  return async (subjectId:string) => {
    const body = {action:"recover-subject",subjectId};
    if (signal.aborted || !current()) throw Error("wilds_card_transfer_superseded");
    try {
      return await request(body,signal);
    } catch (cause) {
      if (!(cause instanceof Error) || cause.message !== "receiz_wallet_authority_required"
        || signal.aborted || !current() || authorization) throw cause;
      authorization = authorize();
      if (!await authorization || signal.aborted || !current()) throw cause;
      return request(body,signal);
    }
  };
}

// Only probe cards actually listed by another keeper. The profile is a
// locator, never the recipient or the evidence for a custody change.
export async function recoverSentWildzCard(database: WildzContinuityDatabase, owner: string,
  card: PlayState["inventory"][number], current: () => boolean,
  read: (subjectId:string)=>Promise<Original & {receiptId:string;viewerHandle:string}> =
    subjectId => requestOriginal({action:"recover-subject",subjectId})) {
  if (!current() || !verifyAnyWildsCard(card).ok) return false;
  const {heads} = await readTransferMemory(database,[card]);
  // A stronger local head requires the exact linked predecessor. Leave it
  // to the normal receipt path rather than skipping a step in the chain.
  if (!current() || heads.has(card.id)) return false;
  let {subjectId} = await projectWildsCreatureSubjectAdmissionV122(card,owner);
  let original;
  try {
    original = await read(subjectId);
  } catch (cause) {
    // Only a missing subject permits the pre-migration encoding. A network
    // failure, pending transfer or a card with further history never does.
    if (!current() || !(cause instanceof Error) || cause.message !== "wilds_card_transfer_subject_missing") return false;
    const base = portableCardBaseProofAsset(card);
    if (base === card || canonicalPortableCardJson(migrateWildsInventoryCard(base)) !== canonicalPortableCardJson(card)) return false;
    subjectId = (await projectWildsCreatureSubjectAdmissionV122(base,owner)).subjectId;
    if (!current()) return false;
    original = await read(subjectId);
  }
  if (!current() || !original.receiptId || !sameWildzPlayerCoordinate(original.viewerHandle,owner)
    || !verifyReceizSubjectArtifactV1(original.artifact) || original.artifact.subject.subjectId !== subjectId) return false;
  const subject = original.artifact.subject;
  const state = decodeReceizSubjectNamespaceBytes<{transferId:string;priorOwnerReceizId:string;ownerReceizId:string;custody:string}>(
    subject.namespaces.canonicalState);
  if (state.custody !== "owned" || !/^[a-f0-9]{64}$/.test(state.transferId) ||
    !original.viewer || state.priorOwnerReceizId !== original.viewer || state.ownerReceizId === original.viewer ||
    !state.ownerReceizId || state.ownerReceizId !== subject.currentOwnerReceizId) return false;
  await retainTransferredCard(database,card,{source:"subject",object:subjectId,from:owner,to:"",
    senderActorId:state.priorOwnerReceizId,recipientActorId:state.ownerReceizId,
    prior:"",head:subject.ownershipHead,artifact:original.artifact.artifactDigest,transferId:state.transferId},original.artifact);
  return true;
}
