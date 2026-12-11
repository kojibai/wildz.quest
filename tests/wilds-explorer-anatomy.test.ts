import assert from "node:assert/strict";
import {test} from "node:test";
import {projectWildsExplorerAnatomy} from "../src/features/play/wilds-explorer-anatomy";
import {createWildsExplorerFace,createWildsExplorerTorso,wildsExplorerFaceFrontDepth} from "../src/features/play/wilds-explorer-face";
import { createWildsExplorerTrousers, writeWildsExplorerTrousers } from '../src/features/play/wilds-explorer-trousers';
import { Group, Vector3 } from 'three';
test("explorer faces derive deterministically from canonical identity coordinates",()=>{
  assert.deepEqual(projectWildsExplorerAnatomy("Explorer.receiz.id"),projectWildsExplorerAnatomy("@explorer"));
  const profiles=Array.from({length:100},(_,i)=>projectWildsExplorerAnatomy(`explorer_${i}`));
  assert.equal(new Set(profiles.map(p=>JSON.stringify(p))).size,100);
  assert.ok(profiles.every(p=>p.jaw>=.76&&p.jaw<=.98&&p.height>=.98&&p.height<=1.02));
});
test("detailed faces stay batched and remote geometry uses fewer vertices",()=>{
  const anatomy=projectWildsExplorerAnatomy("explorer");
  const local=createWildsExplorerFace(anatomy,"#b97856","#241a17"),remote=createWildsExplorerFace(anatomy,"#b97856","#241a17",true),body=createWildsExplorerTorso(anatomy);
  assert.equal(local.groups.length,0);assert.equal(remote.groups.length,0);
  assert.ok(local.getAttribute("position").count>remote.getAttribute("position").count);
  assert.ok(local.getAttribute("color").count===local.getAttribute("position").count);
  for(const geometry of [local,remote,body]){assert.ok([...geometry.getAttribute("position").array].every(Number.isFinite));geometry.dispose();}
});

test("explorer eyelids can fully close in the existing face draw without changing skull vertices", () => {
  const geometry = createWildsExplorerFace(projectWildsExplorerAnatomy("alder"), "#b97856", "#241a17");
  const positions = geometry.getAttribute("position");
  const closed = geometry.getAttribute("faceClosed");
  assert.ok(closed, "face geometry needs its closed eyelid pose");
  assert.equal(closed.count, positions.count);
  let changed = 0;
  for (let i = 0; i < positions.count; i++) {
    assert.ok(Number.isFinite(closed.getY(i)));
    if (Math.abs(closed.getY(i) - positions.getY(i)) > .0001) changed++;
    if (positions.getY(i) > .12) assert.equal(closed.getY(i), positions.getY(i));
  }
  assert.ok(changed > 40, "both eyelids must have an animated closing surface");
  assert.equal(geometry.groups.length, 0);
  assert.ok(geometry.index!.count / 3 <= 2348, "facial detail must fit the previous local triangle budget");
  geometry.dispose();
});

test("new facial detail remains stable across canonical identity aliases and differs across explorers", () => {
  const anatomy = projectWildsExplorerAnatomy("Explorer.receiz.id");
  assert.ok("detail" in anatomy, "explorer should have individual facial detail");
  assert.deepEqual(anatomy, projectWildsExplorerAnatomy("@explorer"));
  const profiles = Array.from({ length: 256 }, (_, i) => projectWildsExplorerAnatomy(`face_${i}`));
  assert.ok(profiles.every(p => "detail" in p));
  assert.equal(new Set(profiles.map(p => JSON.stringify((p as typeof anatomy).detail))).size, 256);
});

test("each Explorer's ocular geometry stays on its own skull surface in profile", () => {
  for (const identity of ['alder', 'ivy', 'cedar', 'fern', 'river', 'ash']) {
    const anatomy = projectWildsExplorerAnatomy(identity);
    for (const remote of [false, true]) {
      const geometry = createWildsExplorerFace(anatomy, '#b97856', '#241a17', remote);
      const positions = geometry.getAttribute('position'), eyes = geometry.getAttribute('faceOcular');
      for (let i = 0; i < eyes.count; i++) {
        if (!eyes.getX(i)) continue;
        const surface = wildsExplorerFaceFrontDepth(anatomy, positions.getX(i), positions.getY(i));
        const relief = surface - positions.getZ(i);
        assert.ok(relief > 0 && relief < .018, `${identity}: eye relief ${relief} m`);
      }
      geometry.dispose();
    }
  }
});
test('waist, saddle and thighs share a lightweight mesh and follow distinct live joints', () => {
 const rig = createWildsExplorerTrousers(true), other = createWildsExplorerTrousers(true);
 assert.equal(rig.mesh.geometry, other.mesh.geometry);
 assert.notEqual(rig.mesh.skeleton, other.mesh.skeleton);
 const geometry = rig.mesh.geometry;
 const joints = geometry.getAttribute('skinIndex'), weights = geometry.getAttribute('skinWeight');
 const vertices = geometry.getAttribute('position');
 const edges = Array.from({ length: vertices.count }, () => new Set<number>());
 const triangles = geometry.index!;
 assert.ok(triangles.count / 3 < 520);
 for (let i = 0; i < triangles.count; i += 3) {
   const a = triangles.getX(i), b = triangles.getX(i + 1), c = triangles.getX(i + 2);
   edges[a]!.add(b).add(c); edges[b]!.add(a).add(c); edges[c]!.add(a).add(b);
 }
 const connected = new Set<number>([0]);
 for (const i of connected) for (const neighbor of edges[i]!) connected.add(neighbor);
 assert.equal(connected.size, vertices.count);
 const hips = new Group(), torso = new Group(), left = new Group(), right = new Group();
 hips.position.y = .72; torso.position.y = .94; torso.rotation.x = -.31; left.rotation.x = .72; right.rotation.x = -.2;
 writeWildsExplorerTrousers(rig, hips, torso, left, right);
 rig.mesh.updateMatrixWorld(true);
 for (const [joint, expected] of [[1, -1], [2, -1], [3, 1]]) {
   const i = Array.from({ length: joints.count }, (_, index) => index).find(index => joints.getY(index) === joint && weights.getY(index) === 1)!;
   const point = new Vector3().fromBufferAttribute(vertices, i);
   const posed = rig.mesh.applyBoneTransform(i, point.clone());
   assert.ok(Math.sign(posed.z - point.z) === expected, `joint ${joint} did not follow its own pose`);
 }
 for (const item of [rig, other]) { item.mesh.skeleton.dispose(); item.material.dispose(); }
});
test('shirt hem overlaps the trouser waistband with a smooth fitted edge', () => {
 const anatomy = projectWildsExplorerAnatomy('hem');
 const torso = createWildsExplorerTorso(anatomy), positions = torso.getAttribute('position');
 let lowest = 0, hemRadius = 0;
 for (let i = 0; i < positions.count; i++) {
   const y = positions.getY(i);
   if (y < lowest) lowest = y;
   if (y > -.15 && y < -.105) hemRadius = Math.max(hemRadius, Math.abs(positions.getX(i)));
 }
 assert.ok(lowest < -.15, 'shirt hem should extend below the waist seam');
 assert.ok(hemRadius > .17 * anatomy.waist, 'shirt hem should cover the trouser waistband');
 torso.dispose();
});
