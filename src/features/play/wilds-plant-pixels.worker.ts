import { groundPixels } from "./wilds-ground-pixels";
import { createWildsNaturalTextureData as generate } from "./wilds-plant-pixels";

// These four deterministic maps are independent of all session data.
const maps = {
  grass: generate("grass"), trunk: generate("trunk"),
  canopy: generate("canopy"), petal: generate("petal")
};
self.postMessage(maps, { transfer: Object.values(maps).map(map => map.buffer) });

self.onmessage = async ({ data }: MessageEvent<Blob>) => {
  try {
    const pixels = await groundPixels(data);
    self.postMessage(pixels, { transfer: [pixels.data.buffer] });
  } catch {
    self.postMessage(undefined);
  }
};
