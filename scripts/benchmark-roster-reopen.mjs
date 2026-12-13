/** Run after pnpm test. Synthetic storage clones and offline owner, no personal save. */
import assert from "node:assert/strict";
import { applyWildsInput, createOwnerBoundInitialPlayState } from "../.test-build/src/features/play/game-state.js";
import { currentCreatureHistoryProjection, currentRevision } from "../.test-build/src/features/play/living-card-proof.js";
import { emptyAdventureCondition } from "../.test-build/src/features/play/adventure/card-condition.js";
import { sealCollectedCard } from "../.test-build/src/features/play/portable-card.js";
import { admittedInventoryDiagnostics } from "../.test-build/src/features/play/admitted-inventory.js";
import { createStoredWildzPlayState, loadWildzRestoredOwnerState } from "../.test-build/src/features/identity/wildz-restore.js";
import { wildzOwnerScope } from "../.test-build/src/lib/receiz/wildz-identity-repository.js";
import { createMemoryWildzContinuityDatabase } from "../.test-build/tests/support/memory-wildz-continuity-database.js";

const at = "2026-08-11T12:00:00.000Z";
const owner = "benchmark_keeper";
const session = { schema: "receiz.wildz.identity_session.v1", keyId: "benchmark-key", actorId: owner,
  username: owner, displayName: "Benchmark", createdAt: at, portableStateStatus: "verified", localAuthority: "verified", remoteStatus: "offline" };
const state = createOwnerBoundInitialPlayState(owner, at);
const count = Number(process.argv[2] ?? 501);
assert.ok(Number.isSafeInteger(count) && count >= 1 && count <= 50000, "Use a roster size between 1 and 50,000");
const reserves = Array.from({length: count - 1}, (_, i) => sealCollectedCard({
  formId: i % 2 ? "mintcub-1" : "titanseal-1", ownerReceizId: owner,
  encounterId: "fixture:large-roster:" + i, capturedAt: at
}));
const record = createStoredWildzPlayState(session, {...state, inventory: [...state.inventory, ...reserves],
  adventureConditions: {...state.adventureConditions, ...Object.fromEntries(reserves.map(c => [c.id, emptyAdventureCondition(c.id)]))}}, null, at);
const database = createMemoryWildzContinuityDatabase();
await database.transaction(["ownerStates"], "readwrite", tx => tx.put("ownerStates", record, wildzOwnerScope(session.keyId, owner)));
const expected = record.playState.inventory.map(c => c.proof.digest);
assert.equal(expected.length, count);
const runs = [];
for (let i = 0; i <= 5; i++) {
  let last = performance.now(), maxGap = 0;
  const sample = () => {
    const now = performance.now();
    maxGap = Math.max(maxGap, now - last);
    last = now;
  };
  const before = admittedInventoryDiagnostics().verifierCalls;
  const timer = setInterval(sample, 0);
  const start = performance.now();
  const restored = await loadWildzRestoredOwnerState({database, session});
  const elapsed = performance.now() - start;
  sample();
  clearInterval(timer);
  const admissions = admittedInventoryDiagnostics().verifierCalls - before;
  assert.equal(admissions, i ? 0 : expected.length);
  assert.deepEqual(restored.playState.inventory.map(c => c.proof.digest), expected);
  assert.deepEqual(restored.playState.player, record.playState.player);
  runs.push({admissions, ms: +elapsed.toFixed(2), gapMs: +maxGap.toFixed(2)});
}
const median = key => runs.slice(1).map(run => run[key]).sort((a,b) => a-b)[2];
console.log(JSON.stringify({cards: expected.length, runs, repeatedMs: median("ms"), repeatedGapMs: median("gapMs")}));

// Optional progression run outside the measured loop. Exercise the two
// farthest entries of the restored index, then reopen their new history.
if (process.argv.includes("--family")) {
  assert.ok(count >= 3, "A family run needs two reserves");
  const reopen = async () => (await loadWildzRestoredOwnerState({database, session})).playState;
  const ready = await reopen();
  const [a, b] = ready.inventory.slice(-2);
  const action = {type: "fuse-cards", parentAId: a.id, parentBId: b.id, inheritance: "balanced",
    fusedAt: "2026-08-11T13:00:00.000Z"};
  let trained = applyWildsInput(ready, action);
  assert.equal(trained.inventory.length, count + 1);
  assert.equal(trained.fusionSparks, ready.fusionSparks - 1);
  const child = trained.inventory.at(-1);
  assert.equal(child.manifest.birth.kind, "fusion");
  assert.equal(trained.selectedAssetId, child.id);
  for (const minute of ["00", "15", "30"]) {
    trained = applyWildsInput(trained, {type: "train", assetId: child.id, at: `2026-08-11T14:${minute}:00.000Z`});
  }
  const growth = currentCreatureHistoryProjection(trained.inventory.at(-1)).growth;
  assert.equal(growth.eventIds.length, currentCreatureHistoryProjection(child).growth.eventIds.length + 3);
  const saved = createStoredWildzPlayState(session, trained, null, "2026-08-11T14:31:00.000Z");
  await database.transaction(["ownerStates"], "readwrite", tx => tx.put("ownerStates", saved, wildzOwnerScope(session.keyId, owner)));
  for (let i = 0; i < 2; i++) {
    const restored = await reopen();
    assert.deepEqual(restored.inventory.map(c => c.proof.digest), trained.inventory.map(c => c.proof.digest));
    assert.equal(restored.selectedAssetId, child.id);
    for (const parent of restored.inventory.slice(-3, -1)) assert.equal(currentRevision(parent).childEventIds.length, 1);
    assert.deepEqual(currentCreatureHistoryProjection(restored.inventory.at(-1)).growth, growth);
    const retry = applyWildsInput(restored, action);
    assert.equal(retry.inventory.length, count + 1);
    assert.equal(retry.fusionSparks, trained.fusionSparks);
  }
  console.log(JSON.stringify({familySize: 3, totalCards: trained.inventory.length, trainingEvents: 3, reopens: 2}));
}
