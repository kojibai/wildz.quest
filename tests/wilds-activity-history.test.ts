import assert from "node:assert/strict";
import { test } from "node:test";
import { appendWildsActivity, ledgerKaiTime, normalizeWildsActivityHistory } from "../src/features/play/wallet/wilds-activity-history";
import { deriveKaiKlokMoment } from "../src/features/play/kai-klok-moment";
import { applyWildsInput, initialPlayState } from "../src/features/play/game-state";
test("ledger derives one Kai coordinate from either historical timestamp or pulse", () => {
  const occurredAt = "2026-09-07T12:00:00.000Z";
  const moment = deriveKaiKlokMoment({ occurredAt, authority: "admitted" });
  assert.deepEqual(ledgerKaiTime({ occurredAt }), ledgerKaiTime({ uPulse: moment.uPulse }));
  assert.match(ledgerKaiTime({ occurredAt }).timing, /^Kai Klok \d+:\d+:\d+$/);
  assert.equal(ledgerKaiTime({}).uPulse, null);
});
test("local admission is immediate, deduplicated, and survives serialized history", () => {
  const activity = { id: "event:one", kind: "activity" as const, title: "construction component placed", detail: "Admitted", uPulse: 100, authority: "world" as const };
  const next = applyWildsInput(initialPlayState, { type: "record-world-activity", activity });
  assert.equal(next.actionHistory.at(-1)?.id, activity.id);
  assert.deepEqual(normalizeWildsActivityHistory(JSON.parse(JSON.stringify(next.actionHistory))), next.actionHistory);
  assert.equal(appendWildsActivity(next.actionHistory, activity).length, next.actionHistory.length);
  assert.deepEqual(normalizeWildsActivityHistory([null, { id: "bad" }]), []);
});
test("repeated gameplay actions with identical feedback each appear immediately", () => {
  const first=applyWildsInput(initialPlayState,{type:"rest",kaiUPulse:100});
  const second=applyWildsInput(first,{type:"rest",kaiUPulse:101});
  assert.equal(second.lastEvent,first.lastEvent);
  assert.equal(second.actionHistory.length,first.actionHistory.length+1);
  assert.equal(second.actionHistory.at(-1)?.uPulse,101);
});
test("player travel never rewrites a shared world event with the same title", () => {
  const worldTravel = { id: "world:travel", kind: "activity" as const, title: "Travel", detail: "A shared traveler passed", uPulse: 100, authority: "world" as const };
  const state = { ...initialPlayState, actionHistory: [worldTravel] };
  const next = applyWildsInput(state, { type: "move", direction: "east", kaiUPulse: 101 });
  assert.notDeepEqual(next.player, state.player);
  assert.deepEqual(next.actionHistory[0], { ...worldTravel, constitution: undefined });
  assert.equal(next.actionHistory.length, 2);
  assert.equal(next.actionHistory.at(-1)?.authority, "local");
});

test("coalesced travel preserves the preceding save and every earlier activity", () => {
  const history = Array.from({length: 10_000}, (_, i) => ({
    id: "activity:" + i, kind: "activity" as const, title: i === 9999 ? "Travel" : "Work",
    detail: "Before", authority: "local" as const, uPulse: i
  }));
  const prior = { ...initialPlayState, actionHistory: history };
  Object.freeze(history);
  Object.freeze(history[9999]);
  const moved = applyWildsInput(prior, { type: "move", direction: "east", kaiUPulse: 10000 });
  assert.notDeepEqual(moved.player, prior.player);
  assert.notEqual(moved.actionHistory, history);
  assert.equal(moved.actionHistory.length, history.length);
  for (let i = 0; i < 9999; i++) assert.equal(moved.actionHistory[i], history[i]);
  assert.equal(history[9999]!.uPulse, 9999);
  assert.equal(history[9999]!.detail, "Before");
  assert.equal(moved.actionHistory[9999]!.id, history[9999]!.id);
  assert.equal(moved.actionHistory[9999]!.uPulse, 10000);
  assert.match(moved.actionHistory[9999]!.detail, /^Moved to X /);
});
