import assert from "node:assert/strict";
import test from "node:test";
import { createWildzPlayerStateSerializer } from "../src/lib/performance/wildz-player-state-serializer";

test("player-state projection serialization completes through the worker without main-thread JSON work", async () => {
  const posted: unknown[] = [];
  const worker = {
    onmessage: null as ((event: MessageEvent<
      { id: string; ok: true; body: string } | { id: string; ok: false; error: string } | { id:string; run:string; index:number }
    >) => void) | null,
    onerror: null as ((event: ErrorEvent) => void) | null,
    postMessage(message: { id: string }) {
      posted.push(message);
      queueMicrotask(() => this.onmessage?.({ data: { id: message.id, ok: true, body: "{\"player\":true}" } } as MessageEvent));
    },
    terminate() {}
  };
  const serializer = createWildzPlayerStateSerializer({
    createWorker: () => worker,
    createId: () => "projection-1"
  });

  const body = await serializer.serialize({ playerId: "wildz" } as never);

  assert.equal(body, "{\"player\":true}");
  assert.equal((posted[0] as { id: string }).id, "projection-1");
});

test("movement messages retain unchanged admitted inventory and replace it after a capture", async () => {
  const { createWildzPlayerProjectionEncoder } = await import("../src/lib/performance/wildz-player-state-projection");
  const { createOwnerBoundInitialPlayState } = await import("../src/features/play/game-state");
  const { sealCollectedCard, wildsCardVerificationDiagnostics } = await import("../src/features/play/portable-card");
  const { admitLocallySealedWildsInventory, admittedInventoryDiagnostics } = await import("../src/features/play/admitted-inventory");
  const messages: Array<{ input: { playState: { inventory: unknown[] } }; reuseInventory?: boolean; inventoryDelta?: { length: number; changes: Array<{ index: number; card: unknown }> } }> = [];
  const encode = createWildzPlayerProjectionEncoder();
  const worker = {
    onmessage: null as ((event: MessageEvent) => void) | null,
    onerror: null as ((event: ErrorEvent) => void) | null,
    postMessage(message: Parameters<typeof encode>[0]) {
      messages.push(message);
      const body = encode(structuredClone(message));
      queueMicrotask(() => this.onmessage?.({ data: { id: message.id, ok: true, body } } as MessageEvent));
    }, terminate() {}
  };
  let id = 0;
  const serializer = createWildzPlayerStateSerializer({ createWorker: () => worker, createId: () => String(++id) });
  const input = { playerId: "movement_inventory", exportedAt: "2026-09-14T12:00:00.000Z", playState: createOwnerBoundInitialPlayState("movement_inventory", "2026-09-14T12:00:00.000Z"), settings: { avatarStyle: null, movementMode: "walk" as const, audio: {} }, personalEvents: [], receipts: [], canonicalCursor: { worldId: "wilds:global:v3" as const, revision: 0, eventId: null } };
  Object.freeze(input.playState.inventory);
  await serializer.serialize(input);
  const before = wildsCardVerificationDiagnostics().executions;
  const moved = JSON.parse((await serializer.serialize({ ...input, playState: { ...input.playState, player: { x: 3, z: 5 } } }))!);
  assert.equal(messages[1]!.reuseInventory, true);
  assert.deepEqual(messages[1]!.input.playState.inventory, []);
  assert.equal(moved.player.playState.inventory[0].id, input.playState.inventory[0]!.id);
  assert.deepEqual(moved.player.playState.player, { x: 3, z: 5 });
  assert.equal(wildsCardVerificationDiagnostics().executions, before);
  const caught = sealCollectedCard({ formId: "mintcub-1", ownerReceizId: input.playerId, encounterId: "movement-new-card", capturedAt: input.exportedAt });
  const inventory = admitLocallySealedWildsInventory([...input.playState.inventory, caught]);
  const checks = admittedInventoryDiagnostics().verifierCalls;
  const updated = JSON.parse((await serializer.serialize({ ...input, playState: { ...input.playState, inventory } }))!);
  assert.equal(admittedInventoryDiagnostics().verifierCalls - checks, 1, "one new card, one verification");
  assert.equal(messages[2]!.reuseInventory, undefined);
  assert.equal(updated.player.playState.inventory.length, 2);
  assert.deepEqual(messages[2]!.input.playState.inventory, []);
  assert.equal(messages[2]!.inventoryDelta!.changes.length, 1);
  assert.equal(messages[2]!.inventoryDelta!.changes[0]!.card, caught);
  const removed = JSON.parse((await serializer.serialize({ ...input, playState: { ...input.playState, inventory: input.playState.inventory } }))!);
  assert.equal(removed.player.playState.inventory.length, 1);
  assert.equal(removed.player.playState.inventory[0].id, input.playState.inventory[0]!.id);
  assert.deepEqual(messages[3]!.inventoryDelta, { length: 1, changes: [] });
  serializer.close();
  await serializer.serialize(input);
  assert.equal(messages[4]!.reuseInventory, undefined);
});

test("signed-in movement sends only new territory and reproduces the complete player projection across resets", async () => {
  const { createWildzPlayerProjectionEncoder } = await import("../src/lib/performance/wildz-player-state-projection");
  const { createOwnerBoundInitialPlayState } = await import("../src/features/play/game-state");
  const { normalizeWildsExplorationAtlas, revealWildsExplorationAt } = await import("../src/features/play/wilds-exploration-atlas");
  const { createWildsPlayerVault } = await import("../src/features/play/wilds-player-vault");
  const encode = createWildzPlayerProjectionEncoder();
  const messages: Parameters<typeof encode>[0][] = [];
  const worker = {
    onmessage: null as ((event: MessageEvent) => void) | null,
    onerror: null as ((event: ErrorEvent) => void) | null,
    postMessage(message: Parameters<typeof encode>[0]) {
      messages.push(message);
      const body = encode(structuredClone(message));
      queueMicrotask(() => this.onmessage?.({ data: { id: message.id, ok: true, body } } as MessageEvent));
    },
    terminate() {}
  };
  const serializer = createWildzPlayerStateSerializer({ createWorker: () => worker });
  const playerId = "atlas_sync", exportedAt = "2026-11-17T12:00:00.000Z";
  const state = createOwnerBoundInitialPlayState(playerId, exportedAt);
  const atlas = normalizeWildsExplorationAtlas({ version: 1, rows: Array.from({ length: 1200 }, (_, z) =>
    ({ z: z + 50, ranges: [{ minX: 3, maxX: 92 }] })) }, state.player);
  const input = { playerId, exportedAt, playState: { ...state, explorationAtlas: atlas },
    settings: { avatarStyle: null, movementMode: "walk" as const, audio: {} }, personalEvents: [], receipts: [],
    canonicalCursor: { worldId: "wilds:global:v3" as const, revision: 0, eventId: null } };
  const submit = async (map: typeof atlas, owner = playerId) => {
    const snapshot = { ...input, playerId: owner, playState: { ...input.playState, explorationAtlas: map } };
    const body = await serializer.serialize(snapshot);
    assert.equal(body, JSON.stringify({ player: createWildsPlayerVault(snapshot) }));
    return messages.at(-1)!.input.playState.explorationAtlas;
  };
  assert.equal((await submit(atlas)).rows.length, atlas.rows.length);
  assert.equal((await submit(atlas)).rows.length, 0);
  const extended = revealWildsExplorationAt(atlas, { x: 5500, z: 5200 });
  assert.ok((await submit(extended)).rows.length <= 3);
  assert.equal((await submit(state.explorationAtlas)).rows.length, state.explorationAtlas.rows.length);
  serializer.close();
  assert.equal((await submit(extended)).rows.length, extended.rows.length);
  assert.equal((await submit(extended, "other_sync")).rows.length, extended.rows.length);
  const last = messages.at(-1)!;
  assert.throws(() => encode({ ...last, atlasBaseId: "unavailable" }), /atlas_missing/);
});

test("sync uses the exact preceding owner source, verifies new bytes and rejects a stale or forged delta", async () => {
  const { createWildzPlayerProjection } = await import("../src/lib/performance/wildz-player-state-projection");
  const { createOwnerBoundInitialPlayState } = await import("../src/features/play/game-state");
  const { sealCollectedCard } = await import("../src/features/play/portable-card");
  const { admittedInventoryDiagnostics } = await import("../src/features/play/admitted-inventory");
  const { createWildsPlayerVault } = await import("../src/features/play/wilds-player-vault");
  const playerId = "delta_owner", exportedAt = "2026-11-17T12:00:00.000Z";
  const playState = createOwnerBoundInitialPlayState(playerId, exportedAt);
  const input = { playerId, exportedAt, playState, settings: { avatarStyle: null, movementMode: "walk" as const, audio: {} },
    personalEvents: [], receipts: [], canonicalCursor: { worldId: "wilds:global:v3" as const, revision: 0, eventId: null } };
  const project = createWildzPlayerProjection();
  project(structuredClone({id:"base",input}));
  const card = sealCollectedCard({ formId: "mintcub-1", ownerReceizId: playerId, encounterId: "new", capturedAt: exportedAt });
  const empty = { ...input, playState: { ...playState, inventory: [] } };
  const next = { id:"next", input:empty, inventoryBaseId:"base", inventoryDelta:{length:2,changes:[{index:1,card}]} };
  assert.throws(()=>project(structuredClone({...next, inventoryBaseId:"wrong"})), /inventory_missing/);
  assert.throws(()=>project(structuredClone({...next, input:{...empty, playerId:"another"}})), /inventory_missing/);
  const forged = structuredClone(next);
  forged.inventoryDelta.changes[0]!.card.proof.digest = "sha256:" + "0".repeat(64);
  assert.throws(()=>project(forged), /delta_invalid/);
  const before = admittedInventoryDiagnostics().verifierCalls;
  const result = project(structuredClone(next));
  assert.equal(admittedInventoryDiagnostics().verifierCalls - before, 1);
  assert.deepEqual(result,createWildsPlayerVault(structuredClone({...input,playState:{...playState,inventory:[...playState.inventory,card]}})));
  const restart = createWildzPlayerProjection();
  assert.throws(()=>restart(next), /inventory_missing/);
  assert.deepEqual(restart(structuredClone({id:"cold",input})),createWildsPlayerVault(structuredClone(input)));
});

test("food and timber projections verify zero unchanged Vault cards and Bond verifies just its new head", async () => {
  const { createWildzPlayerProjection } = await import("../src/lib/performance/wildz-player-state-projection");
  const { applyWildsInput, createOwnerBoundInitialPlayState } = await import("../src/features/play/game-state");
  const { admittedInventoryDiagnostics } = await import("../src/features/play/admitted-inventory");
  const { createWildsPlayerVault } = await import("../src/features/play/wilds-player-vault");
  const { createWildsNourishmentState, gatherWildsNourishment, wildsNourishmentPlantsForTile, wildsNourishmentSourceAt } = await import("../src/features/play/wilds-nourishment");
  const { projectWildsResourceRegion } = await import("../src/features/play/wilds-resource-authority");
  const { createWildsMaterialHarvest, initialWildsHarvestedSourceState } = await import("../src/features/play/wilds-steward-construction");
  const playerId = "world_keeper", exportedAt = "2026-11-17T12:00:00.000Z", kaiUPulse = 123456;
  const initial = createOwnerBoundInitialPlayState(playerId, exportedAt);
  const input = { playerId, exportedAt, settings: { avatarStyle: null, movementMode: "walk" as const, audio: {} },
    personalEvents: [], receipts: [], canonicalCursor: { worldId: "wilds:global:v3" as const, revision: 0, eventId: null } };
  const project = createWildzPlayerProjection();
  const worker = {
    onmessage: null as ((event: MessageEvent) => void) | null, onerror: null, terminate() {},
    postMessage(message: Parameters<typeof project>[0]) {
      const body = JSON.stringify({player:project(structuredClone(message))});
      queueMicrotask(()=>this.onmessage?.({ data: { id:message.id, ok:true, body } } as MessageEvent));
    }
  };
  const client = createWildzPlayerStateSerializer({createWorker:()=>worker});
  async function check(playState: typeof initial, expected: number) {
    const before = admittedInventoryDiagnostics().verifierCalls;
    const body = await client.serialize({...input,playState});
    assert.equal(admittedInventoryDiagnostics().verifierCalls-before, expected);
    assert.equal(body, JSON.stringify({player:createWildsPlayerVault(structuredClone({...input,playState}))}));
  }
  await check(initial,initial.inventory.length);
  const cells = Array.from({length:81},(_,i)=>[i%9-4,Math.floor(i/9)-4] as const);
  const plant = cells.flatMap(([x,z])=>wildsNourishmentPlantsForTile(x,z)).find(p=>p.kind==="berry-bush")!;
  const gathered = gatherWildsNourishment({state:createWildsNourishmentState(playerId), ownerReceizId:playerId,
    sourceId:plant.sourceId, expectedSourceHead:wildsNourishmentSourceAt(plant,undefined,kaiUPulse).head,
    kaiUPulse, player:plant.position, spaceId:"wildz.space.outer.v1"});
  assert.equal(Object.keys(gathered.state.items).length,1);
  const fed = {...initial,playerNourishment:gathered.state};
  await check(fed,0);
  const source = cells.flatMap(([x,z])=>projectWildsResourceRegion(x,z)).find(s=>s.kind==="timber")!;
  const harvest = createWildsMaterialHarvest({source,current:initialWildsHarvestedSourceState(source),ownerReceizId:playerId,
    actorPosition:source.position,kaiUPulse,creature:{subjectId:"creature:one",head:"sha256:"+"1".repeat(64),workFamilies:["lumber"],willing:true}});
  const built = {...fed,ownedWorldAdditions:{...fed.ownedWorldAdditions, materialLots:{[harvest.lot.lotId]:harvest.lot},
    harvestedSources:{[source.sourceId]:harvest.source}}};
  await check(built,0);
  const bonded = applyWildsInput(built,{type:"train",assetId:built.inventory[0]!.id,at:"2026-11-17T13:00:00.000Z"});
  assert.notEqual(bonded.inventory[0]!.proof.digest,built.inventory[0]!.proof.digest);
  await check(bonded,1);
  client.close();
});

test("large creation and event tables are digested row by row with identical canonical bytes", async () => {
  const { canonicalHistoryParts, canonicalPortableCardJson } = await import("../src/features/play/portable-card");
  const rows = Object.fromEntries(Array.from({length:12},(_,i)=>[String(12-i),{text:"abc".repeat(4096),xyz:[i,0,-1]}]));
  const source = {playState:{ownedWorldAdditions:{creations:rows,creationEvents:rows}}};
  const parts = [...canonicalHistoryParts(source)];
  assert.equal(parts.join(""),canonicalPortableCardJson(source));
  assert.ok(parts.every(s=>s.length<16384));
});

test("shifting an existing Vault moves slots and an unverified prior slot never becomes a reusable reference", async () => {
  const { inventoryChanges } = await import("../src/lib/performance/wildz-inventory-delta");
  const { sealCollectedCard } = await import("../src/features/play/portable-card");
  const cards = Array.from({length:110},(_,i)=>sealCollectedCard({formId:"mintcub-1",ownerReceizId:"shift",
    encounterId:"shift-"+i,capturedAt:"2026-11-17T12:00:00.000Z"}));
  const delta = inventoryChanges(cards.filter((_,i)=>i!==7),cards);
  assert.deepEqual(delta.changes.map(c=>c.index),[7]);
  assert.equal(delta.moves?.length,102);
  assert.equal(inventoryChanges([undefined,cards[1]],cards.slice(0,2)).changes.length,1);
  assert.throws(()=>inventoryChanges(cards,new Array(2)),/slot_missing/);
});

test("sync keeps quarantined history separate and checks a replacement even when it retains the old digest",async()=>{
  const { createWildzPlayerProjection }=await import("../src/lib/performance/wildz-player-state-projection");
  const { createOwnerBoundInitialPlayState }=await import("../src/features/play/game-state");
  const { sealCollectedCard, wildsCardVerificationDiagnostics }=await import("../src/features/play/portable-card");
  const playerId="archived_keeper", exportedAt="2026-10-07T00:00:00.000Z";
  const archived=sealCollectedCard({formId:"mintcub-1",ownerReceizId:playerId,encounterId:"archived",capturedAt:exportedAt});
  const project=createWildzPlayerProjection();
  const state=createOwnerBoundInitialPlayState(playerId,exportedAt);
  const input={playerId,exportedAt,playState:{...state,quarantinedInventory:[archived]},
    settings:{avatarStyle:null,movementMode:"walk" as const,audio:{}}, personalEvents:[],receipts:[],
    canonicalCursor:{worldId:"wilds:global:v3" as const, revision:0,eventId:null}};
  const first=project(structuredClone({id:"a",input}));
  const before=wildsCardVerificationDiagnostics().executions;
  const delta={input:{...input,playState:{...input.playState,inventory:[]}},reuseInventory:true};
  const next=project(structuredClone({...delta,id:"b",inventoryBaseId:"a"}));
  assert.equal(next.playState.quarantinedInventory?.[0],first.playState.quarantinedInventory?.[0]);
  assert.equal(wildsCardVerificationDiagnostics().executions,before);
  const changed=structuredClone({...delta,id:"c",inventoryBaseId:"b"});
  changed.input.playState.quarantinedInventory[0]!.manifest.name+="!";
  assert.throws(()=>project(changed),/quarantined_card_invalid/);
  assert.deepEqual(first.playState.quarantinedInventory,[archived]);
});

test("the sync worker receives only a normalized action tail and rejects a stale base", async () => {
  const {createWildzPlayerProjectionEncoder} = await import("../src/lib/performance/wildz-player-state-projection");
  const {createOwnerBoundInitialPlayState} = await import("../src/features/play/game-state");
  const {appendWildsActivity,normalizeWildsActivityHistory} = await import("../src/features/play/wallet/wilds-activity-history");
  const encode = createWildzPlayerProjectionEncoder();
  const messages: Parameters<typeof encode>[0][] = [];
  const worker = {
    onmessage:null as ((event:MessageEvent)=>void)|null, onerror:null as ((event:ErrorEvent)=>void)|null,
    postMessage(message:Parameters<typeof encode>[0]) {
      messages.push(message);
      const body = encode(structuredClone(message));
      queueMicrotask(()=>this.onmessage?.({data:{id:message.id,ok:true,body}} as MessageEvent));
    }, terminate(){}
  };
  const serializer = createWildzPlayerStateSerializer({ createWorker:()=>worker });
  const playerId = "tail_sync", exportedAt = "2026-11-17T12:00:00.000Z";
  const {normalizeWildsRuntimePlayState} = await import("../src/features/play/game-state");
  const state = normalizeWildsRuntimePlayState(createOwnerBoundInitialPlayState(playerId,exportedAt),playerId);
  const entries = normalizeWildsActivityHistory(Array.from({length:1000},(_,i)=>({
    id:"activity:"+i,kind:"activity",title:"Travel",detail:"carried",uPulse:i,authority:"local"
  })));
  for (const history of [entries,entries,appendWildsActivity(entries,{...entries.at(-1)!,detail:"new",uPulse:1000})]) {
    const result = await serializer.serialize({playerId,exportedAt,playState:{...state,actionHistory:history},
      settings:{avatarStyle:null,movementMode:"walk",audio:{}},personalEvents:[],receipts:[],
      canonicalCursor:{worldId:"wilds:global:v3",revision:0,eventId:null}});
    assert.deepEqual(JSON.parse(result!).player.playState.actionHistory,JSON.parse(JSON.stringify(history)));
  }
  assert.deepEqual(messages.map(m=>m.input.playState.actionHistory.length),[1000,0,1]);
  assert.equal(Object.hasOwn(messages[1]!.input.playState,"livingProgress"),false);
  assert.ok(messages[1]!.fieldReuse?.fields.includes("pendingTravelGrowthEvents"));
  const last = messages.at(-1)!;
  assert.throws(()=>encode({...last,actionBase:"stale",inventoryBaseId:last.id,atlasBaseId:last.id,
    ...(last.creationBaseId ? {creationBaseId:last.id} : {})}),/history_missing/);
  serializer.close();
});
