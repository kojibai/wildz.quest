import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

function combine(parts: THREE.BufferGeometry[]) {
  const merged = mergeGeometries(parts, false);
  if (!merged) throw new Error("wildz_resource_marker_merge_failed");
  return merged;
}

// Bake only the rigid transforms. A partially harvested ring still scales
// continuously, independently of the four fixed capacity indicators.
export function createWildsResourceMarkers() {
  const capacityRing = new THREE.TorusGeometry(.62, .055, 7, 24);
  const levelRing = capacityRing.clone().rotateX(-Math.PI / 2).translate(0, .055, 0);
  // Construction lots use this centered geometry independently.
  const capacityPip = new THREE.SphereGeometry(.065, 6, 5);
  const pips = Array.from({ length: 4 }, (_, index) => {
    const angle = index / 4 * Math.PI * 2;
    return capacityPip.clone().translate(Math.cos(angle) * .78, .08, Math.sin(angle) * .78);
  });
  const tuft = Array.from({ length: 9 }, (_, index) => {
    const angle = index / 9 * Math.PI * 2;
    const radius = .18 + index % 3 * .12;
    return new THREE.ConeGeometry(.12, .7, 5)
      .rotateZ((index % 2 ? 1 : -1) * .12).rotateY(angle)
      .translate(Math.cos(angle) * radius, .34, Math.sin(angle) * radius);
  });
  try {
    return {
      capacityRing, capacityPip,
      capacityFull: combine([levelRing, ...pips]),
      capacity1: pips[0]!,
      capacity2: combine(pips.slice(0, 2)),
      capacity3: combine(pips.slice(0, 3)),
      capacity4: combine(pips),
      hayTuft: combine(tuft)
    };
  } finally {
    levelRing.dispose();
    for (const part of pips.slice(1)) part.dispose();
    for (const part of tuft) part.dispose();
  }
}
