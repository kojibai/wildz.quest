import * as THREE from "three";
import { GOLDEN_ANGLE, GROUND_CLEARANCE } from "./wilds-natural-form";
import { WILDS_TERRAIN_WATER_SURFACE_ELEVATION as sea } from "./wilds-terrain-authority";
import type { WildsEnvironmentResponse } from "./wilds-environment-response";

export const reefCapacity=121;

// Every terrain quality, including graded construction tiles, shares the
// six metre samples. Read the rendered bed directly. Never resample heights.
export function createReef(){
  const seen=new Uint8Array(reefCapacity);
  const transform=new THREE.Object3D(),tint=new THREE.Color();
  const current={value:new THREE.Vector3()};
  function update(field:WildsEnvironmentResponse|undefined,still:boolean){
    if(!field || still){current.value.set(0,0,0);return;}
    const w=field.weather;
    const scale=.09/(80+w.windSpeed);
    current.value.set(.038+w.windX*scale,.016+w.windZ*scale,field.visualSeconds%(200*Math.PI));
  }
  function place(mesh:THREE.InstancedMesh,positions:Float32Array,ox:number,oz:number,span:number){
    seen.fill(0);
    let count=0;
    for(let i=0;i<positions.length;i+=3){
      const y=positions[i+1]!,depth=sea-y;
      if(depth<.68)continue;
      const x=positions[i]!,z=positions[i+2]!;
      if(x%6 || z%6)continue;
      const a=(x-span*.5)/6,b=(z-span*.5)/6;
      if(Math.abs(a)>5 || Math.abs(b)>5)continue;
      const id=(a+5)*11+b+5;
      if(seen[id])continue;
      seen[id]=1;
      const east=x+ox,south=z+oz;
      let hash=Math.imul(east,73856093)^Math.imul(south,19349663);
      hash=Math.imul(hash^(hash>>>16),0x45d9f3b)>>>0;
      const bed=Math.sin(.087*east+.115*south)+Math.sin(.19*east-.044*south);
      if((hash&255)<62-bed*42)continue;
      const height=Math.min(depth*.76,.86+((hash>>>8)&255)/145+Math.max(0,bed)*.6);
      const width=Math.min(.44+((hash>>>16)&255)/240,height*.9);
      transform.position.set(x,y-GROUND_CLEARANCE-.035,z);
      transform.rotation.y=(hash>>>24)*GOLDEN_ANGLE;
      transform.scale.set(width,height,width);
      transform.updateMatrix();
      mesh.setMatrixAt(count,transform.matrix);
      mesh.setColorAt(count++,tint.setHex(bed>.45?0x90f3be:depth>4?0x99aaff:0xffc875));
    }
    mesh.count=count;
    mesh.visible = count > 0;
    if (count) {
      // This placement rewrites every active ribbon, even after a dry patch.
      for (const attr of [mesh.instanceMatrix, mesh.instanceColor!]) {
        attr.clearUpdateRanges();
        attr.addUpdateRange(0, count * attr.itemSize);
        attr.needsUpdate = true;
      }
    }
  }
  function compile(shader:Parameters<THREE.MeshBasicMaterial["onBeforeCompile"]>[0]){
    shader.uniforms.reefFlow=current;
    shader.vertexShader="uniform vec3 reefFlow;\n"+shader.vertexShader.replace("#include <begin_vertex>",`
      #include <begin_vertex>
      float h=max(0.,position.y);
      float phase=instanceMatrix[1].y*3.+h*2.+position.x;
      // The current is in world space, even when each plant has its own yaw.
      vec2 axis=instanceMatrix[0].xz;
      vec2 flow=vec2(dot(axis,reefFlow.xy),dot(instanceMatrix[2].xz,reefFlow.xy));
      transformed.xz += flow/dot(axis,axis)*h*h*(1.6+sin(reefFlow.z*1.23+phase));
    `);
  }
  return {update,place,compile};
}

// Curled kelp ribbons and a lower fan of coral share a single instance.
export function createReefGeometry(){
  const points:number[]=[],colors:number[]=[],indices:number[]=[];
  for(let i=0;i<15;i++){
    const coral=i>=8;
    const angle=i*GOLDEN_ANGLE;
    const height=coral ? .34+.08*Math.cos(angle) : .67+.33*Math.sin(angle);
    const steps=coral?4:8;
    const start=points.length/3;
    for(let j=0;j<=steps;j++){
      const t=j/steps;
      const bend=angle+.83*t+.27*Math.sin(6*t+angle);
      const radius=coral ? .018+t*.4 : .02+t*(.44+.22*Math.cos(angle));
      const width=(coral ? .058 : .062)*(.07+Math.sin(Math.PI*t));
      for(const side of [-1,1]){
        const cross=side*width;
        points.push(Math.sin(bend)*radius+Math.cos(bend)*cross,t*height-.025,
          Math.cos(bend)*radius-Math.sin(bend)*cross);
        if(coral)colors.push(.047+.64*t*t,.026+.34*t*t,.056+.38*t);
        else colors.push(.008+t*.057,.026+t*(side<0 ? .36 : .22),.046+.2*t);
      }
      const k=start+j*2;
      if(j)indices.push(k-2,k-1,k,k,k-1,k+1);
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute("position",new THREE.Float32BufferAttribute(points,3));
  geometry.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);
  return geometry;
}
