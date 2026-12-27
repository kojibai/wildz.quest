import assert from 'node:assert/strict';
import { test } from 'node:test';
import { creationDefinitionFixture } from './support/creation-fixtures';
import { compileCreation, verifyCreationPlan } from '../src/features/play/creation/compiler';
import { createCreationPreview } from '../src/features/play/creation/preview';
const context={worldId:'wildz',spaceId:'surface',sourceHead:`sha256:${'a'.repeat(64)}`,pose:{position:{x:0,y:0,z:0},yaw:0},budget:{timber:10000,stone:10000},techniques:['assembly','masonry'],physical:[],quality:'low' as const};
test('keeps compiled previews nonphysical',()=>{const r=compileCreation(creationDefinitionFixture(),context);assert.equal(r.status,'ready');if(r.status==='ready'){const preview=createCreationPreview(r.plan);assert.equal(preview.physical,false);assert.equal(preview.writes,0);assert.deepEqual(r,compileCreation(creationDefinitionFixture(),context));}});
test('derives costs from real geometry and blocks shortages and unknown behavior',()=>{const d=creationDefinitionFixture();const r=compileCreation(d,{...context,budget:{timber:0}});assert.equal(r.status,'blocked');if(r.status==='blocked')assert.ok(r.blockers.some((b: {code:string})=>b.code==='resources'));assert.equal(compileCreation(creationDefinitionFixture({nodes:[{...d.nodes[0],behaviors:[{id:'make-infinite-money',version:1,parameters:{}}]}]}),context).status,'blocked');});
test('preserves room openings and rotated stairs in physical derivation',()=>{const d=creationDefinitionFixture();const r=compileCreation(d,context);assert.equal(r.status,'ready');if(r.status==='ready'){const c=r.plan.chunks[0];assert.equal(c.interiors.length,1);assert.equal(c.connections[0].width,1.2);assert.ok(c.solids.every((s: {center:{x:number;y:number;z:number}})=>!(Math.abs(s.center.x)<.6&&s.center.z<0&&s.center.y<2.2&&s.center.y>.15)));}const stairs=creationDefinitionFixture({nodes:[{...d.nodes[0],shape:{kind:'catalog',piece:'stair-flight',width:2,height:3,depth:4},pose:{position:{x:0,y:0,z:0},yaw:Math.PI/2}}]});const sr=compileCreation(stairs,context);assert.equal(sr.status,'ready');if(sr.status==='ready')assert.ok(sr.plan.chunks[0].walkable.length>1);});
test('pages large graphs and checks exact physical overlap evidence',()=>{const n=creationDefinitionFixture().nodes[0];const d=creationDefinitionFixture({nodes:Array.from({length:129},(_,i)=>({...n,id:`n${i}`,pose:{position:{x:i*10,y:0,z:0},yaw:0}}))});const r=compileCreation(d,context);assert.equal(r.status,'ready');if(r.status==='ready')assert.ok(r.plan.chunks.every((c: {nodeIds:readonly string[]})=>c.nodeIds.length<=128));const physical=[{chunkId:'world:0',head:context.sourceHead,terrain:[],solids:[{id:'rock',center:{x:0,y:1,z:0},halfExtents:{x:10,y:10,z:10},yaw:0}],walkable:[],portals:[]}];assert.equal(compileCreation(creationDefinitionFixture(),{...context,physical}).status,'blocked');});

test('repeat plan verification checks the original bytes, every vertex and all non-mesh data',()=>{
 const previous=Object.getOwnPropertyDescriptor(globalThis,'self');
 try{
  Object.defineProperty(globalThis,'self',{configurable:true,value:globalThis});
  const result=compileCreation(creationDefinitionFixture(),context);
  assert.ok(result.status==='ready');
  const {plan}=result;
  assert.ok(verifyCreationPlan(structuredClone(plan)));
  for(const field of ['normals','positions'] as const){
   const buffer=plan.chunks[0][field], index=buffer.length-1, saved=buffer[index];
   for(const bad of [saved+.25,Number.NaN,Number.POSITIVE_INFINITY]){
    buffer[index]=bad;
    assert.equal(verifyCreationPlan(plan),false);
   }
   buffer[index]=saved;
   assert.ok(verifyCreationPlan(plan));
  }
  assert.equal(verifyCreationPlan({...plan,requiredWork:plan.requiredWork+1}),false);
  assert.equal(verifyCreationPlan({...plan,chunks:plan.chunks.map(c=>({...c,materials:[]}))}),false);
  assert.equal(verifyCreationPlan({...plan,digest:'sha256:'+'0'.repeat(64)}),false);
 }finally{
  if(previous)Object.defineProperty(globalThis,'self',previous);
  else Reflect.deleteProperty(globalThis,'self');
 }
});
