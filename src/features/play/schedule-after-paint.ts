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
export function yieldOpeningPaint(runtime: PaintRuntime & {document: Pick<Document, "visibilityState">} | undefined =
  typeof window === "undefined" ? undefined : window): Promise<void> {
  if (!runtime || runtime.document.visibilityState !== "visible") return Promise.resolve();
  return new Promise(resolve => {
    const cancel = scheduleAfterPaint(() => {
      runtime.clearTimeout(deadline);
      resolve();
    }, runtime);
    const deadline = runtime.setTimeout(() => {
      cancel();
      resolve();
    }, 32);
  });
}
