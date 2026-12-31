import * as THREE from "three";
import { frameHeight } from "./wilds-addressed-terrain";
import { caveDirections } from "./wilds-cave-exterior";
import { wildsSiteRuntimeGroundY, type WildsSiteRuntimeProjection } from "./wilds-site-runtime";
import { WILDS_TERRAIN_WATER_SURFACE_ELEVATION } from "./wilds-terrain-authority";
import type { CaveExit } from "./wilds-cave-boundaries";

type Portal=WildsSiteRuntimeProjection["physical"]["portals"][number];
type Tree={x:number;z:number;scale:number;resourceBody?:{tree:{crownScale:number}}};

/** One static low-detail view through the opening. Sample the real map,
 * including ledges and water, without running a second scene or camera. */
export function caveVista(runtime:WildsSiteRuntimeProjection, portal:Portal, exit:CaveExit,
  upper:boolean, trees:readonly Tree[]) {
  const outside=upper && portal.returnPassage ? portal.returnPassage.destination : portal.threshold ?? portal.position;
  const [nx,nz]=caveDirections[upper || portal.requiresSubmersion ? 1 : portal.turns ?? 0]!;
  const positions:number[]=[],colors:number[]=[],indices:number[]=[];
  const ground=(x:number,z:number)=>wildsSiteRuntimeGroundY(runtime,portal.fromSpaceId,x,z,frameHeight(x,z,runtime.physical.origin));
  function vertex(u:number,y:number,d:number,r:number,g:number,b:number) {
    positions.push(u,y,-d);
    colors.push(r,g,b);
    return positions.length/3-1;
  }
  for(let j=0;j<=12;j++) for(let i=-10;i<=10;i++) {
    const u=i*1.8,d=1.15+2*j;
    const x=outside.x+nx*d-nz*u,z=outside.z+nz*d+nx*u;
    const y=ground(x,z);
    const tint=.83+.15*Math.sin(x*.82+z);
    const k=y<WILDS_TERRAIN_WATER_SURFACE_ELEVATION ?
      vertex(u,WILDS_TERRAIN_WATER_SURFACE_ELEVATION-outside.y,d,.045,.36,.53) :
      vertex(u,y-outside.y,d,.19*tint,.42*tint,.105*tint);
    if (j && i>-10) indices.push(k-22,k-21,k-1,k-1,k-21,k);
  }
  for (const tree of trees) {
    const x=tree.x-outside.x,z=tree.z-outside.z;
    const d=x*nx+z*nz,u=z*nx-x*nz;
    if (d<1.65 || d>24 || Math.abs(u)>d+1) continue;
    const y=ground(tree.x,tree.z)-outside.y,s=tree.scale*(tree.resourceBody?.tree.crownScale ?? 1);
    if (s<=.02) continue;
    for (let i=0;i<7;i++) {
      const a=i*Math.PI*2/7,b=(i+1)*Math.PI*2/7;
      const light=.68+.32*Math.cos(a);
      function tier(h:number,r:number,top:number,shade:number) {
        const k=vertex(u+Math.sin(a)*r*s,y+h*s,d+Math.cos(a)*r*s,.06*light,shade*light,.046);
        vertex(u+Math.sin(b)*r*s,y+h*s,d+Math.cos(b)*r*s,.06*light,shade*light,.046);
        vertex(u,y+top*s,d,.13*light,shade*1.65*light,.09);
        indices.push(k,k+1,k+2);
      }
      tier(-.6,.18,3,.063);
      tier(1.25,1.23,3.68,.25);
      tier(2.25,.92,4.54,.34);
    }
  }
  const k=vertex(-64,-50,27,0,0,0);
  vertex(64,-50,27,0,0,0);vertex(64,50,27,0,0,0);vertex(-64,50,27,0,0,0);
  indices.push(k,k+1,k+2,k,k+2,k+3);
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);
  return geometry;
}

// Clip rays against this exit only. A second gallery can run behind it.
export function vistaMaterial(exit:CaveExit) {
  const material=new THREE.ShaderMaterial({
    side:THREE.DoubleSide,vertexColors:true,
    uniforms:{width:{value:exit.width},sky:{value:new THREE.Color()},light:{value:1}},
    vertexShader:`
      varying vec3 p,eye,tint;
      void main(){
        p=position; tint=color;
        eye=(inverse(modelMatrix)*vec4(cameraPosition,1.)).xyz;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec3 p,eye,tint;
      uniform float width,light;
      uniform vec3 sky;
      void main(){
        vec3 door=mix(eye,p,eye.z/(eye.z-p.z));
        if(eye.z<=0. || abs(door.x)>width || door.y<-.06 || door.y>2.36) discard;
        vec3 atmosphere=sky*(1.2-.45*smoothstep(0.,16.,p.y));
        vec3 view=p.z < -26. ? atmosphere : mix(tint*light,sky,.65*smoothstep(4.,29.,-p.z));
        gl_FragColor=vec4(view,1.);
        #include <colorspace_fragment>
      }`
  });
  return material;
}
