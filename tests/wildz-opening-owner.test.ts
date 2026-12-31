import assert from "node:assert/strict";
import test from "node:test";
import { ownerPages, receiveOwnerPages } from "../src/lib/storage/wildz-owner-pages";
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
