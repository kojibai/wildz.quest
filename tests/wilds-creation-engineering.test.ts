import {smallPlacement} from '../src/features/play/creation/preview-budget';
import {workshopArchive,nominalProfiles} from '../src/features/play/creation/design-workshop';
import {faceContact} from '../src/features/play/creation/design-interfaces';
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

test('the measured lintel contacts the roof and two jamb faces, with no invented bearing',()=>{
  const {review}=fixture([{...base,pose:{position:{x:5,y:3,z:-4},yaw:1.2}}]);
  const lintel=review.components.find(p=>p.label==='room:lintel')!;
  const connections=review.contacts.filter(j=>j.a===lintel.id||j.b===lintel.id);
  assert.deepEqual(connections.map(j=>j.a===lintel.id?j.faceA:j.faceB).sort(),['left','right','top']);
  for(const j of connections){
    const face=j.a===lintel.id?j.faceA:j.faceB;
    assert.ok(Math.abs(j.area-(face==='top'?1.2*.15:.65*.15))<1e-8);
  }
});

test('face clipping measures skewed footprints and rejects edge, gap and curved proxy contacts',()=>{
  const a={id:'a',x:2,y:1,z:3,w:1,h:1,d:1,angle:0,curved:false};
  const b={...a,id:'b',y:3,angle:Math.PI/4};
  const overlap=faceContact(a,b)!;
  assert.ok(Math.abs(overlap.area-8*(Math.SQRT2-1))<1e-8);
  assert.deepEqual([overlap.x,overlap.y,overlap.z],[2,2,3]);
  assert.equal(faceContact(a,{...b,y:3.00001}),null);
  assert.equal(faceContact(a,{...b,curved:true}),null);
  assert.equal(faceContact(a,{...b,angle:0,x:4}),null);
  const side=faceContact(a,{...b,y:1,x:4,angle:Math.PI/2})!;
  assert.deepEqual([side.faceA,side.faceB,side.area],['right','front',4]);
});

test('workshop profiles keep axes, member counts and nominal sizes and exclude curved meshes',()=>{
  const {review,input}=fixture([base,{...base,id:'ball',shape:{kind:'ellipsoid',width:.4,height:.4,depth:.4}}]);
  const {groups,excluded}=nominalProfiles(review);
  assert.equal(groups.length,5);
  assert.deepEqual(excluded,['P0009']);
  assert.deepEqual(groups.flatMap(g=>g.members).sort(),review.components.slice(0,8).map(p=>p.id));
  assert.deepEqual(groups[0].fields.slice(0,6),['5000','4000','150','depth','width','height']);
  assert.deepEqual(groups[0].members,['P0001','P0002']);
  const files={html:designSheet(input),csv:partsCsv(review,input.plan.digest),model:assembly3mf(review,input.plan.digest)};
  const bundle=unzipSync(workshopArchive(review,files,input.plan.digest));
  assert.deepEqual(bundle['Assembly.3mf'],files.model);
  assert.equal(strFromU8(bundle['Parts.csv']),files.csv);
  assert.equal(strFromU8(bundle['Plan.html']),files.html);
  assert.equal(strFromU8(bundle['Interfaces.csv']).trim().split('\r\n').length,review.contacts.length+1);
  for(const g of groups){
    const drawing=strFromU8(bundle['Profiles/'+g.name+'.dxf']);
    assert.ok(drawing.includes('$INSUNITS\r\n70\r\n4\r\n'));
    assert.ok(drawing.includes('90\r\n4\r\n70\r\n1\r\n'));
    assert.ok(drawing.includes('10\r\n'+g.fields[0]+'\r\n20\r\n'+g.fields[1]+'\r\n'));
  }
});

test('two pages of curved geometry fit the bounded placement path without reducing detail',()=>{
  const {input}=fixture([base,{...base,id:'ball',shape:{kind:'ellipsoid',width:.4,height:.4,depth:.4}}]);
  const plan=input.plan;
  assert.ok(plan.chunks.some(c=>c.positions.length>4096));
  assert.ok(smallPlacement(plan));
  const page=plan.chunks[0];
  assert.equal(smallPlacement({...plan,chunks:[page,page,page]}),false);
  assert.equal(smallPlacement({...plan,chunks:[{...page,positions:new Float32Array(32769)}]}),false);
});

test('contact perimeter vertices reconstruct the same joint from both rotated members',()=>{
  const {review,input}=fixture([{...base,pose:{position:{x:2,y:1,z:-3},yaw:1.3}}]);
  const archive=unzipSync(workshopArchive(review,{html:'',csv:''},input.plan.digest));
  const rows=strFromU8(archive['Contact outlines.csv']).trim().split('\r\n').slice(1);
  assert.ok(rows.length>=4*review.contacts.length);
  for(const row of rows){
    const values=row.split(',');
    for(const i of [0,1]){
      const p=review.components.find(p=>p.id===values[2*i])!;
      const [x,z,y]=values.slice(8+i*3,11+i*3).map(v=>Number(v)/1000);
      const c=Math.cos(p.angle),s=Math.sin(p.angle);
      assert.ok(Math.abs(p.x+(x-p.w)*c+(z-p.d)*s-Number(values[5])/1000)<.000002);
      assert.ok(Math.abs(p.z-(x-p.w)*s+(z-p.d)*c-Number(values[6])/1000)<.000002);
      assert.ok(Math.abs(p.y+y-p.h-Number(values[7])/1000)<.000002);
    }
  }
  const a={id:'a',x:2,y:1,z:3,w:1,h:1,d:1,angle:0,curved:false};
  const joint=faceContact(a,{...a,id:'b',y:3,angle:Math.PI/4})!;
  assert.equal(joint.perimeter.length,8);
  assert.ok(joint.perimeter.every(p=>p.y===2));
});

test('flat contact chain stops at a suspended block even if the upper member touches it',()=>{
  const block=(id:string,y:number):CreationNode=>({...base,id,shape:{kind:'box',width:.5,height:.2,depth:.5},pose:{position:{x:0,y,z:0},yaw:.3}});
  const {review,input}=fixture([base,block('resting',.15),block('onResting',.35),block('floating',1),block('onFloating',1.2)]);
  const id=(name:string)=>review.components.find(p=>p.node.id===name)!.id;
  assert.equal(review.toBase.get(id('onResting')),id('resting'));
  assert.equal(review.toBase.get(review.toBase.get(id('resting'))!),'datum');
  assert.equal(review.toBase.has(id('onFloating')),false);
  assert.deepEqual(review.interrupted.map(p=>p.id),[id('onFloating')]);
  const files=unzipSync(workshopArchive(review,{html:'',csv:''},input.plan.digest));
  assert.match(strFromU8(files['Vertical contacts.csv']),/Interrupted below/);
  assert.match(designSheet(input),/flat contacts stop/);
});

test('workshop diagrams show both sides of every flat contact with stable part links and no active content',()=>{
  const {review,input}=fixture([{...base,pose:{position:{x:2,y:1,z:-3},yaw:1.3}},{...base,id:'ball',shape:{kind:'ellipsoid',width:.4,height:.4,depth:.4}}]);
  review.components[0].label='<script>alert(1)</script>';
  const files=unzipSync(workshopArchive(review,{html:'',csv:''},input.plan.digest));
  const book=strFromU8(files['Contact drawings.html']);
  assert.equal(book.match(/<article /g)?.length,9);
  assert.equal(book.match(/<polygon /g)?.length,2*review.contacts.length);
  assert.equal(book.match(/<svg /g)?.length,8*6);
  assert.match(book,/Curved part/);
  assert.match(book,/&lt;script&gt;/);
  assert.doesNotMatch(book,/<script|NaN|Infinity/);
  for(const p of review.components){
    assert.ok(book.includes('id="'+p.id+'"'));
    assert.ok(book.includes('href="#'+p.id+'"'));
  }
  assert.match(book,/4000 × 5000 mm/);
  assert.ok(book.includes(input.plan.digest));
});
