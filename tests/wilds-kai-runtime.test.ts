import { advanceElapsed, prepareTestKai } from "./support/prepare-receiz-kai";
import assert from "node:assert/strict";
import { test } from "node:test";
import { deriveKaiKlokMoment } from "../src/features/play/kai-klok-moment";
import { receizKaiNow } from "@receiz/sdk";
import { applyWildsInput, initialPlayState, traverseWithoutKai } from "../src/features/play/game-state";
import { createWildsKaiRuntimeClock, localTraversalKai, observeWildsKaiPulse, observeWildsKaiUPulse, resolveWildsRuntimeKaiMoment } from "../src/features/play/wilds-kai-runtime";

await prepareTestKai();

test("wallet authority observes the canonical V124 Receiz Kai pulse", () => {
  const before = receizKaiNow().pulse;
  const observed = observeWildsKaiPulse();
  const after = receizKaiNow().pulse;
  assert.ok(observed >= before && observed <= after);
});

test("gameplay observations advance the SDK's same causal clock across repeated and earlier device samples", (context) => {
  advanceElapsed(100);
  const sampledAt = Date.now();
  const clock = context.mock.method(Date, "now", () => sampledAt);
  const before = receizKaiNow().uPulse;
  const first = observeWildsKaiUPulse();
  const second = observeWildsKaiUPulse();
  clock.mock.mockImplementation(() => sampledAt - 86_400_000);
  const third = observeWildsKaiUPulse();
  assert.deepEqual([first, second, third, receizKaiNow().uPulse], [before + 1, before + 2, before + 3, before + 4]);
});

const cursor = {
  pulse: "2024-05-10T06:45:00.000Z",
  kaiKlok: 4,
  eventId: "world:event:4",
  uPulse: 1_234_567_891,
  sequence: 4
};

test("a monotonic Kai runtime advances from its exact uPulse baseline without rewinding", () => {
  const clock = createWildsKaiRuntimeClock({ baselineUPulse: 1_000_000, baselineElapsedMs: 100 });

  assert.equal(clock.read(100), 1_000_000);
  assert.ok(clock.read(5_337) >= 2_000_000);
  const advanced = clock.read(10_572, 3_500_000);
  assert.equal(advanced, 3_500_000);
  assert.equal(clock.read(10_000, 2_000_000), advanced);
});

test("live world visuals use runtime uPulse rather than a stale event cursor", () => {
  const uPulse = deriveKaiKlokMoment({ occurredAt: "2026-08-11T12:00:00.000Z", authority: "world" }).uPulse;
  const moment = resolveWildsRuntimeKaiMoment({
    mode: "receiz_live",
    uPulse,
    cursor
  });

  assert.equal(moment.authority, "world");
  assert.equal(moment.uPulse, uPulse);
  assert.notEqual(moment.uPulse, cursor.uPulse);
});

test("a local clock is never relabeled as world authority", () => {
  const moment = resolveWildsRuntimeKaiMoment({
    mode: "offline",
    uPulse: 4_321_000_000,
    cursor
  });
  assert.equal(moment.authority, "local");
  assert.equal(moment.uPulse, 4_321_000_000);
  assert.notEqual(moment.uPulse, cursor.uPulse);
});

test("local traversal spends effort and wakes without charging a missing interval or advancing a future checkpoint", () => {
  const held = 100_000_000;
  const asleep = applyWildsInput(initialPlayState, { type: "sleep", kaiUPulse: held });
  const wake = { type: "wake" } as const;
  const projection = (uPulse: number) => ({ uPulse, pulse: Math.floor(uPulse / 1_000_000), unobserved: true as const });
  assert.equal(localTraversalKai(wake, undefined, held), undefined);
  assert.equal(localTraversalKai(wake, { pulse: 95, uPulse: held - 5_000_000 }, held), undefined);
  const action = localTraversalKai(wake, projection(held - 5_000_000), asleep.playerBreaths?.lastKaiUPulse);
  assert.equal(action, held);
  const awake = applyWildsInput(asleep, { ...wake, kaiUPulse: action });
  assert.equal(awake.playerBreaths?.mode, "active");
  assert.equal(awake.playerBreaths?.reserveMicroBreaths, asleep.playerBreaths?.reserveMicroBreaths);
  const move = { type: "move", direction: "east" } as const;
  const moved = applyWildsInput(awake, { ...move, kaiUPulse: localTraversalKai(move, projection(held - 1), held) });
  assert.notDeepEqual(moved.player, awake.player);
  assert.equal(moved.playerBreaths?.lastKaiUPulse, held);
  assert.ok(moved.playerBreaths!.reserveMicroBreaths < awake.playerBreaths!.reserveMicroBreaths);
  assert.equal(localTraversalKai(move, projection(held + 10), held), held + 10);
  assert.equal(localTraversalKai({ type: "train", at: "test" }, projection(held), held), undefined);
  assert.throws(() => applyWildsInput(moved, { ...move, kaiUPulse: held - 1 }), /kai_regression/);
});

test("physical movement with no reader keeps the held root and recovers without replay or invented growth", () => {
  const held = 100_000_000;
  const start = applyWildsInput(initialPlayState, {type: "sleep", kaiUPulse: held});
  const step = {type: "move", direction: "east"} as const;
  let moved = start;
  for (let i = 0; i < 12; i++) moved = traverseWithoutKai(moved, step);
  assert.ok(moved.player.x > start.player.x);
  assert.equal(moved.playerBreaths?.mode, "active");
  assert.equal(moved.playerBreaths?.lastKaiUPulse, held);
  assert.ok(moved.playerBreaths!.reserveMicroBreaths < start.playerBreaths!.reserveMicroBreaths);
  assert.equal(moved.actionHistory, start.actionHistory);
  assert.equal(moved.pendingTravelGrowthEvents, start.pendingTravelGrowthEvents);
  assert.equal(moved.inventory, start.inventory);
  const recovered = applyWildsInput(moved, {type: "energy-tick", kaiUPulse: held + 100});
  assert.deepEqual(recovered.player, moved.player);
  assert.equal(recovered.playerBreaths?.lastKaiUPulse, held + 100);
  assert.throws(() => applyWildsInput(recovered, {...step, kaiUPulse: held}), /kai_regression/);
  const fresh = traverseWithoutKai(initialPlayState, step);
  assert.notDeepEqual(fresh.player, initialPlayState.player);
  assert.ok(!fresh.playerBreaths?.clockRooted);
});
