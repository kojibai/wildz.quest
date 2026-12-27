import { homeClauses, readDesignLanguage } from '../../../lib/receiz/creation-language';
import { metricPrompt } from '../../../lib/receiz/creation-layout';
import { dimensions, type Dimensions } from '../../../lib/receiz/creation-measures';
import { verifyCreationPlan, type CreationPlan } from './compiler';
import { parseCreationDefinition } from './definition';
import { reviewParts, mm, type Review } from './design-parts';
import { deriveCreationGeometry } from './geometry';
import { creationNodePoses } from './projection';
import type { CreationDefinition, CreationNode } from './types';

export type DesignRequest = {definition:CreationDefinition;plan:CreationPlan;message?:string;requestId?:string|null};
const escape = (text:string) => text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');

const sizes = (...values:number[]) => values.map(mm).join(' × ');

// The plan is a read-only illustration. Resolve component transforms from the
// definition and use the compiled solids, including split walls and lintels.
export function measureDesign(input:DesignRequest) {
  const definition=parseCreationDefinition(input.definition), {plan}=input;
  if(plan.definitionDigest!==definition.digest || !verifyCreationPlan(plan)) throw Error('creation_sheet_plan_changed');
  const nodes=new Map(definition.nodes.map(node=>[node.id,node]));
  const poses=creationNodePoses(definition,{position:{x:0,y:0,z:0},yaw:0});
  const c=Math.cos(plan.pose.yaw),s=Math.sin(plan.pose.yaw);
  // Compiled node order disambiguates IDs such as room and room:front.
  const seen=new Set<string>();
  const parts=plan.chunks.flatMap(chunk=>{
    const owners:CreationNode[]=[];
    for(const id of chunk.nodeIds){
      const node=nodes.get(id);
      if(!node || seen.has(id))throw Error('creation_sheet_part_missing');
      seen.add(id);
      for(const expected of deriveCreationGeometry(node,poses.get(id)!).solids){
        if(chunk.solids[owners.length]?.id!==expected.id)throw Error('creation_sheet_part_changed');
        owners.push(node);
      }
    }
    if(owners.length!==chunk.solids.length)throw Error('creation_sheet_part_missing');
    return chunk.solids.map((solid,i)=>{
      const node=owners[i];
      const dx=solid.center.x-plan.pose.position.x,dz=solid.center.z-plan.pose.position.z;
      const x=c*dx-s*dz,z=s*dx+c*dz,y=solid.center.y-plan.pose.position.y;
      const {x:w,y:h,z:d}=solid.halfExtents, angle=solid.yaw-plan.pose.yaw;
      const curved=node.shape.kind==='ellipsoid'||node.shape.kind==='cylinder';
      const cos=Math.cos(angle),sin=Math.sin(angle);
      const rx=curved?Math.hypot(w*cos,d*sin):Math.abs(w*cos)+Math.abs(d*sin);
      const rz=curved?Math.hypot(w*sin,d*cos):Math.abs(w*sin)+Math.abs(d*cos);
      return {node,label:solid.id,x,y,z,w,h,d,angle,rx,rz,curved};
    });
  });
  if(seen.size!==nodes.size)throw Error('creation_sheet_part_missing');
  if(!parts.length)throw Error('creation_sheet_empty');
  const bounds={left:Infinity,right:-Infinity,front:Infinity,back:-Infinity,base:Infinity,top:-Infinity};
  for (const p of parts) {
    bounds.left=Math.min(bounds.left,p.x-p.rx); bounds.right=Math.max(bounds.right,p.x+p.rx);
    bounds.front=Math.min(bounds.front,p.z-p.rz); bounds.back=Math.max(bounds.back,p.z+p.rz);
    bounds.base=Math.min(bounds.base,p.y-p.h); bounds.top=Math.max(bounds.top,p.y+p.h);
  }
  // Only attribute a measurement to the exact local first request. Restores,
  // edits and generated alternatives carry no reliable per-axis provenance.
  let supplied:Dimensions|undefined;
  const shells=definition.nodes.filter(n=>n.shape.kind==='shell');
  if(input.message && definition.seed==='local:'+input.requestId && shells.length===1){
    try { supplied=dimensions(homeClauses(metricPrompt(readDesignLanguage(input.message).text)).home); }
    catch { /* Display the measured model without guessing the request. */ }
  }
  return {parts,bounds,poses,shells,supplied};
}

type Measured=ReturnType<typeof measureDesign>;
function drawing({parts,bounds:b}:Measured,top:boolean) {
  const width=b.right-b.left,height=top?b.back-b.front:b.top-b.base;
  const scale=Math.min(400/width,260/height), w=width*scale,h=height*scale;
  const paths=[...parts].sort((a,b)=>top?a.y-b.y:b.z-a.z).map(p=>{
    const suffix=p.label.slice(p.node.id.length+1);
    if(top && p.node.shape.kind==='shell' && ['floor','roof','lintel'].includes(suffix))return '';
    const x=(p.x-b.left)*scale,y=(top?b.back-p.z:b.top-p.y)*scale;
    const a=(top?p.w:p.rx)*scale,d=(top?p.d:p.h)*scale;
    const fill=p.node.material==='stone'?'#c5d3d2':p.node.material==='hay'?'#f4d888':'#ddb285';
    const outline=p.node.shape.kind==='ellipsoid'||(top&&p.curved)
      ? '<ellipse rx="'+a+'" ry="'+d+'"/>'
      : '<rect x="'+(-a)+'" y="'+(-d)+'" width="'+(a*2)+'" height="'+(2*d)+'"/>';
    return '<g stroke="#21483e" stroke-width=".8" fill="'+fill+'" fill-opacity=".76" transform="translate('+x+' '+y+') rotate('+(top?p.angle*180/Math.PI:0)+')"><title>'+escape(p.label)+'</title>'+outline+'</g>';
  }).join('');
  return '<figure><figcaption>'+(top?'Plan · front at bottom':'Front elevation')+'</figcaption>'+
    '<svg viewBox="-66 -38 '+(w+100)+' '+(h+60)+'" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="'+(top?'Plan':'Front elevation')+'">'+paths+
    '<path stroke="#426d64" fill="none" d="M0 -10H'+w+' M0 -15v10 M'+w+' -15v10 M-10 0V'+h+' M-15 0h10 M-15 '+h+'h10"/>'+
    '<g font-size="14" text-anchor="middle" fill="#183b35"><text y="-17" x="'+w/2+'">'+mm(width)+'</text><text transform="translate(-17 '+h/2+') rotate(-90)">'+mm(height)+'</text></g></svg></figure>';
}
function roomNotes(room:CreationNode,measured:Measured) {
  const {shape:r}=room,t=r.thickness??.15, opening=r.doorway;
  const values=(['width','depth','height','thickness'] as const).map(axis=>{
    const value=r[axis]??t;
    const given=measured.supplied?.[axis];
    const source=given===undefined?(measured.supplied?'Planner choice':'Confirm'):Math.abs(given-value)<1e-8?'Matches request':'Check request';
    return '<div>'+axis+'<b>'+mm(value)+'</b><small>'+source+'</small></div>';
  });
  return '<section><h2>'+escape(room.id)+'</h2><div class="metrics">'+values.join('')+'</div><p>Inside faces '+sizes(r.width-2*t,r.depth-2*t,r.height-2*t)+
    (opening?' · Shell opening '+sizes(opening.width,opening.height-t)+' clear above floor · Lintel underside '+mm(opening.height)+' above shell base':'')+
    ' · Floor level '+mm(measured.poses.get(room.id)!.position.y+t)+'</p></section>';
}
function notes(review:Review) {
  const checks=review.errors.map(escape);
  if(review.count)checks.push(review.count+' potential overlaps between part envelopes. Inspect '+review.clashes.join(', ')+(review.count>review.clashes.length?' and more.':'.'));
  if(!review.complete)checks.push('Large assembly. Only a partial clash check was possible.');
  const net=review.components.filter(p=>p.trimmed);
  const warnings=new Map<string,string[]>();
  for (const p of review.components) {
    if(p.node.shape.kind==='shell' || (!p.node.behaviors.length && !/pillow|mattress|cushion/i.test(p.node.id)))continue;
    const group=warnings.get(p.spec)??[];
    group.push(p.id);
    warnings.set(p.spec,group);
  }
  return '<section><h2>Fit review</h2><p>'+(checks.join(' ')||'No overlapping part envelopes detected.')+
    ' Curves use enclosing boxes. Contact alone does not establish structural support.</p>'+
    (net.length?'<p>Net panel layout for '+net.map(p=>p.id).join(', ')+'. Side walls run to the front. Front panels fit between them and the lintel stops under the roof. No manufacturing clearance, stock allowance or joint has been added.</p>':'')+
    (review.unseated.length?'<p>Raised parts without a surface directly beneath them include '+review.unseated.map(p=>p.id).join(', ')+'. Check side fixings or add supports.</p>':'')+
    (review.interrupted.length?'<p>Parts '+review.interrupted.map(p=>p.id).join(', ')+' touch another part underneath, but the flat contacts stop before the lowest plane. Inspect the chain in Vertical contacts.csv.</p>':'')+
    '<p>The workshop ZIP lists '+review.contacts.length+' measured flat face contacts. Check each area, centre and perimeter on both mating parts. Vertical contacts.csv traces flat contacts to the lowest model plane. Curved surfaces are excluded. The DXF drawings show full-size rectangular outlines with no cutting allowances.</p>'+
    '<p>Materials are game resources. Real stock and grades are unspecified.</p>'+
    Array.from(warnings,([message,ids])=>'<p>'+ids.join(', ')+' · '+message+'</p>').join('')+
    '<p>Before release, resolve stock sizes and grades, connections, support and loads, tolerances, tool clearances and installation sequence. Confirm foundations and local requirements for buildings.</p></section>';
}

export function designSheet(input:DesignRequest) {
  const design=measureDesign(input);
  return renderDesignSheet(input,design,reviewParts(design));
}

export function renderDesignSheet(input:DesignRequest,design:Measured,review:Review) {
  const {components:parts}=review,{bounds:b}=design;
  const illustration=review.errors.length?design:{...design,parts};
  const stages=new Map(input.plan.stages.flatMap((ids,i)=>ids.map(id=>[id,i+1] as const)));
  const rows=parts.map(p=>'<tr><td>'+p.id+' · '+escape(p.label)+'</td><td>'+escape(p.node.material)+' · '+escape(p.node.shape.kind)+'</td><td>'+
    sizes(2*p.w,2*p.d,2*p.h)+'</td><td>'+[p.x,p.z,p.y-p.h].map(mm).join(' / ')+'</td><td>'+Number((p.angle*180/Math.PI).toFixed(3))+'°</td><td>'+
    stages.get(p.node.id)+' · '+escape(p.node.supports.join(', ')||'—')+'</td></tr>').join('');
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
    '<meta http-equiv="Content-Security-Policy" content="default-src &#39;none&#39;; style-src &#39;unsafe-inline&#39;"><title>Wildz · Measured design</title><style>'+
    'body{font:14px/1.5 system-ui,sans-serif;color:#163d35;background:#fffefa;margin:0 auto;padding:clamp(14px,4vw,38px);max-width:1060px}h1,h2,figure,p{margin:0 0 12px}header{border-bottom:2px solid;padding-bottom:12px}h1{font:500 clamp(22px,4vw,36px) Georgia,serif;margin:8px 0}h2{font-size:18px}strong,figcaption{letter-spacing:.1em;text-transform:uppercase;font-size:11px}aside{background:#f5eddf;padding:12px 14px;border-left:3px solid #945b25;margin:16px 0}main,.metrics{display:grid;grid-template-columns:repeat(2,1fr);gap:12px}figure{padding:14px;background:#f0f4ee}svg{display:block;width:100%;height:265px}section{margin-top:16px;break-inside:avoid}.metrics{grid-template-columns:repeat(4,1fr);margin-bottom:8px}.metrics div{border-top:1px solid #94b0a8;padding-top:6px;text-transform:capitalize}b,small{display:block}b{font-size:20px}article{overflow:auto}table{border-collapse:collapse;width:100%;font-size:12px;font-variant-numeric:tabular-nums}tr{break-inside:avoid}td,th{text-align:left;border-bottom:1px solid #d6dfda;padding:8px;vertical-align:top}th{background:#e0ebe4}td{overflow-wrap:anywhere}td:nth-child(3),td:nth-child(4){white-space:nowrap}footer{margin-top:16px;overflow-wrap:anywhere;font:11px monospace}@media screen and (max-width:650px){main{grid-template-columns:1fr}.metrics{grid-template-columns:1fr 1fr}table{min-width:710px}}@media print{body{padding:0;font-size:10pt}table{font-size:8pt}td,th{padding:4px}article{overflow:visible}svg{height:180px}main{break-inside:avoid}}'+
    '</style></head><body><header><strong>Wildz / Design review &nbsp; · &nbsp; millimetres</strong><h1>Measured design</h1>Overall width × depth × height &nbsp; '+sizes(b.right-b.left,b.back-b.front,b.top-b.base)+' mm</header>'+
    '<aside>Concept for review only. Confirm all dimensions, materials, loads, joints, clearances, tolerances and local requirements with a qualified professional before building or manufacturing.</aside>'+
    '<main>'+drawing(illustration,true)+drawing(illustration,false)+'</main><p>Views show the whole design, including overlapping levels. Plan omits shell floors, roofs and lintels. Use written dimensions. Do not scale the drawings.</p>'+
    design.shells.map(room=>roomNotes(room,design)).join('')+
    notes(review)+'<section><h2>Review parts · '+parts.length+'</h2><p>Dimensions follow each part’s own axes. Positions use the design origin, with X to the right, Z toward the back and Y upward. X and Z locate the centre. Y locates the base. Positive turns are clockwise in plan. In the 3MF assembly, X runs right, Y runs back and Z runs up.</p></section>'+
    '<article><table><thead><tr><th>Part</th><th>Game material · form</th><th>W × D × H</th><th>X / Z / Y</th><th>Turn</th><th>Stage · supports</th></tr></thead><tbody>'+rows+'</tbody></table></article>'+
    '<p>Part numbers match the CSV and 3MF files. Curves use their bounding sizes. Game stages and support links describe the model only. Fabrication allowances, grades and connection specifications remain open.</p>'+
    '<footer>Draft reference &nbsp; '+escape(input.plan.digest)+'</footer></body></html>';
}
