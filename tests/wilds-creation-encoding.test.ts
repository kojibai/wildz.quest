import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {test} from 'node:test';
import {canonicalPortableCardJson} from '../src/features/play/portable-card';
import {constructionProofDigest} from '../src/features/play/wilds-construction-project';

import {initialWildsWorldProjection,checkpointWildsWorld,replayWildsWorld} from '../src/features/play/wilds-world-state';

const compare = new Intl.Collator('en-US').compare;
function legacy(v:unknown):unknown {
  if(Array.isArray(v))return v.map(legacy);
  if(!v||typeof v!=='object')return v;
  return Object.fromEntries(Object.entries(v).sort(([a],[b])=>compare(a,b)).map(([k,c])=>[k,legacy(c)]));
}
test('construction encoding keeps legacy bytes for reused shapes, changed fields, numeric keys and transfer clones', async t=>{
  const prior=Object.getOwnPropertyDescriptor(globalThis,'self');
  Object.defineProperty(globalThis,'self',{configurable:true,value:globalThis});
  t.after(()=>{if(prior)Object.defineProperty(globalThis,'self',prior);else Reflect.deleteProperty(globalThis,'self');});
  const assertBytes=(value:unknown)=>{
    const original=JSON.stringify(legacy(value));
    assert.equal(canonicalPortableCardJson(value),original);
    assert.equal(constructionProofDigest(value),'sha256:'+createHash('sha256').update(original).digest('hex'));
  };
  const nested={z:1,x:-0,y:3};
  const proof={seed:'z'.repeat(410),id:'same',nested,extra:[null,,undefined,Infinity,NaN,'a\u0000b']};
  for(let i=0;i<3;i++){
    assertBytes(proof);assertBytes(structuredClone(proof));nested.x++;
    assertBytes({z:1,q:2,y:3});assertBytes({z:1,y:2,x:3});
    assertBytes(JSON.parse('{"2":1,"10":2,"constructor":3,"__proto__":{"x":4},"é":5,"é":8}'));
    assertBytes(Object.freeze({id:'same',nested}));
  }
  for(let i=0;i<260;i++)assertBytes({['key'+i]:i,other:proof});
  await Promise.resolve();
  nested.y=99;assertBytes(proof);
  const world={...initialWildsWorldProjection(),consumedMaterialLots:{timber:'a'}};
  const priorCheckpoint=checkpointWildsWorld(world);
  assert.deepEqual(checkpointWildsWorld(world),priorCheckpoint);
  world.consumedMaterialLots.timber='b';
  const next=checkpointWildsWorld(world);
  assert.notEqual(next.projectionDigest,priorCheckpoint.projectionDigest);
  assert.equal(next.projectionDigest,'sha256:'+createHash('sha256').update(JSON.stringify(legacy(world))).digest('hex'));
  assert.throws(()=>replayWildsWorld([],priorCheckpoint),/checkpoint_invalid/);
});
