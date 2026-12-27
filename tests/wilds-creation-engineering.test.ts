import {test} from 'node:test';
import assert from 'node:assert/strict';
import {strFromU8,unzipSync} from 'fflate';
import {creationContextFixture,creationDefinitionFixture} from './support/creation-fixtures';
import {compileCreation,verifyCreationPlan} from '../src/features/play/creation/compiler';
import {measureDesign,designSheet} from '../src/features/play/creation/measured-design';
import {reviewParts,partsCsv} from '../src/features/play/creation/design-parts';
import {assembly3mf} from '../src/features/play/creation/design-3mf';
import type {CreationNode} from '../src/features/play/creation/types';

const base=creationDefinitionFixture().nodes[0];
function fixture(nodes:CreationNode[]){
  const definition=creationDefinitionFixture({nodes});
  const compiled=compileCreation(definition,creationContextFixture({pose:{position:{x:6952,y:74,z:-46124},yaw:.72}}));
  assert.equal(compiled.status,'ready');
  const input={definition,plan:compiled.plan};
  const design=measureDesign(input),review=reviewParts(design);
  return {input,design,review};
}
test('rotated net panels meet at faces, preserve the opening and exactly fill the shell union',()=>{
  const {input,review,design}=fixture([{...base,pose:{position:{x:2,y:1,z:-3},yaw:1.3}}]);
  assert.deepEqual(review.errors,[]);
  assert.equal(review.complete,true);assert.equal(review.count,0);
  assert.equal(review.components.filter(p=>p.trimmed).length,3);
  const volume=review.components.reduce((v,p)=>v+8*p.w*p.h*p.d,0);
  const expected=4*5*3-3.7*4.7*2.7-1.2*(2.2-.15)*.15;
  assert.ok(Math.abs(expected-volume)<1e-8);
  const left=review.components.find(p=>p.label==='room:front:left')!;
  assert.ok(Math.abs(left.w*2-1.25)<1e-9);
  assert.ok(Math.abs(design.parts.find(p=>p.label===left.label)!.w*2-1.4)<1e-9);
  assert.ok(Math.abs(left.rx-(.625*Math.abs(Math.cos(1.3))+.075*Math.abs(Math.sin(1.3))))<1e-8);
  const offset=(left.x-2)*Math.cos(1.3)-(left.z+3)*Math.sin(1.3);
  assert.ok(Math.abs(offset+left.w+.6)<1e-8);
  assert.ok(verifyCreationPlan(input.plan));
});
test('review files preserve local mm, curved meshes, draft identity and separate component IDs',()=>{
  const {input,review}=fixture((['cylinder','ellipsoid','box'] as const).map((kind,i)=>({...base,
    id:'part-'+kind,shape:{kind,width:1,depth:2,height:.5},pose:{position:{x:i*3,y:1,z:4},yaw:0}})));
  const {digest}=input.plan;
  const files=unzipSync(assembly3mf(review,digest));
  assert.ok(files['_rels/.rels'] && files['[Content_Types].xml']);
  const xml=strFromU8(files['3D/3dmodel.model']);
  assert.match(xml,/unit="millimeter"/);assert.ok(xml.includes(digest));
  assert.equal(xml.match(/<triangle /g)?.length,96+528+12);
  assert.equal(xml.match(/<item /g)?.length,3);
  assert.ok(xml.includes('3000 4000 1000"'));
  assert.ok(partsCsv(review,digest).includes('1000,2000,500,3000,4000,1000'));
});
test('review flags collisions and unusable openings and escapes hostile labels',()=>{
  const extra={...base,shape:{kind:'box' as const,width:1,height:1,depth:1}};
  const {input,review}=fixture([base,{...extra,id:'room:front'},{...extra,id:'=1+2"<tag>'}]);
  assert.ok(review.count>0);
  assert.match(designSheet(input),/potential overlaps/);
  assert.ok(!designSheet(input).includes('<tag>'));
  assert.ok(partsCsv(review,input.plan.digest).includes(`"'=1+2""<tag>:body"`));
  const invalid=fixture([{...base,shape:{...base.shape,doorway:{width:1,height:2.99}}}]);
  assert.ok(invalid.review.errors.length);
  assert.throws(()=>assembly3mf(invalid.review,invalid.input.plan.digest),/design_invalid/);
});

test('parts report real base contacts and flag raised envelopes with no supporting face',()=>{
  const block={...base,shape:{kind:'box' as const,width:.3,height:.2,depth:.3}};
  const {review,input}=fixture([base,{...block,id:'resting',pose:{position:{x:0,y:.15,z:0},yaw:.7}},
    {...block,id:'suspended',pose:{position:{x:0,y:1,z:0},yaw:0},behaviors:[{id:'storage',version:1,parameters:{}}]}]);
  // The zero-allowance lintel spans the opening. Its end faces touch the
  // jambs laterally but neither jamb extends beneath it.
  assert.deepEqual(review.unseated.map(p=>p.label),['room:lintel','suspended:body']);
  assert.equal(review.components.find(p=>p.node.id==='resting')!.below.size,1);
  assert.match(designSheet(input),/Storage envelope only/);
});
