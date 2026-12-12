import test from "node:test";
import assert from "node:assert/strict";
import { projectWildsHomeResidents } from "../src/features/play/wilds-home-residents";
const base = { candidates:[{id:"c"},{id:"b"},{id:"a"},{id:"active"},{id:"foreign"}],ownedIds:["a","b","c","active"],excludedIds:["active"],shelterPosition:{x:0,z:0},player:{x:0,z:0},spaceId:"wildz.space.outer.v1" };
test("home residents cap at two owned companions and exclude active/support cards",()=>{
  assert.deepEqual(projectWildsHomeResidents(base).map(c=>c.id),["a","b"]);
  assert.deepEqual(projectWildsHomeResidents({...base,excludedIds:["active","a","b"]}).map(c=>c.id),["c"]);
  assert.deepEqual(projectWildsHomeResidents({...base,candidates:[{id:"a"},{id:"a"},{id:"foreign"}]}).map(c=>c.id),["a"]);
});
test("home residents unmount out of range or in interiors",()=>{
  assert.equal(projectWildsHomeResidents({...base,player:{x:30.1,z:0}}).length,0);
  assert.equal(projectWildsHomeResidents({...base,spaceId:"cave"}).length,0);
  assert.equal(projectWildsHomeResidents({...base,player:{x:NaN,z:0}}).length,0);
  assert.equal(projectWildsHomeResidents({...base,player:{x:30,z:0}}).length,2);
});

import { homeResidentLane, createHomeRoutine, advanceHomeRoutine } from "../src/features/play/wilds-home-residents";
import { writeTrailLead } from "../src/features/play/companion-presence";

test("daily porch guests rotate only through eligible residents",()=>{
  assert.deepEqual(projectWildsHomeResidents({...base,day:2}).map(card=>card.id),["c","a"]);
  assert.deepEqual(projectWildsHomeResidents({...base,day:1,excludedIds:["a","active"]}).map(card=>card.id),["c","b"]);
});

test("porch movement needs swept clearance both ways and rests when movement is unsafe",()=>{
  const home={x:0,z:0};
  assert.equal(homeResidentLane(home,0,(_from,_to,_mode,out)=>{out.allowed=false},()=>0),null);
  const oneWay=homeResidentLane(home,0,(from,to,_mode,out)=>{out.allowed=to.z>=from.z;out.y=0;},()=>0);
  assert.equal(oneWay?.length,0);
  const lane=homeResidentLane(home,0,(_a,_b,_mode,out)=>{out.allowed=true;out.y=0;},()=>0)!;
  assert.ok(lane.length>0);
  for(const [recovering,rain,still] of [[false,true,false],[true,false,false],[false,false,true],[false,false,false]] as const){
    const r=createHomeRoutine();
    for(let i=0;i<120;i++) advanceHomeRoutine(r,lane,{x:0,z:5},0,i/60,1/60,false,recovering,rain,still,true);
    assert.equal(r.distance>0,!recovering && !rain && !still);
    assert.ok(r.phase<=1 && r.phase>=0);
    const prior=r.distance;
    for(let i=0;i<150;i++) advanceHomeRoutine(r,lane,{x:0,z:5},0,2+i/60,1/60,false,recovering,true,still,true);
    assert.ok(r.phase<.001 && r.distance>=prior);
  }
});

test("formation initiative eases into sustained movement without absorbing a teleport",()=>{
  const lead={x:0,z:0};
  for(let i=0;i<60;i++)writeTrailLead(lead,0,-.1,.1,.3);
  assert.ok(lead.z<-.29 && lead.z>=-.3);
  writeTrailLead(lead,200,0,200,.3);
  assert.equal(lead.x,0);
});
