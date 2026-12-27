import * as THREE from "three";

// One transient surface. Reuse the same indexed sheet and smooth beads for
// every entry or footstep. No emitters, textures or per-frame allocations.
const SEGMENTS = 128;
const ROWS = 6;
const directions = Array.from({ length: SEGMENTS }, (_, i) => {
  const a = i * Math.PI * 2 / SEGMENTS;
  const crest = .53 + .22 * Math.sin(a * 7) + .17 * Math.cos(a * 11) + .11 * Math.sin(a * 17);
  return { x: Math.cos(a), z: Math.sin(a), crest, reach: 1 + .1 * Math.sin(a * 5) + .07 * Math.cos(a * 13) };
});
const drops = Array.from({ length: 52 }, (_, i) => {
  const angle = i * 2.399963;
  return { x: Math.cos(angle), z: Math.sin(angle), speed: 1.1 + (i * 17 % 23) * .102,
    lift: 2.3 + (i * 11 % 19) * .147, radius: .006 + (i * 13 % 17) * .0013 };
});

// Feather the trailing wave, trough and bright leading lip into the water.
// Keep the same RGBA vertex format as the splash and daylight shafts so a
// first step into shallow water can use their already-rendered program.
const waveFronts = [
  // radius, height, red, green, blue, opacity
  [.55, 0, .25,.58,.62, 0],
  [.62, .002, .54,.84,.88, .13],
  [.66, .003, .78,.96,1, .53],
  [.70, .001, .33,.72,.77, .09],
  [.75, 0, .16,.39,.42, 0],
  [.83, -.003, .02,.13,.16, .36],
  [.88, .001, .26,.65,.64, .22],
  [.91, .005, .85,1,.96, .98],
  [.94, .003, .59,.93,.92, .47],
  [1, 0, .37,.78,.85, 0]
] as const;

export function createWildsContactRipple() {
  const steps = SEGMENTS / 2;
  const wave = new THREE.RingGeometry(waveFronts[0][0], 1, steps, waveFronts.length - 1);
  const positions = wave.getAttribute("position");
  const colors = new THREE.BufferAttribute(new Float32Array(positions.count * 4), 4);
  for (let j = 0; j < waveFronts.length; ++j) {
    const [radius, height, r, g, b, opacity] = waveFronts[j]!;
    for (let i = 0; i <= steps; ++i) {
      const k = j * (steps + 1) + i;
      const ray = directions[(i % steps) * 2]!;
      const reach = radius * (1 + (ray.reach - 1) * .11);
      const energy = .6 + .37 * ray.crest;
      positions.setXYZ(k, ray.x * reach, ray.z * reach, height * energy);
      colors.setXYZW(k, r, g, b, opacity * energy);
    }
  }
  wave.setAttribute("color", colors);
  return wave;
}

export function createWildsWaterImpact() {
  const sheet = SEGMENTS * ROWS;
  const bead = new THREE.SphereGeometry(1, 7, 5);
  const unit = bead.getAttribute("position");
  const size = sheet + drops.length * unit.count;
  const positions = new THREE.BufferAttribute(new Float32Array(size * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const colors = new THREE.BufferAttribute(new Float32Array(size * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const indices: number[] = [];
  for (let i = 0; i < SEGMENTS; ++i) {
    for (let j = 0; j < ROWS - 1; ++j) {
      const a = i * ROWS + j, b = ((i + 1) % SEGMENTS) * ROWS + j;
      indices.push(a,b,a+1, b,b+1,a+1);
    }
  }
  const base = indices.length;
  const beadIndex = bead.getIndex()!;
  for (let i = 0; i < drops.length; ++i) {
    for (let j = 0; j < beadIndex.count; ++j) indices.push(sheet + i * unit.count + beadIndex.getX(j));
  }
  bead.dispose();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", positions);
  geometry.setAttribute("color", colors);
  geometry.setIndex(indices);
  geometry.setDrawRange(0, 0);

  function update(ageMs: number, strength: number, wading: boolean, quality: number) {
    const t = ageMs * .001 + .022;
    const power = wading ? .37 : .69 + .68 * strength;
    const fade = Math.max(0, 1 - t / (.51 * power));
    const radius = (wading ? .075 : .2) + 1.8 * power * t;
    const height = Math.max(0, t * (3.85 * power - 8 * t));
    const rim = Math.min(1, fade * 3);
    if (rim > 0) {
      for (let i = 0; i < SEGMENTS; i++) {
        const ray = directions[i]!;
        const r = radius * ray.reach;
        const h = height * Math.max(.012, ray.crest * .76 - .46 * (1 - fade));
        const foam = rim * (.5 + ray.crest * .5);
        const film = foam * Math.min(1, h * 8) * (.54 + .36 * Math.sin(i * 1.37));
        const k = i * ROWS;
        // Feathered surface foam, a translucent hollow wall, bright curled lip.
        positions.setXYZ(k, ray.x*r*.39, .003, ray.z*r*.39);
        positions.setXYZ(k+1, ray.x*r*.79, .028, ray.z*r*.79);
        positions.setXYZ(k+2, ray.x*r, .012, ray.z*r);
        positions.setXYZ(k+3, ray.x*r*1.03, h*.56, ray.z*r*1.03);
        positions.setXYZ(k+4, ray.x*r*1.18, h*.94, ray.z*r*1.18);
        positions.setXYZ(k+5, ray.x*r*1.23, h, ray.z*r*1.23);
        colors.setXYZW(k, .21,.67,.76,0);
        colors.setXYZW(k+1, .74,.97,1,foam*.88);
        colors.setXYZW(k+2, .12,.56,.64,foam*.72);
        colors.setXYZW(k+3, .16,.63,.77,film*.26);
        colors.setXYZW(k+4, .61,.95,1,film*.7);
        colors.setXYZW(k+5, .96,1,1,film);
      }
    }
    const count = Math.min(drops.length, Math.ceil((wading ? 10 : drops.length) * quality));
    let used = 0;
    for (let i = 0; i < count; ++i) {
      const drop = drops[i]!;
      const vy = drop.lift * power;
      const y = t * (vy - 7 * t);
      if (y <= 0) continue;
      const r = (wading ? .08 : .18) + t * drop.speed * power;
      const width = drop.radius * power * Math.min(1, y * 12);
      const stretch = 1 + Math.abs(vy - 14 * t) * .22;
      const start = sheet + used++ * unit.count;
      for (let j = 0; j < unit.count; ++j) {
        const u = unit.getY(j);
        const shade = .5 + .5 * u;
        positions.setXYZ(start+j, drop.x*r + width*unit.getX(j), y + width*stretch*u, drop.z*r + width*unit.getZ(j));
        colors.setXYZW(start+j, .12 + .84*shade, .52 + .48*shade, .69 + .31*shade, .78 + .2*shade);
      }
    }
    const start = rim > 0 ? 0 : base;
    geometry.setDrawRange(start, base + used * beadIndex.count - start);
    if (!geometry.drawRange.count) return false;
    positions.needsUpdate = colors.needsUpdate = true;
    return true;
  }
  return { geometry, update };
}
