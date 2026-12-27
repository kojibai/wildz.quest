import * as THREE from "three";
import { applyWildsRockUV } from "./wilds-rock-material";
import { createWildsGrassGeometry, createWildsLeafCluster } from "./wilds-botanical-geometry";

export type WildsOrganicShape = "trunk" | "canopy" | "crown" | "shrub" | "stone";

// Spend the original 32 triangles on a flared root collar, a narrower
// shaft and closed ends. The cap must stay visible on a harvested stump.
function trunkGeometry() {
  const geometry = new THREE.CylinderGeometry(.14,.3,1.2,6,2,true);
  const indices = Array.from(geometry.index!.array);
  const position = geometry.getAttribute("position"), uv = geometry.getAttribute("uv");
  const points = Array.from(position.array), coords = Array.from(uv.array);
  // A shared vertex would pull the end normals into the sides and stretch
  // one row of bark across the entire stump. Map the cut to the next UV
  // repeat of the same texture so its growth rings have a planar radius.
  for (const start of [0,14]) {
    const cap = points.length / 3;
    const scale = .46 / (start === 0 ? .14 : .3);
    for (let i = start; i < start + 6; ++i) {
      const x = position.getX(i), z = position.getZ(i);
      points.push(x,position.getY(i),z);
      coords.push(1.5 + scale*x,.5 + scale*z);
    }
    for (let i=1; i<5; i++) {
      if (start === 0) indices.push(cap,cap+i,cap+i+1);
      else indices.push(cap,cap+i+1,cap+i);
    }
  }
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(points,3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(coords,2));
  geometry.deleteAttribute("normal");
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
  if (shape === "trunk") {
    const normals = geometry.getAttribute("normal"), seam = new THREE.Vector3(), other = new THREE.Vector3();
    for (const i of [0,7,14]) {
      seam.fromBufferAttribute(normals,i).add(other.fromBufferAttribute(normals,i+6)).normalize();
      normals.setXYZ(i,seam.x,seam.y,seam.z);
      normals.setXYZ(i+6,seam.x,seam.y,seam.z);
    }
  } else {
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

// The authoring geometry keeps separate corners for calculating creases.
// At upload each spray has the exact stream A B C / A C D. Share its
// diagonal, keeping core UV seams and the order of every triangle intact.
export function createWildsFoliageBatch(kind: "grass" | "canopy" | "crown" | "shrub") {
  const geometry = kind === "grass" ? createWildsGrassGeometry() : createWildsOrganicGeometry(kind, true);
  const core = kind === "grass" ? 0 : (kind === "canopy" ? 36 : 20) * 3;
  const count = geometry.getAttribute("position").count;
  const indices = new Uint16Array(count);
  for (let i=0; i<core; i++) indices[i]=i;
  let vertices = core;
  for (let i=core; i<count; i+=6) {
    indices[i] = indices[i+3] = vertices;
    indices[i+1] = vertices+1;
    indices[i+2] = indices[i+4] = vertices+2;
    indices[i+5] = vertices+3;
    vertices += 4;
  }
  for (const [name, attr] of Object.entries(geometry.attributes)) {
    const { array, itemSize: n } = attr;
    for (let src=core, dst=core; src<count; src+=6, dst+=4) {
      array.copyWithin(dst*n, src*n, (src+3)*n);
      array.copyWithin((dst+3)*n, (src+5)*n, (src+6)*n);
    }
    geometry.setAttribute(name, new THREE.BufferAttribute(array.subarray(0,vertices*n),n,attr.normalized));
  }
  return geometry.setIndex(new THREE.BufferAttribute(indices,1));
}
