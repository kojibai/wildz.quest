"use client";

import { useFrame } from "@react-three/fiber";
import { useContext, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { wildsFieldForScene } from "./use-wilds-foliage-breeze";
import { HandLightSocket } from "./WildsLantern";
import { useWildsReadability } from "./WildsReadabilityContext";
import type { TrailLight, Bonfire } from "./wilds-trail-light";

function tint(shape:THREE.BufferGeometry, tone:string) {
  const geo=shape.index ? shape.toNonIndexed() : shape;
  const color=new THREE.Color(tone);
  const colors=new THREE.BufferAttribute(new Float32Array(geo.attributes.position!.count*3),3);
  for(let i=0;i<colors.count;i++) colors.setXYZ(i,color.r,color.g,color.b);
  geo.setAttribute("color",colors);
  return geo;
}

function hearth() {
  const pieces:THREE.BufferGeometry[]=[];
  for(let i=0;i<11;i++) {
    const yaw=i*Math.PI*2/11;
    pieces.push(tint(new THREE.DodecahedronGeometry(.125+.018*Math.sin(i*5))
      .scale(1,.63,.82).rotateY(yaw).translate(.43*Math.sin(yaw),.043,.43*Math.cos(yaw)),
      ["#675749","#877467","#655a55"][i%3]!));
  }
  for(let i=0;i<7;i++) {
    pieces.push(tint(new THREE.CylinderGeometry(.048,.071,.72,8).rotateX(1.13)
      .translate(0,.17,.05).rotateY(i*2.4),i%2?"#412014":"#291710"));
  }
  return mergeGeometries(pieces,false);
}

function tongues() {
  const parts:THREE.BufferGeometry[]=[];
  const color=new THREE.Color();
  for(let i=0;i<10;i++){
    const height=i===0?.96:.43+.31*(.5+.5*Math.cos(i*4));
    const tongue=tint(new THREE.CylinderGeometry(.002,i===0?.22:.102,height,7,6,true),"#ff8520");
    const p=tongue.attributes.position!, colors=tongue.attributes.color!;
    for(let j=0;j<p.count;j++){
      const t=p.getY(j)/height+.5;
      p.setXYZ(j,p.getX(j)+Math.sin(t*6+i)*.069*t,p.getY(j)+height*.5,p.getZ(j)+t*t*.09);
      color.setRGB(1,.09+.78*(1-t)**2,.012+.26*(1-t)**5);
      colors.setXYZ(j,color.r,color.g,color.b);
    }
    parts.push(tongue.translate(i===0?0:.192,0,0).rotateY(i*2.4));
  }
  return mergeGeometries(parts,false);
}

function Flame({light}:{light?:React.RefObject<THREE.PointLight|null>}) {
  const small=!light;
  const mesh=useRef<THREE.Mesh>(null);
  const shape=useMemo(tongues,[]);
  useEffect(()=>()=>shape.dispose(),[shape]);
  const {motionScale}=useWildsReadability();
  const age=useRef(0);
  const size=small?.31:1;
  useFrame(({clock,scene},delta)=>{
    if(!mesh.current) return;
    const t=clock.elapsedTime+(small?3:0);
    age.current=Math.min(1,age.current+Math.min(delta,.05)/(small?.18:.3));
    const ignition=motionScale ? .18+.82*(1-(1-age.current)**3) : 1;
    const swell=motionScale ? .072*Math.sin(7*t)+.043*Math.sin(15*t) : 0;
    mesh.current.scale.y=size*ignition*(1+swell);
    if(light?.current) light.current.intensity=9*ignition*(1+swell*.65);
    if(!motionScale) return;
    const weather=small?undefined:wildsFieldForScene(scene)?.weather;
    mesh.current.rotation.x=THREE.MathUtils.clamp((weather?.windZ??0)*.22,-.32,.32);
    mesh.current.rotation.z=.065*Math.sin(t*5)-THREE.MathUtils.clamp((weather?.windX??0)*.22,-.32,.32);
    mesh.current.rotation.y=t*.82;
  });
  return <mesh geometry={shape} ref={mesh} scale={size}>
    <meshBasicMaterial vertexColors toneMapped={false} side={THREE.DoubleSide}/>
  </mesh>;
}

function BurningRing({light}:{light:React.RefObject<THREE.PointLight|null>}) {
  const geometry=useMemo(hearth,[]);
  useEffect(()=>()=>geometry.dispose(),[geometry]);
  return <group name="trail-bonfire">
    <mesh geometry={geometry}><meshStandardMaterial vertexColors roughness={.93}/></mesh>
    <group position={[0,.16,0]}><Flame light={light}/></group>
  </group>;
}

export function WildsBonfire({fire,player,floor}:{fire?:Bonfire|null;player:{x:number;z:number};floor:number}) {
  const light=useRef<THREE.PointLight>(null);
  const nearby=fire && Math.hypot(fire.x-player.x,fire.z-player.z)<36;
  // Only the light slot persists. No geometry or frame work outside camp.
  return <group position={nearby?[fire.x-player.x,fire.y-floor,fire.z-player.z]:[0,0,0]}>
    <pointLight ref={light} castShadow={false} color="#ffac55" position={[0,.7,0]}
      distance={7} decay={1.8} intensity={nearby?9:0}/>
    {nearby && <BurningRing light={light}/>}
  </group>;
}

export function WildsHandLight({kind}:{kind:NonNullable<TrailLight["hand"]>}) {
  const socket=useContext(HandLightSocket);
  const torch=kind==="torch";
  return <group name={"trail-"+kind} position={[-.015,-.08,0]} rotation={[torch?-1.45:Math.PI,.04,torch?.21:0]}>
    <mesh position={[0,torch?.13:0,0]}>
      <cylinderGeometry args={torch?[.033,.023,.64,9]:[.043,.041,.23,12]}/>
      <meshStandardMaterial color={torch?"#915330":"#243738"} roughness={.67}/>
    </mesh>
    <mesh position={[0,torch?.406:.121,0]}>
      <cylinderGeometry args={torch?[.062,.046,.108,9]:[.067,.044,.079,14]}/>
      <meshStandardMaterial color={torch?"#493127":"#af8445"} roughness={.51}/>
    </mesh>
    {torch?<group ref={socket?.torch} position={[0,.448,0]}><Flame/></group>:<mesh ref={socket?.lens} position={[0,.162,0]}>
      <cylinderGeometry args={[.054,.054,.006,14]}/><meshBasicMaterial color="#fff4d7"/>
    </mesh>}
  </group>;
}
