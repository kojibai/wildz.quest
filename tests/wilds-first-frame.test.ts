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
  for (const mode of ["prepared", "cold", "lost", "closed"]) {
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
      component.render({onReady: () => { ready++; }});
      component.flushEffects();
    }
    assert.deepEqual(draws, mode === "cold" || mode === "lost" ? [] : [[7, false]]);
    assert.equal(ready,0);
    completeDraw(scene);
    if (mode === "closed") component.unmount();
    await Promise.resolve();
    assert.equal(ready,mode === "closed" ? 0 : 1);
    if (mode !== "closed") component.unmount();
  }
});
