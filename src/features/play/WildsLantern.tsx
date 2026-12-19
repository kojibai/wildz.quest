"use client";

import { useFrame } from "@react-three/fiber";
import { createContext, useContext, useMemo, useRef, type RefObject } from "react";
import * as THREE from "three";
import type { WildsQualityTier } from "./wilds-quality-profile";

export const HandLightSocket = createContext<{
  lens: RefObject<THREE.Mesh|null>;
  torch: RefObject<THREE.Group|null>;
}|null>(null);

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
  const socket = useContext(HandLightSocket);
  const glow = useRef<THREE.PointLight>(null);
  const beam = useRef<THREE.SpotLight>(null);
  const cameraDirection = useMemo(() => new THREE.Vector3(), []);
  const target = useMemo(() => {
    const value = new THREE.Object3D();
    value.position.set(0, -1.08, -3.15);
    return value;
  }, []);
  // The torch and flashlight are mutually exclusive. Both use the same
  // fill light, even when the hand is hidden. Removing a light (including
  // by hiding its parent) relinks every lit material in the scene.
  useFrame(({ camera }) => {
    const rig = group.current;
    const point = glow.current;
    if (!rig || !point || !beam.current) return;
    const torch = socket?.torch.current;
    const lens = socket?.lens.current;
    if (!torch && !visible && !point.intensity && !beam.current.intensity) return;
    const tip = torch ?? lens;
    let lit = !!torch || (visible && intensity > .02 && (!!lens || !socket));
    if (lit && tip) {
      let parent: THREE.Object3D | null = tip;
      while (parent?.visible) parent = parent.parent;
      lit = !parent;
      if (lit) {
        tip.getWorldPosition(rig.position);
        if (torch) rig.position.y += .13;
        else cameraDirection.set(0,1,0).transformDirection(tip.matrixWorld);
      }
    } else if (lit) camera.getWorldDirection(cameraDirection);
    if (lit && !torch) rig.rotation.y = wildsLanternYaw(cameraDirection);
    beam.current.intensity = lit && !torch ? intensity * 5.2 : 0;
    point.intensity = !lit ? 0 : torch ? 3.6 : qualityTier !== "low" ? intensity * .16 : 0;
    if (point.distance !== (torch ? 5 : 3.2)) {
      point.distance = torch ? 5 : 3.2;
      point.decay = torch ? 1.8 : 2;
      point.color.setHex(torch ? 0xffac55 : 0xffca72);
    }
  });
  return (
    <group name="wilds-player-lantern" position={[-.32, 1.02, -.18]} ref={group}>
      <primitive object={target} />
      <spotLight ref={beam}
        angle={0.48}
        castShadow={false}
        color="#fff1ce"
        decay={2}
        distance={8}
        intensity={0}
        penumbra={0.72}
        position={[0, 0, 0]}
        target={target}
      />
      <pointLight ref={glow} castShadow={false} color="#ffca72" decay={2} distance={3.2} intensity={0} />
    </group>
  );
}
