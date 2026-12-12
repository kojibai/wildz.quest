/** Run after pnpm test. Synthetic storage clones and offline owner, no personal save. */
import assert from "node:assert/strict";
import { createOwnerBoundInitialPlayState } from "../.test-build/src/features/play/game-state.js";
import { emptyAdventureCondition } from "../.test-build/src/features/play/adventure/card-condition.js";
import { sealCollectedCard } from "../.test-build/src/features/play/portable-card.js";
import { admittedInventoryDiagnostics } from "../.test-build/src/features/play/admitted-inventory.js";
import { createStoredWildzPlayState, loadWildzRestoredOwnerState } from "../.test-build/src/features/identity/wildz-restore.js";
import { wildzOwnerScope } from "../.test-build/src/lib/receiz/wildz-identity-repository.js";
import { createMemoryWildzContinuityDatabase } from "../.test-build/tests/support/memory-wildz-continuity-database.js";

const at = "2026-08-11T12:00:00.000Z";
const owner = "benchmark_keeper";
const session = { schema: "receiz.wildz.identity_session.v1", keyId: "benchmark-key", actorId: owner,
  username: owner, displayName: "Benchmark", portableStateStatus: "verified", localAuthority: "verified", remoteStatus: "offline" };
const state = createOwnerBoundInitialPlayState(owner, at);
const reserves = Array.from({length: 500}, (_, i) => sealCollectedCard({
  formId: i % 2 ? "mintcub-1" : "titanseal-1", ownerReceizId: owner,
  encounterId: "fixture:large-roster:" + i, capturedAt: at
}));
const record = createStoredWildzPlayState(session, {...state, inventory: [...state.inventory, ...reserves],
  adventureConditions: {...state.adventureConditions, ...Object.fromEntries(reserves.map(c => [c.id, emptyAdventureCondition(c.id)]))}}, null, at);
const database = createMemoryWildzContinuityDatabase();
await database.transaction(["ownerStates"], "readwrite", tx => tx.put("ownerStates", record, wildzOwnerScope(session.keyId, owner)));
const expected = record.playState.inventory.map(c => c.proof.digest);
assert.equal(expected.length, 501);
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
