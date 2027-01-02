import assert from "node:assert/strict";
import test from "node:test";
import { isDeeplyFrozenPlainProofData, parsePinnedProofPage, takeOpeningCardText } from "../src/features/play/immutable-proof-data";
import { ownerPages, receiveOwnerPages, takeOpeningTable } from "../src/lib/storage/wildz-owner-pages";
import { readOpeningOwner } from "../src/lib/storage/wildz-opening-owner";
import { prepareOpeningCards } from "../src/features/identity/wildz-inventory-memory";
import { isAdmittedWildsCard } from "../src/features/play/admitted-inventory";
import { createOwnerBoundInitialPlayState } from "../src/features/play/game-state";
import { createStoredWildzPlayState, loadWildzRestoredOwnerState } from "../src/features/identity/wildz-restore";
import { wildzOwnerScope, type WildzIdentitySession } from "../src/lib/receiz/wildz-identity-repository";
import { createMemoryWildzContinuityDatabase } from "./support/memory-wildz-continuity-database";

type Frame = Parameters<ReturnType<typeof receiveOwnerPages>>[0];
function pages(source: unknown) {
  return Array.from(ownerPages(source), frame => structuredClone(frame));
}

const source = {
  keyId: "keeper-key", actorId: "keeper",
  playState: {
    inventory: Array.from({length: 129}, (_, id) => ({ id, carried: { history: [id, id + 1] } })),
    adventureConditions: Object.fromEntries(Array.from({length: 150}, (_, i) => ["id" + i, { fatigue: i }])),
    hearttreeConditions: { ["__proto__"]: { alive: true }, constructor: null },
    media: new Uint8Array([0, 254, 255]), optional: undefined
  }
};

test("ordered owner pages preserve every card, history, media and table without changing the source", () => {
  const frames = pages(source);
  const sizes: number[] = [];
  const receive = receiveOwnerPages(cards => sizes.push(cards.length));
  for (const frame of frames.slice(0, -1)) assert.equal(receive(frame), undefined);
  const result = receive(frames.at(-1)!);
  assert.deepEqual(result?.value, source);
  assert.deepEqual(sizes, [64, 64, 1]);
  assert.throws(() => receive(frames.at(-1)!));
  assert.equal(source.playState.inventory.length, 129);
  for (const value of [null, {playState: {inventory: []}}]) {
    assert.deepEqual(receiveOwnerPages(() => assert.fail())(pages(value)[0]!), { value });
  }
});

test("truncated, replayed and out-of-order pages cannot complete a restore", () => {
  for (const method of ["drop","replay","swap","missing-table"]) {
    const frames = pages(source);
    if (method === "drop") frames.splice(2, 1);
    if (method === "replay") frames.splice(2, 0, frames[1]!);
    if (method === "swap") [frames[1], frames[2]] = [frames[2]!, frames[1]!];
    if (method === "missing-table") frames.splice(-2, 1);
    const receive = receiveOwnerPages(() => {});
    assert.throws(() => frames.forEach(receive), /wildz_owner_read_incomplete/);
  }
});

test("an interrupted or unavailable owner worker reopens the local record once", async () => {
  let fallbacks = 0, stopped = 0;
  const fallback = async () => { fallbacks++; return source; };
  const frames = pages(source);
  const worker = {
    terminate() { stopped++; }, onmessage: null, onerror: null, onmessageerror: null,
    postMessage(scope: string) {
      if (scope === "next") return;
      assert.equal(scope, "scope");
      const emit = (data: Frame) => (this as unknown as Worker).onmessage!(new MessageEvent("message", {data}));
      emit(frames[0]!);
      emit(frames[1]!);
      emit(frames.at(-1)!);
    }
  };
  assert.equal(await readOpeningOwner("scope", fallback, () => {}, () => worker), source);
  assert.equal(stopped, 1);
  assert.equal(await readOpeningOwner("scope", fallback, () => {}, () => { throw Error("offline"); }), source);
  assert.equal(fallbacks, 2);
});

test("overlapping page preparation grants no admission and cannot substitute a different owner or changed bytes", async () => {
  const session: WildzIdentitySession = { schema: "receiz.wildz.identity_session.v1", keyId: "owner-key",
    actorId: "owner_keeper", username: "owner_keeper", displayName: "Keeper", portableStateStatus: "verified",
    localAuthority: "verified", remoteStatus: "offline", createdAt: "2026-08-11T12:00:00.000Z" };
  const database = createMemoryWildzContinuityDatabase();
  const record = structuredClone(createStoredWildzPlayState(session, createOwnerBoundInitialPlayState(session.actorId, session.createdAt)));
  const scope = wildzOwnerScope(session.keyId, session.actorId);
  await database.transaction(["ownerStates"], "readwrite", tx => tx.put("ownerStates", record, scope));
  const first = await loadWildzRestoredOwnerState({database, session});
  assert.ok(first);
  const openingRead = async () => {
    const copy = structuredClone(record);
    prepareOpeningCards(copy.playState.inventory);
    assert.ok(Object.isFrozen(copy.playState.inventory[0]!.manifest));
    assert.equal(isAdmittedWildsCard(copy.playState.inventory[0]!), false);
    return copy;
  };
  assert.deepEqual((await loadWildzRestoredOwnerState({ database, session, openingRead }))?.playState, first.playState);
  record.playState.inventory[0]!.manifest.name = "changed bytes";
  const restored = await loadWildzRestoredOwnerState({ database, session, openingRead });
  assert.ok(restored);
  assert.ok(restored.playState.inventory.every(card => card.manifest.name !== "changed bytes"));
  assert.equal(await loadWildzRestoredOwnerState({database, session: {...session, actorId: "different"}, openingRead}), null);
});

test("plain pages arrive deeply pinned, native-only values arrive unchanged", () => {
  const first = pages(source)[1]!;
  assert.ok("json" in first);
  const receive = receiveOwnerPages(cards => {
    const row = cards[0] as typeof source.playState.inventory[number];
    assert.ok(Object.isFrozen(row) && Object.isFrozen(row.carried.history));
    assert.deepEqual(row, source.playState.inventory[row.id]);
  });
  for (const frame of pages(source)) receive(frame);

  const special = [undefined, -0, Number.NaN, Infinity, new Date(0), new Uint8Array([0,255]),
    new Array(3), new Map([["key", 2]]), { preserved: undefined }];
  for (const value of special) {
    const input = structuredClone(source);
    Object.assign(input.playState.inventory[2]!, { value });
    const frames = pages(input);
    assert.ok("rows" in frames[1]!);
    const read = receiveOwnerPages(() => {});
    for (const frame of frames.slice(0, -1)) read(frame);
    assert.deepEqual(read(frames.at(-1)!)?.value, input);
  }
});

test("opening wire text is tied to the immutable parsed card and consumed once", () => {
  const original = [{ name: "Éclair 🌿", carried: ["木".repeat(34000)] }, { id: "separate" }];
  const texts = original.map(card => JSON.stringify(card));
  const cards = parsePinnedProofPage(texts) as typeof original;
  assert.deepEqual(cards, original);
  assert.throws(() => cards[0]!.carried!.push("new"));
  assert.equal(takeOpeningCardText(original[0]!), undefined);
  assert.equal(takeOpeningCardText(cards[1]!), texts[1]);
  assert.equal(takeOpeningCardText(cards[0]!), texts[0]);
  assert.equal(takeOpeningCardText(cards[0]!), undefined);
  assert.throws(() => parsePinnedProofPage(["{"]));
  assert.throws(() => parsePinnedProofPage([{} as string]));
});

test("only complete private JSON condition tables can skip one duplicate copy", () => {
  const frames = pages(source);
  const header = frames[0]!;
  assert.ok(header.kind === "start");
  const receive = receiveOwnerPages(() => {});
  receive(header);
  const initial = header.value.playState as typeof source.playState;
  initial.adventureConditions.added = { fatigue: 100 };
  for (const frame of frames.slice(1, -1)) receive(frame);
  const result = receive(frames.at(-1)!)?.value as typeof source;
  assert.deepEqual(result, source);
  assert.equal(takeOpeningTable(initial.adventureConditions), false);
  assert.equal(takeOpeningTable(result.playState.adventureConditions), true);
  assert.equal(takeOpeningTable(result.playState.adventureConditions), false);
  assert.throws(() => receiveOwnerPages(() => {})(header), /wildz_owner_read_incomplete/);
  const native = pages({ ...source, playState: { ...source.playState, adventureConditions: { row: new Uint8Array([1]) } } });
  const consume = receiveOwnerPages(() => {});
  for (const frame of native.slice(0, -1)) consume(frame);
  const next = consume(native.at(-1)!)?.value as typeof source;
  assert.equal(takeOpeningTable(next.playState.adventureConditions), false);
});

test("the opening reader keeps complete growth across pages and preserves absent legacy growth", () => {
  const livingProgress = Object.fromEntries(Array.from({ length: 513 }, (_, i) => ["asset" + i, { eventIds: ["growth" + i] }]));
  const full = { ...source, playState: { ...source.playState, livingProgress } };
  for (const value of [full, source]) {
    const receive = receiveOwnerPages(() => {});
    const frames = pages(value);
    for (const frame of frames.slice(0, -1)) receive(frame);
    const result = receive(frames.at(-1)!)?.value as typeof full;
    assert.deepEqual(result, value);
    if (value === full) assert.equal(takeOpeningTable(result.playState.livingProgress), true);
  }
});

test("opening a page hashes each complete UTF-8 card independently, including large cards", async t => {
  const texts = ["Éclair 🌿", "木".repeat(16000), "x".repeat(40000), "end"].map(name => JSON.stringify({ name }));
  const rows = parsePinnedProofPage(texts);
  const native = crypto.subtle.digest.bind(crypto.subtle);
  const observed: Promise<ArrayBuffer>[] = [];
  t.mock.method(crypto.subtle, "digest", (algorithm: AlgorithmIdentifier, input: BufferSource) => {
    const result = native(algorithm, input);
    observed.push(result);
    return result;
  });
  prepareOpeningCards(rows);
  assert.equal(observed.length, texts.length);
  assert.deepEqual(await Promise.all(observed), await Promise.all(texts.map(text => native("SHA-256", new TextEncoder().encode(text)))));
});

test("one page of read-ahead preserves order and stops at the terminal frame", async () => {
  const frames = pages(source);
  let sent = 0, stopped = 0;
  const worker = {
    terminate() { stopped++; }, onmessage: null, onerror: null, onmessageerror: null,
    postMessage(request: string) {
      assert.equal(request, sent ? "next" : "scope");
      const data = frames[sent++];
      assert.ok(data);
      queueMicrotask(() => (this as unknown as Worker).onmessage!(new MessageEvent("message", {data})));
    }
  };
  const result = await readOpeningOwner("scope", async () => assert.fail(), prepareOpeningCards, () => worker);
  assert.deepEqual(result, source);
  assert.equal(sent, frames.length);
  assert.equal(stopped, 1);
});

test("large histories never accumulate into a single 64-card opening page", () => {
  const payload = "a".repeat(230_000);
  const held = {...source, playState:{...source.playState, inventory:source.playState.inventory.map(card=>({...card,payload}))}};
  const frames = pages(held);
  for(const frame of frames) if ("json" in frame) {
    assert.ok(frame.json.length === 1 || frame.json.reduce((n,str)=>n+str.length,0) <= 1024 * 1024);
  }
  const receive=receiveOwnerPages(()=>{});
  for (const frame of frames.slice(0,-1)) receive(frame);
  assert.deepEqual(receive(frames.at(-1)!)?.value,held);
});

test("owner transport shares only byte-equivalent creation records and preserves every alias and revision", () => {
  const original = { crew: [{ history: ["held", 3] }], at: 0 };
  for (const body of [structuredClone(original), { ...original, at: -0 }, { ...original, crew: [] },
    { at: 0, crew: original.crew }, { ...original, media: new Uint8Array([9]) }]) {
    const event = { payload: { record: body } };
    const world = { creations: { hut: original }, creationEvents: { hut: event, history: event } };
    const input = { ...source, playState: { ...source.playState, ownedWorldAdditions: world } };
    const receive = receiveOwnerPages(() => {});
    const result = pages(input).map(receive).at(-1)?.value as typeof input;
    assert.deepEqual(result, input);
    const restored = result.playState.ownedWorldAdditions;
    assert.equal(restored.creationEvents.hut, restored.creationEvents.history);
    assert.equal(restored.creations.hut === restored.creationEvents.hut.payload.record,
      Object.is(body.at,0) && JSON.stringify(original) === JSON.stringify(body));
    assert.notEqual(world.creations.hut, world.creationEvents.hut.payload.record);
  }
});

test("the cold history checkpoint never walks a second copy of a pinned event tree", t => {
  const [card] = parsePinnedProofPage([JSON.stringify({
    manifest: { history: { events: Array.from({length: 150}, (_, step) => ({step})) } }
  })]) as {manifest:{history:{events:{step:number}[]}}}[];
  const history = card!.manifest.history;
  assert.ok(Object.isFrozen(history.events[149]));
  const spy = t.mock.method(Reflect, "ownKeys");
  const frozen = isDeeplyFrozenPlainProofData(history);
  const walks = spy.mock.callCount();
  spy.mock.restore();
  assert.equal(frozen, true);
  assert.equal(walks, 0);
  assert.equal(isDeeplyFrozenPlainProofData(structuredClone(history)), false);
});

test("opening digest snapshots UTF-8, including large and overlapping rows, without aliasing the scratch", async () => {
  const { digestOpeningText } = await import("../src/lib/performance/wildz-opening-digest");
  const scope = {};
  const inputs = ["", "🌙", "a".repeat(1024 * 1024), "é".repeat(700000), "中🌲\ud800", "changed", "held", ""];
  const results = await Promise.all(inputs.map(text => digestOpeningText(text, scope)));
  for (const [i,text] of inputs.entries()) {
    assert.deepEqual(results[i], await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  }
});

test("the complete private opening may transfer its reader exactly once without another owner read", async () => {
  const frames = pages(source);
  let transferred = 0, stopped = 0;
  const worker = {
    terminate() { stopped++; }, onmessage: null, onerror: null, onmessageerror: null,
    postMessage() {
      const frame = frames.shift()!;
      const data = frame.kind === "end" ? { ...frame, version: "private-read" } : frame;
      queueMicrotask(() => (this as unknown as Worker).onmessage!(new MessageEvent("message", {data})));
    }
  };
  const result = await readOpeningOwner("scope", async () => assert.fail(), prepareOpeningCards, () => worker,
    (reader, version) => {
      assert.equal(reader, worker);
      assert.equal(reader.onmessage, null);
      assert.equal(version, "private-read");
      transferred++;
    });
  assert.deepEqual(result, source);
  assert.equal(frames.length, 0);
  assert.equal(stopped, 0);
  assert.equal(transferred, 1);
});
