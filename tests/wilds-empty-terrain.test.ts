import assert from "node:assert/strict";
import { test } from "node:test";
import { initialWildsWorldProjection } from "../src/features/play/wilds-world-state";
import { hasConstructionTerrainInputs, projectWildsConstructionTerrain } from "../src/features/play/wilds-construction-terrain";

test("a loose harvest cannot grade terrain and every kind of footing reactivates projection", () => {
  const world = initialWildsWorldProjection();
  assert.deepEqual(projectWildsConstructionTerrain(world), []);
  // A loose lot cannot act as a footing. Its contents must not be inspected.
  Object.defineProperty(world.materialLots, "loose", { enumerable: true, get() { throw Error("read loose lot"); } });
  assert.equal(hasConstructionTerrainInputs(world), false);
  for (const key of ["creations", "constructionComponents", "buildingClearances"] as const) {
    const rows: Record<string, unknown> = {};
    const updated = { ...world, [key]: rows };
    assert.equal(hasConstructionTerrainInputs(updated), false);
    rows.first = {};
    assert.equal(hasConstructionTerrainInputs(updated), true);
    delete rows.first;
    assert.equal(hasConstructionTerrainInputs(updated), false);
  }
});

test("worker preparation shares the real terrain cache and never falls back to computing it on the HUD", async () => {
  const { performWildsWorldWork } = await import("../src/features/play/wilds-world-work");
  const { createWildsWorldWorkerClient } = await import("../src/features/play/wilds-world-work-client");
  const { clearWildsResourceAuthorityCachesForTests, wildsResourceAuthorityDiagnostics, projectWildsResourceRegion } =
    await import("../src/features/play/wilds-resource-authority");
  clearWildsResourceAuthorityCachesForTests();
  const position = { x: -1, z: 1 };
  const client = createWildsWorldWorkerClient(() => { throw Error("No worker"); });
  client.warmRegion(position);
  assert.equal(wildsResourceAuthorityDiagnostics().regionsBuilt, 0);
  assert.equal(await performWildsWorldWork({ kind: "resource-region", position }), undefined);
  assert.equal(wildsResourceAuthorityDiagnostics().regionsBuilt, 1);
  const region = projectWildsResourceRegion(-1, 0);
  assert.ok(region.length && Object.isFrozen(region));
  assert.equal(wildsResourceAuthorityDiagnostics().regionsBuilt, 1);
  client.close();
});
