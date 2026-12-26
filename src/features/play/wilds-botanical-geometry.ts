import * as THREE from "three";
import { GOLDEN_ANGLE, INV_PHI, PHI } from "./wilds-natural-form";

/** The old canopy's 144/80 triangles become individual leaves instead of a solid ball.
 * All detail is authored at creation; instances retain their existing draw batches. */
export function createWildsLeafCluster(triangles: 144 | 80, shrub = false): THREE.BufferGeometry {
  const positions: number[] = [], colors: number[] = [], uvs: number[] = [];
  // A small inner crown gives leaves a connected silhouette instead of floating shards.
  const core = triangles === 80 ? new THREE.IcosahedronGeometry(.58, 0) : new THREE.DodecahedronGeometry(.58, 0);
  const corePosition = core.getAttribute("position"), coreUv = core.getAttribute("uv");
  for (let index = 0; index < corePosition.count; index++) {
    const y = corePosition.getY(index);
    positions.push(corePosition.getX(index), y, corePosition.getZ(index));
    const shade = .42 + (y + .58) * .29;
    colors.push(shade, shade, shade * .83);
    // The middle of the leaf atlas is opaque and also supplies core grain.
    uvs.push(.48 + coreUv.getX(index) * .04, coreUv.getY(index));
  }
  const count = (triangles - corePosition.count / 3) / 2;
  core.dispose();
  const up = new THREE.Vector3(0, 1, 0), tangent = new THREE.Vector3(), across = new THREE.Vector3();
  for (let leaf = 0; leaf < count; leaf++) {
    const angle = leaf * GOLDEN_ANGLE + (triangles===80 ? .85 : 0);
    const latitude = 1 - 2 * (leaf + .5) / count;
    const height = shrub ? .25 + .7 * latitude : latitude * .9 + .085;
    const curl = Math.sin(angle * PHI + height * PHI);
    const radius = Math.sqrt(1 - height * height);
    const axis = new THREE.Vector3(Math.cos(angle)*radius, height, Math.sin(angle)*radius);
    across.crossVectors(axis,up).normalize();
    tangent.crossVectors(across,axis);
    // Twist the sprays around their own branches so edge-on cards do not
    // all disappear together. The two inner corners stay within the core.
    across.multiplyScalar(Math.cos(curl)).addScaledVector(tangent,Math.sin(curl));
    const base = axis.clone().multiplyScalar(.24);
    const tip = axis.clone().multiplyScalar(.97 + .14*curl);
    tip.y += (shrub ? .14 : -.08) * radius;
    const width = .24 + .058*Math.cos(angle*3.);
    const a = base.clone().addScaledVector(across,-.18);
    const b = base.clone().addScaledVector(across,.18);
    const c = tip.clone().addScaledVector(across,width);
    const d = tip.clone().addScaledVector(across,-width);
    const shade = .88 + .18 * height + .1 * curl;
    for (const [point, u, v, light] of [[a,0,0,.62],[b,1,0,.66],[c,1,1,1.24],
      [a,0,0,.62],[c,1,1,1.24],[d,0,1,1.18]] as const) {
      positions.push(point.x, point.y, point.z);
      colors.push(Math.min(1, shade * light), Math.min(1, shade * light), Math.min(1, shade * light * .83));
      uvs.push(u,v);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute("uv",new THREE.Float32BufferAttribute(uvs,2));
  geometry.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
  geometry.computeVertexNormals();
  // Bend the shading normals toward the crown envelope. Match the two
  // halves at the diagonal and roll the edges away from it. Keeps the leaves
  // rounded under a moving sun without tessellating or changing hit geometry.
  const normals = geometry.getAttribute("normal"), points = geometry.getAttribute("position");
  const radial = new THREE.Vector3(), vein = new THREE.Vector3(), wing = new THREE.Vector3();
  for (let i = 0; i < points.count; i++) {
    radial.fromBufferAttribute(points,i).normalize();
    if (i < corePosition.count) {
      normals.setXYZ(i,radial.x,radial.y,radial.z);
      continue;
    }
    const j = (i - corePosition.count) % 6;
    if (j === 0) {
      vein.fromBufferAttribute(normals,i).add(wing.fromBufferAttribute(normals,i+3)).normalize();
      if (vein.dot(radial) < 0) radial.negate();
      vein.lerp(radial,.32).normalize();
    }
    wing.copy(vein);
    if (j === 1 || j === 5) {
      across.fromBufferAttribute(points,i-j+1).sub(tangent.fromBufferAttribute(points,i-j+5)).normalize();
      wing.addScaledVector(across,j === 1 ? .54 : -.54).normalize();
    }
    normals.setXYZ(i,wing.x,wing.y,wing.z);
  }
  geometry.computeBoundingBox(); geometry.computeBoundingSphere();
  geometry.boundingSphere!.radius += .04;
  return geometry;
}
/** Six curved fans use the same twelve faces, with wind anchored at the soil. */
export function createWildsGrassGeometry() {
  const positions: number[] = [], colors: number[] = [], uvs: number[] = [];
  for (let blade = 0; blade < 6; blade++) {
    const angle = blade * GOLDEN_ANGLE;
    const age = Math.sqrt((blade + .5) / 6);
    const x = Math.cos(angle), z = Math.sin(angle);
    const width = .62 - age*.115;
    for (const [u,v] of [[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]] as const) {
      // Stagger the two top corners and curl one side outward. Alternating
      // the leading edge avoids parallel rows of identical planar clumps.
      const curl = (u-.5) * Math.sin(angle*1.7);
      const radius = age*.59 + v*(age*age*.54 + curl*.23);
      const side = (u*2-1)*width*(.83+.26*v);
      // Peripheral fans form small satellite clumps instead of a uniform
      // ring. Their roots stay on the original contact plane.
      const drift = blade % 2 ? age*.28 : -age*.16;
      positions.push(x*radius-z*side+drift,v*(1.33-age*.69+curl*.32),z*radius+x*side);
      const light = v ? 1.34-.23*age+.22*curl : .53;
      colors.push(light*(.83+.18*x),light,light*.69);
      uvs.push(blade % 2 ? 1-u : u,v);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
  geometry.setAttribute("uv",new THREE.Float32BufferAttribute(uvs,2));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

/** Five petals and a tapered stem use the eight faces of the old bud. */
export function createWildsFlowerGeometry() {
  const positions: number[] = [], colors: number[] = [];
  const heart = [.16, INV_PHI, 0];
  for (let i = 0; i < 3; i++) {
    const a = i * Math.PI * 2 / 3, b = (i + 1) * Math.PI * 2 / 3;
    positions.push(.13 * Math.cos(a), -1.5, .13 * Math.sin(a),
      .13 * Math.cos(b), -1.5, .13 * Math.sin(b), ...heart);
    colors.push(.12,.34,.05, .12,.34,.05, .4,.74,.16);
  }
  for (let i = 0; i < 5; i++) {
    const a = GOLDEN_ANGLE * i, radius = .94 + .13 * Math.sin(a);
    positions.push(...heart);
    for (const side of [-1, 1]) {
      const turn = a + side * INV_PHI;
      positions.push(heart[0] + Math.cos(turn) * radius, .88 + .08 * Math.cos(turn), Math.sin(turn) * radius);
    }
    colors.push(1,.47,.06, 1,.93,.58, 1,.81,.41);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}
