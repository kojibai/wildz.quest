import assert from "node:assert/strict";
import { test } from "node:test";
import { atlasScaleBar } from "../src/features/play/wilds-atlas-camera";
import { atlasElevationProfile } from "../src/features/play/wilds-atlas-profile";
import { createInitialWildsExplorationAtlas, type WildsExplorationAtlas } from "../src/features/play/wilds-exploration-atlas";
import { wildsTerrainElevation } from "../src/features/play/wilds-terrain-authority";
import { admitWildsDiscoveryPhysicalNeighborhood } from "../src/features/play/wilds-discovery-sites";
import { prepareWildsSiteRuntime, wildsSiteRuntimeGroundY } from "../src/features/play/wilds-site-runtime";

test("the scale bar represents projected distance in CSS pixels through zoom and resize", () => {
  for (const distance of [1, 10, 100, 1000, 10000]) {
    for (const height of [320, 844, 1024]) {
      const scale = atlasScaleBar(distance, 40, height, 1.35)!;
      assert.ok(scale.pixels >= 28 && scale.pixels <= 72.001);
      const meters = parseFloat(scale.label) * (scale.label.endsWith("km") ? 1000 : 1);
      const projected = meters * 1.35 / 48 * height / (2 * distance * Math.tan(Math.PI / 9));
      assert.ok(Math.abs(projected - scale.pixels) < .001);
    }
  }
  assert.equal(atlasScaleBar(10, 40, 0, 1.35), null);
});

test("cross-sections use real terrain, including negative coordinates and the exact destination", () => {
  const atlas = createInitialWildsExplorationAtlas();
  const start = { x: -31, z: 27 }, end = { x: 180, z: -102 };
  const profile = atlasElevationProfile(atlas, start, end)!;
  assert.ok(profile.complete);
  for(const [p,sample] of [[start,profile.runs[0]![0]!],[end,profile.runs[0]!.at(-1)!]] as const){
    const runtime=prepareWildsSiteRuntime(admitWildsDiscoveryPhysicalNeighborhood(Math.floor(p.x/128),Math.floor(p.z/128)));
    const base=wildsTerrainElevation(p.x,p.z);
    const floor=wildsSiteRuntimeGroundY(runtime,"wildz.space.outer.v1",p.x,p.z,base);
    assert.ok(floor>base);
    assert.equal(sample.elevation,floor);
  }
  assert.equal(atlasElevationProfile(atlas, start, start), null);
});

test("even a gap smaller than one sample splits the profile and long trips bound sampling", () => {
  const atlas: WildsExplorationAtlas = { version: 1, siteKeys: [], rows: [
    { z: 0, ranges: [{ minX: 0, maxX: 154 }, { minX: 156, maxX: 360 }] }
  ] };
  const profile = atlasElevationProfile(atlas, { x: 0, z: 0 }, { x: 16000, z: 0 })!;
  assert.equal(profile.complete, false);
  assert.equal(profile.runs.length, 2);
  assert.ok(profile.runs.flat().length <= 97);
  assert.ok(profile.runs[0]!.at(-1)!.offset * 16000 < 155 * 48);
  assert.ok(profile.runs[1]![0]!.offset * 16000 >= 156 * 48);
});

test("10 m on the atlas matches two projected world points across rotation, pitch and zoom", async () => {
  const {PerspectiveCamera,Vector3}=await import("three");
  const {atlasLocalCoordinate}=await import("../src/features/play/wilds-atlas-render-tiles");
  for(const [width,height] of [[390,844],[844,390],[1440,900]] as const)
    for(const zoom of [1,1.5]) for(const yaw of [0,1.2,Math.PI]) for(const tilt of [.25,1.1]) {
      const camera=new PerspectiveCamera(40,width/height,.01,500);
      camera.zoom=zoom;
      camera.updateProjectionMatrix();
      const unit=1.35,distance=height*zoom*.008;
      camera.position.set(Math.sin(yaw)*Math.sin(tilt),Math.cos(tilt),Math.cos(yaw)*Math.sin(tilt)).multiplyScalar(distance);
      camera.lookAt(0,0,0);camera.updateMatrixWorld();
      const project=(m:number)=>new Vector3(atlasLocalCoordinate(-480+m*Math.cos(yaw),-10,unit),0,
        atlasLocalCoordinate(960-m*Math.sin(yaw),20,unit)).project(camera).x*width/2;
      const scale=atlasScaleBar(camera.position.length(),camera.getEffectiveFOV(),height,unit)!;
      assert.equal(scale.label,"10 m");
      assert.ok(Math.abs(project(5)-project(-5)-scale.pixels)<1e-8);
    }
});
