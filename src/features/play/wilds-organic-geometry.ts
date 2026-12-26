import * as THREE from "three";
import { applyWildsRockUV } from "./wilds-rock-material";
import { createWildsLeafCluster } from "./wilds-botanical-geometry";

export type WildsOrganicShape = "trunk" | "canopy" | "crown" | "shrub" | "stone";

// Spend the original 32 triangles on a flared root collar, a narrower
// shaft and closed ends. The cap must stay visible on a harvested stump.
function trunkGeometry() {
  const geometry = new THREE.CylinderGeometry(.14,.3,1.2,6,2,true);
  const indices = Array.from(geometry.index!.array);
  // The top ring starts at 0, the root ring at 14. Each has one UV seam.
  for (let i=1; i<5; i++) indices.push(0,i,i+1,14,15+i,14+i);
  geometry.clearGroups();
  geometry.setIndex(indices);
  return geometry;
}

/** Authored form and ambient shading baked once into the existing vertex budget.
 * No extra draw batches, textures, lights or per-frame deformation. */
export function createWildsOrganicGeometry(shape: WildsOrganicShape, compactShrub = false): THREE.BufferGeometry {
  if (shape === "canopy" || shape === "crown" || shape === "shrub") return createWildsLeafCluster(
    shape === "crown" || (compactShrub && shape === "shrub") ? 80 : 144, shape === "shrub");
  const geometry = shape === "trunk"
    ? trunkGeometry()
    : new THREE.DodecahedronGeometry(1, 0);
  const position = geometry.getAttribute("position");
  const colors = new Float32Array(position.count * 3);
  for (let index = 0; index < position.count; index += 1) {
    const x = position.getX(index), y = position.getY(index), z = position.getZ(index);
    const angle = Math.atan2(z, x);
    let shade: number;
    if (shape === "trunk") {
      const height = (y + .6) / 1.2;
      const foot = height < .1;
      const flute = (foot ? 1 : .84) + Math.cos(angle * 3+.82) * (foot ? .18 : .06);
      position.setXYZ(index,x*flute + height*height*.086, foot ? y : height > .9 ? .6 : -.36,
        z*flute + Math.sin(height*4)*.044);
      shade = .54 + height*.32 + Math.sin(angle*3)*.1;
    } else {
      // Chip the shoulders and flatten the bedding planes. Equal positions
      // receive the same offset, including duplicated edges between faces.
      const seam = Math.sin(y*7+x*2+z)*.066;
      const facet = .94 + .11*Math.sin(x*5-z*3+y*7);
      const shelf = Math.min(.74,y*.92 + seam);
      position.setXYZ(index,x*facet*(1+y*.13),shelf,z*facet*(1-x*.12));
      shade = .53 + (y+1)*.2 + seam;
    }
    colors[index * 3] = shade;
    colors[index * 3 + 1] = Math.min(1, shade * 1.025);
    colors[index * 3 + 2] = shade * .94;
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  if (shape === "stone") {
    applyWildsRockUV(geometry);
    // Partial rounding retains hard striations between neighbouring slabs.
    const normal = geometry.getAttribute("normal"), radial = new THREE.Vector3(), face = new THREE.Vector3();
    for (let i=0; i<position.count; i++) {
      radial.fromBufferAttribute(position,i).normalize();
      face.fromBufferAttribute(normal,i).lerp(radial,.34).normalize();
      normal.setXYZ(i,face.x,face.y,face.z);
    }
  }
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}
