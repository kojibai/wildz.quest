"use client";

import { useLayoutEffect } from "react";
import { useThree } from "@react-three/fiber";
import { prepareWildsFirstDraw, scheduleFirstDrawWork } from "./wilds-shader-prewarm";

export function WildsFirstDrawPreparation({ onPrepared }: { onPrepared: (prepared: boolean) => void }) {
  const { gl, scene, camera } = useThree();
  useLayoutEffect(() => prepareWildsFirstDraw(gl, scene, camera, scheduleFirstDrawWork(),
    () => onPrepared(true)), [gl, scene, camera, onPrepared]);
  return null;
}
