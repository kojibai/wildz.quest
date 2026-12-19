import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { admitWildsDiscoveryPhysicalNeighborhood } from "../src/features/play/wilds-discovery-sites";
import { projectWildsDiscoverySiteVisuals } from "../src/features/play/wilds-discovery-site-visuals";
import { blendWildsFoothills, createWildsDiscoveryMountainGeometry } from "../src/features/play/wilds-mountain-geometry";
import { createWildsTerrainPatchStream } from "../src/features/play/wilds-terrain-stream";
import { buildWildsTerrainWaterProjection } from "../src/features/play/wilds-terrain-rendering";
import { createGroundWeather } from "../src/features/play/wilds-ground-weather";
import { createWildsFlowerGeometry, createWildsGrassGeometry } from "../src/features/play/wilds-botanical-geometry";
import { GROUND_CLEARANCE } from "../src/features/play/wilds-natural-form";
import { WILDS_MAJOR_ROUTES } from "../src/features/play/wilds-world-geography";

test("6130,-38339 shows rolling meadow through the southwest corner of the west ridge", () => {
  const area = admitWildsDiscoveryPhysicalNeighborhood(47, -300);
  const field = area.mountainFields.find(f => f.id.includes(":48:-300:0:") && f.id.endsWith(":west"))!;
  const site = area.sites.find(s => s.key === field.siteKey)!;
  const [ridge] = projectWildsDiscoverySiteVisuals(site, [field], []).mountainSurfaces;
  const corner = (field.rows - 1) * field.columns;
  assert.ok(Math.abs(field.nodes[corner]!.x - 6131.877048) < .001);
  assert.ok(Math.abs(field.nodes[corner]!.z + 38338.460779) < .001);
  assert.notEqual(field.nodes[corner]!.baseY, field.nodes[corner + 1]!.baseY);
  assert.ok(!ridge.indices.includes(corner));
  const mesh = createWildsDiscoveryMountainGeometry(ridge, site.entrance);
  const rises = mesh.getAttribute("ridgeRise");
  assert.equal(rises.count, mesh.getAttribute("position").count);
  for (let i = 0; i < ridge.indices.length; i += 6) {
    const cell = ridge.indices.slice(i, i + 6);
    assert.ok(cell.some(index => ridge.relief[index] > 0));
    for (const [j, index] of cell.entries()) {
      assert.equal(rises.getX(i + j), Math.fround(field.nodes[index].topY - field.nodes[index].baseY));
    }
  }
  for (let i = ridge.indices.length; i < rises.count; i += 6) {
    assert.equal(rises.getX(i), rises.getX(i + 1));
    assert.equal(rises.getX(i + 2), rises.getX(i + 5));
  }
  mesh.dispose();
});

test("both water layers follow the same displayed bed across seams, grades and patch rebases", () => {
  const pad = { id: "pier", ownerId: "owner", sourceHead: "a", center: { x: 4993, y: 1, z: 4949 },
    halfExtents: { x: 2, z: 2 }, yaw: .4 };
  for (const segments of [4, 6, 8]) for (const pads of [[], [pad]]) {
    const stream = createWildsTerrainPatchStream();
    const seen = new Map<string, number[]>();
    for (const cx of [416, 417, 416]) {
      const ground = stream(cx, 412, 2, segments, pads);
      const water = buildWildsTerrainWaterProjection(cx, 412, 2, segments, pads, "indexed", undefined, ground.positions);
      const bed = new Map<string, number>();
      for (let i = 0; i < ground.positions.length; i += 3) {
        bed.set([ground.positions[i], ground.positions[i + 2]].join(), ground.positions[i + 1]);
      }
      for (const layer of [water.shallow, water.deep]) {
        assert.ok(layer.shore && layer.shore.length > 0);
        assert.equal(layer.shore.length * 3, layer.positions.length * 2);
        for (let i = 0; i < layer.positions.length / 3; i++) {
          const x = layer.positions[3 * i], z = layer.positions[3 * i + 2];
          const key = [x + water.origin.x, z + water.origin.z].join();
          const pair: number[] = layer.shore.slice(2 * i, 2 * i + 2);
          assert.equal(pair[0], water.waterline - (bed.get([x,z].join())! - GROUND_CLEARANCE));
          if (!pads.length) assert.equal(pair[1], 1);
          if (seen.has(key)) assert.deepEqual(pair, seen.get(key));
          seen.set(key, pair);
        }
      }
    }
  }
});

test("route pigment stays on atlas segments across a step and disappears far from the network", () => {
  const weather = createGroundWeather(WILDS_MAJOR_ROUTES);
  const shader = { ...THREE.ShaderLib.standard, uniforms: {} } as Parameters<typeof weather.compile>[0];
  weather.compile(shader);
  for (const x of [-36, -24, -36]) {
    weather.update(100000000, x, -36);
    const spans = shader.uniforms.wildsPaths.value as Float32Array;
    const count = shader.uniforms.wildsPathCount.value;
    assert.ok(count > 0);
    for (let i = 0; i < 4 * count; i += 4) {
      assert.ok(WILDS_MAJOR_ROUTES.some(route => route.points.some(p =>
        p.x === x + spans[i] && p.z === -36 + spans[i + 1])));
    }
  }
  weather.update(100000000, 6096, -38376);
  assert.equal(shader.uniforms.wildsPathCount.value, 0);
});

test("the meadow keeps its triangle budget and has six distinct blade heights", () => {
  const grass = createWildsGrassGeometry(), flower = createWildsFlowerGeometry();
  const blades = grass.getAttribute("position");
  assert.equal(blades.count, 36);
  assert.equal(new Set(Array.from({length: 6}, (_, i) => blades.getY(i * 6 + 5))).size, 6);
  const normal = flower.getAttribute("normal");
  assert.equal(normal.count, 24);
  for (let i = 0; i < normal.count; i++) assert.ok(new THREE.Vector3().fromBufferAttribute(normal, i).length() > .99);
  grass.dispose();
  flower.dispose();
});

test("both rock pigment and its cast shadow use the same rise and curved boundary", () => {
  for (const program of [THREE.ShaderLib.standard, THREE.ShaderLib.depth]) {
    const shader = { ...program, uniforms: {} } as Parameters<typeof blendWildsFoothills>[0];
    blendWildsFoothills(shader, {} as THREE.WebGLRenderer);
    assert.match(shader.vertexShader, /vRidgeRadius = ridgeRadius/);
    assert.match(shader.fragmentShader, /float coverage = smoothstep/);
    assert.match(shader.fragmentShader, /if \(coverage < .95\) discard/);
  }
});
