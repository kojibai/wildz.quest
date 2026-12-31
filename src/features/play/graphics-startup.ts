import { WebGLRenderer, type WebGLRendererParameters } from 'three';
import { yieldWildzForeground } from '../../lib/performance/wildz-foreground-yield';
import { yieldOpeningPaint } from './schedule-after-paint';

// Fiber also accepts an offscreen event target. Both game surfaces use DOM canvases.
type Options = Omit<WebGLRendererParameters, 'canvas'> & { canvas: EventTarget };
const starting = new WeakMap<EventTarget, Promise<WebGLRenderer>>();

function waitForRestore(canvas: EventTarget, failure: Error) {
  return new Promise<void>((resolve, reject) => {
    // Three has detached the failed constructor. Opt into restoration even
    // when the browser dispatches the loss in a later task.
    const lost = (event: Event) => event.preventDefault();
    const cleanup = () => {
      clearTimeout(timer);
      canvas.removeEventListener('webglcontextlost', lost);
      canvas.removeEventListener('webglcontextrestored', restored);
    };
    const restored = () => {
      cleanup();
      resolve();
    };
    const timer = setTimeout(() => {
      cleanup();
      reject(failure);
    }, 4000);
    canvas.addEventListener('webglcontextlost', lost);
    canvas.addEventListener('webglcontextrestored', restored);
  });
}

async function construct(options: Options) {
  const { canvas } = options;
  for (let attempt = 0; ; attempt++) {
    try {
      return new WebGLRenderer(options as WebGLRendererParameters);
    } catch (failure) {
      if (!(failure instanceof Error) || attempt >= 2) throw failure;
      if (failure.name === 'WebGLContextLostError') await waitForRestore(canvas, failure);
      else if (failure.name === 'WebGLPrecisionUnavailableError' || failure.name === 'WebGLContextCreationError') {
        // A null context has no restoration event. Retry the same full-quality
        // request on the next paint, sharing the pending request across resizes.
        await new Promise(requestAnimationFrame);
      } else throw failure;
      if ('isConnected' in canvas && !canvas.isConnected) throw new DOMException('Canvas unmounted', 'AbortError');
    }
  }
}

// A resize may re-enter Fiber.configure while the first call awaits the GPU.
// Share startup only. After handoff Three and WildsGraphicsLifecycle own loss.
export function createWorldRenderer(options: Options) {
  const existing = starting.get(options.canvas);
  if (existing) return existing;
  // Do not add the WebGL context and driver queries to the same layout
  // that mounts the entire HUD. The atlas is already mounted in idle time.
  const canvas = options.canvas;
  const pending = !options.logarithmicDepthBuffer && typeof HTMLCanvasElement !== "undefined" &&
    canvas instanceof HTMLCanvasElement && canvas.isConnected && canvas.ownerDocument.visibilityState === "visible"
    ? yieldOpeningPaint().then(async () => {
      if (!canvas.isConnected) throw new DOMException("Canvas unmounted", "AbortError");
      const started = performance.now();
      const renderer = await construct(options);
      // Driver initialization and Fiber configuration can each fit a frame
      // while their sum cannot. Share the same live renderer across the gap.
      const elapsed = performance.now() - started;
      if (elapsed >= 9) {
        // A complete frame of driver work needs a paint. Shorter calls
        // can release input and resume without reserving another vsync.
        await (elapsed >= 1000 / 60 ? yieldOpeningPaint() : yieldWildzForeground());
        if (!canvas.isConnected) {
          renderer.dispose();
          throw new DOMException("Canvas unmounted", "AbortError");
        }
      }
      return renderer;
    })
    : construct(options);
  starting.set(options.canvas, pending);
  const clear = () => starting.delete(options.canvas);
  void pending.then(clear, clear);
  return pending;
}

export function createAtlasRenderer(options: Options) {
  return createWorldRenderer({ ...options, logarithmicDepthBuffer: true });
}
