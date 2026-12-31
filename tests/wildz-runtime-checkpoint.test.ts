import assert from "node:assert/strict";
import { test } from "node:test";
import { applyWildsInput, createOwnerBoundInitialPlayState } from "../src/features/play/game-state.js";
import { wildsNourishmentPlantsForTile, wildsNourishmentSourceAt } from "../src/features/play/wilds-nourishment.js";
import { KAI_N_DAY_MICRO } from "../src/features/play/kai-klok-moment.js";
import {
  readWildzRuntimeCheckpoint,
  writeWildzRuntimeCheckpoint
} from "../src/features/play/wildz-runtime-checkpoint.js";

class MemoryStorage implements Pick<Storage, "getItem" | "setItem" | "removeItem"> {
  private values = new Map<string, string>();
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.values.set(key, value); }
  removeItem(key: string) { this.values.delete(key); }
}

test("the runtime checkpoint preserves finite food and ground sleep against the prior owner Vault", () => {
  const actorId = "runtime_keeper", keyId = "runtime-key", kaiUPulse = Number(KAI_N_DAY_MICRO) * 100;
  const base = createOwnerBoundInitialPlayState(actorId);
  const plant = Array.from({ length: 9 }, (_, x) => Array.from({ length: 9 }, (_, z) => wildsNourishmentPlantsForTile(x - 4, z - 4)).flat()).flat()[0]!;
  assert.ok(plant);
  const positioned = { ...base, player: { x: plant.position.x, z: plant.position.z }, siteSpace: { ...base.siteSpace, position: plant.position } };
  const gathered = applyWildsInput(positioned, { type: "gather-food", ownerReceizId: actorId, sourceId: plant.sourceId,
    expectedSourceHead: wildsNourishmentSourceAt(plant, undefined, kaiUPulse).head, kaiUPulse });
  assert.equal(Object.keys(gathered.playerNourishment!.items).length, 1);
  const sleeping = applyWildsInput(gathered, { type: "sleep", kaiUPulse: kaiUPulse + 1_000_000, energyActivity: "active" });
  const storage = new MemoryStorage();
  writeWildzRuntimeCheckpoint(storage, { keyId, actorId, playState: sleeping });
  const restored = readWildzRuntimeCheckpoint(storage, { keyId, actorId, playState: base });
  assert.deepEqual(restored.playerNourishment, sleeping.playerNourishment);
  assert.deepEqual(restored.playerBreaths, sleeping.playerBreaths);
  assert.equal(restored.playerBreaths!.mode, "sleep");
});

test("runtime checkpoints persist gameplay without serializing verified Vault cards", () => {
  const storage = new MemoryStorage();
  const base = createOwnerBoundInitialPlayState("runtime_keeper");
  const moved = applyWildsInput({ ...base, player: { x: 239.9, z: -1433 }, energy: 64 }, {
    type: "move-vector",
    x: 1,
    z: 0
  });

  writeWildzRuntimeCheckpoint(storage, {
    keyId: "runtime-key",
    actorId: "runtime_keeper",
    playState: moved
  });

  const serialized = storage.getItem("receiz:wildz:runtime:v1:runtime-key:runtime_keeper");
  assert.ok(serialized);
  assert.equal(serialized.includes('"inventory"'), false);
  assert.equal(serialized.includes(base.inventory[0]!.proof.digest), false);

  const restored = readWildzRuntimeCheckpoint(storage, {
    keyId: "runtime-key",
    actorId: "runtime_keeper",
    playState: base
  });
  assert.deepEqual(restored.player, moved.player);
  assert.equal(restored.energy,moved.energy);
  assert.ok(restored.energy>63.9&&restored.energy<64);
  assert.deepEqual(restored.playerBreaths,moved.playerBreaths);
  assert.equal(restored.inventory, base.inventory);
  assert.deepEqual(restored.explorationAtlas, moved.explorationAtlas);
});

test("checkpoint restoration never serializes the admitted Vault only to discard its parsed cards", () => {
  const actorId = "runtime_serialization_keeper", keyId = "runtime-serialization-key";
  const base = createOwnerBoundInitialPlayState(actorId);
  let inventorySerializations = 0;
  Object.defineProperty(base.inventory, "toJSON", { value: () => {
    inventorySerializations++;
    return [...base.inventory];
  } });
  const storage = new MemoryStorage();
  writeWildzRuntimeCheckpoint(storage, { keyId, actorId, playState: { ...base, player: { x: 12, z: 8 } } });
  const restored = readWildzRuntimeCheckpoint(storage, { keyId, actorId, playState: base });
  assert.equal(restored.inventory, base.inventory);
  assert.deepEqual(restored.player, { x: 12, z: 8 });
  assert.equal(inventorySerializations, 0, "owner-bound admitted cards are carried by their handle, without JSON work");
});

test("checkpoint restore reads the stored payload once and ignores embedded inventory", (t) => {
  const actorId = "runtime_keeper", keyId = "runtime-key";
  const base = createOwnerBoundInitialPlayState(actorId);
  const storage = new MemoryStorage();
  const key = `receiz:wildz:runtime:v1:${keyId}:${actorId}`;
  const position = { x: 12, z: 8 };
  writeWildzRuntimeCheckpoint(storage, { keyId, actorId, playState: { ...base, player: position } });
  const checkpoint = JSON.parse(storage.getItem(key)!);
  checkpoint.playState.inventory = createOwnerBoundInitialPlayState("other_keeper").inventory;
  const serialized = JSON.stringify(checkpoint);
  storage.setItem(key, serialized);

  const parse = t.mock.method(JSON, "parse");
  const stringify = t.mock.method(JSON, "stringify");
  const restored = readWildzRuntimeCheckpoint(storage, { keyId, actorId, playState: base });
  assert.equal(parse.mock.calls.filter(call => call.arguments[0] === serialized).length, 1);
  assert.equal(stringify.mock.calls.some(call => call.arguments[0]?.state?.adventureConditions), false);
  t.mock.restoreAll();
  assert.equal(restored.inventory, base.inventory);
  assert.deepEqual(restored.player, position);
  checkpoint.actorId = "other_keeper";
  storage.setItem(key, JSON.stringify(checkpoint));
  assert.equal(readWildzRuntimeCheckpoint(storage, { keyId, actorId, playState: base }), base);
  assert.equal(storage.getItem(key), null);
});

test("a runtime checkpoint cannot attach to a changed Vault", () => {
  const storage = new MemoryStorage();
  const base = createOwnerBoundInitialPlayState("runtime_keeper");
  writeWildzRuntimeCheckpoint(storage, {
    keyId: "runtime-key",
    actorId: "runtime_keeper",
    playState: { ...base, player: { x: 9, z: 4 } }
  });

  const changedVault = { ...base, inventory: [] };
  assert.equal(readWildzRuntimeCheckpoint(storage, {
    keyId: "runtime-key",
    actorId: "runtime_keeper",
    playState: changedVault
  }), changedVault);
});

test("refresh cannot replace a newer durable player ledger with an older runtime checkpoint", () => {
  const storage = new MemoryStorage();
  const base = createOwnerBoundInitialPlayState("runtime_keeper");
  const history = (uPulse: number) => [{ id: "local:travel", kind: "activity" as const, title: "Travel", detail: "Moved", uPulse, authority: "local" as const }];
  const newer = { ...base, player: { x: 90, z: 20 }, actionHistory: history(200) };
  writeWildzRuntimeCheckpoint(storage, { keyId: "runtime-key", actorId: "runtime_keeper", playState: { ...base, player: { x: 1, z: 1 }, actionHistory: history(100) } });
  assert.equal(readWildzRuntimeCheckpoint(storage, { keyId: "runtime-key", actorId: "runtime_keeper", playState: newer }), newer);
});

test("an idle owner checkpoint needs neither placeholder ID tables nor an encounter name roster", () => {
  const actorId = "runtime_projection_keeper", keyId = "runtime-projection-key";
  const base = createOwnerBoundInitialPlayState(actorId);
  const storage = new MemoryStorage();
  writeWildzRuntimeCheckpoint(storage, {keyId, actorId, playState: {...base, player:{x:4, z:7}}});
  const inventory = base.inventory;
  assert.ok(inventory.length);
  const map = inventory.map.bind(inventory);
  let redundant = 0;
  Object.defineProperty(inventory, "map", {value: (visit: Parameters<typeof map>[0]) => {
    const results = map(visit);
    if (results.every((result, i) => {
      const asset = inventory[i]!;
      return result === asset.manifest.name.toLowerCase() ||
        (Array.isArray(result) && result[0] === asset.id && result[1] === asset.id);
    })) redundant++;
    return results;
  }});
  const restored = readWildzRuntimeCheckpoint(storage, {keyId, actorId, playState:base});
  assert.deepEqual(restored.player, {x:4, z:7});
  assert.equal(restored.inventory, inventory);
  assert.equal(restored.selectedAssetId, base.selectedAssetId);
  assert.deepEqual(restored.livingProgress, base.livingProgress);
  assert.equal(redundant, 0);
});
