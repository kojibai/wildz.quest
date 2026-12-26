import * as THREE from "three";
import { WILDS_TERRAIN_TILE_SIZE } from "./wilds-terrain-authority";

// One light mask for the five ecology tiles plus a clear border. An exact
// number of texels per tile keeps the penumbra still as the patch rebases.
const density = 6;
const size = 384;
const center = (size - WILDS_TERRAIN_TILE_SIZE * density) / 2;

export function createWildsRootShade() {
  const pixels = new Uint8Array(size * size);
  const map = new THREE.DataTexture(pixels, size, size, THREE.RedFormat);
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  const transform = new THREE.Vector2(density / size, 0);

  // Use the uploaded rest transforms after harvest, clearance, underwater
  // compaction and site grading. No second terrain or placement query.
  function stamp(mesh: THREE.InstancedMesh, radius: number, strength: number) {
    const m = mesh.instanceMatrix.array;
    for (let i = 0; i < mesh.count * 16; i += 16) {
      const r = Math.min(18, density * radius * Math.sqrt(m[i] ** 2 + m[i + 2] ** 2));
      if (r < .5) continue;
      const x = center + m[i + 12] * density - .5, z = center + m[i + 14] * density - .5;
      const limitX = Math.min(size - 2, x + r), limitZ = Math.min(size - 2, z + r);
      const start = Math.max(1, Math.ceil(x - r)), inverse = 1 / (r * r);
      for (let y = Math.max(1, Math.ceil(z - r)); y <= limitZ; y++) {
        const row = 1 - (y - z) ** 2 * inverse;
        for (let j = start; j <= limitX; j++) {
          const falloff = row - (j - x) ** 2 * inverse;
          if (falloff <= 0) continue;
          const index = y * size + j;
          pixels[index] = Math.max(pixels[index], strength * falloff * falloff);
        }
      }
    }
  }

  function place(tileRadius: number, trunks: THREE.InstancedMesh, crowns: THREE.InstancedMesh,
    shrubs: THREE.InstancedMesh, stones: THREE.InstancedMesh, grass: THREE.InstancedMesh) {
    transform.y = (center - tileRadius * WILDS_TERRAIN_TILE_SIZE * density) / size;
    pixels.fill(0);
    stamp(crowns, 1.45, 86);
    stamp(trunks, .68, 190);
    stamp(shrubs, 1.25, 159);
    stamp(stones, 1.65, 185);
    stamp(grass, .82, 106);
    map.needsUpdate = true;
  }
  return { map, transform, place };
}
