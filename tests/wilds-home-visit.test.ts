import assert from "node:assert/strict";
import test from "node:test";
import { Group } from "three";
import { mountFrameComponent } from "./support/frame-component-harness";
import { createWildsPresenceMotion } from "../src/features/play/wilds-presence-motion";
import { buildWildsObstacleIndex } from "../src/features/play/wilds-terrain-obstacles";
import { homeQuietHours, advanceHomeRoutine, companionSight, createHomeRoutine, createHomeVisit, lookAtHomeCompany } from "../src/features/play/wilds-home-residents";

const lane = {start:{x:0,y:0,z:0},end:{x:0,y:0,z:1},length:1};
const player = {x:0,z:5};
const spaceId = "wildz.space.outer.v1";
const wall = buildWildsObstacleIndex([{id:"wall",kind:"rock",material:"solid",position:{x:0,y:0,z:2},
  radius:1,shape:{kind:"cylinder",radius:1,height:2},visualScale:1}]);

test("the mounted resident looks at the following creature, then settles without repeated greetings", () => {
  let now=0;
  const visit=createHomeVisit();
  const visitor=visit.visitor={x:1,y:0,z:4,spaceId,atMs:0};
  const mounted=mountFrameComponent("src/features/play/WildsHomeResidents.tsx",["Resident"],{
    spaceId, performance:{now:()=>now}, useWildsEmbodiedSource:()=>{}, WildsCreatureActor:"actor",
    projectCardKaiAppearance:()=>({palette:{}}), companionTemperament:()=>"playful",
    readWildsCrewCondition:()=>({injuries:[],fatigue:0}),canWildsCrewTravel:()=>true,
    homeQuietHours, createHomeRoutine, advanceHomeRoutine, lookAtHomeCompany, wildsFieldForScene:()=>undefined
  });
  const props={visit,card:{id:"a",manifest:{}},index:0,lane,conditions:{},player,terrainElevation:0,reducedMotion:false,suspended:false,paired:false};
  const group=mounted.render(props).props;
  const body=group.ref.current=new Group();
  const yaw=group.children.props.attentionYaw;
  function run(n:number) {
    for(let i=0;i<n;i++) {
      now+=1000/60;
      visitor.atMs=now;
      mounted.frame({clock:{elapsedTime:now/1000},scene:{}});
    }
  }
  run(12);
  assert.equal(yaw.current,0);
  run(40);
  assert.ok(yaw.current>.1);
  const started=visit.greeting.startedAt;
  assert.equal(companionSight(undefined,visit,player,spaceId,now),visit.greeting);
  assert.equal(companionSight(undefined,visit,player,"inner",now),undefined);
  const wild={...createWildsPresenceMotion().attention,spaceId,atMs:now,startedAt:now};
  assert.equal(companionSight(wild,visit,player,spaceId,now),wild);
  visitor.x=-1;
  run(40);
  assert.ok(yaw.current<-.1);
  assert.equal(visit.greeting.startedAt,started);
  assert.equal(body.position.x,0);
  assert.ok(body.position.z>=-5 && body.position.z<=-4);
  run(300);
  assert.equal(yaw.current,0);
  assert.equal(companionSight(undefined,visit,player,spaceId,now),undefined);
  assert.equal(visit.greeting.startedAt,started);
  assert.equal(body.position.z,-5);
  mounted.render({...props,suspended:true,player:{x:6,z:6}});
  run(5);
  assert.equal(body.position.z,-5);
  mounted.unmount();
});

test("porch reactions respect solid cover, height, space, freshness, quiet timing and reduced motion",()=>{
  for (const reason of ["wall","above","stale","inside","still","quiet","behind","visible"]) {
    const visit=createHomeVisit(), r=createHomeRoutine();
    visit.visitor={x:1,z:reason==="behind"?-4:4,y:reason==="above"?10:0,atMs:reason==="stale"?0:995,
      spaceId:reason==="inside"?"inner":spaceId};
    r.nearby=r.looking=true;
    r.greeting=4;
    lookAtHomeCompany(visit,0,lane,r,1000,.05,reason==="quiet",reason==="still",reason==="wall"?wall:undefined);
    assert.equal(r.head.current>0,reason==="visible",reason);
    assert.equal(visit.greeting.slot,reason==="visible"?0:-1);
  }
});

test("social gaze follows the other resident's actual position and releases a missing neighbor",()=>{
  const visit=createHomeVisit(),r=createHomeRoutine();
  r.looking=true;
  visit.residents[1]={x:-2,y:0,z:1,atMs:900};
  lookAtHomeCompany(visit,0,lane,r,1000,.08,false,false);
  assert.ok(r.head.current<0);
  for(let t=1500;t<=2500;t+=50) lookAtHomeCompany(visit,0,lane,r,t,.05,false,false);
  assert.equal(r.head.current,0);
});
