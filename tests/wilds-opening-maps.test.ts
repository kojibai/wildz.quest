import { test } from "node:test";
import assert from "node:assert/strict";
import { Texture, type WebGLRenderer } from "three";
import { warmOpeningMaps } from "../src/features/play/wilds-opening-maps";

function fixture() {
  const tasks: (() => void)[] = [], uploads: Texture[] = [];
  let lost = false;
  const renderer = {
    info: { render: { frame: 0 } },
    getContext: () => ({ isContextLost: () => lost }),
    initTexture(map: Texture) { uploads.push(map); }
  };
  const map = new Texture();
  map.image = { complete: true, naturalWidth: 256, naturalHeight: 256 };
  map.needsUpdate = true;
  return { renderer, map, tasks, uploads, lose() { lost = true; },
    start(requests: Promise<Texture>[]) {
      return warmOpeningMaps(renderer as unknown as WebGLRenderer, requests,
        () => new Promise<void>(resolve => tasks.push(resolve)));
    } };
}

test("opening image uploads yield separately without waiting on missing or unfinished maps", async () => {
  const f = fixture();
  const second = f.map.clone();
  const stop = f.start([new Promise(() => {}), Promise.reject(new Error("offline")),
    Promise.resolve(new Texture()), Promise.resolve(f.map), Promise.resolve(second)]);
  await Promise.resolve();
  assert.equal(f.tasks.length, 2);
  assert.equal(f.uploads.length, 0);
  f.tasks.shift()!();
  await Promise.resolve();
  assert.deepEqual(f.uploads, [f.map]);
  f.tasks.shift()!();
  await Promise.resolve();
  assert.deepEqual(f.uploads, [f.map, second]);
  stop();
});

test("a changed image, retired renderer, real draw or unmount supersedes an opening upload", async () => {
  for (const change of ["image", "version", "loss", "renderer", "draw", "stop"]) {
    const f = fixture();
    const stop = f.start([Promise.resolve(f.map)]);
    await Promise.resolve();
    if (change === "image") f.map.image = null;
    if (change === "version") f.map.needsUpdate = true;
    if (change === "loss") f.lose();
    if (change === "renderer") f.renderer.info = { render: { frame: 0 } };
    if (change === "draw") f.renderer.info.render.frame++;
    if (change === "stop") stop();
    f.tasks.shift()!();
    await Promise.resolve();
    assert.equal(f.uploads.length, 0, change);
    stop();
  }
});

test("a decoded bitmap warms once while a closed bitmap stays out of the queue", async () => {
  const f = fixture();
  f.map.image = { width: 512, height: 512 };
  const closed = new Texture();
  closed.image = { width: 0, height: 0 };
  const stop = f.start([Promise.resolve(closed), Promise.resolve(f.map)]);
  await Promise.resolve();
  assert.equal(f.tasks.length, 1);
  f.tasks.shift()!();
  await Promise.resolve();
  assert.deepEqual(f.uploads, [f.map]);
  stop();
});
