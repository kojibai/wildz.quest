import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import { createWildsKaiWeatherSample } from "../src/features/play/wilds-kai-wind";
import { projectWildsFaunaMotion } from "../src/features/play/wilds-fauna-motion";
import { createFaunaExposure, writeFaunaWeather } from "../src/features/play/wilds-fauna-weather";
import { createWildsPresenceMotion, recordWildsPresenceContact } from "../src/features/play/wilds-presence-motion";
import { buildWildsObstacleIndex } from "../src/features/play/wilds-terrain-obstacles";
import { createWildsEnvironmentResponse, writeWildsWaterContacts, wildsSplashResponse } from "../src/features/play/wilds-environment-response";
import { writeWildsStopPose } from "../src/features/play/wilds-explorer-footing";
import { createWildsWaterSurface } from "../src/features/play/wilds-water-surface";

test("a hare folds its ears in the rain, then shakes once under built cover without changing its path", () => {
  const state = createFaunaExposure();
  const point = {x:2,y:0,z:0};
  const roof = buildWildsObstacleIndex([{id:"hut",kind:"structure",material:"solid",position:{x:0,y:3,z:0},
    radius:4,visualScale:1,shape:{kind:"box",halfX:3,halfY:.2,halfZ:3},airbornePolicy:"clearable"}]);
  const exposure = { ...createWildsKaiWeatherSample(), precipitation:1, windSpeed:2, windX:2 };
  const animal = projectWildsFaunaMotion("resident", "hare", 2_000_000, .35);
  const before = structuredClone(animal);
  const sample = (at: number, cover?: typeof roof) => {
    const pose = { ...animal.pose };
    writeFaunaWeather(state,pose,"hare",0,point,0,exposure,cover,at,false);
    return pose;
  };
  const wet = sample(0);
  assert.ok(wet.ear < animal.pose.ear && wet.headPitch > animal.pose.headPitch);
  sample(60,roof);
  assert.equal(state.exposure.sheltered,true);
  assert.equal(state.shedAt,60);
  const shake = sample(60+675/2,roof);
  assert.ok(shake.headYaw < animal.pose.headYaw);
  assert.deepEqual(sample(1400,roof),animal.pose);
  assert.equal(state.shedAt,60);
  assert.deepEqual(animal,before);
});

test("water contact rings survive patch changes, use only actual splashes and decay independently of travel", () => {
  const field=createWildsEnvironmentResponse();
  const point={x:5193,y:-2.41,z:-31508};
  const {contact}=createWildsPresenceMotion();
  const space="wildz.space.outer.v1";
  const water=createWildsWaterSurface();
  const shader={...THREE.ShaderLib.physical,uniforms:{}} as Parameters<typeof water.compile>[0];
  const scene=new THREE.Scene();
  water.compile(shader, {} as THREE.WebGLRenderer);
  const latest=shader.uniforms.wildsRecent.value as THREE.Vector4;
  const prior=shader.uniforms.wildsPrevious.value as THREE.Vector4;
  recordWildsPresenceContact(contact,point,space,500,"grass",false,false,false);
  writeWildsWaterContacts(field,contact,500,1);
  assert.equal(field.newestRing.impulse,0);
  recordWildsPresenceContact(contact,point,space,600,"shallow-water",true,false,false);
  writeWildsWaterContacts(field,contact,601,1);
  assert.equal(wildsSplashResponse(field,point.x+1,-2.5,point.z,-2.41),0);
  writeWildsWaterContacts(field,contact,900,1);
  assert.ok(wildsSplashResponse(field,point.x+1,-2.5,point.z,-2.41)>.7);
  assert.equal(wildsSplashResponse(field,point.x,-7,point.z,-2.41),0);
  recordWildsPresenceContact(contact,{...point,x:5194},space,920,"shallow-water",false,true,false);
  writeWildsWaterContacts(field,contact,950,1);
  assert.ok(wildsSplashResponse(field,point.x+1,-2.5,point.z,-2.41,field.olderRing)>.7);
  for(const x of [5184,5160]){
    water.update(x,-31524,1,scene,undefined,field,{x:5198,z:point.z});
    assert.equal(prior.x - x%192 + x,point.x);
    assert.equal(latest.x - x%192 + x,5194);
    assert.ok(prior.w>latest.w && latest.w>0);
  }
  writeWildsWaterContacts(field,contact,1800,1);
  water.update(5184,-31524,1,scene,undefined,field,point);
  assert.equal(prior.w,0);
  assert.ok(latest.w>0);
  writeWildsWaterContacts(field,contact,1810,0);
  water.update(5184,-31524,1,scene,undefined,field,point);
  assert.equal(latest.w,0);
});

test("the last load-bearing boot stays ahead at rest and the rear boot lifts once at 30 and 120 Hz", () => {
  for (const side of [-1,1]) for (const hz of [30,120]) {
    const pose={active:false,elapsed:0,impulse:0,lead:0,sink:0,lift:0,stagger:0};
    writeWildsStopPose(pose,1/hz,true,true,.8*side,.4,1,true);
    let peak=0;
    for(let i=0;i<hz;i++) {
      writeWildsStopPose(pose,1/hz,true,false,0,0,0,true);
      peak=Math.max(peak,pose.lift);
      assert.ok(pose.sink>=0 && pose.sink<.03);
    }
    assert.ok(peak>.04);
    assert.equal(pose.lift,0);
    assert.ok(side*pose.stagger>.09 && side*pose.stagger<.11);
    writeWildsStopPose(pose,1/hz,false,false,0,0,0,true);
    assert.equal(pose.stagger,0);
  }
});

test("wet residents shake once after a shower, respecting snow, attention and a resumed tab",()=>{
  const point={x:3,y:0,z:1};
  const pose=projectWildsFaunaMotion("resident","ground-bird",2_000_000,.35).pose;
  const weather=createWildsKaiWeatherSample();
  for (const mode of ["rain","snow","resume","dry"]) {
    const state=createFaunaExposure();
    const sample=(now:number,rain:number,busy=false)=>{
      const visual={...pose};
      writeFaunaWeather(state,visual,"ground-bird",0,point,0,
        {...weather,precipitation:rain,snow:mode==="snow"},undefined,now,busy);
      return visual;
    };
    for(let i=0;i<=400;i+=50) sample(i,mode==="dry"?0:1);
    for(let i=450;i<=900;i+=50) sample(i+(mode==="resume"?900:0),0);
    if(mode!=="rain") {assert.equal(state.shedAt,-Infinity);continue;}
    assert.ok(state.shedAt>=450 && state.shedAt<1400);
    const at=state.shedAt;
    assert.notEqual(sample(at+337.5,0).tail,sample(at+337.5,0,true).tail);
    sample(at+1250,0);
    assert.equal(state.shedAt,at);
  }
});
