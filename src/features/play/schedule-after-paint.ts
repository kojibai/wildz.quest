type PaintRuntime = {
  requestAnimationFrame(callback: FrameRequestCallback): number;
  cancelAnimationFrame(handle: number): void;
  setTimeout(callback: () => void, delay: number): number;
  clearTimeout(handle: number): void;
};

/** Queue nonvisual preparation outside the frame that reveals an overlay. */
export function scheduleAfterPaint(task: () => void, runtime: PaintRuntime = window, delay = 0): () => void {
  let cancelled = false;
  let timer: number | undefined;
  const frame = runtime.requestAnimationFrame(() => {
    if (cancelled) return;
    timer = runtime.setTimeout(() => { if (!cancelled) task(); }, delay);
  });
  return () => {
    cancelled = true;
    runtime.cancelAnimationFrame(frame);
    if (timer !== undefined) runtime.clearTimeout(timer);
  };
}

/** Sample the latest positions after paint. Keep only one outstanding
 * callback even when a frame takes longer than an entire sample period. */
export function sampleAfterPaint(sample: () => void, period: number,
  runtime: PaintRuntime & Pick<Window, "setInterval" | "clearInterval"> = window) {
  let cancelPaint: (() => void) | undefined;
  const timer = runtime.setInterval(() => {
    if (cancelPaint) return;
    cancelPaint = scheduleAfterPaint(() => {
      cancelPaint = undefined;
      sample();
    }, runtime);
  }, period);
  return () => {
    runtime.clearInterval(timer);
    cancelPaint?.();
  };
}

// scheduler.yield() can run both halves of a heavy import before Chrome
// paints. Separate those imports on visible launches only. A tab hidden
// after scheduling must still be able to continue without another frame.
export function yieldOpeningPaint(runtime: PaintRuntime & {performance?: Pick<Performance, "now">; document: Pick<Document, "visibilityState">} | undefined =
  typeof window === "undefined" ? undefined : window, phase: "entry" | "continuation" = "continuation"): Promise<void> {
  if (!runtime || runtime.document.visibilityState !== "visible") return Promise.resolve();
  return new Promise(resolve => {
    let task: number | undefined;
    let retried = false;
    const finish = () => {
      runtime.clearTimeout(deadline);
      resolve();
    };
    const afterFrame = (stamp: number) => {
      task = runtime.setTimeout(() => {
        // On a warm reopen even the first callback can arrive a frame late.
        // Do not stack another large import on that overdue frame. Keep
        // the original deadline across the retry, including on tab hide.
        if (phase === "entry" && !retried && runtime.document.visibilityState === "visible" &&
            runtime.performance && runtime.performance.now() - stamp >= 1000 / 60) {
          retried = true;
          frame = runtime.requestAnimationFrame(afterFrame);
          return;
        }
        finish();
      }, 0);
    };
    let frame = runtime.requestAnimationFrame(afterFrame);
    const deadline = runtime.setTimeout(() => {
      runtime.cancelAnimationFrame(frame);
      if (task !== undefined) runtime.clearTimeout(task);
      resolve();
    }, 32);
  });
}

// Share paint slots across the shell and campaign. Reserve only the start
// of an optional warmup. A slow import must never block another surface.
let warmupSlot = Promise.resolve();
export function nextWarmupPaint() {
  warmupSlot = warmupSlot.then(() => yieldOpeningPaint(undefined, "entry"));
  return warmupSlot;
}
