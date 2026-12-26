import * as THREE from "three";
import { GOLDEN_ANGLE, INV_PHI, PHI } from "./wilds-natural-form";

/** The old canopy's 144/80 triangles become individual leaves instead of a solid ball.
 * All detail is authored at creation; instances retain their existing draw batches. */
export function createWildsLeafCluster(triangles: 144 | 80): THREE.BufferGeometry {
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
    const angle = leaf * GOLDEN_ANGLE;
    const height = 1 - 2 * (leaf + .5) / count;
    const curl = Math.sin(angle * PHI + height * PHI);
    const radius = Math.sqrt(1 - height * height) * (.68 + curl * .061);
    const center = new THREE.Vector3(Math.cos(angle) * radius, height * .7, Math.sin(angle) * radius);
    const turn = angle + INV_PHI + .24 * curl;
    tangent.set(Math.cos(turn), .38 + height * .23, Math.sin(turn)).normalize();
    across.crossVectors(tangent, up).normalize();
    const length = .211 + .05 * Math.cos(angle + height), width = length * INV_PHI;
    const tip = center.clone().addScaledVector(tangent, length);
    // Root every leaf inside the solid core, including polar leaves.
    const base = center.clone().normalize().multiplyScalar(.32);
    const left = center.clone().addScaledVector(across, width); left.y -= .025 + curl * .022;
    const right = center.clone().addScaledVector(across, -width); right.y -= .025 - curl * .022;
    const shade = .79 + .17 * height + .093 * curl;
    for (const [point, u, v, light] of [[base, .5, 0, .82], [left, 0, .42, .96], [tip, .5, 1, 1.08], [base, .5, 0, .82], [tip, .5, 1, 1.08], [right, 1, .42, 1]] as const) {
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
  // halves at the midrib and roll the edges away from it. Keeps the leaves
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
/** Tightly folded inner blades open outward as they mature. */
export function createWildsGrassGeometry() {
  const positions: number[] = [], colors:number[]=[];
  for (let blade = 0; blade < 6; blade++) {
    const angle = blade * GOLDEN_ANGLE;
    // Warm transmitted tips and occluded roots in the same twelve faces.
    const warmth=.83+.18*Math.cos(angle);
    for(const light of [.4,.5,.9,.4,.9,1.32]) colors.push(light*warmth,light,light*.66);
    const age = Math.sqrt((blade + .5) / 6);
    const radius = age * .42, height = 1.1 - age * .46;
    const x = Math.cos(angle), z = Math.sin(angle);
    const width = height * .11, bend = age * age * .38;
    const knee = radius + bend * (1 - INV_PHI);
    const left = [x * radius - z * width, 0, z * radius + x * width];
    const middle = [x * knee + z * width * INV_PHI, height * INV_PHI, z * knee - x * width * INV_PHI];
    positions.push(...left, x * radius + z * width, 0, z * radius - x * width, ...middle,
      ...left, ...middle, x * (radius + bend), height, z * (radius + bend));
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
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
