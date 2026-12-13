import assert from "node:assert/strict";
import test from "node:test";
import { BoxGeometry, InstancedMesh, Matrix4, MeshBasicMaterial, Vector3 } from "three";
import { prepareArenaCutaway } from "../src/features/play/wilds-arena-cutaway";
import { arenaFloorY } from "../src/features/play/wilds-arena-floor";
import { wildsTerrainElevation } from "../src/features/play/wilds-terrain-authority";

test("explorer and crew each stand on their own arena tier and step back to terrain", () => {
  const base = wildsTerrainElevation(0, 0);
  const floor = (x: number, z = 0, ground = base) => arenaFloorY("wildz.space.outer.v1", x, z, ground);
  const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-8);
  near(floor(-2, -1), base + .53);
  near(floor(6, -8), base + .36);
  near(floor(7.4) - floor(8.9), .17);
  near(floor(7.9), base + .39);
  near(floor(11.475), base + .18);
  near(floor(11.7), base);
  near(floor(0, 0, base + 2), base + 2);
  near(floor(0, 0, floor(0)), floor(0));
  near(arenaFloorY("cave", 0, 0, -7), -7);
  assert.ok(Number.isNaN(floor(14, 0, NaN)));
  for (let i = 0; i < 1200; i++) {
    const drop = floor(i / 100) - floor((i + 1) / 100);
    assert.ok(drop >= 0 && drop < .009);
  }
});

test("arena keeps its batches, clears only foreground instances and restores exact poses on rotation", () => {
  const mesh = new InstancedMesh(new BoxGeometry(1,3,1), new MeshBasicMaterial(),3);
  for (const [i,z] of [2,8,-2].entries()) mesh.setMatrixAt(i,new Matrix4().makeTranslation(0,1,z));
  const original=mesh.instanceMatrix.array.slice();
  const update=prepareArenaCutaway(mesh);
  const eye=new Vector3(0,1,5), target=new Vector3(0,1,0);
  update(eye,target);
  assert.equal(mesh.instanceMatrix.array[0],0);
  assert.deepEqual(mesh.instanceMatrix.array.slice(16),original.slice(16));
  const uploads=mesh.instanceMatrix.version;
  update(eye,target);
  assert.equal(mesh.instanceMatrix.version,uploads);
  update(eye.set(5,1,0),target);
  assert.deepEqual(mesh.instanceMatrix.array,original);
  // The margin still protects the shoulders on a grazing pass.
  update(eye.set(0,8,5),target);
  assert.equal(mesh.instanceMatrix.array[0],0);
  update(eye.set(0,12,5),target);
  assert.deepEqual(mesh.instanceMatrix.array,original);
  mesh.dispose();
  mesh.geometry.dispose();
  (mesh.material as MeshBasicMaterial).dispose();
});

test("an off-centre companion clears a separate sight line and releases it when moving away", () => {
  const mesh = new InstancedMesh(new BoxGeometry(.32,2,.32),new MeshBasicMaterial(),3);
  for (const [i,x] of [0,-1,1].entries()) mesh.setMatrixAt(i,new Matrix4().makeTranslation(x,1,2.5));
  const update = prepareArenaCutaway(mesh);
  const camera = new Vector3(0,1.5,5), explorer = new Vector3(0,1,0), companion = new Vector3(-2,.5,0);
  const drawn = () => [0,16,32].map(offset => mesh.instanceMatrix.array[offset] !== 0);
  update(camera,explorer,companion);
  assert.deepEqual(drawn(),[false,false,true]);
  const version = mesh.instanceMatrix.version;
  update(camera,explorer,companion);
  assert.equal(mesh.instanceMatrix.version,version);
  update(camera,explorer,companion.set(2,.5,0));
  assert.deepEqual(drawn(),[false,true,false]);
  update(camera,explorer);
  assert.deepEqual(drawn(),[false,true,true]);
  mesh.dispose();
  mesh.geometry.dispose();
  (mesh.material as MeshBasicMaterial).dispose();
});
