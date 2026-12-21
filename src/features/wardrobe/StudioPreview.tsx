"use client";

import { Canvas, useThree } from "@react-three/fiber";
import { Component, memo, Suspense, useCallback, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Rotate3D } from "lucide-react";
import { WildsExplorer } from "../play/WildsExplorer";
import { WildsFirstDrawPreparation } from "../play/WildsFirstDrawPreparation";
import { prepareExplorerTextures } from "../play/wilds-character-material";
import { WildsExplorerPortrait } from "../play/WildsExplorerPortrait";
import { projectWildsExplorerAppearance } from "../play/wilds-explorer-appearance";
import { dress, type Category, type Look } from "./styles";
import type { ExplorerVisual } from "../play/wilds-explorer-appearance";
import css from "./studio.module.css";

const origin = {x: 0, z: 0};
// The profile handles drag on its stage using client coordinates. Fiber's
// scroll measurement also debounces its first ResizeObserver callback by
// 50 ms. Only dimensions matter for this fixed camera.
const profileResize = { scroll: false, debounce: 0 };
// Only the parent group turns during a drag. Keep the equipped meshes mounted.
const PreviewExplorer = memo(WildsExplorer);
function Lens({ focus, profile }: {focus: Category; profile: boolean}) {
  const {camera, invalidate, size} = useThree();
  useLayoutEffect(() => {
    if (!profile) return;
    // On slow connections a demand-rendered preview needs one more frame
    // when all the mapped surfaces arrive, even without a drag.
    let mounted = true;
    void prepareExplorerTextures().then(() => { if (mounted) invalidate(); });
    return () => { mounted = false; };
  }, [profile, invalidate]);
  useLayoutEffect(() => {
    const [y, distance]: [number, number] = focus === "boots" ? [.24, 1.25] : ["cut","head","frames","ears","dye"].includes(focus) ?
      [1.30, 1.46] : focus === "pants" ? [.5,1.8] : focus==="belt" ? [.79,1.55] :
      ["trim","sleeves","neck"].includes(focus) ? [.95, 1.74] : [.82, 3.18];
    camera.position.set(0, y + .15, -distance * Math.max(1, .64 * size.height / size.width));
    camera.lookAt(0, y, 0);
    invalidate();
  }, [camera, focus, size, invalidate]);
  return null;
}

class WebGLBoundary extends Component<{children: ReactNode; fallback: ReactNode}> {
  state = {failed: false};
  static getDerivedStateFromError() { return {failed: true}; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

export function StudioPreview({ character, identityKey, look, focus, profile = false }: {
  character: ExplorerVisual; identityKey: string; look: Look; focus: Category; profile?: boolean;
}) {
  const [angle, setAngle] = useState(-.22);
  // An outfit can introduce several new programs at once. Keep the last
  // frame visible while the driver links them, including during checkout.
  const [prepared, setPrepared] = useState<Look>();
  const ready = profile || prepared === look;
  const finish = useCallback(() => setPrepared(look), [look]);
  useLayoutEffect(() => {
    if (profile) void prepareExplorerTextures();
  }, [profile]);
  const turn = focus==="wings" ? Math.PI : 0;
  const drag = useRef<{x:number;angle:number;id:number} | null>(null);
  const portrait = <div className={css.portrait}>
    <WildsExplorerPortrait identityKey={identityKey} digest={character.digest} appearance={dress(projectWildsExplorerAppearance(character),look)}/>
    {!profile && <small>Portrait preview</small>}
  </div>;
  return <div className={css.stage} tabIndex={0} role="group" aria-label="Explorer preview. Drag or use arrow keys to rotate."
    onKeyDown={event => {
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        setAngle(a => a + (event.key === "ArrowLeft" ? .35 : -.35));
      }
    }}
    onPointerDown={event => {
      if (!event.isPrimary || event.button !== 0) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      drag.current = {x:event.clientX, angle, id:event.pointerId};
    }}
    onPointerMove={event => {
      const start = drag.current;
      if (start?.id === event.pointerId) setAngle(start.angle + (event.clientX-start.x)*.016);
    }}
    onLostPointerCapture={() => {drag.current = null;}}>
    {!profile && <div className={css.arc}/>}
    {focus === "outfit" && <div className={css.plinth}/>}
    <WebGLBoundary fallback={portrait}>
      <Canvas resize={profileResize} fallback={portrait} camera={{position:[0,1,-3.65],fov:36}} dpr={[1,1.6]}
        frameloop={ready ? "demand" : "never"} gl={{alpha:true,antialias:true}}
        onCreated={({gl}) => { gl.debug.checkShaderErrors = process.env.NODE_ENV !== "production"; }}>
        <Lens focus={focus} profile={profile}/>
        <hemisphereLight intensity={1.55} color="#fff3e9" groundColor="#adc8ce"/>
        <directionalLight position={[-3,4,-4]} intensity={2.6} color="#fff2dc"/>
        <directionalLight position={[2,2,2]} intensity={3.3} color="#8fffea"/>
        <Suspense fallback={null}>
          {!ready && <WildsFirstDrawPreparation suspended={false} onPrepared={finish}/>}
          <group rotation={[0,angle+turn,0]}>
            <PreviewExplorer character={character} look={look} identityKey={identityKey} style={character.gender} worldPosition={origin}/>
          </group>
        </Suspense>
      </Canvas>
    </WebGLBoundary>
    {!profile && <span className={css.rotate}><Rotate3D size={16}/> Rotate</span>}
  </div>;
}
