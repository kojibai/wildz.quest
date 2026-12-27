import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three";
import { createLakeMirror, prepareLakeLocations } from "../src/features/play/wilds-lake-mirror";
import { primeLakeSurface } from "../src/features/play/wilds-water-surface";
import { createHollowGlass, createHollowBloom } from "../src/features/play/wilds-settlement-finish";
import { createWildsTerrainPatchStream } from "../src/features/play/wilds-terrain-stream";
import { buildWildsTerrainWaterProjection, gradeWildsTerrainWaterProjection, type WildsTerrainWaterLayer } from "../src/features/play/wilds-terrain-rendering";

function visibleTriangles(layer: WildsTerrainWaterLayer) {
  const result: number[] = [];
  for (let i = 0; i < layer.indices.length; i += 3) {
    const triangle = layer.indices.slice(i,i+3);
    if (triangle.every(k => layer.shore![2*k] <= 0)) continue;
    for (const k of triangle) result.push(...layer.positions.slice(3*k,3*k+3), ...layer.shore!.slice(2*k,2*k+2));
  }
  return result;
}

test("only the smaller wet layer primes the shared pipeline and culling resumes on draw or cancellation", () => {
  const material = new THREE.MeshPhysicalMaterial();
  const near = new THREE.Mesh(new THREE.BoxGeometry(), material), far = new THREE.Mesh(new THREE.PlaneGeometry(), material);
  let submitted = 0, saved = 0;
  const original = () => { saved++; };
  far.onAfterRender = original;
  const ready = () => { submitted++; };
  near.visible = far.visible = false;
  assert.equal(primeLakeSurface(near, far, ready), undefined);
  near.visible = far.visible = true;
  const cancel = primeLakeSurface(near, far, ready);
  assert.ok(near.frustumCulled && !far.frustumCulled);
  cancel?.();
  assert.equal(far.onAfterRender, original);
  assert.equal(submitted, 0);
  primeLakeSurface(near, far, ready);
  const draw = () => far.onAfterRender({} as THREE.WebGLRenderer, new THREE.Scene(),
    new THREE.Camera(), far.geometry, far.material, new THREE.Group());
  draw();
  assert.ok(far.frustumCulled);
  draw();
  assert.equal(saved, 2);
  assert.equal(submitted, 1);
  near.geometry.dispose(); far.geometry.dispose();
  material.dispose();
});

test("dry water cells cost no vertices and every visible triangle retains its ordered coordinates and swell", () => {
  const foundation = {id:"pier", ownerId:"owner", sourceHead:"a", center:{x:4993,y:1,z:4949},halfExtents:{x:2,z:2},yaw:.4};
  const stream = createWildsTerrainPatchStream();
  for (const segments of [4,6,8]) for (const pads of [[],[foundation]]) {
    for (const x of [416,417,416]) {
      const {positions} = stream(x,412,2,segments,pads);
      const water = (coverage: "continuous" | "visible") => gradeWildsTerrainWaterProjection(
        buildWildsTerrainWaterProjection(x,412,2,segments,pads,"indexed",undefined,positions,coverage),pads);
      const all = water("continuous"), trimmed = water("visible");
      assert.ok(trimmed.deep.positions.length + trimmed.shallow.positions.length < all.deep.positions.length + all.shallow.positions.length);
      for (const part of ["deep","shallow"] as const) {
        assert.deepEqual(visibleTriangles(trimmed[part]),visibleTriangles(all[part]));
      }
    }
  }
  const dry = new Float32Array(25 * 3);
  const empty = buildWildsTerrainWaterProjection(0,0,0,4,[],"indexed",undefined,dry,"visible");
  assert.equal(empty.deep.indices.length + empty.shallow.indices.length,0);
});

test("the lake shares a bounded planar capture and preserves the renderer and the borrowed terrain", () => {
  const mirror = createLakeMirror();
  const ground = new THREE.PlaneGeometry(), scene = new THREE.Scene(), lake = new THREE.Mesh();
  const camera = new THREE.PerspectiveCamera();
  let target: THREE.WebGLRenderTarget | null = null, alpha = .6, draws = 0, disposed = false, fail = false;
  ground.addEventListener("dispose", () => { disposed = true; });
  const renderer = {
    getRenderTarget: () => target, setRenderTarget: (next: THREE.WebGLRenderTarget | null) => { target = next; },
    getClearAlpha: () => alpha, setClearAlpha: (a: number) => { alpha = a; },
    extensions: {has: () => false}, info: {autoReset: true}, xr: {isPresenting: false},
    render(s: THREE.Scene) {
      draws++;
      assert.ok(target && target.width * target.height <= 192 * 128);
      assert.notEqual(s,scene);
      assert.equal(s.children.length,2);
      assert.equal((s.children[0] as THREE.Mesh).geometry,ground);
      if (fail) throw Error("lost");
    }
  };
  function frame(time: number, delta = .016) {
    mirror.prepare(ground,time,delta);
    mirror.draw(renderer as unknown as THREE.WebGLRenderer,scene,camera,lake);
  }
  frame(.01);
  frame(.6,.05);
  frame(.7);
  assert.equal(draws,0);
  frame(1);
  frame(1);
  frame(1.2);
  assert.equal(draws,1);
  lake.modelViewMatrix.makeTranslation(1,0,0);
  frame(1.22);
  assert.equal(draws,1);
  frame(1.4);
  assert.equal(draws,2);
  camera.matrixWorld.makeTranslation(0,-2,0);
  frame(1.7);
  assert.equal(mirror.uniforms.lakeStrength.value,0);
  assert.equal(draws,2);
  camera.matrixWorld.identity();
  // A stream rebase can now change the soil under a stationary camera
  // without replacing the geometry object or changing the projector.
  const position = ground.getAttribute("position") as THREE.BufferAttribute;
  position.array = position.array.slice();
  position.needsUpdate = true;
  frame(1.9);
  assert.equal(draws,3);
  fail = true;
  lake.modelViewMatrix.identity();
  assert.throws(()=>frame(2.2),/lost/);
  assert.equal(target,null);
  assert.equal(alpha,.6);
  assert.equal(renderer.info.autoReset,true);
  mirror.dispose();
  assert.equal(mirror.uniforms.lakeMirror.value,null);
  assert.equal(disposed,false);
  ground.dispose();
});

test("window light stays in the opaque pass with one depth-tested additive halo material", () => {
  const glass = createHollowGlass(), bloom = createHollowBloom();
  assert.equal("transmission" in glass,false);
  assert.equal(glass.transparent,false);
  assert.equal(bloom.material.depthWrite,false);
  assert.equal(bloom.material.depthTest,true);
  assert.equal(bloom.material.blending,THREE.AdditiveBlending);
  glass.dispose();
  bloom.material.dispose();
});

test("instanced grass follows the displayed meadow through a tile shift and clears graded footprints", async () => {
  const {placeMeadowCover} = await import("../src/features/play/wilds-meadow-cover");
  const stream = createWildsTerrainPatchStream();
  const mesh = new THREE.InstancedMesh(new THREE.BufferGeometry(),new THREE.MeshBasicMaterial(),576);
  function read(x: number, cleared = false) {
    const tile = stream(x,-3195,4,8,[]);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(tile.positions,3));
    geometry.setAttribute("color", new THREE.BufferAttribute(tile.colors,3));
    geometry.setIndex(new THREE.BufferAttribute(tile.indices,1));
    const pads = cleared ? [{center:{x:x*12,y:0,z:-3195*12},yaw:.3,halfExtents:{x:48,z:48}}] : [];
    placeMeadowCover(mesh,geometry,x,-3195,4,pads);
    assert.ok(mesh.count <= 576);
    const points = new Map<string, number>();
    const matrix = new THREE.Matrix4();
    for (let i=0; i<mesh.count; ++i) {
      mesh.getMatrixAt(i,matrix);
      const [a,b,c] = new THREE.Vector3().setFromMatrixPosition(matrix).toArray();
      points.set([a+x*12,c].join(),b);
    }
    geometry.dispose();
    return points;
  }
  const first = read(510), next = read(511);
  const overlap = [...first.keys()].filter(key => next.has(key));
  assert.ok(overlap.length > 20);
  for (const key of overlap) assert.equal(next.get(key),first.get(key));
  assert.deepEqual(read(510),first);
  assert.equal(read(510,true).size,0);
  mesh.dispose();
  mesh.geometry.dispose();
  mesh.material.dispose();
});

test("lake location discovery yields between variants and stops at stale or lost programs", () => {
  for (const mode of ["normal","lost","replaced","cancelled","released","null","pending"]) {
    const material = new THREE.ShaderMaterial();
    const queue: Array<() => void> = [];
    let reads = 0, probes = 0, lost = false;
    const owner = () => ({program: {}, usedTimes: 1, getUniforms() { reads++; }});
    const bank = owner(), canopy = owner();
    const state = {programs: new Map([["bank", bank], ["canopy", canopy]])};
    const gl = {
      properties: new Map([[material,state]]), info: { programs: [bank,canopy] },
      extensions: {get: () => ({COMPLETION_STATUS_KHR: 0x91b1})},
      getContext: () => ({isContextLost: () => lost, getProgramParameter(handle: object, status: number) {
        assert.equal(status,0x91b1);
        assert.equal(handle,reads || (probes > 0 && (mode==="replaced" || mode==="released")) ? bank.program : canopy.program);
        probes++;
        return mode==="null" ? null : mode!=="pending" && probes>1;
      }})
    };
    const stop = prepareLakeLocations(gl as unknown as THREE.WebGLRenderer, material,
      run => { queue.push(run); return () => {}; });
    assert.equal(probes,0);
    queue.shift()!();
    assert.equal(reads,0);
    if (mode==="lost") lost = true;
    if (mode==="replaced") canopy.program = {};
    if (mode==="cancelled") stop!();
    if (mode==="released") state.programs.delete("canopy");
    for (let i=0; queue.length && i<12; i++) {
      const previous = reads;
      queue.shift()!();
      assert.ok(reads-previous<=1);
    }
    assert.equal(queue.length,0);
    assert.equal(reads,mode==="normal" ? 2 : mode==="replaced" || mode==="released" ? 1 : 0);
    assert.equal(probes,mode==="normal" ? 3 : mode==="pending" ? 8 : mode==="replaced" || mode==="released" ? 2 : 1);
    material.dispose();
  }
});

test("parallel mirror compilation happens once on a recovered frame and releases its target", () => {
  const mirror = createLakeMirror(), ground = new THREE.PlaneGeometry(), camera = new THREE.PerspectiveCamera();
  let target: THREE.WebGLRenderTarget | null = null, compiles = 0;
  const gl = {
    getRenderTarget: () => target, setRenderTarget: (next: THREE.WebGLRenderTarget | null) => { target = next; },
    extensions: {has: () => true}, xr: {isPresenting: false},
    compile(scene: THREE.Scene) {
      assert.ok(target);
      assert.equal(scene.children.length, 2);
      compiles++;
    }
  } as unknown as THREE.WebGLRenderer;
  mirror.prepare(ground,.5,.05,gl,camera);
  mirror.prepare(ground,.6,.016,gl,camera);
  assert.equal(compiles,0);
  mirror.prepare(ground,.8,.016,gl,camera);
  mirror.prepare(ground,.9,.016,gl,camera);
  assert.equal(compiles,1);
  assert.equal(target,null);
  assert.equal(mirror.uniforms.lakeStrength.value,0);
  mirror.dispose();
  ground.dispose();
});

test("canopy sprays keep solid cores, open needle gaps and a continuous midrib", async () => {
  const {createWildsNaturalTextureData} = await import("../src/features/play/wilds-natural-material");
  const {createWildsLeafCluster} = await import("../src/features/play/wilds-botanical-geometry");
  const atlas = createWildsNaturalTextureData("canopy");
  let holes = 0;
  for (let y=0; y<128; y++) {
    for (let x=61; x<67; x++) assert.equal(atlas[(y*128+x)*4+3],255);
    if (y>=40 && y<88 && atlas[(y*128+96)*4+3] < 107) holes++;
  }
  assert.ok(holes > 4 && holes < 42);
  for (const budget of [80,144] as const) {
    const cluster = createWildsLeafCluster(budget);
    const n = cluster.getAttribute("normal"), normal = new THREE.Vector3();
    for (let i=0; i<n.count; i++) assert.ok(Math.abs(normal.fromBufferAttribute(n,i).length()-1)<.00001);
    for (let i=(budget===80?20:36)*3; i<n.count; i+=6) {
      assert.deepEqual(normal.fromBufferAttribute(n,i).toArray(),normal.fromBufferAttribute(n,i+3).toArray());
      assert.deepEqual(normal.fromBufferAttribute(n,i+2).toArray(),normal.fromBufferAttribute(n,i+4).toArray());
    }
    cluster.dispose();
  }
});

test("the reflection precedes the world pass only for visible water and unhooks on suspension", () => {
  const mirror = createLakeMirror();
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50,1,.1,80);
  const shore = new THREE.Mesh(new THREE.PlaneGeometry(4,4).rotateX(-Math.PI/2), new THREE.MeshBasicMaterial());
  const lake = new THREE.Mesh(shore.geometry, new THREE.MeshBasicMaterial());
  const patch = new THREE.Group();
  patch.add(shore,lake);
  scene.add(patch);
  const ground = new THREE.PlaneGeometry();
  const order:string[] = [];
  const previous = () => {order.push("scene");};
  scene.onBeforeRender = previous;
  const stop = mirror.attach(scene,shore,lake);
  let target: THREE.WebGLRenderTarget | null = null;
  const gl = {
    getRenderTarget: () => target, setRenderTarget: (t: typeof target) => {target=t;},
    getClearAlpha: () => 1, setClearAlpha() {}, info:{autoReset:true}, xr:{isPresenting:false},
    render(other: THREE.Scene) {
      assert.notEqual(other,scene);
      assert.ok(target);
      order.push("reflection");
    }
  } as unknown as THREE.WebGLRenderer;
  camera.position.set(0,1,0);
  camera.updateMatrixWorld();
  const frame = (t:number, dt = .016) => {
    scene.updateMatrixWorld();
    mirror.prepare(ground,t,dt);
    scene.onBeforeRender(gl,scene,camera,shore.geometry,shore.material,patch);
    assert.equal(target,null);
    order.push("world");
  };
  patch.position.set(0,-1.06,8);
  frame(1);
  assert.deepEqual(order.splice(0),["scene","world"]);
  patch.position.z = -8;
  shore.visible = false;
  frame(1.01);
  assert.deepEqual(order.splice(0),["scene","reflection","world"]);
  assert.ok(mirror.uniforms.lakeMirror.value);
  patch.position.x = 1;
  patch.visible = false;
  frame(1.3);
  assert.deepEqual(order.splice(0),["scene","world"]);
  patch.visible = true;
  shore.visible = true;
  frame(1.5);
  assert.deepEqual(order.splice(0),["scene","reflection","world"]);
  patch.position.z = 8;
  frame(1.8);
  assert.deepEqual(order.splice(0),["scene","world"]);
  patch.position.z = -9;
  const previousImage = mirror.uniforms.lakeMirror.value;
  frame(1.8,0);
  assert.deepEqual(order.splice(0),["scene","world"]);
  assert.equal(mirror.uniforms.lakeMirror.value,previousImage);
  frame(1.82);
  assert.deepEqual(order.splice(0),["scene","reflection","world"]);
  stop();
  assert.equal(scene.onBeforeRender,previous);
  mirror.dispose();
  ground.dispose();
  shore.geometry.dispose();
  shore.material.dispose();
  lake.material.dispose();
});
