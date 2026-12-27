import type { CreationNode, CreationPoint, CreationPose } from './types';
import type { CreationSolid, CreationSurface } from './geometry';
/** Fixed tessellation and conservative collision proxies: visual quality never alters construction costs. */
export function deriveCreationCurvedGeometry(node:CreationNode,pose:CreationPose){
  const {width:w,height:h,depth:d,kind}=node.shape,a=w/2,b=h/2,c=d/2;
  const segments=24,rings=12;
  // Two side faces and two caps per cylinder slice, or one triangle at
  // each pole and two per interior band. Fill both buffers in draw order.
  const length=segments*(kind==='cylinder'?4:2*(rings-1))*9;
  const positions=new Array<number>(length),normals=new Array<number>(length);
  let cursor=0;
  const cos=Math.cos(pose.yaw),sin=Math.sin(pose.yaw);
  type Vertex={p:CreationPoint;n:CreationPoint};
  const vertex=(p:CreationPoint,n:CreationPoint):Vertex=>{const len=Math.hypot(n.x,n.y,n.z);return {
    p:{x:pose.position.x+p.x*cos+p.z*sin,y:pose.position.y+p.y+b,z:pose.position.z-p.x*sin+p.z*cos},
    n:{x:(n.x*cos+n.z*sin)/len,y:n.y/len,z:(-n.x*sin+n.z*cos)/len}
  };};
  const emit=({p,n}:Vertex)=>{
    positions[cursor]=p.x;normals[cursor++]=n.x;
    positions[cursor]=p.y;normals[cursor++]=n.y;
    positions[cursor]=p.z;normals[cursor++]=n.z;
  };
  const triangle=(a:Vertex,b:Vertex,c:Vertex)=>{
    const u={x:b.p.x-a.p.x,y:b.p.y-a.p.y,z:b.p.z-a.p.z},v={x:c.p.x-a.p.x,y:c.p.y-a.p.y,z:c.p.z-a.p.z};
    const cross={x:u.y*v.z-u.z*v.y,y:u.z*v.x-u.x*v.z,z:u.x*v.y-u.y*v.x};
    emit(a);
    if(cross.x*a.n.x+cross.y*a.n.y+cross.z*a.n.z>0){emit(b);emit(c);}
    else {emit(c);emit(b);}
  };
  if(kind==='cylinder'){
    const side=(angle:number,y:number)=>vertex({x:a*Math.cos(angle),y,z:c*Math.sin(angle)},{x:Math.cos(angle)/a,y:0,z:Math.sin(angle)/c});
    for(let i=0;i<segments;i++){
      const angle=i*Math.PI*2/segments,next=(i+1)*Math.PI*2/segments;
      const low=side(angle,-b),lowNext=side(next,-b),high=side(angle,b),highNext=side(next,b);
      triangle(low,lowNext,high);triangle(lowNext,highNext,high);
      for(const sign of [-1,1]){
        const n={x:0,y:sign,z:0};
        triangle(vertex({x:0,y:sign*b,z:0},n),vertex({x:a*Math.cos(angle),y:sign*b,z:c*Math.sin(angle)},n),vertex({x:a*Math.cos(next),y:sign*b,z:c*Math.sin(next)},n));
      }
    }
  }else{
    // Neighbouring faces share latitude rings. Keep the distinct seam
    // endpoints (0 and 2π), evaluation order and original triangle winding.
    let upper:Vertex[]=[],lower:Vertex[]=[];
    for(let r=0;r<=rings;r++){
      const lat=r*Math.PI/rings, radius=Math.sin(lat), y=b*Math.cos(lat);
      for(let i=0;i<=segments;i++){
        const angle=i*Math.PI*2/segments;
        const x=a*radius*Math.cos(angle), z=c*radius*Math.sin(angle);
        lower[i]=vertex({x,y,z},{x:x/(a*a),y:y/(b*b),z:z/(c*c)});
      }
      if(r>0)for(let i=0;i<segments;i++){
        if(r>1)triangle(upper[i],upper[i+1],lower[i]);
        if(r<rings)triangle(upper[i+1],lower[i+1],lower[i]);
      }
      const previous=upper;upper=lower;lower=previous;
    }
  }
  const solid:CreationSolid={id:node.id+':body',center:{x:pose.position.x,y:pose.position.y+b,z:pose.position.z},halfExtents:{x:a,y:b,z:c},yaw:pose.yaw};
  // A rounded top never advertises a floating rectangular floor. Cylinder landings fit inside the ellipse.
  const walkable:CreationSurface[]=kind==='cylinder'?[{...solid,id:node.id+':top',center:{...solid.center,y:pose.position.y+h},halfExtents:{x:a/Math.SQRT2,y:0,z:c/Math.SQRT2}}]:[];
  return {solids:[solid],walkable,interiors:[],connections:[],positions,normals,volume:kind==='cylinder'?Math.PI*a*c*h:4/3*Math.PI*a*b*c};
}
