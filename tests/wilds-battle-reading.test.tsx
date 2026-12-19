import assert from "node:assert/strict";
import { test } from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { applyBattleAction, startWildBattle, type BattleState } from "../src/features/play/battle-engine";
import { readWildsBattle } from "../src/features/play/wilds-battle-reading";
import { WildsBattle } from "../src/features/play/WildsBattle";
import { healWildBattleCard, settleWildBattleCard } from "../src/features/play/wild-battle-life";
import { wildsCardMilestones } from "../src/features/play/wilds-card-milestones";
import { evolvePortableCard, sealCollectedCard, verifyAnyWildsCard } from "../src/features/play/portable-card";

const card = sealCollectedCard({ formId: "mintcub-1", ownerReceizId: "keeper", encounterId: "battle-reading", capturedAt: "2026-07-18T12:00:00.000Z" });
const start = startWildBattle({
  encounterSeed: "battle-reading",
  player: { assetId: card.id, name: card.manifest.name, ...card.manifest.stats, element: "Grove", health: 100, currentHealth: 27 },
  wild: { formId: "voltray-1", name: "Ray", health: 100, power: 10, guard: 10, speed: 10, element: "Spark" }
});
const render = (battle: BattleState) => renderToStaticMarkup(<WildsBattle battle={battle} encounterPhase={battle.phase}
  inventory={[card]} onAction={() => assert.fail()} onDismiss={() => assert.fail()}/>);

test("battle tells respect the current anatomy, the legacy encounter and the accepted turn", () => {
  const initial = JSON.stringify(start);
  const dive: BattleState = { ...start, intent: { ...start.intent, kind: "strike", label: "Strike", move: { slot: 0, kind: "dive" } } };
  assert.equal(readWildsBattle(dive).option, "focus");
  assert.equal(readWildsBattle({ ...dive, tactics: undefined }).option, null);
  assert.equal(readWildsBattle({ ...dive, intent: { ...dive.intent, move: { slot: 1, kind: "dart" } } }).option, "guard");
  const first = applyBattleAction(start, { type: "focus" });
  const second = applyBattleAction(first, { type: "focus" });
  assert.equal(readWildsBattle(first).impact, "");
  assert.equal(readWildsBattle(second).impact, ` −${first.player.hp - second.player.hp} HP`);
  assert.match(render(second), /Break guard/);
  const switched = applyBattleAction(second, { type: "switch", player: { ...start.player, assetId: "replacement", health: 18 } });
  assert.equal(readWildsBattle(switched).impact, "");
  assert.equal(JSON.stringify(start), initial);
});

test("the capture cue and post-battle messages replace stale incoming moves", () => {
  const ready: BattleState = { ...start, phase: "capture_ready", wild: { ...start.wild, hp: 23, hpRatio: .23 } };
  assert.equal(readWildsBattle(ready).option, "capture");
  assert.match(render(ready), /23 HP/);
  assert.match(render({ ...ready, phase: "fled", wild: { ...ready.wild, hp: 0, hpRatio: 0 } }), /Narrow win/);
  const defeated: BattleState = { ...ready, phase: "defeated", player: { ...ready.player, hp: 0, hpRatio: 0 } };
  assert.match(render(defeated), /zero vitality/);
  assert.doesNotMatch(render(defeated), /Capture weakened creature/);
  assert.equal(wildsCardMilestones(settleWildBattleCard(card, defeated, "2026-07-18T12:02:00.000Z")), null);
});

test("the card reflects actual camp recovery and evolution after a cold reopen with the full source unchanged", () => {
  const hurt = settleWildBattleCard(card, { ...start, phase: "captured" }, "2026-07-18T12:02:00.000Z");
  const healed = healWildBattleCard(hurt, 100, "2026-07-18T12:03:00.000Z");
  assert.equal(wildsCardMilestones(hurt)?.life?.vitality, 27);
  assert.equal(wildsCardMilestones(healed)?.campGain, 73);
  const grown = evolvePortableCard({ previous: healed, nextFormId: "mintcub-2", evolvedAt: "2026-07-18T12:04:00.000Z" });
  const raw = JSON.stringify(grown);
  const reopened = JSON.parse(raw);
  assert.equal(verifyAnyWildsCard(reopened).ok, true);
  const chapter = wildsCardMilestones(reopened);
  assert.equal(chapter?.moment, "evolved");
  assert.equal(chapter?.origin?.stage, 1);
  assert.equal(chapter?.stage, 2);
  assert.equal(chapter?.campGain, 0);
  assert.equal(chapter?.life?.repairedScars.length, 1);
  assert.equal(JSON.stringify(reopened), raw);
});

test("Capture lights at the playable threshold, even at low player vitality, then yields to the capsule", () => {
  const at = (hp: number): BattleState => ({ ...start,
    phase: hp <= 30 ? "capture_ready" : "player_turn", wild: { ...start.wild, hp, hpRatio: hp/100 }
  });
  const button = (hp: number) => render(at(hp)).match(/<button aria-label="Capture weakened creature"[^>]*>/)?.[0] ?? "";
  assert.match(button(31), /disabled/);
  assert.doesNotMatch(button(31), /data-ready/);
  for (const hp of [1, 30]) {
    assert.match(button(hp), /data-ready="true"/);
    assert.doesNotMatch(button(hp), /disabled/);
    assert.match(render(at(hp)), /Capture ready/);
  }
  const lock = renderToStaticMarkup(<WildsBattle battle={{...at(1),phase:"captured"}} encounterPhase="sealed"
    inventory={[card]} onAction={() => assert.fail()} onDismiss={() => assert.fail()}/>);
  assert.match(lock, /Captured/);
  assert.doesNotMatch(lock, /Capture weakened creature|Verifying captured companion|Flick to dodge/);
});
