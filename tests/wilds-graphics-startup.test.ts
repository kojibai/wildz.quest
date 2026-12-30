import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import { createWorldRenderer, createAtlasRenderer } from '../src/features/play/graphics-startup';

class InterruptedCanvas extends EventTarget {
  attempts = 0;
  isConnected = true;
  getContext() {
    this.attempts++;
    return { isContextLost: () => true };
  }
  restore() {
    const loss = new Event('webglcontextlost', { cancelable: true });
    this.dispatchEvent(loss);
    assert.ok(loss.defaultPrevented);
    this.dispatchEvent(new Event('webglcontextrestored'));
  }
  checkListeners(count: number) {
    for (const name of ['webglcontextlost', 'webglcontextrestored'])
      assert.equal(getEventListeners(this, name).length, count, name);
    assert.equal(getEventListeners(this, 'webglcontextcreationerror').length, 0);
  }
}

test('startup losses detach incomplete renderers, coalesce reconfiguration and bound retries', async () => {
  const canvas = new InterruptedCanvas();
  const pending = createWorldRenderer({ canvas });
  assert.equal(createWorldRenderer({ canvas }), pending);
  for (let attempt = 1; attempt <= 2; attempt++) {
    assert.equal(canvas.attempts, attempt);
    canvas.checkListeners(1);
    canvas.restore();
    canvas.checkListeners(0);
    await Promise.resolve();
  }
  await assert.rejects(pending, { name: 'WebGLContextLostError' });
  assert.equal(canvas.attempts, 3);
  canvas.checkListeners(0);
});

test('leaving the atlas during recovery never creates another renderer on a detached canvas', async () => {
  const canvas = new InterruptedCanvas();
  const pending = createAtlasRenderer({ canvas });
  canvas.isConnected = false;
  canvas.restore();
  await assert.rejects(pending, { name: 'AbortError' });
  assert.equal(canvas.attempts, 1);
  canvas.checkListeners(0);
});

test('unrelated startup errors propagate immediately and leave no failed renderer listeners', async () => {
  const canvas = new InterruptedCanvas();
  const failure = new Error('unexpected driver failure');
  canvas.getContext = () => ({
    isContextLost: () => {
      throw failure;
    },
  });
  await assert.rejects(createWorldRenderer({ canvas }), failure);
  canvas.checkListeners(0);
});

test('transient context refusal retries only the requested attributes, once per frame and at most twice', async t => {
  const frames: FrameRequestCallback[] = [];
  const original = Object.getOwnPropertyDescriptor(globalThis, 'requestAnimationFrame');
  Object.defineProperty(globalThis, 'requestAnimationFrame', {
    configurable: true, value: (callback: FrameRequestCallback) => frames.push(callback),
  });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'requestAnimationFrame', original);
    else Reflect.deleteProperty(globalThis, 'requestAnimationFrame');
  });
  const requests: WebGLContextAttributes[] = [];
  const canvas = Object.assign(new EventTarget(), {
    isConnected: true,
    getContext(type: string, options: WebGLContextAttributes) {
      assert.equal(type, 'webgl2');
      requests.push(options);
      return null;
    },
  });
  const pending = createWorldRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  assert.equal(createWorldRenderer({ canvas }), pending);
  for (let attempt = 1; attempt <= 3; attempt++) {
    assert.equal(requests.length, attempt);
    assert.equal(requests.at(-1)?.antialias, true);
    assert.equal(requests.at(-1)?.powerPreference, 'high-performance');
    for (const name of ['webglcontextlost', 'webglcontextrestored', 'webglcontextcreationerror'])
      assert.equal(getEventListeners(canvas, name).length, 0);
    if (attempt < 3) {
      assert.equal(frames.length, 1);
      frames.shift()!(attempt);
      await Promise.resolve();
    }
  }
  await assert.rejects(pending, { name: 'WebGLContextCreationError' });
  assert.equal(frames.length, 0);
});

test('the browser Fiber entry sizes the first buffer once at full DPR and preserves resize and camera updates', async () => {
  // The Next client uses the patched ESM distribution. The default Node
  // entry would exercise a different renderer.
  const { pathToFileURL } = await import('node:url');
  const { resolve } = await import('node:path');
  const { createRoot, _roots } = await import(pathToFileURL(resolve('node_modules/@react-three/fiber/dist/react-three-fiber.esm.js')).href);
  const original = Object.getOwnPropertyDescriptor(globalThis, 'HTMLCanvasElement');
  class TestCanvas { style = {}; }
  Object.defineProperty(globalThis, 'HTMLCanvasElement', { configurable: true, value: TestCanvas });
  const canvas = new TestCanvas();
  try {
    const events: unknown[] = [];
    const root = createRoot(canvas);
    const renderer = {
      isWebGLRenderer: true, domElement: canvas, xr: {}, render() {},
      setDrawingBufferSize(...args: number[]) { events.push(['buffer', ...args]); },
      setSize(...args: unknown[]) { events.push(['size', ...args]); },
      setPixelRatio(value: number) { events.push(['dpr', value]); }
    };
    const configure = (width: number, height: number, dpr = 1.25) => root.configure({
      gl: async () => renderer, dpr, frameloop: 'never', size: { width, height, top: 7, left: 3 }
    });
    await Promise.all([configure(390, 844), configure(390, 844)]);
    const state = () => _roots.get(canvas).store.getState();
    assert.deepEqual(events, [['buffer', 390, 844, 1.25]]);
    assert.deepEqual(canvas.style, { width: '390px', height: '844px' });
    assert.deepEqual(state().size, { width: 390, height: 844, top: 7, left: 3 });
    assert.equal(state().camera.aspect, 390 / 844);
    assert.equal(state().viewport.initialDpr, 1.25);
    await configure(844, 390);
    assert.equal(state().camera.aspect, 844 / 390);
    await configure(844, 390, 1);
    assert.equal(state().viewport.initialDpr, 1.25);
    assert.equal(state().viewport.dpr, 1);
    assert.deepEqual(events.at(-1), ['size', 844, 390, true]);
  } finally {
    _roots.delete(canvas);
    if (original) Object.defineProperty(globalThis, 'HTMLCanvasElement', original);
    else Reflect.deleteProperty(globalThis, 'HTMLCanvasElement');
  }
});

test('a world canvas removed during its initial paint never allocates a renderer', async t => {
  class Canvas extends InterruptedCanvas {
    ownerDocument = { visibilityState: 'visible' };
  }
  const canvas = new Canvas();
  const tasks: FrameRequestCallback[] = [];
  const runtime = {
    document: canvas.ownerDocument,
    requestAnimationFrame: (fn: FrameRequestCallback) => tasks.push(fn),
    cancelAnimationFrame() {},
    setTimeout, clearTimeout
  };
  for (const [name, value] of Object.entries({ HTMLCanvasElement: Canvas, window: runtime })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, name, previous);
      else Reflect.deleteProperty(globalThis, name);
    });
  }
  const pending = createWorldRenderer({ canvas });
  assert.equal(createWorldRenderer({ canvas }), pending);
  assert.equal(tasks.length, 1);
  canvas.isConnected = false;
  tasks[0]!(0);
  await assert.rejects(pending, { name: 'AbortError' });
  assert.equal(canvas.attempts, 0);
  canvas.checkListeners(0);
});
