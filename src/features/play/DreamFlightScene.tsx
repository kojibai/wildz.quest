import { useFrame } from "@react-three/fiber";
import { memo, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { Look } from "../wardrobe/styles";
import { projectCardKaiAppearance } from "./card-kai-appearance";
import { clampAim, dreamColors, stepFlight, type DreamSound, type Flight } from "./dream-flight";
import { DreamSky } from "./DreamSky";
import type { PortableCardAsset } from "./portable-card";
import { WildsCreatureActor } from "./WildsCreatureActor";
import { WildsExplorer } from "./WildsExplorer";
import { createGroundedWildsAerialState } from "./wilds-aerial-traversal";
import type { ExplorerVisual } from "./wilds-explorer-appearance";

export type DreamParty={character:ExplorerVisual; identityKey:string; look?:Look; cards:PortableCardAsset[]};
const origin={x:0,z:0};
const orbit=Array.from({length:12},(_,i)=>i*Math.PI/6);
const Companion=memo(function Companion({card,index,f}:{card:PortableCardAsset;index:number;f:Flight}){
  const a=useMemo(()=>projectCardKaiAppearance(card),[card]);
  const ref=useRef<THREE.Group>(null);
  useFrame(({clock})=>{
    const t=clock.elapsedTime,angle=t*.95+index*2.09;
    const side=index===0?1:index===1?-1:0;
    const object=ref.current!;
    object.position.set(side*1.32+Math.sin(angle)*.16, (index===2?1.5:.18)+.2*Math.cos(angle*2),-.42+Math.cos(angle)*.35-Math.min(2,f.shield)*.54);
    object.rotation.set(.1,Math.PI+.25*Math.sin(angle),.1*Math.cos(angle));
  });
  return <group ref={ref} scale={.55}>
    <WildsCreatureActor familyId={card.manifest.familyId} formId={card.manifest.formId} pose="curious" locomotion="air"
      {...a.palette} face={a.face} anatomy={a.anatomy} cadenceMs={a.cadenceMs} morphology={a.morphology} identityToken={a.fingerprint}/>
  </group>;
});

export const DreamFlightScene=memo(function DreamFlightScene({flying=true,flight:f,party,keys,read,update,sides,sound}:{flying?:boolean;sound?:DreamSound;sides:number;flight:Flight;party:DreamParty;keys:Set<string>;read:()=>number;update:(completed:ReturnType<typeof stepFlight>)=>void}){
  const gate=useRef<THREE.Group>(null),pilot=useRef<THREE.Group>(null),burst=useRef<THREE.Group>(null);
  const shard=useRef<THREE.Group>(null), foe=useRef<THREE.Group>(null),beam=useRef<THREE.Mesh>(null);
  const trail=useRef<THREE.InstancedMesh>(null);
  const dot=useMemo(()=>new THREE.Object3D(),[]);
  const tint=useMemo(()=>new THREE.MeshBasicMaterial({color:"#ffdc83",toneMapped:false}),[]);
  useEffect(()=>()=>tint.dispose(),[tint]);
  const halo=useRef<THREE.MeshBasicMaterial>(null);
  const aerial=useRef({...createGroundedWildsAerialState(origin,0),mode:"glide" as const});
  const cursor=useRef(0);
  const first=useRef(true),last=useRef(-1),pulse=useRef(f.trial.enteredUPulse);
  const history=useMemo(()=>Array.from({length:36},()=>new THREE.Vector3()),[]);
  useFrame(({viewport,clock},delta)=>{
    const dt=Math.min(delta,.08), t=clock.elapsedTime;
    if(!flying){
      // Coast with the same party and sky while the next challenge is active.
      // No gate simulation, trial reads, trail uploads or collision work.
      const actor=pilot.current!;
      const half=Math.min(viewport.width,viewport.height)*.5;
      const ease=1-Math.exp(-dt*5);
      f.x*=1-ease;f.y*=1-ease;f.elapsed+=dt;
      f.burst=Math.max(0,f.burst-dt);f.shield=0;f.perfect=0;
      f.breath=.5-.5*Math.cos(t*1.4);
      actor.position.set(-.5*half+.08*half*Math.sin(t*.45),viewport.height*.22+.06*Math.sin(t*1.5),0);
      actor.scale.setScalar(half*.21);
      actor.rotation.set(-.24,.14*Math.sin(t),.08*Math.sin(t*.9));
      first.current=true;
      return;
    }
    const dx=Number(keys.has("ArrowRight")||keys.has("d"))-Number(keys.has("ArrowLeft")||keys.has("a"));
    const dy=Number(keys.has("ArrowUp")||keys.has("w"))-Number(keys.has("ArrowDown")||keys.has("s"));
    if(dx)f.aimX=clampAim(f.aimX+dx*dt*1.2);
    if(dy)f.aimY=clampAim(f.aimY+dy*dt*1.2);
    const prev=f.taps.length,misses=f.misses;
    if(f.phase==="flying"){
      const sample=t-last.current>.12;
      if(sample || f.approach>.96)pulse.current=read();
      if(sample)last.current=t;
      const completed=stepFlight(f,dt,viewport.aspect,pulse.current,sound);
      if(f.taps.length!==prev || f.misses!==misses || f.phase!=="flying" || sample)update(completed);
    }
    const halfX=viewport.width*.5,halfY=viewport.height*.5,s=Math.min(halfX,halfY);
    const actor=pilot.current!;
    actor.position.set(f.x*halfX,f.y*halfY+.028*Math.sin(t*3),0);
    actor.rotation.set(-.36+f.climb,f.bank*.38,f.bank);
    actor.scale.setScalar(s*.39);
    const target=gate.current!,depth=1+(1-f.approach)*2.6;
    target.visible=f.phase==="flying";
    target.position.set(f.gateX*halfX*depth,f.gateY*halfY*depth,8*(1-depth));
    target.rotation.z=t*.47+f.breath*.18;
    target.scale.setScalar(s*(.29+f.assist*.012)*(1.7-.7*f.approach));
    tint.color.set(dreamColors[f.route[f.taps.length]??3]);
    halo.current!.color.copy(tint.color);
    halo.current!.opacity=.16+.25*f.breath+.18*f.perfect;
    const jewel=shard.current!;
    jewel.visible=!f.collected && f.approach<.76;
    jewel.position.set(f.shardX*halfX,f.shardY*halfY,0);
    jewel.rotation.set(.2,t*3,.22*Math.sin(t*4));jewel.scale.setScalar(s*.073*(1+.26*f.breath));
    const enemy=foe.current!;
    enemy.visible=f.enemy && f.damage<1;
    enemy.position.copy(target.position);enemy.position.z+=.12;
    enemy.rotation.z=.29*Math.sin(t*3);
    enemy.scale.setScalar(target.scale.x*(1-f.damage*.38));
    const ray=beam.current!;
    ray.visible=f.locked;
    if(f.locked){
      ray.position.copy(actor.position).lerp(enemy.position,.5);
      ray.lookAt(enemy.position);
      ray.scale.set(.025+.012*Math.sin(t*35),.03,actor.position.distanceTo(enemy.position));
    }
    const flare=burst.current!;
    flare.visible=f.burst>0;
    if(f.taps.length!==prev || f.damage===1 && f.burst===.75)flare.position.copy(actor.position);
    flare.scale.setScalar(s*(.96-f.burst)*2.4);
    flare.rotation.z=t;
    const path=trail.current!;
    if(first.current){for(const h of history)h.copy(actor.position);first.current=false;}
    cursor.current=(cursor.current+history.length-1)%history.length;
    history[cursor.current]!.copy(actor.position);
    for(let i=0;i<history.length;i++){
      const h=history[(cursor.current+i)%history.length]!,u=i/history.length;
      for(let side=0;side<2;side++){
        // Keep both trails attached to the wings as the camera perspective
        // widens behind the flyer, including at the edges of a phone screen.
        const z=i*.113,projection=1-z/8;
        dot.position.set((h.x+s*(side?1:-1)*(.24+.055*Math.sin(u*7+t*2)))*projection,
          (h.y-s*(.12+.58*u))*projection,z);
        dot.scale.setScalar(s*(1-u)*(.014+Math.min(2,f.shield)*.006+f.burst*.018));
        dot.updateMatrix();path.setMatrixAt(2*i+side,dot.matrix);
      }
    }
    path.instanceMatrix.needsUpdate=true;
  });
  return <>
    <DreamSky flight={f}/>
    <hemisphereLight intensity={2.1} color="#e4edff" groundColor="#a484ed"/>
    <directionalLight position={[4,5,3]} intensity={2.3} color="#fff2d3"/>
    <directionalLight position={[-4,1,-5]} intensity={4} color="#7dfbff"/>
    <group visible={flying}>
    <group ref={gate}>
      <mesh material={tint}><torusGeometry args={[1,.044,8,64]}/></mesh>
      <mesh><torusGeometry args={[1.15,.008,4,64]}/><meshBasicMaterial color="#fff7d4"/></mesh>
      <mesh><ringGeometry args={[.83,1.1,64]}/><meshBasicMaterial ref={halo} transparent depthWrite={false} blending={THREE.AdditiveBlending}/></mesh>
      <mesh><octahedronGeometry args={[.17]}/><meshBasicMaterial color="white"/></mesh>
      {Array.from({length:sides},(_,i)=><group rotation-z={i*Math.PI*2/sides} key={i}>
        <mesh position={[0,1.17,0]} material={tint} scale={[.058,i%3?.105:.25,.075]}><octahedronGeometry/></mesh>
      </group>)}
    </group>
    <group ref={shard}>
      <mesh scale={[.8,1.6,.8]}><octahedronGeometry/><meshStandardMaterial color="#fff09a" emissive="#ff9329" emissiveIntensity={1.6}/></mesh>
      <mesh rotation-x={1.15}><torusGeometry args={[1.42,.086,5,24]}/><meshBasicMaterial color="#fffabc"/></mesh>
    </group>
    <group ref={foe}>
      <mesh><icosahedronGeometry args={[.79,1]}/><meshStandardMaterial color="#451455" flatShading emissive="#370c49"/></mesh>
      {[-1,1].map(sign=><group key={sign} scale-x={sign}>
        <mesh position={[.25,.04,.75]} rotation-z={.3} scale={[.18,.068,.04]}><octahedronGeometry/><meshBasicMaterial color="#ff507c"/></mesh>
        <mesh position={[.53,.64,0]} rotation-z={-.43}><coneGeometry args={[.24,.9,5]}/><meshStandardMaterial color="#fd6596"/></mesh>
        <mesh position={[1.05,-.01,0]} rotation-z={-1.1}><coneGeometry args={[.36,1.35,4]}/><meshStandardMaterial color="#cb4aa4" flatShading/></mesh>
      </group>)}
    </group>
    <mesh ref={beam}><boxGeometry/><meshBasicMaterial color="#b3ffff" transparent opacity={.95} blending={THREE.AdditiveBlending}/></mesh>
    <group ref={burst}>{orbit.map((angle,i)=><group rotation-z={angle} key={i}>
      <mesh position={[0,1,0]} scale={[.018,.12,.018]}><octahedronGeometry/><meshBasicMaterial color="#fffabc"/></mesh>
    </group>)}</group>
    <instancedMesh ref={trail} args={[undefined,undefined,72]} frustumCulled={false}>
      <sphereGeometry args={[1,5,4]}/><meshBasicMaterial color="#7dfdff" transparent opacity={.84} blending={THREE.AdditiveBlending}/>
    </instancedMesh>
    </group>
    <group ref={pilot}>
      <group position={[0,-.75,0]}>
        <WildsExplorer worldPosition={origin} character={party.character} style={party.character.gender} look={party.look}
          identityKey={party.identityKey} aerialStateRef={aerial}/>
      </group>
      {party.cards.map((card,index)=><Companion key={card.id} card={card} index={index} f={f}/>)}
    </group>
  </>;
});
