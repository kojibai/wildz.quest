import { strToU8, zipSync } from 'fflate';
import { mm, type Review } from './design-parts';

import { faceBook, localOffsets } from './design-faces';
export { localOffsets } from './design-faces';

function contactOutlines(review:Review){
  const parts=new Map(review.components.map(p=>[p.id,p]));
  const rows=['Part A,Face A,Part B,Face B,Vertex,X mm,Z mm,Y mm,A from left mm,A from front mm,A from base mm,B from left mm,B from front mm,B from base mm'];
  for(const joint of review.contacts){
    const a=parts.get(joint.a)!,b=parts.get(joint.b)!;
    joint.perimeter.forEach((point,i)=>{
      rows.push([joint.a,joint.faceA,joint.b,joint.faceB,i+1,mm(point.x),mm(point.z),mm(point.y),
        ...localOffsets(a,point),...localOffsets(b,point)].join(','));
    });
  }
  return strToU8([...rows,''].join('\r\n'));
}

// One closed full-size outline, on its own layer. The drawing origin is the
// lower left of the nominal blank. All tokens come from generated IDs and
// dimensions. User labels stay out of commands, layers and filenames.
function rectangle(id:string,width:string,height:string) {
  const pairs=[
    0,'SECTION',2,'HEADER',9,'$ACADVER',1,'AC1015',9,'$INSUNITS',70,4,
    9,'$MEASUREMENT',70,1,9,'$EXTMIN',10,0,20,0,30,0,9,'$EXTMAX',10,width,20,height,30,0,
    9,'$HANDSEED',5,'100',0,'ENDSEC',
    0,'SECTION',2,'ENTITIES',0,'LWPOLYLINE',5,'20',100,'AcDbEntity',8,id,
    100,'AcDbPolyline',90,4,70,1,
    10,0,20,0,10,width,20,0,10,width,20,height,10,0,20,height,
    0,'ENDSEC',0,'EOF',''
  ];
  return strToU8(pairs.join('\r\n'));
}

export function nominalProfiles(review:Review) {
  const groups=new Map<string,{name:string;members:string[];fields:string[]}>();
  const excluded:string[]=[];
  for(const p of review.components){
    const shell=p.node.shape.kind==='shell';
    const plain=p.node.shape.kind==='box' && !p.node.behaviors.length &&
      !/mattress|pillow|cushion/i.test(p.node.id);
    if(!shell&&!plain){excluded.push(p.id);continue;}
    // Width, depth and height remain distinct. Never merge a rotated stock
    // orientation or model resource just because the outlines happen to fit.
    const axes=[{name:'width',size:p.w},{name:'depth',size:p.d},{name:'height',size:p.h}];
    axes.sort((a,b)=>b.size-a.size);
    const sizes=axes.map(axis=>mm(2*axis.size));
    if(sizes.some(n=>Number(n)<=0)){excluded.push(p.id);continue;}
    const fields=[...sizes,...axes.map(axis=>axis.name),p.node.material,shell?'Panel':'Box'];
    const key=JSON.stringify(fields);
    const group=groups.get(key)??{name:'R'+String(groups.size+1).padStart(4,'0'),members:[],fields};
    group.members.push(p.id);
    groups.set(key,group);
  }
  return {groups:[...groups.values()],excluded};
}

export function workshopArchive(review:Review,files:{html:string;csv:string;model?:Uint8Array},reference:string){
  if(review.errors.length || !/^sha256:[a-f0-9]{64}$/.test(reference))throw Error('creation_design_invalid');
  const profiles=nominalProfiles(review);
  if(profiles.groups.length>1024)throw Error('creation_profile_capacity');
  const data:Record<string,Uint8Array>={'Plan.html':strToU8(files.html),'Parts.csv':strToU8(files.csv)};
  if(files.model)data['Assembly.3mf']=files.model;
  const blanks=['Drawing,Quantity,Member IDs,Length mm,Breadth mm,Thickness mm,Length axis,Breadth axis,Thickness axis,Game material,Envelope'];
  for(const {name,members,fields} of profiles.groups){
    data['Profiles/'+name+'.dxf']=rectangle(name,fields[0],fields[1]);
    blanks.push([name,members.length,members.join(' '),...fields].join(','));
  }
  data['Profiles.csv']=strToU8([...blanks,''].join('\r\n'));
  const rows=review.contacts.map(p=>[p.a,p.faceA,p.b,p.faceB,Number((p.area*1e6).toFixed(3)),mm(p.x),mm(p.z),mm(p.y)].join(','));
  data['Interfaces.csv']=strToU8(['Part A,Local face A,Part B,Local face B,Contact mm2,Centre X mm,Centre Z mm,Centre Y mm',...rows,''].join('\r\n'));
  data['Contact outlines.csv']=contactOutlines(review);
  const paths=['Part,Base mm,Flat contacts below,Next toward datum,Geometric check'];
  for(const p of review.components){
    const next=review.toBase.get(p.id),below=review.flatBelow.get(p.id)??[];
    const status=p.curved?'Curved envelope excluded':!review.complete?'Partial scan':
      next==='datum'?'On lowest plane':next?'Continuous flat contact':
      below.length?'Interrupted below':'No flat base contact';
    paths.push([p.id,mm(p.y-p.h),below.join(' '),next??'',status].join(','));
  }
  data['Vertical contacts.csv']=strToU8([...paths,''].join('\r\n'));
  // Keep very large assemblies within the existing mobile export budget.
  // The full point schedules remain available independently of the diagrams.
  const diagrams=review.components.length<=512 && review.contacts.length<=2048;
  if(diagrams){
    const register=new Map<string,string>();
    for(const group of profiles.groups)for(const id of group.members)register.set(id,group.name);
    data['Contact drawings.html']=strToU8(faceBook(review,reference,register));
  }
  const instructions=[
    'WILDZ     /     ASSEMBLY REVIEW     /     MILLIMETRES',
    'Draft '+reference,'',
    'Open Plan.html for the overall layout and fit warnings. Match part IDs in Parts.csv to the 3MF objects.',
    files.model?'The assembly uses Z up. The table columns X, Z, Y correspond to assembly X, Y, Z.':'No 3MF was produced. Check mesh closure, dimensions and export size.',
    'Look up each DXF in Profiles.csv for quantity, thickness, member IDs and the local axes represented by its two sides.',
    'Each drawing is one full-size nominal rectangle. Confirm import dimensions. Stock subdivision, grain, joints, clearances, tool offsets and kerf remain unspecified.',
    'No rectangular profile for these parts: '+(profiles.excluded.join(', ')||'none')+'. Check curved and functional parts separately.',
    'Interfaces.csv reports flat box faces in contact, their shared area and the centre of that area. Curves are excluded. Centres are not drilling positions.',
    diagrams?'Open Contact drawings.html for dimensioned face maps and links between mating parts.':'Large assembly. Use the contact point schedules. Face diagrams are omitted above 512 parts or 2048 contacts.',
    'Contact outlines.csv gives each contact perimeter in assembly coordinates and as offsets on both members. Join vertices in order, then close back to 1.',
    'Each member uses its own left, front and bottom planes as zero. Offsets increase toward the right, back and top. Match width, depth and height to Profiles.csv before rotating stock.',
    'Coordinates are rounded to 0.001 mm for interchange. This precision does not specify any tolerance.',
    'Vertical contacts.csv traces one descending chain of flat contacts to the lowest model plane. Follow Next toward datum by part ID. Side fixings and curved envelopes are outside the check.',
    'The datum is a geometric reference only. Confirm actual bearing, stability and loads separately.',
    review.complete?'Geometric scan completed.':'PARTIAL SCAN. Resolve the remaining interfaces and collisions independently.',
    'Potential envelope overlaps: '+review.count+'. Raised parts without contact underneath: '+(review.complete?(review.unseated.map(p=>p.id).join(', ')||'none'):'unknown')+'.',
    'For review only. Resolve real materials, loads, supports, joints, tolerances, fabrication and approvals before any physical work.'
  ];
  data['Read me.txt']=strToU8(instructions.join('\r\n'));
  return zipSync(data,{level:3});
}
