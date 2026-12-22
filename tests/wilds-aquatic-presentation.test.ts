import assert from "node:assert/strict";
import { test } from "node:test";
import type { WildsTerrainSample } from "../src/features/play/wilds-terrain-authority";
import {
  WILDS_WATERLINE_ELEVATION,
  projectWildsAquaticPresentation,
  projectWildsAquaticPresentationAtPosition,
  wildsAquaticPresentationDiagnostics
} from "../src/features/play/wilds-aquatic-presentation";

function terrain(surface: WildsTerrainSample["surface"], elevation: number): WildsTerrainSample {
  return {
    version: "wildz.terrain.v1",
    elevation,
    normal: { x: 0, y: 1, z: 0 },
    slope: 0,
    surface,
    waterDepth: Math.max(0, -1.1 - elevation),
    regionId: "test-region",
    materialId: `wildz.terrain.material.${surface}.v1`,
    traversal: surface === "deep-water" ? [{ kind: "swim" }] : []
  };
}

test("aquatic presentation distinguishes land, wading, blocked water, and admitted swimming", () => {
  const land = projectWildsAquaticPresentation({ terrain: terrain("grass", 2), canSwim: false, airborne: false });
  const wading = projectWildsAquaticPresentation({ terrain: terrain("shallow-water", -1.6), canSwim: false, airborne: false });
  const blocked = projectWildsAquaticPresentation({ terrain: terrain("deep-water", -4), canSwim: false, airborne: false });
  const swimming = projectWildsAquaticPresentation({ terrain: terrain("deep-water", -4), canSwim: true, airborne: false });

  assert.equal(land.mode, "land");
  assert.equal(wading.mode, "wade");
  assert.equal(blocked.mode, "blocked");
  assert.equal(swimming.mode, "swim");
});

test("swimming suspends the actor inside the exact shared water column", () => {
  const deep = terrain("deep-water", -4);
  const swimming = projectWildsAquaticPresentation({ terrain: deep, canSwim: true, airborne: false });

  assert.equal(swimming.waterSurfaceY, WILDS_WATERLINE_ELEVATION);
  assert.equal(swimming.waterDepth, WILDS_WATERLINE_ELEVATION - deep.elevation);
  assert.ok(swimming.actorLocalY > 0);
  assert.ok(swimming.actorWorldY > deep.elevation);
    assert.ok(swimming.actorWorldY < WILDS_WATERLINE_ELEVATION);
    assert.ok(WILDS_WATERLINE_ELEVATION - swimming.actorWorldY >= 1.35);
  assert.equal(swimming.cameraSubmersionAllowed, true);
  assert.equal(swimming.scubaVisible, true);
  assert.ok(Object.isFrozen(swimming));
});

test("airborne traversal does not enter an aquatic presentation over deep water", () => {
  const airborne = projectWildsAquaticPresentation({ terrain: terrain("deep-water", -4), canSwim: true, airborne: true });

  assert.equal(airborne.mode, "land");
  assert.equal(airborne.waterDepth, WILDS_WATERLINE_ELEVATION + 4);
  assert.equal(airborne.actorLocalY, 0);
  assert.equal(airborne.cameraSubmersionAllowed, false);
  assert.equal(airborne.scubaVisible, false);
});

test("one admitted position projection records one analytical terrain sample", () => {
  const before = wildsAquaticPresentationDiagnostics();

  const projection = projectWildsAquaticPresentationAtPosition({ x: -12.5, z: 9.25, canSwim: true, airborne: false });
  const after = wildsAquaticPresentationDiagnostics();

  assert.equal(after.terrainProjections, before.terrainProjections + 1);
  assert.ok(Number.isFinite(projection.terrainElevation));
});

test("a dry cave beside a wall never inherits the sea above it",async()=>{
  const {admitWildsDiscoveryPhysicalNeighborhood}=await import("../src/features/play/wilds-discovery-sites");
  const {prepareWildsSiteRuntime,writeWildsSiteRuntimeCamera}=await import("../src/features/play/wilds-site-runtime");
  const runtime=prepareWildsSiteRuntime(admitWildsDiscoveryPhysicalNeighborhood(3,2));
  for(const [x,y,z,key] of [
    [347.927951,-2.770969,179.37223,"2:1:1:a10a0f2fa7304f31"],
    [600.054876,-1.289787,197.229675,"4:1:1:c9da4998041035c5"]
  ] as const){
    const point={x,z,canSwim:true,airborne:false};
    assert.equal(projectWildsAquaticPresentationAtPosition(point).mode,"swim");
    const before=wildsAquaticPresentationDiagnostics();
    const local=writeWildsSiteRuntimeCamera({floorY:0,ceilingY:Infinity,flooded:false,waterSurfaceY:NaN},
      runtime,"wildz.space.v1:wildz.site.v1:"+key+":interior",x,y,z);
    assert.equal(local.flooded,false);
    const dry=projectWildsAquaticPresentationAtPosition({...point,interiorFloorY:local.floorY});
    assert.equal(dry.mode,"land");
    assert.equal(dry.terrainElevation,y);
    assert.equal(dry.scubaVisible,false);
    assert.equal(dry.cameraSubmersionAllowed,false);
    assert.deepEqual(wildsAquaticPresentationDiagnostics(),before);
  }
});

test("a flooded gallery uses the depth above the actual footing",()=>{
  const water={x:297,z:360,canSwim:true,airborne:false,interiorFloorY:-4.526907,
    siteWater:{floorY:-4.526907,waterSurfaceY:-1.626907}};
  for(const [supportElevation,mode] of [[null,"swim"],[-2,"wade"],[-1,"land"]] as const){
    const p=projectWildsAquaticPresentationAtPosition({...water,supportElevation});
    assert.equal(p.mode,mode);
    assert.equal(p.scubaVisible,mode==="swim");
    assert.equal(p.terrainElevation,supportElevation??water.siteWater.floorY);
  }
});
