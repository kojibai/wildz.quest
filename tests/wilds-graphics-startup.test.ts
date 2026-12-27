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
