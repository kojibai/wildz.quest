"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { WildsPresence } from "./multiplayer-core";
import { CROWD_LIMIT, type CrowdPose } from "./wilds-walking-crowd";
import { wildsSiteRuntimeGroundY, type WildsSiteRuntimeProjection } from "./wilds-site-runtime";
import { WILDS_TERRAIN_WATER_SURFACE_ELEVATION, wildsTerrainWaterSurface } from "./wilds-terrain-authority";
import { frameHeight } from "./wilds-addressed-terrain";
import { creationFrameOffset } from "./creation/frame";
import type { WorldPoint } from "./wilds-world-frame";
import { arenaFloorY } from "./wilds-arena-floor";

// A soft footprint on dry land and a small wake in the shallow water band.
// Both use the body's interpolated position and the same movement clock.
function contactSurface(clock: {value:number}) {
  const geometry = new THREE.PlaneGeometry(1.42,1.42).rotateX(-Math.PI/2);
  const material = new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, polygonOffset:true, polygonOffsetFactor:-1,
    uniforms:{walkTime:clock, stride:{value:0}, water:{value:0}},
    vertexShader:`
      uniform float walkTime, stride, water;
      varying vec2 local;
      varying float strength, wet, phase;
      #ifdef USE_INSTANCING
        attribute vec4 motion;
        attribute vec4 gait;
        attribute float waterDepth;
      #endif
      void main() {
        local=uv*2.-1.;
        vec3 point=position;
        float depth=water;
        strength=stride;
        phase=walkTime*1.65;
        #ifdef USE_INSTANCING
          float elapsed=max(0.,walkTime-motion.w);
          float progress=min(1.,elapsed/gait.x);
          point+=motion.xyz*(1.-progress);
          strength=gait.y*(1.-smoothstep(gait.x,gait.x+.12,elapsed));
          depth=waterDepth;
          phase+=gait.z;
          point=(instanceMatrix*vec4(point,1.)).xyz;
        #endif
        wet=step(.001,depth);
        point.y+=depth+.016;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(point,1.);
      }`,
    fragmentShader:`
      varying vec2 local;
      varying float strength, wet, phase;
      void main() {
        float shadow=.36*(1.-smoothstep(.03,.76,length(local*vec2(1.,1.35))));
        float t=fract(phase);
        float wave=1.-smoothstep(.012,.06,abs(length(local)-(.23+.7*t)));
        float wake=wave*strength*.54*sin(3.14159*t);
        gl_FragColor=mix(vec4(.018,.014,.01,shadow),vec4(.69,.96,.92,wake),wet);
        #include <colorspace_fragment>
      }`
  });
  return {geometry, material};
}

function waterDepth(y:number) {
  return wildsTerrainWaterSurface(y)==="shallow-water" ? WILDS_TERRAIN_WATER_SURFACE_ELEVATION-y : 0;
}

export function ExplorerContact({moving,elevation}:{moving:{current:{moving:boolean}};elevation:number}) {
  const surface=useMemo(()=>contactSurface({value:0}),[]);
  useFrame((_,dt)=>{
    const u=surface.material.uniforms;
    u.walkTime!.value+=Math.min(.1,dt);
    u.stride!.value=THREE.MathUtils.damp(u.stride!.value,moving.current.moving?1:0,14,dt);
    u.water!.value=waterDepth(elevation);
  });
  useLayoutEffect(()=>()=>{surface.geometry.dispose();surface.material.dispose();},[surface]);
  return <mesh geometry={surface.geometry} material={surface.material} raycast={()=>{}} />;
}

// One lit mesh and one draw for the secondary cast. The four limbs pivot
// opposite one another in the vertex shader. Only the clock and local world
// origin change between packets, regardless of the number of walkers.
function makeCast(far: boolean) {
  const geometry = new THREE.BufferGeometry();
  const point = far ? new THREE.OctahedronGeometry(1) : new THREE.IcosahedronGeometry(1, 0);
  const positions: number[] = [], colors: number[] = [], joints: number[] = [];
  function part(x:number,y:number,z:number,w:number,h:number,d:number,tint:string,side=0,pivot=0) {
    const attr = point.getAttribute("position");
    const color = new THREE.Color(tint);
    for (let i=0;i<attr.count;i++) {
      positions.push(x+w*attr.getX(i),y+h*attr.getY(i),z+d*attr.getZ(i));
      colors.push(color.r,color.g,color.b);
      joints.push(side,pivot,tint==="white" ? 1 : 0);
    }
  }
  part(0,.89,0,.235,.36,.16,"white");
  part(0,1.34,0,.185,.218,.182,"#b97856");
  part(0,1.43,-.032,.205,.162,.19,"#241a17");
  if (!far) part(0,.94,-.15,.2,.27,.105,"#8d623e");
  for (const side of [-1,1]) {
    part(.215*side,.908,0,.078,.326,.085,"white",-side,1.13);
    if (!far) part(.218*side,.627,0,.062,.083,.065,"#b97856",-side,1.13);
    part(.101*side,.391,0,.109,.367,.128,"#243747",side,.704);
    if (!far) part(.101*side,.077,.035,.102,.089,.158,"#5b3d2c",side,.704);
  }
  point.dispose();
  geometry.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
  geometry.setAttribute("joint",new THREE.Float32BufferAttribute(joints,3));
  geometry.computeVertexNormals();
  const motion = new THREE.InstancedBufferAttribute(new Float32Array(CROWD_LIMIT*4),4);
  const gait = new THREE.InstancedBufferAttribute(new Float32Array(CROWD_LIMIT*4),4);
  geometry.setAttribute("motion",motion);
  geometry.setAttribute("gait",gait);
  const clock = {value:0};
  const material = new THREE.MeshLambertMaterial({vertexColors:true});
  const rose = new THREE.Color("#9F5272"), blue = new THREE.Color("#376B8D");
  material.onBeforeCompile = shader => {
    shader.uniforms.walkTime = clock;
    shader.vertexShader = `
      uniform float walkTime;
      attribute vec3 joint;
      attribute vec4 motion;
      attribute vec4 gait;
    ` + shader.vertexShader.replace("#include <color_vertex>", `
      #include <color_vertex>
      if (joint.z > 0.5) vColor.rgb = mix(vec3(${blue.toArray().join(",")}),vec3(${rose.toArray().join(",")}),gait.w);
    `).replace("#include <begin_vertex>", `
      #include <begin_vertex>
      float elapsed = max(0.,walkTime-motion.w);
      float progress = min(1.,elapsed/gait.x);
      float walking = gait.y * (1.-smoothstep(gait.x,gait.x+.11,elapsed));
      float phase = gait.z + progress * min(length(motion.xz) * 5.3, gait.x * 15.);
      float lateralLoad = walking * cos(phase);
      float drive = walking * sin(phase);
      transformed.x += .018 * lateralLoad * smoothstep(.2, .9, position.y);
      transformed.z += .10 * drive * position.x * smoothstep(.7, 1.1, position.y);
      float swing = joint.x * drive * .5;
      transformed.yz = mat2(cos(swing), sin(swing), -sin(swing), cos(swing))
          * (transformed.yz-vec2(joint.y,0.)) + vec2(joint.y,0.);
      transformed.y += .036 * abs(drive) + .006 * sin(walkTime*2.+gait.z);
      transformed += motion.xyz * (1.-progress);
    `);
  };
  const surface=contactSurface(clock);
  const water=new THREE.InstancedBufferAttribute(new Float32Array(CROWD_LIMIT),1);
  surface.geometry.setAttribute("motion",motion);
  surface.geometry.setAttribute("gait",gait);
  surface.geometry.setAttribute("waterDepth",water);
  return {geometry,material,clock,motion,gait,surface,water};
}

type Pose = {x:number;y:number;z:number;stamp:number;angle:number;start:number;duration:number;
  dx:number;dy:number;dz:number;phase:number};
type Point = {x:number;z:number};

type CrowdProps = {
  rows: readonly CrowdPose[]; detailed: readonly WildsPresence[]; anchor: WorldPoint; terrainY:number;
  siteRuntime?:WildsSiteRuntimeProjection; spaceId?:string;
};
export function WildsWalkingCrowd(props:CrowdProps) {
  const {rows,anchor,detailed} = props;
  const ids = detailed.map(p=>p.playerId).sort().join("\n");
  const tiers = useRef(useMemo(() => new Set<string>(), []));
  const observer = useRef(anchor);
  observer.current=anchor;
  // Choose detail on presence updates, never traverse the crowd per input frame.
  const split = useMemo(()=>{
    const middle:CrowdPose[]=[], far:CrowdPose[]=[];
    const hidden = new Set(ids.split("\n"));
    const retained = new Set<string>();
    const center=observer.current;
    for (const row of rows) {
      if (hidden.has(row[0])) continue;
      const radius = tiers.current.has(row[0]) ? 26 : 23;
      if ((center.x-row[1])**2+(center.z-row[2])**2 <= radius**2) {
        middle.push(row);
        retained.add(row[0]);
      } else far.push(row);
    }
    return {middle,far,retained};
  },[rows,ids]);
  useLayoutEffect(()=>{tiers.current=split.retained;},[split]);
  return <>
    {!!split.middle.length && <WalkBatch {...props} rows={split.middle} far={false} />}
    {!!split.far.length && <WalkBatch {...props} rows={split.far} far />}
  </>;
}

function WalkBatch({rows,anchor,terrainY,siteRuntime,spaceId,far}:CrowdProps & {far:boolean}) {
  const cast = useMemo(()=>makeCast(far),[far]);
  const mesh = useRef<THREE.InstancedMesh>(null);
  const contacts = useRef<THREE.InstancedMesh>(null);
  const poses = useRef(useMemo(() => new Map<string,Pose>(), []));
  const ground = useRef({siteRuntime,spaceId});
  const frame = useRef(anchor.origin);
  const origin = useRef<Point>({x:0,z:0});
  useLayoutEffect(() => {
    const group = mesh.current;
    if (!group || !contacts.current) return;
    const now = cast.clock.value;
    const next = new Map<string,Pose>();
    const matrix = new THREE.Matrix4();
    const changed = ground.current.siteRuntime!==siteRuntime || ground.current.spaceId!==spaceId;
    ground.current={siteRuntime,spaceId};
    const offset = creationFrameOffset({x:0,z:0,origin:frame.current},anchor.origin);
    frame.current = anchor.origin;
    if (!offset) poses.current.clear();
    else if (offset.x || offset.z) {
      // Retain each in-flight stride and wake. Only the coordinate axes moved.
      for (const pose of poses.current.values()) {
        pose.x += offset.x;
        pose.z += offset.z;
      }
    }
    const base = origin.current = {x:rows[0]?.[1] ?? 0,z:rows[0]?.[2] ?? 0};
    let index=0;
    for (const [id,x,z,female,stamp] of rows) {
      const old = poses.current.get(id);
      let pose=old;
      if (!old || old.x!==x || old.z!==z || changed) {
        const floor = siteRuntime && spaceId ? arenaFloorY(spaceId,x,z,
          wildsSiteRuntimeGroundY(siteRuntime,spaceId,x,z,Number.NaN)) : 0;
        const y=Number.isFinite(floor) ? floor : frameHeight(x,z,anchor.origin);
        const remaining = old ? Math.max(0,1-(now-old.start)/old.duration) : 0;
        const dx=old ? old.x-x+remaining*old.dx : 0;
        const dz=old ? old.z-z+remaining*old.dz : 0;
        const dy=old ? old.y-y+remaining*old.dy : 0;
        const angle=dx*dx+dz*dz>.0001 ? Math.atan2(-dx,-dz) : old?.angle ?? 0;
        const phase = old ? (old.phase + (1-remaining) * Math.min(Math.hypot(old.dx,old.dz)*5.3,old.duration*15)) % (2*Math.PI) : id.charCodeAt(id.length-1);
        pose={x,y,z,phase,stamp,start:now,angle,dx,dy,dz,duration:old ? Math.min(.72,Math.max(.1,(stamp-old.stamp)/1000+.055)) : .1};
      }
      // A stationary heartbeat updates the lease, not the animation clock.
      // Reuse the floor sample while its terrain and coordinates are unchanged.
      if (!pose) continue;
      pose.stamp=stamp;
      next.set(id,pose);
      const {dx,dy,dz,angle,duration,start,y}=pose;
      matrix.makeRotationY(angle).setPosition(x-base.x,y,z-base.z);
      group.setMatrixAt(index,matrix);
      cast.water.setX(index,waterDepth(y));
      const c=Math.cos(angle),s=Math.sin(angle);
      cast.motion.setXYZW(index,c*dx-s*dz,dy,s*dx+c*dz,start);
      cast.gait.setXYZW(index,duration,Math.min(1,Math.hypot(dx,dz)/duration),pose.phase,female);
      index++;
    }
    poses.current=next;
    group.count=contacts.current.count=index;
    contacts.current.instanceMatrix=group.instanceMatrix;
    for (const attr of [group.instanceMatrix, cast.motion, cast.gait, cast.water]) {
      attr.clearUpdateRanges();
      if (index) attr.addUpdateRange(0,index*attr.itemSize);
      attr.needsUpdate=true;
    }
  },[rows,cast,siteRuntime,spaceId,anchor.origin]);
  useFrame((_,dt)=>{
    cast.clock.value+=Math.min(.1,dt);
    mesh.current?.position.set(origin.current.x-anchor.x,-terrainY,origin.current.z-anchor.z);
    if (mesh.current && contacts.current) contacts.current.position.copy(mesh.current.position);
  },-.3);
  useLayoutEffect(()=>()=>{cast.geometry.dispose();cast.material.dispose();cast.surface.geometry.dispose();cast.surface.material.dispose();},[cast]);
  return <>
    <instancedMesh name={far?"walking-far":"walking-crowd"} ref={mesh} args={[cast.geometry,cast.material,CROWD_LIMIT]} frustumCulled={false} raycast={()=>{}} />
    <instancedMesh ref={contacts} args={[cast.surface.geometry,cast.surface.material,CROWD_LIMIT]} frustumCulled={false} raycast={()=>{}} />
  </>;
}
