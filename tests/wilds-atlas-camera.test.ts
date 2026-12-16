import assert from "node:assert/strict";
import { PerspectiveCamera, Vector3 } from "three";
import { test } from "node:test";
import { wildsAtlasRotateSpeed, atlasCameraFrame, atlasCameraOpeningFrame, atlasCameraOpeningLimits, preserveWildsAtlasCameraLimits, rebaseWildsAtlasCameraPose, resolveWildsAtlasCameraPose, translateWildsAtlasCamera, wildsAtlasCameraFar } from "../src/features/play/wilds-atlas-camera";

test("fit-all framing includes the complete discovered extent on portrait and landscape screens", () => {
  const input = {
    bounds: { minX: -4, maxX: 6, minZ: -31, maxZ: 4, count: 90 },
    centerRegion: { x: 1.5, z: -13 },
    regionUnit: 11.5 / 36
  };
  for (const viewport of [{ width: 390, height: 844 }, { width: 844, height: 390 }]) {
    const frame = atlasCameraFrame(input, viewport);
    assert.deepEqual(frame.target, [0, 0, 0]);
    assert.ok(frame.position.every(Number.isFinite));
    assert.ok(frame.maxDistance > frame.minDistance);
    assert.ok(frame.far > Math.hypot(...frame.position));
  }
});

test("atlas zoom spans close terrain inspection through a far whole-world overview", () => {
  const frame = atlasCameraFrame({
    bounds: { minX: 0, maxX: 0, minZ: 0, maxZ: 0, count: 1 },
    centerRegion: { x: .5, z: .5 },
    regionUnit: 1.35
  }, { width: 390, height: 844 });

  assert.ok(frame.minDistance <= .5, `expected close inspection, got ${frame.minDistance}`);
  assert.ok(frame.maxDistance >= 512, `expected atlas-wide zoom out, got ${frame.maxDistance}`);
  assert.ok(frame.maxDistance / frame.minDistance >= 1_000);
});

test("recenter translates camera and target together without changing zoom distance", () => {
  const translated = translateWildsAtlasCamera({
    position: [3, 9, 12],
    target: [1, 0, 2],
    nextTarget: [-7, 0, 18]
  });
  assert.deepEqual(translated.target, [-7, 0, 18]);
  assert.deepEqual(translated.position, [-5, 9, 28]);
  assert.equal(
    Math.hypot(3 - 1, 9, 12 - 2),
    Math.hypot(translated.position[0] + 7, translated.position[1], translated.position[2] - 18)
  );
});

test("discovery and zoom changes preserve the camera until Fit is explicitly requested", () => {
  const current = { position: [3, 9, 12] as const, target: [1, 0, 2] as const };
  const expandedFrame = atlasCameraFrame({
    bounds: { minX: -4, maxX: 10_000, minZ: -20_000, maxZ: 4, count: 83 },
    centerRegion: { x: .5, z: .5 },
    regionUnit: 1.35
  }, { width: 390, height: 844 });

  const openingFrame = atlasCameraOpeningFrame({ currentPosition: { x: 245, z: -1433 }, centerRegion: { x: .5, z: .5 }, regionUnit: 1.35 }, { width: 390, height: 844 });
  const preserved = resolveWildsAtlasCameraPose({ current, frame: expandedFrame, openingFrame, lastFitRequest: 4, fitRequest: 4 });
  assert.deepEqual(preserved, { ...current, fitted: false });

  const fitted = resolveWildsAtlasCameraPose({ current, frame: expandedFrame, openingFrame, lastFitRequest: 4, fitRequest: 5 });
  assert.deepEqual(fitted, { position: expandedFrame.position, target: expandedFrame.target, fitted: true });
});

test("opening near You keeps canonical zoom regardless of distant discovery bounds", () => {
  const openingFrame = atlasCameraOpeningFrame({
    currentPosition: { x: 245, z: -1433 },
    centerRegion: { x: 5.5, z: -30.5 },
    regionUnit: 1.35
  }, { width: 390, height: 844 });
  const hugeFit = atlasCameraFrame({
    bounds: { minX: -10_000_000, maxX: 10_000_000, minZ: -10_000_000, maxZ: 10_000_000, count: 90 },
    centerRegion: { x: 5.5, z: -30.5 },
    regionUnit: 1.35
  }, { width: 390, height: 844 });
  const opened = resolveWildsAtlasCameraPose({
    current: { position: [0, 9.6, 11.5], target: [0, 0, 0] },
    frame: hugeFit,
    openingFrame,
    lastFitRequest: null,
    fitRequest: 0
  });

  assert.deepEqual(opened, { ...openingFrame, fitted: true });
  assert.ok(Math.hypot(
    opened.position[0] - opened.target[0],
    opened.position[1] - opened.target[1],
    opened.position[2] - opened.target[2]
  ) < 16);
});

test("floating-origin rebasing preserves zoom and exact extreme world coordinates", () => {
  const regionUnit = 1.35;
  const current = {
    position: [14_062_506, 8, -14_062_490] as const,
    target: [14_062_500, 0, -14_062_500] as const
  };
  const rebased = rebaseWildsAtlasCameraPose({
    centerRegion: { x: .5, z: .5 },
    current,
    regionUnit,
    threshold: 96
  });

  assert.equal(rebased.rebased, true);
  assert.ok(Math.abs(rebased.target[0]) < regionUnit);
  assert.ok(Math.abs(rebased.target[2]) < regionUnit);
  assert.equal(
    Math.hypot(...current.position.map((value, index) => value - current.target[index]!) as [number, number, number]),
    Math.hypot(...rebased.position.map((value, index) => value - rebased.target[index]!) as [number, number, number])
  );
  const worldX = 500_000_000;
  const localX = (worldX / 48 - rebased.centerRegion.x) * regionUnit;
  assert.ok(Math.abs(localX) < 96);
  assert.equal((rebased.centerRegion.x + localX / regionUnit) * 48, worldX);
  const adjacent = localX + regionUnit;
  assert.ok(Math.abs((Math.fround(adjacent) - Math.fround(localX)) - regionUnit) < 1e-5);
});

test("Fit targets the discovered midpoint even when the stable render origin is elsewhere", () => {
  const frame = atlasCameraFrame({
    bounds: { minX: -4, maxX: 6, minZ: -31, maxZ: 4, count: 90 },
    centerRegion: { x: 5.5, z: -30.5 },
    regionUnit: 1.35
  }, { width: 390, height: 844 });
  assert.deepEqual(frame.target, [-5.4, 0, 23.625]);
  assert.equal(frame.position[0], frame.target[0]);
  assert.ok(frame.position[2] > frame.target[2]);
});

test("zoom and bounds changes cannot shrink camera limits around a preserved pose", () => {
  const world = { minDistance: .45, maxDistance: 8_000_000, far: 17_600_000 };
  const local = { minDistance: .45, maxDistance: 512, far: 1_126.4 };
  assert.deepEqual(preserveWildsAtlasCameraLimits(world, local), world);
  assert.deepEqual(preserveWildsAtlasCameraLimits(local, world), world);
});

test("opening locally does not inherit an extreme whole-world depth plane before Fit", () => {
  const limits = atlasCameraOpeningLimits(1.35);
  assert.deepEqual(limits, { minDistance: .45, maxDistance: 512, far: 1126.4 });
});

test("camera framing stays finite for degenerate and released world bounds", () => {
  for (const bounds of [
    { minX: 0, maxX: 0, minZ: 0, maxZ: 0, count: 1 },
    { minX: -10_416_667, maxX: 10_416_667, minZ: -10_416_667, maxZ: 10_416_667, count: 2 }
  ]) {
    const frame = atlasCameraFrame({ bounds, centerRegion: { x: .5, z: .5 }, regionUnit: 0.000001 }, { width: 1, height: 1 });
    assert.ok([...frame.position, ...frame.target, frame.minDistance, frame.maxDistance, frame.far, frame.fov].every(Number.isFinite));
  }
});

 test("a width-long drag rotates the atlas equally on phones and landscape screens", () => {
  for (const viewport of [{ width: 320, height: 740 }, { width: 390, height: 844 }, { width: 844, height: 390 }]) {
    const turns = viewport.width / viewport.height * wildsAtlasRotateSpeed(viewport);
    assert.ok(Math.abs(turns - .75) < 1e-10);
  }
});


test("opening zoom limits already allow the whole discovered map without pressing Fit", () => {
  const frame = atlasCameraFrame({
    bounds: { minX: -100_000, maxX: 100_000, minZ: -80_000, maxZ: 80_000, count: 2 },
    centerRegion: { x: .5, z: .5 }, regionUnit: 1.35
  }, { width: 390, height: 844 });
  const limits = atlasCameraOpeningLimits(1.35, frame);
  assert.ok(limits.maxDistance >= Math.hypot(...frame.position));
});

test("Fit keeps every terrain corner inside narrow, portrait and landscape viewports", () => {
  const bounds = { minX: -10_000, maxX: 30_000, minZ: -20_000, maxZ: 40_000, count: 2 };
  for (const viewport of [{ width: 200, height: 2000 }, { width: 390, height: 844 }, { width: 1600, height: 600 }]) {
    const frame = atlasCameraFrame({ bounds, centerRegion: { x: 0, z: 0 }, regionUnit: 1.35 }, viewport);
    const camera = new PerspectiveCamera(frame.fov, viewport.width / viewport.height, .1, frame.far);
    camera.position.set(...frame.position);
    camera.lookAt(...frame.target);
    camera.updateMatrixWorld();
    for (const x of [bounds.minX, bounds.maxX + 1]) for (const z of [bounds.minZ, bounds.maxZ + 1]) {
      const point = new Vector3(x * 1.35, 0, z * 1.35).project(camera);
      assert.ok(Math.abs(point.x) < 1 && Math.abs(point.y) < 1 && Math.abs(point.z) < 1, `${JSON.stringify(viewport)} clipped ${point.toArray()}`);
    }
  }
});


test("draw distance encloses all land from local, far zoom and off-center camera poses", () => {
  const bounds = { minX: -10_416_667, maxX: 10_416_667, minZ: -10_416_667, maxZ: 10_416_667, count: 2 };
  const centerRegion = { x: 10_416_666.5, z: -10_416_666.5 };
  for (const position of [[0, 9, 12], [0, 1e9, 1e9], [-2e9, 12, 3e9]] as const) {
    const far = wildsAtlasCameraFar({ position, bounds, centerRegion, regionUnit: 1.35 });
    for (const x of [bounds.minX, bounds.maxX + 1]) for (const z of [bounds.minZ, bounds.maxZ + 1]) {
      assert.ok(far > Math.hypot((x - centerRegion.x) * 1.35 - position[0], position[1], (z - centerRegion.z) * 1.35 - position[2]));
    }
    assert.ok(Number.isFinite(far));
  }
});

import { mountFrameComponent } from "./support/frame-component-harness";
import * as cameraTools from "../src/features/play/wilds-atlas-camera";
import { EventDispatcher } from "three";

test("live updates and floating rebases preserve the same pinch subscription and settle at the new origin", () => {
  const element = Object.assign(new EventTarget(), { ownerDocument:new EventTarget() });
  const view={camera:new PerspectiveCamera(), gl:{domElement:element}, size:{width:440,height:914}, invalidate(){}};
  const mounted=mountFrameComponent("src/features/play/WildsAtlasCanvas.tsx",["AtlasCameraRig"],{
    ...cameraTools, useThree:()=>view, MapControls:"map"
  });
  const orbit=Object.assign(new EventDispatcher<{end: object}>(),{target:new Vector3(),update(){}});
  const settled: number[][]=[];
  const props={bounds:{minX:0,minZ:-745,maxX:145,maxZ:4,count:11000},centerRegion:{x:135.5,z:-739.5},
    regionUnit:1.35,currentPosition:{x:6486,z:-35492},fitRequest:0,northRequest:0,recenterRequest:0,
    onRenderCenterRegionChange(){},onSurfaceCenterChange:(p:{x:number;z:number})=>settled.push([p.x,p.z])};
  const initial=mounted.render(props);
  initial.props.ref.current=orbit;
  mounted.flushEffects();
  for (const x of [135.5,135.5,40,0]){
    const next=mounted.render({...props,centerRegion:{x,z:-738}});
    assert.equal(next.props.onEnd,initial.props.onEnd,"Drei disposes pointerup listeners if this prop changes");
    mounted.flushEffects();
  }
  orbit.target.set(2.7,0,1.35);
  orbit.dispatchEvent({type:"end"});
  assert.deepEqual(settled,[[2,-737]]);
  mounted.unmount();
  orbit.dispatchEvent({type:"end"});
  assert.equal(settled.length,1);
});
