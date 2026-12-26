import * as THREE from "three";
import type { createWildsTerrainPatchStream } from "./wilds-terrain-stream";

type Patch = ReturnType<ReturnType<typeof createWildsTerrainPatchStream>>;

// Swap only after React commits. A speculative tile may be abandoned, so
// never copy its heights over the displayed patch or its sole sampler.
// With the same layout Three keeps the VAO and updates the existing stores.
export function commitWildsTerrainPatch(geometry: THREE.BufferGeometry, patch: Patch) {
  if (geometry.index?.array !== patch.indices) throw Error("wilds_patch_topology_mismatch");
  function update(name: string, values: Float32Array, size: number) {
    const attribute = geometry.getAttribute(name) as THREE.BufferAttribute | undefined;
    if (!attribute) {
      geometry.setAttribute(name, new THREE.BufferAttribute(values, size).setUsage(THREE.DynamicDrawUsage));
    } else if (attribute.array !== values) {
      attribute.array = values;
      attribute.needsUpdate = true;
    }
  }
  update("position", patch.positions, 3);
  update("normal", patch.normals, 3);
  update("uv", patch.uvs, 2);
  update("color", patch.colors, 3);
  if (geometry.boundingBox) geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
}
