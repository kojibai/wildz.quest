// The same sRGB pixel transfer on both paths. Keep the worker independent of Three.
export async function groundPixels(blob: Blob) {
  const bitmap = await createImageBitmap(blob);
  try {
    const { width, height } = bitmap;
    const canvas = typeof document === "undefined"
      ? new OffscreenCanvas(width, height) : document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("Ground canvas unavailable");
    context.drawImage(bitmap, 0, 0);
    const pixels = context.getImageData(0, 0, width, height);
    return { data: new Uint8Array(pixels.data.buffer), width, height };
  } finally { bitmap.close(); }
}

export type GroundPixels = Awaited<ReturnType<typeof groundPixels>>;
