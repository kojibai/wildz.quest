import assert from "node:assert/strict";
import { test } from "node:test";
import { applyWildsInput, createOwnerBoundInitialPlayState, type PlayState } from "../src/features/play/game-state";
import { admitLocallySealedWildsInventory } from "../src/features/play/admitted-inventory";
import { admitLegacyCard } from "../src/features/play/living-card-proof";
import { sealCollectedCard, wildsCardVerificationDiagnostics } from "../src/features/play/portable-card";
import { createWildzDurableSaveProcessor, type WildzDurableSaveInput, type WildzDurableSaveMessage, type WildzDurableSaveReply } from "../src/lib/performance/wildz-durable-save-projection";
import { createWildzDurablePlayStateSaver } from "../src/lib/performance/wildz-durable-save";
import { createMemoryWildzContinuityDatabase } from "./support/memory-wildz-continuity-database";
import { loadWildzRestoredOwnerState } from "../src/features/identity/wildz-restore";
import { createWildsNourishmentState, gatherWildsNourishment, wildsNourishmentPlantsForTile, wildsNourishmentSourceAt } from "../src/features/play/wilds-nourishment";
import type { WildzIdentitySession } from "../src/lib/receiz/wildz-identity-repository";

const session: WildzIdentitySession = { schema: "receiz.wildz.identity_session.v1", keyId: "worker-save-key", actorId: "worker_saver", username: "worker_saver", displayName: "Worker Saver", portableStateStatus: "verified", localAuthority: "verified", remoteStatus: "offline" };
const initial = () => createOwnerBoundInitialPlayState(session.actorId);
function fakeWorker() {
  const messages: WildzDurableSaveMessage[] = [];
  let terminated = false;
  const worker = {
    onmessage: null as ((event: MessageEvent<WildzDurableSaveReply>) => void) | null,
    onerror: null as ((event: ErrorEvent) => void) | null,
    onmessageerror: null as ((event: MessageEvent) => void) | null,
    postMessage(message: WildzDurableSaveMessage) { messages.push(structuredClone(message)); },
    terminate() { terminated = true; }
  };
  return { worker, messages, terminated: () => terminated, reply: (reply: WildzDurableSaveReply) => worker.onmessage?.({ data: structuredClone(reply) } as MessageEvent<WildzDurableSaveReply>) };
}
const message = (id: string, state: PlayState): WildzDurableSaveMessage => ({ id, input: { session, playState: state }, inventoryVersion: id });

test("durable save worker waits for the exact commit and reuses immutable cards after finite food consumption", async () => {
  const database = createMemoryWildzContinuityDatabase(), process = createWildzDurableSaveProcessor(database), fake = fakeWorker();
  let id = 0, fallbackCount = 0;
  const saver = createWildzDurablePlayStateSaver({ createWorker: () => fake.worker, createId: () => `save:${++id}` });
  const fallback = async () => { fallbackCount++; return initial(); };
  const plant = wildsNourishmentPlantsForTile(3, 3)[0]!;
  const gathered = gatherWildsNourishment({ state: createWildsNourishmentState(session.actorId), ownerReceizId: session.actorId, sourceId: plant.sourceId, expectedSourceHead: wildsNourishmentSourceAt(plant, undefined, 100).head, kaiUPulse: 100, player: plant.position, spaceId: "wildz.space.outer.v1" });
  assert.ok(gathered.ok); if (!gathered.ok) return;
  const full = { ...initial(), playerNourishment: gathered.state, energy: 50 };
  let completed = false;
  const first = saver.save({ session, playState: full }, fallback).then(value => { completed = true; return value; });
  await Promise.resolve(); assert.equal(completed, false); assert.equal(fake.messages.length, 1);
  await assert.rejects(saver.save({ session, playState: full }, fallback), /save_busy/);
  const firstReply = await process(fake.messages[0]!);
  assert.equal(completed, false); fake.reply(firstReply);
  assert.equal((await first).inventory, full.inventory);
  const eaten = applyWildsInput(full, { type: "eat-food", ownerReceizId: session.actorId, itemId: gathered.item.itemId, kaiUPulse: 101 });
  const before = wildsCardVerificationDiagnostics().executions;
  const second = saver.save({ session, playState: eaten }, fallback);
  const secondMessage = fake.messages[1]!;
  assert.equal(secondMessage.reuseInventory, true);
  assert.deepEqual(secondMessage.input.playState.inventory, []);
  const secondReply = await process(secondMessage);
  assert.equal(secondReply.includesInventory, false); fake.reply(secondReply);
  const saved = await second;
  assert.equal(saved.inventory, eaten.inventory);
  assert.equal(wildsCardVerificationDiagnostics().executions, before);
  assert.equal(fallbackCount, 0);
  const stale = saver.save({ session, playState: full }, fallback);
  fake.reply(await process(fake.messages[2]!));
  assert.equal((await stale).playerNourishment?.items[gathered.item.itemId]?.consumedKaiUPulse, 101);
  const restored = await loadWildzRestoredOwnerState({ database, session });
  assert.equal(restored?.playState.playerNourishment?.items[gathered.item.itemId]?.consumedKaiUPulse, 101);
  assert.deepEqual(restored?.playState.actionHistory, saved.actionHistory);
  saver.close();
});

test("worker inventory deltas verify new proof bodies and reject cache version changes or forged reuse bodies", async () => {
  const database = createMemoryWildzContinuityDatabase(), process = createWildzDurableSaveProcessor(database);
  const state = initial();
  await process(structuredClone(message("v1", state)));
  const second = sealCollectedCard({ formId: "mintcub-1", ownerReceizId: session.actorId, encounterId: "worker:added", capturedAt: "2026-10-07T00:00:00.000Z" });
  const changed = { ...state, inventory: admitLocallySealedWildsInventory([...state.inventory, second]) };
  const delta: WildzDurableSaveMessage = { ...message("v2", { ...changed, inventory: [] }), baseInventoryVersion: "v1", inventoryDelta: { length: 2, changes: [{ index: 1, card: second }] } };
  const admitted = await process(structuredClone(delta));
  assert.equal(admitted.inventoryPins.length, 2);
  const before = database.dump();
  const reuse = { ...message("v3", { ...changed, inventory: [] }), baseInventoryVersion: "v2", reuseInventory: true };
  await assert.rejects(process({ ...reuse, baseInventoryVersion: "old-version" }), /version_invalid/);
  await assert.rejects(process({ ...reuse, input: { session: { ...session, keyId: "another-owner-key" }, playState: reuse.input.playState } }), /version_invalid/);
  await assert.rejects(process({ ...reuse, input: { session, playState: structuredClone(changed) } }), /version_invalid/);
  const forged = structuredClone(second); forged.manifest.name = "Forged reused body";
  await assert.rejects(process({ ...message("bad", { ...changed, inventory: [] }), baseInventoryVersion: "v2", inventoryDelta: { length: 2, changes: [{ index: 1, card: forged }] } }), /delta_invalid/);
  assert.deepEqual(database.dump(), before);
  const valid = await process(reuse); assert.equal(valid.inventoryVersion, "v3");
});

test("main save transport sends a versioned changed-card delta after commit and never substitutes unadmitted matching pins", async () => {
  const fake = fakeWorker(), database = createMemoryWildzContinuityDatabase(), process = createWildzDurableSaveProcessor(database);
  let id = 0;
  const saver = createWildzDurablePlayStateSaver({ createWorker: () => fake.worker, createId: () => `save:${++id}` });
  const state = initial(), fallback = async () => state;
  const first = saver.save({ session, playState: state }, fallback); fake.reply(await process(fake.messages[0]!)); await first;
  const card = sealCollectedCard({ formId: "mintcub-1", ownerReceizId: session.actorId, encounterId: "worker:delta", capturedAt: "2026-10-07T00:00:00.000Z" });
  const next = { ...state, inventory: admitLocallySealedWildsInventory([...state.inventory, card]) };
  const second = saver.save({ session, playState: next }, fallback);
  assert.deepEqual(fake.messages[1]?.inventoryDelta?.changes.map(change => change.index), [1]);
  assert.equal(fake.messages[1]?.baseInventoryVersion, "save:1");
  fake.reply(await process(fake.messages[1]!)); assert.equal((await second).inventory, next.inventory);
  const unknown = structuredClone(next), third = saver.save({ session, playState: unknown }, fallback);
  assert.equal(fake.messages[2]?.reuseInventory, undefined); assert.equal(fake.messages[2]?.returnInventory, true);
  fake.reply(await process(fake.messages[2]!)); assert.notEqual((await third).inventory, unknown.inventory);
  saver.close();
});

test("post-submit worker failures reject an unknown commit without duplicating the durable write", async () => {
  const fake = fakeWorker(), state = initial();
  let fallbacks = 0;
  const saver = createWildzDurablePlayStateSaver({ createWorker: () => fake.worker, createId: () => "submitted" });
  const saving = saver.save({ session, playState: state }, async () => { fallbacks++; return state; });
  fake.worker.onerror?.({ preventDefault() {} } as ErrorEvent);
  await assert.rejects(saving, /outcome_unknown/);
  assert.equal(fallbacks, 0); assert.equal(fake.terminated(), true);
  saver.close();
});

test("worker startup or rejected dispatch uses the existing saver once before any worker commit", async () => {
  const state = initial(); let fallbacks = 0;
  const fallback = async () => { fallbacks++; return state; };
  const absent = createWildzDurablePlayStateSaver({ createWorker: () => { throw Error("worker unavailable"); } });
  assert.equal(await absent.save({ session, playState: state }, fallback), state); assert.equal(fallbacks, 1);
  const fake = fakeWorker(); fake.worker.postMessage = () => { throw new DOMException("cannot clone", "DataCloneError"); };
  const rejected = createWildzDurablePlayStateSaver({ createWorker: () => fake.worker });
  assert.equal(await rejected.save({ session, playState: state }, fallback), state); assert.equal(fallbacks, 2); assert.equal(fake.messages.length, 0);
});

test("a platform without worker IndexedDB falls back only after an explicit no-write response", async () => {
  const fake = fakeWorker(), state = initial(); let writes = 0;
  const saver = createWildzDurablePlayStateSaver({ createWorker: () => fake.worker, createId: () => "storage-check" });
  const saving = saver.save({ session, playState: state }, async () => { writes++; return state; });
  fake.reply({ id: "storage-check", ok: false, error: "wildz_durable_save_worker_storage_unavailable", fallbackSafe: true });
  assert.equal(await saving, state); assert.equal(writes, 1); assert.equal(fake.terminated(), true);
});

test("a growing Vault verifies only additions and reuses exact committed cards after a shift", async () => {
  const fake = fakeWorker(), database = createMemoryWildzContinuityDatabase();
  const process = createWildzDurableSaveProcessor(database);
  let id = 0;
  const saver = createWildzDurablePlayStateSaver({ createWorker: () => fake.worker, createId: () => String(++id) });
  const state = initial();
  const makeCard = (i: number) => sealCollectedCard({
    formId: "mintcub-1", ownerReceizId: session.actorId, encounterId: "shift:" + i, capturedAt: "2026-10-07T00:00:00.000Z"
  });
  const commit = async (inventory: PlayState["inventory"], added: number) => {
    const playState = { ...state, inventory: admitLocallySealedWildsInventory(inventory) };
    const saving = saver.save({ session, playState }, async () => { throw Error("unexpected fallback"); });
    const request = fake.messages.at(-1)!;
    const before = wildsCardVerificationDiagnostics().executions;
    fake.reply(await process(request));
    assert.deepEqual((await saving).inventory.map(card => card.id), inventory.map(card => card.id));
    assert.equal(wildsCardVerificationDiagnostics().executions - before, added);
    if (request.inventoryDelta) assert.equal(request.inventoryDelta.changes.length, added);
  };
  const held = [...state.inventory, ...Array.from({ length: 100 }, (_, i) => makeCard(i))];
  await commit(held, 101);
  const next = [...held, makeCard(100)];
  await commit(next, 1);
  const shifted = next.filter((_, i) => i !== 1);
  await commit(shifted, 0);
  const prior = database.dump();
  for (const moves of [[{ index: 1, from: 999 }], [{ index: 1, from: 2 }], [{ index: 1, from: 1 }, { index: 1, from: 2 }]]) {
    await assert.rejects(process({ ...message("bad", { ...state, inventory: [] }), baseInventoryVersion: "3",
      inventoryDelta: { length: shifted.length, changes: [], moves } }), /delta_invalid/);
  }
  assert.deepEqual(database.dump(), prior);
  await commit([shifted[0]!, makeCard(101), ...shifted.slice(1)], 1);
  saver.close();
});

test("mixed import checks only the unfamiliar body on each side of the worker boundary", async () => {
  const fake = fakeWorker(), database = createMemoryWildzContinuityDatabase();
  const process = createWildzDurableSaveProcessor(database);
  const saver = createWildzDurablePlayStateSaver({ createWorker: () => fake.worker });
  const state = initial();
  const save = (inventory: PlayState["inventory"]) => saver.save({ session, playState: { ...state, inventory } }, async () => { throw Error("unexpected fallback"); });
  const first = save(state.inventory);
  fake.reply(await process(fake.messages[0]!)); await first;
  const imported = structuredClone(sealCollectedCard({
    formId: "mintcub-1", ownerReceizId: session.actorId, encounterId: "mixed", capturedAt: "2026-10-07T00:00:00.000Z"
  }));
  const saving = save([...state.inventory, imported]);
  const request = fake.messages[1]!;
  assert.equal(request.inventoryDelta?.changes.length, 1);
  const before = wildsCardVerificationDiagnostics().executions;
  const reply = await process(request);
  assert.equal(wildsCardVerificationDiagnostics().executions - before, 1);
  fake.reply(reply);
  const saved = await saving;
  assert.equal(wildsCardVerificationDiagnostics().executions - before, 2);
  assert.equal(saved.inventory[0], state.inventory[0]);
  assert.notEqual(saved.inventory.at(-1), imported);
  const again = save(saved.inventory);
  assert.equal(fake.messages[2]?.reuseInventory, true);
  fake.reply(await process(fake.messages[2]!)); await again;
  assert.equal(wildsCardVerificationDiagnostics().executions - before, 2);
  saver.close();
  // The cold reader upgrades the legacy fixture to its living descendant.
  const reopened = await loadWildzRestoredOwnerState({ database, session });
  assert.deepEqual(reopened?.playState.inventory, [...state.inventory, admitLegacyCard(imported, imported.manifest.capturedAt)]);
});

test("a new worker uses the owner's authenticated inventory once and rejects a changed card under the same digest", async () => {
  const {retainWildzInventoryMemory} = await import("../src/features/identity/wildz-inventory-memory");
  const {admittedInventoryDiagnostics} = await import("../src/features/play/admitted-inventory");
  const db = createMemoryWildzContinuityDatabase();
  const state = initial();
  await retainWildzInventoryMemory(db,session,state.inventory);
  const before = admittedInventoryDiagnostics();
  const verified = wildsCardVerificationDiagnostics().executions;
  const saved = await createWildzDurableSaveProcessor(db)(structuredClone(message("cold",state)));
  assert.equal(saved.inventoryPins.length,state.inventory.length);
  assert.equal(admittedInventoryDiagnostics().verifierCalls,before.verifierCalls);
  assert.equal(wildsCardVerificationDiagnostics().executions,verified);
  const bad = structuredClone(message("tamper",state));
  bad.input.playState.inventory[0]!.manifest.name += "!";
  await assert.rejects(createWildzDurableSaveProcessor(db)(bad),/card_invalid/);
  const reopened=await loadWildzRestoredOwnerState({database:db,session});
  assert.deepEqual(reopened?.playState.inventory,state.inventory);
});

test("a first handoff after capture checks the addition once without trusting order hints or an altered predecessor", async()=>{
  const {retainWildzInventoryMemory,wildzInventoryMemoryKey}=await import("../src/features/identity/wildz-inventory-memory");
  const {admittedInventoryDiagnostics}=await import("../src/features/play/admitted-inventory");
  const db=createMemoryWildzContinuityDatabase(), state=initial();
  const add=(id:string)=>sealCollectedCard({formId:"mintcub-1",ownerReceizId:session.actorId,encounterId:id,capturedAt:"2026-10-07T00:00:00.000Z"});
  const base=admitLocallySealedWildsInventory([...state.inventory,add("held")]);
  const inventory=[base[0]!,add("capture"),base[1]!];
  await retainWildzInventoryMemory(db,session,base);
  const before=admittedInventoryDiagnostics().verifierCalls;
  const packet=()=>structuredClone(message("first",{...state,inventory}));
  const saved=await createWildzDurableSaveProcessor(db)(packet());
  assert.equal(admittedInventoryDiagnostics().verifierCalls-before,1);
  assert.deepEqual(saved.inventoryPins.map(p=>p.id),inventory.map(c=>c.id));
  await retainWildzInventoryMemory(db,session,base);
  const bad=packet();
  bad.input.playState.inventory[0]!.manifest.name+="!";
  await assert.rejects(createWildzDurableSaveProcessor(db)(bad),/card_invalid/);
  const key=wildzInventoryMemoryKey(session);
  const prior=await db.read<object>("meta",key);
  await db.transaction(["meta"],"readwrite",tx=>tx.put("meta",{...prior,order:[inventory[1]!.id,inventory[2]!.id]},key));
  const forged=packet();
  forged.input.playState.inventory[1]!.manifest.name+="!";
  await assert.rejects(createWildzDurableSaveProcessor(db)(forged),/card_invalid/);
});

test("a second save avoids rechecking quarantined evidence and cannot activate an edited copy", async()=>{
  const db=createMemoryWildzContinuityDatabase();
  const save=createWildzDurableSaveProcessor(db);
  const state=initial();
  const quarantine=sealCollectedCard({formId:"mintcub-1",ownerReceizId:session.actorId,encounterId:"archive-fixture",capturedAt:"2026-10-07T00:00:00.000Z"});
  const playState={...state,quarantinedInventory:[quarantine]};
  const first=await save(structuredClone(message("first",playState)));
  assert.deepEqual(first.playState.quarantinedInventory,[quarantine]);
  const before=wildsCardVerificationDiagnostics();
  const second=await save({...message("second",structuredClone({...playState,inventory:[]})),reuseInventory:true,baseInventoryVersion:"first"});
  assert.deepEqual(second.playState.quarantinedInventory,[quarantine]);
  // Both the transaction read and incoming projection find the exact
  // immutable card. Neither serializes or replays its proof.
  assert.deepEqual(wildsCardVerificationDiagnostics(),{...before,admittedCacheHits:before.admittedCacheHits+2});
  const changed=structuredClone(quarantine);
  changed.manifest.name+="!";
  await assert.rejects(save({...message("third",{...playState,inventory:[],quarantinedInventory:[changed]}),
    reuseInventory:true,baseInventoryVersion:"second"}),/quarantined_card_invalid/);
  const reopened = await loadWildzRestoredOwnerState({database:db,session});
  assert.deepEqual(reopened?.playState.quarantinedInventory,[quarantine]);
  assert.deepEqual(reopened?.playState.inventory,state.inventory);
});

test("durable movement carries only the changed activity tail and never splices a stale base",async()=>{
  const {normalizeWildsActivityHistory} = await import("../src/features/play/wallet/wilds-activity-history");
  const {createFakeIndexedDb} = await import("./support/fake-indexed-db");
  const {createWildzContinuityDatabase} = await import("../src/lib/storage/wildz-indexed-db");
  const {factory,dump}=createFakeIndexedDb();
  const db = createWildzContinuityDatabase({factory});
  const process = createWildzDurableSaveProcessor(db), fake = fakeWorker();
  const saver = createWildzDurablePlayStateSaver({createWorker:()=>fake.worker});
  const actions = normalizeWildsActivityHistory(Array.from({length:400},(_,i)=>({
    id:"event-"+i,kind:"activity",authority:"local",uPulse:i,title:"Travel",detail:"position "+i
  })));
  const state = {...initial(),actionHistory:actions};
  const save = async (history:typeof actions, count:number) => {
    const pending = saver.save({session,playState:{...state,actionHistory:history}},async()=>{throw Error("unexpected fallback");});
    const request = fake.messages.at(-1)!;
    assert.equal(request.input.playState.actionHistory.length,count);
    const result = await process(request);
    assert.equal(result.playState.actionHistory.length,0);
    fake.reply(result);
    assert.deepEqual((await pending).actionHistory,history);
  };
  await save(actions,400);
  const keys = ()=>dump("ownerBodies").map(([id])=>id);
  const original = keys();
  await save(actions,0);
  assert.deepEqual(keys(),original);
  const next = normalizeWildsActivityHistory([...actions.slice(0,-1),{...actions.at(-1),uPulse:500,detail:"last move"}]);
  await save(next,1);
  const changed = dump("ownerBodies").filter(([key])=>!original.includes(key));
  assert.equal(changed.length,1);
  assert.deepEqual(changed[0]![1],{entries:[next.at(-1)]});
  await assert.rejects(process({...fake.messages.at(-1)!,actionBase:"old"}),/history_version|inventory_version/);
  saver.close();
  const recovered=await loadWildzRestoredOwnerState({database:createWildzContinuityDatabase({factory}),session});
  assert.deepEqual(recovered?.playState.actionHistory,next);
});

test("warm worker omits exact normalized player fields but never aliases a stale or edited field",async()=>{
  const {normalizeWildsRuntimePlayState} = await import("../src/features/play/game-state");
  const state = normalizeWildsRuntimePlayState(initial(),session.actorId);
  const fake = fakeWorker();
  const saver = createWildzDurablePlayStateSaver({createWorker:()=>fake.worker});
  const process = createWildzDurableSaveProcessor(createMemoryWildzContinuityDatabase());
  const save = (playState:PlayState)=>saver.save({session,playState},async()=>assert.fail());
  const first = save(state);
  fake.reply(await process(fake.messages[0]!));
  await first;
  const second = save({...state,player:{x:1,z:0}});
  const request = fake.messages[1]!;
  assert.ok(request.fieldReuse?.fields.includes("livingProgress"));
  assert.ok(request.fieldReuse?.fields.includes("pendingTravelGrowthEvents"));
  assert.equal(Object.hasOwn(request.input.playState,"livingProgress"),false);
  await assert.rejects(process({...request,fieldReuse:{...request.fieldReuse!,base:"stale"}}),/fields_version/);
  const conflict = structuredClone(request);
  conflict.input.playState.livingProgress = {};
  await assert.rejects(process(conflict),/fields_conflict/);
  const result = await process(request);
  fake.reply(result);
  assert.deepEqual((await second).livingProgress,state.livingProgress);
  const edited = save({...state,livingProgress:structuredClone(state.livingProgress)});
  const fresh = fake.messages[2]!;
  assert.equal(Object.hasOwn(fresh.input.playState,"livingProgress"),true);
  fake.reply(await process(fresh));
  await edited;
  saver.close();
});

test("unchanged Vault replies omit all pins and reject an out-of-order acknowledgement",async()=>{
  const {normalizeWildsRuntimePlayState}=await import("../src/features/play/game-state");
  const state=normalizeWildsRuntimePlayState(initial(),session.actorId);
  const fake=fakeWorker(), saver=createWildzDurablePlayStateSaver({createWorker:()=>fake.worker});
  const commit=createWildzDurableSaveProcessor(createMemoryWildzContinuityDatabase());
  const save=()=>saver.save({session,playState:state},async()=>assert.fail());
  const first=save();
  fake.reply(await commit(fake.messages[0]!));
  await first;
  const second=save(), message=fake.messages[1]!;
  for (const key of ["adventureConditions","hearttreeConditions","companionProgress","capturedHotspotIds"]) {
    assert.equal(Object.hasOwn(message.input.playState,key),false,key);
  }
  const reply=await commit(message);
  assert.equal(reply.reusedInventoryVersion,fake.messages[0]!.id);
  assert.deepEqual(reply.inventoryPins,[]);
  fake.reply({...reply,reusedInventoryVersion:"other-generation"});
  await assert.rejects(second,/inventory_invalid/);
  saver.close();
});

test("twelve moves reuse admitted cards and history in both worker directions and on offline reopen", async () => {
  const { normalizeWildsActivityHistory } = await import("../src/features/play/wallet/wilds-activity-history");
  const { admittedInventoryDiagnostics } = await import("../src/features/play/admitted-inventory");
  const { createFakeIndexedDb } = await import("./support/fake-indexed-db");
  const { createWildzContinuityDatabase } = await import("../src/lib/storage/wildz-indexed-db");
  const { factory } = createFakeIndexedDb();
  const db = createWildzContinuityDatabase({ factory });
  const process = createWildzDurableSaveProcessor(db), fake = fakeWorker();
  const saver = createWildzDurablePlayStateSaver({ createWorker: () => fake.worker });
  const history = normalizeWildsActivityHistory(Array.from({ length: 7929 }, (_, i) => ({
    id: "event-" + i, kind: "activity", authority: "local", uPulse: i, title: "Visit", detail: "position " + i
  })));
  const commit = async (playState: PlayState, previous?: PlayState) => {
    const pending = saver.save({ session, playState }, async () => { throw Error("unexpected fallback"); });
    const request = fake.messages.at(-1)!;
    const result = await process(request);
    fake.reply(result);
    const saved = await pending;
    if (previous) {
      // Consecutive Travel entries coalesce into the last row.
      const prefix = history.length;
      assert.equal(request.actionCount, prefix);
      assert.equal(playState.actionHistory.length, prefix + 1);
      assert.equal(request.input.playState.inventory.length, 0);
      assert.equal(result.playState.inventory.length, 0);
      assert.deepEqual(request.input.playState.actionHistory, playState.actionHistory.slice(prefix));
      assert.equal(result.playState.actionHistory.length, 0);
      assert.equal(request.reuseInventory, true);
      assert.equal(result.includesInventory, false);
    }
    return saved;
  };
  let state = await commit({ ...initial(), actionHistory: history });
  const counts = () => [wildsCardVerificationDiagnostics().executions, admittedInventoryDiagnostics().verifierCalls];
  const before = counts();
  for (let i = 0; i < 12; i++) {
    const next = applyWildsInput(state, { type: "move", direction: "east", kaiUPulse: 10000 + i });
    state = await commit(next, state);
  }
  assert.deepEqual(counts(), before);
  const reopened = await loadWildzRestoredOwnerState({ database: db, session });
  assert.ok(reopened, "the saved owner must be available offline");
  assert.deepEqual(reopened.playState.actionHistory.slice(0, history.length), history);
  assert.deepEqual(reopened.playState.actionHistory, state.actionHistory);
  assert.deepEqual(reopened.playState.inventory, state.inventory);
  assert.deepEqual(reopened.playState.player, state.player);
  assert.deepEqual(counts(), before);
});

test("a cold Market checkpoint reuses only the same opened owner and carries the actual change",async()=>{
  const {retainWildzInventoryMemory}=await import("../src/features/identity/wildz-inventory-memory");
  const {admittedInventoryDiagnostics}=await import("../src/features/play/admitted-inventory");
  const {normalizeWildsActivityHistory,appendWildsActivity}=await import("../src/features/play/wallet/wilds-activity-history");
  const db=createMemoryWildzContinuityDatabase(), state=initial();
  const add=(id:string)=>sealCollectedCard({formId:"mintcub-1",ownerReceizId:session.actorId,encounterId:id,capturedAt:"2026-10-07T00:00:00.000Z"});
  const inventory=admitLocallySealedWildsInventory([...state.inventory,add("held"),add("removed")]);
  const entry={id:"one",kind:"activity" as const,title:"Travel",detail:"Path",authority:"local" as const,uPulse:1};
  const history=normalizeWildsActivityHistory([entry]);
  const base={...state,inventory,actionHistory:history};
  await retainWildzInventoryMemory(db,session,inventory);
  const source=()=>structuredClone({keyId:session.keyId,actorId:session.actorId,playState:base,version:"opened"});
  const fake=fakeWorker(), saver=createWildzDurablePlayStateSaver();
  assert.ok(saver.adoptOpening(fake.worker,session,"opened",base));
  const next={...base,inventory:[inventory[1]!,add("new"),inventory[0]!],actionHistory:appendWildsActivity(history,{...entry,id:"two",uPulse:2})};
  const pending=saver.save({session,playState:next},async()=>assert.fail());
  const packet=fake.messages[0]!;
  assert.equal(packet.input.playState.inventory.length,0);
  assert.deepEqual(packet.inventoryDelta?.changes.map(c=>c.index),[1]);
  assert.equal(packet.actionCount,1);
  assert.deepEqual(packet.input.playState.actionHistory.map(a=>a.id),["two"]);
  const forged=source();forged.playState.inventory[0]!.manifest.name+="!";
  await assert.rejects(createWildzDurableSaveProcessor(db,forged)(structuredClone(packet)),/opening/);
  await assert.rejects(createWildzDurableSaveProcessor(db,{...source(),actorId:"other"})(structuredClone(packet)),/opening/);
  await assert.rejects(createWildzDurableSaveProcessor(db,{...source(),version:"stale"})(structuredClone(packet)),/opening/);
  const before=admittedInventoryDiagnostics().verifierCalls;
  const result=await createWildzDurableSaveProcessor(db,source())(packet);
  assert.equal(admittedInventoryDiagnostics().verifierCalls-before,1);
  fake.reply(result);
  const saved=await pending;
  assert.deepEqual(saved.actionHistory,next.actionHistory);
  assert.deepEqual(saved.inventory.map(c=>c.id),next.inventory.map(c=>c.id));
  const reopened=await loadWildzRestoredOwnerState({database:db,session});
  assert.deepEqual(reopened?.playState.actionHistory,saved.actionHistory);
  assert.deepEqual(reopened?.playState.inventory.map(c=>c.id),saved.inventory.map(c=>c.id));
});

test("only a pre-commit opening miss retries the normal worker once, without a foreground save",async()=>{
  const original=fakeWorker(), normal=fakeWorker(), db=createMemoryWildzContinuityDatabase();
  const state={...initial(), inventory:[]};
  const saver=createWildzDurablePlayStateSaver({createWorker:()=>normal.worker});
  assert.ok(saver.adoptOpening(original.worker,session,"opened",state));
  const pending=saver.save({session,playState:state},async()=>assert.fail());
  original.reply({ok:false,id:original.messages[0]!.id,error:"wildz_durable_save_opening_unavailable",fallbackSafe:true});
  assert.equal(original.terminated(),true);
  assert.equal(normal.messages.length,1);
  assert.equal(normal.messages[0]!.baseInventoryVersion,undefined);
  normal.reply(await createWildzDurableSaveProcessor(db)(normal.messages[0]!));
  await pending;
  saver.close();
});
