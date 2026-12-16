// Run after pnpm test with node --expose-gc scripts/benchmark-construction-seam.mjs.
// Isolates the broad phase. Paid stage geometry and journal replay are tested
// separately in wilds-continuous-builder.test.ts.
import assert from "node:assert/strict";
import { FRAME_EDGE, pointAddress, pointAtAddress } from "../.test-build/src/features/play/wilds-world-frame.js";
import { nearbyWildsConstruction } from "../.test-build/src/features/play/wilds-construction-neighborhood.js";
const at = (x, z) => pointAtAddress(pointAddress({x:FRAME_EDGE+x, z:FRAME_EDGE+z}));
const positions = [at(-1,-1), at(1,-1), at(1,1), at(-1,1)];
const freeze = value => {
  if (value && typeof value === "object") {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
};
const components = freeze(Object.fromEntries(Array.from({length:10000}, (_,i) => [
  i, {transform:{position:i ? at(i%200*4+100,Math.floor(i/200)*4+100) : at(-2,-2)}}
])));
const query = i => {
  const found = nearbyWildsConstruction(components,positions[i%4],8);
  assert.equal(found.length,1);
  assert.equal(found[0],components[0]);
};
const warmup = positions.map((_,i) => {
  const start = performance.now();
  query(i);
  return performance.now()-start;
});
const steps = Number(process.argv[2] ?? 432000);
const samples = new Float64Array(steps);
const heap = () => { global.gc?.(); return process.memoryUsage().heapUsed; };
const before = heap();
for (let i=0; i<steps; i++) {
  const start = performance.now();
  query(i);
  samples[i] = performance.now()-start;
}
const after = heap();
samples.sort();
console.log({steps,warmup,p95:samples[Math.floor(steps*.95)],max:samples.at(-1),
  over16:samples.filter(ms=>ms>16).length,heapDelta:global.gc ? after-before : undefined});
