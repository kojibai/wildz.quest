import type { Scene } from "three";
import type { RootState } from "@react-three/fiber";

/** Use the shader completion frame for this canvas while its automatic
 * loop is stopped. Fiber still runs all local frame subscribers and the
 * real renderer. Opening spends no simulation time or global frame effects. */
export function drawPreparedWildsFrame(root: Pick<RootState, "frameloop" | "clock" | "advance" | "gl" | "internal">) {
  if (root.frameloop !== "never" || !root.internal.active || root.gl.xr.isPresenting || root.gl.getContext().isContextLost()) return;
  root.advance(root.clock.elapsedTime, false);
}

/** Publish readiness after render unwinds, before waiting for another frame. */
export function observeWildsFirstFrame(scene: Scene, onReady: () => void) {
  const previous = scene.onAfterRender;
  let cancelled = false;
  let reported = false;
  const afterRender: typeof scene.onAfterRender = (...args) => {
    previous.apply(scene, args);
    if (reported) return;
    reported = true;
    if (scene.onAfterRender === afterRender) scene.onAfterRender = previous;
    queueMicrotask(() => { if (!cancelled) onReady(); });
  };
  scene.onAfterRender = afterRender;
  return () => {
    cancelled = true;
    if (scene.onAfterRender === afterRender) scene.onAfterRender = previous;
  };
}
