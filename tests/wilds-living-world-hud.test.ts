import assert from "node:assert/strict";
import { test } from "node:test";
import { closestWorldSite, wildsLivingWorldModeLabel } from "../src/features/play/wilds-living-world-status.js";

test("the acknowledged live world pill says Connected", () => {
  assert.equal(wildsLivingWorldModeLabel("receiz_live"), "Connected");
  assert.equal(wildsLivingWorldModeLabel("kai_live"), "Connected");
  assert.equal(wildsLivingWorldModeLabel("reconnecting"), "World reconnecting");
});

test("the shared live connection outranks a lagging world projection label", () => {
  assert.equal(wildsLivingWorldModeLabel("local_practice", true), "Connected");
  assert.equal(wildsLivingWorldModeLabel("receiz_recovery_pending", true), "Connected");
  assert.equal(wildsLivingWorldModeLabel("reconnecting", true), "Connected");
  assert.equal(wildsLivingWorldModeLabel("receiz_recovery_pending", false), "World reconnecting");
});

test("closest marker keeps the first equal distance, distant events and the exact source row", () => {
  const sites = Array.from({length:900}, (_,i) => ({position:{x:99+i%70,z:37-i%20}}));
  assert.equal(closestWorldSite([],0,0),null);
  for (const x of [0,100,113,-7,63000]) {
    const expected = sites.map(site => ({site,distance:Math.hypot(site.position.x-x,site.position.z)}))
      .sort((a,b) => a.distance-b.distance)[0]!;
    const actual = closestWorldSite(sites,x,0)!;
    assert.equal(actual.site,expected.site);
    assert.equal(actual.distance,expected.distance);
  }
});
