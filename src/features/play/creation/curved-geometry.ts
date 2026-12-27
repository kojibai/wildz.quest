import type { CreationNode, CreationPoint, CreationPose } from './types';
import type { CreationSolid, CreationSurface } from './geometry';

const segments=24,rings=12;
// Preserve both seam endpoints and the compiler's exact evaluation order.
const longitude=Array.from({length:segments+1},(_,i)=>{
  const a=i*Math.PI*2/segments;
  return {x:Math.cos(a),z:Math.sin(a)};
});
export function curvedVolume(shape:CreationNode['shape']){
  const a=shape.width/2,b=shape.height/2,c=shape.depth/2;
  return shape.kind==='cylinder'?Math.PI*a*c*shape.height:4/3*Math.PI*a*b*c;
}
/** Fixed tessellation and conservative collision proxies: visual quality never alters construction costs. */
export function deriveCreationCurvedGeometry(node:CreationNode,pose:CreationPose){
  const {width:w,height:h,depth:d,kind}=node.shape,a=w/2,b=h/2,c=d/2;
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
    const ux=b.p.x-a.p.x,uy=b.p.y-a.p.y,uz=b.p.z-a.p.z;
    const vx=c.p.x-a.p.x,vy=c.p.y-a.p.y,vz=c.p.z-a.p.z;
    emit(a);
    if((uy*vz-uz*vy)*a.n.x+(uz*vx-ux*vz)*a.n.y+(ux*vy-uy*vx)*a.n.z>0){emit(b);emit(c);}
    else {emit(c);emit(b);}
  };
  if(kind==='cylinder'){
    const side=({x,z}:typeof longitude[number],y:number)=>vertex({x:a*x,y,z:c*z},{x:x/a,y:0,z:z/c});
    for(let i=0;i<segments;i++){
      const angle=longitude[i],next=longitude[i+1];
      const low=side(angle,-b),lowNext=side(next,-b),high=side(angle,b),highNext=side(next,b);
      triangle(low,lowNext,high);triangle(lowNext,highNext,high);
      for(const sign of [-1,1]){
        const n={x:0,y:sign,z:0};
        triangle(vertex({x:0,y:sign*b,z:0},n),vertex({x:a*angle.x,y:sign*b,z:c*angle.z},n),vertex({x:a*next.x,y:sign*b,z:c*next.z},n));
      }
    }
  }else{
    // Neighbouring faces share latitude rings. Keep the distinct seam
    // endpoints (0 and 2π), evaluation order and original triangle winding.
    let upper:Vertex[]=[],lower:Vertex[]=[];
    for(let r=0;r<=rings;r++){
      const lat=r*Math.PI/rings, radius=Math.sin(lat), y=b*Math.cos(lat);
      for(let i=0;i<=segments;i++){
        const x=a*radius*longitude[i].x, z=c*radius*longitude[i].z;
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
  return {solids:[solid],walkable,interiors:[],connections:[],positions,normals,volume:curvedVolume(node.shape)};
}
