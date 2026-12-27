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

/** Only resume a loop we actually stopped. This keeps network refresh,
 * scene reconciliation and audio outside the visual wake-up path. */
export function observeWildsWorldVisibility(
  get: () => Pick<RootState, "frameloop" | "clock" | "setFrameloop" | "invalidate" | "advance" | "gl" | "internal">,
  page: Document = document, host: Window = window
) {
  let stopped: { clock: RootState["clock"]; elapsed: number } | undefined;
  const hide = () => {
    const root = get();
    if (stopped || root.frameloop !== "always" || !root.internal.active || root.gl.xr.isPresenting) return;
    stopped = {clock:root.clock, elapsed:root.clock.elapsedTime};
    // Fiber services pending invalidations even in "never" mode, where it
    // would take a browser timestamp (ms) as simulation time (s). Retire this
    // root's pending draw. The visible transition presents and invalidates it.
    root.internal.frames = 0;
    root.setFrameloop("never");
  };
  const show = () => {
    if (!stopped || page.visibilityState !== "visible") return;
    const root = get();
    const prior = stopped;
    stopped = undefined;
    if (!root.internal.active || root.clock !== prior.clock || root.frameloop !== "never"
      || root.gl.xr.isPresenting || root.gl.getContext().isContextLost()) return;
    // Fiber restarts the clock at zero on a loop change. Carry animation
    // time forward without integrating the interval the screen was dark.
    // Present the retained scene in the visibility event, before the
    // browser releases its first animation callback. As at startup,
    // advance only this root and keep its simulation delta at zero.
    root.clock.elapsedTime = prior.elapsed;
    try {
      drawPreparedWildsFrame(root);
    } finally {
      const current = get();
      if (current.internal.active && current.clock === prior.clock && current.frameloop === "never"
        && !current.gl.xr.isPresenting && !current.gl.getContext().isContextLost()) {
        current.setFrameloop("always");
        current.clock.elapsedTime = prior.elapsed;
        current.invalidate();
      }
    }
  };
  const visibility = () => page.visibilityState === "visible" ? show() : hide();
  const capture = { capture:true };
  page.addEventListener("visibilitychange",visibility,capture);
  host.addEventListener("pagehide",hide,capture);
  host.addEventListener("pageshow",show,capture);
  return () => {
    stopped = undefined;
    page.removeEventListener("visibilitychange",visibility,capture);
    host.removeEventListener("pagehide",hide,capture);
    host.removeEventListener("pageshow",show,capture);
  };
}
