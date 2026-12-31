import assert from "node:assert/strict";
import { test } from "node:test";
import { Scene } from "three";
import { drawPreparedWildsFrame, observeWildsFirstFrame } from "../src/features/play/wilds-first-frame";

test("a linked canvas can draw in the completion frame without advancing gameplay or unrelated roots", async () => {
  const scene = new Scene();
  const calls: unknown[][] = [];
  let ready = false, lost = false;
  const stop = observeWildsFirstFrame(scene, () => { ready = true; });
  const root = {
    internal: { active: true }, clock: { elapsedTime: 2.5 },
    gl: { xr: { isPresenting: false }, getContext: () => ({ isContextLost: () => lost }) },
    frameloop: "never",
    advance(...args: unknown[]) { calls.push(args); completeDraw(scene); }
  } as unknown as Parameters<typeof drawPreparedWildsFrame>[0];
  drawPreparedWildsFrame({ ...root, frameloop: "always" });
  drawPreparedWildsFrame({ ...root, frameloop: "demand" });
  root.internal.active = false;
  drawPreparedWildsFrame(root);
  root.internal.active = true;
  lost = true;
  drawPreparedWildsFrame(root);
  lost = false;
  assert.deepEqual(calls, []);
  drawPreparedWildsFrame(root);
  assert.deepEqual(calls, [[2.5, false]]);
  assert.equal(ready, false);
  await Promise.resolve();
  assert.equal(ready, true);
  stop();
});

function completeDraw(scene: Scene) {
  scene.onAfterRender(...([] as unknown as Parameters<Scene["onAfterRender"]>));
}

test("readiness follows the completed draw once without waiting for another frame", async () => {
  const scene = new Scene();
  const events: string[] = [];
  const previous = () => { events.push("previous"); };
  scene.onAfterRender = previous;
  const stop = observeWildsFirstFrame(scene, () => { events.push("ready"); });
  await Promise.resolve();
  assert.deepEqual(events, []);
  completeDraw(scene);
  assert.deepEqual(events, ["previous"]);
  assert.equal(scene.onAfterRender, previous);
  await Promise.resolve();
  assert.deepEqual(events, ["previous", "ready"]);
  completeDraw(scene);
  await Promise.resolve();
  assert.deepEqual(events, ["previous", "ready", "previous"]);
  stop();
});

test("unmount cancels queued readiness and preserves a subsequently installed observer", async () => {
  const scene = new Scene();
  let ready = 0;
  const stop = observeWildsFirstFrame(scene, () => { ready++; });
  completeDraw(scene);
  const next = () => {};
  scene.onAfterRender = next;
  stop();
  await Promise.resolve();
  assert.equal(ready, 0);
  assert.equal(scene.onAfterRender, next);
});

test("unmount before drawing restores the previous callback without publishing readiness", async () => {
  const scene = new Scene();
  const previous = scene.onAfterRender;
  let ready = 0;
  const stop = observeWildsFirstFrame(scene, () => { ready++; });
  stop();
  assert.equal(scene.onAfterRender, previous);
  await Promise.resolve();
  assert.equal(ready, 0);
});

test("the first visible atlas draw advances its own prepared root once and waits for completion", async () => {
  const {mountFrameComponent} = await import("./support/frame-component-harness");
  for (const mode of ["prepared", "cold", "linking", "lost", "closed"]) {
    const scene = new Scene();
    const draws: unknown[][] = [];
    const root = {
      scene, clock: {elapsedTime: 7}, internal: {active: mode !== "cold"},
      gl: {getContext: () => ({isContextLost: () => mode === "lost"})},
      advance(...args: unknown[]) { draws.push(args); }
    };
    const get = () => root;
    const component = mountFrameComponent("src/features/play/WildsAtlasCanvas.tsx", ["FirstVisibleAtlasFrame"], {
      observeWildsFirstFrame, useThree: (select: (state: {get: typeof get}) => unknown) => select({get})
    });
    let ready = 0;
    for (let i=0; i<10; i++) {
      component.render({prepared: mode !== "linking" || i > 0, onReady: () => { ready++; }});
      component.flushEffects();
    }
    assert.deepEqual(draws, mode === "cold" || mode === "linking" || mode === "lost" ? [] : [[7, false]]);
    assert.equal(ready,0);
    completeDraw(scene);
    if (mode === "closed") component.unmount();
    await Promise.resolve();
    assert.equal(ready,mode === "closed" ? 0 : 1);
    if (mode !== "closed") component.unmount();
  }
});

test("a dormant atlas separates context, route heights, meshes and linking, but a tap always gets the full scene", async () => {
  const {mountFrameComponent} = await import("./support/frame-component-harness");
  function fixture() {
    const tasks = new Set<() => void>();
    const view = mountFrameComponent("src/features/play/WildsAtlasCanvas.tsx", ["AtlasAssembly"], {
      WildsFirstDrawPreparation: "link",
      scheduleAfterPaint(task: () => void) {
        tasks.add(task);
        return () => tasks.delete(task);
      }
    });
    const render = (active = false, preparing = !active, markers = "markers") => {
      const root = view.render({ active, preparing, onPrepare: preparing || active ? () => {} : undefined, terrain: "ground", routes: "routes", children: markers });
      view.flushEffects();
      return Array.from(root.props.children as Array<string | false | {type: string}>, item =>
        typeof item === "object" ? item.type : item).filter(Boolean);
    };
    const paint = () => {
      assert.equal(tasks.size, 1);
      const [next] = tasks;
      next!();
    };
    return { tasks, render, paint, unmount: view.unmount };
  }
  const full = ["ground", "routes", "markers"];
  const stages = [[], ["routes"], full, [...full, "link"]];
  for (let at = 0; at < stages.length; at++) {
    const page = fixture();
    for (let step = 0; step <= at; step++) {
      if (step) page.paint();
      assert.deepEqual(page.render(), stages[step]);
    }
    assert.deepEqual(page.render(true, false, "live"), ["ground", "routes", "live", ...(at === 3 ? ["link"] : [])]);
    assert.equal(page.tasks.size, 0);
    assert.deepEqual(page.render(false, false), full);
    page.unmount();
  }
  const initial = fixture();
  assert.deepEqual(initial.render(true), [...full, "link"]);
  assert.equal(initial.tasks.size, 0);
  initial.unmount();
  const cancelled = fixture();
  cancelled.render();
  cancelled.paint();
  assert.deepEqual(cancelled.render(false, false), ["routes"]);
  assert.equal(cancelled.tasks.size, 0);
  cancelled.render();
  assert.equal(cancelled.tasks.size, 1);
  cancelled.unmount();
  assert.equal(cancelled.tasks.size, 0);
});

test("returning to a retained world restarts the next draw exactly once, without replaying time away", async () => {
  const { observeWildsWorldVisibility } = await import("../src/features/play/wilds-first-frame");
  const page = Object.assign(new EventTarget(), { visibilityState:"visible" });
  const host = new EventTarget();
  const calls:string[]=[];
  let lost=false;
  const root = {
    clock:{elapsedTime:37.25}, internal:{active:true, frames:2}, frameloop:"always",
    gl:{xr:{isPresenting:false},getContext:()=>({isContextLost:()=>lost})},
    setFrameloop(mode:string) { calls.push(mode); this.frameloop=mode; this.clock.elapsedTime=0; },
    advance(time:number, global:boolean){
      assert.equal(this.frameloop,"never");
      assert.equal(time,37.25);
      assert.equal(this.clock.elapsedTime,time);
      assert.equal(global,false);
      calls.push("present");
    },
    invalidate(){this.internal.frames = 1; calls.push("draw");}
  };
  const stop=observeWildsWorldVisibility(()=>root as unknown as ReturnType<Parameters<typeof observeWildsWorldVisibility>[0]>,
    page as unknown as Document, host as unknown as Window);
  const change=(state:string)=>{page.visibilityState=state;page.dispatchEvent(new Event("visibilitychange"));};
  change("hidden");
  assert.equal(root.internal.frames, 0, "Fiber must not consume a pending frame as a manual advance while hidden");
  host.dispatchEvent(new Event("pagehide"));
  host.dispatchEvent(new Event("pageshow"));
  assert.deepEqual(calls,["never"]);
  change("visible");
  host.dispatchEvent(new Event("pageshow"));
  assert.deepEqual(calls,["never","present","always","draw"]);
  assert.equal(root.clock.elapsedTime,37.25);
  assert.equal(root.internal.frames, 1, "a visible return queues a fresh draw");
  root.frameloop="never";
  change("hidden");change("visible");
  assert.equal(calls.length,4,"modal or pending preparation stays suspended");
  assert.equal(root.internal.frames, 1, "a suspended root keeps its own schedule");
  root.frameloop="always";
  root.gl.xr.isPresenting=true;
  change("hidden");change("visible");
  assert.equal(calls.length,4);
  assert.equal(root.internal.frames, 1, "XR owns its own frames");
  root.gl.xr.isPresenting=false;
  change("hidden");lost=true;change("visible");
  assert.equal(calls.length,5);
  assert.equal(root.frameloop,"never","context restoration belongs to graphics lifecycle");
  stop();
  root.frameloop="always";lost=false;
  change("hidden");change("visible");
  assert.equal(calls.length,5);
});

test("foreground repaints a retained world without ticking simulation and respects renderer ownership", async () => {
  const { observeWildsWorldVisibility } = await import("../src/features/play/wilds-first-frame");
  const page = Object.assign(new EventTarget(), { visibilityState:"visible" });
  const host = new EventTarget();
  const calls:string[] = [];
  const root = {
    scene:{}, camera:{}, clock:{elapsedTime:42}, internal:{active:true, frames:0, priority:0}, frameloop:"always",
    gl:{
      info:{render:{frame:4}}, xr:{isPresenting:false}, getContext:()=>({isContextLost:()=>false}),
      render(scene:object,camera:object) {
        assert.equal(scene,root.scene);
        assert.equal(camera,root.camera);
        calls.push("render");
      }
    },
    setFrameloop(mode:string) { this.frameloop=mode; this.clock.elapsedTime=0; },
    advance(){calls.push("advance");},
    invalidate(){calls.push("invalidate");}
  };
  const stop = observeWildsWorldVisibility(()=>root as unknown as ReturnType<Parameters<typeof observeWildsWorldVisibility>[0]>,
    page as unknown as Document,host as unknown as Window);
  function cycle(expected:string, change?:()=>void) {
    host.dispatchEvent(new Event("pagehide"));
    change?.();
    host.dispatchEvent(new Event("pageshow"));
    host.dispatchEvent(new Event("pageshow"));
    assert.deepEqual(calls.splice(0), [expected,"invalidate"]);
    assert.equal(root.clock.elapsedTime,42);
    assert.equal(root.frameloop,"always");
  }
  page.visibilityState = "hidden";
  page.dispatchEvent(new Event("visibilitychange"));
  page.dispatchEvent(new Event("resume"));
  assert.deepEqual(calls,[]);
  page.visibilityState = "visible";
  host.dispatchEvent(new Event("visibilitychange"));
  assert.deepEqual(calls.splice(0), ["render","invalidate"]);
  page.dispatchEvent(new Event("visibilitychange"));
  host.dispatchEvent(new Event("pageshow"));
  assert.deepEqual(calls,[]);
  host.dispatchEvent(new Event("pagehide"));
  page.dispatchEvent(new Event("resume"));
  assert.deepEqual(calls.splice(0), ["render","invalidate"]);
  cycle("render");
  cycle("advance",()=>{root.camera={};});
  cycle("advance",()=>{root.scene={};});
  cycle("advance",()=>{root.gl.info={render:{frame:1}};});
  cycle("advance",()=>{root.internal.priority=1;});
  cycle("advance",()=>{root.internal.priority=0;});
  root.gl.info.render.frame=0;
  cycle("advance");
  stop();
});
