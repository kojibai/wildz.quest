import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { walkingSteps } from "./wilds-walking";
import type { WorldPoint } from "./wilds-world-frame";
import type { WildsObstacleIndex } from "./wilds-terrain-obstacles";
import { WILDS_TERRAIN_WATER_SURFACE_ELEVATION } from "./wilds-terrain-authority";

export function WildsWalkingLights({player,target,floor,ground,index,swims}:{
  player:WorldPoint; target:WorldPoint; floor:number; ground:(x:number,z:number)=>number;
  index:WildsObstacleIndex; swims:boolean;
}) {
  const arrows=useRef<THREE.InstancedMesh>(null);
  const x=Math.round(player.x),z=Math.round(player.z);
  const path=useMemo(()=>walkingSteps({x,z},target,ground,index,swims),[x,z,target,ground,index,swims]);
  const matrix=useMemo(()=>new THREE.Matrix4(),[]);
  useLayoutEffect(()=>{
    const mesh=arrows.current;
    if(!mesh)return;
    let count=0;
    for(let i=1;i<path.length;i+=3) {
      const point=path[i];
      const y=Math.max(point.y,WILDS_TERRAIN_WATER_SURFACE_ELEVATION);
      // The plane faces up, with its point along local -Z.
      matrix.makeRotationY(point.angle+Math.PI).multiply(tilt);
      matrix.setPosition(point.x-player.x,y-floor+.23,point.z-player.z);
      mesh.setMatrixAt(count++,matrix);
    }
    mesh.count=count;
    mesh.instanceMatrix.needsUpdate=true;
  },[matrix,path,player.x,player.z,floor]);
  const near=Math.hypot(player.x-target.x,player.z-target.z);
  return <>
    <instancedMesh name="walking-light" ref={arrows} args={[undefined,undefined,4]} frustumCulled={false} renderOrder={3}>
      <planeGeometry args={[1.05,.72]}/>
      <shaderMaterial transparent depthWrite={false} toneMapped={false}
        vertexShader={`varying vec2 v; varying float fade;
          void main(){v=uv*2.-1.; fade=1.-float(gl_InstanceID)*.16;
            gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`}
        fragmentShader={`varying vec2 v; varying float fade;
          void main(){
            float d=max(abs(v.x)-.86,abs(v.y+abs(v.x)*.94-.42)-.21);
            float aa=max(.018,fwidth(d));
            float edge=1.-smoothstep(.015,.07+aa,abs(d));
            float a=.39*(1.-smoothstep(-aa,aa,d))+.54*edge+.17*(1.-smoothstep(0.,.18,d));
            gl_FragColor=vec4(mix(vec3(.17,.94,.73),vec3(.87,1.,.93),edge),fade*a);
            #include <colorspace_fragment>
          }`}/>
    </instancedMesh>
    {near<22 && <mesh name="walking-pin" position={[target.x-player.x,Math.max(ground(target.x,target.z),WILDS_TERRAIN_WATER_SURFACE_ELEVATION)-floor+1.32,target.z-player.z]}>
      <octahedronGeometry args={[.19]}/><meshBasicMaterial color="#ffda74" toneMapped={false}/>
    </mesh>}
  </>;
}
const tilt=new THREE.Matrix4().makeRotationX(-Math.PI/2);
