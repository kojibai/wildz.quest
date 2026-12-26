import assert from "node:assert/strict";
import { test } from "node:test";
import {
  appendReceizIdentityArtifactTrailerToPng,
  createReceizIdentityKeyFile,
  projectReceizIdentityAccount,
  sha256ReceizBytes,
  signReceizIdentityLoginProof
} from "@receiz/sdk";
import { createOwnerBoundInitialPlayState } from "../src/features/play/game-state";
import { withWildzPngPayloadChunk } from "../src/features/play/card-export";
import { canonicalPortableCardJson, sealCollectedCard } from "../src/features/play/portable-card";
import {
  loadWildzRestoredOwnerState,
  restoreWildzArtifactForSurface,
  saveWildzRestoredPlayState
} from "../src/features/identity/wildz-restore";
import { createWildzArtifactCodec } from "../src/lib/receiz/wildz-artifact-codec";
import { createWildzIdentityRepository } from "../src/lib/receiz/wildz-identity-repository";
import { createMemoryWildzContinuityDatabase } from "./support/memory-wildz-continuity-database";

const BASE_PNG = Uint8Array.from(Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64"
));

test("the July 9 Receiz writer's sealed PNG plus identity trailer authenticates after gameplay was saved", async () => {
  const target = setup();
  const original = await target.repository.bootstrap();
  const currentPlayState = { ...createOwnerBoundInitialPlayState(original.actorId), player: { x: 75, z: 125 } };
  await saveWildzRestoredPlayState({ ...target, session: original, playState: currentPlayState });
  const identity = await createReceizIdentityKeyFile({ issuedAt: "2026-07-09T12:00:00.000Z",
    owner: { uid: "july-identity", username: "july_keeper" }, portableState: null });
  // Match the unsegmented signed portable state used by the historical writer.
  const state = { schema: "receiz.account.state.v3", exportedAt: "2026-07-09T12:00:00.000Z", snapshot: { profile: { username: "july_keeper" } } };
  const canonicalState = canonicalPortableCardJson(state);
  const signed = await signReceizIdentityLoginProof({ keyFile: identity.keyFile, challengeText: canonicalState });
  identity.keyFile.portableState = { ...state, proof: { method: "ed25519.jcs.v1",
    digestSha256Hex: await sha256ReceizBytes(new TextEncoder().encode(canonicalState)), signatureB64u: signed.signatureB64Url, signedAt: state.exportedAt } };
  assert.equal((await projectReceizIdentityAccount(identity.keyFile)).portableStateStatus, "verified");
  // The historical Receiz writer sealed the artwork first, then appended the
  // owner-only Key after IEND. The document does not bind the appended Key.
  const sealedPng = withWildzPngPayloadChunk(BASE_PNG, "receiz.proof_bundle", "document-proof-fixture");
  const originalSeal = appendReceizIdentityArtifactTrailerToPng(sealedPng, identity.keyFile);
  const codec = createWildzArtifactCodec({ identityRepository: target.repository, commerceVaultReader: { inspect: async () => null },
    // The existing SDK document verifier is its own crypto boundary. Exercise
    // the codec with an admitted document while keeping real identity crypto.
    documentOpener: async input => {
      assert.deepEqual(input.bytes, sealedPng, "the document verifier must receive its exact PNG, without the independent identity trailer");
      return { payloadBytes: BASE_PNG, payloadFilename: "identity_record.png", payloadMimeType: "image/png",
        payloadSha256: "a".repeat(64), sealedArtifactSha256: "b".repeat(64), exactSealedArtifactBytes: sealedPng };
    } });
  const outcome = await restoreWildzArtifactForSurface({ ...target, codec, surface: "card-vault", bytes: originalSeal,
    mimeType: "image/png", confirmCardOnly: false, carryCurrentVault: true, currentPlayState });
  assert.equal(outcome.session.actorId, "july_keeper");
  assert.equal(outcome.session.portableStateStatus, "verified");
  assert.deepEqual(outcome.playState.player, { x: 75, z: 125 });
  assert.deepEqual(outcome.playState.inventory.map(card => card.id), currentPlayState.inventory.map(card => card.id));
  assert.equal((await target.repository.active())?.keyId, identity.keyId);
});

for (const failure of ["wildz_artifact_verification_failed", "wildz_document_native_custody_required"]) {
  test(`a historical Identity trailer cannot bypass ${failure}`, async () => {
    const target = setup();
    const original = await target.repository.bootstrap();
    const identity = await createReceizIdentityKeyFile({ owner: { uid: "trailer-identity", username: "trailer_keeper" } });
    const sealedPng = withWildzPngPayloadChunk(BASE_PNG, "receiz.proof_bundle", "document-proof-fixture");
    const codec = createWildzArtifactCodec({ identityRepository: target.repository, commerceVaultReader: { inspect: async () => null },
      documentOpener: async () => { throw new Error(failure); } });
    await assert.rejects(restoreWildzArtifactForSurface({ ...target, codec, surface: "card-vault",
      bytes: appendReceizIdentityArtifactTrailerToPng(sealedPng, identity.keyFile), mimeType: "image/png", confirmCardOnly: false }), /wildz_restore_/);
    assert.equal((await target.repository.active())?.keyId, original.keyId);
    assert.equal(target.database.dump().identities.length, 1);
  });
}

function setup() {
  const database = createMemoryWildzContinuityDatabase();
  const repository = createWildzIdentityRepository({ database });
  const codec = createWildzArtifactCodec({ identityRepository: repository, commerceVaultReader: { inspect: async () => null } });
  return { database, repository, codec };
}

for (const shape of ["wide", "deep"] as const) {
  test(`a signed Receiz account with ${shape} non-Wildz history still activates and imports its verified cards`, async () => {
    const target = setup();
    const card = sealCollectedCard({ formId: "mintcub-1", ownerReceizId: "external_history", encounterId: `external-${shape}`, capturedAt: "2025-01-01T12:00:00.000Z" });
    let history: unknown = Array.from({ length: 10_001 }, (_, index) => ({ eventId: `receiz-event-${index}` }));
    if (shape === "deep") {
      history = { eventId: "nested-receiz-event" };
      for (let index = 0; index < 20; index += 1) history = { predecessor: history };
    }
    const identity = await createReceizIdentityKeyFile({
      issuedAt: "2025-01-01T12:00:00.000Z",
      owner: { uid: "external-history", username: "external_history" },
      portableState: { snapshot: { schema: "receiz.account.state.v3", actionLedger: history, cards: [card] } }
    });
    const bytes = appendReceizIdentityArtifactTrailerToPng(BASE_PNG, identity.keyFile);
    const outcome = await restoreWildzArtifactForSurface({ ...target, surface: "genesis", bytes, mimeType: "image/png", confirmCardOnly: false });
    assert.equal(outcome.session.actorId, "external_history");
    assert.equal(outcome.session.portableStateStatus, "verified");
    assert.deepEqual(outcome.verifiedAssetIds, [card.id]);
    assert.deepEqual(outcome.playState.inventory.map(asset => asset.id), [card.id]);
  });
}

for (const invalidProof of ["wrong-digest", "malformed-signature", "malformed-digest"] as const) {
test(`a Receiz Seal with ${invalidProof} still fails without changing saved gameplay`, async () => {
  const target = setup();
  const original = await target.repository.bootstrap();
  const playState = { ...createOwnerBoundInitialPlayState(original.actorId), worldMastery: 37 };
  await saveWildzRestoredPlayState({ ...target, session: original, playState });
  const identity = await createReceizIdentityKeyFile({ owner: { uid: "invalid-external", username: "invalid_external" }, portableState: { snapshot: { profile: {} } } });
  if (invalidProof === "malformed-signature") identity.keyFile.portableState!.proof!.signatureB64u = "!";
  else identity.keyFile.portableState!.proof!.digestSha256Hex = invalidProof === "malformed-digest" ? "0" : "0".repeat(64);
  await assert.rejects(restoreWildzArtifactForSurface({ ...target, surface: "card-vault",
    bytes: new TextEncoder().encode(JSON.stringify(identity.keyFile)), mimeType: "application/json",
    confirmCardOnly: false, carryCurrentVault: true, currentPlayState: playState }), /wildz_restore_portable_signature_invalid/);
  assert.equal((await target.repository.active())?.keyId, original.keyId);
  assert.equal((await loadWildzRestoredOwnerState({ ...target, session: original }))?.playState.worldMastery, 37);
});
}

test("a bound photo survives cold reopen, an older seal and a plain Receiz login resume the later owner's ledger",async()=>{
  const {generateIdentityBoundWildzCharacter}=await import("../src/features/identity/wildz-genesis");
  const {createWildsPlayerVault}=await import("../src/features/play/wilds-player-vault");
  const {embedPortableVaultInPng}=await import("../src/features/play/card-export");
  const {createWildzIdentityBoundPlayerVault}=await import("../src/lib/receiz/wildz-identity-vault-binding");
  const {avatarKey}=await import("../src/features/wardrobe/appearance");
  const target=setup();
  const identity=await createReceizIdentityKeyFile({owner:{uid:"returning",username:"returning"}});
  const session=(await target.repository.prepare(identity.keyFile)).session;
  const character=generateIdentityBoundWildzCharacter(session);
  const state=createOwnerBoundInitialPlayState(session.actorId,session.createdAt);
  const activity=(uPulse:number)=>[{id:"travel",title:"Moving",detail:"Walking",authority:"local" as const,kind:"activity" as const,uPulse}];
  const avatar="data:image/png;base64,"+Buffer.from(BASE_PNG).toString("base64");
  const player=createWildsPlayerVault({playerId:session.actorId,character,exportedAt:"2030-01-01T00:00:00Z",
    playState:{...state,player:{x:1,z:2},actionHistory:activity(10)},personalEvents:[],receipts:[],
    settings:{avatarStyle:null,movementMode:"walk",audio:{}},canonicalCursor:{worldId:"wilds:global:v3",revision:0,eventId:null},
    appearance:{keyId:session.keyId,characterDigest:character.digest,avatar,selection:{},originals:[]}});
  const bytes=await createWildzIdentityBoundPlayerVault({keyFile:identity.keyFile,
    vaultBytes:embedPortableVaultInPng(BASE_PNG,player.playState.inventory,player)});
  const login=(bytes:Uint8Array,currentPlayState?:typeof state)=>restoreWildzArtifactForSurface({...target,
    surface:"card-vault",mimeType:"image/png",confirmCardOnly:false,bytes,carryCurrentVault:true,currentPlayState});
  const first=await login(bytes);
  assert.equal(await target.database.read("meta",avatarKey(session.keyId)),avatar);
  const advanced={...first.playState,player:{x:80,z:125},actionHistory:activity(20)};
  await saveWildzRestoredPlayState({...target,session,playState:advanced,player:{...first.playerContinuity,
    settings:{...first.playerContinuity.settings,movementMode:"run"}}});
  const older=await login(bytes);
  assert.deepEqual(older.playState.player,advanced.player);
  assert.equal(older.playerContinuity.settings.movementMode,"run");
  const other=await createReceizIdentityKeyFile({owner:{uid:"second",username:"second"}});
  const otherSession=await target.repository.prepare(other.keyFile);
  await target.database.transaction(["identities","meta"],"readwrite",tx=>target.repository.writePrepared(tx,otherSession,true));
  const plain=await login(appendReceizIdentityArtifactTrailerToPng(BASE_PNG,identity.keyFile),
    {...createOwnerBoundInitialPlayState("second"),actionHistory:activity(100)});
  assert.deepEqual(plain.playState.player,advanced.player);
  assert.equal(plain.playerContinuity.settings.movementMode,"run");
  const newer=createWildsPlayerVault({playerId:session.actorId,character,exportedAt:"2024-01-01T00:00:00Z",
    playState:{...advanced,player:{x:275,z:520},actionHistory:activity(30)},personalEvents:[],receipts:[],
    settings:player.settings,canonicalCursor:player.canonicalCursor,
    appearance:{...player.appearance!,avatar:null}});
  const offline=await createWildzIdentityBoundPlayerVault({keyFile:identity.keyFile,
    vaultBytes:embedPortableVaultInPng(BASE_PNG,newer.playState.inventory,newer)});
  const now=await login(offline,plain.playState);
  assert.deepEqual(now.playState.player,newer.playState.player);
  assert.equal(await target.database.read("meta",avatarKey(session.keyId)),"");
  assert.deepEqual((await login(bytes,now.playState)).playState.player,newer.playState.player);
  assert.deepEqual((await loadWildzRestoredOwnerState({...target,session}))?.playState.player,newer.playState.player);
  assert.equal(await target.database.read("meta",avatarKey(session.keyId)),"");
});

test("Profile login with an undated legacy action history cannot rewind a durable same-owner game",async()=>{
  const target=setup();
  const {createWildsPlayerVault}=await import("../src/features/play/wilds-player-vault");
  const original=createOwnerBoundInitialPlayState("timeless","2026-06-14T12:00:00.000Z");
  const player=createWildsPlayerVault({playerId:"timeless",exportedAt:"2030-01-01T00:00:00Z",
    playState:{...original,worldMastery:3},settings:{avatarStyle:null,movementMode:"walk",audio:{}},
    personalEvents:[],receipts:[],canonicalCursor:{worldId:"wilds:global:v3",revision:0,eventId:null}});
  const identity=await createReceizIdentityKeyFile({owner:{uid:"legacy",username:"timeless"},
    portableState:{snapshot:{schema:"receiz.app.portable_bundle.v1",objects:[player]}}});
  const login=()=>restoreWildzArtifactForSurface({...target,surface:"card-vault",confirmCardOnly:false,
    bytes:new TextEncoder().encode(JSON.stringify(identity.keyFile)),mimeType:"application/json",carryCurrentVault:true});
  const opened=await login();
  const progressed={...opened.playState,worldMastery:29,player:{x:800,z:500}};
  await saveWildzRestoredPlayState({...target,session:opened.session,playState:progressed});
  const replay=await login();
  assert.equal(replay.playState.worldMastery,29);
  assert.deepEqual(replay.playState.player,progressed.player);
});

test("an undated same-owner seal advances a proven companion without rewinding the explorer or returning an absent card", async () => {
  const { createWildsPlayerVault } = await import("../src/features/play/wilds-player-vault");
  const { embedPortableVaultInPng } = await import("../src/features/play/card-export");
  const { createWildzIdentityBoundPlayerVault } = await import("../src/lib/receiz/wildz-identity-vault-binding");
  const { isLivingCardAsset } = await import("../src/features/play/living-card-types");
  const { appendLivingCardHistory } = await import("../src/features/play/living-card-proof");
  const { encodeBoundPlayer } = await import("../src/lib/receiz/wildz-bound-player");
  const { resumeBoundWildzPlayer } = await import("../src/features/identity/wildz-resume-player");
  const target = setup();
  const playerId = "older_trail";
  const { keyFile } = await createReceizIdentityKeyFile({ owner: { uid: "trail", username: playerId } });
  const local = createOwnerBoundInitialPlayState(playerId, "2026-10-06T00:00:00.000Z");
  const companion = local.inventory[0]!;
  assert.ok(isLivingCardAsset(companion));
  const trained = appendLivingCardHistory({ asset: companion, event: {
    eventId: "trail:condition", rulesetVersion: "wildz.progression.v1", occurredAt: "2026-10-06T00:00:01.000Z",
    source: { mode: "training", activityId: "trail:training", actorId: playerId, authority: "local" }, evidence: {},
    effects: [{ kind: "condition", delta: { assetId: companion.id, lifeBefore: "alive", lifeAfter: "alive", fatigueDelta: 10,
      injuriesAdded: [], xp: { stewardship: 12 }, mastery: {}, upgradeIdsAdded: [], receiptDigestsAdded: [] } }]
  } });
  const absent = sealCollectedCard({ formId:"mintcub-1", ownerReceizId:playerId, encounterId:"old:absent",
    capturedAt:"2026-10-06T00:00:00.000Z" });
  const vault = (earlier: boolean) => createWildsPlayerVault({
    playerId, exportedAt:earlier ? "2030-01-01T00:00:00.000Z" : "2026-10-06T00:00:02.000Z",
    playState:{ ...local, actionHistory:[], inventory:earlier ? [companion] : [trained,absent],
      worldMastery:earlier ? 20 : 1, beans:earlier ? 5 : 95, player:earlier ? {x:48,z:82} : {x:1,z:2} },
    settings:{avatarStyle:null,movementMode:earlier ? "run" : "walk",audio:{}},personalEvents:[],receipts:[],
    canonicalCursor:{worldId:"wilds:global:v3",revision:0,eventId:null}
  });
  const open = async (player: ReturnType<typeof vault>) => restoreWildzArtifactForSurface({
    ...target, surface:"card-vault", confirmCardOnly:false, carryCurrentVault:true, mimeType:"image/png",
    bytes: await createWildzIdentityBoundPlayerVault({keyFile,vaultBytes:embedPortableVaultInPng(BASE_PNG,player.playState.inventory,player)})
  });
  const before = vault(true), after = vault(false);
  const held = await open(before);
  const delivery = { playerId, ...JSON.parse(await encodeBoundPlayer(after,keyFile)) };
  const synced = await resumeBoundWildzPlayer({...held,restoreEpoch:1},delivery,async()=>keyFile);
  assert.ok(synced);
  const imported = await open(after);
  const replay = await open(before);
  const cold = await loadWildzRestoredOwnerState({...target,session:replay.session});
  assert.ok(cold);
  for(const state of [synced.playState, imported.playState, replay.playState, cold.playState]) {
    assert.deepEqual(state.player, held.playState.player);
    assert.equal(state.worldMastery,20);
    assert.equal(state.beans,5);
    assert.deepEqual(state.inventory.map(card=>card.proof.digest),[trained.proof.digest]);
    assert.equal(state.adventureConditions[companion.id]?.xp.stewardship,12);
  }
  assert.equal(cold.settings.movementMode,"run");
  assert.equal(await resumeBoundWildzPlayer(synced,delivery,async()=>keyFile),null);
});

test("an Identity Record carries a stationary keeper's signed upload across replay and cold reopen", async () => {
  const { createWildsPlayerVault } = await import("../src/features/play/wilds-player-vault");
  const { embedPortableVaultInPng } = await import("../src/features/play/card-export");
  const { createWildzIdentityBoundPlayerVault } = await import("../src/lib/receiz/wildz-identity-vault-binding");
  const { recordWildzUploadOwnershipClaims } = await import("../src/lib/receiz/wildz-upload-ownership");
  const { canOperateWildzCrewCard } = await import("../src/lib/receiz/wildz-artifact-codec");
  const { sha256PortableBasis } = await import("../src/features/play/portable-card");
  const target = setup();
  const playerId = "stationary_keeper", exportedAt = "2026-10-06T00:00:00.000Z";
  const { keyFile } = await createReceizIdentityKeyFile({owner:{uid:"stationary",username:playerId}});
  const local = createOwnerBoundInitialPlayState(playerId,exportedAt);
  const card = sealCollectedCard({formId:"mintcub-1",ownerReceizId:"earlier_keeper",encounterId:"stationary",capturedAt:exportedAt});
  const open = async (receipts: {eventId:string;digest:string;ownershipClaim:unknown}[]) => {
    const inventory = receipts.length ? [...local.inventory,card] : local.inventory;
    const player = createWildsPlayerVault({playerId,exportedAt,playState:{...local,inventory},
      settings:{avatarStyle:null,movementMode:"walk",audio:{}},personalEvents:[],receipts,
      canonicalCursor:{worldId:"wilds:global:v3",revision:0,eventId:null}});
    return restoreWildzArtifactForSurface({...target,surface:"genesis",confirmCardOnly:false,carryCurrentVault:true,
      bytes:await createWildzIdentityBoundPlayerVault({keyFile,vaultBytes:embedPortableVaultInPng(BASE_PNG,inventory,player)}),
      mimeType:"image/png"});
  };
  const before = await open([]);
  const [claim] = await recordWildzUploadOwnershipClaims({database:setup().database,session:before.session,keyFile,
    assets:[card],sourceBytes:BASE_PNG,attemptId:"stationary",kaiUPulse:"123000001",uploadedAt:exportedAt});
  const receipt = (ownershipClaim: unknown) => {
    const digest = sha256PortableBasis(canonicalPortableCardJson(ownershipClaim));
    return {eventId:"upload:"+digest.slice(7),digest,ownershipClaim};
  };
  const invalid = await open([receipt({...claim,claim:{...claim.claim,attemptId:"altered"}})]);
  assert.equal(invalid.playState.inventory.some(row=>row.id===card.id),false);
  assert.equal(invalid.playerContinuity.receipts.length,0);
  const next = await open([receipt(claim)]);
  const sourceKey = "wildz:crew-seal-source:v1:" + claim.claim.sourceArtifactSha256;
  assert.equal(await target.database.read("meta",sourceKey),null);
  const admitted = next.playState.inventory.find(row=>row.id===card.id);
  assert.ok(admitted && canOperateWildzCrewCard(admitted,playerId,next.crewCustody));
  await open([]);
  const cold = await loadWildzRestoredOwnerState({...target,session:before.session});
  assert.equal(cold?.playState.inventory.filter(row=>row.id===card.id).length,1);
  assert.deepEqual(cold?.receipts,[receipt(claim)]);
});
