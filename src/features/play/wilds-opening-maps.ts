import type { Texture, WebGLRenderer } from "three";
import { yieldWildzForeground } from "../../lib/performance/wildz-foreground-yield";

/** The material hooks share these exact image requests. Give each decoded
 * map its own upload task during scene construction. A slow/missing image
 * never blocks another map, the first render, or the normal texture path. */
export function warmOpeningMaps(
  renderer: Pick<WebGLRenderer, "info" | "getContext" | "initTexture">,
  requests: Promise<Texture>[],
  yieldTask = yieldWildzForeground
) {
  const info = renderer.info;
  const frame = info.render.frame;
  let stopped = false;
  const retired = () => stopped || renderer.info !== info || info.render.frame !== frame || renderer.getContext().isContextLost();
  for (const request of requests) {
    void request.then(async map => {
      if (retired()) return;
      const image = map.image as HTMLImageElement | ImageBitmap | null;
      if (!image) return;
      if ("complete" in image) {
        if (!image.complete || !image.naturalWidth || !image.naturalHeight) return;
      } else if (!image.width || !image.height) return;
      const version = map.version;
      await yieldTask();
      if (!retired() && map.image === image && map.version === version) renderer.initTexture(map);
    }).catch(() => { /* The normal renderer owns fallback and retry. */ });
  }
  return () => { stopped = true; };
}
