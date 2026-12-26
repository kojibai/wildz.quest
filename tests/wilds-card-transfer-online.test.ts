import { prepareTestKai } from "./support/prepare-receiz-kai";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { RECEIZ_V123_REGISTRY_DIGEST, digestReceizCanonicalV122 } from "@receiz/sdk";
import { applyWildsInput, createOwnerBoundInitialPlayState } from "../src/features/play/game-state.js";
import { issueWildsCardTransfer, claimWildsCardTransfer } from "../src/lib/receiz/wilds-card-transfer.js";
import { projectWildsCreatureSubjectAdmissionV122 } from "../src/lib/receiz/wilds-v122-subjects.js";
import { createWildsCardPortableClaim, encodeWildsPortableClaim, decodeWildsPortableClaim } from "../src/features/play/wilds-portable-claim";

await prepareTestKai();

const sender = { accessToken: "sender-token", ownerReceizId: "receiz:sender", actorId: "sender", profileHandle: "sender.receiz.id" };
const receiver = { accessToken: "receiver-token", ownerReceizId: "receiz:receiver", actorId: "receiver", profileHandle: "receiver.receiz.id" };

async function fixture() {
  const senderVault = createOwnerBoundInitialPlayState(sender.profileHandle, "2026-08-23T20:00:00.000Z");
  const card = senderVault.inventory[0]!;
  const projected = await projectWildsCreatureSubjectAdmissionV122(card, sender.ownerReceizId);
  const receiptBasis = {
    schema: "receiz.subject.admission-receipt.v122" as const,
    subjectId: projected.subjectId, proofObjectId: "proof:wildz-card", admittedProofDigest: projected.admittedProofDigest,
    immutableProofVersion: "wildz.card.v1", ownerReceizId: sender.ownerReceizId, ownerProofDigest: "1".repeat(64),
    genesisHead: "2".repeat(64), registryDigest: RECEIZ_V123_REGISTRY_DIGEST, reducerDigest: "3".repeat(64), kai: 1,
    idempotencyIdentityDigest: "4".repeat(64), authority: { receiptIsProofAuthority: false as const, strongerTruth: "sealed-receiz-proof-object" as const }
  };
  const admissionReceipt = { ...receiptBasis, receiptDigest: await digestReceizCanonicalV122(receiptBasis) };
  let ownerReceizId = sender.ownerReceizId;
  let claims = 0;
  let issued = false;
  const state = () => ({
    schema: "receiz.subject.state.v122" as const, subjectId: projected.subjectId, proofObjectId: admissionReceipt.proofObjectId,
    admittedProofDigest: projected.admittedProofDigest, immutableProofVersion: admissionReceipt.immutableProofVersion,
    subjectType: "wildz.creature", opaqueNamespaces: [], genesisHead: admissionReceipt.genesisHead, head: admissionReceipt.genesisHead,
    ownerReceizId, ownershipHead: "5".repeat(64), ownerProofDigest: admissionReceipt.ownerProofDigest,
    registryDigest: RECEIZ_V123_REGISTRY_DIGEST, reducerDigest: admissionReceipt.reducerDigest, admissionReceipt,
    causalParents: [], accessKeyHead: null, replay: { appendCursor: "genesis", eventCursor: "genesis" },
    authority: { stateIsProofAuthority: false as const, strongerTruth: "sealed-receiz-proof-object" as const }, stateDigest: "6".repeat(64)
  });
  const {createReceizLivingSubjectRuntime, RECEIZ_LIVING_SUBJECT_REDUCER_DIGEST} = await import("@receiz/sdk");
  const runtime = createReceizLivingSubjectRuntime({registryDigest:RECEIZ_V123_REGISTRY_DIGEST,
    reducerDigest:RECEIZ_LIVING_SUBJECT_REDUCER_DIGEST, initialKai:"100"});
  runtime.admitSubject({subjectId:projected.subjectId, proofObjectId:"proof:"+card.id,
    subjectType:"wildz.creature", ownerReceizId:sender.ownerReceizId});
  const rail = {
    wildzWorld: { resolveRecipientIdentity: async ({ profileHandle }: { profileHandle: string }) => ({ verified: true, profileHandle, receizActorId: receiver.ownerReceizId }) },
    subjectStateV122: async () => state(),
    admitSubjectV122: async () => { throw new Error("existing source must not be re-admitted"); },
    previewBearerTransfer: async (input: Parameters<typeof runtime.bearer.previewTransfer>[0]) =>
      runtime.bearer.previewTransfer(input),
    issueBearerTransferInstrument: async (input: Parameters<typeof runtime.bearer.issueTransferInstrument>[0]) => {
      issued = true;
      return runtime.bearer.issueTransferInstrument(input);
    },
    resolveWorldSubject: async (id:string) => runtime.subjects.resolve(id),
    inspectBearerTransferInstrument: runtime.bearer.inspectInstrument,
    claimBearerTransferInstrument: async (...args: Parameters<typeof runtime.bearer.claimInstrument>) => {
      const result = runtime.bearer.claimInstrument(...args);
      if (result.ok && !result.idempotent) {
        claims++;
        ownerReceizId = result.receipt.nextOwnerReceizId;
      }
      return result;
    }
  };
  return { senderVault, card, rail, metrics: () => ({ ownerReceizId, claims, issued }) };
}

describe("online proof-native card transfer", () => {
  it("keeps sender custody while pending, then moves both Vaults only after admitted claim", async () => {
    const f = await fixture();
    const offer = await issueWildsCardTransfer({ authority: sender, card: f.card, targetHandle: receiver.profileHandle, rail: f.rail as never, currentKai: 100 });
    assert.equal(f.metrics().issued, true);
    assert.equal(offer.instrument.plan.policy.openBearer, false);
    assert.equal(offer.instrument.plan.policy.recipientReceizId, receiver.ownerReceizId);
    const claim = createWildsCardPortableClaim(offer);
    assert.deepEqual(decodeWildsPortableClaim(encodeWildsPortableClaim(claim)), claim);
    assert.equal(f.metrics().ownerReceizId, sender.ownerReceizId);
    assert.equal(f.senderVault.inventory.some((card) => card.id === f.card.id), true);
    const admission = await claimWildsCardTransfer({ authority: receiver, offer, rail: f.rail as never });
    assert.equal(admission.receipt.nextOwnerReceizId, receiver.ownerReceizId);
    assert.equal(f.metrics().ownerReceizId, receiver.ownerReceizId);
    const senderAfter = applyWildsInput(f.senderVault, { type: "transfer-card-out", assetId: f.card.id });
    const receiverAfter = applyWildsInput(createOwnerBoundInitialPlayState(receiver.profileHandle), { type: "import-card", asset: admission.card });
    assert.equal(senderAfter.inventory.some((card) => card.id === f.card.id), false);
    assert.equal(receiverAfter.inventory.some((card) => card.id === f.card.id), true);
    const replay = await claimWildsCardTransfer({ authority: receiver, offer, rail: f.rail as never });
    assert.equal(replay.idempotent, true);
    assert.equal(f.metrics().claims, 1);
  });

  it("rejects a claim from any Receiz ID other than the private target", async () => {
    const f = await fixture();
    const offer = await issueWildsCardTransfer({ authority: sender, card: f.card, targetHandle: receiver.profileHandle, rail: f.rail as never, currentKai: 100 });
    await assert.rejects(claimWildsCardTransfer({ authority: { ...receiver, profileHandle: "intruder.receiz.id" }, offer, rail: f.rail as never }), /recipient_invalid/);
    assert.equal(f.metrics().ownerReceizId, sender.ownerReceizId);
    assert.equal(f.metrics().claims, 0);
  });

  it("preserves the existing private one-use path when no account resolver capability is installed", async () => {
    const f = await fixture();
    const { wildzWorld: _unused, ...withoutResolver } = f.rail;
    const offer = await issueWildsCardTransfer({ authority: sender, card: f.card, targetHandle: "@Receiver", rail: withoutResolver as never });
    assert.equal(offer.targetHandle, receiver.profileHandle);
    assert.equal(offer.instrument.plan.policy.openBearer, true);
    assert.equal(offer.instrument.plan.policy.recipientReceizId, null);
    await assert.rejects(claimWildsCardTransfer({ authority: { ...receiver, profileHandle: "other.receiz.id" }, offer, rail: withoutResolver as never }), /recipient_invalid/);
    assert.equal(f.metrics().claims, 0);
    assert.equal((await claimWildsCardTransfer({ authority: receiver, offer, rail: withoutResolver as never })).receipt.nextOwnerReceizId, receiver.ownerReceizId);
  });

  it("rejects unverified or mismatched account bindings without deriving an ID from the username", async () => {
    for (const binding of [
      { verified: false, profileHandle: receiver.profileHandle, receizActorId: receiver.ownerReceizId },
      { verified: true, profileHandle: "other.receiz.id", receizActorId: receiver.ownerReceizId }
    ]) {
      const f = await fixture();
      f.rail.wildzWorld.resolveRecipientIdentity = async () => binding;
      await assert.rejects(issueWildsCardTransfer({ authority: sender, card: f.card, targetHandle: receiver.profileHandle, rail: f.rail as never }), (cause: unknown) => {
        assert.match((cause as Error).message, /recipient_binding_invalid/);
        assert.equal((cause as { writesOnFailure?: number }).writesOnFailure, 0);
        return true;
      });
      assert.equal(f.metrics().issued, false);
    }
  });

  it("checks native recipient identity even when a claim presents the expected profile handle", async () => {
    const f = await fixture();
    const offer = await issueWildsCardTransfer({ authority: sender, card: f.card, targetHandle: receiver.profileHandle, rail: f.rail as never });
    await assert.rejects(claimWildsCardTransfer({ authority: { ...receiver, ownerReceizId: "receiz:intruder" }, offer, rail: f.rail as never }), /recipient_invalid/);
    assert.equal(f.metrics().claims, 0);
    assert.equal(f.metrics().ownerReceizId, sender.ownerReceizId);
  });

  it("rejects a native preview that drops the verified recipient before issuing its bearer", async () => {
    const f = await fixture(), preview = f.rail.previewBearerTransfer;
    f.rail.previewBearerTransfer = async input => {
      const plan = await preview(input);
      return { ...plan, policy: { ...plan.policy, recipientReceizId: null, openBearer: true } };
    };
    await assert.rejects(issueWildsCardTransfer({ authority: sender, card: f.card, targetHandle: receiver.profileHandle, rail: f.rail as never }), /plan_binding_invalid/);
    assert.equal(f.metrics().issued, false);
  });

  it("reports a known source-owner preflight rejection without locking a nonexistent offer", async () => {
    const f = await fixture(), read = f.rail.subjectStateV122;
    f.rail.subjectStateV122 = async () => ({ ...await read(), ownerReceizId: "receiz:other-owner" });
    await assert.rejects(issueWildsCardTransfer({ authority: sender, card: f.card, targetHandle: receiver.profileHandle, rail: f.rail as never }), (cause: unknown) => {
      assert.match((cause as Error).message, /owner_invalid/);
      assert.equal((cause as { writesOnFailure?: number }).writesOnFailure, 0);
      return true;
    });
    assert.equal(f.metrics().issued, false);
  });

  it("preserves historical private open-bearer offers for their original target", async () => {
    const f = await fixture();
    const { wildzWorld: _unused, ...originalRail } = f.rail;
    const legacy = await issueWildsCardTransfer({ authority: sender, card: f.card, targetHandle: receiver.profileHandle, rail: originalRail as never });
    assert.equal(legacy.instrument.plan.policy.openBearer, true);
    assert.equal((await claimWildsCardTransfer({ authority: receiver, offer: legacy, rail: f.rail as never })).receipt.nextOwnerReceizId, receiver.ownerReceizId);
  });
});

it("rejects a valid card substituted into someone else's offer before the one-use claim", async () => {
  const f = await fixture();
  const offer = await issueWildsCardTransfer({authority: sender, card:f.card, targetHandle:receiver.profileHandle, rail:f.rail as never, currentKai:100});
  const other = createOwnerBoundInitialPlayState(receiver.profileHandle).inventory[0]!;
  await assert.rejects(claimWildsCardTransfer({authority:receiver, offer:{...offer,card:other}, rail:f.rail as never}), /subject_invalid/);
  assert.equal(f.metrics().claims, 0);
});

it("SDK appends remove every sent card, survive cold replay and permit a real return", async () => {
  const {createReceizLivingSubjectRuntime, RECEIZ_LIVING_SUBJECT_REDUCER_DIGEST} = await import("@receiz/sdk");
  const {resolveCardTransfers, retainClaimedCard} = await import("../src/lib/receiz/wilds-card-transfer-projection");
  const {withoutTransferredCards} = await import("../src/features/identity/wildz-restore");
  const {releasedWildzCardIds} = await import("../src/features/identity/wildz-transfer-memory");
  const {createMemoryWildzContinuityDatabase} = await import("./support/memory-wildz-continuity-database");
  const {sealCollectedCard} = await import("../src/features/play/portable-card");
  const db = createMemoryWildzContinuityDatabase(), recipientDb = createMemoryWildzContinuityDatabase();
  const runtime = createReceizLivingSubjectRuntime({registryDigest:RECEIZ_V123_REGISTRY_DIGEST, reducerDigest:RECEIZ_LIVING_SUBJECT_REDUCER_DIGEST, initialKai:"100"});
  const {senderVault, card} = await fixture();
  const second = sealCollectedCard({formId:"mintcub-1",ownerReceizId:sender.profileHandle,encounterId:"second-transfer",capturedAt:"2026-08-23T20:00:01.000Z"});
  const start = applyWildsInput(senderVault, {type:"import-card",asset:second});
  const transfer = async (asset:typeof card, from:typeof sender, to:typeof sender) => {
    const {subjectId} = await projectWildsCreatureSubjectAdmissionV122(asset, from.ownerReceizId);
    if (from === sender) runtime.admitSubject({subjectId, proofObjectId:"proof:"+asset.id, subjectType:"wildz.creature", ownerReceizId:from.ownerReceizId});
    const plan = runtime.bearer.previewTransfer({subjectId,policy:{recipientReceizId:to.ownerReceizId,openBearer:false,expiresAtKai:"50000",requiresRecipientAcceptance:true,priorOwnerConversationPolicy:"encrypted-evidence",inventoryDisposition:{}}});
    const instrument = runtime.bearer.issueTransferInstrument({plan,ownerCapability:{receizId:from.ownerReceizId,capabilityDigest:"c".repeat(64)}});
    const result = runtime.bearer.claimInstrument(instrument,{receizId:to.ownerReceizId,capabilityDigest:"a".repeat(64)});
    assert.ok(result.ok);
    const {receipt} = result;
    const admission = {schema:"receiz.wilds.card-transfer-admission.v1" as const, card:asset,sourceHandle:from.profileHandle,targetHandle:to.profileHandle,subjectId,receipt,idempotent:false};
    const context = {...admission,kind:"card-transfer",status:"claimed",...receipt};
    return {instrument, admission, message:{senderHandle:to.profileHandle,recipientHandle:from.profileHandle,context} as unknown as import("../src/features/play/wilds-messenger-core").WildsDirectMessage};
  };
  const first = await transfer(card,sender,receiver), other = await transfer(second,sender,receiver);
  const messages = [first.message,other.message];
  const ids = [card.id,second.id];
  const {createOwnerPublicWildzProfile} = await import("../src/features/profile/public-profile");
  const {publishCurrentWildzProfile} = await import("../src/lib/receiz/wildz-profile-adapter");
  const profileFor = (state:typeof start) => createOwnerPublicWildzProfile({username:sender.actorId,
    displayName:"Sender", assets:state.inventory, raidEvents:state.raidEvents, hearttreeReceipts:state.hearttreeReceipts});
  let visible = profileFor(start);
  assert.equal(visible.vault.length,2);
  const publish = (state:typeof start) => publishCurrentWildzProfile(profileFor(state), state.inventory,
    async () => Response.json({ok:true,profile:visible}), {
      confirmExisting:true,
      transferredIds: missing => releasedWildzCardIds(db,sender.actorId,missing),
      publishSourceProfile: async value => { visible = value; return value; }
    });
  const offline = async () => { throw Error("offline"); };
  const open = async ({subjectId}:{subjectId:string}) => ({artifact: runtime.subjects.resolve(subjectId), viewer:sender.ownerReceizId});
  assert.equal((await resolveCardTransfers(db,sender.profileHandle,messages,()=>true,offline))(start),start);
  await assert.rejects(publish({...start,inventory:[]}), /publication_superseded/);
  assert.equal(visible.vault.length,2);
  await retainClaimedCard(recipientDb, first.admission);
  const sent = (await resolveCardTransfers(db,sender.profileHandle,messages,()=>true,open))(start);
  assert.ok(!sent.inventory.some(asset=>ids.includes(asset.id)));
  // An independent installation first opens a pre-transfer Identity Record.
  // The receipt is delivered separately, never via a shared sender/recipient cache.
  const { createReceizIdentityKeyFile } = await import("@receiz/sdk");
  const { createWildzIdentityRepository } = await import("../src/lib/receiz/wildz-identity-repository");
  const { createWildzArtifactCodec } = await import("../src/lib/receiz/wildz-artifact-codec");
  const { createWildzIdentityBoundPlayerVault } = await import("../src/lib/receiz/wildz-identity-vault-binding");
  const { createWildsPlayerVault } = await import("../src/features/play/wilds-player-vault");
  const { embedPortableVaultInPng, embedPortableCardInPng } = await import("../src/features/play/card-export");
  const { restoreWildzArtifactForSurface, loadWildzRestoredOwnerState } = await import("../src/features/identity/wildz-restore");
  const independent = createMemoryWildzContinuityDatabase();
  const repository = createWildzIdentityRepository({ database: independent });
  const codec = createWildzArtifactCodec({ identityRepository: repository, commerceVaultReader: { inspect: async () => null } });
  const { keyFile } = await createReceizIdentityKeyFile({
    owner: { username: sender.actorId, uid: "sender_uid", displayName: "Sender" }, portableState: null
  });
  const png = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64"));
  const oldSave = createWildsPlayerVault({
    playerId: sender.actorId, exportedAt: "2026-08-23T20:00:02.000Z", playState: start,
    settings: { avatarStyle: "female", movementMode: "walk", audio: {}, cardOrder: "rarity" },
    personalEvents: [], receipts: [], canonicalCursor: { worldId: "wilds:global:v3", revision: 0, eventId: null }
  });
  const oldRecord = await createWildzIdentityBoundPlayerVault({
    keyFile, vaultBytes: embedPortableVaultInPng(png, start.inventory, oldSave)
  });
  const restore = (bytes: Uint8Array, login: boolean) => restoreWildzArtifactForSurface({
    bytes, mimeType: "image/png", database: independent, repository, codec, confirmCardOnly: true,
    surface: login ? "genesis" : "card-vault", carryCurrentVault: login, preserveActiveIdentity: !login
  });
  const beforeDelivery = await restore(oldRecord, true);
  // Simulate a missing acceptance message on a clean sender device. The
  // outgoing offer alone must do nothing until its SDK successor opens.
  const {openWildsCardTransfer} = await import("../src/lib/receiz/wilds-card-transfer");
  const offer = {schema:"receiz.wilds.card-transfer-offer.v1" as const, card, instrument:first.instrument,
    subjectId:first.admission.subjectId, sourceHandle:sender.profileHandle, targetHandle:receiver.profileHandle};
  const sentOffer = {senderHandle:offer.sourceHandle, recipientHandle:offer.targetHandle,
    context:{kind:"card-offer",offer}} as unknown as typeof first.message;
  const rail = {
    bearerTransferStatus: async (id:string) => runtime.bearer.transferStatus(id),
    inspectBearerTransferInstrument: async (instrument:typeof first.instrument) => runtime.bearer.inspectInstrument(instrument),
    resolveWorldSubject: async (id:string) => runtime.subjects.resolve(id)
  };
  const request = {action:"recover-offer", transferId:first.instrument.plan.transferId,
    subjectId:offer.subjectId, instrument:offer.instrument};
  const recover = () => openWildsCardTransfer(rail, sender, request);
  await assert.rejects(openWildsCardTransfer(rail, receiver, request), /instrument_invalid/);
  await assert.rejects(openWildsCardTransfer(rail, sender, {...request, instrument:other.instrument}), /instrument_invalid/);
  await assert.rejects(openWildsCardTransfer(rail, sender, {...request, action:"open"}), /transfer_invalid/);
  await assert.rejects(openWildsCardTransfer({...rail,bearerTransferStatus:async id=>({
    ...await rail.bearerTransferStatus(id), status:"pending-acceptance",receiptId:null})}, sender, request), /transfer_invalid/);
  // A new device has only the old Identity Record. Market supplies a lookup ID,
  // no private receipt, offer or authority to remove anything.
  const {recoverSentWildzCard,createWildzTransferReader} = await import("../src/lib/receiz/wilds-card-transfer-projection");
  const {recoverWildzGalleryContinuity} = await import("../src/features/identity/wildz-gallery-recovery");
  const fresh = createMemoryWildzContinuityDatabase();
  const lookup = async (subjectId:string) => ({
    ...await openWildsCardTransfer(rail,sender,{action:"recover-subject",subjectId}),viewerHandle:sender.profileHandle
  });
  const probe = {action:"recover-subject",subjectId:offer.subjectId};
  await assert.rejects(openWildsCardTransfer(rail,receiver,probe),/recipient_invalid/);
  await assert.rejects(openWildsCardTransfer({...rail,bearerTransferStatus:async id=>({
    ...await rail.bearerTransferStatus(id),status:"pending-acceptance",receiptId:null})},sender,probe),/transfer_invalid/);
  const live = () => true;
  const original = await lookup(offer.subjectId);
  let authorizations = 0, requests = 0;
  const cancelled = new AbortController();
  const readSubject = createWildzTransferReader(cancelled.signal,live,async()=>{authorizations++;return true;},async()=>{
    if (++requests!==2) throw Error("receiz_wallet_authority_required");
    return original;
  });
  assert.equal(await readSubject(offer.subjectId),original);
  await assert.rejects(readSubject(offer.subjectId),/authority_required/);
  assert.deepEqual([authorizations,requests],[1,3]);
  cancelled.abort();
  await assert.rejects(readSubject(offer.subjectId),/superseded/);
  assert.deepEqual([authorizations,requests],[1,3]);
  assert.equal(await recoverSentWildzCard(fresh,sender.actorId,card,live,async()=>({...original,viewerHandle:receiver.profileHandle})),false);
  assert.equal(await recoverSentWildzCard(fresh,sender.actorId,second,live,async()=>original),false);
  assert.equal(await withoutTransferredCards(fresh,sender.actorId,beforeDelivery.playState),beforeDelivery.playState);
  let wakes=0, checks=0;
  const check = () => recoverWildzGalleryContinuity(fresh,sender.actorId,beforeDelivery.playState.inventory,
    new AbortController().signal,live,async()=>Response.json({owner:sender.actorId,status:"ready",candidates:[card.id,card.id,"fake"],uploads:[]}),
    (db,owner,item,current)=>recoverSentWildzCard(db,owner,item,current,async id=>{checks++;return lookup(id);}),()=>{wakes++;return true;});
  await check();
  await check();
  assert.deepEqual([checks,wakes],[1,1]);
  const recovered = await withoutTransferredCards(fresh,sender.actorId,beforeDelivery.playState);
  assert.deepEqual(recovered.inventory.map(item=>item.id),[second.id]);
  assert.deepEqual(profileFor(recovered).vault.map(item=>item.id),[second.id]);
  assert.deepEqual(recovered.discoveredCardIds,start.discoveredCardIds);
  const {readTransferMemory} = await import("../src/features/identity/wildz-transfer-memory");
  assert.equal((await readTransferMemory(fresh,[card])).heads.get(card.id)?.to,"");
  await retainClaimedCard(fresh,first.admission);
  assert.equal((await readTransferMemory(fresh,[card])).heads.get(card.id)?.to,receiver.profileHandle);
  assert.deepEqual(await releasedWildzCardIds(fresh,receiver.actorId,ids),[]);
  assert.deepEqual(await releasedWildzCardIds(fresh,sender.actorId,ids),[card.id]);
  // Pre-living-card backups have a different canonical encoding after restore.
  const {migrateWildsInventoryCard} = await import("../src/features/play/wilds-inventory-convergence");
  const migrated=migrateWildsInventoryCard(second);
  let probes=0;
  assert.equal(await recoverSentWildzCard(fresh,sender.actorId,migrated,live,async()=>{
    probes++;throw Error("offline");
  }),false);
  assert.equal(probes,1);
  assert.equal(await recoverSentWildzCard(fresh,sender.actorId,migrated,live,async id=>{
    if (id!==other.admission.subjectId) throw Error("wilds_card_transfer_subject_missing");
    return {viewer:sender.ownerReceizId,viewerHandle:sender.profileHandle,artifact:other.admission.receipt.sealedArtifact,
      receiptId:other.admission.receipt.receiptId};
  }),true);
  assert.deepEqual((await withoutTransferredCards(fresh,sender.actorId,start)).inventory,[]);
  const coldSender = createMemoryWildzContinuityDatabase();
  const fromOffer = (recoverSource:typeof recover) =>
    resolveCardTransfers(coldSender, sender.actorId, [sentOffer], () => true, offline, recoverSource);
  const held = beforeDelivery.playState;
  assert.equal((await fromOffer(offline))(held),held);
  assert.equal((await fromOffer(async()=>({...await recover(),artifact:other.admission.receipt.sealedArtifact})))(held),held);
  const {readTransferReleases} = await import("../src/features/identity/wildz-transfer-memory");
  const prior = await readTransferReleases(coldSender,sender.actorId,held.inventory);
  assert.deepEqual(prior.released,[]);
  const departed = (await fromOffer(recover))(held);
  const updated = await readTransferReleases(coldSender,sender.actorId,held.inventory,prior.version);
  assert.deepEqual(updated.released,[card.id]);
  const unchanged = await readTransferReleases({...coldSender,transaction:async()=>{throw Error("unchanged Vault scanned");}},
    sender.actorId,held.inventory,updated.version);
  assert.deepEqual(unchanged.released,[]);
  assert.deepEqual(departed.inventory.map(item=>item.id),[second.id]);
  assert.deepEqual(departed.discoveredCardIds,held.discoveredCardIds);
  assert.deepEqual((await withoutTransferredCards(coldSender,sender.actorId,held)).inventory,departed.inventory);
  assert.deepEqual(await releasedWildzCardIds(coldSender,sender.actorId,ids),[card.id]);
  let reads=0;
  await resolveCardTransfers(coldSender,sender.actorId,[sentOffer,first.message],()=>true,offline,async()=>{reads++;return recover();});
  assert.equal(reads,0);

  const project = await resolveCardTransfers(independent, sender.actorId, messages, () => true, open);
  assert.deepEqual(project(beforeDelivery.playState).inventory, []);
  await assert.rejects(restore(embedPortableCardInPng(png, second), false), /wildz_restore_card_transferred/);
  const replay = await restore(oldRecord, true);
  assert.equal(replay.session.actorId, sender.actorId);
  assert.deepEqual(replay.playState.inventory, []);
  assert.deepEqual(replay.playState.discoveredCardIds, start.discoveredCardIds);
  const reopened = await loadWildzRestoredOwnerState({ database: independent, session: replay.session });
  assert.deepEqual(reopened?.playState.inventory, []);
  assert.deepEqual(profileFor(replay.playState).vault, []);
  assert.deepEqual(new Set(await releasedWildzCardIds(db,sender.actorId,ids)),new Set(ids));
  await publish(sent);
  assert.deepEqual(visible.vault,[]);
  assert.equal(visible.activeCompanion,null);
  assert.deepEqual(sent.discoveredCardIds,start.discoveredCardIds);
  assert.deepEqual((await withoutTransferredCards(db,sender.actorId,start)).inventory,sent.inventory);
  const {serializePlayState,restorePlayState} = await import("../src/features/play/game-state");
  const cold = restorePlayState(serializePlayState(sent),sender.profileHandle);
  assert.deepEqual(cold.inventory, []);
  assert.deepEqual(cold.discoveredCardIds, start.discoveredCardIds);
  const back = await transfer(card,receiver,sender);
  const backAfterRestore = (await resolveCardTransfers(fresh,sender.profileHandle,[back.message],live,open))(sent);
  assert.deepEqual(backAfterRestore.inventory.map(c=>c.id),[card.id]);
  const returned = (await resolveCardTransfers(db,sender.profileHandle,[back.message,...messages],()=>true,open))(sent);
  assert.equal(returned.inventory.filter(c=>c.id===card.id).length,1);
  assert.equal((await resolveCardTransfers(db,sender.profileHandle,messages,()=>true,offline))(returned),returned);
  assert.deepEqual(await releasedWildzCardIds(db,sender.actorId,ids),[second.id]);
  const third = { ...receiver, actorId:"third", profileHandle:"third.receiz.id", ownerReceizId:"receiz:third" };
  const forwarded = await transfer(second, receiver, third);
  await retainClaimedCard(db, forwarded.admission);
  assert.deepEqual(await releasedWildzCardIds(db,sender.actorId,ids),[second.id]);
  assert.deepEqual(new Set(await releasedWildzCardIds(db,receiver.actorId,ids)),new Set(ids));
  assert.deepEqual(await releasedWildzCardIds(db,third.actorId,ids),[]);
  assert.deepEqual((await withoutTransferredCards(db,sender.actorId,start)).inventory.map(c=>c.id),[card.id]);
  assert.equal(db.dump().artifacts.length,4,"all original transfers, the return and forwarding survive");
});

it("accepts the SDK reservation predecessor once and rejects a replay after onward transfer", async () => {
  const {createReceizLivingSubjectRuntime, RECEIZ_LIVING_SUBJECT_REDUCER_DIGEST} = await import("@receiz/sdk");
  const runtime = createReceizLivingSubjectRuntime({registryDigest:RECEIZ_V123_REGISTRY_DIGEST,
    reducerDigest:RECEIZ_LIVING_SUBJECT_REDUCER_DIGEST,initialKai:"100"});
  const f = await fixture();
  const {subjectId} = await projectWildsCreatureSubjectAdmissionV122(f.card,sender.ownerReceizId);
  runtime.admitSubject({subjectId,proofObjectId:"proof:"+f.card.id,subjectType:"wildz.creature",ownerReceizId:sender.ownerReceizId});
  let reads = 0;
  const rail = {...f.rail,previewBearerTransfer:runtime.bearer.previewTransfer,
    issueBearerTransferInstrument:runtime.bearer.issueTransferInstrument,
    inspectBearerTransferInstrument:runtime.bearer.inspectInstrument,claimBearerTransferInstrument:runtime.bearer.claimInstrument,
    resolveWorldSubject:async (id:string)=>{reads++;return runtime.subjects.resolve(id);}};
  const offer = await issueWildsCardTransfer({authority:sender,card:f.card,targetHandle:receiver.profileHandle,rail:rail as never,currentKai:100});
  const pending = runtime.subjects.resolve(subjectId).subject.head;
  assert.notEqual(pending,offer.instrument.plan.expectedSubjectHead);
  const claim = ()=>claimWildsCardTransfer({authority:receiver,offer,rail:rail as never});
  const result = await claim();
  assert.equal(result.receipt.priorSubjectHead,pending);
  assert.equal(reads,0);
  const {matchesWildsCardTransferReceipt} = await import("../src/lib/receiz/wilds-card-transfer-receipt");
  for(const field of ["priorSubjectHead","nextSubjectHead","priorOwnershipHead","nextOwnershipHead","instrumentDigest"]) {
    assert.equal(matchesWildsCardTransferReceipt(offer.instrument,{...result.receipt,[field]:"a".repeat(64)},receiver.ownerReceizId),false);
  }
  assert.equal((await claim()).idempotent,true);
  const plan = runtime.bearer.previewTransfer({subjectId,policy:{...offer.instrument.plan.policy,recipientReceizId:"receiz:third"}});
  const onward = runtime.bearer.issueTransferInstrument({plan,ownerCapability:{receizId:receiver.ownerReceizId,capabilityDigest:"a".repeat(64)}});
  assert.ok(runtime.bearer.claimInstrument(onward,{receizId:"receiz:third",capabilityDigest:"b".repeat(64)}).ok);
  await assert.rejects(claim(),/ownership_changed/);
  assert.equal(runtime.subjects.resolve(subjectId).subject.currentOwnerReceizId,"receiz:third");
});
