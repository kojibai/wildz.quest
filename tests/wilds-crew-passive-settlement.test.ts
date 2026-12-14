import assert from "node:assert/strict";
import { it } from "node:test";
import { applyWildsInput, initialPlayState, type PlayState } from "../src/features/play/game-state";
import { admitLegacyCard, currentRevision } from "../src/features/play/living-card-proof";
import { sealCollectedCard } from "../src/features/play/portable-card";
import { settleWildsCrewCheckpointSlice, isWildsCrewPhysicallyActive, settleWildsCrewPendingGrowth } from "../src/features/play/wilds-crew-passive-settlement";
import { createReceizIdIdentity } from "@receiz/sdk";
import { recordWildzUploadOwnershipClaims } from "../src/lib/receiz/wildz-upload-ownership";
import { admitWildzUploadClaimCrewCustody } from "../src/lib/receiz/wildz-artifact-codec";
import { createMemoryWildzContinuityDatabase } from "./support/memory-wildz-continuity-database";
function queuedTravel():PlayState {
 const at="2026-07-13T11:00:00.000Z";
 const card=admitLegacyCard(sealCollectedCard({formId:"mintcub-1",ownerReceizId:"travel_player",encounterId:"crew-physical-trip",capturedAt:at}),at);
 return applyWildsInput({...structuredClone(initialPlayState),inventory:[card],selectedAssetId:card.id,selectedCardId:card.manifest.familyId,livingProgress:{[card.id]:currentRevision(card).growth},player:{x:7.9,z:0}},{type:"move",direction:"east"});
}
it("retains exact trip proof and queued growth until physical trip finishes",()=>{
 const state=queuedTravel(),card=state.inventory[0]!;
 assert.equal(state.pendingTravelGrowthEvents.length,1);
 const trips=new Map([[card.id,{owner:"travel_player",proofDigest:card.proof.digest}]]);
 const during=settleWildsCrewPendingGrowth(state,"travel_player",trips);
 assert.equal(during,state);
 assert.equal(during.adventureConditions,state.adventureConditions);
 trips.clear();
 const after=settleWildsCrewPendingGrowth(during,"travel_player",trips);
 assert.equal(after.pendingTravelGrowthEvents.length,0);
 assert.notEqual(after.inventory[0]!.proof.digest,card.proof.digest);
 assert.equal(after.livingProgress[card.id]!.paths.bond,state.livingProgress[card.id]!.paths.bond+1);
});
it("does not let stale owner or proof suppress passive work",()=>{
 const state=queuedTravel(),card=state.inventory[0]!;
 const trips=new Map([[card.id,{owner:"travel_player",proofDigest:card.proof.digest}]]);
 assert.equal(isWildsCrewPhysicallyActive(card,"other_player",trips),false);
 trips.set(card.id,{owner:"travel_player",proofDigest:"old-proof"});
 assert.equal(isWildsCrewPhysicallyActive(card,"travel_player",trips),false);
 assert.equal(settleWildsCrewPendingGrowth(state,"travel_player",trips).pendingTravelGrowthEvents.length,0);
});
it("holds an imported creature's exact travel head under the signed upload custody", async () => {
 const state=queuedTravel(),card=state.inventory[0]!;
 const identity=await createReceizIdIdentity({username:"new_keeper",displayName:"Keeper"});
 const session={ keyId: identity.keyFile.keyId, actorId:"new_keeper", localAuthority:"verified" as const, remoteStatus:"offline" as const };
 const claims=await recordWildzUploadOwnershipClaims({ database:createMemoryWildzContinuityDatabase(), session, keyFile:identity.keyFile, assets:[card],
  sourceBytes:new Uint8Array([1]), attemptId:"offline-trip-upload",kaiUPulse:"123000001",uploadedAt:"2026-10-12T12:00:00.000Z" });
 const custody=await admitWildzUploadClaimCrewCustody({session,cards:[card],claims});
 const trips=new Map([[card.id,{owner:session.actorId,proofDigest:card.proof.digest}]]);
 assert.equal(isWildsCrewPhysicallyActive(card,session.actorId,trips,custody),true);
 assert.equal(isWildsCrewPhysicallyActive(card,session.actorId,trips,{owner:session.actorId}),false);
 assert.equal(settleWildsCrewPendingGrowth(state,session.actorId,trips,1,custody),state);
 trips.clear();
 assert.equal(settleWildsCrewPendingGrowth(state,session.actorId,trips,1,custody).pendingTravelGrowthEvents.length,0);
 assert.equal(card.manifest.ownerReceizId,"travel_player");
});
it("bounded settlement skips protected events without discarding or reordering them",()=>{
 const state=queuedTravel(),card=state.inventory[0]!,pending=state.pendingTravelGrowthEvents[0]!;
 const other={...pending,assetId:"removed-card"};
 const queued={...state,pendingTravelGrowthEvents:[pending,other,pending,other]};
 const trips=new Map([[card.id,{owner:"travel_player",proofDigest:card.proof.digest}]]);
 const result=settleWildsCrewPendingGrowth(queued,"travel_player",trips,1);
 assert.deepEqual(result.pendingTravelGrowthEvents,[pending,pending,other]);
 assert.equal(result.inventory,state.inventory);
});

it("does not scan dormant cards when no travel growth is queued", () => {
  const state = { ...initialPlayState, pendingTravelGrowthEvents: [],
    get inventory(): PlayState["inventory"] { throw new Error("unexpected inventory read"); } };
  assert.equal(settleWildsCrewPendingGrowth(state, "owner", new Map(), 1), state);
});

it("hidden travel yields between slices and preserves the exact uninterrupted proof chain", () => {
  const state = queuedTravel(), owner = "travel_player", trips = new Map();
  const first = state.pendingTravelGrowthEvents[0]!;
  state.pendingTravelGrowthEvents = Array.from({length: 13}, (_, i) => ({
    ...first, event: {...first.event, eventId: `active_travel:${first.assetId}:4:${i}`}
  }));
  const full = settleWildsCrewPendingGrowth(state, owner, trips);
  let next = settleWildsCrewCheckpointSlice(state, owner, trips, 1);
  assert.equal(next.pendingTravelGrowthEvents.length, 12);
  for (const remaining of [8, 4, 0]) {
    next = settleWildsCrewCheckpointSlice(next, owner, trips, Infinity);
    assert.equal(next.pendingTravelGrowthEvents.length, remaining);
  }
  assert.deepEqual(next.inventory, full.inventory);
  assert.deepEqual(next.livingProgress, full.livingProgress);
});
