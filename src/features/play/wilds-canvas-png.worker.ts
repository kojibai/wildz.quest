// Only unsealed artwork pixels cross this boundary. The caller retains
// all journal, discovery and proof data.
export {};
self.onmessage = async ({ data }: MessageEvent<ImageBitmap>) => {
  try {
    const canvas = new OffscreenCanvas(data.width, data.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("No offscreen canvas");
    ctx.drawImage(data, 0, 0);

    const image = await canvas.convertToBlob({ type: "image/png" });
    self.postMessage(image);
  } catch {
    self.postMessage(null);
  } finally {
    data.close();
  }
};
