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
