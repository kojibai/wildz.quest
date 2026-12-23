import assert from "node:assert/strict";
import { test } from "node:test";
import { embedWildsMapInPng } from "../src/features/play/wilds-map-image";
import { prepareWildzLocalCardSealer, readWildzLocalSealerReadiness, sealWildzOwnedCardBlob } from "../src/lib/receiz/local-seal/browser";

// Substitute only the Worker transport. The real browser client owns requests,
// errors, setup ordering and resource lifetime; canonical proofs are covered by
// wildz-local-image-seal and wildz-owned-card-export with the actual SDK.
function browserWorkerFixture() {
  const descriptors = new Map(["window", "Worker"].map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  const workers: TestWorker[] = [];
  let posted!: () => void;
  const nextPost = () => new Promise<void>(resolve => { posted = resolve; });
  const firstPost = nextPost();
  let rejectPosts = false;
  class TestWorker {
    onmessage: ((event: { data: { id: number; result?: unknown; error?: string } }) => void) | null = null;
    onerror: ((event: { message: string }) => void) | null = null;
    onmessageerror: (() => void) | null = null;
    messages: { id: number; command: string; input?: unknown; allowEnrollment?: boolean }[] = [];
    terminations = 0;
    failPost = false;
    constructor() { workers.push(this); }
    postMessage(message: TestWorker["messages"][number]) {
      if (this.failPost || rejectPosts) throw new Error("test_worker_post_failed");
      this.messages.push(message);
      posted();
    }
    terminate() { this.terminations++; }
    reply(index: number, result: unknown, error?: string) {
      this.onmessage?.({ data: { id: this.messages[index]!.id, result, ...(error ? { error } : {}) } });
    }
  }
  Object.defineProperty(globalThis, "window", { configurable: true, value: { indexedDB: {} } });
  Object.defineProperty(globalThis, "Worker", { configurable: true, value: TestWorker });
  return { workers, firstPost, nextPost, rejectPosts: () => { rejectPosts = true; },
    restore() {
      // Clears any failed-test request deadline without a production test API.
      workers.at(-1)?.onerror?.({ message: "test_cleanup" });
      for (const [name, descriptor] of descriptors) {
        if (descriptor) Object.defineProperty(globalThis, name, descriptor);
        else Reflect.deleteProperty(globalThis, name);
      }
    } };
}

test("repeated readiness calls reuse the warmed signing runtime without restarting custody", async () => {
  const f = browserWorkerFixture();
  try {
    const first = readWildzLocalSealerReadiness();
    f.workers[0]!.reply(0, true);
    assert.equal(await first, true);
    assert.equal(f.workers[0]!.terminations, 0, "a warmed runtime must not be discarded between Vault opens");
    const second = readWildzLocalSealerReadiness();
    assert.equal(f.workers.length, 1);
    f.workers[0]!.reply(1, false);
    assert.equal(await second, false);
    assert.equal(f.workers[0]!.terminations, 0);
  } finally { f.restore(); }
});

test("overlapping readiness requests share one worker until the last result settles", async () => {
  const f = browserWorkerFixture();
  try {
    const first = readWildzLocalSealerReadiness(), second = readWildzLocalSealerReadiness();
    assert.equal(f.workers.length, 1);
    f.workers[0]!.reply(1, true);
    assert.equal(await second, true);
    assert.equal(f.workers[0]!.terminations, 0);
    f.workers[0]!.reply(0, false);
    assert.equal(await first, false);
    assert.equal(f.workers[0]!.terminations, 0);
  } finally { f.restore(); }
});

test("explicit signer setup retains one warmed worker between readiness, enrollment and subsequent calls", async () => {
  const f = browserWorkerFixture();
  try {
    const setup = prepareWildzLocalCardSealer();
    f.workers[0]!.reply(0, false);
    await Promise.resolve();
    assert.equal(f.workers.length, 1, "setup must not reload proof resources between commands");
    assert.equal(f.workers[0]!.terminations, 0);
    assert.deepEqual(f.workers[0]!.messages.map(message => message.command), ["ready", "enroll"]);
    f.workers[0]!.reply(1, undefined);
    await setup;
    assert.equal(f.workers[0]!.terminations, 0);
  } finally { f.restore(); }
});

test("signing-worker failure rejects all pending work and a later operation starts fresh", async () => {
  const f = browserWorkerFixture();
  try {
    const first = readWildzLocalSealerReadiness(), second = readWildzLocalSealerReadiness();
    const failed = Promise.all([assert.rejects(first, /wildz_local_seal_worker_failed: stopped/), assert.rejects(second, /wildz_local_seal_worker_failed: stopped/)]);
    f.workers[0]!.onerror?.({ message: "stopped" });
    await failed;
    assert.equal(f.workers[0]!.terminations, 1);
    const retry = readWildzLocalSealerReadiness();
    assert.equal(f.workers.length, 2);
    f.workers[1]!.reply(0, true);
    assert.equal(await retry, true);
    assert.equal(f.workers[1]!.terminations, 0);
  } finally { f.restore(); }
});

test("a rejected readiness result propagates the real error without fabricating readiness", async () => {
  const f = browserWorkerFixture();
  try {
    const result = readWildzLocalSealerReadiness();
    f.workers[0]!.reply(0, undefined, "offline_seal_resources_invalid");
    await assert.rejects(result, /offline_seal_resources_invalid/);
    assert.equal(f.workers[0]!.terminations, 0);
  } finally { f.restore(); }
});

test("a request that cannot cross the worker transport releases its deadline and rejects", async () => {
  const f = browserWorkerFixture();
  try {
    f.rejectPosts();
    await assert.rejects(readWildzLocalSealerReadiness(), /test_worker_post_failed/);
    assert.equal(f.workers[0]!.terminations, 1);
  } finally { f.restore(); }
});

test("a late error from a completed signing worker cannot cancel a newer Save operation", async () => {
  const f = browserWorkerFixture();
  try {
    const first = readWildzLocalSealerReadiness();
    f.workers[0]!.reply(0, true); await first;
    f.workers[0]!.onerror?.({ message: "worker_replaced" });
    const second = readWildzLocalSealerReadiness();
    f.workers[0]!.onerror?.({ message: "late_old_error" });
    f.workers[1]!.reply(0, true);
    assert.equal(await second, true);
    assert.equal(f.workers[1]!.terminations, 0);
  } finally { f.restore(); }
});

test("a cold v130 signer defers warmup and leaves the same worker available for explicit recovery", async () => {
  const f = browserWorkerFixture();
  try {
    const warm = readWildzLocalSealerReadiness();
    const worker = f.workers[0]!;
    worker.reply(0, undefined, "KAI_RECONNECT_REQUIRED");
    assert.equal(await warm, false);
    assert.deepEqual(worker.messages.map(m => m.command), ["ready"]);
    const setup = prepareWildzLocalCardSealer();
    worker.reply(1, undefined, "KAI_RECONNECT_REQUIRED");
    await Promise.resolve();
    assert.deepEqual(worker.messages.map(m => m.command), ["ready", "ready", "enroll"]);
    worker.reply(2, undefined, "KAI_RECONNECT_REQUIRED");
    await assert.rejects(setup, /KAI_RECONNECT_REQUIRED/);
    assert.equal(f.workers.length, 1);
    assert.equal(worker.terminations, 0);
  } finally { f.restore(); }
});

test("explicit Save sends one seal command without a redundant readiness check or identity lookup", async () => {
  const f = browserWorkerFixture();
  try {
    const png = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64"));
    const bytes = embedWildsMapInPng(png, { version: 1, rows: [{ z: 0, ranges: [{ minX: 0, maxX: 4 }] }], siteKeys: [] });
    const blob = new Blob([bytes.slice().buffer], { type: "image/png" });
    const result = assert.rejects(sealWildzOwnedCardBlob(blob, "map.png", "map"), /KAI_RECONNECT_REQUIRED/);
    await Promise.race([f.firstPost, result]);
    const worker = f.workers[0]!;
    assert.deepEqual(worker.messages.map(m => [m.command, m.allowEnrollment]), [["seal", true]]);
    worker.reply(0, undefined, "KAI_RECONNECT_REQUIRED");
    await result;
    assert.equal(worker.messages.length, 1);
    assert.equal(worker.terminations, 1);
  } finally { f.restore(); }
});

test("a short burst reuses the signing worker, rechecks every result and retires when idle", async t => {
  const f = browserWorkerFixture();
  t.mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const png = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64"));
    const bytes = embedWildsMapInPng(png, { version: 1, rows: [{ z: 0, ranges: [{ minX: 0, maxX: 4 }] }], siteKeys: [] });
    const blob = new Blob([bytes.slice().buffer], { type: "image/png" });
    for (let i = 0; i < 5; i++) {
      const posted = f.nextPost();
      const result = assert.rejects(sealWildzOwnedCardBlob(blob, "map.png", "map"));
      await Promise.race([posted, result]);
      const worker = f.workers.at(-1)!;
      assert.equal(f.workers.length, i < 4 ? 1 : 2);
      assert.equal(worker.messages.length, (i % 4) + 1);
      t.mock.timers.tick(10_001);
      assert.equal(worker.terminations, 0);
      // An unsealed transport result must still fail the real opener.
      worker.reply(i % 4, { artifactBytes: new Uint8Array(), filename: "map.png", mimeType: "image/png" });
      await result;
      assert.equal(worker.terminations, i === 3 ? 1 : 0);
    }
    t.mock.timers.tick(10_001);
    assert.equal(f.workers[1]!.terminations, 1);
  } finally { f.restore(); }
});
