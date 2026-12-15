import * as THREE from "three";
import type { WildsDiscoveryMountainSurface } from "./wilds-discovery-site-visuals";
import { applyWildsRockUV } from "./wilds-rock-material";
import { WILDS_TERRAIN_MIN_ELEVATION } from "./wilds-terrain-authority";

// Bury the lower seam beneath the terrain's lowest possible triangle. A
// corner sample alone misses dips between vertices and changes of tile LOD.
export const WILDS_ROCK_FOOT_Y = WILDS_TERRAIN_MIN_ELEVATION - .25;

// Follow the winding of the upward-facing grid. The reverse edge belongs
// to the outward-facing wall. Climbing grids always contain every cell.
export function visitWildsRidgeEdges(columns: number, rows: number, emit: (a: number, b: number) => void,
  indices?: readonly number[]) {
  const bottom = columns * (rows - 1);
  if (indices && indices.length !== (columns - 1) * (rows - 1) * 6) {
    // Discovery grids omit coplanar cells. Follow the actual outline,
    // including inside corners, without putting walls across open ground.
    const filled = new Uint8Array(bottom);
    for (let i = 0; i < indices.length; i += 6) filled[indices[i]!] = 1;
    for (let i = 0; i < indices.length; i += 6) {
      const a = indices[i]!, b = a + columns;
      if (!filled[a - 1]) emit(a, b);
      if (!filled[b]) emit(b, b + 1);
      if (!filled[a + 1]) emit(b + 1, a + 1);
      if (!filled[a - columns]) emit(a + 1, a);
    }
    return;
  }
  for (let x = 0; x < columns - 1; x++) {
    emit(x + 1, x);
    emit(bottom + x, bottom + x + 1);
  }
  for (let z = 0; z < bottom; z += columns) {
    emit(z, z + columns);
    emit(z + columns * 2 - 1, z + columns - 1);
  }
}

export function createWildsDiscoveryMountainGeometry(surface: WildsDiscoveryMountainSurface,
  origin: { x: number; y: number; z: number }) {
  const { columns, rows, positions, indices } = surface;
  const edges: number[] = [];
  visitWildsRidgeEdges(columns, rows, (a, b) => edges.push(a, b), indices);
  // Keep the rim normals separate so deep side faces never change the
  // lighting, texture projection or silhouette of the playable surface.
  const points = new Float32Array(positions.length + edges.length * 6);
  for (let i = 0; i < positions.length; i += 3) {
    points[i] = positions[i]! - origin.x;
    points[i + 1] = positions[i + 1]! - origin.y;
    points[i + 2] = positions[i + 2]! - origin.z;
  }
  const triangles = new Uint32Array(indices.length + edges.length * 3);
  triangles.set(indices);
  for (let i = 0; i < edges.length; i++) {
    const source = edges[i]! * 3;
    const target = positions.length + i * 6;
    points[target] = points[target + 3] = points[source]!;
    points[target + 1] = points[source + 1]!;
    points[target + 2] = points[target + 5] = points[source + 2]!;
    points[target + 4] = Math.min(WILDS_ROCK_FOOT_Y - origin.y, points[source + 1]! - .25);
    if (i % 2 === 0) {
      const a = target / 3;
      triangles.set([a, a + 1, a + 2, a + 2, a + 1, a + 3], indices.length + i * 3);
    }
  }
  const mesh = new THREE.BufferGeometry();
  mesh.setAttribute("position", new THREE.BufferAttribute(points, 3));
  mesh.setIndex(new THREE.BufferAttribute(triangles, 1));
  mesh.computeVertexNormals();
  const flat = mesh.toNonIndexed();
  mesh.dispose();
  return applyWildsRockUV(flat);
}
