import { createWildsEnvironmentResponse, recordWildsPassage } from "../src/features/play/wilds-environment-response";
import test from "node:test";
import assert from "node:assert/strict";
import { Group } from "three";
import { mountFrameComponent } from "./support/frame-component-harness";
import { createSupportPresence, writeSupportPresence } from "../src/features/play/wilds-support-presence";
import { createWildsPresenceMotion } from "../src/features/play/wilds-presence-motion";
import { createWildsKaiWeatherSample } from "../src/features/play/wilds-kai-wind";
import { buildWildsObstacleIndex } from "../src/features/play/wilds-terrain-obstacles";
import { initialPlayState } from "../src/features/play/game-state";
import { readWildsCrewCondition } from "../src/features/play/wilds-crew-policy";
import { trailCharacter, trailFormation } from "../src/features/play/companion-presence";
import { canWildsCrewTravel } from "../src/features/play/wilds-crew-physical-navigation";

const card = initialPlayState.inventory[0]!;
const character = trailCharacter(card, readWildsCrewCondition(card,{})!);
const curious = {...character,curious:true,quiet:false,tired:false,healing:false};
const spaceId = "wildz.space.outer.v1";
const local = {x:1,y:0,z:1}, player = {x:9,z:10};
const sight = {...createWildsPresenceMotion().attention, spaceId, x:11, y:0, z:15, atMs:1000, startedAt:1000};
const wall = buildWildsObstacleIndex([{id:"rock", kind:"rock",material:"solid",position:{x:10.5,y:0,z:13},
  radius:1,shape:{kind:"cylinder",radius:1,height:2},visualScale:1}]);

test("a shared sighting staggers by personality and slot with independent cover and no signal mutation",()=>{
  const response = createSupportPresence();
  function look(now:number, slot=0, quiet=false, cover?:typeof wall, attention=sight) {
    writeSupportPresence(response,{...curious,quiet},0,slot,local,0,1,player,0,Object.freeze(attention),undefined,cover,now);
    return response.head.current;
  }
  assert.equal(look(1020),0);
  assert.ok(look(1170)>0);
  assert.equal(look(1170,1),0);
  assert.equal(look(1170,0,true),0);
  assert.equal(look(1190,0,false,wall),0);
  assert.ok(look(1220)>0);
  assert.ok(look(1480,1,true)>0);
  assert.equal(look(1510,0,false,undefined,{...sight,spaceId:"another"}),0);
  assert.equal(look(2510),0);
  assert.deepEqual(response.point,{x:10,y:0,z:11});
});

test("the same storm reaches only the exposed companion and a calm day skips geometry",()=>{
  const roof = buildWildsObstacleIndex([{id:"roof",kind:"structure",material:"solid",position:{x:10,y:3,z:11},
    radius:2,visualScale:1,shape:{kind:"box",halfX:.5,halfY:.2,halfZ:1}}]);
  const weather = createWildsKaiWeatherSample();
  const left=createSupportPresence(), right=createSupportPresence();
  const visit = (time:number) => {
    for (const [slot,state] of [left,right].entries()) {
      writeSupportPresence(state,curious,1,slot,{...local,x:1+slot},0,1,player,0,sight,weather,roof,time);
    }
  };
  visit(4000);
  assert.equal(left.expression.weather,undefined);
  assert.equal(right.weather.exposure.cover,undefined);
  weather.precipitation=.9;
  weather.snow=true;
  visit(4100);
  assert.ok(left.weather.exposure.exposure.sheltered);
  assert.equal(left.weather.pitch,0);
  assert.ok(right.weather.pitch<0);
  assert.ok(right.weather.exposure.next>left.weather.exposure.next);
  weather.storm=true;
  visit(4300);
  assert.ok(right.weather.pitch>0);
});

test("mounted support follows the same body without reaction during pause, reduced motion, roam or travel",()=>{
  const presence = createWildsPresenceMotion();
  Object.assign(presence.attention,sight);
  const actor = new Group();
  actor.position.set(local.x,local.y,local.z);
  const weather = {...createWildsKaiWeatherSample(),precipitation:1};
  const field=createWildsEnvironmentResponse();
  field.weather=weather;
  let motionScale=1, dispatched=false;
  const mounted = mountFrameComponent("src/features/play/WildsWorldCanvas.tsx",["SupportCompanion"],{
    createSupportPresence,writeSupportPresence,trailCharacter,trailFormation,readWildsCrewCondition,canWildsCrewTravel,
    projectCardKaiAppearance:()=>({palette:{}}), projectWildsTraversalCapabilities:()=>({capabilities:[]}),
    useWildsReadability:()=>({motionScale}), performance:{now:()=>1600}, wildsFieldForScene:()=>field, recordWildsPassage,
    useCrewFollower:()=>({group:{current:actor},gait:{current:{speed:1}}}),WildsCreatureActor:"actor"
  });
  const props={card,player,terrainElevation:0,siteSpace:{spaceId},presence,mode:"follow",index:0,
    crewTravelRuntime:{current:{has:()=>dispatched}}};
  const frame=(changes={})=>{
    const body=mounted.render({...props,...changes}).props.children;
    assert.equal(body.type,"actor","the support creature has no second ground marker");
    const child=body.props;
    mounted.frame({scene:{}});
    return [child.attentionYaw.current>0,!!child.fieldExpression.weather];
  };
  const off=[false,false];
  assert.deepEqual(frame(),[true,true]);
  assert.equal(field.passages[0]!.id,card.id);
  assert.deepEqual(frame({suspended:true}),off);
  assert.deepEqual(frame({presence:undefined}),off);
  assert.deepEqual(frame({mode:"roam"}),off);
  assert.deepEqual(frame({siteSpace:{spaceId:"cave"}}),off);
  motionScale=0;
  assert.deepEqual(frame(),off);
  motionScale=1;dispatched=true;
  assert.deepEqual(frame(),off);
  dispatched=false;
  assert.deepEqual(frame(),[true,true]);
  assert.deepEqual(actor.position.toArray(),[1,0,1]);
  mounted.unmount();
});
