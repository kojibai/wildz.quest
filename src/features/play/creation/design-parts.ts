import { overlapsCreationSolids, type CreationSolid } from './geometry';
import { coincident, faceContact, type Interface } from './design-interfaces';
import type { measureDesign } from './measured-design';

type Measured = ReturnType<typeof measureDesign>;
type Part = Measured['parts'][number];
export const mm = (value:number) => String(Math.round(value*1e6)/1000);

// The game uses overlapping collision volumes at the two front corners and
// above the opening. Keep their union, with one owner per volume. Side walls
// run through to the front and the roof spans the full width. Zero allowance.
function panel(p:Part) {
  if (p.node.shape.kind !== 'shell') return p;
  const role = p.label.slice(p.node.id.length+1);
  const half = (p.node.shape.thickness ?? .15)/2;
  if (role === 'lintel') return {...p, y:p.y-half, h:p.h-half};
  if (role !== 'front:left' && role !== 'front:right') return p;
  const shift = role === 'front:left' ? half : -half;
  const c=Math.cos(p.angle),s=Math.sin(p.angle),w=p.w-half;
  return {...p, x:p.x+shift*c, z:p.z-shift*s, w,
    rx:Math.abs(c)*w+Math.abs(s)*p.d,rz:Math.abs(s)*w+Math.abs(c)*p.d};
}

function specification(p:Part) {
  if (p.node.behaviors.some(b=>b.id==='storage')) return 'Storage envelope only. Define cavity, stock and hardware.';
  if (p.node.behaviors.some(b=>b.id==='bed') || /pillow|mattress|cushion/i.test(p.node.id)) return 'Bedding envelope. Specify padding and covering separately.';
  if (p.node.behaviors.some(b=>b.id==='joint'||b.id==='actuator')) return 'Specify motion limits, mounting and running clearances.';
  if (p.node.shape.kind==='shell') return 'Nominal panel. Confirm panel subdivision, grade and joints.';
  return 'Confirm material, stock, tolerances and connections.';
}

export function reviewParts(design: Measured) {
  const errors:string[] = [], clashes:string[] = [];
  const components = design.parts.map((source,i)=>{
    const part=panel(source);
    const id='P'+String(i+1).padStart(4,'0');
    if (![part.x,part.y,part.z,part.angle,part.w,part.d,part.h].every(Number.isFinite) ||
        Math.min(part.w,part.d,part.h) <= 0) errors.push(id+' has invalid dimensions.');
    const solid:CreationSolid={id,center:{x:part.x,y:part.y,z:part.z},yaw:part.angle,
      halfExtents:{x:part.w,y:part.h,z:part.d}};
    const reach=Math.abs(Math.cos(part.angle))*part.w+Math.abs(Math.sin(part.angle))*part.d;
    return {...part,id,solid,spec:specification(part),below:new Set<string>(),trimmed:part!==source,left:part.x-reach,right:part.x+reach};
  });
  for(const {id,shape} of design.shells) {
    const t=shape.thickness??.15;
    if (shape.doorway && shape.doorway.height<=t) errors.push(id+' has no clear doorway above its floor.');
  }

  // Bounding boxes for curved components are conservative. Limit the sweep
  // even for pathological overlapping graphs and report incomplete checks.
  const sorted=components.slice().sort((a,b)=>a.left-b.left);
  const contacts:Interface[]=[];
  let examined=0, complete=true, count=0;
  sweep: for(let i=0;i<sorted.length;i++){
    const a=sorted[i];
    for(let j=i+1;j<sorted.length && sorted[j].left<=a.right+coincident;j++){
      if(++examined>200000){complete=false;break sweep;}
      const b=sorted[j];
      const patch=faceContact(a,b);
      if(patch){
        if(contacts.length>=8192){complete=false;break sweep;}
        contacts.push(patch);
      }
      // For coincident base and top planes, use the existing oriented-box
      // footprint test with the heights aligned. No structural capacity implied.
      const [low,high]=a.y<=b.y?[a,b]:[b,a];
      if(Math.abs(low.y+low.h-(high.y-high.h))<1e-7 &&
        overlapsCreationSolids(low.solid,{...high.solid,center:{...high.solid.center,y:low.y}})){
        high.below.add(low.id);
      }
      if(!overlapsCreationSolids(a.solid,b.solid))continue;
      count++;
      if(clashes.length<12)clashes.push(a.id+' / '+b.id);
    }
  }
  const unseated=complete ? components.filter(p=>!p.below.size && p.y-p.h>design.bounds.base+1e-7) : [];
  // Only a flat, positive-area contact can connect two levels. Curved
  // envelopes and lateral contacts are deliberately outside this graph.
  const flatBelow=new Map<string,string[]>();
  for(const patch of contacts){
    if(patch.faceA!=='base'&&patch.faceB!=='base')continue;
    const [high,low]=patch.faceA==='base'?[patch.a,patch.b]:[patch.b,patch.a];
    const below=flatBelow.get(high)??[];
    below.push(low);
    flatBelow.set(high,below);
  }
  // One predecessor per component keeps the export linear for tall stacks.
  const toBase=new Map<string,string>();
  for(const p of components.slice().sort((a,b)=>a.y-b.y)){
    if(p.curved)continue;
    if(Math.abs(p.y-p.h-design.bounds.base)<=coincident)toBase.set(p.id,'datum');
    else {
      const next=flatBelow.get(p.id)?.find(id=>toBase.has(id));
      if(next)toBase.set(p.id,next);
    }
  }
  const interrupted=complete?components.filter(p=>flatBelow.has(p.id)&&!toBase.has(p.id)):[];
  return {components,errors,clashes,count,complete,unseated,contacts,flatBelow,toBase,interrupted};
}
export type Review = ReturnType<typeof reviewParts>;

export function partsCsv(review:Review,reference:string) {
  // Spreadsheet programs can interpret user-chosen labels as formulas.
  const cell=(text:string)=>'"'+(/^[\s\u0000-\u001f]*[=+@-]/.test(text)?"'":"")+text.replaceAll('"','""').replace(/[\r\n]/g,' ')+'"';
  const header='Part,Model label,Game material,Form,Width mm,Depth mm,Height mm,Centre X mm,Centre Z mm,Base Y mm,Clockwise degrees,Geometry,Envelopes directly below,Specification needed,Status,Draft';
  const rows=review.components.map(p=>[p.id,cell(p.label),cell(p.node.material),p.node.shape.kind,
    ...[2*p.w,2*p.d,2*p.h,p.x,p.z,p.y-p.h].map(mm),Number((p.angle*180/Math.PI).toFixed(6)),
    p.trimmed?'Net shell panel':p.curved?'Curved envelope':'Model solid',cell(review.complete?[...p.below].join(' '):'Partial scan'),cell(p.spec),'Review only - no allowances',cell(reference)].join(','));
  return [header,...rows,''].join('\r\n');
}
