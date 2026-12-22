// WebKit can spend an entire long frame inside HTMLCanvasElement.toBlob.
// Leave the source intact for native fallback until the worker succeeds.
async function encodePixels(canvas: HTMLCanvasElement): Promise<Blob | null> {
  if (typeof Worker === "undefined" || typeof createImageBitmap === "undefined"
    || typeof OffscreenCanvas === "undefined" || !OffscreenCanvas.prototype.convertToBlob) return null;
  let bitmap: ImageBitmap | undefined;
  let worker: Worker | undefined;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    bitmap = await createImageBitmap(canvas);
    const encoder = worker = new Worker(new URL("./wilds-canvas-png.worker.ts", import.meta.url), { type: "module" });
    const result = new Promise<Blob | null>(resolve => {
      timeout = setTimeout(() => resolve(null), 4000);
      encoder.onmessage = ({ data }) => resolve(data instanceof Blob && data.type === "image/png" && data.size ? data : null);
      encoder.onmessageerror = () => resolve(null);
      encoder.onerror = event => { event.preventDefault(); resolve(null); };
    });
    encoder.postMessage(bitmap, [bitmap]);
    return await result;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
    worker?.terminate();
    bitmap?.close();
  }
}

/** Only the rendered pixels are transferable. The caller owns the source
 * canvas, proof assembly and release on both success and failure. */
export async function encodeWildsCanvasPng(canvas: HTMLCanvasElement, message: string): Promise<Blob> {
  const encoded = await encodePixels(canvas);
  if (encoded) return encoded;
  return new Promise<Blob>((resolve, reject) => canvas.toBlob(blob =>
    blob ? resolve(blob) : reject(new Error(message)), "image/png"));
}
