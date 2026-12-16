import {deriveKaiKlokMoment} from '../src/features/play/kai-klok-moment';
import assert from "node:assert/strict";
import test from "node:test";
import { applyWildsInput, createOwnerBoundInitialPlayState } from "../src/features/play/game-state";
import { admitLegacyCard, currentCreatureHistoryProjection, currentRevision } from "../src/features/play/living-card-proof";
import { isLivingCardAsset } from "../src/features/play/living-card-types";
import { sealCollectedCard } from "../src/features/play/portable-card";
import { projectVaultCompanionRoster } from "../src/features/play/vault-companion-roster";
import { settleWildBattleCard } from "../src/features/play/wild-battle-life";
import { startWildBattle } from "../src/features/play/battle-engine";

test("training writes level, XP, bond, and growth into only the exact selected creature", () => {
  const owner = "exact_history_keeper";
  const firstCapturedAt = "2026-08-11T12:00:00.000Z";
  const first = admitLegacyCard(sealCollectedCard({
    formId: "voltray-1",
    ownerReceizId: owner,
    encounterId: "same-family:first",
    capturedAt: firstCapturedAt
  }), firstCapturedAt);
  const secondCapturedAt = "2026-08-11T12:01:00.000Z";
  const second = admitLegacyCard(sealCollectedCard({
    formId: "voltray-1",
    ownerReceizId: owner,
    encounterId: "same-family:second",
    capturedAt: secondCapturedAt
  }), secondCapturedAt);
  let state = createOwnerBoundInitialPlayState(owner, "2026-08-11T11:00:00.000Z");
  state = applyWildsInput(state, { type: "import-card", asset: first });
  state = applyWildsInput(state, { type: "import-card", asset: second });
  state = applyWildsInput(state, { type: "select-asset", assetId: first.id });

  const firstBefore = state.inventory.find((asset) => asset.id === first.id);
  const secondBefore = state.inventory.find((asset) => asset.id === second.id);
  assert.ok(firstBefore && secondBefore && isLivingCardAsset(firstBefore) && isLivingCardAsset(secondBefore));
  const firstEvents = firstBefore.manifest.history?.events.length ?? 0;
  const secondEvents = secondBefore.manifest.history?.events.length ?? 0;
  const firstBond = currentCreatureHistoryProjection(firstBefore).bond;
  const firstBondPath = currentCreatureHistoryProjection(firstBefore).growth.paths.bond;

  state = applyWildsInput(state, { type: "train", cardId: first.manifest.familyId, at: "2026-08-11T13:00:00.000Z" });

  const trained = state.inventory.find((asset) => asset.id === first.id);
  const untouched = state.inventory.find((asset) => asset.id === second.id);
  assert.ok(trained && untouched && isLivingCardAsset(trained) && isLivingCardAsset(untouched));
  const projection = currentCreatureHistoryProjection(trained);
  assert.equal(trained.manifest.history?.events.length, firstEvents + 1);
  assert.equal(trained.manifest.history?.events.at(-1)?.effects[0]?.kind, "progress");
  assert.equal(untouched.manifest.history?.events.length, secondEvents);
  assert.equal(projection.level, 1);
  assert.equal(projection.xp, 40);
  assert.equal(projection.bond, firstBond + 1);
  assert.equal(projection.growth.paths.bond, firstBondPath + 1);
  assert.equal(projection.growth.eventIds.some((id) => id.startsWith(`bond_moment:${first.id}:`)), true);
  assert.equal(state.pendingSyncAssetIds.includes(first.id), true);

  const roster = projectVaultCompanionRoster({
    inventory: state.inventory.filter((asset) => asset.id === first.id || asset.id === second.id),
    companionProgress: { [first.manifest.familyId]: { level: 10, xp: 99, bond: 999 } },
    cardConditions: state.adventureConditions,
    activeAssetId: first.id,
    newAssetId: null
  });
  assert.equal(roster.find((entry) => entry.asset.id === first.id)?.xp, 40);
  assert.equal(roster.find((entry) => entry.asset.id === second.id)?.xp, 0);

  state = applyWildsInput(state, { type: "select-asset", assetId: second.id });
  assert.equal(state.companionProgress[second.manifest.familyId]?.xp, 0);
  state = applyWildsInput(state, { type: "train", cardId: second.manifest.familyId, at: "2026-08-11T14:00:00.000Z" });
  const firstAfterBoth = state.inventory.find((asset) => asset.id === first.id);
  const secondAfterBoth = state.inventory.find((asset) => asset.id === second.id);
  assert.ok(firstAfterBoth && secondAfterBoth && isLivingCardAsset(firstAfterBoth) && isLivingCardAsset(secondAfterBoth));
  assert.equal(currentCreatureHistoryProjection(firstAfterBoth).xp, 40);
  assert.equal(currentCreatureHistoryProjection(secondAfterBoth).xp, 40);
});

test("elapsed camp recovery persists the exact creature revision and history", () => {
  const owner = "exact_history_healer";
  const capturedAt = "2026-08-11T10:00:00.000Z";
  const base = sealCollectedCard({
    formId: "voltray-1",
    ownerReceizId: owner,
    encounterId: "recovery:exact",
    capturedAt
  });
  const battle = startWildBattle({
    encounterSeed: "recovery:exact",
    player: { assetId: base.id, name: base.manifest.name, ...base.manifest.stats, health: 100, currentHealth: 35 },
    wild: { formId: "mintcub-1", name: "Wild", health: 100, power: 10, guard: 10, speed: 10 }
  });
  const damaged = settleWildBattleCard(base, { ...battle, phase: "captured" }, "2026-08-11T11:00:00.000Z");
  const initial = createOwnerBoundInitialPlayState(owner, capturedAt);
  const state = {
    ...initial,
    inventory: [damaged],
    selectedAssetId: damaged.id,
    selectedCardId: damaged.manifest.familyId,
    livingProgress: { [damaged.id]: currentRevision(damaged).growth },
    adventureConditions: { [damaged.id]: initial.adventureConditions[initial.selectedAssetId]! },
    pendingSyncAssetIds: []
  };
  const before = damaged.manifest.history?.events.length ?? 0;
  const camp=applyWildsInput(state,{type:"rest",kaiUPulse:deriveKaiKlokMoment({occurredAt:"2026-08-11T12:00:00.000Z",authority:"local"}).uPulse});
  const rested=applyWildsInput(camp,{type:"energy-tick",kaiUPulse:camp.playerBreaths!.lastKaiUPulse+64_000_000});
  const recovered = rested.inventory[0]!;
  assert.ok(isLivingCardAsset(recovered));
  assert.equal(recovered.manifest.history?.events.length, before + 1);
  assert.equal(rested.pendingSyncAssetIds.includes(recovered.id), true);
  assert.deepEqual(rested.livingProgress[recovered.id], currentRevision(recovered).growth);
});

test("Vault trains the exact restored sibling without discovery bookkeeping and never substitutes a sibling", () => {
  const owner = "sibling_keeper";
  const capturedAt = "2026-08-11T12:00:00.000Z";
  const pair = ["a","b"].map(encounterId => admitLegacyCard(sealCollectedCard({
    formId:"voltray-1", ownerReceizId:owner, encounterId, capturedAt
  }), capturedAt));
  const state = {...createOwnerBoundInitialPlayState(owner, capturedAt), inventory:pair,
    selectedAssetId:pair[0]!.id, selectedCardId:"voltray", discoveredCardIds:[] as string[]};
  const kaiUPulse = deriveKaiKlokMoment({occurredAt:"2026-08-11T13:00:00.000Z",authority:"local"}).uPulse;
  const input = {type:"train" as const, assetId:pair[1]!.id, cardId:"voltray", kaiUPulse};
  const trained = applyWildsInput(state,input);
  assert.equal(trained.inventory[0],pair[0]);
  assert.equal(trained.selectedAssetId,input.assetId);
  const card = trained.inventory[1]!;
  assert.ok(isLivingCardAsset(card));
  assert.equal(currentCreatureHistoryProjection(card).xp,40);
  assert.match(trained.actionHistory.at(-1)!.detail,/40 XP/);
  const repeat = applyWildsInput(trained,input);
  assert.equal(repeat.inventory,trained.inventory);
  assert.equal(repeat.beans,trained.beans);
  assert.equal(repeat.energy,trained.energy);
  assert.match(repeat.lastEvent,/resting/);
  for(const invalid of [{...input,assetId:"gone"},{...input,cardId:"mintcub"}]){
    const blocked = applyWildsInput(state,invalid);
    assert.equal(blocked.inventory,state.inventory);
    assert.equal(blocked.beans,state.beans);
    assert.match(blocked.lastEvent,/unavailable/);
  }
});

test("a full inline reference list still earns travel XP once and reopens with the same prior history", async () => {
  const {appendLivingCardHistory, verifyLivingCard} = await import("../src/features/play/living-card-proof");
  const {earnedGrowthIds} = await import("../src/features/play/growth-engine");
  const {restorePlayState, serializePlayState} = await import("../src/features/play/game-state");
  const owner = "long_trail_keeper";
  const base = createOwnerBoundInitialPlayState(owner,"2026-08-11T10:00:00.000Z");
  const card = base.inventory[0]!;
  assert.ok(isLivingCardAsset(card));
  const prior = currentCreatureHistoryProjection(card);
  const eventIds = Array.from({length:512},(_,i)=>`active_travel:${card.id}:0:${i}`);
  const held = appendLivingCardHistory({asset:card,event:{
    eventId:"migration:old-travel", occurredAt:"2026-08-11T10:01:00.000Z",
    rulesetVersion:"wildz.gameplay.v4-alpha",source:{authority:"local",mode:"world",actorId:owner,activityId:"old-travel"},
    effects:[{kind:"legacy-checkpoint",projection:{...prior,level:6,xp:12,growth:{...prior.growth,eventIds}}}], evidence:{}
  }});
  const kaiUPulse = deriveKaiKlokMoment({occurredAt:"2026-08-11T10:05:00.000Z",authority:"local"}).uPulse;
  const moved = applyWildsInput({...base,inventory:[held],player:{x:7.9,z:0}}, {type:"move",direction:"east",kaiUPulse});
  assert.equal(moved.pendingTravelGrowthEvents.length,1);
  const settled = applyWildsInput(moved,{type:"settle-pending-travel-growth"});
  const reopened = restorePlayState(serializePlayState(settled),owner);
  const grown = reopened.inventory[0]!;
  assert.ok(isLivingCardAsset(grown) && verifyLivingCard(grown).ok);
  assert.deepEqual(currentCreatureHistoryProjection(grown).growth.eventIds,eventIds);
  assert.equal(currentCreatureHistoryProjection(grown).xp,13);
  assert.equal(earnedGrowthIds(grown).length,513);
  const last=grown.manifest.history!.events.at(-1)!;
  assert.equal(last.effects[0]?.kind,"progress");
  const {applyEffects}=await import("../src/features/play/creature-history");
  const before=currentCreatureHistoryProjection(held);
  assert.throws(()=>applyEffects(before,last.effects),/growth_invalid/);
  assert.throws(()=>applyEffects(before,last.effects,{...last,evidence:{}}),/growth_invalid/);
  assert.deepEqual(applyEffects(before,last.effects,last),currentCreatureHistoryProjection(grown));
  assert.equal(earnedGrowthIds(grown, currentCreatureHistoryProjection(held), held.manifest.history!.events.length).length,512);
  assert.equal(grown.manifest.history?.events.at(-1)?.parentDigest,held.manifest.history?.headDigest);
  const replay = applyWildsInput({...reopened,pendingTravelGrowthEvents:moved.pendingTravelGrowthEvents},{type:"settle-pending-travel-growth"});
  assert.equal(replay.inventory[0]!.proof.digest,grown.proof.digest);
});

test("travel settling after Bond preserves the observation and extends the verified head once", async () => {
  const {verifyLivingCard} = await import("../src/features/play/living-card-proof");
  const {restorePlayState, serializePlayState} = await import("../src/features/play/game-state");
  const owner = "late_travel_keeper";
  const base = createOwnerBoundInitialPlayState(owner,"2026-08-11T10:00:00.000Z");
  const kaiUPulse = deriveKaiKlokMoment({occurredAt:"2026-08-11T10:05:00.000Z",authority:"local"}).uPulse;
  const moved = applyWildsInput({...base, player:{x:7.9,z:0}}, {type:"move", direction:"east", kaiUPulse});
  const pending = moved.pendingTravelGrowthEvents;
  assert.equal(pending.length,1);
  const bonded = applyWildsInput(moved,{type:"train",cardId:base.inventory[0]!.manifest.familyId, at:"2026-08-11T10:06:00.000Z"});
  const held = bonded.inventory[0]!;
  assert.ok(isLivingCardAsset(held));
  const head = held.manifest.history!.events.at(-1)!;
  assert.equal(head.source.mode,"training");
  assert.ok(head.kai.uPulse > kaiUPulse);
  const settled = applyWildsInput(bonded,{type:"settle-pending-travel-growth"});
  const reopened = restorePlayState(serializePlayState(settled),owner);
  const grown = reopened.inventory[0]!;
  assert.ok(isLivingCardAsset(grown) && verifyLivingCard(grown).ok);
  const event = grown.manifest.history!.events.at(-1)!;
  assert.equal(event.parentDigest,head.digest);
  assert.equal(event.kai.uPulse,head.kai.uPulse);
  assert.equal(event.occurredAt,pending[0]!.event.occurredAt);
  const effect = event.effects[0]!;
  assert.ok(effect.kind === "progress");
  assert.deepEqual(effect.growthEvents,[pending[0]!.event]);
  assert.equal(currentCreatureHistoryProjection(grown).xp,currentCreatureHistoryProjection(held).xp + 1);
  const replay = applyWildsInput({...reopened,pendingTravelGrowthEvents:pending},{type:"settle-pending-travel-growth"});
  assert.equal(replay.inventory[0]!.proof.digest,grown.proof.digest);
});
