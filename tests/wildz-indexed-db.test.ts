import assert from "node:assert/strict";
import { test } from "node:test";
import { createWildzContinuityDatabase } from "../src/lib/storage/wildz-indexed-db";
import { createFakeIndexedDb } from "./support/fake-indexed-db";

class FailingOpenRequest extends EventTarget {
  readonly error = new DOMException("wildz_test_open_failed", "UnknownError");
  result!: IDBDatabase;
}

function failFirstOpen(delegate: IDBFactory) {
  let openCount = 0;
  const factory = {
    open(name: string, version?: number) {
      openCount += 1;
      if (openCount > 1) {
        return version === undefined ? delegate.open(name) : delegate.open(name, version);
      }
      const request = new FailingOpenRequest();
      queueMicrotask(() => request.dispatchEvent(new Event("error")));
      return request as unknown as IDBOpenDBRequest;
    }
  } as unknown as IDBFactory;
  return { factory, openCount: () => openCount };
}

function trackVersionChange(delegate: IDBFactory) {
  let database: (IDBDatabase & EventTarget) | null = null;
  let openCount = 0;
  let closed = false;
  let patched = false;
  const factory = {
    open(name: string, version?: number) {
      openCount += 1;
      const request = version === undefined ? delegate.open(name) : delegate.open(name, version);
      request.addEventListener("success", () => {
        database = request.result as IDBDatabase & EventTarget;
        closed = false;
        if (patched) return;
        patched = true;
        const mutable = database as unknown as {
          close(): void;
          transaction(...args: unknown[]): IDBTransaction;
        };
        const close = mutable.close.bind(database);
        const transaction = mutable.transaction.bind(database);
        mutable.close = () => {
          closed = true;
          close();
        };
        mutable.transaction = (...args: unknown[]) => {
          if (closed) throw new DOMException("wildz_test_database_closed", "InvalidStateError");
          return transaction(...args);
        };
      });
      return request;
    }
  } as unknown as IDBFactory;
  return {
    factory,
    openCount: () => openCount,
    triggerVersionChange() {
      if (!database) throw new Error("wildz_test_database_not_open");
      database.dispatchEvent(new Event("versionchange"));
    }
  };
}

test("production adapter waits for completion and structured-clones CryptoKey values", async () => {
  const fake = createFakeIndexedDb();
  const database = createWildzContinuityDatabase({ factory: fake.factory, name: "wildz-adapter-complete" });
  const key = await crypto.subtle.generateKey(
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
  const completion = fake.gateNextCompletion();
  let settled = false;
  const pending = database.transaction(["wrappingKeys"], "readwrite", async (tx) => {
    await tx.put("wrappingKeys", key, "identity-key");
  });
  void pending.then(() => { settled = true; }, () => { settled = true; });

  await completion.completionReached;
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(settled, false);
  assert.equal(fake.dump("wrappingKeys").length, 0);
  completion.releaseCompletion();
  await pending;

  assert.deepEqual(fake.storeNames(), ["artifacts", "identities", "meta", "ownerBodies", "ownerStates", "pendingRestores", "wrappingKeys"]);
  assert.equal(fake.completedTransactions, 1);
  const restored = await database.read<CryptoKey>("wrappingKeys", "identity-key");
  assert.ok(restored);
  assert.notEqual(restored, key);
  assert.equal(restored.extractable, false);
  assert.deepEqual([...restored.usages].sort(), ["decrypt", "encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = new TextEncoder().encode("wildz-structured-clone");
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, restored, plaintext);
  assert.equal(new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv }, restored, ciphertext)), "wildz-structured-clone");
});

test("production adapter waits for terminal abort after a request failure", async () => {
  const fake = createFakeIndexedDb();
  const database = createWildzContinuityDatabase({ factory: fake.factory, name: "wildz-adapter-request-failure" });
  const failure = new DOMException("wildz_test_quota_exceeded", "QuotaExceededError");
  const abort = fake.gateNextAbort();
  let settled = false;
  const pending = database.transaction(["meta"], "readwrite", async (tx) => {
    await tx.put("meta", { step: 1 }, "first");
    fake.failNextRequest(failure);
    await tx.put("meta", { step: 2 }, "second");
  });
  void pending.then(() => { settled = true; }, () => { settled = true; });

  await abort.transactionError;
  await new Promise<void>((resolve) => setImmediate(resolve));
  const settledBeforeAbort = settled;
  abort.releaseAbort();
  await assert.rejects(pending, (cause) => cause === failure);

  assert.equal(settledBeforeAbort, false);
  assert.equal(fake.abortedTransactions, 1);
  assert.equal(fake.dump("meta").length, 0);
});

test("production adapter aborts and rolls back after an operation throws", async () => {
  const fake = createFakeIndexedDb();
  const database = createWildzContinuityDatabase({ factory: fake.factory, name: "wildz-adapter-operation-failure" });

  await assert.rejects(
    database.transaction(["identities"], "readwrite", async (tx) => {
      await tx.put("identities", { step: 1 }, "first");
      throw new Error("wildz_test_operation_failed");
    }),
    /wildz_test_operation_failed/
  );

  assert.equal(fake.abortedTransactions, 1);
  assert.equal(fake.dump("identities").length, 0);
});

test("production adapter retries opening after a failed open request", async () => {
  const fake = createFakeIndexedDb();
  const controlled = failFirstOpen(fake.factory);
  const database = createWildzContinuityDatabase({ factory: controlled.factory, name: "wildz-adapter-open-retry" });

  await assert.rejects(database.read("meta", "status"), /wildz_test_open_failed/);
  await database.transaction(["meta"], "readwrite", (tx) => tx.put("meta", "ready", "status"));

  assert.equal(await database.read("meta", "status"), "ready");
  assert.equal(controlled.openCount(), 2);
});

test("production adapter reopens after its connection receives versionchange", async () => {
  const fake = createFakeIndexedDb();
  const controlled = trackVersionChange(fake.factory);
  const database = createWildzContinuityDatabase({ factory: controlled.factory, name: "wildz-adapter-versionchange" });

  await database.transaction(["meta"], "readwrite", (tx) => tx.put("meta", "ready", "status"));
  controlled.triggerVersionChange();

  assert.equal(await database.read("meta", "status"), "ready");
  assert.equal(controlled.openCount(), 2);
});

test("a silent mobile database open expires and a later call opens a fresh connection", async () => {
  const fake = createFakeIndexedDb();
  let opens = 0;
  const factory = { open(name: string, version?: number) {
    if (++opens === 1) return new EventTarget() as IDBOpenDBRequest;
    return fake.factory.open(name, version);
  }} as IDBFactory;
  const database = createWildzContinuityDatabase({ factory, name: "silent-open", timeoutMs: 15 });
  await assert.rejects(database.read("meta", "harvest"), /wildz_indexed_db_open_timeout/);
  assert.equal(await database.read("meta", "harvest"), null);
  assert.equal(opens, 2);
});

test("a stalled mobile write is aborted without publishing its uncommitted material", async () => {
  const fake = createFakeIndexedDb();
  const database = createWildzContinuityDatabase({ factory: fake.factory, name: "silent-completion", timeoutMs: 25 });
  const completion = fake.gateNextCompletion();
  const pending = database.transaction(["meta"], "readwrite", tx => tx.put("meta", "material", "harvest"));
  await completion.completionReached;
  await assert.rejects(pending, /wildz_indexed_db_transaction_timeout/);
  completion.releaseCompletion();
  assert.equal(await database.read("meta", "harvest"), null);
  assert.equal(fake.abortedTransactions, 1);
});

test("production prefix reads select only a bounded owner archive range before cloning values", async () => {
  const originalRange = globalThis.IDBKeyRange;
  globalThis.IDBKeyRange = {bound: (lower: string, upper: string) => ({includes: (key: IDBValidKey) => typeof key === "string" && key >= lower && key <= upper})} as unknown as typeof IDBKeyRange;
  try {
    const fake = createFakeIndexedDb();
    const database = createWildzContinuityDatabase({factory: fake.factory, name: "archive-prefix-read"});
    await database.transaction(["meta"], "readwrite", async tx => {
      await tx.put("meta", "other source", "source:large");
      await tx.put("meta", "alice:3", "archive:alice:3");
      await tx.put("meta", "other identity", "archive:bob:1");
      await tx.put("meta", "alice:1", "archive:alice:1");
      await tx.put("meta", "alice:2", "archive:alice:2");
    });
    const selected = await database.transaction(["meta"], "readonly", tx => {
      assert.equal(typeof tx.getAllByPrefix, "function");
      return tx.getAllByPrefix!<string>("meta", "archive:alice:", 2);
    });
    assert.deepEqual(selected, ["alice:1", "alice:2"]);
    assert.equal(fake.dump("meta").length, 5);
  } finally { globalThis.IDBKeyRange = originalRange; }
});

test("owner rows are atomic across reopen, rollback, concurrent saves, aliases and removals",async()=>{
  const fake = createFakeIndexedDb();
  const open = ()=>createWildzContinuityDatabase({factory:fake.factory,name:"owner-rows"});
  const db = open();
  const key = "wildz:key:keeper";
  const row = Object.freeze({id:"held",history:"exact"});
  const event = Object.freeze({type:"build",data:"shared"});
  const first = {schema:"receiz.wildz.owner_state.v1",playState:{
    player:{x:1},inventory:[row],actionHistory:[Object.freeze({id:"event"})],
    ownedWorldAdditions:{creations:{},creationEvents:{one:event,two:event}}
  }};
  const put = (value:unknown)=>db.transaction(["ownerStates"],"readwrite",tx=>tx.put("ownerStates",value,key));
  await put(first);
  const bodyKeys = ()=>fake.dump("ownerBodies").map(([k])=>k);
  const original = bodyKeys();
  assert.equal(original.length,3);
  assert.deepEqual(await open().read("ownerStates",key),first);
  const move = {...first,playState:{...first.playState,player:{x:2}}};
  await db.transaction(["ownerStates"],"readwrite",async tx=>{
    const prior = await tx.ownerForSave!(key) as typeof first;
    assert.equal(prior.playState.inventory[0],row);
    await tx.put("ownerStates",move,key);
  });
  assert.deepEqual(bodyKeys(),original);
  const added = Object.freeze({id:"new",history:"new"});
  const next = {...move,playState:{...move.playState,inventory:[added,row]}};
  await put(next);
  assert.equal(bodyKeys().length,4);
  assert.ok(original.every(id=>bodyKeys().includes(id)));
  const cold = open();
  assert.deepEqual(await cold.read("ownerStates",key),next);
  await assert.rejects(db.transaction(["ownerStates"],"readwrite",async tx=>{
    await tx.put("ownerStates",first,key);
    throw Error("interrupted");
  }),/interrupted/);
  assert.deepEqual(await cold.read("ownerStates",key),next);
  const changed = {...first,playState:{...first.playState,inventory:[{id:"held",history:"changed"}]}};
  await cold.transaction(["ownerStates"],"readwrite",tx=>tx.put("ownerStates",changed,key));
  await db.transaction(["ownerStates"],"readwrite",async tx=>{
    assert.deepEqual(await tx.ownerForSave!(key),changed);
    assert.deepEqual(await tx.getAll("ownerStates"),[changed]);
    await tx.delete("ownerStates",key);
  });
  assert.equal(bodyKeys().length,0);
  assert.equal(await cold.read("ownerStates",key),null);
});

test("map, progress, materials and receipt tables keep exact unchanged bodies across movement", async () => {
  const fake = createFakeIndexedDb();
  const open = () => createWildzContinuityDatabase({factory:fake.factory,name:"table-save"});
  const db = open();
  const current = {schema:"receiz.wildz.owner_state.v1",receipts:[{eventId:"owned"}],playState:{
    player:{x:1},livingProgress:{a:{xp:2}},pendingTravelGrowthEvents:[{at:1}],
    explorationAtlas:{points:[[0,2]]},playerNourishment:{food:3},
    ownedWorldAdditions:{materialLots:{lot:{quantity:8}},harvestedSources:{tree:{at:1}}}
  }};
  const save = () => db.transaction(["ownerStates"],"readwrite",async tx=>{
    await tx.ownerForSave!("scope");
    await tx.put("ownerStates",current,"scope");
  });
  const keys = () => fake.dump("ownerBodies").map(([k])=>k);
  await save();
  const original = keys();
  assert.equal(original.length,7);
  current.playState.player.x++;
  await save();
  assert.deepEqual(keys(),original);
  current.playState.ownedWorldAdditions.materialLots.lot.quantity++;
  await save();
  assert.equal(keys().filter(k=>!original.includes(k)).length,1);
  assert.equal(keys().length,original.length);
  const persisted = structuredClone(current);
  current.playState.explorationAtlas.points.push([2,7]);
  const reopened = await open().read("ownerStates","scope");
  assert.deepEqual(reopened,persisted);
  assert.equal(JSON.stringify(reopened), JSON.stringify(persisted));
  await save();
  assert.deepEqual(await open().read("ownerStates","scope"),current);
});

test("movement keeps archived directories stable and a concurrent edit replaces only its own page", async t => {
  const original = globalThis.IDBKeyRange;
  let ranges = 0;
  globalThis.IDBKeyRange = {bound: (lower:string,upper:string)=>{
    ranges++;
    return {includes:(k:IDBValidKey)=>typeof k==="string" && k>=lower && k<=upper};
  }} as unknown as typeof IDBKeyRange;
  t.after(()=>{globalThis.IDBKeyRange=original;});
  const fake = createFakeIndexedDb();
  const open = () => createWildzContinuityDatabase({factory:fake.factory,name:"paged-owner"});
  const db = open(), key = "private-owner";
  const inventory: Readonly<{id:number;evidence:string}>[] = Array.from({length:270},(_,id)=>Object.freeze({id,evidence:"held"}));
  const record = {schema:"receiz.wildz.owner_state.v1",playState:{inventory,player:{x:0}}};
  const put = (value:unknown)=>db.transaction(["ownerStates"],"readwrite",tx=>tx.put("ownerStates",value,key));
  await put(record);
  const keys = ()=>fake.dump("ownerBodies").map(([k])=>k);
  const first = keys();
  assert.equal(first.length,273);
  assert.ok(JSON.stringify(fake.dump("ownerStates")).length<1000);
  record.playState.player.x++;
  await put(record);
  assert.deepEqual(keys(),first);
  assert.deepEqual(await open().read("ownerStates",key),record);
  assert.ok(ranges>0);
  inventory[140] = Object.freeze({id:140,evidence:"edited"});
  await put(record);
  assert.equal(keys().filter(id=>!first.includes(id)).length,2);
  const other = open();
  const reordered = {...record,playState:{...record.playState,inventory:[...inventory].reverse()}};
  await assert.rejects(db.transaction(["ownerStates"],"readwrite",async tx=>{
    await tx.put("ownerStates",reordered,key);
    throw Error("rollback");
  }),/rollback/);
  assert.deepEqual(await other.read("ownerStates",key),record);
  await other.transaction(["ownerStates"],"readwrite",tx=>tx.put("ownerStates",reordered,key));
  await db.transaction(["ownerStates"],"readwrite",async tx=>{
    assert.deepEqual(await tx.ownerForSave!(key),reordered);
    assert.deepEqual(await tx.getAll("ownerStates"),[reordered]);
    await tx.delete("ownerStates",key);
  });
  assert.deepEqual(keys(),[]);
});

test("movement writes only the live journal entry and exact scalar changes across reorder, rollback and a cold reader", async () => {
  const fake=createFakeIndexedDb();
  const open=()=>createWildzContinuityDatabase({factory:fake.factory,name:"motion-owner"});
  const db=open(), key="keeper";
  const history=Array.from({length:7929},(_,i)=>Object.freeze({id:String(i),detail:"x".repeat(210)}));
  const inventory=Array.from({length:110},(_,i)=>Object.freeze({id:i}));
  const first={schema:"receiz.wildz.owner_state.v1",updatedAt:"start",playState:{
    inventory,actionHistory:history,journeyJournal:{events:["entry"]},player:{x:0},playerBreaths:{day:7,energy:3},energy:3
  }};
  const put=(record:unknown)=>db.transaction(["ownerStates"],"readwrite",tx=>tx.put("ownerStates",record,key));
  const bodies=()=>new Set(fake.dump("ownerBodies").map(([k])=>k));
  await put(first);
  const base=bodies();
  let saved=first, written=0;
  for(let i=1;i<=12;i++) {
    const next={...first,updatedAt:String(i),playState:{
      inventory,actionHistory:[...history,Object.freeze({id:"trip",detail:String(i)})],
      player:{x:i},playerBreaths:{day:7,energy:3-i/10},energy:3-i/10,journeyJournal:first.playState.journeyJournal
    }};
    const old=bodies();
    await db.transaction(["ownerStates"],"readwrite",async tx=>{
      assert.deepEqual(await tx.ownerForSave!(key),saved);
      await tx.put("ownerStates",next,key);
    });
    const changes=fake.dump("ownerBodies").filter(([k])=>!old.has(k));
    assert.equal(changes.length,1);
    written+=JSON.stringify(fake.dump("ownerStates")).length+JSON.stringify(changes).length;
    saved=next;
  }
  assert.ok(written<20000);
  assert.equal(bodies().size,base.size+1);
  assert.equal(JSON.stringify(await open().read("ownerStates",key)),JSON.stringify(saved));
  const edit={...saved,playState:{...saved.playState,playerBreaths:undefined,extra:null,
    actionHistory:saved.playState.actionHistory.slice(0,7681)}};
  await assert.rejects(db.transaction(["ownerStates"],"readwrite",async tx=>{
    await tx.put("ownerStates",edit,key);
    throw Error("rollback");
  }),/rollback/);
  assert.deepEqual(await open().read("ownerStates",key),saved);
  await open().transaction(["ownerStates"],"readwrite",tx=>tx.put("ownerStates",edit,key));
  await db.transaction(["ownerStates"],"readwrite",async tx=>{
    assert.deepEqual(await tx.ownerForSave!(key),edit);
    assert.deepEqual(await tx.getAll("ownerStates"),[edit]);
    await tx.delete("ownerStates",key);
  });
  assert.equal(bodies().size,0);
});

test("row updates preserve unrelated creature and material bodies across coalescing, rollback and owner changes",async()=>{
  const {normalizeWildsActivityHistory,appendWildsActivity}=await import("../src/features/play/wallet/wilds-activity-history");
  const fake=createFakeIndexedDb(), open=()=>createWildzContinuityDatabase({factory:fake.factory,name:"row-movement"});
  const db=open(), key="owner";
  const rows=Object.fromEntries(Array.from({length:140},(_,i)=>["item"+i,Object.freeze({value:i})]));
  const lots=Object.fromEntries(Array.from({length:140},(_,i)=>["lot"+i,Object.freeze({amount:i})]));
  const activity=normalizeWildsActivityHistory([{kind:"activity",id:"trip",title:"Travel",detail:"step",uPulse:1,authority:"local"}]);
  const record={schema:"receiz.wildz.owner_state.v1",playState:{inventory:[],actionHistory:activity,
    player:{x:0},adventureConditions:rows,ownedWorldAdditions:{materialLots:lots}}};
  const save=async (k=key,abort=false)=>db.transaction(["ownerStates"],"readwrite",async tx=>{
    await tx.ownerForSave!(k);
    await tx.put("ownerStates",record,k);
    if (abort) throw Error("rollback");
  });
  const bodies=()=>new Map(fake.dump("ownerBodies"));
  await save();
  const initial=bodies();
  const moved=structuredClone(record);
  record.playState.player.x=2;
  record.playState.actionHistory=appendWildsActivity(activity,{...activity[0]!,uPulse:2});
  await save(key,true).then(()=>assert.fail(),e=>assert.match(e.message,/rollback/));
  assert.deepEqual(await open().read("ownerStates",key),moved);
  await save();
  assert.deepEqual(await open().read("ownerStates",key),record);
  const retained=[...initial].filter(([,v])=>v && typeof v==="object" && ("amount" in v || "value" in v && typeof v.value==="number"));
  assert.equal(retained.length,280);
  rows.item77=Object.freeze({value:800});
  lots.lot6=Object.freeze({amount:900});
  await save();
  const next=bodies();
  assert.equal(retained.filter(([k])=>next.has(k)).length,278);
  assert.deepEqual(await open().read("ownerStates",key),record);
  await save("other");
  assert.deepEqual(await open().read("ownerStates","other"),record);
  await db.transaction(["ownerStates"],"readwrite",async tx=>{
    await tx.delete("ownerStates",key);
    await tx.delete("ownerStates","other");
  });
  assert.equal(bodies().size,0);
});

test("motion snapshots require the exact committed row set and live values across tabs and rollback", async()=>{
  const {normalizeWildsActivityHistory,appendWildsActivity}=await import("../src/features/play/wallet/wilds-activity-history");
  const fake=createFakeIndexedDb(), open=()=>createWildzContinuityDatabase({factory:fake.factory,name:"snapshot-owner"});
  const first=open(), other=open(), key="keeper";
  const row={id:"a",kind:"activity" as const,title:"Travel",authority:"local" as const,uPulse:1,detail:"step"};
  const actionHistory=normalizeWildsActivityHistory(Array.from({length:129},(_,i)=>({...row,id:String(i)})));
  const inventory=Object.freeze(Array.from({length:150},(_,i)=>Object.freeze({id:i})));
  const record={schema:"receiz.wildz.owner_state.v1",playState:{player:{x:0},inventory,actionHistory}};
  const write=(db:typeof first,value:unknown)=>db.transaction(["ownerStates"],"readwrite",async tx=>{
    await tx.put("ownerStates",value,key);
    return tx.ownerSnapshot!(key);
  });
  const read=()=>first.transaction(["ownerStates"],"readwrite",async tx=>{
    const value=await tx.ownerForSave!(key);
    return {value,snapshot:tx.ownerSnapshot!(key)};
  });
  const original=await write(first,record);
  assert.ok(original);
  assert.equal((await read()).snapshot,original);
  const next={...record,playState:{...record.playState,actionHistory:appendWildsActivity(actionHistory,row)}};
  await assert.rejects(first.transaction(["ownerStates"],"readwrite",async tx=>{
    await tx.put("ownerStates",next,key);
    throw Error("abort");
  }),/abort/);
  assert.equal((await read()).snapshot,original);
  assert.deepEqual(await open().read("ownerStates",key),record);
  const saved=await write(first,next);
  assert.ok(saved && saved!==original);
  assert.equal((await read()).snapshot,saved);
  assert.deepEqual(await open().read("ownerStates",key),next);
  const changed={...next,playState:{...next.playState,player:{x:11},inventory:inventory.slice().reverse()}};
  await write(other,changed);
  assert.deepEqual(await read(),{value:changed,snapshot:undefined});
  assert.deepEqual(await open().read("ownerStates",key),changed);
});

test("combined cold reads require every key in order and recover exact bodies from partial or interleaved ranges",async t=>{
  const original = globalThis.IDBKeyRange;
  globalThis.IDBKeyRange = {bound:(a:string,b:string)=>({
    includes:(key:IDBValidKey)=>typeof key==="string" && key>=a && key<=b
  })} as unknown as typeof IDBKeyRange;
  t.after(()=>{globalThis.IDBKeyRange=original;});
  let calls=0;
  const fake=createFakeIndexedDb(batch=>{
    calls++;
    if (calls===1) return batch.slice(1);
    if (calls===2) return batch.reverse();
    if (calls===3) return [{key:"other",value:{foreign:true}},...batch.slice(1)];
    return batch;
  });
  const open=()=>createWildzContinuityDatabase({factory:fake.factory,name:"batch-reader"});
  const record={schema:"receiz.wildz.owner_state.v1",playState:{
    inventory:Array.from({length:270},(_,id)=>({id,evidence:"row"+id}))
  }};
  await open().transaction(["ownerStates"],"readwrite",tx=>tx.put("ownerStates",record,"one"));
  assert.deepEqual(await open().read("ownerStates","one"),record);
  assert.ok(calls>3);
});

test("the private opening reader reuses immutable bodies through the first delta, never a stale header",async()=>{
  const fake=createFakeIndexedDb();
  const open=()=>createWildzContinuityDatabase({factory:fake.factory,name:"opening-delta"});
  const db=open(),other=open();
  const write=(target:typeof db,record:unknown,key="owner")=>target.transaction(["ownerStates"],"readwrite",tx=>tx.put("ownerStates",record,key));
  const read=(key="owner")=>db.transaction(["ownerStates"],"readonly",tx=>tx.ownerForSave!(key));
  const keys=()=>new Set(fake.dump("ownerBodies").map(([id])=>id));
  const crew={members:[{history:["first","second"]}]};
  const original={schema:"receiz.wildz.owner_state.v1",playState:{
    adventureConditions:{},hearttreeConditions:{},inventory:Array.from({length:160},(_,i)=>({id:i,events:[i]})),
    quarantinedInventory:[{evidence:["held"]}],
    ownedWorldAdditions:{creations:{a:crew},creationEvents:{a:{payload:{record:crew}}},burrows:{b:crew}}
  }};
  await write(other,original);
  const before=keys();
  const opening=await db.transaction(["ownerStates"],"readonly",tx=>tx.ownerForOpening!("owner"));
  const source=opening.take()!;
  assert.equal(opening.take(),undefined);
  const opened={schema:original.schema,playState:{...source.playState,adventureConditions:{},hearttreeConditions:{}}} as unknown as typeof original;
  assert.deepEqual(opened.playState.inventory,original.playState.inventory);
  assert.throws(()=>opened.playState.inventory[0]!.events.push(999));
  assert.throws(()=>opened.playState.ownedWorldAdditions.creations.a.members[0]!.history.push("forged"));
  const held=await read() as typeof original;
  assert.equal(held.playState.inventory[12],opened.playState.inventory[12]);
  assert.equal(held.playState.quarantinedInventory[0],opened.playState.quarantinedInventory[0]);
  assert.equal(held.playState.ownedWorldAdditions.burrows.b,opened.playState.ownedWorldAdditions.burrows.b);
  const inventory=opened.playState.inventory.slice().reverse();
  inventory.splice(20,1,{id:139,events:[123]});
  const changed={...opened,playState:{...opened.playState,inventory}};
  await write(db,changed);
  assert.equal([...keys()].filter(key=>before.has(key)).length>=163,true);
  assert.deepEqual(await open().read("ownerStates","owner"),changed);
  await write(other,original,"second");
  assert.deepEqual(await read("second"),original);
  const updated=structuredClone(changed);
  updated.playState.inventory.splice(8,2,{id:999,events:[11]});
  updated.playState.ownedWorldAdditions.burrows.b.members[0]!.history.push("later");
  await write(other,updated);
  assert.deepEqual(await read(),updated);
  const ordinary=await db.read<typeof original>("ownerStates","owner");
  ordinary!.playState.inventory[0]!.events.push(321);
  assert.deepEqual(await read(),updated);
});
