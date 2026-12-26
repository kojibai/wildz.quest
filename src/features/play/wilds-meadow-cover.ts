import * as THREE from "three";
import { wildsBuildSceneryClearedAt, type WildsBuildSceneryFootprint } from "./wilds-build-scenery";
import { WILDS_TERRAIN_TILE_SIZE as tileSize } from "./wilds-terrain-authority";
import { GROUND_CLEARANCE } from "./wilds-natural-form";
import { wildsTerrainSurfaceTint } from "./wilds-place-presentation";

// One tuft per ordinary meadow cell within the central nine tiles. Sample
// the displayed triangles, including their diagonal, without any new height
// queries. Fine foundation grids never multiply the number of instances.
export function placeMeadowCover(mesh: THREE.InstancedMesh, ground: THREE.BufferGeometry,
  tileX: number, tileZ: number, radius: number, clearance: readonly WildsBuildSceneryFootprint[]) {
  const positions = ground.getAttribute("position").array;
  const colors = ground.getAttribute("color").array;
  const indices = ground.index!.array;
  const center = radius * tileSize, ox = tileX * tileSize, oz = tileZ * tileSize;
  const grassRed = Math.fround(wildsTerrainSurfaceTint("grass")[0]);
  const matrix = new THREE.Matrix4();
  let count = 0;
  for (let i = 0; i < indices.length && count < mesh.instanceMatrix.count; i += 6) {
    const a = indices[i]*3, b = indices[i+1]*3, c = indices[i+2]*3, d = indices[i+5]*3;
    if (colors[a] !== grassRed || colors[b] !== grassRed || colors[c] !== grassRed || colors[d] !== grassRed) continue;
    const x = positions[a] - center, z = positions[a+2] - center, step = positions[c] - positions[a];
    if (step < 1 || x < -tileSize || z < -tileSize || x >= 2*tileSize || z >= 2*tileSize) continue;
    let seed = Math.imul((x+ox)*2,73856093) ^ Math.imul((z+oz)*2,19349663);
    seed = Math.imul(seed ^ (seed >>> 16), 0x45d9f3b) >>> 0;
    const u = .1 + (seed & 255) / 320, v = .1 + ((seed >>> 8) & 255) / 320;
    const px = x + u*step, pz = z + v*step;
    if (clearance.length && wildsBuildSceneryClearedAt(clearance,px+ox,pz+oz,.55)) continue;
    const y = u+v <= 1
      ? positions[a+1]*(1-u-v) + positions[b+1]*v + positions[c+1]*u
      : positions[d+1]*(u+v-1) + positions[b+1]*(1-u) + positions[c+1]*(1-v);
    const size = .27 + ((seed >>> 16) & 255) * .00155;
    const angle = (seed >>> 24) * .02454;
    const sin = Math.sin(angle)*size, cos = Math.cos(angle)*size;
    const height = size*(.41 + ((seed >>> 4) & 255)*.00099);
    // Shear the roots onto the supporting triangle while keeping growth
    // vertical. Wide fans no longer hang over the downhill edge.
    const dx = (u+v <= 1 ? positions[c+1]-positions[a+1] : positions[d+1]-positions[b+1]) / step;
    const dz = (u+v <= 1 ? positions[b+1]-positions[a+1] : positions[d+1]-positions[c+1]) / step;
    matrix.set(cos,0,sin,px, dx*cos-dz*sin,height,dx*sin+dz*cos,y-GROUND_CLEARANCE-.022,
      -sin,0,cos,pz, 0,0,0,1);
    mesh.setMatrixAt(count++,matrix);
  }
  mesh.count = count;
  mesh.boundingSphere = null;
  mesh.instanceMatrix.clearUpdateRanges();
  if (count) {
    mesh.instanceMatrix.addUpdateRange(0,count*16);
    mesh.instanceMatrix.needsUpdate = true;
  }
}
