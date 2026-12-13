// Run after pnpm test. Compare identical queries with the previous selection
// loop and the uncached projection. No network, saved state or real accounts.
import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { createWildsResidentSelector } from "../.test-build/src/features/play/wilds-resident-livestock.js";
import { indexWildsPoints } from "../.test-build/src/features/play/wilds-ordered-spatial-index.js";
import { projectWildsWildAnimals, createWildsAnimalView } from "../.test-build/src/features/play/wilds-livestock.js";

function compare(label, before, after, steps) {
  for (const step of steps) assert.deepEqual(after(step), before(step));
  const times = [[],[]];
  const approaches = [before,after];
  for (let i=0;i<9;i++) {
    for (const index of i%2 ? [0,1] : [1,0]) {
      const read = approaches[index];
      const start = performance.now();
      for (const step of steps) read(step);
      if (i>=2) times[index].push((performance.now()-start)/steps.length);
    }
  }
  const [oldMs,newMs] = times.map(samples => samples.sort((a,b)=>a-b)[3]);
  console.log(label, oldMs.toFixed(5), "→", newMs.toFixed(5), "ms per step");
}
for (const stride of [12,1]) {
  const animals = Array.from({length:10000}, (_,i) => ({
    animalId:String(i), spaceId:i%11?"outer":"room", position:{x:(i%100-50)*stride,z:(Math.floor(i/100)-50)*stride}
  }));
  const candidates = indexWildsPoints(animals,animal=>animal.position);
  const select = createWildsResidentSelector(animals);
  const before = point => {
    const rows = [];
    for (const animal of candidates(point,72)) {
      if (animal.spaceId!=="outer") continue;
      const distance = Math.hypot(animal.position.x-point.x,animal.position.z-point.z);
      if (distance<=72) rows.push({animal,distance});
    }
    rows.sort((a,b)=>a.distance-b.distance || a.animal.animalId.localeCompare(b.animal.animalId));
    return rows.slice(0,6).map(row=>row.animal);
  };
  const path = Array.from({length:64}, (_,i)=>({x:i*.18,z:i*.09}));
  compare(stride===1?"10k clustered residents":"10k dispersed residents",before,p=>select(p,"outer",6),path);
}
const route = Array.from({length:240},(_,i)=>({
  player:{x:i*.12,z:i*.03},radius:28,kaiUPulse:10000000+Math.floor(i/60)*1000000
}));
compare("Nearby wildlife over four display pulses",projectWildsWildAnimals,createWildsAnimalView(),route);
