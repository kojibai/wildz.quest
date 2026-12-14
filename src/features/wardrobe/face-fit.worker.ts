import {faceDirection} from "./face-direction";
import { FaceLandmarker, FilesetResolver } from "@mediapipe/tasks-vision";
import { measureFace } from './face-fit';

// Same on-device worker, model and CPU configuration as Receiz Twin.
let modelPromise: Promise<FaceLandmarker> | null = null;

function loadLandmarker(): Promise<FaceLandmarker> {
  modelPromise ??= (async () => {
    const simd = await FilesetResolver.isSimdSupported();
    const wasmLoaderPath = simd
      ? new URL("../../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.js", import.meta.url).href
      : new URL("../../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_nosimd_internal.js", import.meta.url).href;
    const wasmBinaryPath = simd
      ? new URL("../../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm", import.meta.url).href
      : new URL("../../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_nosimd_internal.wasm", import.meta.url).href;
    return FaceLandmarker.createFromOptions({ wasmLoaderPath, wasmBinaryPath }, {
      baseOptions: { modelAssetPath: "/world/twin/face-landmarker-1.task", delegate: "CPU" },
      runningMode: "IMAGE",
      numFaces: 2,
      minFaceDetectionConfidence: 0.65,
      minFacePresenceConfidence: 0.65,
    });
  })().catch((error: unknown) => {
    modelPromise = null;
    throw error;
  });
  return modelPromise;
}

self.onmessage = async ({data}:MessageEvent<ImageBitmap | {viewer: ImageBitmap}>) => {
  const image = "viewer" in data ? data.viewer : data;
  try {
    const result = (await loadLandmarker()).detect(image);
    if (result.faceLandmarks.length !== 1) { self.postMessage(null); return; }
    const points = result.faceLandmarks[0]!;
    if ("viewer" in data) {self.postMessage(faceDirection(points)); return;}
    const canvas = new OffscreenCanvas(image.width, image.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw Error('no_context');
    ctx.drawImage(image,0,0);
    // Average small patches on both cheeks. No image or landmark cloud
    // leaves the worker or becomes a face texture.
    const rgb = [0,0,0];
    for (const index of [50,280]) {
      const p = points[index]!;
      const pixels = ctx.getImageData(Math.round(p.x*image.width)-2,Math.round(p.y*image.height)-2,5,5).data;
      for(let i=0;i<pixels.length;i+=4) for(let c=0;c<3;c++) rgb[c]! += pixels[i+c]! / 50;
    }
    const skin = '#' + rgb.map(v=>Math.round(v).toString(16).padStart(2,'0')).join('');
    self.postMessage(measureFace(points,image.height/image.width,skin));
  } catch { self.postMessage('unavailable'); }
  finally { image.close(); }
};
