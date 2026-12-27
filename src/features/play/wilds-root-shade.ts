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
  function stamp(mesh: THREE.InstancedMesh, radius: number, strength: number, canopy = false) {
    const m = mesh.instanceMatrix.array;
    for (let i = 0; i < mesh.count * 16; i += 16) {
      // Follow the planted yaw and both axes. A long slab or a narrow
      // crown should not leave a round halo on its short side.
      const xx = m[i], xz = m[i+2], zx = m[i+8], zz = m[i+10];
      const sx = Math.sqrt(xx*xx + xz*xz), sz = Math.sqrt(zx*zx + zz*zz);
      const rx = Math.min(18, density * radius * sx), rz = Math.min(18, density * radius * sz);
      const r = Math.max(rx,rz);
      if (r < .5 || !rx || !rz) continue;
      const x = center + m[i + 12] * density - .5, z = center + m[i + 14] * density - .5;
      const limitX = Math.min(size - 2, x + r), limitZ = Math.min(size - 2, z + r);
      const start = Math.max(1, Math.ceil(x - r));
      const ux = xx/(sx*rx), uz = xz/(sx*rx), vx = zx/(sz*rz), vz = zz/(sz*rz);
      for (let y = Math.max(1, Math.ceil(z - r)); y <= limitZ; y++) {
        let u = (start-x)*ux + (y-z)*uz, v = (start-x)*vx + (y-z)*vz;
        for (let j = start; j <= limitX; j++, u+=ux, v+=vx) {
          const falloff = 1 - u*u - v*v;
          if (falloff <= 0) continue;
          const index = y * size + j;
          const opacity = strength * falloff * falloff;
          if (canopy) {
            // Sky reaches between the sprays. Layer this broad penumbra
            // over the tighter contact instead of erasing it with max().
            const gaps = u*v;
            const shade = opacity * (1 - 3.4*gaps*gaps);
            pixels[index] += shade * (1 - pixels[index]/255);
          } else {
            pixels[index] = Math.max(pixels[index], opacity);
          }
        }
      }
    }
  }

  function place(tileRadius: number, trunks: THREE.InstancedMesh, crowns: THREE.InstancedMesh,
    shrubs: THREE.InstancedMesh, stones: THREE.InstancedMesh, grass: THREE.InstancedMesh) {
    transform.y = (center - tileRadius * WILDS_TERRAIN_TILE_SIZE * density) / size;
    pixels.fill(0);
    stamp(trunks, .68, 190);
    stamp(shrubs, 1.25, 159);
    stamp(stones, 1.65, 185);
    stamp(grass, .82, 106);
    stamp(crowns, 1.45, 86, true);
    map.needsUpdate = true;
  }
  return { map, transform, place };
}
