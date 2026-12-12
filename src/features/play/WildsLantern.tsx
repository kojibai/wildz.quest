"use client";

import { useFrame } from "@react-three/fiber";
import { createContext, useContext, useMemo, useRef, type RefObject } from "react";
import * as THREE from "three";
import type { WildsQualityTier } from "./wilds-quality-profile";

export const FlashlightLens = createContext<RefObject<THREE.Mesh|null>|null>(null);

export function wildsLanternYaw(direction: { x: number; z: number }) {
  const yaw = Math.atan2(-direction.x, -direction.z);
  return Object.is(yaw, -0) ? 0 : yaw;
}

export function WildsLantern({ intensity, qualityTier, visible }: {
  intensity: number;
  qualityTier: WildsQualityTier;
  visible: boolean;
}) {
  const group = useRef<THREE.Group>(null);
  const socket = useContext(FlashlightLens);
  const cameraDirection = useMemo(() => new THREE.Vector3(), []);
  const target = useMemo(() => {
    const value = new THREE.Object3D();
    value.position.set(0, -1.08, -3.15);
    return value;
  }, []);
  useFrame(({ camera }) => {
    const rig = group.current;
    if (!visible || !rig) return;
    const lens = socket?.current;
    if (lens) {
      // The beam follows the left hand even when the camera orbits the player.
      lens.getWorldPosition(rig.position);
      cameraDirection.set(0,1,0).transformDirection(lens.matrixWorld);
      let parent:THREE.Object3D|null = lens;
      while(parent?.visible) parent=parent.parent;
      rig.visible = !parent;
    } else {
      rig.visible = !socket;
      camera.getWorldDirection(cameraDirection);
    }
    rig.rotation.y = wildsLanternYaw(cameraDirection);
  });
  // Keep the shader light counts constant as terrain/daylight changes. Removing
  // these lights forces every lit material to link a new program while walking.
  const active = visible && intensity > 0.02;
  const lightIntensity = active ? intensity : 0;
  return (
    <group name="wilds-player-lantern" position={[-.32, 1.02, -.18]} ref={group}>
      <primitive object={target} />
      <spotLight
        angle={0.48}
        castShadow={false}
        color="#fff1ce"
        decay={2}
        distance={8}
        intensity={lightIntensity * 5.2}
        penumbra={0.72}
        position={[0, 0, 0]}
        target={target}
      />
      <pointLight castShadow={false} color="#ffca72" decay={2} distance={3.2} intensity={qualityTier !== "low" ? lightIntensity * 0.16 : 0} />
    </group>
  );
}
