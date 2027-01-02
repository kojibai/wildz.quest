import assert from "node:assert/strict";
import { test } from "node:test";
import { Camera, DataTexture, DirectionalLight, PCFShadowMap, Group, Mesh, MeshBasicMaterial, Scene, type Object3D, type WebGLRenderer } from "three";
import * as preparation from "../src/features/play/wilds-shader-prewarm";

type Prepare = (renderer: WebGLRenderer, scene: Scene, camera: Camera,
  schedule: (task: () => void) => () => void, prepared: (linked: boolean) => void) => () => void;
function fixture(supported = true) {
  // Only the external GPU boundary is doubled; no WebGL context exists in Node.
  const scene = new Scene(), camera = new Camera();
  const handles = [{}, {}];
  const programs = handles.map(program => ({ program }));
  const ready = new Set<object>(), queries: object[] = [];
  const outcomes: boolean[] = [];
  const tasks: { run: () => void; cancelled: boolean }[] = [];
  let submitted = 0, prepared = 0, contextLost = false;
  const renderer = {
    extensions: { has: () => supported, get: () => {
      assert.ok(supported, "unsupported extensions must not emit a renderer warning");
      return { COMPLETION_STATUS_KHR: 0x91b1 };
    } },
    info: { programs },
    getContext: () => ({
      isContextLost: () => contextLost,
      getProgramParameter: (program: object, parameter: number) => {
        assert.equal(parameter, 0x91b1, "only nonblocking completion may be queried");
        assert.ok(renderer.info.programs.some(entry => entry.program === program), "disposed programs cannot be queried");
        queries.push(program); return ready.has(program);
      }
    }),
    compile: (actualScene: Scene, actualCamera: Camera) => {
      assert.equal(actualScene, scene); assert.equal(actualCamera, camera); submitted++;
    }
  };
  const schedule = (run: () => void) => {
    const task = { run, cancelled: false }; tasks.push(task);
    return () => { task.cancelled = true; };
  };
  const runNext = () => {
    const task = tasks.shift(); assert.ok(task);
    if (!task.cancelled) task.run();
  };
  const start = () => {
    assert.ok("prepareWildsFirstDraw" in preparation, "startup must prepare shaders before the first draw");
    return (preparation.prepareWildsFirstDraw as Prepare)(renderer as unknown as WebGLRenderer,
      scene, camera, schedule, linked => { outcomes.push(linked); prepared++; });
  };
  return { scene, camera, renderer, tasks, handles, ready, queries, schedule, start, runNext, outcomes,
    counts: () => ({ submitted, prepared }), loseContext: () => { contextLost = true; } };
}

test("first draw waits for GPU completion without reading uniforms, drawing, or compiling extra variants", () => {
  const f = fixture(); const stop = f.start();
  assert.deepEqual(f.counts(), { submitted: 0, prepared: 0 });
  f.runNext();
  assert.deepEqual(f.counts(), { submitted: 1, prepared: 0 });
  f.ready.add(f.handles[0]!); f.runNext();
  assert.equal(f.counts().prepared, 0);
  f.ready.add(f.handles[1]!); f.runNext();
  assert.deepEqual(f.counts(), { submitted: 1, prepared: 1 });
  assert.deepEqual(f.outcomes, [true]);
  assert.equal(f.tasks.length, 0); stop();
});

test("browsers without parallel shader support keep their original immediate draw path", () => {
  const f = fixture(false); f.start();
  assert.deepEqual(f.counts(), { submitted: 0, prepared: 1 });
  assert.deepEqual(f.outcomes, [false]);
  assert.equal(f.tasks.length, 0); assert.equal(f.queries.length, 0);
});

test("unmount before submission cancels work and cannot reveal an old identity", () => {
  const f = fixture(); const stop = f.start(); const stale = f.tasks[0]!;
  stop(); stale.run();
  assert.deepEqual(f.counts(), { submitted: 0, prepared: 0 });
  assert.equal(stale.cancelled, true);
});

test("unmount while compiling cancels polling even if an already queued callback runs", () => {
  const f = fixture(); const stop = f.start(); f.runNext(); const stale = f.tasks[0]!;
  const queryCount = f.queries.length; stop(); stale.run();
  assert.equal(f.queries.length, queryCount); assert.equal(f.counts().prepared, 0);
  assert.equal(stale.cancelled, true);
});

test("materials disposed while compiling cannot leave readiness stuck or query dead programs", () => {
  const f = fixture(); f.start(); f.runNext();
  f.renderer.info.programs.splice(0); f.runNext();
  assert.equal(f.counts().prepared, 1); assert.equal(f.queries.length, 2);
});

test("optional preparation failures return control to the normal renderer", () => {
  const f = fixture(); f.renderer.compile = () => { throw new Error("driver unavailable"); };
  f.start(); f.runNext();
  assert.equal(f.counts().prepared, 1); assert.equal(f.tasks.length, 0);
});

test("context loss ends preparation instead of polling indefinitely", () => {
  const f = fixture(); f.start(); f.runNext(); f.loseContext(); f.runNext();
  assert.deepEqual(f.outcomes, [false]);
  assert.equal(f.counts().prepared, 1); assert.equal(f.tasks.length, 0);
});

test("only visible camera layers hold the first frame and live scene ownership stays unchanged", () => {
  const f = fixture();
  const scene = new Scene(), camera = new Camera();
  const shown = new Mesh(), hidden = new Group(), otherLayer = new Mesh();
  hidden.visible = false;
  hidden.add(new Mesh());
  otherLayer.layers.set(2);
  const pick = new Mesh(undefined, new MeshBasicMaterial());
  pick.material.visible = false;
  const picks = new Mesh(undefined, [pick.material, pick.material]);
  scene.add(shown, hidden, otherLayer, pick, picks);
  const visited: Object3D[] = [];
  const tasks: (() => void)[] = [];
  let flushed = 0, ready = false;
  const context = f.renderer.getContext();
  const renderer = {
    ...f.renderer,
    getContext: () => ({ ...context, flush: () => { flushed++; } }),
    compile(source: Object3D, view: Camera, target: Scene) {
      assert.equal(target, scene);
      assert.equal(view, camera);
      source.traverse(object => { if (object instanceof Mesh) visited.push(object); });
    }
  };
  const stop = preparation.prepareWildsFirstDraw(renderer as unknown as WebGLRenderer, scene, camera,
    run => { tasks.push(run); return () => {}; }, () => { ready = true; });
  tasks.shift()!();
  assert.deepEqual(visited, [shown]);
  assert.equal(flushed, 1);
  assert.equal(ready, false);
  assert.equal(shown.parent, scene);
  assert.equal(hidden.children[0].parent, hidden);
  assert.equal(hidden.visible, false);
  for (const handle of f.handles) f.ready.add(handle);
  tasks.shift()!();
  assert.equal(ready, true);
  stop();
});

test("heavy submission yields between visible meshes and never compiles a detached child", async () => {
  const f = fixture();
  const scene = new Scene(), camera = new Camera();
  const first = new Mesh(), removed = new Mesh(), last = new Mesh();
  scene.add(first, removed, last);
  const tasks: (() => void)[] = [], visited: Object3D[] = [], outcomes: boolean[] = [];
  let now = 0;
  const renderer = {
    ...f.renderer,
    compile(source: Object3D, view: Camera, target: Scene) {
      assert.equal(target, scene);
      assert.equal(view, camera);
      source.traverse(object => { visited.push(object); now += 5; });
    }
  };
  const stop = preparation.prepareWildsFirstDraw(renderer as unknown as WebGLRenderer, scene, camera,
    run => { tasks.push(run); return () => {}; }, linked => outcomes.push(linked), () => now, () => Promise.resolve());
  tasks.shift()!();
  assert.deepEqual(visited, [first]);
  assert.equal(f.queries.length, 0);
  scene.remove(removed);
  assert.equal(tasks.length, 0, "submitting another batch does not wait for a display frame");
  await Promise.resolve();
  assert.deepEqual(visited, [first, last]);
  assert.deepEqual(outcomes, []);
  assert.equal(f.queries.length, 2);
  f.handles.forEach(handle => f.ready.add(handle));
  tasks.shift()!();
  assert.deepEqual(outcomes, [true]);
  assert.equal(tasks.length, 0);
  stop();
});

test("first draw submits after commit without a paint delay and polls at most once per frame", async () => {
  const frames = new Map<number, FrameRequestCallback>();
  let id = 0;
  const runtime = {
    queueMicrotask,
    requestAnimationFrame(callback: FrameRequestCallback) { frames.set(++id, callback); return id; },
    cancelAnimationFrame(handle: number) { frames.delete(handle); }
  };
  const schedule = preparation.scheduleFirstDrawWork(runtime);
  const events: string[] = [];
  const cancel = preparation.scheduleFirstDrawWork(runtime)(() => events.push("stale"));
  cancel();
  schedule(() => {
    events.push("submitted");
    schedule(() => events.push("probe"));
  });
  assert.equal(events.length, 0);
  await Promise.resolve();
  assert.deepEqual(events, ["submitted"]);
  assert.equal(frames.size, 1);
  frames.get(1)!(16);
  frames.delete(1);
  assert.deepEqual(events, ["submitted", "probe"]);
  const stop = schedule(() => events.push("disposed"));
  stop();
  assert.equal(frames.size, 0);
});

test("early outdoor programs overlap assembly and only live programs hold the first draw", async () => {
  const { startOpeningPrograms } = await import("../src/features/play/wilds-opening-programs");
  const f = fixture();
  const scene = new Scene(), camera = new Camera();
  scene.add(new Mesh());
  const context = f.renderer.getContext();
  let released = 0, submitted = 0, live = 0;
  let morphPrograms = 0, disposedMorphs = 0, coloredFoliage = 0;
  const { blendWildsFoothills } = await import("../src/features/play/wilds-mountain-geometry");
  let ridgePrograms = 0;
  const renderer = {
    ...f.renderer,
    getContext: () => ({ ...context, flush() {} }),
    compile(source: Object3D, view: Camera, target: Scene) {
      assert.equal(view, camera);
      if (target === scene) { live++; return; }
      assert.ok(source instanceof Mesh);
      assert.equal(source.parent, null);
      assert.equal(scene.children.length, 1);
      const morph = source.geometry.morphAttributes;
      if (morph.position) {
        assert.equal(morph.position.length, 2);
        assert.equal(morph.normal?.length, 2);
        assert.equal(morph.position[0].count, 0);
        morphPrograms++;
        source.geometry.addEventListener("dispose", () => { disposedMorphs++; });
      }
      if (source.material.onBeforeCompile === blendWildsFoothills) ridgePrograms++;
      if ("instanceColor" in source && source.instanceColor && source.material.vertexColors) coloredFoliage++;
      const entry = { program: {} };
      f.renderer.info.programs.push(entry);
      submitted++;
      source.material.addEventListener("dispose", () => {
        assert.equal(live, 1, "keep references until the scene acquires its programs");
        released++;
        f.renderer.info.programs.splice(f.renderer.info.programs.indexOf(entry), 1);
      });
    }
  } as unknown as WebGLRenderer;
  const stop = startOpeningPrograms(renderer, camera, () => {}, () => Promise.resolve(), { arena: "detailed", grove: true, showcase: true });
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(submitted > 0);
  assert.equal(morphPrograms, 1);
  assert.equal(ridgePrograms, 1);
  assert.ok(coloredFoliage > 0);
  assert.equal(disposedMorphs, 0);
  assert.equal(released, 0);
  f.handles.forEach(handle => f.ready.add(handle));
  const outcomes: boolean[] = [];
  preparation.prepareWildsFirstDraw(renderer, scene, camera, run => { run(); return () => {}; }, ok => outcomes.push(ok));
  assert.equal(released, submitted);
  assert.deepEqual(f.queries, f.handles);
  assert.deepEqual(outcomes, [true]);
  stop();
  assert.equal(disposedMorphs, 1);
  assert.equal(released, submitted);
});

test("abandoned, lost and unsupported renderers cannot submit early shader work", async () => {
  const { startOpeningPrograms } = await import("../src/features/play/wilds-opening-programs");
  for (const mode of ["cancel", "lost", "unsupported"]) {
    const f = fixture(mode !== "unsupported");
    let calls = 0;
    const renderer = { ...f.renderer, compile() { calls++; } } as unknown as WebGLRenderer;
    const stop = startOpeningPrograms(renderer, new Camera(), () => {}, () => Promise.resolve());
    if (mode === "cancel") stop();
    if (mode === "lost") f.loseContext();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(calls, 0, mode);
    stop();
  }
});

test("unfinished links bound the polling work and ready links drain together", () => {
  const f = fixture();
  for (let i=0; i<48; i++) f.renderer.info.programs.push({ program:{} });
  f.start(); f.runNext();
  assert.equal(f.queries.length, 2);
  f.runNext();
  assert.equal(f.queries.length, 4);
  for (const {program} of f.renderer.info.programs) f.ready.add(program);
  f.runNext();
  assert.deepEqual(f.outcomes, [true]);
  assert.equal(f.queries.length, 54);
});

test("retired or replaced programs never receive stale native queries", () => {
  for (const change of ["release", "replacement", "restore"]) {
    const f = fixture();
    f.start(); f.runNext();
    const live = f.renderer.info.programs;
    if (change === "release") live.forEach(entry => Object.assign(entry, { usedTimes: 0 }));
    if (change === "replacement") live.splice(0, live.length, ...f.handles.map(program => ({program})));
    if (change === "restore") f.renderer.info.programs = [...live];
    f.runNext();
    assert.equal(f.queries.length, 2);
    assert.deepEqual(f.outcomes, [change !== "restore"]);
  }
});

test("a null driver response leaves the ordinary first draw in control without retrying the query", () => {
  const f = fixture();
  const context = f.renderer.getContext();
  f.renderer.getContext = () => ({ ...context, getProgramParameter: () => null as unknown as boolean });
  f.start(); f.runNext();
  assert.deepEqual(f.outcomes, [false]);
  assert.equal(f.tasks.length, 0);
});

test("an indefinitely pending GPU probe hands off once to the normal draw without claiming success", () => {
  const f = fixture();
  let now = 3000;
  const stop = preparation.prepareWildsFirstDraw(f.renderer as unknown as WebGLRenderer,
    new Scene(), new Camera(), run => {
      f.tasks.push({ run, cancelled: false });
      return () => {};
    }, linked => f.outcomes.push(linked), () => now);
  f.renderer.compile = () => {};
  f.runNext();
  now += 1999;
  f.runNext();
  assert.deepEqual(f.outcomes, []);
  now++;
  f.runNext();
  assert.deepEqual(f.outcomes, [false]);
  assert.equal(f.tasks.length, 0);
  stop();
});

test("pending shader frames upload shared live data maps once without delaying readiness", () => {
  const f = fixture();
  const map = new DataTexture(new Uint8Array(16), 2, 2);
  map.needsUpdate = true;
  const shared = new MeshBasicMaterial({map});
  const detached = new Mesh(undefined, new MeshBasicMaterial({map: map.clone()}));
  const hidden = new Mesh(undefined, new MeshBasicMaterial({map: map.clone()}));
  hidden.visible = false;
  f.scene.add(new Mesh(undefined, shared), new Mesh(undefined, shared), detached, hidden);
  const uploaded: DataTexture[] = [];
  const renderer = {...f.renderer, compile() {}, initTexture(t: DataTexture) { uploaded.push(t); }};
  preparation.prepareWildsFirstDraw(renderer as unknown as WebGLRenderer, f.scene, f.camera, run => {
    f.tasks.push({run, cancelled:false});
    return () => {};
  }, linked => f.outcomes.push(linked), () => 0);
  f.runNext();
  assert.equal(uploaded.length, 0);
  f.scene.remove(detached);
  f.runNext();
  f.runNext();
  assert.deepEqual(uploaded, [map]);
  for (const handle of f.handles) f.ready.add(handle);
  f.runNext();
  assert.deepEqual(f.outcomes, [true]);
  assert.equal(f.tasks.length, 0);
});

test("distant scenery does not submit arena, showcase or grove programs on reopen", async () => {
  const { startOpeningPrograms } = await import("../src/features/play/wilds-opening-programs");
  const { visibleArenaDetail } = await import("../src/features/play/wilds-landmarks");
  const measure = async (features: NonNullable<Parameters<typeof startOpeningPrograms>[4]>) => {
    const f = fixture();
    let programs = 0;
    const renderer = {
      ...f.renderer, compile() { programs++; },
      getContext: () => ({ ...f.renderer.getContext(), flush() {} })
    } as unknown as WebGLRenderer;
    const stop = startOpeningPrograms(renderer, new Camera(), () => {}, () => Promise.resolve(), features);
    await new Promise(resolve => setImmediate(resolve));
    stop();
    return programs;
  };
  const away = await measure({arena: visibleArenaDetail(26.01, true)});
  assert.equal(away, await measure({}));
  assert.equal(await measure({arena: visibleArenaDetail(26, true)}), away + 3);
  assert.equal(await measure({arena: visibleArenaDetail(18, false)}), away + 3);
  assert.equal(await measure({arena: visibleArenaDetail(18, true)}), away + 4);
  assert.equal(await measure({chest:true, forehead:true}), away, "markings replace the base surface program");
  assert.equal(await measure({grove:true}), away + 3);
  assert.equal(await measure({showcase:true}), away + 1);
  assert.equal(await measure({wing: () => {}}), away + 1);
});

test("fast links can use the intervening task for maps without holding up the draw", async () => {
  for (const outcome of ["pending", "ready", "cancel", "lost", "replaced"]) {
    const f = fixture();
    const map = new DataTexture(new Uint8Array(16), 2, 2);
    map.needsUpdate = true;
    const shared = new MeshBasicMaterial({map});
    f.scene.add(new Mesh(undefined, shared), new Mesh(undefined, shared));
    const uploaded: DataTexture[] = [];
    const renderer = {...f.renderer, compile() {}, initTexture(t: DataTexture) { uploaded.push(t); }};
    const stop = preparation.prepareWildsFirstDraw(renderer as unknown as WebGLRenderer,
      f.scene, f.camera, f.schedule, linked => f.outcomes.push(linked), () => 0, async () => {});
    f.runNext();
    assert.equal(uploaded.length, 0);
    if (outcome === "ready") {
      for (const handle of f.handles) f.ready.add(handle);
      f.runNext();
      assert.deepEqual(f.outcomes, [true]);
    }
    if (outcome === "cancel") stop();
    if (outcome === "lost") f.loseContext();
    if (outcome === "replaced") renderer.info.programs = [];
    await Promise.resolve();
    assert.deepEqual(uploaded, outcome === "pending" ? [map] : []);
    stop();
  }
});

test("location cache only primes completed live programs within the spare time slice", () => {
  let now = 0, lost = false;
  const hits:number[] = [];
  const entries = [0,1,2,3].map(id=>({
    usedTimes:1,program:{id},
    getUniforms() { hits.push(id); now+=2; }
  }));
  const renderer = {info:{programs:entries}} as unknown as WebGLRenderer;
  let ready = 0;
  const gl = {
    isContextLost:()=>lost,
    getProgramParameter(handle:{id:number}, status:number) {
      assert.equal(status,0x91b1);
      assert.ok(entries[handle.id]!.usedTimes>0);
      return handle.id<=ready;
    }
  } as unknown as WebGLRenderingContext;
  const warm = preparation.openingLocationWarmup(renderer,gl,0x91b1,()=>now);
  warm();
  assert.deepEqual(hits,[0]);
  warm();
  assert.deepEqual(hits,[0]);
  ready=3;
  entries[1]!.usedTimes=0;
  warm();
  assert.deepEqual(hits,[0,2]);
  lost=true;
  warm();
  lost=false;
  renderer.info.programs = [...renderer.info.programs!];
  warm();
  assert.deepEqual(hits,[0,2]);
});

test("a cold location slice hands off once without another RAF and cannot reveal a retired renderer", async () => {
  for (const mode of ["live", "cancelled", "lost", "replaced"]) {
    const f = fixture();
    const reflected: object[] = [];
    for (const owner of f.renderer.info.programs) {
      Object.assign(owner, { usedTimes: 1, getUniforms() {
        assert.ok(f.ready.has(owner.program));
        reflected.push(owner.program);
      } });
    }
    const tasks: (() => void)[] = [];
    const stop = preparation.prepareWildsFirstDraw(f.renderer as unknown as WebGLRenderer,
      f.scene, f.camera, f.schedule, linked => f.outcomes.push(linked), () => 0,
      () => new Promise<void>(resolve => tasks.push(resolve)));
    f.runNext();
    f.ready.add(f.handles[0]!);
    tasks.shift()!();
    await Promise.resolve();
    assert.deepEqual(reflected, [f.handles[0]]);
    f.ready.add(f.handles[1]!);
    f.runNext();
    assert.deepEqual(reflected, f.handles);
    assert.deepEqual(f.outcomes, []);
    assert.equal(f.tasks.length, 0);
    if (mode === "cancelled") stop();
    if (mode === "lost") f.loseContext();
    if (mode === "replaced") f.renderer.info.programs = [...f.renderer.info.programs];
    tasks.shift()!();
    await Promise.resolve();
    assert.deepEqual(f.outcomes, mode === "cancelled" ? [] : [mode === "live"]);
    assert.equal(tasks.length, 0);
    stop();
  }
});

test("a combined shadow and display batch avoids driver reads and texture uploads while links are pending", async () => {
  const f = fixture();
  const sun = new DirectionalLight();
  sun.castShadow = true;
  const map = new DataTexture(new Uint8Array(16), 2, 2);
  map.needsUpdate = true;
  const tree = new Mesh(undefined, new MeshBasicMaterial({map}));
  tree.castShadow = true;
  f.scene.add(sun, tree);
  const reflected: object[] = [];
  for (const owner of f.renderer.info.programs) {
    Object.assign(owner, { usedTimes: 1, getUniforms() { reflected.push(owner.program); } });
  }
  let uploads = 0;
  const renderer = {
    ...f.renderer, compile() {}, shadowMap: { enabled:true, type:PCFShadowMap },
    getRenderTarget() { return null; }, setRenderTarget() {}, initTexture() { uploads++; }
  };
  const stop = preparation.prepareWildsFirstDraw(renderer as unknown as WebGLRenderer,
    f.scene, f.camera, f.schedule, linked => f.outcomes.push(linked), () => 0, () => Promise.resolve());
  f.ready.add(f.handles[0]!);
  f.runNext();
  await Promise.resolve();
  f.runNext();
  assert.deepEqual(reflected, []);
  assert.equal(uploads, 0);
  assert.deepEqual(f.outcomes, []);
  f.ready.add(f.handles[1]!);
  f.runNext();
  await Promise.resolve();
  assert.deepEqual(reflected, f.handles);
  assert.equal(uploads, 1);
  assert.deepEqual(f.outcomes, [true]);
  assert.equal(f.tasks.length, 0);
  stop();
});

test("atlas preparation never reflects uniforms behind pending links on the gameplay GPU", async () => {
  const f = fixture();
  const reflected: object[] = [];
  for (const owner of f.renderer.info.programs) {
    Object.assign(owner, { usedTimes: 1, getUniforms() { reflected.push(owner.program); } });
  }
  const stop = preparation.prepareWildsFirstDraw(f.renderer as unknown as WebGLRenderer,
    f.scene, f.camera, f.schedule, linked => f.outcomes.push(linked), () => 0,
    () => Promise.resolve(), "atlas");
  f.ready.add(f.handles[0]!);
  f.runNext();
  await Promise.resolve();
  f.runNext();
  assert.deepEqual(reflected, []);
  assert.deepEqual(f.outcomes, []);
  f.ready.add(f.handles[1]!);
  f.runNext();
  await Promise.resolve();
  assert.deepEqual(reflected, f.handles);
  assert.deepEqual(f.outcomes, [true]);
  assert.equal(f.counts().submitted, 1);
  assert.equal(f.tasks.length, 0);
  stop();
});
