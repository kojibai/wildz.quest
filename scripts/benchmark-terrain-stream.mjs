/** Run after pnpm test. CPU geometry preparation only, with identical tile cache starting conditions. */
import assert from "node:assert/strict";
import * as THREE from "three";
import { buildWildsTerrainPatchProjection, clearWildsTerrainRenderCaches, gradeWildsTerrainMeshProjection } from "../.test-build/src/features/play/wilds-terrain-rendering.js";
import { createWildsTerrainPatchStream } from "../.test-build/src/features/play/wilds-terrain-stream.js";
import { wildsTerrainSurfaceTint } from "../.test-build/src/features/play/wilds-place-presentation.js";

function reference(x, z, radius, segments, pads) {
  const mesh = gradeWildsTerrainMeshProjection(buildWildsTerrainPatchProjection(x,z,radius,segments,pads),pads);
  return {
    positions: new Float32Array(mesh.positions),
    normals: new Float32Array(mesh.normals),
    colors: new Float32Array(mesh.vertices.flatMap(vertex => [...wildsTerrainSurfaceTint(vertex.surface)])),
    uvs: new Float32Array(mesh.vertices.flatMap(vertex => [vertex.world.x / 3,vertex.world.z / 3])),
    indices: new THREE.BufferGeometry().setIndex(Array.from(mesh.indices)).index.array
  };
}
const pad = { center: { x: 0, y: 2, z: 0 }, halfExtents: { x: 2, z: 3 }, yaw: .35 };
for (const pads of [[],[pad]]) {
  const times = { reference: [], stream: [] };
  for (let run = 0; run < 4; run++) {
    const builders = { reference, stream: createWildsTerrainPatchStream() };
    for (const version of run % 2 ? ["stream","reference"] : ["reference","stream"]) {
      clearWildsTerrainRenderCaches();
      const build = builders[version];
      for (let i = -6; i < 21; i++) {
        const x = pads.length ? Math.abs((i + 6) % 12 - 6) - 3 : i;
        const start = performance.now();
        const geometry = build(x,0,4,8,pads);
        const duration = performance.now() - start;
        if (i >= 0) times[version].push(duration);
        if (version === "stream" && i >= 0) assert.equal(geometry.reused,72);
      }
    }
  }
  for (const [version, samples] of Object.entries(times)) {
    samples.sort((a,b) => a-b);
    const quantile = q => +samples[Math.floor(q * samples.length)].toFixed(3);
    console.log({pads:pads.length,version,samples:samples.length,medianMs:quantile(.5),p95Ms:quantile(.95)});
  }
}
