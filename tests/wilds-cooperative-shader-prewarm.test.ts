import assert from "node:assert/strict";
import { test } from "node:test";
import { ACESFilmicToneMapping, Camera, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, NoToneMapping, PointLight, Scene, WebGLRenderTarget, type Object3D, type WebGLRenderer } from "three";
import * as shaders from "../src/features/play/wilds-shader-prewarm";

type Prepare = (renderer: WebGLRenderer, scene: Scene, camera: Camera, target: WebGLRenderTarget,
  signal: AbortSignal, schedule: (task: () => void) => () => void, done: () => void, transmission?: "auto", travel?: Object3D[], prepared?: shaders.WildsPreparedDisplay) => () => void;

function fixture() {
  const scene = new Scene(), camera = new Camera(), target = new WebGLRenderTarget(1, 1);
  const parent = new Mesh(undefined, new MeshStandardMaterial());
  const child = new Mesh(undefined, new MeshStandardMaterial());
  parent.add(child); scene.add(parent, new PointLight());
  const tasks: { run: () => void; cancelled: boolean }[] = [];
  const submitted: { object: Object3D; tone: number; target: WebGLRenderTarget | null }[] = [];
  const programs: { program: object }[] = [], ready = new Set<object>();
  let renderTarget: WebGLRenderTarget | null = null, completed = 0, contextLost = false;
  const controller = new AbortController();
  // Only the GPU boundary is doubled. Use actual Three scene ownership and traversal.
  const renderer = {
    extensions: { has: () => true, get: () => ({ COMPLETION_STATUS_KHR: 0x91b1 }) },
    info: { programs }, toneMapping: ACESFilmicToneMapping,
    getRenderTarget: () => renderTarget, getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0,
    setRenderTarget: (next: WebGLRenderTarget | null) => { renderTarget = next; },
    getContext: () => ({ isContextLost: () => contextLost,
      getProgramParameter: (program: object, parameter: number) => {
        assert.equal(parameter, 0x91b1); assert.ok(programs.some(entry => entry.program === program));
        return ready.has(program);
      } }),
    compile: (source: Object3D, actualCamera: Camera, targetScene: Scene) => {
      assert.equal(actualCamera, camera); assert.equal(targetScene, scene);
      source.traverse(object => {
        if (!(object instanceof Mesh)) return;
        submitted.push({ object, tone: renderer.toneMapping, target: renderTarget });
        programs.push({ program: {} });
      });
    }
  };
  const schedule = (run: () => void) => {
    const task = { run, cancelled: false }; tasks.push(task);
    return () => { task.cancelled = true; };
  };
  const next = () => { const task = tasks.shift(); assert.ok(task); if (!task.cancelled) task.run(); };
  const completeGPU = () => { for (const { program } of programs) ready.add(program); };
  const prepared: shaders.WildsPreparedDisplay = new WeakMap();
  const start = (transmission?: "auto") => {
    const prepare = (shaders as unknown as Record<string, unknown>).prewarmWildsSceneShadersCooperatively;
    assert.equal(typeof prepare, "function", "post-HUD shader work must yield between GPU submissions");
    return (prepare as Prepare)(renderer as unknown as WebGLRenderer, scene, camera, target,
      controller.signal, schedule, () => { completed++; }, transmission, [], prepared);
  };
  return { scene, parent, child, renderer, programs, target, tasks, submitted, controller, next, completeGPU, start,
    completed: () => completed, loseContext: () => { contextLost = true; } };
}

test("post-HUD prewarm submits one object per paint and waits for its GPU programs before the next", () => {
  const f = fixture(); f.start();
  assert.equal(f.submitted.length, 0); f.next();
  assert.deepEqual(f.submitted, [
    { object: f.parent, tone: ACESFilmicToneMapping, target: null },
    { object: f.parent, tone: NoToneMapping, target: f.target }
  ]);
  assert.equal(f.parent.parent, f.scene); assert.equal(f.child.parent, f.parent);
  assert.equal(f.renderer.getRenderTarget(), null); assert.equal(f.renderer.toneMapping, ACESFilmicToneMapping);
  f.next(); assert.equal(f.submitted.length, 2); assert.equal(f.completed(), 0);
  f.completeGPU(); f.next(); assert.equal(f.submitted.length, 4);
  assert.equal(f.submitted[2]!.object, f.child); assert.equal(f.submitted[3]!.object, f.child);
  f.completeGPU(); f.next(); assert.equal(f.completed(), 1); assert.equal(f.tasks.length, 0);
});

test("cancelled preparation cannot submit queued shaders or retain a scheduled task", () => {
  const f = fixture(); const stop = f.start(); const queued = f.tasks[0]!;
  f.controller.abort(); queued.run(); stop();
  assert.equal(queued.cancelled, true); assert.equal(f.submitted.length, 0); assert.equal(f.completed(), 0);
});

test("disposed programs and removed objects do not strand or resurrect shader preparation", () => {
  const f = fixture(); f.start(); f.next(); f.programs.splice(0); f.parent.remove(f.child);
  f.next(); assert.equal(f.submitted.length, 2); assert.equal(f.completed(), 1);
});

test("cancellation during submission cannot queue another GPU batch", () => {
  const f = fixture(); const compile = f.renderer.compile;
  f.renderer.compile = (...args) => { compile(...args); f.controller.abort(); };
  f.start(); f.next();
  assert.equal(f.submitted.length, 1); assert.equal(f.tasks.length, 0); assert.equal(f.completed(), 0);
});

test("unsupported parallel compilation leaves the normal rendering path immediate", () => {
  const f = fixture(); f.renderer.extensions.has = () => false; f.start();
  assert.equal(f.submitted.length, 0); assert.equal(f.tasks.length, 0); assert.equal(f.completed(), 1);
});

test("context loss or compilation failure leaves rendering in control with its original settings", () => {
  for (const lost of [true, false]) {
    const f = fixture(); f.start();
    if (lost) f.loseContext();
    else f.renderer.compile = () => { throw Error("optional GPU preparation unavailable"); };
    f.next(); assert.equal(f.completed(), 1); assert.equal(f.tasks.length, 0);
    assert.equal(f.renderer.getRenderTarget(), null); assert.equal(f.renderer.toneMapping, ACESFilmicToneMapping);
  }
});

test("automatic prewarm only submits the second lighting variant for a transmitting scene", () => {
  for (const transmission of [0, .12]) {
    const f = fixture();
    const glass = new MeshPhysicalMaterial({transmission});
    f.scene.add(new Mesh(undefined,[glass]));
    const stop = f.start("auto");
    f.next();
    assert.equal(f.submitted.length,transmission ? 2 : 1);
    assert.equal(f.submitted[0]!.target,null);
    if (transmission) assert.equal(f.submitted[1]!.target,f.target);
    stop();
    glass.dispose();
  }
});

test("display programs already drawn skip background resubmission and a changed material still compiles", () => {
  const f = fixture();
  const states = new Map([f.parent, f.child].map(m=>[m.material,{
    currentProgram: {}, __version:m.material.version, outputColorSpace:"srgb", instancing:false, skinning:false
  }]));
  Object.assign(f.renderer,{properties:states,outputColorSpace:"srgb"});
  f.child.material.needsUpdate = true;
  f.start("auto");
  f.next();
  assert.deepEqual(f.submitted.map(s=>s.object), [f.child]);
  f.completeGPU(); f.next();
  assert.equal(f.completed(), 1);
});

test("repeated sweeps reuse a live offscreen display program but never skip new variants or restoration", () => {
  const f = fixture();
  f.parent.visible = false;
  f.child.material.visible = false;
  const state = { currentProgram: {} };
  const properties = new Map([[f.parent.material, state]]);
  Object.assign(f.renderer, { properties });
  const compile = f.renderer.compile;
  f.renderer.compile = (...args) => { compile(...args); f.programs.pop(); };
  const sweep = () => {
    f.start("auto");
    while (f.tasks.length) f.next();
    return f.submitted.splice(0).map(s => s.object);
  };
  assert.deepEqual(sweep(), [f.parent]);
  assert.deepEqual(sweep(), []);
  f.parent.material.needsUpdate = true;
  assert.deepEqual(sweep(), [f.parent]);
  f.parent.geometry = f.child.geometry;
  assert.deepEqual(sweep(), [f.parent]);
  f.scene.add(new PointLight());
  assert.deepEqual(sweep(), [f.parent]);
  state.currentProgram = {};
  assert.deepEqual(sweep(), [f.parent]);
  properties.clear();
  f.child.material.visible = true;
  assert.deepEqual(sweep(), [f.parent, f.child]);
});

test("a landmark gets one clipped submission only after linking and cancellation restores CPU culling", () => {
  for (const cancel of [false, true]) {
    const f = fixture();
    f.parent.name = "root-arch";
    const state: { currentProgram?: object } = {};
    Object.assign(f.renderer, { properties: new Map([[f.child.material, state]]) });
    const stop = f.start("auto");
    f.next(); f.completeGPU(); f.next();
    state.currentProgram = Object.assign(f.programs.at(-1)!, { usedTimes: 1 });
    f.next();
    assert.equal(f.child.frustumCulled, true);
    f.completeGPU(); f.next();
    assert.equal(f.child.frustumCulled, false);
    assert.equal(f.child.visible, true);
    if (cancel) stop();
    else f.next();
    assert.equal(f.child.frustumCulled, true);
  }
});

test("offscreen actor locations are cached without showing a hidden pool or accessing a detached one", () => {
  for (const detached of [false, true]) {
    const f = fixture();
    f.child.name = "visiting-wildlife";
    f.child.visible = false;
    let reads = 0;
    const state: { currentProgram?: object } = {};
    Object.assign(f.renderer, { properties: new Map([[f.child.material, state]]) });
    const stop = f.start("auto");
    f.next(); f.completeGPU(); f.next();
    state.currentProgram = Object.assign(f.programs.at(-1)!, { usedTimes: 1, getUniforms: () => reads++ });
    if (detached) f.scene.remove(f.parent);
    f.completeGPU(); f.next();
    assert.equal(reads, detached ? 0 : 1);
    assert.equal(f.child.visible, false);
    stop();
  }
});
