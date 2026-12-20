import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import { POST } from "../app/api/wilds/rift/route";
import { pvpCardFromAsset } from "../src/features/play/multiplayer-card";
import { getWildsMultiplayerSnapshot, heartbeatWildsPresence } from "../src/features/play/multiplayer-ledger";
import { sealCollectedCard } from "../src/features/play/portable-card";
import { admitLegacyCard } from "../src/features/play/living-card-proof";
import { createInitialWildsExplorationAtlas, revealWildsExplorationAt } from "../src/features/play/wilds-exploration-atlas";
import { teleportMapRange } from "../src/features/play/wilds-teleport";

test("only the verified current teleport lead can cross into deep water", async t => {
  t.mock.method(globalThis,"fetch",async () => { throw Error("offline"); });
  const guestId = "shoreline-test";
  const playerId = "guest:" + guestId;
  const roomKey = "wilds:shoreline:0:0";
  let source = {x:6176,z:-34860};
  const deep = {x:6139,z:-34845};
  const shallow = {x:6117,z:-34857};
  const atlas = revealWildsExplorationAt(createInitialWildsExplorationAtlas(),source);
  const capturedAt = "2026-09-15T00:00:00.000Z";
  const companion = (formId:string) => admitLegacyCard(sealCollectedCard({
    formId,ownerReceizId:"keeper",encounterId:"pressure:0",capturedAt
  }),capturedAt);
  const walker = companion("hollowbloom-1");
  const swimmer = companion("onyxbeak-1");
  const flyer = companion("bramblebeak-1");
  function lead(card:typeof walker) {
    heartbeatWildsPresence({roomKey,playerId,practice:true,handle:"Explorer",style:"female",
      activeCard:pvpCardFromAsset(card),heading:0,...source});
  }
  const position = () => {
    const {x,z} = getWildsMultiplayerSnapshot(roomKey).players.find(p=>p.playerId===playerId)!;
    return {x,z};
  };
  function travel(card:typeof walker,destination:typeof deep) {
    return POST(new NextRequest("http://localhost/api/wilds/rift", {
      method:"POST",body:JSON.stringify({guestId,roomKey,card,source,destination,
        territory:teleportMapRange(atlas,destination),idempotencyKey:"teleport-test-0001",canSwim:true})
    }));
  }
  lead(flyer);
  assert.equal((await travel(flyer,shallow)).ok,false);
  lead(walker);
  assert.equal((await travel(swimmer,deep)).ok,false);
  assert.equal((await travel(walker,deep)).ok,false);
  assert.equal((await travel(walker,{x:1000,z:1000})).ok,false);
  assert.deepEqual(position(),source);
  assert.equal((await travel(walker,shallow)).ok,true);
  assert.deepEqual(position(),shallow);
  assert.equal((await (await travel(walker,shallow)).json()).idempotent,true);
  source = shallow;
  lead(swimmer);
  assert.equal((await travel(swimmer,deep)).ok,true);
  assert.deepEqual(position(),deep);
});

import { WILDZ_PROOF_SESSION_COOKIE, createWildzVaultProofSession, packWildzProofSession, wildzProofPrincipalId } from "../src/lib/receiz/wildz-proof-session";
import { roomKeyForPosition } from "../src/features/play/multiplayer-core";
import { applyWildsInput, initialPlayState } from "../src/features/play/game-state";
import { sampleWildsTerrainForMap } from "../src/features/play/wilds-map-terrain";

test("Emberdrift crosses Moonwater from a cold field room with a verified player and offline external reads", async t => {
  const previous = process.env.RECEIZ_OAUTH_STATE_SECRET;
  process.env.RECEIZ_OAUTH_STATE_SECRET = "local-wildz-teleport-test-only-secret-0001";
  t.after(()=>{
    if (previous===undefined) delete process.env.RECEIZ_OAUTH_STATE_SECRET;
    else process.env.RECEIZ_OAUTH_STATE_SECRET=previous;
  });
  t.mock.method(globalThis,"fetch",async () => {throw Error("offline");});
  const session = createWildzVaultProofSession({actorId:"keeper",profileHandle:"keeper.receiz.id",
    proofBasisSha256:"a".repeat(64),byteDigestSha256:"b".repeat(64)});
  const playerId=wildzProofPrincipalId(session);
  const source = {x:5944,z:-38576}, destination = {x:5981,z:-38515};
  const roomKey = roomKeyForPosition("platform",source);
  const atlas = revealWildsExplorationAt(createInitialWildsExplorationAtlas(),source);
  const capturedAt = "2026-09-15T00:00:00.000Z";
  const card = admitLegacyCard(sealCollectedCard({formId:"emberdrift-1",ownerReceizId:session.profileHandle,
    encounterId:"moonwater",capturedAt}),capturedAt);
  const post = (room=roomKey) => POST(new NextRequest("http://localhost/api/wilds/rift",{
    method:"POST",headers:{cookie:WILDZ_PROOF_SESSION_COOKIE+"="+packWildzProofSession(session)},
    body:JSON.stringify({roomKey:room,style:"female",source,destination,card,
      territory:teleportMapRange(atlas,destination),idempotencyKey:"rift:moonwater-0001"})
  }));
  const self=()=>getWildsMultiplayerSnapshot(roomKey).players.find(p=>p.playerId===playerId);
  assert.equal(self(),undefined);
  assert.equal((await post("wilds:platform:0:0")).ok,false);
  const response=await post();
  const result=await response.json();
  assert.ok(response.ok,result.error);
  assert.equal(result.grant.playerId,playerId);
  assert.deepEqual({x:self()?.x,z:self()?.z},destination);
  const moved=applyWildsInput({...initialPlayState,player:source,explorationAtlas:atlas},
    {type:"apply-rift-grant",grant:result.grant,playerId});
  assert.deepEqual(moved.player,destination);
  assert.equal(moved.siteSpace.position.y,sampleWildsTerrainForMap(destination.x,destination.z).elevation);
  assert.equal((await (await post()).json()).idempotent,true);
});
