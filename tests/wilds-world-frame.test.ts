import assert from "node:assert/strict";
import {test} from "node:test";
import {FRAME_EDGE, carryWorldPoint, pointAddress, readWorldCoordinates, readWorldPoint, worldCoordinate, worldDistance, type WorldPoint} from "../src/features/play/wilds-world-frame";
import {frameHeight} from "../src/features/play/wilds-addressed-terrain";
import {roomKeyForPosition, validatePresenceMove, visiblePresence, type WildsPresence} from "../src/features/play/multiplayer-core";
import {WildsFieldPresence} from "../src/features/play/wilds-field-presence";
import {pvpCardFromAsset} from "../src/features/play/multiplayer-card";
import {sealCollectedCard} from "../src/features/play/portable-card";
import {applyWildsInput, initialPlayState, nearbyCreatureCards, restorePlayState, serializePlayState} from "../src/features/play/game-state";
import {visibleAtlas,wildsExplorationContainsWorld, revealWildsExplorationAt, mergeWildsExplorationAtlases, wildsExplorationCheckpointDelta} from "../src/features/play/wilds-exploration-atlas";
import {creationBuildInReach} from "../src/features/play/creation/build-reach";
import {creationOperationContextFixture} from "./support/creation-operation-fixtures";
import {compileCreation} from "../src/features/play/creation/compiler";
import {prepareCreationOperation} from "../src/features/play/creation/operation";
import {projectCreationPhysical} from "../src/features/play/creation/projection";
import {verifyCreationInstance} from "../src/features/play/creation/instance";
import {createCreationCurrentSourcePort} from "../src/features/play/creation/current-source";
import {createCreationPhysicalStore,creationSnapshotForOrigin,isAdmittedCreationProjection} from "../src/features/play/creation/physical-store";

import {authorizeRiftTravel,riftCoordinate,validateRiftGrant} from "../src/features/play/wilds-rift-travel";
import {embedWildsMapInPng,readWildsMapFromPng} from "../src/features/play/wilds-map-image";

const far = "1"+"0".repeat(300);
const at = "2026-12-15T12:00:00.000Z";
const read = (x:string,z="0") => {
  const p = readWorldCoordinates(x,z);
  assert.ok(p);
  assert.deepEqual(readWorldPoint(JSON.parse(JSON.stringify(p))),p);
  return p;
};

test("signed coordinates survive exact invite, room and cold player restore",()=>{
  for (const x of [far+".000001","-"+far+".999999","-0.000001",String(FRAME_EDGE),String(-FRAME_EDGE)]) {
    const p = read(x,"-"+far+".123456");
    assert.equal(worldCoordinate(p,"x",true),x);
    assert.equal(worldCoordinate(p,"z",true),"-"+far+".123456");
    assert.equal(roomKeyForPosition("platform",p),roomKeyForPosition("platform",pointAddress(p)));
    const state = {...initialPlayState,player:p};
    const saved = restorePlayState(serializePlayState(state));
    assert.deepEqual(saved.player,p);
    assert.deepEqual(saved.inventory.map(c=>c.id),state.inventory.map(c=>c.id));
    assert.ok(wildsExplorationContainsWorld(saved.explorationAtlas,p));
    const moved = applyWildsInput(saved,{type:"move-vector",x:1,z:0});
    assert.ok(worldDistance(saved.player,moved.player)<2);
    assert.deepEqual(restorePlayState(serializePlayState(moved)).player,moved.player);
  }
  for (const x of ["Infinity","1.0000001","1e30","NaN","1".repeat(8193)]) assert.equal(readWorldCoordinates(x,"0"),null);
  const p=read(far);
  assert.equal(readWorldPoint({...p,origin:{...p.origin,regionX:"0002"}}),null);
});

test("real movement crosses both seams, with continuous ground and checkpoint deltas",()=>{
  for(const sign of [1,-1]) {
    // West is deep water at Z 0. Use the soil and grass crossings.
    const z = sign < 0 ? 128 : 0;
    const player = {x:sign*(FRAME_EDGE-.001),z};
    const state = {...initialPlayState,player};
    const next = applyWildsInput(state,{type:"move-vector",x:sign,z:0});
    assert.ok(next.player.origin);
    const p = next.player;
    const dist = worldDistance(p,player);
    assert.ok(dist>0 && dist<2);
    assert.equal(frameHeight(p.x,p.z,p.origin),frameHeight(Number(worldCoordinate(p,"x",true)),p.z));
    assert.deepEqual(restorePlayState(serializePlayState(next)).player,p);
    const prior = revealWildsExplorationAt(state.explorationAtlas,player);
    const now = revealWildsExplorationAt(prior,p);
    const delta = wildsExplorationCheckpointDelta(prior,now);
    const reopened = mergeWildsExplorationAtlases(prior,JSON.parse(JSON.stringify(delta)));
    assert.ok(wildsExplorationContainsWorld(reopened,p));
    assert.ok(wildsExplorationContainsWorld(reopened,player));
    const beyond = {...p,x:p.x+sign*480};
    const extended = revealWildsExplorationAt(reopened,beyond);
    assert.ok(wildsExplorationContainsWorld(visibleAtlas(extended),{x:sign*(FRAME_EDGE+480),z}));
    assert.equal(wildsExplorationContainsWorld(extended,{x:beyond.x,z}),false);
  }
});

test("distant cells with identical local offsets have independent, repeatable wild encounters",()=>{
  const a=read(String(FRAME_EDGE+1));
  const b=read(String(FRAME_EDGE+49152+1));
  assert.equal(a.x,b.x);
  const sightings=nearbyCreatureCards(a);
  assert.notDeepEqual(nearbyCreatureCards(b),sightings);
  assert.deepEqual(nearbyCreatureCards(restorePlayState(serializePlayState({...initialPlayState,player:a})).player),sightings);
});

test("two explorers separated by half a metre see each other from opposite charts in a crowded field",()=>{
  const activeCard=pvpCardFromAsset(sealCollectedCard({formId:"voltray-1",ownerReceizId:"walker",encounterId:"field",capturedAt:at}));
  const peer = (playerId:string,p:WorldPoint):WildsPresence => ({playerId,...p,handle:playerId,style:"female",heading:0,status:"available",lastSeenAt:at,practice:false,activeCard});
  for (const sign of [-1,1]) {
    const a=read(String(sign*(FRAME_EDGE-.25)));
    const b=carryWorldPoint(a,{x:a.x+.5*sign,z:a.z});
    assert.equal(worldDistance(a,b),.5);
    const roster=visiblePresence([peer("across",a),peer("elsewhere",{x:b.x,z:b.z})],b,"b",Date.parse(at));
    assert.deepEqual(roster.map(p=>p.playerId),["across"]);
    assert.equal(Math.abs(roster[0].x-b.x),.5);
    assert.ok(validatePresenceMove({...a,at},{...b,at}).ok);
    const field = new WildsFieldPresence();
    for(let i=0;i<90;i++) field.update("other",peer("other"+i,{x:b.x,z:i}));
    for(const [id,p] of [["a",a],["b",b]] as const) field.update(roomKeyForPosition("platform",p),peer(id,p));
    for(const [id,p,other] of [["a",a,b],["b",b,a]] as const) {
      const view=field.read(id,p,Date.parse(at),[],true);
      assert.equal(view.players.length,1);
      assert.equal(Math.abs(view.players[0].x-p.x),.5);
      assert.equal(worldCoordinate(view.players[0],"x",true),worldCoordinate(other,"x",true));
      assert.deepEqual(pointAddress(view.players[0]),pointAddress(other));
    }
    assert.equal(validatePresenceMove({...b,at},{x:b.x,z:b.z,at}).ok,false);
  }
});

test("distant construction remains bound to its verified pose through cold admission and cross-frame projection",async()=>{
  const base=creationOperationContextFixture();
  const p=read(String(FRAME_EDGE+.25),"23");
  const pose={...base.compileContext.pose,position:{...base.compileContext.pose.position,...p}};
  const context={...base,compileContext:{...base.compileContext,pose}};
  const compiled=compileCreation(context.definition,context.compileContext);
  assert.equal(compiled.status,"ready");
  if(compiled.status!=="ready") throw Error("creation");
  const plan=compiled.plan;
  assert.ok(creationBuildInReach(plan,{x:FRAME_EDGE-.25,y:pose.position.y,z:23}));
  assert.equal(creationBuildInReach(plan,{x:p.x,y:pose.position.y,z:23}),false);
  const operation=prepareCreationOperation(plan,context);
  const instance=JSON.parse(JSON.stringify(operation.command.instance));
  assert.ok(verifyCreationInstance(instance));
  assert.equal(verifyCreationInstance({...instance,pose:{...pose,position:{x:p.x,y:pose.position.y,z:p.z}}}),false);
  const port=createCreationCurrentSourcePort({read:async()=>({status:"available",instance,definition:context.definition,planDigest:plan.digest,source:{currentHead:instance.head}}),
    authenticateCurrent:async row=>row.instance.head===operation.command.instance.head});
  const store=createCreationPhysicalStore({project:async (i,d,plan)=>projectCreationPhysical(i,d,plan)});
  const row=await port.read({instanceId:instance.instanceId,worldId:instance.worldId,spaceId:instance.spaceId});
  assert.equal(row.status,"available");
  if(row.status!=="available") throw Error("source");
  assert.ok(await store.adoptCurrent(row,plan));
  const local=creationSnapshotForOrigin(store.snapshot(),p.origin);
  const across=creationSnapshotForOrigin(store.snapshot());
  assert.ok(isAdmittedCreationProjection(across.projections[0]));
  assert.equal(across.projections[0].solids[0].center.x-local.projections[0].solids[0].center.x,FRAME_EDGE+.25-p.x);
  assert.equal(creationSnapshotForOrigin(store.snapshot(),read(far).origin).projections.length,0);
  assert.equal(local.instances[instance.instanceId].head,instance.head);
});

test("authorized travel, shared map and offline restore agree at the same exact destination",()=>{
  const destination=read("-"+far+".123456",far+".654321");
  const authority={playerId:"guest:shared",coordinationPulse:"42",locked:false};
  const request={source:riftCoordinate(initialPlayState.player),destination:riftCoordinate(destination),idempotencyKey:"rift:address"};
  const result=authorizeRiftTravel(JSON.parse(JSON.stringify(request)),authority);
  if (!result.ok) assert.fail(result.error);
  assert.ok(validateRiftGrant(result.grant,authority).ok);
  assert.equal(validateRiftGrant({...result.grant,destination:{x:destination.x,z:destination.z}},authority).ok,false);
  const arrived=applyWildsInput(initialPlayState,{type:"apply-rift-grant",grant:result.grant,playerId:authority.playerId});
  assert.deepEqual(arrived.player,destination);
  const reopened=restorePlayState(serializePlayState(arrived));
  const png=Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=","base64"));
  const atlas=readWildsMapFromPng(embedWildsMapInPng(png,reopened.explorationAtlas));
  assert.ok(wildsExplorationContainsWorld(atlas,destination));
  assert.equal(wildsExplorationContainsWorld(atlas,{x:destination.x,z:destination.z}),false);
});
