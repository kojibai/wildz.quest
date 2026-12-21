import assert from "node:assert/strict";
import { test } from "node:test";
import { createFlightWake, writeFlightWake } from "../src/features/play/flight-wake";

test("paired wingtip trails follow travel, fade at their edges and vanish at rest", () => {
  const {positions, colors, indices}=createFlightWake();
  assert.ok(Math.max(...indices) < positions.length / 3);
  assert.equal(writeFlightWake(positions,0,0,false),0);
  const glide=writeFlightWake(positions,5,10,true);
  assert.ok(glide > 0 && writeFlightWake(positions,5,10,false)>glide);
  const before=positions.slice();
  writeFlightWake(positions,5,11,false);
  assert.notDeepEqual(before,positions);
  assert.ok(positions.every(Number.isFinite));
  assert.ok(positions[0]! < 0 && positions[positions.length/2]! > 0);
  for(let i=0;i<colors.length;i+=12){
    assert.equal(colors[i+3],0);
    assert.equal(colors[i+11],0);
  }
  assert.equal(colors[7],0);
  assert.equal(colors[colors.length-5],0);
});
