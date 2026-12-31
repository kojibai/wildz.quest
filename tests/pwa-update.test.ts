import assert from "node:assert/strict";
import { test } from "node:test";
import { activateWaitingUpdate } from "../src/features/pwa/pwa-update";

class FakeWorker extends EventTarget {
  messages: unknown[] = [];

  constructor(public state: ServiceWorkerState) {
    super();
  }

  postMessage(message: unknown) {
    this.messages.push(message);
    this.state = "activated";
    this.dispatchEvent(new Event("statechange"));
  }
}

test("one update action reacquires the live waiting worker when the rendered worker became stale", async () => {
  const staleWorker = new FakeWorker("redundant");
  const liveWorker = new FakeWorker("installed");
  const registration = {
    scope: "https://wildz.quest/",
    waiting: liveWorker,
    installing: null,
    active: null,
    update: async () => undefined
  };
  const serviceWorkers = Object.assign(new EventTarget(), {
    controller: null,
    getRegistration: async () => registration
  });

  await activateWaitingUpdate({
    serviceWorkers,
    registration,
    renderedWorker: staleWorker,
    message: { type: "WILDZ_APPLY_UPDATE" }
  });

  assert.deepEqual(staleWorker.messages, []);
  assert.deepEqual(liveWorker.messages, [{ type: "WILDZ_APPLY_UPDATE" }]);
});

test("one update action refreshes registration and activates a newly waiting worker", async () => {
  const staleWorker = new FakeWorker("redundant");
  const liveWorker = new FakeWorker("installed");
  const registration = {
    scope: "https://wildz.quest/",
    waiting: null as FakeWorker | null,
    installing: null,
    active: null,
    update: async () => {
      registration.waiting = liveWorker;
    }
  };
  const serviceWorkers = Object.assign(new EventTarget(), {
    controller: null,
    getRegistration: async () => registration
  });

  await activateWaitingUpdate({
    serviceWorkers,
    registration,
    renderedWorker: staleWorker,
    message: { type: "WILDZ_APPLY_UPDATE" }
  });

  assert.deepEqual(liveWorker.messages, [{ type: "WILDZ_APPLY_UPDATE" }]);
});

test("one update action continues automatically when the replacement is still installing", async () => {
  const staleWorker = new FakeWorker("redundant");
  const installingWorker = new FakeWorker("installing");
  const registration = {
    scope: "https://wildz.quest/",
    waiting: null,
    installing: installingWorker,
    active: null,
    update: async () => undefined
  };
  const serviceWorkers = Object.assign(new EventTarget(), {
    controller: null,
    getRegistration: async () => registration
  });

  const activation = activateWaitingUpdate({
    serviceWorkers,
    registration,
    renderedWorker: staleWorker,
    message: { type: "WILDZ_APPLY_UPDATE" }
  });
  await Promise.resolve();
  installingWorker.state = "installed";
  installingWorker.dispatchEvent(new Event("statechange"));
  await activation;

  assert.deepEqual(installingWorker.messages, [{ type: "WILDZ_APPLY_UPDATE" }]);
});

test("an early controller change leaves the game live until the requested release activates", async () => {
  const worker = new FakeWorker("activating");
  const registration = { scope: "/", waiting: worker, installing: null, active: null, update: async () => undefined };
  const serviceWorkers = Object.assign(new EventTarget(), { controller: worker, getRegistration: async () => registration });
  let done = false;
  const activation = activateWaitingUpdate({ serviceWorkers, registration, renderedWorker: worker, message: {} })
    .then(() => { done = true; });
  await new Promise(resolve => setTimeout(resolve, 0));
  serviceWorkers.dispatchEvent(new Event("controllerchange"));
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(done, false);
  worker.state = "activated";
  worker.dispatchEvent(new Event("statechange"));
  await activation;
  assert.equal(done, true);
});

test("an expired update request drops its listener and cannot apply a later install", async () => {
  const worker = new FakeWorker("installing");
  const registration = {scope:"/",waiting:worker,installing:null,active:null,update:async()=>undefined};
  const serviceWorkers = Object.assign(new EventTarget(),{controller:null,getRegistration:async()=>registration});
  const request = new AbortController();
  const result = activateWaitingUpdate({serviceWorkers,registration,renderedWorker:worker,message:{},signal:request.signal});
  await new Promise(resolve=>setTimeout(resolve,0));
  request.abort();
  await assert.rejects(result,/wildz_update_cancelled/);
  worker.state="installed";
  worker.dispatchEvent(new Event("statechange"));
  assert.deepEqual(worker.messages,[]);
});

test("a prepared update remains a passive offer on launch, resume and controller replacement", async () => {
  const { preparedWildzUpdate } = await import("../src/features/pwa/pwa-update");
  const original = new FakeWorker("activated");
  const next = new FakeWorker("installing");
  assert.equal(preparedWildzUpdate(original, original, next), null);
  next.state = "installed";
  assert.equal(preparedWildzUpdate(null, null, next), null);
  assert.equal(preparedWildzUpdate(original, original, next), next);
  assert.equal(preparedWildzUpdate(original, original, next), next);
  next.state = "activating";
  assert.equal(preparedWildzUpdate(original, next, null), null);
  next.state = "activated";
  assert.equal(preparedWildzUpdate(original, next, null), next);
  assert.equal(preparedWildzUpdate(next, next, null), null);
  assert.deepEqual(next.messages, []);
  assert.deepEqual(original.messages, []);
});

test("public release discovery only accepts local Next shell manifests", async () => {
  const {wildzReleaseManifest}=await import("../src/features/pwa/pwa-update");
  assert.ok(wildzReleaseManifest("/_next/static/Valid_a-B/wildz-shell-assets.json"));
  for(const path of ["https://example.org/sw.js","/_next/static/../wildz-shell-assets.json","/other",null]) {
    assert.equal(wildzReleaseManifest(path),false);
  }
});
