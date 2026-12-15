import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import { admitWildsDiscoveryPhysicalNeighborhood } from "../src/features/play/wilds-discovery-sites";
import { projectWildsDiscoverySiteVisuals } from "../src/features/play/wilds-discovery-site-visuals";
import { createWildsDiscoveryMountainGeometry } from "../src/features/play/wilds-mountain-geometry";
import { createWildsWaterfallCrossingGeometry } from "../src/features/play/wilds-waterfall-crossing-geometry";
import { WILDS_TERRAIN_MIN_ELEVATION, wildsTerrainElevation } from "../src/features/play/wilds-terrain-authority";

// Cancel shared triangle edges in the rendered top independently of the
// generator. Every remaining edge needs two outward-facing triangles with
// the same upper vertices and both feet below every terrain quality tier.
function checkRim(mesh: THREE.BufferGeometry, topCount: number, y: number) {
  const pos = mesh.getAttribute("position");
  const point = (i: number) => new THREE.Vector3().fromBufferAttribute(pos, i);
  const edges = new Set<string>();
  const key = (a: THREE.Vector3, b: THREE.Vector3) => a.toArray().join() + "/" + b.toArray().join();
  for (let i = 0; i < topCount; i += 3) {
    for (let j = 0; j < 3; j++) {
      const a = point(i + j), b = point(i + (j + 1) % 3);
      if (!edges.delete(key(b, a))) edges.add(key(a, b));
    }
  }
  const end = topCount + edges.size * 6;
  assert.ok(pos.count >= end);
  for (let i = topCount; i < end; i += 6) {
    const a = point(i), low = point(i + 1), b = point(i + 2), far = point(i + 5);
    assert.ok(edges.delete(key(a, b)), "wall must share an open top edge");
    assert.ok(b.equals(point(i + 3)) && low.equals(point(i + 4)));
    assert.ok(low.x === a.x && low.z === a.z && far.x === b.x && far.z === b.z);
    assert.ok(Math.max(low.y, far.y) + y < WILDS_TERRAIN_MIN_ELEVATION);
    const outward = new THREE.Vector3(a.z - b.z, 0, b.x - a.x).normalize();
    for (const j of [i, i + 3]) {
      const normal = new THREE.Vector3().fromBufferAttribute(mesh.getAttribute("normal"), j);
      assert.ok(normal.dot(outward) > .999);
    }
  }
  assert.equal(edges.size, 0);
  assert.equal(mesh.getAttribute("uv").count, pos.count);
  mesh.dispose();
}

for (const [rx, rz, index, direction, distance, gap] of [
  [42, -263, 23, 1, .1, 5], // Under the summit join, behind the steps
  [2, -16, 355, -1, 6, 4], // Unobstructed view under the coastal cliff
] as const) {
  test(`rock reaches the ground under the ridge in region ${rx},${rz}`, () => {
    const l = admitWildsDiscoveryPhysicalNeighborhood(rx, rz).climbingLandmarks!.find(s => s.id.endsWith(`:${rx}:${rz}`))!;
    const mesh = createWildsWaterfallCrossingGeometry(l.solids, l.ledges, l.origin, l.kind, l.ridge);
    const a = l.ridge.nodes[index]!, b = l.ridge.nodes[index + 1]!;
    const x = (a.x + b.x) / 2;
    const ground = wildsTerrainElevation(x, a.z);
    const top = (a.topY + b.topY) / 2;
    assert.ok(top - ground > gap);
    const rock = new THREE.Mesh(mesh, new THREE.MeshBasicMaterial());
    for (let y = ground + .01; y < top; y += .1) {
      const ray = new THREE.Raycaster(new THREE.Vector3(x - l.origin.x, y - l.origin.y, a.z - l.origin.z - direction * distance),
        new THREE.Vector3(0, 0, direction), distance - .01, distance + .01);
      assert.ok(ray.intersectObject(rock).length, "missing rear face at " + y);
    }
    mesh.dispose();
    rock.material.dispose();
  });
}

test("all four sides meet the floor on climbing routes, mountains, hills and massifs", () => {
  const kinds = new Set<string>();
  for (const [x, z] of [[3,2], [42,-263], [-5,-5], [5,5]] as const) {
    const area = admitWildsDiscoveryPhysicalNeighborhood(x, z);
    for (const { solids, ledges, origin, kind, ridge } of area.climbingLandmarks ?? []) {
      kinds.add(kind);
      const geo = createWildsWaterfallCrossingGeometry(solids, ledges, origin, kind, ridge);
      checkRim(geo, (ridge.rows - 1) * (ridge.columns - 1) * 6, origin.y);
    }
    for (const site of area.sites) {
      if (!site.mountain) continue;
      const fields = area.mountainFields.filter(f => f.siteKey === site.key);
      for (const surface of projectWildsDiscoverySiteVisuals(site, fields, []).mountainSurfaces) {
        kinds.add(site.mountain.scaleClass);
        const mesh = createWildsDiscoveryMountainGeometry(surface, site.entrance);
        checkRim(mesh, surface.indices.length, site.entrance.y);
      }
    }
  }
  assert.deepEqual(kinds, new Set(["hill", "mountain", "massif", "coastal", "ruin", "ridge"]));
});
