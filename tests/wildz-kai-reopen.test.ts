import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { observeReceizKai, prepareReceizKai, receizKaiNow } from "@receiz/sdk";
import { displayWildzKai, availableWildzKai, watchWildzKai } from "../src/lib/receiz/wildz-kai";
import { prepareWildzProfilePageSeed } from "../src/lib/receiz/wildz-profile-page-seed";
import { createPublicWildzProfileRecord } from "../src/lib/receiz/wildz-profile-record";

test("cold profile opens without a head, rejects an altered receipt and resumes a verified one offline", { timeout: 5000 }, async t => {
  const receipt = readFileSync("tests/support/receiz-kai-receipt.json", "utf8");
  const changed = JSON.parse(receipt);
  changed.response.kaiUpulse = String(Number(changed.response.kaiUpulse) + 1);
  let storage = JSON.stringify(changed);
  const events = new EventTarget();
  const removed = t.mock.method(events, "removeEventListener");
  let release!: () => void, signalRequest!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  const requested = new Promise<void>(resolve => { signalRequest = resolve; });
  const network = t.mock.method(globalThis, "fetch", async () => {
    signalRequest();
    await pending;
    throw new TypeError("offline");
  });
  const prior = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", { configurable: true, value: Object.assign(events, {
    localStorage: { getItem: (key: string) => key === "receiz.kai.resumption.v1" ? storage : null }
  }) });
  t.after(() => {
    if (prior) Object.defineProperty(globalThis, "window", prior);
    else Reflect.deleteProperty(globalThis, "window");
  });
  assert.equal(availableWildzKai(), undefined);
  const record = createPublicWildzProfileRecord({ username: "@offline", vault: [] },
    "https://wildz.quest/u/offline", "2026-12-15T00:00:00.000Z");
  const page = await prepareWildzProfilePageSeed(record);
  assert.deepEqual(page.profile, record.profile);
  assert.equal(network.mock.callCount(), 0);
  let paints = 0;
  const stop = watchWildzKai(() => { paints++; });
  await requested;
  assert.equal(observeReceizKai().refreshing, true);
  const stopSecond = watchWildzKai(() => { paints++; });
  for (let i = 0; i < 10; i++) assert.equal(displayWildzKai(), null);
  assert.equal(network.mock.callCount(), 1);
  assert.equal(paints, 0);
  stopSecond();
  release();
  await assert.rejects(prepareReceizKai(), /KAI_RECONNECT_REQUIRED/);
  assert.throws(receizKaiNow, /KAI_RECONNECT_REQUIRED/);
  assert.equal(paints, 0);
  assert.equal(network.mock.callCount(), 1);
  // Pin elapsed time so an issued tick is distinguishable from passive reads.
  t.mock.method(performance, "now", () => 100);
  storage = receipt;
  events.dispatchEvent(new Event("online"));
  await prepareReceizKai();
  assert.equal(paints, 1);
  const first = receizKaiNow().uPulse;
  for (let i = 0; i < 10; i++) assert.ok(displayWildzKai());
  assert.equal(receizKaiNow().uPulse, first + 1);
  assert.equal(availableWildzKai("local")?.unobserved, true);
  assert.equal(availableWildzKai()?.unobserved, undefined);
  assert.ok(receizKaiNow().uPulse >= Number(JSON.parse(receipt).response.kaiUpulse));
  assert.equal(network.mock.callCount(), 1);
  stop();
  let repeats = 0;
  const resumed = watchWildzKai(() => repeats++, undefined, true);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(repeats, 0);
  events.dispatchEvent(new Event("online"));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(repeats, 1);
  // Let the SDK finish its detached retry before removing the browser fixture.
  while (observeReceizKai().refreshing) await new Promise(resolve => setImmediate(resolve));
  assert.equal(paints, 1);
  assert.equal(repeats, 1);
  resumed();
  assert.equal(removed.mock.calls.at(-1)?.arguments[0], "online");
});
