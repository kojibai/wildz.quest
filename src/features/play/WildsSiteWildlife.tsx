"use client";

import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { wildsFieldForScene } from "./use-wilds-foliage-breeze";
import { createGathering, createVisitor, maxVisitors, sightingHabitat, writeGathering, writeVisitor } from "./wilds-sightings";
import { shutterRequests } from "./wilds-sighting-caption";
import type { WildsDiscoverySiteProjection } from "./wilds-discovery-sites";
import { wildsSiteRuntimeGroundY, type WildsSiteRuntimeProjection } from "./wilds-site-runtime";

const tints=[0xffbb4f,0x72ffba,0xdbffff,0xff83ad,0xc493ff,0x56d9ff];
const wing=new Float32Array([
  0,0,.1, .44,.07,.59, 1,.09,.71, .89,0,.1, .53,0,-.09,
  .8,-.06,-.49, .42,-.06,-.71, 0,0,-.22, .48,.09,.21, .61,.09,.32
]);
// Rays have swept pectoral fins, a broad head and a trailing whip.
// Both silhouettes use the same topology and the same instance pool.
const fin=new Float32Array([
  0,0,.54, .21,.02,.55, .49,.04,.34, 1,.07,-.34, .48,.015,-.22,
  .17,0,-.45, .036,0,-.54, 0,0,-1.54, 0,.14,-.12, .23,.10,.15
]);
const triangles=new Uint16Array([0,1,8, 1,2,9, 8,1,9, 2,3,9, 3,4,9, 4,8,9, 8,4,0, 4,5,6, 4,6,7, 0,4,7]);
const shades=new Float32Array([
  .08,.1,.2, 1,1,.96, .09,.12,.23, .38,.58,.74, .85,.95,1,
  .16,.31,.57, .97,.71,.46, .08,.1,.2, .95,.87,.54, 1,1,1
]);

// A single pair of hinged wings repeated in one batch. The pool stays
// mounted across regions and does no matrix work between visits.
export function WildsSiteWildlife({site,runtime,player,elevation,reducedMotion}:{
  site?:WildsDiscoverySiteProjection;runtime:WildsSiteRuntimeProjection;
  player:{x:number;z:number}; elevation:number;reducedMotion:boolean;
}){
  const mesh=useRef<THREE.InstancedMesh>(null);
  const home=useMemo(()=>{
    if(!site)return;
    const {x,y,z,layer}=site.entrance;
    const floor=layer==="air"?y:wildsSiteRuntimeGroundY(runtime,"wildz.space.outer.v1",x,z,y);
    return sightingHabitat(site,floor);
  },[site,runtime]);
  const work=useMemo(()=>({
    visitor:createVisitor(),group:createGathering(),body:new THREE.Object3D(),
    projection:new THREE.Matrix4(),frustum:new THREE.Frustum(),bounds:new THREE.Sphere(),
    sources:new Int8Array(maxVisitors).fill(-1),
    tint:new THREE.Color(),point:new THREE.Vector3(),alarm:0,site:"",caption:"",palette:-1
  }),[]);
  // A hidden pool must already have the instance color layout when the
  // background compiler sees it, before the first visitor enters range.
  useLayoutEffect(() => { mesh.current?.setColorAt(0,work.tint); mesh.current?.instanceMatrix.setUsage(THREE.DynamicDrawUsage); },[work]);
  useFrame(({scene,camera,gl},dt)=>{
    const batch=mesh.current;
    if(!batch)return;
    batch.visible=false;
    if(!site || !home)return;
    const field=wildsFieldForScene(scene);
    if(!field?.visualPulse)return;
    const dx=site.entrance.x-player.x,dz=site.entrance.z-player.z;
    const observerY=field.swimming ? field.actorY+.45 : elevation+1.25;
    const distance=Math.hypot(dx,dz,home.y-observerY);
    if(work.site!==site.key){work.site=site.key;work.alarm=0;}
    // The flock scatters quickly, but takes a few quiet seconds to return.
    const effort=distance>8?0:field.disturbance;
    work.alarm+=(effort-work.alarm)*(1-Math.exp(-dt*(effort>work.alarm?6:.92)));
    const g=writeGathering(work.group,home,field.visualSeconds,distance,work.alarm);
    if(g.opacity<.02)return;
    if(reducedMotion){g.age=0;g.arrival=1;g.scatter=0;}
    // The pool is relative to the player and casts no shadows. A full
    // shutter pass still gets the complete gathering for capture.
    const capture=shutterRequests.has(gl.domElement);
    if (!capture) {
      camera.updateMatrixWorld();
      work.projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
      work.frustum.setFromProjectionMatrix(work.projection,camera.coordinateSystem);
    }
    batch.position.set(dx,0,dz);
    let count=0;
    work.caption=g.open>.7 && g.opacity>.9 && (!home.underwater || field.swimming) ? home.name:"";
    const {body,tint}=work;
    const palette = home.color * 2 + Number(g.rare);
    if (palette !== work.palette) { work.palette = palette; work.sources.fill(-1); }
    let recolored=false;
    for(let i=0;i<g.count;i++){
      const v=writeVisitor(work.visitor,home,g,i,field.weather.windX,field.weather.windZ);
      // 1.54 is the farthest fin vertex. Bound both hinged poses at
      // every yaw, including the rare visitor's larger scale.
      work.bounds.center.set(dx+v.x,v.y-elevation,dz+v.z);
      work.bounds.radius=1.56*v.size;
      if (!capture && !work.frustum.intersectsSphere(work.bounds)) continue;
      const slot=count++;
      const repaint=work.sources[slot]!==i;
      if (repaint) { work.sources[slot]=i; recolored=true; }
      body.position.set(v.x,v.y-elevation,v.z);
      body.scale.set(v.size,v.size,v.size*(home.slim?.45:1));
      if (repaint) tint.setHex(i===0 && g.rare?0xfff3af:tints[home.color]!).multiplyScalar(.92+.36*(i%3));
      for(let side=0;side<2;side++){
        const angle=reducedMotion?.42:v.flap;
        body.rotation.set(0,v.yaw,side?Math.PI-angle:angle,"YXZ");
        body.updateMatrix();
        batch.setMatrixAt(2*slot+side,body.matrix);
        if (repaint) batch.setColorAt(2*slot+side,tint);
      }
    }
    batch.count=count*2;
    if (!count) return;
    batch.visible=true;
    batch.instanceMatrix.clearUpdateRanges();
    batch.instanceMatrix.addUpdateRange(0, batch.count * 16);
    batch.instanceMatrix.needsUpdate=true;
    if (recolored) batch.instanceColor!.needsUpdate=true;
  });
  return <instancedMesh ref={mesh} name="visiting-wildlife" args={[undefined,undefined,maxVisitors*2]}
    frustumCulled={false} visible={!!home} onAfterRender={(renderer,_scene,camera)=>{
      if(!home || !work.caption || !mesh.current)return;
      const shot=shutterRequests.get(renderer.domElement);
      if(!shot)return;
      const p=work.point.set(0,home.y-elevation,0).applyMatrix4(mesh.current.matrixWorld).project(camera);
      if(Math.abs(p.x)<.8 && Math.abs(p.y)<.8 && Math.abs(p.z)<1)shot.name=work.caption;
    }}>
    <bufferGeometry>
      <bufferAttribute attach="attributes-position" args={[home?.underwater ? fin : wing,3]}/>
      <bufferAttribute attach="attributes-color" args={[shades,3]}/>
      <bufferAttribute attach="index" args={[triangles,1]}/>
    </bufferGeometry>
    <meshBasicMaterial vertexColors side={THREE.DoubleSide}/>
  </instancedMesh>;
}
