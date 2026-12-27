import assert from "node:assert/strict";
import { test } from "node:test";
import { prepareAndPersistWildsWorldOutboxEntry, type WildsWorldOutboxEntry } from "../src/features/play/wilds-world-outbox.js";
import { createWildsWorldWorkerClient } from "../src/features/play/wilds-world-work-client.js";
import { initialWildsWorldProjection } from "../src/features/play/wilds-world-state.js";
import { createWildsConstructionProject, verifyWildsConstructionProject } from "../src/features/play/wilds-construction-project.js";
import { retainReceivedWildsWorldProofs } from "../src/features/play/wilds-received-proof-immutability.js";
import { encodeWildsWorldWorkerResult } from "../src/features/play/wilds-world-worker-transfer.js";
import { performWildsWorldWork } from "../src/features/play/wilds-world-work.js";

test("admitting another action transfers only changed world fields and retains exact immutable proofs", async () => {
  type Port = ReturnType<NonNullable<Parameters<typeof createWildsWorldWorkerClient>[0]>>;
  const project = createWildsConstructionProject({ ownerReceizId: "keeper", name: "Saved house", region: { x: 0, z: 0 }, kaiUPulse: 1 });
  const base = retainReceivedWildsWorldProofs({ ...initialWildsWorldProjection(), constructionProjects: { [project.projectId]: project } });
  let wire: unknown;
  const worker: Port = { onmessage: null, onerror: null, terminate() {}, postMessage(message) {
    const request = structuredClone(message);
    assert.ok("base" in request.work);
    const next = { ...request.work.base, revision: 1, materialCustody: { lot: "keeper" } };
    wire = encodeWildsWorldWorkerResult(request.work, next);
    queueMicrotask(() => worker.onmessage?.({ data: { id: request.id, ok: true, value: structuredClone(wire) } } as MessageEvent));
  } };
  const client = createWildsWorldWorkerClient(() => worker);
  try {
    const pending = client.run({ kind: "restore", actorId: "keeper", base });
    base.constructionProjects = {};
    const restored = await pending as typeof base;
    assert.equal(restored.constructionProjects[project.projectId], project, "unchanged frozen evidence keeps its admitted identity");
    assert.notEqual(restored.constructionProjects, base.constructionProjects, "mutable caller maps are captured at dispatch");
    assert.equal(restored.revision, 1);
    assert.deepEqual(restored.materialCustody, { lot: "keeper" });
    assert.equal(JSON.stringify(wire).includes(project.head), false, "unchanged construction proofs never make a round trip");
  } finally { client.close(); }
});

test("received worker proofs retain immutability without freezing caller state or admitting altered evidence", async () => {
  let id = 0;
  const port = { onmessage: null, onerror: null, postMessage(message: { id: number }) { id = message.id; }, terminate() {} } as unknown as ReturnType<NonNullable<Parameters<typeof createWildsWorldWorkerClient>[0]>>;
  const client = createWildsWorldWorkerClient(() => port);
  const project = createWildsConstructionProject({ ownerReceizId: "keeper", name: "House", region: { x: 0, z: 0 }, kaiUPulse: 1 });
  const caller = structuredClone({ ...initialWildsWorldProjection(), constructionProjects: { [project.projectId]: project } });
  const received = structuredClone(caller);
  const pending = client.run({ kind: "restore", actorId: "keeper", base: caller });
  port.onmessage!({ data: { id, ok: true, value: received } } as MessageEvent);
  const restored = await pending as typeof caller;
  assert.ok(Object.isFrozen(restored.constructionProjects[project.projectId]));
  assert.ok(Object.isFrozen(restored.constructionProjects[project.projectId]!.permissions));
  assert.equal(Object.isFrozen(restored.constructionProjects), false, "projection maps remain editable through ordinary world reducers");
  assert.equal(Object.isFrozen(caller.constructionProjects[project.projectId]), false, "only the receiver's private clone is frozen");
  assert.ok(verifyWildsConstructionProject(restored.constructionProjects[project.projectId]));
  const tampered = structuredClone(caller);
  Object.assign(tampered.constructionProjects[project.projectId]!.permissions, { remove: !project.permissions.remove });
  const invalid = client.run({ kind: "restore", actorId: "keeper", base: caller });
  port.onmessage!({ data: { id, ok: true, value: tampered } } as MessageEvent);
  const invalidResult = await invalid as typeof caller;
  assert.equal(verifyWildsConstructionProject(invalidResult.constructionProjects[project.projectId]), false, "immutability never supplies proof authority");
  client.close();
});

test("world worker matches out-of-order replies to their requests", async () => {
  const sent: { id: number }[] = [];
  const port = { onmessage: null, onerror: null, postMessage: (message: { id: number }) => { sent.push(message); }, terminate() {} } as unknown as ReturnType<NonNullable<Parameters<typeof createWildsWorldWorkerClient>[0]>>;
  const client = createWildsWorldWorkerClient(() => port);
  const first = client.run({ kind: "read", actorId: "first" });
  const second = client.run({ kind: "read", actorId: "second" });
  port.onmessage!({ data: { id: sent[1]!.id, ok: true, value: ["second"] } } as MessageEvent);
  port.onmessage!({ data: { id: sent[0]!.id, ok: true, value: ["first"] } } as MessageEvent);
  assert.deepEqual(await first, ["first"]);
  assert.deepEqual(await second, ["second"]);
  client.close();
});

test("saved construction terrain is projected through the world worker with the existing source projector", async () => {
  type Port = ReturnType<NonNullable<Parameters<typeof createWildsWorldWorkerClient>[0]>>;
  type ReplyEvent = Parameters<NonNullable<Port["onmessage"]>>[0];
  const world = initialWildsWorldProjection();
  const expected = await performWildsWorldWork({ kind: "construction-terrain", world });
  let posted: string | null = null;
  let worker: Port;
  worker = { onmessage: null, onerror: null, terminate() {}, postMessage(message) {
    const request = structuredClone(message);
    posted = request.work.kind;
    assert.equal(request.work.kind, 'construction-terrain');
    void performWildsWorldWork(request.work).then(value => worker.onmessage?.({
      data: { id: request.id, ok: true, value: structuredClone(value) }
    } as ReplyEvent));
  } };
  const client = createWildsWorldWorkerClient(() => worker);
  try {
    const actual = await client.run({ kind: "construction-terrain", world });
    assert.equal(posted, "construction-terrain");
    assert.deepEqual(actual, expected);
  } finally { client.close(); }
});

test("world worker rejects interrupted writes rather than replaying uncertain mutations", async () => {
  let terminated = false;
  const port = { onmessage: null, onerror: null, postMessage() {}, terminate() { terminated = true; } } as unknown as ReturnType<NonNullable<Parameters<typeof createWildsWorldWorkerClient>[0]>>;
  const client = createWildsWorldWorkerClient(() => port);
  const pending = client.run({ kind: "acknowledge", actorId: "keeper", commandId: "command:one" });
  const rejection = assert.rejects(pending, /wilds_world_worker_interrupted/);
  port.onerror!({ preventDefault() {} } as ErrorEvent);
  await rejection;
  assert.equal(terminated, true);
});

test("world worker propagates admission errors without accepting a projection", async () => {
  let id = 0;
  const port = { onmessage: null, onerror: null, postMessage(message: { id: number }) { id = message.id; }, terminate() {} } as unknown as ReturnType<NonNullable<Parameters<typeof createWildsWorldWorkerClient>[0]>>;
  const client = createWildsWorldWorkerClient(() => port);
  const pending = client.run({ kind: "read", actorId: "keeper" });
  port.onmessage!({ data: { id, ok: false, error: "invalid_source" } } as MessageEvent);
  await assert.rejects(pending, /invalid_source/);
  client.close();
});

test("closing during received-proof preparation rejects recovery and ignores its late result", async () => {
  let id = 0;
  const port = { onmessage: null, onerror: null, postMessage(message: { id: number }) { id = message.id; }, terminate() {} } as unknown as ReturnType<NonNullable<Parameters<typeof createWildsWorldWorkerClient>[0]>>;
  const client = createWildsWorldWorkerClient(() => port);
  const world = initialWildsWorldProjection();
  const pending = client.run({ kind: "restore", actorId: "keeper", base: world });
  const rejected = assert.rejects(pending, /wilds_world_worker_interrupted/);
  port.onmessage!({ data: { id, ok: true, value: structuredClone(world) } } as MessageEvent);
  client.close();
  await rejected;
  await new Promise<void>(resolve => setTimeout(resolve, 0));
});

test("ordinary admission prepares and persists through one worker request", async () => {
  type Port = ReturnType<NonNullable<Parameters<typeof createWildsWorldWorkerClient>[0]>>;
  type ReplyEvent = Parameters<NonNullable<Port["onmessage"]>>[0];
  const posted: string[] = [];
  const persisted: string[] = [];
  const worker: Port = {
    onmessage: null,
    onerror: null,
    terminate() {},
    postMessage(message) {
      const request = structuredClone(message);
      posted.push(request.work.kind);
      queueMicrotask(() => {
        void (async () => {
          if (request.work.kind !== "prepare-persist") throw new Error("unexpected work");
          return prepareAndPersistWildsWorldOutboxEntry(request.work.base, request.work.entry, request.work.anchorId, async entry => {
            persisted.push(entry.command.commandId);
          });
        })().then(
          value => worker.onmessage?.({ data: { id: request.id, ok: true, value: structuredClone(encodeWildsWorldWorkerResult(request.work, value)) } } as ReplyEvent),
          error => worker.onmessage?.({ data: { id: request.id, ok: false, error: error instanceof Error ? error.message : "unknown" } } as ReplyEvent)
        );
      });
    }
  };
  const client = createWildsWorldWorkerClient(() => worker);
  const entry: WildsWorldOutboxEntry = {
    schema: "receiz.wilds_world_outbox_entry.v1",
    actorId: "global_keeper.receiz.id",
    guestId: "guest-12345678",
    command: { type: "construction.project.create", commandId: "command:one-worker-hop", name: "One worker hop", region: { x: 0, z: 0 } },
    queuedAt: "2026-07-19T12:00:00.000Z"
  };
  const result = await client.run({ kind: "prepare-persist", base: initialWildsWorldProjection(), entry });
  assert.deepEqual(posted, ["prepare-persist"]);
  assert.deepEqual(persisted, [entry.command.commandId]);
  assert.equal((result as { projection: { revision: number } }).projection.revision, 1);
  client.close();
});

test("opening the builder starts only one world worker and never posts a speculative command",async()=>{
  type Port=ReturnType<NonNullable<Parameters<typeof createWildsWorldWorkerClient>[0]>>;
  let starts=0,stops=0;
  const ids:number[]=[];
  const client=createWildsWorldWorkerClient(()=>{
    starts++;
    const port:Port={onmessage:null,onerror:null,terminate(){stops++;},postMessage({id}){
      ids.push(id);
      queueMicrotask(()=>port.onmessage?.({data:{id,ok:true,value:[]}} as MessageEvent));
    }};
    return port;
  });
  client.warm();client.warm();
  assert.equal(starts,1);
  assert.deepEqual(ids,[]);
  const pending=client.run({kind:'read',actorId:'keeper'});
  client.warm();
  assert.deepEqual(await pending,[]);
  assert.deepEqual(ids,[1]);
  assert.equal(starts,1);
  client.close();
  assert.equal(stops,1);
});

test("an unavailable speculative worker can retry on the real request",async()=>{
  let attempts=0;
  const client=createWildsWorldWorkerClient(()=>{
    if(++attempts===1)throw Error('transient');
    return {onmessage:null,onerror:null,terminate(){},postMessage({id}){
      this.onmessage?.({data:{id,ok:true,value:[]}} as MessageEvent);
    }};
  });
  client.warm();
  assert.deepEqual(await client.run({kind:'read',actorId:'keeper'}),[]);
  assert.equal(attempts,2);
  client.close();
});
