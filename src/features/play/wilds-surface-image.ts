import { TextureLoader, type Texture } from "three";

type Surface = "limestone" | "cloth" | "leather" | "fur" | "scales" | "lantern";

/** Decode the same bundled, opaque WebPs outside the draw. WebGL ignores
 * unpack transforms for ImageBitmap, so apply the texture's Y orientation
 * and straight alpha here. The shared sampler owns the image for the page,
 * including re-uploads after WebGL context restoration. */
export async function loadWildsSurfaceImage(role: Surface, target: Texture) {
  const url = `/textures/wilds-${role}.webp`;
  let image: ImageBitmap | HTMLImageElement | undefined;
  if (typeof createImageBitmap === "function" && typeof fetch === "function") {
    try {
      const response = await fetch(url);
      if (response.ok) image = await createImageBitmap(await response.blob(), {
        imageOrientation: target.flipY ? "flipY" : "none",
        premultiplyAlpha: "none", colorSpaceConversion: "none"
      });
    } catch { /* Some browsers expose the API without WebP support. */ }
  }
  if (!image) {
    try {
      const loaded = await new TextureLoader().loadAsync(url);
      const element = loaded.image as HTMLImageElement;
      loaded.dispose();
      void element.decode?.().catch(() => undefined);
      image = element;
    } catch { return; } // Keep the neutral mapped fallback offline.
  }
  target.dispose();
  target.image = image;
  target.needsUpdate = true;
}
