import assert from "node:assert/strict";
import test from "node:test";
import { applyBattleAction, startWildBattle } from "../src/features/play/battle-engine";
import { createWildsBattleFeedback, projectWildsBattleGesture, WILDS_BATTLE_CONTACT_MS, WILDS_BATTLE_STRIKE_MS, wildsBattleStrikes, wildsBattleStrikeTravel } from "../src/features/play/wilds-battle-motion";

const companion = { assetId: "companion", name: "Companion", health: 80, power: 16, guard: 8, speed: 10 };
const wild = { formId: "wild", name: "Wild", health: 80, power: 10, guard: 6, speed: 8 };

test("only accepted battle damage becomes a strike, in player and counter order", () => {
  const battle = startWildBattle({ encounterSeed: "contact", player: companion, wild });
  const exchanged = applyBattleAction(battle, { type: "ability", slot: 0 });
  assert.deepEqual(wildsBattleStrikes(battle, exchanged), ["player", "wild"]);
  assert.deepEqual(wildsBattleStrikes(battle, applyBattleAction(battle, { type: "guard" })), ["wild"]);
  assert.deepEqual(wildsBattleStrikes(battle, applyBattleAction(battle, { type: "focus" })), ["wild"]);
  assert.deepEqual(wildsBattleStrikes(battle, applyBattleAction(battle, { type: "switch", player: { ...companion, assetId: "reserve" } })), ["wild"]);
  assert.deepEqual(wildsBattleStrikes(battle, applyBattleAction(battle, { type: "capture" })), []);
  assert.deepEqual(wildsBattleStrikes(exchanged, exchanged), []);
  assert.deepEqual(wildsBattleStrikes(battle, { ...exchanged, encounterSeed: "other" }), []);

  const weakened = { ...battle, wild: { ...battle.wild, hp: 1, hpRatio: .0125 } };
  assert.deepEqual(wildsBattleStrikes(weakened, applyBattleAction(weakened, { type: "ability", slot: 1 })), ["player"]);
  assert.deepEqual(wildsBattleStrikes(weakened, applyBattleAction(weakened, { type: "capture" })), []);
});

test("the strike reaches contact before returning to its original position", () => {
  assert.equal(wildsBattleStrikeTravel(0), 0);
  assert.ok(wildsBattleStrikeTravel(16) > 0);
  assert.equal(wildsBattleStrikeTravel(WILDS_BATTLE_CONTACT_MS), 1);
  assert.ok(wildsBattleStrikeTravel(WILDS_BATTLE_CONTACT_MS + 16) < 1);
  assert.equal(wildsBattleStrikeTravel(WILDS_BATTLE_STRIKE_MS), 0);
  for (const kind of ["lunge", "sweep", "slam", "throw"] as const) {
    assert.ok(wildsBattleStrikeTravel(16, kind) > 0);
    assert.equal(wildsBattleStrikeTravel(WILDS_BATTLE_CONTACT_MS, kind), 1);
    assert.equal(wildsBattleStrikeTravel(WILDS_BATTLE_STRIKE_MS, kind), 0);
  }
  assert.ok(wildsBattleStrikeTravel(40, "slam") < wildsBattleStrikeTravel(40, "lunge"));
  assert.ok(wildsBattleStrikeTravel(180, "slam") > wildsBattleStrikeTravel(180, "throw"));
});

test("accepted health and messages are visible before the strike animation", () => {
  const before = startWildBattle({ encounterSeed: "meters", player: companion, wild });
  const after = applyBattleAction(before, { type: "ability", slot: 0 });
  const feedback = createWildsBattleFeedback(before);
  feedback.prepare(after);
  assert.equal(feedback.getSnapshot().battle, after);
  assert.equal(feedback.getSnapshot().player, after.player);
  assert.equal(feedback.getSnapshot().wild, after.wild);
  assert.equal(feedback.getSnapshot().message, after.transcript.at(-1)?.detail);
  assert.deepEqual(feedback.getSnapshot().strikes, ["player", "wild"]);
  const switched = applyBattleAction(after, { type: "switch", player: { ...companion, assetId: "reserve", currentHealth: 57 } });
  feedback.prepare(switched);
  feedback.finish(after);
  assert.equal(feedback.getSnapshot().battle, switched, "finishing older motion cannot change the current turn");
  feedback.finish(switched);
  assert.equal(feedback.getSnapshot().player, switched.player);
});

test("an accepted ability slot changes the visual gesture without delaying the accepted turn", () => {
  const before = startWildBattle({ encounterSeed: "gestures", player: { ...companion, element: "Stone" }, wild: { ...wild, element: "Tide" } });
  const after = applyBattleAction(before, { type: "ability", slot: 1 });
  const feedback = createWildsBattleFeedback(before);
  feedback.prepare(after, { before, slot: 1 });
  const accepted = feedback.getSnapshot();
  assert.equal(accepted.battle, after);
  assert.equal(accepted.wild?.hp, after.wild.hp);
  assert.equal(projectWildsBattleGesture(after.player, accepted.playerSlot).kind, "throw");
  assert.equal(projectWildsBattleGesture(after.player, 0).kind, "slam");
  assert.equal(projectWildsBattleGesture(after.wild, 0).kind, "throw");
  assert.notEqual(projectWildsBattleGesture(after.player, 1).color, projectWildsBattleGesture(after.wild, 0).color);
  assert.deepEqual(projectWildsBattleGesture(after.wild, 0, "north-shore"), projectWildsBattleGesture(after.wild, 0, "north-shore"));
  assert.notDeepEqual(projectWildsBattleGesture(after.wild, 0, "north-shore"), projectWildsBattleGesture(after.wild, 0, "deep-lake"));
  assert.notDeepEqual(projectWildsBattleGesture(after.player, 1), projectWildsBattleGesture({ ...after.player, id: "other-stone" }, 1));
  const mismatched = createWildsBattleFeedback(before);
  mismatched.prepare(after, { before: { ...before }, slot: 1 });
  assert.equal(mismatched.getSnapshot().playerSlot, 0);
});
