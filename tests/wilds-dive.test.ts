import assert from "node:assert/strict";
import test from "node:test";
import { createDiveSample, localWaterFlow, writeDiveSample } from "../src/features/play/wilds-dive";
import { createWildsVerticalTraversalState } from "../src/features/play/wilds-vertical-traversal";

test("bubble drift and companion share local current, safe depth and surface attenuation", () => {
  const point = {x:0,y:0,z:0};
  const pool = {id:"p",siteKey:"a",spaceId:"lake",kind:"pool" as const,center:point,halfExtents:{x:2,y:1,z:2},
    source:point,lip:{...point,x:-3},flowPath:[],pool:point,current:.6};
  assert.equal(localWaterFlow([pool],"other",0,0),undefined);
  assert.equal(localWaterFlow([pool],"lake",3,0),undefined);
  const flow = localWaterFlow([pool],"lake",0,0);
  const sample = createDiveSample();
  const vertical = {...createWildsVerticalTraversalState(),worldY:-2,offset:2,safeMin:1};
  const wind = {windX:3,windZ:0};
  writeDiveSample(sample,vertical,0,flow,wind,true);
  assert.equal(sample.clearance,1);
  assert.equal(sample.depth,2);
  assert.equal(sample.dx,.6);
  writeDiveSample(sample,vertical,0,undefined,wind,false);
  const shallow = sample.dx;
  assert.equal(sample.bubbles,false);
  writeDiveSample(sample,{...vertical,worldY:-5},0,undefined,wind,false);
  assert.ok(sample.dx < shallow);
});

import { createSwimWake, writeSwimWake } from "../src/features/play/wilds-dive";

test("swim wake follows travel, floats free after a turn and clears on surfacing or teleport",()=>{
  const water={...createDiveSample(),bubbles:true,dx:.1};
  const actor={x:2,y:-2,z:1,spaceId:"outer"};
  const player={x:0,z:0};
  const wake=createSwimWake(),positions=new Float32Array(30);
  const frame=()=>writeSwimWake(wake,actor,water,0,1/60,player,-3,positions);
  for(let i=0;i<180;i++)assert.equal(frame(),0);
  for(let i=0;i<5;i++){actor.x+=.05;frame();}
  assert.equal(frame(),1);
  const x=positions[0]!,y=positions[1]!,z=positions[2]!;
  actor.z+=.25;
  assert.equal(frame(),2);
  assert.ok(positions[1]!>y && positions[0]!>x && Math.abs(positions[2]!-z)<.01);
  for(let i=0;i<70;i++)frame();
  assert.equal(frame(),0);
  actor.x+=.3;
  assert.equal(frame(),1);
  actor.x+=30;
  assert.equal(frame(),0);
  actor.y=.1;
  assert.equal(frame(),0);
  actor.y=-2;
  water.bubbles=false;
  actor.x+=.6;
  assert.equal(frame(),0);
});
