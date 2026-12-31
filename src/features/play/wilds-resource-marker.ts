import * as THREE from "three";

// The source origin sits 5 cm above the soil. Keep the roots buried even
// when the available crop is down to short stubble.
export const HAY_ROOT = -.065;

// One shared, opaque draw. Layer curled leaves around small crowns, with
// longer, finer culms carrying the seed heads above the leaves.
function createMeadowHay() {
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  // Use a private sequence. Generating scenery must not advance Three's
  // global seeded random state or change between mounts.
  let seed = 87493;
  function sample() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const root = new THREE.Color("#816127");
  const stalks = ["#c6a048", "#c69842", "#e1bc62", "#b59e48", "#e3c981"].map(c => new THREE.Color(c));
  const heads = ["#f5db95", "#f6ce71", "#e3b35a"].map(c => new THREE.Color(c));
  function point(x: number, y: number, z: number, color: THREE.Color, light: number) {
    positions.push(x, y, z);
    colors.push(color.r * light, color.g * light, color.b * light);
  }
  function pair(x: number, y: number, z: number, dx: number, dz: number, color: THREE.Color, light: number) {
    point(x - dx, y, z - dz, color, light * .8);
    point(x + dx, y, z + dz, color, light);
  }
  for (let crown = 0; crown < 12; crown++) {
    const angle = crown * 2.4;
    const radius = Math.sqrt(crown / 12) * .31;
    const cx = radius * Math.cos(angle), cz = radius * Math.sin(angle);
    const height = .72 + .19 * sample() - radius * .38;
    for (let i = 0; i < 13; i++) {
      const flowering = i === 0 || (i === 1 && crown % 2 === 0);
      const a = angle + 2.4 * i + sample() * .7;
      const x = cx + .064 * Math.cos(a), z = cz + .064 * Math.sin(a);
      const h = height * (flowering ? .74 + sample() * .17 : .21 + sample() * .57);
      const spread = flowering ? .035 + sample() * .12 : .085 + sample() * .19;
      const dx = Math.cos(a) * spread + .045, dz = Math.sin(a) * spread;
      const w = flowering ? .0045 : .003 + sample() * .009;
      const twist = a + .44 + sample() * 2.3;
      const wx = Math.cos(twist) * w, wz = Math.sin(twist) * w;
      const straw = stalks[Math.floor(sample() * stalks.length)]!;
      const base = positions.length / 3;
      pair(x, HAY_ROOT, z, wx, wz, root, .85);
      pair(x + dx * .27, h * .55, z + dz * .27, wx - wz * .35, wz + wx * .35, straw, .84);
      indices.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
      if (!flowering) {
        // Twist and fold the leaf over its crest, ending in a single point.
        pair(x + dx * .67, h * .86, z + dz * .67, wx * .5 - wz * .45, wz * .5 + wx * .45, straw, 1);
        point(x + dx, h * (.7 + sample() * .41), z + dz, straw, 1.15);
        indices.push(base + 2, base + 3, base + 4, base + 4, base + 3, base + 5, base + 4, base + 5, base + 6);
        continue;
      }
      const tx = x + dx, tz = z + dz;
      const grain = heads[Math.floor(sample() * heads.length)]!;
      pair(tx, h, tz, wx * .7, wz * .7, straw, 1);
      indices.push(base + 2, base + 3, base + 4, base + 4, base + 3, base + 5);
      // Alternating spikelets follow a bowed stem. Overlap their bases so
      // the head reads as one ear from the normal third-person camera.
      const length = .12 + sample() * .065;
      for (let k = 0; k < 6; k++) {
        const t = k / 6, bend = t * (.3 + t * .35);
        const sx = tx + dx * bend, sy = h + length * t, sz = tz + dz * bend;
        const side = (k % 2 ? -1 : 1) * (1 - .55 * t);
        const j = positions.length / 3;
        point(sx - wx * 1.55, sy, sz - wz * 1.55, straw, .95);
        point(sx + wx * 1.55, sy, sz + wz * 1.55, grain, .95);
        point(sx + dx * .3 + wx * side * 4, sy + length * .41, sz + dz * .3 + wz * side * 4, grain, 1.18);
        if (k > 0) indices.push(j - 3, j - 2, j, j, j - 2, j + 1);
        indices.push(j, j + 1, j + 2);
      }
    }
  }
  const tuft = new THREE.BufferGeometry();
  tuft.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  tuft.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  tuft.setIndex(indices);
  tuft.computeVertexNormals();
  return tuft;
}

export function createWildsResourceMarkers() {
  return { capacityPip: new THREE.SphereGeometry(.065, 6, 5), hayTuft: createMeadowHay() };
}
