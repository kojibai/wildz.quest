import {livePeers} from "../src/features/play/wilds-live-continuity";
import {test} from "node:test";
import assert from "node:assert/strict";
import { sealCollectedCard } from "../src/features/play/portable-card";
import { projectCardKaiAppearance } from "../src/features/play/card-kai-appearance";
import { buildWildsMultiplayerHeartbeatBody, sameWildsMultiplayerPresence } from "../src/features/play/use-wilds-multiplayer";
import { authorizeWildsMultiplayerHeartbeatCard, walkingPartyForHeartbeat } from "../src/lib/receiz/wilds-multiplayer-server";
import { getWildsAtlasPresence, heartbeatWildsPresence, restoreWildsMultiplayerRoom } from "../src/features/play/multiplayer-ledger";

const capturedAt = "2026-09-13T12:00:00.000Z";
const actor = {playerId:"party:alice", handle:"alice", receizActorId:"alice", practice:false};
const cards = ["voltray-1","mintcub-1","ledgerfox-1"].map((formId,i)=>sealCollectedCard({
  formId, capturedAt, ownerReceizId:actor.handle, encounterId:"walk"+i
}));
const input = {guestId:"test-guest-1", style:"female" as const, roomKey:"wilds:platform:0:0",
  x:0,z:0,heading:0,card:cards[0]!,cardAdmission:null,supportCards:cards.slice(1)};

test("the nearby party is derived from each sealed card and survives compact movement, restore and stationary changes",()=>{
  const activeCard = authorizeWildsMultiplayerHeartbeatCard(actor,input.card);
  const body = buildWildsMultiplayerHeartbeatBody(input,false);
  const walkingParty = walkingPartyForHeartbeat(actor, activeCard, {...body,walkingParty:["invented"]});
  assert.deepEqual(walkingParty.map(m=>m.look.fingerprint),cards.map(c=>projectCardKaiAppearance(c).fingerprint));
  assert.doesNotMatch(JSON.stringify(walkingParty),/invented|manifest|ownerReceizId|history|birthProfile/);
  const compact = buildWildsMultiplayerHeartbeatBody(input,true);
  assert.doesNotMatch(JSON.stringify(compact),/manifest|cardAdmission/);
  assert.deepEqual(walkingPartyForHeartbeat(actor,activeCard,compact),walkingParty);
  const {self,snapshot}=heartbeatWildsPresence({...actor,roomKey:input.roomKey,style:input.style,
    activeCard,walkingParty,x:0,z:0,heading:0,now:capturedAt});
  restoreWildsMultiplayerRoom(structuredClone(snapshot));
  const view=(x:number)=>getWildsAtlasPresence({field:true,actorId:"viewer",center:{x,z:0},now:Date.parse(capturedAt)});
  assert.deepEqual(view(1).players[0]?.walkingParty,walkingParty);
  assert.equal(view(40).players[0]?.walkingParty,undefined);
  const near=view(1).players, far=view(40).players, now=Date.parse(capturedAt);
  assert.deepEqual(livePeers(near,far,now)[0]?.walkingParty,walkingParty);
  assert.deepEqual(livePeers(far,near,now)[0]?.walkingParty,walkingParty);
  assert.deepEqual(livePeers(near,[{...self,walkingParty:[]}],now)[0]?.walkingParty,[]);
  assert.equal(livePeers(near,[{...far[0]!,lastSeenAt:new Date(now+1).toISOString()}],now+1)[0]?.walkingParty,undefined);
  const next=walkingPartyForHeartbeat(actor,activeCard,{...compact,support:compact.support!.slice().reverse()});
  assert.equal(sameWildsMultiplayerPresence([self],[{...self,walkingParty:next}]),false);
  const swapped=buildWildsMultiplayerHeartbeatBody({...input,admitted:card=>card!==input.card},true);
  assert.ok("card" in swapped && swapped.support?.every(item=>item && "cardRef" in item));
});

test("an expedition, bad support or duplicate does not produce a phantom follower",()=>{
  const lead=authorizeWildsMultiplayerHeartbeatCard(actor,input.card);
  const away=buildWildsMultiplayerHeartbeatBody({...input,readWalkingPose:id=>id===cards[2]!.id ? {dx:1,dz:2} : null},false);
  assert.deepEqual(walkingPartyForHeartbeat(actor,lead,away).map(m=>m.assetId),[cards[2]!.id]);
  const tampered=structuredClone(cards[1]!);
  tampered.manifest.stats.power++;
  assert.deepEqual(walkingPartyForHeartbeat(actor,lead,{support:[{card:tampered},{card:input.card}]}).map(m=>m.assetId),[lead.assetId]);
});
