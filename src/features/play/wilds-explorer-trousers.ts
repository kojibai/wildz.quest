import * as THREE from 'three';
import { WILDS_EXPLORER_HIP_HALF_WIDTH, WILDS_EXPLORER_HIP_Y as HIP_Y, WILDS_EXPLORER_THIGH } from './wilds-explorer-footing';

const SIDES = 20;
const SADDLE_Y = HIP_Y - .038;
const BIND_WAIST_Y = .20;
const sharedGeometry = new Map<boolean, THREE.BufferGeometry>();
export function wildsExplorerWaist(slim: boolean) {
  return { width: slim ? .139 : .155, front: .087, back: .084 };
}

/** One connected cloth mesh branches at the saddle into two leg tubes.
 * Blended weights make the waist follow the jacket and the trousers follow
 * the existing leg motion while leaving contacts and collision alone. */
function geometryFor(slim: boolean) {
  const cached = sharedGeometry.get(slim);
  if (cached) return cached;
  const positions: number[] = [], indices: number[] = [], uv: number[] = [];
  const skinIndices: number[] = [], skinWeights: number[] = [];
  const { width: waist, front, back } = wildsExplorerWaist(slim);
  const vertex = (x: number, y: number, z: number, u: number, bone: number, weight: number) => {
    const i = positions.length / 3;
    positions.push(x, y, z);
    uv.push(u, (y + .44) * 1.44);
    skinIndices.push(0, bone, 0, 0);
    skinWeights.push(1 - weight, weight, 0, 0);
    return i;
  };
  const join = (top: number[], bottom: number[], closed = false) => {
    const segments = closed ? top.length : top.length - 1;
    for (let i = 0; i < segments; i++) {
      const next = (i + 1) % top.length;
      indices.push(top[i]!, top[next]!, bottom[i]!, top[next]!, bottom[next]!, bottom[i]!);
    }
  };

  const rings = [
    { y: .218, x: waist, front, back, weight: 1 },
    { y: .151, x: waist * 1.012, front: .094, back: .095, weight: .93 },
    { y: .096, x: .178, front: .104, back: .131, weight: .24 },
    { y: .028, x: .206, front: .107, back: .145, weight: 0 },
    { y: SADDLE_Y, x: .203, front: .093, back: .131, weight: 0 }
  ].map((row, ring) => Array.from({ length: SIDES }, (_, i) => {
    const angle = i * 2 * Math.PI / SIDES - Math.PI / 2;
    const x = row.x * Math.cos(angle);
    const sin = Math.sin(angle), rear = sin > 0;
    const z = sin * (rear ? row.back : row.front);
    const seam = ring > 2 && rear ? Math.exp(-((x / .037) ** 2)) * .017 : 0;
    const legWeight = ring === 4 ? .15 + Math.abs(Math.cos(angle)) * .26 : ring === 3 ? Math.abs(Math.cos(angle)) * .13 : row.weight;
    const bone = ring >= 3 ? (x < 0 ? 2 : 3) : 1;
    return vertex(x, row.y + (ring === 4 ? Math.abs(Math.cos(angle)) * .018 : 0), z - seam, i / SIDES, bone, legWeight);
  }));
  for (let i = 1; i < rings.length; i++) join(rings[i - 1]!, rings[i]!, true);
  const saddle = rings.at(-1)!;
  const half = SIDES / 2;
  const crotch = Array.from({ length: half + 1 }, (_, i) => {
    if (!i) return saddle[0]!;
    if (i === half) return saddle[half]!;
    const t = i / half;
    return vertex(0, SADDLE_Y - Math.sin(t * Math.PI) * .056, -.093 + t * .207, .5, 0, 0);
  });

  for (const side of [1, -1]) {
    const first = side > 0 ? 0 : half;
    const outer = Array.from({ length: half + 1 }, (_, i) => saddle[(first + i) % SIDES]!);
    const inner = side > 0 ? [...crotch].reverse() : crotch;
    const thighRows = [
      { y: -.115, x: .090, z: .090, weight: .78 },
      { y: -.205, x: .087, z: .085, weight: 1 },
      { y: -.294, x: .080, z: .078, weight: 1 },
      { y: HIP_Y - WILDS_EXPLORER_THIGH - .019, x: .064, z: .065, weight: 1 }
    ];
    const thighRings = thighRows.map(row => Array.from({ length: SIDES }, (_, i) => {
      const angle = (first + i) * 2 * Math.PI / SIDES - Math.PI / 2;
      const sin = Math.sin(angle);
      const relief = .003 * Math.cos(angle * 3);
      return vertex(side * WILDS_EXPLORER_HIP_HALF_WIDTH + (row.x + relief) * Math.cos(angle),
        row.y, sin * (row.z + relief) + .009, i / SIDES, side < 0 ? 2 : 3, row.weight);
    }));
    const start = thighRings[0]!;
    join(outer, start.slice(0, half + 1));
    join(inner, [...start.slice(half), start[0]!]);
    for (let i = 1; i < thighRings.length; i++) join(thighRings[i - 1]!, thighRings[i]!, true);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  sharedGeometry.set(slim, geometry);
  return geometry;
}

export function createWildsExplorerTrousers(slim: boolean) {
  const pelvis = new THREE.Bone(), waist = new THREE.Bone();
  const left = new THREE.Bone(), right = new THREE.Bone();
  waist.position.y = BIND_WAIST_Y;
  left.position.set(-WILDS_EXPLORER_HIP_HALF_WIDTH, HIP_Y, 0);
  right.position.set(WILDS_EXPLORER_HIP_HALF_WIDTH, HIP_Y, 0);
  pelvis.add(waist, left, right);
  const material = new THREE.MeshStandardMaterial();
  const mesh = new THREE.SkinnedMesh(geometryFor(slim), material);
  mesh.name = 'explorer-fitted-trousers';
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  mesh.add(pelvis);
  mesh.bind(new THREE.Skeleton([pelvis, waist, left, right]));
  return { mesh, material, waist, left, right, inverseHip: new THREE.Quaternion() };
}

export function writeWildsExplorerTrousers(rig: ReturnType<typeof createWildsExplorerTrousers>, hips: THREE.Group, spine: THREE.Group, left: THREE.Group, right: THREE.Group) {
  const inverse = rig.inverseHip.copy(hips.quaternion).invert();
  rig.waist.position.copy(spine.position).sub(hips.position).applyQuaternion(inverse);
  rig.waist.quaternion.copy(inverse).multiply(spine.quaternion);
  rig.left.quaternion.copy(left.quaternion);
  rig.right.quaternion.copy(right.quaternion);
}
