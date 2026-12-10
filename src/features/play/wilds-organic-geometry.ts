import * as THREE from "three";
import { createWildsLeafCluster } from "./wilds-botanical-geometry";

export type WildsOrganicShape = "trunk" | "canopy" | "crown" | "shrub" | "stone";

/** Authored form and ambient shading baked once into the existing vertex budget.
 * No extra draw batches, textures, lights or per-frame deformation. */
export function createWildsOrganicGeometry(shape: WildsOrganicShape): THREE.BufferGeometry {
  if (shape === "canopy" || shape === "crown" || shape === "shrub") return createWildsLeafCluster(shape === "crown" ? 80 : 144);
  const geometry = shape === "trunk"
    ? new THREE.CylinderGeometry(.16, .29, 1.2, 8, 1)
    : new THREE.DodecahedronGeometry(1, 0);
  const position = geometry.getAttribute("position");
  const colors = new Float32Array(position.count * 3);
  for (let index = 0; index < position.count; index += 1) {
    const x = position.getX(index), y = position.getY(index), z = position.getZ(index);
    const angle = Math.atan2(z, x);
    let shade: number;
    if (shape === "trunk") {
      const height = (y + .6) / 1.2;
      const flute = 1 + Math.cos(angle * 4) * .14 * (1 - height);
      position.setXYZ(index, x * flute + height * height * .09, y, z * flute - height * .035);
      shade = .62 + height * .3 + Math.cos(angle * 4) * .06;
    } else {
      const seam = Math.sin(y * 7 + x * 2) * .055;
      position.setXYZ(index, x * (1 + y * .13), y * .88 + seam, z * (1 - x * .12));
      shade = .67 + (y + 1) * .13 + seam;
    }
    colors[index * 3] = shade;
    colors[index * 3 + 1] = Math.min(1, shade * 1.025);
    colors[index * 3 + 2] = shade * .94;
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

/** Fractured side faces keep solid boulders distinct from trunks. A broad top
 * supports both palms at the same height as the accepted collision hull. */
export function createWildsVaultBoulderGeometry() {
  const sides = 7;
  const rings = Array.from({ length: 3 }, (_, ring) => Array.from({ length: sides }, (_, i) => {
    const angle = i * 2 * Math.PI / sides + (ring === 1 ? .13 : ring === 0 ? -.10 : 0);
    const seam = Math.sin(i * 3.17 + .63);
    const radius = ring === 2 ? .903 + seam * .014 : ring === 1 ? .963 + seam * .035 : .83 + seam * .094;
    const height = ring === 2 ? 1 : ring === 1 ? .40 + seam * .185 : 0;
    return [Math.cos(angle) * radius, height, Math.sin(angle) * radius] as const;
  }));
  const positions: number[] = [], colors: number[] = [];
  const face = (a: readonly number[], b: readonly number[], c: readonly number[], shade: number) => {
    for (const vertex of [a, b, c]) {
      positions.push(...vertex);
      colors.push(shade * .97, shade, shade * 1.015);
    }
  };
  for (let i = 0; i < sides; i++) {
    const next = (i + 1) % sides;
    const stratum = .065 * Math.sin(i * 3.1 + .85);
    for (let ring = 0; ring < 2; ring++) {
      const low = rings[ring]!, high = rings[ring + 1]!;
      const shade = .61 + ring * .11 + stratum;
      face(low[i]!, high[i]!, low[next]!, shade);
      face(low[next]!, high[i]!, high[next]!, shade + .06);
    }
    face([.066, 1, -.081], rings[2]![next]!, rings[2]![i]!, .86 + stratum);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}
