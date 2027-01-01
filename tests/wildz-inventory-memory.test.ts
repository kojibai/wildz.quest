import assert from "node:assert/strict";
import test from "node:test";
import { createOwnerBoundInitialPlayState } from "../src/features/play/game-state";
import { admittedInventoryDiagnostics } from "../src/features/play/admitted-inventory";
import { createStoredWildzPlayState, loadWildzRestoredOwnerState } from "../src/features/identity/wildz-restore";
import { wildzOwnerScope, type WildzIdentitySession } from "../src/lib/receiz/wildz-identity-repository";
import { createMemoryWildzContinuityDatabase } from "./support/memory-wildz-continuity-database";
import { retainWildzInventoryMemory, restoreWildzInventoryMemory, wildzInventoryMemoryKey } from "../src/features/identity/wildz-inventory-memory";

const session: WildzIdentitySession = { schema: "receiz.wildz.identity_session.v1", keyId: "memory-test-key",
  actorId: "memory_keeper", username: "memory_keeper", displayName: "Keeper", portableStateStatus: "verified",
  localAuthority: "verified", remoteStatus: "offline", createdAt: "2026-08-11T12:00:00.000Z" };

async function fixture() {
  const database = createMemoryWildzContinuityDatabase();
  const record = structuredClone(createStoredWildzPlayState(session, createOwnerBoundInitialPlayState(session.actorId, session.createdAt)));
  const scope = wildzOwnerScope(session.keyId, session.actorId);
  await database.transaction(["ownerStates"], "readwrite", tx => tx.put("ownerStates", record, scope));
  return { database, record, scope };
}

test("cold reopening retains the previously verified inventory head without replaying card proofs", async () => {
  const { database, record } = await fixture();
  const first = await loadWildzRestoredOwnerState({ database, session });
  assert.ok(first);
  const before = admittedInventoryDiagnostics().verifierCalls;
  const reopened = await loadWildzRestoredOwnerState({ database, session });
  assert.ok(reopened);
  assert.notEqual(reopened.playState.inventory[0], first.playState.inventory[0], "storage returns fresh objects");
  assert.equal(reopened.playState.inventory[0]!.proof.digest, record.playState.inventory[0]!.proof.digest);
  assert.deepEqual(reopened.playState.player, record.playState.player);
  assert.equal(admittedInventoryDiagnostics().verifierCalls, before, "the authenticated memory head replaces full history replay");
});

test("changed proof bytes under the same claimed head cannot reuse memory", async () => {
  const { database, record, scope } = await fixture();
  await loadWildzRestoredOwnerState({ database, session });
  record.playState.inventory[0]!.manifest.name = "forged unchanged head";
  await database.transaction(["ownerStates"], "readwrite", tx => tx.put("ownerStates", record, scope));
  const before = admittedInventoryDiagnostics().verifierCalls;
  const restored = await loadWildzRestoredOwnerState({ database, session });
  assert.ok(restored);
  assert.ok(admittedInventoryDiagnostics().verifierCalls > before, "changed bytes take canonical admission");
  assert.ok(restored.playState.inventory.every(card => card.manifest.name !== "forged unchanged head"));
});

test("memory is authenticated and bound to the exact owner, device and ordered inventory", async () => {
  const { database, record } = await fixture();
  await loadWildzRestoredOwnerState({ database, session });
  const memory = await database.read<Record<string, unknown>>("meta", wildzInventoryMemoryKey(session));
  assert.ok(memory);
  const other = { ...session, actorId: "another_keeper" };
  await database.transaction(["meta"], "readwrite", tx => tx.put("meta", { ...memory, actorId: other.actorId }, wildzInventoryMemoryKey(other)));
  assert.equal(await restoreWildzInventoryMemory(database, other, structuredClone(record.playState.inventory)), null);
  const otherDevice = createMemoryWildzContinuityDatabase();
  await otherDevice.transaction(["meta"], "readwrite", tx => tx.put("meta", memory, wildzInventoryMemoryKey(session)));
  assert.equal(await restoreWildzInventoryMemory(otherDevice, session, structuredClone(record.playState.inventory)), null);
  await database.transaction(["meta"], "readwrite", tx => tx.put("meta", { ...memory, digest: "0".repeat(64), verified: true }, wildzInventoryMemoryKey(session)));
  assert.equal(await restoreWildzInventoryMemory(database, session, structuredClone(record.playState.inventory)), null);
});

test("unadmitted uploads cannot create a memory and missing keys preserve the full proof fallback", async () => {
  const { database, record } = await fixture();
  await assert.rejects(retainWildzInventoryMemory(database, session, record.playState.inventory), /unadmitted/);
  await loadWildzRestoredOwnerState({ database, session });
  const keys = database.dump().wrappingKeys;
  await database.transaction(["wrappingKeys"], "readwrite", async tx => { for (const [key] of keys) await tx.delete("wrappingKeys", key); });
  const before = admittedInventoryDiagnostics().verifierCalls;
  const restored = await loadWildzRestoredOwnerState({ database, session });
  assert.ok(restored);
  assert.ok(admittedInventoryDiagnostics().verifierCalls > before);
  assert.equal(restored.playState.inventory[0]!.proof.digest, record.playState.inventory[0]!.proof.digest);
  assert.ok(await database.read("ownerStates", wildzOwnerScope(session.keyId, session.actorId)), "the durable source is preserved");
});

test("memory checks freeze all downstream bytes and preserve normal legacy migration", async () => {
  const { database } = await fixture();
  const { sealCollectedCard } = await import("../src/features/play/portable-card");
  const { prepareWildsIncomingInventory } = await import("../src/features/play/wilds-incoming-inventory");
  const { normalizeWildsRuntimePlayState } = await import("../src/features/play/game-state");
  const legacy = sealCollectedCard({ formId: "mintcub-1", ownerReceizId: session.actorId,
    encounterId: "memory-legacy", capturedAt: session.createdAt! });
  const prepared = await prepareWildsIncomingInventory([legacy]);
  await retainWildzInventoryMemory(database, session, prepared);
  const restored = await restoreWildzInventoryMemory(database, session, structuredClone(prepared));
  assert.ok(restored);
  assert.ok(Object.isFrozen(restored[0]!.manifest.stats));
  const normalized = normalizeWildsRuntimePlayState({ ...createOwnerBoundInitialPlayState(session.actorId, session.createdAt),
    inventory: restored, discoveredCardIds: [] }, session.actorId);
  assert.equal(normalized.inventory[0]!.manifest.schema, "receiz.wilds_living_card_manifest.v2");
  assert.equal(normalized.inventory[0]!.id, legacy.id);
});

test("large memories match every ordered card before admitting any copy and leave the durable record intact", async () => {
  const { database } = await fixture();
  const { sealCollectedCard } = await import("../src/features/play/portable-card");
  const { isAdmittedWildsCard, admitLocallySealedWildsInventory } = await import("../src/features/play/admitted-inventory");
  const cards = admitLocallySealedWildsInventory(Array.from({length: 120}, (_, i) => sealCollectedCard({
    formId: "mintcub-1", ownerReceizId: session.actorId, encounterId: "memory-" + i, capturedAt: session.createdAt!
  })));
  await retainWildzInventoryMemory(database, session, cards);
  const before = database.dump();
  const reordered = structuredClone(cards).reverse();
  assert.equal(await restoreWildzInventoryMemory(database, session, reordered), null);
  assert.ok(reordered.every(card => !isAdmittedWildsCard(card)));
  const changed = structuredClone(cards);
  changed[changed.length - 1]!.manifest.name = "changed final card";
  assert.equal(await restoreWildzInventoryMemory(database, session, changed), null);
  assert.ok(changed.every(card => !isAdmittedWildsCard(card)));
  const restored = await restoreWildzInventoryMemory(database, session, structuredClone(cards));
  assert.ok(restored?.every(card => isAdmittedWildsCard(card) && Object.isFrozen(card.manifest.stats)));
  assert.deepEqual(restored, cards);
  assert.deepEqual(database.dump(), before);
});

test("proof freezing handles hidden descendants without invoking getters or admitting non-plain data", async () => {
  const { freezeProofData, isDeeplyFrozenPlainProofData } = await import("../src/features/play/immutable-proof-data");
  const symbol = Symbol("child");
  const hidden = { nested: {} };
  const data = Object.defineProperty({[symbol]: {}}, "hidden", {value: hidden});
  Object.defineProperty(data, "computed", {get() { throw Error("getter executed"); }});
  freezeProofData(data);
  assert.ok(Object.isFrozen(hidden.nested) && Object.isFrozen(data[symbol]));
  assert.equal(isDeeplyFrozenPlainProofData(data), false);
});

test("an upload copy must still match its actual bytes on every head comparison", async () => {
  const { database, record } = await fixture();
  const { readWildzInventoryMemoryHead, matchesWildzInventoryMemoryHead } = await import("../src/features/identity/wildz-inventory-memory");
  await loadWildzRestoredOwnerState({ database, session });
  const head = await readWildzInventoryMemoryHead(database, session);
  assert.ok(head);
  const copy = structuredClone(record.playState.inventory);
  assert.equal(await matchesWildzInventoryMemoryHead(head, copy), true);
  copy[0]!.manifest.name = "different bytes, same claimed proof";
  assert.equal(await matchesWildzInventoryMemoryHead(head, copy), false);
  assert.equal(await matchesWildzInventoryMemoryHead(head, record.playState.inventory), true);
});

test("cooperative restore pins all plain descendants and rejects accessors before hashing", async () => {
  const {database} = await fixture();
  const {pinPlainProofData} = await import("../src/features/play/immutable-proof-data");
  const {isAdmittedWildsCard} = await import("../src/features/play/admitted-inventory");
  const source = await loadWildzRestoredOwnerState({database,session});
  const cards = structuredClone(source!.playState.inventory);
  let reads = 0;
  const name = cards[0]!.manifest.name;
  Object.defineProperty(cards[0]!.manifest,"name",{enumerable:true,get() { reads++; return name; }});
  assert.equal(await restoreWildzInventoryMemory(database,session,cards),null);
  assert.equal(reads,0);
  assert.equal(isAdmittedWildsCard(cards[0]!),false);
  const value = {words:[{nested:"still here"}]};
  assert.equal(pinPlainProofData(value),true);
  assert.ok(Object.isFrozen(value.words[0]) && Object.isFrozen(value.words) && Object.isFrozen(value));
  assert.equal(pinPlainProofData(new Map()),false);
  const cycle: {child?:unknown} = {};
  cycle.child = cycle;
  assert.equal(pinPlainProofData(cycle),false);
});

test("authenticated cold history resumes the exact verified prefix for the next conversation", async () => {
  const { database } = await fixture();
  const { prepareWildsIncomingInventory } = await import("../src/features/play/wilds-incoming-inventory");
  const { verifyCreatureHistoryCooperatively, createCreatureObserverMemoryTurn } = await import("../src/features/play/creature-history");
  const { isLivingCardAsset } = await import("../src/features/play/living-card-types");
  const { appendLivingCardHistory, verifyLivingCard } = await import("../src/features/play/living-card-proof");
  const { readWildzInventoryMemoryHead } = await import("../src/features/identity/wildz-inventory-memory");
  const [original] = await prepareWildsIncomingInventory(createOwnerBoundInitialPlayState(session.actorId,session.createdAt).inventory);
  assert.ok(isLivingCardAsset(original));
  const append = (asset:typeof original,i:number) => {
    const at = new Date(Date.parse(session.createdAt!)+i*60000).toISOString();
    const turn = createCreatureObserverMemoryTurn({
      assetId:asset.id,turnId:"turn:"+i,observedAt:at,ownerActorId:session.actorId,
      userText:"Ready "+i+"?",creatureText:"Right here.",contextDigest:asset.proof.digest,
      previousTurnDigest:asset.manifest.history?.projection.observerMemory?.headDigest ?? null
    });
    return appendLivingCardHistory({asset,event:{
      eventId:"conversation:"+i,rulesetVersion:"wildz.creature-history.v1",occurredAt:at,
      source:{mode:"conversation",authority:"local",actorId:session.actorId,activityId:turn.turnId},
      evidence:{},effects:[{kind:"observer-memory",turn}]
    }});
  };
  let card=original;
  for(let i=1;i<=80;i++) card=append(card,i);
  const admitted = await prepareWildsIncomingInventory([card]);
  await retainWildzInventoryMemory(database, session, admitted);
  const memory=await readWildzInventoryMemoryHead(database,session);
  assert.equal(memory?.coordinates[0],"sha256/binary-carry/v1");
  const [cold]=await restoreWildzInventoryMemory(database,session,structuredClone(admitted)) ?? [];
  assert.ok(isLivingCardAsset(cold));
  const check=await verifyCreatureHistoryCooperatively(cold.manifest.history!,{
    now:()=>assert.fail("a previously verified, authenticated prefix must not replay"),
    yield:async()=>assert.fail("unexpected replay")
  });
  assert.ok(check.ok);
  const next=append(cold,81);
  assert.ok(verifyLivingCard(next).ok);
  assert.deepEqual(next.manifest.history!.events.slice(0,-1),card.manifest.history!.events);
  assert.equal(next.manifest.history!.projection.observerMemory!.turns.length,81);

  const altered=structuredClone(card);
  const first=altered.manifest.history!.events[1]!;
  Object.assign(first,{occurredAt:session.createdAt});
  assert.equal(await restoreWildzInventoryMemory(database,session,[altered]),null);
  assert.equal(verifyLivingCard(altered).ok,false);
  const { admitLocallySealedWildsInventory } = await import("../src/features/play/admitted-inventory");
  await assert.rejects(retainWildzInventoryMemory(database, session, admitLocallySealedWildsInventory([altered])),
    /wildz_inventory_history_invalid/);
  assert.ok(memory);
  const key=wildzInventoryMemoryKey(session);
  await database.transaction(["meta"],"readwrite",tx=>tx.put("meta",{...memory,coordinates:[]},key));
  assert.equal(await restoreWildzInventoryMemory(database,session,structuredClone(admitted)),null);
  assert.equal(await readWildzInventoryMemoryHead(database,session),null);

  // A real pre-checkpoint head still admits its exact inventory. It has
  // no witness of history verification, so the verifier must run once.
  const hmac = database.dump().wrappingKeys[0]![1] as CryptoKey;
  const bytes = new TextEncoder().encode(JSON.stringify([
    memory.schema, memory.verifier, memory.kind, [], memory.keyId, memory.actorId, memory.digest
  ]));
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", hmac, bytes));
  await database.transaction(["meta"], "readwrite", tx => tx.put("meta", { ...memory, coordinates: [], signature }, key));
  const [legacy] = await restoreWildzInventoryMemory(database, session, structuredClone(admitted)) ?? [];
  assert.ok(isLivingCardAsset(legacy));
  let ticks = 0;
  assert.ok((await verifyCreatureHistoryCooperatively(legacy.manifest.history!, {
    now: () => ++ticks, yield: async () => {}
  })).ok);
  assert.ok(ticks > 0);
  assert.deepEqual(legacy, card);
});

test("pinning tracks ancestors across deep evidence and permits shared immutable branches", async () => {
  const { pinPlainProofData, isDeeplyFrozenPlainProofData } = await import("../src/features/play/immutable-proof-data");
  type Branch = { child?: Branch };
  function nested(depth: number) {
    const root: Branch = {};
    let leaf = root;
    while (depth--) leaf = leaf.child = {};
    return { root, leaf };
  }
  for (const depth of [2, 31, 32, 64]) {
    const { root, leaf } = nested(depth);
    Object.defineProperty(leaf, "back", { value: root, enumerable: false });
    assert.equal(pinPlainProofData(root), false);
    assert.equal(isDeeplyFrozenPlainProofData(root), false);
    const branch = nested(depth);
    assert.equal(pinPlainProofData({ first: branch.root, second: branch.root, leaf: branch.leaf }), true);
    assert.ok(Object.isFrozen(branch.leaf));
  }
  assert.equal(pinPlainProofData({ [Symbol("hidden")]: {} }), false);
});

test("unchanged inventory and crew reuse committed memory, missing heads and changed witnesses are written", async () => {
  const database = createMemoryWildzContinuityDatabase();
  const inventory = createOwnerBoundInitialPlayState(session.actorId).inventory;
  const crew = {kind:"crew-custody" as const,coordinates:["first"]};
  await retainWildzInventoryMemory(database,session,inventory);
  await retainWildzInventoryMemory(database,session,inventory,crew);
  let writes = 0;
  const run = database.transaction.bind(database);
  database.transaction = (stores,mode,operation) => {
    if(mode==="readwrite") writes++;
    return run(stores,mode,operation);
  };
  for(let i=0;i<4;i++) {
    await retainWildzInventoryMemory(database,session,[...inventory]);
    await retainWildzInventoryMemory(database,session,[...inventory],crew);
  }
  assert.equal(writes,0);
  await retainWildzInventoryMemory(database,session,inventory,{...crew,coordinates:["second"]});
  assert.equal(writes,1);
  await run(["meta"],"readwrite",tx=>tx.delete("meta",wildzInventoryMemoryKey(session)));
  await retainWildzInventoryMemory(database,session,inventory);
  assert.equal(writes,2);
  assert.ok(await restoreWildzInventoryMemory(database,session,structuredClone(inventory)));
  await assert.rejects(retainWildzInventoryMemory(database,session,structuredClone(inventory)),/unadmitted/);
});

test("sync and export workers reuse a matching held source and fall back only on missing or changed evidence",async()=>{
  const { restoreWorkerInventory, admitWorkerCards } = await import("../src/lib/performance/wildz-worker-inventory");
  const {database}=await fixture();
  const cards=createOwnerBoundInitialPlayState(session.actorId).inventory;
  await retainWildzInventoryMemory(database,session,cards);
  const before=admittedInventoryDiagnostics().verifierCalls;
  const copies=structuredClone(cards);
  await restoreWorkerInventory(session,copies,database);
  admitWorkerCards(copies,"invalid");
  assert.equal(admittedInventoryDiagnostics().verifierCalls,before);
  const unrelated=structuredClone(cards);
  await restoreWorkerInventory({...session,keyId:"different"},unrelated,database);
  admitWorkerCards(unrelated,"invalid");
  assert.equal(admittedInventoryDiagnostics().verifierCalls,before+cards.length);
  const changed=structuredClone(cards);
  changed[0]!.manifest.name += "!";
  await restoreWorkerInventory(session,changed,database);
  assert.throws(()=>admitWorkerCards(changed,"invalid"),/invalid/);
});

test("carried evidence reopens without card replay, stays outside the playable Vault and rejects changed bytes", async () => {
  const { database, record, scope } = await fixture();
  const { saveWildzRestoredPlayState } = await import("../src/features/identity/wildz-restore");
  const { sealCollectedCard, wildsCardVerificationDiagnostics } = await import("../src/features/play/portable-card");
  const { isAdmittedWildsCard } = await import("../src/features/play/admitted-inventory");
  const { pinPlainProofData } = await import("../src/features/play/immutable-proof-data");
  const held = ["one","two"].map(encounterId => sealCollectedCard({formId:"mintcub-1",encounterId,
    ownerReceizId:session.actorId,capturedAt:session.createdAt!}));
  held.forEach(card => pinPlainProofData(card));
  const stored = await saveWildzRestoredPlayState({database,session,playState:{...record.playState,quarantinedInventory:held}});
  const before = wildsCardVerificationDiagnostics();
  const reopened = await loadWildzRestoredOwnerState({database,session});
  assert.deepEqual(reopened?.playState.quarantinedInventory,held);
  assert.deepEqual(reopened?.playState.inventory,stored.inventory);
  assert.ok(reopened?.playState.quarantinedInventory?.every(card=>!isAdmittedWildsCard(card)));
  assert.equal(wildsCardVerificationDiagnostics().executions,before.executions);
  assert.equal(wildsCardVerificationDiagnostics().contentCacheHits,before.contentCacheHits);
  const changed = await database.read<typeof record>("ownerStates",scope);
  assert.ok(changed);
  changed.playState.quarantinedInventory![0]!.manifest.name="forged";
  await database.transaction(["ownerStates"],"readwrite",tx=>tx.put("ownerStates",changed,scope));
  const check = wildsCardVerificationDiagnostics();
  const after = await loadWildzRestoredOwnerState({database,session});
  assert.deepEqual(after?.playState.quarantinedInventory,[held[1]]);
  assert.equal(wildsCardVerificationDiagnostics().executions,check.executions+1);
  assert.equal(wildsCardVerificationDiagnostics().contentCacheHits,check.contentCacheHits);
});

test("normalized travel events reuse the frozen list only while every owner remains eligible", async () => {
  const {normalizeWildsRuntimePlayState} = await import("../src/features/play/game-state");
  const state = createOwnerBoundInitialPlayState(session.actorId, session.createdAt);
  const assetId=state.inventory[0]!.id;
  const first=normalizeWildsRuntimePlayState({...state,pendingTravelGrowthEvents:[{assetId,event:{
    eventId:"active_travel:"+assetId+":3:4",kind:"active_travel",path:"bond",amount:1,occurredAt:session.createdAt!
  }}]},session.actorId);
  assert.equal(first.pendingTravelGrowthEvents.length,1);
  const next=normalizeWildsRuntimePlayState(first,session.actorId);
  assert.equal(next.pendingTravelGrowthEvents,first.pendingTravelGrowthEvents);
  const removed=normalizeWildsRuntimePlayState({...next,inventory:[],discoveredCardIds:[]},session.actorId);
  assert.deepEqual(removed.pendingTravelGrowthEvents,[]);
});

test("carried worker and burrow history requires its exact authenticated owner and never creates custody", async () => {
  const {database,record}=await fixture();
  const {restoreWildzCarriedCards, retainWildzCarriedCards} = await import("../src/features/identity/wildz-inventory-memory");
  const {verifyAndAdmitWildsCard, isAdmittedWildsCard}=await import("../src/features/play/admitted-inventory");
  const {hasVerifiedWildsCard}=await import("../src/features/play/portable-card");
  const original=record.playState.inventory[0]!;
  const rows={creations:{build:{history:[{command:{workerSources:[{card:original}]}}],command:{workerSources:[]}}},
    burrows:{one:{creature:original}}};
  const source={ownedWorldAdditions:rows as unknown as typeof record.playState.ownedWorldAdditions};
  await assert.rejects(retainWildzCarriedCards(database,session,source),/unadmitted/);
  assert.ok(verifyAndAdmitWildsCard(original));
  await retainWildzCarriedCards(database,session,source);
  const copy=structuredClone(source);
  assert.equal(await restoreWildzCarriedCards(database,{...session,actorId:"elsewhere"},copy),false);
  assert.ok(!hasVerifiedWildsCard(copy.ownedWorldAdditions.burrows!.one!.creature));
  assert.equal(await restoreWildzCarriedCards(database,session,copy),true);
  assert.ok(hasVerifiedWildsCard(copy.ownedWorldAdditions.burrows!.one!.creature));
  assert.ok(!isAdmittedWildsCard(copy.ownedWorldAdditions.burrows!.one!.creature));
  const key=wildzInventoryMemoryKey(session,"carried-cards");
  const head=await database.read<Record<string,unknown>>("meta",key);
  assert.ok(head);
  await database.transaction(["meta"],"readwrite",tx=>tx.put("meta",{...head,coordinates:[]},key));
  const forged=structuredClone(source);
  assert.equal(await restoreWildzCarriedCards(database,session,forged),false);
  assert.ok(!hasVerifiedWildsCard(forged.ownedWorldAdditions.burrows!.one!.creature));
});

test("only a dense frozen sequence of admitted cards can share its index and pending travel eligibility",async()=>{
  const {isPinnedWildsInventory,retainAdmittedWildsInventory}=await import("../src/features/play/admitted-inventory");
  const {normalizeWildsRuntimePlayState}=await import("../src/features/play/game-state");
  const state=createOwnerBoundInitialPlayState(session.actorId,session.createdAt);
  const inventory=retainAdmittedWildsInventory(state.inventory.slice());
  assert.equal(isPinnedWildsInventory(inventory),false);
  Object.freeze(inventory);
  assert.equal(isPinnedWildsInventory(inventory),true);
  const copy=structuredClone(inventory);
  Object.freeze(copy);
  assert.equal(isPinnedWildsInventory(copy),false);
  const sparse=inventory.slice();
  delete sparse[0];
  Object.freeze(sparse);
  assert.equal(isPinnedWildsInventory(retainAdmittedWildsInventory(sparse)),false);
  const assetId=inventory[0]!.id;
  const pendingTravelGrowthEvents=Array.from({length:876},(_,i)=>({assetId,event:{
    eventId:"active_travel:"+assetId+":"+i+":0",kind:"active_travel" as const,path:"bond" as const,
    amount:1,occurredAt:session.createdAt!
  }}));
  const normalized=normalizeWildsRuntimePlayState({...state,inventory,pendingTravelGrowthEvents},session.actorId);
  assert.equal(normalized.pendingTravelGrowthEvents.length,876);
  assert.equal(normalizeWildsRuntimePlayState(normalized,session.actorId).pendingTravelGrowthEvents,normalized.pendingTravelGrowthEvents);
  const removed=normalizeWildsRuntimePlayState({...normalized,inventory:retainAdmittedWildsInventory(inventory.slice(1))},session.actorId);
  assert.equal(removed.pendingTravelGrowthEvents.length,0);
  assert.equal(normalized.pendingTravelGrowthEvents.length,876);
});
