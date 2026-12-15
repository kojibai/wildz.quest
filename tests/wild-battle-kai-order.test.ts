import assert from "node:assert/strict";
import test from "node:test";
import { advanceWildsCapturePresentation, applyWildsInput, createOwnerBoundInitialPlayState, restorePlayState, serializePlayState } from "../src/features/play/game-state";
import { nearbyHiddenHotspots } from "../src/features/play/hidden-hotspots";
import { admitWildsForwardPosition, capturePresentationId, createCaptureDismissal } from "../src/features/play/wilds-play-state-source";
import { deriveKaiKlokMoment, deriveKaiKlokMomentFromUPulse, kaiUPulseToISOString } from "../src/features/play/kai-klok-moment";
import { isLivingCardAsset } from "../src/features/play/living-card-types";
import { appendLivingCardHistory, currentCreatureHistoryProjection, currentRevision } from "../src/features/play/living-card-proof";
import { verifyAnyWildsCard } from "../src/features/play/portable-card";
import { readWildzRuntimeCheckpoint, writeWildzPendingInventoryCheckpoint, writeWildzRuntimeCheckpoint } from "../src/features/play/wildz-runtime-checkpoint";

function captureReadyState() {
  const owner = "kai-capture-order";
  let state = createOwnerBoundInitialPlayState(owner, "2026-08-21T14:00:00.000Z");
  let uPulse = deriveKaiKlokMoment({ occurredAt: "2026-08-21T15:00:00.000Z", authority: "local" }).uPulse + 1;
  while (deriveKaiKlokMoment({ occurredAt: kaiUPulseToISOString(uPulse), authority: "local" }).uPulse >= uPulse) uPulse++;
  const hotspot = nearbyHiddenHotspots(state.player).find(candidate => candidate.requiredCapability === null)!;
  assert.ok(hotspot);
  state = applyWildsInput({ ...state, player: { ...hotspot.position } }, {
    type: "search-point", x: hotspot.position.x, z: hotspot.position.z,
    searchedAt: kaiUPulseToISOString(uPulse), ownerReceizId: owner, kaiUPulse: uPulse,
    verticalWorldY: hotspot.worldY
  });
  assert.equal(state.encounter.phase, "battle_intro");
  const selected = state.inventory.find(card => card.id === state.selectedAssetId)!;
  assert.ok(isLivingCardAsset(selected));
  const moment = deriveKaiKlokMomentFromUPulse({ uPulse, authority: "local" });
  const { pulse, beat, stepIndex, weekday, chakra, coordinate } = moment;
  const leader = appendLivingCardHistory({ asset: selected, event: {
    eventId: "prior-exact-gameplay", rulesetVersion: "wildz.gameplay.v4-alpha",
    occurredAt: kaiUPulseToISOString(uPulse), kai: { uPulse, pulse, beat, stepIndex, weekday, chakra, coordinate },
    source: { mode: "world", activityId: "prior-exact-gameplay", actorId: owner, authority: "local" },
    evidence: {}, effects: [{ kind: "legacy-checkpoint", projection: currentCreatureHistoryProjection(selected) }]
  } });
  state = { ...state, inventory: state.inventory.map(card => card.id === leader.id ? leader : card) };
  assert.equal(leader.manifest.history?.events.at(-1)?.kai.uPulse, uPulse);
  state = applyWildsInput(state, { type: "start-battle", at: kaiUPulseToISOString(uPulse), kaiUPulse: uPulse });
  assert.ok(state.battle);
  assert.ok(state.encounter.phase !== "idle");
  return { state: { ...state, encounter: { ...state.encounter, phase: "capture_ready" as const }, battle: {
    ...state.battle, phase: "capture_ready" as const,
    player: { ...state.battle.player, hp: Math.floor(state.battle.player.maxHp / 2), hpRatio: .5 },
    wild: { ...state.battle.wild, hp: 1, hpRatio: .01 }
  } }, uPulse, leaderId: leader.id };
}

test("capture retains exact Kai order through vitality settlement, reveal, replay and restore", () => {
  const { state, uPulse, leaderId } = captureReadyState();
  const captured = applyWildsInput(state, { type: "battle-action", action: { type: "capture" }, kaiUPulse: uPulse });
  assert.equal(captured.encounter.phase, "capsule");
  const fighter = captured.inventory.find(card => card.id === leaderId)!;
  assert.ok(isLivingCardAsset(fighter));
  assert.equal(fighter.manifest.history?.events.at(-1)?.kai.uPulse, uPulse);
  assert.equal(currentRevision(fighter).kaiPulse, String(uPulse));
  assert.equal(verifyAnyWildsCard(fighter).ok, true);
  const sealed = applyWildsInput(captured, { type: "advance-encounter", at: kaiUPulseToISOString(uPulse + 100000), kaiUPulse: uPulse + 100000 });
  assert.equal(sealed.encounter.phase, "sealed");
  assert.match(sealed.lastEvent, /was captured and sealed as one portable card/);
  assert.equal(sealed.inventory.length, state.inventory.length + 1);
  const revealed = applyWildsInput(sealed, { type: "advance-encounter", at: kaiUPulseToISOString(uPulse + 200000), kaiUPulse: uPulse + 200000 });
  assert.equal(revealed.encounter.phase, "revealed");
  assert.match(revealed.lastEvent, /Capture complete/);
  const replay = applyWildsInput(revealed, { type: "battle-action", action: { type: "capture" }, kaiUPulse: uPulse + 200000 });
  assert.equal(replay.inventory.length, revealed.inventory.length);
  const restored = restorePlayState(serializePlayState(revealed));
  assert.equal(restored.encounter.phase, "revealed");
  assert.equal(restored.inventory.length, revealed.inventory.length);
  for (const card of restored.inventory) assert.equal(verifyAnyWildsCard(card).ok, true);
});

test("capture still rejects an actually regressing Kai event", () => {
  const { state, uPulse } = captureReadyState();
  assert.throws(() => applyWildsInput(state, { type: "battle-action", action: { type: "capture" }, kaiUPulse: uPulse - 100000 }), /creature_history_kai_regression/);
});

test("the sealed checkpoint reopens exact capture and fighter history before the batched Vault write", () => {
  const { state, uPulse, leaderId } = captureReadyState();
  const scope = { keyId: "capture-checkpoint", actorId: "kai-capture-order" };
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); }
  };
  const captured = applyWildsInput(state, { type: "battle-action", action: { type: "capture" }, kaiUPulse: uPulse });
  const sealed = applyWildsInput(captured, { type: "advance-encounter", at: kaiUPulseToISOString(uPulse), kaiUPulse: uPulse });
  assert.equal(sealed.encounter.phase, "sealed");
  writeWildzPendingInventoryCheckpoint(storage, { ...scope, playState: sealed, previousInventory: state.inventory });
  writeWildzRuntimeCheckpoint(storage, { ...scope, playState: sealed });

  const baseline = restorePlayState(serializePlayState(state), scope.actorId);
  const reopened = readWildzRuntimeCheckpoint(storage, { ...scope, playState: baseline });
  assert.equal(reopened.encounter.phase, "revealed");
  assert.deepEqual(reopened.inventory, sealed.inventory);
  const restoredFighter = reopened.inventory.find(card => card.id === leaderId)!;
  assert.ok(isLivingCardAsset(restoredFighter));
  assert.equal(restoredFighter.manifest.history?.events.at(-1)?.kai.uPulse, uPulse);
  const replayed = applyWildsInput(reopened, { type: "battle-action", action: { type: "capture" }, kaiUPulse: uPulse });
  assert.equal(replayed, reopened);
});

test("camp recovery preserves the exact gameplay pulse after capture damage", () => {
  const { state, uPulse, leaderId } = captureReadyState();
  const captured = applyWildsInput(state, { type: "battle-action", action: { type: "capture" }, kaiUPulse: uPulse });
  const prior = captured.inventory.find(card => card.id === leaderId)!;
  assert.ok(isLivingCardAsset(prior));
  const camp = applyWildsInput(captured, { type: "rest", kaiUPulse: uPulse });
  const recoveryPulse=uPulse+64_000_000;
  const rested=applyWildsInput(camp,{type:"energy-tick",kaiUPulse:recoveryPulse});
  const healed = rested.inventory.find(card => card.id === leaderId)!;
  assert.ok(isLivingCardAsset(healed));
  assert.ok(currentRevision(healed).growth.life!.vitality > currentRevision(prior).growth.life!.vitality);
  assert.equal(healed.manifest.history?.events.at(-1)?.kai.uPulse, recoveryPulse);
  assert.equal(currentRevision(healed).kaiPulse, String(recoveryPulse));
  assert.equal(verifyAnyWildsCard(healed).ok, true);
});

test("wild battle retirement preserves the exact gameplay pulse", () => {
  const { state, uPulse, leaderId } = captureReadyState();
  const vulnerable = { ...state, battle: { ...state.battle, player: { ...state.battle.player, hp: 1, hpRatio: .001 } } };
  const defeated = applyWildsInput(vulnerable, { type: "battle-action", action: { type: "guard" }, kaiUPulse: uPulse });
  assert.equal(defeated.battle?.phase, "defeated");
  const retired = defeated.inventory.find(card => card.id === leaderId)!;
  assert.ok(isLivingCardAsset(retired));
  assert.equal(currentRevision(retired).growth.life?.retired, true);
  assert.equal(retired.manifest.history?.events.at(-1)?.kai.uPulse, uPulse);
  assert.equal(currentRevision(retired).kaiPulse, String(uPulse));
  assert.equal(verifyAnyWildsCard(retired).ok, true);
});

test("a stale movement read cannot consume a capture journal before the matching head, including a committed fighter prefix", () => {
  const { state, uPulse } = captureReadyState();
  const scope = { keyId: "capture-checkpoint", actorId: "kai-capture-order" };
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); }
  };
  const capsule = applyWildsInput(state, { type: "battle-action", action: { type: "capture" }, kaiUPulse: uPulse });
  const sealed = advanceWildsCapturePresentation(capsule, uPulse);
  assert.equal(sealed.encounter.phase, "sealed");
  writeWildzPendingInventoryCheckpoint(storage, {...scope, previousInventory: state.inventory, playState: capsule});
  writeWildzPendingInventoryCheckpoint(storage, {...scope, previousInventory: capsule.inventory, playState: sealed});
  writeWildzRuntimeCheckpoint(storage, {...scope, playState: capsule});
  readWildzRuntimeCheckpoint(storage, {...scope, playState: state});
  writeWildzRuntimeCheckpoint(storage, {...scope, playState: sealed});
  for (const base of [state, capsule]) {
    const restored = readWildzRuntimeCheckpoint(storage, {...scope, playState: base});
    assert.equal(restored.encounter.phase, "revealed");
    assert.deepEqual(restored.inventory, sealed.inventory);
    assert.equal(restored.selectedAssetId, sealed.selectedAssetId);
    assert.equal(advanceWildsCapturePresentation(restored,uPulse), restored);
  }
});

test("a recovered overlay releases an absent reward without inventing custody, paying twice or reopening battle", () => {
  const {state,uPulse} = captureReadyState();
  const capsule = applyWildsInput(state,{type:"battle-action",action:{type:"capture"},kaiUPulse:uPulse});
  const sealed = advanceWildsCapturePresentation(capsule,uPulse);
  const revealed = advanceWildsCapturePresentation(sealed,uPulse);
  assert.equal(revealed.encounter.phase, "revealed");
  for (const original of [sealed, revealed]) {
    const missing = {...original, inventory: state.inventory, selectedAssetId: state.selectedAssetId};
    const recovered = advanceWildsCapturePresentation(missing,uPulse);
    assert.equal(recovered.encounter.phase, "idle");
    assert.equal(recovered.battle,null);
    assert.equal(recovered.inventory, state.inventory);
    assert.equal(recovered.beans, sealed.beans);
    assert.deepEqual(recovered.capturedHotspotIds, sealed.capturedHotspotIds);
    assert.equal(advanceWildsCapturePresentation(recovered,uPulse),recovered);
  }
});

test("an incomplete capsule or a replay after transfer cannot lock controls or recreate the discovery", () => {
  const {state,uPulse} = captureReadyState();
  const capsule = applyWildsInput(state,{type:"battle-action",action:{type:"capture"},kaiUPulse:uPulse});
  assert.ok(capsule.encounter.phase === "capsule" && capsule.encounter.hotspotId);
  for (const damaged of [
    {...capsule,encounter:{...capsule.encounter,cover:undefined}},
    {...capsule,capturedHotspotIds:[...capsule.capturedHotspotIds, capsule.encounter.hotspotId]}
  ]) {
    const recovered = advanceWildsCapturePresentation(damaged,uPulse);
    assert.equal(recovered.encounter.phase,"idle");
    assert.equal(recovered.inventory,capsule.inventory);
    assert.equal(recovered.beans,capsule.beans);
    assert.equal(recovered.battle,null);
  }
});

test("a stale movement checkpoint at the same pulse cannot replay a dismissed card", () => {
  const {state,uPulse} = captureReadyState();
  const capsule = applyWildsInput(state,{type:"battle-action",action:{type:"capture"},kaiUPulse:uPulse});
  const sealed = advanceWildsCapturePresentation(capsule,uPulse);
  const revealed = advanceWildsCapturePresentation(sealed,uPulse);
  const closed = applyWildsInput(revealed, {type:"dismiss-reveal"});
  for (const echo of [sealed, revealed]) {
    const view = admitWildsForwardPosition(echo, closed);
    assert.equal(view.encounter.phase, "idle");
    assert.equal(view.inventory, echo.inventory);
    const fresh = admitWildsForwardPosition(echo, {...closed,inventory:state.inventory});
    assert.equal(fresh.encounter.phase,echo.encounter.phase);
  }
  const scope = {keyId:"same-owner",actorId:"kai-capture-order"};
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); }
  };
  const player = {x:5,z:6};
  writeWildzRuntimeCheckpoint(storage,{...scope,playState:{...revealed,player}});
  const reopened = readWildzRuntimeCheckpoint(storage,{...scope,playState:closed});
  assert.equal(reopened.encounter.phase,"idle");
  assert.equal(reopened.battle,null);
  assert.equal(reopened.inventory,closed.inventory);
  assert.deepEqual(reopened.player,player);
  // An earlier movement checkpoint can predate the fighter's new history.
  // Its old root cannot reopen the same exact discovery in the held Vault.
  writeWildzRuntimeCheckpoint(storage,{...scope,playState:{...revealed,player,inventory:[...state.inventory, sealed.inventory.at(-1)!]}});
  const advanced = readWildzRuntimeCheckpoint(storage,{...scope,playState:closed});
  assert.equal(advanced.encounter.phase,"idle");
  assert.equal(advanced.inventory,closed.inventory);
  assert.deepEqual(advanced.player,player);
  assert.equal(readWildzRuntimeCheckpoint(storage,{...scope,playState:sealed}).encounter.phase,"revealed");
});

test("a closed discovery stays closed across reload and storage failure without suppressing the next capture", () => {
  const { state, uPulse } = captureReadyState();
  const capsule = applyWildsInput(state, { type: "battle-action", action: { type: "capture" }, kaiUPulse: uPulse });
  const sealed = advanceWildsCapturePresentation(capsule, uPulse);
  const { encounter } = advanceWildsCapturePresentation(sealed, uPulse);
  assert.ok(encounter.phase === "revealed");
  const id = capturePresentationId("keeper", encounter);
  assert.ok(id);
  const values = new Map<string, string>();
  const storage = () => ({ getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); } });
  createCaptureDismissal(storage).remember(id);
  const reopened = createCaptureDismissal(storage);
  assert.equal(reopened.matches(id), true);
  assert.equal(reopened.matches(capturePresentationId("other", encounter)), false);
  assert.equal(reopened.matches(capturePresentationId("keeper", { ...encounter, searchedAt: "2026-12-15T00:00:00Z" })), false);
  assert.equal(reopened.matches(capturePresentationId("keeper", capsule.encounter)), false);
  assert.equal(reopened.matches(capturePresentationId("keeper", sealed.encounter)), false);
  const unavailable = createCaptureDismissal(() => { throw Error("quota"); });
  assert.equal(unavailable.matches(id), false);
  unavailable.remember(id);
  assert.equal(unavailable.matches(id), true);
});
