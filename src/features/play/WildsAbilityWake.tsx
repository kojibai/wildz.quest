import { useMemo,useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { GOLDEN_ANGLE } from "./wilds-natural-form";
import type { WildsWorldCapabilityFamily } from "./wilds-world-capability-registry";

// One transparent batch replaces the fixed capability ring. All motion is
// local to the actual companion and shares the creature's breathing cadence.
export function WildsAbilityWake({family,seed,tint,cadence,still}:{
  family:WildsWorldCapabilityFamily;seed:number;tint:string;cadence:number;still:boolean;
}) {
  const mesh=useRef<THREE.InstancedMesh>(null);
  const pose=useMemo(()=>new THREE.Object3D(),[]);
  const time=useRef(0);
  const water=family==="dive" || family==="swim" || family==="current";
  const earth=family==="burrow" || family==="quarry" || family==="lumber" || family==="climb";
  const color=useMemo(()=>new THREE.Color(water?"#83ecff":earth?"#ffce78":family==="light"?"#fff6a2":"#8effcf")
    .lerp(new THREE.Color(tint),.28),[water,earth,tint,family]);
  useFrame((_,dt)=>{
    const batch=mesh.current;
    if(!batch || still && time.current>0)return;
    time.current+=still ? .33 : Math.min(dt,.06);
    const t=time.current*1200/Math.max(600,cadence);
    for(let i=0;i<24;i++){
      const p=(i*.618033989+t*(water?1.2:earth?1.65:.56))%1;
      const a=seed%32+i*GOLDEN_ANGLE;
      const side=i%2?1:-1;
      const size=.014+.028*Math.sin(Math.PI*p);
      pose.scale.setScalar(size);
      pose.rotation.set(0,a,0);
      if(water){
        const wake=family==="current";
        pose.position.set(side*(.38+p*.42)+.08*Math.sin(a+6*p),.12+p*(family==="dive"?1.55:.36),-p*(wake?2.25:1.1));
        pose.scale.z*=wake?5:1.2;
        pose.rotation.y=0;
      }else if(earth){
        const rise=family==="climb"?p*1.45:4*p*(1-p)*(family==="quarry"?.65:.37);
        pose.position.set(Math.sin(a)*(.35+p*.55),.04+rise,Math.cos(a)*(.35+p*.55));
        pose.rotation.x=p*5;
        pose.scale.y*=family==="lumber"?2.5:1;
      }else if(family==="track"){
        const r=.48+1.65*(t%1);
        pose.position.set(Math.sin(a)*r,.08,Math.cos(a)*r);
        pose.scale.set(.11,.017,.022);
      }else if(family==="flight" || family==="glide"){
        pose.position.set(side*(.48+.22*Math.sin(a)+p*.25),.45+.14*Math.cos(a+t*4),-p*1.85);
        pose.scale.set(.014,.014,size*5);
        pose.rotation.y=0;
      }else{
        const r=.45+.22*Math.cos(a+3*t);
        pose.position.set(Math.sin(a+t)*r,.12+p*1.32,Math.cos(a+t)*r);
        pose.scale.y*=family==="light"?1.9:1;
      }
      pose.updateMatrix();
      batch.setMatrixAt(i,pose.matrix);
    }
    batch.instanceMatrix.needsUpdate=true;
  });
  return <instancedMesh name={"ability-"+family} ref={mesh} args={[undefined,undefined,24]} frustumCulled={false}>
    <octahedronGeometry args={[1,0]}/>
    <meshBasicMaterial transparent opacity={still?.38:.7} color={color} depthWrite={false} toneMapped={false}/>
  </instancedMesh>;
}

// A short-lived stem and leaves share a single batch. The root stays on the
// physical lip while the explorer shimmies, then retracts during the pull-up.
export function GroveVine({vertical,player,floor,still}:{
  vertical:{current:{ledge?:import("./wilds-ledge-traversal").WildsLedgeTraversal}};
  player:{x:number;z:number}; floor:number; still:boolean;
}) {
  const mesh=useRef<THREE.InstancedMesh>(null);
  const stem=useMemo(()=>new THREE.Object3D(),[]);
  const color=useMemo(()=>new THREE.Color(),[]);
  const elapsed=useRef(0);
  useFrame((_,delta)=>{
    const batch=mesh.current, grip=vertical.current.ledge;
    if (!batch) return;
    batch.visible=!!grip && !grip.edge.vault;
    if (!grip || !batch.visible) return;
    const yaw=grip.edge.heading;
    batch.position.set(grip.x-player.x+.14*Math.sin(yaw),grip.y-floor+.04,grip.z-player.z+.14*Math.cos(yaw));
    batch.rotation.y=yaw;
    if (elapsed.current===0) {
      for (let i=0;i<24;i++) {
        const leaf=i%3===2, angle=i*GOLDEN_ANGLE;
        const x=Math.sin(angle), z=Math.cos(angle);
        stem.position.set(x*(leaf?.095:.015),-.055-i*.064,z*(leaf?.095:.015));
        stem.scale.set(leaf?.065:.05,leaf?.041:.127,leaf?.135:.05);
        stem.rotation.set(leaf?.42:0,angle,0,"YXZ");
        stem.updateMatrix();
        batch.setMatrixAt(i,stem.matrix);
        batch.setColorAt(i,color.set(leaf?i%2?"#b3f886":"#6edd82":"#4ba76b"));
      }
      batch.instanceMatrix.needsUpdate=true;
      if(batch.instanceColor)batch.instanceColor.needsUpdate=true;
    }
    elapsed.current+=delta;
    batch.scale.y=still ? 1 : Math.max(.001,Math.min(1,elapsed.current*4.5)*(1-grip.progress**2));
  });
  return <instancedMesh ref={mesh} args={[undefined,undefined,24]} frustumCulled={false}>
    <octahedronGeometry args={[1]}/><meshStandardMaterial emissive="#143319" roughness={.78}/>
  </instancedMesh>;
}
