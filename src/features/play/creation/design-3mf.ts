import { strToU8, zipSync } from 'fflate';
import { deriveCreationGeometry } from './geometry';
import { mm, type Review } from './design-parts';

const types = '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'+
  '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'+
  '<Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>';
const relationships = '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+
  '<Relationship Target="/3D/3dmodel.model" Id="rel1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>';

// Local millimetres. Build transforms preserve the assembly offsets, so each
// mesh remains useful in isolation. Swap Y and Z and reverse face winding.
function mesh(p:Review['components'][number]) {
  const shape=p.curved?p.node.shape:{kind:'box' as const,width:2*p.w,height:2*p.h,depth:2*p.d};
  const {positions}=deriveCreationGeometry({...p.node,shape},{position:{x:0,y:0,z:0},yaw:0});
  const vertices:string[]=[], triangles:string[]=[], ids=new Map<string,number>();
  const edges=new Set<string>();
  function vertex(i:number) {
    const [x,y,z]=[positions[i],positions[i+2],positions[i+1]].map(mm);
    const xml='<vertex x="'+x+'" y="'+y+'" z="'+z+'"/>';
    const id=ids.get(xml);
    if(id!==undefined)return id;
    ids.set(xml,vertices.length);
    return vertices.push(xml)-1;
  }
  function edge(a:number,b:number) {
    const key=a+':'+b;
    if(a===b||edges.has(key))throw Error('creation_mesh_degenerate');
    edges.add(key);
  }
  for(let i=0;i<positions.length;i+=9){
    const a=vertex(i),b=vertex(i+6),c=vertex(i+3);
    edge(a,b);edge(b,c);edge(c,a);
    triangles.push('<triangle v1="'+a+'" v2="'+b+'" v3="'+c+'"/>');
  }
  for(const key of edges){
    const [a,b]=key.split(':');
    if(!edges.has(b+':'+a))throw Error('creation_mesh_open');
  }
  return '<mesh><vertices>'+vertices.join('')+'</vertices><triangles>'+triangles.join('')+'</triangles></mesh>';
}

export function assembly3mf(review:Review,reference:string) {
  if(review.errors.length || !/^sha256:[a-f0-9]{64}$/.test(reference))throw Error('creation_design_invalid');
  const items:string[]=[], objects:string[]=[];
  let triangles=0;
  for(const p of review.components){
    triangles+=p.curved?(p.node.shape.kind==='cylinder'?96:528):12;
    if(triangles>120000)throw Error('creation_export_capacity');
    const id=objects.length+1;
    const c=Math.cos(p.angle).toFixed(12),s=Math.sin(p.angle).toFixed(12);
    const transform=[c,-Number(s),0,s,c,0,0,0,1,mm(p.x),mm(p.z),mm(p.y-p.h)].join(' ');
    objects.push('<object id="'+id+'" type="model" name="'+p.id+'">'+mesh(p)+'</object>');
    items.push('<item objectid="'+id+'" transform="'+transform+'"/>');
  }
  const model='<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">'+
    '<metadata name="Title">Wildz assembly for review only</metadata><metadata name="Description">Draft '+reference+
    '. Check interfaces, materials and tolerances. Possible envelope clashes '+review.count+
    (review.complete?'':' (partial scan)')+'.</metadata><resources>'+objects.join('')+'</resources><build>'+items.join('')+'</build></model>';
  return zipSync({'[Content_Types].xml':strToU8(types),'_rels/.rels':strToU8(relationships),
    '3D/3dmodel.model':strToU8(model)},{level:3});
}
