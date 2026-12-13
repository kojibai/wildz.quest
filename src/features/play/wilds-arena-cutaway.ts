import { Box3, Matrix4, Vector3, type InstancedMesh } from "three";
import { wildsConstructionOccludesCamera } from "./wilds-construction-camera";

// Arena furniture is drawn in batches. Preserve each instance's original pose
// and change only the ones crossing the sight line, without splitting the draw.
export function prepareArenaCutaway(mesh: InstancedMesh) {
  const hidden = new Matrix4().makeScale(0, 0, 0);
  const geometry = mesh.geometry;
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  const bounds = new Box3();
  const entries = Array.from({ length: mesh.count }, (_, index) => {
    const matrix = new Matrix4();
    mesh.getMatrixAt(index, matrix);
    bounds.copy(geometry.boundingBox!).applyMatrix4(matrix);
    const center = bounds.getCenter(new Vector3());
    const half = bounds.getSize(new Vector3()).multiplyScalar(.5);
    // Leave room for the explorer's shoulders. A slightly wider exit
    // margin avoids flashing at the edge of the screen during a turn.
    return { matrix, hidden: false,
      entry: { center, halfExtents: half.clone().addScalar(.32) },
      exit: { center, halfExtents: half.addScalar(.46) } };
  });
  mesh.computeBoundingSphere();
  return (camera: Vector3, target: Vector3, companion?: Vector3) => {
    let changed = false;
    for (let i = 0; i < entries.length; i++) {
      const item = entries[i]!;
      const box = item.hidden ? item.exit : item.entry;
      const occluded = wildsConstructionOccludesCamera(box, camera, target) ||
        (!!companion && wildsConstructionOccludesCamera(box, camera, companion));
      if (item.hidden === occluded) continue;
      item.hidden = occluded;
      mesh.setMatrixAt(i, occluded ? hidden : item.matrix);
      changed = true;
    }
    if (changed) mesh.instanceMatrix.needsUpdate = true;
  };
}
