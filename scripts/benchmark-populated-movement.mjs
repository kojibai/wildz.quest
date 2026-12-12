/** Run after pnpm test. Synthetic single-thread CPU timings, excluding fixture generation. */
import assert from "node:assert/strict";
import { createNearestWildsHome, indexNearestWildsVisible, nearestWildsVisible } from "../.test-build/src/features/play/wilds-nearest-visible.js";
import { indexWildsPoints } from "../.test-build/src/features/play/wilds-ordered-spatial-index.js";
import { sealCollectedCard } from "../.test-build/src/features/play/portable-card.js";
import { admitLocallySealedWildsInventory } from "../.test-build/src/features/play/admitted-inventory.js";
import { createWildsTravelReadiness, readWildsCrewCondition } from "../.test-build/src/features/play/wilds-crew-policy.js";
import { canWildsCrewTravel } from "../.test-build/src/features/play/wilds-crew-physical-navigation.js";
import { projectWildsTraversalCapabilities } from "../.test-build/src/features/play/wilds-traversal-capabilities.js";

const locations = Array.from({length: 10000}, (_, i) => ({
  id: i, position: {x: (i % 100 - 50) * 32, z: (Math.floor(i / 100) - 50) * 32}
}));
const cards = admitLocallySealedWildsInventory(Array.from({length: 501}, (_, i) => sealCollectedCard({
  formId: i % 2 ? "mintcub-1" : "titanseal-1", ownerReceizId: "benchmark",
  encounterId: `fixture:large-roster:${i}`, capturedAt: "2026-10-09T00:00:00.000Z"
})));
function timed(action) {
  const start = performance.now();
  const result = action();
  return {ms: performance.now() - start, result};
}
const prepared = timed(() => ({
  nearest: createNearestWildsHome(locations), points: indexWildsPoints(locations, item => item.position)
}));
const before = [], after = [];
for (let i = 0; i < 101; i++) {
  const point = { x: i * .42, z: 1 };
  const distance = item => Math.hypot(item.position.x - point.x, item.position.z - point.z);
  const full = timed(() => [[...locations].sort((a, b) => distance(a) - distance(b))[0], locations.filter(item => distance(item) <= 6)]);
  const local = timed(() => [prepared.result.nearest(point.x, point.z), prepared.result.points(point, 6).filter(item => distance(item) <= 6)]);
  assert.deepEqual(local.result, full.result);
  before.push(full.ms);
  after.push(local.ms);
}
const conditions = {};
const lookup = timed(() => createWildsTravelReadiness(conditions));
const active = timed(() => cards.slice(0, 3).map(lookup.result));
const eager = timed(() => cards.map(card => {
  const condition = readWildsCrewCondition(card, conditions);
  return {ready: canWildsCrewTravel(condition), canClimb: projectWildsTraversalCapabilities(card, condition).capabilities.includes("climb")};
}));
assert.deepEqual(active.result, eager.result.slice(0, 3));
assert.deepEqual(cards.map(lookup.result), eager.result);
function summary(values) {
  values.sort((a, b) => a - b);
  return {medianMs: values[50], p95Ms: values[95], maxMs: values[100]};
}
// Each world layer has its own exact interaction and rendering distance.
const layers = [0, 1, 2].map(k => locations.filter(item => item.id % 3 === k));
const reach = [site => 12 + site.id % 20, site => 4 + site.id % 20, 16];
const draw = [30, 64, 72];
const tie = [undefined, undefined, (a, b) => String(a.id).localeCompare(String(b.id))];
const indexes = timed(() => layers.map((items, i) => ({
  prompt: indexNearestWildsVisible(items, reach[i], tie[i]),
  render: indexWildsPoints(items, site => site.position)
})));
const scans = [], indexed = [];
for (let i = 0; i < 101; i++) {
  const point = {x: (i - 50) * 16, z: (i % 7 - 3) * 8};
  const read = local => layers.map((items, layer) => {
    const index = indexes.result[layer];
    const visible = local ? index.render(point, draw[layer]) : items;
    return {
      prompt: local ? index.prompt(point) : nearestWildsVisible(items, point, reach[layer], tie[layer]),
      visible: visible.filter(site => Math.hypot(site.position.x - point.x, site.position.z - point.z) <= draw[layer])
    };
  });
  const full = timed(() => read(false)), local = timed(() => read(true));
  assert.deepEqual(local.result, full.result);
  scans.push(full.ms);
  indexed.push(local.ms);
}
console.log(JSON.stringify({
  locations: locations.length, indexBuildMs: prepared.ms, scan: summary(before), local: summary(after),
  sites: {setupMs: indexes.ms, scan: summary(scans), local: summary(indexed)},
  cards: cards.length, eagerReadinessMs: eager.ms, lazySetupMs: lookup.ms, firstThreeTravelersMs: active.ms
}, null, 2));
