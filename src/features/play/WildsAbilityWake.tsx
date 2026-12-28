import { useMemo,useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { wildsFieldForScene } from "./use-wilds-foliage-breeze";
import { createFlightWake, writeFlightWake } from "./flight-wake";
import { createAbilityWake, wakeCount, writeWakeParticle } from "./ability-wake";
import { GOLDEN_ANGLE } from "./wilds-natural-form";
import type { WildsWorldCapabilityFamily } from "./wilds-world-capability-registry";

type FlightMotion = { current: { speed: number; distance: number } };

export function FlightWake({ gait, glide }: { gait: FlightMotion; glide: boolean }) {
  const buffers = useMemo(createFlightWake, []);
  const mesh = useRef<THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>>(null);
  useFrame(({scene}) => {
    const wake = mesh.current;
    if (!wake) return;
    const { speed, distance } = gait.current;
    const opacity = writeFlightWake(buffers.positions, speed, distance, glide);
    wake.visible = opacity > 0;
    if (!wake.visible) return;
    const field=wildsFieldForScene(scene);
    wake.material.opacity = field?.flying ? opacity*(1+.18*field.radioEnergy) : opacity;
    wake.geometry.getAttribute("position").needsUpdate = true;
  });
  return <mesh name="wingtip-wake" ref={mesh} frustumCulled={false}>
    <bufferGeometry>
      <bufferAttribute attach="index" args={[buffers.indices, 1]} />
      <bufferAttribute attach="attributes-position" args={[buffers.positions, 3]} usage={THREE.DynamicDrawUsage} />
      <bufferAttribute attach="attributes-color" args={[buffers.colors, 4]} />
    </bufferGeometry>
    <meshBasicMaterial vertexColors transparent side={THREE.DoubleSide} forceSinglePass depthWrite={false} toneMapped={false} />
  </mesh>;
}

// One transparent batch replaces the fixed capability ring. All motion is
// local to the actual companion and shares the creature's breathing cadence.
export function WildsAbilityWake({family,seed,tint,cadence,still}:{
  family:WildsWorldCapabilityFamily;seed:number;tint:string;cadence:number;still:boolean;
}) {
  const buffers = useMemo(createAbilityWake, []);
  const mesh = useRef<THREE.Mesh>(null);
  const pose=useMemo(()=>new THREE.Object3D(),[]);
  const time=useRef(0);
  const earth=family==="burrow" || family==="quarry" || family==="lumber" || family==="climb";
  const color=useMemo(()=>new THREE.Color(earth?"#ffce78":family==="light"?"#fff6a2":"#8effcf")
    .lerp(new THREE.Color(tint),.28),[earth,tint,family]);
  useFrame((_,dt)=>{
    const batch=mesh.current;
    if(!batch || still && time.current>0)return;
    time.current+=still ? .33 : Math.min(dt,.06);
    const t=time.current*1200/Math.max(600,cadence);
    for(let i=0;i<wakeCount;i++){
      const p=(i*.618033989+t*(earth?1.65:.56))%1;
      const a=seed%32+i*GOLDEN_ANGLE;
      const size=.014+.028*Math.sin(Math.PI*p);
      pose.scale.setScalar(size);
      pose.rotation.set(0,a,0);
      if(earth){
        const rise=family==="climb"?p*1.45:4*p*(1-p)*(family==="quarry"?.65:.37);
        pose.position.set(Math.sin(a)*(.35+p*.55),.04+rise,Math.cos(a)*(.35+p*.55));
        pose.rotation.x=p*5;
        pose.scale.y*=family==="lumber"?2.5:1;
      }else if(family==="track"){
        const r=.48+1.65*(t%1);
        pose.position.set(Math.sin(a)*r,.08,Math.cos(a)*r);
        pose.scale.set(.11,.017,.022);
      }else{
        const r=.45+.22*Math.cos(a+3*t);
        pose.position.set(Math.sin(a+t)*r,.12+p*1.32,Math.cos(a+t)*r);
        pose.scale.y*=family==="light"?1.9:1;
      }
      pose.updateMatrix();
      writeWakeParticle(buffers.positions, i, pose.matrix.elements);
    }
    batch.geometry.getAttribute("position").needsUpdate = true;
  });
  return <mesh name={"ability-"+family} ref={mesh} frustumCulled={false}>
    <bufferGeometry>
      <bufferAttribute attach="index" args={[buffers.indices, 1]} />
      <bufferAttribute attach="attributes-position" args={[buffers.positions, 3]} usage={THREE.DynamicDrawUsage} />
    </bufferGeometry>
    <meshBasicMaterial transparent opacity={still?.38:.7} color={color} depthWrite={false}/>
  </mesh>;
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
