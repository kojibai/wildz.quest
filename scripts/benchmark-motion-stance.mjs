// Isolate forward slide at the loaded ankle from pelvis roll and sole tilt.
// Reconstruct the point from joint rotations, not the solver's requested reach.
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const scale = .82;
for (const directory of process.argv.slice(2)) {
  const legs = await import(pathToFileURL(resolve(directory, "src/features/play/wilds-explorer-footing.js")));
  const samples = [];
  for (const side of [-1, 1]) for (let angle = 0; angle < 16; ++angle) {
    const heading = angle * Math.PI / 8;
    const stance = legs.createWildsStance?.();
    const thigh = {}, shin = {}, boot = {};
    let initial;
    for (let frame = 0; frame <= 4; ++frame) {
      const distance = frame * .009;
      const reach = .06 - frame * .004;
      const x = -distance * Math.sin(heading), z = -distance * Math.cos(heading);
      if (stance) legs.writeWildsStance(stance, x, z, 0, heading, scale, reach, -side, true);
      const forward = stance ? (side < 0 ? stance.left : stance.right) : side * reach;
      legs.writeWildsRollingFoot(thigh, shin, boot, .62, forward, -1, false);
      const point = distance + scale * (legs.WILDS_EXPLORER_THIGH * Math.sin(thigh.x)
        + legs.WILDS_EXPLORER_SHIN * Math.sin(thigh.x + shin.x));
      assert.ok(Number.isFinite(point));
      initial ??= point;
      if (frame) samples.push(Math.abs(point - initial));
    }
  }
  console.log(JSON.stringify({directory, samples:samples.length,
    meanForwardDrift:samples.reduce((sum,n)=>sum+n,0)/samples.length,
    maxForwardDrift:Math.max(...samples)}));
}
