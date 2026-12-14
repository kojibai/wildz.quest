import assert from "node:assert/strict";
import test from "node:test";
import { commonsCompassRose, echoStandard, encounterBearing } from "../src/features/play/wilds-landmark-detail";
import { WAYFINDER_HOLLOW } from "../src/features/play/wilds-settlements";
import { admitWildsDiscoveryPhysicalNeighborhood, wildsMountainSurfaceAt } from "../src/features/play/wilds-discovery-sites";
import { prepareWildsSiteRuntime, wildsSiteRuntimeGroundY } from "../src/features/play/wilds-site-runtime";
import { wildsTerrainElevation } from "../src/features/play/wilds-terrain-authority";

test("the commons rose faces upward with a longer north point", () => {
  const rose = commonsCompassRose();
  rose.computeBoundingBox();
  const bounds = rose.boundingBox!;
  assert.ok(-bounds.min.z > bounds.max.z && -bounds.min.z < .92);
  const normal = rose.getAttribute("normal");
  for (let i = 0; i < normal.count; i++) assert.ok(normal.getY(i) > 0);
  rose.dispose();
});

test("the folded arena cloth fits the existing span and clears the passage", () => {
  const flag = echoStandard();
  flag.computeBoundingBox();
  const bounds = flag.boundingBox!;
  assert.ok(bounds.max.x <= 1.41 && bounds.min.x >= -1.41);
  assert.ok(bounds.max.z > .04 && bounds.min.z < -.04);
  assert.ok(bounds.min.y + 3.35 > 2.4);
  assert.equal(flag.getAttribute("position").count,flag.getAttribute("color").count);
  flag.dispose();
});

test("encounter orientation comes from the retained site seed", () => {
  const bearing = encounterBearing("sha256:" + "ac".repeat(32));
  assert.equal(bearing,encounterBearing("sha256:" + "ac".repeat(32)));
  assert.notEqual(bearing,encounterBearing("sha256:" + "b3".repeat(32)));
  assert.ok(bearing >= 0 && bearing < 2*Math.PI);
});

test("Wayfinder Hollow's districts and entry stay level under the eastern ridge", () => {
  const physical = admitWildsDiscoveryPhysicalNeighborhood(0,0);
  const runtime = prepareWildsSiteRuntime(physical);
  const {position, districts} = WAYFINDER_HOLLOW;
  for (const {position:[dx,dz],name} of districts) {
    const x = position.x + dx, z = position.z + dz;
    const y = wildsTerrainElevation(x,z);
    assert.equal(wildsMountainSurfaceAt(physical,x,z),null,name);
    assert.ok(Math.abs(wildsSiteRuntimeGroundY(runtime,"wildz.space.outer.v1",x,z,y)-y)<.001,name);
  }
});
