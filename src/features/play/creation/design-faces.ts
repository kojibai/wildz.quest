import { mm, type Review } from './design-parts';

type Part=Review['components'][number];
type Joint=Review['contacts'][number];

export function localOffsets(p:Part,point:{x:number;y:number;z:number}){
  const x=point.x-p.x,z=point.z-p.z,c=Math.cos(p.angle),s=Math.sin(p.angle);
  return [p.w+x*c-z*s,p.d+x*s+z*c,p.h+point.y-p.y].map(mm);
}

// Fixed positive datum directions on both halves of a joint. A back
// face is a coordinate diagram, never an implicitly mirrored template.
const faces=[
  ['top',0,1],['base',0,1],['front',0,2],['back',0,2],['left',1,2],['right',1,2]
] as const;
const axes=['left → right','front → back','base → top'];
const escape=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const colours=['#007a79','#b9621a','#4d61aa','#94436e','#536a24'];
const coord=(n:number)=>Number(n.toFixed(4));

function drawing(p:Part,ids:Joint[],[face,u,v]:typeof faces[number]){
  const size=[p.w,p.d,p.h].map(n=>Number(mm(2*n)));
  const width=size[u],height=size[v];
  if(!width||!height)return '<section><h3>'+face+'</h3><p>Face below export precision. Review the source.</p></section>';
  const scale=Math.min(312/width,115/height);
  const w=width*scale,h=height*scale,x=(360-w)/2,y=(159-h)/2;
  const rows:string[]=[],polygons:string[]=[];
  for(const joint of ids){
    const first=joint.a===p.id;
    if((first?joint.faceA:joint.faceB)!==face)continue;
    const mate=first?joint.b:joint.a,other=first?joint.faceB:joint.faceA;
    const points=joint.perimeter.map(pt=>localOffsets(p,pt).map(Number));
    const range=(i:number)=>{
      const values=points.map(q=>q[i]);
      return Math.min(...values)+'–'+Math.max(...values);
    };
    const colour=colours[rows.length%colours.length];
    const path=points.map(q=>coord(x+q[u]*scale)+','+coord(y+h-q[v]*scale)).join(' ');
    polygons.push('<polygon points="'+path+'" fill="'+colour+'" stroke="'+colour+'"><title>'+mate+' · '+other+'</title></polygon>');
    rows.push('<tr><td><i style="background:'+colour+'"></i><a href="#'+mate+'">'+mate+'</a> '+other+'</td><td>'+range(u)+'</td><td>'+range(v)+'</td></tr>');
  }
  return '<section><h3>'+face+' <span>'+width+' × '+height+' mm</span></h3>'+
    '<svg viewBox="0 0 360 156" role="img" aria-label="'+face+' face with '+rows.length+' contacts">'+
    '<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="#edf3ef" stroke="#49675f"/>'+
    polygons.join('')+'<circle cx="'+x+'" cy="'+(y+h)+'" r="2.6" fill="#172f2d"/></svg>'+
    '<div class="axes">U &nbsp; '+axes[u]+' &nbsp; · &nbsp; V &nbsp; '+axes[v]+'</div>'+
    (rows.length?'<table><thead><tr><th>Mate</th><th>U range</th><th>V range</th></tr></thead><tbody>'+rows.join('')+'</tbody></table>':'<p>No measured flat contact</p>')+'</section>';
}

export function faceBook(review:Review,reference:string,profiles:Map<string,string>){
  const byPart=new Map<string,Joint[]>();
  for(const joint of review.contacts)for(const id of [joint.a,joint.b]){
    const list=byPart.get(id)??[];
    list.push(joint);byPart.set(id,list);
  }
  const plates=review.components.map(p=>{
    const joints=byPart.get(p.id)??[];
    const body=p.curved?'<p>Curved part. Check the assembly mesh. No rectangular face maps apply.</p>':
      '<div class="grid">'+faces.map(face=>drawing(p,joints,face)).join('')+'</div>';
    return '<article id="'+p.id+'"><header><a href="#index">WILDZ &nbsp; / &nbsp; PART INDEX</a><b>'+p.id+' &nbsp; · &nbsp; '+(profiles.get(p.id)??'No stock profile')+'</b></header>'+
      '<h2>'+escape(p.label)+'</h2><strong>'+[p.w,p.d,p.h].map(n=>mm(2*n)).join(' × ')+' mm</strong> · width × depth × height'+
      '<p>'+escape(p.spec)+' '+(review.complete?'':'Partial scan. ')+'Review only. Do not scale diagrams.</p>'+body+
      '<footer>Datum at dot · U increases right · V increases up · Dimensions in mm<br>'+reference+'</footer></article>';
  });
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Wildz · Contact drawings</title>'+
    '<style>*{box-sizing:border-box}body{margin:auto;max-width:930px;background:#e6eee9;color:#173933;font:14px/1.4 system-ui}article,nav{padding:26px;background:white;margin:20px 0;overflow-wrap:anywhere}header,h3{display:flex;justify-content:space-between;gap:5px}header{letter-spacing:1px;padding-bottom:9px;border-bottom:2px solid}h1,h2{font:30px Georgia;margin:15px 0 5px}h3{margin:0;text-transform:uppercase}span{font-weight:400;text-transform:none}a{color:#035c58}nav a{display:inline-block;padding:6px;margin:3px;background:#edf3ef}.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}section{border:1px solid #bdccc5;padding:11px;break-inside:avoid}svg{display:block;width:100%;height:142px}polygon{fill-opacity:.36;stroke-width:1}table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums}th,td{text-align:left;border-bottom:1px solid #d9e1dd}i{display:inline-block;width:9px;height:9px;margin-right:6px;print-color-adjust:exact}table,.axes,footer{font-size:12px}.axes,footer{color:#46665e;padding:5px 0}footer{margin-top:9px}@media screen and (max-width:680px){.grid{grid-template-columns:1fr}article,nav{padding:12px}header{font-size:11px}}@page{size:A4;margin:10mm}@media print{body{background:white;font-size:10px}article,nav{margin:0;padding:0}article{break-before:page}svg{height:104px}table,.axes,footer{font-size:9px}h2{font-size:19px}section{padding:7px}}</style></head><body>'+
    '<nav id="index"><header>WILDZ &nbsp; / &nbsp; WORKSHOP <b>GEOMETRY REVIEW</b></header><h1>Contact drawings</h1>'+
    '<p>Choose a part. Each colour maps a contact to its mating face. Follow a mate link to inspect the other side. Opposing faces keep the same local datum directions. The dot marks zero.</p>'+
    '<p>Ranges give the outer limits of each patch. Use Contact outlines.csv for every vertex. These diagrams do not specify holes, tolerances, joint strength or tool paths.</p>'+
    (review.complete?'':'<strong>Partial scan. Some contacts may be missing.</strong>')+
    review.components.map(p=>'<a href="#'+p.id+'">'+p.id+' · '+escape(p.label)+'</a>').join('')+'</nav>'+plates.join('')+'</body></html>';
}
