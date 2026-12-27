/** Nominal face contact only. The worker does not infer any joint capacity. */
type Box = {id:string;x:number;y:number;z:number;w:number;h:number;d:number;angle:number;curved:boolean};
type Point = [number,number];
export const coincident = 1e-7; // metres, for roundoff after reversing site transforms
export type Interface = {
  a:string;b:string;faceA:string;faceB:string;
  area:number; x:number;z:number;y:number;
  perimeter:readonly {x:number;y:number;z:number}[];
};

// Clip a rotated footprint against an axis-aligned rectangle in local X/Z.
function clip(input:Point[],axis:0|1,sign:number,limit:number){
  const result:Point[]=[];
  if(!input.length)return result;
  let p=input[input.length-1];
  for(const q of input){
    const u=sign*p[axis]-limit,v=sign*q[axis]-limit;
    if((u>0)!==(v>0)){
      const t=u/(u-v);
      result.push([p[0]+t*(q[0]-p[0]),p[1]+t*(q[1]-p[1])]);
    }
    if(v<=0)result.push(q);
    p=q;
  }
  return result;
}

export function faceContact(a:Box,b:Box):Interface|null {
  if(a.curved || b.curved)return null;
  const dy=b.y-a.y, gap=Math.abs(dy)-a.h-b.h;
  if(gap>coincident)return null;
  const c=Math.cos(a.angle),s=Math.sin(a.angle);
  const dx=(b.x-a.x)*c-(b.z-a.z)*s,dz=(b.x-a.x)*s+(b.z-a.z)*c;
  const cos=Math.cos(b.angle-a.angle),sin=Math.sin(b.angle-a.angle);
  const world=(x:number,z:number,y:number)=>({x:a.x+c*x+s*z,z:a.z-s*x+c*z,y});
  const contact=(faceA:string,faceB:string,area:number,x:number,z:number,y:number,perimeter:Interface['perimeter'])=>({
    a:a.id,b:b.id,faceA,faceB,area,...world(x,z,y),perimeter
  });
  if(Math.abs(gap)<=coincident){
    let points:Point[]=[[-b.w,-b.d],[b.w,-b.d],[b.w,b.d],[-b.w,b.d]];
    points=points.map(([x,z])=>[dx+x*cos+z*sin,dz-x*sin+z*cos]);
    for(const sign of [-1,1]){
      points=clip(points,0,sign,a.w);
      points=clip(points,1,sign,a.d);
    }
    let twice=0,x=0,z=0;
    for(let i=0;i<points.length;i++){
      const p=points[i],q=points[(i+1)%points.length],cross=p[0]*q[1]-q[0]*p[1];
      twice+=cross;x+=(p[0]+q[0])*cross;z+=(p[1]+q[1])*cross;
    }
    if(twice<=2e-10)return null;
    const y=a.y+Math.sign(dy)*a.h;
    // A clip through a corner can emit it twice. Keep a single open list
    // in edge order, including oblique edges of a rotated intersection.
    const perimeter=points.filter(([x,z],i)=>{
      const prev=points[(i+points.length-1)%points.length];
      return Math.abs(x-prev[0])+Math.abs(z-prev[1])>1e-12;
    }).map(([x,z])=>world(x,z,y));
    return contact(dy>0?'top':'base',dy>0?'base':'top',twice/2,x/(3*twice),z/(3*twice),y,perimeter);
  }

  // Upright boxes can only have coincident side faces at quarter turns.
  if(Math.min(Math.abs(sin),Math.abs(cos))>1e-9)return null;
  const bw=Math.abs(cos)>.5?b.w:b.d,bd=Math.abs(cos)>.5?b.d:b.w;
  const bottom=Math.max(a.y-a.h,b.y-b.h),top=Math.min(a.y+a.h,b.y+b.h);
  const left=Math.max(-a.w,dx-bw),right=Math.min(a.w,dx+bw);
  const front=Math.max(-a.d,dz-bd),back=Math.min(a.d,dz+bd);
  const side=(x:number,z:number)=>Math.abs(x)>.5?(x>0?'right':'left'):(z>0?'back':'front');
  if(Math.abs(Math.abs(dx)-a.w-bw)<=coincident && back-front>coincident){
    const n=Math.sign(dx);
    return contact(side(n,0),side(-n*cos,-n*sin),(top-bottom)*(back-front),n*a.w,(front+back)/2,(bottom+top)/2,
      [world(n*a.w,front,bottom),world(n*a.w,back,bottom),world(n*a.w,back,top),world(n*a.w,front,top)]);
  }
  if(Math.abs(Math.abs(dz)-a.d-bd)<=coincident && right-left>coincident){
    const n=Math.sign(dz);
    return contact(side(0,n),side(n*sin,-n*cos),(top-bottom)*(right-left),(right+left)/2,n*a.d,(bottom+top)/2,
      [world(left,n*a.d,bottom),world(right,n*a.d,bottom),world(right,n*a.d,top),world(left,n*a.d,top)]);
  }
  return null;
}
