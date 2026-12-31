import { Object3D, OrthographicCamera } from "three";
import { test } from "node:test";
import assert from "node:assert/strict";
import { fieldNameplates } from "../src/features/play/field-nameplates";

test("nearby world names stack above the same anchor and free their slots on the next frame",()=>{
  const camera=new OrthographicCamera(-1,1,1,-1,.1,10);
  const anchor=new Object3D();
  anchor.position.z=-1;
  anchor.updateMatrixWorld();
  const size={width:390,height:844};
  const names=fieldNameplates();
  const a=names.trainer(anchor,camera,size);
  const b=names.visitor(anchor,camera,size);
  const c=names.creature(anchor,camera,size);
  assert.ok(a[1]! - b[1]! >= 53);
  assert.ok(b[1]! - c[1]! >= 26);
  assert.ok(c[1]! > 150);
  names.reset();
  assert.deepEqual(names.visitor(anchor,camera,size),a);
  anchor.position.x=3;
  anchor.updateMatrixWorld();
  assert.ok(names.visitor(anchor,camera,size)[0]!<0);
});
