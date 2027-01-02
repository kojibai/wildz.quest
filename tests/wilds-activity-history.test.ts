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

test("repeated travel carries only the last activity and never shares a modified prefix", async () => {
  const {normalizeWildsActivityHistory,appendWildsActivity,sharedActivityCount,restoreActivityTail} =
    await import("../src/features/play/wallet/wilds-activity-history");
  const history = normalizeWildsActivityHistory(Array.from({length:10000},(_,i)=>({
    kind:"activity",id:"act"+i,title:"Travel",detail:"step",authority:"local",uPulse:i
  })));
  let latest = history;
  for (let i=0;i<12;i++) {
    latest = appendWildsActivity(latest,{...latest.at(-1)!,uPulse:10000+i});
    assert.equal(sharedActivityCount(history,latest),9999);
  }
  const recovered = restoreActivityTail(history,9999,structuredClone(latest.slice(-1)));
  assert.deepEqual(recovered, latest);
  assert.equal(sharedActivityCount(history,recovered),9999);
  assert.equal(sharedActivityCount(recovered,recovered),10000);
  const earlier = appendWildsActivity(latest,{...latest[8]!,detail:"updated"});
  assert.equal(sharedActivityCount(history,earlier),8);
  assert.equal(sharedActivityCount(history,structuredClone(history)),0);
  assert.equal(history[8]!.detail,"step");
  assert.equal(history.at(-1)!.uPulse,9999);
});

test("a new journey keeps the completed prefix and ignores a superseded highest pulse",async()=>{
  const {restoreActivityTail, sharedActivityCount, extendsActivityHistory}=await import("../src/features/play/wallet/wilds-activity-history");
  const {wildsPlayerLedgerPulse}=await import("../src/features/play/wilds-play-state-source");
  const row={kind:"activity" as const,id:"first",authority:"local" as const,uPulse:32,title:"Travel",detail:"step"};
  const prior=normalizeWildsActivityHistory([row,{...row,id:"second",uPulse:17}]);
  const trip=restoreActivityTail(prior,2,[{...row,id:"third",uPulse:81}]);
  assert.ok(extendsActivityHistory(prior,trip));
  assert.equal(wildsPlayerLedgerPulse({...initialPlayState,actionHistory:trip}),81);
  const corrected=restoreActivityTail(trip,2,[{...trip[2]!,authority:"world",uPulse:95}]);
  assert.equal(wildsPlayerLedgerPulse({...initialPlayState,actionHistory:corrected}),32);
  assert.equal(sharedActivityCount(prior,corrected),2);
  const change=restoreActivityTail(corrected,3,[{...row,uPulse:3}]);
  assert.equal(sharedActivityCount(corrected,change),0);
  assert.equal(wildsPlayerLedgerPulse({...initialPlayState,actionHistory:change}),17);
  assert.equal(change.length,3);
  assert.equal(extendsActivityHistory(corrected,change),false);
});

test("opening ledger slices preserve replacement order and complete every entry before publication", async () => {
  const { normalizeWildsActivityHistorySteps, retainedHistory } = await import("../src/features/play/wallet/wilds-activity-history");
  const rows = Array.from({ length: 801 }, (_, index) => ({
    id: String(index), kind: "activity", title: "Entry", detail: String(index), uPulse: index, authority: "local"
  }));
  rows.push({ ...rows[3]!, title: "Later version" });
  const steps = normalizeWildsActivityHistorySteps(rows);
  let step = steps.next();
  assert.equal(step.done, false);
  while (!step.done) step = steps.next();
  assert.equal(step.value.length, 801);
  assert.equal(step.value[3]?.title, "Later version");
  assert.deepEqual(step.value, normalizeWildsActivityHistory(rows));
  assert.ok(retainedHistory(step.value));
  assert.equal(Object.isFrozen(rows[3]), false);
});
