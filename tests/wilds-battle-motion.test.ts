import assert from "node:assert/strict";
import test from "node:test";
import { applyBattleAction, startWildBattle } from "../src/features/play/battle-engine";
import { creatureForms } from "../src/features/play/creature-catalog";
import { createWildsBattleFeedback, projectWildsBattleGesture, WILDS_BATTLE_CONTACT_MS, WILDS_BATTLE_STRIKE_MS, wildsBattleStrikes, wildsBattleStrikeTravel } from "../src/features/play/wilds-battle-motion";
import { wildsBattleMoveName } from "../src/features/play/wilds-battle-moves";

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

test("every catalog form has two distinct fight moves within the existing contact and recovery budget", () => {
  const kinds = new Set<string>();
  const signatures = new Set<string>();
  for (const form of creatureForms) {
    const battle = startWildBattle({ encounterSeed: "roster", player: companion, wild: { ...wild, formId: form.id, element: form.element } });
    const quick = projectWildsBattleGesture(battle.wild, 0);
    const heavy = projectWildsBattleGesture(battle.wild, 1);
    assert.notEqual(quick.kind, heavy.kind, form.id);
    assert.notEqual(wildsBattleMoveName(form.id, 0), wildsBattleMoveName(form.id, 1), form.id);
    for (const move of [quick, heavy]) {
      kinds.add(move.kind);
      const at = (ms: number) => wildsBattleStrikeTravel(ms, move.kind, move.contactMs, move.endMs);
      assert.ok(at(16) > 0, form.id);
      assert.equal(at(move.contactMs), 1);
      assert.equal(at(move.endMs), 0);
      assert.ok(move.contactMs <= WILDS_BATTLE_CONTACT_MS && move.endMs <= WILDS_BATTLE_STRIKE_MS);
    }
    signatures.add(JSON.stringify([quick, heavy]));
  }
  assert.ok(kinds.size >= 7);
  assert.equal(signatures.size, creatureForms.length);
  assert.equal(wildsBattleMoveName("voltray-1", 0), "Static Dive");
  assert.equal(wildsBattleMoveName("titanseal-1", 0), "Faultline Stomp");
});

test("wild tells favor different responses and the open-hit penalty uses the move that was shown", () => {
  const match = (formId: string, kind: "strike" | "break") => {
    for (let seed = 0; seed < 40; seed++) {
      const battle = startWildBattle({ encounterSeed: `counterplay-${seed}`, player: companion, wild: { ...wild, formId } });
      if (battle.intent.kind === kind) return battle;
    }
    throw new Error(`No ${kind} for ${formId}`);
  };
  const dive = match("voltray-1", "strike");
  const stomp = match("titanseal-1", "strike");
  assert.equal(dive.intent.move?.kind, "dive");
  assert.equal(stomp.intent.move?.kind, "slam");
  assert.match(dive.intent.detail, /Focus/);
  assert.match(stomp.intent.detail, /Guard/);
  const health = (battle: typeof dive, type: "guard" | "focus") => applyBattleAction(battle, { type }).player.hp;
  assert.ok(health(dive, "focus") > health(dive, "guard"));
  assert.ok(health(stomp, "guard") > health(stomp, "focus"));

  const dart = match("voltray-1", "break");
  const attack = { type: "ability", slot: 0 } as const;
  const exchanged = applyBattleAction(dart, attack);
  assert.equal(dart.intent.move?.kind, "dart");
  assert.equal(exchanged.player.energy, 36);
  assert.deepEqual(applyBattleAction(JSON.parse(JSON.stringify(dart)), attack), exchanged);
  const feedback = createWildsBattleFeedback(dart);
  feedback.prepare(exchanged);
  assert.equal(feedback.getSnapshot().wildSlot, dart.intent.move?.slot);
});

test("an encounter held before anatomy tactics keeps its original counter and transcript on reopen", () => {
  const before = startWildBattle({ encounterSeed: "held-encounter", player: companion, wild });
  const held = { ...before, wild: { ...before.wild, id: "voltray-1" } };
  const restored = JSON.parse(JSON.stringify(held)) as typeof held;
  const guard = applyBattleAction(restored, { type: "guard" });
  const focus = applyBattleAction(restored, { type: "focus" });
  assert.equal(guard.player.hp, focus.player.hp);
  assert.equal(guard.tactics, undefined);
  assert.equal(guard.intent.move, undefined);
  assert.deepEqual(guard.transcript, applyBattleAction(held, { type: "guard" }).transcript);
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
