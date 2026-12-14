"use client";

import { useEffect } from "react";
import * as THREE from "three";

const SIZE = 128;
let ground: THREE.DataTexture | undefined;
let surface: Promise<void> | undefined;

// A single optional decode per page. Gameplay and the first frame use the fallback.
export function hydrateWildsGroundTexture() {
  // A page owns one consumer for the whole terrain. No tile or biome change
  // needs to recolor, decode, dispose, or upload this image again.
  const texture = getWildsGroundTexture();
  return surface ??= fetch("/textures/wilds-forest-loam.webp")
    .then(async response => {
      if (!response.ok) return;
      const bitmap = await createImageBitmap(await response.blob());
      try {
        const canvas = document.createElement("canvas");
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        // This scratch canvas only transfers pixels to the shared sampler.
        // Avoid a synchronous GPU readback during the first world frames.
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) return;
        context.drawImage(bitmap, 0, 0);
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
        texture.dispose(); // Release the small allocation before uploading the decoded size.
        texture.image = { data: new Uint8Array(pixels.data.buffer), width: canvas.width, height: canvas.height };
        texture.needsUpdate = true;
      } finally { bitmap.close(); }
    }).catch(() => { /* The generated ground grain remains available. */ });
}

function createWildsGroundTexture() {
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let index = 0; index < data.length; index += 4) {
    // Match the decoded surface's mean so detail arriving does not flash the ground.
    const grain = .85 + (((index / 4 * 2654435761) >>> 0) % 101) / 337;
    data[index] = 85 * grain;
    data[index + 1] = 72 * grain;
    data[index + 2] = 42 * grain;
    data[index + 3] = 255;
  }
  const texture = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = 4;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export function getWildsGroundTexture() {
  return ground ??= createWildsGroundTexture();
}

export function useWildsGroundTexture() {
  useEffect(() => { void hydrateWildsGroundTexture(); }, []);
  return getWildsGroundTexture();
}
