import assert from "node:assert/strict";
import {test} from "node:test";
import {projectWildsExplorerAnatomy} from "../src/features/play/wilds-explorer-anatomy";
import {createWildsExplorerFace,createWildsExplorerTorso,wildsExplorerFaceFrontDepth,createWildsExplorerChestMark,wildsExplorerSkullWidth} from "../src/features/play/wilds-explorer-face";
import { createWildsExplorerTrousers, writeWildsExplorerTrousers } from '../src/features/play/wilds-explorer-trousers';
import { generateIdentityBoundWildzCharacter, parseWildzCharacter } from "../src/features/identity/wildz-genesis";
import { projectWildzExplorerRender } from "../src/features/play/wildz-explorer-proof";
import { createWildsExplorerHair, projectWildsExplorerHair } from "../src/features/play/wilds-explorer-hair";
import { Group, Vector3, Raycaster, Mesh, MeshBasicMaterial } from 'three';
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

test('shirt front folds inside and outside the actual waistband across outfit widths and poses', () => {
  for (const slim of [true, false]) {
    const rig = createWildsExplorerTrousers(slim);
    const hips = new Group(), spine = new Group();
    const waist = rig.mesh.geometry.getAttribute('position');
    for (const pitch of [0, -.32, -.7, .19]) {
      hips.position.set(.037, .70, 0);
      hips.rotation.set(0, .125, .05);
      spine.position.set(.02, .92, 0);
      spine.rotation.set(pitch, -.20, -.04);
      writeWildsExplorerTrousers(rig, hips, spine, new Group(), new Group());
      rig.mesh.updateMatrixWorld(true);
      hips.updateMatrixWorld();
      spine.updateMatrixWorld();
      const center = spine.worldToLocal(hips.localToWorld(rig.mesh.applyBoneTransform(0, new Vector3().fromBufferAttribute(waist, 0))));
      assert.ok(center.y > 0 && center.z < 0);
      for (const width of [.92, 1, 1.08]) {
        const sx = width * (slim ? .86 : 1), sz = slim ? .72 : .76;
        const body = createWildsExplorerTorso(projectWildsExplorerAnatomy('fern'), sx, sz, slim);
        const p = body.getAttribute('position');
        const front = Array.from({ length: p.count }, (_, i) => i)
          .filter(i => Math.abs(p.getX(i)) < .0001 && p.getZ(i) < 0 && p.getY(i) < -.19);
        assert.ok(front.some(i => p.getZ(i) * sz > center.z + .01), 'underside must tuck in');
        assert.ok(front.some(i => p.getZ(i) * sz < center.z - .01), 'edge must cover the front');
        const lowest = Math.min(...front.map(i => p.getY(i)));
        assert.ok(lowest + .2 < center.y);
        const edge = Array.from({length:p.count}, (_,i) => i).filter(i => p.getY(i) === lowest);
        assert.ok(edge.length >= 24 && Math.max(...edge.map(i => p.getX(i))) * sx > waist.getX(5));
        body.dispose();
      }
    }
    rig.mesh.skeleton.dispose();
    rig.material.dispose();
  }
});

test("the six sealed hairstyles fit each identity in a single draw and survive alias changes", () => {
  const cuts = ["canopy-crop","river-braid","moss-wave","ember-coil","cloud-sweep","fern-locks"];
  const shapes = new Set<string>();
  for (const cut of cuts) {
    const hair = createWildsExplorerHair(projectWildsExplorerAnatomy("Explorer.receiz.id"),cut);
    const same = createWildsExplorerHair(projectWildsExplorerAnatomy("@explorer"),cut);
    const other = createWildsExplorerHair(projectWildsExplorerAnatomy("alder"),cut);
    const positions = hair.getAttribute("position");
    assert.deepEqual(positions.array,same.getAttribute("position").array);
    assert.notDeepEqual(positions.array,other.getAttribute("position").array);
    assert.equal(hair.groups.length,0);
    assert.ok(hair.index!.count/3 <= 1008);
    for (const key of ["position","normal","color","uv"]) assert.ok([...hair.getAttribute(key).array].every(Number.isFinite));
    shapes.add(JSON.stringify(positions.array));
    hair.dispose(); same.dispose(); other.dispose();
  }
  assert.equal(shapes.size,cuts.length);
});

test("hair uses the creation pulse and identity, including when styles and base pigments coincide", () => {
  const anatomy = projectWildsExplorerAnatomy("shared-fit");
  const project = (raw: string) => {
    const { appearance, character } = projectWildzExplorerRender(parseWildzCharacter(raw)!);
    const hair = projectWildsExplorerHair(anatomy.fingerprint, appearance.hair, appearance.hairProfile, character.digest);
    assert.equal(hair.profile, character.traits.hair);
    return hair;
  };
  const create = (keyId: string, createdAt = "2026-10-09T12:00:00.000Z") =>
    JSON.stringify(generateIdentityBoundWildzCharacter({ keyId, createdAt }));
  const crowd = Array.from({ length: 128 }, (_, i) => project(create("receiz:hair-" + i)));
  assert.equal(new Set(crowd.map(h => h.profile)).size, 6);
  assert.ok(new Set(crowd.map(h => h.color)).size > 110);
  const first = crowd[0]!;
  const reopened = project(create("receiz:hair-0"));
  assert.deepEqual(reopened, first);
  const later = project(create("receiz:hair-0", "2026-10-10T12:00:00.000Z"));
  const fit = (seed: string) => {
    const geometry = createWildsExplorerHair(anatomy, first.profile, seed);
    const positions = geometry.getAttribute("position").array;
    geometry.dispose();
    return positions;
  };
  const original = fit(first.seed);
  assert.deepEqual(fit(reopened.seed), original);
  assert.notDeepEqual(fit(later.seed), original);
  for (const hair of crowd.slice(1)) assert.notDeepEqual(fit(hair.seed), original);
});

test("swept hair covers both temples even for wide faces", () => {
  const material = new MeshBasicMaterial();
  const ray = new Raycaster();
  for (let i=0;i<32;i++) {
    const anatomy = projectWildsExplorerAnatomy("wide-" + i);
    const geometry = createWildsExplorerHair(anatomy, i%2 ? "cloud-sweep" : "moss-wave");
    const scalp = new Mesh(geometry, material);
    for (const side of [-1,1]) for (const y of [.06, .1, .14, .17]) {
      ray.ray.origin.set(side, y*anatomy.faceHeight, 0);
      ray.ray.direction.set(-side,0,0);
      const hit = ray.intersectObject(scalp)[0];
      const temple = Math.sqrt(.225**2 - y*y) * wildsExplorerSkullWidth(anatomy, y);
      assert.ok(hit && Math.abs(hit.point.x) > temple, "hair must clear the side of the skull");
    }
    geometry.dispose();
  }
  material.dispose();
});

test("genesis embroidery follows the shirt in a single mesh for each signature mark", () => {
  const torso = createWildsExplorerTorso(projectWildsExplorerAnatomy("stitch"),.8,.72,true);
  const patterns = new Set<string>();
  for (const mark of ["spiral","star-seed","river","mountain","sprout","crescent"]) {
    const stitch = createWildsExplorerChestMark(torso,.8,.72,.38,mark);
    const pos = stitch.getAttribute("position");
    assert.equal(stitch.groups.length, 0);
    assert.equal(stitch.index!.count/3, 280);
    assert.ok([...pos.array].every(Number.isFinite));
    for (let i=0; i<pos.count; i++) assert.ok(pos.getZ(i) < -.09 && pos.getZ(i) > -.19);
    patterns.add(JSON.stringify(pos.array));
    stitch.dispose();
  }
  torso.dispose();
  assert.equal(patterns.size,6);
});

test("the crown is rounded and the upper shirt turns smoothly into the collar", () => {
  const fit = projectWildsExplorerAnatomy("moss");
  for(const cut of ["canopy-crop","river-braid","moss-wave","ember-coil","cloud-sweep","fern-locks"]) {
    const hair = createWildsExplorerHair(fit,cut);
    const p = hair.getAttribute("position"), normals = hair.getAttribute("normal");
    const top = new Vector3().fromBufferAttribute(p,0);
    for (let i=0; i<=32; i++) {
      assert.equal(normals.getY(i),1);
      const ring = new Vector3().fromBufferAttribute(p,i+33);
      const drop = top.y - ring.y;
      assert.ok(drop > 0 && drop < .2*Math.hypot(ring.x-top.x, ring.z-top.z));
    }
    hair.dispose();
  }
  const shirt = createWildsExplorerTorso(fit);
  const vertices = shirt.getAttribute("position");
  const rows = shirt.parameters.points.length;
  for (const meridian of [6,9,12]) {
    let previous: Vector3 | undefined;
    for (let i=9; i<rows; i++) {
      const j = meridian*rows+i;
      const tangent = new Vector3().fromBufferAttribute(vertices,j).sub(new Vector3().fromBufferAttribute(vertices,j-1));
      assert.ok(tangent.y > 0, "no folded chest or shoulder rows");
      if (previous) assert.ok(previous.angleTo(tangent)<.42, "no abrupt turn toward collar");
      previous = tangent;
    }
  }
  shirt.dispose();
});

test('a local face fit changes skull geometry and keeps animated features and body proportions', async()=>{
  const {measureFace,isFaceFit}=await import('../src/features/wardrobe/face-fit');
  const points=Array.from({length:478},()=>({x:.5,y:.5,z:0}));
  for(const [a,b,span] of [[234,454,.6],[172,397,.48],[127,356,.56],[98,327,.14],[61,291,.22],[33,263,.39],[133,362,.15]] as const){
    points[a]!.x-=span/2;points[b]!.x+=span/2;
  }
  points[10]!.y=.1;points[152]!.y=.9;points[2]!.y=.6;points[168]!.y=.41;
  const fit=measureFace(points,1,'#927154');
  assert.ok(fit && isFaceFit(structuredClone(fit)));
  const {mountFrameComponent}=await import('./support/frame-component-harness');
  const reopen=mountFrameComponent('src/features/wardrobe/PhotoFace.tsx',['reopenPortrait'],{
    isFaceFit,readPhotoPass:async()=>true,
    fitPortrait:()=>assert.fail("saved proportions need no portrait or model"),
    membership:()=>assert.fail("a held permanent upgrade opens offline")
  });
  assert.deepEqual(await reopen.invoke(JSON.parse(JSON.stringify(fit)),"owner","key",{}),fit);
  assert.equal(await reopen.invoke({...fit,jaw:Infinity},"owner","key",{}),undefined);
  assert.equal(isFaceFit({...fit,jaw:Infinity}),false);
  assert.equal(measureFace([],1,'#927154'),null);
  const original=projectWildsExplorerAnatomy('fit');
  const shaped=projectWildsExplorerAnatomy('fit',fit);
  assert.equal(shaped.height,original.height);
  assert.equal(shaped.fingerprint,original.fingerprint);
  assert.equal(shaped.shoulders,original.shoulders);
  const before=createWildsExplorerFace(original,fit.skin,'#231515'),after=createWildsExplorerFace(shaped,fit.skin,'#231515');
  assert.equal(before.getAttribute('position').count,after.getAttribute('position').count);
  assert.notDeepEqual(before.getAttribute('position').array,after.getAttribute('position').array);
  assert.deepEqual(Object.keys(before.attributes),Object.keys(after.attributes));
  before.dispose();after.dispose();
});

test("near and distant explorer noses have symmetric wings and recessed nostrils", async () => {
  const {createWildsExplorerNose} = await import("../src/features/play/wilds-explorer-face");
  const anatomy = projectWildsExplorerAnatomy("nose-check");
  for (const remote of [true,false]) {
    const geometry = createWildsExplorerNose(anatomy, remote);
    const points = geometry.getAttribute("position");
    const size = remote ? 9 : 11;
    assert.equal(points.count,size*size);
    for (let r=0;r<size;r++) for (let c=0;c<size/2;c++) {
      const a=r*size+c,b=r*size+size-1-c;
      assert.equal(points.getX(a)+points.getX(b),0);
      assert.equal(points.getY(a),points.getY(b));
      assert.equal(points.getZ(a),points.getZ(b));
    }
    const inset = (size-3)*size+Math.floor(size/2)+2;
    assert.ok(points.getZ(inset)>points.getZ(inset-1) && points.getZ(inset)>points.getZ(inset+1));
    geometry.dispose();
  }
});

test("the visible trouser fork follows the raised hip socket with unchanged standing leg reach", async () => {
  const {WILDS_EXPLORER_HIP_Y, WILDS_EXPLORER_THIGH, WILDS_EXPLORER_SHIN} =
    await import("../src/features/play/wilds-explorer-footing");
  assert.equal(WILDS_EXPLORER_HIP_Y, 0);
  assert.ok(Math.abs(WILDS_EXPLORER_THIGH + WILDS_EXPLORER_SHIN - WILDS_EXPLORER_HIP_Y - .72) < 1e-8);
  for (const slim of [false, true]) {
    const rig = createWildsExplorerTrousers(slim);
    assert.equal(rig.left.position.y, WILDS_EXPLORER_HIP_Y);
    assert.equal(rig.right.position.y, WILDS_EXPLORER_HIP_Y);
    const vertices = rig.mesh.geometry.getAttribute("position");
    let fork = Infinity;
    for (let i=0; i<vertices.count; i++) {
      if (Math.abs(vertices.getX(i)) < 1e-6) fork = Math.min(fork, vertices.getY(i));
    }
    assert.ok(fork < WILDS_EXPLORER_HIP_Y && fork > WILDS_EXPLORER_HIP_Y - .1);
    rig.mesh.skeleton.dispose();
    rig.material.dispose();
  }
});
