import {decodeReceizSubjectNamespaceBytes, verifyReceizSubjectArtifactV1, type ReceizSubjectArtifactV1} from "@receiz/sdk";
import type {WildzContinuityDatabase} from "../storage/wildz-indexed-db";
import {sameWildzPlayerCoordinate} from "./wildz-player-coordinate";
import {projectWildsCreatureSubjectAdmissionV122} from "./wilds-v122-subjects";
import type {WildsCardTransferAdmission} from "./wilds-card-transfer";
import type {WildsDirectMessage} from "../../features/play/wilds-messenger-core";
import {verifyAnyWildsCard} from "../../features/play/portable-card";
import {applyWildsInput, type PlayState} from "../../features/play/game-state";
import {wildzUploadCardRootDigest} from "./wildz-upload-ownership";
import {readTransferMemory, retainTransferredCard} from "../../features/identity/wildz-transfer-memory";

type Transfer = Extract<WildsDirectMessage["context"], {kind:"card-transfer"}>;
type Original = {artifact: ReceizSubjectArtifactV1; viewer: string};

async function open(context: Transfer): Promise<Original> {
  const {transferId, subjectId, receiptId} = context;
  const response = await fetch("/api/wilds/cards/transfers", {method:"POST", credentials:"same-origin",
    headers: {"content-type":"application/json"}, body:JSON.stringify({action:"open", transferId, subjectId, receiptId})});
  if (!response.ok) throw Error("wilds_card_transfer_source_unavailable");
  return response.json();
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
    transferId: context.transferId
  }, artifact);
}

export async function retainClaimedCard(database: WildzContinuityDatabase, admission: WildsCardTransferAdmission) {
  const {receipt, card, sourceHandle, targetHandle, subjectId} = admission;
  await admit(database, targetHandle, {...receipt, card, sourceHandle, targetHandle, subjectId, kind:"card-transfer", status:"claimed"},
    {artifact:receipt.sealedArtifact, viewer:receipt.nextOwnerReceizId});
}

export async function resolveCardTransfers(database: WildzContinuityDatabase, owner: string, messages: readonly WildsDirectMessage[],
  current: () => boolean, read = open) {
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
      if (held?.transferId !== c.transferId) {
        if (held && held.head !== c.priorOwnershipHead) continue;
        const original = await read(c);
        if (!current()) break;
        await admit(database, owner, c, original);
      } else if (!sameWildzPlayerCoordinate(held.from, c.sourceHandle) || !sameWildzPlayerCoordinate(held.to, c.targetHandle)
        || held.object !== c.subjectId || !verifyAnyWildsCard(c.card).ok
        || (await projectWildsCreatureSubjectAdmissionV122(c.card, c.priorOwnerReceizId)).subjectId !== c.subjectId) continue;
      changes.set(c.card.id, c);
    } catch { /* An unresolved message cannot change a held creature. Retry on delivery. */ }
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
