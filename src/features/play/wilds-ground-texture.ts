"use client";

import { groundPixels, type GroundPixels } from "./wilds-ground-pixels";
import { useEffect } from "react";
import * as THREE from "three";

const SIZE = 128;
let ground: THREE.DataTexture | undefined;
let surface: Promise<void> | undefined;

// One optional decode per page. Gameplay can start on the grain if the image is late.
export function hydrateWildsGroundTexture(decode?: (blob: Blob) => Promise<GroundPixels | undefined>) {
  // A page owns one consumer for the whole terrain. No tile or biome change
  // needs to recolor, decode, dispose, or upload this image again.
  const texture = getWildsGroundTexture();
  return surface ??= fetch("/textures/wilds-forest-loam.webp")
    .then(async response => {
      if (!response.ok) return;
      const blob = await response.blob();
      const pixels = await decode?.(blob) ?? await groundPixels(blob);
      texture.dispose(); // Release the small allocation before uploading the decoded size.
      texture.image = pixels;
      texture.needsUpdate = true;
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
