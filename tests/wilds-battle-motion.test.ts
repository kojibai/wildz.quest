import assert from "node:assert/strict";
import test from "node:test";
import { applyBattleAction, startWildBattle } from "../src/features/play/battle-engine";
import { createWildsBattleFeedback, WILDS_BATTLE_CONTACT_MS, WILDS_BATTLE_STRIKE_MS, wildsBattleStrikes, wildsBattleStrikeTravel } from "../src/features/play/wilds-battle-motion";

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
