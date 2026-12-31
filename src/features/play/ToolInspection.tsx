"use client";

import { Canvas, useThree } from "@react-three/fiber";
import { Component, useEffect, useMemo, useRef, type ReactNode } from "react";
import { DoubleSide, Group, Shape } from "three";
import { RotateCcw, ZoomIn, ZoomOut } from "lucide-react";
import type { ShopTool } from "./field-outfitters";
import styles from "./Outfitters.module.css";

function Head({axe}:{axe:boolean}) {
  const shape=useMemo(()=>{
    const outline=new Shape();
    if(axe){
      outline.moveTo(-.24,-.07).lineTo(-.24,.1).lineTo(.08,.1);
      outline.quadraticCurveTo(.31,.11,.5,.21);
      outline.bezierCurveTo(.57,.13,.61,-.19,.49,-.31);
      outline.quadraticCurveTo(.27,-.09,-.24,-.07);
    }else{
      outline.moveTo(-.62,-.21);
      outline.quadraticCurveTo(0,.39,.62,-.21);
      outline.quadraticCurveTo(.02,.06,-.62,-.21);
    }
    return outline;
  },[axe]);
  return <group position={[0,.57,0]}>
    <mesh position={[0,0,-.047]}>
      <extrudeGeometry args={[shape,{depth:.094,bevelThickness:.038,bevelSize:.024,bevelSegments:3,curveSegments:12}]}/>
      <meshStandardMaterial attach="material-0" color="#536978" roughness={.59} metalness={.27}/>
      <meshStandardMaterial attach="material-1" color="#a9c6c4" roughness={.3} metalness={.44}/>
    </mesh>
    <mesh><cylinderGeometry args={[.115,.112,.24,10]}/><meshStandardMaterial color="#313c42" roughness={.55}/></mesh>
    {[-1,1].map(side=><mesh key={side} position={[0,0,side*.104]} rotation={[Math.PI/2,0,Math.PI/4]}>
      <cylinderGeometry args={[.048,.055,.024,6]}/><meshStandardMaterial color="#efbb6d" metalness={.52} roughness={.33}/>
    </mesh>)}
  </group>;
}

type Controls = {reset():void; zoom(factor:number):void};
function Model({kind,actions}:{kind:ShopTool;actions:{current:Controls|null}}){
  const root=useRef<Group>(null);
  const {gl,invalidate}=useThree();
  useEffect(()=>{
    const item=root.current!,canvas=gl.domElement;
    const fingers=new Map<number,{x:number;y:number}>();
    const zoom=(factor:number)=>{
      item.scale.setScalar(Math.max(.65,Math.min(2.25,item.scale.x*factor)));
      invalidate();
    };
    const reset=()=>{
      item.rotation.set(-.14,-.35,-.68);
      item.scale.setScalar(1);
      item.position.set(0,0,0);invalidate();
    };
    actions.current={reset,zoom};reset();
    const down=(e:PointerEvent)=>{
      if(fingers.size>=2)return;
      canvas.setPointerCapture(e.pointerId);
      fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    };
    const up=(e:PointerEvent)=>{fingers.delete(e.pointerId);};
    const move=(e:PointerEvent)=>{
      const p=fingers.get(e.pointerId);if(!p)return;
      const dx=e.clientX-p.x,dy=e.clientY-p.y;
      if(fingers.size===2){
        for(const q of fingers.values())if(q!==p){
          const distance=Math.hypot(q.x-p.x,q.y-p.y);
          if(distance>6)zoom(Math.hypot(q.x-e.clientX,q.y-e.clientY)/distance);
          item.position.x=Math.max(-.58,Math.min(.58,item.position.x+dx/canvas.clientHeight));
          item.position.y=Math.max(-.58,Math.min(.58,item.position.y-dy/canvas.clientHeight));
        }
      }else{
        item.rotateOnWorldAxis(item.up,dx*.014);
        item.rotateOnWorldAxis(axis,dy*.014);
      }
      p.x=e.clientX;p.y=e.clientY;invalidate();
    };
    const axis=item.up.clone().set(1,0,0);
    const wheel=(e:WheelEvent)=>{e.preventDefault();zoom(Math.exp(-e.deltaY*.0015));};
    const key=(e:KeyboardEvent)=>{
      if(e.key==="ArrowRight"||e.key==="ArrowLeft")item.rotateOnWorldAxis(item.up,e.key==="ArrowRight"?.25:-.25);
      else if(e.key==="ArrowDown"||e.key==="ArrowUp")item.rotateOnWorldAxis(axis,e.key==="ArrowDown"?.25:-.25);
      else if(e.key==="Home") reset();
      else return;
      e.preventDefault();invalidate();
    };
    canvas.tabIndex=0;
    canvas.setAttribute("aria-label","Rotate tool with arrow keys or drag. Pinch to zoom and move. Home resets.");
    canvas.addEventListener("pointerdown",down);canvas.addEventListener("pointermove",move);
    canvas.addEventListener("pointerup",up);canvas.addEventListener("pointercancel",up);
    canvas.addEventListener("lostpointercapture",up);canvas.addEventListener("wheel",wheel,{passive:false});
    canvas.addEventListener("keydown",key);
    return ()=>{
      actions.current=null;fingers.clear();
      canvas.removeEventListener("pointerdown",down);canvas.removeEventListener("pointermove",move);
      canvas.removeEventListener("pointerup",up);canvas.removeEventListener("pointercancel",up);
      canvas.removeEventListener("lostpointercapture",up);canvas.removeEventListener("wheel",wheel);
      canvas.removeEventListener("keydown",key);
    };
  },[actions,gl,invalidate]);
  return <group ref={root} rotation={[-.14,-.35,-.68]}>
    <mesh position={[0,-.045,0]}><cylinderGeometry args={[.068,.056,1.55,18]}/><meshStandardMaterial color="#ad6231" roughness={.65}/></mesh>
    <Head axe={kind==="steward-axe"}/>
    {[-.8,-.32,.385,.715].map(y=><mesh key={y} position={[0,y,0]}>
      <cylinderGeometry args={[.082,.082,.043,16]}/><meshStandardMaterial color="#dfaa61" metalness={.43} roughness={.38}/>
    </mesh>)}
    {Array.from({length:10},(_,i)=><mesh key={i} position={[0,-.76+i*.044,0]} rotation={[0,0,.13]}>
      <cylinderGeometry args={[.073,.07,.048,16]}/><meshStandardMaterial color={i%2?"#40241a":"#512d22"} roughness={.74}/>
    </mesh>)}
  </group>;
}

class PreviewBoundary extends Component<{children:ReactNode;fallback:ReactNode}> {
  state={failed:false};
  static getDerivedStateFromError(){return {failed:true};}
  render(){return this.state.failed?this.props.fallback:this.props.children;}
}

export function ToolInspection({kind,fallback}:{kind:ShopTool;fallback:ReactNode}){
  const actions=useRef<Controls|null>(null);
  return <div className={styles.turntable}>
    <PreviewBoundary fallback={fallback}>
      <Canvas frameloop="demand" dpr={[1,2]} camera={{position:[0,0,3.15],fov:36,near:.1,far:9}} fallback={fallback}>
        <hemisphereLight args={["#fff4df","#637d77",1.8]}/>
        <directionalLight position={[-2,3,4]} intensity={3} color="#ffebcb"/>
        <directionalLight position={[2,1,-2]} intensity={4} color="#9efff0"/>
        <group position={[0,.06,0]}><Model kind={kind} actions={actions}/></group>
        <mesh position={[0,-.815,0]}><cylinderGeometry args={[.8,.85,.065,64]}/><meshStandardMaterial color="#274846" metalness={.34}/></mesh>
        <mesh position={[0,-.778,0]} rotation={[-Math.PI/2,0,0]}><ringGeometry args={[.72,.731,64]}/><meshBasicMaterial side={DoubleSide} color="#efc77a"/></mesh>
      </Canvas>
    </PreviewBoundary>
    <div className={styles.lens}>
      <button type="button" aria-label="Zoom in" onClick={()=>actions.current?.zoom(1.2)}><ZoomIn/></button>
      <button type="button" aria-label="Zoom out" onClick={()=>actions.current?.zoom(1/1.2)}><ZoomOut/></button>
      <button type="button" aria-label="Reset view" onClick={()=>actions.current?.reset()}><RotateCcw/></button>
    </div>
  </div>;
}
