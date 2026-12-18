import { prepareTestKai } from "./support/prepare-receiz-kai";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import {
  createReceizIdentityKeyFile, createReceizProofAuthorityChallenge, deriveReceizV123ProofAuthorityGrant,
  proofAuthorityChallengeBasisV123, ReceizHttpError, deriveReceizPortableOwnershipContinuity,
  deriveReceizSubjectIdV122, digestReceizCanonicalV122, parseReceizPortableAssetDocument,
  receizBase64UrlDecode, receizBase64UrlEncode, receizKaiNow, serializeReceizIdentityArtifact,
  sha256ReceizBytes, signReceizIdentityLoginProof, type ReceizClient,
} from "@receiz/sdk";
import { createWildsResourceSourceClientV128, createWildsResourceSourceRecoveryStoreV128, openWildsResourceSourceAuthorityV128 } from "../src/lib/receiz/wilds-resource-source-client-v128";
import type { WildzContinuityDatabase } from "../src/lib/storage/wildz-indexed-db";
import { prepareWildsResourceSourcePageV128, type WildsResourceSourceAuthorV128 } from "../src/lib/receiz/wilds-resource-source-v128";
import {canonicalPortableCardJson,sha256PortableBasis} from '../src/features/play/portable-card';
import {queueWildsResourceGameplayV128} from '../src/lib/receiz/wilds-resource-gameplay-store-v128';
import {createWildsResourcePackageExchangeV128} from '../src/lib/receiz/wilds-resource-exchange-v128';
import type {WildsClearancePickupProposalV128} from '../src/lib/receiz/wilds-clearance-admission-v128';
import {paidClearanceTrace} from './support/clearance-source-fixture';
import {decodeWildsResourceEventV128} from '../src/lib/receiz/wilds-resource-event-codec-v128';
import { oversizedWildsGameplayV128, prepareWildsCardOriginReference, prepareWildsGameplayReferenceV128, readWildsResourceReplayEvent } from '../src/lib/receiz/wilds-resource-card-origin-transport-v128';
import { locateWildzMarketSourceOriginalV128 } from '../src/lib/receiz/wildz-market-source-original-locator-v128';
import type { WildsResourceJournalEventV128 } from '../src/lib/receiz/wilds-resource-journal-v128';

await prepareTestKai();

function database(fail = false): WildzContinuityDatabase {
  const records = new Map<string, unknown>();
  return { read: async (_store, key) => structuredClone(records.get(String(key)) ?? null) as never,
    transaction: async (_stores, _mode, operation) => {
      if (fail) throw Error("synthetic storage unavailable");
      return operation({ get: async (_store, key) => structuredClone(records.get(String(key)) ?? null) as never,
        put: async (_store, value, key) => { records.set(String(key), structuredClone(value)); },
        delete: async (_store, key) => { records.delete(String(key)); }, getAll: async () => [] });
    } };
}

async function createFixture(storage = database()) {
  const { keyFile } = await createReceizIdentityKeyFile({ owner: { uid: "resource_client_fixture", username: "alice", displayName: "Synthetic" } });
  const now = receizKaiNow();
  const grant = { schema: "receiz.identity.proof-authority.v123" as const, applicationId: "wildz", keyId: keyFile.keyId, artifactDigest: "a".repeat(64),
    grantedScopes: ["openid", "profile", "receiz:domains.read", "receiz:domains.write", "receiz:record", "receiz:seal", "receiz:subjects.read", "receiz:subjects.write"],
    issuedAtKai: now.pulse - 1, expiresAtKai: now.pulse + 60, nonce: "synthetic", revocationHead: "b".repeat(64), tokenType: "Bearer" as const, expiresIn: 300,
    refreshable: false as const, authority: { grantIsIdentityAuthority: false as const, strongerTruth: "receiz-identity-artifact" as const }, authorityDigest: "c".repeat(64), accessToken: "never-used" };
  const authority = { grant, keyFile, ownerReceizId: "alice.receiz.id", actorSubjectId: `receiz:subject:${"d".repeat(64)}`, actorSubjectHead: "e".repeat(64) };
  const session = { authoritySessionHandle: "synthetic-only", applicationId: "wildz", audience: "wildz", actorSubjectId: authority.actorSubjectId,
    identityKeyId: keyFile.keyId, identityArtifactSha256: grant.artifactDigest, expiresAtKaiUPulse: now.uPulse + 60_000_000 };
  const sealedInputs: { bytes: Uint8Array; idempotencyKey: string }[] = [];
  const sdk = { assets: { createProofObject: async (input: { payload: { bytes: Uint8Array } }, options: { idempotencyKey: string }) => {
    sealedInputs.push({ bytes: new Uint8Array(input.payload.bytes), idempotencyKey: options.idempotencyKey });
    throw Error("synthetic lost seal response");
  } } } as unknown as ReceizClient;
  const store = createWildsResourceSourceRecoveryStoreV128(storage);
  const create = () => createWildsResourceSourceClientV128({ sdk, authority, session: session as never, recoveryStore: store });
  const page = { domainId: "world:wildz:resources:test", registryDigest: "1".repeat(64), reducerDigest: "2".repeat(64), genesisHead: "0".repeat(64), appendId: "collect:one",
    event: { commandId: "collect:one", birth: "hay:one" }, namespace: { members: { "hay:one": true } }, namespaceName: "inventory", namespaceHead: "3".repeat(64), predecessor: null };
  return { create, page, sealedInputs, authority, sdk, session, store, storage };
}

test("lost seal response retries frozen exact source bytes and the same native idempotency key across client recreation", async () => {
  const fixture = await createFixture();
  assert.equal((await fixture.create().publish({ attemptId: "collect:one", page: fixture.page })).status, "pending");
  assert.equal((await fixture.create().publish({ attemptId: "collect:one", page: fixture.page })).status, "pending");
  assert.equal(fixture.sealedInputs.length, 2);
  assert.equal(fixture.sealedInputs[0]!.idempotencyKey, fixture.sealedInputs[1]!.idempotencyKey);
  assert.deepEqual(fixture.sealedInputs[0]!.bytes, fixture.sealedInputs[1]!.bytes);
  assert.equal(new TextDecoder().decode(fixture.sealedInputs[0]!.bytes).includes(fixture.authority.keyFile.crypto.privateKeyPkcs8B64u!), false);
});

test("a large card origin stays beneath the seal limit and reopens with the byte-exact held Original during an outage", async () => {
  const {page,authority}=await createFixture();
  const payload=new Uint8Array(827_517).fill(127);
  const sourceOriginal={schema:"receiz.sealed-artifact-bytes.v124" as const,filename:"creature.receizbundle", mimeType:"application/octet-stream",
    exactBytesB64u:receizBase64UrlEncode(payload),artifactSha256:await sha256ReceizBytes(payload),payloadSha256:"b".repeat(64)};
  const event={schema:"wildz.resource-command.v128",kind:"card-origin",attemptId:"card-origin:large",ownerReceizId:authority.ownerReceizId,
    assetId:"large",card:{id:"large"},sourceOriginal,payloadSha256:"c".repeat(64),provenanceRoot:"wildz:creature:large"} as Extract<WildsResourceJournalEventV128,{kind:"card-origin"}>;
  const initial=await prepareWildsResourceSourcePageV128({authority,page:{...page,event}});
  assert.ok(initial.candidate.proofObject.payload.bytes.byteLength>4_500_000);
  const pages=new Map<string,unknown>();
  const reference=await locateWildzMarketSourceOriginalV128(sourceOriginal,async (value,ref)=>{pages.set(ref.digest,value);});
  const transport=await prepareWildsCardOriginReference(event,reference);
  const compact=await prepareWildsResourceSourcePageV128({authority,page:{...page,event:transport}});
  assert.ok(compact.candidate.proofObject.payload.bytes.byteLength<40_000);
  const coldSdk={publicStore:{restoreLatest:async()=>{throw Error("archive offline");}}} as unknown as ReceizClient;
  assert.deepEqual(await readWildsResourceReplayEvent(coldSdk,transport,{original:sourceOriginal}),event);
  const archiveSdk={publicStore:{restoreLatest:async({url}:{url:string})=>({storeStateRecord:{schema:"wildz.resource-source-page-locator.v128",page:pages.get(url.split("/").at(-1)!)}})}} as unknown as ReceizClient;
  assert.deepEqual(await readWildsResourceReplayEvent(archiveSdk,transport,{custody:null}),event);
  await assert.rejects(readWildsResourceReplayEvent(archiveSdk,{...transport,exactEventDigest:"0".repeat(64)},{custody:null}),/origin_event_digest/);
  await assert.rejects(readWildsResourceReplayEvent(coldSdk,transport,{custody:null}),/archive offline/);
});

test('lost encoded-event seal reply keeps the identical candidate and raw paid trace across client recreation',async()=>{
 const f=await createFixture(),paid=await paidClearanceTrace();
 const event={schema:'wildz.resource-command.v128',kind:'replay',attemptId:'codec:retained-paid',ownerReceizId:'alice.receiz.id',gameplayOwnerId:'explorer',commands:paid.commands};
 const page={...f.page,event};
 assert.equal((await f.create().publish({attemptId:event.attemptId,page})).status,'pending');
 assert.equal((await f.create().publish({attemptId:event.attemptId,page})).status,'pending');
 assert.deepEqual(f.sealedInputs[0].bytes,f.sealedInputs[1].bytes);assert.equal(f.sealedInputs[0].idempotencyKey,f.sealedInputs[1].idempotencyKey);
 const stored=await f.store.read(f.authority.ownerReceizId,event.attemptId);assert.ok(stored);
 const child=JSON.parse(new TextDecoder().decode(receizBase64UrlDecode(stored.preparation.candidate.carrier.segment.exactSegmentBytesB64u)));
 const encoded=JSON.parse(new TextDecoder().decode(receizBase64UrlDecode(child.replay.additions[0].exactEventBytesB64u)));
 assert.equal(encoded.schema,'wildz.resource-event-bytes.v2');assert.deepEqual(await decodeWildsResourceEventV128(encoded),event);
});

test('oversized build replay keeps every Original and exact command across archive and held-only reopen',async()=>{
 const f=await createFixture(),paid=await paidClearanceTrace();
 const bytes=randomBytes(847_740);
 const original={schema:'receiz.sealed-artifact-bytes.v124',filename:'creature-with-history.receizbundle',mimeType:'application/octet-stream',
  exactBytesB64u:receizBase64UrlEncode(bytes),artifactSha256:await sha256ReceizBytes(bytes),payloadSha256:'b'.repeat(64)} as const;
 const last=paid.commands.at(-1);
 assert.ok(last?.kind==='world'&&last.command.type==='creation.construct');
 const event={schema:'wildz.resource-command.v128',kind:'replay',attemptId:'material-replay:build-fixture',ownerReceizId:f.authority.ownerReceizId,
  gameplayOwnerId:'explorer',commands:[...paid.commands.slice(0,2).map(entry=>entry.kind==='world'?{...entry,cardOriginal:original}:entry),
   {...last,workerOriginals:{[last.command.workerSources[0].card.id]:original}}]} as const;
 assert.equal(oversizedWildsGameplayV128(event),true);
 const inline=await prepareWildsResourceSourcePageV128({authority:f.authority,page:{...f.page,event}});
 assert.ok(inline.candidate.proofObject.payload.bytes.byteLength>4_500_000);
 const pages=new Map<string,unknown>();let archives=0,reads=0;
 const wire=await prepareWildsGameplayReferenceV128(event,source=>{
  archives++;
  return locateWildzMarketSourceOriginalV128(source,async (value,ref)=>{pages.set(ref.digest,value);});
 });
 assert.equal(archives,1);
 const page={...f.page,event:wire};
 const compact=await prepareWildsResourceSourcePageV128({authority:f.authority,page});
 assert.ok(compact.candidate.proofObject.payload.bytes.byteLength<500_000);
 const attemptId='material-replay-reference:build-fixture';
 for(let retry=0;retry<2;retry++)assert.equal((await f.create().publish({attemptId,page})).status,'pending');
 assert.deepEqual(f.sealedInputs[0],f.sealedInputs[1]);
 const held=new Map<string,typeof original>();
 const custody={read:async (digest:string)=>held.has(digest)?{artifact:held.get(digest)!,predecessors:[]}:null,
  retain:async (input:{bytes:Uint8Array;filename:string;mimeType:string})=>{
   assert.deepEqual(Buffer.from(input.bytes),bytes);
   assert.equal(input.filename,original.filename);
   assert.equal(input.mimeType,original.mimeType);
   held.set(original.artifactSha256,original);
   return original;
  }};
 const archiveSdk={publicStore:{restoreLatest:async({url}:{url:string})=>{
  reads++;return {storeStateRecord:{schema:'wildz.resource-source-page-locator.v128',page:pages.get(url.split('/').at(-1)!)}};
 }}} as unknown as ReceizClient;
 assert.deepEqual(await readWildsResourceReplayEvent(archiveSdk,wire,{custody}),event);
 assert.equal(reads,pages.size);
 const offlineSdk={publicStore:{restoreLatest:async()=>{throw Error('archive offline');}}} as unknown as ReceizClient;
 assert.deepEqual(await readWildsResourceReplayEvent(offlineSdk,wire,{custody}),event);
 await assert.rejects(readWildsResourceReplayEvent(offlineSdk,{...wire,event:{...wire.event,attemptId:'changed'}},{custody}),/origin_event_digest/);
 const first=pages.keys().next().value!;pages.set(first,{schema:'wildz.market-source-bytes-page.v128',part:'AA'});
 await assert.rejects(readWildsResourceReplayEvent(archiveSdk,wire,{custody:null}),/bytes_page_digest/);
});

test("resource source storage failure prevents all seal and publication writes", async () => {
  const fixture = await createFixture(database(true));
  await assert.rejects(fixture.create().publish({ attemptId: "collect:one", page: fixture.page }), /storage unavailable/);
  assert.equal(fixture.sealedInputs.length, 0);
});

test('a renewed build grant retains the sealed attempt and prepares the same logical append under the active grant',async()=>{
 const fixture=await createFixture(),owner=fixture.authority.ownerReceizId;
 const attemptId='material-replay-reference:creation:construct:retained';
 const page={...fixture.page,appendId:'exact:logical:placement'};
 await fixture.create().publish({attemptId,page});
 const prepared=(await fixture.store.read(owner,attemptId))!;
 const original={schema:'receiz.sealed-artifact-bytes.v124',exactBytesB64u:'eA',artifactSha256:'a'.repeat(64),
  payloadSha256:'b'.repeat(64),filename:'retained-source.receizbundle',mimeType:'application/vnd.receiz.bundle+json'} as const;
 const old=await fixture.store.retainSource(prepared,original);
 let observations=0,seals=0;
 const sdk={sources:{async publishSealedSourceV124(request:{sourceArtifact:typeof original}){
  observations++;assert.deepEqual(request.sourceArtifact,original);
  throw new ReceizHttpError(503,{error:'SERVICE_CAPACITY_UNAVAILABLE'});
 }},assets:{async createProofObject(){seals++;throw Error('controlled_replacement_seal');}}} as unknown as ReceizClient;
 const create=(authority:WildsResourceSourceAuthorV128, revocationHead=authority.replayGrant?.revocationHead)=>createWildsResourceSourceClientV128({sdk,authority,
  session:{...fixture.session,actorSubjectId:authority.actorSubjectId,grantedScopes:authority.grant.grantedScopes,revocationHead} as never,recoveryStore:fixture.store});
 const sameGrant=await create(fixture.authority).publish({attemptId,page});
 assert.equal(sameGrant.status,'pending');
 assert.equal(seals,0);
 const { applicationId, keyId, artifactDigest, grantedScopes: scopes } = fixture.authority.grant;
 const { challenge } = createReceizProofAuthorityChallenge({
  applicationId, artifactDigest, scopes, consentStatementDigest: '9'.repeat(64), ttlPulses: 60,
 });
 const sessionGrant = await deriveReceizV123ProofAuthorityGrant({
  applicationId, keyId, artifactDigest, scopes,
  challenge: proofAuthorityChallengeBasisV123({ challenge, applicationId, artifactDigest, scopes }),
 });
 const authority={...fixture.authority,actorSubjectId:`receiz:subject:${'f'.repeat(64)}`,
  replayGrant:{...sessionGrant.responseBasis,authorityDigest:sessionGrant.authorityDigest}};
 assert.notEqual(authority.replayGrant.authorityDigest, authority.grant.authorityDigest);
 await assert.rejects(create(authority,authority.grant.revocationHead).publish({attemptId,page}),/authority_session_invalid/);
 const outcome=await create(authority).publish({attemptId,page});
 assert.equal(outcome.status,'pending');
 assert.equal(outcome.message,'controlled_replacement_seal');
 assert.equal(observations,2);
 assert.equal(seals,1);
 assert.deepEqual(await fixture.store.read(owner,attemptId),old);
 const alternate=await fixture.store.read(owner,`grant:${authority.replayGrant.authorityDigest}:${attemptId}`);
 assert.ok(alternate);
 const segment=JSON.parse(new TextDecoder().decode(receizBase64UrlDecode(alternate.preparation.candidate.carrier.segment.exactSegmentBytesB64u)));
 assert.equal(segment.sourceAuthority.v123AuthorityDigest,sessionGrant.authorityDigest);
 assert.equal(segment.sourceAuthority.actorSubjectId,authority.actorSubjectId);
 assert.equal(alternate.preparation.replay.head,old.preparation.replay.head);
 assert.deepEqual(alternate.preparation.replay.additions,old.preparation.replay.additions);
 assert.equal(alternate.predecessorArtifact,old.predecessorArtifact);
 assert.notEqual(alternate.idempotencyKey,old.idempotencyKey);
});

test('referenced builds use the existing local replay capture while ordinary source issuance keeps its SDK seal',async()=>{
 const fixture=await createFixture();let captures=0;
 const client=createWildsResourceSourceClientV128({sdk:fixture.sdk,authority:fixture.authority,
  session:fixture.session as never,recoveryStore:fixture.store,sealBuildReplay:async()=>{
   captures++;throw Error('controlled_local_replay_capture');
  }});
 const attemptId='material-replay-reference:creation:construct:exact-capture';
 await assert.rejects(client.publish({attemptId,page:fixture.page}),/controlled_local_replay_capture/);
 assert.equal(fixture.sealedInputs.length,0);
 assert.equal(await fixture.store.read(fixture.authority.ownerReceizId,attemptId),null);
 assert.equal((await client.publish({attemptId:'collect:ordinary',page:fixture.page})).status,'pending');
 assert.equal(captures,1);
 assert.equal(fixture.sealedInputs.length,1);
});

test('clearance pickup fences held identity and gameplay owner before any locator, seal or publication access',async()=>{
 const fixture=await createFixture();let reads=0;
 const exchange=createWildsResourcePackageExchangeV128({sdk:fixture.sdk,database:fixture.storage,authority:fixture.authority,session:fixture.session as never,gameplayOwnerId:'explorer',locator:{read:async()=>{reads++;return null;},publish:async()=>assert.fail('foreign owner cannot publish')}});
 for(const identity of [{ownerReceizId:'bob.receiz.id',gameplayOwnerId:'explorer'},{ownerReceizId:'alice.receiz.id',gameplayOwnerId:'other-player'}]){
  // Deliberately incomplete body: identity fencing must happen even before a
  // caller's candidate can trigger a source read or preparation.
  const proposal={...identity,kaiUPulse:1,command:{commandId:'clearance:foreign-owner'}} as WildsClearancePickupProposalV128;
  const result=await exchange.admitClearancePickup(proposal);
  assert.equal(result.status,'pending');assert.deepEqual(result.members,[]);
  assert.equal(result.reason,'wilds_resource_exchange_clearance_owner_mismatch');
 }
 assert.equal(reads,0);assert.equal(fixture.sealedInputs.length,0);
});

test("changing members on a retained source attempt fails before a second seal", async () => {
  const fixture = await createFixture();
  await fixture.create().publish({ attemptId: "collect:one", page: fixture.page });
  await assert.rejects(fixture.create().publish({ attemptId: "collect:one", page: { ...fixture.page, namespace: { members: { "hay:two": true } } } }), /attempt_conflict/);
  assert.equal(fixture.sealedInputs.length, 1);
});

test('the final gameplay fence runs after durable exact preparation and immediately before source CAS',async()=>{
 const fixture=await createFixture();
 await fixture.create().publish({attemptId:'collect:fenced',page:fixture.page});
 const retained=await fixture.store.read(fixture.authority.ownerReceizId,'collect:fenced');assert.ok(retained);
 // Diagnostic transport fixture only: the published SDK itself owns root
 // admission. This test exercises final fence ordering, never native trust.
 const source={schema:'receiz.sealed-artifact-bytes.v124' as const,exactBytesB64u:'eA',artifactSha256:'1'.repeat(64),payloadSha256:'2'.repeat(64),filename:'fixture.receizbundle',mimeType:'application/vnd.receiz.bundle+json'};
 await fixture.store.retainSource(retained,source);
 const order:string[]=[];
 const sdk={sources:{publishSealedSourceV124:async(request:{sourceArtifact:typeof source})=>{order.push('publish');assert.deepEqual(request.sourceArtifact,source);return {artifactSha256:source.artifactSha256,sourceKind:'replay-segment',status:'published'};}}} as unknown as ReceizClient;
 const create=()=>createWildsResourceSourceClientV128({sdk,authority:fixture.authority,session:fixture.session as never,recoveryStore:fixture.store});
 const rejected=await create().publish({attemptId:'collect:fenced',page:fixture.page,beforeCommit:async()=>{
  order.push('fence');assert.deepEqual((await fixture.store.read(fixture.authority.ownerReceizId,'collect:fenced'))?.sourceArtifact,source);throw Error('player_moved_before_cas');
 }});
 assert.equal(rejected.status,'pending');assert.deepEqual(order,['fence']);
 const accepted=await create().publish({attemptId:'collect:fenced',page:fixture.page,beforeCommit:async()=>{order.push('fence:retry');}});
 assert.equal(accepted.status,'published');assert.deepEqual(order,['fence','fence:retry','publish']);
 assert.equal(fixture.sealedInputs.length,1,'the retained exact Original is reused after the rejected fence');
});

test('observing an unknown or not-yet-published use never starts preparation, storage writes or publication',async()=>{
 const fixture=await createFixture(),owner=fixture.authority.ownerReceizId,attemptId='use:pending';let reads=0;
 await fixture.storage.transaction(['meta'],'readwrite',tx=>tx.put('meta',{event:{schema:'wildz.resource-command.v128',kind:'use',attemptId,ownerReceizId:owner,gameplayOwnerId:'explorer',commands:[{kind:'food.consume',commandId:'eat:pending',itemId:'portion:one',kaiUPulse:1,reserveMicroBreaths:0}],useCommandId:'eat:pending'}},JSON.stringify(['wildz.resource-exchange-attempt.v128',owner,attemptId])));
 const database={...fixture.storage,transaction:async()=>assert.fail('read-only observation cannot persist')} as WildzContinuityDatabase;
 const exchange=createWildsResourcePackageExchangeV128({sdk:fixture.sdk,database,authority:fixture.authority,session:fixture.session as never,gameplayOwnerId:'explorer',locator:{read:async()=>{reads++;return null;},publish:async()=>assert.fail('read-only observation cannot publish')}});
 assert.equal(await exchange.observeUse('use:unknown'),null);assert.equal(reads,0);
 assert.equal(await exchange.observeUse(attemptId),null);assert.equal(reads,1);
 assert.equal(fixture.sealedInputs.length,0);
});

test("a valid different retained candidate cannot be relabeled as the frozen resource request", async () => {
  const fixture = await createFixture();
  await fixture.create().publish({ attemptId: "collect:one", page: fixture.page });
  const altered = await prepareWildsResourceSourcePageV128({ authority: fixture.authority, page: { ...fixture.page, event: { commandId: "collect:one", birth: "hay:other" }, namespace: { members: { "hay:other": true } } } });
  const store = { ...fixture.store, read: async (owner: string, attempt: string) => {
    const retained = await fixture.store.read(owner, attempt);
    return retained && { ...retained, preparation: { ...altered, appendIndex: [...altered.appendIndex] } };
  } };
  const client = createWildsResourceSourceClientV128({ sdk: fixture.sdk, authority: fixture.authority, session: fixture.session as never, recoveryStore: store });
  await assert.rejects(client.publish({ attemptId: "collect:one", page: fixture.page }), /recovery_request_mismatch/);
  assert.equal(fixture.sealedInputs.length, 1);
});

test("matching public identity and device consent reach the genuine SDK actor seal boundary", async () => {
  const fixture = await bootstrapFixture();
  await assert.rejects(openWildsResourceSourceAuthorityV128(fixture.input), /bootstrap seal sentinel/);
  assert.equal(fixture.writes(), 1);
});

test("the actor Subject Source carries exact admitted state under an admissible portable ownership genesis", async () => {
  const { input } = await bootstrapFixture();
  const originalDigest = "1".repeat(64);
  const fields = {
    subjectId: await deriveReceizSubjectIdV122(originalDigest), proofObjectId: "document:actor-proof",
    admittedProofDigest: originalDigest, immutableProofVersion: originalDigest,
    ownerReceizId: "alice.receiz.id", ownerProofDigest: "3".repeat(64), genesisHead: "4".repeat(64),
    registryDigest: "5".repeat(64), reducerDigest: "6".repeat(64),
  };
  const receipt = { schema: "receiz.subject.admission-receipt.v122", ...fields, kai: receizKaiNow().pulse,
    idempotencyIdentityDigest: "7".repeat(64), authority: { receiptIsProofAuthority: false, strongerTruth: "sealed-receiz-proof-object" } };
  const basis = { schema: "receiz.subject.state.v122", ...fields, subjectType: "document", opaqueNamespaces: [], head: fields.genesisHead,
    ownershipHead: "8".repeat(64), admissionReceipt: { ...receipt, receiptDigest: await digestReceizCanonicalV122(receipt) },
    causalParents: [], accessKeyHead: null, replay: { appendCursor: fields.genesisHead, eventCursor: "0" },
    authority: { stateIsProofAuthority: false, strongerTruth: "sealed-receiz-proof-object" } };
  const state = { ...basis, stateDigest: await digestReceizCanonicalV122(basis) };
  const attempts: { key: string; bytes: Uint8Array }[] = [];
  const sdk = {
    assets: { async createProofObject(candidate: { payload: { bytes: Uint8Array } }, options: { idempotencyKey: string }) {
      if (options.idempotencyKey.startsWith("wildz:resource-actor-source:")) {
        const portable = await parseReceizPortableAssetDocument(JSON.parse(new TextDecoder().decode(candidate.payload.bytes)));
        const ownership = await deriveReceizPortableOwnershipContinuity(portable);
        assert.equal(ownership.ownerReceizId, fields.ownerReceizId);
        const carrier = JSON.parse(new TextDecoder().decode(receizBase64UrlDecode(portable.payload.bytesBase64Url)));
        const exactState = JSON.parse(new TextDecoder().decode(receizBase64UrlDecode(carrier.exactSubjectStateBytesB64u)));
        assert.deepEqual(exactState, state);
        const candidateDigest = await digestReceizCanonicalV122(portable);
        assert.equal(options.idempotencyKey, `wildz:resource-actor-source:${state.stateDigest}:${candidateDigest}`);
        attempts.push({ key: options.idempotencyKey, bytes: candidate.payload.bytes });
        throw Error("Subject Source seal sentinel");
      }
      return { artifact: new Blob([new Uint8Array([1])]), artifactSha256: originalDigest };
    } },
    subjects: { admit: async () => ({ ok: true, subjectId: state.subjectId }), state: async () => state },
  } as unknown as ReceizClient;
  await assert.rejects(openWildsResourceSourceAuthorityV128({ ...input, sdk }), /Subject Source seal sentinel/);
  await assert.rejects(openWildsResourceSourceAuthorityV128({ ...input, sdk }), /Subject Source seal sentinel/);
  assert.equal(attempts.length, 2);
  assert.deepEqual(attempts[0], attempts[1]);
});

async function bootstrapFixture() {
  const fixture = await createFixture();
  const passphrase = "synthetic-test-only";
  const { keyFile: safe } = await createReceizIdentityKeyFile({ owner: fixture.authority.keyFile.owner, passphrase });
  const identityArtifact = serializeReceizIdentityArtifact(safe);
  const artifactDigest = await sha256ReceizBytes(new TextEncoder().encode(identityArtifact));
  const challenge = createReceizProofAuthorityChallenge({ applicationId: "wildz", artifactDigest, scopes: fixture.authority.grant.grantedScopes, consentStatementDigest: "1".repeat(64), ttlPulses: 60 });
  const proof = await signReceizIdentityLoginProof({ keyFile: safe, passphrase, challengeText: new TextDecoder().decode(receizBase64UrlDecode(challenge.challengeB64Url)) });
  const grant = { ...fixture.authority.grant, keyId: safe.keyId, artifactDigest, nonce: challenge.challenge.nonce };
  let writes = 0;
  const sdk = { assets: { createProofObject: async () => { writes++; throw Error("bootstrap seal sentinel"); } } } as unknown as ReceizClient;
  return { input: { sdk, keyFile: safe, passphrase, grant, identityArtifact, signedGrantChallenge: { ...challenge.challenge, proof } }, plaintextKey: fixture.authority.keyFile, writes: () => writes };
}

test("resource actor bootstrap rejects a substituted identity Original before any source writes", async () => {
  const fixture = await bootstrapFixture();
  await assert.rejects(openWildsResourceSourceAuthorityV128({ ...fixture.input, identityArtifact: fixture.input.identityArtifact + " " }), /identity_artifact_binding_invalid/);
  assert.equal(fixture.writes(), 0);
});

test("resource actor bootstrap rejects invalid device grant signature before any source writes", async () => {
  const fixture = await bootstrapFixture();
  const challenge = structuredClone(fixture.input.signedGrantChallenge);
  challenge.proof.signatureB64Url = (challenge.proof.signatureB64Url[0]==='A'?'B':'A')+challenge.proof.signatureB64Url.slice(1);
  await assert.rejects(openWildsResourceSourceAuthorityV128({ ...fixture.input, signedGrantChallenge: challenge }), /identity_challenge_invalid/);
  assert.equal(fixture.writes(), 0);
});

test("resource actor bootstrap never transports a plaintext private recovery key", async () => {
  const fixture = await bootstrapFixture();
  const identityArtifact = serializeReceizIdentityArtifact(fixture.plaintextKey);
  const grant = { ...fixture.input.grant, keyId: fixture.plaintextKey.keyId, artifactDigest: await sha256ReceizBytes(new TextEncoder().encode(identityArtifact)) };
  const signedGrantChallenge = { ...fixture.input.signedGrantChallenge, proof: { ...fixture.input.signedGrantChallenge.proof, keyId: fixture.plaintextKey.keyId } };
  await assert.rejects(openWildsResourceSourceAuthorityV128({ ...fixture.input, keyFile: fixture.plaintextKey, identityArtifact, grant, signedGrantChallenge }), /identity_private_key_forbidden/);
  assert.equal(fixture.writes(), 0);
});

test('explicit market qualification freezes a replay-only accepted resource trace without assigning a recipient',async()=>{
 const fixture=await createFixture(),owner=fixture.authority.ownerReceizId;const attempted:Uint8Array[]=[];
 const sdk={assets:{createProofObject:async(input:{payload:{bytes:Uint8Array}})=>{attempted.push(new Uint8Array(input.payload.bytes));throw Error('qualification source seal sentinel');}}} as unknown as ReceizClient;
 const exchange=createWildsResourcePackageExchangeV128({sdk,database:fixture.storage,authority:fixture.authority,session:fixture.session as never,gameplayOwnerId:'explorer',locator:{read:async()=>null,publish:async()=>assert.fail('no root seal yet')}});
 await assert.rejects(exchange.qualifyGameplay({attemptId:'market:qualify'}),/publication_pending/);
 const retained=await fixture.storage.read<{event:{kind:string;ownerReceizId:string;recipientHandle?:string;commands:unknown[]}}>('meta',JSON.stringify(['wildz.resource-exchange-attempt.v128',owner,`market:qualify:trace:${sha256PortableBasis(canonicalPortableCardJson({owner:'explorer',commands:[]})).slice(7)}`]));
 assert.equal(retained?.event.kind,'replay');assert.equal(retained?.event.recipientHandle,undefined);assert.equal(retained?.event.ownerReceizId,owner);
 await assert.rejects(exchange.qualifyGameplay({attemptId:'market:qualify'}),/publication_pending/);assert.deepEqual(attempted[0],attempted[1]);
});

test('a stale legacy build on first resource replay is retired only before seal preparation', async () => {
 const paid = await paidClearanceTrace(), prior = paid.commands.at(-1)!;
 if (prior.kind !== 'world' || prior.command.type !== 'creation.construct') throw Error('creation_fixture');
 const command = { kind: 'world', kaiUPulse: prior.kaiUPulse, command: { ...prior.command, workerSources: [] } } as const;
 const attemptId = `material-replay:${command.command.commandId}`;
 const fixture = await createFixture(), owner = fixture.authority.ownerReceizId;
 let locatorReads=0;
 const exchange = createWildsResourcePackageExchangeV128({ sdk: fixture.sdk, database: fixture.storage,
  authority: fixture.authority, session: fixture.session as never, gameplayOwnerId: 'explorer',
  locator: { read: async () => {locatorReads++;return null;}, publish: async () => assert.fail('stale build must never publish') } });
 const reject = () => exchange.admitMaterialCommand({ attemptId, command }, async () => assert.fail('stale build must never prepare'));
 const preparedKey = JSON.stringify(['wildz.resource-source-attempt.v128', owner, attemptId]);
 await fixture.storage.transaction(['meta'], 'readwrite', tx => tx.put('meta', { heldPreparation: true }, preparedKey));
 await assert.rejects(reject(), /creation_world_source_stale/);
 assert.deepEqual(await fixture.storage.read('meta', preparedKey), { heldPreparation: true });
 assert.equal(locatorReads,1,'the exact current read is reused by the append');
 await fixture.storage.transaction(['meta'], 'readwrite', tx => tx.delete('meta', preparedKey));
 assert.deepEqual(await reject(), { kind: 'rejected', commandId: command.command.commandId });
 assert.deepEqual(await reject(), { kind: 'rejected', commandId: command.command.commandId });
 const exchangeKey = JSON.stringify(['wildz.resource-exchange-attempt.v128', owner, attemptId]);
 assert.ok(await fixture.storage.read('meta', exchangeKey), 'retain the exact failed request for continuity');
 assert.equal(fixture.sealedInputs.length, 0);
});


test('stable market selection binds new retained gameplay to a new exact replay attempt',async()=>{
 const fixture=await createFixture(),attempted:Uint8Array[]=[];
 const sdk={assets:{createProofObject:async(value:{payload:{bytes:Uint8Array}})=>{attempted.push(new Uint8Array(value.payload.bytes));throw Error('source qualification sentinel');}}} as unknown as ReceizClient;
 const exchange=createWildsResourcePackageExchangeV128({sdk,database:fixture.storage,authority:fixture.authority,session:fixture.session as never,gameplayOwnerId:'explorer',locator:{read:async()=>null,publish:async()=>assert.fail('no qualified seal yet')}});
 await assert.rejects(exchange.qualifyGameplay({attemptId:'market:selection'}),/publication_pending/);
 await queueWildsResourceGameplayV128({database:fixture.storage,ownerReceizId:fixture.authority.ownerReceizId,gameplayOwnerId:'explorer',command:{kind:'food.consume',commandId:'consume:new',itemId:'unknown:portion',kaiUPulse:1,reserveMicroBreaths:0}});
 // Invalid current history cannot reuse the earlier empty accepted intent.
 await assert.rejects(exchange.qualifyGameplay({attemptId:'market:selection'}),/missing-item/);
 assert.equal(attempted.length,1);
});

test('over-limit source and downstream custody fail before source CAS while retaining exact retry Original',async()=>{
 const {assertWildsResourceSourceRequestCapacityV128}=await import('../src/lib/receiz/wilds-resource-source-archive-v128');
 const fixture=await createFixture();await fixture.create().publish({attemptId:'collect:capacity',page:fixture.page});
 const retained=await fixture.store.read(fixture.authority.ownerReceizId,'collect:capacity');assert.ok(retained);
 const source={schema:'receiz.sealed-artifact-bytes.v124' as const,exactBytesB64u:'eA',artifactSha256:'1'.repeat(64),payloadSha256:'2'.repeat(64),filename:'fixture.receizbundle',mimeType:'application/vnd.receiz.bundle+json'};
 await fixture.store.retainSource(retained,source);let writes=0;
 const sdk={sources:{publishSealedSourceV124:async()=>{writes++;assert.fail('over-limit capacity must precede source CAS');}}} as unknown as ReceizClient;
 const create=()=>createWildsResourceSourceClientV128({sdk,authority:fixture.authority,session:fixture.session as never,recoveryStore:fixture.store});
 for(const mode of ['source','custody'] as const){
  const result=await create().publish({attemptId:'collect:capacity',page:fixture.page,beforeCommit:async actual=>{
   assert.deepEqual(actual,source);await assertWildsResourceSourceRequestCapacityV128({applicationId:'wildz',authoritySessionHandle:fixture.session.authoritySessionHandle,sourceArtifact:mode==='source'?{...source,exactBytesB64u:'A'.repeat(2_000_000)}:source},new Uint8Array(mode==='custody'?2_000_000:1));
  }});
  assert.equal(result.status,'pending');assert.match(result.message!,new RegExp(`${mode}_request_too_large`));
 }
 assert.equal(writes,0);assert.equal(fixture.sealedInputs.length,1);assert.deepEqual((await fixture.store.read(fixture.authority.ownerReceizId,'collect:capacity'))?.sourceArtifact,source);
});
