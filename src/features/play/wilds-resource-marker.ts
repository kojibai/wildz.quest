import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

function combine(parts: THREE.BufferGeometry[]) {
  const merged = mergeGeometries(parts, false);
  if (!merged) throw new Error("wildz_resource_marker_merge_failed");
  return merged;
}

export function createWildsResourceMarkers() {
  // Construction lots use this centered geometry independently.
  const capacityPip = new THREE.SphereGeometry(.065, 6, 5);
  const tuft = Array.from({ length: 9 }, (_, index) => {
    const angle = index / 9 * Math.PI * 2;
    const radius = .18 + index % 3 * .12;
    return new THREE.ConeGeometry(.12, .7, 5)
      .rotateZ((index % 2 ? 1 : -1) * .12).rotateY(angle)
      .translate(Math.cos(angle) * radius, .34, Math.sin(angle) * radius);
  });
  try {
    return { capacityPip, hayTuft: combine(tuft) };
  } finally {
    for (const part of tuft) part.dispose();
  }
}
