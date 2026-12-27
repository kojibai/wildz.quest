import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { BERRY_CORE, createWildsFruitTouchRaycast, createWildsPlantBodyRaycast } from '../src/features/play/wilds-nourishment-picking';

test('fruit accepts a forgiving near tap while a trunk tap remains outside its target', () => {
  const geometry = new THREE.SphereGeometry(1, 8, 6), material = new THREE.MeshBasicMaterial();
  const apples = new THREE.InstancedMesh(geometry, material, 1);
  apples.setMatrixAt(0, new THREE.Matrix4().compose(new THREE.Vector3(.48, 1.7, 0), new THREE.Quaternion(), new THREE.Vector3(.065, .065, .065)));
  // The touch target changes raycasting, never the rendered fruit geometry.
  apples.raycast = createWildsFruitTouchRaycast([.2]);
  try {
    const near = new THREE.Raycaster(new THREE.Vector3(.63, 1.7, 4), new THREE.Vector3(0, 0, -1));
    const picked = near.intersectObject(apples);
    assert.equal(picked.length, 1); assert.equal(picked[0]!.instanceId, 0);
    assert.equal(picked[0]!.object, apples);
    const trunk = new THREE.Raycaster(new THREE.Vector3(0, 1.7, 4), new THREE.Vector3(0, 0, -1));
    assert.equal(trunk.intersectObject(apples).length, 0);
    apples.count = 0;
    assert.equal(near.intersectObject(apples).length, 0, 'depleted fruit must leave no intercepting touch target');
  } finally { geometry.dispose(); material.dispose(); }
});

test('fruit targeting follows translated world roots and respects ray reach', () => {
  const geometry = new THREE.SphereGeometry(1), material = new THREE.MeshBasicMaterial();
  const apples = new THREE.InstancedMesh(geometry, material, 1);
  apples.setMatrixAt(0, new THREE.Matrix4().makeTranslation(.48, 1.7, 0));
  apples.position.set(20, 3, -10); apples.updateMatrixWorld();
  apples.raycast = createWildsFruitTouchRaycast([.2]);
  try {
    const ray = new THREE.Raycaster(new THREE.Vector3(20.63, 4.7, -6), new THREE.Vector3(0, 0, -1), 0, 2);
    assert.equal(ray.intersectObject(apples).length, 0);
    ray.far = 6;
    assert.equal(ray.intersectObject(apples).length, 1);
  } finally { geometry.dispose(); material.dispose(); }
});

test('berry bushes keep the original body target through origin shifts and compaction without padding mushrooms', () => {
  const geometry = new THREE.SphereGeometry(1, 12, 8), material = new THREE.MeshBasicMaterial();
  const bodies = new THREE.InstancedMesh(geometry, material, 2);
  let bush = 1;
  bodies.raycast = createWildsPlantBodyRaycast(slot => slot === bush);
  const old = new THREE.Mesh(geometry, material);
  const local = new THREE.Matrix4().makeScale(BERRY_CORE.radius, BERRY_CORE.halfHeight, BERRY_CORE.radius);
  local.setPosition(1, BERRY_CORE.height, 0);
  const small = new THREE.Matrix4().makeScale(.057, .065, .057).setPosition(-1, .035, 0);
  try {
    for (const origin of [0, -87.5]) {
      bodies.position.set(origin, 2, -3);
      bodies.updateMatrixWorld();
      bodies.setMatrixAt(bush, local);
      bodies.setMatrixAt(1 - bush, small);
      const before = bodies.instanceMatrix.array.slice();
      old.position.set(origin + 1, 2.19, -3);
      old.scale.set(.266,.21,.266);
      old.updateMatrixWorld();
      for (const [x,y] of [[.22,.19],[0,.35],[.3,.19],[0,.13]] as const) {
        const ray = new THREE.Raycaster(new THREE.Vector3(origin + 1 + x, 2 + y, 2), new THREE.Vector3(0,0,-1));
        const expected = ray.intersectObject(old)[0];
        const hit = ray.intersectObject(bodies)[0];
        assert.equal(Boolean(hit), Boolean(expected));
        if (expected) {
          assert.equal(hit!.instanceId,bush);
          assert.equal(hit!.object,bodies);
          assert.ok(hit!.point.distanceTo(expected.point)<1e-6);
        }
      }
      const miss = new THREE.Raycaster(new THREE.Vector3(origin - .93,2.035,2),new THREE.Vector3(0,0,-1));
      assert.equal(miss.intersectObject(bodies).length,0);
      miss.ray.origin.x = origin - 1;
      assert.equal(miss.intersectObject(bodies)[0]?.instanceId,1-bush);
      assert.deepEqual(bodies.instanceMatrix.array,before);
      bush = 1-bush;
    }
    bodies.count=0;
    assert.equal(new THREE.Raycaster().intersectObject(bodies).length,0);
  } finally {
    bodies.dispose(); geometry.dispose(); material.dispose();
  }
});
