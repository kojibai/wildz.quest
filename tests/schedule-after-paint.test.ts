import assert from "node:assert/strict";
import { test } from "node:test";
import { sampleAfterPaint, scheduleAfterPaint, yieldOpeningPaint } from "../src/features/play/schedule-after-paint";

function clock() {
  let frame: FrameRequestCallback | undefined;
  let task: (() => void) | undefined;
  return {
    requestAnimationFrame(callback: FrameRequestCallback) { frame = callback; return 1; },
    cancelAnimationFrame() { frame = undefined; },
    setTimeout(callback: () => void) { task = callback; return 2; },
    clearTimeout() { task = undefined; },
    frame() { const next = frame; frame = undefined; next?.(0); },
    task() { const next = task; task = undefined; next?.(); }
  };
}

test("nonvisual preparation yields through the frame before running in a later task", () => {
  const runtime = clock();
  let calls = 0;
  scheduleAfterPaint(() => calls++, runtime);
  assert.equal(calls, 0);
  runtime.frame();
  assert.equal(calls, 0, "animation frame callbacks still run before paint");
  runtime.task();
  assert.equal(calls, 1);
});

test("closing or changing selection cancels preparation before and after the frame", () => {
  for (const afterFrame of [false, true]) {
    const runtime = clock();
    let calls = 0;
    const cancel = scheduleAfterPaint(() => calls++, runtime);
    if (afterFrame) runtime.frame();
    cancel();
    runtime.frame();
    runtime.task();
    assert.equal(calls, 0);
  }
});

test("ambient sampling coalesces late ticks and cancelling on hide drops callbacks even after paint", () => {
  let tick: TimerHandler | undefined, samples = 0;
  const runtime = {
    ...clock(),
    setInterval(callback: TimerHandler, period?: number) { assert.equal(period, 125); tick = callback; return 3; },
    clearInterval(id?: number) { assert.equal(id, 3); tick = undefined; }
  };
  const stop = sampleAfterPaint(() => samples++, 125, runtime);
  assert.ok(typeof tick === "function");
  tick(); tick(); runtime.frame(); tick();
  assert.equal(samples, 0);
  runtime.task(); runtime.frame(); runtime.task();
  assert.equal(samples, 1);
  tick(); runtime.frame(); stop(); runtime.task();
  assert.equal(tick, undefined);
  assert.equal(samples, 1);
});

test("large opening imports give the loader a paint and can continue when frames stop", async () => {
  for (const paint of [true, false]) {
    const frames = clock();
    const tasks = new Map<number, () => void>();
    const runtime = {
      ...frames, document: { visibilityState: "visible" as const },
      setTimeout(callback: () => void, delay: number) { tasks.set(delay, callback); return delay; },
      clearTimeout(id: number) { tasks.delete(id); }
    };
    let resumed = false;
    const opening = yieldOpeningPaint(runtime).then(() => { resumed = true; });
    if (paint) frames.frame();
    await Promise.resolve();
    assert.equal(resumed, false);
    const delay = paint ? 0 : 32;
    const run = tasks.get(delay)!;
    tasks.delete(delay);
    run();
    await opening;
    frames.frame();
    assert.equal(tasks.size, 0);
    assert.ok(resumed);
    await yieldOpeningPaint({ ...runtime, document: { visibilityState: "hidden" } });
    assert.equal(tasks.size, 0);
  }
});

test("a stale initial entry callback yields once without extending the hidden-tab deadline", async () => {
  for (const hide of [false, true]) {
    const frames = clock();
    const tasks = new Map<number, () => void>();
    const runtime = {
      ...frames, document: { visibilityState: "visible" as DocumentVisibilityState },
      performance: { now: () => 24 },
      setTimeout(callback: () => void, delay: number) { tasks.set(delay, callback); return delay; },
      clearTimeout(id: number) { tasks.delete(id); }
    };
    const run = (delay: number) => {
      const next = tasks.get(delay)!;
      tasks.delete(delay);
      next();
    };
    let ready = false;
    const opening = yieldOpeningPaint(runtime, "entry").then(() => { ready = true; });
    const deadline = tasks.get(32);
    frames.frame();
    run(0);
    await Promise.resolve();
    assert.equal(ready, false);
    assert.equal(tasks.get(32), deadline);
    if (hide) {
      runtime.document.visibilityState = "hidden";
      run(32);
    } else {
      frames.frame();
      run(0);
    }
    await opening;
    frames.frame();
    assert.equal(tasks.size, 0);
  }
});

test("a late shader or restore continuation never requests a second frame", async () => {
  const frames = clock();
  let requested = 0;
  const runtime = {
    ...frames, document: { visibilityState: "visible" as const },
    performance: { now: () => 27 },
    requestAnimationFrame(callback: FrameRequestCallback) {
      requested++;
      return frames.requestAnimationFrame(callback);
    },
    setTimeout(callback: () => void, delay: number) {
      return delay === 32 ? 3 : frames.setTimeout(callback);
    },
    clearTimeout(id: number) { if (id !== 3) frames.clearTimeout(); }
  };
  const continuation = yieldOpeningPaint(runtime);
  frames.frame();
  frames.task();
  assert.equal(requested, 1);
  await continuation;
});
