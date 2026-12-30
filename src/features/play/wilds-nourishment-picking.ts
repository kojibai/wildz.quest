import * as THREE from 'three';

export const BERRY_CORE = { radius: .175, height: .141, halfHeight: .16 } as const;

/** The foliage now exposes individual branches. Preserve the old bush tap
 * volume on the same indexed body, including when the batch is compacted.
 * Other plants in this batch keep their exact visible geometry. */
export function createWildsPlantBodyRaycast(isBush: (slot: number) => boolean): THREE.InstancedMesh['raycast'] {
  const local = new THREE.Matrix4();
  const pad = new THREE.Matrix4().makeScale(.266 / BERRY_CORE.radius, .21 / BERRY_CORE.halfHeight, .266 / BERRY_CORE.radius);
  pad.setPosition(0, (.19 - BERRY_CORE.height) / BERRY_CORE.halfHeight, 0);
  let probe: THREE.Mesh | undefined;
  return function (this: THREE.InstancedMesh, raycaster, intersections) {
    probe ??= new THREE.Mesh(this.geometry, this.material);
    probe.geometry = this.geometry;
    probe.material = this.material;
    for (let slot = 0; slot < this.count; slot++) {
      this.getMatrixAt(slot, local);
      if (isBush(slot)) local.multiply(pad);
      probe.matrixWorld.multiplyMatrices(this.matrixWorld, local);
      const start = intersections.length;
      probe.raycast(raycaster, intersections);
      for (let i = start; i < intersections.length; i++) {
        intersections[i]!.object = this;
        intersections[i]!.instanceId = slot;
      }
    }
  };
}

/** Pointer-only padding around present fruit. No extra rendered mesh, frame work,
 * or target on an empty tree; the stem and harvest target keep their own actions. */
export function createWildsFruitTouchRaycast(radii: readonly number[]): THREE.InstancedMesh['raycast'] {
  const matrix = new THREE.Matrix4(), sphere = new THREE.Sphere(), point = new THREE.Vector3();
  return function (this: THREE.InstancedMesh, raycaster, intersections) {
    const scale = this.matrixWorld.getMaxScaleOnAxis();
    for (let index = 0; index < this.count; index++) {
      const radius = radii[index]; if (!radius || !Number.isFinite(radius)) continue;
      this.getMatrixAt(index, matrix);
      sphere.center.setFromMatrixPosition(matrix).applyMatrix4(this.matrixWorld);
      sphere.radius = radius * scale;
      if (!raycaster.ray.intersectSphere(sphere, point)) continue;
      const distance = raycaster.ray.origin.distanceTo(point);
      if (distance < raycaster.near || distance > raycaster.far) continue;
      intersections.push({ distance, point: point.clone(), object: this, instanceId: index });
    }
  };
}
