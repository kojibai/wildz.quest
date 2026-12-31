import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import { createReceizClient, createReceizIdIdentity, type ReceizPublicStoreSignedPublish } from "@receiz/sdk";
import { GET as getPlayerState, POST as postPlayerState } from "../app/api/wilds/player-state/route";
import { createOwnerBoundInitialPlayState } from "../src/features/play/game-state";
import { createWildsPlayerVault, mergeWildsRemotePlayerPlayState, type WildsPlayerVaultPayload } from "../src/features/play/wilds-player-vault";
import { sealCollectedCard } from "../src/features/play/portable-card";
import { emptyAdventureCondition } from "../src/features/play/adventure/card-condition";
import { adventureConditionToHearttree } from "../src/features/play/hearttree/card-capability";
import { appendLivingCardHistory } from "../src/features/play/living-card-proof";
import { isLivingCardAsset } from "../src/features/play/living-card-types";
import { mergePlayerContinuity } from "../src/features/identity/wildz-restore";
import { createReceizCommerceAdapter } from "../src/lib/receiz/adapter";
import { createWildzReceizIdProofSession, packWildzProofSession, WILDZ_PROOF_SESSION_COOKIE } from "../src/lib/receiz/wildz-proof-session";
import { signWildzPlayerStatePublication, type WildzPlayerStatePublication } from "../src/lib/receiz/wildz-player-state-signing";
import {
  convergeWildzPlayerState,
  findWildzPlayerStateRecord,
  loadWildzPlayerState,
  publishWildzPlayerState,
  WILDZ_PLAYER_STATE_SCHEMA,
  type WildzPlayerStateRecord
} from "../src/lib/receiz/wildz-player-state-sync";

function vault(playerId: string, exportedAt: string, input: { beans: number; achievements: string[]; actionId?: string }) {
  const playState = {
    ...createOwnerBoundInitialPlayState(playerId, "2026-08-26T00:00:00.000Z"),
    actionHistory: [{ id: input.actionId ?? "local:test", kind: "activity" as const, title: "Travel", detail: "Player action", authority: "local" as const, uPulse: Date.parse(exportedAt) }],
    beans: input.beans,
    achievements: input.achievements
  };
  return createWildsPlayerVault({
    playerId,
    exportedAt,
    playState,
    character: null,
    settings: { avatarStyle: null, movementMode: "walk", audio: {}, cardOrder: "rarity" },
    personalEvents: [],
    canonicalCursor: { worldId: "wilds:global:v3", revision: 0, eventId: null },
    receipts: []
  });
}

test("same Receiz ID browsers converge additive source history while newest source supplies live state", () => {
  const first = vault("wildz", "2026-08-26T01:00:00.000Z", { beans: 4, achievements: ["first-browser"] });
  const current: WildzPlayerStateRecord = {
    schema: WILDZ_PLAYER_STATE_SCHEMA,
    playerId: "wildz",
    revision: 1,
    updatedAt: first.exportedAt,
    sourceDigest: first.payloadDigest,
    previousSourceDigest: null,
    player: first
  };
  const second = vault("wildz", "2026-08-26T01:01:00.000Z", { beans: 9, achievements: ["second-browser"] });
  const converged = convergeWildzPlayerState({
    actorId: "wildz",
    current,
    incoming: second,
    now: "2026-08-26T01:01:01.000Z"
  });

  assert.equal(converged.schema, WILDZ_PLAYER_STATE_SCHEMA);
  assert.equal(converged.revision, 2);
  assert.equal(converged.previousSourceDigest, first.payloadDigest);
  assert.equal(converged.player.playState.beans, 9);
  assert.deepEqual(new Set(converged.player.playState.achievements), new Set(["first-browser", "second-browser"]));
  assert.equal(findWildzPlayerStateRecord({ data: { state: converged } })?.sourceDigest, converged.sourceDigest);
});

test("a projection for another identity cannot enter the source chain", () => {
  assert.throws(() => convergeWildzPlayerState({
    actorId: "wildz",
    current: null,
    incoming: vault("another", "2026-08-26T01:00:00.000Z", { beans: 1, achievements: [] }),
    now: "2026-08-26T01:00:01.000Z"
  }), /wildz_player_state_source_invalid/);
});

test("player-state route requires the verified Receiz actor and never accepts a client owner override", async () => {
  const source = await import("node:fs/promises").then((fs) => fs.readFile("app/api/wilds/player-state/route.ts", "utf8"));
  assert.match(source, /resolveWildsMultiplayerActor\(request, undefined/);
  assert.doesNotMatch(source, /guestId|playerId\s*[:=]\s*body/);
  assert.match(source, /publishWildzPlayerState\(request, actor, body\.player\)/);
});

test("the SDK publisher wraps a legacy Vault without exposing its history through public lookup", async (t) => {
  const previous = process.env.RECEIZ_OAUTH_STATE_SECRET;
  process.env.RECEIZ_OAUTH_STATE_SECRET = "disposable fixture secret for transport tests";
  t.after(() => {
    if (previous === undefined) delete process.env.RECEIZ_OAUTH_STATE_SECRET;
    else process.env.RECEIZ_OAUTH_STATE_SECRET = previous;
  });
  const player = vault("wildz", "2026-08-26T02:00:00.000Z", { beans: 9, achievements: ["private-discovery"] });
  const wireHead = (value: unknown) => JSON.parse(JSON.stringify(value));
  const legacy = wireHead(convergeWildzPlayerState({ actorId: "wildz", current: null, incoming: player, now: player.exportedAt }));
  let published: Record<string, unknown> = { data: legacy };
  let writes = 0;
  let unavailable = false;
  const connect = () => createReceizCommerceAdapter({
    baseUrl: "https://registry.example",
    fetchImpl: async (input, init) => {
      const request = new Request(input, init);
      if (unavailable) return Response.json({ ok: false, error: "unavailable" }, { status: 503 });
      if (new URL(request.url).pathname === "/api/public-proof/registry/feed") {
        const feed = await request.json() as { records: Array<Record<string, unknown>> };
        published = feed.records[0]!;
        writes++;
        return Response.json({ ok: true });
      }
      assert.equal(new URL(request.url).pathname, "/api/public-proof/by-url");
      return Response.json({ ok: true, record: published });
    }
  });
  const request = new NextRequest("https://wildz.quest/api/wilds/player-state");
  const actor = { playerId: "wildz", handle: "wildz", receizActorId: "wildz", practice: false };
  assert.deepEqual(await loadWildzPlayerState(request, actor, connect()), legacy);
  const receipt = await publishWildzPlayerState(request, actor, player, connect());
  assert.deepEqual(receipt, legacy, "transport migration retains the exact revision and carried source");
  assert.deepEqual(Object.keys(published.data as object).sort(), ["ciphertext", "nonce", "schema", "tag"]);
  assert.deepEqual(published.record, {});
  assert.doesNotMatch(JSON.stringify(published), /private-discovery|actionHistory|proofDigest|inventory/);
  assert.deepEqual(await loadWildzPlayerState(request, actor, connect()), legacy, "a fresh gateway instance reopens the same state");
  await publishWildzPlayerState(request, actor, player, connect());
  assert.equal(writes, 1);
  await assert.rejects(loadWildzPlayerState(request, { ...actor, playerId: "another" }, connect()), /transport_invalid/);
  unavailable = true;
  await assert.rejects(publishWildzPlayerState(request, actor, player, connect()), /unavailable/);
  assert.equal(writes, 1);
  assert.equal(player.payloadDigest, legacy.sourceDigest);
});

test("a verified Identity Seal publishes the same encrypted player source through the signed SDK route", async (t) => {
  const secret = "test-only disposable signed delivery context";
  const baseUrl = "https://registry.example";
  for (const [name, value] of Object.entries({ RECEIZ_OAUTH_STATE_SECRET: secret, RECEIZ_BASE_URL: baseUrl })) {
    const previous = process.env[name];
    process.env[name] = value;
    t.after(() => { if (previous === undefined) delete process.env[name]; else process.env[name] = previous; });
  }
  const identity = await createReceizIdIdentity({ username: "wildz", displayName: "Wildz test", deviceName: "Test" });
  const session = createWildzReceizIdProofSession({ keyId: identity.keyFile.keyId, username: "wildz", displayName: null }, secret);
  let writes = 0;
  let stored: unknown = null;
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const upstream = new Request(input, init);
    if (upstream.url.startsWith(baseUrl + "/api/public-proof/by-url?")) return Response.json({ ok: true, record: stored });
    assert.equal(upstream.url, baseUrl + "/api/public-proof/registry/feed");
    assert.equal(upstream.headers.get("authorization"), null);
    const body = await upstream.json() as ReceizPublicStoreSignedPublish;
    const proof = body.identityProof;
    assert.ok(await createReceizClient().identity.verifyLoginProof({
      keyFile: identity.keyFile, challengeB64Url: proof.challengeB64Url, signatureB64Url: proof.signatureB64Url
    }));
    assert.doesNotMatch(JSON.stringify(body), /private-discovery|actionHistory|privateKeyPkcs8/);
    stored = body.feed.records[0];
    writes++;
    return Response.json({ ok: true });
  });
  const post = (data: object) => postPlayerState(new NextRequest("https://wildz.quest/api/wilds/player-state", {
    method: "POST",
    headers: {
      cookie: `${WILDZ_PROOF_SESSION_COOKIE}=${packWildzProofSession(session, secret)}`,
      "content-type": "application/json",
      "x-wildz-player-state-response": "receipt",
      "x-wildz-player-state-proof": "1"
    },
    body: JSON.stringify(data)
  }));
  const player = vault("wildz", "2026-08-26T02:00:00.000Z", { beans: 9, achievements: ["private-discovery"] });
  const first = await post({ player });
  assert.equal(first.status, 202);
  const { publication } = await first.json() as { publication: WildzPlayerStatePublication };
  const signed = await signWildzPlayerStatePublication(publication, "wildz", "https://wildz.quest", identity.keyFile);
  const tampered = { ...signed, feed: { ...signed.feed, records: [] } };
  assert.equal((await post({ signedPublication: tampered })).status, 400);
  assert.equal(writes, 0);
  const committed = await post({ signedPublication: signed });
  assert.equal(committed.status, 200);
  const { receipt } = await committed.json();
  assert.equal(receipt.sourceDigest, player.payloadDigest);
  assert.equal(receipt.revision, 1);
  assert.equal((await post({ signedPublication: signed })).status, 200);
  assert.equal(writes, 1);
  const restored = await loadWildzPlayerState(new NextRequest(publication.sourceUrl), {
    playerId: session.profileHandle, handle: session.profileHandle, receizActorId: session.actorId, practice: false
  });
  assert.deepEqual(restored?.player, JSON.parse(JSON.stringify(player)));
  const signDraft = async (payload: WildsPlayerVaultPayload) => {
    const prepared = await post({ player: payload });
    assert.equal(prepared.status, 202);
    const draft = await prepared.json() as { publication: WildzPlayerStatePublication };
    return signWildzPlayerStatePublication(draft.publication, "wildz", "https://wildz.quest", identity.keyFile);
  };
  const olderDraft = await signDraft(vault("wildz", "2026-08-26T03:00:00.000Z", { beans: 10, achievements: [] }));
  const newerDraft = await signDraft(vault("wildz", "2026-08-26T04:00:00.000Z", { beans: 11, achievements: [] }));
  assert.equal((await post({ signedPublication: newerDraft })).status, 200);
  assert.equal((await post({ signedPublication: olderDraft })).status, 409);
  assert.equal(writes, 2);

  // Browser B has the original key and an older local game. The SDK signs
  // the exact Browser A state even if convergence adds a separate discovery.
  const {encodeBoundPlayer}=await import("../src/lib/receiz/wildz-bound-player");
  const {resumeBoundWildzPlayer}=await import("../src/features/identity/wildz-resume-player");
  const latest=vault("wildz","2026-08-26T05:00:00.000Z",{beans:23,achievements:["newest"]});
  const upload=await encodeBoundPlayer(latest,identity.keyFile);
  assert.doesNotMatch(upload,/privateKeyPkcs8/);
  const preparation=await post(JSON.parse(upload));
  assert.equal(preparation.status,202);
  const packet=await preparation.json();
  const publicationProof=await signWildzPlayerStatePublication(packet.publication,"wildz","https://wildz.quest",identity.keyFile);
  assert.equal((await post({signedPublication:publicationProof})).status,200);
  const delivered=await loadWildzPlayerState(new NextRequest(publication.sourceUrl),{
    playerId:session.profileHandle, handle:session.profileHandle, receizActorId:session.actorId,practice:false
  });
  assert.ok(delivered?.binding);
  const loginRead=await getPlayerState(new NextRequest("https://wildz.quest/api/wilds/player-state",{
    headers:{cookie:`${WILDZ_PROOF_SESSION_COOKIE}=${packWildzProofSession(session,secret)}`,"x-wildz-player-state-response":"resume"}
  }));
  assert.equal(loginRead.status,200);
  const loginSave=await loginRead.json();
  const {readWildzLoginSave:readRows}=await import("../src/features/identity/wildz-resume-player");
  const streamed=await readRows(new AbortController().signal,async (_url,options)=>{
    const headers=new Headers(options?.headers);
    headers.set("cookie", `${WILDZ_PROOF_SESSION_COOKIE}=${packWildzProofSession(session,secret)}`);
    const result=await getPlayerState(new NextRequest("https://wildz.quest/api/wilds/player-state",{headers}));
    assert.equal(result.headers.get("content-type"),"application/x-ndjson");
    return result;
  },player.playState);
  assert.deepEqual(streamed,loginSave.record);
  assert.equal(loginSave.record.player.payloadDigest,latest.payloadDigest);
  assert.equal(loginSave.record.boundPlayer,undefined);
  assert.equal(loginSave.record.binding.playerPayloadDigest,latest.payloadDigest);
  assert.equal(delivered.binding.playerPayloadDigest,latest.payloadDigest);
  assert.ok(delivered.player.playState.achievements.includes("private-discovery"));
  const source={session:{schema:"receiz.wildz.identity_session.v1" as const,keyId:identity.keyFile.keyId,actorId:"wildz",username:"wildz",
    displayName:null,portableStateStatus:"missing" as const,localAuthority:"verified" as const,remoteStatus:"connected" as const},
    playState:player.playState,playerContinuity:player,character:null,restoreEpoch:5};
  const key=async()=>identity.keyFile;
  const {prepareWildzLoginRecovery:prepareLogin}=await import("../src/features/identity/wildz-resume-player");
  const empty={...source,playState:null,playerContinuity:null};
  const firstLogin=await prepareLogin(empty,streamed,key);
  assert.ok(firstLogin);
  const recovered=firstLogin(empty);
  assert.equal(recovered?.playState.beans,23);
  assert.deepEqual(recovered?.playState.player,latest.playState.player);
  assert.deepEqual(recovered?.playState.inventory.map(card=>card.id),latest.playState.inventory.map(card=>card.id));
  assert.equal(firstLogin(source),null);
  assert.equal(firstLogin({...empty,restoreEpoch:6}),null);
  assert.equal(await prepareLogin(empty,{...loginSave.record,binding:undefined},key),null);
  const pendingLogin=await prepareLogin(source,loginSave.record,key);
  assert.ok(pendingLogin);
  assert.equal(pendingLogin({...source,playState:{...source.playState}})?.playState.beans,23);
  assert.equal(pendingLogin({...source,playState:{...source.playState,beans:55}})?.playState.beans ?? 55,55);
  const position = {x:172,z:86};
  const moving = pendingLogin({...source,playState:{...source.playState,player:position}});
  assert.ok(moving);
  assert.deepEqual(moving.playState.player,position);
  assert.equal(moving.playState.beans,23);
  assert.ok(moving.playState.achievements.includes("newest"));
  assert.equal(pendingLogin({...source,playState:{...source.playState,player:position,inventory:[]}}),null);
  const resumed=await resumeBoundWildzPlayer(source,loginSave.record,key);
  assert.ok(resumed);
  assert.equal(resumed.playState.beans,23);
  assert.deepEqual(new Set(resumed.playState.achievements),new Set(["private-discovery","newest"]));
  assert.equal(await resumeBoundWildzPlayer(resumed,delivered,key),null);
  assert.equal(await resumeBoundWildzPlayer(source,{...delivered,binding:undefined},key),null);
  assert.equal(await resumeBoundWildzPlayer(source,{...delivered,binding:{...delivered.binding,keyId:"other"}},key),null);
  await assert.rejects(resumeBoundWildzPlayer(source,{...delivered,boundPlayer:player},key),/binding_invalid/);
  await assert.rejects(resumeBoundWildzPlayer(source,{...delivered,binding:{...delivered.binding,signatureB64Url:"AA"}},key));

  // An explicit standalone upload need not move the player or advance travel.
  const { createMemoryWildzContinuityDatabase } = await import("./support/memory-wildz-continuity-database");
  const { recordWildzUploadOwnershipClaims, assertFreshWildzUpload } = await import("../src/lib/receiz/wildz-upload-ownership");
  const { sealCollectedCard, sha256PortableBasis, canonicalPortableCardJson } = await import("../src/features/play/portable-card");
  const { canOperateWildzCrewCard, wildzCrewOwnershipWitnesses } = await import("../src/lib/receiz/wildz-artifact-codec");
  const card = sealCollectedCard({formId:"mintcub-1",ownerReceizId:"another_player",encounterId:"fresh-restore",capturedAt:latest.exportedAt});
  const sourceBytes = new Uint8Array([7,8,9]);
  const [ownershipClaim] = await recordWildzUploadOwnershipClaims({database:createMemoryWildzContinuityDatabase(),
    session:source.session,keyFile:identity.keyFile,assets:[card],sourceBytes,attemptId:"without-walking",
    kaiUPulse:"123000001",uploadedAt:latest.exportedAt});
  const digest = sha256PortableBasis(canonicalPortableCardJson(ownershipClaim));
  const {schema: _schema,payloadDigest: _digest,...original} = latest;
  void _schema; void _digest;
  const extended = createWildsPlayerVault({...original,playState:{...latest.playState,inventory:[...latest.playState.inventory,card]},
    receipts:[{eventId:"upload:"+digest.slice(7),digest,ownershipClaim}]});
  const prepared = await post(JSON.parse(await encodeBoundPlayer(extended,identity.keyFile)));
  assert.equal(prepared.status,202);
  const proof = await signWildzPlayerStatePublication((await prepared.json()).publication,"wildz","https://wildz.quest",identity.keyFile);
  assert.equal((await post({signedPublication:proof})).status,200);
  const read = async () => (await (await getPlayerState(new NextRequest("https://wildz.quest/api/wilds/player-state",{
    headers:{cookie:`${WILDZ_PROOF_SESSION_COOKIE}=${packWildzProofSession(session,secret)}`,"x-wildz-player-state-response":"resume"}
  }))).json()).record;
  const update = await read();
  assert.equal(update.player.payloadDigest,extended.payloadDigest);
  const fresh = createMemoryWildzContinuityDatabase();
  const { prepareWildzLoginRecovery,readWildzLoginSave } = await import("../src/features/identity/wildz-resume-player");
  const signal = new AbortController().signal;
  await assert.rejects(readWildzLoginSave(signal,async()=>new Response(null,{status:503})),/unavailable/);
  assert.equal(await prepareWildzLoginRecovery(resumed,update,key,fresh,()=>false),null);
  await assertFreshWildzUpload(fresh,"another_player",[card],sourceBytes);
  const apply = await prepareWildzLoginRecovery(resumed,update,key,fresh);
  assert.ok(apply);
  const walking = {...resumed,playState:{...resumed.playState,player:{x:901,z:-23},beans:31}};
  assert.equal(apply({...walking,restoreEpoch:999}),null);
  assert.equal(apply({...walking,session:{...walking.session,keyId:"switched"}}),null);
  const caughtUp = apply(walking);
  assert.ok(caughtUp);
  assert.equal(caughtUp.playState.beans,31);
  assert.deepEqual(caughtUp.playState.player,walking.playState.player);
  const acquired = caughtUp.playState.inventory.find(item=>item.id===card.id);
  assert.ok(acquired && canOperateWildzCrewCard(acquired,"wildz",caughtUp.crewCustody));
  assert.deepEqual(wildzCrewOwnershipWitnesses(caughtUp.crewCustody,caughtUp.playState.inventory),[]);
  assert.equal(caughtUp.playerContinuity.receipts.length,1);
  assert.equal(apply(caughtUp),null);
  const released = apply({...walking,playState:{...walking.playState,transferredFamilyIds:[card.manifest.familyId]}});
  assert.ok(released && !released.playState.inventory.some(row=>row.id===card.id));
  assert.equal(released.playerContinuity.receipts.length,1);
  await assert.rejects(assertFreshWildzUpload(fresh,"another_player",[card],sourceBytes),/card_transferred/);
  assert.equal(await resumeBoundWildzPlayer(caughtUp,update,key),null);
  assert.equal((await read()).player.payloadDigest,extended.payloadDigest);
});

test("an admitted collection update preserves local position without remounting the world", async () => {
  const source = await import("node:fs/promises").then((fs) => fs.readFile("src/features/play/PlayCampaign.tsx", "utf8"));
  assert.match(source, /admittedSourceStateRef\.current === initialState/);
  assert.match(source, /admitWildsForwardPosition\(initialState, current\)/);
  assert.doesNotMatch(source, /key=\{[^}]*sourceDigest/);
});

test("the settled shell sends player-state requests only to publish a local mutation", async () => {
  const source = await import("node:fs/promises").then(fs => fs.readFile("src/features/shell/WildzApp.tsx", "utf8"));
  const requests = [...source.matchAll(/fetch\("\/api\/wilds\/player-state",\s*\{\s*(?:method:\s*"([^"]+)")?/g)];
  assert.deepEqual(requests.map(request => request[1] ?? "GET"), ["POST"]);
});


test("a delayed publication keeps gameplay time so a later action can still become current", () => {
  const older = vault("wildz", "2026-08-26T01:00:00.000Z", { beans: 4, achievements: ["older"] });
  const published = convergeWildzPlayerState({ actorId: "wildz", current: null, incoming: older, now: "2026-08-26T02:00:00.000Z" });
  const later = vault("wildz", "2026-08-26T01:30:00.000Z", { beans: 9, achievements: ["later"] });
  const converged = convergeWildzPlayerState({ actorId: "wildz", current: published, incoming: later, now: "2026-08-26T02:01:00.000Z" });
  assert.equal(converged.player.playState.beans, 9);
  assert.equal(converged.player.exportedAt, later.exportedAt);
  assert.equal(converged.updatedAt, "2026-08-26T02:01:00.000Z");
  assert.deepEqual(new Set(converged.player.playState.achievements), new Set(["older", "later"]));
});


test("replaying an already merged older save does not create another revision", () => {
  const older = vault("wildz", "2026-08-26T01:00:00.000Z", { beans: 4, achievements: ["older"] });
  const later = vault("wildz", "2026-08-26T01:30:00.000Z", { beans: 9, achievements: ["later"] });
  const first = convergeWildzPlayerState({ actorId: "wildz", current: null, incoming: later, now: "2026-08-26T02:00:00.000Z" });
  const merged = convergeWildzPlayerState({ actorId: "wildz", current: first, incoming: older, now: "2026-08-26T02:01:00.000Z" });
  const retried = convergeWildzPlayerState({ actorId: "wildz", current: merged, incoming: older, now: "2026-08-26T02:02:00.000Z" });
  assert.equal(retried, merged);
});

test("later export time cannot overrule an older player Kai ledger", () => {
  const latest = vault("wildz", "2026-08-26T02:00:00.000Z", { beans: 9, achievements: [] });
  const current = convergeWildzPlayerState({ actorId: "wildz", current: null, incoming: latest, now: latest.exportedAt });
  const { schema: _schema, payloadDigest: _digest, ...basis } = latest;
  void _schema; void _digest;
  const stale = createWildsPlayerVault({ ...basis, exportedAt: "2026-08-27T02:00:00.000Z", playState: { ...latest.playState, beans: 1, actionHistory: latest.playState.actionHistory.map(entry => ({ ...entry, uPulse: entry.uPulse - 1 })) } });
  const result = convergeWildzPlayerState({ actorId: "wildz", current, incoming: stale, now: stale.exportedAt });
  assert.equal(result.player.playState.beans, 9);
  assert.equal(result.player.exportedAt, latest.exportedAt);
});

for (const remotePulse of [99, 100]) {
  test(`a remote card at ledger ${remotePulse} converges without rewinding local ledger 100`, () => {
    const local = createOwnerBoundInitialPlayState("converging", "2026-10-06T00:00:00.000Z");
    const travel = { id: "travel", kind: "activity" as const, title: "Travel", detail: "Moving", authority: "local" as const, uPulse: 100 };
    local.actionHistory = [travel]; local.player = { x: 11, z: 12 }; local.energy = 55;
    const companionId = local.inventory[0]!.id;
    const condition = { ...emptyAdventureCondition(companionId), fatigue: 27, xp: { stewardship: 9 } };
    local.adventureConditions = { ...local.adventureConditions, [companionId]: condition };
    const card = sealCollectedCard({ formId: "mintcub-1", ownerReceizId: "converging", encounterId: `remote:${remotePulse}`, capturedAt: "2026-10-06T00:00:00.000Z" });
    const restored = { ...local, inventory: [...local.inventory, card], adventureConditions: { [companionId]: emptyAdventureCondition(companionId) }, player: { x: -11, z: -12 }, energy: 25, actionHistory: [{ ...travel, uPulse: remotePulse }], achievements: ["remote-discovery"] };
    const merged = mergeWildsRemotePlayerPlayState({ local, restored, actorId: "converging" });
    assert.ok(merged.inventory.some(asset => asset.id === card.id));
    assert.deepEqual(merged.player, { x: 11, z: 12 });
    assert.equal(merged.energy, 55);
    assert.equal(merged.actionHistory.at(-1)?.uPulse, 100);
    assert.ok(merged.achievements.includes("remote-discovery"));
    assert.deepEqual(merged.adventureConditions[companionId], condition);
    assert.deepEqual(merged.hearttreeConditions[companionId], adventureConditionToHearttree(condition));
  });
}

test("a strictly newer remote ledger advances movement while retaining locally collected cards", () => {
  const local = createOwnerBoundInitialPlayState("converging", "2026-10-06T00:00:00.000Z");
  const travel = { id: "travel", kind: "activity" as const, title: "Travel", detail: "Moving", authority: "local" as const, uPulse: 100 };
  const card = sealCollectedCard({ formId: "mintcub-1", ownerReceizId: "converging", encounterId: "local:newer-ledger", capturedAt: "2026-10-06T00:00:00.000Z" });
  local.inventory = [...local.inventory, card];
  local.actionHistory = [travel]; local.player = { x: 11, z: 12 }; local.energy = 55;
  const restored = { ...local, inventory: local.inventory.filter(asset => asset.id !== card.id), player: { x: -11, z: -12 }, energy: 25, actionHistory: [{ ...travel, uPulse: 101 }] };
  const merged = mergeWildsRemotePlayerPlayState({ local, restored, actorId: "converging" });
  assert.ok(merged.inventory.some(asset => asset.id === card.id));
  assert.deepEqual(merged.player, { x: -11, z: -12 });
  assert.equal(merged.energy, 25);
  assert.equal(merged.actionHistory.at(-1)?.uPulse, 101);
});

test("an older player ledger with an advanced sealed companion head adopts that head's condition", () => {
  const local = createOwnerBoundInitialPlayState("converging", "2026-10-06T00:00:00.000Z");
  const companion = local.inventory[0]!;
  assert.ok(isLivingCardAsset(companion));
  local.adventureConditions = { [companion.id]: { ...emptyAdventureCondition(companion.id), fatigue: 27, xp: { stewardship: 9 } } };
  const advanced = appendLivingCardHistory({ asset: companion, event: {
    eventId: "remote:condition", rulesetVersion: "wildz.progression.v1", occurredAt: "2026-10-06T00:00:01.000Z",
    source: { mode: "training", activityId: "remote:training", actorId: "converging", authority: "local" }, evidence: {},
    effects: [{ kind: "condition", delta: { assetId: companion.id, lifeBefore: "alive", lifeAfter: "alive", fatigueDelta: 10,
      injuriesAdded: [], xp: { stewardship: 12 }, mastery: {}, upgradeIdsAdded: [], receiptDigestsAdded: [] } }]
  } });
  const merged = mergeWildsRemotePlayerPlayState({ local, restored: { ...local, inventory: [advanced] }, actorId: "converging" });
  assert.equal(merged.inventory[0]?.proof.digest, advanced.proof.digest);
  assert.equal(merged.adventureConditions[companion.id]?.fatigue, 10);
  assert.equal(merged.adventureConditions[companion.id]?.xp.stewardship, 12);
});

test("remote continuity retains imported events, receipts and the latest world cursor", () => {
  const remote = vault("converging", "2026-10-06T00:00:00.000Z", { beans: 0, achievements: [] });
  remote.personalEvents = [{ eventId: "cloud:event", kind: "story", occurredAt: remote.exportedAt }];
  remote.receipts = [{ eventId: "cloud:receipt", digest: `sha256:${"a".repeat(64)}` }];
  const local = { settings: remote.settings, personalEvents: [{ eventId: "imported:event", kind: "story", occurredAt: remote.exportedAt }],
    receipts: [{ eventId: "imported:receipt", digest: `sha256:${"b".repeat(64)}` }],
    canonicalCursor: { worldId: "wilds:global:v3" as const, revision: 12, eventId: "world:12" } };
  const merged = mergePlayerContinuity(local, remote)!;
  assert.deepEqual(merged.personalEvents.map(event => event.eventId), ["imported:event", "cloud:event"]);
  assert.deepEqual(merged.receipts.map(receipt => receipt.eventId), ["imported:receipt", "cloud:receipt"]);
  assert.deepEqual(merged.canonicalCursor, local.canonicalCursor);
  assert.equal(mergePlayerContinuity(local, { ...remote, canonicalCursor: { ...local.canonicalCursor, revision: 13, eventId: "world:13" } })?.canonicalCursor.revision, 13);
});

test("story ledger convergence retains both devices' actions and the latest coalesced travel record", () => {
  const local = createOwnerBoundInitialPlayState("converging", "2026-10-06T00:00:00.000Z");
  const entry = { kind: "activity" as const, title: "Travel", detail: "Newer location", authority: "local" as const };
  local.actionHistory = [{ ...entry, id: "travel", uPulse: 100 }, { ...entry, id: "local:work", uPulse: 95 }];
  const restored = { ...local, actionHistory: [{ ...entry, id: "travel", uPulse: 99, detail: "Older location" }, { ...entry, id: "remote:work", uPulse: 90 }] };
  const merged = mergeWildsRemotePlayerPlayState({ local, restored, actorId: "converging" });
  assert.deepEqual(merged.actionHistory.map(activity => activity.id), ["remote:work", "local:work", "travel"]);
  assert.equal(merged.actionHistory.at(-1)?.detail, "Newer location");
  assert.equal(merged.actionHistory.at(-1)?.uPulse, 100);
});

test("server convergence keeps both devices' story records before a newer state is pulled", () => {
  const first = vault("converging", "2026-10-06T00:00:00.000Z", { beans: 4, achievements: [], actionId: "device:a" });
  const current = convergeWildzPlayerState({ actorId: "converging", current: null, incoming: first, now: first.exportedAt });
  const second = vault("converging", "2026-10-06T00:01:00.000Z", { beans: 9, achievements: [], actionId: "device:b" });
  const converged = convergeWildzPlayerState({ actorId: "converging", current, incoming: second, now: second.exportedAt });
  assert.deepEqual(converged.player.playState.actionHistory.map(entry => entry.id), ["device:a", "device:b"]);
  assert.equal(converged.player.playState.beans, 9);
});

test("an imported malformed activity is filtered before remote history enters runtime state", () => {
  const local = createOwnerBoundInitialPlayState("converging", "2026-10-06T00:00:00.000Z");
  const good = { id: "valid", kind: "activity" as const, title: "Travel", detail: "A recorded journey", authority: "local" as const, uPulse: 100 };
  const restored = { ...local, actionHistory: [good, { ...good, id: undefined, uPulse: NaN }] as unknown as typeof local.actionHistory };
  const merged = mergeWildsRemotePlayerPlayState({ local, restored, actorId: "converging" });
  assert.deepEqual(merged.actionHistory, [{ ...good, constitution: undefined }]);
});

test("oversized saves publish bounded SDK feeds, reject missing parts and restore the exact full vault", async t => {
  const { playerStateUpload } = await import("../src/lib/performance/wildz-player-state-transport");
  const { randomBytes } = await import("node:crypto");
  const secret = "test-only disposable large player state context";
  const origin = "https://wildz.quest";
  const baseUrl = "https://registry.example";
  for (const [name, value] of Object.entries({ RECEIZ_OAUTH_STATE_SECRET: secret, RECEIZ_BASE_URL: baseUrl })) {
    const previous = process.env[name];
    process.env[name] = value;
    t.after(() => { if (previous === undefined) delete process.env[name]; else process.env[name] = previous; });
  }
  const identity = await createReceizIdIdentity({ username: "wildz", displayName: "Wildz test", deviceName: "Test" });
  const session = createWildzReceizIdProofSession({ keyId: identity.keyFile.keyId, username: "wildz", displayName: null }, secret);
  const records = new Map<string, unknown>();
  const sizes: number[] = [];
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(input, init);
    if (req.url.startsWith(baseUrl + "/api/public-proof/by-url?")) {
      return Response.json({ ok: true, record: records.get(new URL(req.url).searchParams.get("url")!) ?? null });
    }
    assert.equal(req.url, baseUrl + "/api/public-proof/registry/feed");
    const json = await req.text();
    sizes.push(Buffer.byteLength(json));
    assert.doesNotMatch(json, /private-media|actionHistory/);
    const signed = JSON.parse(json) as ReceizPublicStoreSignedPublish;
    const proof = signed.identityProof;
    assert.ok(await createReceizClient().identity.verifyLoginProof({
      keyFile: identity.keyFile, challengeB64Url: proof.challengeB64Url, signatureB64Url: proof.signatureB64Url
    }));
    const record = signed.feed.records[0];
    records.set(record.sourceUrl, record);
    return Response.json({ ok: true });
  });
  const post = async (data: object) => {
    const upload = await playerStateUpload(JSON.stringify(data));
    assert.ok(new Blob([upload.body]).size < 4_500_000);
    return postPlayerState(new NextRequest(origin + "/api/wilds/player-state", { method: "POST", headers: {
      cookie: `${WILDZ_PROOF_SESSION_COOKIE}=${packWildzProofSession(session, secret)}`,
      "content-type": upload.contentType, "x-wildz-player-state-proof": "1", "x-wildz-player-state-response": "receipt"
    }, body: upload.body }));
  };
  const seed = vault("wildz", "2026-08-26T02:00:00.000Z", { beans: 9, achievements: ["private-discovery"] });
  const player = createWildsPlayerVault({ playerId: seed.playerId, exportedAt: seed.exportedAt, playState: seed.playState,
    character: seed.character, settings: seed.settings, personalEvents: seed.personalEvents, canonicalCursor: seed.canonicalCursor,
    receipts: [{ eventId: "media:large", digest: "sha256:" + "a".repeat(64), ownershipClaim: {
      media: "private-media".repeat(730_000), bytes: randomBytes(640_000).toString("base64url")
    } }] });
  assert.ok(JSON.stringify(player).length > 8 * 1024 * 1024);
  const { gzipSync } = await import("node:zlib");
  const tooLarge = gzipSync("x".repeat(32 * 1024 * 1024 + 1));
  const rejected = await postPlayerState(new NextRequest(origin + "/api/wilds/player-state", {
    method: "POST", headers: {
      cookie: `${WILDZ_PROOF_SESSION_COOKIE}=${packWildzProofSession(session, secret)}`,
      "content-type": "application/gzip", "x-wildz-player-state-proof": "1"
    }, body: new Blob([new Uint8Array(tooLarge)])
  }));
  assert.equal(rejected.status, 413);
  assert.equal(records.size, 0);
  const prepared = await post({ player });
  assert.equal(prepared.status, 202);
  const { publication, parts } = await prepared.json() as { publication: WildzPlayerStatePublication; parts: WildzPlayerStatePublication[] };
  assert.ok(parts.length >= 2);
  const sign = async (p: WildzPlayerStatePublication) => ({
    signedPublication: await signWildzPlayerStatePublication(p, "wildz", origin, identity.keyFile), part: p.part
  });
  const head = await sign(publication);
  assert.equal((await post(head)).status, 503);
  assert.equal(records.size, 0);
  for (const part of parts) {
    const body = await sign(part);
    assert.equal((await post({ ...body, part: "0".repeat(64) })).status, 400);
    const ack = await post(body);
    assert.deepEqual(await ack.json(), { ok: true, part: part.part });
  }
  const committed = await post(head);
  assert.equal(committed.status, 200);
  assert.equal((await committed.json()).receipt.sourceDigest, player.payloadDigest);
  assert.ok(sizes.every(size => size < 2 * 1024 * 1024));
  const restore = () => loadWildzPlayerState(new NextRequest(publication.sourceUrl), {
    playerId: session.profileHandle, handle: session.profileHandle, receizActorId: session.actorId, practice: false
  });
  assert.deepEqual((await restore())?.player, JSON.parse(JSON.stringify(player)));
  const retained = new Map(records);
  records.clear();
  const { submitWildzPlayerState } = await import("../src/lib/performance/wildz-player-state-transport");
  const large = createWildsPlayerVault({ playerId: seed.playerId, exportedAt: seed.exportedAt, playState: seed.playState, character: seed.character, settings: seed.settings, personalEvents: seed.personalEvents, canonicalCursor: seed.canonicalCursor, receipts: [{ eventId: "media:segmented", digest: "sha256:" + "a".repeat(64),
    ownershipClaim: { media: "x".repeat(33 * 1024 * 1024) + "🪨" } }] });
  const signedParts = new Set<string>();
  const staged: unknown[] = [];
  const receipt = await submitWildzPlayerState(JSON.stringify({ player: large }), async text => {
    const data = JSON.parse(text);
    if (data.segments) staged.push(...data.segments);
    return post(data);
  }, async item => {
    if (item.part) {
      assert.ok(!signedParts.has(item.part));
      signedParts.add(item.part);
    }
    return JSON.stringify(await sign(item));
  }, () => true);
  assert.equal(receipt?.status, 200);
  assert.equal((await receipt!.json()).receipt.sourceDigest, large.payloadDigest);
  assert.ok(staged.length > 32 && signedParts.size < staged.length);
  assert.equal((await post({ segments: staged.slice().reverse() })).ok, false);
  assert.deepEqual((await restore())?.player, JSON.parse(JSON.stringify(large)));
  // The streaming path must go through the same signed reader, including
  // on a later submission that reuses previously committed part references.
  records.clear();
  const { createPlayerRunWriter } = await import("../src/lib/performance/wildz-player-runs");
  const { bindWildzPlayer } = await import("../src/lib/receiz/wildz-bound-player");
  const writer = createPlayerRunWriter();
  const bound = await bindWildzPlayer(player,identity.keyFile);
  let calls=0;
  const deliver = () => submitWildzPlayerState(stage => writer(bound,"fixture",stage), async text => {
    const payload = JSON.parse(text);
    if (payload.run) calls++;
    return post(payload);
  }, async item=>JSON.stringify(await sign(item)),()=>true);
  assert.equal((await deliver())?.status,200);
  assert.ok(calls>1);
  assert.deepEqual((await restore())?.player,JSON.parse(JSON.stringify(player)));
  calls=0;
  assert.equal((await deliver())?.status,200);
  assert.equal(calls,0);
  assert.deepEqual((await restore())?.player,JSON.parse(JSON.stringify(player)));
  records.clear();
  for (const [key, record] of retained) records.set(key, record);
  records.set(parts[0].sourceUrl, records.get(parts[1].sourceUrl));
  await assert.rejects(restore, /part_invalid/);
  assert.ok(findWildzPlayerStateRecord({ ...convergeWildzPlayerState({ actorId: "wildz", incoming: player, current: null, now: player.exportedAt }) }));
});

test("damaged or oversized compressed uploads never reach publication", async () => {
  const { gzipSync } = await import("node:zlib");
  for (const [body, status] of [[new Uint8Array([1, 2]), 400], [gzipSync("x".repeat(8 * 1024 * 1024 + 1)), 413]] as const) {
    const response = await postPlayerState(new NextRequest("https://wildz.quest/api/wilds/player-state", {
      method: "POST", headers: { "content-type": "application/gzip" }, body: new Blob([new Uint8Array(body)])
    }));
    assert.equal(response.status, status);
  }
});
