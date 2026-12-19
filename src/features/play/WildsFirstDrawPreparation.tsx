"use client";

import { useLayoutEffect, useRef } from "react";
import { useThree } from "@react-three/fiber";
import { prepareWildsFirstDraw, scheduleFirstDrawWork } from "./wilds-shader-prewarm";
import { drawPreparedWildsFrame } from "./wilds-first-frame";

export function WildsFirstDrawPreparation({ onPrepared, suspended }: {
  onPrepared: (prepared: boolean) => void;
  suspended: boolean;
}) {
  const { gl, scene, camera, get } = useThree();
  const paused = useRef(suspended);
  useLayoutEffect(() => { paused.current = suspended; }, [suspended]);
  useLayoutEffect(() => {
    let disposed = false;
    const stop = prepareWildsFirstDraw(gl, scene, camera, scheduleFirstDrawWork(), linked => {
      if (!linked) return onPrepared(true);
      // Leave the driver probe before running frame subscribers. The normal
      // Canvas loop takes over after this first frame, including on resume.
      queueMicrotask(() => {
        if (disposed) return;
        if (!paused.current) drawPreparedWildsFrame(get());
        onPrepared(true);
      });
    });
    return () => { disposed = true; stop(); };
  }, [gl, scene, camera, get, onPrepared]);
  return null;
}
