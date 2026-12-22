import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three";
import { createFaunaCompany, beginFaunaCompany, finishFaunaCompany, noteFaunaMember, faunaCompanyPose } from "../src/features/play/wilds-fauna-company";
import { projectWildsFaunaMotion } from "../src/features/play/wilds-fauna-motion";
import { buildWildsObstacleIndex } from "../src/features/play/wilds-terrain-obstacles";
import { createWildsEnvironmentResponse, settleWildsPassages, recordWildsPassage, wildsPassingBirdResponse } from "../src/features/play/wilds-environment-response";
import { mountFrameComponent } from "./support/frame-component-harness";
import { wildsPhiContour } from "../src/features/play/wilds-natural-form";
import { createWildsFoliageBreeze } from "../src/features/play/use-wilds-foliage-breeze";
import { writeWildsKaiWeather } from "../src/features/play/wilds-kai-wind";
import { KAI_PULSE_DURATION_MS } from "../src/features/play/kai-klok-moment";

const base=Object.freeze({...projectWildsFaunaMotion("greeting","meadow-goat",0,.35).pose,locomotion:0,forage:1});
const first={x:0,y:0,z:0}, second={x:.5,y:0,z:3};
const wall=buildWildsObstacleIndex([{id:"wall",kind:"structure",material:"solid",position:{x:0,y:.8,z:1.5},
  radius:2,visualScale:1,shape:{kind:"box",halfX:2,halfY:.8,halfZ:.1}}]);
function pair(group:ReturnType<typeof createFaunaCompany>,now:number,options:{
  hidden?:boolean; busy?:boolean; alone?:boolean; high?:boolean; away?:boolean;
}={}) {
  beginFaunaCompany(group,now,true);
  noteFaunaMember(group,"goat","meadow-goat",first,0,0,!!options.busy);
  if(!options.alone) noteFaunaMember(group,"hare","hare",options.high?{...second,y:3}:second,options.away?0:Math.PI,.5,false);
  finishFaunaCompany(group,now,options.hidden?wall:undefined);
}

test("a goat initiates, the hare answers later and they settle without writing to the Kai pose",()=>{
  const group=createFaunaCompany();
  pair(group,0);pair(group,250);
  assert.ok(faunaCompanyPose(group,"goat",base,250).forage<1);
  assert.equal(faunaCompanyPose(group,"hare",base,250),base);
  pair(group,500);pair(group,750);
  const reply=faunaCompanyPose(group,"hare",base,750);
  assert.ok(reply.ear>base.ear && reply.headYaw!==base.headYaw);
  assert.equal(faunaCompanyPose(group,"other",base,750),base);
  for(let t=1000;t<=3500;t+=250)pair(group,t);
  assert.equal(faunaCompanyPose(group,"hare",base,3500),base);
  assert.equal(group.first,undefined);
  assert.equal(base.forage,1);
});

test("direct attention, cover, different floors and lost partners stop social reactions",()=>{
  for(const change of [{hidden:true},{high:true},{alone:true},{busy:true},{away:true}]){
    const group=createFaunaCompany();
    pair(group,0,change);assert.equal(group.first,undefined);
    pair(group,260);assert.ok(group.first);
    pair(group,540,change);assert.equal(group.first,undefined);
  }
  const group=createFaunaCompany();
  pair(group,0);
  beginFaunaCompany(group,100,false);
  assert.equal(faunaCompanyPose(group,"goat",base,100),base);
});

test("a moving creature disturbs nearby low birds only and leaves a bounded fading trace",()=>{
  const field=createWildsEnvironmentResponse();
  settleWildsPassages(field,1000,true);
  recordWildsPassage(field,"resting",first,first,0);
  recordWildsPassage(field,"far",{...first,z:30},first,1);
  assert.ok(field.passages.every(p=>!p.id));
  for(let i=9;i>=0;i--) recordWildsPassage(field,String(i),{...first,x:i},first,.75);
  settleWildsPassages(field,1080,true);
  assert.deepEqual(field.passages.map(p=>p.id).sort(),["0","1","2"]);
  const track=field.passages.find(p=>p.id==="0")!;
  assert.ok(wildsPassingBirdResponse(track,.5,1,0)>0);
  assert.equal(wildsPassingBirdResponse(track,0,7,0),0);
  assert.equal(wildsPassingBirdResponse(track,0,-.1,0),0);
  assert.equal(wildsPassingBirdResponse(track,8,1,0),0);
  const prior=track.power;
  settleWildsPassages(field,1300,true);
  assert.ok(track.power>0 && track.power<prior);
  settleWildsPassages(field,1600,true);
  assert.equal(track.power,0);
  assert.equal(field.newestRing.impulse,0);
});

test("mounted grass and flower shaders share tile-relative contacts, keep roots fixed and clear on reduced motion",()=>{
  let now=1000;
  const mounted=mountFrameComponent("src/features/play/use-wilds-foliage-breeze.ts",["useWildsFoliageBreeze"],{
    createWildsFoliageBreeze,settleWildsPassages,writeWildsKaiWeather,wildsPhiContour,KAI_PULSE_DURATION_MS,
    winds:new WeakMap(),performance:{now:()=>now}
  });
  const scene=new THREE.Scene();
  const breeze=mounted.invoke({x:0,z:0},false,1000,48,-24,true);
  mounted.flushEffects();mounted.frame({scene,clock:{elapsedTime:0}});
  // Display snapshots arrive a Kai pulse apart. A herd cannot stop at 1s
  // then jump the remaining four seconds at the next snapshot.
  const initial = breeze.field.visualSeconds;
  now += 3900;
  mounted.frame({scene,clock:{elapsedTime:3.9}});
  assert.ok(Math.abs(breeze.field.visualSeconds - initial - 3.9)<.00001);
  now += 5100;
  mounted.frame({scene,clock:{elapsedTime:9}});
  assert.ok(Math.abs(breeze.field.visualSeconds - initial - KAI_PULSE_DURATION_MS/1000)<.00001);
  const shader=()=>({uniforms:{} as Record<string,{value:THREE.Vector4[]}>,vertexShader:THREE.ShaderLib.standard.vertexShader});
  const grass=shader(),flower=shader(),tree=shader();
  breeze.grass(grass);breeze.flower(flower);breeze.canopy(tree);
  assert.match(grass.vertexShader,/clamp\(position.y, 0., 1.\)/);
  assert.match(grass.vertexShader,/uWildsTracks\[i\]/);
  assert.equal(flower.uniforms.uWildsTracks,grass.uniforms.uWildsTracks);
  assert.equal(tree.uniforms.uWildsTracks,undefined);
  const point={x:51,y:7,z:-21};
  recordWildsPassage(breeze.field,"hare",point,point,1);
  now+=50;mounted.frame({scene,clock:{elapsedTime:.05}});
  const vector=grass.uniforms.uWildsTracks!.value[0]!;
  assert.deepEqual(vector.toArray().slice(0,3),[3,7.13,3]);
  assert.ok(vector.w>0);
  settleWildsPassages(breeze.field,now+10,false);
  assert.equal(breeze.field.passages[0].power,0);
  mounted.unmount();
});

test("direct YXZ transforms match the original matrix for animated parts without overwriting adjacent slots",async()=>{
  const {writeWildsPartMatrix}=await import("../src/features/play/wilds-fauna-model");
  const reference=new THREE.Object3D();
  const buffer=new Float32Array(48).fill(43);
  for(const tilt of [0,.42,Math.PI])for(const heading of [0,.072,-2.3,Math.PI/2])for(const roll of [0,-.45,1.4]){
    reference.position.set(5,-1.25,7);
    reference.scale.set(.3,.47,.03);
    reference.rotation.set(tilt,heading,roll,"YXZ");
    reference.updateMatrix();
    writeWildsPartMatrix(buffer,1,5,-1.25,7,.3,.47,.03,tilt,roll,Math.sin(heading),Math.cos(heading));
    reference.matrix.elements.forEach((v,i)=>assert.ok(Math.abs(v-buffer[i+16]!)<1e-7));
  }
  assert.ok(buffer.slice(0,16).every(v=>v===43) && buffer.slice(32).every(v=>v===43));
});

test("an obscured neighbour cannot block a visible greeting, and the last pair yields a turn",()=>{
  const group=createFaunaCompany();
  const post=buildWildsObstacleIndex([{id:"post",kind:"structure",material:"solid",position:{x:0,y:.8,z:1.5},
    radius:.25,visualScale:1,shape:{kind:"box",halfX:.2,halfY:.8,halfZ:.2}}]);
  function draw(now:number,hidden:boolean){
    beginFaunaCompany(group,now,true);
    noteFaunaMember(group,"a","meadow-goat",first,0,0,false);
    noteFaunaMember(group,"b","hare",{x:0,y:0,z:2},Math.PI,.5,false);
    // C is side-on to A. It can answer but will not initiate.
    noteFaunaMember(group,"c","hare",{x:2,y:0,z:1},Math.PI-.3,.5,false);
    finishFaunaCompany(group,now,hidden?post:undefined);
  }
  draw(0,true);
  assert.equal(group.second?.id,"c");
  // A pause forgets the previous pair. After resuming the closest can answer.
  draw(1000,false);
  assert.equal(group.first?.id,"b");
  assert.equal(group.second?.id,"a");
  for(let t=1250;t<=5500;t+=250)draw(t,false);
  assert.equal(group.first?.id,"a");
  assert.equal(group.second?.id,"c");
});

test("powered takeoff uses a single grounded passage and cannot restart in midair",async()=>{
  const {writeWildsDownwash}=await import("../src/features/play/wilds-environment-response");
  const field=createWildsEnvironmentResponse(),start={x:12,z:23};
  function step(at:number,y:number,grounded:boolean,powered:boolean,motion=1){
    settleWildsPassages(field,at,!!motion);
    writeWildsDownwash(field,start,y,grounded,powered,motion);
  }
  step(10,2,true,false);
  step(30,2.45,false,true);
  start.x+=1;
  step(80,2.5,false,true);
  const push=field.passages.find(p=>p.id==="takeoff")!;
  assert.deepEqual([push.x,push.y,push.z],[12,2,23]);
  assert.ok(push.power>0);
  for(let t=100;t<=1200;t+=20)step(t,2.9,false,true);
  assert.equal(field.passages.length,3);
  assert.ok(field.passages.every(p=>p.power===0));
  step(1220,2,true,false);step(1240,2.5,false,false);
  step(1260,2.7,false,true);
  step(1280,2,true,false);step(1850,2.6,false,true);
  step(1870,2,true,false);step(1890,2.5,false,true,0);
  assert.ok(field.passages.every(p=>!p.id));
});

test("the wind contour stays continuous and bounded over long Kai sessions",()=>{
  const start=15900000000000*KAI_PULSE_DURATION_MS/1e9;
  let max=-1,min=1,last=0;
  for(let n=0;n<7200;n++){
    const time=start+n;
    const gust=wildsPhiContour(time*.19,.6)*.44;
    assert.ok(Math.abs(gust)<1);
    assert.ok(Math.abs(gust-wildsPhiContour((time+1/60)*.19,.6)*.44)<.04);
    min=Math.min(gust,min);max=Math.max(gust,max);last=gust;
  }
  assert.ok(min<-.5 && max>.5);
  assert.equal(last,wildsPhiContour((start+7199)*.19,.6)*.44);
});
