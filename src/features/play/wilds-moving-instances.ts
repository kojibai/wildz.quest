import * as THREE from "three";

export type WildsMovingInstancesRuntime = {
  matrix: THREE.Matrix4;
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  rotation: THREE.Euler;
  scale: THREE.Vector3;
};

export type WildsMovingInstancesTarget = {
  instanceMatrix: { needsUpdate: boolean };
  setMatrixAt: (index: number, matrix: THREE.Matrix4) => void;
};

export function createWildsMovingInstancesRuntime(): WildsMovingInstancesRuntime {
  return {
    matrix: new THREE.Matrix4(),
    position: new THREE.Vector3(),
    quaternion: new THREE.Quaternion(),
    rotation: new THREE.Euler(),
    scale: new THREE.Vector3()
  };
}

export function writeWildsMovingInstances(
  runtime: WildsMovingInstancesRuntime,
  target: WildsMovingInstancesTarget | null,
  count: number,
  elapsedTime: number,
  vertical: boolean,
  groundAt?: (x: number, z: number) => number,
  weatherLoad = 0, phase = 0
): WildsMovingInstancesRuntime {
  if (!target) return runtime;
  const load = Math.max(0, Math.min(1, weatherLoad));
  for (let index = 0; index < count; index += 1) {
    if (vertical) {
      // A shower folds the bloom in toward its stem.
      const angle = index / count * Math.PI * 2 + elapsedTime * .08;
      const radius = 1.2 + (index % 3) * .72;
      runtime.position.set(Math.cos(angle)*radius, .42 + Math.sin(elapsedTime*1.5+index)*.2, Math.sin(angle)*radius);
      runtime.rotation.set(0, -angle, .2 + .34*load);
      runtime.scale.set(.7, 1.6 - .52*load, .7);
    } else {
      // Families travel together. The small one tucks inside on bends and
      // steps faster to keep up. A rear adult periodically looks inward.
      const family = Math.floor(index/3), role = index%3, young = role===1;
      const clock = elapsedTime*.24 + phase;
      const stride = elapsedTime*(young ? 10.2 : 7.1) + index*2.33;
      const gap = (.37 - .068*load)*(1-role);
      const angle = clock + family*2*Math.PI/3 + gap + .14*Math.sin(clock*3+family) +
        (young ? .055*Math.sin(stride*.23) : 0);
      const across = young ? -.28 + load*.13 : .07*Math.sin(clock*2+index);
      const rx = 2.42 + across, rz = 1.94 + across + .21*Math.sin(phase);
      const x = Math.cos(angle), z = Math.sin(angle);
      const glance = role===2 ? .42*Math.max(0,Math.sin(elapsedTime*1.35+family))**5 : 0;
      const size = young ? .63 : 1 + .055*Math.sin(index+phase);
      const height = size * (1 + .038*Math.sin(stride) - .075*load);
      // Shift the trail slowly between laps, keeping the group together.
      runtime.position.set(x*rx + .29*Math.sin(clock*.31+family), .34,
        z*rz + .34*Math.cos(clock*.23+family));
      runtime.rotation.set(0, Math.atan2(-z*rx,x*rz) - glance + .04*Math.sin(stride*.5), 0);
      runtime.scale.set(size,height,size);
    }
    if (groundAt) runtime.position.y += groundAt(runtime.position.x, runtime.position.z);
    runtime.quaternion.setFromEuler(runtime.rotation);
    runtime.matrix.compose(runtime.position, runtime.quaternion, runtime.scale);
    target.setMatrixAt(index, runtime.matrix);
  }
  target.instanceMatrix.needsUpdate = true;
  return runtime;
}
