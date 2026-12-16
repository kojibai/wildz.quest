import assert from "node:assert/strict";
import { test } from "node:test";
import { createWildsWorldGeometrySelector } from "../src/features/play/wilds-world-geometry-selector";
import { retainReceivedWildsWorldProofs } from "../src/features/play/wilds-received-proof-immutability";
import { initialWildsWorldProjection } from "../src/features/play/wilds-world-state";

test("harvest snapshot clones preserve all unchanged collision inputs", () => {
  const select = createWildsWorldGeometrySelector();
  const world = initialWildsWorldProjection();
  const before = select(world);
  const harvested = structuredClone(world);
  harvested.revision += 1;
  assert.equal(select(harvested), before);
  assert.equal(select({ ...harvested, revision: harvested.revision + 1 }), before);
});

test("geometry updates are compared in full and reset between worlds", () => {
  const select = createWildsWorldGeometrySelector();
  const world = initialWildsWorldProjection();
  const before = select(world)!;
  // Only the selector is exercised: an arbitrary changed payload must not be
  // mistaken for identical geometry, even if it carries an unchanged head.
  const changed = { ...world, structures: { fixture: { head: "same", position: { x: 1 } } } } as unknown as typeof world;
  const next = select(changed)!;
  assert.notEqual(next, before);
  assert.equal(next.sites, before.sites);
  assert.equal(next.structures, changed.structures);
  const moved = structuredClone(changed);
  (moved.structures.fixture as unknown as { position: { x: number } }).position.x = 2;
  assert.notEqual(select(moved), next);
  assert.equal(select(null), null);
  assert.notEqual(select(world), before);
});

test("an imported mutable collection can change before being frozen", () => {
  const select = createWildsWorldGeometrySelector();
  const structures = {house:{position:{x:1,z:2}}};
  const world = {...initialWildsWorldProjection(),structures} as unknown as ReturnType<typeof initialWildsWorldProjection>;
  const before = select(world);
  structures.house.position.x = 3;
  Object.freeze(structures.house.position);
  Object.freeze(structures.house);
  Object.freeze(structures);
  const frozen = select(world);
  assert.notEqual(frozen,before);
  assert.equal(select(world),frozen);
  assert.equal(select(structuredClone(world)),frozen);
});

test("worker proof indexes retain cloned geometry and detect in-place row replacement or removal", () => {
  const select = createWildsWorldGeometrySelector();
  const make = (x:number) => retainReceivedWildsWorldProofs({
    ...initialWildsWorldProjection(), constructionComponents: {wall:{head:"same", transform:{position:{x}}}}
  } as unknown as ReturnType<typeof initialWildsWorldProjection>);
  const source = make(1);
  const first = select(source)!;
  assert.notEqual(first.constructionComponents, source.constructionComponents);
  assert.equal(first.constructionComponents.wall, source.constructionComponents.wall);
  assert.equal(select(make(1)), first);
  const moved = make(2).constructionComponents.wall!;
  source.constructionComponents.wall = moved;
  const second = select(source)!;
  assert.notEqual(second, first);
  assert.equal(second.constructionComponents.wall, moved);
  assert.notEqual(first.constructionComponents.wall, moved);
  delete source.constructionComponents.wall;
  assert.notEqual(select(source), second);
  assert.equal(second.constructionComponents.wall, moved);
});
