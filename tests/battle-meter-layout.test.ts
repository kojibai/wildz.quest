import { test } from "node:test";
import assert from "node:assert/strict";
import { OrthographicCamera, Object3D } from "three";
import { createBattleMeterLayout } from "../src/features/play/battle-meter-layout";

test("contact, a side switch and edge hits retain two readable meter and damage lanes", () => {
  const camera = new OrthographicCamera(-1,1,1,-1,.1,100);
  camera.position.z = 2;
  camera.updateMatrixWorld();
  const a = new Object3D(), b = new Object3D();
  const layout = createBattleMeterLayout();
  for (const [width,height] of [[320,568],[416,859],[844,390],[1280,800]] as const) {
    const screen = {width,height};
    const meter = Math.max(118, Math.min(156,width*.18));
    for (const x of [-1,0,.1,1]) for (const peer of [x,0,-x]) {
      a.position.set(x,1,0);
      b.position.set(peer,1,0);
      a.updateMatrixWorld();
      b.updateMatrixWorld();
      layout.wild(b,camera,screen);
      const [ax,ay] = layout.player(a,camera,screen);
      const [bx,by] = layout.wild(b,camera,screen);
      assert.ok(Math.abs(ax!-bx!) >= meter+9);
      for (const center of [ax!,bx!]) assert.ok(center >= meter/2+9 && center <= width-meter/2-9);
      assert.ok(ay! >= 88 && by! >= 88);
    }
  }
});
