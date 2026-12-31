"use client";

import { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import { WebGLRenderTarget } from "three";
import { prewarmRestoredWildsScene, prewarmWildsSceneShadersCooperatively, wildsSceneShaderSignature } from "./wilds-shader-prewarm";
import { createWildsTravelPrograms } from "./wilds-opening-programs";
import { scheduleAfterPaint } from "./schedule-after-paint";

/** Optional shader preparation never participates in the first-frame gate. */
export function WildsShaderPrewarm() {
  const gl = useThree(state => state.gl);
  const scene = useThree(state => state.scene);
  const camera = useThree(state => state.camera);
  useEffect(() => {
    if (!gl.extensions.has("KHR_parallel_shader_compile")) return;
    const controller = new AbortController();
    const prepared = new WeakMap();
    const primed = new WeakSet<NonNullable<typeof gl.info.programs>[number]>();
    let travel: ReturnType<typeof createWildsTravelPrograms> | undefined;
    // The first real draw is already linked. Don't build speculative travel
    // meshes or scan the scene while the driver or the player is busy.
    let quietAfter = performance.now() + 450;
    const activity = () => { quietAfter = performance.now() + 320; };
    const events = ["pointerdown", "pointermove", "keydown", "wheel"] as const;
    for (const event of events) window.addEventListener(event, activity, {capture:true, passive:true});
    const afterQuietPaint = (task: () => void) => {
      let cancel: () => void;
      const resume = () => {
        const delay = quietAfter - performance.now();
        if (delay > 0) cancel = scheduleAfterPaint(resume, window, delay);
        else task();
      };
      cancel = scheduleAfterPaint(resume);
      return () => cancel();
    };
    const target = new WebGLRenderTarget(1, 1, { depthBuffer: false, stencilBuffer: false });
    let signature: string | null = null;
    let idle: number | null = null;
    let timer: number | null = null;
    let cancelPreparation: (() => void) | null = null;
    let releaseRecovery: (() => void) | undefined;
    let contextLost = false;
    const schedule = () => {
      if (controller.signal.aborted || contextLost) return;
      timer = window.setTimeout(check, 2_000);
    };
    const check = () => {
      if (controller.signal.aborted) return;
      if (performance.now() < quietAfter || document.visibilityState === "hidden") { schedule(); return; }
      const run = (deadline?: IdleDeadline) => {
        idle = null;
        if (controller.signal.aborted || document.hidden) return;
        if (performance.now() < quietAfter || (deadline && deadline.timeRemaining() < 3)) { schedule(); return; }
        const next = `${gl.outputColorSpace}|${gl.toneMapping}|${camera.layers.mask}|${wildsSceneShaderSignature(scene)}`;
        if (next === signature) { schedule(); return; }
        signature = next;
        travel ??= createWildsTravelPrograms();
        cancelPreparation = prewarmWildsSceneShadersCooperatively(gl, scene, camera, target,
          controller.signal, afterQuietPaint, () => { cancelPreparation = null; schedule(); }, "auto", travel.meshes, prepared, primed);
      };
      if (typeof window.requestIdleCallback === "function") idle = window.requestIdleCallback(run);
      else timer = window.setTimeout(run, 0);
    };
    // A timer or idle callback left over from a hidden tab can otherwise
    // submit a compile alongside the first foreground input. Keep all live
    // programs and restart only unfinished speculative work after settling.
    const stopPending = () => {
      if (idle !== null) window.cancelIdleCallback(idle);
      if (timer !== null) window.clearTimeout(timer);
      idle = timer = null;
      if (cancelPreparation) {
        cancelPreparation();
        cancelPreparation = null;
        signature = null;
      }
    };
    const visibility = () => {
      window.cancelAnimationFrame(first);
      stopPending();
      if (!document.hidden) schedule();
    };
    const clearPrograms = () => {
      window.cancelAnimationFrame(first);
      stopPending();
      signature = null;
      releaseRecovery?.();
      releaseRecovery = undefined;
    };
    const lost = () => {
      contextLost = true;
      clearPrograms();
    };
    const restored = () => {
      clearPrograms();
      contextLost = false;
      releaseRecovery = prewarmRestoredWildsScene(gl, scene, camera);
      if (!document.hidden) schedule();
    };
    const first = window.requestAnimationFrame(() => { timer = window.setTimeout(check, 450); });
    document.addEventListener("visibilitychange", visibility);
    gl.domElement.addEventListener("webglcontextlost", lost);
    gl.domElement.addEventListener("webglcontextrestored", restored);
    return () => {
      controller.abort();
      document.removeEventListener("visibilitychange", visibility);
      gl.domElement.removeEventListener("webglcontextlost", lost);
      gl.domElement.removeEventListener("webglcontextrestored", restored);
      clearPrograms();
      for (const event of events) window.removeEventListener(event, activity, true);
      travel?.dispose();
      target.dispose();
    };
  }, [camera, gl, scene]);
  return null;
}
