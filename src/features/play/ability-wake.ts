// Pack the six tips of each octahedron into one indexed transparent mesh.
// This shares the world's ordinary transparent material program. The first
// harvest must not introduce an instanced shader variant on the render thread.
export const wakeCount = 24;

export function createAbilityWake() {
  const positions = new Float32Array(wakeCount * 6 * 3);
  const indices = new Uint16Array(wakeCount * 24);
  const faces = [0,2,4, 0,4,3, 0,3,5, 0,5,2, 1,2,5, 1,5,3, 1,3,4, 1,4,2];
  for (let i = 0; i < indices.length; i++) {
    indices[i] = Math.floor(i / 24) * 6 + faces[i % 24]!;
  }
  return { positions, indices };
}

// Apply each pose to ±X, ±Y and ±Z directly from its matrix columns.
export function writeWakeParticle(out: Float32Array, index: number, matrix: readonly number[]) {
  let offset = index * 18;
  for (let axis = 0; axis < 12; axis += 4) {
    for (let j = 0; j < 3; j++) {
      const center = matrix[12 + j]!, delta = matrix[axis + j]!;
      out[offset + j] = center + delta;
      out[offset + j + 3] = center - delta;
    }
    offset += 6;
  }
}
