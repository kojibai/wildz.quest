"use client";

import {useEffect,useLayoutEffect,useMemo,useRef,useState,type RefObject} from "react";
import {Canvas,useFrame,useThree} from "@react-three/fiber";
import {MathUtils,Vector3,type Object3D} from "three";
import {animateCallExpression,createCallExpression,createListeningPose,updateListeningPose,type SpeechFrame} from "./call-expression";
import {useCallDrag} from "./call-drag";
import {Maximize2,Minimize2,Captions,Mic,MicOff,PhoneOff,Video,VideoOff} from "lucide-react";
import {WildsCreatureActor} from "./WildsCreatureActor";
import {projectCardKaiAppearance} from "./card-kai-appearance";
import type {FieldExpression} from "./WildsFieldCompanion";
import type {PortableCardAsset} from "./portable-card";
import type {CallPhase} from "./trail-voice";
import type {Gaze} from "../wardrobe/face-direction";
import {followViewer} from "./trail-viewer";
import styles from "./WildsTrailTalk.module.css";

// The small portrait shares the screen with the live world. Drive only
// its render loop at video cadence. Voice and gaze run on their own clocks.
function FloatingVideoClock() {
  const invalidate=useThree(state=>state.invalidate);
  useEffect(()=>{
    let next=0, frame=0;
    const tick=(now:number)=>{
      if (now+.5>=next) {
        invalidate();
        next=Math.max(next+1000/30,now+1000/60);
      }
      frame=requestAnimationFrame(tick);
    };
    frame=requestAnimationFrame(tick);
    return ()=>cancelAnimationFrame(frame);
  },[invalidate]);
  return null;
}

function CallActor({asset,gaze,hearing,replying}:{hearing:boolean;replying:boolean;asset:PortableCardAsset; gaze:RefObject<Gaze|null>}) {
  const appearance=useMemo(()=>projectCardKaiAppearance(asset),[asset]);
  const face=useRef<Object3D|null>(null);
  const point=useMemo(()=>new Vector3(),[]);
  const yaw=useRef(0);
  const frame=useRef<SpeechFrame>({openness:0,spread:0,emphasis:0,lift:0});
  const performanceFace=useMemo(createCallExpression,[]);
  const attention=useMemo(()=>createListeningPose(parseInt(appearance.fingerprint.slice(-6),16)),[appearance.fingerprint]);
  const motion=useMemo<FieldExpression>(()=>({mouth:0,start:0,end:0,tone:"soft",call:performanceFace,listening:attention}),[performanceFace,attention]);
  // Some mobile recognizers send just the final transcript. Hold attention
  // until the first speech frame, without driving the jaw from a timer.
  const awaitingSpeech=useRef(false);
  useLayoutEffect(()=>{ awaitingSpeech.current=replying; },[replying]);
  useLayoutEffect(()=>{
    const animate=(event:Event)=>{
      const {assetId,openness,spread,emphasis,lift}=(event as CustomEvent<SpeechFrame & {assetId:string}>).detail;
      if (assetId!==asset.id) return;
      if (openness>0) awaitingSpeech.current=false;
      const now=performance.now();
      if (motion.end<now) motion.start=now;
      const target=frame.current;
      target.openness=openness;
      target.spread=spread ?? 0;
      target.emphasis=emphasis ?? openness*openness;
      target.lift=lift ?? 0;
      motion.end=now+180;
    };
    window.addEventListener("wildz-creature-mouth",animate);
    return ()=>window.removeEventListener("wildz-creature-mouth",animate);
  },[motion,asset.id]);
  useFrame(({camera,scene,size},delta)=>{
    const head=face.current ??= scene.getObjectByName("wilds-creature-face") ?? null;
    if (!head) return;
    const now=performance.now();
    const target=frame.current;
    if (now>=motion.end) target.openness=target.spread=target.emphasis=target.lift=0;
    animateCallExpression(performanceFace,target,delta);
    updateListeningPose(attention,(hearing || awaitingSpeech.current) && now>=motion.end,delta);
    motion.mouth=performanceFace.mouth;
    head.getWorldPosition(point);
    // Ease toward the viewer, keeping a little of the creature's own idle gaze.
    yaw.current=MathUtils.damp(yaw.current,gaze.current ? gaze.current.x*.38 : .065*Math.sin(performance.now()*.0013),6,delta);
    const distance=Math.max(1.56,1.25*size.height/size.width);
    camera.position.set(0,MathUtils.damp(camera.position.y,point.y-.075,4,delta),distance+.25);
    camera.lookAt(0,camera.position.y-.045,.25);
  },-1); // Apply the expression before the actor samples it this frame.
  return <WildsCreatureActor grounded pose="curious" attentionYaw={yaw} viewer={gaze} fieldExpression={motion}
    familyId={asset.manifest.familyId} formId={asset.manifest.formId}
    anatomy={appearance.anatomy} face={appearance.face} identityToken={appearance.fingerprint}
    morphology={appearance.morphology} cadenceMs={appearance.cadenceMs} {...appearance.palette}/>;
}

export function CreatureCall({portrait,mini,resize,asset,phase,issue,caption,toggle,end,voice,hearing}:{
  mini:boolean;resize:(mini:boolean)=>void;portrait:React.ReactNode;
  asset:PortableCardAsset;hearing?:boolean;phase:CallPhase;issue?:string;caption:string;toggle:()=>void;end:()=>void;voice:boolean;
}) {
  const [camera,setCamera]=useState(false);
  const [cameraIssue,setCameraIssue]=useState("");
  const [captions,setCaptions]=useState(true);
  const [elapsed,setElapsed]=useState(0);
  const gaze=useRef<Gaze|null>(null);
  const video=useRef<HTMLVideoElement>(null);
  const outer=useRef<HTMLDivElement>(null);
  const tile=useRef<HTMLElement>(null);
  const bounds=useRef<HTMLDivElement>(null);
  const viewer=useRef<HTMLButtonElement>(null);
  const moveViewer=useCallDrag(viewer,bounds,!mini,0);
  const moveCall=useCallDrag(tile,outer,mini,.32);
  useEffect(()=>{
    if (!cameraIssue) return;
    const timer=setTimeout(()=>setCameraIssue(""),3200);
    return ()=>clearTimeout(timer);
  },[cameraIssue]);
  const muted=phase==="muted" || phase==="blocked";
  useEffect(()=>{
    const start=performance.now();
    const interval=window.setInterval(()=>setElapsed(Math.floor((performance.now()-start)/1000)),1000);
    return ()=>clearInterval(interval);
  },[]);
  useEffect(()=>{
    if (!camera || !video.current) return;
    const view=video.current;
    let closed=false, stream:MediaStream|undefined, stop: (()=>void)|undefined;
    const off=()=>{if (!closed) setCamera(false);};
    async function start(){
      try {
        stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:"user",width:{ideal:480},height:{ideal:640},frameRate:{ideal:20}},audio:false});
        if (closed) {stream.getTracks().forEach(track=>track.stop());return;}
        stream.getVideoTracks()[0]?.addEventListener("ended",off);
        view.srcObject=stream;
        await view.play();
        if (!closed) stop=followViewer(view,direction=>{gaze.current=direction;});
      } catch {
        if (!closed) {setCameraIssue("Camera unavailable. You can keep talking.");off();}
      }
    }
    void start();
    return ()=>{
      closed=true;
      stop?.();
      stream?.getTracks().forEach(track=>track.stop());
      view.srcObject=null;
      gaze.current=null;
    };
  },[camera]);
  return <div ref={outer} className={styles.callBounds}><section ref={tile} className={styles.call} aria-label={`Live call with ${asset.manifest.name}`}>
    <div className={styles.scene}>
      <Canvas camera={{position:[0,.76,2.4],fov:39}} frameloop={mini?"demand":"always"} dpr={mini?1:[1,1.6]} gl={{antialias:true,alpha:true}}>
        <hemisphereLight args={["#fff8e7","#afdad4",1.75]}/>
        <directionalLight position={[3,4,4]} intensity={2.45} color="#fff1d9"/>
        <directionalLight position={[-2,1,2]} intensity={1} color="#beeaff"/>
        <directionalLight position={[-3,3,-4]} intensity={3.2} color="#acffdd"/>
        {mini && <FloatingVideoClock/>}
        <CallActor asset={asset} gaze={gaze} replying={phase==="reply"} hearing={phase==="listening" && !!hearing}/>
      </Canvas>
    </div>
    <button type="button" className={styles.resize} aria-label={mini?"Restore call":"Minimize call"} onClick={()=>resize(!mini)}>
      {mini?<Maximize2 size={18}/>:<Minimize2 size={20}/>}
    </button>
    {mini && <button type="button" className={styles.handle} aria-label="Move call" {...moveCall}/>}
    <div className={styles.callTitle}><strong>{asset.manifest.name}</strong>
      <small role="status">{phase==="listening"?"Listening":phase==="reply"?"In conversation":muted?"Mic off":""} · {Math.floor(elapsed/60)}:{String(elapsed%60).padStart(2,"0")}</small>
    </div>
    <div className={styles.viewerBounds} ref={bounds}>
      <button type="button" className={styles.viewer} ref={viewer} aria-label={camera?"Move self-view":"Move explorer portrait"} {...moveViewer}>
        {camera ? <video aria-label="Your camera" ref={video} muted autoPlay playsInline/> : <span>{portrait}</span>}
      </button>
    </div>
    <div className={styles.foot}>
      {(issue || cameraIssue || (captions || !voice) && caption) && <p className={styles.subtitle}>{issue || cameraIssue || caption}</p>}
      <div className={styles.controls}>
        <button type="button" onClick={toggle} aria-label={muted?"Unmute microphone":"Mute microphone"} data-off={muted}>{muted?<MicOff/>:<Mic/>}</button>
        <button type="button" aria-label={camera?"Turn camera off":"Turn camera on"} data-off={!camera} onClick={()=>{setCameraIssue("");setCamera(!camera);}}>{camera?<Video/>:<VideoOff/>}</button>
        <button type="button" aria-label="Live captions" aria-pressed={captions || !voice} disabled={!voice} onClick={()=>setCaptions(!captions)}><Captions/></button>
        <button type="button" aria-label="End call" className={styles.hangup} onClick={end}><PhoneOff/></button>
      </div>
    </div>
  </section></div>;
}
