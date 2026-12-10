import { creationRayBoxDistance } from './creation/equipment-aim';
import type { CreationPoint } from './creation/types';
import type { WildsTerrainObstacle } from './wilds-terrain-obstacles';

export function wildsTerrainObstacleRayDistance(origin:CreationPoint,direction:CreationPoint,obstacle:WildsTerrainObstacle,range:number):number|null{
 const {position:p,shape}=obstacle;
 if(shape.kind==='box')return creationRayBoxDistance(origin,direction,{min:{x:p.x-shape.halfX,y:p.y-shape.halfY,z:p.z-shape.halfZ},max:{x:p.x+shape.halfX,y:p.y+shape.halfY,z:p.z+shape.halfZ}},range);
 // Intersect the cylinder's horizontal disk and vertical interval separately.
 // A box approximation would incorrectly block shots beside round trunks.
 let near=0,far=range;
 const x=origin.x-p.x,z=origin.z-p.z,a=direction.x**2+direction.z**2,c=x*x+z*z-shape.radius**2;
 if(a<1e-18){if(c>0)return null;}
 else{
  const b=2*(x*direction.x+z*direction.z),discriminant=b*b-4*a*c;if(discriminant<0)return null;
  const root=Math.sqrt(discriminant);near=Math.max(near,(-b-root)/(2*a));far=Math.min(far,(-b+root)/(2*a));
 }
 if(Math.abs(direction.y)<1e-9){if(origin.y<p.y||origin.y>p.y+shape.height)return null;}
 else{
  const bottom=(p.y-origin.y)/direction.y,top=(p.y+shape.height-origin.y)/direction.y;
  near=Math.max(near,Math.min(bottom,top));far=Math.min(far,Math.max(bottom,top));
 }
 return near<=far&&far>=0?near:null;
}
