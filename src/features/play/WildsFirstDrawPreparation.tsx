"use client";

import { useLayoutEffect, useRef } from "react";
import { useThree } from "@react-three/fiber";
import { prepareWildsFirstDraw, scheduleFirstDrawWork } from "./wilds-shader-prewarm";
import { drawPreparedWildsFrame } from "./wilds-first-frame";

export function WildsFirstDrawPreparation({ onPrepared, suspended }: {
  onPrepared?: (prepared: boolean) => void;
  suspended: boolean;
}) {
  const gl = useThree(state => state.gl);
  const scene = useThree(state => state.scene);
  const camera = useThree(state => state.camera);
  const get = useThree(state => state.get);
  const paused = useRef(suspended);
  useLayoutEffect(() => { paused.current = suspended; }, [suspended]);
  useLayoutEffect(() => {
    let disposed = false;
    const stop = prepareWildsFirstDraw(gl, scene, camera, scheduleFirstDrawWork(), linked => {
      // The world can fall back to its automatic loop. A dormant atlas has
      // no loop and still needs one draw on devices without parallel linking.
      if (!linked && onPrepared) return onPrepared(true);
      // Leave the driver probe before running frame subscribers. The normal
      // Canvas loop takes over after this first frame, including on resume.
      queueMicrotask(() => {
        if (disposed) return;
        if (!paused.current) drawPreparedWildsFrame(get());
        onPrepared?.(true);
      });
    });
    return () => { disposed = true; stop(); };
  }, [gl, scene, camera, get, onPrepared]);
  return null;
}
