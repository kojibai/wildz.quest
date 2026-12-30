import * as THREE from "three";
import { INV_PHI, wildsSurfaceGLSL } from "./wilds-natural-form";
import type { WildsDiscoveryMountainSurface } from "./wilds-discovery-site-visuals";
import { applyWildsRockUV, weatherWildsStone } from "./wilds-rock-material";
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
  const radius = new Float32Array(points.length / 3 * 2);
  for (let i = 0; i < positions.length / 3; i++) {
    radius[i * 2] = 2 * (i % columns) / (columns - 1) - 1;
    radius[i * 2 + 1] = 2 * Math.floor(i / columns) / (rows - 1) - 1;
  }
  const rise = new Float32Array(points.length / 3);
  rise.set(surface.relief);
  const triangles = new Uint32Array(indices.length + edges.length * 3);
  triangles.set(indices);
  for (let i = 0; i < edges.length; i++) {
    const source = edges[i]! * 3;
    const target = positions.length + i * 6;
    // Match each skirt endpoint to its own upper vertex. A genuine
    // precipice stays closed all the way down, even over a lake.
    rise[target / 3] = rise[target / 3 + 1] = rise[source / 3]!;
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
  mesh.setAttribute("ridgeRadius", new THREE.BufferAttribute(radius, 2));
  mesh.setAttribute("ridgeRise", new THREE.BufferAttribute(rise, 1));
  mesh.setIndex(new THREE.BufferAttribute(triangles, 1));
  mesh.computeVertexNormals();
  // Shade and project each shared vertex once. The skirt already owns
  // separate vertices, so its hard edges keep their independent normals.
  // Keep the mountain's mineral tint in cliff faces. The same upward
  // triangles that carry footsteps collect moss, then pale scree and snow.
  const normal = mesh.getAttribute('normal'), pos = mesh.getAttribute('position');
  const colors = new Uint8Array(pos.count * 3);
  const rock = new THREE.Color(surface.rockTone).lerp(new THREE.Color('#c7b798'), .41);
  const meadow = new THREE.Color('#a7bc72').lerp(rock, .21);
  const frost = new THREE.Color('#e4efed'), shade = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const up = Math.max(0, normal.getY(i));
    const height = pos.getY(i) + origin.y;
    const exposure = .08 * Math.sin(pos.getX(i) * .62 + pos.getZ(i) * .41);
    const turf = THREE.MathUtils.smoothstep(up + exposure, .81, 1);
    shade.copy(rock).lerp(meadow, turf).lerp(frost, up * THREE.MathUtils.smoothstep(height + exposure * 10, 17, 26));
    colors[i * 3] = shade.r * 255;
    colors[i * 3 + 1] = shade.g * 255;
    colors[i * 3 + 2] = shade.b * 255;
  }
  mesh.setAttribute('color', new THREE.BufferAttribute(colors, 3, true));
  applyWildsRockUV(mesh);
  const flat = mesh.toNonIndexed();
  mesh.dispose();
  return flat;
}

// Draw over the actual weathered ground before water and other transparent
// effects. Interpolate metres of rise, not vertex opacity, so a steep first
// triangle doesn't turn a whole cliff translucent.
export const blendWildsFoothills: THREE.Material["onBeforeCompile"] = (shader, renderer) => {
  if (shader.fragmentShader.includes("#include <normal_fragment_maps>")) weatherWildsStone(shader, renderer);
  shader.vertexShader = `attribute float ridgeRise;
    attribute vec2 ridgeRadius;
    varying vec3 vFoothill;
    varying vec2 vRidgeRadius;
  ` + shader.vertexShader.replace("#include <begin_vertex>", `
    #include <begin_vertex>
    vRidgeRadius = ridgeRadius;
    vFoothill = vec3(position.xz * (6.28318530718 / 192.), ridgeRise);
  `);
  shader.fragmentShader = `varying vec3 vFoothill;
    varying vec2 vRidgeRadius;
    ${wildsSurfaceGLSL}
  ` + shader.fragmentShader.replace("#include <alphatest_fragment>", `
    // Recover the rounded footprint between the sparse physical samples.
    // Only shallow foothills use the taper. Keep cliffs and skirts solid.
    float grain = wildsVariation(vFoothill.xy);
    float shoulder = ${INV_PHI} * (1. + .42 * grain);
    float rim = smoothstep(.78, .98, length(vRidgeRadius) + .034 * grain);
    float coverage = smoothstep(.06, shoulder + .1, vFoothill.z)
      * (1. - rim * (1. - smoothstep(.2, .55, vFoothill.z)));
    #ifdef DEPTH_PACKING
      // Shadow maps do not blend. Only cast from the solid inner slope.
      if (coverage < .95) discard;
    #else
      diffuseColor.a *= coverage;
      #include <alphatest_fragment>
    #endif
  `);
};
