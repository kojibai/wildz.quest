import { test } from "node:test";
import assert from "node:assert/strict";
import { sealCollectedCard, verifyAnyWildsCard } from "../src/features/play/portable-card";
import { pvpCardFromAsset } from "../src/features/play/multiplayer-card";
import { projectCardKaiAppearance } from "../src/features/play/card-kai-appearance";
import { createPvpBattle, submitPvpIntent, concedeFriendlyDuel } from "../src/features/play/pvp-battle-engine";
import { admitWildsMultiplayerRoom, getWildsMultiplayerSnapshot, restoreWildsMultiplayerRoom, submitWildsBattleIntent } from "../src/features/play/multiplayer-ledger";
import { advanceRoom, livePeers, peerTravelFraction, receiveLiveRoom } from "../src/features/play/wilds-live-continuity";
import { createFriendlyChallenge } from "../src/features/play/multiplayer-challenge";
import { duelStage, duelReaction, projectFieldDuel } from "../src/features/play/wilds-duel";
import { presenceCatchUpMs, validatePresenceMove, WILDS_PRESENCE_TTL_MS } from "../src/features/play/multiplayer-core";

const now = "2026-09-13T12:00:00.000Z";
const roomKey = "invite:cabbb10000000000";
function fighter(playerId: string, formId: string) {
  const asset = sealCollectedCard({ formId, ownerReceizId:playerId, encounterId:"duel-"+playerId,capturedAt:now });
  const card = pvpCardFromAsset(asset);
  const look = {...projectCardKaiAppearance(asset), formId, proofDigest:card.proofDigest};
  return {asset, card, playerId, look};
}
const a = fighter("explorer1","mintcub-1"), b = fighter("explorer2","voltray-1");
const challenge = {...createFriendlyChallenge({id:"duel", roomKey, challengerId:a.playerId, opponentId:b.playerId,
  challengerCard:a.card, offeredAt:now}), challengerLook:a.look, opponentLook:b.look, opponentCard:b.card, state:"active" as const};
const ready = createPvpBattle({challengeId:challenge.id, playerA:a, playerB:b, acceptedAt:now});
const waiting = submitPvpIntent(ready,a.playerId,{type:"ability",slot:1},"a1");
const resolved = submitPvpIntent(waiting,b.playerId,{type:"ability",slot:0},"b1");

test("field actors use the accepted look from each seat and only present resolved strikes", () => {
  assert.equal(projectFieldDuel({battle:waiting,selfId:a.playerId,challenge}).strikes.length,0);
  const left = projectFieldDuel({battle:resolved,selfId:a.playerId,challenge});
  const right = projectFieldDuel({battle:resolved,selfId:b.playerId,challenge});
  assert.deepEqual(left.wild,right.player);
  assert.deepEqual(left.player,right.wild);
  assert.deepEqual(left.slots,{player:1,wild:0});
  assert.equal(left.player.look?.fingerprint,a.look.fingerprint);
  assert.equal(right.player.look?.fingerprint,b.look.fingerprint);
  assert.deepEqual(left.strikes,resolved.transcript[0]!.actions.map(action=>action.playerId===a.playerId?"player":"wild"));
  assert.equal(projectFieldDuel({battle:ready,selfId:a.playerId,challenge:{...challenge,challengerLook:b.look}}).player.look,undefined);
  assert.equal(duelReaction(ready,a.playerId)?.text,duelReaction(waiting,a.playerId)?.text);
});

test("guard, damage and knockout reflect the real transcript and leave both cards intact",()=>{
  const before = JSON.stringify([a.asset,b.asset]);
  let battle = submitPvpIntent(submitPvpIntent(ready,a.playerId,{type:"guard"},"a"),b.playerId,{type:"guard"},"b");
  const scene = projectFieldDuel({battle,selfId:a.playerId,challenge});
  assert.deepEqual(scene.guards,{player:true,wild:true});
  assert.equal(scene.strikes.length,0);
  assert.equal(duelReaction(battle,a.playerId),null);
  for(let i=0; i<25 && battle.phase==="active"; i++) {
    battle = submitPvpIntent(battle,a.playerId,{type:"ability",slot:0},"aa"+i);
    battle = submitPvpIntent(battle,b.playerId,{type:"ability",slot:1},"bb"+i);
  }
  assert.equal(battle.resultReason,"knockout");
  for(const id of battle.playerOrder) {
    const {player} = projectFieldDuel({battle,selfId:id,challenge});
    assert.equal(player.actor.hp===0,id!==battle.winnerId);
    assert.equal(duelReaction(battle,id)?.tone,id===battle.winnerId?"joy":"soft");
  }
  assert.equal(JSON.stringify([a.asset,b.asset]),before);
  assert.ok(verifyAnyWildsCard(a.asset).ok && verifyAnyWildsCard(b.asset).ok);
});

test("room refresh, late packets, reopening and acknowledgement never undo the final turn",()=>{
  const base = getWildsMultiplayerSnapshot(roomKey,now);
  const start = {...base,revision:5,battles:[waiting]};
  const live = {...base,revision:6,battles:[resolved]};
  const done = {...base,revision:7,battles:[concedeFriendlyDuel(resolved,b.playerId,"exit")]};
  for(const id of ready.playerOrder) {
    assert.equal(advanceRoom(live,start,roomKey,id),live);
    assert.equal(advanceRoom(live,{...start,revision:80},roomKey,id),live);
    assert.equal(advanceRoom(live,{...base,revision:81},roomKey,id),live);
    assert.equal(advanceRoom(start,live,"other",id),start);
    const finished = receiveLiveRoom({snapshot:start,result:null},done,roomKey,id);
    assert.equal(finished.result?.winnerId,a.playerId);
    assert.equal(advanceRoom(done,{...live,revision:90},roomKey,id),done);
    assert.equal(receiveLiveRoom({snapshot:null,result:null},done,roomKey,id).result,null);
    assert.equal(receiveLiveRoom({snapshot:done,result:null},{...done,revision:8},roomKey,id).result,null);
  }
});

test("a long-running duel survives a full history window, stale input and a cold room restore",()=>{
  const base = getWildsMultiplayerSnapshot(roomKey,now);
  const history = Array.from({length:25},(_,i)=>concedeFriendlyDuel({...ready,id:"other"+i},b.playerId,"x"+i));
  restoreWildsMultiplayerRoom({...base,battles:[resolved,...history],challenges:[challenge,
    ...history.map(battle=>({...challenge,id:battle.id,state:"settled" as const}))]});
  const restored = getWildsMultiplayerSnapshot(roomKey,now);
  const stale = {...restored, revision:restored.revision+20, battles:history};
  assert.ok(admitWildsMultiplayerRoom(stale).battles.some(b=>b.id===ready.id));
  assert.ok(restored.battles.some(b=>b.id===ready.id));
  assert.ok(restored.challenges.some(c=>c.id===challenge.id));
  const input={roomKey,actorId:b.playerId,battleId:ready.id,intentId:"late",now};
  assert.throws(()=>submitWildsBattleIntent({...input,expectedTurn:1,intent:{type:"guard"}}),/turn_conflict/);
  const {snapshot,battle}=submitWildsBattleIntent({...input,expectedTurn:2,intent:{type:"concede"}});
  assert.equal(snapshot.battles.at(-1),battle);
  assert.equal(snapshot.challenges.at(-1)?.id,challenge.id);
  assert.equal(battle.players[a.playerId]?.hp,resolved.players[a.playerId]?.hp);
  assert.equal(battle.winnerId,a.playerId);
  assert.throws(()=>submitWildsBattleIntent({...input,expectedTurn:2,intent:{type:"concede"}}),/not_active/);
});

test("empty and stale atlas samples preserve motion only through the original presence lease",()=>{
  const peer = {playerId:a.playerId,handle:"one",x:2,z:3,heading:0,lastSeenAt:now,practice:false,
    activeCard:a.card,style:"female" as const,status:"available" as const};
  const at = Date.parse(now);
  assert.deepEqual(livePeers([peer],[],at+500),[peer]);
  assert.deepEqual(livePeers([peer],[{...peer,x:1,lastSeenAt:new Date(at-5).toISOString()}],at),[peer]);
  assert.deepEqual(livePeers([peer],[{...peer,status:"private"}],at),[]);
  assert.deepEqual(livePeers([peer],[],at+WILDS_PRESENCE_TTL_MS+1),[]);
});

test("10,000 frames of irregular peer updates never reverse, overshoot or drift after stopping",()=>{
  const step={stamp:now,remaining:0};
  let x=0, target=0, stamp=now;
  for(let frame=0;frame<10000;frame++) {
    if (frame<9900 && frame%22===0 && frame%132!==0) {
      stamp=new Date(Date.parse(now)+frame*1000/60).toISOString();
      target=frame/60;
    }
    const next=x+(target-x)*peerTravelFraction(step,stamp,frame%83===0?.048:1/60);
    assert.ok(next>=x && next<=target);
    x=next;
  }
  assert.equal(x,target);
});

test("battle camera avoids a ridge, nearby explorer and occupied fighter spot",()=>{
  const stage=duelStage({x:0,z:0},(x,z)=> z>1 ? 4 : 0,
    [{position:{x:-.84,z:0},radius:.24}], [{x:0,z:-2}]);
  assert.ok(Math.abs(Math.cos(stage.yaw))<.01);
  assert.equal(stage.leftY,stage.rightY);
});

test("a late acknowledgement coalesces motion without moving the local player or weakening speed checks",()=>{
  const prior = {x:13,z:8,at:now};
  const next = {x:17.32,z:8};
  const after = (ms:number) => ({...next, at:new Date(Date.parse(now)+ms).toISOString()});
  assert.equal(validatePresenceMove(prior, after(80)).ok,false);
  const wait = presenceCatchUpMs(prior,next,80);
  assert.equal(validatePresenceMove(prior,after(80+wait)).ok,true);
  assert.equal(presenceCatchUpMs(prior,next,80+wait),0);
  assert.equal(presenceCatchUpMs(prior,{x:14,z:8},0),0);
});

test("unrelated presence revisions cannot rewrite a terminal result or a prior turn on reconnect",()=>{
  const base = getWildsMultiplayerSnapshot(roomKey,now);
  const finished = concedeFriendlyDuel(resolved,b.playerId,"exit");
  const done = {...base,revision:100,battles:[finished]};
  for(const id of ready.playerOrder){
    for(const conflicting of [concedeFriendlyDuel(resolved,a.playerId,"exit"),
      {...finished,winnerId:b.playerId}, {...finished,resultReason:"draw" as const},
      {...finished,transcript:[{...finished.transcript[0]!,digest:"changed"}, finished.transcript[1]!]}]){
      const next = {...done,revision:101,battles:[conflicting]};
      assert.equal(advanceRoom(done,next,roomKey,id),done);
    }
    const next = {...structuredClone(done),revision:102};
    assert.equal(advanceRoom(done,next,roomKey,id),next);
    const rotated = {...next,revision:103,battles:[]};
    assert.equal(advanceRoom(next,rotated,roomKey,id),rotated);
  }
});

test("impact is synchronized by resolved damage across both seats and never previews a pending action",()=>{
  assert.deepEqual(projectFieldDuel({battle:waiting,selfId:a.playerId}).impact,{player:0,wild:0});
  let battle=resolved;
  for(let i=0;i<25;i++){
    const left = projectFieldDuel({battle,selfId:a.playerId});
    const right = projectFieldDuel({battle,selfId:b.playerId});
    assert.equal(left.impact.player,right.impact.wild);
    assert.equal(left.impact.wild,right.impact.player);
    if(battle.phase==="settled"){
      assert.equal(left.impact[battle.winnerId===a.playerId?"player":"wild"],1.32);
      return;
    }
    assert.ok(left.impact.player>0 && left.impact.player<=1.2);
    battle=submitPvpIntent(submitPvpIntent(battle,a.playerId,{type:"ability",slot:0},"ai"+i),b.playerId,{type:"ability",slot:1},"bi"+i);
  }
  assert.fail("expected a knockout");
});

test("a companion reads a repeated guard only after both moves resolve",()=>{
  let battle=ready;
  for(let i=0;i<3;i++) {
    const pending=submitPvpIntent(battle,b.playerId,{type:"guard"},"b"+i);
    assert.deepEqual(duelReaction(pending,a.playerId),duelReaction(battle,a.playerId));
    battle=submitPvpIntent(pending,a.playerId,{type:"ability",slot:0},"a"+i);
    assert.equal(/guarded twice|two guards/i.test(duelReaction(battle,a.playerId)?.text??""),i===1);
  }
});

test("a held fighter keeps its markings without a room look and both seats see the server's actual damage",()=>{
  const first=projectFieldDuel({battle:resolved,selfId:a.playerId},a.asset);
  const second=projectFieldDuel({battle:resolved,selfId:b.playerId,challenge},b.asset);
  assert.deepEqual(first.player.look,second.wild.look);
  assert.equal(projectFieldDuel({battle:ready,selfId:a.playerId},b.asset).player.look,undefined);
  assert.equal(projectFieldDuel({battle:ready,selfId:a.playerId},{...a.asset,proof:b.asset.proof}).player.look,undefined);
  assert.deepEqual(first.damage,{player:second.damage.wild,wild:second.damage.player});
  for (const action of resolved.transcript[0]!.actions) {
    assert.equal(first.damage[action.playerId === a.playerId ? "player" : "wild"],action.damage);
  }
  assert.deepEqual(projectFieldDuel({battle:waiting,selfId:a.playerId}).damage,{player:0,wild:0});
});

test("duels open up on flat ground and keep the same footing across a narrow ridge",()=>{
  const center={x:0,z:0};
  const open=duelStage(center,()=>0,[],[]);
  const ledge=duelStage(center,(x,z)=> Math.hypot(x,z)>1 ? 3*Math.sign(x||z) : 0,[],[]);
  assert.ok(open.offset > ledge.offset);
  assert.equal(ledge.leftY,0);
  assert.equal(ledge.rightY,0);
});

test("a steered duel resolves evasions identically from either seat and never uses pending movement as damage", () => {
  const slip = submitPvpIntent(ready,a.playerId,{type:"dodge",direction:1},"step");
  assert.equal(projectFieldDuel({battle:slip,selfId:b.playerId}).steps.wild,0);
  const missed = submitPvpIntent(slip,b.playerId,{type:"ability",slot:0,flank:1},"strike");
  assert.equal(missed.players[a.playerId]!.hp,ready.players[a.playerId]!.hp);
  assert.equal(projectFieldDuel({battle:missed,selfId:a.playerId}).steps.player,1);
  const reverse = projectFieldDuel({battle:missed,selfId:b.playerId});
  assert.equal(reverse.steps.wild,1);
  assert.equal(reverse.damage.player,0);
  assert.equal(reverse.slots.player,0);
  assert.throws(()=>submitPvpIntent(missed,a.playerId,{type:"dodge",direction:-1},"repeat"));
  const hit = submitPvpIntent(slip,b.playerId,{type:"ability",slot:0,flank:-1},"strike");
  assert.ok(hit.players[a.playerId]!.hp<ready.players[a.playerId]!.hp);
  const defend = submitPvpIntent(hit,a.playerId,{type:"guard"},"guard");
  const chained = submitPvpIntent(defend,b.playerId,{type:"ability",slot:1,flank:-1},"finish");
  assert.match(chained.transcript[1]!.actions.find(action=>action.playerId===b.playerId)!.detail,/Cross combo/);
  assert.equal(projectFieldDuel({battle:chained,selfId:a.playerId}).slots.wild,1);
});
