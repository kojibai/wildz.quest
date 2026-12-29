import type { Scene } from "three";
import type { RootState } from "@react-three/fiber";

/** Present the first accepted input on this canvas at event time. In
 * "always" mode Fiber reads getDelta() from its running Three clock, so the
 * next RAF only consumes the remaining wall time. Never tick global effects,
 * a paused world, a custom render pass or a second root. */
export function presentWildsInputFrame(root: Pick<RootState, "frameloop" | "advance" | "gl" | "internal" | "clock">,
  now: number, previous: number) {
  if (now - previous < 40 || root.frameloop !== "always" || !root.internal.active ||
      root.internal.priority !== 0 || !root.clock.running || root.gl.xr.isPresenting ||
      root.gl.getRenderTarget() || root.gl.getContext().isContextLost()) return previous;
  root.advance(now, false);
  return now;
}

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
  get: () => Pick<RootState, "frameloop" | "clock" | "setFrameloop" | "invalidate" | "advance" | "gl" | "internal" | "scene" | "camera">,
  page: Document = document, host: Window = window
) {
  type Retained = Pick<RootState, "clock" | "scene" | "camera" | "gl">;
  let stopped: (Retained & { elapsed: number; info?: RootState["gl"]["info"] }) | undefined;
  const hide = () => {
    const root = get();
    if (stopped || root.frameloop !== "always" || !root.internal.active || root.gl.xr.isPresenting) return;
    const { clock, scene, camera, gl } = root;
    // Three replaces its renderer info on context restoration. Only reuse a
    // completed, default-owned frame from this exact renderer generation.
    const info = root.internal.priority === 0 && gl.info.render.frame > 0 ? gl.info : undefined;
    stopped = { clock, scene, camera, gl, info, elapsed: clock.elapsedTime };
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
    // Repaint the retained transforms now. Run simulation, input and camera
    // subscribers once on the next real tick, avoiding a duplicate zero step.
    root.clock.elapsedTime = prior.elapsed;
    try {
      if (prior.info && prior.info === root.gl.info && prior.gl === root.gl
        && prior.scene === root.scene && prior.camera === root.camera && root.internal.priority === 0) {
        root.gl.render(root.scene, root.camera);
      } else {
        drawPreparedWildsFrame(root);
      }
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
  // Capture at the window before document-level refresh handlers. A
  // thaw can occur while hidden, so only present once visibility allows it.
  // Keep the document hook for hosts dispatching non-propagating events.
  host.addEventListener("visibilitychange",show,capture);
  page.addEventListener("resume",show,capture);
  page.addEventListener("visibilitychange",visibility,capture);
  host.addEventListener("pagehide",hide,capture);
  host.addEventListener("pageshow",show,capture);
  return () => {
    stopped = undefined;
    host.removeEventListener("visibilitychange",show,capture);
    page.removeEventListener("resume",show,capture);
    page.removeEventListener("visibilitychange",visibility,capture);
    host.removeEventListener("pagehide",hide,capture);
    host.removeEventListener("pageshow",show,capture);
  };
}
