import * as THREE from "three";
import type { createWildsTerrainPatchStream } from "./wilds-terrain-stream";

type Patch = ReturnType<ReturnType<typeof createWildsTerrainPatchStream>>;

// Swap only after React commits. A speculative tile may be abandoned, so
// never copy its heights over the displayed patch or its sole sampler.
// With the same layout Three keeps the VAO and updates the existing stores.
export function commitWildsTerrainPatch(geometry: THREE.BufferGeometry, patch: Patch) {
  if (geometry.index?.array !== patch.indices) throw Error("wilds_patch_topology_mismatch");
  function update(name: string, values: Float32Array, size: number) {
    const attribute = geometry.getAttribute(name) as THREE.BufferAttribute | undefined;
    if (!attribute) {
      geometry.setAttribute(name, new THREE.BufferAttribute(values, size).setUsage(THREE.DynamicDrawUsage));
    } else if (attribute.array !== values) {
      attribute.array = values;
      attribute.needsUpdate = true;
    }
  }
  update("position", patch.positions, 3);
  update("normal", patch.normals, 3);
  update("uv", patch.uvs, 2);
  update("color", patch.colors, 3);
  if (geometry.boundingBox) geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
}

// Consecutive triangles cover small strips of the tiled ground and water.
// Index them on first interaction with a committed buffer. Walking across
// tiles without touching the ground costs no indexing work.
const stripSize = 32 * 3;
function surfaceStrips(position: THREE.BufferAttribute, index: THREE.BufferAttribute, material: THREE.Material) {
  const points = position.array, indices = index.array;
  const boxes = new Float32Array(Math.ceil(index.count / stripSize) * 6);
  for (let start = 0, out = 0; start < index.count; start += stripSize) {
    const end = Math.min(index.count, start + stripSize);
    let lx = Infinity, ly = Infinity, lz = Infinity;
    let hx = -Infinity, hy = -Infinity, hz = -Infinity;
    for (let i = start; i < end; i++) {
      const n = indices[i] * 3;
      const x = points[n], y = points[n + 1], z = points[n + 2];
      lx = Math.min(lx, x); ly = Math.min(ly, y); lz = Math.min(lz, z);
      hx = Math.max(hx, x); hy = Math.max(hy, y); hz = Math.max(hz, z);
    }
    boxes[out++] = lx; boxes[out++] = ly; boxes[out++] = lz;
    boxes[out++] = hx; boxes[out++] = hy; boxes[out++] = hz;
  }
  // Only this CPU-only view has a restricted draw range. Share the actual
  // buffers so Three returns the original face index, UVs and normals.
  const probe = new THREE.Mesh(new THREE.BufferGeometry(), material);
  return { points, indices, positionVersion: position.version, indexVersion: index.version, boxes, probe };
}

const strips = new WeakMap<THREE.BufferGeometry, ReturnType<typeof surfaceStrips>>();
const localRay = new THREE.Ray(), inverse = new THREE.Matrix4(), box = new THREE.Box3();

export function raycastWildsSurface(this: THREE.Mesh, raycaster: THREE.Raycaster, hits: THREE.Intersection[]) {
  const geometry = this.geometry;
  const { index, drawRange, boundingSphere } = geometry;
  const position = geometry.attributes.position;
  if (!index || index.count < 8 * stripSize || index.itemSize !== 1 || index.normalized ||
      !boundingSphere || !(position instanceof THREE.BufferAttribute) || !(position.array instanceof Float32Array) ||
      position.itemSize !== 3 || position.normalized || geometry.morphAttributes.position ||
      drawRange.start !== 0 || drawRange.count < index.count || Array.isArray(this.material) ||
      this.getVertexPosition !== THREE.Mesh.prototype.getVertexPosition) {
    return THREE.Mesh.prototype.raycast.call(this, raycaster, hits);
  }
  localRay.copy(raycaster.ray).applyMatrix4(inverse.copy(this.matrixWorld).invert());
  if (localRay.distanceSqToPoint(boundingSphere.center) > (boundingSphere.radius + .00001) ** 2) return;
  let cached = strips.get(geometry);
  if (!cached || cached.points !== position.array || cached.indices !== index.array ||
      cached.positionVersion !== position.version || cached.indexVersion !== index.version) {
    cached = surfaceStrips(position, index, this.material);
    strips.set(geometry, cached);
  }
  const { boxes, probe } = cached;
  const view = probe.geometry;
  probe.matrixWorld.copy(this.matrixWorld);
  probe.material = this.material;
  view.attributes = geometry.attributes;
  view.index = index;
  view.boundingSphere = boundingSphere;
  view.boundingBox = geometry.boundingBox;

  // Coalesce adjacent strips and keep the native triangle order at seams.
  const prior = hits.length;
  let first = -1;
  for (let i = 0, start = 0; i <= boxes.length; i += 6, start += stripSize) {
    if (i < boxes.length) {
      box.min.fromArray(boxes, i);
      box.max.fromArray(boxes, i + 3);
      box.expandByScalar(.00001);
      if (localRay.intersectsBox(box)) {
        if (first < 0) first = start;
        continue;
      }
    }
    if (first >= 0) {
      view.setDrawRange(first, start - first);
      probe.raycast(raycaster, hits);
      first = -1;
    }
  }
  for (let i = prior; i < hits.length; i++) hits[i].object = this;
}
