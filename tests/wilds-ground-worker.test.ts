import assert from "node:assert/strict";
import { test } from "node:test";
import { prepareWildsPlantTextures } from "../src/features/play/wilds-natural-material";
import { getWildsGroundTexture, hydrateWildsGroundTexture } from "../src/features/play/wilds-ground-texture";

test("the opening shares the plant worker and retains the transferred ground bytes", async t => {
  const pixels = new Uint8Array([3, 4, 5, 255, 30, 40, 50, 255]);
  const webp = new Blob(["surface"]);
  let requests = 0, workers = 0, messages = 0, stops = 0;
  class TextureWorker {
    onmessage?: (event: {data: unknown}) => void;
    constructor() {
      workers++;
      queueMicrotask(() => this.onmessage?.({ data: {} }));
    }
    postMessage(data: Blob) {
      messages++;
      assert.equal(data, webp);
      queueMicrotask(() => this.onmessage?.({ data: { data: pixels, width: 2, height: 1 } }));
    }
    terminate() { stops++; }
  }
  for (const [key, value] of Object.entries({
    window: {}, Worker: TextureWorker, OffscreenCanvas: class {},
    fetch: async () => { requests++; return { ok: true, blob: async () => webp }; }
  })) {
    const prior = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => {
      if (prior) Object.defineProperty(globalThis, key, prior);
      else Reflect.deleteProperty(globalThis, key);
    });
  }
  const sampler = getWildsGroundTexture();
  prepareWildsPlantTextures();
  prepareWildsPlantTextures();
  await hydrateWildsGroundTexture();
  assert.equal(getWildsGroundTexture(), sampler);
  assert.equal(sampler.image.data, pixels);
  assert.equal(sampler.image.width, 2);
  assert.equal(sampler.image.height, 1);
  assert.deepEqual([requests, workers, messages, stops], [1, 1, 1, 1]);
});
