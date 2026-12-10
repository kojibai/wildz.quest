import assert from "node:assert/strict";
import test from "node:test";
import { BoxGeometry, Group, Mesh, Vector3 } from "three";
import { createWildsSleepingRigPlacement, projectWildsGroundSleepPose, sameWildsSleepSupport } from "../src/features/play/wilds-sleep-contact";

test("sleep uses the visible body support on a slope and a raised mattress", () => {
  const parent = new Group(), root = new Group();
  parent.position.set(23, 12, -14);
  parent.add(root);
  root.scale.setScalar(.87);
  const body = new Mesh(new BoxGeometry(.4, 1.24, .37));
  body.position.y = .72;
  root.add(body);
  const bag = new Mesh(new BoxGeometry(1, 1, 1));
  bag.position.z = 2;
  bag.visible = false;
  root.add(bag);
  const bed = { position: [0, .5, 0] as const, surfaceY: .3, heading: Math.PI / 2, pitch: Math.PI / 2 };
  const ground = projectWildsGroundSleepPose(x => .18 * x);
  const placement = createWildsSleepingRigPlacement();
  for (const pose of [ground, bed]) {
    root.rotation.set(pose.pitch, pose.heading, 0, "YXZ");
    root.position.set(pose.position[0], pose.position[1], pose.position[2]);
    root.position.y = placement(root, pose);
    root.updateWorldMatrix(true, true);
    const vertex = new Vector3();
    const distances = Array.from({ length: body.geometry.attributes.position.count }, (_, index) => {
      vertex.fromBufferAttribute(body.geometry.attributes.position, index);
      parent.worldToLocal(body.localToWorld(vertex));
      const relativeSurface = pose.surfaceY! + (vertex.x - pose.position[0]) * ("slopeX" in pose ? pose.slopeX ?? 0 : 0);
      return vertex.y - relativeSurface;
    });
    assert.ok(Math.abs(Math.min(...distances) - .002) < .000001);
    assert.ok(sameWildsSleepSupport(pose, { ...pose }));
  }
});
