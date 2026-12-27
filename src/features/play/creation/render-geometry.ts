import { creationSurfaceAttributes } from './surface-finish';
import { BufferAttribute, BufferGeometry } from 'three';
import type { CreationChunk } from './compiler';
/** Metre-scaled tangent mapping, derived from admitted buffers without changing their proof. */
export function creationMetricUVs(positions: Float32Array, normals: Float32Array): Float32Array {
  if (positions.length !== normals.length || positions.length % 9) throw Error('creation_render_geometry_invalid');
  const uv = new Float32Array(positions.length / 3 * 2);
  // Adjacent triangles on a panel share the same projection. Reuse only
  // exact normal sums so curved surfaces still get their own tangent basis.
  let lastX=NaN,lastY=NaN,lastZ=NaN,tx=0,tz=0,bx=0,by=0,bz=0;
  for (let start=0; start<positions.length; start+=9) {
    let nx=normals[start]+normals[start+3]+normals[start+6];
    let ny=normals[start+1]+normals[start+4]+normals[start+7];
    let nz=normals[start+2]+normals[start+5]+normals[start+8];
    if(nx!==lastX || ny!==lastY || nz!==lastZ){
      lastX=nx;lastY=ny;lastZ=nz;
      if(nx===0 && nz===0 && ny!==0){
        tx=1;tz=0;bx=0;by=0;bz=-Math.sign(ny);
      }else if(ny===0 && (nx===0 || nz===0) && (nx!==0 || nz!==0)){
        tx=Math.sign(nz);tz=-Math.sign(nx);bx=0;by=1;bz=0;
      }else{
        const len=Math.hypot(nx,ny,nz);nx/=len;ny/=len;nz/=len;
        const horizontal=Math.hypot(nx,nz);
        tx=horizontal>.0001?nz/horizontal:1;tz=horizontal>.0001?-nx/horizontal:0;
        bx=ny*tz;by=nz*tx-nx*tz;bz=-ny*tx;
      }
    }
    for(let v=0;v<3;v++){
      const i=start+v*3,x=positions[i],y=positions[i+1],z=positions[i+2];
      uv[i/3*2]=x*tx+z*tz;uv[i/3*2+1]=x*bx+y*by+z*bz;
    }
  }
  return uv;
}
export function creationRenderUploadBytes(chunk: Pick<CreationChunk,'positions'|'normals'>): number {
  const vertices=chunk.positions.length/3,indexBytes=vertices<=65535?2:4;
  return chunk.positions.byteLength+chunk.normals.byteLength+vertices*(8+indexBytes);
}
export function createCreationRenderGeometry(chunk: Pick<CreationChunk,'positions'|'normals'|'materials'>): BufferGeometry {
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new BufferAttribute(chunk.positions,3));
  const uv=creationMetricUVs(chunk.positions,chunk.normals);
  const {packed,finish}=creationSurfaceAttributes(chunk,uv);
  geometry.setAttribute('normal',new BufferAttribute(chunk.normals,3));
  geometry.setAttribute('finish',new BufferAttribute(finish,4,true));
  geometry.setAttribute('uv',packed);
  chunk.materials.forEach((m,i)=>geometry.addGroup(m.start,m.count,i));
  geometry.computeBoundingSphere();
  return geometry;
}
