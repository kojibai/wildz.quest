import assert from "node:assert/strict";
import test from "node:test";
import { createWildsRoamingRefresh, wildsRoamingRefreshDelay } from "../src/features/play/wilds-roaming-refresh";

test("roaming refresh speeds up the visible encounter and idles without work", () => {
  assert.equal(wildsRoamingRefreshDelay(true, true, true), 450);
  assert.equal(wildsRoamingRefreshDelay(true, true, false), 1500);
  assert.equal(wildsRoamingRefreshDelay(true, false, true), 1500);
  assert.equal(wildsRoamingRefreshDelay(false, false, true), null);
});

test("waking a roaming refresh in flight coalesces reads and closing cancels the next poll", async () => {
  let scheduled: { callback: () => void; delay: number } | undefined;
  let resume: (() => void) | undefined;
  let reads = 0;
  const clock = {
    setTimeout(callback: () => void, delay: number) {
      scheduled = { callback, delay };
      return 1;
    },
    clearTimeout() { scheduled = undefined; }
  } as unknown as Pick<typeof globalThis, "setTimeout" | "clearTimeout">;
  const scheduler = createWildsRoamingRefresh(async () => {
    reads += 1;
    await new Promise<void>(resolve => { resume = resolve; });
  }, () => 450, clock);
  const run = () => {
    const pending = scheduled!;
    scheduled = undefined;
    pending.callback();
  };
  const pendingDelay = () => scheduled?.delay;

  scheduler.wake();
  scheduler.wake();
  assert.equal(pendingDelay(), 0);
  run();
  scheduler.wake();
  scheduler.wake();
  assert.equal(reads, 1);
  assert.equal(scheduled, undefined);
  resume!();
  await new Promise<void>(resolve => setImmediate(resolve));
  assert.equal(pendingDelay(), 0);
  run();
  assert.equal(reads, 2);
  scheduler.close();
  resume!();
  await new Promise<void>(resolve => setImmediate(resolve));
  assert.equal(scheduled, undefined);
});
