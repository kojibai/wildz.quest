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
